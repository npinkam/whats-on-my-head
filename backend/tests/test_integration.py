from unittest.mock import AsyncMock

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from testcontainers.postgres import PostgresContainer

from sky_radar.models import Base
from sky_radar.repositories.satellite import SatelliteRepository
from sky_radar.services.tle_sync import TLESyncService

ISS = (
    "ISS (ZARYA)",
    "1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9993",
    "2 25544  51.6416 208.9163 0006703  40.5765 159.9227 15.72125391999999",
)
NOAA_19 = (
    "NOAA 19",
    "1 33591U 09005A   24001.50000000  .00000095  00000-0  65573-4 0  9998",
    "2 33591  99.1903  33.8564 0013894 101.2758 258.9399 14.12508495776476",
)


@pytest.fixture(scope="module")
def postgres_container():
    with PostgresContainer("postgres:16-alpine", driver="asyncpg") as pc:
        yield pc


@pytest.fixture
async def session(postgres_container):
    engine = create_async_engine(postgres_container.get_connection_url())
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    async with async_sessionmaker(engine, class_=AsyncSession)() as session:
        yield session

    await engine.dispose()


@pytest.fixture
def client():
    return AsyncMock(fetch_active_artifact=AsyncMock(return_value=[ISS, ISS, NOAA_19]))


@pytest.fixture
def tle_sync(client):
    return TLESyncService(client, SatelliteRepository(), max_age_hours=12)


async def test_sync_stores_each_satellite_once(session, tle_sync):
    assert await tle_sync.sync(session) == 2

    rows = await SatelliteRepository().get_all_serialized(session)
    assert sorted(row["name"] for row in rows) == ["ISS (ZARYA)", "NOAA 19"]


async def test_sync_skips_the_fetch_while_data_is_fresh(session, client, tle_sync):
    await tle_sync.sync(session)
    await tle_sync.sync(session)

    client.fetch_active_artifact.assert_awaited_once()


async def test_sync_refreshes_stale_data(session, client, tle_sync):
    await tle_sync.sync(session)
    await session.execute(text("UPDATE satellites SET updated_at = now() - interval '13 hours'"))
    await session.commit()
    client.fetch_active_artifact.return_value = [("ISS (RENAMED)", *ISS[1:])]

    assert await tle_sync.sync(session) == 1
    rows = await SatelliteRepository().get_all_serialized(session)
    assert sorted(row["name"] for row in rows) == ["ISS (RENAMED)", "NOAA 19"]

    await tle_sync.sync(session)
    assert client.fetch_active_artifact.await_count == 2

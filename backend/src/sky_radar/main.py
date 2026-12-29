import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from sky_radar.api.health import router as health_router
from sky_radar.api.satellites import router as satellites_router
from sky_radar.config import settings
from sky_radar.logging import setup_logging
from sky_radar.models import Base
from sky_radar.repositories.satellite import SatelliteRepository
from sky_radar.services.celestrak import CelesTrakClient
from sky_radar.services.tle_sync import TLESyncService


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    logger.info("Starting SkyRadar backend")

    engine = create_async_engine(settings.database_url, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async_session: async_sessionmaker[AsyncSession] = async_sessionmaker(
        engine, expire_on_commit=False
    )

    repository = SatelliteRepository()
    client = CelesTrakClient(settings.celes_trak_base_url)

    app.state.db_session = async_session
    app.state.repository = repository

    tle_sync = TLESyncService(client, repository, settings.tle_sync_interval_hours)
    sync_task = asyncio.create_task(tle_sync.run(async_session))

    yield

    logger.info("Shutting down SkyRadar backend")
    sync_task.cancel()
    await client.close()
    await engine.dispose()


app = FastAPI(
    title="SkyRadar API",
    description="Real-time satellite tracking and visualization",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(satellites_router)

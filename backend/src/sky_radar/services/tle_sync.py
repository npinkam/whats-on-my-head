import asyncio
from datetime import UTC, datetime

from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from sky_radar.repositories.satellite import SatelliteRepository
from sky_radar.schemas.satellite import SatelliteUpsertData
from sky_radar.services.celestrak import CelesTrakClient

CHECK_INTERVAL_SECONDS = 3600


def to_satellites(tles: list[tuple[str, str, str]]) -> list[SatelliteUpsertData]:
    """Builds one satellite per catalog number, from the last TLE that has the number."""
    now = datetime.now(tz=UTC).replace(tzinfo=None)
    satellites = {
        int(line1[2:7]): SatelliteUpsertData(
            norad_cat_id=int(line1[2:7]),
            name=name,
            tle_line1=line1,
            tle_line2=line2,
            epoch=now,
        )
        for name, line1, line2 in tles
    }
    return list(satellites.values())


class TLESyncService:
    def __init__(
        self, client: CelesTrakClient, repository: SatelliteRepository, max_age_hours: int
    ):
        self.client = client
        self.repository = repository
        self.max_age_hours = max_age_hours

    async def run(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        """Syncs until cancellation. After a failure, the next check tries again."""
        while True:
            try:
                async with session_factory() as session:
                    await self.sync(session)
            except Exception as e:
                logger.error(f"TLE sync failed: {e}")
            await asyncio.sleep(CHECK_INTERVAL_SECONDS)

    async def sync(self, session: AsyncSession) -> int:
        """Stores a new catalog and returns its size. Fresh stored data makes it return early."""
        if await self.repository.has_fresh_data(session, self.max_age_hours):
            logger.debug("TLE data is fresh")
            return 0

        tles = await self.client.fetch_active_artifact()
        satellites = to_satellites(tles)
        await self.repository.bulk_upsert(session, satellites)
        logger.info(f"Synced {len(satellites)} satellites")
        return len(satellites)

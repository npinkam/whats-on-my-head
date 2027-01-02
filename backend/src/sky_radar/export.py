import argparse
import asyncio
import json
from pathlib import Path

from loguru import logger

from sky_radar.api.exceptions import TLEFetchError
from sky_radar.config import settings
from sky_radar.services.celestrak import CelesTrakClient
from sky_radar.services.tle_sync import to_satellites


async def export(client: CelesTrakClient, path: Path) -> None:
    """Writes the catalog to `path` in the format of `GET /api/satellites`, without a database."""
    satellites = to_satellites(await client.fetch_active_artifact())
    if not satellites:
        raise TLEFetchError("active", "the catalog is empty")
    rows = [satellite.model_dump(mode="json") for satellite in satellites]
    path.write_text(json.dumps({"satellites": rows}))
    logger.info(f"Exported {len(rows)} satellites to {path}")


async def main() -> None:
    parser = argparse.ArgumentParser(description="Write the satellite catalog to a JSON file.")
    parser.add_argument("path", type=Path)
    path = parser.parse_args().path

    client = CelesTrakClient(settings.celes_trak_base_url)
    try:
        await export(client, path)
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(main())

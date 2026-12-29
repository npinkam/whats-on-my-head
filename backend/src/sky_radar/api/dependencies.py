from collections.abc import AsyncGenerator

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from sky_radar.repositories.satellite import SatelliteRepository


def get_repository(request: Request) -> SatelliteRepository:
    return request.app.state.repository


async def get_db_session(request: Request) -> AsyncGenerator[AsyncSession, None]:
    async with request.app.state.db_session() as session:
        yield session

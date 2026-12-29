from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from sky_radar.api.dependencies import get_db_session, get_repository
from sky_radar.repositories.satellite import SatelliteRepository

router = APIRouter()


@router.get("/api/satellites")
async def list_satellites(
    session: Annotated[AsyncSession, Depends(get_db_session)],
    repository: Annotated[SatelliteRepository, Depends(get_repository)],
):
    return {"satellites": await repository.get_all_serialized(session)}

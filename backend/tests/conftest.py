from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from sky_radar.main import app
from sky_radar.repositories.satellite import SatelliteRepository


@asynccontextmanager
async def noop_lifespan(app: FastAPI):
    yield


@pytest.fixture
def sample_tle_list():
    return [
        {
            "norad_cat_id": 25544,
            "name": "ISS (ZARYA)",
            "tle_line1": "1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9993",
            "tle_line2": "2 25544  51.6416 208.9163 0006703  40.5765 159.9227 15.72125391999999",
        },
        {
            "norad_cat_id": 33591,
            "name": "NOAA 19",
            "tle_line1": "1 33591U 09005A   24001.50000000  .00000095  00000-0  65573-4 0  9998",
            "tle_line2": "2 33591  99.1903  33.8564 0013894 101.2758 258.9399 14.12508495776476",
        },
    ]


@pytest.fixture
def mock_repository():
    return AsyncMock(spec=SatelliteRepository)


@pytest.fixture
def test_client(monkeypatch, mock_repository):
    monkeypatch.setattr(app.router, "lifespan_context", noop_lifespan)
    app.state.db_session = MagicMock(return_value=AsyncMock())
    app.state.repository = mock_repository

    with TestClient(app) as client:
        yield client

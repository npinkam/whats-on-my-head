import asyncio
import json
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

from sky_radar.api.exceptions import TLEFetchError
from sky_radar.export import export, main
from sky_radar.services.celestrak import CelesTrakClient
from sky_radar.services.tle_sync import TLESyncService

SAMPLE_TLE_TEXT = """ISS (ZARYA)
1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9993
2 25544  51.6416 208.9163 0006703  40.5765 159.9227 15.72125391999999
NOAA 19
1 33591U 09005A   24001.50000000  .00000095  00000-0  65573-4 0  9998
2 33591  99.1903  33.8564 0013894 101.2758 258.9399 14.12508495776476
"""


def test_celestrak_parse_tle():
    client = CelesTrakClient()
    result = client._parse_tle(SAMPLE_TLE_TEXT)

    assert len(result) == 2
    assert result[0][0] == "ISS (ZARYA)"
    assert result[0][1].startswith("1 ")
    assert result[0][2].startswith("2 ")
    assert result[1][0] == "NOAA 19"


def test_celestrak_parse_tle_empty():
    client = CelesTrakClient()
    result = client._parse_tle("")
    assert result == []


def test_celestrak_parse_tle_malformed():
    client = CelesTrakClient()
    result = client._parse_tle("random text\nno tle data here\n")
    assert result == []


def test_celestrak_parse_tle_duplicate_names():
    text = """DEBRIS
1 70001U 25999A   24001.50000000  .00016717  00000-0  10270-3 0  9993
2 70001  51.6416 208.9163 0006703  40.5765 159.9227 15.72125391999999
DEBRIS
1 70002U 25999B   24001.50000000  .00000095  00000-0  65573-4 0  9998
2 70002  99.1903  33.8564 0013894 101.2758 258.9399 14.12508495776476
"""
    client = CelesTrakClient()
    result = client._parse_tle(text)

    assert len(result) == 2
    assert result[0][0] == "DEBRIS"
    assert result[1][0] == "DEBRIS"


async def test_fetch_active_artifact_fallback_to_artifact(monkeypatch, tmp_path):
    artifact = tmp_path / "celestrak_active.txt"
    artifact.write_text(SAMPLE_TLE_TEXT)
    monkeypatch.setattr("sky_radar.services.celestrak.ARTIFACT_PATH", artifact)

    client = CelesTrakClient()
    client._retry_with_backoff = AsyncMock(side_effect=httpx.HTTPError("connection failed"))

    result = await client.fetch_active_artifact()

    assert len(result) == 2
    assert result[0][0] == "ISS (ZARYA)"
    assert result[1][0] == "NOAA 19"


async def test_fetch_active_artifact_403_not_updated_uses_artifact(monkeypatch, tmp_path):
    artifact = tmp_path / "celestrak_active.txt"
    artifact.write_text(SAMPLE_TLE_TEXT)
    monkeypatch.setattr("sky_radar.services.celestrak.ARTIFACT_PATH", artifact)

    client = CelesTrakClient()
    resp = httpx.Response(403, text="GP data has not updated since your last successful download")
    err = httpx.HTTPStatusError(
        "blocked", request=httpx.Request("GET", "http://x.com"), response=resp
    )
    client._retry_with_backoff = AsyncMock(side_effect=err)

    result = await client.fetch_active_artifact()

    assert len(result) == 2
    assert result[0][0] == "ISS (ZARYA)"


async def test_fetch_active_artifact_403_not_updated_no_artifact(monkeypatch, tmp_path):
    monkeypatch.setattr("sky_radar.services.celestrak.ARTIFACT_PATH", tmp_path / "nonexistent.txt")

    client = CelesTrakClient()
    resp = httpx.Response(403, text="GP data has not updated since your last successful download")
    err = httpx.HTTPStatusError(
        "blocked", request=httpx.Request("GET", "http://x.com"), response=resp
    )
    client._retry_with_backoff = AsyncMock(side_effect=err)

    result = await client.fetch_active_artifact()

    assert result == []


async def test_sync_loop_survives_a_failed_sync(monkeypatch):
    service = TLESyncService(AsyncMock(), AsyncMock(), max_age_hours=12)
    service.sync = AsyncMock(side_effect=[RuntimeError("CelesTrak is down"), 2])
    sleep = AsyncMock(side_effect=[None, asyncio.CancelledError])
    monkeypatch.setattr("sky_radar.services.tle_sync.asyncio.sleep", sleep)

    with pytest.raises(asyncio.CancelledError):
        await service.run(MagicMock(return_value=AsyncMock()))

    assert service.sync.await_count == 2


async def test_export_writes_the_api_format(monkeypatch, tmp_path, sample_tle_list):
    tles = CelesTrakClient()._parse_tle(SAMPLE_TLE_TEXT)
    monkeypatch.setattr(CelesTrakClient, "fetch_active_artifact", AsyncMock(return_value=tles))
    path = tmp_path / "satellites.json"
    monkeypatch.setattr("sys.argv", ["export", str(path)])

    await main()

    rows = json.loads(path.read_text())["satellites"]
    assert [row | {"epoch": None} for row in rows] == [
        row | {"epoch": None} for row in sample_tle_list
    ]


async def test_export_rejects_an_empty_catalog(tmp_path):
    client = AsyncMock()
    client.fetch_active_artifact.return_value = []
    path = tmp_path / "satellites.json"

    with pytest.raises(TLEFetchError):
        await export(client, path)

    assert not path.exists()

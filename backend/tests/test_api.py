def test_list_satellites_returns_full_catalog(test_client, mock_repository, sample_tle_list):
    mock_repository.get_all_serialized.return_value = sample_tle_list

    response = test_client.get("/api/satellites")

    assert response.status_code == 200
    assert response.json() == {"satellites": sample_tle_list}


def test_health_endpoint(test_client):
    response = test_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}


def test_ready_endpoint(test_client):
    response = test_client.get("/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}

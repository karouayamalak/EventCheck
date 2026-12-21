from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app

client = TestClient(app)


def test_health_check() -> None:
    """Verify GET /health returns HTTP 200 with expected status and app name."""
    response = client.get("/health")

    assert response.status_code == 200
    data = response.json()
    assert data == {
        "status": "ok",
        "app": settings.app_name,
    }

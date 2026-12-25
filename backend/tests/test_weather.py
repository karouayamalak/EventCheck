import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.db.seed import UNIVERSITY_ADMIN_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.enums import (
    CapacityType,
    EventScope,
    EventStatus,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event
from app.models.identity import PlatformRole, User
from app.schemas.weather import EventWeatherStatus
from app.services.weather_service import OpenMeteoClient, WeatherService, WeatherUpstreamError


class FakeOpenMeteoClient(OpenMeteoClient):
    """Test double returning deterministic hourly forecasts or raising errors."""

    def __init__(
        self,
        payload: dict[str, Any] | None = None,
        error: Exception | None = None,
    ) -> None:
        super().__init__(base_url="https://example.invalid/forecast", timeout_seconds=2.0)
        self.payload = payload
        self.error = error
        self.calls = 0

    def fetch_hourly_forecast(
        self,
        *,
        latitude: float,
        longitude: float,
        start_date: str,
        end_date: str,
    ) -> dict[str, Any]:
        self.calls += 1
        if self.error is not None:
            raise self.error
        assert self.payload is not None
        return self.payload


def _sample_payload(target: datetime) -> dict[str, Any]:
    t0 = target.replace(minute=0, second=0, microsecond=0)
    t1 = t0 + timedelta(hours=1)
    return {
        "hourly": {
            "time": [t0.isoformat(), t1.isoformat()],
            "temperature_2m": [21.4, 22.0],
            "weather_code": [0, 2],
            "wind_speed_10m": [11.5, 13.0],
            "precipitation_probability": [5, 15],
        }
    }


@pytest.fixture()
def weather_env(
    tmp_path: Path,
) -> Generator[tuple[sessionmaker[Session], TestClient, uuid.UUID], None, None]:
    """Isolated SQLite database with one admin user."""
    db_file = tmp_path / "weather_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    with testing_session() as db:
        seed_initial_data(db)
        admin_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == UNIVERSITY_ADMIN_ROLE_CODE)
        )
        assert admin_role is not None
        admin = User(
            platform_role_id=admin_role.id,
            email="admin-weather@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Weather Admin",
        )
        db.add(admin)
        db.commit()
        admin_id = admin.id

    def override_get_db() -> Generator[Session, None, None]:
        session = testing_session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield testing_session, client, admin_id
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _create_event(
    db: Session,
    creator_id: uuid.UUID,
    *,
    is_outdoor: bool = True,
    latitude: Decimal | None = Decimal("36.663770"),
    longitude: Decimal | None = Decimal("4.913380"),
    status: EventStatus = EventStatus.PUBLISHED,
    starts_delta: timedelta = timedelta(days=2),
    duration: timedelta = timedelta(hours=3),
) -> Event:
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    ev = Event(
        scope=EventScope.SCHOOL,
        club_id=None,
        created_by_id=creator_id,
        title="Campus Outdoor Talk",
        description="Outdoor tech gathering at ESTIN courtyard.",
        venue_name="ESTIN Courtyard",
        is_outdoor=is_outdoor,
        latitude=latitude,
        longitude=longitude,
        starts_at=now + starts_delta,
        ends_at=now + starts_delta + duration,
        status=status,
        registration_type=RegistrationType.INDIVIDUAL,
        capacity_type=CapacityType.UNLIMITED,
        registration_status=RegistrationStatus.OPEN,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev


def test_weather_success_and_fresh_cache_hit(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """First call fetches & caches in DB; second call within TTL hits DB cache."""
    session_factory, _, admin_id = weather_env
    now = datetime.now(UTC)

    with session_factory() as db:
        ev = _create_event(db, admin_id)
        fake = FakeOpenMeteoClient(payload=_sample_payload(ev.starts_at))
        service = WeatherService(client=fake, cache_ttl_minutes=60)

        first = service.get_event_weather(db, event_id=ev.id, current_user=None, now=now)
        assert first.status == EventWeatherStatus.AVAILABLE
        assert first.cached is False
        assert first.stale is False
        assert first.temperature_c == pytest.approx(21.4)
        assert first.condition == "Clear sky"
        assert fake.calls == 1

        second = service.get_event_weather(
            db,
            event_id=ev.id,
            current_user=None,
            now=now + timedelta(minutes=10),
        )
        assert second.status == EventWeatherStatus.AVAILABLE
        assert second.cached is True
        assert second.stale is False
        assert fake.calls == 1


def test_weather_stale_fallback_on_timeout_and_unavailable_without_cache(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """Expired cache falls back to STALE on timeout; empty cache returns UNAVAILABLE."""
    session_factory, _, admin_id = weather_env
    now = datetime.now(UTC)

    with session_factory() as db:
        ev = _create_event(db, admin_id)
        good_client = FakeOpenMeteoClient(payload=_sample_payload(ev.starts_at))
        svc_ok = WeatherService(client=good_client, cache_ttl_minutes=30)
        svc_ok.get_event_weather(db, event_id=ev.id, current_user=None, now=now)

        timeout_client = FakeOpenMeteoClient(
            error=WeatherUpstreamError("Open-Meteo weather request timed out.")
        )
        svc_fail = WeatherService(client=timeout_client, cache_ttl_minutes=30)
        stale_res = svc_fail.get_event_weather(
            db,
            event_id=ev.id,
            current_user=None,
            now=now + timedelta(hours=2),
        )
        assert stale_res.status == EventWeatherStatus.STALE
        assert stale_res.cached is True
        assert stale_res.stale is True
        assert stale_res.temperature_c == pytest.approx(21.4)

        ev_no_cache = _create_event(db, admin_id)
        unavail = svc_fail.get_event_weather(
            db,
            event_id=ev_no_cache.id,
            current_user=None,
            now=now,
        )
        assert unavail.status == EventWeatherStatus.UNAVAILABLE
        assert unavail.temperature_c is None
        assert unavail.cached is False


def test_weather_eligibility_indoor_coords_range_and_past(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """Non-eligible events return structured statuses without calling Open-Meteo."""
    session_factory, _, admin_id = weather_env
    fake = FakeOpenMeteoClient(error=AssertionError("Upstream must not be called"))
    svc = WeatherService(client=fake, forecast_horizon_days=7)

    with session_factory() as db:
        indoor = _create_event(db, admin_id, is_outdoor=False)
        res_in = svc.get_event_weather(db, event_id=indoor.id, current_user=None)
        assert res_in.status == EventWeatherStatus.NOT_OUTDOOR

        no_coords = _create_event(db, admin_id, latitude=None, longitude=None)
        res_nc = svc.get_event_weather(db, event_id=no_coords.id, current_user=None)
        assert res_nc.status == EventWeatherStatus.MISSING_COORDINATES

        far = _create_event(db, admin_id, starts_delta=timedelta(days=20))
        res_far = svc.get_event_weather(db, event_id=far.id, current_user=None)
        assert res_far.status == EventWeatherStatus.OUT_OF_RANGE

        past = _create_event(
            db,
            admin_id,
            starts_delta=-timedelta(days=3),
            duration=timedelta(hours=2),
        )
        res_past = svc.get_event_weather(db, event_id=past.id, current_user=None)
        assert res_past.status == EventWeatherStatus.PAST_EVENT
        assert fake.calls == 0


def test_weather_endpoint_auth_for_draft_events(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """Anonymous users cannot read weather for unpublished events; admins can."""
    session_factory, client, admin_id = weather_env
    with session_factory() as db:
        draft_ev = _create_event(db, admin_id, is_outdoor=False, status=EventStatus.DRAFT)
        draft_id = draft_ev.id

    anon = client.get(f"/api/v1/events/{draft_id}/weather")
    assert anon.status_code == 403

    token = create_access_token(subject=str(admin_id))
    admin_res = client.get(
        f"/api/v1/events/{draft_id}/weather",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert admin_res.status_code == 200
    assert admin_res.json()["status"] == "NOT_OUTDOOR"

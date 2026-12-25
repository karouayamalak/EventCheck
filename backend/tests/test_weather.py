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
from app.models.club_platform import EventLocation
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
    # Use a fixed daytime hour (10:00 UTC) so 3-hour test events never cross UTC midnight
    now = datetime.now(UTC).replace(hour=10, minute=0, second=0, microsecond=0)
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


def test_weather_multiday_partial_horizon_and_cache_refresh(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """Emit exactly one card per scheduled event day; mark out-of-horizon honestly."""
    session_factory, _, admin_id = weather_env
    now = datetime.now(UTC).replace(hour=9, minute=0, second=0, microsecond=0)

    with session_factory() as db:
        ev = _create_event(
            db,
            admin_id,
            starts_delta=timedelta(days=5),
            duration=timedelta(days=3, hours=6),
        )
        ev_start_utc = ev.starts_at.replace(tzinfo=UTC)
        now = ev_start_utc - timedelta(days=5)
        day5 = (now + timedelta(days=5)).date().isoformat()
        day6 = (now + timedelta(days=6)).date().isoformat()
        day7 = (now + timedelta(days=7)).date().isoformat()
        day8 = (now + timedelta(days=8)).date().isoformat()
        expected_dates = [day5, day6, day7, day8]
        # Handle late-night UTC rollovers cleanly
        if ev.ends_at.date().isoformat() != day8:
            day9 = ev.ends_at.date().isoformat()
            expected_dates.append(day9)

        partial_payload = {
            "hourly": {
                "time": [(now + timedelta(days=5)).isoformat()],
                "temperature_2m": [20.0],
                "weather_code": [1],
                "wind_speed_10m": [10.0],
                "precipitation_probability": [10],
            },
            "daily": {
                "time": [day5, day6, day7],
                "weather_code": [0, 2, 61],
                "temperature_2m_max": [23.0, 21.0, 18.0],
                "temperature_2m_min": [14.0, 13.0, 11.0],
                "precipitation_probability_max": [5, 20, 75],
                "wind_speed_10m_max": [12.0, 16.0, 22.0],
            },
        }
        fake = FakeOpenMeteoClient(payload=partial_payload)
        svc = WeatherService(client=fake, cache_ttl_minutes=60, forecast_horizon_days=7)

        first = svc.get_event_weather(db, event_id=ev.id, current_user=None, now=now)
        assert [d.date for d in first.daily] == expected_dates
        assert [d.available for d in first.daily[:4]] == [True, True, True, False]
        assert first.daily[3].message == "Forecast not yet available"
        assert fake.calls == 1

        # Advance time so all scheduled dates enter the horizon -> cache MUST refresh
        full_payload = {
            "hourly": partial_payload["hourly"],
            "daily": {
                "time": expected_dates,
                "weather_code": [0, 2, 61, 3, 1][: len(expected_dates)],
                "temperature_2m_max": [23.0, 21.0, 18.0, 19.0, 20.0][: len(expected_dates)],
                "temperature_2m_min": [14.0, 13.0, 11.0, 12.0, 13.0][: len(expected_dates)],
                "precipitation_probability_max": [5, 20, 75, 30, 10][: len(expected_dates)],
                "wind_speed_10m_max": [12.0, 16.0, 22.0, 14.0, 11.0][: len(expected_dates)],
            },
        }
        fake.payload = full_payload
        refreshed = svc.get_event_weather(
            db,
            event_id=ev.id,
            current_user=None,
            now=now + timedelta(days=2),
        )
        assert fake.calls == 2
        assert all(d.available for d in refreshed.daily)
        assert refreshed.daily[3].temperature_max_c == pytest.approx(19.0)


def test_weather_falls_back_to_primary_event_location_coordinates(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """When Event has no direct coords, use the primary ordered EventLocation."""
    session_factory, _, admin_id = weather_env
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)

    with session_factory() as db:
        ev = _create_event(db, admin_id, latitude=None, longitude=None)
        db.add(
            EventLocation(
                event_id=ev.id,
                name="ESTIN Esplanade",
                address="Amizour, Bejaia",
                latitude=Decimal("36.663770"),
                longitude=Decimal("4.913380"),
                display_order=0,
            )
        )
        db.commit()

        fake = FakeOpenMeteoClient(payload=_sample_payload(ev.starts_at))
        svc = WeatherService(client=fake, cache_ttl_minutes=60)
        res = svc.get_event_weather(db, event_id=ev.id, current_user=None, now=now)

        assert res.status == EventWeatherStatus.AVAILABLE
        assert res.location_name == "ESTIN Esplanade"
        assert res.latitude == pytest.approx(36.663770)
        assert len(res.daily) == 1
        assert fake.calls == 1


def test_weather_uses_venue_local_timezone_for_midnight_crossing(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """UTC+1 and UTC-5 events crossing midnight UTC produce exact venue-local dates."""
    session_factory, _, admin_id = weather_env
    base_now = datetime(2027, 2, 3, 12, 0, tzinfo=UTC)

    with session_factory() as db:
        # Algiers (UTC+1): 2027-02-04T23:30Z -> 2027-02-05 00:30+01:00 (single local day Feb 5)
        ev_dz = _create_event(db, admin_id)
        ev_dz.starts_at = datetime(2027, 2, 4, 23, 30, tzinfo=UTC)
        ev_dz.ends_at = datetime(2027, 2, 5, 17, 0, tzinfo=UTC)
        db.commit()

        dz_payload = {
            "timezone": "Africa/Algiers",
            "utc_offset_seconds": 3600,
            "hourly": {
                "time": ["2027-02-05T00:00", "2027-02-05T01:00"],
                "temperature_2m": [12.0, 11.5],
                "weather_code": [0, 0],
                "wind_speed_10m": [8.0, 7.0],
                "precipitation_probability": [0, 0],
            },
            "daily": {
                "time": ["2027-02-04", "2027-02-05", "2027-02-06"],
                "weather_code": [1, 0, 2],
                "temperature_2m_max": [18.0, 20.0, 17.0],
                "temperature_2m_min": [9.0, 10.0, 8.0],
                "precipitation_probability_max": [10, 0, 20],
                "wind_speed_10m_max": [12.0, 10.0, 15.0],
            },
        }
        dz_client = FakeOpenMeteoClient(payload=dz_payload)
        dz_res = WeatherService(client=dz_client, cache_ttl_minutes=60).get_event_weather(
            db, event_id=ev_dz.id, current_user=None, now=base_now
        )
        assert [d.date for d in dz_res.daily] == ["2027-02-05"]
        assert dz_res.forecast_time is not None
        assert dz_res.forecast_time.utcoffset() == timedelta(hours=1)
        assert ev_dz.weather_cache_json is not None
        assert ev_dz.weather_cache_json["utc_offset_seconds"] == 3600

        # New York (UTC-5): 2027-02-06T01:00Z..03:00Z -> 2027-02-05 20:00..22:00-05:00
        ev_ny = _create_event(
            db,
            admin_id,
            latitude=Decimal("40.712776"),
            longitude=Decimal("-74.005974"),
        )
        ev_ny.starts_at = datetime(2027, 2, 6, 1, 0, tzinfo=UTC)
        ev_ny.ends_at = datetime(2027, 2, 6, 3, 0, tzinfo=UTC)
        db.commit()

        ny_payload = {
            "timezone": "America/New_York",
            "utc_offset_seconds": -18000,
            "hourly": {
                "time": ["2027-02-05T20:00", "2027-02-05T21:00"],
                "temperature_2m": [2.0, 1.5],
                "weather_code": [3, 3],
                "wind_speed_10m": [18.0, 16.0],
                "precipitation_probability": [20, 25],
            },
            "daily": {
                "time": ["2027-02-05", "2027-02-06"],
                "weather_code": [3, 61],
                "temperature_2m_max": [5.0, 4.0],
                "temperature_2m_min": [-1.0, 0.0],
                "precipitation_probability_max": [25, 80],
                "wind_speed_10m_max": [20.0, 28.0],
            },
        }
        ny_client = FakeOpenMeteoClient(payload=ny_payload)
        ny_res = WeatherService(client=ny_client, cache_ttl_minutes=60).get_event_weather(
            db, event_id=ev_ny.id, current_user=None, now=base_now
        )
        assert [d.date for d in ny_res.daily] == ["2027-02-05"]
        assert ny_res.forecast_time is not None
        assert ny_res.forecast_time.utcoffset() == timedelta(hours=-5)


def test_weather_cache_invalidates_on_coordinate_and_date_changes(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """Changing primary EventLocation coords or event dates invalidates cache immediately."""
    session_factory, _, admin_id = weather_env
    now = datetime.now(UTC).replace(hour=10, minute=0, second=0, microsecond=0)

    with session_factory() as db:
        ev = _create_event(
            db,
            admin_id,
            latitude=None,
            longitude=None,
            starts_delta=timedelta(days=2),
            duration=timedelta(hours=3),
        )
        loc = EventLocation(
            event_id=ev.id,
            name="Venue A",
            latitude=Decimal("36.663770"),
            longitude=Decimal("4.913380"),
            display_order=0,
        )
        db.add(loc)
        db.commit()

        fake = FakeOpenMeteoClient(payload=_sample_payload(ev.starts_at))
        svc = WeatherService(client=fake, cache_ttl_minutes=60)

        first = svc.get_event_weather(db, event_id=ev.id, current_user=None, now=now)
        assert first.cached is False
        assert fake.calls == 1

        # Second call within TTL hits cache
        hit = svc.get_event_weather(
            db, event_id=ev.id, current_user=None, now=now + timedelta(minutes=5)
        )
        assert hit.cached is True
        assert fake.calls == 1

        # Change primary EventLocation coordinates -> immediate invalidation
        loc.latitude = Decimal("36.753800")
        loc.longitude = Decimal("3.058800")
        loc.name = "Venue B"
        db.commit()

        after_coord = svc.get_event_weather(
            db, event_id=ev.id, current_user=None, now=now + timedelta(minutes=6)
        )
        assert after_coord.cached is False
        assert after_coord.location_name == "Venue B"
        assert fake.calls == 2

        # Change coordinates again while upstream fails -> do NOT serve wrong-city stale cache
        loc.latitude = Decimal("48.856600")
        loc.longitude = Decimal("2.352200")
        db.commit()
        failing = FakeOpenMeteoClient(error=WeatherUpstreamError("Upstream down."))
        unavail = WeatherService(client=failing, cache_ttl_minutes=60).get_event_weather(
            db, event_id=ev.id, current_user=None, now=now + timedelta(minutes=7)
        )
        assert unavail.status == EventWeatherStatus.UNAVAILABLE

        # Restore Venue B coords and extend event date range by +1 day -> invalidates cache
        loc.latitude = Decimal("36.753800")
        loc.longitude = Decimal("3.058800")
        ev.ends_at = ev.ends_at + timedelta(days=1)
        db.commit()

        after_date = svc.get_event_weather(
            db, event_id=ev.id, current_user=None, now=now + timedelta(minutes=8)
        )
        assert after_date.cached is False
        assert len(after_date.daily) == 2
        assert fake.calls == 3


def test_weather_dst_transition_uses_iana_zoneinfo(
    weather_env: tuple[sessionmaker[Session], TestClient, uuid.UUID],
) -> None:
    """America/New_York spring-forward DST (2027-03-14): pre-DST -05:00, post-DST -04:00."""
    session_factory, _, admin_id = weather_env
    # Event: 2027-03-13 22:00 EST (UTC-5) to 2027-03-15 00:30 EDT (UTC-4)
    # In UTC: 2027-03-14T03:00Z to 2027-03-15T04:30Z (only 2 UTC dates, 3 local dates!)
    base_now = datetime(2027, 3, 12, 12, 0, tzinfo=UTC)

    with session_factory() as db:
        ev = _create_event(
            db,
            admin_id,
            latitude=Decimal("40.712776"),
            longitude=Decimal("-74.005974"),
        )
        ev.starts_at = datetime(2027, 3, 14, 3, 0, tzinfo=UTC)
        ev.ends_at = datetime(2027, 3, 15, 4, 30, tzinfo=UTC)
        db.commit()

        dst_payload = {
            "timezone": "America/New_York",
            "utc_offset_seconds": -14400,  # Post-DST offset would be wrong for Mar 13
            "hourly": {
                "time": ["2027-03-13T22:00", "2027-03-14T10:00", "2027-03-15T00:00"],
                "temperature_2m": [5.0, 9.0, 6.0],
                "weather_code": [0, 2, 1],
                "wind_speed_10m": [10.0, 12.0, 9.0],
                "precipitation_probability": [0, 10, 5],
            },
            "daily": {
                "time": ["2027-03-13", "2027-03-14", "2027-03-15"],
                "weather_code": [0, 2, 1],
                "temperature_2m_max": [11.0, 12.0, 10.0],
                "temperature_2m_min": [3.0, 4.0, 3.0],
                "precipitation_probability_max": [0, 10, 5],
                "wind_speed_10m_max": [14.0, 15.0, 12.0],
            },
        }
        fake = FakeOpenMeteoClient(payload=dst_payload)
        res = WeatherService(client=fake, cache_ttl_minutes=60).get_event_weather(
            db, event_id=ev.id, current_user=None, now=base_now
        )

        assert [d.date for d in res.daily] == ["2027-03-13", "2027-03-14", "2027-03-15"]
        assert res.hourly[0].time.utcoffset() == timedelta(hours=-5)  # EST
        assert res.hourly[1].time.utcoffset() == timedelta(hours=-4)  # EDT
        assert res.hourly[2].time.utcoffset() == timedelta(hours=-4)  # EDT
        assert ev.weather_cache_json is not None
        assert ev.weather_cache_json["timezone"] == "America/New_York"

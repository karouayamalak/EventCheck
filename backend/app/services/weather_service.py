import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.enums import EventStatus
from app.models.events import Event
from app.models.identity import User
from app.repositories.event_repository import EventRepository
from app.schemas.weather import EventWeatherResponse, EventWeatherStatus, WeatherForecastPoint
from app.services.authorization_service import AuthorizationError, AuthorizationService
from app.services.event_service import EventNotFoundError

_WMO_WEATHER_CODES: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow fall",
    73: "Moderate snow fall",
    75: "Heavy snow fall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


class WeatherUpstreamError(Exception):
    """Raised when Open-Meteo cannot be reached or returns invalid forecast data."""


def describe_wmo_code(code: int | None) -> str:
    """Return a human-readable condition label for a WMO weather interpretation code."""
    if code is None:
        return "Unknown"
    return _WMO_WEATHER_CODES.get(code, f"Weather code {code}")


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _valid_coordinates(lat: Any, lon: Any) -> tuple[float, float] | None:
    if lat is None or lon is None:
        return None
    try:
        lat_f = float(lat)
        lon_f = float(lon)
    except (TypeError, ValueError):
        return None
    if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
        return None
    return lat_f, lon_f


class OpenMeteoClient:
    """HTTP client for the keyless Open-Meteo forecast API."""

    def __init__(
        self,
        *,
        base_url: str | None = None,
        timeout_seconds: float | None = None,
    ) -> None:
        self.base_url = base_url or settings.open_meteo_base_url
        self.timeout_seconds = (
            timeout_seconds
            if timeout_seconds is not None
            else settings.weather_request_timeout_seconds
        )

    def fetch_hourly_forecast(
        self,
        *,
        latitude: float,
        longitude: float,
        start_date: str,
        end_date: str,
    ) -> dict[str, Any]:
        """Fetch hourly forecast data from Open-Meteo with strict timeout handling."""
        params = {
            "latitude": f"{latitude:.6f}",
            "longitude": f"{longitude:.6f}",
            "hourly": "temperature_2m,weather_code,wind_speed_10m,precipitation_probability",
            "timezone": "UTC",
            "start_date": start_date,
            "end_date": end_date,
        }
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                response = client.get(self.base_url, params=params)
                response.raise_for_status()
                payload = response.json()
        except httpx.TimeoutException as exc:
            raise WeatherUpstreamError("Open-Meteo weather request timed out.") from exc
        except httpx.HTTPError as exc:
            raise WeatherUpstreamError("Open-Meteo weather service returned an error.") from exc
        except ValueError as exc:
            raise WeatherUpstreamError("Open-Meteo returned invalid JSON.") from exc

        if not isinstance(payload, dict) or not isinstance(payload.get("hourly"), dict):
            raise WeatherUpstreamError("Open-Meteo response is missing hourly forecast data.")
        return payload


def _parse_hourly_points(raw_hourly: dict[str, Any]) -> list[WeatherForecastPoint]:
    times = raw_hourly.get("time") or []
    temps = raw_hourly.get("temperature_2m") or []
    codes = raw_hourly.get("weather_code") or []
    winds = raw_hourly.get("wind_speed_10m") or []
    precips = raw_hourly.get("precipitation_probability") or []

    points: list[WeatherForecastPoint] = []
    for idx, raw_time in enumerate(times):
        try:
            parsed_time = _ensure_utc(datetime.fromisoformat(str(raw_time)))
        except ValueError:
            continue
        code_val = codes[idx] if idx < len(codes) and codes[idx] is not None else None
        code_int = int(code_val) if code_val is not None else None
        temp_val = temps[idx] if idx < len(temps) and temps[idx] is not None else None
        wind_val = winds[idx] if idx < len(winds) and winds[idx] is not None else None
        precip_val = precips[idx] if idx < len(precips) and precips[idx] is not None else None
        points.append(
            WeatherForecastPoint(
                time=parsed_time,
                temperature_c=float(temp_val) if temp_val is not None else None,
                weather_code=code_int,
                condition=describe_wmo_code(code_int),
                wind_speed_kmh=float(wind_val) if wind_val is not None else None,
                precipitation_probability=int(precip_val) if precip_val is not None else None,
            )
        )
    return points


def _select_target_point(
    points: list[WeatherForecastPoint],
    target_time: datetime,
) -> WeatherForecastPoint | None:
    if not points:
        return None
    target_utc = _ensure_utc(target_time)
    return min(points, key=lambda pt: abs((pt.time - target_utc).total_seconds()))


def _build_from_cache(
    event: Event,
    coords: tuple[float, float],
    *,
    stale: bool,
    message: str | None = None,
) -> EventWeatherResponse | None:
    raw = event.weather_cache_json
    if not isinstance(raw, dict) or not event.weather_cached_at:
        return None
    raw_hourly = raw.get("hourly")
    if not isinstance(raw_hourly, list):
        return None
    try:
        points = [WeatherForecastPoint.model_validate(item) for item in raw_hourly]
    except Exception:
        return None

    selected = _select_target_point(points, event.starts_at)
    if selected is None:
        return None

    return EventWeatherResponse(
        event_id=event.id,
        status=EventWeatherStatus.STALE if stale else EventWeatherStatus.AVAILABLE,
        source="open-meteo",
        is_outdoor=True,
        latitude=coords[0],
        longitude=coords[1],
        forecast_time=selected.time,
        temperature_c=selected.temperature_c,
        weather_code=selected.weather_code,
        condition=selected.condition,
        wind_speed_kmh=selected.wind_speed_kmh,
        precipitation_probability=selected.precipitation_probability,
        cached=True,
        stale=stale,
        last_updated_at=_ensure_utc(event.weather_cached_at),
        message=message,
        hourly=points,
    )


class WeatherService:
    """Retrieves, validates, and caches Open-Meteo forecasts for outdoor events."""

    def __init__(
        self,
        event_repository: EventRepository | None = None,
        authorization_service: AuthorizationService | None = None,
        client: OpenMeteoClient | None = None,
        *,
        cache_ttl_minutes: int | None = None,
        forecast_horizon_days: int | None = None,
    ) -> None:
        self.event_repository = event_repository or EventRepository()
        self.authorization_service = authorization_service or AuthorizationService()
        self.client = client or OpenMeteoClient()
        self.cache_ttl_minutes = (
            cache_ttl_minutes
            if cache_ttl_minutes is not None
            else settings.weather_cache_ttl_minutes
        )
        self.forecast_horizon_days = (
            forecast_horizon_days
            if forecast_horizon_days is not None
            else settings.weather_forecast_horizon_days
        )

    def get_event_weather(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User | None,
        now: datetime | None = None,
    ) -> EventWeatherResponse:
        """Return Open-Meteo forecast for an event with DB-backed caching and fallback."""
        event = self.event_repository.get_by_id(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        if event.status != EventStatus.PUBLISHED:
            if current_user is None:
                raise AuthorizationError("You do not have access to this event.")
            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

        if not event.is_outdoor:
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.NOT_OUTDOOR,
                is_outdoor=False,
                message="Weather forecasts are only provided for outdoor events.",
            )

        coords = _valid_coordinates(event.latitude, event.longitude)
        if coords is None:
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.MISSING_COORDINATES,
                is_outdoor=True,
                message="Valid event latitude and longitude are required for weather forecasts.",
            )

        current_time = _ensure_utc(now or datetime.now(UTC))
        event_start = _ensure_utc(event.starts_at)
        event_end = _ensure_utc(event.ends_at)

        if event_end < current_time:
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.PAST_EVENT,
                is_outdoor=True,
                latitude=coords[0],
                longitude=coords[1],
                message="Forecast is unavailable because this event has already ended.",
            )

        horizon_limit = current_time + timedelta(days=self.forecast_horizon_days)
        if event_start > horizon_limit:
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.OUT_OF_RANGE,
                is_outdoor=True,
                latitude=coords[0],
                longitude=coords[1],
                message=(
                    f"Forecast is only available within {self.forecast_horizon_days} days "
                    "of the event start time."
                ),
            )

        # Serve fresh DB cache without hitting Open-Meteo.
        if event.weather_cached_at is not None and event.weather_cache_json is not None:
            age = current_time - _ensure_utc(event.weather_cached_at)
            if age < timedelta(minutes=self.cache_ttl_minutes):
                cached_resp = _build_from_cache(event, coords, stale=False)
                if cached_resp is not None:
                    return cached_resp

        start_date = event_start.date().isoformat()
        end_date = min(event_end.date(), horizon_limit.date()).isoformat()
        if end_date < start_date:
            end_date = start_date

        try:
            raw_payload = self.client.fetch_hourly_forecast(
                latitude=coords[0],
                longitude=coords[1],
                start_date=start_date,
                end_date=end_date,
            )
            points = _parse_hourly_points(raw_payload.get("hourly") or {})
            if not points:
                raise WeatherUpstreamError("Open-Meteo returned no usable forecast entries.")
        except WeatherUpstreamError as exc:
            stale_resp = _build_from_cache(
                event,
                coords,
                stale=True,
                message=(
                    "Showing cached weather forecast because Open-Meteo is "
                    "temporarily unavailable."
                ),
            )
            if stale_resp is not None:
                return stale_resp
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.UNAVAILABLE,
                is_outdoor=True,
                latitude=coords[0],
                longitude=coords[1],
                message=str(exc),
            )

        selected = _select_target_point(points, event_start)
        assert selected is not None

        event.weather_cache_json = {
            "source": "open-meteo",
            "hourly": [pt.model_dump(mode="json") for pt in points[:48]],
        }
        event.weather_cached_at = current_time
        db.commit()
        db.refresh(event)

        return EventWeatherResponse(
            event_id=event.id,
            status=EventWeatherStatus.AVAILABLE,
            source="open-meteo",
            is_outdoor=True,
            latitude=coords[0],
            longitude=coords[1],
            forecast_time=selected.time,
            temperature_c=selected.temperature_c,
            weather_code=selected.weather_code,
            condition=selected.condition,
            wind_speed_kmh=selected.wind_speed_kmh,
            precipitation_probability=selected.precipitation_probability,
            cached=False,
            stale=False,
            last_updated_at=current_time,
            hourly=points[:48],
        )

import uuid
from datetime import UTC, date, datetime, timedelta, timezone, tzinfo
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.club_platform import EventLocation
from app.models.enums import EventStatus
from app.models.events import Event
from app.models.identity import User
from app.repositories.event_repository import EventRepository
from app.schemas.weather import (
    DailyWeatherPoint,
    EventWeatherResponse,
    EventWeatherStatus,
    WeatherForecastPoint,
)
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

_UNAVAILABLE_HORIZON_MSG = "Forecast not yet available"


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


def _resolve_event_coordinates(
    db: Session,
    event: Event,
) -> tuple[tuple[float, float], str | None] | None:
    """Use event coordinates first, then fall back to primary ordered EventLocation."""
    direct = _valid_coordinates(event.latitude, event.longitude)
    if direct is not None:
        return direct, event.venue_name

    locations = db.scalars(
        select(EventLocation)
        .where(EventLocation.event_id == event.id)
        .order_by(EventLocation.display_order.asc(), EventLocation.name.asc())
    ).all()
    for loc in locations:
        coords = _valid_coordinates(loc.latitude, loc.longitude)
        if coords is not None:
            return coords, loc.name
    return None


def _build_event_dates(start_dt: datetime, end_dt: datetime) -> list[date]:
    """Return inclusive calendar dates in the event's own timezone offset."""
    start_date = start_dt.date()
    end_date = end_dt.date()
    if end_date < start_date:
        return [start_date]
    days: list[date] = []
    cur = start_date
    while cur <= end_date:
        days.append(cur)
        cur += timedelta(days=1)
    return days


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
        """Fetch hourly and daily forecast data from Open-Meteo with strict timeout."""
        params = {
            "latitude": f"{latitude:.6f}",
            "longitude": f"{longitude:.6f}",
            "hourly": "temperature_2m,weather_code,wind_speed_10m,precipitation_probability",
            "daily": (
                "weather_code,temperature_2m_max,temperature_2m_min,"
                "precipitation_probability_max,wind_speed_10m_max"
            ),
            "timezone": "auto",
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

        if not isinstance(payload, dict) or (
            not isinstance(payload.get("hourly"), dict)
            and not isinstance(payload.get("daily"), dict)
        ):
            raise WeatherUpstreamError("Open-Meteo response is missing forecast data.")
        return payload


def _extract_venue_tz(payload: dict[str, Any] | None) -> tzinfo:
    """Prefer IANA ZoneInfo from Open-Meteo's timezone name; fall back to fixed offset."""
    if isinstance(payload, dict):
        raw_tz_name = payload.get("timezone")
        if isinstance(raw_tz_name, str) and raw_tz_name.strip():
            tz_name = raw_tz_name.strip()
            try:
                return ZoneInfo(tz_name)
            except (ZoneInfoNotFoundError, ValueError):
                pass
        raw_offset = payload.get("utc_offset_seconds")
        if raw_offset is not None and not isinstance(raw_offset, bool):
            try:
                return timezone(timedelta(seconds=int(raw_offset)))
            except (TypeError, ValueError):
                pass
    return UTC


def _coords_match(raw_cache: Any, coords: tuple[float, float]) -> bool:
    """Return True if cached latitude/longitude match currently resolved coordinates."""
    if not isinstance(raw_cache, dict):
        return False
    c_lat = raw_cache.get("latitude")
    c_lon = raw_cache.get("longitude")
    cached_coords = _valid_coordinates(c_lat, c_lon)
    if cached_coords is None:
        return False
    return abs(cached_coords[0] - coords[0]) <= 1e-6 and abs(cached_coords[1] - coords[1]) <= 1e-6


def _parse_hourly_points(
    raw_hourly: dict[str, Any],
    *,
    venue_tz: tzinfo = UTC,
) -> list[WeatherForecastPoint]:
    times = raw_hourly.get("time") or []
    temps = raw_hourly.get("temperature_2m") or []
    codes = raw_hourly.get("weather_code") or []
    winds = raw_hourly.get("wind_speed_10m") or []
    precips = raw_hourly.get("precipitation_probability") or []

    points: list[WeatherForecastPoint] = []
    for idx, raw_time in enumerate(times):
        try:
            parsed = datetime.fromisoformat(str(raw_time))
            # Open-Meteo returns naive local timestamps when timezone=auto.
            # Attach the venue's real UTC offset instead of mislabeling as UTC.
            parsed_time = parsed.replace(tzinfo=venue_tz) if parsed.tzinfo is None else parsed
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


def _parse_daily_map(raw_daily: dict[str, Any]) -> dict[str, DailyWeatherPoint]:
    dates = raw_daily.get("time") or []
    codes = raw_daily.get("weather_code") or []
    tmax = raw_daily.get("temperature_2m_max") or []
    tmin = raw_daily.get("temperature_2m_min") or []
    precip = raw_daily.get("precipitation_probability_max") or []
    wind = raw_daily.get("wind_speed_10m_max") or []

    result: dict[str, DailyWeatherPoint] = {}
    for idx, raw_date in enumerate(dates):
        key = str(raw_date).strip()
        if not key:
            continue
        code_val = codes[idx] if idx < len(codes) and codes[idx] is not None else None
        code_int = int(code_val) if code_val is not None else None
        max_val = tmax[idx] if idx < len(tmax) and tmax[idx] is not None else None
        min_val = tmin[idx] if idx < len(tmin) and tmin[idx] is not None else None
        precip_val = precip[idx] if idx < len(precip) and precip[idx] is not None else None
        wind_val = wind[idx] if idx < len(wind) and wind[idx] is not None else None
        result[key] = DailyWeatherPoint(
            date=key,
            available=True,
            weather_code=code_int,
            condition=describe_wmo_code(code_int),
            temperature_max_c=float(max_val) if max_val is not None else None,
            temperature_min_c=float(min_val) if min_val is not None else None,
            precipitation_probability_max=int(precip_val) if precip_val is not None else None,
            wind_speed_max_kmh=float(wind_val) if wind_val is not None else None,
        )
    return result


def _derive_daily_from_hourly(
    points: list[WeatherForecastPoint],
) -> dict[str, DailyWeatherPoint]:
    """Fallback daily aggregation only from real hourly data when daily array is omitted."""
    grouped: dict[str, list[WeatherForecastPoint]] = {}
    for pt in points:
        key = pt.time.date().isoformat()
        grouped.setdefault(key, []).append(pt)

    result: dict[str, DailyWeatherPoint] = {}
    for key, day_pts in grouped.items():
        temps = [p.temperature_c for p in day_pts if p.temperature_c is not None]
        winds = [p.wind_speed_kmh for p in day_pts if p.wind_speed_kmh is not None]
        precips = [
            p.precipitation_probability for p in day_pts if p.precipitation_probability is not None
        ]
        mid_pt = day_pts[len(day_pts) // 2]
        result[key] = DailyWeatherPoint(
            date=key,
            available=True,
            weather_code=mid_pt.weather_code,
            condition=mid_pt.condition,
            temperature_max_c=max(temps) if temps else None,
            temperature_min_c=min(temps) if temps else None,
            precipitation_probability_max=max(precips) if precips else None,
            wind_speed_max_kmh=max(winds) if winds else None,
        )
    return result


def _build_scheduled_daily_cards(
    event_dates: list[date],
    daily_map: dict[str, DailyWeatherPoint],
) -> list[DailyWeatherPoint]:
    """Emit exactly one card per scheduled event day; mark missing dates honestly."""
    cards: list[DailyWeatherPoint] = []
    for d in event_dates:
        key = d.isoformat()
        if key in daily_map:
            cards.append(daily_map[key])
        else:
            cards.append(
                DailyWeatherPoint(
                    date=key,
                    available=False,
                    message=_UNAVAILABLE_HORIZON_MSG,
                )
            )
    return cards


def _select_target_point(
    points: list[WeatherForecastPoint],
    target_time: datetime,
) -> WeatherForecastPoint | None:
    if not points:
        return None
    target_utc = _ensure_utc(target_time)
    return min(points, key=lambda pt: abs((pt.time - target_utc).total_seconds()))


def _cache_matches_event_dates(
    cached_daily: list[DailyWeatherPoint],
    event_dates: list[date],
    horizon_date: date,
) -> bool:
    """Refresh cache if scheduled dates changed or a previously missing date is now in horizon."""
    expected_keys = [d.isoformat() for d in event_dates]
    cached_keys = [pt.date for pt in cached_daily]
    if cached_keys != expected_keys:
        return False
    for pt in cached_daily:
        if not pt.available:
            try:
                if date.fromisoformat(pt.date) <= horizon_date:
                    return False
            except ValueError:
                return False
    return True


def _build_from_cache(
    event: Event,
    coords: tuple[float, float],
    location_name: str | None,
    event_dates: list[date],
    *,
    stale: bool,
    message: str | None = None,
) -> EventWeatherResponse | None:
    raw = event.weather_cache_json
    if not isinstance(raw, dict) or not event.weather_cached_at:
        return None
    raw_hourly = raw.get("hourly")
    raw_daily = raw.get("daily")
    if not isinstance(raw_hourly, list) and not isinstance(raw_daily, list):
        return None

    try:
        points = [WeatherForecastPoint.model_validate(item) for item in (raw_hourly or [])]
        daily_list = [DailyWeatherPoint.model_validate(item) for item in (raw_daily or [])]
    except Exception:
        return None

    if not daily_list and points:
        daily_list = _build_scheduled_daily_cards(
            event_dates,
            _derive_daily_from_hourly(points),
        )

    selected = _select_target_point(points, event.starts_at)
    first_avail = next((d for d in daily_list if d.available), None)
    if selected is None and first_avail is None:
        return None

    return EventWeatherResponse(
        event_id=event.id,
        status=EventWeatherStatus.STALE if stale else EventWeatherStatus.AVAILABLE,
        source="open-meteo",
        is_outdoor=True,
        latitude=coords[0],
        longitude=coords[1],
        location_name=location_name,
        forecast_time=selected.time if selected else None,
        temperature_c=(
            selected.temperature_c
            if selected
            else (first_avail.temperature_max_c if first_avail else None)
        ),
        weather_code=(
            selected.weather_code
            if selected
            else (first_avail.weather_code if first_avail else None)
        ),
        condition=(
            selected.condition if selected else (first_avail.condition if first_avail else None)
        ),
        wind_speed_kmh=(
            selected.wind_speed_kmh
            if selected
            else (first_avail.wind_speed_max_kmh if first_avail else None)
        ),
        precipitation_probability=(
            selected.precipitation_probability
            if selected
            else (first_avail.precipitation_probability_max if first_avail else None)
        ),
        cached=True,
        stale=stale,
        last_updated_at=_ensure_utc(event.weather_cached_at),
        message=message,
        daily=daily_list,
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
        """Return Open-Meteo forecast scoped strictly to the event's scheduled dates."""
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

        resolved = _resolve_event_coordinates(db, event)
        if resolved is None:
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.MISSING_COORDINATES,
                is_outdoor=True,
                message="Valid event latitude and longitude are required for weather forecasts.",
            )
        coords, location_name = resolved

        current_time = _ensure_utc(now or datetime.now(UTC))
        event_start = _ensure_utc(event.starts_at)
        event_end = _ensure_utc(event.ends_at)
        cached_raw = (
            event.weather_cache_json if isinstance(event.weather_cache_json, dict) else None
        )
        cached_coords_match = _coords_match(cached_raw, coords)
        venue_tz = _extract_venue_tz(cached_raw) if cached_coords_match else UTC
        event_dates = _build_event_dates(
            event_start.astimezone(venue_tz),
            event_end.astimezone(venue_tz),
        )

        if event_end < current_time:
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.PAST_EVENT,
                is_outdoor=True,
                latitude=coords[0],
                longitude=coords[1],
                location_name=location_name,
                message="Forecast is unavailable because this event has already ended.",
            )

        horizon_limit = current_time + timedelta(days=self.forecast_horizon_days)
        horizon_date = horizon_limit.astimezone(venue_tz).date()
        if event_start > horizon_limit:
            unavailable_days = [
                DailyWeatherPoint(
                    date=d.isoformat(),
                    available=False,
                    message=_UNAVAILABLE_HORIZON_MSG,
                )
                for d in event_dates
            ]
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.OUT_OF_RANGE,
                is_outdoor=True,
                latitude=coords[0],
                longitude=coords[1],
                location_name=location_name,
                message=(
                    f"Forecast is only available within {self.forecast_horizon_days} days "
                    "of the event start time."
                ),
                daily=unavailable_days,
            )

        # Serve fresh DB cache only if TTL is valid, coordinates match, AND dates match.
        if (
            cached_coords_match
            and event.weather_cached_at is not None
            and event.weather_cache_json is not None
        ):
            age = current_time - _ensure_utc(event.weather_cached_at)
            if age < timedelta(minutes=self.cache_ttl_minutes):
                cached_resp = _build_from_cache(
                    event,
                    coords,
                    location_name,
                    event_dates,
                    stale=False,
                )
                if cached_resp is not None and _cache_matches_event_dates(
                    cached_resp.daily,
                    event_dates,
                    horizon_date,
                ):
                    return cached_resp

        # Pad fetch range by ±1 day so timezone=auto covers any UTC-12..UTC+14 local boundary.
        padded_start = (event_start - timedelta(days=1)).date()
        padded_end = min(
            (event_end + timedelta(days=1)).date(), (horizon_limit + timedelta(days=1)).date()
        )
        fetch_start = padded_start.isoformat()
        fetch_end = max(padded_start, padded_end).isoformat()

        try:
            raw_payload = self.client.fetch_hourly_forecast(
                latitude=coords[0],
                longitude=coords[1],
                start_date=fetch_start,
                end_date=fetch_end,
            )
            venue_tz = _extract_venue_tz(raw_payload)
            event_dates = _build_event_dates(
                event_start.astimezone(venue_tz),
                event_end.astimezone(venue_tz),
            )
            points = _parse_hourly_points(raw_payload.get("hourly") or {}, venue_tz=venue_tz)
            daily_map = _parse_daily_map(raw_payload.get("daily") or {})
            if not daily_map and points:
                daily_map = _derive_daily_from_hourly(points)
            if not points and not daily_map:
                raise WeatherUpstreamError("Open-Meteo returned no usable forecast entries.")
        except WeatherUpstreamError as exc:
            stale_resp = (
                _build_from_cache(
                    event,
                    coords,
                    location_name,
                    event_dates,
                    stale=True,
                    message=(
                        "Showing cached weather forecast because Open-Meteo is "
                        "temporarily unavailable."
                    ),
                )
                if cached_coords_match
                else None
            )
            if stale_resp is not None:
                return stale_resp
            unavailable_days = [
                DailyWeatherPoint(
                    date=d.isoformat(),
                    available=False,
                    message=_UNAVAILABLE_HORIZON_MSG,
                )
                for d in event_dates
            ]
            return EventWeatherResponse(
                event_id=event.id,
                status=EventWeatherStatus.UNAVAILABLE,
                is_outdoor=True,
                latitude=coords[0],
                longitude=coords[1],
                location_name=location_name,
                message=str(exc),
                daily=unavailable_days,
            )

        daily_cards = _build_scheduled_daily_cards(event_dates, daily_map)
        selected = _select_target_point(points, event_start)
        first_avail = next((d for d in daily_cards if d.available), None)

        offset = venue_tz.utcoffset(event_start)
        offset_seconds = int(offset.total_seconds()) if offset is not None else 0
        event.weather_cache_json = {
            "source": "open-meteo",
            "latitude": round(coords[0], 6),
            "longitude": round(coords[1], 6),
            "utc_offset_seconds": offset_seconds,
            "timezone": (str(raw_payload.get("timezone")) if raw_payload.get("timezone") else None),
            "daily": [d.model_dump(mode="json") for d in daily_cards],
            "hourly": [pt.model_dump(mode="json") for pt in points[:72]],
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
            location_name=location_name,
            forecast_time=selected.time if selected else None,
            temperature_c=(
                selected.temperature_c
                if selected
                else (first_avail.temperature_max_c if first_avail else None)
            ),
            weather_code=(
                selected.weather_code
                if selected
                else (first_avail.weather_code if first_avail else None)
            ),
            condition=(
                selected.condition if selected else (first_avail.condition if first_avail else None)
            ),
            wind_speed_kmh=(
                selected.wind_speed_kmh
                if selected
                else (first_avail.wind_speed_max_kmh if first_avail else None)
            ),
            precipitation_probability=(
                selected.precipitation_probability
                if selected
                else (first_avail.precipitation_probability_max if first_avail else None)
            ),
            cached=False,
            stale=False,
            last_updated_at=current_time,
            daily=daily_cards,
            hourly=points[:72],
        )

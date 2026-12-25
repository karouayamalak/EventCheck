import uuid
from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field


class EventWeatherStatus(StrEnum):
    """Availability status of an event's Open-Meteo weather forecast."""

    AVAILABLE = "AVAILABLE"
    STALE = "STALE"
    NOT_OUTDOOR = "NOT_OUTDOOR"
    MISSING_COORDINATES = "MISSING_COORDINATES"
    OUT_OF_RANGE = "OUT_OF_RANGE"
    PAST_EVENT = "PAST_EVENT"
    UNAVAILABLE = "UNAVAILABLE"


class WeatherForecastPoint(BaseModel):
    """Single hourly forecast entry returned by Open-Meteo."""

    time: datetime
    temperature_c: float | None = None
    weather_code: int | None = None
    condition: str = "Unknown"
    wind_speed_kmh: float | None = None
    precipitation_probability: int | None = None


class DailyWeatherPoint(BaseModel):
    """Single scheduled event day's forecast (or explicit unavailable entry)."""

    date: str
    available: bool = False
    weather_code: int | None = None
    condition: str | None = None
    temperature_max_c: float | None = None
    temperature_min_c: float | None = None
    precipitation_probability_max: int | None = None
    wind_speed_max_kmh: float | None = None
    message: str | None = None


class EventWeatherResponse(BaseModel):
    """Normalized weather forecast payload for an outdoor event."""

    event_id: uuid.UUID
    status: EventWeatherStatus
    source: str = "open-meteo"
    is_outdoor: bool
    latitude: float | None = None
    longitude: float | None = None
    location_name: str | None = None
    forecast_time: datetime | None = None
    temperature_c: float | None = None
    weather_code: int | None = None
    condition: str | None = None
    wind_speed_kmh: float | None = None
    precipitation_probability: int | None = None
    cached: bool = False
    stale: bool = False
    last_updated_at: datetime | None = None
    message: str | None = None
    daily: list[DailyWeatherPoint] = Field(default_factory=list)
    hourly: list[WeatherForecastPoint] = Field(default_factory=list)

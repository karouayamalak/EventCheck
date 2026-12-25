from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
ENV_FILE_PATH = ROOT_DIR / ".env"

_INSECURE_SECRET_PREFIXES = ("CHANGE_ME", "dev-insecure")
_ALLOWED_JWT_ALGORITHMS = {"HS256", "HS384", "HS512"}


class Settings(BaseSettings):
    """Application settings loaded from environment variables and the root .env file."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE_PATH,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "EventCheck API"
    app_env: str = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    database_url: str = Field(
        default="postgresql+psycopg://postgres:CHANGE_ME@localhost:5432/eventcheck",
        repr=False,
    )
    jwt_secret_key: str = Field(
        default="dev-insecure-jwt-secret-change-in-production",
        repr=False,
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = Field(default=60, ge=1, le=10080)
    qr_hmac_secret_key: str = Field(
        default="dev-insecure-qr-hmac-secret-change-in-production",
        repr=False,
    )

    open_meteo_base_url: str = "https://api.open-meteo.com/v1/forecast"
    weather_cache_ttl_minutes: int = Field(default=60, ge=1, le=1440)
    weather_request_timeout_seconds: float = Field(default=5.0, gt=0, le=30.0)
    weather_forecast_horizon_days: int = Field(default=7, ge=1, le=16)

    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
    ]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        """Parse comma-separated CORS origins into a clean list of strings."""
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("jwt_algorithm")
    @classmethod
    def validate_jwt_algorithm(cls, value: str) -> str:
        """Restrict JWT signing algorithms to approved HMAC-SHA algorithms."""
        algo = value.strip().upper()
        if algo not in _ALLOWED_JWT_ALGORITHMS:
            raise ValueError(f"Unsupported JWT algorithm: {value}")
        return algo

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        """Fail safely if production configuration uses an insecure JWT or QR HMAC secret."""
        if self.app_env.strip().lower() == "production":
            for name, value in (
                ("JWT_SECRET_KEY", self.jwt_secret_key),
                ("QR_HMAC_SECRET_KEY", self.qr_hmac_secret_key),
            ):
                secret = value.strip()
                if (
                    not secret
                    or any(secret.startswith(prefix) for prefix in _INSECURE_SECRET_PREFIXES)
                    or len(secret) < 32
                ):
                    raise ValueError(f"{name} must be a strong secret (>= 32 chars) in production.")
        return self


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()


settings = get_settings()

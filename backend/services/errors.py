"""Provider and domain errors with stable API-facing metadata."""

from __future__ import annotations

from typing import Any


class StormhaulError(Exception):
    """Base class for expected application errors."""

    code = "stormhaul_error"
    status_code = 500
    default_message = "An unexpected STORMHAUL error occurred."

    def __init__(
        self,
        message: str | None = None,
        *,
        details: dict[str, Any] | None = None,
        code: str | None = None,
        status_code: int | None = None,
    ) -> None:
        self.message = message or self.default_message
        self.details = details or {}
        self.code = code or self.code
        self.status_code = status_code or self.status_code
        super().__init__(self.message)


class ProviderError(StormhaulError):
    """An upstream provider failed or returned unusable data."""

    code = "provider_error"
    status_code = 502
    default_message = "An external data provider is unavailable."

    def __init__(
        self,
        message: str | None = None,
        *,
        provider: str | None = None,
        details: dict[str, Any] | None = None,
        code: str | None = None,
        status_code: int | None = None,
    ) -> None:
        merged = dict(details or {})
        if provider:
            merged.setdefault("provider", provider)
        super().__init__(message, details=merged, code=code, status_code=status_code)


class ConfigurationError(StormhaulError):
    code = "configuration_error"
    status_code = 503
    default_message = "A required data provider is not configured."


class GeocodingError(ProviderError):
    code = "geocoding_error"
    default_message = "Location search is temporarily unavailable."


class RoutingError(ProviderError):
    code = "routing_error"
    default_message = "Route calculation is temporarily unavailable."


class NoRoutesError(RoutingError):
    code = "no_routes"
    status_code = 422
    default_message = "No drivable route could be found between these locations."


class WeatherError(ProviderError):
    code = "weather_error"
    default_message = "Weather forecasts are temporarily unavailable."


class AnalysisValidationError(StormhaulError):
    code = "analysis_validation_error"
    status_code = 422
    default_message = "The route analysis request could not be completed."

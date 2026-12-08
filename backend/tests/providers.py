"""Deterministic provider payloads used only by tests."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Sequence

from services.routing_service import RouteCandidate, RoutingOutcome
from services.weather_service import WeatherRequest, WeatherSample

BASE_GEOMETRY = {
    "type": "LineString",
    "coordinates": [
        [-87.6298, 41.8781],
        [-86.5, 42.05],
        [-84.8, 42.28],
        [-83.0458, 42.3314],
    ],
}

ALT_GEOMETRY = {
    "type": "LineString",
    "coordinates": [
        [-87.6298, 41.8781],
        [-86.3, 41.6],
        [-84.8, 41.8],
        [-83.0458, 42.3314],
    ],
}

THIRD_GEOMETRY = {
    "type": "LineString",
    "coordinates": [
        [-87.6298, 41.8781],
        [-86.6, 42.35],
        [-84.6, 42.7],
        [-83.0458, 42.3314],
    ],
}


def make_routing_outcome(route_count: int = 3) -> RoutingOutcome:
    geometries = [BASE_GEOMETRY, ALT_GEOMETRY, THIRD_GEOMETRY]
    routes = [
        RouteCandidate(
            provider_route_id=f"osrm-{index}",
            geometry=geometries[index],
            distance_miles=distance,
            duration_minutes=duration,
            label=f"ROUTE {chr(65 + index)}",
        )
        for index, (distance, duration) in enumerate(
            ((110.0, 132.0), (118.0, 141.0), (125.0, 150.0))[:route_count]
        )
    ]
    warnings = []
    if route_count < 3:
        warnings.append(
            f"The routing provider returned {route_count} genuinely distinct route option{'s' if route_count != 1 else ''}. STORMHAUL did not clone routes to fabricate a third alternative."
        )
    return RoutingOutcome(
        routes=routes,
        provider_key="osrm-public",
        provider_label="OSRM public demo",
        is_fallback=True,
        warnings=warnings,
    )


def make_weather_samples(
    requests: Sequence[WeatherRequest],
    *,
    unavailable: bool = False,
) -> dict[str, WeatherSample]:
    samples: dict[str, WeatherSample] = {}
    for request in requests:
        route_index = int(request.key.split(":")[0])
        if unavailable:
            samples[request.key] = WeatherSample(
                key=request.key,
                requested_time=request.target_time,
                forecast_time=None,
                wind_mph=None,
                rain_in_hr=None,
                snow_in_hr=None,
                precipitation_in_hr=None,
                available=False,
            )
            continue
        wind = (58.0, 36.0, 12.0)[route_index] if route_index < 3 else 12.0
        rain = (0.7, 0.3, 0.0)[route_index] if route_index < 3 else 0.0
        snow = 0.0
        samples[request.key] = WeatherSample(
            key=request.key,
            requested_time=request.target_time,
            forecast_time=request.target_time,
            wind_mph=wind,
            rain_in_hr=rain,
            snow_in_hr=snow,
            precipitation_in_hr=rain + snow,
            available=True,
        )
    return samples


def series_for_coordinates(
    coordinates: Sequence[tuple[float, float]],
    start: datetime,
    end: datetime,
    *,
    wind_base: float = 28.0,
) -> dict[str, Any]:
    """Create hourly series shaped like the weather service result."""
    from services.weather_service import HourlyWeather

    from datetime import timedelta

    series = {}
    current = start.replace(minute=0, second=0, microsecond=0)
    hours = []
    while current <= end:
        # Make the value change with time so the slider test can observe it.
        hours.append(
            HourlyWeather(
                time=current,
                wind_mph=wind_base + (current.hour % 5),
                rain_in_hr=0.12 if current.hour % 3 == 0 else 0.0,
                snow_in_hr=0.0,
                precipitation_in_hr=0.12 if current.hour % 3 == 0 else 0.0,
            )
        )
        current = current + timedelta(hours=1)
    for lat, lon in coordinates:
        series[f"{lat:.4f},{lon:.4f}"] = list(hours)
    return series

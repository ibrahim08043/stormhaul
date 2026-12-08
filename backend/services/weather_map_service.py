"""Corridor forecast snapshots for the interactive map and 0-48h scrubber.

Important distinction: these snapshots are time slices across the corridor at
one absolute forecast time. The saved safety assessment uses each checkpoint's
individual ETA. Both are returned side by side; neither is allowed to replace
the other silently.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Sequence

from django.conf import settings

from apps.risk_engine.constants import RISK_ORDER, RiskLevel
from apps.risk_engine.engine import evaluate_weather_risk
from apps.trips.models import RouteAnalysis, RouteOption, WeatherCheckpoint
from services.checkpoint_service import corridor_grid_points
from services.weather_service import (
    HourlyWeather,
    WeatherRequest,
    fetch_forecast_series,
    sample_weather_at_times,
    select_nearest_forecast,
)

SNAPSHOT_MAX_HOURS = 48


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _coord_key(lat: float, lon: float) -> str:
    return f"{lat:.4f},{lon:.4f}"


def _risk_from_values(
    *, wind: float | None, rain: float | None, snow: float | None, load_lbs: int
) -> dict[str, Any]:
    assessment = evaluate_weather_risk(
        wind_mph=wind,
        rain_in_hr=rain,
        snow_in_hr=snow,
        load_weight_lbs=load_lbs,
    )
    return {
        "weather_risk": assessment.weather_risk,
        "load_adjusted_risk": assessment.load_adjusted_risk,
        "wind_risk": assessment.wind_risk,
        "rain_risk": assessment.rain_risk,
        "snow_risk": assessment.snow_risk,
        "load_adjustment": assessment.load_adjustment,
        "missing_fields": list(assessment.missing_fields),
    }


def _selected_conditions(
    series: Sequence[HourlyWeather], target: datetime
) -> dict[str, Any] | None:
    nearest = select_nearest_forecast(series, target)
    if nearest is None:
        return None
    return {
        "available": True,
        "forecast_time": nearest.time.isoformat(),
        "wind_mph": nearest.wind_mph,
        "rain_in_hr": nearest.rain_in_hr,
        "snow_in_hr": nearest.snow_in_hr,
        "precipitation_in_hr": nearest.precipitation_in_hr,
    }


def _checkpoint_baseline(checkpoint: WeatherCheckpoint) -> dict[str, Any]:
    return {
        "available": checkpoint.forecast_available,
        "forecast_time": checkpoint.forecast_time.isoformat()
        if checkpoint.forecast_time
        else None,
        "eta": checkpoint.eta.isoformat(),
        "wind_mph": checkpoint.wind_mph,
        "rain_in_hr": checkpoint.rain_in_hr,
        "snow_in_hr": checkpoint.snow_in_hr,
        "precipitation_in_hr": checkpoint.precipitation_in_hr,
        "weather_risk": checkpoint.weather_risk,
        "load_adjusted_risk": checkpoint.load_adjusted_risk,
        "wind_risk": checkpoint.wind_risk,
        "rain_risk": checkpoint.rain_risk,
        "snow_risk": checkpoint.snow_risk,
        "load_adjustment": checkpoint.load_adjustment or None,
        "missing_fields": checkpoint.missing_fields,
    }


def build_forecast_snapshot(
    *, analysis: RouteAnalysis, route: RouteOption, hour: int
) -> dict[str, Any]:
    if hour < 0 or hour > SNAPSHOT_MAX_HOURS:
        raise ValueError(f"hour must be between 0 and {SNAPSHOT_MAX_HOURS}")

    departure = _utc(analysis.departure_datetime)
    target_time = departure + timedelta(hours=hour)
    checkpoints = list(route.checkpoints.all())
    corridor_points, spacing_miles = corridor_grid_points(
        geometry=route.geometry,
        spacing_miles=settings.WEATHER_GRID_SPACING_MILES,
        cross_offsets_miles=(
            -settings.WEATHER_GRID_CROSS_OFFSET_MILES,
            0.0,
            settings.WEATHER_GRID_CROSS_OFFSET_MILES,
        ),
        max_points=settings.WEATHER_MAX_GRID_POINTS,
    )

    coordinates: list[tuple[float, float]] = [
        (point.lat, point.lon) for point in corridor_points
    ]
    for checkpoint in checkpoints:
        coordinates.append((checkpoint.lat, checkpoint.lon))

    series_by_coordinate, horizon = fetch_forecast_series(
        coordinates=coordinates,
        start=departure,
        end=departure + timedelta(hours=SNAPSHOT_MAX_HOURS),
    )

    grid: list[dict[str, Any]] = []
    for point in corridor_points:
        series = series_by_coordinate.get(_coord_key(point.lat, point.lon), [])
        selected = _selected_conditions(series, target_time)
        if selected is None:
            continue
        risk = _risk_from_values(
            wind=selected["wind_mph"],
            rain=selected["rain_in_hr"],
            snow=selected["snow_in_hr"],
            load_lbs=analysis.load_weight_lbs,
        )
        wind = selected["wind_mph"]
        precipitation = selected["precipitation_in_hr"]
        grid.append(
            {
                "lat": point.lat,
                "lon": point.lon,
                "distance_miles": point.route_distance_miles,
                "cross_offset_miles": point.cross_offset_miles,
                "forecast_time": selected["forecast_time"],
                "wind_mph": wind,
                "rain_in_hr": selected["rain_in_hr"],
                "snow_in_hr": selected["snow_in_hr"],
                "precipitation_in_hr": precipitation,
                # Normalised only for visual weighting. Raw provider values are
                # always returned above; the legend is driven by raw values.
                "wind_intensity": round(min((wind or 0.0) / 55.0, 1.0), 4),
                "precip_intensity": round(min((precipitation or 0.0) / 1.0, 1.0), 4),
                "risk": risk["load_adjusted_risk"],
            }
        )

    checkpoint_payload: list[dict[str, Any]] = []
    levels: list[str] = []
    available_count = 0
    winds: list[float] = []
    rains: list[float] = []
    snows: list[float] = []
    severe_count = 0
    no_travel_count = 0
    hazardous_count = 0

    for checkpoint in checkpoints:
        series = series_by_coordinate.get(_coord_key(checkpoint.lat, checkpoint.lon), [])
        selected = _selected_conditions(series, target_time)
        if selected is None:
            selected_forecast = {
                "available": False,
                "forecast_time": None,
                "wind_mph": None,
                "rain_in_hr": None,
                "snow_in_hr": None,
                "precipitation_in_hr": None,
                "weather_risk": RiskLevel.UNKNOWN,
                "load_adjusted_risk": RiskLevel.UNKNOWN,
                "wind_risk": RiskLevel.UNKNOWN,
                "rain_risk": RiskLevel.UNKNOWN,
                "snow_risk": RiskLevel.UNKNOWN,
                "load_adjustment": None,
                "missing_fields": ["wind_mph", "rain_in_hr", "snow_in_hr"],
            }
        else:
            available_count += 1
            risk = _risk_from_values(
                wind=selected["wind_mph"],
                rain=selected["rain_in_hr"],
                snow=selected["snow_in_hr"],
                load_lbs=analysis.load_weight_lbs,
            )
            selected_forecast = {**selected, **risk}
            level = risk["load_adjusted_risk"]
            levels.append(level)
            if level == RiskLevel.SEVERE:
                severe_count += 1
            if level == RiskLevel.NO_TRAVEL:
                no_travel_count += 1
            if level in {RiskLevel.HIGH, RiskLevel.SEVERE, RiskLevel.NO_TRAVEL}:
                hazardous_count += 1
            if selected["wind_mph"] is not None:
                winds.append(float(selected["wind_mph"]))
            if selected["rain_in_hr"] is not None:
                rains.append(float(selected["rain_in_hr"]))
            if selected["snow_in_hr"] is not None:
                snows.append(float(selected["snow_in_hr"]))

        checkpoint_payload.append(
            {
                "checkpoint_id": str(checkpoint.id),
                "sequence": checkpoint.sequence,
                "coordinates": {"lat": checkpoint.lat, "lon": checkpoint.lon},
                "distance_miles": round(checkpoint.distance_miles, 2),
                "represented_miles": round(checkpoint.represented_miles, 2),
                "eta": checkpoint.eta.isoformat(),
                "forecast": selected_forecast,
                "eta_assessment": _checkpoint_baseline(checkpoint),
            }
        )

    highest_risk = RiskLevel.UNKNOWN
    for level in levels:
        if RISK_ORDER.get(level, 0) > RISK_ORDER.get(highest_risk, 0):
            highest_risk = level

    coverage_pct = (
        round(100.0 * available_count / len(checkpoints), 1) if checkpoints else 0.0
    )
    available = bool(grid) or available_count > 0
    if available:
        note = (
            "Corridor forecast is shown at one absolute time selected by the scrubber. "
            "The saved route assessment uses each checkpoint's individual ETA. "
            "Wind and precipitation layers interpolate visually between actual Open-Meteo "
            f"sample locations; the underlying model grid is coarser than these points."
        )
        reason = ""
    else:
        reason = (
            f"No hourly forecast is available at {target_time.isoformat()} for this corridor. "
            f"Open-Meteo's available forecast window for this request extends through {horizon.isoformat()}. "
            "No synthetic values were substituted."
        )
        note = (
            "Open-Meteo provides hourly forecasts on a finite horizon. Selecting a time outside "
            "that horizon leaves weather fields unavailable rather than fabricated."
        )

    return {
        "analysis_id": str(analysis.id),
        "route_id": str(route.id),
        "route_label": route.label,
        "forecast_hour": hour,
        "requested_forecast_time": target_time.isoformat(),
        "forecast_time": target_time.isoformat(),
        "forecast_horizon_through": horizon.isoformat(),
        "available": available,
        "reason": reason,
        "interpretation": note,
        "provider": "Open-Meteo",
        "corridor": {
            "grid_points_returned": len(grid),
            "grid_points_requested": len(corridor_points),
            "checkpoint_count": len(checkpoints),
            "checkpoint_coverage_pct": coverage_pct,
            "spacing_miles": round(spacing_miles, 1),
            "cross_offsets_miles": [
                -settings.WEATHER_GRID_CROSS_OFFSET_MILES,
                0.0,
                settings.WEATHER_GRID_CROSS_OFFSET_MILES,
            ],
            "spatial_resolution_note": (
                "Open-Meteo forecast values are sampled at discrete coordinates roughly every "
                f"{round(spacing_miles, 1)} route miles across three lateral lanes "
                f"(±{settings.WEATHER_GRID_CROSS_OFFSET_MILES:.0f} mi). The visual layer interpolates "
                "between samples and is not a higher-resolution weather model."
            ),
        },
        "preview": {
            "highest_risk": highest_risk,
            "severe_checkpoint_count": severe_count,
            "no_travel_checkpoint_count": no_travel_count,
            "hazard_checkpoint_count": hazardous_count,
            "average_wind_mph": round(sum(winds) / len(winds), 1) if winds else None,
            "max_wind_mph": round(max(winds), 1) if winds else None,
            "max_rain_in_hr": round(max(rains), 3) if rains else None,
            "max_snow_in_hr": round(max(snows), 3) if snows else None,
            "checkpoint_coverage_pct": coverage_pct,
            "grid_coverage_pct": round(
                100.0 * len(grid) / len(corridor_points), 1
            )
            if corridor_points
            else 0.0,
        },
        "grid": grid,
        "checkpoints": checkpoint_payload,
    }

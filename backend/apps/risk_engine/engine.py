"""Deterministic, dependency-free weather and load risk classification."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Iterable

from .constants import (
    DANGEROUS_RISK_LEVELS,
    LOAD_HEAVY_LBS,
    LOAD_MEDIUM_LBS,
    RAIN_HIGH_UPPER_IN_HR,
    RAIN_MODERATE_IN_HR,
    RAIN_NO_TRAVEL_IN_HR,
    RAIN_SEVERE_UPPER_IN_HR,
    RISK_LEVELS,
    RISK_ORDER,
    RISK_SCORE,
    SNOW_HIGH_UPPER_IN_HR,
    SNOW_MODERATE_IN_HR,
    SNOW_NO_TRAVEL_IN_HR,
    SNOW_SEVERE_UPPER_IN_HR,
    WIND_HIGH_MPH,
    WIND_MODERATE_MPH,
    WIND_NO_TRAVEL_MPH,
    WIND_SEVERE_MPH,
    RiskLevel,
)

Number = int | float | None


def _validated(value: Number, field_name: str) -> float | None:
    if value is None:
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} must be numeric when provided") from exc
    if not math.isfinite(numeric):
        raise ValueError(f"{field_name} must be finite")
    if numeric < 0:
        raise ValueError(f"{field_name} cannot be negative")
    return numeric


def classify_wind(wind_mph: Number) -> str:
    value = _validated(wind_mph, "wind_mph")
    if value is None:
        return RiskLevel.UNKNOWN
    if value >= WIND_NO_TRAVEL_MPH:
        return RiskLevel.NO_TRAVEL
    if value >= WIND_SEVERE_MPH:
        return RiskLevel.SEVERE
    if value >= WIND_HIGH_MPH:
        return RiskLevel.HIGH
    if value >= WIND_MODERATE_MPH:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_rain(rain_in_hr: Number) -> str:
    value = _validated(rain_in_hr, "rain_in_hr")
    if value is None:
        return RiskLevel.UNKNOWN
    if value > RAIN_NO_TRAVEL_IN_HR:
        return RiskLevel.NO_TRAVEL
    if value > RAIN_SEVERE_UPPER_IN_HR:
        return RiskLevel.SEVERE
    if value > RAIN_HIGH_UPPER_IN_HR:
        return RiskLevel.HIGH
    if value >= RAIN_MODERATE_IN_HR:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_snow(snow_in_hr: Number) -> str:
    value = _validated(snow_in_hr, "snow_in_hr")
    if value is None:
        return RiskLevel.UNKNOWN
    if value > SNOW_NO_TRAVEL_IN_HR:
        return RiskLevel.NO_TRAVEL
    if value > SNOW_SEVERE_UPPER_IN_HR:
        return RiskLevel.SEVERE
    if value > SNOW_HIGH_UPPER_IN_HR:
        return RiskLevel.HIGH
    if value >= SNOW_MODERATE_IN_HR:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def max_risk(*levels: str) -> str:
    """Return the highest known category; UNKNOWN if nothing is known."""
    known = [level for level in levels if RISK_ORDER.get(level, 0) > 0]
    if not known:
        return RiskLevel.UNKNOWN
    return max(known, key=lambda level: RISK_ORDER[level])


def load_wind_adjustment(wind_mph: Number, load_weight_lbs: int | float) -> str | None:
    """Return the load-driven risk floor for wind, or None when no rule applies."""
    wind = _validated(wind_mph, "wind_mph")
    try:
        load = float(load_weight_lbs)
    except (TypeError, ValueError) as exc:
        raise ValueError("load_weight_lbs must be numeric") from exc
    if not math.isfinite(load) or load < 0:
        raise ValueError("load_weight_lbs must be a finite non-negative number")
    if wind is None:
        return None

    if wind >= WIND_NO_TRAVEL_MPH:
        return RiskLevel.NO_TRAVEL
    if wind >= WIND_SEVERE_MPH and load > LOAD_MEDIUM_LBS:
        return RiskLevel.NO_TRAVEL
    if wind >= WIND_HIGH_MPH and load > LOAD_HEAVY_LBS:
        return RiskLevel.SEVERE
    return None


@dataclass(frozen=True)
class RiskAssessment:
    wind_risk: str
    rain_risk: str
    snow_risk: str
    weather_risk: str
    load_adjusted_risk: str
    load_adjustment: str | None
    missing_fields: tuple[str, ...] = field(default_factory=tuple)

    @property
    def has_weather_data(self) -> bool:
        return self.weather_risk != RiskLevel.UNKNOWN

    @property
    def data_complete(self) -> bool:
        return not self.missing_fields

    @property
    def is_dangerous(self) -> bool:
        return self.load_adjusted_risk in DANGEROUS_RISK_LEVELS

    def as_dict(self) -> dict[str, object]:
        return {
            "wind_risk": self.wind_risk,
            "rain_risk": self.rain_risk,
            "snow_risk": self.snow_risk,
            "weather_risk": self.weather_risk,
            "load_adjusted_risk": self.load_adjusted_risk,
            "load_adjustment": self.load_adjustment,
            "missing_fields": list(self.missing_fields),
            "data_complete": self.data_complete,
        }


def evaluate_weather_risk(
    *,
    wind_mph: Number,
    rain_in_hr: Number,
    snow_in_hr: Number,
    load_weight_lbs: int | float,
) -> RiskAssessment:
    """Classify one forecast observation and apply the exact load rules.

    A missing weather value is represented by UNKNOWN for that factor. Other
    known factors still contribute to the combined risk; incomplete data is
    surfaced through ``missing_fields`` and must never be presented as a
    guarantee of safe conditions.
    """
    wind_risk = classify_wind(wind_mph)
    rain_risk = classify_rain(rain_in_hr)
    snow_risk = classify_snow(snow_in_hr)
    weather_risk = max_risk(wind_risk, rain_risk, snow_risk)
    adjustment = load_wind_adjustment(wind_mph, load_weight_lbs)
    load_adjusted = max_risk(weather_risk, adjustment) if adjustment else weather_risk

    missing = tuple(
        field_name
        for field_name, value in (
            ("wind_mph", wind_mph),
            ("rain_in_hr", rain_in_hr),
            ("snow_in_hr", snow_in_hr),
        )
        if value is None
    )

    return RiskAssessment(
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        weather_risk=weather_risk,
        load_adjusted_risk=load_adjusted,
        load_adjustment=adjustment,
        missing_fields=missing,
    )


def worst_risk(levels: Iterable[str]) -> str:
    return max_risk(*levels)


def risk_to_score(level: str) -> float | None:
    return RISK_SCORE.get(level)


def severity_rank(level: str) -> int:
    return RISK_ORDER.get(level, 0)


def risk_scale() -> tuple[str, ...]:
    return RISK_LEVELS

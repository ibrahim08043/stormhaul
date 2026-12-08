"""Single source of truth for STORMHAUL risk thresholds.

Boundary policy
---------------
Wind categories use half-open upper bounds:
  LOW [0, 25), MODERATE [25, 35), HIGH [35, 45), SEVERE [45, 55),
  NO TRAVEL [55, +inf).

Rain categories use inclusive dual boundaries as written in the product
specification ("0.10-0.25", "above 0.25-0.50", ...):
  LOW [0, 0.10), MODERATE [0.10, 0.25], HIGH (0.25, 0.50],
  SEVERE (0.50, 1.00], NO TRAVEL (1.00, +inf).

Snow categories use the same inclusive upper-bound convention:
  LOW [0, 0.5), MODERATE [0.5, 1.0], HIGH (1.0, 2.0],
  SEVERE (2.0, 3.0], NO TRAVEL (3.0, +inf).

These choices guarantee that every finite, non-negative value maps to exactly
one category and that adjacent categories never overlap.
"""

from __future__ import annotations

from enum import StrEnum


class RiskLevel(StrEnum):
    UNKNOWN = "UNKNOWN"
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    SEVERE = "SEVERE"
    NO_TRAVEL = "NO_TRAVEL"


RISK_LEVELS = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)

# UNKNOWN has no severity; it is excluded from numeric averages.
RISK_ORDER: dict[str, int] = {
    RiskLevel.UNKNOWN: 0,
    RiskLevel.LOW: 1,
    RiskLevel.MODERATE: 2,
    RiskLevel.HIGH: 3,
    RiskLevel.SEVERE: 4,
    RiskLevel.NO_TRAVEL: 5,
}

RISK_SCORE: dict[str, float] = {
    RiskLevel.LOW: 1.0,
    RiskLevel.MODERATE: 2.0,
    RiskLevel.HIGH: 3.0,
    RiskLevel.SEVERE: 4.0,
    RiskLevel.NO_TRAVEL: 5.0,
}

DANGEROUS_RISK_LEVELS = {RiskLevel.HIGH, RiskLevel.SEVERE, RiskLevel.NO_TRAVEL}

# Wind thresholds in mph.
WIND_MODERATE_MPH = 25.0
WIND_HIGH_MPH = 35.0
WIND_SEVERE_MPH = 45.0
WIND_NO_TRAVEL_MPH = 55.0

# Rain thresholds in inches per hour.
RAIN_MODERATE_IN_HR = 0.10
RAIN_HIGH_UPPER_IN_HR = 0.25
RAIN_SEVERE_UPPER_IN_HR = 0.50
RAIN_NO_TRAVEL_IN_HR = 1.00

# Snow thresholds in inches per hour.
SNOW_MODERATE_IN_HR = 0.5
SNOW_HIGH_UPPER_IN_HR = 1.0
SNOW_SEVERE_UPPER_IN_HR = 2.0
SNOW_NO_TRAVEL_IN_HR = 3.0

# Load-based wind rules, in pounds.
MAX_SUPPORTED_LOAD_LBS = 80_000
LOAD_HEAVY_LBS = 40_000
LOAD_MEDIUM_LBS = 30_000

CATEGORY_COLORS: dict[str, str] = {
    RiskLevel.LOW: "#58C98A",
    RiskLevel.MODERATE: "#FFC857",
    RiskLevel.HIGH: "#FF7138",
    RiskLevel.SEVERE: "#FF4D42",
    RiskLevel.NO_TRAVEL: "#A70F18",
    RiskLevel.UNKNOWN: "#6F7368",
}

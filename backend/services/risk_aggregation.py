"""Mileage-weighted risk aggregation for checkpoints and routes."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from apps.risk_engine.constants import (
    DANGEROUS_RISK_LEVELS,
    RISK_SCORE,
    RiskLevel,
)
from apps.risk_engine.engine import RiskAssessment, worst_risk


@dataclass(frozen=True)
class CheckpointRisk:
    represented_miles: float
    assessment: RiskAssessment


@dataclass(frozen=True)
class AggregatedRisk:
    low_miles: float
    moderate_miles: float
    high_miles: float
    severe_miles: float
    no_travel_miles: float
    unknown_miles: float
    average_risk_score: float | None
    forecast_coverage_pct: float
    highest_risk: str
    dangerous_checkpoint_count: int
    severe_checkpoint_count: int
    no_travel_checkpoint_count: int
    total_miles: float


def aggregate_checkpoint_risks(checkpoints: Sequence[CheckpointRisk]) -> AggregatedRisk:
    """Each checkpoint represents the route mileage defined by its midpoint
    segment. Risk miles are that segment's mileage, never a count of points."""
    buckets = {
        RiskLevel.LOW: 0.0,
        RiskLevel.MODERATE: 0.0,
        RiskLevel.HIGH: 0.0,
        RiskLevel.SEVERE: 0.0,
        RiskLevel.NO_TRAVEL: 0.0,
        RiskLevel.UNKNOWN: 0.0,
    }
    weighted_score = 0.0
    known_miles = 0.0
    total_miles = 0.0
    dangerous_count = 0
    severe_count = 0
    no_travel_count = 0
    levels: list[str] = []

    for checkpoint in checkpoints:
        miles = max(0.0, float(checkpoint.represented_miles))
        total_miles += miles
        level = checkpoint.assessment.load_adjusted_risk
        if level not in buckets:
            level = RiskLevel.UNKNOWN
        buckets[level] += miles
        levels.append(level)
        if level in RISK_SCORE:
            weighted_score += RISK_SCORE[level] * miles
            known_miles += miles
        if level in DANGEROUS_RISK_LEVELS:
            dangerous_count += 1
        if level == RiskLevel.SEVERE:
            severe_count += 1
        if level == RiskLevel.NO_TRAVEL:
            no_travel_count += 1

    return AggregatedRisk(
        low_miles=round(buckets[RiskLevel.LOW], 4),
        moderate_miles=round(buckets[RiskLevel.MODERATE], 4),
        high_miles=round(buckets[RiskLevel.HIGH], 4),
        severe_miles=round(buckets[RiskLevel.SEVERE], 4),
        no_travel_miles=round(buckets[RiskLevel.NO_TRAVEL], 4),
        unknown_miles=round(buckets[RiskLevel.UNKNOWN], 4),
        average_risk_score=round(weighted_score / known_miles, 4) if known_miles > 0 else None,
        forecast_coverage_pct=round(100.0 * known_miles / total_miles, 2)
        if total_miles > 0
        else 0.0,
        highest_risk=worst_risk(levels),
        dangerous_checkpoint_count=dangerous_count,
        severe_checkpoint_count=severe_count,
        no_travel_checkpoint_count=no_travel_count,
        total_miles=round(total_miles, 4),
    )

"""Deterministic route ranking and safety-language generation.

Ranking is lexicographic and safety-first:
  1. fewest SEVERE miles
  2. fewest HIGH miles
  3. lowest mileage-weighted average risk score
  4. shortest travel time
  5. route label/id only as a deterministic final tie-breaker

Travel time can never outrank a higher-priority safety metric.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence


@dataclass(frozen=True)
class RouteRankingInput:
    id: str
    label: str
    severe_miles: float
    high_miles: float
    average_risk_score: float | None
    duration_minutes: float
    low_miles: float = 0.0
    moderate_miles: float = 0.0
    no_travel_miles: float = 0.0
    unknown_miles: float = 0.0
    forecast_coverage_pct: float = 100.0
    severe_checkpoint_count: int = 0
    no_travel_checkpoint_count: int = 0
    dangerous_checkpoint_count: int = 0


@dataclass(frozen=True)
class Recommendation:
    ranked_ids: list[str]
    recommended_id: str
    statuses: dict[str, str]
    reasons: dict[str, str]
    explanation: str
    no_travel_warning: str
    forecast_warning: str


def _ranking_key(route: RouteRankingInput) -> tuple[float, float, float, float, str]:
    # Missing forecasts are sorted last on average risk rather than being
    # treated as favourable low-risk data. 99 is an ordering sentinel, never a
    # reported risk value.
    average = 99.0 if route.average_risk_score is None else float(route.average_risk_score)
    return (
        round(route.severe_miles, 4),
        round(route.high_miles, 4),
        round(average, 4),
        round(route.duration_minutes, 4),
        route.id,
    )


def _format_duration(minutes: float) -> str:
    total = max(0, round(minutes))
    hours, remaining = divmod(total, 60)
    if hours and remaining:
        return f"{hours} h {remaining} min"
    if hours:
        return f"{hours} h"
    return f"{remaining} min"


def recommend_routes(routes: Sequence[RouteRankingInput]) -> Recommendation:
    if not routes:
        raise ValueError("At least one route is required for recommendation.")

    ordered = sorted(routes, key=_ranking_key)
    recommended = ordered[0]
    ranked_ids = [route.id for route in ordered]
    statuses: dict[str, str] = {}
    reasons: dict[str, str] = {}
    for index, route in enumerate(ordered, start=1):
        if index == 1:
            statuses[route.id] = "RECOMMENDED"
            reasons[route.id] = (
                "Ranked first by fewest SEVERE miles, then fewest HIGH miles, "
                "then lowest mileage-weighted average risk, then shortest travel time."
            )
        else:
            statuses[route.id] = "ALTERNATIVE" if index == 2 else "NOT_RECOMMENDED"
            reasons[route.id] = f"Ranked {index} of {len(ordered)} under the mandated safety-first ordering."

    average_label = (
        f"{recommended.average_risk_score:.2f}"
        if recommended.average_risk_score is not None
        else "not scored"
    )
    explanation = (
        f"{recommended.label} is the top-ranked option under the mandated lexicographic rule: "
        f"fewest SEVERE miles ({recommended.severe_miles:.1f} mi), then fewest HIGH miles "
        f"({recommended.high_miles:.1f} mi), then lowest mileage-weighted average risk "
        f"({average_label}), then shortest travel time ({_format_duration(recommended.duration_minutes)}). "
        "Ranking identifies the least-risk available option; it is not a safety clearance."
    )

    no_travel_warnings: list[str] = []
    routes_with_no_travel = [route for route in ordered if route.no_travel_miles > 0.01]
    if len(routes_with_no_travel) == len(ordered) and ordered:
        total = recommended.no_travel_miles
        no_travel_warnings.append(
            "NO TRAVEL EXPOSURE ON EVERY ROUTE. The top-ranked option still includes "
            f"{total:.1f} mi of NO TRAVEL conditions. It is a least-risk option among unsafe "
            "alternatives and must not be dispatched as a safe route."
        )
    elif recommended.no_travel_miles > 0.01:
        no_travel_warnings.append(
            f"The top-ranked route includes {recommended.no_travel_miles:.1f} mi of NO TRAVEL "
            "exposure. Do not describe this route as safe; the recommendation is only the "
            "least-risk ordering among the available options."
        )
    else:
        for route in ordered[1:]:
            if route.no_travel_miles > 0.01:
                no_travel_warnings.append(
                    f"{route.label} includes {route.no_travel_miles:.1f} mi of NO TRAVEL exposure "
                    "and is not the recommended option. Any NO TRAVEL exposure is a serious "
                    "dispatch safety concern."
                )
                break

    forecast_warning = ""
    if recommended.forecast_coverage_pct < 99.95:
        forecast_warning = (
            f"Forecast coverage for {recommended.label} is {recommended.forecast_coverage_pct:.0f}%. "
            "Checkpoints without forecast data remain UNKNOWN and were not assigned synthetic "
            "weather values. Do not treat the ranking as a guarantee of safe conditions."
        )
    elif any(route.forecast_coverage_pct < 99.95 for route in ordered[1:]):
        forecast_warning = (
            "At least one alternative has incomplete forecast coverage. UNKNOWN checkpoints "
            "were not fabricated and are excluded from mileage-weighted risk averages."
        )

    return Recommendation(
        ranked_ids=ranked_ids,
        recommended_id=recommended.id,
        statuses=statuses,
        reasons=reasons,
        explanation=explanation,
        no_travel_warning=" ".join(no_travel_warnings),
        forecast_warning=forecast_warning,
    )

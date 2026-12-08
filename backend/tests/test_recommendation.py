from __future__ import annotations

from django.test import SimpleTestCase

from services.recommendation_service import RouteRankingInput, recommend_routes


def route(
    route_id: str,
    *,
    label: str | None = None,
    severe: float = 0,
    high: float = 0,
    average: float | None = 1.0,
    duration: float = 100,
    no_travel: float = 0,
    coverage: float = 100,
) -> RouteRankingInput:
    return RouteRankingInput(
        id=route_id,
        label=label or route_id.upper(),
        severe_miles=severe,
        high_miles=high,
        average_risk_score=average,
        duration_minutes=duration,
        no_travel_miles=no_travel,
        forecast_coverage_pct=coverage,
    )


class RecommendationPriorityTests(SimpleTestCase):
    def test_severe_miles_are_compared_before_high_miles(self):
        result = recommend_routes(
            [
                route("a", severe=2, high=0, duration=80),
                route("b", severe=0, high=100, duration=500),
            ]
        )
        self.assertEqual(result.recommended_id, "b")

    def test_high_miles_break_severe_tie_before_average_risk(self):
        result = recommend_routes(
            [
                route("a", severe=0, high=20, average=1.0, duration=40),
                route("b", severe=0, high=10, average=3.9, duration=500),
            ]
        )
        self.assertEqual(result.recommended_id, "b")

    def test_average_risk_breaks_first_two_ties(self):
        result = recommend_routes(
            [
                route("a", severe=0, high=5, average=2.8, duration=40),
                route("b", severe=0, high=5, average=2.7, duration=500),
            ]
        )
        self.assertEqual(result.recommended_id, "b")

    def test_duration_is_last_and_cannot_override_safety(self):
        result = recommend_routes(
            [
                route("fast-but-hazardous", severe=0, high=8, average=3.0, duration=4),
                route("slower-less-hazardous", severe=0, high=1, average=3.0, duration=500),
            ]
        )
        self.assertEqual(result.recommended_id, "slower-less-hazardous")

    def test_duration_breaks_complete_tie(self):
        result = recommend_routes(
            [
                route("slow", severe=1, high=2, average=2, duration=300),
                route("fast", severe=1, high=2, average=2, duration=200),
            ]
        )
        self.assertEqual(result.recommended_id, "fast")

    def test_ranking_is_deterministic_and_fully_exposed(self):
        routes = [
            route("c", severe=1, high=0, duration=90),
            route("a", severe=0, high=5, duration=100),
            route("b", severe=0, high=7, duration=80),
        ]
        first = recommend_routes(routes)
        second = recommend_routes(list(reversed(routes)))
        self.assertEqual(first.ranked_ids, ["a", "b", "c"])
        self.assertEqual(first.ranked_ids, second.ranked_ids)
        self.assertEqual(first.statuses["a"], "RECOMMENDED")
        self.assertEqual(first.statuses["b"], "ALTERNATIVE")
        self.assertEqual(first.statuses["c"], "NOT_RECOMMENDED")

    def test_missing_forecast_does_not_become_a_low_average(self):
        result = recommend_routes(
            [
                route("no-data", average=None, coverage=0, severe=0, high=0),
                route("scored", average=4.5, coverage=100, severe=0, high=0),
            ]
        )
        self.assertEqual(result.recommended_id, "scored")
        self.assertIn("UNKNOWN", result.forecast_warning)


class RecommendationSafetyTests(SimpleTestCase):
    def test_no_travel_on_every_route_never_called_safe(self):
        result = recommend_routes(
            [
                route("a", no_travel=3, severe=2),
                route("b", no_travel=8, severe=0),
            ]
        )
        self.assertIn("EVERY ROUTE", result.no_travel_warning)
        self.assertIn("must not be dispatched", result.no_travel_warning)
        self.assertIn("not a safety clearance", result.explanation)
        # The mandated first ranking key is SEVERE mileage, not a "safe" claim.
        self.assertEqual(result.recommended_id, "b")

    def test_recommended_route_with_no_travel_is_flagged(self):
        result = recommend_routes(
            [
                route("a", no_travel=2, severe=0),
                route("b", no_travel=0, severe=4, high=10),
            ]
        )
        self.assertEqual(result.recommended_id, "a")
        self.assertIn("top-ranked route includes", result.no_travel_warning)
        self.assertIn("Do not describe this route as safe", result.no_travel_warning)

    def test_alternative_no_travel_is_flagged_even_when_recommended_is_clean(self):
        result = recommend_routes(
            [
                route("a", severe=0, high=2),
                route("b", severe=2, no_travel=20),
            ]
        )
        self.assertIn("B", result.no_travel_warning)
        self.assertIn("not the recommended option", result.no_travel_warning)

    def test_incomplete_coverage_warns(self):
        result = recommend_routes(
            [route("a", coverage=73.4), route("b", coverage=100, severe=2)]
        )
        self.assertIn("73%", result.forecast_warning)
        self.assertIn("synthetic", result.forecast_warning)

    def test_requires_at_least_one_route(self):
        with self.assertRaises(ValueError):
            recommend_routes([])

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from django.test import TestCase

from apps.trips.models import RouteAnalysis, RouteOption, WeatherCheckpoint
from services.analysis_service import RouteAnalysisCommand, analyze_and_persist
from services.errors import WeatherError
from tests.providers import make_routing_outcome, make_weather_samples


def _future_departure() -> datetime:
    return (datetime.now(timezone.utc) + timedelta(days=2)).replace(
        hour=8, minute=0, second=0, microsecond=0
    )


def _command(**overrides) -> RouteAnalysisCommand:
    values = {
        "origin_name": "Chicago, IL",
        "origin_lat": 41.8781,
        "origin_lon": -87.6298,
        "destination_name": "Detroit, MI",
        "destination_lat": 42.3314,
        "destination_lon": -83.0458,
        "departure_datetime": _future_departure(),
        "load_weight_lbs": 45_000,
        "checkpoint_interval_miles": 50,
    }
    values.update(overrides)
    return RouteAnalysisCommand(**values)


class AnalysisOrchestrationTests(TestCase):
    @patch("services.analysis_service.sample_weather_at_times")
    @patch("services.analysis_service.routing_service.get_alternative_routes")
    def test_persists_routes_eta_weather_risk_and_recommendation(
        self, routing_mock, weather_mock
    ):
        routing_mock.return_value = make_routing_outcome(route_count=3)
        weather_mock.side_effect = lambda requests: make_weather_samples(requests)

        analysis = analyze_and_persist(_command())

        self.assertEqual(RouteAnalysis.objects.count(), 1)
        self.assertEqual(RouteOption.objects.count(), 3)
        self.assertTrue(WeatherCheckpoint.objects.exists())
        analysis.refresh_from_db()
        routes = list(analysis.routes.all())
        self.assertEqual(len(routes), 3)
        self.assertIsNotNone(analysis.recommended_route_id)
        recommended = next(route for route in routes if route.is_recommended)
        self.assertEqual(recommended.recommendation_status, "RECOMMENDED")
        self.assertEqual(recommended.label, "ROUTE C")
        self.assertEqual(analysis.ranking[0], str(recommended.id))
        self.assertIn("ROUTE C is the top-ranked option", analysis.recommendation_explanation)

        route_a = next(route for route in routes if route.label == "ROUTE A")
        route_b = next(route for route in routes if route.label == "ROUTE B")
        route_c = next(route for route in routes if route.label == "ROUTE C")
        self.assertGreater(route_a.no_travel_miles, 0)
        self.assertGreater(route_b.severe_miles, 0)
        self.assertEqual(route_c.severe_miles, 0)
        self.assertGreater(route_c.low_miles, 0)
        self.assertIsNotNone(route_c.average_risk_score)
        self.assertGreater(route_a.average_risk_score, route_c.average_risk_score)
        self.assertIn("NO TRAVEL", analysis.no_travel_warning)

        checkpoint = route_c.checkpoints.first()
        self.assertIsNotNone(checkpoint)
        self.assertTrue(checkpoint.forecast_available)
        self.assertEqual(checkpoint.wind_mph, 12.0)
        self.assertEqual(checkpoint.load_adjusted_risk, "LOW")
        self.assertGreaterEqual(checkpoint.eta, analysis.departure_datetime)
        self.assertGreater(checkpoint.represented_miles, 0)

        # Checkpoints are at their own ETAs; the departure time is not reused.
        etas = list(route_c.checkpoints.values_list("eta", flat=True))
        self.assertEqual(etas, sorted(etas))
        self.assertLess(etas[0], etas[-1])

    @patch("services.analysis_service.sample_weather_at_times")
    @patch("services.analysis_service.routing_service.get_alternative_routes")
    def test_provider_weather_outage_aborts_without_saving(
        self, routing_mock, weather_mock
    ):
        routing_mock.return_value = make_routing_outcome(route_count=2)
        weather_mock.side_effect = lambda requests: make_weather_samples(
            requests, unavailable=True
        )
        with self.assertRaises(WeatherError):
            analyze_and_persist(_command())
        self.assertEqual(RouteAnalysis.objects.count(), 0)
        self.assertEqual(RouteOption.objects.count(), 0)

    @patch("services.analysis_service.sample_weather_at_times")
    @patch("services.analysis_service.routing_service.get_alternative_routes")
    def test_only_real_two_routes_are_persisted(self, routing_mock, weather_mock):
        routing_mock.return_value = make_routing_outcome(route_count=2)
        weather_mock.side_effect = lambda requests: make_weather_samples(requests)
        analysis = analyze_and_persist(_command())
        self.assertEqual(analysis.routes.count(), 2)
        self.assertEqual(len(analysis.ranking), 2)
        self.assertTrue(any("2 genuinely distinct" in warning for warning in analysis.warnings))

    @patch("services.analysis_service.sample_weather_at_times")
    @patch("services.analysis_service.routing_service.get_alternative_routes")
    def test_checkpoint_limit_aborts_cleanly(self, routing_mock, weather_mock):
        outcome = make_routing_outcome(route_count=1)
        candidate = outcome.routes[0]
        routing_mock.return_value = outcome
        from services.routing_service import RoutingOutcome

        routing_mock.return_value = RoutingOutcome(
            routes=[
                candidate.__class__(
                    provider_route_id=candidate.provider_route_id,
                    geometry=candidate.geometry,
                    distance_miles=20_000,
                    duration_minutes=40_000,
                    label="ROUTE A",
                )
            ],
            provider_key=outcome.provider_key,
            provider_label=outcome.provider_label,
            is_fallback=outcome.is_fallback,
            warnings=[],
        )
        with self.assertRaises(Exception) as context:
            analyze_and_persist(_command(checkpoint_interval_miles=10))
        self.assertEqual(getattr(context.exception, "code", None), "analysis_validation_error")
        weather_mock.assert_not_called()
        self.assertEqual(RouteAnalysis.objects.count(), 0)

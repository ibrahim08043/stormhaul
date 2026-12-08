from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from services.errors import RoutingError
from services.geocoding_service import GeocodeResult
from tests.providers import make_routing_outcome, make_weather_samples


def _payload(**overrides):
    departure = (datetime.now(timezone.utc) + timedelta(days=2)).replace(
        hour=8, minute=0, second=0, microsecond=0
    )
    payload = {
        "origin": {"name": "Chicago, IL", "lat": 41.8781, "lon": -87.6298},
        "destination": {"name": "Detroit, MI", "lat": 42.3314, "lon": -83.0458},
        "departure_datetime": departure.isoformat(),
        "load_weight_lbs": 45000,
        "checkpoint_interval_miles": 50,
    }
    payload.update(overrides)
    return payload


class AcceptFlowApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def _create_analysis(self):
        routing = make_routing_outcome(3)
        with patch(
            "services.analysis_service.routing_service.get_alternative_routes",
            return_value=routing,
        ), patch(
            "services.analysis_service.sample_weather_at_times",
            side_effect=lambda requests: make_weather_samples(requests),
        ):
            response = self.client.post("/api/v1/routes/analyze/", _payload(), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def test_analyze_detail_checkpoints_and_recent_list(self):
        data = self._create_analysis()
        self.assertEqual(len(data["routes"]), 3)
        self.assertEqual(data["summary"]["route_count"], 3)
        self.assertEqual(
            data["recommendation"]["route_id"], data["summary"]["recommended_route_id"]
        )
        self.assertEqual(data["routes"][0]["rank"], 1)
        self.assertTrue(data["routes"][0]["is_recommended"])
        self.assertTrue(data["routes"][0]["checkpoints"])
        checkpoint = data["routes"][0]["checkpoints"][0]
        for field in (
            "sequence",
            "coordinates",
            "distance_miles",
            "eta",
            "wind_mph",
            "rain_in_hr",
            "snow_in_hr",
            "weather_risk",
            "load_adjusted_risk",
        ):
            self.assertIn(field, checkpoint)
        self.assertEqual(data["provider"]["weather"], "Open-Meteo hourly forecast")
        self.assertIn("routing_label", data["provider"])

        analysis_id = data["id"]
        detail = self.client.get(f"/api/v1/routes/{analysis_id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["id"], analysis_id)
        self.assertEqual(len(detail.data["routes"]), 3)

        checkpoints = self.client.get(f"/api/v1/routes/{analysis_id}/checkpoints/")
        self.assertEqual(checkpoints.status_code, 200)
        self.assertEqual(len(checkpoints.data["routes"]), 3)
        self.assertEqual(
            checkpoints.data["total_checkpoints"],
            data["summary"]["total_checkpoints"],
        )
        selected_route_id = data["routes"][2]["id"]
        filtered = self.client.get(
            f"/api/v1/routes/{analysis_id}/checkpoints/?route_id={selected_route_id}"
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(len(filtered.data["routes"]), 1)

        listing = self.client.get("/api/v1/routes/")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
        self.assertEqual(len(listing.data["results"]), 1)

    def test_dashboard_uses_persisted_data(self):
        self._create_analysis()
        response = self.client.get("/api/v1/dashboard/")
        self.assertEqual(response.status_code, 200)
        stats = response.data["stats"]
        self.assertEqual(stats["total_analyses"], 1)
        self.assertEqual(stats["total_routes_scored"], 3)
        self.assertGreaterEqual(stats["severe_weather_routes"], 1)
        self.assertGreaterEqual(stats["no_travel_routes"], 1)
        self.assertIsNotNone(stats["average_route_risk"])
        self.assertGreater(stats["active_weather_alerts"], 0)
        self.assertEqual(len(response.data["recent_analyses"]), 1)
        self.assertEqual(len(response.data["alerts"]), 6)
        self.assertGreater(response.data["risk_mileage"]["low"], 0)

    def test_weather_endpoint_validation_and_snapshot(self):
        data = self._create_analysis()
        route_id = data["routes"][1]["id"]
        invalid = self.client.get(
            f"/api/v1/routes/{data['id']}/weather/?hour=49&route_id={route_id}"
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(invalid.data["error"]["code"], "validation_error")

        fake_snapshot = {
            "analysis_id": data["id"],
            "route_id": route_id,
            "forecast_hour": 12,
            "available": True,
            "grid": [],
            "checkpoints": [],
        }
        with patch(
            "apps.weather.views.build_forecast_snapshot", return_value=fake_snapshot
        ) as snapshot_mock:
            response = self.client.get(
                f"/api/v1/routes/{data['id']}/weather/?hour=12&route_id={route_id}"
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["forecast_hour"], 12)
        self.assertEqual(snapshot_mock.call_args.kwargs["hour"], 12)

    def test_route_weather_defaults_to_recommended_route(self):
        data = self._create_analysis()
        with patch(
            "apps.weather.views.build_forecast_snapshot",
            return_value={"available": True, "grid": [], "checkpoints": []},
        ) as snapshot_mock:
            response = self.client.get(f"/api/v1/routes/{data['id']}/weather/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            str(snapshot_mock.call_args.kwargs["route"].id),
            data["recommendation"]["route_id"],
        )


class ApiValidationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_rejects_invalid_weight(self):
        for weight in (0, -1, 80_001):
            with self.subTest(weight=weight):
                response = self.client.post(
                    "/api/v1/routes/analyze/",
                    _payload(load_weight_lbs=weight),
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["error"]["code"], "validation_error")
                self.assertIn("details", response.data["error"])

    def test_rejects_invalid_interval_and_locations(self):
        response = self.client.post(
            "/api/v1/routes/analyze/",
            _payload(checkpoint_interval_miles=17),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        same_location = _payload(
            destination={"name": "Chicago loop", "lat": 41.879, "lon": -87.629}
        )
        response = self.client.post(
            "/api/v1/routes/analyze/", same_location, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("destination", response.data["error"]["details"])

    def test_rejects_past_departure(self):
        past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        response = self.client.post(
            "/api/v1/routes/analyze/",
            _payload(departure_datetime=past),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["error"]["code"], "validation_error")

    def test_provider_failure_is_an_explicit_502(self):
        with patch(
            "services.analysis_service.routing_service.get_alternative_routes",
            side_effect=RoutingError(
                "The routing provider timed out.",
                provider="osrm-public",
                code="routing_timeout",
            ),
        ):
            response = self.client.post(
                "/api/v1/routes/analyze/", _payload(), format="json"
            )
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.data["error"]["code"], "routing_timeout")
        self.assertEqual(response.data["error"]["details"]["provider"], "osrm-public")

    def test_unknown_analysis_returns_json_404(self):
        response = self.client.get(
            "/api/v1/routes/00000000-0000-0000-0000-000000000000/"
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.data["error"]["code"], "not_found")

    def test_geocode_search_and_validation(self):
        result = GeocodeResult(
            place_id="123",
            display_name="Chicago, Cook County, Illinois, United States",
            primary_name="Chicago",
            secondary_name="Cook County, Illinois, United States",
            lat=41.8781,
            lon=-87.6298,
            category="place",
            place_type="city",
            country_code="US",
        )
        with patch("apps.routing.views.search_locations", return_value=[result]):
            response = self.client.get("/api/v1/geocode/?q=Chicago&limit=5")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"][0]["primary_name"], "Chicago")
        self.assertEqual(response.data["provider"], "OpenStreetMap Nominatim")

        too_short = self.client.get("/api/v1/geocode/?q=C")
        self.assertEqual(too_short.status_code, 400)
        self.assertEqual(too_short.data["error"]["code"], "validation_error")

    def test_health_endpoint(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["checks"]["database"]["status"], "up")
        self.assertEqual(response.data["checks"]["weather"]["status"], "up")
        self.assertNotIn("ORS_API_KEY", response.content.decode())

    @override_settings(
        ROUTING_PROVIDER="osrm",
        ORS_API_KEY="",
        ALLOW_OSRM_FALLBACK=False,
    )
    def test_explicit_osrm_health_is_degraded_not_unconfigured(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "degraded")
        self.assertEqual(response.data["checks"]["routing"]["mode"], "osrm-public")
        self.assertEqual(response.data["checks"]["routing"]["status"], "up")

    @override_settings(
        ROUTING_PROVIDER="ors",
        ORS_API_KEY="",
        ALLOW_OSRM_FALLBACK=False,
    )
    def test_required_ors_without_key_is_not_ready(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["status"], "not_ready")
        self.assertEqual(response.data["checks"]["routing"]["mode"], "unconfigured")
        self.assertEqual(response.data["checks"]["routing"]["status"], "unconfigured")

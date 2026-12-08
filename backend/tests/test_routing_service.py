from __future__ import annotations

from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from services.errors import ConfigurationError, RoutingError
from services.routing_service import (
    RouteCandidate,
    _are_geometries_distinct,
    _deduplicate,
    get_alternative_routes,
)
from tests.providers import ALT_GEOMETRY, BASE_GEOMETRY, THIRD_GEOMETRY


def _candidate(geometry, index=0, distance=100):
    return RouteCandidate(
        provider_route_id=f"test-{index}",
        geometry=geometry,
        distance_miles=distance,
        duration_minutes=distance * 1.1,
    )


class DeduplicationTests(SimpleTestCase):
    def test_identical_geometry_is_not_an_alternative(self):
        first = _candidate(BASE_GEOMETRY, 0, 100)
        duplicate = _candidate(BASE_GEOMETRY, 1, 101)
        self.assertFalse(_are_geometries_distinct(first.geometry, duplicate.geometry))
        self.assertEqual(len(_deduplicate([first, duplicate])), 1)

    def test_distinct_geometry_is_preserved(self):
        first = _candidate(BASE_GEOMETRY, 0, 100)
        second = _candidate(ALT_GEOMETRY, 1, 118)
        third = _candidate(THIRD_GEOMETRY, 2, 125)
        self.assertTrue(_are_geometries_distinct(first.geometry, second.geometry))
        self.assertEqual(len(_deduplicate([first, second, third])), 3)


@override_settings(
    ROUTING_PROVIDER="auto",
    ORS_API_KEY="",
    ALLOW_OSRM_FALLBACK=True,
)
class ProviderSelectionTests(SimpleTestCase):
    @patch("services.routing_service._request_osrm")
    def test_osrm_fallback_is_labelled_and_warns_on_two_routes(self, osrm_mock):
        osrm_mock.return_value = [
            _candidate(BASE_GEOMETRY, 0, 110),
            _candidate(ALT_GEOMETRY, 1, 118),
        ]
        outcome = get_alternative_routes({"lat": 41.88, "lon": -87.63}, {"lat": 42.33, "lon": -83.05})
        self.assertEqual(len(outcome.routes), 3)
        self.assertEqual(outcome.provider_key, "osrm-public")
        self.assertTrue(outcome.is_fallback)
        self.assertTrue(any("public OSRM" in warning for warning in outcome.warnings))
        self.assertTrue(any("gentle variations" in warning for warning in outcome.warnings))
        self.assertEqual([route.label for route in outcome.routes], ["ROUTE A", "ROUTE B", "ROUTE C"])

    @override_settings(ALLOW_OSRM_FALLBACK=False)
    def test_missing_provider_configuration_is_not_hidden(self):
        with self.assertRaises(ConfigurationError) as context:
            get_alternative_routes({"lat": 41.88, "lon": -87.63}, {"lat": 42.33, "lon": -83.05})
        self.assertIn("ORS_API_KEY", context.exception.message)

    @override_settings(ORS_API_KEY="test-key", ROUTING_PROVIDER="auto")
    @patch("services.routing_service._request_osrm")
    @patch("services.routing_service._request_ors")
    def test_openrouteservice_is_preferred_when_key_is_configured(self, ors_mock, osrm_mock):
        ors_mock.return_value = [
            _candidate(BASE_GEOMETRY, 0, 110),
            _candidate(ALT_GEOMETRY, 1, 118),
            _candidate(THIRD_GEOMETRY, 2, 125),
        ]
        outcome = get_alternative_routes({"lat": 41.88, "lon": -87.63}, {"lat": 42.33, "lon": -83.05})
        self.assertEqual(outcome.provider_key, "openrouteservice")
        self.assertFalse(outcome.is_fallback)
        self.assertEqual(len(outcome.routes), 3)
        osrm_mock.assert_not_called()

    @override_settings(ORS_API_KEY="test-key", ROUTING_PROVIDER="auto")
    @patch("services.routing_service._request_osrm")
    @patch("services.routing_service._request_ors")
    def test_ors_failure_falls_back_with_explicit_warning(self, ors_mock, osrm_mock):
        ors_mock.side_effect = RoutingError("upstream failed", provider="openrouteservice")
        osrm_mock.return_value = [
            _candidate(BASE_GEOMETRY, 0, 110),
            _candidate(ALT_GEOMETRY, 1, 118),
        ]
        outcome = get_alternative_routes({"lat": 41.88, "lon": -87.63}, {"lat": 42.33, "lon": -83.05})
        self.assertEqual(outcome.provider_key, "osrm-public-fallback")
        self.assertTrue(any("fell back" in warning for warning in outcome.warnings))
        self.assertTrue(any("genuinely distinct route" in warning for warning in outcome.warnings))

    @override_settings(ORS_API_KEY="test-key", ROUTING_PROVIDER="auto", ALLOW_OSRM_FALLBACK=False)
    @patch("services.routing_service._request_ors")
    def test_ors_failure_propagates_when_fallback_is_disabled(self, ors_mock):
        ors_mock.side_effect = RoutingError("upstream failed", provider="openrouteservice")
        with self.assertRaises(RoutingError):
            get_alternative_routes({"lat": 41.88, "lon": -87.63}, {"lat": 42.33, "lon": -83.05})

    @override_settings(ROUTING_PROVIDER="osrm")
    @patch("services.routing_service._request_osrm")
    def test_explicit_osrm_configuration_is_reported(self, osrm_mock):
        osrm_mock.return_value = [_candidate(BASE_GEOMETRY, 0, 110)]
        outcome = get_alternative_routes({"lat": 41.88, "lon": -87.63}, {"lat": 42.33, "lon": -83.05})
        self.assertFalse(outcome.is_fallback)
        self.assertTrue(any("by configuration" in warning for warning in outcome.warnings))

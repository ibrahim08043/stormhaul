from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from django.test import TestCase

from apps.trips.models import RouteAnalysis, RouteOption, WeatherCheckpoint
from services.weather_map_service import build_forecast_snapshot
from tests.providers import BASE_GEOMETRY, series_for_coordinates


class WeatherSnapshotTests(TestCase):
    def setUp(self):
        self.departure = (datetime.now(timezone.utc) + timedelta(days=2)).replace(
            hour=8, minute=0, second=0, microsecond=0
        )
        self.analysis = RouteAnalysis.objects.create(
            origin_name="Chicago, IL",
            origin_lat=41.8781,
            origin_lon=-87.6298,
            destination_name="Detroit, MI",
            destination_lat=42.3314,
            destination_lon=-83.0458,
            departure_datetime=self.departure,
            load_weight_lbs=45_000,
            checkpoint_interval_miles=50,
            routing_provider="osrm-public",
            routing_provider_label="OSRM public demo",
            weather_provider="Open-Meteo hourly forecast",
        )
        self.route = RouteOption.objects.create(
            analysis=self.analysis,
            label="ROUTE A",
            sequence=1,
            geometry=BASE_GEOMETRY,
            distance_miles=110.0,
            duration_minutes=132.0,
            arrival_at=self.departure + timedelta(minutes=132),
            low_miles=110.0,
            average_risk_score=1.0,
            forecast_coverage_pct=100.0,
            checkpoint_count=2,
        )
        self.checkpoints = [
            WeatherCheckpoint.objects.create(
                route=self.route,
                sequence=1,
                lat=41.8781,
                lon=-87.6298,
                distance_miles=0,
                represented_miles=55,
                eta=self.departure,
                forecast_time=self.departure,
                forecast_available=True,
                wind_mph=10,
                rain_in_hr=0,
                snow_in_hr=0,
                weather_risk="LOW",
                load_adjusted_risk="LOW",
                wind_risk="LOW",
                rain_risk="LOW",
                snow_risk="LOW",
            ),
            WeatherCheckpoint.objects.create(
                route=self.route,
                sequence=2,
                lat=42.3314,
                lon=-83.0458,
                distance_miles=110,
                represented_miles=55,
                eta=self.departure + timedelta(minutes=132),
                forecast_time=self.departure + timedelta(hours=2),
                forecast_available=True,
                wind_mph=10,
                rain_in_hr=0,
                snow_in_hr=0,
                weather_risk="LOW",
                load_adjusted_risk="LOW",
                wind_risk="LOW",
                rain_risk="LOW",
                snow_risk="LOW",
            ),
        ]

    def test_slider_time_updates_corridor_and_checkpoint_preview(self):
        def fake_fetch(*, coordinates, start, end):
            return series_for_coordinates(coordinates, start, end), (
                datetime.now(timezone.utc) + timedelta(days=15)
            ).date()

        with patch(
            "services.weather_map_service.fetch_forecast_series", side_effect=fake_fetch
        ) as mocked:
            snapshot = build_forecast_snapshot(
                analysis=self.analysis, route=self.route, hour=12
            )

        self.assertEqual(mocked.call_count, 1)
        self.assertTrue(snapshot["available"])
        self.assertEqual(snapshot["forecast_hour"], 12)
        self.assertEqual(
            snapshot["requested_forecast_time"],
            (self.departure + timedelta(hours=12)).isoformat(),
        )
        self.assertGreater(len(snapshot["grid"]), 0)
        self.assertTrue(all("wind_mph" in point for point in snapshot["grid"]))
        self.assertTrue(all(0 <= point["wind_intensity"] <= 1 for point in snapshot["grid"]))
        self.assertEqual(len(snapshot["checkpoints"]), 2)
        for checkpoint in snapshot["checkpoints"]:
            self.assertTrue(checkpoint["forecast"]["available"])
            self.assertIsNotNone(checkpoint["forecast"]["wind_mph"])
            # Baseline saved assessment remains distinct and visible.
            self.assertEqual(checkpoint["eta_assessment"]["weather_risk"], "LOW")
            self.assertIn("interpretation", snapshot)
            self.assertIn("one absolute time", snapshot["interpretation"])
        self.assertEqual(snapshot["preview"]["checkpoint_coverage_pct"], 100.0)
        self.assertGreater(snapshot["preview"]["average_wind_mph"], 0)

    def test_snapshot_hour_outside_horizon_reports_no_data_honestly(self):
        def empty_fetch(*, coordinates, start, end):
            return {}, (datetime.now(timezone.utc) + timedelta(days=15)).date()

        with patch(
            "services.weather_map_service.fetch_forecast_series", side_effect=empty_fetch
        ):
            snapshot = build_forecast_snapshot(
                analysis=self.analysis, route=self.route, hour=48
            )
        self.assertFalse(snapshot["available"])
        self.assertEqual(snapshot["grid"], [])
        self.assertIn("No synthetic values", snapshot["reason"])
        self.assertTrue(all(not cp["forecast"]["available"] for cp in snapshot["checkpoints"]))
        self.assertEqual(snapshot["preview"]["highest_risk"], "UNKNOWN")

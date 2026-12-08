from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from services.weather_service import (
    HourlyWeather,
    _parse_location_hourly,
    fetch_forecast_series,
    select_nearest_forecast,
)


def _location_payload(times, *, wind_unit="km/h", precip_unit="mm", snow_unit="mm"):
    return {
        "hourly_units": {
            "time": "iso8601",
            "wind_speed_10m": wind_unit,
            "precipitation": precip_unit,
            "rain": precip_unit,
            "snowfall": snow_unit,
        },
        "hourly": {
            "time": times,
            "wind_speed_10m": [10.0 for _ in times],
            "precipitation": [2.54 for _ in times],
            "rain": [1.27 for _ in times],
            "snowfall": [5.08 for _ in times],
        },
    }


class WeatherUnitAndTimeTests(SimpleTestCase):
    def test_units_are_normalised_to_mph_and_inches(self):
        payload = _location_payload(["2026-12-07T00:00", "2026-12-07T01:00"])
        result = _parse_location_hourly(payload)
        self.assertEqual(len(result), 2)
        self.assertAlmostEqual(result[0].wind_mph, 6.21, places=2)
        self.assertAlmostEqual(result[0].rain_in_hr, 0.05, places=3)
        self.assertAlmostEqual(result[0].snow_in_hr, 0.2, places=3)
        self.assertAlmostEqual(result[0].precipitation_in_hr, 0.1, places=3)
        self.assertEqual(result[0].time.tzinfo, timezone.utc)

    def test_already_imperial_units_stay_unchanged(self):
        payload = _location_payload(
            ["2026-12-07T00:00"], wind_unit="mp/h", precip_unit="inch", snow_unit="inch"
        )
        payload["hourly"]["wind_speed_10m"] = [25.0]
        payload["hourly"]["rain"] = [0.2]
        payload["hourly"]["snowfall"] = [0.7]
        payload["hourly"]["precipitation"] = [0.9]
        result = _parse_location_hourly(payload)[0]
        self.assertEqual(result.wind_mph, 25)
        self.assertEqual(result.rain_in_hr, 0.2)
        self.assertEqual(result.snow_in_hr, 0.7)
        self.assertEqual(result.precipitation_in_hr, 0.9)

    def test_nearest_hour_and_tolerance(self):
        base = datetime(2026, 12, 7, 8, tzinfo=timezone.utc)
        series = [
            HourlyWeather(base, 10, 0, 0, 0),
            HourlyWeather(base + timedelta(hours=1), 20, 0, 0, 0),
        ]
        self.assertEqual(
            select_nearest_forecast(series, base + timedelta(minutes=10)).wind_mph,
            10,
        )
        self.assertEqual(
            select_nearest_forecast(series, base + timedelta(minutes=50)).wind_mph,
            20,
        )
        self.assertIsNone(
            select_nearest_forecast(series, base + timedelta(hours=3), tolerance_minutes=30)
        )
        self.assertIsNone(select_nearest_forecast([], base))


@override_settings(
    WEATHER_CACHE_SECONDS=60,
    WEATHER_FORECAST_DAYS=16,
    HTTP_CONNECT_TIMEOUT=1,
    HTTP_READ_TIMEOUT=1,
)
class WeatherBatchAndCacheTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_batches_coordinates_and_caches_series(self):
        now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        date_string = (now + timedelta(days=1)).date().isoformat()
        times = [f"{date_string}T{h:02d}:00" for h in range(24)]
        payload = [_location_payload(times) for _ in range(2)]
        response = Mock(status_code=200)
        response.json.return_value = payload
        with patch("services.weather_service.requests.get", return_value=response) as mocked:
            series, horizon = fetch_forecast_series(
                coordinates=[(41.8781, -87.6298), (42.3314, -83.0458)],
                start=now + timedelta(days=1),
                end=now + timedelta(days=1, hours=3),
            )
            self.assertEqual(len(series), 2)
            self.assertEqual(mocked.call_count, 1)
            params = mocked.call_args.kwargs["params"]
            self.assertIn(",", params["latitude"])
            self.assertEqual(params["timezone"], "GMT")
            self.assertIsNotNone(horizon)

            second, _ = fetch_forecast_series(
                coordinates=[(41.8781, -87.6298), (42.3314, -83.0458)],
                start=now + timedelta(days=1),
                end=now + timedelta(days=1, hours=3),
            )
            self.assertEqual(mocked.call_count, 1)
            self.assertEqual(len(second), 2)

    def test_outside_horizon_does_not_call_provider(self):
        target = datetime.now(timezone.utc) + timedelta(days=40)
        with patch("services.weather_service.requests.get") as mocked:
            series, horizon = fetch_forecast_series(
                coordinates=[(41.0, -87.0)],
                start=target,
                end=target + timedelta(hours=2),
            )
            self.assertEqual(series, {})
            self.assertLess(target.date(), target.date() + timedelta(days=1))
            mocked.assert_not_called()
            self.assertIsNotNone(horizon)

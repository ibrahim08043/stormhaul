from __future__ import annotations

import math

from django.test import SimpleTestCase

from apps.risk_engine.constants import RiskLevel
from apps.risk_engine.engine import (
    classify_rain,
    classify_snow,
    classify_wind,
    evaluate_weather_risk,
    load_wind_adjustment,
    max_risk,
)


class WindClassificationTests(SimpleTestCase):
    def test_every_boundary_maps_to_exactly_one_category(self):
        cases = [
            (0, RiskLevel.LOW),
            (24.999, RiskLevel.LOW),
            (25, RiskLevel.MODERATE),
            (34.999, RiskLevel.MODERATE),
            (35, RiskLevel.HIGH),
            (44.999, RiskLevel.HIGH),
            (45, RiskLevel.SEVERE),
            (54.999, RiskLevel.SEVERE),
            (55, RiskLevel.NO_TRAVEL),
            (100, RiskLevel.NO_TRAVEL),
        ]
        for value, expected in cases:
            with self.subTest(value=value):
                self.assertEqual(classify_wind(value), expected)

    def test_missing_and_invalid_values(self):
        self.assertEqual(classify_wind(None), RiskLevel.UNKNOWN)
        with self.assertRaises(ValueError):
            classify_wind(-0.01)
        with self.assertRaises(ValueError):
            classify_wind(math.nan)
        with self.assertRaises(ValueError):
            classify_wind(math.inf)


class RainClassificationTests(SimpleTestCase):
    def test_every_boundary_maps_to_exactly_one_category(self):
        cases = [
            (0, RiskLevel.LOW),
            (0.0999, RiskLevel.LOW),
            (0.10, RiskLevel.MODERATE),
            (0.25, RiskLevel.MODERATE),
            (0.2501, RiskLevel.HIGH),
            (0.50, RiskLevel.HIGH),
            (0.5001, RiskLevel.SEVERE),
            (1.00, RiskLevel.SEVERE),
            (1.0001, RiskLevel.NO_TRAVEL),
            (2.0, RiskLevel.NO_TRAVEL),
        ]
        for value, expected in cases:
            with self.subTest(value=value):
                self.assertEqual(classify_rain(value), expected)

    def test_missing_rain(self):
        self.assertEqual(classify_rain(None), RiskLevel.UNKNOWN)


class SnowClassificationTests(SimpleTestCase):
    def test_every_boundary_maps_to_exactly_one_category(self):
        cases = [
            (0, RiskLevel.LOW),
            (0.4999, RiskLevel.LOW),
            (0.5, RiskLevel.MODERATE),
            (1.0, RiskLevel.MODERATE),
            (1.0001, RiskLevel.HIGH),
            (2.0, RiskLevel.HIGH),
            (2.0001, RiskLevel.SEVERE),
            (3.0, RiskLevel.SEVERE),
            (3.0001, RiskLevel.NO_TRAVEL),
        ]
        for value, expected in cases:
            with self.subTest(value=value):
                self.assertEqual(classify_snow(value), expected)


class CombinedAndLoadTests(SimpleTestCase):
    def test_combined_risk_takes_most_severe_weather_factor(self):
        assessment = evaluate_weather_risk(
            wind_mph=10,
            rain_in_hr=0.30,
            snow_in_hr=0.8,
            load_weight_lbs=20_000,
        )
        self.assertEqual(assessment.wind_risk, RiskLevel.LOW)
        self.assertEqual(assessment.rain_risk, RiskLevel.HIGH)
        self.assertEqual(assessment.snow_risk, RiskLevel.MODERATE)
        self.assertEqual(assessment.weather_risk, RiskLevel.HIGH)
        self.assertEqual(assessment.load_adjusted_risk, RiskLevel.HIGH)

    def test_no_travel_wins_over_all_other_conditions(self):
        assessment = evaluate_weather_risk(
            wind_mph=56,
            rain_in_hr=1.4,
            snow_in_hr=3.4,
            load_weight_lbs=1,
        )
        self.assertEqual(assessment.load_adjusted_risk, RiskLevel.NO_TRAVEL)

    def test_exact_wind_and_load_rules(self):
        cases = [
            # (wind, load, expected adjusted, expected adjustment)
            (55, 0, RiskLevel.NO_TRAVEL, RiskLevel.NO_TRAVEL),
            (55, 80_000, RiskLevel.NO_TRAVEL, RiskLevel.NO_TRAVEL),
            (54.999, 30_000, RiskLevel.SEVERE, None),
            (54.999, 30_001, RiskLevel.NO_TRAVEL, RiskLevel.NO_TRAVEL),
            (45, 30_001, RiskLevel.NO_TRAVEL, RiskLevel.NO_TRAVEL),
            (45, 30_000, RiskLevel.SEVERE, None),
            (44.999, 40_001, RiskLevel.SEVERE, RiskLevel.SEVERE),
            (44.999, 40_000, RiskLevel.HIGH, None),
            (40, 80_000, RiskLevel.SEVERE, RiskLevel.SEVERE),
            (35, 40_001, RiskLevel.SEVERE, RiskLevel.SEVERE),
            (35, 40_000, RiskLevel.HIGH, None),
            (34.999, 80_000, RiskLevel.MODERATE, None),
            (0, 0, RiskLevel.LOW, None),
            (0, 80_000, RiskLevel.LOW, None),
        ]
        for wind, load, expected, adjustment in cases:
            with self.subTest(wind=wind, load=load):
                result = evaluate_weather_risk(
                    wind_mph=wind,
                    rain_in_hr=0,
                    snow_in_hr=0,
                    load_weight_lbs=load,
                )
                self.assertEqual(result.load_adjusted_risk, expected)
                self.assertEqual(result.load_adjustment, adjustment)

    def test_load_rule_never_downgrades(self):
        assessment = evaluate_weather_risk(
            wind_mph=36,
            rain_in_hr=0.6,
            snow_in_hr=0,
            load_weight_lbs=50_000,
        )
        self.assertEqual(assessment.weather_risk, RiskLevel.SEVERE)
        self.assertEqual(assessment.load_adjusted_risk, RiskLevel.SEVERE)

    def test_zero_and_maximum_supported_load(self):
        self.assertEqual(
            load_wind_adjustment(44, 80_000),
            RiskLevel.SEVERE,
        )
        self.assertIsNone(load_wind_adjustment(44, 0))
        self.assertEqual(
            evaluate_weather_risk(
                wind_mph=10, rain_in_hr=0, snow_in_hr=0, load_weight_lbs=80_000
            ).load_adjusted_risk,
            RiskLevel.LOW,
        )

    def test_missing_weather_is_unknown_not_low(self):
        all_missing = evaluate_weather_risk(
            wind_mph=None,
            rain_in_hr=None,
            snow_in_hr=None,
            load_weight_lbs=20_000,
        )
        self.assertEqual(all_missing.weather_risk, RiskLevel.UNKNOWN)
        self.assertEqual(all_missing.load_adjusted_risk, RiskLevel.UNKNOWN)
        self.assertFalse(all_missing.has_weather_data)
        self.assertFalse(all_missing.data_complete)
        self.assertEqual(
            set(all_missing.missing_fields),
            {"wind_mph", "rain_in_hr", "snow_in_hr"},
        )

    def test_partial_data_still_uses_known_hazards_but_is_incomplete(self):
        partial = evaluate_weather_risk(
            wind_mph=None,
            rain_in_hr=0.6,
            snow_in_hr=None,
            load_weight_lbs=20_000,
        )
        self.assertEqual(partial.weather_risk, RiskLevel.SEVERE)
        self.assertFalse(partial.data_complete)
        self.assertEqual(partial.missing_fields, ("wind_mph", "snow_in_hr"))

    def test_max_risk_ignores_unknown(self):
        self.assertEqual(
            max_risk(RiskLevel.UNKNOWN, RiskLevel.LOW, RiskLevel.HIGH),
            RiskLevel.HIGH,
        )
        self.assertEqual(max_risk(RiskLevel.UNKNOWN), RiskLevel.UNKNOWN)

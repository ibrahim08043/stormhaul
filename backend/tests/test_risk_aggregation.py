from __future__ import annotations

from django.test import SimpleTestCase

from apps.risk_engine.constants import RiskLevel
from apps.risk_engine.engine import evaluate_weather_risk
from services.risk_aggregation import CheckpointRisk, aggregate_checkpoint_risks


class RiskMileageAggregationTests(SimpleTestCase):
    def _assessment(self, wind=None, rain=0, snow=0, load=20_000):
        return evaluate_weather_risk(
            wind_mph=wind, rain_in_hr=rain, snow_in_hr=snow, load_weight_lbs=load
        )

    def test_uses_represented_mileage_instead_of_checkpoint_counts(self):
        checkpoints = [
            CheckpointRisk(10, self._assessment(wind=10)),
            CheckpointRisk(10, self._assessment(wind=36)),
            CheckpointRisk(10, self._assessment(wind=46)),
            CheckpointRisk(10, self._assessment(wind=58)),
            CheckpointRisk(10, evaluate_weather_risk(
                wind_mph=None, rain_in_hr=None, snow_in_hr=None, load_weight_lbs=10_000
            )),
        ]
        summary = aggregate_checkpoint_risks(checkpoints)
        self.assertEqual(summary.low_miles, 10)
        self.assertEqual(summary.high_miles, 10)
        self.assertEqual(summary.severe_miles, 10)
        self.assertEqual(summary.no_travel_miles, 10)
        self.assertEqual(summary.unknown_miles, 10)
        self.assertEqual(summary.total_miles, 50)
        self.assertEqual(summary.forecast_coverage_pct, 80)
        self.assertEqual(summary.dangerous_checkpoint_count, 3)
        self.assertEqual(summary.severe_checkpoint_count, 1)
        self.assertEqual(summary.no_travel_checkpoint_count, 1)
        self.assertEqual(summary.highest_risk, RiskLevel.NO_TRAVEL)
        self.assertEqual(summary.average_risk_score, 3.25)

    def test_unequal_segment_mileage_is_weighted(self):
        checkpoints = [
            CheckpointRisk(2.5, self._assessment(wind=10)),
            CheckpointRisk(95.0, self._assessment(wind=36)),
            CheckpointRisk(2.5, self._assessment(wind=46)),
        ]
        summary = aggregate_checkpoint_risks(checkpoints)
        self.assertAlmostEqual(
            summary.average_risk_score,
            (1 * 2.5 + 3 * 95 + 4 * 2.5) / 100,
            places=3,
        )
        self.assertEqual(summary.high_miles, 95)

    def test_load_adjustment_affects_mileage_buckets(self):
        checkpoints = [
            CheckpointRisk(
                25,
                self._assessment(wind=46, load=40_000),
            ),
            CheckpointRisk(
                25,
                self._assessment(wind=46, load=20_000),
            ),
        ]
        summary = aggregate_checkpoint_risks(checkpoints)
        self.assertEqual(summary.no_travel_miles, 25)
        self.assertEqual(summary.severe_miles, 25)

    def test_all_unknown_has_no_average(self):
        assessment = evaluate_weather_risk(
            wind_mph=None, rain_in_hr=None, snow_in_hr=None, load_weight_lbs=0
        )
        summary = aggregate_checkpoint_risks([CheckpointRisk(20, assessment)])
        self.assertIsNone(summary.average_risk_score)
        self.assertEqual(summary.forecast_coverage_pct, 0)
        self.assertEqual(summary.unknown_miles, 20)
        self.assertEqual(summary.highest_risk, RiskLevel.UNKNOWN)

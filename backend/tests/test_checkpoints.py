from __future__ import annotations

from datetime import datetime, timedelta, timezone

from django.test import SimpleTestCase

from services.checkpoint_service import (
    corridor_grid_points,
    generate_checkpoints,
    geometry_length_miles,
    haversine_miles,
)


class CheckpointGenerationTests(SimpleTestCase):
    def setUp(self):
        self.departure = datetime(2026, 12, 7, 8, 0, tzinfo=timezone.utc)
        self.geometry = {
            "type": "LineString",
            "coordinates": [[-87.6298, 41.8781], [-84.0, 42.0], [-83.0458, 42.3314]],
        }
        self.coords = [[41.8781, -87.6298], [42.0, -84.0], [42.3314, -83.0458]]
        self.total = geometry_length_miles(self.coords)

    def test_generates_interval_checkpoints_and_exact_endpoints(self):
        checkpoints = generate_checkpoints(
            geometry=self.geometry,
            total_distance_miles=self.total,
            duration_minutes=240,
            departure=self.departure,
            interval_miles=25,
        )
        self.assertGreater(len(checkpoints), 2)
        self.assertAlmostEqual(checkpoints[0].distance_miles, 0.0)
        self.assertAlmostEqual(checkpoints[-1].distance_miles, self.total, places=3)
        self.assertAlmostEqual(checkpoints[0].lat, 41.8781)
        self.assertAlmostEqual(checkpoints[0].lon, -87.6298)
        self.assertAlmostEqual(checkpoints[-1].lat, 42.3314)
        self.assertAlmostEqual(checkpoints[-1].lon, -83.0458)
        for first, second in zip(checkpoints[:-2], checkpoints[1:-1]):
            self.assertAlmostEqual(second.distance_miles - first.distance_miles, 25, places=2)

    def test_represented_segments_sum_to_route_distance(self):
        for interval in (10, 25, 50):
            with self.subTest(interval=interval):
                checkpoints = generate_checkpoints(
                    geometry=self.geometry,
                    total_distance_miles=self.total,
                    duration_minutes=240,
                    departure=self.departure,
                    interval_miles=interval,
                )
                self.assertAlmostEqual(
                    sum(item.represented_miles for item in checkpoints),
                    self.total,
                    places=3,
                )

    def test_eta_is_proportional_to_route_progress(self):
        checkpoints = generate_checkpoints(
            geometry=self.geometry,
            total_distance_miles=self.total,
            duration_minutes=240,
            departure=self.departure,
            interval_miles=50,
        )
        self.assertEqual(checkpoints[0].eta, self.departure)
        self.assertAlmostEqual(
            (checkpoints[-1].eta - self.departure).total_seconds(),
            240 * 60,
            delta=1,
        )
        middle = checkpoints[len(checkpoints) // 2]
        expected = self.departure + timedelta(
            minutes=240 * middle.distance_miles / self.total
        )
        self.assertAlmostEqual(
            (middle.eta - expected).total_seconds(), 0, delta=1
        )

    def test_checkpoints_follow_geometry_not_straight_line(self):
        geometry = {
            "type": "LineString",
            "coordinates": [[-100.0, 40.0], [-100.0, 41.0], [-99.0, 41.0]],
        }
        total = 2 * haversine_miles(40.0, -100.0, 41.0, -100.0)
        checkpoints = generate_checkpoints(
            geometry=geometry,
            total_distance_miles=total,
            duration_minutes=180,
            departure=self.departure,
            interval_miles=25,
        )
        near_corner = min(checkpoints, key=lambda cp: abs(cp.distance_miles - 90))
        self.assertGreater(near_corner.lat, 40.8)
        self.assertGreater(near_corner.lon, -100.0)
        # A straight-line sampler would cut the diagonal corner rather than
        # following both real geometry legs.

    def test_tiny_interval_still_terminates_at_destination(self):
        checkpoints = generate_checkpoints(
            geometry=self.geometry,
            total_distance_miles=self.total,
            duration_minutes=60,
            departure=self.departure,
            interval_miles=10,
        )
        self.assertAlmostEqual(checkpoints[-1].distance_miles, self.total, places=3)
        self.assertLessEqual(
            checkpoints[-1].distance_miles - checkpoints[-2].distance_miles,
            10.001,
        )


class CorridorGridTests(SimpleTestCase):
    def test_grid_stays_within_cap_and_has_real_offsets(self):
        geometry = {
            "type": "LineString",
            "coordinates": [[-87.6298, 41.8781], [-84.0, 42.0], [-83.0458, 42.3314]],
        }
        points, spacing = corridor_grid_points(
            geometry=geometry,
            spacing_miles=20,
            cross_offsets_miles=(-18, 0, 18),
            max_points=80,
        )
        self.assertLessEqual(len(points), 80)
        self.assertGreater(spacing, 0)
        self.assertEqual(len({(p.lat, p.lon) for p in points}), len(points))
        self.assertTrue(any(point.cross_offset_miles != 0 for point in points))
        self.assertTrue(all(point.route_distance_miles >= 0 for point in points))

"""Loader and data-schema tests for Phase 1 (standard library unittest)."""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import loader  # noqa: E402


class DataFileTests(unittest.TestCase):
    def test_data_is_valid(self):
        self.assertEqual(loader.validate_data(), [])

    def test_counts_are_in_range(self):
        data = loader.load_all()
        self.assertGreaterEqual(len(data["stops"]), 35)
        self.assertLessEqual(len(data["stops"]), 45)
        self.assertGreaterEqual(len(data["routes"]), 5)
        self.assertLessEqual(len(data["routes"]), 8)
        modes = {r["mode"] for r in data["routes"]}
        self.assertEqual(modes, {"bus", "shared_auto"})

    def test_route_stops_and_minutes_line_up(self):
        data = loader.load_all()
        for route in data["routes"]:
            self.assertEqual(len(route["minutes_between_stops"]), len(route["stop_ids"]) - 1, route["id"])
            for stop_id in route["stop_ids"]:
                self.assertIn(stop_id, data["stops_by_id"], f"{route['id']} uses unknown stop {stop_id}")

    def test_unique_ids(self):
        data = loader.load_all()
        self.assertEqual(len(data["stops_by_id"]), len(data["stops"]))
        self.assertEqual(len(data["routes_by_id"]), len(data["routes"]))

    def test_every_record_has_a_data_type(self):
        data = loader.load_all()
        for record in data["stops"] + data["routes"]:
            self.assertIn(record["data_type"], ("real", "demo"))
            if record["data_type"] == "real":
                self.assertTrue(record.get("source"), record["id"])
                self.assertTrue(record.get("checked_on"), record["id"])

    def test_demo_records_are_detected(self):
        data = loader.load_all()
        for record in data["stops"] + data["routes"]:
            self.assertTrue(loader.is_demo(record))


class ValidationTests(unittest.TestCase):
    def test_real_stop_without_source_is_rejected(self):
        data = loader.load_all()
        stop = copy.deepcopy(data["stops"][0])
        stop["data_type"] = "real"
        stop["source"] = ""
        problems = loader.validate_stops([stop])
        self.assertTrue(any("need a source" in p for p in problems), problems)

    def test_real_stop_without_date_is_rejected(self):
        data = loader.load_all()
        stop = copy.deepcopy(data["stops"][0])
        stop["data_type"] = "real"
        stop["checked_on"] = ""
        problems = loader.validate_stops([stop])
        self.assertTrue(any("checked_on" in p for p in problems), problems)

    def test_real_stop_with_source_and_date_is_accepted(self):
        data = loader.load_all()
        stop = copy.deepcopy(data["stops"][0])
        stop["data_type"] = "real"
        stop["source"] = "Example official stop list"
        stop["checked_on"] = "2026-12-30"
        self.assertEqual(loader.validate_stops([stop]), [])
        self.assertFalse(loader.is_demo(stop))

    def test_unknown_stop_in_route_is_rejected(self):
        data = loader.load_all()
        route = copy.deepcopy(data["routes"][0])
        route["stop_ids"][1] = "nowhere_stop"
        problems = loader.validate_routes([route], set(data["stops_by_id"]))
        self.assertTrue(any("unknown stop id" in p for p in problems), problems)

    def test_wrong_minutes_length_is_rejected(self):
        data = loader.load_all()
        route = copy.deepcopy(data["routes"][0])
        route["minutes_between_stops"] = route["minutes_between_stops"][:-1]
        problems = loader.validate_routes([route], set(data["stops_by_id"]))
        self.assertTrue(any("minutes_between_stops" in p for p in problems), problems)

    def test_bad_wheelchair_value_is_rejected(self):
        data = loader.load_all()
        stop = copy.deepcopy(data["stops"][0])
        stop["wheelchair"] = "maybe"
        problems = loader.validate_stops([stop])
        self.assertTrue(any("wheelchair" in p for p in problems), problems)

    def test_bad_service_time_is_rejected(self):
        data = loader.load_all()
        route = copy.deepcopy(data["routes"][0])
        route["first_service"] = "25:99"
        problems = loader.validate_routes([route], set(data["stops_by_id"]))
        self.assertTrue(any("first_service" in p for p in problems), problems)

    def test_missing_file_raises_data_error(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(loader.DataError):
                loader.load_stops(Path(folder) / "stops.json")


class DistanceTests(unittest.TestCase):
    def test_haversine_zero(self):
        self.assertEqual(loader.haversine_m(19.878, 75.307, 19.878, 75.307), 0)

    def test_haversine_one_degree_latitude(self):
        metres = loader.haversine_m(0.0, 0.0, 1.0, 0.0)
        self.assertAlmostEqual(metres, 111195, delta=500)

    def test_walking_distance_applies_factor(self):
        straight = loader.haversine_m(19.889, 75.366, 19.893, 75.369)
        walked = loader.walking_meters(19.889, 75.366, 19.893, 75.369, 1.3)
        self.assertEqual(walked, round(straight * 1.3))

    def test_stops_near_limits_and_sorts(self):
        data = loader.load_all()
        mit = data["stops_by_id"]["mit_college"]
        near = loader.stops_near(data["stops"], mit["lat"], mit["lng"], 1000, 1.3)
        self.assertTrue(near)
        self.assertEqual(near[0][0]["id"], "mit_college")
        self.assertEqual(near[0][1], 0)
        metres = [m for _, m in near]
        self.assertEqual(metres, sorted(metres))
        self.assertTrue(all(m <= 1000 for m in metres))

    def test_stops_near_respects_small_limit(self):
        data = loader.load_all()
        mit = data["stops_by_id"]["mit_college"]
        near = loader.stops_near(data["stops"], mit["lat"], mit["lng"], 100, 1.3)
        self.assertEqual([s["id"] for s, _ in near], ["mit_college"])


if __name__ == "__main__":
    unittest.main()

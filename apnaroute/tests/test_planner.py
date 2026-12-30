"""Journey planner tests for Phase 2 (standard library unittest)."""
import copy
import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import loader  # noqa: E402
import planner  # noqa: E402


def minutes(hhmm: str) -> int:
    hour, minute = hhmm.split(":")
    return int(hour) * 60 + int(minute)


class PlannerTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = loader.load_all()
        cls.config = cls.data["config"]

    def plan(self, **request):
        request.setdefault("time", "08:00")
        request.setdefault("profile", "student")
        return planner.plan_journey(self.data, request)

    @staticmethod
    def every_option(result: dict) -> list[dict]:
        options = list(result["options"])
        options += list((result.get("highlight_options") or {}).values())
        return options

    @staticmethod
    def find(result: dict, predicate):
        for option in PlannerTestCase.every_option(result):
            if predicate(option):
                return option
        return None

    @staticmethod
    def ride_legs(option: dict) -> list[dict]:
        return [leg for leg in option["legs"] if leg["type"] == "ride"]


class DirectAndComboTests(PlannerTestCase):
    def test_direct_bus_on_r1(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", budget=25)
        option = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["type"] == "ride"
                           and o["legs"][0]["route_id"] == "r1" and o["legs"][0]["to_id"] == "mit_college")
        self.assertIsNotNone(option, "R1 direct to MIT College should exist with budget 25")
        self.assertEqual(option["depart"], "08:00")
        self.assertEqual(option["arrive"], "08:25")
        self.assertEqual(option["time_min"], 25)
        self.assertEqual(option["fare"], 22)  # 10 + 6 extra stops x 2
        self.assertEqual(option["walking_m"], 0)
        self.assertEqual(option["transfers"], 0)
        self.assertEqual(option["wheelchair"], "yes")
        self.assertEqual(option["data_status"], "demo")
        leg = option["legs"][0]
        self.assertEqual(leg["mode"], "bus")
        self.assertEqual(leg["from"], "Railway Station")
        self.assertEqual(leg["to"], "MIT College")
        self.assertEqual(leg["minutes"], 25)
        self.assertEqual(leg["wait_min"], 0)
        self.assertTrue(leg["wait_estimated"])
        self.assertEqual(leg["stops"], 10)
        self.assertEqual(leg["wheelchair"], "yes")
        self.assertEqual(leg["data_type"], "demo")
        self.assertTrue(leg["source"])

    def test_shared_auto_direct_route(self):
        result = self.plan(from_id="railway_station", to_id="city_chowk", budget=25)
        option = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["type"] == "ride"
                           and o["legs"][0]["route_id"] == "s1" and o["legs"][0]["to_id"] == "city_chowk")
        self.assertIsNotNone(option, "S1 shared auto direct should exist")
        self.assertEqual(option["depart"], "08:00")  # the requested leave time
        self.assertEqual(option["arrive"], "08:18")
        self.assertEqual(option["time_min"], 18)  # 6 min wait + 12 min ride
        self.assertEqual(option["fare"], 20)  # 12 + 2 extra stops x 4
        self.assertEqual(option["walking_m"], 0)
        self.assertEqual(option["transfers"], 0)
        leg = option["legs"][0]
        self.assertEqual(leg["mode"], "shared_auto")
        self.assertEqual(leg["depart"], "08:06")
        self.assertEqual(leg["wait_min"], 6)
        self.assertNotEqual(option["wheelchair"], "yes")
        self.assertEqual(option["wheelchair"], "no")  # City Chowk is marked 'no' in demo data

    def test_transfer_between_two_buses(self):
        result = self.plan(from_id="cbs", to_id="mit_college", budget=30)
        option = self.find(result, lambda o: len(self.ride_legs(o)) == 2
                           and self.ride_legs(o)[0]["route_id"] == "r4" and self.ride_legs(o)[0]["to_id"] == "cidco"
                           and self.ride_legs(o)[1]["route_id"] == "r1" and self.ride_legs(o)[1]["to_id"] == "mit_college")
        self.assertIsNotNone(option, "R4 then R1 transfer at CIDCO should exist")
        self.assertEqual(option["transfers"], 1)
        self.assertEqual(option["fare"], 24)  # R4 14 + R1 10
        self.assertEqual(option["walking_m"], 0)
        self.assertEqual(option["wheelchair"], "yes")
        rides = self.ride_legs(option)
        self.assertGreaterEqual(minutes(rides[1]["depart"]), minutes(rides[0]["arrive"]))
        self.assertEqual(option["depart"], "08:00")
        self.assertEqual(option["arrive"], rides[1]["arrive"])

    def test_fare_rule_on_r3_to_airport(self):
        result = self.plan(from_id="railway_station", to_id="airport", budget=50, profile="tourist")
        option = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["type"] == "ride"
                           and o["legs"][0]["route_id"] == "r3" and o["legs"][0]["to_id"] == "airport")
        self.assertIsNotNone(option)
        self.assertEqual(option["fare"], 16)  # 7 stops: 10 + 3 x 2
        self.assertEqual(option["arrive"], "08:28")
        self.assertEqual(option["wheelchair"], "unknown")  # R3 vehicle access is unknown
        self.assertEqual(option["data_status"], "demo")

    def test_walk_only_option(self):
        result = self.plan(from_id="cbs", to_id="gulmandi", budget=0, time="10:00")
        self.assertIsNone(result["failure"])
        self.assertEqual(len(result["options"]), 1)
        option = result["options"][0]
        self.assertEqual([leg["type"] for leg in option["legs"]], ["walk"])
        expected = loader.walking_meters(self.data["stops_by_id"]["cbs"]["lat"], self.data["stops_by_id"]["cbs"]["lng"],
                                         self.data["stops_by_id"]["gulmandi"]["lat"], self.data["stops_by_id"]["gulmandi"]["lng"], 1.3)
        self.assertEqual(option["walking_m"], expected)
        self.assertEqual(option["fare"], 0)
        self.assertEqual(option["time_min"], math.ceil(expected / 75))
        self.assertEqual(option["transfers"], 0)
        self.assertEqual(option["wheelchair"], "unknown")
        self.assertEqual(option["data_status"], "demo")
        self.assertTrue(option["legs"][0]["estimated"])
        self.assertIn("recommended", option["badges"])
        self.assertIn("only_option", [r["code"] for r in option["reasons"]])
        self.assertAlmostEqual(option["walking_m"], loader.haversine_m(19.876, 75.343, 19.877, 75.339) * 1.3, delta=1)

    def test_on_demand_auto_only_option(self):
        result = self.plan(from_id="railway_station", to_id="mgm_hospital", budget=200, profile="elderly")
        option = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["type"] == "auto")
        self.assertIsNotNone(option, "Auto-only should be offered for a 5 km trip")
        leg = option["legs"][0]
        straight = loader.haversine_m(self.data["stops_by_id"]["railway_station"]["lat"], self.data["stops_by_id"]["railway_station"]["lng"],
                                      self.data["stops_by_id"]["mgm_hospital"]["lat"], self.data["stops_by_id"]["mgm_hospital"]["lng"])
        expected_fare = round(25 + max(0.0, straight / 1000 - 1.5) * 12)
        self.assertEqual(option["fare"], expected_fare)
        self.assertEqual(leg["minutes"], math.ceil(straight / 250))
        self.assertEqual(leg["wait_min"], 2)
        self.assertEqual(leg["wheelchair"], "unknown")
        self.assertEqual(option["wheelchair"], "unknown")
        self.assertEqual(option["data_status"], "demo")
        self.assertEqual(option["transfers"], 0)
        self.assertEqual(option["walking_m"], 0)

    def test_short_trip_has_no_auto_only_option(self):
        result = self.plan(from_id="cbs", to_id="gandhi_maidan", budget=500, profile="student")
        self.assertIsNone(self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["type"] == "auto"))
        self.assertIsNotNone(self.find(result, lambda o: [leg["type"] for leg in o["legs"]] == ["walk"]))

    def test_bus_then_auto_combo(self):
        result = self.plan(from_id="railway_station", to_id="mgm_hospital", budget=200, profile="elderly")
        option = self.find(result, lambda o: [leg["type"] for leg in o["legs"]] == ["ride", "auto"])
        self.assertIsNotNone(option, "Ride then auto combo should exist")
        self.assertEqual(option["transfers"], 1)
        self.assertEqual(option["wheelchair"], "unknown")  # auto access is unknown
        self.assertEqual(option["walking_m"], 0)
        self.assertTrue(option["legs"][0]["wait_estimated"])

    def test_auto_then_bus_combo_exists(self):
        plans = planner.generate_plans(self.data, "railway_station", "mit_college", 300)
        plan = next((p for p in plans if [s["kind"] for s in p] == ["auto", "ride"]), None)
        self.assertIsNotNone(plan, "Auto then ride combo should be generated")
        scheduled = planner.schedule_plan(plan, 8 * 60, "leave", self.data)
        self.assertIsNotNone(scheduled)
        option = planner.make_option(scheduled["legs"], self.data, scheduled["depart_min"], scheduled["arrive_min"])
        self.assertEqual([leg["type"] for leg in option["legs"]], ["auto", "ride"])
        self.assertEqual(option["transfers"], 1)
        self.assertEqual(option["walking_m"], 0)
        self.assertEqual(option["wheelchair"], "unknown")
        self.assertEqual(option["legs"][0]["depart"], "08:02")


class LimitsAndTimesTests(PlannerTestCase):
    def test_student_default_budget_is_twenty(self):
        result = self.plan(from_id="railway_station", to_id="mit_college")
        self.assertIsNone(result["failure"])
        self.assertEqual(result["request"]["budget"], 20)
        self.assertEqual(result["request"]["max_walk"], 1000)
        self.assertGreater(result["total_valid"], 0)
        for option in result["options"]:
            self.assertLessEqual(option["fare"], 20)
            self.assertLessEqual(option["walking_m"], 1000)
        self.assertEqual(result["options"][0]["fare"], 20)
        self.assertIn("recommended", result["options"][0]["badges"])
        self.assertEqual(result["options"][0]["data_status"], "demo")
        self.assertTrue(result["options"][0]["reasons"])

    def test_budget_limit_excludes_expensive_options(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", budget=20)
        self.assertIsNone(result["failure"])
        for option in self.every_option(result):
            self.assertLessEqual(option["fare"], 20)

    def test_walk_limit_excludes_long_walks(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", profile="wheelchair", budget=200)
        self.assertIsNone(result["failure"])
        for option in self.every_option(result):
            self.assertLessEqual(option["walking_m"], 100)

    def test_budget_failure_shows_limit_and_closest(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", budget=3)
        self.assertEqual(result["total_valid"], 0)
        self.assertEqual(result["options"], [])
        self.assertIsNone(result["highlights"])
        failure = result["failure"]
        self.assertIsNotNone(failure)
        self.assertGreater(failure["budget_over"], 0)
        self.assertEqual(failure["walking_over"], 0)
        self.assertIn("budget", failure["message"])
        self.assertIn("₹3", failure["message"])
        self.assertIsNotNone(failure["closest"])
        self.assertEqual(failure["closest"]["id"], "closest")
        self.assertGreater(failure["closest"]["fare"], 3)
        self.assertEqual(failure["closest"]["fare"], 20)  # the cheapest option is the closest one

    def test_both_limits_failure_message(self):
        result = self.plan(from_id="cbs", to_id="gandhi_maidan", profile="elderly", budget=9, max_walk=50, time="10:00")
        self.assertEqual(result["total_valid"], 0)
        failure = result["failure"]
        self.assertGreater(failure["budget_over"], 0)
        self.assertGreater(failure["walking_over"], 0)
        self.assertIn("budget", failure["message"])
        self.assertIn("walking limit", failure["message"])
        self.assertIsNotNone(failure["closest"])

    def test_no_service_after_last_bus(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", time="23:30")
        self.assertEqual(result["total_valid"], 0)
        failure = result["failure"]
        self.assertGreater(failure["service_failed"], 0)
        self.assertIsNone(failure["closest"])
        self.assertIn("No service", failure["message"])

    def test_no_service_before_first_bus_arrive_by(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", time="05:30", time_type="arrive", budget=50)
        self.assertEqual(result["total_valid"], 0)
        failure = result["failure"]
        self.assertIsNotNone(failure)
        self.assertIsNone(failure["closest"])
        self.assertIn("No service", failure["message"])

    def test_arrive_by_options_arrive_on_time(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", time="09:00", time_type="arrive", budget=30)
        self.assertIsNone(result["failure"])
        self.assertGreater(result["total_valid"], 0)
        target = minutes("09:00")
        for option in self.every_option(result):
            self.assertLessEqual(minutes(option["arrive"]), target, option["arrive"])
            self.assertLess(minutes(option["depart"]), minutes(option["arrive"]))
            self.assertEqual(option["time_min"], minutes(option["arrive"]) - minutes(option["depart"]))

    def test_arrive_by_uses_latest_useful_departure(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", time="09:00", time_type="arrive", budget=30)
        option = self.find(result, lambda o: len(self.ride_legs(o)) == 1 and self.ride_legs(o)[0]["to_id"] == "cidco"
                           and self.ride_legs(o)[0]["route_id"] == "r1" and o["walking_m"] > 0)
        self.assertIsNotNone(option)
        self.assertEqual(option["depart"], "08:15")
        self.assertEqual(option["arrive"], "08:47")

    def test_leave_at_depart_time_matches_request(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", time="08:10", budget=30)
        for option in self.every_option(result):
            self.assertEqual(option["depart"], "08:10")

    def test_waiting_uses_frequency_grid(self):
        result = self.plan(from_id="railway_station", to_id="city_chowk", time="08:00", budget=25)
        option = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["route_id"] == "s1")
        leg = option["legs"][0]
        route = self.data["routes_by_id"]["s1"]
        self.assertEqual((minutes(leg["depart"]) - minutes(route["first_service"])) % route["frequency_min"], 0)
        self.assertGreaterEqual(minutes(leg["depart"]), minutes(route["first_service"]))
        self.assertLessEqual(minutes(leg["depart"]), minutes(route["last_service"]))
        self.assertEqual(leg["wait_min"], 6)
        self.assertLess(leg["wait_min"], route["frequency_min"])
        self.assertEqual(leg["wait_min"], minutes(leg["depart"]) - minutes(option["depart"]))

    def test_highlights_are_real_minimums(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", budget=25)
        highlights = result["highlights"]
        self.assertEqual(set(highlights), {"cheapest", "fastest", "least_walking"})
        options = result["options"]
        for option in options:
            self.assertLessEqual(highlights["cheapest"]["fare"], option["fare"])
            self.assertLessEqual(highlights["fastest"]["time_min"], option["time_min"])
            self.assertLessEqual(highlights["least_walking"]["walking_m"], option["walking_m"])
        top_ids = {o["id"] for o in options}
        for name, marker in (("cheapest", "cheapest"), ("fastest", "fastest"), ("least_walking", "least_walking")):
            hid = highlights[name]["id"]
            if hid in top_ids:
                option = next(o for o in options if o["id"] == hid)
                self.assertIn(marker, option["badges"])
            else:
                self.assertIn(name, result["highlight_options"])
                self.assertEqual(highlights[name]["fare"], result["highlight_options"][name]["fare"])

    def test_cheapest_fastest_least_walking_on_railway_to_city_chowk(self):
        result = self.plan(from_id="railway_station", to_id="city_chowk", budget=20)
        self.assertEqual(result["options"][0]["fare"], 10)
        self.assertIn("cheapest", result["options"][0]["badges"])
        s1_direct = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["route_id"] == "s1")
        self.assertIsNotNone(s1_direct)
        self.assertEqual(result["highlights"]["fastest"]["time_min"], 18)
        self.assertEqual(result["highlights"]["least_walking"]["walking_m"], 0)
        self.assertEqual(result["highlights"]["least_walking"]["fare"], 20)


class ProfileTests(PlannerTestCase):
    def ranked(self, profile, **extra):
        request = dict(from_id="railway_station", to_id="mit_college", time="08:00", budget=35, profile=profile)
        request.update(extra)
        return self.plan(**request)

    def test_student_ranks_fare_then_time(self):
        result = self.ranked("student")
        options = result["options"]
        self.assertEqual(len(options), 3)
        fares = [o["fare"] for o in options]
        self.assertEqual(fares, sorted(fares))
        self.assertEqual(options[0]["fare"], min(fares))
        same_fare_times = [o["time_min"] for o in options if o["fare"] == options[0]["fare"]]
        self.assertEqual(same_fare_times, sorted(same_fare_times))
        self.assertEqual(result["profile"]["ranking"], ["fare", "time"])

    def test_elderly_ranks_walking_then_transfers_then_time(self):
        result = self.ranked("elderly")
        options = result["options"]
        walks = [o["walking_m"] for o in options]
        self.assertEqual(walks, sorted(walks))
        self.assertEqual(options[0]["walking_m"], 0)
        self.assertEqual(result["profile"]["ranking"], ["walking", "transfers", "time"])
        for earlier, later in zip(options, options[1:]):
            if earlier["walking_m"] == later["walking_m"]:
                self.assertLessEqual(earlier["transfers"], later["transfers"])
                if earlier["transfers"] == later["transfers"]:
                    self.assertLessEqual(earlier["time_min"], later["time_min"])

    def test_wheelchair_ranks_verified_access(self):
        result = self.ranked("wheelchair")
        options = result["options"]
        rank = {"yes": 0, "unknown": 1, "no": 2}
        ranks = [rank[o["wheelchair"]] for o in options]
        self.assertEqual(ranks, sorted(ranks))
        self.assertEqual(options[0]["wheelchair"], "yes")
        self.assertLessEqual(options[0]["walking_m"], 100)
        self.assertEqual(result["profile"]["ranking"], ["verified_access", "transfers", "walking"])
        for earlier, later in zip(options, options[1:]):
            if earlier["wheelchair"] == later["wheelchair"]:
                self.assertLessEqual(earlier["transfers"], later["transfers"])

    def test_tourist_prefers_fewest_legs_then_landmarks(self):
        result = self.ranked("tourist")
        options = result["options"]
        legs = [o["legs_count"] for o in options]
        self.assertEqual(legs, sorted(legs))
        self.assertEqual(options[0]["legs_count"], min(legs))
        self.assertEqual(result["profile"]["ranking"], ["fewest_legs", "landmarks", "time"])
        for earlier, later in zip(options, options[1:]):
            if earlier["legs_count"] == later["legs_count"]:
                self.assertGreaterEqual(earlier["landmark_stops"], later["landmark_stops"])

    def test_profiles_give_different_best_journeys(self):
        student = self.ranked("student")["options"][0]
        elderly = self.ranked("elderly")["options"][0]
        wheelchair = self.ranked("wheelchair")["options"][0]
        self.assertNotEqual((student["fare"], student["walking_m"]), (elderly["fare"], elderly["walking_m"]))
        self.assertEqual(student["walking_m"], 708)
        self.assertEqual(elderly["walking_m"], 0)
        self.assertEqual(wheelchair["wheelchair"], "yes")

    def test_priority_less_walking_overrides_ranking(self):
        result = self.ranked("student", priority="walking")
        self.assertEqual(result["profile"]["ranking"][0], "walking")
        self.assertEqual(result["options"][0]["walking_m"], 0)
        walks = [o["walking_m"] for o in result["options"]]
        self.assertEqual(walks, sorted(walks))

    def test_priority_fare_for_elderly(self):
        result = self.ranked("elderly", priority="fare")
        fares = [o["fare"] for o in result["options"]]
        self.assertEqual(fares, sorted(fares))

    def test_unknown_vehicle_access_is_never_yes(self):
        result = self.plan(from_id="cbs", to_id="deolai_chowk", budget=25)
        option = self.find(result, lambda o: len(o["legs"]) == 1 and o["legs"][0]["type"] == "ride"
                           and o["legs"][0]["route_id"] == "r2" and o["legs"][0]["from_id"] == "cbs")
        self.assertIsNotNone(option)
        self.assertEqual(option["wheelchair"], "unknown")

    def test_unknown_stop_access_pulls_journey_to_unknown(self):
        result = self.plan(from_id="railway_station", to_id="mit_college", budget=25, profile="wheelchair", max_walk=1000)
        for option in self.every_option(result):
            if option["wheelchair"] == "yes":
                self.assertTrue(self.ride_legs(option))
                for leg in self.ride_legs(option):
                    self.assertEqual(leg["wheelchair"], "yes")
                self.assertFalse([leg for leg in option["legs"] if leg["type"] == "auto"])

    def test_wheelchair_s1_direct_is_not_accessible(self):
        result = self.plan(from_id="railway_station", to_id="city_chowk", budget=25, profile="wheelchair")
        self.assertIsNone(result["failure"])
        self.assertTrue(result["options"])
        for option in self.every_option(result):
            self.assertNotEqual(option["wheelchair"], "yes")
        self.assertTrue(any(o["wheelchair"] == "no" for o in result["options"]))


class OptionStructureTests(PlannerTestCase):
    REQUESTS = [
        dict(from_id="railway_station", to_id="mit_college", time="08:00", profile="student", budget=35),
        dict(from_id="cbs", to_id="mit_college", time="08:00", profile="student", budget=30),
        dict(from_id="railway_station", to_id="city_chowk", time="08:00", profile="student", budget=25),
        dict(from_id="railway_station", to_id="mgm_hospital", time="08:00", profile="elderly", budget=200),
        dict(from_id="railway_station", to_id="mit_college", time="09:00", time_type="arrive", profile="wheelchair", budget=30),
    ]

    def test_every_option_is_internally_consistent(self):
        for request in self.REQUESTS:
            result = self.plan(**request)
            self.assertIsNone(result["failure"], request)
            self.assertTrue(result["options"], request)
            self.assertLessEqual(len(result["options"]), 3)
            self.assertGreaterEqual(result["total_valid"], len(result["options"]))
            for index, option in enumerate(result["options"]):
                self.assertEqual(option["id"], f"o{index + 1}")
                legs = option["legs"]
                self.assertTrue(legs)
                self.assertEqual(option["arrive"], legs[-1]["arrive"])
                self.assertEqual(option["time_min"], minutes(option["arrive"]) - minutes(option["depart"]))
                self.assertEqual(option["time_min"], sum(leg["minutes"] for leg in legs) + sum(leg.get("wait_min", 0) for leg in legs))
                self.assertEqual(option["fare"], sum(leg.get("fare", 0) for leg in legs))
                self.assertEqual(option["walking_m"], sum(leg["meters"] for leg in legs if leg["type"] == "walk"))
                services = [leg for leg in legs if leg["type"] in ("ride", "auto")]
                self.assertEqual(option["transfers"], max(0, len(services) - 1))
                self.assertEqual(option["legs_count"], len(legs))
                self.assertIn(option["wheelchair"], ("yes", "unknown", "no"))
                self.assertEqual(option["data_status"], "demo")
                self.assertTrue(option["reasons"])
                for reason in option["reasons"]:
                    self.assertIn("code", reason)
                    self.assertIn("text", reason)
                    self.assertTrue(reason["text"])
                prev_arrive = minutes(option["depart"])
                for leg in legs:
                    dep, arr = minutes(leg["depart"]), minutes(leg["arrive"])
                    self.assertEqual(arr - dep, leg["minutes"])
                    self.assertGreaterEqual(dep, prev_arrive)
                    if leg["type"] == "walk":
                        self.assertEqual(dep, prev_arrive)
                        self.assertTrue(leg["estimated"])
                        self.assertEqual(leg["minutes"], math.ceil(leg["meters"] / 75))
                        self.assertEqual(leg["data_type"], "demo")
                    elif leg["type"] == "ride":
                        self.assertEqual(dep - prev_arrive, leg["wait_min"])
                        self.assertTrue(leg["wait_estimated"])
                        route = self.data["routes_by_id"][leg["route_id"]]
                        self.assertGreaterEqual(dep, minutes(route["first_service"]))
                        self.assertLessEqual(dep, minutes(route["last_service"]))
                        self.assertEqual((dep - minutes(route["first_service"])) % route["frequency_min"], 0)
                        self.assertIn(leg["wheelchair"], ("yes", "unknown", "no"))
                        self.assertEqual(leg["data_type"], "demo")
                        self.assertIn(leg["mode"], ("bus", "shared_auto"))
                    elif leg["type"] == "auto":
                        self.assertEqual(dep - prev_arrive, 2)
                        self.assertEqual(leg["wheelchair"], "unknown")
                        self.assertEqual(leg["data_type"], "demo")
                    prev_arrive = arr
                if option["wheelchair"] == "yes":
                    self.assertTrue(services)
                    self.assertFalse([leg for leg in legs if leg["type"] == "auto"])
                    self.assertTrue(all(leg["wheelchair"] == "yes" for leg in services))

    def test_leave_at_options_start_at_requested_time(self):
        for request in self.REQUESTS[:4]:
            result = self.plan(**request)
            for option in result["options"]:
                self.assertEqual(option["depart"], request["time"], request)

    def test_results_are_json_ready(self):
        import json
        result = self.plan(from_id="railway_station", to_id="mit_college", budget=35)
        text = json.dumps(result)
        self.assertIn('"options"', text)
        self.assertIn('"data_status": "demo"', text)

    def test_data_not_mutated(self):
        before = copy.deepcopy(self.data["stops"])
        self.plan(from_id="railway_station", to_id="mit_college", budget=35)
        self.assertEqual(self.data["stops"], before)


class ValidationTests(PlannerTestCase):
    def assertBad(self, request, part):
        with self.assertRaises(planner.PlannerError) as ctx:
            planner.plan_journey(self.data, request)
        self.assertIn(part.lower(), str(ctx.exception).lower())

    def test_unknown_from_stop(self):
        self.assertBad({"from_id": "mars", "to_id": "mit_college"}, "starting stop")

    def test_unknown_to_stop(self):
        self.assertBad({"from_id": "railway_station", "to_id": "mars"}, "destination")

    def test_same_stop(self):
        self.assertBad({"from_id": "cbs", "to_id": "cbs"}, "same")

    def test_bad_time(self):
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "time": "25:99"}, "time")
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "time": "9"}, "time")

    def test_bad_profile(self):
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "profile": "astronaut"}, "unknown profile")

    def test_bad_time_type(self):
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "time_type": "teleport"}, "time_type")

    def test_bad_budget_and_walk(self):
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "budget": -5}, "budget")
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "budget": "20"}, "budget")
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "max_walk": -1}, "walking")

    def test_bad_priority(self):
        self.assertBad({"from_id": "cbs", "to_id": "gulmandi", "priority": "scenic"}, "priority")

    def test_missing_from(self):
        self.assertBad({}, "starting stop")

    def test_defaults_and_aliases(self):
        result = planner.plan_journey(self.data, {"from": "cbs", "to": "gulmandi"})
        self.assertEqual(result["request"]["time"], "09:00")
        self.assertEqual(result["request"]["time_type"], "leave")
        self.assertEqual(result["request"]["profile"], "student")
        self.assertEqual(result["request"]["budget"], 20)
        self.assertEqual(result["request"]["max_walk"], 1000)

    def test_single_digit_hour_is_normalized(self):
        result = planner.plan_journey(self.data, {"from_id": "cbs", "to_id": "gulmandi", "time": "8:05"})
        self.assertEqual(result["request"]["time"], "08:05")
        self.assertEqual(result["options"][0]["depart"], "08:05")


if __name__ == "__main__":
    unittest.main()

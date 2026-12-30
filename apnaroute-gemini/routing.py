"""ApnaRoute graph-based multimodal route engine.

The transport network comes from the SQLite database (seeded from
data/transport.json). Stops are nodes. Ride edges connect stops on the same
route; walking edges connect nearby stops. A bounded simple-path search
evaluates candidate journeys against real schedules and fare rules, then ranks
them for several objectives (cheapest, fastest, least walking, fewest
transfers, most accessible, balanced/profile match).

Nothing here invents stops, schedules or fares. Every number comes from the
database. Fares and coordinates are DEMO / ESTIMATED data.
"""
from __future__ import annotations

import hashlib
import json
import math
from collections import defaultdict

from db import DATA_FILE, load_dataset

WALK_SPEED_M_PER_MIN = 80.0
WALK_ROAD_FACTOR = 1.25
RIDE_ROAD_FACTOR = 1.3
WALK_EDGE_MAX_M = 1200
PRIVATE_SPEED_KMH = {"private_auto": 25.0, "taxi": 28.0}
OBJECTIVES = ["balanced", "cheapest", "fastest", "least_walking", "fewest_transfers", "accessible"]
MAX_EXPANSIONS = 40000


def hm_to_min(value: str | None) -> int | None:
    if not isinstance(value, str):
        return None
    parts = value.strip().split(":")
    if len(parts) != 2:
        return None
    try:
        h, m = int(parts[0]), int(parts[1])
    except ValueError:
        return None
    if h < 0 or h > 23 or m < 0 or m > 59:
        return None
    return h * 60 + m


def min_to_hm(total: int) -> str:
    t = int(total) % 1440
    return f"{t // 60:02d}:{t % 60:02d}"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def load_network(conn) -> dict:
    """Build the routing network from the database."""
    stops = {}
    for r in conn.execute("SELECT * FROM stops ORDER BY name"):
        d = dict(r)
        try:
            d["aliases"] = json.loads(d.get("aliases") or "[]")
        except ValueError:
            d["aliases"] = []
        stops[d["id"]] = d

    vehicles_by_route = defaultdict(list)
    for r in conn.execute("SELECT * FROM vehicles"):
        d = dict(r)
        if d.get("route_id"):
            vehicles_by_route[d["route_id"]].append(d)

    schedules = {}
    for r in conn.execute("SELECT * FROM vehicle_schedules"):
        schedules[r["route_id"]] = dict(r)

    routes = {}
    for r in conn.execute("SELECT * FROM routes"):
        d = dict(r)
        seq = []
        for rs in conn.execute(
            "SELECT rs.stop_id, rs.seq, rs.minutes_from_start, s.lat, s.lon, s.name "
            "FROM route_stops rs JOIN stops s ON s.id = rs.stop_id "
            "WHERE rs.route_id = ? ORDER BY rs.seq",
            (d["id"],),
        ):
            seq.append(dict(rs))
        d["stops"] = seq
        d["schedule"] = schedules.get(d["id"])
        d["vehicle"] = (vehicles_by_route.get(d["id"]) or [None])[0]
        routes[d["id"]] = d

    operators = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM transport_operators")}
    modes = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM transport_modes")}
    fare_rules = [dict(r) for r in conn.execute("SELECT * FROM fare_rules")]

    try:
        dataset = load_dataset(DATA_FILE)
        profiles = {p["id"]: p for p in dataset.get("profiles", [])}
    except (OSError, ValueError, KeyError):
        profiles = {}

    net = {
        "stops": stops,
        "routes": routes,
        "schedules": schedules,
        "operators": operators,
        "modes": modes,
        "fare_rules": fare_rules,
        "profiles": profiles,
        "edges": {},
        "neighbors": {},
    }
    net["edges"] = build_edges(net)
    return net


def fare_for(net: dict, mode_id: str, route_id: str | None, segments: int, km: float) -> int:
    if mode_id == "walk":
        return 0
    rule = None
    for r in net["fare_rules"]:
        if route_id and r.get("route_id") == route_id:
            rule = r
            break
    if rule is None:
        for r in net["fare_rules"]:
            if r.get("route_id") is None and r.get("mode_id") == mode_id:
                rule = r
                break
    if rule is None:
        return 0
    raw = float(rule["base_fare"]) + float(rule["per_stop_fare"]) * segments + float(rule["per_km_fare"]) * km
    fare = int(raw + 0.5)
    fare = max(int(round(rule["min_fare"])), fare)
    if rule.get("max_fare") is not None:
        fare = min(int(round(rule["max_fare"])), fare)
    return fare


def build_edges(net: dict) -> dict:
    edges = defaultdict(list)
    stops = net["stops"]
    for route in net["routes"].values():
        seq = route["stops"]
        for i in range(len(seq)):
            for j in range(i + 1, len(seq)):
                a, b = seq[i], seq[j]
                km = haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]) * RIDE_ROAD_FACTOR
                minutes = max(1, int(b["minutes_from_start"]) - int(a["minutes_from_start"]))
                segments = j - i
                fare = fare_for(net, route["mode_id"], route["id"], segments, km)
                for x, y in ((a, b), (b, a)):
                    edges[x["stop_id"]].append({
                        "type": "ride",
                        "from": x["stop_id"],
                        "to": y["stop_id"],
                        "route_id": route["id"],
                        "mode_id": route["mode_id"],
                        "minutes": minutes,
                        "km": round(km, 2),
                        "segments": segments,
                        "fare": fare,
                        "wait": 0,
                        "vehicle": route.get("vehicle"),
                    })

    # Walking connections between nearby stops. These are stop connections, not
    # arbitrary links between unrelated stops.
    ids = list(stops.keys())
    for i, a_id in enumerate(ids):
        a = stops[a_id]
        for b_id in ids[i + 1:]:
            b = stops[b_id]
            direct = haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
            meters = int(round(direct * 1000 * WALK_ROAD_FACTOR))
            if 0 < meters <= WALK_EDGE_MAX_M:
                minutes = max(1, int(math.ceil(meters / WALK_SPEED_M_PER_MIN)))
                edges[a_id].append({"type": "walk", "from": a_id, "to": b_id, "meters": meters, "minutes": minutes, "fare": 0})
                edges[b_id].append({"type": "walk", "from": b_id, "to": a_id, "meters": meters, "minutes": minutes, "fare": 0})
    return edges


def private_edge(net: dict, mode_id: str, origin: str, dest: str) -> dict:
    a, b = net["stops"][origin], net["stops"][dest]
    km = haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]) * RIDE_ROAD_FACTOR
    minutes = max(3, int(math.ceil(km / PRIVATE_SPEED_KMH.get(mode_id, 25.0) * 60)))
    return {
        "type": "private",
        "from": origin,
        "to": dest,
        "mode_id": mode_id,
        "minutes": minutes,
        "km": round(km, 2),
        "fare": fare_for(net, mode_id, None, 0, km),
        "wait": 3,
    }


def enumerate_paths(net: dict, origin: str, dest: str) -> list:
    results = []
    if origin == dest:
        return results
    # ApnaRoute recommends public transport, shared mobility and walking only.
    # Private taxi / auto hire is not part of the route recommendations.
    stack = [(origin, frozenset([origin]), tuple(), 0, 0, None, False, 0)]
    expansions = 0
    while stack:
        expansions += 1
        if expansions > MAX_EXPANSIONS:
            break
        cur, visited, legs, rides, walks, last_route, last_walk, transfers = stack.pop()
        for e in net["edges"].get(cur, []):
            nxt = e["to"]
            if nxt in visited:
                continue
            if e["type"] == "walk":
                if last_walk or walks >= 2 or len(legs) >= 5:
                    continue
                nlegs = legs + (e,)
                if nxt == dest:
                    results.append(list(nlegs))
                stack.append((nxt, visited | {nxt}, nlegs, rides, walks + 1, None, True, transfers))
            else:
                if rides >= 3 or len(legs) >= 5:
                    continue
                if e["route_id"] == last_route:
                    continue
                ntransfers = transfers + (1 if rides > 0 else 0)
                if ntransfers > 2:
                    continue
                nlegs = legs + (e,)
                if nxt == dest:
                    results.append(list(nlegs))
                stack.append((nxt, visited | {nxt}, nlegs, rides + 1, walks, e["route_id"], False, ntransfers))
    return results


def signature_of(legs: list) -> str:
    parts = []
    for e in legs:
        parts.append(f'{e["type"]}:{e.get("route_id") or e.get("mode_id") or ""}:{e["from"]}>{e["to"]}')
    return "|".join(parts)


def evaluate_legs(net: dict, legs: list, leave_min: int) -> dict:
    """Evaluate one path with the schedules and fares in the network."""
    clock = leave_min
    fare = 0
    walking_m = 0
    ride_count = 0
    wait_total = 0
    service_ok = True
    service_gap = 0
    detail_legs = []
    touched_stops = set()
    ride_wc_values = []

    for e in legs:
        if e["type"] == "walk":
            clock += e["minutes"]
            walking_m += e["meters"]
            touched_stops.add(e["from"])
            touched_stops.add(e["to"])
            detail_legs.append({
                "mode": "walk", "modeId": "walk", "route": None, "routeId": None,
                "from": e["from"], "to": e["to"], "minutes": e["minutes"],
                "rideMinutes": 0, "waitMinutes": 0, "fare": 0, "meters": e["meters"],
                "operatorId": None, "operatorName": None, "vehicleId": None,
                "wheelchair": "unknown", "dataStatus": "ESTIMATED", "distanceKm": round(e["meters"] / 1000.0, 2),
            })
            continue
        if e["type"] == "private":
            wait = e.get("wait", 3)
            wait_total += wait
            clock += wait + e["minutes"]
            fare += e["fare"]
            touched_stops.add(e["from"])
            touched_stops.add(e["to"])
            oper = net["operators"].get("op_private_auto" if e["mode_id"] == "private_auto" else "op_taxi", {})
            detail_legs.append({
                "mode": e["mode_id"], "modeId": e["mode_id"], "route": None, "routeId": None,
                "from": e["from"], "to": e["to"], "minutes": e["minutes"] + wait,
                "rideMinutes": e["minutes"], "waitMinutes": wait, "fare": e["fare"], "meters": 0,
                "operatorId": oper.get("id"), "operatorName": oper.get("name"), "vehicleId": None,
                "wheelchair": "unknown", "dataStatus": "ESTIMATED", "distanceKm": e["km"],
            })
            ride_wc_values.append("unknown")
            ride_count += 1
            continue

        # Ride leg on a route.
        route = net["routes"][e["route_id"]]
        sched = route.get("schedule")
        if not sched:
            service_ok = False
            service_gap += 60
            wait = 0
        else:
            first = hm_to_min(sched["first_service"])
            last = hm_to_min(sched["last_service"])
            freq = max(1, int(sched["frequency_min"]))
            if first is None or last is None:
                service_ok = False
                service_gap += 60
                wait = 0
            elif clock > last:
                service_ok = False
                service_gap += (clock - last) + freq
                wait = 0
            else:
                if clock <= first:
                    depart = first
                else:
                    depart = first + int(math.ceil((clock - first) / freq)) * freq
                if depart > last:
                    service_ok = False
                    service_gap += (depart - last) + freq
                    wait = 0
                else:
                    wait = depart - clock
        wait_total += wait
        clock += wait + e["minutes"]
        fare += e["fare"]
        touched_stops.add(e["from"])
        touched_stops.add(e["to"])
        ride_count += 1
        veh = e.get("vehicle") or {}
        wc = veh.get("wheelchair", "unknown")
        if wc == "yes" and not veh.get("accessibility_verified"):
            wc = "unknown"
        if not e.get("vehicle"):
            wc = "unknown"
        ride_wc_values.append(wc)
        oper = net["operators"].get(route["operator_id"], {})
        detail_legs.append({
            "mode": "bus" if route["mode_id"] == "city_bus" else route["mode_id"],
            "modeId": route["mode_id"], "route": route["short_name"], "routeId": route["id"],
            "routeName": route["name"], "from": e["from"], "to": e["to"],
            "minutes": e["minutes"] + wait, "rideMinutes": e["minutes"], "waitMinutes": wait,
            "fare": e["fare"], "meters": 0, "operatorId": route["operator_id"],
            "operatorName": oper.get("name"), "vehicleId": veh.get("id"),
            "wheelchair": wc, "dataStatus": route.get("data_status", "DEMO"),
            "distanceKm": e["km"], "firstService": sched.get("first_service") if sched else None,
            "lastService": sched.get("last_service") if sched else None,
        })

    # Accessibility of the whole journey: only "yes" when every ride vehicle and
    # every touched stop is explicitly marked accessible with verified data.
    stop_values = [net["stops"][sid].get("wheelchair", "unknown") for sid in touched_stops]
    if any(v == "no" for v in ride_wc_values) or any(v == "no" for v in stop_values):
        access = "no"
    elif ride_wc_values and all(v == "yes" for v in ride_wc_values) and all(v == "yes" for v in stop_values):
        access = "yes"
    else:
        access = "unknown"

    statuses = [l.get("dataStatus", "DEMO") for l in detail_legs]
    if "DEMO" in statuses:
        data_status = "DEMO"
    elif "OUTDATED" in statuses:
        data_status = "OUTDATED"
    else:
        data_status = "ESTIMATED"

    total_minutes = clock - leave_min
    legs_sig = signature_of(legs)
    return {
        "signature": legs_sig,
        "legs": detail_legs,
        "minutes": total_minutes,
        "fare": fare,
        "walkingMeters": walking_m,
        "transfers": max(0, ride_count - 1),
        "ride_count": ride_count,
        "waitMinutes": wait_total,
        "service_ok": service_ok,
        "serviceGap": service_gap,
        "access": access,
        "dataStatus": data_status,
        "depart": min_to_hm(leave_min),
        "arrive": min_to_hm(clock),
        "arrivalMin": clock,
    }


def weights_for(net: dict, profile_id: str, objective: str, form: dict) -> dict:
    profile = net["profiles"].get(profile_id) or net["profiles"].get("student") or {}
    base = dict(profile.get("weights") or {"fare": 1.0, "minutes": 0.5, "walkM": 0.005, "transfers": 4.0, "legs": 1.5, "wait": 0.3})
    if objective == "balanced":
        w = base
        priority = form.get("priority")
        if priority == "fare":
            w["fare"] *= 4
        elif priority == "walking":
            w["walkM"] *= 4
        elif priority == "time":
            w["minutes"] *= 3
        for pref in form.get("preferences") or []:
            if pref in ("low_cost", "cheapest", "cheap"):
                w["fare"] *= 2.5
            elif pref in ("less_walking", "low_walking"):
                w["walkM"] *= 2.5
            elif pref in ("faster", "fast"):
                w["minutes"] *= 2
            elif pref in ("fewer_transfers", "less_transfers"):
                w["transfers"] *= 2
            elif pref in ("accessible", "step_free"):
                w["walkM"] *= 1.5
        return w
    if objective == "cheapest":
        return {"fare": 1.0, "minutes": 0.04, "walkM": 0.002, "transfers": 1.0, "legs": 0.4, "wait": 0.1}
    if objective == "fastest":
        return {"fare": 0.05, "minutes": 1.0, "walkM": 0.003, "transfers": 2.0, "legs": 0.5, "wait": 0.3}
    if objective == "least_walking":
        return {"fare": 0.03, "minutes": 0.08, "walkM": 0.05, "transfers": 1.5, "legs": 0.5, "wait": 0.2}
    if objective == "fewest_transfers":
        return {"fare": 0.04, "minutes": 0.15, "walkM": 0.005, "transfers": 40.0, "legs": 3.0, "wait": 0.2}
    if objective == "accessible":
        w = dict(base)
        w["access"] = -1.0
        return w
    return base


def score_of(j: dict, w: dict, preferred_modes: list, requires_access: bool, objective: str = "balanced", preferences: list | None = None) -> float:
    score = (
        w.get("fare", 0) * j["fare"]
        + w.get("minutes", 0) * j["minutes"]
        + w.get("walkM", 0) * j["walkingMeters"]
        + w.get("transfers", 0) * j["transfers"]
        + w.get("legs", 0) * len(j["legs"])
        + w.get("wait", 0) * j["waitMinutes"]
    )
    ride_modes = {l["modeId"] for l in j["legs"] if l["modeId"] != "walk"}
    if preferred_modes and ride_modes & set(preferred_modes):
        score -= 6
    # Private rides are a fallback, not the default, unless the traveller asks
    # for them or the objective is fastest.
    wants_private = bool(ride_modes & {"private_auto", "taxi"}) and (
        set(preferred_modes) & {"private_auto", "taxi"} or any(p in (preferences or []) for p in ("private", "comfort"))
    )
    if not wants_private and objective in ("balanced", "accessible", "fewest_transfers"):
        score += 18 * len(ride_modes & {"private_auto", "taxi"})
    if "access" in w:
        score += w["access"] * (10000 if j["access"] == "yes" else 0)
    return score


def make_directions(net: dict, j: dict, dest_id: str) -> list:
    names = net["stops"]
    out = []
    for l in j["legs"]:
        a = names[l["from"]]["name"]
        b = names[l["to"]]["name"]
        if l["mode"] == "walk":
            out.append(f"Walk about {l['meters']} m from {a} to {b} (about {l['minutes']} min).")
        elif l["modeId"] in ("private_auto", "taxi"):
            label = "private auto" if l["modeId"] == "private_auto" else "taxi"
            out.append(f"Take a {label} from {a} to {b} (about {l['rideMinutes']} min, estimated fare ₹{l['fare']}).")
        else:
            mode_label = net["modes"].get(l["modeId"], {}).get("name", "service").lower()
            wait = f" Wait about {l['waitMinutes']} min." if l.get("waitMinutes") else ""
            out.append(
                f"Board {l['route']} {mode_label} at {a} towards {b}.{wait} Ride about {l['rideMinutes']} min. Estimated fare ₹{l['fare']}."
            )
    out.append(f"Arrive at {names[dest_id]['name']}.")
    return out


def make_explanation(net: dict, option: dict, profile_label: str) -> str:
    parts = [f"Recommended for {profile_label}."]
    parts.append(
        f"About {option['minutes']} min, estimated fare ₹{option['fare']}, walking {option['walkingMeters']} m, {option['transfers']} transfer(s)."
    )
    if option["wheelchair"] == "yes":
        parts.append("All ride vehicles and stops on this journey are marked wheelchair accessible in the demo data.")
    elif option["wheelchair"] == "no":
        parts.append("This journey is not wheelchair accessible in the data.")
    else:
        parts.append("Wheelchair access is not confirmed for at least one part of this journey.")
    parts.append("Times and fares are demo estimates, not live data.")
    return " ".join(parts)


def booking_for(net: dict, option: dict) -> dict:
    ride_legs = [l for l in option["legs"] if l["modeId"] != "walk"]
    if not ride_legs:
        return {
            "method": "NO_BOOKING_REQUIRED",
            "operatorId": None, "operatorName": None,
            "instructions": "This is a walking journey. No ticket or booking is needed.",
            "legs": [],
        }
    methods = []
    for l in ride_legs:
        oper = net["operators"].get(l.get("operatorId")) or {}
        method = oper.get("booking_method") or "ONBOARD_PAYMENT"
        methods.append({
            "leg": f'{l.get("route") or l["modeId"]} {net["stops"][l["from"]]["name"]} to {net["stops"][l["to"]]["name"]}',
            "operatorId": oper.get("id"), "operatorName": oper.get("name"),
            "method": method, "bookingUrl": oper.get("booking_url"), "notes": oper.get("notes"),
        })
    first = methods[0]
    return {
        "method": first["method"],
        "operatorId": first["operatorId"],
        "operatorName": first["operatorName"],
        "instructions": first["notes"] or "",
        "legs": methods,
    }


def why_for(objective: str, option: dict, next_entry: dict | None, total_valid: int) -> list:
    out = []
    if total_valid <= 1:
        out.append({"code": "only_option"})
        return out
    if objective == "cheapest":
        out.append({"code": "lowest_fare"})
    elif objective == "fastest":
        out.append({"code": "fastest_time"})
    elif objective == "least_walking":
        out.append({"code": "least_walk"})
    elif objective == "fewest_transfers":
        out.append({"code": "fewest_transfer"})
    elif objective == "accessible" and option["wheelchair"] == "yes":
        out.append({"code": "verified_access"})
    else:
        if option["wheelchair"] == "yes":
            out.append({"code": "verified_access"})
        if next_entry:
            n = next_entry["option"]
            if n["fare"] > option["fare"]:
                out.append({"code": "cheaper", "n": round(n["fare"] - option["fare"], 2)})
            if n["minutes"] > option["minutes"]:
                out.append({"code": "faster", "n": n["minutes"] - option["minutes"]})
            if n["walkingMeters"] > option["walkingMeters"]:
                out.append({"code": "less_walking", "n": n["walkingMeters"] - option["walkingMeters"]})
            if n["transfers"] > option["transfers"]:
                out.append({"code": "fewer_transfers", "n": n["transfers"] - option["transfers"]})
        if not out:
            out.append({"code": "balanced_for_profile"})
    return out


def plan_journey(net: dict, form: dict) -> dict:
    """Main entry. form uses frontend names: from, to, time, profile, budget, maxWalk (or max_walk), priority."""
    result = {
        "status": "missing", "missing": [], "trip": None, "options": [],
        "totalOptions": 0, "totalValid": 0, "highlights": None, "failure": None,
        "request": None, "engine": "backend-graph",
    }
    origin = form.get("from") or form.get("origin")
    dest = form.get("to") or form.get("destination")
    if not origin or origin not in net["stops"]:
        result["missing"].append("from")
    if not dest or dest not in net["stops"]:
        result["missing"].append("to")
    if result["missing"]:
        return result
    if origin == dest:
        result["status"] = "same"
        return result
    leave_min = hm_to_min(form.get("time") or form.get("departure_time"))
    if leave_min is None:
        result["status"] = "bad-time"
        return result

    profile_id = form.get("profile") if form.get("profile") in net["profiles"] else "student"
    profile = net["profiles"].get(profile_id, {"label": "Student", "defaultMaxWalk": 1000, "weights": {}})
    max_walk = form.get("maxWalk")
    if max_walk is None:
        max_walk = form.get("max_walk")
    if max_walk is None or max_walk == "":
        max_walk = profile.get("defaultMaxWalk", 1000)
    try:
        max_walk = float(max_walk)
    except (TypeError, ValueError):
        max_walk = 1000.0
    if max_walk < 0:
        max_walk = 0.0

    budget = form.get("budget")
    if budget is not None and budget != "":
        try:
            budget = float(budget)
        except (TypeError, ValueError):
            budget = None
        if budget is not None and budget < 0:
            budget = None
    else:
        budget = None
    passengers = form.get("passengers") or 1
    try:
        passengers = max(1, min(6, int(passengers)))
    except (TypeError, ValueError):
        passengers = 1
    deadline = hm_to_min(form.get("arrival_deadline") or form.get("arrive_by"))
    accessibility = form.get("accessibility") or []
    if not isinstance(accessibility, list):
        accessibility = []
    requires_access = profile_id == "wheelchair" or bool(profile.get("requiresVerifiedAccess")) or any(
        str(a).lower() in ("wheelchair", "step_free", "accessible", "wheelchair_accessible") for a in accessibility
    )
    preferences = form.get("preferences") or []
    if not isinstance(preferences, list):
        preferences = []
    preferred_modes = form.get("preferred_modes") or form.get("preferredModes") or []
    if not isinstance(preferred_modes, list):
        preferred_modes = []
    priority = form.get("priority") if form.get("priority") in ("fare", "walking", "time") else None

    req = {
        "from": origin, "to": dest, "time": min_to_hm(leave_min), "profile": profile_id,
        "budget": budget, "maxWalk": int(max_walk) if max_walk == int(max_walk) else max_walk,
        "priority": priority, "passengers": passengers,
        "arrival_deadline": min_to_hm(deadline) if deadline is not None else None,
        "accessibility": accessibility, "preferences": preferences,
        "preferred_modes": preferred_modes, "requiresVerifiedAccess": requires_access,
    }
    result["request"] = req
    result["trip"] = {"id": "api", "from": origin, "to": dest}

    paths = enumerate_paths(net, origin, dest)
    seen = set()
    evaluated = []
    for legs in paths:
        sig = signature_of(legs)
        if sig in seen:
            continue
        seen.add(sig)
        j = evaluate_legs(net, legs, leave_min)
        j["objective_scores"] = {}
        evaluated.append(j)
    result["totalOptions"] = len(evaluated)

    def violation(j):
        over_budget = max(0.0, j["fare"] - budget) if budget is not None else 0.0
        over_walk = max(0.0, j["walkingMeters"] - max_walk)
        gap = j["serviceGap"] if not j["service_ok"] else 0
        over_deadline = max(0, j["arrivalMin"] - deadline) if deadline is not None else 0
        access_fail = 1 if requires_access and j["access"] != "yes" else 0
        valid = (
            j["service_ok"] and over_budget <= 0.01 and over_walk <= 0 and over_deadline <= 0 and not access_fail
        )
        return valid, over_budget, over_walk, gap, over_deadline, access_fail

    valid = []
    for j in evaluated:
        ok, ob, ow, gap, od, af = violation(j)
        j["_v"] = (ok, ob, ow, gap, od, af)
        if ok:
            valid.append(j)

    if not valid:
        def penalty(j):
            ok, ob, ow, gap, od, af = j["_v"]
            return af * 100000 + (1000 if ob > 0 else 0) + (1000 if od > 0 else 0) + ow * 2 + gap * 5 + ob * 10 + od * 5 + j["minutes"] * 0.05

        closest = min(evaluated, key=penalty)
        ok, ob, ow, gap, od, af = closest["_v"]
        reasons = []
        if ob > 0:
            reasons.append({"code": "over_budget", "n": round(ob, 2)})
        if ow > 0:
            reasons.append({"code": "over_walk", "n": int(round(ow))})
        if gap > 0:
            reasons.append({"code": "outside_service"})
        if od > 0:
            reasons.append({"code": "miss_deadline"})
        if af:
            reasons.append({"code": "no_verified_access"})
        opt = build_option(net, closest, "closest", profile, deadline)
        entry = entry_for(opt, 0, ["closest"], reasons, closest)
        entry["overBudget"] = ob > 0
        entry["overBudgetBy"] = round(ob, 2)
        entry["overWalk"] = ow > 0
        entry["overWalkBy"] = int(round(ow))
        entry["overService"] = gap > 0
        entry["serviceGap"] = int(gap)
        entry["overAccess"] = bool(af)
        entry["overDeadline"] = od > 0
        entry["overDeadlineBy"] = int(od)
        result["status"] = "failure"
        result["totalValid"] = 0
        result["failure"] = {
            "budgetOver": sum(1 for j in evaluated if j["_v"][1] > 0),
            "walkingOver": sum(1 for j in evaluated if j["_v"][2] > 0),
            "serviceOver": sum(1 for j in evaluated if j["_v"][3] > 0),
            "accessOver": sum(1 for j in evaluated if j["_v"][5]),
            "deadlineOver": sum(1 for j in evaluated if j["_v"][4] > 0),
            "budget": budget, "maxWalk": req["maxWalk"], "time": req["time"],
            "reasons": sorted({r["code"] for r in reasons}),
            "closest": entry,
        }
        return result

    best_for = {}
    for objective in OBJECTIVES:
        w = weights_for(net, profile_id, objective, {
            "priority": priority, "preferences": preferences,
        })
        scored = sorted(
            valid,
            key=lambda j: (
                score_of(j, w, preferred_modes, requires_access, objective, preferences),
                j["minutes"], j["fare"], j["walkingMeters"], j["signature"],
            ),
        )
        best_for[objective] = scored[0]

    ordered = []
    used_sig = set()
    for objective in OBJECTIVES:
        j = best_for[objective]
        if j["signature"] in used_sig:
            continue
        used_sig.add(j["signature"])
        ordered.append((objective, j))

    cheapest_sig = best_for["cheapest"]["signature"]
    fastest_sig = best_for["fastest"]["signature"]
    least_walk_sig = best_for["least_walking"]["signature"]
    fewest_tr_sig = best_for["fewest_transfers"]["signature"]
    accessible_sig = best_for["accessible"]["signature"]

    entries = []
    for objective, j in ordered[:6]:
        opt = build_option(net, j, objective, profile, deadline)
        tags = []
        if objective == "balanced":
            tags.append("recommended")
        if j["signature"] == cheapest_sig:
            tags.append("cheapest")
        if j["signature"] == fastest_sig:
            tags.append("fastest")
        if j["signature"] == least_walk_sig:
            tags.append("least_walking")
        if j["signature"] == fewest_tr_sig:
            tags.append("fewest_transfers")
        if j["signature"] == accessible_sig and j["access"] == "yes":
            tags.append("accessible")
        entries.append({"objective": objective, "option": opt, "tags": tags, "journey": j})
    # De-duplicate tags while keeping order.
    for e in entries:
        seen_tags = []
        for tag in e["tags"]:
            if tag not in seen_tags:
                seen_tags.append(tag)
        e["tags"] = seen_tags

    for i, e in enumerate(entries):
        nxt = entries[i + 1] if i + 1 < len(entries) else None
        e["rank"] = i + 1
        e["why"] = why_for(e["objective"], e["option"], nxt, len(entries))
        if e["objective"] == "balanced":
            e["tags"].insert(0, "recommended")
            e["tags"] = list(dict.fromkeys(e["tags"]))
        e["option"]["why"] = e["why"]
        e["option"]["tags"] = e["tags"]
        e["depart"] = e["journey"]["depart"]
        e["arrive"] = e["journey"]["arrive"]

    result["status"] = "ok"
    result["totalValid"] = len(valid)
    result["options"] = entries

    def highlight(key):
        if key == "cheapest":
            j = min(valid, key=lambda x: (x["fare"], x["minutes"], x["signature"]))
        elif key == "fastest":
            j = min(valid, key=lambda x: (x["minutes"], x["fare"], x["signature"]))
        else:
            j = min(valid, key=lambda x: (x["walkingMeters"], x["minutes"], x["signature"]))
        for e in entries:
            if e["journey"]["signature"] == j["signature"]:
                return {
                    "id": e["option"]["id"],
                    "fare": j["fare"], "minutes": j["minutes"], "walkingMeters": j["walkingMeters"],
                }
        return {"id": None, "fare": j["fare"], "minutes": j["minutes"], "walkingMeters": j["walkingMeters"]}

    result["highlights"] = {
        "cheapest": highlight("cheapest"),
        "fastest": highlight("fastest"),
        "leastWalking": highlight("leastWalking"),
    }
    return result


def build_option(net: dict, j: dict, objective: str, profile: dict, deadline: int | None) -> dict:
    firsts = [l.get("firstService") for l in j["legs"] if l.get("firstService")]
    lasts = [l.get("lastService") for l in j["legs"] if l.get("lastService")]
    option = {
        "id": None,
        "optionKey": hashlib.sha1((objective + "|" + j["signature"]).encode("utf-8")).hexdigest()[:12],
        "objective": objective,
        "modes": [l["mode"] for l in j["legs"]],
        "legs": j["legs"],
        "minutes": j["minutes"],
        "rideMinutes": sum(l["rideMinutes"] for l in j["legs"]),
        "waitMinutes": j["waitMinutes"],
        "fare": j["fare"],
        "walkingMeters": j["walkingMeters"],
        "transfers": j["transfers"],
        "firstService": min(firsts) if firsts else None,
        "lastService": max(lasts) if lasts else None,
        "frequencyMin": None,
        "wheelchair": j["access"],
        "accessibilityStatus": j["access"],
        "crowd": "unknown",
        "depart": j["depart"],
        "arrive": j["arrive"],
        "dataStatus": j["dataStatus"],
        "faresStatus": "ESTIMATED",
        "coordinatesStatus": "DEMO",
        "directions": make_directions(net, j, j["legs"][-1]["to"]),
        "dataType": "demo" if j["dataStatus"] == "DEMO" else "estimated",
        "source": "ApnaRoute demo transport database",
    }
    option["explanation"] = make_explanation(net, option, profile.get("label", "your profile"))
    option["booking"] = booking_for(net, option)
    return option


def entry_for(option: dict, rank: int, tags: list, why: list, j: dict) -> dict:
    return {
        "option": option, "rank": rank, "tags": tags, "why": why,
        "depart": j["depart"], "arrive": j["arrive"],
        "overBudget": False, "overBudgetBy": 0, "overWalk": False, "overWalkBy": 0,
        "overService": False, "serviceGap": 0, "overAccess": False,
        "overDeadline": False, "overDeadlineBy": 0,
    }

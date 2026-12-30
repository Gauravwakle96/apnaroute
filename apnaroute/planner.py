"""ApnaRoute journey planner (no AI).

Takes a request (from stop, to stop, time, time type, profile, budget, max walk)
and returns up to three ranked journeys with legs, time, fare, walking distance,
transfers and data status.

Rules come from the master prompt and data/config.json. All timings and fares
in the current data set are DEMO data, so every result is marked demo.
"""
from __future__ import annotations

import copy
import math
from typing import Any

import loader

VALID_TIME_TYPES = ("leave", "arrive")
PRIORITY_KEYS = ("fare", "time", "walking", "transfers", "fewest_legs", "verified_access", "landmarks")
MAX_NEAR_STOPS = 8  # nearest stops checked at each end

REASON_TEXT = {
    "cheaper": "₹{n} cheaper than the next option",
    "faster": "{n} min faster than the next option",
    "less_walking": "{n} m less walking than the next option",
    "fewer_transfers": "{n} fewer transfer(s) than the next option",
    "verified_access": "Wheelchair access is confirmed in the data",
    "only_option": "Only option that fits your limits",
    "best_match": "Best match for your profile",
    "fits_limits": "Fits your budget and walking limit",
}


class PlannerError(ValueError):
    """A request problem the caller should show to the user."""


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def to_minutes(hhmm: str) -> int:
    if not isinstance(hhmm, str):
        raise PlannerError(f"Time must look like HH:MM, got {hhmm!r}")
    parts = hhmm.strip().split(":")
    if len(parts) != 2:
        raise PlannerError(f"Time must look like HH:MM, got {hhmm!r}")
    try:
        hour, minute = int(parts[0]), int(parts[1])
    except ValueError as exc:
        raise PlannerError(f"Time must look like HH:MM, got {hhmm!r}") from exc
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise PlannerError(f"Time must be between 00:00 and 23:59, got {hhmm!r}")
    return hour * 60 + minute


def to_hhmm(minutes: int) -> str:
    minutes %= 24 * 60
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def ceil_div(a: int, b: int) -> int:
    return -(-a // b)


def walk_minutes(meters: int, speed: int) -> int:
    if meters <= 0:
        return 0
    return max(1, math.ceil(meters / speed))


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _route_fare(route: dict, stops_travelled: int) -> int:
    fares = route["fares"]
    extra = max(0, stops_travelled - fares["included_stops"])
    return int(min(fares["cap"], fares["base"] + extra * fares["per_extra_stop"]))


def _auto_info(config: dict, meters: float) -> dict | None:
    """On-demand auto details, or None when the trip is too short or too long."""
    if meters < config["auto_min_meters"] or meters > config["auto_max_meters"]:
        return None
    rule = config["auto_fare"]
    km = meters / 1000.0
    fare = int(round(rule["base"] + max(0.0, km - rule["included_km"]) * rule["per_km"]))
    return {"meters": round(meters), "minutes": max(1, math.ceil(meters / config["auto_speed_m_per_min"])), "fare": fare}


# ---------------------------------------------------------------------------
# Candidate generation
# ---------------------------------------------------------------------------

def _walk_step(from_id: str, to_id: str, meters: int, speed: int) -> dict:
    return {"kind": "walk", "from_id": from_id, "to_id": to_id, "meters": int(meters), "minutes": walk_minutes(int(meters), speed)}


def generate_plans(data: dict, from_id: str, to_id: str, max_walk: float) -> list[list[dict]]:
    """Build every simple journey shape: walk only, auto only, direct, one
    transfer, and bus/shared-auto plus on-demand auto combinations."""
    stops = data["stops_by_id"]
    routes = data["routes"]
    config = data["config"]
    walk_factor = config["walk_factor"]
    speed = config["walk_speed_m_per_min"]
    origin = stops[from_id]
    dest = stops[to_id]

    reach = max(max_walk, 1500)
    near_o = loader.stops_near(data["stops"], origin["lat"], origin["lng"], reach, walk_factor)[:MAX_NEAR_STOPS]
    near_d = loader.stops_near(data["stops"], dest["lat"], dest["lng"], reach, walk_factor)[:MAX_NEAR_STOPS]
    pos = {r["id"]: {sid: i for i, sid in enumerate(r["stop_ids"])} for r in routes}

    plans: dict[tuple, list[dict]] = {}

    def add(plan: list[dict]) -> None:
        sig = tuple((s["kind"], s.get("route_id"), s["from_id"], s["to_id"]) for s in plan)
        plans.setdefault(sig, plan)

    # Walk the whole way.
    whole_walk = loader.walking_meters(origin["lat"], origin["lng"], dest["lat"], dest["lng"], walk_factor)
    if 0 < whole_walk <= 3000:
        add([_walk_step(from_id, to_id, whole_walk, speed)])

    # On-demand auto the whole way.
    straight = loader.haversine_m(origin["lat"], origin["lng"], dest["lat"], dest["lng"])
    auto_whole = _auto_info(config, straight)
    if auto_whole:
        add([{"kind": "auto", "from_id": from_id, "to_id": to_id, "meters": auto_whole["meters"],
              "minutes": auto_whole["minutes"], "fare": auto_whole["fare"]}])

    def walk_cover(from_stop_id: str, to_stop_id: str, metres: int) -> list[dict]:
        if from_stop_id == to_stop_id or metres <= 0:
            return []
        return [_walk_step(from_stop_id, to_stop_id, metres, speed)]

    # Direct rides.
    for b, walk_b in near_o:
        wb = 0 if b["id"] == from_id else walk_b
        for a, walk_a in near_d:
            wa = 0 if a["id"] == to_id else walk_a
            for route in routes:
                i, j = pos[route["id"]].get(b["id"]), pos[route["id"]].get(a["id"])
                if i is None or j is None or i >= j:
                    continue
                plan = walk_cover(from_id, b["id"], wb)
                plan.append({"kind": "ride", "route_id": route["id"], "from_id": b["id"], "to_id": a["id"],
                             "minutes": 0, "fare": _route_fare(route, j - i), "stops": j - i})
                plan += walk_cover(a["id"], to_id, wa)
                add(plan)

    # One transfer between two routes.
    for b, walk_b in near_o:
        wb = 0 if b["id"] == from_id else walk_b
        first_legs = [(r, pos[r["id"]][b["id"]]) for r in routes if b["id"] in pos[r["id"]]]
        for a, walk_a in near_d:
            wa = 0 if a["id"] == to_id else walk_a
            last_legs = [(r, pos[r["id"]][a["id"]]) for r in routes if a["id"] in pos[r["id"]]]
            for r1, i_b in first_legs:
                for r2, i_a in last_legs:
                    if r1["id"] == r2["id"]:
                        continue
                    for x in r1["stop_ids"][i_b + 1:]:
                        k2 = pos[r2["id"]].get(x)
                        if k2 is None or x in (b["id"], a["id"]) or k2 >= i_a:
                            continue
                        k1 = pos[r1["id"]][x]
                        plan = walk_cover(from_id, b["id"], wb)
                        plan.append({"kind": "ride", "route_id": r1["id"], "from_id": b["id"], "to_id": x,
                                     "minutes": 0, "fare": _route_fare(r1, k1 - i_b), "stops": k1 - i_b})
                        plan.append({"kind": "ride", "route_id": r2["id"], "from_id": x, "to_id": a["id"],
                                     "minutes": 0, "fare": _route_fare(r2, i_a - k2), "stops": i_a - k2})
                        plan += walk_cover(a["id"], to_id, wa)
                        add(plan)

    # Ride then on-demand auto to the destination.
    for b, walk_b in near_o:
        wb = 0 if b["id"] == from_id else walk_b
        for route in routes:
            i_b = pos[route["id"]].get(b["id"])
            if i_b is None:
                continue
            for a_id in route["stop_ids"][i_b + 1:]:
                if a_id == to_id:
                    continue
                a = stops[a_id]
                auto = _auto_info(config, loader.haversine_m(a["lat"], a["lng"], dest["lat"], dest["lng"]))
                if not auto:
                    continue
                k = pos[route["id"]][a_id]
                plan = walk_cover(from_id, b["id"], wb)
                plan.append({"kind": "ride", "route_id": route["id"], "from_id": b["id"], "to_id": a_id,
                             "minutes": 0, "fare": _route_fare(route, k - i_b), "stops": k - i_b})
                plan.append({"kind": "auto", "from_id": a_id, "to_id": to_id, "meters": auto["meters"],
                             "minutes": auto["minutes"], "fare": auto["fare"]})
                add(plan)

    # On-demand auto to a boarding stop, then ride to the destination side.
    for a, walk_a in near_d:
        wa = 0 if a["id"] == to_id else walk_a
        for route in routes:
            i_a = pos[route["id"]].get(a["id"])
            if i_a is None:
                continue
            for b_id in route["stop_ids"][:i_a]:
                if b_id == from_id:
                    continue
                b = stops[b_id]
                auto = _auto_info(config, loader.haversine_m(origin["lat"], origin["lng"], b["lat"], b["lng"]))
                if not auto:
                    continue
                k = pos[route["id"]][b_id]
                plan = [{"kind": "auto", "from_id": from_id, "to_id": b_id, "meters": auto["meters"],
                         "minutes": auto["minutes"], "fare": auto["fare"]}]
                plan.append({"kind": "ride", "route_id": route["id"], "from_id": b_id, "to_id": a["id"],
                             "minutes": 0, "fare": _route_fare(route, i_a - k), "stops": i_a - k})
                plan += walk_cover(a["id"], to_id, wa)
                add(plan)

    # Fill ride minutes now that every plan is known.
    cumulative = {}
    for route in routes:
        total = 0
        points = [0]
        for mins in route["minutes_between_stops"]:
            total += mins
            points.append(total)
        cumulative[route["id"]] = points
    routes_by_id = data["routes_by_id"]
    for plan in plans.values():
        for step in plan:
            if step["kind"] == "ride":
                route = routes_by_id[step["route_id"]]
                i = pos[route["id"]][step["from_id"]]
                j = pos[route["id"]][step["to_id"]]
                step["minutes"] = int(round(cumulative[route["id"]][j] - cumulative[route["id"]][i]))
    return list(plans.values())


# ---------------------------------------------------------------------------
# Scheduling
# ---------------------------------------------------------------------------

def _leg_access(route: dict, from_stop: dict, to_stop: dict) -> str:
    """Accessible only when the vehicle and both stops say yes."""
    values = (route.get("vehicle_wheelchair", "unknown"), from_stop["wheelchair"], to_stop["wheelchair"])
    if "no" in values:
        return "no"
    if all(v == "yes" for v in values):
        return "yes"
    return "unknown"


def schedule_forward(plan: list[dict], leave_min: int, data: dict) -> dict | None:
    """Run a plan from a leave time. Returns None when a service is not running."""
    config = data["config"]
    stops = data["stops_by_id"]
    routes = data["routes_by_id"]
    auto_open = to_minutes(config["auto_first_service"])
    auto_close = to_minutes(config["auto_last_service"])

    now = leave_min
    legs: list[dict] = []
    fare = 0
    walking = 0
    for step in plan:
        if step["kind"] == "walk":
            depart = now
            now += step["minutes"]
            a_stop, b_stop = stops[step["from_id"]], stops[step["to_id"]]
            demo = loader.is_demo(a_stop) or loader.is_demo(b_stop)
            legs.append({"type": "walk", "from_id": step["from_id"], "to_id": step["to_id"],
                         "from": a_stop["name"], "to": b_stop["name"], "meters": step["meters"],
                         "minutes": step["minutes"], "depart": to_hhmm(depart), "arrive": to_hhmm(now),
                         "estimated": True, "data_type": "demo" if demo else "real"})
            walking += step["meters"]
        elif step["kind"] == "ride":
            route = routes[step["route_id"]]
            opening = to_minutes(route["first_service"])
            closing = to_minutes(route["last_service"])
            freq = route["frequency_min"]
            earliest = max(now, opening)
            if earliest > closing:
                return None
            depart = opening + ceil_div(earliest - opening, freq) * freq
            if depart > closing:
                return None
            arrive = depart + step["minutes"]
            a_stop, b_stop = stops[step["from_id"]], stops[step["to_id"]]
            legs.append({"type": "ride", "mode": route["mode"], "route_id": route["id"], "route_name": route["name"],
                         "from_id": step["from_id"], "to_id": step["to_id"], "from": a_stop["name"], "to": b_stop["name"],
                         "depart": to_hhmm(depart), "arrive": to_hhmm(arrive), "minutes": step["minutes"],
                         "wait_min": depart - now, "wait_estimated": True, "fare": step["fare"], "stops": step["stops"],
                         "wheelchair": _leg_access(route, a_stop, b_stop), "data_type": route["data_type"],
                         "source": route.get("source", "")})
            fare += step["fare"]
            now = arrive
        elif step["kind"] == "auto":
            depart = now + config["auto_wait_min"]
            if depart < auto_open or depart > auto_close:
                return None
            arrive = depart + step["minutes"]
            a_stop, b_stop = stops[step["from_id"]], stops[step["to_id"]]
            legs.append({"type": "auto", "mode": "auto", "from_id": step["from_id"], "to_id": step["to_id"],
                         "from": a_stop["name"], "to": b_stop["name"], "meters": step["meters"], "minutes": step["minutes"],
                         "depart": to_hhmm(depart), "arrive": to_hhmm(arrive), "wait_min": config["auto_wait_min"],
                         "wait_estimated": True, "fare": step["fare"], "wheelchair": "unknown", "data_type": "demo"})
            fare += step["fare"]
            now = arrive
    return {"legs": legs, "depart_min": leave_min, "arrive_min": now, "time_min": now - leave_min,
            "fare": fare, "walking_m": walking}


def _estimated_duration(plan: list[dict], data: dict) -> float:
    config = data["config"]
    routes = data["routes_by_id"]
    total = 0.0
    for step in plan:
        if step["kind"] == "walk":
            total += step["minutes"]
        elif step["kind"] == "ride":
            total += step["minutes"] + routes[step["route_id"]]["frequency_min"] / 2
        elif step["kind"] == "auto":
            total += step["minutes"] + config["auto_wait_min"]
    return total


def schedule_plan(plan: list[dict], request_min: int, time_type: str, data: dict) -> dict | None:
    """Schedule a plan for a 'leave' or 'arrive' request."""
    if time_type == "leave":
        return schedule_forward(plan, request_min, data)
    # Arrive by: start with a guess, then move the leave time earlier until it fits.
    leave = request_min - int(math.floor(_estimated_duration(plan, data)))
    result = None
    for _ in range(6):
        result = schedule_forward(plan, leave, data)
        if result is None:
            return None
        late_by = result["arrive_min"] - request_min
        if late_by <= 0:
            break
        leave -= late_by
    else:
        return None
    # Feasible. Move the leave time later, one minute at a time, to find the
    # latest departure that still arrives by the requested time.
    for _ in range(180):
        later = schedule_forward(plan, leave + 1, data)
        if later is None or later["arrive_min"] > request_min:
            break
        leave += 1
        result = later
    return result


# ---------------------------------------------------------------------------
# Journey summary fields
# ---------------------------------------------------------------------------

def _journey_wheelchair(legs: list[dict]) -> str:
    rides = [leg for leg in legs if leg["type"] == "ride"]
    autos = [leg for leg in legs if leg["type"] == "auto"]
    if not rides and not autos:
        return "unknown"
    if any(leg["wheelchair"] == "no" for leg in rides):
        return "no"
    if autos:
        return "unknown"  # auto access is unknown in the data
    if rides and all(leg["wheelchair"] == "yes" for leg in rides):
        return "yes"
    return "unknown"


def _landmark_stops(legs: list[dict], data: dict) -> int:
    stops = data["stops_by_id"]
    routes = data["routes_by_id"]
    seen: set[str] = set()
    for leg in legs:
        if leg["type"] == "ride":
            route = routes[leg["route_id"]]
            i, j = route["stop_ids"].index(leg["from_id"]), route["stop_ids"].index(leg["to_id"])
            for sid in route["stop_ids"][i:j + 1]:
                if stops[sid].get("landmark"):
                    seen.add(sid)
    if not seen:
        for leg in legs:
            if leg["type"] in ("walk", "auto"):
                for sid in (leg["from_id"], leg["to_id"]):
                    if stops[sid].get("landmark"):
                        seen.add(sid)
    return len(seen)


def make_option(legs: list[dict], data: dict, depart_min: int, arrive_min: int) -> dict:
    service = [leg for leg in legs if leg["type"] in ("ride", "auto")]
    data_status = "demo" if any(leg["data_type"] == "demo" for leg in legs) else "real"
    return {
        "id": "",
        "legs": legs,
        "depart": to_hhmm(depart_min),
        "arrive": to_hhmm(arrive_min),
        "time_min": arrive_min - depart_min,
        "fare": sum(leg.get("fare", 0) for leg in legs),
        "walking_m": sum(leg.get("meters", 0) for leg in legs if leg["type"] == "walk"),
        "walking_estimated": True,
        "transfers": max(0, len(service) - 1),
        "legs_count": len(legs),
        "service_legs": len(service),
        "wheelchair": _journey_wheelchair(legs),
        "landmark_stops": _landmark_stops(legs, data),
        "data_status": data_status,
        "reasons": [],
        "badges": [],
    }


# ---------------------------------------------------------------------------
# Ranking and reasons
# ---------------------------------------------------------------------------

def _sort_key(option: dict, ranking: list[str]) -> tuple:
    keys = {
        "fare": option["fare"],
        "time": option["time_min"],
        "walking": option["walking_m"],
        "transfers": option["transfers"],
        "fewest_legs": option["legs_count"],
        "landmarks": -option["landmark_stops"],
        "verified_access": {"yes": 0, "unknown": 1, "no": 2}[option["wheelchair"]],
    }
    return tuple(keys.get(name, 0) for name in ranking) + (
        option["time_min"], option["fare"], option["walking_m"], option["legs_count"],
    )


def _reason(code: str, value: int | None = None) -> dict:
    text = REASON_TEXT[code].format(n=value) if value is not None else REASON_TEXT[code]
    reason = {"code": code, "text": text}
    if value is not None:
        reason["value"] = value
    return reason


def add_reasons(top: list[dict], total_valid: int) -> None:
    for index, option in enumerate(top):
        reasons: list[dict] = []
        if index + 1 < len(top):
            nxt = top[index + 1]
            if nxt["fare"] > option["fare"]:
                reasons.append(_reason("cheaper", nxt["fare"] - option["fare"]))
            if nxt["time_min"] > option["time_min"]:
                reasons.append(_reason("faster", nxt["time_min"] - option["time_min"]))
            if nxt["walking_m"] > option["walking_m"]:
                reasons.append(_reason("less_walking", nxt["walking_m"] - option["walking_m"]))
            if nxt["transfers"] > option["transfers"]:
                reasons.append(_reason("fewer_transfers", nxt["transfers"] - option["transfers"]))
        if option["wheelchair"] == "yes":
            reasons.append(_reason("verified_access"))
        if not reasons:
            if index == 0:
                reasons.append(_reason("only_option" if total_valid <= 1 else "best_match"))
            else:
                reasons.append(_reason("fits_limits"))
        option["reasons"] = reasons


def _highlight(option: dict) -> dict:
    return {"id": option["id"], "depart": option["depart"], "arrive": option["arrive"], "time_min": option["time_min"],
            "fare": option["fare"], "walking_m": option["walking_m"], "transfers": option["transfers"],
            "wheelchair": option["wheelchair"]}


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def normalize_request(data: dict, request: dict | None) -> dict:
    request = request or {}
    stops = data["stops_by_id"]
    config = data["config"]
    from_id = request.get("from_id") or request.get("from")
    to_id = request.get("to_id") or request.get("to")
    if from_id not in stops:
        raise PlannerError("Choose a starting stop from the list.")
    if to_id not in stops:
        raise PlannerError("Choose a destination stop from the list.")
    if from_id == to_id:
        raise PlannerError("Starting stop and destination are the same. Choose two different stops.")
    profile_id = request.get("profile") or "student"
    if profile_id not in config["profiles"]:
        raise PlannerError(f"Unknown profile: {profile_id}")
    profile = config["profiles"][profile_id]
    time_type = request.get("time_type") or "leave"
    if time_type not in VALID_TIME_TYPES:
        raise PlannerError("time_type must be 'leave' or 'arrive'.")
    time_text = request.get("time") or "09:00"
    request_min = to_minutes(time_text)
    budget = request.get("budget")
    if budget is None:
        budget = profile.get("default_budget")
    elif not is_number(budget) or budget < 0:
        raise PlannerError("Budget must be zero or a positive number.")
    else:
        budget = round(float(budget), 2)
    max_walk = request.get("max_walk")
    if max_walk is None:
        max_walk = profile["default_max_walk"]
    elif not is_number(max_walk) or max_walk < 0:
        raise PlannerError("Maximum walking must be zero or a positive number.")
    else:
        max_walk = round(float(max_walk), 1)
    priority = request.get("priority")
    if priority not in (None, "") and priority not in PRIORITY_KEYS:
        raise PlannerError(f"Unknown priority: {priority}")
    return {"from_id": from_id, "to_id": to_id, "time": to_hhmm(request_min), "time_type": time_type,
            "profile": profile_id, "budget": budget, "max_walk": max_walk, "priority": priority or None}


def plan_journey(data: dict, request: dict | None = None) -> dict:
    """Main planner entry point. Returns a JSON-ready result."""
    req = normalize_request(data, request)
    config = data["config"]
    profile = config["profiles"][req["profile"]]
    ranking = list(profile["ranking"])
    if req["priority"] and req["priority"] not in ranking:
        ranking.insert(0, req["priority"])
    elif req["priority"]:
        ranking.remove(req["priority"])
        ranking.insert(0, req["priority"])
    request_min = to_minutes(req["time"])

    plans = generate_plans(data, req["from_id"], req["to_id"], req["max_walk"])
    scheduled: list[dict] = []
    service_failed = 0
    for plan in plans:
        result = schedule_plan(plan, request_min, req["time_type"], data)
        if result is None:
            service_failed += 1
            continue
        scheduled.append(make_option(result["legs"], data, result["depart_min"], result["arrive_min"]))

    valid = [o for o in scheduled if o["walking_m"] <= req["max_walk"] and (req["budget"] is None or o["fare"] <= req["budget"])]
    budget_over = sum(1 for o in scheduled if req["budget"] is not None and o["fare"] > req["budget"])
    walking_over = sum(1 for o in scheduled if o["walking_m"] > req["max_walk"])

    response: dict = {
        "ok": True,
        "request": req,
        "profile": {"id": req["profile"], "label": profile.get("label", req["profile"]), "ranking": ranking},
        "options": [],
        "total_valid": len(valid),
        "highlights": None,
        "failure": None,
        "assumptions": {"walking_estimated": True, "waiting_estimated": True, "walk_factor": config["walk_factor"],
                        "walk_speed_m_per_min": config["walk_speed_m_per_min"]},
        "data_note": "All current records are demo data. Confirm timings, fares and access before travel.",
    }

    if not valid:
        closest = None
        if scheduled:
            def penalty(option: dict) -> tuple:
                walk_over = max(0.0, option["walking_m"] - req["max_walk"])
                fare_over = max(0.0, option["fare"] - req["budget"]) if req["budget"] is not None else 0.0
                return (int(walk_over > 0) + int(fare_over > 0), walk_over + fare_over * 10, option["time_min"])
            closest = min(scheduled, key=penalty)
            closest = copy.deepcopy(closest)
            closest["id"] = "closest"
            closest["reasons"] = []
        if not scheduled:
            message = "No service runs at that time for these stops. Try another time or nearby stops."
        elif budget_over and req["budget"] is not None and walking_over:
            message = f"No option fits your budget (₹{req['budget']:g}) and walking limit ({req['max_walk']:g} m)."
        elif budget_over and req["budget"] is not None:
            message = f"No option fits your budget of ₹{req['budget']:g}. Every option costs more."
        elif walking_over:
            message = f"No option fits your walking limit of {req['max_walk']:g} m. Every option needs more walking."
        else:
            message = "No option fits your limits."
        if closest is not None:
            message += " The closest option is shown."
        response["failure"] = {"budget_over": budget_over, "walking_over": walking_over, "service_failed": service_failed,
                               "message": message, "closest": closest}
        return response

    valid.sort(key=lambda o: _sort_key(o, ranking))
    for index, option in enumerate(valid, start=1):
        option["id"] = f"o{index}"

    top = valid[:3]
    add_reasons(top, len(valid))

    cheapest = min(valid, key=lambda o: (o["fare"], o["time_min"], o["walking_m"]))
    fastest = min(valid, key=lambda o: (o["time_min"], o["fare"], o["walking_m"]))
    least_walking = min(valid, key=lambda o: (o["walking_m"], o["time_min"], o["fare"]))
    response["highlights"] = {"cheapest": _highlight(cheapest), "fastest": _highlight(fastest), "least_walking": _highlight(least_walking)}

    top_ids = {o["id"] for o in top}
    for index, option in enumerate(top):
        badges = []
        if index == 0:
            badges.append("recommended")
        if option["id"] == cheapest["id"]:
            badges.append("cheapest")
        if option["id"] == fastest["id"]:
            badges.append("fastest")
        if option["id"] == least_walking["id"]:
            badges.append("least_walking")
        option["badges"] = badges

    # Highlights can point at options outside the top three. Say so, and also
    # include those options so the UI can show their steps if needed.
    response["highlight_options"] = {name: copy.deepcopy(o) for name, o in
                                     (("cheapest", cheapest), ("fastest", fastest), ("least_walking", least_walking))
                                     if o["id"] not in top_ids}
    response["options"] = top
    return response


def plan_from_request(request: dict | None = None) -> dict:
    """Convenience wrapper: load the data and plan one journey."""
    return plan_journey(loader.load_all(), request)

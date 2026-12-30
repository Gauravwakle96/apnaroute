"""Load and validate the ApnaRoute JSON data files.

Run directly to check the data:
    python loader.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"

VALID_WHEELCHAIR = {"yes", "no", "unknown"}
VALID_MODES = {"bus", "shared_auto"}

REQUIRED_STOP_FIELDS = ("id", "name", "lat", "lng", "landmark", "wheelchair", "data_type")
REQUIRED_ROUTE_FIELDS = (
    "id",
    "name",
    "mode",
    "stop_ids",
    "minutes_between_stops",
    "fares",
    "first_service",
    "last_service",
    "frequency_min",
    "data_type",
)


class DataError(ValueError):
    """Raised when a data file is missing or invalid."""


def _read_json(path: Path) -> dict:
    try:
        with path.open(encoding="utf-8") as handle:
            data = json.load(handle)
    except FileNotFoundError as exc:
        raise DataError(f"Missing data file: {path}") from exc
    except json.JSONDecodeError as exc:
        raise DataError(f"{path.name} is not valid JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise DataError(f"{path.name} must contain a JSON object")
    return data


def _hhmm_ok(value: object) -> bool:
    if not isinstance(value, str) or ":" not in value:
        return False
    try:
        hour, minute = (int(part) for part in value.split(":"))
    except ValueError:
        return False
    return 0 <= hour <= 23 and 0 <= minute <= 59


def _is_number(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _source_problems(record: dict, label: str) -> list[str]:
    """A 'real' record must name its source and the date it was checked."""
    problems: list[str] = []
    data_type = record.get("data_type")
    if data_type not in ("real", "demo"):
        return [f"{label}: data_type must be 'real' or 'demo'"]
    if data_type == "real":
        if not str(record.get("source", "")).strip():
            problems.append(f"{label}: real records need a source")
        if not str(record.get("checked_on", "")).strip():
            problems.append(f"{label}: real records need checked_on")
    return problems


def validate_stops(stops: object) -> list[str]:
    problems: list[str] = []
    if not isinstance(stops, list):
        return ["stops must be a list"]
    seen: set[str] = set()
    for index, stop in enumerate(stops):
        label = f"stop[{index}]"
        if not isinstance(stop, dict):
            problems.append(f"{label}: must be an object")
            continue
        sid = stop.get("id")
        label = f"stop '{sid}'" if isinstance(sid, str) and sid else label
        for field in REQUIRED_STOP_FIELDS:
            if field not in stop:
                problems.append(f"{label}: missing field '{field}'")
        if isinstance(sid, str) and sid:
            if sid in seen:
                problems.append(f"{label}: duplicate id")
            seen.add(sid)
        if "lat" in stop and not (_is_number(stop["lat"]) and -90 <= stop["lat"] <= 90):
            problems.append(f"{label}: lat must be a number from -90 to 90")
        if "lng" in stop and not (_is_number(stop["lng"]) and -180 <= stop["lng"] <= 180):
            problems.append(f"{label}: lng must be a number from -180 to 180")
        if stop.get("wheelchair") not in VALID_WHEELCHAIR:
            problems.append(f"{label}: wheelchair must be yes, no or unknown")
        problems.extend(_source_problems(stop, label))
    return problems


def validate_routes(routes: object, stop_ids: set[str] | None = None) -> list[str]:
    problems: list[str] = []
    if not isinstance(routes, list):
        return ["routes must be a list"]
    known = stop_ids if stop_ids is not None else {s["id"] for s in load_stops()}
    seen: set[str] = set()
    for index, route in enumerate(routes):
        label = f"route[{index}]"
        if not isinstance(route, dict):
            problems.append(f"{label}: must be an object")
            continue
        rid = route.get("id")
        label = f"route '{rid}'" if isinstance(rid, str) and rid else label
        for field in REQUIRED_ROUTE_FIELDS:
            if field not in route:
                problems.append(f"{label}: missing field '{field}'")
        if isinstance(rid, str) and rid:
            if rid in seen:
                problems.append(f"{label}: duplicate id")
            seen.add(rid)
        if route.get("mode") not in VALID_MODES:
            problems.append(f"{label}: mode must be 'bus' or 'shared_auto'")
        stops = route.get("stop_ids")
        minutes = route.get("minutes_between_stops")
        if not isinstance(stops, list) or len(stops) < 2:
            problems.append(f"{label}: stop_ids must list at least two stops")
        else:
            for sid in stops:
                if sid not in known:
                    problems.append(f"{label}: unknown stop id '{sid}'")
            if len(set(stops)) != len(stops):
                problems.append(f"{label}: stop_ids has a repeated stop")
        if not isinstance(minutes, list) or not all(_is_number(m) and m > 0 for m in minutes):
            problems.append(f"{label}: minutes_between_stops must be positive numbers")
        elif isinstance(stops, list) and len(minutes) != len(stops) - 1:
            problems.append(
                f"{label}: minutes_between_stops has {len(minutes)} entries but {len(stops) - 1} are needed"
            )
        fares = route.get("fares")
        if not isinstance(fares, dict):
            problems.append(f"{label}: fares must be an object")
        else:
            for key in ("base", "included_stops", "per_extra_stop", "cap"):
                if not _is_number(fares.get(key)) or fares.get(key) < 0:
                    problems.append(f"{label}: fares.{key} must be a non-negative number")
        for key in ("first_service", "last_service"):
            if not _hhmm_ok(route.get(key)):
                problems.append(f"{label}: {key} must be HH:MM")
        if not _is_number(route.get("frequency_min")) or route.get("frequency_min") <= 0:
            problems.append(f"{label}: frequency_min must be a positive number")
        if "vehicle_wheelchair" in route and route["vehicle_wheelchair"] not in VALID_WHEELCHAIR:
            problems.append(f"{label}: vehicle_wheelchair must be yes, no or unknown")
        problems.extend(_source_problems(route, label))
    return problems


def validate_config(config: object) -> list[str]:
    problems: list[str] = []
    if not isinstance(config, dict):
        return ["config must be an object"]
    for key in ("walk_factor", "walk_speed_m_per_min", "wait_factor", "auto_speed_m_per_min"):
        if not _is_number(config.get(key)) or config.get(key) <= 0:
            problems.append(f"config: {key} must be a positive number")
    auto = config.get("auto_fare")
    if not isinstance(auto, dict):
        problems.append("config: auto_fare must be an object")
    else:
        for key in ("base", "included_km", "per_km"):
            if not _is_number(auto.get(key)) or auto.get(key) < 0:
                problems.append(f"config: auto_fare.{key} must be a non-negative number")
    profiles = config.get("profiles")
    if not isinstance(profiles, dict):
        problems.append("config: profiles must be an object")
    else:
        for pid, profile in profiles.items():
            if not isinstance(profile, dict) or not _is_number(profile.get("default_max_walk")):
                problems.append(f"config: profile '{pid}' needs default_max_walk")
    if not isinstance(config.get("assumptions"), list) or not config["assumptions"]:
        problems.append("config: assumptions must be a non-empty list")
    return problems


def load_stops(path: Path | None = None) -> list[dict]:
    data = _read_json(path or DATA_DIR / "stops.json")
    stops = data.get("stops")
    problems = validate_stops(stops)
    if problems:
        raise DataError("; ".join(problems))
    return stops


def load_routes(path: Path | None = None, stops: list[dict] | None = None) -> list[dict]:
    data = _read_json(path or DATA_DIR / "routes.json")
    routes = data.get("routes")
    stop_ids = {s["id"] for s in (stops if stops is not None else load_stops())}
    problems = validate_routes(routes, stop_ids)
    if problems:
        raise DataError("; ".join(problems))
    return routes


def load_config(path: Path | None = None) -> dict:
    config = _read_json(path or DATA_DIR / "config.json")
    problems = validate_config(config)
    if problems:
        raise DataError("; ".join(problems))
    return config


def validate_data() -> list[str]:
    """Return a list of problems. An empty list means the data is valid."""
    try:
        stops = load_stops()
        routes = load_routes(stops=stops)
        config = load_config()
    except DataError as exc:
        return [str(exc)]
    problems = validate_stops(stops)
    problems += validate_routes(routes, {s["id"] for s in stops})
    problems += validate_config(config)
    return problems


def load_all() -> dict:
    """Load stops, routes and config with quick id lookups."""
    stops = load_stops()
    routes = load_routes(stops=stops)
    config = load_config()
    return {
        "stops": stops,
        "routes": routes,
        "config": config,
        "stops_by_id": {s["id"]: s for s in stops},
        "routes_by_id": {r["id"]: r for r in routes},
    }


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Straight-line distance between two points, in metres."""
    radius = 6371000.0
    rad = math.radians
    d_lat = rad(lat2 - lat1)
    d_lng = rad(lng2 - lng1)
    h = math.sin(d_lat / 2) ** 2 + math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.sin(d_lng / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(h))


def walking_meters(lat1: float, lng1: float, lat2: float, lng2: float, walk_factor: float) -> int:
    """Estimated walking distance: straight-line distance x walk_factor."""
    return round(haversine_m(lat1, lng1, lat2, lng2) * walk_factor)


def stops_near(
    stops: list[dict],
    lat: float,
    lng: float,
    max_walk_m: float,
    walk_factor: float,
) -> list[tuple[dict, int]]:
    """Stops within the walking limit, nearest first, with estimated walk metres."""
    found: list[tuple[dict, int]] = []
    for stop in stops:
        metres = walking_meters(lat, lng, stop["lat"], stop["lng"], walk_factor)
        if metres <= max_walk_m:
            found.append((stop, metres))
    found.sort(key=lambda item: (item[1], item[0]["id"]))
    return found


def is_demo(record: dict) -> bool:
    """True when a record uses demo data (shown with a Demo tag in the UI)."""
    return record.get("data_type") != "real"


def record_problems(record: dict) -> list[str]:
    """Validate one stop or route record on its own."""
    fields = REQUIRED_ROUTE_FIELDS if "stop_ids" in record or "mode" in record else REQUIRED_STOP_FIELDS
    missing = [f for f in fields if f not in record]
    if missing:
        return [f"missing fields: {', '.join(missing)}"]
    return _source_problems(record, str(record.get("id", "record")))


def main() -> int:
    problems = validate_data()
    if problems:
        print("Data problems found:")
        for problem in problems:
            print(" -", problem)
        return 1
    data = load_all()
    stops = data["stops"]
    routes = data["routes"]
    demo_stops = sum(1 for s in stops if is_demo(s))
    demo_routes = sum(1 for r in routes if is_demo(r))
    buses = sum(1 for r in routes if r["mode"] == "bus")
    autos = sum(1 for r in routes if r["mode"] == "shared_auto")
    print(f"Data OK: {len(stops)} stops ({demo_stops} demo), {len(routes)} routes ({buses} bus, {autos} shared auto, {demo_routes} demo)")
    print(f"Config: walk factor {data['config']['walk_factor']}, walk speed {data['config']['walk_speed_m_per_min']} m/min, {len(data['config']['profiles'])} profiles")
    return 0


if __name__ == "__main__":
    sys.exit(main())

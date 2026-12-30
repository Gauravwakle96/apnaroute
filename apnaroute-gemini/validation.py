"""Automated transport data validation for the ApnaRoute prototype.

Run:
    python validation.py

Checks the seed dataset (data/transport.json) and the live SQLite database.
Exit code 1 means at least one ERROR was found.
"""
from __future__ import annotations

import math
import sys

import db

VALID_STATUS = {"VERIFIED", "ESTIMATED", "DEMO", "OUTDATED", "UNAVAILABLE"}
VALID_WC = {"yes", "no", "unknown"}
VALID_BOOKING = {"ADVANCE_BOOKING", "ONBOARD_PAYMENT", "OPERATOR_EXTERNAL_BOOKING", "NO_BOOKING_REQUIRED"}


def issue(entity: str, record_id, message: str, severity: str = "ERROR") -> dict:
    return {"entity": entity, "id": record_id, "issue": message, "severity": severity}


def hm(value: str) -> int | None:
    try:
        h, m = str(value).split(":")
        h, m = int(h), int(m)
        if 0 <= h <= 23 and 0 <= m <= 59:
            return h * 60 + m
    except (ValueError, AttributeError):
        pass
    return None


def validate_dataset(data: dict) -> list[dict]:
    issues: list[dict] = []
    mode_ids = set()
    for m in data.get("modes", []):
        if m["id"] in mode_ids:
            issues.append(issue("mode", m["id"], "duplicate mode id"))
        mode_ids.add(m["id"])
        if m.get("dataStatus") not in VALID_STATUS:
            issues.append(issue("mode", m["id"], "invalid data status"))
    operator_ids = set()
    for o in data.get("operators", []):
        if o["id"] in operator_ids:
            issues.append(issue("operator", o["id"], "duplicate operator id"))
        operator_ids.add(o["id"])
        if o.get("bookingMethod") not in VALID_BOOKING:
            issues.append(issue("operator", o["id"], "invalid booking method"))
        if o.get("dataStatus") not in VALID_STATUS:
            issues.append(issue("operator", o["id"], "invalid data status"))

    stop_ids = set()
    coords = {}
    for s in data.get("stops", []):
        sid = s.get("id")
        if sid in stop_ids:
            issues.append(issue("stop", sid, "duplicate stop id"))
        stop_ids.add(sid)
        lat, lon = s.get("lat"), s.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            issues.append(issue("stop", sid, "coordinates are missing or not numbers"))
        else:
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                issues.append(issue("stop", sid, "coordinates out of range"))
            if abs(lat) < 0.01 and abs(lon) < 0.01:
                issues.append(issue("stop", sid, "coordinates look like 0,0"))
            coords[sid] = (lat, lon)
        if s.get("wheelchair") not in VALID_WC:
            issues.append(issue("stop", sid, "wheelchair value must be yes/no/unknown"))
        if s.get("dataStatus") not in VALID_STATUS:
            issues.append(issue("stop", sid, "invalid data status (coordinates are demo)"))
        if not s.get("name"):
            issues.append(issue("stop", sid, "missing name"))

    seen_routes = set()
    schedule_routes = {sc["routeId"] for sc in data.get("schedules", [])}
    for r in data.get("routes", []):
        rid = r.get("id")
        if rid in seen_routes:
            issues.append(issue("route", rid, "duplicate route id"))
        seen_routes.add(rid)
        if r.get("modeId") not in mode_ids:
            issues.append(issue("route", rid, "unknown mode"))
        if r.get("operatorId") not in operator_ids:
            issues.append(issue("route", rid, "unknown operator"))
        if rid not in schedule_routes:
            issues.append(issue("route", rid, "missing schedule"))
        seq = r.get("stops", [])
        if len(seq) < 2:
            issues.append(issue("route", rid, "route needs at least two stops"))
        seen_seq = set()
        seen_stop = set()
        last_min = -1
        for i, rs in enumerate(seq):
            if rs["stopId"] not in stop_ids:
                issues.append(issue("route", rid, f"stop {rs['stopId']} does not exist"))
            if rs["stopId"] in seen_stop:
                issues.append(issue("route", rid, f"stop {rs['stopId']} repeated in sequence"))
            seen_stop.add(rs["stopId"])
            if rs["seq"] in seen_seq:
                issues.append(issue("route", rid, f"duplicate sequence number {rs['seq']}"))
            seen_seq.add(rs["seq"])
            if rs["seq"] != i + 1:
                issues.append(issue("route", rid, "stop sequence must be 1..n with no gaps", "WARNING"))
            if not isinstance(rs.get("minutesFromStart"), (int, float)) or rs["minutesFromStart"] < 0:
                issues.append(issue("route", rid, "minutes from start must be >= 0"))
            elif rs["minutesFromStart"] <= last_min and i > 0:
                issues.append(issue("route", rid, "travel minutes must increase along the route"))
            last_min = rs.get("minutesFromStart", last_min)
            if rs["stopId"] in coords and i > 0 and seq[i - 1]["stopId"] in coords:
                a, b = coords[seq[i - 1]["stopId"]], coords[rs["stopId"]]
                km = math.dist(a, b) * 111.0
                if km > 15:
                    issues.append(issue("route", rid, f"gap of about {km:.0f} km before {rs['stopId']}", "WARNING"))
                if km < 0.001:
                    issues.append(issue("route", rid, f"zero distance between consecutive stops at {rs['stopId']}", "WARNING"))
        if seq and coords and all(x["stopId"] in coords for x in seq):
            if hm(f'{int(seq[-1]["minutesFromStart"]) // 60:02d}:{int(seq[-1]["minutesFromStart"]) % 60:02d}') is None:
                issues.append(issue("route", rid, "route duration is invalid"))

    for sc in data.get("schedules", []):
        if sc.get("routeId") not in seen_routes:
            issues.append(issue("schedule", sc.get("routeId"), "schedule for unknown route"))
        first, last = hm(sc.get("firstService")), hm(sc.get("lastService"))
        if first is None or last is None or last <= first:
            issues.append(issue("schedule", sc.get("routeId"), "first/last service times are invalid"))
        if not isinstance(sc.get("frequencyMin"), int) or sc["frequencyMin"] <= 0:
            issues.append(issue("schedule", sc.get("routeId"), "frequency must be a positive integer"))
        if sc.get("dataStatus") not in VALID_STATUS:
            issues.append(issue("schedule", sc.get("routeId"), "invalid data status"))

    for v in data.get("vehicles", []):
        if v.get("operatorId") not in operator_ids:
            issues.append(issue("vehicle", v.get("id"), "unknown operator"))
        if v.get("routeId") and v["routeId"] not in seen_routes:
            issues.append(issue("vehicle", v.get("id"), "vehicle references unknown route"))
        if v.get("modeId") not in mode_ids:
            issues.append(issue("vehicle", v.get("id"), "unknown mode"))
        if v.get("wheelchair") not in VALID_WC:
            issues.append(issue("vehicle", v.get("id"), "wheelchair value must be yes/no/unknown"))
        if v.get("wheelchair") == "yes" and not v.get("accessibilityVerified"):
            issues.append(issue("vehicle", v.get("id"), "accessible vehicle is not marked verified", "WARNING"))

    for f in data.get("fareRules", []):
        for key in ("baseFare", "perStopFare", "perKmFare", "minFare"):
            if not isinstance(f.get(key, 0), (int, float)) or f.get(key, 0) < 0:
                issues.append(issue("fare_rule", f.get("id"), f"{key} must be >= 0"))
        if f.get("modeId") not in mode_ids:
            issues.append(issue("fare_rule", f.get("id"), "unknown mode"))
        if f.get("maxFare") is not None and f["maxFare"] < f.get("minFare", 0):
            issues.append(issue("fare_rule", f.get("id"), "maxFare is below minFare"))

    for a in data.get("accessibility", []):
        if a.get("stepFree") not in VALID_WC or a.get("wheelchairSpace") not in VALID_WC:
            issues.append(issue("accessibility", f'{a.get("entityType")}:{a.get("entityId")}', "accessibility values must be yes/no/unknown"))
        if a.get("entityType") == "route" and a.get("entityId") not in seen_routes:
            issues.append(issue("accessibility", a.get("entityId"), "accessibility for unknown route"))

    # Connectivity: every pair of stops must be connected through ride and walk edges.
    if stop_ids and coords:
        adj = {sid: set() for sid in stop_ids}
        for r in data.get("routes", []):
            ids = [x["stopId"] for x in r.get("stops", []) if x["stopId"] in stop_ids]
            for a, b in zip(ids, ids[1:]):
                adj[a].add(b)
                adj[b].add(a)
        for sid, (lat, lon) in coords.items():
            for other, (lat2, lon2) in coords.items():
                if sid != other and abs(lat - lat2) < 0.011 and abs(lon - lon2) < 0.011:
                    adj[sid].add(other)
        start = next(iter(stop_ids))
        seen = {start}
        stack = [start]
        while stack:
            cur = stack.pop()
            for nxt in adj.get(cur, ()):
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
        for sid in sorted(stop_ids - seen):
            issues.append(issue("network", sid, "stop is disconnected from the network", "WARNING"))
    return issues


def validate_db(conn) -> list[dict]:
    data = db.load_dataset()
    issues = validate_dataset(data)
    # Compare with the live database so admin edits are also validated.
    route_ids = {r["id"] for r in conn.execute("SELECT id FROM routes")}
    stop_ids = {r["id"] for r in conn.execute("SELECT id FROM stops")}
    for r in conn.execute("SELECT * FROM routes"):
        if not conn.execute("SELECT 1 FROM route_stops WHERE route_id = ? LIMIT 1", (r["id"],)).fetchone():
            issues.append(issue("route", r["id"], "route has no stop sequence in the database"))
        if not conn.execute("SELECT 1 FROM vehicle_schedules WHERE route_id = ?", (r["id"],)).fetchone():
            issues.append(issue("route", r["id"], "route has no schedule in the database"))
    for rs in conn.execute("SELECT route_id, stop_id FROM route_stops"):
        if rs["route_id"] not in route_ids or rs["stop_id"] not in stop_ids:
            issues.append(issue("route_stops", f'{rs["route_id"]}:{rs["stop_id"]}', "broken route-stop relationship"))
    for s in conn.execute("SELECT * FROM stops"):
        if s["lat"] is None or s["lon"] is None or not (-90 <= s["lat"] <= 90) or not (-180 <= s["lon"] <= 180):
            issues.append(issue("stop", s["id"], "invalid coordinates in database"))
        if s["wheelchair"] not in VALID_WC:
            issues.append(issue("stop", s["id"], "invalid wheelchair value in database"))
    for r in conn.execute("SELECT * FROM routes"):
        if r["mode_id"] not in {m["id"] for m in conn.execute("SELECT id FROM transport_modes")}:
            issues.append(issue("route", r["id"], "route mode missing in database"))
    return issues


def summary(issues: list[dict]) -> dict:
    errors = [i for i in issues if i["severity"] == "ERROR"]
    warnings = [i for i in issues if i["severity"] != "ERROR"]
    return {"total": len(issues), "errors": len(errors), "warnings": len(warnings), "issues": issues}


if __name__ == "__main__":
    conn = db.init_db()
    result = summary(validate_db(conn))
    print(f"Validation: {result['errors']} error(s), {result['warnings']} warning(s)")
    for i in result["issues"]:
        print(f"  [{i['severity']}] {i['entity']} {i['id']}: {i['issue']}")
    sys.exit(1 if result["errors"] else 0)

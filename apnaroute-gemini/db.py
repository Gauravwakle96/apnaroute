"""SQLite schema, migrations, connection helper and seed for ApnaRoute.

Run directly to create or reset the database:
    python db.py            # create and seed if empty
    python db.py --reset    # drop all transport data and seed again
"""
from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "data" / "transport.json"
DEFAULT_DB = ROOT / "data" / "apnaroute.db"

MIGRATIONS = [
    (
        1,
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            device_id TEXT UNIQUE,
            display_name TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS user_profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name TEXT,
            profile_key TEXT NOT NULL DEFAULT 'student',
            max_budget REAL,
            max_walk_m REAL,
            preferred_mode TEXT,
            max_transfers INTEGER,
            accessibility_needs TEXT NOT NULL DEFAULT '[]',
            comfort_prefs TEXT NOT NULL DEFAULT '[]',
            safety_prefs TEXT NOT NULL DEFAULT '[]',
            is_default INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS transport_modes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT,
            available INTEGER NOT NULL DEFAULT 1,
            data_status TEXT NOT NULL DEFAULT 'DEMO',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS transport_operators (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            type TEXT,
            booking_method TEXT NOT NULL,
            booking_url TEXT,
            notes TEXT,
            data_status TEXT NOT NULL DEFAULT 'DEMO',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS routes (
            id TEXT PRIMARY KEY,
            short_name TEXT NOT NULL,
            name TEXT NOT NULL,
            mode_id TEXT NOT NULL REFERENCES transport_modes(id),
            operator_id TEXT NOT NULL REFERENCES transport_operators(id),
            color TEXT,
            data_status TEXT NOT NULL DEFAULT 'DEMO',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stops (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            name_hi TEXT,
            name_mr TEXT,
            landmark TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            wheelchair TEXT NOT NULL DEFAULT 'unknown',
            area TEXT,
            aliases TEXT NOT NULL DEFAULT '[]',
            data_status TEXT NOT NULL DEFAULT 'DEMO',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS route_stops (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
            stop_id TEXT NOT NULL REFERENCES stops(id),
            seq INTEGER NOT NULL,
            minutes_from_start INTEGER NOT NULL,
            UNIQUE(route_id, stop_id, seq)
        );
        CREATE TABLE IF NOT EXISTS vehicles (
            id TEXT PRIMARY KEY,
            operator_id TEXT NOT NULL REFERENCES transport_operators(id),
            route_id TEXT REFERENCES routes(id),
            mode_id TEXT NOT NULL REFERENCES transport_modes(id),
            reg_code TEXT,
            vehicle_type TEXT,
            wheelchair TEXT NOT NULL DEFAULT 'unknown',
            accessibility_verified INTEGER NOT NULL DEFAULT 0,
            data_status TEXT NOT NULL DEFAULT 'DEMO',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS vehicle_schedules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            route_id TEXT NOT NULL UNIQUE REFERENCES routes(id) ON DELETE CASCADE,
            first_service TEXT NOT NULL,
            last_service TEXT NOT NULL,
            frequency_min INTEGER NOT NULL CHECK(frequency_min > 0),
            operating_days TEXT,
            data_status TEXT NOT NULL DEFAULT 'DEMO',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS fare_rules (
            id TEXT PRIMARY KEY,
            route_id TEXT REFERENCES routes(id),
            mode_id TEXT NOT NULL REFERENCES transport_modes(id),
            base_fare REAL NOT NULL DEFAULT 0,
            per_stop_fare REAL NOT NULL DEFAULT 0,
            per_km_fare REAL NOT NULL DEFAULT 0,
            min_fare REAL NOT NULL DEFAULT 0,
            max_fare REAL,
            notes TEXT,
            data_status TEXT NOT NULL DEFAULT 'ESTIMATED',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS accessibility_info (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            step_free TEXT NOT NULL DEFAULT 'unknown',
            wheelchair_space TEXT NOT NULL DEFAULT 'unknown',
            verified INTEGER NOT NULL DEFAULT 0,
            notes TEXT,
            data_status TEXT NOT NULL DEFAULT 'UNAVAILABLE',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS journey_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES users(id),
            raw_text TEXT,
            parsed_json TEXT NOT NULL DEFAULT '{}',
            from_stop_id TEXT,
            to_stop_id TEXT,
            travel_date TEXT,
            departure_time TEXT,
            arrival_deadline TEXT,
            budget REAL,
            passengers INTEGER NOT NULL DEFAULT 1,
            profile TEXT NOT NULL DEFAULT 'student',
            max_walk_m REAL,
            accessibility TEXT NOT NULL DEFAULT '[]',
            preferences TEXT NOT NULL DEFAULT '[]',
            language TEXT DEFAULT 'en',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS optimized_routes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id INTEGER NOT NULL REFERENCES journey_requests(id) ON DELETE CASCADE,
            option_key TEXT NOT NULL,
            objective TEXT,
            summary_json TEXT NOT NULL,
            duration_min INTEGER,
            fare REAL,
            walking_m REAL,
            transfers INTEGER,
            arrival_time TEXT,
            accessibility_status TEXT,
            booking_availability TEXT,
            data_status TEXT,
            explanation TEXT,
            created_at TEXT NOT NULL,
            UNIQUE(request_id, option_key)
        );
        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reference TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id),
            request_id INTEGER REFERENCES journey_requests(id),
            optimized_route_id INTEGER REFERENCES optimized_routes(id),
            from_stop_id TEXT,
            to_stop_id TEXT,
            mode TEXT,
            operator_id TEXT,
            vehicle_id TEXT,
            booking_method TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'demo_created',
            passenger_count INTEGER NOT NULL DEFAULT 1,
            unit_fare REAL NOT NULL DEFAULT 0,
            total_fare REAL NOT NULL DEFAULT 0,
            currency TEXT NOT NULL DEFAULT 'INR',
            is_demo INTEGER NOT NULL DEFAULT 1,
            instructions TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            cancelled_at TEXT
        );
        CREATE TABLE IF NOT EXISTS tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
            reference TEXT NOT NULL UNIQUE,
            route_summary TEXT,
            passenger_count INTEGER NOT NULL DEFAULT 1,
            total_fare REAL NOT NULL DEFAULT 0,
            valid_from TEXT,
            valid_until TEXT,
            status TEXT NOT NULL DEFAULT 'demo_not_valid',
            is_demo INTEGER NOT NULL DEFAULT 1,
            watermark TEXT NOT NULL DEFAULT 'DEMO - NOT VALID FOR TRAVEL',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS bus_passes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reference TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id),
            ticket_id INTEGER REFERENCES tickets(id),
            option_key TEXT,
            pass_type TEXT NOT NULL CHECK(pass_type IN ('daily', 'monthly')),
            valid_from TEXT NOT NULL,
            valid_to TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'demo_active',
            is_demo INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS journey_tracking (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES users(id),
            ticket_reference TEXT NOT NULL UNIQUE,
            option_json TEXT NOT NULL,
            current_stop_id TEXT,
            next_stop_id TEXT,
            step_index INTEGER NOT NULL DEFAULT 0,
            progress REAL NOT NULL DEFAULT 0,
            tracking_source TEXT NOT NULL DEFAULT 'simulated',
            is_live INTEGER NOT NULL DEFAULT 0,
            stale INTEGER NOT NULL DEFAULT 0,
            last_updated TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reference TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id),
            ticket_reference TEXT,
            rating INTEGER CHECK(rating IS NULL OR (rating >= 1 AND rating <= 5)),
            type TEXT NOT NULL,
            category TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'received',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS complaints (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reference TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id),
            ticket_reference TEXT,
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            location TEXT,
            status TEXT NOT NULL DEFAULT 'received',
            resolution_notes TEXT,
            submitted_to TEXT NOT NULL DEFAULT 'local_application_database',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS lost_found (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reference TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id),
            ticket_reference TEXT,
            item_description TEXT NOT NULL,
            place TEXT,
            lost_at TEXT,
            status TEXT NOT NULL DEFAULT 'received',
            notes TEXT,
            submitted_to TEXT NOT NULL DEFAULT 'local_application_database',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS emergency_contacts (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            number TEXT NOT NULL,
            category TEXT,
            description TEXT,
            data_status TEXT NOT NULL DEFAULT 'VERIFIED',
            source TEXT,
            verified_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_stops_area ON stops(area);
        CREATE INDEX IF NOT EXISTS idx_route_stops_route ON route_stops(route_id, seq);
        CREATE INDEX IF NOT EXISTS idx_optimized_request ON optimized_routes(request_id);
        CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
        CREATE INDEX IF NOT EXISTS idx_tracking_user ON journey_tracking(user_id);
        """,
    ),
]


MIGRATIONS.append((
    2,
    """
    CREATE TABLE IF NOT EXISTS ai_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        ok INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        latency_ms INTEGER,
        model TEXT,
        created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_cache (
        cache_key TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        value_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
    );
    """,
))


MIGRATIONS.append((
    3,
    """
    CREATE TABLE IF NOT EXISTS journey_segments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        optimized_route_id INTEGER NOT NULL REFERENCES optimized_routes(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        mode_id TEXT,
        route_id TEXT,
        from_stop_id TEXT,
        to_stop_id TEXT,
        minutes INTEGER,
        fare REAL,
        walking_m INTEGER,
        operator_id TEXT,
        vehicle_id TEXT,
        data_status TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_journey_segments_route ON journey_segments(optimized_route_id, seq);
    CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_ref TEXT,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        reference_id TEXT,
        created_at TEXT NOT NULL,
        read_at TEXT
    );
    """,
))


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def db_path() -> Path:
    return Path(os.environ.get("APNAROUTE_DB") or DEFAULT_DB)


def connect(path: Path | None = None) -> sqlite3.Connection:
    path = path or db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def migrate(conn: sqlite3.Connection) -> None:
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)")
    applied = {row["version"] for row in conn.execute("SELECT version FROM schema_migrations")}
    for version, sql in MIGRATIONS:
        if version in applied:
            continue
        conn.executescript(sql)
        conn.execute("INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)", (version, now_iso()))
        conn.commit()


def load_dataset(path: Path | None = None) -> dict:
    path = path or DATA_FILE
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _insert_dataset(conn: sqlite3.Connection, data: dict) -> None:
    ts = now_iso()
    for m in data["modes"]:
        conn.execute(
            "INSERT INTO transport_modes (id, name, category, description, available, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (m["id"], m["name"], m["category"], m.get("description"), m.get("available", 1), m.get("dataStatus", "DEMO"), m.get("source"), m.get("verifiedAt"), ts, ts),
        )
    for o in data["operators"]:
        conn.execute(
            "INSERT INTO transport_operators (id, name, type, booking_method, booking_url, notes, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (o["id"], o["name"], o.get("type"), o["bookingMethod"], o.get("bookingUrl"), o.get("notes"), o.get("dataStatus", "DEMO"), o.get("source"), o.get("verifiedAt"), ts, ts),
        )
    for s in data["stops"]:
        conn.execute(
            "INSERT INTO stops (id, name, name_hi, name_mr, landmark, lat, lon, wheelchair, area, aliases, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (s["id"], s["name"], s.get("nameHi"), s.get("nameMr"), s.get("landmark"), s["lat"], s["lon"], s.get("wheelchair", "unknown"), s.get("area"), json.dumps(s.get("aliases", []), ensure_ascii=False), s.get("dataStatus", "DEMO"), s.get("source"), s.get("verifiedAt"), ts, ts),
        )
    for r in data["routes"]:
        conn.execute(
            "INSERT INTO routes (id, short_name, name, mode_id, operator_id, color, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (r["id"], r["shortName"], r["name"], r["modeId"], r["operatorId"], r.get("color"), r.get("dataStatus", "DEMO"), r.get("source"), r.get("verifiedAt"), ts, ts),
        )
        for rs in r["stops"]:
            conn.execute(
                "INSERT INTO route_stops (route_id, stop_id, seq, minutes_from_start) VALUES (?,?,?,?)",
                (r["id"], rs["stopId"], rs["seq"], rs["minutesFromStart"]),
            )
    for v in data["vehicles"]:
        conn.execute(
            "INSERT INTO vehicles (id, operator_id, route_id, mode_id, reg_code, vehicle_type, wheelchair, accessibility_verified, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (v["id"], v["operatorId"], v.get("routeId"), v["modeId"], v.get("regCode"), v.get("vehicleType"), v.get("wheelchair", "unknown"), v.get("accessibilityVerified", 0), v.get("dataStatus", "DEMO"), v.get("source"), v.get("verifiedAt"), ts, ts),
        )
    for sc in data["schedules"]:
        conn.execute(
            "INSERT INTO vehicle_schedules (route_id, first_service, last_service, frequency_min, operating_days, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (sc["routeId"], sc["firstService"], sc["lastService"], sc["frequencyMin"], sc.get("operatingDays"), sc.get("dataStatus", "DEMO"), sc.get("source"), sc.get("verifiedAt"), ts, ts),
        )
    for f in data["fareRules"]:
        conn.execute(
            "INSERT INTO fare_rules (id, route_id, mode_id, base_fare, per_stop_fare, per_km_fare, min_fare, max_fare, notes, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (f["id"], f.get("routeId"), f["modeId"], f["baseFare"], f.get("perStopFare", 0), f.get("perKmFare", 0), f.get("minFare", 0), f.get("maxFare"), f.get("notes"), f.get("dataStatus", "ESTIMATED"), f.get("source"), f.get("verifiedAt"), ts, ts),
        )
    for a in data["accessibility"]:
        conn.execute(
            "INSERT INTO accessibility_info (entity_type, entity_id, step_free, wheelchair_space, verified, notes, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (a["entityType"], a["entityId"], a.get("stepFree", "unknown"), a.get("wheelchairSpace", "unknown"), a.get("verified", 0), a.get("notes"), a.get("dataStatus", "UNAVAILABLE"), a.get("source"), a.get("verifiedAt"), ts, ts),
        )
    for e in data["emergencyContacts"]:
        conn.execute(
            "INSERT INTO emergency_contacts (id, name, number, category, description, data_status, source, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (e["id"], e["name"], e["number"], e.get("category"), e.get("description"), e.get("dataStatus", "VERIFIED"), e.get("source"), e.get("verifiedAt"), ts, ts),
        )
    conn.commit()


TRANSPORT_TABLES = [
    "optimized_routes", "journey_requests", "tickets", "bookings", "bus_passes",
    "route_stops", "vehicle_schedules", "vehicles", "fare_rules", "accessibility_info",
    "routes", "stops", "transport_modes", "transport_operators", "emergency_contacts",
]


def reset_transport(conn: sqlite3.Connection) -> None:
    for table in TRANSPORT_TABLES:
        conn.execute(f"DELETE FROM {table}")
    conn.commit()


def seed(conn: sqlite3.Connection, force: bool = False) -> bool:
    """Seed transport data if the database has no stops (or force=True)."""
    count = conn.execute("SELECT COUNT(*) AS n FROM stops").fetchone()["n"]
    if count and not force:
        return False
    if force:
        reset_transport(conn)
    _insert_dataset(conn, load_dataset())
    return True


def init_db(force: bool = False, path: Path | None = None) -> sqlite3.Connection:
    conn = connect(path)
    migrate(conn)
    seed(conn, force=force)
    return conn


def get_or_create_user(conn: sqlite3.Connection, device_id: str | None) -> int | None:
    """A device id is a random id kept in the browser. It is not a login."""
    if not device_id or not isinstance(device_id, str):
        return None
    device_id = device_id.strip()[:80]
    if not device_id:
        return None
    row = conn.execute("SELECT id FROM users WHERE device_id = ?", (device_id,)).fetchone()
    if row:
        return row["id"]
    ts = now_iso()
    cur = conn.execute(
        "INSERT INTO users (device_id, display_name, created_at, updated_at) VALUES (?,?,?,?)",
        (device_id, None, ts, ts),
    )
    conn.commit()
    return cur.lastrowid


if __name__ == "__main__":
    import sys

    force = "--reset" in sys.argv
    conn = init_db(force=force)
    print(f"Database ready at {db_path()}")
    for table in ("stops", "routes", "vehicles", "vehicle_schedules", "fare_rules", "emergency_contacts"):
        n = conn.execute(f"SELECT COUNT(*) AS n FROM {table}").fetchone()["n"]
        print(f"  {table}: {n}")

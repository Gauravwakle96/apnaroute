-- ApnaRoute Cloudflare D1 / SQLite persistent schema
-- Mirrors the data trust and accessibility verification model in src/data & src/worker.

CREATE TABLE IF NOT EXISTS stops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_hi TEXT,
  name_mr TEXT,
  area TEXT,
  landmark TEXT,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  wheelchair TEXT NOT NULL DEFAULT 'unknown' CHECK (wheelchair IN ('yes', 'no', 'unknown', 'outdated')),
  ramp_available TEXT NOT NULL DEFAULT 'unknown' CHECK (ramp_available IN ('yes', 'no', 'unknown', 'outdated')),
  elevator_available TEXT NOT NULL DEFAULT 'unknown' CHECK (elevator_available IN ('yes', 'no', 'unknown', 'outdated')),
  data_type TEXT NOT NULL DEFAULT 'demo' CHECK (data_type IN ('demo', 'real')),
  source TEXT NOT NULL,
  checked_on TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_hi TEXT,
  name_mr TEXT,
  color TEXT NOT NULL DEFAULT '#245B45',
  frequency_min INTEGER NOT NULL CHECK (frequency_min > 0),
  first_bus TEXT NOT NULL,
  last_bus TEXT NOT NULL,
  bus_wheelchair TEXT NOT NULL DEFAULT 'unknown' CHECK (bus_wheelchair IN ('yes', 'no', 'unknown', 'outdated')),
  data_type TEXT NOT NULL DEFAULT 'demo' CHECK (data_type IN ('demo', 'real')),
  source TEXT NOT NULL,
  checked_on TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS route_stops (
  route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  stop_id TEXT NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
  minutes_from_start INTEGER NOT NULL CHECK (minutes_from_start >= 0),
  PRIMARY KEY (route_id, seq)
);

CREATE TABLE IF NOT EXISTS feedback_reports (
  reference TEXT PRIMARY KEY,
  stop_id TEXT NOT NULL REFERENCES stops(id),
  issue TEXT NOT NULL CHECK (issue IN ('no_service', 'wrong_timetable', 'wrong_stop_info', 'access_problem', 'missing_stop', 'other')),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  reviewer_note TEXT,
  created_at TEXT NOT NULL,
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  note TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  profile TEXT,
  language TEXT,
  destination_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_route_stops_stop ON route_stops(stop_id);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback_reports(status);
CREATE INDEX IF NOT EXISTS idx_analytics_type ON analytics_events(event_type);

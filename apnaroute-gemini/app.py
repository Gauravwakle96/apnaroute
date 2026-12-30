"""ApnaRoute optional phase 8 server.

Serves the static site (../apnaroute-site) and adds one API endpoint:

    POST /api/understand  { "text": "...", "current": { ... } }
      -> { "ok": true, "source": "gemini", "data": { from, to, time, profile, budget, max_walk, priority } }
      -> { "ok": false, "error": "..." }  (the page then uses keyword matching)

The Gemini key stays on the server (read from .env). The server only turns
free text into form fields. It never creates routes, fares or timings.
Every value is checked against the stop and profile lists from js/data.js.

Run:
    pip install -r requirements.txt
    python app.py
Then open http://127.0.0.1:53721/
"""
from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

ROOT = Path(__file__).resolve().parent
SITE = (ROOT.parent / "apnaroute-site").resolve()
GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"
TIMEOUT_SECONDS = 12

PROFILES = ("student", "elderly", "wheelchair", "tourist")
PRIORITIES = ("fare", "walking", "time")
FIELDS = ("from", "to", "time", "profile", "budget", "max_walk", "priority")


def load_env(path: Path | None = None) -> dict[str, str]:
    """Read KEY=VALUE lines from .env. Missing file gives an empty dict."""
    path = path or ROOT / ".env"
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


ENV = load_env()
# Environment variables win over .env so a hosting panel can set them.
# An explicitly empty GEMINI_API_KEY turns Gemini off (keyword mode only).
GEMINI_API_KEY = os.environ["GEMINI_API_KEY"] if "GEMINI_API_KEY" in os.environ else ENV.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL") or ENV.get("GEMINI_MODEL", "gemini-3.5-flash-lite")


def read_stops() -> list[dict[str, str]]:
    """Stop ids and names come from js/data.js so the page and server agree."""
    data_js = (SITE / "js" / "data.js").read_text(encoding="utf-8")
    stops = []
    pattern = re.compile(
        r'stop\(\s*"([a-z0-9_]+)"\s*,\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*"([^"]+)"'
    )
    for match in pattern.finditer(data_js):
        stops.append({"id": match.group(1), "name": match.group(2), "hi": match.group(3), "mr": match.group(4)})
    return stops


STOPS = read_stops()
STOP_IDS = {s["id"] for s in STOPS}


def clean_text(text: object) -> str:
    """Drop e-mail addresses and long digit runs; keep the text short."""
    value = str(text or "")
    value = re.sub(r"[^\s@]+@[^\s@]+\.[^\s@]+", " ", value)
    value = re.sub(r"\+?\d[\d\s-]{7,}\d", " ", value)
    value = re.sub(r"\s+", " ", value).strip()
    return value[:300]


def build_prompt(text: str, current: dict) -> str:
    stop_lines = "\n".join(
        f'- {s["id"]}: {s["name"]} / {s["hi"]} / {s["mr"]}' for s in STOPS
    )
    return (
        "You convert a traveller's sentence into journey form fields for a city bus planner.\n"
        "Return one JSON object only, with exactly these keys: "
        "from, to, time, profile, budget, max_walk, priority, missing.\n"
        "- from and to: stop ids from the list below only, or null.\n"
        "- time: 24-hour HH:MM, or null.\n"
        "- profile: one of student, elderly, wheelchair, tourist, or null.\n"
        "- budget: number in Indian rupees, or null.\n"
        "- max_walk: number of metres, or null.\n"
        "- priority: one of fare, walking, time, or null.\n"
        "- missing: array of field names that you could not find in the sentence.\n"
        "The sentence can be in English, Hindi or Marathi (Devanagari).\n"
        "Match Hindi and Marathi place names to the closest stop in the list, for example "
        "रेलवे स्टेशन / रेल्वे स्टेशन = railway_station, नंदनवन = nandanvan, सिडको / सिडको बस स्टँड = cidco, "
        "नंदनवन कॉलोनी / नंदनवन कॉलनी = nandanvan.\n"
        "Words for profile: बुज़ुर्ग, बुजुर्ग, वृद्ध, ज्येष्ठ = elderly; छात्र, विद्यार्थी = student; "
        "व्हीलचेयर, दिव्यांग = wheelchair; पर्यटक = tourist.\n"
        "Words for time: सुबह, सकाळ, subah, sakali = morning; दोपहर = midday; शाम, संध्याकाळ, shaam = evening (add 12 to 1-6); "
        "रात, रात्री = night. 'बजे' and 'वाजता' mean o'clock.\n"
        "Words for priority: कम पैदल, कमी चाल, less walking = walking; सस्ता, स्वस्त, cheaper = fare; जल्दी, लवकर, faster = time.\n"
        "The current form values are given so you only need to return what the sentence states or changes.\n"
        "Never invent stops, routes, fares or timings. If unsure, use null.\n\n"
        f"Stops:\n{stop_lines}\n\n"
        f"Current form: {json.dumps(current, ensure_ascii=False)}\n"
        f"Sentence: {text}"
    )


def extract_json(reply_text: str) -> dict | None:
    """Pull the first JSON object out of the model reply."""
    if not reply_text:
        return None
    text = reply_text.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE)
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        value = json.loads(text[start : end + 1])
    except (ValueError, TypeError):
        return None
    return value if isinstance(value, dict) else None


def validate_fields(raw: dict) -> dict:
    """Keep only values that match the known stops, profiles and simple ranges."""
    out: dict = {key: None for key in FIELDS}
    if not isinstance(raw, dict):
        return out

    def stop_id(value: object) -> str | None:
        if not isinstance(value, str):
            return None
        key = value.strip().lower()
        if key in STOP_IDS:
            return key
        for s in STOPS:
            if key in (s["name"].lower(), s["hi"], s["mr"]):
                return s["id"]
        return None

    out["from"] = stop_id(raw.get("from"))
    out["to"] = stop_id(raw.get("to"))

    time_value = raw.get("time")
    if isinstance(time_value, str):
        match = re.match(r"^(\d{1,2}):(\d{2})$", time_value.strip())
        if match and int(match.group(1)) <= 23 and int(match.group(2)) <= 59:
            out["time"] = f"{int(match.group(1)):02d}:{match.group(2)}"

    profile = raw.get("profile")
    if isinstance(profile, str) and profile.strip().lower() in PROFILES:
        out["profile"] = profile.strip().lower()

    for key in ("budget", "max_walk"):
        value = raw.get(key)
        if value is None or value == "":
            continue
        try:
            number = float(value)
        except (ValueError, TypeError):
            continue
        if number == number and 0 <= number <= 100000:  # number == number drops NaN
            out[key] = int(number) if number == int(number) else number

    priority = raw.get("priority")
    if isinstance(priority, str) and priority.strip().lower() in PRIORITIES:
        out["priority"] = priority.strip().lower()

    if out["from"] and out["to"] and out["from"] == out["to"]:
        out["to"] = None
    return out


def missing_fields(fields: dict) -> list[str]:
    return [key for key in ("from", "to", "time") if not fields.get(key)]


def call_gemini(prompt: str) -> tuple[bool, str]:
    """Call the Gemini Interactions API. Returns (ok, reply_text_or_error)."""
    payload = {"model": GEMINI_MODEL, "input": prompt}
    req = urllib.request.Request(
        f"{GEMINI_BASE}/interactions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as res:
            body = json.loads(res.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as exc:
        return False, f"gemini-http-{exc.code}"
    except Exception as exc:  # timeout, DNS, bad JSON
        return False, type(exc).__name__

    # The reply text sits in steps[] (type model_output) -> content[] (type text) -> text.
    parts: list[str] = []
    for step in body.get("steps", []) or []:
        if step.get("type") != "model_output":
            continue
        for item in step.get("content", []) or []:
            if item.get("type") == "text" and isinstance(item.get("text"), str):
                parts.append(item["text"])
    if parts:
        return True, "\n".join(parts)
    if isinstance(body.get("output_text"), str):
        return True, body["output_text"]
    return False, "empty-reply"


app = Flask(__name__, static_folder=None)


@app.after_request
def security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


@app.get("/")
def index():
    return send_from_directory(SITE, "index.html")


@app.get("/<path:filename>")
def static_files(filename: str):
    return send_from_directory(SITE, filename)


@app.get("/api/status")
def api_status():
    """Small health check. Does not show the key."""
    return jsonify({"ok": True, "gemini": bool(GEMINI_API_KEY), "model": GEMINI_MODEL, "stops": len(STOPS)})


@app.post("/api/understand")
def api_understand():
    """Turn free text into form fields. Never returns routes, fares or timings."""
    body = request.get_json(silent=True) or {}
    text = clean_text(body.get("text"))
    if not text:
        return jsonify({"ok": False, "error": "empty-text", "data": None}), 400
    if not GEMINI_API_KEY:
        return jsonify({"ok": False, "error": "no-key", "data": None})

    current = body.get("current") if isinstance(body.get("current"), dict) else {}
    safe_current = {
        key: current.get(key)
        for key in ("from", "to", "time", "profile", "budget", "max_walk", "priority")
        if key in current
    }
    ok, reply = call_gemini(build_prompt(text, safe_current))
    if not ok:
        app.logger.warning("Gemini call failed: %s", reply)
        return jsonify({"ok": False, "error": reply, "data": None})

    parsed = extract_json(reply)
    if parsed is None:
        return jsonify({"ok": False, "error": "bad-json", "data": None})
    fields = validate_fields(parsed)
    return jsonify({
        "ok": True,
        "source": "gemini",
        "model": GEMINI_MODEL,
        "data": fields,
        "missing": missing_fields(fields),
    })


if __name__ == "__main__":
    host = os.environ.get("APNAROUTE_HOST", "127.0.0.1")
    port = int(os.environ.get("APNAROUTE_PORT", "53721"))
    print(f"ApnaRoute server on http://{host}:{port}/  (Gemini key: {'set' if GEMINI_API_KEY else 'missing'}, model: {GEMINI_MODEL})")
    app.run(host=host, port=port, debug=False)

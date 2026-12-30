"""One test call to the Gemini API using the key in .env.

Run:
    python gemini_check.py

The key is never printed. Change GEMINI_MODEL in .env if the model name fails.
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BASE = "https://generativelanguage.googleapis.com/v1beta"


def load_env(path: Path = ROOT / ".env") -> dict[str, str]:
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


def call(url: str, key: str, payload: dict | None = None, timeout: int = 20) -> tuple[int, str]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"x-goog-api-key": key}
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")
    except Exception as exc:  # network or timeout
        return 0, f"{type(exc).__name__}: {exc}"


def main() -> int:
    env = load_env()
    key = env.get("GEMINI_API_KEY", "")
    model = env.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
    if not key:
        print("No GEMINI_API_KEY in apnaroute/.env")
        return 1
    print(f"Model from .env: {model}")
    prompt = 'Return JSON only: {"from": "station", "to": "college", "budget": 20}'
    status, body = call(f"{BASE}/interactions", key, {"model": model, "input": prompt})
    print(f"POST /interactions -> HTTP {status}")
    print(body[:500])
    if status != 200:
        status2, body2 = call(f"{BASE}/models", key)
        print(f"\nGET /models -> HTTP {status2}")
        if status2 == 200:
            try:
                names = [m.get("name", "").replace("models/", "") for m in json.loads(body2).get("models", [])]
                print("Models that support generateContent:")
                for name in names:
                    print(" -", name)
            except Exception:
                print(body2[:400])
        else:
            print(body2[:300])
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

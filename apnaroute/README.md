# ApnaRoute (Flask app)

**Your City. Your Route. Your Journey.**

A working prototype journey planner for commuters in Chhatrapati Sambhajinagar.
It is built in phases as a small Python Flask app with JSON data files.

This folder holds the Flask version of the product. It sits beside the current
Vite preview app in the repository root.

## Phase status

| Phase | Work | Status |
| --- | --- | --- |
| 1 | Folder structure, data files, loader | Done |
| 2 | Journey planner and profiles, with tests | Done |
| 3 | Flask API, home, results and details screens | Next |
| 4 | Gemini | Gemini call tested; backend wiring comes with the Flask API |
| 5 | Accessibility, languages, mobile layout, error states | Pending |
| 6 | Map (Leaflet + OpenStreetMap) and arrive-by check | Pending |
| 7 | Safety and help screen | Pending |
| 8 | Lost & Found | Pending |
| 9 | README, demo script, limitations | Pending |

## Structure

```text
apnaroute/
  loader.py           # load + validate the JSON data, distances, nearby stops
  planner.py          # journey planner: options, profiles, limits, arrive-by
  gemini_check.py     # one test call to Gemini using .env (never prints the key)
  data/
    stops.json        # 40 stops (demo data)
    routes.json       # 7 routes: 5 bus, 2 shared auto (demo data)
    config.json       # walking, waiting, fare rules, profiles, assumptions
  tests/
    test_loader.py    # data and loader checks (unittest)
    test_planner.py   # planner checks (unittest)
  .env                # GEMINI_API_KEY and GEMINI_MODEL (ignored by git)
  requirements.txt    # Flask (needed from Phase 3)
```

## Run the data check

```sh
cd apnaroute
python loader.py
python -m unittest discover -s tests -v
```

Expected check line: `Data OK: 40 stops (40 demo), 7 routes (5 bus, 2 shared auto, 7 demo)`.
All 66 tests (19 loader, 47 planner) should pass.

One planner call from the command line:

```sh
python -c "import json, planner; print(json.dumps(planner.plan_from_request({'from_id': 'railway_station', 'to_id': 'mit_college', 'time': '08:00', 'profile': 'student'}), indent=2))"
```

## Gemini check

```sh
python gemini_check.py
```

Uses `GEMINI_API_KEY` and `GEMINI_MODEL` from `.env` with the Interactions API
(`POST https://generativelanguage.googleapis.com/v1beta/interactions`).
Tested working with `gemini-3.5-flash-lite` (HTTP 200, December 30, 2026).
Keep `.env` out of git. Rotate the key if it was ever pasted in a chat.

## Data rules

- Each stop: `id, name, lat, lng, landmark, wheelchair (yes/no/unknown)`,
  plus `data_type` (`real` or `demo`), and `source` + `checked_on` for real records.
  Optional `name_hi`, `name_mr`, `aliases` help place matching and languages.
- Each route: `id, name, mode (bus or shared_auto), stop_ids,
  minutes_between_stops, fares, first_service, last_service, frequency_min`,
  plus `vehicle_wheelchair` and the same data-type fields.
- **All records in this folder are demo data.** Place names are real, but
  coordinates, fares, timings, frequencies and wheelchair values are samples.
  The loader rejects a `real` record that has no `source` or `checked_on`.
- Results that use demo data will show a "Demo" tag in the screens.

## Planner behaviour (Phase 2)

- Options: walk only, on-demand auto only, direct bus or shared auto, one
transfer between two routes, ride + auto, and auto + ride. Stops near each end
(within the walking reach) are tried as boarding and alighting points.
- Walking distance = straight-line x 1.3, at 75 m/min (estimated). Waiting uses
the route frequency grid from the first service; the wait estimate for a
typical trip is half the frequency.
- "leave at" schedules forward from the requested time. "arrive by" finds the
latest departure that still arrives on time.
- Budget and walking limit come from the profile defaults, then the request.
Options that break a limit are removed. When none fit, the result names the
failed limit and shows the closest option. When no service runs, it says so.
- Profiles: Student (fare, time), Elderly (walking, transfers, time),
Wheelchair user (verified access, transfers, walking), Tourist (fewest legs,
landmarks, time). An optional `priority` value moves one rule to the front of
the ranking (used for follow-ups such as "less walking").
- Wheelchair access is "yes" only when the vehicle and both stops say yes and
there is no auto leg. "No" when any part says no. Otherwise "unknown".
- Every result carries `data_status`; with the current data it is always "demo".

## Next phase (3)

Flask API and screens: `GET /api/stops`, `/api/routes`, `/api/config`,
`POST /api/plan` (uses `planner.plan_journey`), then home, results and details
pages with Leaflet + OpenStreetMap, emergency button, WhatsApp share and EN/HI/MR.

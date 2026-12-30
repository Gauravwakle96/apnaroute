# ApnaRoute — static site

ApnaRoute is a student hackathon prototype for planning local journeys in
Chhatrapati Sambhajinagar. It is **not a government website**. All stops,
timetables, fares and journeys are **demo data**.

This folder is a static app: HTML, CSS and plain JavaScript. It opens by
double-clicking `index.html`. No build step, no framework, no database.

## What works

- **Plan Journey** — From, To, time, profile (Student / Elderly / Wheelchair user / Tourist), optional budget and maximum walking, plus an optional "Describe your trip" box in English, Hindi or Marathi.
  - Filters the demo options by budget, walking limit and service hours, then ranks them for the chosen profile.
  - Shows up to 3 cards: time, fare, walking, transfers, crowd, access status, "Why this route?", steps and legs.
  - If nothing fits, it says which limit failed and shows the closest option with its gap.
  - Wheelchair access is only shown as accessible when the data says `yes`. `unknown` is shown as "Access not confirmed".
  - Nearby stops and timetables: pick an area to see its stops.
- **Book (demo)** — pick 1–6 passengers, create a demo ticket with an ID, route, passengers, total fare and date/time. Create a daily or monthly demo pass. Every ticket and pass carries the watermark "DEMO - NOT VALID FOR TRAVEL". There are no payment fields.
- **Travel** — Start Journey shows one step at a time with a progress bar, next stop, estimated time left and a Done button. A simulated tracker moves a bus marker on the stop line and is always labelled "Simulated, not live GPS". Share Trip (WhatsApp link), Copy trip text, Emergency numbers (112, 108, 1098, 181, tap to call), Report Problem and a Google Maps link stay visible. The app never claims anyone was alerted.
- **After the trip** — rate 1–5, choose Feedback / Complaint / Suggestion / Lost item, a category and a message. You get a reference ID and the note "Saved on this device. Not sent to any authority or operator." Words about danger or assault (or the Safety category) show the emergency numbers first.
- **My Trips** — saved tickets, passes, completed journeys and feedback, plus "Clear my data" (display settings stay).
- **Display settings** — large text, high contrast, language English / हिंदी / मराठी.
- **AI helper (optional, phase 8)** — when the small Flask server in `../apnaroute-gemini` is running, the "Describe your trip" box is read by Gemini and fills the form. When the server is not running or fails or times out, keyword matching in English, Hindi and Marathi fills the same form. Keyword matches always win; Gemini only fills the fields that keywords missed.

Everything the user creates (tickets, passes, completed journeys, feedback, active journey, display settings) is stored in `localStorage` on that device. Nothing is sent to a server.

## Run the static app

1. Double-click `index.html` (works from `file://`).
2. Or serve it: `python -m http.server 53720 --bind 127.0.0.1` in this folder, then open `http://127.0.0.1:53720/`.

Without the Flask server, the AI helper is skipped and keyword matching is used.

## Run with the Gemini helper server

```bash
cd ..\apnaroute-gemini
pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:53721/`. The server serves this static folder and adds:

- `POST /api/understand` — body `{"text": "...", "current": {...}}`. Returns `{"ok": true, "source": "gemini", "data": {from, to, time, profile, budget, max_walk, priority}, "missing": [...]}` or `{"ok": false, "error": "..."}`. It never returns routes, fares or timings; every value is checked against the stop and profile list from `js/data.js`.
- `GET /api/status` — `{"ok": true, "gemini": true/false, "model": "...", "stops": 25}`.

The key lives in `apnaroute-gemini/.env` (gitignored): `GEMINI_API_KEY=...` and `GEMINI_MODEL=gemini-3.5-flash-lite`. Environment variables `GEMINI_API_KEY` / `GEMINI_MODEL` override `.env`. Setting `GEMINI_API_KEY` to an empty value turns Gemini off. The key is never sent to the browser and never printed.

The request timeout is 12 s on the server and 13.5 s in the page; after that the page falls back to keyword matching. Names, phone numbers and e-mail addresses are removed from the text before it leaves the browser, and again on the server.

## Demo script (about 3 minutes)

1. **Plan** for a Student: Railway Station → Nandanvan Colony, 09:00, budget 20 → the top option is the cheapest R1 bus + walk (t4a).
2. Change profile to **Elderly** (walking limit 300 m) → top option is the S3 shared auto (t4b, 0 m walk).
3. Change to **Wheelchair user** (100 m) → top option is R1 + R4 with "Wheelchair accessible" (t4c, verified in data).
4. Set budget **10** → "No option fits your limits" with the failed limit and the closest option.
5. Clear the budget, keep Student, select the top option → create a demo ticket for 2 passengers (₹40, watermark) → create a daily pass.
6. **Start Journey** → tap Done through the steps (the bus marker and "time left" move on a timer; the label says simulated) → open Emergency and close it → Finish journey.
7. **Rate and give feedback** → rating 4, Complaint, Driver behaviour, message → save → reference ID and "Saved on this device…".
8. **My Trips** → ticket, pass, completed journey and feedback are listed. Reload the page: they are still there. Use "Clear my data" to remove them.
9. With the Flask server running, type "Around 11 in the morning, a senior citizen going from MGM Hospital to the airport, I can walk only 500 metres" in "Describe your trip" → the note says it was filled using Gemini. Stop the server and try again: the same form is filled by keyword matching.

## Demo data

- 25 stops, 6 trips, 18 journey options, 7 areas. Every record is `dataType: "demo"`.
- A record marked `real` needs a `source` and a `checkedOn` date; records without them stay demo and show a Demo tag.
- Journeys exist only for these pairs: Railway Station → MIT College, CBS → Chikalthana MIDC, Railway Station → City Chowk, Railway Station → Nandanvan Colony, CBS → Aurangabad Airport, City Chowk → Shahanurwadi. Other pairs show "No demo journeys for this pair yet" with the 6 available pairs.
- Departure times follow a frequency grid from the first service (estimated).
- Place names are real; places are not verified. Wheelchair access at stops is demo.

## Limits (not built on purpose)

No login, no payment, no real booking, no live GPS, no traffic prediction, no officer or admin dashboard. Feedback is not sent anywhere. The app never calls or alerts anyone.

Hindi and Marathi text was written for this prototype and should be checked by a fluent speaker before any real use.

## Tests

```bash
node tests/check-data.mjs     # data rules, i18n key parity, placeholder parity, page ids, t() keys
node tests/check-planner.mjs  # planner, profile differences, failures, keyword parsing EN/HI/MR, AI validation, storage
```

Both need only Node.js (no packages).

## Files

```
index.html          one page with 5 views: plan, travel, trips, help, feedback
css/style.css       design system and components (no gradients, no animations)
js/data.js          stops, trips, options, areas, profiles, emergency numbers
js/i18n.js          English, Hindi, Marathi strings
js/planner.js       pure planner, keyword parser, AI field validation, text cleaning
js/store.js         localStorage helpers
js/app.js           UI, routing, travel simulation, feedback
tests/              Node checks
../apnaroute-gemini optional Flask + Gemini server
../apnaroute        earlier Python phase 1–2 backup (not used by this site)
```

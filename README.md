# ApnaRoute

**Your City. Your Route. Your Journey.**

ApnaRoute is an AI-powered, inclusive urban mobility platform for commuters in
Chhatrapati Sambhajinagar. It helps students, elderly citizens, persons with
disabilities and everyday commuters discover and compare suitable journeys
based on travel time, cost, walking distance, connectivity and individual
accessibility requirements.

This repository contains the working prototype built for AI Build Day 2026.

## Main app: static site (`apnaroute-site/`)

The current prototype is in `apnaroute-site/`. It is plain HTML, CSS and
JavaScript. Double-click `apnaroute-site/index.html` to open it. Keyword
planning works without any server. The optional Gemini helper server is in
`apnaroute-gemini/`. See [`apnaroute-site/README.md`](apnaroute-site/README.md)
for details.

The sections below describe the earlier Vite/React version in the root folder
and the Python backup in `apnaroute/`.

## What is in the prototype

- **Journey planner** (`/`): from, to, leave-at or arrive-by time, traveller
  profile, budget, maximum walking distance and preference. Results show up to
  three options with time, fare, walking, transfers, waiting, data labels,
  step-by-step directions, a "Why this route?" line and a schematic journey map.
- **Route engine** (`src/lib/engine.ts`, no AI): finds stops near the start and
  the end, then builds options: direct bus, one-transfer bus, bus + auto for the
  first or last stretch, and auto only. It removes options over budget, over the
  walking limit or with no service at that time, ranks the rest for the profile,
  and if nothing fits it says which limit failed and shows the closest option.
- **Profiles**: Student (fare first, default ₹20 budget, 1000 m), Elderly
  (walking, transfers, time; 300 m), Wheelchair user (verified access first;
  100 m), New to the city (fewest legs, landmarks; 500 m), Everyday commuter
  (fastest; 600 m). The user can change every limit.
- **Accessibility rules**: a stop, bus or auto is never called accessible unless
  the data says `yes`. Unknown access is shown as "not confirmed" with a warning.
  Auto legs are always unconfirmed.
- **Gemini assistant** (worker `/api/parse` and `/api/explain`): Gemini turns a
  request in English, Hindi or Marathi into structured fields, and rephrases the
  engine's explanation using only the engine's numbers. The browser validates
  the fields against the known stops. Gemini never calculates a route, fare or
  time. Every call has a 9-second timeout and a deterministic fallback, so the
  form and template explanations work with Gemini switched off.
- **Languages**: English, Hindi and Marathi for the interface, stop names and
  explanations.
- **Accessibility display options**: large text and high contrast toggles in the
  top bar and on `/accessibility`. Default profile, walking limit and budget are
  also set on `/accessibility`.
- **Saved journeys and recent searches** (`/saved`), kept in this browser.
- **Citizen feedback** (`/feedback`) and **admin dashboard** (`/admin`) with
  reports grouped by issue type and stop, plus accessibility data coverage.
- **Data & method** (`/data`): data labels, engine rules, profile table,
  assumptions, route and stop tables, Gemini status and limitations.

## Data (important)

**All stops, routes, fares, timings and accessibility values are DEMO data**
prepared for this prototype: place names are real, the operational values are
not verified. Every route is marked `dataType: 'demo'`, and the app shows a
visible demo data banner and "Demo data" tags. To use real information, replace
`src/data/stops.ts` and `src/data/routes.ts` with verified records (`dataType:
'real'`, `source`, `checkedOn`) and update `src/data/config.ts` if the fare or
walking rules change.

## Design

- Background `#F8FAF7`, cards `#FFFFFF`, primary forest green `#245B45`,
  secondary sage `#E8F0E9`, text `#202B25`, accent amber `#E9B949`.
- Logo: location pin with a curved route (`src/components/Logo.tsx`,
  `public/favicon.svg`).
- Type: Inter. Rounded cards, mobile-first layout, keyboard and screen-reader
  friendly, status is never shown by colour alone.

## Run it

```sh
bun install
bun run dev        # Vite + the Worker (Cloudflare plugin) on http://localhost:5314
bun run typecheck
bun run build      # dist/client (assets) + dist/travel_landing/index.js (Worker)
```

For Gemini, copy `.dev.vars.example` to `.dev.vars` and set `GEMINI_API_KEY`
and `GEMINI_MODEL` (for example `gemini-2.5-flash`). For deployment, set the
same names as Worker secrets. Without a key the built-in parser and template
explanations are used, and `/data` shows that Gemini is not configured.

## Pages

| Route | What it is |
| --- | --- |
| `/` | Planner: natural-language assistant, journey form, results, map |
| `/saved` | Saved journeys and recent searches |
| `/feedback` | Citizen report form and reports on this device |
| `/admin` | Admin dashboard: reports by issue and stop, data coverage |
| `/data` | Data labels, method, assumptions, routes and stops |
| `/accessibility` | Preference defaults and display options |

## API routes (worker)

| Route | Returns |
| --- | --- |
| `GET /api/health` | `{ ok: true }` |
| `GET /api/status` | Gemini configured flag, model, route and stop counts |
| `POST /api/parse` | `{ source: 'gemini' \| 'fallback', parsed, missing }` |
| `POST /api/explain` | `{ source: 'gemini' \| 'template', text }` |
| `POST /api/feedback` | 201 `{ reference }`, 422 with `fieldErrors`, 400 for bad JSON |
| any other `/api/*` | JSON 404 |

## Demo script (5 minutes)

1. Open `/`. Show the demo banner, hero and tagline.
2. Trip **Railway Station → MIT College**, leave at 08:30, as a **Student**
   (budget ₹20, walk 1000 m): recommended option uses R1, fare, time and steps.
3. Switch to **Elderly citizen** and run again: ranking and walking limit change.
4. Switch to **Wheelchair user**: access labels change; confirmed and unconfirmed
   access are shown separately, and a warning appears where access is unknown.
5. Type in the assistant box: "मला विद्यार्थी आहे, 9 वाजता रेल्वे स्टेशनला पोहोचायचे आहे,
   बजेट ₹20" (or an example chip). Show that Gemini or the fallback parser fills
   the form, and that the engine returns the routes.
6. Switch language to Marathi, turn on Large text and High contrast.
7. Set budget ₹12 or walk 5 m and search: show the "no option fits" message,
   which limits failed, and the closest option.
8. Open `/feedback`, add a report; open `/admin` and show the grouped dashboard.
9. Open `/data` to show data labels, assumptions and Gemini status.

## Limitations

- Demo data only; no live GPS, real-time arrivals, occupancy, ticketing or
  traffic prediction.
- Walking and auto times and fares are estimates from straight-line distance.
- Maps are schematic diagrams, not street maps.
- Feedback stays in the browser in the prototype; nothing is sent to an
  authority.
- The worker has no database; feedback is validated and acknowledged only.

## Deploy with Freebuff Sites

`deploy.json` points at the build output. After `bun run build`, deploy from this
directory with the Sites tool. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the
Worker environment.

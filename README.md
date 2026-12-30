# ApnaRoute

**Your City. Your Route. Your Journey.**

ApnaRoute is an AI-powered, inclusive urban mobility platform for commuters in Chhatrapati Sambhajinagar. It helps students, senior citizens, wheelchair users, and everyday commuters discover, compare, and adapt journeys based on travel time, fare, walking distance, transfers, and accessibility requirements.

## Key Features Implemented

### 1. AI Innovation & Gemini Function Calling
- **Natural-language journey planning** (`POST /api/parse`, `POST /api/explain`) in **English, Hindi, Marathi, and Kannada** with automatic language detection (`src/shared/nlparse.ts`) and Hinglish support.
- **Gemini Function Calling** (`POST /api/ai/chat`) with **6 backend-executed tools**: `search_routes`, `compare_routes`, `calculate_fare`, `get_schedules`, `check_accessibility`, and `replan_journey`. Gemini never invents fares, schedules, or accessibility facts — all numbers come from the route engine (`src/lib/engine.ts`).
- **Floating AI Travel Copilot** (`src/components/AiCopilot.tsx`) showing which backend tools were invoked and the response source (`gemini` vs `fallback`).
- **Reliability & safety**: per-client sliding-window rate limiting (`429` + `Retry-After`), Gemini retries with exponential backoff on `429`/`5xx`, timeouts, structured validation, and deterministic fallback when `GEMINI_API_KEY` is missing or unavailable.

### 2. Social Impact & Accessibility
- **Strict accessibility engine** (`POST /api/accessibility/check`): statuses are `verified`, `not_accessible`, `unknown`, or `outdated`. **Unknown is never treated as wheelchair-safe.**
- **Personalized commuter ranking**: Student, Elderly citizen, Wheelchair user, New to the city, and Everyday commuter profiles with transparent **suitability score**, **complexity indicator**, **category tags** (`recommended`, `cheapest`, `fastest`, `least_walking`, `fewest_transfers`, `most_accessible`), and **why-not-next** comparison.
- **Multilingual voice support** (`src/lib/voice.ts`): microphone speech-to-text input (`en-IN`, `hi-IN`, `mr-IN`, `kn-IN`) wired in `src/pages/Planner.tsx` and spoken step-by-step instructions wired in `src/components/Results.tsx` (text input always available).
- **Display accessibility**: Large text and high contrast toggles across the interface.

### 3. Real Map, Live User GPS & PWA
- **Interactive OpenStreetMap (Leaflet)** (`src/components/JourneyMap.tsx`) plotting actual stop coordinates, solid bus segments, dashed walk/auto segments, and wheelchair-status popups — with a one-click **offline schematic SVG fallback**.
- **Privacy-first Live User GPS Tracker** (`src/components/LiveJourneyTracker.tsx`): explicitly permissioned `watchPosition` (`Start` / `Pause` / `End`), backed by `POST /api/journey/progress` (nearest stop, next stop, remaining distance, progress %, deviation detection > 700 m, destination proximity <= 250 m) and `POST /api/journey/replan`. Clearly displays **`User GPS · Vehicle GPS not connected`**. Raw GPS history is never stored on the server.
- **Installable PWA**: `public/manifest.webmanifest`, offline-first `public/sw.js`, and automatic registration in `index.html`.

### 4. Admin, Data Quality & Analytics
- **Live Admin Dashboard** (`src/pages/Admin.tsx`) wired to:
  - `GET /api/admin/data-quality` (duplicate stops, missing coordinates, unknown accessibility, invalid/non-monotonic routes)
  - `GET /api/analytics/summary` (aggregated counters only, no raw GPS)
  - `GET /api/admin/audit` (admin audit log)
  - `GET /api/admin/feedback` & `POST /api/admin/feedback/:reference/verify` (pending → `verified` / `rejected`; unverified reports never become official data)

## Backend API Routes (`src/worker/index.ts`)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Health check |
| `GET /api/status` | Gemini status, model, languages, feature flags, route/stop counts |
| `GET /api/stops` | All stops dataset |
| `GET /api/routes` | All routes dataset |
| `GET /api/schedules` | Bus route timings & frequency |
| `POST /api/routes/plan` | Server-side route planner with categories, suitability score, complexity & `dataTrust` |
| `POST /api/routes/compare` | Side-by-side comparison across commuter profiles |
| `POST /api/accessibility/check` | Strict wheelchair accessibility verification |
| `POST /api/journey/progress` | User GPS progress, proximity, and route deviation detection |
| `POST /api/journey/replan` | Adaptive alternative route calculation (requires user confirmation) |
| `POST /api/ai/chat` | Gemini Function Calling travel assistant (EN / HI / MR / KN + fallback) |
| `POST /api/parse` | Natural-language journey extraction (EN / HI / MR / KN + auto-detect) |
| `POST /api/explain` | Engine-grounded explanation in EN / HI / MR / KN |
| `POST /api/feedback` | Citizen report submission (returns reference ID, `status: pending`) |
| `GET /api/admin/feedback` | List submitted citizen reports |
| `POST /api/admin/feedback/:reference/verify` | Verify or reject a citizen report (logged to audit log) |
| `GET /api/admin/audit` | Recent admin audit events |
| `GET /api/admin/data-quality` | Automated dataset quality audit |
| `GET /api/analytics/summary` | Privacy-preserving aggregated analytics |

## Run & Verify

```sh
# Install dependencies & run dev server (Vite + Cloudflare Worker)
bun install
bun run dev        # http://localhost:5314

# Run automated verification suite (zero external dependencies)
node scripts/test-backend.mjs

# Typecheck & production build
bun run typecheck
bun run build
```

For Gemini, copy `.dev.vars.example` to `.dev.vars` and set `GEMINI_API_KEY` and `GEMINI_MODEL` (e.g. `gemini-2.5-flash`).

## Honest Limitations & Data Disclosure
- **Demo data only**: `src/data/stops.ts` and `src/data/routes.ts` contain sample operational values marked `dataType: 'demo'`. Replace with verified records before real-world use.
- **No live vehicle GPS feed / no ticketing payments**: Real-time bus locations, operator delays, digital ticketing, and UPI payments require official operator APIs and payment gateway authorization (`vehicleGpsConnected: false`).
- **In-memory worker state**: Feedback reports, audit events, and analytics counters reset when a worker isolate restarts; attach Cloudflare D1/SQLite for persistent storage in production.
- **UI strings**: Backend, parser, voice helper, and AI Copilot support `en`, `hi`, `mr`, and `kn`. Static UI labels in `src/lib/i18n.ts` currently cover `en`, `hi`, and `mr`.

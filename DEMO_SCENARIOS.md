# ApnaRoute — 5-Minute Judging Demo Script

## Core Story
Same origin & destination (**Chhatrapati Sambhajinagar Railway Station ↔ MIT College**), **different commuters → different optimal journeys**, backed by a deterministic route engine, Gemini function calling, strict accessibility rules, real OpenStreetMap rendering, and privacy-first user GPS tracking.

## Live Walkthrough

1. **Student (Budget Priority)**
   - Input: `Railway Station` → `MIT College`, profile **Student**, budget `₹20`.
   - Show: lowest-fare recommendation, suitability score breakdown, fare/duration/walking/transfers, and **interactive Leaflet OpenStreetMap** polyline (with one-click **offline schematic SVG toggle**).

2. **Senior Citizen (Low-Walking Priority)**
   - Switch profile to **Elderly citizen** (max walk `300 m`) and toggle **Large text** + **High contrast**.
   - Show: ranking shifts to minimize walking and transfers; tap **Listen** to play spoken step-by-step instructions.

3. **Wheelchair User (Strict Accessibility Invariant)**
   - Switch profile to **Wheelchair user**.
   - Show: **Unknown** is **never** labeled accessible; warnings clearly identify unconfirmed stops/buses and auto legs.

4. **AI Innovation (Multilingual + Gemini Function Calling + Voice)**
   - Tap **Speak** (or type) in Hindi, Marathi, Kannada, or English inside the **Planner** or bottom-right **AI Copilot**.
   - Show executed backend tool badges (`tool: search_routes`, `compare_routes`, `check_accessibility`, `replan_journey`) and transparent source indicator (`gemini` vs deterministic `fallback`).

5. **Adaptive Journey Replanning & Admin Data Trust**
   - Under the selected route map, show **Live Journey Tracking** (`User GPS · Vehicle GPS not connected`), then tap **Replan alternative** to demonstrate user-confirmed replanning.
   - Open **`/admin`** → tap **Refresh backend metrics** to show **Data quality audit**, **privacy-preserving API/AI analytics**, and **Recent audit events**.

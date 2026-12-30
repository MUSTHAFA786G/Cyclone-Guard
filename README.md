# CycloneGuard — Real-Time Cyclone Evacuation & Relief Solver

A full-stack disaster-management command center demonstrating **capacity-constrained evacuation routing**, **Sphere-aligned relief logistics**, **road-closure & shelter-outage simulation**, and an **honest Qiskit QAOA simulator lab** for **Mangaluru, coastal Karnataka**.

> **Demonstration Disclaimer**: All cyclone telemetry, village populations, shelter capacities, risk zones, and relief stock figures are fictional/demonstration data for hackathon evaluation — **not** official IMD/KSNDMC emergency alerts. The Qiskit Quantum Optimization Lab executes on a local CPU `StatevectorSampler` (4 qubits, 16 states) and does not claim real quantum hardware execution or quantum speedup.

---

## Core Features (All 9 Pages Functional)

1. **Dashboard** — Live storm advisory hero bar, all 9 state-driven KPIs (population at risk, evacuated population, affected villages, active alerts, completion %, available shelters, total/occupied/remaining capacity), 3 Recharts visualizations (population distribution, evacuation status donut, shelter occupancy stacked bar), dynamic emergency alerts, and live optimization activity feed.
2. **Evacuation Map** — Full-viewport interactive **Leaflet + OpenStreetMap** map (Dark Ops / OSM toggle) showing risk-colored pulsing village markers, elevated shelter badges, cyclone approach zone, storm surge polygons, volume-scaled evacuation routes, and clickable road segments (`Open → Flooded → Closed`). Detailed XSS-safe popups show vulnerable population, assigned shelter(s), evacuation status, remaining capacity, and assigned villages.
3. **Village Management** — Search, risk-tier filter, inline risk/target editing (wired to backend `village_demand_overrides`), and custom zone add/delete.
4. **Shelter Management** — Live capacity sliders wired directly to OR-Tools replanning, Medical/Power/Water toggles, standby shelter registration, and capacity vs. occupancy chart.
5. **Evacuation Optimization** — Real **NetworkX Dijkstra** shortest feasible paths + **OR-Tools `SimpleMinCostFlow`** exact capacity-constrained allocation (with NetworkX Min-Cost Flow and browser fallback). Displays assigned/unassigned population, total weighted travel cost, runtime, route table, CSV export, and a **real nearest-shelter baseline comparison**.
6. **Quantum Optimization Lab (Qiskit)** — Standalone **4-qubit (16-state) QUBO / QAOA** experiment using **Qiskit 2.6.3 `StatevectorSampler` + COBYLA**, clearly labeled as simulator-generated output. Displays the objective formula, variables, constraints, exact classical enumeration baseline comparison, CPU execution time, Recharts probability histogram, decoded routes, and expandable ASCII circuit diagram.
7. **Relief Management** — Configurable relief calculator for **Food**, **Drinking Water**, and **Medical Supplies** with editable people count, duration (`1–30` days), buffer (`0–100%`), consumption rates, live formulas, **Required vs. Available Inventory**, **Shortage / Surplus** badges, editable stock values, charts, per-shelter manifest, and CSV export.
8. **Disaster Simulation** — Interactive controls to close/reopen roads, mark shelters unavailable (`capacity = 0`), adjust shelter capacity, and escalate village risk (`+20%` demand). Clicking **Run Simulation** snapshots the previous plan and shows **Before vs. After** deltas, chart, and village reassignment diffs.
9. **Reports & Analytics** — Scenario ETA comparison chart, shelter utilization pressure chart, saved scenario snapshots (Supabase / local JSON / `localStorage`), live stack status, JSON export, and print-ready brief.

---

## Architecture & Project Structure

```text
Cyclone Guard/
├── backend/
│   ├── main.py              # FastAPI REST API + Pydantic validation + CORS
│   ├── data.py              # Mangaluru coastal demo dataset (10 villages, 8 shelters, 33 roads)
│   ├── optimizer.py         # NetworkX + OR-Tools MCF + nearest-shelter baseline + relief calculator
│   ├── quantum_demo.py      # Standalone Qiskit StatevectorSampler 4-qubit QAOA demo
│   ├── db.py                # Server-side Supabase REST repo + automatic local JSON fallback
│   ├── requirements.txt
│   ├── Procfile             # Render / Railway / Heroku start command
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.tsx          # Responsive sidebar command shell (9 live pages)
│   │   ├── pages/           # Dashboard, Villages, Shelters, Optimization, Simulation, Reports
│   │   ├── components/      # EvacuationMap, ReliefPanel, QuantumPanel, SimulationPanel, ui/
│   │   └── lib/             # api.ts, fallbackData.ts, supabase.ts, types.ts, utils.ts
│   ├── vercel.json          # SPA rewrite rules for Vercel
│   └── .env.example
├── supabase/
│   ├── schema.sql           # 7 normalized tables, PK/FK/CHECK, indexes, search_path trigger, RLS
│   └── seed.sql             # Idempotent Mangaluru seed records
├── render.yaml              # Render blueprint for FastAPI backend
└── README.md
```

---

## Local Setup & Run Commands

### 1. Backend (FastAPI + OR-Tools + NetworkX + Qiskit)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe main:app --reload --host 127.0.0.1 --port 8000
```

- Health check: `http://127.0.0.1:8000/api/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (React + Vite + TypeScript + Tailwind v4 + shadcn/ui)

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

- App URL: `http://127.0.0.1:5173/`

### 3. Production Build (Verified)

```powershell
cd frontend
npm run build
npm run preview
```

---

## Environment Variables (Secrets Never Committed)

- **Backend** (`backend/.env`, copied from `backend/.env.example`):
  - `ALLOWED_ORIGINS` — comma-separated frontend URLs (e.g., `http://localhost:5173,https://your-app.vercel.app`)
  - `SUPABASE_URL` *(optional)*
  - `SUPABASE_ANON_KEY` *(optional)*
  - `SUPABASE_SERVICE_ROLE_KEY` *(optional — **backend only, never expose in frontend**)*
- **Frontend** (`frontend/.env`, copied from `frontend/.env.example`):
  - `VITE_API_BASE_URL` — blank in local dev (uses Vite proxy), or your deployed FastAPI URL in production
  - `VITE_SUPABASE_URL` *(optional)*
  - `VITE_SUPABASE_ANON_KEY` *(optional — public anon key only)*

---

## Supabase PostgreSQL Setup (Optional)

1. Create a free Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor (creates `villages`, `shelters`, `roads`, `evacuation_assignments`, `relief_inventory`, `disaster_events`, `optimization_runs` with RLS enabled).
3. Run [`supabase/seed.sql`](supabase/seed.sql) for idempotent Mangaluru demo records.
4. Set environment variables in `backend/.env` and `frontend/.env`. Without them, the app automatically falls back to local JSON (`backend/local_runs.json`) and deterministic sample data.

---

## Deployment Steps (Vercel + Render)

Deployment CLIs are not installed locally, so deployment configs are pre-built for fast push-to-deploy:

1. **Push repo to GitHub** (`.gitignore` already excludes `.env`, `node_modules`, `.venv`, `dist`, and `local_runs.json`).
2. **Deploy Backend on Render**: Connect your repo using [`render.yaml`](render.yaml) (or create a Web Service with Root Directory `backend`, Build `pip install -r requirements.txt`, Start `uvicorn main:app --host 0.0.0.0 --port $PORT`). Set `ALLOWED_ORIGINS` to your Vercel URL once live.
3. **Deploy Frontend on Vercel**: Import the repo with Root Directory `frontend` (`vercel.json` is pre-configured). Set `VITE_API_BASE_URL` to your Render backend URL and redeploy.
4. **Verify**: Check `<render-url>/api/health`, then open `<vercel-url>` and run **Optimize Evacuation**, **Run Simulation**, and **Run QAOA Experiment**.

---

## Verification Summary

- Frontend production build (`tsc -b && vite build`): **0 errors**
- Backend Python compile (`py_compile`): **0 errors**
- Secret & XSS sink scan (`frontend/src` & `frontend/dist`): **Clean** (`escapeHtml` added to Leaflet popups, zero `SERVICE_ROLE` exposure)
- Live API stress tests: Capacity invariant (`overloaded = 0`), demand conservation, `2×` extreme surge, Bengre isolation detection, unavailable shelter (`cap = 0, occ = 0`), Pydantic `422` validation, and Qiskit `2.6.3` `StatevectorSampler` QAOA (`optimal_match = True`) all passed.

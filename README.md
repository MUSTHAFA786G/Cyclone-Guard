# CycloneGuard — Mangaluru Evacuation & Relief Solver

Real-time cyclone evacuation routing, capacity-constrained shelter allocation, Sphere-aligned relief logistics, road-closure simulation, and an honest Qiskit QAOA simulator demonstration focused on **Mangaluru, coastal Karnataka**.

> **Hackathon Demo Disclaimer**: All cyclone telemetry, village evacuation targets, shelter capacities, and hazard polygons are deterministic demonstration data for evaluation purposes — not an official IMD/KSNDMC alert. The Qiskit module runs on a local CPU `StatevectorSampler` (4 qubits, 16 states) as a proof-of-concept and does not claim quantum hardware execution or quantum speedup.

## Project Structure

```text
Cyclone Guard/
├── backend/
│   ├── main.py              # FastAPI server (/api/health, /region, /optimize, /relief, /quantum-demo)
│   ├── data.py              # Mangaluru villages, shelters, junctions, roads, storm scenarios
│   ├── optimizer.py         # NetworkX shortest paths + OR-Tools Min-Cost Flow + relief calculator
│   ├── quantum_demo.py      # Qiskit StatevectorSampler 4-qubit QAOA vs exact enumeration
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── EvacuationMap.tsx
│   │   │   ├── SimulationPanel.tsx
│   │   │   ├── ReliefPanel.tsx
│   │   │   ├── QuantumPanel.tsx
│   │   │   └── ui/          # shadcn/ui components
│   │   └── lib/
│   │       ├── api.ts
│   │       ├── fallbackData.ts
│   │       ├── supabase.ts
│   │       ├── types.ts
│   │       └── utils.ts
│   └── .env.example
└── supabase/
    └── schema.sql           # PostgreSQL schema + RLS policies + Mangaluru seed data
```

## Exact Commands to Run

### 1. Start the FastAPI Backend

```powershell
cd backend
.\.venv\Scripts\uvicorn.exe main:app --reload --host 127.0.0.1 --port 8000
```

API docs: `http://127.0.0.1:8000/docs`

### 2. Start the React + Vite Frontend

In a second terminal:

```powershell
cd frontend
npm run dev
```

App URL: `http://localhost:5173`

## Optional: Connect Supabase PostgreSQL

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor.
2. Copy `frontend/.env.example` to `frontend/.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Without Supabase credentials, **Save Run** automatically stores snapshots in browser `localStorage`.

## Core Features

- **Interactive Mangaluru Leaflet Map**: Dark Ops / OSM basemap toggle, cyclone approach track, coastal storm surge polygons, pulsing village risk markers, shelter utilization badges, and clickable roads (click any road segment to cycle **Open → Flooded → Closed**).
- **Capacity-Constrained Optimization**: Shortest feasible routes via NetworkX Dijkstra + exact integer allocation via **OR-Tools Min-Cost Flow** (with NetworkX Min-Cost Flow and browser greedy fallback).
- **Road-Closure Simulation & Replanning**: Preset scenarios (`Netravati Bridge Closed`, `Kuloor Bridge + Beach Rd Out`, `Dual-Bridge Crisis`) plus demand-surge and risk-weight sliders.
- **Relief Supply Calculator**: Dynamic Sphere-baseline requirements (water, meals, med/hygiene kits, blankets, tarpaulins, elderly/infant care packs, generator fuel) with duration/buffer sliders, INR estimate, and CSV export.
- **Honest Qiskit QAOA Lab**: Dynamically encodes 4 priority coastal zones into a 4-qubit QUBO Hamiltonian reflecting live road closures, optimizes with COBYLA on `StatevectorSampler`, plots bitstring probabilities against exact classical optimum, and displays the decomposed circuit.

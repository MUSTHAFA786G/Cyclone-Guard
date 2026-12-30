"""FastAPI backend for CycloneGuard – Mangaluru evacuation & relief solver."""

from __future__ import annotations

import os
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from data import (
    CYCLONE_TRACK,
    HAZARD_ZONES,
    JUNCTIONS,
    REGION_META,
    ROADS,
    SCENARIOS,
    SHELTERS,
    VILLAGES,
)
from db import get_db_status, is_supabase_read_configured, list_events, list_inventory, list_runs, save_run
from optimizer import ORTOOLS_AVAILABLE, calculate_relief_supplies, solve_allocation
from quantum_demo import QISKIT_AVAILABLE, QISKIT_VERSION, run_quantum_demo

load_dotenv()

app = FastAPI(
    title="CycloneGuard API",
    version="0.1.0",
    description="Evacuation routing, relief supply calculation, and Qiskit QAOA demo for Mangaluru.",
)

allowed_origins = [
    o.strip()
    for o in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
    ).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class OptimizeRequest(BaseModel):
    closed_road_ids: list[str] = Field(default_factory=list)
    flooded_road_ids: list[str] = Field(default_factory=list)
    shelter_capacity_overrides: dict[str, int] = Field(default_factory=dict)
    village_demand_overrides: dict[str, int] = Field(default_factory=dict)
    demand_multiplier: float = Field(default=1.0, ge=0.5, le=2.0)
    prefer_solver: Literal["auto", "ortools", "networkx"] = "auto"
    risk_weight: float = Field(default=1.0, ge=0.0, le=3.0)


class ReliefRequest(OptimizeRequest):
    duration_days: int = Field(default=3, ge=1, le=30)
    buffer_pct: float = Field(default=15.0, ge=0.0, le=100.0)


class QuantumRequest(BaseModel):
    closed_road_ids: list[str] = Field(default_factory=list)
    flooded_road_ids: list[str] = Field(default_factory=list)
    shots: int = Field(default=1024, ge=128, le=4096)
    layers: int = Field(default=2, ge=1, le=3)


class SaveRunRequest(BaseModel):
    scenario_name: str = Field(min_length=1, max_length=120)
    solver_used: str = Field(min_length=1, max_length=80)
    demand_multiplier: float = Field(default=1.0, ge=0.5, le=3.0)
    risk_weight: float = Field(default=1.0, ge=0.0, le=5.0)
    closed_road_ids: list[str] = Field(default_factory=list)
    flooded_road_ids: list[str] = Field(default_factory=list)
    total_evac_target: int = Field(ge=0)
    total_assigned: int = Field(ge=0)
    total_unassigned: int = Field(ge=0)
    avg_travel_min: float = Field(ge=0.0)
    max_travel_min: float = Field(default=0.0, ge=0.0)
    compute_time_ms: float = Field(default=0.0, ge=0.0)
    relief_summary: dict | None = None
    assignments: list[dict] = Field(default_factory=list)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "region": REGION_META["name"],
        "ortools_available": ORTOOLS_AVAILABLE,
        "qiskit_available": QISKIT_AVAILABLE,
        "qiskit_version": QISKIT_VERSION,
        "supabase_configured": is_supabase_read_configured(),
        "database": get_db_status(),
    }


@app.get("/api/db/status")
def db_status() -> dict:
    return get_db_status()


@app.get("/api/runs")
def get_runs(limit: int = 12) -> dict:
    return list_runs(limit=max(1, min(50, limit)))


@app.post("/api/runs")
def post_run(req: SaveRunRequest) -> dict:
    payload = req.model_dump(exclude={"assignments"})
    return save_run(payload, assignments=req.assignments)


@app.get("/api/events")
def get_events(limit: int = 20) -> dict:
    return list_events(limit=max(1, min(50, limit)))


@app.get("/api/inventory")
def get_inventory() -> dict:
    return list_inventory()


@app.get("/api/region")
def get_region() -> dict:
    return {
        "meta": REGION_META,
        "cyclone_track": CYCLONE_TRACK,
        "hazard_zones": HAZARD_ZONES,
        "villages": VILLAGES,
        "shelters": SHELTERS,
        "junctions": JUNCTIONS,
        "roads": ROADS,
        "scenarios": SCENARIOS,
    }


@app.get("/api/scenarios")
def get_scenarios() -> list[dict]:
    return SCENARIOS


@app.post("/api/optimize")
def optimize(req: OptimizeRequest) -> dict:
    # Sanitize negative overrides safely
    clean_caps = {k: max(0, min(10000, int(v))) for k, v in req.shelter_capacity_overrides.items()}
    clean_demands = {k: max(0, min(50000, int(v))) for k, v in req.village_demand_overrides.items()}
    plan = solve_allocation(
        closed_road_ids=req.closed_road_ids,
        flooded_road_ids=req.flooded_road_ids,
        shelter_capacity_overrides=clean_caps,
        village_demand_overrides=clean_demands,
        demand_multiplier=req.demand_multiplier,
        prefer_solver=req.prefer_solver,
        risk_weight=req.risk_weight,
    )
    return plan


@app.post("/api/relief")
def relief(req: ReliefRequest) -> dict:
    clean_caps = {k: max(0, min(10000, int(v))) for k, v in req.shelter_capacity_overrides.items()}
    clean_demands = {k: max(0, min(50000, int(v))) for k, v in req.village_demand_overrides.items()}
    plan = solve_allocation(
        closed_road_ids=req.closed_road_ids,
        flooded_road_ids=req.flooded_road_ids,
        shelter_capacity_overrides=clean_caps,
        village_demand_overrides=clean_demands,
        demand_multiplier=req.demand_multiplier,
        prefer_solver=req.prefer_solver,
        risk_weight=req.risk_weight,
    )
    supplies = calculate_relief_supplies(
        plan, duration_days=req.duration_days, buffer_pct=req.buffer_pct
    )
    return {"plan_summary": {
        "total_assigned": plan["total_assigned"],
        "total_unassigned": plan["total_unassigned"],
        "solver_used": plan["solver_used"],
    }, "relief": supplies}


@app.post("/api/quantum-demo")
def quantum_demo(req: QuantumRequest) -> dict:
    return run_quantum_demo(
        closed_road_ids=req.closed_road_ids,
        flooded_road_ids=req.flooded_road_ids,
        shots=req.shots,
        layers=req.layers,
    )

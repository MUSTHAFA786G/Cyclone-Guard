"""FastAPI backend for CycloneGuard – Mangaluru evacuation & relief solver."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from typing import Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from auth_service import (
    assert_jurisdiction,
    authenticate_user,
    bump_event_version,
    create_interstate_request,
    create_operational_request,
    create_user_for_actor,
    filter_cyclone_for_user,
    filter_geojson_for_user,
    filter_sync_for_user,
    get_approvals_summary_for_actor,
    get_approved_interstate_destinations,
    get_ceo_config_status,
    get_current_user,
    get_event_pulse_meta,
    get_verified_road_overrides,
    hydrate_persistent_state_from_supabase,
    is_ceo_configured,
    list_audit_logs_for_actor,
    list_demo_accounts,
    list_field_reports_for_actor,
    list_interstate_requests_for_actor,
    list_operational_requests_for_actor,
    list_pending_accounts_for_actor,
    list_users_for_actor,
    record_audit_event,
    require_ceo,
    review_field_report,
    review_interstate_request,
    review_operational_request,
    review_pending_account,
    revoke_token,
    submit_field_report,
)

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
from cyclone_service import STATE_TO_DEMO_SCENARIO, get_cyclone_status, list_demo_scenarios
from decision_support import generate_decision_support_plan, run_three_way_benchmark
from imd_api import imd_client
from ingestion_service import get_ingestion_registry
from sync_service import (
    apply_admin_override,
    get_latest_sync_snapshot,
    get_verified_overrides_snapshot,
    hydrate_overrides_from_supabase,
    run_synchronized_plan,
)
from inventory_engine import compute_bed_status
from census_population_service import get_census_status, import_census_csv, list_census_records
from national_dataset_service import get_national_map_overview, get_national_overview, query_national_collection
from routing_service import calculate_evacuation_routes, get_routing_provider_status
from state_settlements import get_state_coverage_summary
from optimizer import ORTOOLS_AVAILABLE, calculate_relief_supplies, solve_allocation
from quantum_demo import QISKIT_AVAILABLE, QISKIT_VERSION, run_quantum_demo
from state_district_service import (
    get_coverage_summary,
    get_district_catalog,
    load_districts_geojson,
    load_states_geojson,
)
from auth_service import _norm_dist

load_dotenv()

@asynccontextmanager
async def _lifespan(_app: FastAPI):
    try:
        hydrate_persistent_state_from_supabase()
        hydrate_overrides_from_supabase()
    except Exception:
        pass
    yield


app = FastAPI(
    title="CycloneGuard API",
    version="0.1.0",
    description="Multi-state evacuation routing, relief supply calculation, and Qiskit QAOA demo for India.",
    lifespan=_lifespan,
)

allowed_origins = [
    o.strip().rstrip("/")
    for o in (
        os.getenv("ALLOWED_ORIGINS")
        or "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"
    ).split(",")
    if o.strip().rstrip("/")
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
    village_risk_overrides: dict[str, str] = Field(default_factory=dict)
    demand_multiplier: float = Field(default=1.0, ge=0.5, le=2.0)
    prefer_solver: Literal["auto", "ortools", "networkx"] = "auto"
    risk_weight: float = Field(default=1.0, ge=0.0, le=3.0)


class DecisionSupportRequest(OptimizeRequest):
    duration_days: int = Field(default=3, ge=1, le=30)
    buffer_pct: float = Field(default=15.0, ge=0.0, le=100.0)
    transport_fleet_ratio: float = Field(default=1.0, ge=0.25, le=2.0)
    previous_plan: dict | None = None


class BenchmarkRequest(OptimizeRequest):
    shots: int = Field(default=512, ge=128, le=2048)
    layers: int = Field(default=2, ge=1, le=3)


class SyncUpdateRequest(BaseModel):
    scenario_id: str | None = "karavali_demo"
    hour_offset: float | None = None
    duration_days: int = Field(default=3, ge=1, le=30)
    meals_per_person_day: float = Field(default=3.0, ge=0.5, le=6.0)
    liters_per_person_day: float = Field(default=3.0, ge=0.5, le=15.0)
    med_kits_per_person: float = Field(default=0.15, ge=0.01, le=2.0)
    population_multiplier: float = Field(default=1.0, ge=0.5, le=3.0)
    closed_road_ids: list[str] = Field(default_factory=list)
    shelter_capacity_overrides: dict[str, int] = Field(default_factory=dict)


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


@app.get("/")
def root() -> dict:
    return {
        "service": "CycloneGuard API",
        "status": "ok",
        "health": "/api/health",
        "docs": "/docs",
    }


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
        village_risk_overrides=req.village_risk_overrides,
        demand_multiplier=req.demand_multiplier,
        prefer_solver=req.prefer_solver,
        risk_weight=req.risk_weight,
    )
    for su in plan.get("shelter_utilization", []):
        su.update(compute_bed_status(su.get("capacity", 0), su.get("total_occupancy", 0)))
    return plan


@app.post("/api/decision-support/plan")
def decision_support_plan(req: DecisionSupportRequest) -> dict:
    clean_caps = {k: max(0, min(10000, int(v))) for k, v in req.shelter_capacity_overrides.items()}
    clean_demands = {k: max(0, min(50000, int(v))) for k, v in req.village_demand_overrides.items()}
    result = generate_decision_support_plan(
        closed_road_ids=req.closed_road_ids,
        flooded_road_ids=req.flooded_road_ids,
        shelter_capacity_overrides=clean_caps,
        village_demand_overrides=clean_demands,
        village_risk_overrides=req.village_risk_overrides,
        demand_multiplier=req.demand_multiplier,
        prefer_solver=req.prefer_solver,
        risk_weight=req.risk_weight,
        duration_days=req.duration_days,
        buffer_pct=req.buffer_pct,
        transport_fleet_ratio=req.transport_fleet_ratio,
        previous_plan=req.previous_plan,
    )
    for su in result.get("plan", {}).get("shelter_utilization", []):
        su.update(compute_bed_status(su.get("capacity", 0), su.get("total_occupancy", 0)))
    return result


@app.post("/api/benchmark")
def benchmark_solvers(req: BenchmarkRequest) -> dict:
    clean_caps = {k: max(0, min(10000, int(v))) for k, v in req.shelter_capacity_overrides.items()}
    clean_demands = {k: max(0, min(50000, int(v))) for k, v in req.village_demand_overrides.items()}
    return run_three_way_benchmark(
        closed_road_ids=req.closed_road_ids,
        flooded_road_ids=req.flooded_road_ids,
        shelter_capacity_overrides=clean_caps,
        village_demand_overrides=clean_demands,
        demand_multiplier=req.demand_multiplier,
        risk_weight=req.risk_weight,
        shots=req.shots,
        layers=req.layers,
    )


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


# === Automatic India Cyclone Tracking & Dynamic State/District Risk Endpoints ===

@app.get("/api/cyclone/status")
def cyclone_status(
    scenario_id: str | None = None,
    hour_offset: float | None = None,
    compare_scenario_id: str | None = None,
    prefer_live: bool = True,
    force_refresh: bool = False,
) -> dict:
    return get_cyclone_status(
        scenario_id=scenario_id,
        hour_offset=hour_offset,
        compare_scenario_id=compare_scenario_id,
        prefer_live=prefer_live,
        force_refresh=force_refresh,
    )


@app.get("/api/cyclone/scenarios")
def cyclone_scenarios() -> dict:
    return {
        "scenarios": list_demo_scenarios(),
        "state_scenarios": STATE_TO_DEMO_SCENARIO,
        "imd_status": imd_client.status(),
    }


@app.get("/api/sync/state-scenarios")
def sync_state_scenarios() -> dict:
    return {
        "state_count": len(STATE_TO_DEMO_SCENARIO),
        "state_scenarios": STATE_TO_DEMO_SCENARIO,
        "multi_state_scenario_id": "multi_state_east_coast",
        "calm_scenario_id": "calm_arabian_bob",
    }


@app.get("/api/cyclone/imd/status")
def cyclone_imd_status() -> dict:
    return imd_client.status()


@app.get("/api/cyclone/boundaries/summary")
def cyclone_boundary_summary() -> dict:
    return get_coverage_summary()


@app.get("/api/cyclone/boundaries/states")
def cyclone_boundary_states() -> dict:
    return load_states_geojson()


@app.get("/api/cyclone/boundaries/districts")
def cyclone_boundary_districts() -> dict:
    return load_districts_geojson()


# === Central Multi-State Synchronization (Villages + Shelters + Evacuation + Relief) ===

@app.get("/api/sync/plan")
def sync_plan_get(
    scenario_id: str | None = "karavali_demo",
    hour_offset: float | None = None,
    duration_days: int = 3,
    meals_per_person_day: float = 3.0,
    liters_per_person_day: float = 3.0,
    med_kits_per_person: float = 0.15,
    population_multiplier: float = 1.0,
) -> dict:
    return run_synchronized_plan(
        scenario_id=scenario_id,
        hour_offset=hour_offset,
        duration_days=duration_days,
        meals_per_person_day=meals_per_person_day,
        liters_per_person_day=liters_per_person_day,
        med_kits_per_person=med_kits_per_person,
        population_multiplier=population_multiplier,
    )


@app.post("/api/sync/update")
def sync_plan_update(req: SyncUpdateRequest) -> dict:
    clean_caps = {k: max(0, min(50000, int(v))) for k, v in req.shelter_capacity_overrides.items()}
    return run_synchronized_plan(
        scenario_id=req.scenario_id,
        hour_offset=req.hour_offset,
        duration_days=req.duration_days,
        meals_per_person_day=req.meals_per_person_day,
        liters_per_person_day=req.liters_per_person_day,
        med_kits_per_person=req.med_kits_per_person,
        population_multiplier=req.population_multiplier,
        closed_road_ids=req.closed_road_ids,
        shelter_capacity_overrides=clean_caps,
    )


@app.get("/api/ingestion/status")
def ingestion_status() -> dict:
    return get_ingestion_registry()


@app.get("/api/alerts")
def system_alerts() -> dict:
    snap = get_latest_sync_snapshot() or run_synchronized_plan()
    return {
        "sync_version": snap["sync_version"],
        "scenario_id": snap["scenario_id"],
        "last_updated": snap["last_updated"],
        "alerts": snap["alerts"],
    }


# === Multi-Level Role-Based Login, Access Control & Audit Logging ===

class LoginRequest(BaseModel):
    username: str | None = Field(default=None, max_length=160)
    email: str | None = Field(default=None, max_length=160)
    password: str = Field(min_length=1, max_length=160)


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=160)
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(min_length=8, max_length=160)
    confirm_password: str = Field(min_length=8, max_length=160)
    state: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=80)
    designation: str = Field(min_length=2, max_length=120)


class PendingReviewRequest(BaseModel):
    decision: Literal["approve", "reject"]
    role: Literal["STATE_AUTHORITY", "DISTRICT_AUTHORITY", "FIELD_OFFICER"] | None = None
    state: str | None = None
    district: str | None = None


class CreateUserRequest(BaseModel):
    email: str = Field(min_length=5, max_length=160)
    name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=160)
    # CEO / SUPER_ADMIN creation is strictly forbidden through any API endpoint
    role: Literal["STATE_AUTHORITY", "DISTRICT_AUTHORITY", "FIELD_OFFICER"]
    state: str | None = None
    district: str | None = None


class FieldReportRequest(BaseModel):
    report_type: Literal["shelter_update", "road_status", "relief_distribution"] = "shelter_update"
    shelter_id: str | None = None
    shelter_name: str = Field(default="Field Sector", min_length=2, max_length=140)
    shelter_status: Literal["operational", "closed", "unavailable", "unverified"] = "operational"
    verified_occupancy: int = Field(default=0, ge=0, le=50000)
    food_stock_meals: int = Field(default=0, ge=0, le=500000)
    water_stock_liters: int = Field(default=0, ge=0, le=1000000)
    road_name: str | None = Field(default=None, max_length=160)
    road_status: Literal["OPEN", "HIGH_RISK", "FLOODED", "CLOSED"] | None = None
    food_distributed_meals: int = Field(default=0, ge=0, le=500000)
    water_distributed_liters: int = Field(default=0, ge=0, le=1000000)
    medical_distributed_kits: int = Field(default=0, ge=0, le=100000)
    condition_note: str = Field(default="", max_length=500)


class FieldReviewRequest(BaseModel):
    decision: Literal["approved", "rejected", "more_info_required"]
    review_note: str = Field(default="", max_length=400)
    scenario_id: str | None = None


class OperationalRequestBody(BaseModel):
    request_type: Literal[
        "CAPACITY_EXPANSION",
        "CROSS_DISTRICT_RELIEF",
        "EMERGENCY_RESOURCE",
        "ROAD_CLOSURE_ALERT",
    ]
    title: str = Field(min_length=3, max_length=160)
    location_label: str = Field(min_length=2, max_length=160)
    quantity: int = Field(default=0, ge=0, le=1000000)
    unit: str = Field(default="units", max_length=40)
    reason: str = Field(min_length=3, max_length=400)
    urgency_level: Literal["CRITICAL", "HIGH", "MODERATE"] = "HIGH"
    target_state: str | None = None
    target_district: str | None = None


class OperationalReviewBody(BaseModel):
    decision: Literal["APPROVED", "REJECTED", "MORE_INFO_REQUIRED"]
    review_note: str = Field(default="", max_length=400)


@app.get("/api/auth/status")
def auth_status() -> dict:
    return get_ceo_config_status()


@app.post("/api/auth/register", status_code=403)
def auth_register(req: RegisterRequest) -> dict:
    raise HTTPException(
        status_code=403,
        detail="Public account registration is disabled. Contact the administrator for an account.",
    )


@app.get("/api/rbac/pending-accounts")
def rbac_pending_accounts(user: dict = Depends(get_current_user)) -> dict:
    return {"accounts": list_pending_accounts_for_actor(user)}


@app.post("/api/rbac/pending-accounts/{account_id}/review")
def rbac_review_pending(
    account_id: str,
    req: PendingReviewRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    res = review_pending_account(
        actor=user,
        account_id=account_id,
        decision=req.decision,
        role=req.role,
        state=req.state,
        district=req.district,
    )
    return {"result": res}


@app.get("/api/auth/demo-accounts")
def auth_demo_accounts() -> dict:
    return {
        "demo_only_notice": "Non-production demonstration accounts. Configure DEMO_USER_PASSWORD & AUTH_SECRET_KEY in backend/.env for real deployments.",
        "accounts": list_demo_accounts(),
    }


@app.post("/api/auth/login")
def auth_login(req: LoginRequest, request: Request) -> dict:
    identifier = (req.username or req.email or "").strip()
    if not identifier:
        raise HTTPException(status_code=422, detail="Username or email is required.")
    client_ip = request.client.host if request.client else "unknown"
    user, token, exp = authenticate_user(identifier, req.password, client_ip=client_ip)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_at": exp,
        "user": user,
    }


@app.get("/api/rbac/national/summary")
def rbac_national_summary(user: dict = Depends(get_current_user)) -> dict:
    """Complete India-wide ADMIN summary across all 28 states, 8 UTs & 752 verified boundary districts."""
    require_ceo(user)
    cov = get_coverage_summary()
    nat = get_national_overview()
    appr = get_approvals_summary_for_actor(user)
    users = list_users_for_actor(user)
    return {
        "role_label": "ADMIN",
        "states_count": cov["state_count"],
        "union_territories_count": cov["ut_count"],
        "total_entities": cov["total_entity_count"],
        "verified_boundary_districts": cov["district_count"],
        "lgd_reference_districts": cov["lgd_reference_district_count"],
        "district_count_difference_note": cov["district_count_difference_note"],
        "authority_accounts_count": len(users),
        "settlements_count": nat["settlements_count"],
        "shelters_count": nat["shelters_count"],
        "roads_count": nat["roads_count"],
        "route_counts": nat["route_counts"],
        "totals": nat["totals"],
        "by_state": nat["by_state"],
        "pending_approvals": appr,
        "data_label": nat["data_label"],
    }


@app.get("/api/rbac/national/map-overview")
def rbac_national_map_overview(user: dict = Depends(get_current_user)) -> dict:
    """ADMIN-only all-India shelter & route geometry across all 28 States, 8 UTs & 752 districts."""
    require_ceo(user)
    return get_national_map_overview()


@app.get("/api/rbac/national/{kind}")
def rbac_national_collection(
    kind: Literal["settlements", "shelters", "roads"],
    state: str | None = None,
    district: str | None = None,
    status: str | None = None,
    limit: int = 50,
    offset: int = 0,
    user: dict = Depends(get_current_user),
) -> dict:
    """Strictly RBAC-enforced paginated access to the 752-district national demo dataset."""
    if user["role"] == "SUPER_ADMIN":
        eff_state, eff_dist = state, district
    elif user["role"] == "STATE_AUTHORITY":
        if state and state.strip().lower() != (user.get("state") or "").lower():
            raise HTTPException(status_code=403, detail=f"Forbidden: cannot access {state}.")
        eff_state, eff_dist = user.get("state"), district
    else:
        if state and state.strip().lower() != (user.get("state") or "").lower():
            raise HTTPException(status_code=403, detail=f"Forbidden: cannot access {state}.")
        if district and _norm_dist(district) != _norm_dist(user.get("district")):
            raise HTTPException(status_code=403, detail=f"Forbidden: cannot access {district}.")
        eff_state, eff_dist = user.get("state"), user.get("district")
    return query_national_collection(kind=kind, state=eff_state, district=eff_dist, status=status, limit=limit, offset=offset)


@app.get("/api/rbac/districts")
def rbac_scoped_districts(
    state: str | None = None,
    user: dict = Depends(get_current_user),
) -> dict:
    """Strictly return only the verified districts available inside the caller's jurisdiction."""
    catalog = get_district_catalog()
    role = user["role"]
    if role == "SUPER_ADMIN":
        rows = catalog
        if state:
            s_low = state.strip().lower()
            rows = [d for d in rows if str(d.get("state", "")).strip().lower() == s_low]
    elif role == "STATE_AUTHORITY":
        u_state = (user.get("state") or "").strip().lower()
        if state and state.strip().lower() != u_state:
            raise HTTPException(status_code=403, detail=f"Forbidden: cannot access districts of {state}.")
        rows = [d for d in catalog if str(d.get("state", "")).strip().lower() == u_state]
    else:
        u_state = (user.get("state") or "").strip().lower()
        u_dist = _norm_dist(user.get("district"))
        if state and state.strip().lower() != u_state:
            raise HTTPException(status_code=403, detail=f"Forbidden: cannot access districts of {state}.")
        rows = [
            d for d in catalog
            if str(d.get("state", "")).strip().lower() == u_state
            and _norm_dist(str(d.get("district", ""))) == u_dist
        ]
    sorted_rows = sorted(rows, key=lambda d: (str(d.get("state", "")), str(d.get("district", ""))))
    return {
        "scoped_role": role,
        "state": user.get("state") if role != "SUPER_ADMIN" else state,
        "count": len(sorted_rows),
        "districts": [
            {
                "id": d.get("id"),
                "district": d.get("district"),
                "state": d.get("state"),
                "state_id": d.get("state_id"),
                "is_coastal": bool(d.get("is_coastal")),
            }
            for d in sorted_rows
        ],
    }


@app.get("/api/rbac/ceo/system-settings")
def ceo_system_settings(user: dict = Depends(get_current_user)) -> dict:
    require_ceo(user)
    return {
        "access": "exclusive_ceo",
        "ceo_configured": is_ceo_configured(),
        "monitored_states": 36,
        "imd_status": imd_client.status(),
        "db_status": get_db_status(),
    }


@app.post("/api/auth/logout")
def auth_logout(
    authorization: str | None = Header(default=None),
    user: dict = Depends(get_current_user),
) -> dict:
    if authorization and authorization.lower().startswith("bearer "):
        revoke_token(authorization.split(" ", 1)[1].strip(), user)
    return {"status": "signed_out"}


@app.get("/api/auth/me")
def auth_me(user: dict = Depends(get_current_user)) -> dict:
    return {"user": user}


@app.get("/api/rbac/sync")
def rbac_scoped_sync(
    scenario_id: str | None = "karavali_demo",
    hour_offset: float | None = None,
    duration_days: int = 3,
    user: dict = Depends(get_current_user),
) -> dict:
    snap = run_synchronized_plan(
        scenario_id=scenario_id,
        hour_offset=hour_offset,
        duration_days=max(1, min(30, duration_days)),
    )
    return filter_sync_for_user(snap, user)


@app.get("/api/rbac/cyclone/status")
def rbac_cyclone_status(
    scenario_id: str | None = None,
    hour_offset: float | None = None,
    force_refresh: bool = False,
    user: dict = Depends(get_current_user),
) -> dict:
    raw = get_cyclone_status(
        scenario_id=scenario_id or user.get("default_scenario"),
        hour_offset=hour_offset,
        prefer_live=True,
        force_refresh=force_refresh,
    )
    return filter_cyclone_for_user(raw, user)


@app.get("/api/rbac/cyclone/boundaries/states")
def rbac_state_boundaries(user: dict = Depends(get_current_user)) -> dict:
    return filter_geojson_for_user(load_states_geojson(), user, is_district=False)


@app.get("/api/rbac/cyclone/boundaries/districts")
def rbac_district_boundaries(user: dict = Depends(get_current_user)) -> dict:
    return filter_geojson_for_user(load_districts_geojson(), user, is_district=True)


class InterStateRequestBody(BaseModel):
    requesting_state: str = Field(min_length=2, max_length=80)
    requesting_district: str = Field(min_length=2, max_length=80)
    settlement_name: str = Field(min_length=2, max_length=120)
    estimated_evacuees: int = Field(ge=1, le=200000)
    reason: str = Field(min_length=3, max_length=300)
    preferred_dest_state: str = Field(min_length=2, max_length=80)
    preferred_dest_district: str = Field(default="", max_length=80)
    urgency_level: Literal["CRITICAL", "HIGH", "MODERATE"] = "HIGH"
    notes: str = Field(default="", max_length=500)


class InterStateReviewBody(BaseModel):
    decision: Literal["APPROVED", "REJECTED", "MORE_INFO_REQUIRED"]
    review_note: str = Field(default="", max_length=400)
    scenario_id: str | None = None


@app.get("/api/rbac/interstate-requests")
def rbac_list_interstate(user: dict = Depends(get_current_user)) -> dict:
    return {"requests": list_interstate_requests_for_actor(user)}


@app.post("/api/rbac/interstate-requests", status_code=201)
def rbac_create_interstate(req: InterStateRequestBody, user: dict = Depends(get_current_user)) -> dict:
    created = create_interstate_request(
        actor=user,
        requesting_state=req.requesting_state,
        requesting_district=req.requesting_district,
        settlement_name=req.settlement_name,
        estimated_evacuees=req.estimated_evacuees,
        reason=req.reason,
        preferred_dest_state=req.preferred_dest_state,
        preferred_dest_district=req.preferred_dest_district,
        urgency_level=req.urgency_level,
        notes=req.notes,
    )
    return {"request": created}


@app.post("/api/rbac/interstate-requests/{req_id}/review")
def rbac_review_interstate(
    req_id: str,
    req: InterStateReviewBody,
    user: dict = Depends(get_current_user),
) -> dict:
    # Build candidate destination shelters for the destination state's scenario
    dest_scenario = STATE_TO_DEMO_SCENARIO.get(
        next(
            (r["preferred_dest_state"] for r in list_interstate_requests_for_actor(user) if r["id"] == req_id),
            "",
        ),
        req.scenario_id or "andhra_pradesh",
    )
    snap = run_synchronized_plan(scenario_id=req.scenario_id or dest_scenario)
    updated = review_interstate_request(
        actor=user,
        request_id=req_id,
        decision=req.decision,
        review_note=req.review_note,
        candidate_shelters=snap.get("shelters", []),
    )
    return {"request": updated}


@app.get("/api/rbac/interstate-requests/{req_id}/destinations")
def rbac_interstate_destinations(req_id: str, user: dict = Depends(get_current_user)) -> dict:
    return get_approved_interstate_destinations(user, req_id)


@app.get("/api/rbac/district/{state}/{district}")
def rbac_district_detail(
    state: str,
    district: str,
    scenario_id: str | None = "karavali_demo",
    user: dict = Depends(get_current_user),
) -> dict:
    # Strict backend enforcement — blocks cross-state/cross-district parameter tampering!
    assert_jurisdiction(user, state=state, district=district)
    snap = run_synchronized_plan(scenario_id=scenario_id)
    d_norm = _norm_dist(district)
    villages = [
        v for v in snap["villages"]
        if v["state"].lower() == state.lower() and _norm_dist(v["district"]) == d_norm
    ]
    shelters = [
        s for s in snap["shelters"]
        if s["state"].lower() == state.lower() and _norm_dist(s["district"]) == d_norm
    ]
    record_audit_event(user, "VIEW_DISTRICT", f"{state}/{district}", f"Accessed {len(villages)} villages, {len(shelters)} shelters", state=state, district=district)
    return {
        "state": state,
        "district": district,
        "scenario_id": snap["scenario_id"],
        "sync_version": snap["sync_version"],
        "villages": villages,
        "shelters": shelters,
    }


@app.get("/api/rbac/users")
def rbac_list_users(user: dict = Depends(get_current_user)) -> dict:
    return {"users": list_users_for_actor(user)}


@app.post("/api/rbac/users")
def rbac_create_user(req: CreateUserRequest, user: dict = Depends(get_current_user)) -> dict:
    created = create_user_for_actor(
        actor=user,
        email=req.email,
        name=req.name,
        password=req.password,
        role=req.role,
        state=req.state,
        district=req.district,
    )
    return {
        "user": created,
        "pending_admin_approval": created.get("status") == "PENDING_APPROVAL",
    }


@app.get("/api/rbac/audit-logs")
def rbac_audit_logs(limit: int = 50, user: dict = Depends(get_current_user)) -> dict:
    return {"logs": list_audit_logs_for_actor(user, limit=max(1, min(100, limit)))}


@app.get("/api/field/reports")
def field_list_reports(user: dict = Depends(get_current_user)) -> dict:
    return {"reports": list_field_reports_for_actor(user)}


@app.post("/api/field/reports")
def field_create_report(req: FieldReportRequest, user: dict = Depends(get_current_user)) -> dict:
    rep = submit_field_report(
        actor=user,
        shelter_name=req.shelter_name,
        verified_occupancy=req.verified_occupancy,
        food_stock_meals=req.food_stock_meals,
        water_stock_liters=req.water_stock_liters,
        condition_note=req.condition_note,
        report_type=req.report_type,
        shelter_id=req.shelter_id,
        shelter_status=req.shelter_status,
        road_name=req.road_name,
        road_status=req.road_status,
        food_distributed_meals=req.food_distributed_meals,
        water_distributed_liters=req.water_distributed_liters,
        medical_distributed_kits=req.medical_distributed_kits,
    )
    return {"report": rep}


def _apply_verified_field_report_to_sync(rep: dict, actor_email: str, scenario_id: str | None) -> bool:
    """Propagate an approved field report directly into the single-source-of-truth sync engine."""
    snap = get_latest_sync_snapshot() or run_synchronized_plan(scenario_id=scenario_id or "karavali_demo")
    target_shelter = None
    if rep.get("shelter_id"):
        target_shelter = next((s for s in snap.get("shelters", []) if s["id"] == rep["shelter_id"]), None)
    if not target_shelter and rep.get("shelter_name"):
        low_name = rep["shelter_name"].strip().lower()
        target_shelter = next(
            (
                s for s in snap.get("shelters", [])
                if s["state"].lower() == rep["state"].lower()
                and (low_name in s["name"].lower() or s["name"].lower() in low_name)
            ),
            None,
        )
    if not target_shelter:
        return False

    sid = target_shelter["id"]
    rtype = rep.get("report_type", "shelter_update")
    reason = f"Verified field report {rep['id']}: {rep.get('condition_note') or rtype}"
    changed = False
    if rtype == "shelter_update":
        if rep.get("verified_occupancy", 0) > 0:
            apply_admin_override("shelter", sid, "verified_occupancy", int(rep["verified_occupancy"]), actor_email, reason)
            changed = True
        if rep.get("shelter_status") and rep["shelter_status"] != "operational":
            apply_admin_override("shelter", sid, "operational_status", rep["shelter_status"], actor_email, reason)
            changed = True
        if rep.get("food_stock_meals", 0) > 0:
            apply_admin_override("inventory", sid, "food_meals", int(rep["food_stock_meals"]), actor_email, reason)
            changed = True
        if rep.get("water_stock_liters", 0) > 0:
            apply_admin_override("inventory", sid, "water_liters", int(rep["water_stock_liters"]), actor_email, reason)
            changed = True
    elif rtype == "relief_distribution":
        relief_row = next(
            (r for r in snap.get("relief", {}).get("per_shelter", []) if r["shelter_id"] == sid),
            None,
        )
        if relief_row:
            if rep.get("food_distributed_meals", 0) > 0:
                new_food = max(0, int(relief_row.get("food_available") or 0) - int(rep["food_distributed_meals"]))
                apply_admin_override("inventory", sid, "food_meals", new_food, actor_email, reason)
                changed = True
            if rep.get("water_distributed_liters", 0) > 0:
                new_water = max(0, int(relief_row.get("water_available") or 0) - int(rep["water_distributed_liters"]))
                apply_admin_override("inventory", sid, "water_liters", new_water, actor_email, reason)
                changed = True
            if rep.get("medical_distributed_kits", 0) > 0:
                new_med = max(0, int(relief_row.get("medical_available") or 0) - int(rep["medical_distributed_kits"]))
                apply_admin_override("inventory", sid, "medical_kits", new_med, actor_email, reason)
                changed = True
    return changed


@app.post("/api/field/reports/{report_id}/review")
def field_review(report_id: str, req: FieldReviewRequest, user: dict = Depends(get_current_user)) -> dict:
    rep = review_field_report(user, report_id, req.decision, review_note=req.review_note)
    synced = False
    if req.decision == "approved":
        if rep.get("report_type") in ("shelter_update", "relief_distribution"):
            synced = _apply_verified_field_report_to_sync(rep, user["email"], req.scenario_id)
        if synced:
            run_synchronized_plan(scenario_id=req.scenario_id or "karavali_demo")
            bump_event_version(f"Plan synced from verified field report: {rep.get('location_label', rep.get('shelter_name', ''))}")
    return {"report": rep, "synced_to_plan": synced}


@app.get("/api/rbac/operational-requests")
def rbac_list_operational_requests(user: dict = Depends(get_current_user)) -> dict:
    return {"requests": list_operational_requests_for_actor(user)}


@app.post("/api/rbac/operational-requests", status_code=201)
def rbac_create_operational_request(
    req: OperationalRequestBody,
    user: dict = Depends(get_current_user),
) -> dict:
    created = create_operational_request(
        actor=user,
        request_type=req.request_type,
        title=req.title,
        location_label=req.location_label,
        quantity=req.quantity,
        unit=req.unit,
        reason=req.reason,
        urgency_level=req.urgency_level,
        target_state=req.target_state,
        target_district=req.target_district,
    )
    return {"request": created}


@app.post("/api/rbac/operational-requests/{req_id}/review")
def rbac_review_operational_request(
    req_id: str,
    req: OperationalReviewBody,
    user: dict = Depends(get_current_user),
) -> dict:
    updated = review_operational_request(
        actor=user,
        request_id=req_id,
        decision=req.decision,
        review_note=req.review_note,
    )
    return {"request": updated}


@app.get("/api/rbac/roads/verified-status")
def rbac_verified_roads(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] == "SUPER_ADMIN":
        roads = get_verified_road_overrides()
    elif user["role"] == "STATE_AUTHORITY":
        roads = get_verified_road_overrides(state=user.get("state"))
    else:
        roads = get_verified_road_overrides(state=user.get("state"), district=user.get("district"))
    return {"roads": roads}


@app.get("/api/rbac/approvals/summary")
def rbac_approvals_summary(user: dict = Depends(get_current_user)) -> dict:
    return get_approvals_summary_for_actor(user)


@app.get("/api/rbac/sync/pulse")
def rbac_sync_pulse(user: dict = Depends(get_current_user)) -> dict:
    meta = get_event_pulse_meta()
    snap = get_latest_sync_snapshot()
    if user["role"] == "SUPER_ADMIN":
        roads = get_verified_road_overrides()
    elif user["role"] == "STATE_AUTHORITY":
        roads = get_verified_road_overrides(state=user.get("state"))
    else:
        roads = get_verified_road_overrides(state=user.get("state"), district=user.get("district"))
    return {
        "event_version": meta["event_version"],
        "last_event_at": meta["last_event_at"],
        "last_event_note": meta["last_event_note"],
        "sync_version": snap.get("sync_version", 0) if snap else 0,
        "last_updated": snap.get("last_updated") if snap else None,
        "pending_summary": get_approvals_summary_for_actor(user),
        "verified_roads_count": len(roads),
    }


# === Audited Administrator Overrides (Never Manual Risk Dropdowns) ===

class AdminOverrideRequest(BaseModel):
    entity_type: Literal["village", "shelter", "inventory"]
    entity_id: str = Field(min_length=2, max_length=160)
    field: str = Field(min_length=2, max_length=60)
    value: int | str
    reason: str = Field(min_length=3, max_length=300)
    state: str | None = None
    district: str | None = None
    scenario_id: str | None = "karavali_demo"
    hour_offset: float | None = None


@app.get("/api/settlements/states")
def settlements_state_coverage() -> dict:
    return get_state_coverage_summary()


# === Official Census of India 2011 Historical Baseline & CSV Import ===

class CensusCsvImportBody(BaseModel):
    csv_text: str = Field(min_length=10, max_length=2000000)


@app.get("/api/census/status")
def census_status() -> dict:
    return get_census_status()


@app.get("/api/census/districts")
def census_districts(state: str | None = None) -> dict:
    return {
        "status": get_census_status(),
        "districts": list_census_records(state=state),
    }


@app.post("/api/census/import-csv")
def census_import_csv(req: CensusCsvImportBody, user: dict = Depends(get_current_user)) -> dict:
    require_ceo(user)
    try:
        res = import_census_csv(req.csv_text, imported_by=user["email"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    record_audit_event(user, "CENSUS_CSV_IMPORT", "census_2011_cache", f"Imported {res['imported_count']} district records")
    return res


@app.get("/api/admin/overrides")
def get_admin_overrides(user: dict = Depends(get_current_user)) -> dict:
    raw = get_verified_overrides_snapshot()
    if user["role"] == "SUPER_ADMIN":
        return raw
    u_state = (user.get("state") or "").strip().lower()
    u_dist = _norm_dist(user.get("district"))
    scoped_history = [
        h for h in raw.get("history", [])
        if str(h.get("state", "")).strip().lower() == u_state
        and (user["role"] == "STATE_AUTHORITY" or not u_dist or _norm_dist(str(h.get("district", ""))) == u_dist)
    ]
    return {
        **raw,
        "history": scoped_history,
        "total_overrides": len(scoped_history),
    }


@app.post("/api/admin/override")
def post_admin_override(req: AdminOverrideRequest, user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ("SUPER_ADMIN", "STATE_AUTHORITY", "DISTRICT_AUTHORITY"):
        raise HTTPException(status_code=403, detail="Only authorized administrators may apply verified overrides.")
    if user["role"] != "SUPER_ADMIN":
        if not req.state:
            raise HTTPException(status_code=403, detail="State jurisdiction is required for non-ADMIN overrides.")
        assert_jurisdiction(user, state=req.state, district=req.district)
    try:
        change = apply_admin_override(
            entity_type=req.entity_type,
            entity_id=req.entity_id,
            field=req.field,
            value=req.value,
            administrator=user.get("email", user.get("username", "admin")),
            reason=req.reason,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    record_audit_event(
        user,
        "ADMIN_OVERRIDE",
        f"{req.entity_type}:{req.entity_id}",
        f"{req.field}: {change['previous_value']} -> {change['updated_value']} | Reason: {change['reason']}",
        state=req.state,
        district=req.district,
    )
    updated_plan = run_synchronized_plan(scenario_id=req.scenario_id, hour_offset=req.hour_offset)
    bump_event_version(f"Admin override ({req.entity_type}.{req.field}): {req.entity_id}")
    return {"override": change, "plan": filter_sync_for_user(updated_plan, user)}


# === Real Road-Network Shortest & Safest Evacuation Routing (OSRM / OpenStreetMap) ===

class RouteQueryRequest(BaseModel):
    origin_lat: float
    origin_lng: float
    dest_lat: float
    dest_lng: float
    mode: Literal["safest", "shortest"] = "safest"
    cyclone_lat: float | None = None
    cyclone_lng: float | None = None
    wind_kmh: float = 0.0
    state: str | None = None
    district: str | None = None
    blocked_corridors: list[str] = Field(default_factory=list)
    flooded_corridors: list[str] = Field(default_factory=list)


@app.get("/api/routing/status")
def routing_status() -> dict:
    return get_routing_provider_status()


@app.post("/api/routing/routes")
def routing_routes(req: RouteQueryRequest) -> dict:
    verified = get_verified_road_overrides(state=req.state, district=req.district)
    merged_blocked = list(req.blocked_corridors) + [r["road_name"] for r in verified if r["status"] == "CLOSED"]
    merged_flooded = list(req.flooded_corridors) + [r["road_name"] for r in verified if r["status"] in ("FLOODED", "HIGH_RISK")]
    result = calculate_evacuation_routes(
        origin_lat=req.origin_lat,
        origin_lng=req.origin_lng,
        dest_lat=req.dest_lat,
        dest_lng=req.dest_lng,
        mode=req.mode,
        cyclone_lat=req.cyclone_lat,
        cyclone_lng=req.cyclone_lng,
        wind_kmh=req.wind_kmh,
        blocked_corridors=merged_blocked,
        flooded_corridors=merged_flooded,
    )
    result["verified_roads"] = verified
    return result


@app.post("/api/rbac/routing/routes")
def rbac_routing_routes(req: RouteQueryRequest, user: dict = Depends(get_current_user)) -> dict:
    eff_state = req.state
    eff_dist = req.district
    if user["role"] != "SUPER_ADMIN":
        if eff_state:
            assert_jurisdiction(user, state=eff_state, district=eff_dist)
        else:
            eff_state = user.get("state")
            eff_dist = user.get("district") if user["role"] in ("DISTRICT_AUTHORITY", "FIELD_OFFICER") else eff_dist
    verified = get_verified_road_overrides(state=eff_state, district=eff_dist)
    merged_blocked = list(req.blocked_corridors) + [r["road_name"] for r in verified if r["status"] == "CLOSED"]
    merged_flooded = list(req.flooded_corridors) + [r["road_name"] for r in verified if r["status"] in ("FLOODED", "HIGH_RISK")]
    result = calculate_evacuation_routes(
        origin_lat=req.origin_lat,
        origin_lng=req.origin_lng,
        dest_lat=req.dest_lat,
        dest_lng=req.dest_lng,
        mode=req.mode,
        cyclone_lat=req.cyclone_lat,
        cyclone_lng=req.cyclone_lng,
        wind_kmh=req.wind_kmh,
        blocked_corridors=merged_blocked,
        flooded_corridors=merged_flooded,
    )
    result["verified_roads"] = verified
    return result

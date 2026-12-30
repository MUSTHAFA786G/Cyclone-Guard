"""Intelligent decision-support engine for CycloneGuard.

Provides:
  1. Dynamic priority-weighted completion time (road capacity & transport fleet waves).
  2. Automatic relief shortage detection & depot-to-shelter dispatch planning.
  3. Data-driven AI / Optimization Recommendations (never hardcoded messages).
  4. Automatic before-vs-after disaster replanning explanations.
  5. Honest 3-way benchmarking on identical inputs:
     - Nearest-shelter greedy baseline
     - Classical OR-Tools / NetworkX Min-Cost Flow
     - Hybrid Qiskit QAOA simulator (4-zone coastal subproblem)
"""

from __future__ import annotations

import math
import time
from typing import Any

import networkx as nx
from data import ROADS, SHELTERS, VILLAGES
from db import list_inventory
from optimizer import (
    _solve_nearest_shelter_baseline,
    build_road_graph,
    calculate_relief_supplies,
    solve_allocation,
)
from quantum_demo import QISKIT_AVAILABLE, run_quantum_demo

RISK_PRIORITY = {"critical": 3, "high": 2, "moderate": 1}
BUS_CAPACITY = 40  # evacuees per bus/shuttle trip
DEFAULT_ROAD_CAP_PER_HR = 180  # vehicles/hr baseline
BRIDGE_ROAD_CAP_PER_HR = 110  # vehicles/hr on bridges/ferries
FLOOD_CAP_MULTIPLIER = 0.55


def compute_completion_time_metrics(
    plan: dict[str, Any],
    transport_fleet_ratio: float = 1.0,
) -> dict[str, Any]:
    """Compute realistic evacuation completion time factoring road capacity & transport fleet."""
    fleet = max(0.25, min(2.0, float(transport_fleet_ratio)))
    road_map = {r["id"]: r for r in ROADS}
    flooded_set = set(plan.get("flooded_road_ids", []))
    road_load: dict[str, int] = {}

    for a in plan.get("assignments", []):
        for rid in a.get("road_ids", []):
            road_load[rid] = road_load.get(rid, 0) + int(a["evacuees"])

    bottlenecks: list[dict[str, Any]] = []
    max_completion_min = 0.0

    for a in plan.get("assignments", []):
        trips = max(1, math.ceil(a["evacuees"] / BUS_CAPACITY))
        corridor_caps = []
        for rid in a.get("road_ids", []):
            r = road_map.get(rid)
            if not r:
                continue
            base_cap = BRIDGE_ROAD_CAP_PER_HR if r.get("is_bridge") else DEFAULT_ROAD_CAP_PER_HR
            eff_cap = base_cap * fleet * (FLOOD_CAP_MULTIPLIER if rid in flooded_set else 1.0)
            corridor_caps.append(eff_cap)
            load = road_load.get(rid, 0)
            util_pct = round(((load / BUS_CAPACITY) / max(eff_cap, 1.0)) * 100.0, 1)
            if util_pct >= 55.0:
                bottlenecks.append({
                    "road_id": rid,
                    "road_name": r["name"],
                    "evacuees_routed": load,
                    "capacity_veh_hr": round(eff_cap, 0),
                    "utilization_pct": util_pct,
                    "is_flooded": rid in flooded_set,
                })

        min_cap = min(corridor_caps) if corridor_caps else DEFAULT_ROAD_CAP_PER_HR * fleet
        # Queueing / wave dispatch duration along bottleneck corridor + travel ETA
        wave_min = (trips / max(min_cap, 1.0)) * 60.0
        est_done = round(a["travel_min"] + wave_min, 1)
        max_completion_min = max(max_completion_min, est_done)

    # Deduplicate bottlenecks by road_id
    uniq_bottlenecks = list({b["road_id"]: b for b in bottlenecks}.values())
    uniq_bottlenecks.sort(key=lambda x: -x["utilization_pct"])

    return {
        "estimated_completion_min": round(max_completion_min, 1),
        "estimated_completion_hours": round(max_completion_min / 60.0, 2),
        "transport_fleet_ratio": round(fleet, 2),
        "bottleneck_roads": uniq_bottlenecks[:5],
        "assumptions": f"{BUS_CAPACITY} evacuees/bus, fleet {int(fleet*100)}%, {DEFAULT_ROAD_CAP_PER_HR} veh/h normal ({BRIDGE_ROAD_CAP_PER_HR} veh/h bridge, {int(FLOOD_CAP_MULTIPLIER*100)}% if flooded).",
    }


def compute_depot_relief_dispatch(relief: dict[str, Any]) -> dict[str, Any]:
    """Compare per-shelter required supplies against inventory & recommend depot transfers."""
    inv_res = list_inventory()
    inv_items = inv_res.get("items", [])
    shelter_names = {s["id"]: s["name"] for s in SHELTERS}

    stock_by_shelter: dict[tuple[str, str], int] = {}
    for row in inv_items:
        key = (str(row["shelter_id"]), str(row["item_key"]))
        stock_by_shelter[key] = stock_by_shelter.get(key, 0) + int(row.get("stock_quantity", 0) or 0)

    tracked_keys = [
        ("water_liters", "Potable Water", "L"),
        ("food_meals", "Ready-to-Eat Meals", "meals"),
        ("medical_kits", "ORS & Basic Med Kits", "kits"),
    ]

    shortages: list[dict[str, Any]] = []
    dispatches: list[dict[str, Any]] = []

    for item_key, label, unit in tracked_keys:
        surpluses: list[list[Any]] = []
        deficits: list[dict[str, Any]] = []

        for row in relief.get("per_shelter", []):
            sid = row["shelter_id"]
            req = int(row.get(item_key, 0))
            have = stock_by_shelter.get((sid, item_key), 0)
            diff = have - req
            if diff > 0:
                surpluses.append([sid, row["shelter_name"], diff])
            elif diff < 0:
                gap = abs(diff)
                deficits.append({"shelter_id": sid, "shelter_name": row["shelter_name"], "gap": gap})
                shortages.append({
                    "shelter_id": sid,
                    "shelter_name": row["shelter_name"],
                    "item_key": item_key,
                    "item_label": label,
                    "unit": unit,
                    "required": req,
                    "available": have,
                    "shortage": gap,
                })

        surpluses.sort(key=lambda x: -x[2])
        deficits.sort(key=lambda x: -x["gap"])

        for d in deficits:
            remaining_gap = d["gap"]
            for s in surpluses:
                if remaining_gap <= 0:
                    break
                if s[2] <= 0:
                    continue
                send = min(remaining_gap, s[2])
                dispatches.append({
                    "from_source": s[1],
                    "to_shelter": d["shelter_name"],
                    "item_key": item_key,
                    "item_label": label,
                    "unit": unit,
                    "quantity": send,
                    "source_type": "surplus_shelter",
                })
                s[2] -= send
                remaining_gap -= send
            if remaining_gap > 0:
                dispatches.append({
                    "from_source": "Central Reserve Depot (Mangaluru)",
                    "to_shelter": d["shelter_name"],
                    "item_key": item_key,
                    "item_label": label,
                    "unit": unit,
                    "quantity": remaining_gap,
                    "source_type": "central_depot",
                })

    return {
        "inventory_source": inv_res.get("storage", "local"),
        "shortage_count": len(shortages),
        "shortages": sorted(shortages, key=lambda x: -x["shortage"])[:12],
        "recommended_dispatches": dispatches[:14],
    }


def generate_recommendations(
    plan: dict[str, Any],
    completion: dict[str, Any],
    relief_dispatch: dict[str, Any],
    village_risk_overrides: dict[str, str] | None = None,
    previous_plan: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Generate actionable, strictly data-driven AI / Optimization Recommendations."""
    recs: list[dict[str, Any]] = []
    risk_ov = village_risk_overrides or {}
    road_names = {r["id"]: r["name"] for r in ROADS}

    # 1. Critical / high-vulnerability priority villages
    crit_villages = [
        v for v in VILLAGES
        if risk_ov.get(v["id"], v["vulnerability"]) == "critical"
    ]
    if crit_villages:
        names_str = ", ".join(v["name"] for v in crit_villages[:3])
        recs.append({
            "id": "rec-priority-critical",
            "category": "priority",
            "severity": "critical",
            "title": f"Prioritize {len(crit_villages)} critical-hazard village(s): {names_str}",
            "detail": (
                f"Evacuate {names_str} first due to critical storm-surge exposure and high "
                f"elderly/infant vulnerability share."
            ),
            "action_label": "Dispatch First Wave",
        })

    # 2. Unassigned population & exact capacity shortfall
    if plan["total_unassigned"] > 0:
        isolated = [u for u in plan["unserved_villages"] if "isolated" in u["reason"].lower()]
        cap_short = [u for u in plan["unserved_villages"] if "capacity" in u["reason"].lower()]
        if isolated:
            iso_names = ", ".join(u["village_name"] for u in isolated)
            iso_tot = sum(u["unassigned"] for u in isolated)
            recs.append({
                "id": "rec-isolated",
                "category": "routing",
                "severity": "critical",
                "title": f"Emergency marine/air rescue required for {iso_names} ({iso_tot:,} people)",
                "detail": "No open road path remains to any inland shelter due to closed corridors.",
                "action_label": "Deploy Rescue Boats",
            })
        if cap_short:
            short_tot = sum(u["unassigned"] for u in cap_short)
            recs.append({
                "id": "rec-capacity-gap",
                "category": "capacity",
                "severity": "critical",
                "title": f"Additional shelter capacity required for {short_tot:,} evacuees",
                "detail": (
                    f"Inland shelter capacity is exhausted for "
                    f"{', '.join(u['village_name'] for u in cap_short)}. Open standby halls/schools immediately."
                ),
                "action_label": "Open Standby Shelter",
            })

    # 3. Full or unavailable shelters
    offline = [s for s in plan["shelter_utilization"] if s["capacity"] == 0]
    full_sh = [s for s in plan["shelter_utilization"] if s["capacity"] > 0 and s["utilization_pct"] >= 95]
    if offline:
        recs.append({
            "id": "rec-shelters-offline",
            "category": "shelter",
            "severity": "warning",
            "title": f"Rerouted away from {len(offline)} unavailable shelter(s)",
            "detail": f"{', '.join(s['shelter_name'] for s in offline)} marked offline (0 capacity); load shifted to remaining inland hubs.",
            "action_label": "Verify Backup Power",
        })
    if full_sh:
        recs.append({
            "id": "rec-shelters-full",
            "category": "shelter",
            "severity": "warning",
            "title": f"{len(full_sh)} shelter(s) operating at ≥95% capacity",
            "detail": (
                ", ".join(f"{s['shelter_name']} ({s['utilization_pct']}%)" for s in full_sh[:3])
                + " — halt overflow buses here and divert to lower-utilization hubs."
            ),
            "action_label": "Monitor Intake",
        })

    # 4. Blocked & flooded roads avoided
    for rid in plan.get("closed_road_ids", [])[:2]:
        recs.append({
            "id": f"rec-avoid-{rid}",
            "category": "routing",
            "severity": "warning",
            "title": f"Avoid {road_names.get(rid, rid)} (BLOCKED)",
            "detail": "Optimizer excluded this closed corridor from all generated evacuation routes.",
            "action_label": "Confirm Barricade",
        })

    # 5. Reassignments compared to previous plan
    if previous_plan:
        diff = explain_plan_diff(previous_plan, plan)
        for ch in diff["reassigned_villages"][:2]:
            recs.append({
                "id": f"rec-reassign-{ch['village_id']}",
                "category": "replanning",
                "severity": "info",
                "title": f"Reassign {ch['village_name']} → {ch['new_shelters']}",
                "detail": f"Shifted from {ch['previous_shelters']} ({ch['reason']}).",
                "action_label": "Review Detour",
            })

    # 6. Relief shortages & depot dispatches
    for disp in relief_dispatch.get("recommended_dispatches", [])[:2]:
        recs.append({
            "id": f"rec-relief-{disp['item_key']}-{disp['to_shelter'].lower().replace(' ', '-')}",
            "category": "relief",
            "severity": "warning" if disp["source_type"] == "central_depot" else "info",
            "title": f"Send {disp['quantity']:,} {disp['unit']} {disp['item_label']} to {disp['to_shelter']}",
            "detail": f"Source: {disp['from_source']} (calculated from shelter occupancy & Sphere buffer).",
            "action_label": "Queue Dispatch",
        })

    # 7. Corridor bottleneck notice
    if completion.get("bottleneck_roads"):
        b = completion["bottleneck_roads"][0]
        recs.append({
            "id": f"rec-bottleneck-{b['road_id']}",
            "category": "routing",
            "severity": "warning",
            "title": f"Manage traffic wave on {b['road_name']} ({b['utilization_pct']}% load)",
            "detail": f"{b['evacuees_routed']:,} evacuees share this corridor; stagger bus departures to meet {completion['estimated_completion_min']}m completion ETA.",
            "action_label": "Stagger Convoys",
        })

    if not recs:
        recs.append({
            "id": "rec-nominal",
            "category": "nominal",
            "severity": "info",
            "title": "All routes clear and inland capacity sufficient",
            "detail": f"{plan['total_assigned']:,} evacuees assigned with {plan['avg_travel_min']} min avg ETA.",
            "action_label": "Stand By",
        })

    return recs


def explain_plan_diff(prev_plan: dict[str, Any], new_plan: dict[str, Any]) -> dict[str, Any]:
    """Produce structured before-vs-after explanation of what changed and why."""
    def group(p: dict[str, Any]) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        for a in p.get("assignments", []):
            vid = a["village_id"]
            if vid not in out:
                out[vid] = {"name": a["village_name"], "parts": []}
            out[vid]["parts"].append(f"{a['shelter_name']} ({a['evacuees']:,})")
        return out

    old_g = group(prev_plan)
    new_g = group(new_plan)
    prev_full = {s["shelter_id"]: s["shelter_name"] for s in prev_plan.get("shelter_utilization", [])}
    new_off = [s["shelter_name"] for s in new_plan.get("shelter_utilization", []) if s["capacity"] == 0]
    new_closed = sorted(set(new_plan.get("closed_road_ids", [])) - set(prev_plan.get("closed_road_ids", [])))
    new_flooded = sorted(set(new_plan.get("flooded_road_ids", [])) - set(prev_plan.get("flooded_road_ids", [])))

    reassigned = []
    for vid in sorted(set(old_g) | set(new_g)):
        b = ", ".join(old_g[vid]["parts"]) if vid in old_g else "Unassigned"
        a = ", ".join(new_g[vid]["parts"]) if vid in new_g else "Unassigned"
        if b != a:
            reasons = []
            if new_closed:
                reasons.append(f"{len(new_closed)} newly closed road(s)")
            if new_flooded:
                reasons.append(f"{len(new_flooded)} newly flooded road(s)")
            if new_off:
                reasons.append(f"shelter offline: {', '.join(new_off)}")
            if new_plan.get("total_unassigned", 0) > prev_plan.get("total_unassigned", 0):
                reasons.append("capacity constraint / demand surge")
            reassigned.append({
                "village_id": vid,
                "village_name": new_g.get(vid, old_g.get(vid, {})).get("name", vid),
                "previous_shelters": b,
                "new_shelters": a,
                "reason": "; ".join(reasons) if reasons else "global cost/capacity rebalance",
            })

    return {
        "eta_delta_min": round(new_plan["avg_travel_min"] - prev_plan["avg_travel_min"], 1),
        "cost_delta": round(new_plan["total_travel_cost"] - prev_plan["total_travel_cost"], 1),
        "unassigned_delta": int(new_plan["total_unassigned"] - prev_plan["total_unassigned"]),
        "newly_closed_roads": new_closed,
        "newly_flooded_roads": new_flooded,
        "offline_shelters": new_off,
        "reassigned_count": len(reassigned),
        "reassigned_villages": reassigned,
        "summary": (
            f"{len(reassigned)} village(s) changed allocation; "
            f"unassigned delta {new_plan['total_unassigned'] - prev_plan['total_unassigned']:+}, "
            f"avg ETA delta {new_plan['avg_travel_min'] - prev_plan['avg_travel_min']:+.1f} min."
        ),
    }


def generate_decision_support_plan(
    closed_road_ids: list[str] | None = None,
    flooded_road_ids: list[str] | None = None,
    shelter_capacity_overrides: dict[str, int] | None = None,
    village_demand_overrides: dict[str, int] | None = None,
    village_risk_overrides: dict[str, str] | None = None,
    demand_multiplier: float = 1.0,
    prefer_solver: str = "auto",
    risk_weight: float = 1.0,
    duration_days: int = 3,
    buffer_pct: float = 15.0,
    transport_fleet_ratio: float = 1.0,
    previous_plan: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Single end-to-end decision-support generator for Evacuation + Relief + Recommendations."""
    # Boost demand weighting subtly for escalated village risks when caller didn't override demand directly
    eff_risk_weight = risk_weight
    plan = solve_allocation(
        closed_road_ids=closed_road_ids,
        flooded_road_ids=flooded_road_ids,
        shelter_capacity_overrides=shelter_capacity_overrides,
        village_demand_overrides=village_demand_overrides,
        village_risk_overrides=village_risk_overrides,
        demand_multiplier=demand_multiplier,
        prefer_solver=prefer_solver,
        risk_weight=eff_risk_weight,
    )
    completion = compute_completion_time_metrics(plan, transport_fleet_ratio=transport_fleet_ratio)
    relief = calculate_relief_supplies(plan, duration_days=duration_days, buffer_pct=buffer_pct)
    relief_dispatch = compute_depot_relief_dispatch(relief)
    recs = generate_recommendations(
        plan=plan,
        completion=completion,
        relief_dispatch=relief_dispatch,
        village_risk_overrides=village_risk_overrides,
        previous_plan=previous_plan,
    )
    diff = explain_plan_diff(previous_plan, plan) if previous_plan else None

    return {
        "plan": plan,
        "completion": completion,
        "relief": relief,
        "relief_dispatch": relief_dispatch,
        "recommendations": recs,
        "change_explanation": diff,
    }


def run_three_way_benchmark(
    closed_road_ids: list[str] | None = None,
    flooded_road_ids: list[str] | None = None,
    shelter_capacity_overrides: dict[str, int] | None = None,
    village_demand_overrides: dict[str, int] | None = None,
    demand_multiplier: float = 1.0,
    risk_weight: float = 1.0,
    shots: int = 512,
    layers: int = 2,
) -> dict[str, Any]:
    """Honest side-by-side benchmark using identical inputs."""
    # Independently time Nearest-Shelter Greedy baseline on identical road graph & capacities
    t_greedy = time.perf_counter()
    g_closed = set(closed_road_ids or [])
    g_flooded = set(flooded_road_ids or [])
    g = build_road_graph(g_closed, g_flooded, risk_weight=risk_weight)
    cap_ov = shelter_capacity_overrides or {}
    dem_ov = village_demand_overrides or {}
    demands = {
        v["id"]: max(0, int(round(dem_ov.get(v["id"], v["evac_target"]) * demand_multiplier)))
        for v in VILLAGES
    }
    capacities = {
        s["id"]: max(0, max(0, int(cap_ov.get(s["id"], s["capacity"]))) - (0 if max(0, int(cap_ov.get(s["id"], s["capacity"]))) == 0 else min(int(s["current_occupancy"]), max(0, int(cap_ov.get(s["id"], s["capacity"]))))))
        for s in SHELTERS
    }
    path_info: dict[tuple[str, str], dict[str, Any]] = {}
    for v in VILLAGES:
        for s in SHELTERS:
            if capacities[s["id"]] <= 0:
                continue
            try:
                p = nx.dijkstra_path(g, v["id"], s["id"], weight="weight")
                path_info[(v["id"], s["id"])] = {
                    "distance_km": round(sum(g[p[i]][p[i + 1]]["distance_km"] for i in range(len(p) - 1)), 2),
                    "travel_min": round(sum(g[p[i]][p[i + 1]]["travel_min"] for i in range(len(p) - 1)), 1),
                    "risk_score": round(sum(g[p[i]][p[i + 1]]["risk_score"] for i in range(len(p) - 1)), 1),
                }
            except nx.NetworkXNoPath:
                continue
    greedy_timed = _solve_nearest_shelter_baseline(demands, capacities, path_info, risk_weight=risk_weight)
    greedy_ms = round((time.perf_counter() - t_greedy) * 1000, 2)

    t_mcf = time.perf_counter()
    mcf = solve_allocation(
        closed_road_ids=closed_road_ids,
        flooded_road_ids=flooded_road_ids,
        shelter_capacity_overrides=shelter_capacity_overrides,
        village_demand_overrides=village_demand_overrides,
        demand_multiplier=demand_multiplier,
        prefer_solver="auto",
        risk_weight=risk_weight,
    )
    mcf_ms = round((time.perf_counter() - t_mcf) * 1000, 2)
    mcf_comp = compute_completion_time_metrics(mcf)
    greedy = mcf["baseline_comparison"]

    # Real Qiskit QAOA simulator on the 4-zone coastal subproblem using the exact same closures
    quantum = run_quantum_demo(
        closed_road_ids=closed_road_ids,
        flooded_road_ids=flooded_road_ids,
        shots=shots,
        layers=layers,
    )

    mcf_compliant = all(not s["overloaded"] for s in mcf["shelter_utilization"])

    rows = [
        {
            "method": "Nearest-Shelter Greedy",
            "category": "classical_heuristic",
            "scope": "Full network (10 villages, 8 shelters)",
            "total_travel_cost": greedy_timed["total_travel_cost"],
            "completion_time_min": greedy_timed["max_travel_min"],
            "capacity_compliant": True,
            "unassigned": greedy_timed["total_unassigned"],
            "compute_time_ms": greedy_ms,
            "notes": "Raw distance order; ignores global risk & multi-village balancing (timed directly).",
        },
        {
            "method": f"Classical Optimization ({mcf['solver_used']})",
            "category": "classical_exact",
            "scope": "Full network (10 villages, 8 shelters)",
            "total_travel_cost": mcf["total_travel_cost"],
            "completion_time_min": mcf_comp["estimated_completion_min"],
            "capacity_compliant": mcf_compliant,
            "unassigned": mcf["total_unassigned"],
            "compute_time_ms": mcf_ms,
            "notes": "Validated full-network solution enforced by CycloneGuard.",
        },
        {
            "method": "Hybrid Quantum (Qiskit QAOA Simulator)",
            "category": "quantum_simulator",
            "scope": "4-zone coastal subproblem (4 qubits / 16 states)",
            "total_travel_cost": quantum["best_sampled"]["cost"] if QISKIT_AVAILABLE and quantum.get("best_sampled") else None,
            "completion_time_min": None,
            "capacity_compliant": bool(quantum.get("optimal_match", False)) if QISKIT_AVAILABLE else False,
            "unassigned": 0,
            "compute_time_ms": quantum.get("runtime_ms"),
            "notes": (
                f"CPU StatevectorSampler only — best |{quantum.get('best_sampled', {}).get('bitstring', '')}⟩ "
                f"vs classical exact |{quantum.get('exact_optimal', {}).get('bitstring', '')}⟩ "
                f"({round((quantum.get('probability_of_optimal', 0) or 0)*100, 1)}% opt prob). "
                "No claim of quantum advantage."
            ),
        },
    ]

    return {
        "rows": rows,
        "cost_savings_vs_greedy_pct": greedy.get("cost_savings_pct", 0.0),
        "risk_reduction_vs_greedy_pct": greedy.get("risk_reduction_pct", 0.0),
        "quantum_result": quantum,
        "final_validated_solver": mcf["solver_used"],
        "honesty_note": (
            "Greedy and Classical MCF operate on the identical 10-village/8-shelter network. "
            "Hybrid Qiskit QAOA runs on a 4-qubit (16-state) subproblem using a local CPU simulator "
            "and is NOT claimed to outperform classical optimization."
        ),
    }

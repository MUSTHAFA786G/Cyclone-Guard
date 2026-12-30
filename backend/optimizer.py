"""Capacity-constrained evacuation optimization using NetworkX + OR-Tools."""

from __future__ import annotations

import math
import time
from typing import Any

import networkx as nx

try:
    from ortools.graph.python import min_cost_flow as ortools_mcf

    ORTOOLS_AVAILABLE = True
except Exception:
    ortools_mcf = None
    ORTOOLS_AVAILABLE = False

from data import (
    RELIEF_STANDARDS,
    ROADS,
    SHELTERS,
    VILLAGES,
    get_node_coords,
    get_node_names,
)

RISK_PENALTY = {"low": 0.0, "medium": 3.5, "high": 9.0}
FLOOD_TIME_MULTIPLIER = 1.85
FLOOD_RISK_BONUS = 10.0
UNSERVED_COST_PER_PERSON = 10_000


def build_road_graph(
    closed_road_ids: set[str],
    flooded_road_ids: set[str],
    risk_weight: float = 1.0,
) -> nx.Graph:
    """Construct undirected weighted graph from open road segments."""
    g = nx.Graph()
    for node_id, coords in get_node_coords().items():
        g.add_node(node_id, coords=coords)

    for road in ROADS:
        rid = road["id"]
        if rid in closed_road_ids:
            continue
        is_flooded = rid in flooded_road_ids
        eff_time = road["travel_min"] * (FLOOD_TIME_MULTIPLIER if is_flooded else 1.0)
        base_risk = RISK_PENALTY.get(road["risk_level"], 0.0) + (
            FLOOD_RISK_BONUS if is_flooded else 0.0
        )
        weight = eff_time + risk_weight * base_risk
        g.add_edge(
            road["from"],
            road["to"],
            id=rid,
            name=road["name"],
            distance_km=road["distance_km"],
            travel_min=round(eff_time, 1),
            risk_score=round(base_risk, 1),
            weight=weight,
            is_flooded=is_flooded,
            is_bridge=road["is_bridge"],
            coords=road["coords"],
        )
    return g


def extract_polyline(g: nx.Graph, path_nodes: list[str]) -> tuple[list[list[float]], list[str], list[str], bool]:
    """Assemble continuous [lat, lng] polyline and road IDs along shortest path."""
    full_coords: list[list[float]] = []
    road_ids: list[str] = []
    road_names: list[str] = []
    uses_flooded = False
    node_coords = get_node_coords()

    for i in range(len(path_nodes) - 1):
        u, v = path_nodes[i], path_nodes[i + 1]
        edge = g.get_edge_data(u, v)
        road_ids.append(edge["id"])
        road_names.append(edge["name"])
        if edge["is_flooded"]:
            uses_flooded = True

        seg = edge["coords"]
        # Orient segment from u -> v
        u_pt = node_coords[u]
        d_start = (seg[0][0] - u_pt[0]) ** 2 + (seg[0][1] - u_pt[1]) ** 2
        d_end = (seg[-1][0] - u_pt[0]) ** 2 + (seg[-1][1] - u_pt[1]) ** 2
        ordered = seg if d_start <= d_end else list(reversed(seg))

        if full_coords:
            full_coords.extend(ordered[1:])
        else:
            full_coords.extend(ordered)

    return full_coords, road_ids, road_names, uses_flooded


PRIORITY_BONUS = {"critical": 1.45, "high": 1.2, "moderate": 1.0}


def solve_allocation(
    closed_road_ids: list[str] | None = None,
    flooded_road_ids: list[str] | None = None,
    shelter_capacity_overrides: dict[str, int] | None = None,
    village_demand_overrides: dict[str, int] | None = None,
    village_risk_overrides: dict[str, str] | None = None,
    demand_multiplier: float = 1.0,
    prefer_solver: str = "auto",
    risk_weight: float = 1.0,
) -> dict[str, Any]:
    """Compute optimal village-to-shelter evacuation allocation with capacity constraints."""
    t0 = time.perf_counter()
    closed_set = set(closed_road_ids or [])
    flooded_set = set(flooded_road_ids or [])
    cap_overrides = shelter_capacity_overrides or {}
    dem_overrides = village_demand_overrides or {}
    risk_overrides = village_risk_overrides or {}
    names = get_node_names()

    g = build_road_graph(closed_set, flooded_set, risk_weight=risk_weight)

    demands: dict[str, int] = {
        v["id"]: max(0, int(round(dem_overrides.get(v["id"], v["evac_target"]) * demand_multiplier)))
        for v in VILLAGES
    }
    # Priority weight ensures critical & vulnerable settlements are evacuated first when capacity is scarce
    unserved_penalties: dict[str, int] = {
        v["id"]: int(
            round(
                UNSERVED_COST_PER_PERSON
                * PRIORITY_BONUS.get(risk_overrides.get(v["id"], v["vulnerability"]), 1.0)
                * (1.0 + 0.35 * float(v["vulnerable_share"]))
            )
        )
        for v in VILLAGES
    }
    capacities: dict[str, int] = {}
    effective_base_occ: dict[str, int] = {}
    for s in SHELTERS:
        base_cap = max(0, int(cap_overrides.get(s["id"], s["capacity"])))
        base_occ = 0 if base_cap == 0 else min(int(s["current_occupancy"]), base_cap)
        effective_base_occ[s["id"]] = base_occ
        capacities[s["id"]] = max(0, base_cap - base_occ)

    # Precompute all feasible shortest paths (village -> shelter)
    path_info: dict[tuple[str, str], dict[str, Any]] = {}
    for v in VILLAGES:
        vid = v["id"]
        for s in SHELTERS:
            sid = s["id"]
            if capacities[sid] <= 0:
                continue
            try:
                p = nx.dijkstra_path(g, vid, sid, weight="weight")
                dist_km = sum(g[p[i]][p[i + 1]]["distance_km"] for i in range(len(p) - 1))
                t_min = sum(g[p[i]][p[i + 1]]["travel_min"] for i in range(len(p) - 1))
                risk_sc = sum(g[p[i]][p[i + 1]]["risk_score"] for i in range(len(p) - 1))
                cost_w = sum(g[p[i]][p[i + 1]]["weight"] for i in range(len(p) - 1))
                poly, rids, rnames, uses_flooded = extract_polyline(g, p)
                path_info[(vid, sid)] = {
                    "nodes": p,
                    "polyline": poly,
                    "road_ids": rids,
                    "road_names": rnames,
                    "uses_flooded": uses_flooded,
                    "distance_km": round(dist_km, 2),
                    "travel_min": round(t_min, 1),
                    "risk_score": round(risk_sc, 1),
                    "unit_cost": max(1, int(round(cost_w * 10))),
                }
            except nx.NetworkXNoPath:
                continue

    # Choose solver
    use_ortools = ORTOOLS_AVAILABLE and prefer_solver in ("auto", "ortools")
    flows: dict[tuple[str, str], int] = {}
    unserved_by_village: dict[str, int] = {v["id"]: 0 for v in VILLAGES}
    solver_used = "networkx_min_cost_flow"

    if use_ortools:
        solver_used = "ortools_min_cost_flow"
        flows, unserved_by_village = _solve_with_ortools(demands, capacities, path_info, unserved_penalties)
    else:
        flows, unserved_by_village = _solve_with_networkx(demands, capacities, path_info, unserved_penalties)

    # Build assignments output
    assignments: list[dict[str, Any]] = []
    shelter_incoming: dict[str, int] = {s["id"]: 0 for s in SHELTERS}
    shelter_sources: dict[str, list[dict[str, Any]]] = {s["id"]: [] for s in SHELTERS}
    shelter_vulnerable_incoming: dict[str, int] = {s["id"]: 0 for s in SHELTERS}
    village_map = {v["id"]: v for v in VILLAGES}
    shelter_map = {s["id"]: s for s in SHELTERS}

    total_assigned = 0
    weighted_time = 0.0
    max_time = 0.0
    total_person_km = 0.0
    weighted_risk = 0.0
    unique_roads_used: set[str] = set()
    warnings: list[str] = []

    for (vid, sid), count in sorted(flows.items(), key=lambda x: (-x[1], x[0][0])):
        if count <= 0:
            continue
        info = path_info[(vid, sid)]
        v = village_map[vid]
        s = shelter_map[sid]
        total_assigned += count
        shelter_incoming[sid] += count
        shelter_vulnerable_incoming[sid] += int(round(count * v["vulnerable_share"]))
        shelter_sources[sid].append({"village_id": vid, "village_name": v["name"], "count": count})
        weighted_time += count * info["travel_min"]
        max_time = max(max_time, info["travel_min"])
        total_person_km += count * info["distance_km"]
        weighted_risk += count * info["risk_score"]
        unique_roads_used.update(info["road_ids"])

        if info["uses_flooded"]:
            warnings.append(f"{v['name']} → {s['name']} traverses a flooded road segment.")

        assignments.append(
            {
                "id": f"{vid}_to_{sid}",
                "village_id": vid,
                "village_name": v["name"],
                "shelter_id": sid,
                "shelter_name": s["name"],
                "evacuees": count,
                "distance_km": info["distance_km"],
                "travel_min": info["travel_min"],
                "risk_score": info["risk_score"],
                "uses_flooded": info["uses_flooded"],
                "road_ids": info["road_ids"],
                "road_names": info["road_names"],
                "route_nodes": [names.get(n, n) for n in info["nodes"]],
                "polyline": info["polyline"],
                "vulnerability": v["vulnerability"],
            }
        )

    unserved_villages = []
    total_unassigned = 0
    for v in VILLAGES:
        vid = v["id"]
        u = unserved_by_village.get(vid, 0)
        if u > 0:
            total_unassigned += u
            has_any_path = any(key[0] == vid for key in path_info)
            reason = (
                "No open road path to any shelter (isolated by closures)"
                if not has_any_path
                else "Insufficient remaining inland shelter capacity"
            )
            unserved_villages.append(
                {"village_id": vid, "village_name": v["name"], "unassigned": u, "reason": reason}
            )
            warnings.append(f"{v['name']}: {u} evacuees unassigned — {reason}.")

    shelter_utilization = []
    for s in SHELTERS:
        sid = s["id"]
        cap = max(0, int(cap_overrides.get(sid, s["capacity"])))
        base_occ = effective_base_occ[sid]
        incoming = shelter_incoming[sid]
        occupied_total = base_occ + incoming
        pct = round((occupied_total / cap) * 100, 1) if cap > 0 else 0.0
        shelter_utilization.append(
            {
                "shelter_id": sid,
                "shelter_name": s["name"],
                "capacity": cap,
                "baseline_occupancy": base_occ,
                "assigned_incoming": incoming,
                "total_occupancy": occupied_total,
                "available_remaining": max(0, cap - occupied_total),
                "utilization_pct": pct,
                "vulnerable_evacuees": shelter_vulnerable_incoming[sid],
                "sources": shelter_sources[sid],
                "overloaded": occupied_total > cap,
            }
        )

    total_target = sum(demands.values())
    avg_time = round(weighted_time / total_assigned, 1) if total_assigned > 0 else 0.0
    avg_risk = round(weighted_risk / total_assigned, 1) if total_assigned > 0 else 0.0
    total_travel_cost = round(weighted_time + risk_weight * weighted_risk, 1)

    # Real nearest-shelter greedy baseline for honest comparison (same graph & capacities)
    baseline = _solve_nearest_shelter_baseline(demands, capacities, path_info, risk_weight=risk_weight)
    cost_delta_pct = (
        round(((baseline["total_travel_cost"] - total_travel_cost) / baseline["total_travel_cost"]) * 100, 1)
        if baseline["total_travel_cost"] > 0 and baseline["total_assigned"] == total_assigned
        else 0.0
    )
    risk_delta_pct = (
        round(((baseline["avg_risk_score"] - avg_risk) / baseline["avg_risk_score"]) * 100, 1)
        if baseline["avg_risk_score"] > 0
        else 0.0
    )
    baseline["cost_savings_pct"] = cost_delta_pct
    baseline["risk_reduction_pct"] = risk_delta_pct

    compute_ms = round((time.perf_counter() - t0) * 1000, 2)

    return {
        "solver_used": solver_used,
        "ortools_available": ORTOOLS_AVAILABLE,
        "total_evac_target": total_target,
        "total_assigned": total_assigned,
        "total_unassigned": total_unassigned,
        "coverage_pct": round((total_assigned / total_target) * 100, 1) if total_target > 0 else 100.0,
        "avg_travel_min": avg_time,
        "max_travel_min": round(max_time, 1),
        "total_person_km": round(total_person_km, 1),
        "total_travel_cost": total_travel_cost,
        "avg_risk_score": avg_risk,
        "active_routes": len(assignments),
        "unique_roads_used": len(unique_roads_used),
        "closed_road_ids": sorted(closed_set),
        "flooded_road_ids": sorted(flooded_set),
        "assignments": assignments,
        "unserved_villages": unserved_villages,
        "shelter_utilization": shelter_utilization,
        "baseline_comparison": baseline,
        "warnings": list(dict.fromkeys(warnings)),
        "compute_time_ms": compute_ms,
    }


def _solve_nearest_shelter_baseline(
    demands: dict[str, int],
    capacities: dict[str, int],
    path_info: dict[tuple[str, str], dict[str, Any]],
    risk_weight: float = 1.0,
) -> dict[str, Any]:
    """Simple capacity-constrained nearest-shelter baseline (sorted by raw distance)."""
    rem_cap = dict(capacities)
    assigned = 0
    unassigned = 0
    weighted_time = 0.0
    weighted_risk = 0.0
    max_time = 0.0
    total_person_km = 0.0

    # Fixed village order (as listed) picks nearest open shelter by raw km, ignoring risk/global optimality
    for v in VILLAGES:
        vid = v["id"]
        need = demands.get(vid, 0)
        if need <= 0:
            continue
        candidates = [
            (sid, info)
            for (v_key, sid), info in path_info.items()
            if v_key == vid and rem_cap.get(sid, 0) > 0
        ]
        candidates.sort(key=lambda x: x[1]["distance_km"])
        for sid, info in candidates:
            if need <= 0:
                break
            take = min(need, rem_cap[sid])
            if take <= 0:
                continue
            rem_cap[sid] -= take
            need -= take
            assigned += take
            weighted_time += take * info["travel_min"]
            weighted_risk += take * info["risk_score"]
            total_person_km += take * info["distance_km"]
            max_time = max(max_time, info["travel_min"])
        unassigned += need

    total_cost = round(weighted_time + risk_weight * weighted_risk, 1)
    return {
        "method": "nearest_shelter_baseline",
        "total_assigned": assigned,
        "total_unassigned": unassigned,
        "avg_travel_min": round(weighted_time / assigned, 1) if assigned > 0 else 0.0,
        "max_travel_min": round(max_time, 1),
        "total_person_km": round(total_person_km, 1),
        "avg_risk_score": round(weighted_risk / assigned, 1) if assigned > 0 else 0.0,
        "total_travel_cost": total_cost,
        "cost_savings_pct": 0.0,
        "risk_reduction_pct": 0.0,
    }


def _solve_with_ortools(
    demands: dict[str, int],
    capacities: dict[str, int],
    path_info: dict[tuple[str, str], dict[str, Any]],
    unserved_penalties: dict[str, int] | None = None,
) -> tuple[dict[tuple[str, str], int], dict[str, int]]:
    pen = unserved_penalties or {}
    smcf = ortools_mcf.SimpleMinCostFlow()
    node_idx: dict[str, int] = {}

    def idx(name: str) -> int:
        if name not in node_idx:
            node_idx[name] = len(node_idx)
        return node_idx[name]

    sink_unserved = idx("UNSERVED_SINK")
    total_demand = sum(demands.values())

    arc_map: dict[int, tuple[str, str]] = {}
    unserved_arc_map: dict[int, str] = {}

    for v in VILLAGES:
        vid = v["id"]
        d = demands[vid]
        if d <= 0:
            continue
        smcf.set_node_supply(idx(vid), d)
        # Emergency overflow arc so isolated villages don't crash feasibility
        ua = smcf.add_arc_with_capacity_and_unit_cost(
            idx(vid), sink_unserved, d, pen.get(vid, UNSERVED_COST_PER_PERSON)
        )
        unserved_arc_map[ua] = vid

    for (vid, sid), info in path_info.items():
        if demands.get(vid, 0) <= 0 or capacities.get(sid, 0) <= 0:
            continue
        arc = smcf.add_arc_with_capacity_and_unit_cost(
            idx(vid), idx(sid), min(demands[vid], capacities[sid]), info["unit_cost"]
        )
        arc_map[arc] = (vid, sid)

    master_sink = idx("MASTER_SINK")
    for s in SHELTERS:
        sid = s["id"]
        c = capacities.get(sid, 0)
        if c > 0:
            smcf.add_arc_with_capacity_and_unit_cost(idx(sid), master_sink, c, 0)

    # Drain total demand across master_sink + unserved_sink via a final collector
    collector = idx("COLLECTOR")
    smcf.add_arc_with_capacity_and_unit_cost(master_sink, collector, total_demand, 0)
    smcf.add_arc_with_capacity_and_unit_cost(sink_unserved, collector, total_demand, 0)
    smcf.set_node_supply(collector, -total_demand)

    status = smcf.solve()
    if status != smcf.OPTIMAL:
        return _solve_with_networkx(demands, capacities, path_info)

    flows: dict[tuple[str, str], int] = {}
    for arc, pair in arc_map.items():
        f = smcf.flow(arc)
        if f > 0:
            flows[pair] = int(f)

    unserved: dict[str, int] = {v["id"]: 0 for v in VILLAGES}
    for arc, vid in unserved_arc_map.items():
        f = smcf.flow(arc)
        if f > 0:
            unserved[vid] = int(f)

    return flows, unserved


def _solve_with_networkx(
    demands: dict[str, int],
    capacities: dict[str, int],
    path_info: dict[tuple[str, str], dict[str, Any]],
    unserved_penalties: dict[str, int] | None = None,
) -> tuple[dict[tuple[str, str], int], dict[str, int]]:
    pen = unserved_penalties or {}
    fg = nx.DiGraph()
    total_demand = sum(demands.values())
    fg.add_node("COLLECTOR", demand=total_demand)
    fg.add_node("MASTER_SINK", demand=0)
    fg.add_node("UNSERVED_SINK", demand=0)

    for v in VILLAGES:
        vid = v["id"]
        d = demands[vid]
        if d <= 0:
            continue
        fg.add_node(vid, demand=-d)
        fg.add_edge(vid, "UNSERVED_SINK", capacity=d, weight=pen.get(vid, UNSERVED_COST_PER_PERSON))

    for s in SHELTERS:
        sid = s["id"]
        c = capacities.get(sid, 0)
        if c > 0:
            fg.add_node(sid, demand=0)
            fg.add_edge(sid, "MASTER_SINK", capacity=c, weight=0)

    for (vid, sid), info in path_info.items():
        if demands.get(vid, 0) > 0 and capacities.get(sid, 0) > 0:
            fg.add_edge(
                vid,
                sid,
                capacity=min(demands[vid], capacities[sid]),
                weight=info["unit_cost"],
            )

    fg.add_edge("MASTER_SINK", "COLLECTOR", capacity=total_demand, weight=0)
    fg.add_edge("UNSERVED_SINK", "COLLECTOR", capacity=total_demand, weight=0)

    flow_dict = nx.min_cost_flow(fg)
    flows: dict[tuple[str, str], int] = {}
    for (vid, sid) in path_info:
        f = flow_dict.get(vid, {}).get(sid, 0)
        if f > 0:
            flows[(vid, sid)] = int(f)

    unserved: dict[str, int] = {v["id"]: 0 for v in VILLAGES}
    for v in VILLAGES:
        vid = v["id"]
        unserved[vid] = int(flow_dict.get(vid, {}).get("UNSERVED_SINK", 0))

    return flows, unserved


def calculate_relief_supplies(
    plan: dict[str, Any],
    duration_days: int = 3,
    buffer_pct: float = 15.0,
) -> dict[str, Any]:
    """Compute Sphere-aligned humanitarian relief supply totals and per-shelter breakdown."""
    mult = 1.0 + (buffer_pct / 100.0)
    total_evacuees = int(plan["total_assigned"])
    shelter_rows: list[dict[str, Any]] = []
    totals = {k: 0 for k in RELIEF_STANDARDS}

    for su in plan["shelter_utilization"]:
        incoming = su["assigned_incoming"]
        people = su["total_occupancy"] if incoming > 0 else 0
        vuln = su["vulnerable_evacuees"]
        if people <= 0:
            continue

        row = {
            "shelter_id": su["shelter_id"],
            "shelter_name": su["shelter_name"],
            "evacuees": people,
            "incoming": incoming,
            "vulnerable": vuln,
            "water_liters": int(math.ceil(people * 3.0 * duration_days * mult)),
            "food_meals": int(math.ceil(people * 2.0 * duration_days * mult)),
            "medical_kits": int(math.ceil(people * 0.15 * mult)),
            "hygiene_kits": int(math.ceil(people * 0.25 * mult)),
            "blankets": int(math.ceil(people * 1.0 * mult)),
            "tarpaulins": int(math.ceil(people * 0.5 * mult)),
            "vulnerable_care_kits": int(math.ceil(vuln * 1.0 * mult)),
            "generator_fuel_l": int(math.ceil(45.0 * duration_days * mult)),
        }
        shelter_rows.append(row)
        for k in totals:
            totals[k] += row[k]

    summary_items = [
        {
            "key": key,
            "label": meta["label"],
            "unit": meta["unit"],
            "quantity": totals[key],
        }
        for key, meta in RELIEF_STANDARDS.items()
    ]

    return {
        "duration_days": duration_days,
        "buffer_pct": buffer_pct,
        "active_shelters": len(shelter_rows),
        "total_people_served": sum(r["evacuees"] for r in shelter_rows),
        "assigned_from_villages": total_evacuees,
        "estimated_cost_inr": int(
            totals["water_liters"] * 8
            + totals["food_meals"] * 55
            + totals["medical_kits"] * 180
            + totals["hygiene_kits"] * 220
            + totals["blankets"] * 320
            + totals["tarpaulins"] * 260
            + totals["vulnerable_care_kits"] * 450
            + totals["generator_fuel_l"] * 96
        ),
        "totals": totals,
        "summary_items": summary_items,
        "per_shelter": shelter_rows,
        "methodology_note": "Based on simplified Sphere humanitarian baseline standards (3 L drinking water/person/day, 2 meals/day) plus contingency buffer.",
    }

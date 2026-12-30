"""Automatic structured alert engine driven strictly by calculated system state."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


def generate_system_alerts(
    cyclone: dict[str, Any],
    villages: list[dict[str, Any]],
    shelters: list[dict[str, Any]],
    relief: dict[str, Any],
    closed_road_ids: list[str] | None = None,
    previous_exposed_districts: int | None = None,
) -> list[dict[str, Any]]:
    """Produce structured, non-hardcoded alerts with origin ('official_imd' vs 'system_generated')."""
    now_iso = datetime.now(timezone.utc).isoformat()
    alerts: list[dict[str, Any]] = []
    closed_roads = closed_road_ids or []

    # 1. Districts entering VERY HIGH / HIGH risk
    vh_dists = [d for d in cyclone.get("districts", []) if d["risk_level"] == "VERY HIGH"]
    hi_dists = [d for d in cyclone.get("districts", []) if d["risk_level"] == "HIGH"]

    for d in vh_dists[:6]:
        alerts.append({
            "id": f"alt-vh-{d['id']}",
            "category": "district_risk",
            "location": f"{d['district']}, {d['state']}",
            "severity": "critical",
            "timestamp": now_iso,
            "reason": f"Calculated exposure {d['exposure_score']}/100 (wind {d['estimated_wind_kmh']} km/h, rain {d['estimated_rainfall_mm']} mm, {d['distance_to_track_km']} km from track).",
            "recommended_action": "Initiate pre-landfall evacuation review & verify shelter readiness.",
            "origin": "official_imd" if d.get("is_official_warning") else "system_generated",
        })

    if hi_dists:
        alerts.append({
            "id": "alt-high-summary",
            "category": "district_risk",
            "location": f"{len(hi_dists)} district(s)",
            "severity": "warning",
            "timestamp": now_iso,
            "reason": "Districts entered HIGH calculated exposure band based on trajectory, wind & rainfall.",
            "recommended_action": "Stage buses, relief stock & emergency communications.",
            "origin": "system_generated",
        })

    # 2. Significant forecast exposure shift
    cur_exposed = int(cyclone.get("risk_summary", {}).get("very_high_districts", 0)) + int(
        cyclone.get("risk_summary", {}).get("high_districts", 0)
    )
    if previous_exposed_districts is not None and abs(cur_exposed - previous_exposed_districts) >= 3:
        alerts.append({
            "id": "alt-forecast-shift",
            "category": "forecast_change",
            "location": cyclone.get("cyclone_name", "Active Cyclone"),
            "severity": "warning",
            "timestamp": now_iso,
            "reason": f"High/Very High exposed districts shifted from {previous_exposed_districts} to {cur_exposed}.",
            "recommended_action": "Review updated evacuation plan and district assignments.",
            "origin": "system_generated",
        })

    # 3. Shelter capacity reached or unavailable
    offline = [s for s in shelters if s.get("capacity", 0) == 0]
    full_sh = [s for s in shelters if s.get("capacity", 0) > 0 and s.get("utilization_pct", 0) >= 95.0]
    for s in offline[:3]:
        alerts.append({
            "id": f"alt-sh-off-{s['id']}",
            "category": "shelter_unavailable",
            "location": f"{s['name']} ({s['district']}, {s['state']})",
            "severity": "critical",
            "timestamp": now_iso,
            "reason": "Shelter marked unavailable (0 operational capacity).",
            "recommended_action": "Redirect incoming evacuees to alternate inland shelters.",
            "origin": "system_generated",
        })
    if full_sh:
        alerts.append({
            "id": "alt-sh-full",
            "category": "shelter_capacity",
            "location": f"{len(full_sh)} shelter(s)",
            "severity": "warning",
            "timestamp": now_iso,
            "reason": f"Reached ≥95% projected occupancy (e.g., {full_sh[0]['name']} at {full_sh[0]['utilization_pct']}%).",
            "recommended_action": "Activate standby shelters to prevent overcrowding.",
            "origin": "system_generated",
        })

    # 4. Unassigned evacuees
    shortage_sh = [s for s in shelters if s.get("capacity_shortage", 0) > 0]
    tot_unassigned = sum(s["capacity_shortage"] for s in shortage_sh)
    if tot_unassigned > 0:
        alerts.append({
            "id": "alt-unassigned",
            "category": "unassigned_evacuees",
            "location": f"{len(shortage_sh)} affected district(s)",
            "severity": "critical",
            "timestamp": now_iso,
            "reason": f"{tot_unassigned:,} estimated evacuees awaiting shelter accommodation.",
            "recommended_action": "Open emergency school/hall shelters or transfer to neighboring districts.",
            "origin": "system_generated",
        })

    # 5. Blocked roads
    for rid in closed_roads[:3]:
        alerts.append({
            "id": f"alt-road-{rid}",
            "category": "road_blocked",
            "location": rid,
            "severity": "warning",
            "timestamp": now_iso,
            "reason": "Road segment marked closed/blocked; excluded from all optimization routes.",
            "recommended_action": "Maintain barricade and direct convoys along recalculated inland detour.",
            "origin": "system_generated",
        })

    # 6. Food / Water / Medical stock shortages
    t = relief.get("totals", {})
    if t.get("food_shortage", 0) > 0:
        alerts.append({
            "id": "alt-food-short",
            "category": "relief_shortage",
            "location": "Active Shelters",
            "severity": "warning",
            "timestamp": now_iso,
            "reason": f"Food deficit of {t['food_shortage']:,} meal portions ({relief['assumptions']['duration_days']}-day plan).",
            "recommended_action": "Issue replenishment request (stock NOT auto-increased).",
            "origin": "system_generated",
        })
    if t.get("water_shortage", 0) > 0:
        alerts.append({
            "id": "alt-water-short",
            "category": "relief_shortage",
            "location": "Active Shelters",
            "severity": "warning",
            "timestamp": now_iso,
            "reason": f"Drinking water deficit of {t['water_shortage']:,} L ({relief['assumptions']['duration_days']}-day plan).",
            "recommended_action": "Dispatch water tankers from nearest depot upon approval.",
            "origin": "system_generated",
        })
    if t.get("medical_shortage", 0) > 0:
        alerts.append({
            "id": "alt-med-short",
            "category": "relief_shortage",
            "location": "Active Shelters",
            "severity": "warning",
            "timestamp": now_iso,
            "reason": f"Medical kit deficit of {t['medical_shortage']:,} kits.",
            "recommended_action": "Pre-position ORS & basic medical kits at high-priority hubs.",
            "origin": "system_generated",
        })

    if not alerts:
        alerts.append({
            "id": "alt-nominal",
            "category": "status",
            "location": "All 10 monitored states",
            "severity": "info",
            "timestamp": now_iso,
            "reason": "No districts in HIGH/VERY HIGH risk and no active shortages.",
            "recommended_action": "Continue automated monitoring.",
            "origin": "system_generated",
        })

    return alerts

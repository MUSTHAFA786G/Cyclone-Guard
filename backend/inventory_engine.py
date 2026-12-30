"""Automatic relief & inventory calculation engine.

Enforces exact accounting formulas:
  - Daily food required  = assigned_population * meals_per_person_day
  - Total food required  = daily_food * duration_days
  - Daily water required = assigned_population * liters_per_person_day
  - Total water required = daily_water * duration_days
  - Projected stock      = available_stock - reserved_stock - expected_consumption
  - Shortage             = max(0, required_qty - allocatable_stock)
  - Surplus              = max(0, allocatable_stock - required_qty)

Never fabricates confirmed stock updates: replenishment recommendations stay
strictly separate from inventory balances. Missing stock records report UNKNOWN.
"""

from __future__ import annotations

import math
from typing import Any


def compute_bed_status(
    total_beds: int,
    occupied_beds: int,
    operational_status: str = "operational",
    verified: bool = True,
) -> dict[str, Any]:
    """Single source of truth for shelter bed availability and status color.

    Strict invariants:
      - occupied_beds is clamped to [0, total_beds] (never exceeds capacity).
      - available_beds = max(0, total_beds - occupied_beds) (never negative).
      - Closed / unavailable / unverified / zero-capacity shelters -> GREY.
      - available_beds == 0 (full) -> RED (NEVER GREEN).
      - occupancy_pct >= 75 -> YELLOW (nearing capacity).
      - Otherwise (available_beds > 0 and operational) -> GREEN.
    """
    norm_status = (operational_status or "operational").strip().lower()
    cap = max(0, int(total_beds))
    occ = max(0, min(cap, int(occupied_beds)))
    avail = max(0, cap - occ)
    pct = round((occ / cap) * 100.0, 1) if cap > 0 else 0.0

    is_closed = (not verified) or cap == 0 or norm_status in (
        "closed",
        "unavailable",
        "offline",
        "unverified",
        "damaged",
    )
    if is_closed:
        return {
            "total_beds": cap,
            "occupied_beds": occ,
            "available_beds": 0,
            "occupancy_pct": 0.0 if cap == 0 else pct,
            "bed_status": "UNAVAILABLE",
            "bed_status_color": "GREY",
            "bed_status_hex": "#64748b",
            "bed_status_label": "Closed / Unverified",
        }
    if avail == 0:
        return {
            "total_beds": cap,
            "occupied_beds": occ,
            "available_beds": 0,
            "occupancy_pct": 100.0,
            "bed_status": "FULL",
            "bed_status_color": "RED",
            "bed_status_hex": "#ef4444",
            "bed_status_label": "Full (0 Beds Available)",
        }
    if pct >= 75.0:
        return {
            "total_beds": cap,
            "occupied_beds": occ,
            "available_beds": avail,
            "occupancy_pct": pct,
            "bed_status": "NEARING_CAPACITY",
            "bed_status_color": "YELLOW",
            "bed_status_hex": "#f59e0b",
            "bed_status_label": "Nearing Capacity",
        }
    return {
        "total_beds": cap,
        "occupied_beds": occ,
        "available_beds": avail,
        "occupancy_pct": pct,
        "bed_status": "AVAILABLE",
        "bed_status_color": "GREEN",
        "bed_status_hex": "#10b981",
        "bed_status_label": "Beds Available",
    }


def calculate_shelter_inventory_balance(
    shelters: list[dict[str, Any]],
    duration_days: int = 3,
    meals_per_person_day: float = 3.0,
    liters_per_person_day: float = 3.0,
    med_kits_per_person: float = 0.15,
    blankets_per_person: float = 1.0,
    essentials_per_person: float = 0.5,
    verified_stock_map: dict[tuple[str, str], dict[str, int]] | None = None,
) -> dict[str, Any]:
    """Calculate per-shelter daily/total relief demand, projected stock, shortages & surpluses."""
    stock_lookup = verified_stock_map or {}
    rows: list[dict[str, Any]] = []
    recommendations: list[dict[str, Any]] = []

    totals = {
        "estimated_evacuees": 0,
        "daily_food_required": 0,
        "food_required": 0,
        "food_available": 0,
        "food_reserved": 0,
        "food_projected_stock": 0,
        "food_shortage": 0,
        "food_surplus": 0,
        "daily_water_required": 0,
        "water_required": 0,
        "water_available": 0,
        "water_reserved": 0,
        "water_projected_stock": 0,
        "water_shortage": 0,
        "water_surplus": 0,
        "medical_required": 0,
        "medical_available": 0,
        "medical_shortage": 0,
        "medical_surplus": 0,
        "blankets_required": 0,
        "essentials_required": 0,
        "unknown_inventory_shelters": 0,
    }

    for sh in shelters:
        assigned = int(sh.get("assigned_occupancy", 0))
        if assigned <= 0:
            continue

        daily_food = int(math.ceil(assigned * meals_per_person_day))
        total_food = daily_food * duration_days
        daily_water = int(math.ceil(assigned * liters_per_person_day))
        total_water = daily_water * duration_days
        med_req = int(math.ceil(assigned * med_kits_per_person))
        blankets_req = int(math.ceil(assigned * blankets_per_person))
        essentials_req = int(math.ceil(assigned * essentials_per_person))

        sid = str(sh["id"])
        # Only report stock when explicitly supplied in verified_stock_map; else UNKNOWN
        has_food = (sid, "food_meals") in stock_lookup
        has_water = (sid, "water_liters") in stock_lookup
        has_med = (sid, "medical_kits") in stock_lookup

        def _eval(key: str, required: int, present: bool) -> dict[str, Any]:
            if not present:
                return {
                    "status": "UNKNOWN",
                    "available": None,
                    "reserved": 0,
                    "distributed": 0,
                    "allocatable": 0,
                    "projected_stock": None,
                    "shortage": required,
                    "surplus": 0,
                }
            rec = stock_lookup[(sid, key)]
            avail = max(0, int(rec.get("available", 0)))
            reserved = max(0, int(rec.get("reserved", 0)))
            distributed = max(0, int(rec.get("distributed", 0)))
            allocatable = max(0, avail - reserved - distributed)
            projected = allocatable - required
            return {
                "status": rec.get("source_category", "SYNTHETIC"),
                "available": avail,
                "reserved": reserved,
                "distributed": distributed,
                "allocatable": allocatable,
                "projected_stock": projected,
                "shortage": max(0, required - allocatable),
                "surplus": max(0, allocatable - required),
            }

        f_bal = _eval("food_meals", total_food, has_food)
        w_bal = _eval("water_liters", total_water, has_water)
        m_bal = _eval("medical_kits", med_req, has_med)

        if not (has_food and has_water and has_med):
            totals["unknown_inventory_shelters"] += 1

        if f_bal["shortage"] > 0:
            recommendations.append({
                "shelter_id": sid,
                "shelter_name": sh["name"],
                "item": "food_meals",
                "quantity_needed": f_bal["shortage"],
                "unit": "meals",
                "reason": "Inventory unknown — verify stock" if f_bal["status"] == "UNKNOWN" else "Projected food shortfall",
            })
        if w_bal["shortage"] > 0:
            recommendations.append({
                "shelter_id": sid,
                "shelter_name": sh["name"],
                "item": "water_liters",
                "quantity_needed": w_bal["shortage"],
                "unit": "L",
                "reason": "Inventory unknown — verify stock" if w_bal["status"] == "UNKNOWN" else "Projected water shortfall",
            })

        rows.append({
            "shelter_id": sid,
            "shelter_name": sh["name"],
            "state": sh["state"],
            "district": sh["district"],
            "assigned_evacuees": assigned,
            "daily_food_required": daily_food,
            "food_required": total_food,
            "food_available": f_bal["available"],
            "food_reserved": f_bal["reserved"],
            "food_projected_stock": f_bal["projected_stock"],
            "food_shortage": f_bal["shortage"],
            "food_surplus": f_bal["surplus"],
            "food_status": f_bal["status"],
            "daily_water_required": daily_water,
            "water_required": total_water,
            "water_available": w_bal["available"],
            "water_reserved": w_bal["reserved"],
            "water_projected_stock": w_bal["projected_stock"],
            "water_shortage": w_bal["shortage"],
            "water_surplus": w_bal["surplus"],
            "water_status": w_bal["status"],
            "medical_required": med_req,
            "medical_available": m_bal["available"],
            "medical_shortage": m_bal["shortage"],
            "medical_surplus": m_bal["surplus"],
            "medical_status": m_bal["status"],
            "blankets_required": blankets_req,
            "essentials_required": essentials_req,
            "inventory_source": "UNKNOWN" if not (has_food or has_water or has_med) else "SYNTHETIC",
        })

        totals["estimated_evacuees"] += assigned
        totals["daily_food_required"] += daily_food
        totals["food_required"] += total_food
        totals["food_available"] += f_bal["available"] or 0
        totals["food_reserved"] += f_bal["reserved"]
        totals["food_projected_stock"] += (f_bal["projected_stock"] or 0)
        totals["food_shortage"] += f_bal["shortage"]
        totals["food_surplus"] += f_bal["surplus"]

        totals["daily_water_required"] += daily_water
        totals["water_required"] += total_water
        totals["water_available"] += w_bal["available"] or 0
        totals["water_reserved"] += w_bal["reserved"]
        totals["water_projected_stock"] += (w_bal["projected_stock"] or 0)
        totals["water_shortage"] += w_bal["shortage"]
        totals["water_surplus"] += w_bal["surplus"]

        totals["medical_required"] += med_req
        totals["medical_available"] += m_bal["available"] or 0
        totals["medical_shortage"] += m_bal["shortage"]
        totals["medical_surplus"] += m_bal["surplus"]
        totals["blankets_required"] += blankets_req
        totals["essentials_required"] += essentials_req

    return {
        "assumptions": {
            "duration_days": duration_days,
            "meals_per_person_day": meals_per_person_day,
            "liters_per_person_day": liters_per_person_day,
            "med_kits_per_person": med_kits_per_person,
            "blankets_per_person": blankets_per_person,
            "essentials_per_person": essentials_per_person,
            "note": "Illustrative planning ratios — NOT official NDMA/Sphere standards.",
        },
        "formulas": {
            "food": f"assigned_population × {meals_per_person_day} meals/day × {duration_days} days",
            "water": f"assigned_population × {liters_per_person_day} L/day × {duration_days} days",
            "medical": f"ceil(assigned_population × {med_kits_per_person} kits/person)",
            "projected_stock": "available_stock - reserved_stock - distributed_stock - required_consumption",
        },
        "totals": totals,
        "inventory_source": "UNKNOWN" if totals["unknown_inventory_shelters"] == len(rows) and rows else "MIXED_OR_SYNTHETIC",
        "replenishment_recommendations": recommendations[:12],
        "per_shelter": sorted(rows, key=lambda r: -(r["food_shortage"] + r["water_shortage"])),
    }

"""Warning normalization service — separates official IMD warnings from model exposure.

CRITICAL INTEGRITY RULE:
  Never claim a state or district is under an *official* IMD warning unless the
  warning originated directly from authenticated IMD API responses.
  Demonstration/scenario advisories are explicitly tagged source='demo_simulation'.
"""

from __future__ import annotations

from typing import Any

OFFICIAL_COLOR_RANK = {
    "GREEN": 0,
    "YELLOW": 1,
    "ORANGE": 2,
    "RED": 3,
}

RANK_TO_LEVEL = {
    0: "LOW",
    1: "MODERATE",
    2: "HIGH",
    3: "VERY HIGH",
}


def normalize_imd_district_warnings(raw_payload: Any) -> dict[str, dict[str, Any]]:
    """Parse official IMD /api/v1/districtwarning payload into lookup by lower(district)."""
    if not raw_payload:
        return {}
    rows = raw_payload if isinstance(raw_payload, list) else raw_payload.get("data", raw_payload.get("warnings", []))
    if not isinstance(rows, list):
        return {}

    out: dict[str, dict[str, Any]] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        dist = str(row.get("District", row.get("district", ""))).strip()
        state = str(row.get("State", row.get("state", ""))).strip()
        if not dist:
            continue
        color_raw = str(row.get("color", row.get("Color", row.get("warning_color", "GREEN")))).upper().strip()
        if color_raw not in OFFICIAL_COLOR_RANK:
            color_raw = "GREEN"
        rank = OFFICIAL_COLOR_RANK[color_raw]
        out[dist.lower()] = {
            "district": dist,
            "state": state,
            "source": "imd_official",
            "is_official": True,
            "warning_color": color_raw,
            "warning_level": RANK_TO_LEVEL[rank],
            "warning_rank": rank,
            "headline": str(row.get("warning", row.get("Warning", row.get("day1_warning", "")))).strip(),
            "valid_till": str(row.get("valid_till", row.get("date", ""))).strip(),
        }
    return out


def build_demo_bulletins(
    cyclone_name: str,
    scenario_mode: str,
    high_risk_states: list[dict[str, Any]],
    current_point: dict[str, Any],
    landfall_info: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    """Generate clearly labelled demonstration advisories (NOT official IMD bulletins)."""
    bulletins: list[dict[str, Any]] = [
        {
            "id": "demo-cyclone-main",
            "source": "demo_simulation",
            "is_official": False,
            "severity": "critical" if current_point.get("wind_kmh", 0) >= 118 else "warning",
            "title": f"[DEMO] {cyclone_name} — {current_point.get('category', 'Cyclonic System')}",
            "detail": (
                f"Simulated/historical replay ({scenario_mode}) at "
                f"{current_point['lat']:.2f}°N, {current_point['lng']:.2f}°E · "
                f"Max sustained winds ~{int(current_point.get('wind_kmh', 0))} km/h."
            ),
            "timestamp": current_point.get("timestamp", ""),
        }
    ]
    if landfall_info:
        bulletins.append({
            "id": "demo-landfall",
            "source": "demo_simulation",
            "is_official": False,
            "severity": "warning",
            "title": f"[DEMO] Projected landfall zone: {landfall_info['region']}",
            "detail": (
                f"Forecast estimate ~{landfall_info['eta_label']} near "
                f"{landfall_info['lat']:.2f}°N, {landfall_info['lng']:.2f}°E "
                f"(synthetic/replay scenario — not an official IMD warning)."
            ),
            "timestamp": landfall_info.get("timestamp", ""),
        })

    for st in high_risk_states[:3]:
        bulletins.append({
            "id": f"demo-state-{st['state'].lower().replace(' ', '-')}",
            "source": "demo_simulation",
            "is_official": False,
            "severity": "critical" if st["risk_level"] == "VERY HIGH" else "warning",
            "title": f"[DEMO Exposure] {st['state']}: {st['risk_level']} calculated exposure",
            "detail": (
                f"{st['high_or_very_high_districts']} district(s) scored HIGH/VERY HIGH "
                f"based on track proximity, forecast wind & rainfall (model score, not official warning)."
            ),
            "timestamp": current_point.get("timestamp", ""),
        })
    return bulletins

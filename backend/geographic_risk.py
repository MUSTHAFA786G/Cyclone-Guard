"""Geographic district-first risk engine aggregating exposure up to state level.

Scores each district using:
  1. Great-circle distance to the active cyclone / forecast track
  2. Inclusion inside the forecast cone of uncertainty polygon
  3. Estimated local wind speed at that distance (decay model from storm eye)
  4. Forecast 24h rainfall exposure
  5. Coastal district exposure flag (storm surge & wind fetch)
  6. Official IMD district warning (when authenticated IMD data is available)

STRICT INTEGRITY:
  - Always separates `official_warning_level` (None unless IMD live API replied)
    from `calculated_risk_level` (LOW / MODERATE / HIGH / VERY HIGH).
  - Never labels a model score as an official warning.
"""

from __future__ import annotations

import math
from typing import Any

from state_district_service import TARGET_STATES, get_district_catalog
from trajectory_service import haversine_km, min_distance_to_track_km, point_in_polygon

RISK_COLORS = {
    "LOW": "#22c55e",
    "MODERATE": "#eab308",
    "HIGH": "#f97316",
    "VERY HIGH": "#ef4444",
}

RISK_RANK = {
    "LOW": 0,
    "MODERATE": 1,
    "HIGH": 2,
    "VERY HIGH": 3,
}

RANK_TO_RISK = {v: k for k, v in RISK_RANK.items()}


def _score_to_level(score: float) -> str:
    if score >= 70.0:
        return "VERY HIGH"
    if score >= 45.0:
        return "HIGH"
    if score >= 22.0:
        return "MODERATE"
    return "LOW"


def _wind_exposure_level(wind_kmh: float) -> str:
    if wind_kmh >= 118.0:
        return "VERY HIGH"
    if wind_kmh >= 85.0:
        return "HIGH"
    if wind_kmh >= 55.0:
        return "MODERATE"
    return "LOW"


def _rainfall_exposure_level(rain_mm: float) -> str:
    if rain_mm >= 180.0:
        return "VERY HIGH"
    if rain_mm >= 115.0:
        return "HIGH"
    if rain_mm >= 60.0:
        return "MODERATE"
    return "LOW"


def _flood_exposure_level(rain_mm: float, is_coastal: bool, eff_dist: float) -> str:
    """Qualitative coastal-surge + heavy-rain exposure (NOT a flood probability claim)."""
    if rain_mm >= 165.0 and is_coastal and eff_dist <= 180.0:
        return "VERY HIGH"
    if rain_mm >= 120.0 or (is_coastal and eff_dist <= 140.0):
        return "HIGH"
    if rain_mm >= 65.0 or (is_coastal and eff_dist <= 260.0):
        return "MODERATE"
    return "LOW"


def _local_wind_estimate(storm_wind_kmh: float, dist_km: float) -> float:
    """Smooth parametric radial decay (peak near eyewall ~35km, decays outward)."""
    if storm_wind_kmh <= 0:
        return 0.0
    if dist_km <= 35.0:
        return round(storm_wind_kmh, 1)
    # Holland-inspired gentle exponential decay across synoptic outer band
    decay = math.exp(-((dist_km - 35.0) / 220.0) ** 1.15)
    return round(max(12.0, storm_wind_kmh * decay), 1)


def _local_rain_estimate(peak_rain_mm: float, dist_km: float, is_coastal: bool) -> float:
    if peak_rain_mm <= 0:
        return 0.0
    decay = math.exp(-(dist_km / 290.0) ** 1.25)
    coastal_boost = 1.15 if is_coastal else 0.9
    return round(max(0.0, peak_rain_mm * decay * coastal_boost), 1)


def assess_district_and_state_risk(
    track_for_risk: list[dict[str, Any]],
    active_point: dict[str, Any],
    cone_polygon: list[list[float]],
    official_warnings: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Compute district exposure scores & aggregate cleanly to the 10 states."""
    official_map = official_warnings or {}
    districts = get_district_catalog()

    storm_wind = float(active_point.get("wind_kmh", 0.0) or 0.0)
    # Peak wind across the forecast track (drives trajectory exposure)
    peak_track_wind = max(
        [storm_wind] + [float(pt.get("wind_kmh", 0.0) or 0.0) for pt in track_for_risk]
    )
    peak_track_rain = max(
        [float(active_point.get("rainfall_mm_24h", 0.0) or 0.0)]
        + [float(pt.get("rainfall_mm_24h", 0.0) or 0.0) for pt in track_for_risk]
    )

    district_results: list[dict[str, Any]] = []
    by_state_lists: dict[str, list[dict[str, Any]]] = {s: [] for s in TARGET_STATES}

    for d in districts:
        lat, lng = float(d["lat"]), float(d["lng"])
        is_coastal = bool(d.get("is_coastal", False))

        dist_to_active = haversine_km(lat, lng, active_point["lat"], active_point["lng"])
        dist_to_track = min_distance_to_track_km(lat, lng, track_for_risk)
        in_cone = point_in_polygon(lat, lng, cone_polygon) if len(cone_polygon) >= 3 else False

        # Blend current proximity + forecast track proximity
        eff_dist = min(dist_to_active, dist_to_track * 1.05)

        est_wind = _local_wind_estimate(
            peak_track_wind if dist_to_track <= dist_to_active else storm_wind,
            eff_dist,
        )
        est_rain = _local_rain_estimate(peak_track_rain, eff_dist, is_coastal)

        # Component scoring (0..100 total)
        # Distance component (0..42 pts)
        if eff_dist <= 80:
            dist_score = 42.0
        elif eff_dist <= 180:
            dist_score = 42.0 - (eff_dist - 80.0) * 0.16  # 42 -> 26
        elif eff_dist <= 350:
            dist_score = 26.0 - (eff_dist - 180.0) * 0.10  # 26 -> 9
        elif eff_dist <= 550:
            dist_score = max(0.0, 9.0 - (eff_dist - 350.0) * 0.045)
        else:
            dist_score = 0.0

        # Wind component (0..24 pts)
        wind_score = min(24.0, max(0.0, (est_wind - 30.0) * 0.24))
        # Rainfall component (0..14 pts)
        rain_score = min(14.0, max(0.0, est_rain * 0.06))
        # Uncertainty cone bonus (0..12 pts)
        cone_score = 12.0 if in_cone else 0.0
        # Coastal storm-surge exposure bonus (0..10 pts, only if reasonably close to storm)
        coastal_score = (10.0 if eff_dist <= 260 else 5.0 if eff_dist <= 450 else 0.0) if is_coastal else 0.0

        # Official IMD warning integration (if actually provided)
        off = official_map.get(d["district"].strip().lower())
        official_level = off["warning_level"] if off else None
        official_color = off["warning_color"] if off else None
        official_headline = off["headline"] if off else None

        calculated_score = round(min(100.0, dist_score + wind_score + rain_score + cone_score + coastal_score), 1)
        calculated_level = _score_to_level(calculated_score)

        # Effective displayed risk uses official warning floor ONLY when official data exists
        if off and off["warning_rank"] > RISK_RANK[calculated_level]:
            effective_level = official_level
        else:
            effective_level = calculated_level

        rec = {
            "id": d["id"],
            "district": d["district"],
            "state": d["state"],
            "dt_code": d.get("dt_code", ""),
            "lat": lat,
            "lng": lng,
            "is_coastal": is_coastal,
            "distance_to_eye_km": round(dist_to_active, 1),
            "distance_to_track_km": round(dist_to_track, 1),
            "in_uncertainty_cone": in_cone,
            "estimated_wind_kmh": est_wind,
            "estimated_rainfall_mm": est_rain,
            "wind_exposure": _wind_exposure_level(est_wind),
            "rainfall_exposure": _rainfall_exposure_level(est_rain),
            "flood_exposure": _flood_exposure_level(est_rain, is_coastal, eff_dist),
            "overall_exposure": effective_level,
            "exposure_score": calculated_score,
            "calculated_risk_level": calculated_level,
            "official_warning_level": official_level,
            "official_warning_color": official_color,
            "official_warning_headline": official_headline,
            "is_official_warning": bool(off),
            "risk_level": effective_level,
            "risk_color": RISK_COLORS[effective_level],
        }
        district_results.append(rec)
        if d["state"] in by_state_lists:
            by_state_lists[d["state"]].append(rec)

    # Aggregate district-first results cleanly to state level
    state_summaries: list[dict[str, Any]] = []
    for state_name in TARGET_STATES:
        ds = by_state_lists.get(state_name, [])
        if not ds:
            continue
        sorted_ds = sorted(ds, key=lambda x: x["exposure_score"], reverse=True)
        top_score = sorted_ds[0]["exposure_score"]
        avg_top3 = round(sum(x["exposure_score"] for x in sorted_ds[:3]) / min(3, len(sorted_ds)), 1)
        counts = {lvl: sum(1 for x in ds if x["risk_level"] == lvl) for lvl in RISK_COLORS}

        # State risk level is driven by the highest significant district risk
        if counts["VERY HIGH"] >= 1:
            state_level = "VERY HIGH"
        elif counts["HIGH"] >= 1:
            state_level = "HIGH"
        elif counts["MODERATE"] >= 1:
            state_level = "MODERATE"
        else:
            state_level = "LOW"

        # Separate official state warning status (ONLY true if IMD API returned one)
        official_ds = [x for x in ds if x["is_official_warning"]]
        official_state_level = (
            RANK_TO_RISK[max(RISK_RANK[x["official_warning_level"]] for x in official_ds)]
            if official_ds
            else None
        )

        state_summaries.append({
            "state": state_name,
            "is_coastal_state": any(x["is_coastal"] for x in ds),
            "district_count": len(ds),
            "exposure_score": avg_top3,
            "max_district_score": top_score,
            "risk_level": state_level,
            "risk_color": RISK_COLORS[state_level],
            "official_warning_level": official_state_level,
            "is_official_warning": bool(official_ds),
            "high_or_very_high_districts": counts["HIGH"] + counts["VERY HIGH"],
            "risk_breakdown": counts,
            "nearest_track_km": round(min(x["distance_to_track_km"] for x in ds), 1),
            "max_estimated_wind_kmh": round(max(x["estimated_wind_kmh"] for x in ds), 1),
            "max_estimated_rainfall_mm": round(max(x["estimated_rainfall_mm"] for x in ds), 1),
            "top_districts": [
                {
                    "district": x["district"],
                    "risk_level": x["risk_level"],
                    "exposure_score": x["exposure_score"],
                    "distance_to_track_km": x["distance_to_track_km"],
                }
                for x in sorted_ds[:4]
            ],
        })

    state_summaries.sort(key=lambda s: (-RISK_RANK[s["risk_level"]], -s["max_district_score"]))
    high_risk_districts = sorted(
        [d for d in district_results if d["risk_level"] in ("HIGH", "VERY HIGH")],
        key=lambda x: -x["exposure_score"],
    )

    return {
        "districts": district_results,
        "states": state_summaries,
        "summary": {
            "total_states": len(state_summaries),
            "total_districts": len(district_results),
            "exposed_states": sum(1 for s in state_summaries if s["risk_level"] != "LOW"),
            "high_risk_states": sum(1 for s in state_summaries if s["risk_level"] in ("HIGH", "VERY HIGH")),
            "very_high_districts": sum(1 for d in district_results if d["risk_level"] == "VERY HIGH"),
            "high_districts": sum(1 for d in district_results if d["risk_level"] == "HIGH"),
            "moderate_districts": sum(1 for d in district_results if d["risk_level"] == "MODERATE"),
            "low_districts": sum(1 for d in district_results if d["risk_level"] == "LOW"),
            "official_warning_districts": sum(1 for d in district_results if d["is_official_warning"]),
        },
        "top_high_risk_districts": high_risk_districts[:18],
    }

"""Cyclone trajectory geometry, interpolation, distance, and uncertainty cone utilities.

All calculations use spherical earth approximations (Haversine distance and
initial forward azimuth) — never invents coordinates outside official inputs
or explicitly labelled synthetic/historical scenario tracks.
"""

from __future__ import annotations

import math
from typing import Any

EARTH_RADIUS_KM = 6371.0

COMPASS_DIRS = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in kilometers between two [lat, lng] coordinates."""
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def initial_bearing_deg(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Initial compass bearing in degrees [0, 360) from point 1 to point 2."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lng2 - lng1)
    x = math.sin(dl) * math.cos(p2)
    y = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(x, y)) + 360.0) % 360.0


def bearing_to_compass(deg: float) -> str:
    return COMPASS_DIRS[int(round(deg / 22.5)) % 16]


def destination_point(lat: float, lng: float, bearing_deg: float, dist_km: float) -> tuple[float, float]:
    """Destination [lat, lng] moving dist_km along bearing_deg from [lat, lng]."""
    d = dist_km / EARTH_RADIUS_KM
    br = math.radians(bearing_deg)
    p1 = math.radians(lat)
    l1 = math.radians(lng)
    p2 = math.asin(
        math.sin(p1) * math.cos(d) + math.cos(p1) * math.sin(d) * math.cos(br)
    )
    l2 = l1 + math.atan2(
        math.sin(br) * math.sin(d) * math.cos(p1),
        math.cos(d) - math.sin(p1) * math.sin(p2),
    )
    return round(math.degrees(p2), 4), round(math.degrees(l2), 4)


def min_distance_to_track_km(lat: float, lng: float, track_points: list[dict[str, Any]]) -> float:
    """Approximate minimum great-circle distance from point to polyline track."""
    if not track_points:
        return 9999.0
    if len(track_points) == 1:
        return haversine_km(lat, lng, track_points[0]["lat"], track_points[0]["lng"])

    best = 9999.0
    for i in range(len(track_points) - 1):
        a = track_points[i]
        b = track_points[i + 1]
        d_ab = haversine_km(a["lat"], a["lng"], b["lat"], b["lng"])
        if d_ab < 0.01:
            best = min(best, haversine_km(lat, lng, a["lat"], a["lng"]))
            continue
        # Sample 11 points along segment for fast, reliable curved approximation
        # (equirectangular projection for exact t parameter)
        cos_lat = math.cos(math.radians(lat))
        ax, ay = a["lng"] * cos_lat, a["lat"]
        bx, by = b["lng"] * cos_lat, b["lat"]
        px, py = lng * cos_lat, lat
        dx, dy = bx - ax, by - ay
        denom = dx * dx + dy * dy
        t = 0.0 if denom == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / denom))
        plat = a["lat"] + t * (b["lat"] - a["lat"])
        plng = a["lng"] + t * (b["lng"] - a["lng"])
        best = min(best, haversine_km(lat, lng, plat, plng))
    return round(best, 1)


def point_in_polygon(lat: float, lng: float, polygon_latlng: list[list[float]]) -> bool:
    """Ray-casting point-in-polygon check where vertices are [lat, lng]."""
    if len(polygon_latlng) < 3:
        return False
    inside = False
    n = len(polygon_latlng)
    j = n - 1
    for i in range(n):
        yi, xi = polygon_latlng[i][0], polygon_latlng[i][1]
        yj, xj = polygon_latlng[j][0], polygon_latlng[j][1]
        intersects = ((yi > lat) != (yj > lat)) and (
            lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        )
        if intersects:
            inside = not inside
        j = i
    return inside


def build_uncertainty_cone_from_forecast(
    forecast_points: list[dict[str, Any]],
) -> list[list[float]]:
    """Construct a smooth uncertainty cone polygon ([lat, lng]) from forecast radii.

    Only builds a cone when forecast points explicitly provide >= 2 positions
    with uncertainty_km radii. Never invents forecast positions.
    """
    if len(forecast_points) < 2:
        return []
    if not all("uncertainty_km" in pt and pt["uncertainty_km"] > 0 for pt in forecast_points):
        return []

    left_edge: list[list[float]] = []
    right_edge: list[list[float]] = []
    n = len(forecast_points)

    for i, pt in enumerate(forecast_points):
        if i == 0:
            nxt = forecast_points[1]
            br = initial_bearing_deg(pt["lat"], pt["lng"], nxt["lat"], nxt["lng"])
        elif i == n - 1:
            prv = forecast_points[i - 1]
            br = initial_bearing_deg(prv["lat"], prv["lng"], pt["lat"], pt["lng"])
        else:
            prv = forecast_points[i - 1]
            nxt = forecast_points[i + 1]
            br = initial_bearing_deg(prv["lat"], prv["lng"], nxt["lat"], nxt["lng"])

        r = float(pt["uncertainty_km"])
        llat, llng = destination_point(pt["lat"], pt["lng"], (br - 90.0) % 360.0, r)
        rlat, rlng = destination_point(pt["lat"], pt["lng"], (br + 90.0) % 360.0, r)
        left_edge.append([llat, llng])
        right_edge.append([rlat, rlng])

    # Add rounded cap at final forecast point
    end_pt = forecast_points[-1]
    prv_pt = forecast_points[-2]
    end_br = initial_bearing_deg(prv_pt["lat"], prv_pt["lng"], end_pt["lat"], end_pt["lng"])
    end_r = float(end_pt["uncertainty_km"])
    cap: list[list[float]] = []
    for angle in range(-70, 75, 25):
        clat, clng = destination_point(end_pt["lat"], end_pt["lng"], (end_br + angle) % 360.0, end_r)
        cap.append([clat, clng])

    # Start semicircle cap around current position
    start_pt = forecast_points[0]
    nxt_pt = forecast_points[1]
    start_br = initial_bearing_deg(start_pt["lat"], start_pt["lng"], nxt_pt["lat"], nxt_pt["lng"])
    start_r = float(start_pt["uncertainty_km"])
    start_cap: list[list[float]] = []
    for angle in range(110, 255, 35):
        slat, slng = destination_point(start_pt["lat"], start_pt["lng"], (start_br + angle) % 360.0, start_r)
        start_cap.append([slat, slng])

    poly = left_edge + cap + list(reversed(right_edge)) + start_cap
    if poly and poly[0] != poly[-1]:
        poly.append(poly[0])
    return poly


def compute_movement_vector(observed_track: list[dict[str, Any]], forecast_track: list[dict[str, Any]]) -> dict[str, Any]:
    """Derive compass direction & movement speed (km/h) from adjacent points."""
    p1 = p2 = None
    if len(observed_track) >= 2:
        p1, p2 = observed_track[-2], observed_track[-1]
    elif len(forecast_track) >= 2:
        p1, p2 = forecast_track[0], forecast_track[1]
    else:
        return {"direction_deg": 0.0, "direction_compass": "N/A", "speed_kmh": 0.0}

    br = initial_bearing_deg(p1["lat"], p1["lng"], p2["lat"], p2["lng"])
    dist_km = haversine_km(p1["lat"], p1["lng"], p2["lat"], p2["lng"])
    hours = abs(float(p2.get("hour_offset", 0)) - float(p1.get("hour_offset", 0))) or 6.0
    speed = round(dist_km / hours, 1)
    return {
        "direction_deg": round(br, 1),
        "direction_compass": bearing_to_compass(br),
        "speed_kmh": speed,
    }


def validate_track_points(raw_points: Any) -> list[dict[str, Any]]:
    """Validate and normalize track points from official IMD or scenario payloads."""
    if not isinstance(raw_points, list):
        return []
    valid: list[dict[str, Any]] = []
    for pt in raw_points:
        if not isinstance(pt, dict):
            continue
        try:
            lat = float(pt.get("lat", pt.get("latitude")))
            lng = float(pt.get("lng", pt.get("lon", pt.get("longitude"))))
        except (TypeError, ValueError):
            continue
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
            continue
        valid.append({
            "timestamp": str(pt.get("timestamp", pt.get("time", ""))),
            "label": str(pt.get("label", pt.get("timestamp", ""))),
            "hour_offset": float(pt.get("hour_offset", 0.0)),
            "lat": round(lat, 4),
            "lng": round(lng, 4),
            "wind_kmh": float(pt.get("wind_kmh", pt.get("wind_speed_kmh", 0.0)) or 0.0),
            "pressure_hpa": float(pt.get("pressure_hpa", 0.0) or 0.0),
            "rainfall_mm_24h": float(pt.get("rainfall_mm_24h", 0.0) or 0.0),
            "uncertainty_km": float(pt.get("uncertainty_km", 0.0) or 0.0),
            "category": str(pt.get("category", "")),
            "phase": str(pt.get("phase", "forecast")),
        })
    return valid

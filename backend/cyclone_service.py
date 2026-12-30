"""Central cyclone tracking orchestrator: IMD live polling + labelled Demo Mode simulator.

Priority order (strictly enforced):
  1. Official IMD API data (if IMD_API_KEY / IMD_JWT_TOKEN configured and IP whitelisted).
  2. Official forecast cone & district warnings from IMD.
  3. Clearly labelled synthetic / historical-replay demonstration scenarios.
  4. Never pretends synthetic data is live or official.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from data import SHELTERS, VILLAGES
from geographic_risk import assess_district_and_state_risk
from imd_api import IMDApiError, imd_client
from trajectory_service import (
    build_uncertainty_cone_from_forecast,
    compute_movement_vector,
    haversine_km,
    validate_track_points,
)
from warning_service import build_demo_bulletins, normalize_imd_district_warnings

# Clearly labelled synthetic / historical-style demonstration scenarios
DEMO_SCENARIOS: dict[str, dict[str, Any]] = {
    "karavali_demo": {
        "id": "karavali_demo",
        "name": "Cyclone Karavali (Synthetic Demo)",
        "kind": "synthetic",
        "basin": "Arabian Sea",
        "description": (
            "Synthetic demonstration cyclone approaching coastal Karnataka (Mangaluru), "
            "Goa, and northern Kerala. East Coast & northern states remain LOW risk."
        ),
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Dakshina Kannada / Mangaluru Coast, Karnataka",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 12.98,
            "lng": 74.82,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 11.45, "lng": 71.15, "wind_kmh": 85, "pressure_hpa": 990, "rainfall_mm_24h": 75, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 11.88, "lng": 71.95, "wind_kmh": 102, "pressure_hpa": 982, "rainfall_mm_24h": 110, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 12.26, "lng": 72.72, "wind_kmh": 120, "pressure_hpa": 974, "rainfall_mm_24h": 145, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 12.56, "lng": 73.48, "wind_kmh": 135, "pressure_hpa": 966, "rainfall_mm_24h": 185, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 12.56, "lng": 73.48, "wind_kmh": 135, "pressure_hpa": 966, "rainfall_mm_24h": 185, "uncertainty_km": 42, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 12.78, "lng": 74.18, "wind_kmh": 145, "pressure_hpa": 960, "rainfall_mm_24h": 220, "uncertainty_km": 68, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 12.98, "lng": 74.82, "wind_kmh": 130, "pressure_hpa": 970, "rainfall_mm_24h": 240, "uncertainty_km": 95, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 13.24, "lng": 75.52, "wind_kmh": 95, "pressure_hpa": 984, "rainfall_mm_24h": 165, "uncertainty_km": 125, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 13.52, "lng": 76.22, "wind_kmh": 68, "pressure_hpa": 994, "rainfall_mm_24h": 105, "uncertainty_km": 155, "category": "Deep Depression", "phase": "forecast"},
        ],
    },
    "odisha_wb_replay": {
        "id": "odisha_wb_replay",
        "name": "Bay of Bengal Replay (Odisha–WB)",
        "kind": "historical_replay",
        "basin": "Bay of Bengal",
        "description": (
            "Synthetic/historical-style replay modelled on severe Bay of Bengal landfalls "
            "affecting Odisha and coastal West Bengal. West Coast states remain LOW risk."
        ),
        "source_label": "Historical-Style Replay Scenario (Not Official Live Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Bhadrak–Kendrapara Coast, Odisha",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 20.82,
            "lng": 86.92,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 16.45, "lng": 89.20, "wind_kmh": 75, "pressure_hpa": 994, "rainfall_mm_24h": 60, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 17.55, "lng": 88.65, "wind_kmh": 95, "pressure_hpa": 986, "rainfall_mm_24h": 95, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 18.72, "lng": 88.08, "wind_kmh": 112, "pressure_hpa": 979, "rainfall_mm_24h": 140, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 19.65, "lng": 87.58, "wind_kmh": 125, "pressure_hpa": 972, "rainfall_mm_24h": 190, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 19.65, "lng": 87.58, "wind_kmh": 125, "pressure_hpa": 972, "rainfall_mm_24h": 190, "uncertainty_km": 40, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 20.28, "lng": 87.22, "wind_kmh": 128, "pressure_hpa": 970, "rainfall_mm_24h": 215, "uncertainty_km": 64, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 20.82, "lng": 86.92, "wind_kmh": 115, "pressure_hpa": 977, "rainfall_mm_24h": 235, "uncertainty_km": 92, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 21.55, "lng": 86.60, "wind_kmh": 85, "pressure_hpa": 989, "rainfall_mm_24h": 160, "uncertainty_km": 122, "category": "Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 22.35, "lng": 86.35, "wind_kmh": 62, "pressure_hpa": 996, "rainfall_mm_24h": 110, "uncertainty_km": 150, "category": "Depression", "phase": "forecast"},
        ],
    },
    "gujarat_replay": {
        "id": "gujarat_replay",
        "name": "North Arabian Sea Replay (Gujarat)",
        "kind": "historical_replay",
        "basin": "Arabian Sea",
        "description": (
            "Historical-style replay approaching Kachchh & Saurashtra coast (Gujarat) "
            "with outer bands brushing northern Maharashtra. Southern & East Coast states remain LOW."
        ),
        "source_label": "Historical-Style Replay Scenario (Not Official Live Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Jakhau / Kachchh Coast, Gujarat",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 23.22,
            "lng": 68.72,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 19.65, "lng": 66.80, "wind_kmh": 105, "pressure_hpa": 980, "rainfall_mm_24h": 70, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 20.52, "lng": 67.22, "wind_kmh": 128, "pressure_hpa": 970, "rainfall_mm_24h": 115, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 21.38, "lng": 67.62, "wind_kmh": 140, "pressure_hpa": 962, "rainfall_mm_24h": 145, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 22.10, "lng": 68.02, "wind_kmh": 135, "pressure_hpa": 966, "rainfall_mm_24h": 170, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 22.10, "lng": 68.02, "wind_kmh": 135, "pressure_hpa": 966, "rainfall_mm_24h": 170, "uncertainty_km": 46, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 22.68, "lng": 68.38, "wind_kmh": 130, "pressure_hpa": 969, "rainfall_mm_24h": 195, "uncertainty_km": 72, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 23.22, "lng": 68.72, "wind_kmh": 118, "pressure_hpa": 976, "rainfall_mm_24h": 215, "uncertainty_km": 100, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 23.82, "lng": 69.35, "wind_kmh": 85, "pressure_hpa": 989, "rainfall_mm_24h": 145, "uncertainty_km": 132, "category": "Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 24.30, "lng": 70.12, "wind_kmh": 58, "pressure_hpa": 996, "rainfall_mm_24h": 90, "uncertainty_km": 165, "category": "Depression", "phase": "forecast"},
        ],
    },
    "calm_arabian_bob": {
        "id": "calm_arabian_bob",
        "name": "No Active Severe Cyclone (Baseline)",
        "kind": "synthetic",
        "basin": "North Indian Ocean",
        "description": (
            "Baseline calm scenario showing a weak offshore low-pressure disturbance far from "
            "the coast so all 10 Indian states accurately evaluate to LOW risk."
        ),
        "source_label": "Baseline Demonstration Scenario (No Active Cyclone)",
        "default_hour_offset": 0,
        "landfall": None,
        "observed_track": [
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 8.40, "lng": 64.20, "wind_kmh": 35, "pressure_hpa": 1006, "rainfall_mm_24h": 15, "category": "Low Pressure Area", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 8.55, "lng": 63.80, "wind_kmh": 32, "pressure_hpa": 1007, "rainfall_mm_24h": 10, "category": "Low Pressure Area", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 8.55, "lng": 63.80, "wind_kmh": 32, "pressure_hpa": 1007, "rainfall_mm_24h": 10, "uncertainty_km": 55, "category": "Low Pressure Area", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h", "hour_offset": 12, "lat": 8.70, "lng": 63.10, "wind_kmh": 28, "pressure_hpa": 1008, "rainfall_mm_24h": 8, "uncertainty_km": 85, "category": "Low Pressure Area", "phase": "forecast"},
        ],
    },
    "kerala_coastal": {
        "id": "kerala_coastal",
        "name": "Kerala Coastal Scenario (Synthetic Demo)",
        "kind": "synthetic",
        "basin": "Arabian Sea",
        "description": (
            "Synthetic cyclone tracking toward central & southern Kerala (Kochi–Alappuzha coast). "
            "East Coast and northern West Coast states stay LOW risk."
        ),
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Ernakulam–Alappuzha Coast, Kerala",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 9.92,
            "lng": 76.26,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 8.60, "lng": 72.70, "wind_kmh": 78, "pressure_hpa": 992, "rainfall_mm_24h": 80, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 9.05, "lng": 73.65, "wind_kmh": 98, "pressure_hpa": 984, "rainfall_mm_24h": 125, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 9.42, "lng": 74.55, "wind_kmh": 115, "pressure_hpa": 976, "rainfall_mm_24h": 160, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 9.68, "lng": 75.32, "wind_kmh": 124, "pressure_hpa": 972, "rainfall_mm_24h": 195, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 9.68, "lng": 75.32, "wind_kmh": 124, "pressure_hpa": 972, "rainfall_mm_24h": 195, "uncertainty_km": 40, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 9.82, "lng": 75.85, "wind_kmh": 130, "pressure_hpa": 969, "rainfall_mm_24h": 225, "uncertainty_km": 65, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 9.92, "lng": 76.26, "wind_kmh": 118, "pressure_hpa": 975, "rainfall_mm_24h": 240, "uncertainty_km": 92, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 10.12, "lng": 76.92, "wind_kmh": 82, "pressure_hpa": 990, "rainfall_mm_24h": 155, "uncertainty_km": 120, "category": "Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 10.35, "lng": 77.52, "wind_kmh": 58, "pressure_hpa": 998, "rainfall_mm_24h": 95, "uncertainty_km": 150, "category": "Depression", "phase": "forecast"},
        ],
    },
    "maharashtra_goa": {
        "id": "maharashtra_goa",
        "name": "Maharashtra & Goa Scenario (Synthetic Demo)",
        "kind": "synthetic",
        "basin": "Arabian Sea",
        "description": (
            "Synthetic cyclone tracking along the Konkan coast affecting Maharashtra (Ratnagiri–Raigad–Mumbai) "
            "and Goa. East Coast & southern states remain LOW risk."
        ),
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Raigad–Ratnagiri Coast, Maharashtra",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 18.08,
            "lng": 73.02,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 15.65, "lng": 70.10, "wind_kmh": 88, "pressure_hpa": 989, "rainfall_mm_24h": 75, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 16.25, "lng": 70.85, "wind_kmh": 108, "pressure_hpa": 980, "rainfall_mm_24h": 120, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 16.88, "lng": 71.55, "wind_kmh": 126, "pressure_hpa": 971, "rainfall_mm_24h": 160, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 17.42, "lng": 72.18, "wind_kmh": 136, "pressure_hpa": 965, "rainfall_mm_24h": 195, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 17.42, "lng": 72.18, "wind_kmh": 136, "pressure_hpa": 965, "rainfall_mm_24h": 195, "uncertainty_km": 42, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 17.78, "lng": 72.62, "wind_kmh": 140, "pressure_hpa": 962, "rainfall_mm_24h": 225, "uncertainty_km": 68, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 18.08, "lng": 73.02, "wind_kmh": 124, "pressure_hpa": 972, "rainfall_mm_24h": 240, "uncertainty_km": 94, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 18.42, "lng": 73.68, "wind_kmh": 88, "pressure_hpa": 988, "rainfall_mm_24h": 155, "uncertainty_km": 122, "category": "Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 18.78, "lng": 74.35, "wind_kmh": 62, "pressure_hpa": 996, "rainfall_mm_24h": 100, "uncertainty_km": 152, "category": "Depression", "phase": "forecast"},
        ],
    },
    "andhra_pradesh": {
        "id": "andhra_pradesh",
        "name": "Andhra Pradesh Scenario (Synthetic Demo)",
        "kind": "synthetic",
        "basin": "Bay of Bengal",
        "description": (
            "Synthetic Bay of Bengal cyclone approaching coastal Andhra Pradesh (Krishna–Guntur–Godavari) "
            "with outer rainfall bands into Telangana. West Coast states stay LOW risk."
        ),
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Krishna–Prakasam Coast, Andhra Pradesh",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 15.95,
            "lng": 80.82,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 13.75, "lng": 84.10, "wind_kmh": 80, "pressure_hpa": 992, "rainfall_mm_24h": 70, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 14.32, "lng": 83.25, "wind_kmh": 100, "pressure_hpa": 983, "rainfall_mm_24h": 115, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 14.88, "lng": 82.42, "wind_kmh": 118, "pressure_hpa": 975, "rainfall_mm_24h": 155, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 15.32, "lng": 81.68, "wind_kmh": 128, "pressure_hpa": 970, "rainfall_mm_24h": 190, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 15.32, "lng": 81.68, "wind_kmh": 128, "pressure_hpa": 970, "rainfall_mm_24h": 190, "uncertainty_km": 42, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 15.65, "lng": 81.22, "wind_kmh": 134, "pressure_hpa": 967, "rainfall_mm_24h": 220, "uncertainty_km": 68, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 15.95, "lng": 80.82, "wind_kmh": 120, "pressure_hpa": 974, "rainfall_mm_24h": 235, "uncertainty_km": 95, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 16.45, "lng": 80.12, "wind_kmh": 88, "pressure_hpa": 988, "rainfall_mm_24h": 165, "uncertainty_km": 124, "category": "Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 16.95, "lng": 79.48, "wind_kmh": 62, "pressure_hpa": 996, "rainfall_mm_24h": 105, "uncertainty_km": 154, "category": "Depression", "phase": "forecast"},
        ],
    },
    "tamil_nadu": {
        "id": "tamil_nadu",
        "name": "Tamil Nadu Scenario (Synthetic Demo)",
        "kind": "synthetic",
        "basin": "Bay of Bengal",
        "description": (
            "Synthetic Bay of Bengal cyclone moving toward north Tamil Nadu (Chennai–Cuddalore–Nagapattinam belt). "
            "Northern & West Coast states remain LOW risk."
        ),
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {
            "region": "Cuddalore–Chennai Coast, Tamil Nadu",
            "eta_label": "T+12h",
            "hour_offset": 12,
            "lat": 12.18,
            "lng": 79.92,
            "timestamp": "2026-12-31T00:00:00Z",
        },
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 10.65, "lng": 83.25, "wind_kmh": 76, "pressure_hpa": 993, "rainfall_mm_24h": 70, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T00:00:00Z", "label": "T-12h", "hour_offset": -12, "lat": 11.08, "lng": 82.42, "wind_kmh": 96, "pressure_hpa": 985, "rainfall_mm_24h": 115, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 11.48, "lng": 81.55, "wind_kmh": 114, "pressure_hpa": 977, "rainfall_mm_24h": 155, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 11.82, "lng": 80.78, "wind_kmh": 126, "pressure_hpa": 971, "rainfall_mm_24h": 195, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 11.82, "lng": 80.78, "wind_kmh": 126, "pressure_hpa": 971, "rainfall_mm_24h": 195, "uncertainty_km": 42, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-30T18:00:00Z", "label": "T+6h", "hour_offset": 6, "lat": 12.02, "lng": 80.32, "wind_kmh": 130, "pressure_hpa": 969, "rainfall_mm_24h": 225, "uncertainty_km": 68, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 12.18, "lng": 79.92, "wind_kmh": 116, "pressure_hpa": 976, "rainfall_mm_24h": 240, "uncertainty_km": 94, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T06:00:00Z", "label": "T+18h", "hour_offset": 18, "lat": 12.42, "lng": 79.22, "wind_kmh": 82, "pressure_hpa": 990, "rainfall_mm_24h": 160, "uncertainty_km": 122, "category": "Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 12.68, "lng": 78.55, "wind_kmh": 58, "pressure_hpa": 997, "rainfall_mm_24h": 95, "uncertainty_km": 152, "category": "Depression", "phase": "forecast"},
        ],
    },
    "maharashtra_mumbai": {
        "id": "maharashtra_mumbai",
        "name": "Maharashtra Konkan Demo (Mumbai–Raigad)",
        "kind": "synthetic",
        "basin": "Arabian Sea",
        "description": "Synthetic demonstration cyclone targeting Mumbai, Thane, Palghar & Raigad coastal belt.",
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {"region": "Alibaug / Raigad Coast, Maharashtra", "eta_label": "T+12h", "hour_offset": 12, "lat": 18.65, "lng": 72.88, "timestamp": "2026-12-31T00:00:00Z"},
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 16.50, "lng": 69.80, "wind_kmh": 85, "pressure_hpa": 990, "rainfall_mm_24h": 80, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 17.55, "lng": 71.30, "wind_kmh": 118, "pressure_hpa": 975, "rainfall_mm_24h": 150, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 18.12, "lng": 72.08, "wind_kmh": 130, "pressure_hpa": 968, "rainfall_mm_24h": 190, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 18.12, "lng": 72.08, "wind_kmh": 130, "pressure_hpa": 968, "rainfall_mm_24h": 190, "uncertainty_km": 40, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 18.65, "lng": 72.88, "wind_kmh": 120, "pressure_hpa": 974, "rainfall_mm_24h": 235, "uncertainty_km": 88, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 19.25, "lng": 73.95, "wind_kmh": 66, "pressure_hpa": 994, "rainfall_mm_24h": 115, "uncertainty_km": 140, "category": "Deep Depression", "phase": "forecast"},
        ],
    },
    "goa_coastal": {
        "id": "goa_coastal",
        "name": "Goa Coastal Demo (Panaji–Mormugao)",
        "kind": "synthetic",
        "basin": "Arabian Sea",
        "description": "Synthetic demonstration cyclone approaching North & South Goa coastal belt.",
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {"region": "Mormugao / Panaji Coast, Goa", "eta_label": "T+12h", "hour_offset": 12, "lat": 15.42, "lng": 73.82, "timestamp": "2026-12-31T00:00:00Z"},
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 14.15, "lng": 70.95, "wind_kmh": 78, "pressure_hpa": 992, "rainfall_mm_24h": 70, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 14.78, "lng": 72.35, "wind_kmh": 110, "pressure_hpa": 979, "rainfall_mm_24h": 140, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 15.10, "lng": 73.08, "wind_kmh": 122, "pressure_hpa": 973, "rainfall_mm_24h": 185, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 15.10, "lng": 73.08, "wind_kmh": 122, "pressure_hpa": 973, "rainfall_mm_24h": 185, "uncertainty_km": 38, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 15.42, "lng": 73.82, "wind_kmh": 112, "pressure_hpa": 978, "rainfall_mm_24h": 225, "uncertainty_km": 82, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 15.72, "lng": 74.65, "wind_kmh": 62, "pressure_hpa": 995, "rainfall_mm_24h": 105, "uncertainty_km": 132, "category": "Depression", "phase": "forecast"},
        ],
    },
    "telangana_inland": {
        "id": "telangana_inland",
        "name": "Telangana Inland Depression Demo",
        "kind": "synthetic",
        "basin": "Bay of Bengal (Inland Track)",
        "description": "Synthetic deep-depression remnant crossing coastal AP into Khammam, Warangal & Hyderabad.",
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {"region": "East Telangana / Khammam Corridor", "eta_label": "T+12h", "hour_offset": 12, "lat": 17.25, "lng": 80.15, "timestamp": "2026-12-31T00:00:00Z"},
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 16.35, "lng": 82.45, "wind_kmh": 92, "pressure_hpa": 986, "rainfall_mm_24h": 120, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 16.78, "lng": 81.32, "wind_kmh": 84, "pressure_hpa": 990, "rainfall_mm_24h": 155, "category": "Deep Depression", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 17.02, "lng": 80.65, "wind_kmh": 76, "pressure_hpa": 992, "rainfall_mm_24h": 180, "category": "Deep Depression", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 17.02, "lng": 80.65, "wind_kmh": 76, "pressure_hpa": 992, "rainfall_mm_24h": 180, "uncertainty_km": 48, "category": "Deep Depression", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Peak Rain)", "hour_offset": 12, "lat": 17.42, "lng": 79.45, "wind_kmh": 65, "pressure_hpa": 995, "rainfall_mm_24h": 210, "uncertainty_km": 92, "category": "Depression", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 17.78, "lng": 78.38, "wind_kmh": 48, "pressure_hpa": 1000, "rainfall_mm_24h": 135, "uncertainty_km": 135, "category": "Well-Marked Low", "phase": "forecast"},
        ],
    },
    "odisha_coastal": {
        "id": "odisha_coastal",
        "name": "Odisha Coastal Demo (Puri–Paradip)",
        "kind": "synthetic",
        "basin": "Bay of Bengal",
        "description": "Synthetic severe cyclone making landfall near Puri–Jagatsinghpur–Paradip coast of Odisha.",
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {"region": "Puri–Paradip Coast, Odisha", "eta_label": "T+12h", "hour_offset": 12, "lat": 20.02, "lng": 86.22, "timestamp": "2026-12-31T00:00:00Z"},
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 17.30, "lng": 88.20, "wind_kmh": 88, "pressure_hpa": 988, "rainfall_mm_24h": 85, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 18.75, "lng": 87.22, "wind_kmh": 122, "pressure_hpa": 973, "rainfall_mm_24h": 155, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 19.35, "lng": 86.72, "wind_kmh": 135, "pressure_hpa": 966, "rainfall_mm_24h": 200, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 19.35, "lng": 86.72, "wind_kmh": 135, "pressure_hpa": 966, "rainfall_mm_24h": 200, "uncertainty_km": 42, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 20.02, "lng": 86.22, "wind_kmh": 125, "pressure_hpa": 972, "rainfall_mm_24h": 245, "uncertainty_km": 90, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 20.85, "lng": 85.45, "wind_kmh": 68, "pressure_hpa": 994, "rainfall_mm_24h": 125, "uncertainty_km": 145, "category": "Deep Depression", "phase": "forecast"},
        ],
    },
    "west_bengal_delta": {
        "id": "west_bengal_delta",
        "name": "West Bengal Sundarbans Demo",
        "kind": "synthetic",
        "basin": "Bay of Bengal",
        "description": "Synthetic cyclone approaching South 24 Parganas, Sundarbans delta & Purba Medinipur.",
        "source_label": "Synthetic Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {"region": "Sagar Island / Sundarbans, West Bengal", "eta_label": "T+12h", "hour_offset": 12, "lat": 21.75, "lng": 88.25, "timestamp": "2026-12-31T00:00:00Z"},
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 18.65, "lng": 89.45, "wind_kmh": 85, "pressure_hpa": 990, "rainfall_mm_24h": 80, "category": "Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 20.25, "lng": 88.85, "wind_kmh": 118, "pressure_hpa": 975, "rainfall_mm_24h": 150, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 21.02, "lng": 88.55, "wind_kmh": 130, "pressure_hpa": 969, "rainfall_mm_24h": 195, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 21.02, "lng": 88.55, "wind_kmh": 130, "pressure_hpa": 969, "rainfall_mm_24h": 195, "uncertainty_km": 40, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 21.75, "lng": 88.25, "wind_kmh": 118, "pressure_hpa": 976, "rainfall_mm_24h": 240, "uncertainty_km": 88, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 22.82, "lng": 88.05, "wind_kmh": 65, "pressure_hpa": 995, "rainfall_mm_24h": 130, "uncertainty_km": 140, "category": "Deep Depression", "phase": "forecast"},
        ],
    },
    "multi_state_east_coast": {
        "id": "multi_state_east_coast",
        "name": "Multi-State East Coast Corridor (AP–OD–WB–TG)",
        "kind": "synthetic",
        "basin": "Bay of Bengal",
        "description": "Large synthetic cyclone tracking along the East Coast simultaneously impacting Andhra Pradesh, Telangana, Odisha & West Bengal.",
        "source_label": "Synthetic Multi-State Demonstration Scenario (Not Official IMD Forecast)",
        "default_hour_offset": 0,
        "landfall": {"region": "North AP – South Odisha Border", "eta_label": "T+12h", "hour_offset": 12, "lat": 18.82, "lng": 84.42, "timestamp": "2026-12-31T00:00:00Z"},
        "observed_track": [
            {"timestamp": "2026-12-29T18:00:00Z", "label": "T-18h", "hour_offset": -18, "lat": 15.20, "lng": 85.40, "wind_kmh": 98, "pressure_hpa": 984, "rainfall_mm_24h": 95, "category": "Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T06:00:00Z", "label": "T-6h", "hour_offset": -6, "lat": 16.90, "lng": 84.90, "wind_kmh": 130, "pressure_hpa": 968, "rainfall_mm_24h": 165, "category": "Very Severe Cyclonic Storm", "phase": "observed"},
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 17.85, "lng": 84.65, "wind_kmh": 148, "pressure_hpa": 958, "rainfall_mm_24h": 215, "category": "Extremely Severe Cyclonic Storm", "phase": "observed"},
        ],
        "forecast_track": [
            {"timestamp": "2026-12-30T12:00:00Z", "label": "Now", "hour_offset": 0, "lat": 17.85, "lng": 84.65, "wind_kmh": 148, "pressure_hpa": 958, "rainfall_mm_24h": 215, "uncertainty_km": 48, "category": "Extremely Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T00:00:00Z", "label": "T+12h (Landfall)", "hour_offset": 12, "lat": 18.82, "lng": 84.42, "wind_kmh": 138, "pressure_hpa": 964, "rainfall_mm_24h": 255, "uncertainty_km": 100, "category": "Very Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2026-12-31T12:00:00Z", "label": "T+24h", "hour_offset": 24, "lat": 20.65, "lng": 85.85, "wind_kmh": 95, "pressure_hpa": 984, "rainfall_mm_24h": 195, "uncertainty_km": 145, "category": "Severe Cyclonic Storm", "phase": "forecast"},
            {"timestamp": "2027-01-01T00:00:00Z", "label": "T+36h", "hour_offset": 36, "lat": 22.15, "lng": 87.35, "wind_kmh": 68, "pressure_hpa": 994, "rainfall_mm_24h": 140, "uncertainty_km": 180, "category": "Deep Depression", "phase": "forecast"},
        ],
    },
}

# Canonical 1:1 mapping so judges can select ANY of the 10 states individually
STATE_TO_DEMO_SCENARIO: dict[str, str] = {
    "Gujarat": "gujarat_replay",
    "Maharashtra": "maharashtra_mumbai",
    "Goa": "goa_coastal",
    "Karnataka": "karavali_demo",
    "Kerala": "kerala_coastal",
    "Tamil Nadu": "tamil_nadu",
    "Andhra Pradesh": "andhra_pradesh",
    "Telangana": "telangana_inland",
    "Odisha": "odisha_coastal",
    "West Bengal": "west_bengal_delta",
}


def list_demo_scenarios() -> list[dict[str, Any]]:
    return [
        {
            "id": sc["id"],
            "name": sc["name"],
            "kind": sc["kind"],
            "basin": sc["basin"],
            "description": sc["description"],
            "source_label": sc["source_label"],
            "has_landfall": sc["landfall"] is not None,
        }
        for sc in DEMO_SCENARIOS.values()
    ]


def _select_active_point(
    observed: list[dict[str, Any]],
    forecast: list[dict[str, Any]],
    hour_offset: float | None,
) -> dict[str, Any]:
    """Select exact time-indexed point matching requested timeline hour_offset."""
    timeline = observed + [pt for pt in forecast if pt.get("hour_offset") != 0 or not observed]
    if not timeline:
        return {"timestamp": "", "label": "N/A", "hour_offset": 0, "lat": 12.56, "lng": 73.48, "wind_kmh": 0, "pressure_hpa": 0, "rainfall_mm_24h": 0, "category": "Unknown"}
    if hour_offset is None:
        return observed[-1] if observed else forecast[0]
    return min(timeline, key=lambda pt: abs(float(pt.get("hour_offset", 0)) - hour_offset))


def _assess_local_mangaluru_impact(
    active_point: dict[str, Any],
    track_for_risk: list[dict[str, Any]],
) -> dict[str, Any]:
    """Connect cyclone risk directly to Mangaluru evacuation villages & shelters."""
    affected_villages = []
    for v in VILLAGES:
        dist_eye = haversine_km(v["lat"], v["lng"], active_point["lat"], active_point["lng"])
        dist_track = min(haversine_km(v["lat"], v["lng"], pt["lat"], pt["lng"]) for pt in track_for_risk)
        if dist_track <= 240:
            severity = "VERY HIGH" if dist_track <= 90 else "HIGH" if dist_track <= 160 else "MODERATE"
            affected_villages.append({
                "id": v["id"],
                "name": v["name"],
                "population": v["population"],
                "evac_target": v["evac_target"],
                "distance_to_eye_km": round(dist_eye, 1),
                "distance_to_track_km": round(dist_track, 1),
                "exposure_level": severity,
            })

    exposed_shelters = []
    for s in SHELTERS:
        dist_track = min(haversine_km(s["lat"], s["lng"], pt["lat"], pt["lng"]) for pt in track_for_risk)
        if dist_track <= 240:
            exposed_shelters.append({
                "id": s["id"],
                "name": s["name"],
                "capacity": s["capacity"],
                "distance_to_track_km": round(dist_track, 1),
            })

    # Evacuation planning recommendations (for operator review — never silently overwrites plans)
    recommendations: list[str] = []
    suggested_demand_multiplier = 1.0
    if any(v["exposure_level"] == "VERY HIGH" for v in affected_villages):
        suggested_demand_multiplier = 1.25
        recommendations.append(
            f"{sum(1 for v in affected_villages if v['exposure_level'] == 'VERY HIGH')} Mangaluru coastal village(s) within 90 km of track — review pre-landfall evacuation (+25% surge demand suggested)."
        )
        recommendations.append(
            "Flag low-lying bridges (NH-66 Netravati, Kuloor, Bengre ferry) for wind-gust/surge inspection."
        )
    elif any(v["exposure_level"] == "HIGH" for v in affected_villages):
        suggested_demand_multiplier = 1.15
        recommendations.append(
            "Elevated cyclone proximity — stage relief supplies and verify backup generator fuel at inland hubs."
        )
    else:
        recommendations.append("Active cyclone track is > 240 km from Mangaluru — maintain standard baseline monitoring.")

    return {
        "affected_village_count": len(affected_villages),
        "exposed_shelter_count": len(exposed_shelters),
        "total_exposed_population": sum(v["population"] for v in affected_villages),
        "total_evac_target_exposed": sum(v["evac_target"] for v in affected_villages),
        "affected_villages": sorted(affected_villages, key=lambda x: x["distance_to_track_km"]),
        "exposed_shelters": sorted(exposed_shelters, key=lambda x: x["distance_to_track_km"]),
        "suggested_demand_multiplier": suggested_demand_multiplier,
        "recommendations": recommendations,
    }


def get_cyclone_status(
    scenario_id: str | None = None,
    hour_offset: float | None = None,
    compare_scenario_id: str | None = None,
    prefer_live: bool = True,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Return full cyclone tracking snapshot, risk assessment, warnings, and local impact."""
    now_iso = datetime.now(timezone.utc).isoformat()
    mode = "demo"
    live_error: str | None = None
    official_warnings: dict[str, dict[str, Any]] = {}

    observed: list[dict[str, Any]] = []
    forecast: list[dict[str, Any]] = []
    cone_polygon: list[list[float]] = []
    cone_source = "none"
    cyclone_name = ""
    source_label = ""
    landfall_info: dict[str, Any] | None = None
    active_scenario_id = scenario_id or "karavali_demo"
    scenario_kind = "synthetic"

    # Attempt official IMD API first ONLY when prefer_live=True and no explicit demo scenario override
    if prefer_live and scenario_id is None:
        try:
            raw_track = imd_client.fetch_cyclone_track(force=force_refresh)
            raw_obs = raw_track.get("observed", raw_track.get("observed_track", [])) if isinstance(raw_track, dict) else []
            raw_fc = raw_track.get("forecast", raw_track.get("forecast_track", [])) if isinstance(raw_track, dict) else []
            obs_v = validate_track_points(raw_obs)
            fc_v = validate_track_points(raw_fc)
            if obs_v or fc_v:
                mode = "live_imd"
                scenario_kind = "official_live"
                observed, forecast = obs_v, fc_v
                cyclone_name = str(raw_track.get("name", raw_track.get("cyclone_name", "IMD Active Cyclone")))
                source_label = "Official IMD API (api.imd.gov.in)"
                landfall_info = raw_track.get("landfall")
                try:
                    raw_cone = imd_client.fetch_cyclone_cone(force=force_refresh)
                    geom = raw_cone.get("polygon", raw_cone.get("coordinates", [])) if isinstance(raw_cone, dict) else []
                    if isinstance(geom, list) and len(geom) >= 3:
                        cone_polygon = geom
                        cone_source = "imd_official"
                except IMDApiError:
                    pass
                try:
                    raw_warn = imd_client.fetch_district_warnings(force=force_refresh)
                    official_warnings = normalize_imd_district_warnings(raw_warn)
                except IMDApiError:
                    pass
            else:
                live_error = "IMD API responded but contained no active cyclone track points."
        except IMDApiError as exc:
            live_error = str(exc)

    # Fallback cleanly to clearly labelled DEMONSTRATION MODE
    if mode != "live_imd":
        sc = DEMO_SCENARIOS.get(active_scenario_id, DEMO_SCENARIOS["karavali_demo"])
        active_scenario_id = sc["id"]
        scenario_kind = sc["kind"]
        cyclone_name = sc["name"]
        source_label = sc["source_label"]
        observed = validate_track_points(sc["observed_track"])
        forecast = validate_track_points(sc["forecast_track"])
        landfall_info = sc["landfall"]
        cone_polygon = build_uncertainty_cone_from_forecast(forecast)
        cone_source = "derived_from_scenario_radii" if cone_polygon else "none"

    active_point = _select_active_point(observed, forecast, hour_offset)
    # Build track up to and including forecast horizon for geographic risk
    timeline_points = observed + [pt for pt in forecast if pt.get("hour_offset") != 0 or not observed]
    # Risk evaluates full remaining forecast + active point
    remaining_track = [pt for pt in forecast if float(pt.get("hour_offset", 0)) >= float(active_point.get("hour_offset", 0))]
    track_for_risk = remaining_track if remaining_track else [active_point]

    movement = compute_movement_vector(observed, forecast)
    risk = assess_district_and_state_risk(
        track_for_risk=track_for_risk,
        active_point=active_point,
        cone_polygon=cone_polygon,
        official_warnings=official_warnings,
    )

    # Bulletins: official IMD warnings when live, clearly labelled demo advisories otherwise
    if mode == "live_imd" and official_warnings:
        warnings_list = [
            {
                "id": f"imd-{k}",
                "source": "imd_official",
                "is_official": True,
                "severity": "critical" if w["warning_rank"] == 3 else "warning" if w["warning_rank"] >= 1 else "info",
                "title": f"[IMD Official] {w['district']}, {w['state']} — {w['warning_color']}",
                "detail": w["headline"] or f"Official {w['warning_level']} warning.",
                "timestamp": w["valid_till"] or now_iso,
            }
            for k, w in sorted(official_warnings.items(), key=lambda item: -item[1]["warning_rank"])[:12]
        ]
    else:
        high_states = [s for s in risk["states"] if s["risk_level"] in ("HIGH", "VERY HIGH")]
        warnings_list = build_demo_bulletins(
            cyclone_name=cyclone_name,
            scenario_mode=scenario_kind,
            high_risk_states=high_states,
            current_point=active_point,
            landfall_info=landfall_info,
        )

    local_impact = _assess_local_mangaluru_impact(active_point, track_for_risk)

    comparison = None
    if compare_scenario_id and compare_scenario_id in DEMO_SCENARIOS and compare_scenario_id != active_scenario_id:
        cmp_sc = DEMO_SCENARIOS[compare_scenario_id]
        comparison = {
            "scenario_id": cmp_sc["id"],
            "name": cmp_sc["name"],
            "observed_track": validate_track_points(cmp_sc["observed_track"]),
            "forecast_track": validate_track_points(cmp_sc["forecast_track"]),
        }

    return {
        "mode": mode,
        "is_demo_mode": mode != "live_imd",
        "scenario_id": active_scenario_id,
        "scenario_kind": scenario_kind,
        "cyclone_name": cyclone_name,
        "source_label": source_label,
        "live_fallback_reason": live_error,
        "last_updated": now_iso,
        "poll_interval_seconds": imd_client.status()["poll_interval_seconds"],
        "current_position": active_point,
        "movement": movement,
        "landfall": landfall_info,
        "observed_track": observed,
        "forecast_track": forecast,
        "timeline": timeline_points,
        "cone_polygon": cone_polygon,
        "cone_source": cone_source,
        "comparison": comparison,
        "warnings": warnings_list,
        "risk_summary": risk["summary"],
        "states": risk["states"],
        "districts": risk["districts"],
        "top_high_risk_districts": risk["top_high_risk_districts"],
        "mangaluru_impact": local_impact,
        "imd_status": imd_client.status(),
    }

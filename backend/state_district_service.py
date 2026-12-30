"""Loads verified India 28-state + 8-UT and 752-district GeoJSON boundaries.

Official LGD reference (https://lgdirectory.gov.in/): 28 States, 8 UTs, 790 Districts.
Open GeoJSON boundary dataset (udit-001/india-maps-data / DataMeet): 28 States, 8 UTs,
752 verified unique district polygon boundaries (38 newly reorganized districts not yet
split in the open polygon layer — reported transparently, zero fabricated polygons).
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

STATES_28 = [
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhattisgarh",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
]

UNION_TERRITORIES_8 = [
    "Andaman and Nicobar Islands",
    "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi",
    "Jammu and Kashmir",
    "Ladakh",
    "Lakshadweep",
    "Puducherry",
]

# All 36 Indian States & Union Territories
TARGET_STATES = sorted(STATES_28 + UNION_TERRITORIES_8)

# Canonical separate ISO-style state/UT IDs (Andhra Pradesh IN-AP & Telangana IN-TG strictly separate)
STATE_IDS: dict[str, str] = {
    "Andhra Pradesh": "IN-AP",
    "Arunachal Pradesh": "IN-AR",
    "Assam": "IN-AS",
    "Bihar": "IN-BR",
    "Chhattisgarh": "IN-CT",
    "Goa": "IN-GA",
    "Gujarat": "IN-GJ",
    "Haryana": "IN-HR",
    "Himachal Pradesh": "IN-HP",
    "Jharkhand": "IN-JH",
    "Karnataka": "IN-KA",
    "Kerala": "IN-KL",
    "Madhya Pradesh": "IN-MP",
    "Maharashtra": "IN-MH",
    "Manipur": "IN-MN",
    "Meghalaya": "IN-ML",
    "Mizoram": "IN-MZ",
    "Nagaland": "IN-NL",
    "Odisha": "IN-OD",
    "Punjab": "IN-PB",
    "Rajasthan": "IN-RJ",
    "Sikkim": "IN-SK",
    "Tamil Nadu": "IN-TN",
    "Telangana": "IN-TG",
    "Tripura": "IN-TR",
    "Uttar Pradesh": "IN-UP",
    "Uttarakhand": "IN-UT",
    "West Bengal": "IN-WB",
    "Andaman and Nicobar Islands": "IN-AN",
    "Chandigarh": "IN-CH",
    "Dadra and Nagar Haveli and Daman and Diu": "IN-DH",
    "Delhi": "IN-DL",
    "Jammu and Kashmir": "IN-JK",
    "Ladakh": "IN-LA",
    "Lakshadweep": "IN-LD",
    "Puducherry": "IN-PY",
}

GEO_DIR = Path(__file__).parent / "geo_data"
DISTRICTS_FILE = GEO_DIR / "india_all_districts.geojson"
STATES_FILE = GEO_DIR / "india_36_states.geojson"
LGD_REFERENCE_DISTRICT_COUNT = 790


@lru_cache(maxsize=1)
def load_districts_geojson() -> dict[str, Any]:
    """Return FeatureCollection of 752 verified unique districts across all 36 states & UTs."""
    if not DISTRICTS_FILE.exists():
        return {"type": "FeatureCollection", "features": []}
    return json.loads(DISTRICTS_FILE.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def load_states_geojson() -> dict[str, Any]:
    """Return FeatureCollection of all 28 Indian states + 8 Union Territories (36 outlines)."""
    if not STATES_FILE.exists():
        return {"type": "FeatureCollection", "features": []}
    return json.loads(STATES_FILE.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def get_district_catalog() -> list[dict[str, Any]]:
    """Lightweight metadata list of all districts (without polygon coordinates)."""
    fc = load_districts_geojson()
    return [dict(feat["properties"]) for feat in fc.get("features", [])]


def get_coverage_summary() -> dict[str, Any]:
    catalog = get_district_catalog()
    by_state: dict[str, dict[str, Any]] = {}
    for s in TARGET_STATES:
        ds = [d for d in catalog if d["state"] == s]
        by_state[s] = {
            "state_id": STATE_IDS.get(s),
            "is_ut": s in UNION_TERRITORIES_8,
            "districts": len(ds),
            "coastal_districts": sum(1 for d in ds if d.get("is_coastal")),
        }
    return {
        "states": STATES_28,
        "union_territories": UNION_TERRITORIES_8,
        "all_entities": TARGET_STATES,
        "state_ids": STATE_IDS,
        "state_count": len(STATES_28),
        "ut_count": len(UNION_TERRITORIES_8),
        "total_entity_count": len(TARGET_STATES),
        "district_count": len(catalog),
        "lgd_reference_district_count": LGD_REFERENCE_DISTRICT_COUNT,
        "district_count_difference_note": (
            f"LGD (lgdirectory.gov.in) lists {LGD_REFERENCE_DISTRICT_COUNT} official districts; "
            f"open GeoJSON boundary dataset currently contains {len(catalog)} verified unique district polygons "
            f"(difference: {LGD_REFERENCE_DISTRICT_COUNT - len(catalog)} newly split/reorganized districts awaiting open polygons)."
        ),
        "by_state": by_state,
        "boundary_source": "udit-001/india-maps-data (DataMeet / official Indian administrative boundaries)",
    }

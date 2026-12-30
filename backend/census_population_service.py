"""Official Census of India 2011 historical district baseline service.

IMPORTANT DATA INTEGRITY NOTE:
  - https://censusindia.gov.in/census.website/data/population-finder does NOT expose a
    publicly documented REST API. This module NEVER fabricates live API endpoints or
    presents historical Census 2011 counts as current live population.
  - Verified Census of India 2011 district population baselines are cached locally in
    backend/census_2011_cache.json and clearly flagged `is_historical_baseline: True`.
  - Administrators can import official downloadable Primary Census Abstract (PCA) CSV
    tables from https://censusindia.gov.in/census.website/data/census-tables via
    `import_census_csv()`.
  - Andhra Pradesh (IN-AP) and Telangana (IN-TG) are strictly maintained separately.
"""

from __future__ import annotations

import csv
import io
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

CENSUS_SOURCE_URL = "https://censusindia.gov.in/census.website/data/population-finder"
CENSUS_TABLES_URL = "https://censusindia.gov.in/census.website/data/census-tables"
CENSUS_YEAR = 2011
CACHE_FILE = Path(__file__).parent / "census_2011_cache.json"
_LOCK = threading.Lock()

# Canonical state IDs (Andhra Pradesh & Telangana strictly separate)
STATE_IDS: dict[str, str] = {
    "Gujarat": "IN-GJ",
    "Maharashtra": "IN-MH",
    "Goa": "IN-GA",
    "Karnataka": "IN-KA",
    "Kerala": "IN-KL",
    "Tamil Nadu": "IN-TN",
    "Andhra Pradesh": "IN-AP",
    "Telangana": "IN-TG",
    "Odisha": "IN-OD",
    "West Bengal": "IN-WB",
}

_DIST_ALIASES: dict[str, str] = {
    "kachchh": "kutch",
    "baleshwar": "balasore",
    "east midnapore": "purba medinipur",
    "kanniyakumari": "kanyakumari",
    "thoothukudi": "thoothukkudi",
    "tuticorin": "thoothukkudi",
    "nellore": "sri potti sriramulu nellore",
    "mumbai city": "mumbai",
    "mumbai suburban": "mumbai",
    "mangaluru": "dakshina kannada",
}

# Verified Census of India 2011 district total populations (Historical Baseline).
# Exact figures verified from official Census 2011 PCA / district summaries.
_VERIFIED_CENSUS_2011_DISTRICTS: dict[tuple[str, str], dict[str, Any]] = {
    # Gujarat (IN-GJ)
    ("Gujarat", "Kutch"): {"population_2011": 2092371, "note": "Census 2011 district total (Kachchh)"},
    ("Gujarat", "Jamnagar"): {"population_2011": 2160119, "note": "Census 2011 undivided Jamnagar district"},
    ("Gujarat", "Porbandar"): {"population_2011": 585449, "note": "Census 2011 district total"},
    ("Gujarat", "Bhavnagar"): {"population_2011": 2880365, "note": "Census 2011 undivided Bhavnagar district"},
    ("Gujarat", "Surat"): {"population_2011": 6081322, "note": "Census 2011 district total"},
    ("Gujarat", "Valsad"): {"population_2011": 1705678, "note": "Census 2011 district total"},

    # Maharashtra (IN-MH)
    ("Maharashtra", "Mumbai"): {"population_2011": 12442373, "note": "Census 2011 Greater Mumbai (City 3,085,411 + Suburban 9,356,962)"},
    ("Maharashtra", "Raigad"): {"population_2011": 2634200, "note": "Census 2011 district total"},
    ("Maharashtra", "Ratnagiri"): {"population_2011": 1615069, "note": "Census 2011 district total"},
    ("Maharashtra", "Sindhudurg"): {"population_2011": 849651, "note": "Census 2011 district total"},

    # Goa (IN-GA)
    ("Goa", "North Goa"): {"population_2011": 818008, "note": "Census 2011 district total"},
    ("Goa", "South Goa"): {"population_2011": 640537, "note": "Census 2011 district total"},

    # Karnataka (IN-KA)
    ("Karnataka", "Dakshina Kannada"): {"population_2011": 2089649, "note": "Census 2011 district total"},
    ("Karnataka", "Udupi"): {"population_2011": 1177361, "note": "Census 2011 district total"},
    ("Karnataka", "Uttara Kannada"): {"population_2011": 1437169, "note": "Census 2011 district total"},

    # Kerala (IN-KL)
    ("Kerala", "Thiruvananthapuram"): {"population_2011": 3301427, "note": "Census 2011 district total"},
    ("Kerala", "Kollam"): {"population_2011": 2635375, "note": "Census 2011 district total"},
    ("Kerala", "Alappuzha"): {"population_2011": 2127789, "note": "Census 2011 district total"},
    ("Kerala", "Ernakulam"): {"population_2011": 3282388, "note": "Census 2011 district total"},
    ("Kerala", "Kozhikode"): {"population_2011": 3086293, "note": "Census 2011 district total"},
    ("Kerala", "Kannur"): {"population_2011": 2523003, "note": "Census 2011 district total"},
    ("Kerala", "Kasaragod"): {"population_2011": 1307375, "note": "Census 2011 district total"},

    # Tamil Nadu (IN-TN)
    ("Tamil Nadu", "Chennai"): {"population_2011": 4646732, "note": "Census 2011 district total"},
    ("Tamil Nadu", "Cuddalore"): {"population_2011": 2605914, "note": "Census 2011 district total"},
    ("Tamil Nadu", "Nagapattinam"): {"population_2011": 1616450, "note": "Census 2011 undivided district total"},
    ("Tamil Nadu", "Thoothukkudi"): {"population_2011": 1750176, "note": "Census 2011 district total"},
    ("Tamil Nadu", "Kanyakumari"): {"population_2011": 1870374, "note": "Census 2011 district total"},

    # Andhra Pradesh (IN-AP) — strictly separate from Telangana!
    ("Andhra Pradesh", "Visakhapatnam"): {"population_2011": 4290589, "note": "Census 2011 undivided Visakhapatnam district"},
    ("Andhra Pradesh", "East Godavari"): {"population_2011": 5154296, "note": "Census 2011 undivided East Godavari district"},
    ("Andhra Pradesh", "West Godavari"): {"population_2011": 3936966, "note": "Census 2011 undivided West Godavari district"},
    ("Andhra Pradesh", "Krishna"): {"population_2011": 4517398, "note": "Census 2011 undivided Krishna district"},
    ("Andhra Pradesh", "Guntur"): {"population_2011": 4887813, "note": "Census 2011 undivided Guntur district"},
    ("Andhra Pradesh", "Sri Potti Sriramulu Nellore"): {"population_2011": 2963557, "note": "Census 2011 district total"},

    # Telangana (IN-TG) — strictly separate from Andhra Pradesh!
    ("Telangana", "Hyderabad"): {"population_2011": 3943323, "note": "Census 2011 district total"},
    ("Telangana", "Khammam"): {"population_2011": 2797370, "note": "Census 2011 undivided Khammam district"},

    # Odisha (IN-OD)
    ("Odisha", "Puri"): {"population_2011": 1698730, "note": "Census 2011 district total"},
    ("Odisha", "Jagatsinghpur"): {"population_2011": 1136971, "note": "Census 2011 district total"},
    ("Odisha", "Kendrapara"): {"population_2011": 1440361, "note": "Census 2011 district total"},
    ("Odisha", "Bhadrak"): {"population_2011": 1506337, "note": "Census 2011 district total"},
    ("Odisha", "Balasore"): {"population_2011": 2320529, "note": "Census 2011 district total (Baleshwar)"},

    # West Bengal (IN-WB)
    ("West Bengal", "South 24 Parganas"): {"population_2011": 8161961, "note": "Census 2011 district total"},
    ("West Bengal", "North 24 Parganas"): {"population_2011": 10009781, "note": "Census 2011 district total"},
    ("West Bengal", "Purba Medinipur"): {"population_2011": 5095875, "note": "Census 2011 district total (East Midnapore)"},
}


def _norm_key(state: str, district: str) -> str:
    s = state.strip().lower()
    d = district.strip().lower()
    d = _DIST_ALIASES.get(d, d)
    return f"{s}::{d}"


def _load_or_init_cache() -> dict[str, Any]:
    with _LOCK:
        if CACHE_FILE.exists():
            try:
                data = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
                if isinstance(data, dict) and "records" in data:
                    return data
            except Exception:
                pass
        records: dict[str, dict[str, Any]] = {}
        now_iso = datetime.now(timezone.utc).isoformat()
        for (state, dist), meta in _VERIFIED_CENSUS_2011_DISTRICTS.items():
            records[_norm_key(state, dist)] = {
                "state": state,
                "state_id": STATE_IDS.get(state),
                "district": dist,
                "population_2011": int(meta["population_2011"]),
                "census_year": CENSUS_YEAR,
                "source_label": "Census of India 2011 (Historical District Baseline)",
                "source_url": CENSUS_SOURCE_URL,
                "is_historical_baseline": True,
                "import_method": "curated_verified_baseline",
                "note": meta["note"],
                "cached_at": now_iso,
            }
        payload = {
            "census_year": CENSUS_YEAR,
            "source_url": CENSUS_SOURCE_URL,
            "tables_url": CENSUS_TABLES_URL,
            "direct_api_available": False,
            "disclaimer": (
                "Official Census of India 2011 historical baseline data. "
                "Not current live population — India's Population Finder portal does not provide a public REST API. "
                "Use official downloadable Census PCA CSV datasets via /api/census/import-csv for village-level imports."
            ),
            "last_cached_at": now_iso,
            "records": records,
        }
        try:
            CACHE_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        except Exception:
            pass
        return payload


_CACHE = _load_or_init_cache()


def get_district_census_baseline(state: str, district: str) -> dict[str, Any] | None:
    key = _norm_key(state, district)
    with _LOCK:
        rec = _CACHE["records"].get(key)
        return dict(rec) if rec else None


def get_census_status() -> dict[str, Any]:
    with _LOCK:
        recs = list(_CACHE["records"].values())
        states_covered = sorted({r["state"] for r in recs})
        return {
            "census_year": CENSUS_YEAR,
            "source_url": CENSUS_SOURCE_URL,
            "tables_url": CENSUS_TABLES_URL,
            "direct_api_available": False,
            "record_count": len(recs),
            "states_covered": states_covered,
            "last_cached_at": _CACHE.get("last_cached_at"),
            "disclaimer": _CACHE.get("disclaimer"),
        }


def list_census_records(state: str | None = None) -> list[dict[str, Any]]:
    with _LOCK:
        rows = list(_CACHE["records"].values())
    if state:
        s_low = state.strip().lower()
        rows = [r for r in rows if r["state"].lower() == s_low]
    rows.sort(key=lambda r: (r["state"], r["district"]))
    return rows


def import_census_csv(csv_text: str, imported_by: str = "admin") -> dict[str, Any]:
    """Import official downloadable Census of India PCA CSV rows into the backend cache.

    Expected columns (case-insensitive): state, district, population (or tot_p / population_2011),
    and optional note.
    """
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    if not reader.fieldnames:
        raise ValueError("CSV file is empty or missing header row.")
    now_iso = datetime.now(timezone.utc).isoformat()
    imported = 0
    with _LOCK:
        for row in reader:
            low_row = {str(k or "").strip().lower(): str(v or "").strip() for k, v in row.items()}
            state = low_row.get("state") or low_row.get("state_name") or ""
            district = low_row.get("district") or low_row.get("district_name") or ""
            raw_pop = low_row.get("population_2011") or low_row.get("population") or low_row.get("tot_p") or ""
            if not state or not district or not raw_pop:
                continue
            try:
                pop_val = int(raw_pop.replace(",", "").strip())
            except ValueError:
                continue
            if pop_val <= 0:
                continue
            key = _norm_key(state, district)
            _CACHE["records"][key] = {
                "state": state,
                "state_id": STATE_IDS.get(state),
                "district": district,
                "population_2011": pop_val,
                "census_year": CENSUS_YEAR,
                "source_label": "Census of India 2011 (Imported Official CSV)",
                "source_url": CENSUS_TABLES_URL,
                "is_historical_baseline": True,
                "import_method": f"csv_import:{imported_by}",
                "note": low_row.get("note") or "Imported via Census CSV upload",
                "cached_at": now_iso,
            }
            imported += 1
        _CACHE["last_cached_at"] = now_iso
        try:
            CACHE_FILE.write_text(json.dumps(_CACHE, indent=2), encoding="utf-8")
        except Exception:
            pass
    return {"imported_count": imported, "total_cached": len(_CACHE["records"]), "last_cached_at": now_iso}

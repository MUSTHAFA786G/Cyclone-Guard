"""Central data ingestion status & provenance registry for CycloneGuard.

Every dataset is tagged honestly with:
  - source
  - last_updated timestamp
  - data_category
  - classification: OFFICIAL | DERIVED | ESTIMATED | SYNTHETIC | UNAVAILABLE
  - quality_status
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from db import get_db_status
from imd_api import imd_client
from state_district_service import get_coverage_summary


def get_ingestion_registry() -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    imd = imd_client.status()
    imd_live = bool(imd.get("credentials_configured") and imd.get("last_success_by_endpoint"))
    db = get_db_status()
    geo = get_coverage_summary()

    datasets: list[dict[str, Any]] = [
        {
            "key": "imd_cyclone_track",
            "label": "IMD Cyclone Track",
            "source": f"{imd['base_url']}/api/v1/cyclonetrack" if imd_live else "Synthetic / Historical Replay (Demo Mode)",
            "last_updated": imd["last_success_by_endpoint"].get("cyclone_track") or now_iso,
            "data_category": "cyclone_track",
            "classification": "OFFICIAL" if imd_live else "SYNTHETIC",
            "quality_status": "live_verified" if imd_live else "fallback_demo_401_credentials_required",
        },
        {
            "key": "imd_forecast_cone",
            "label": "Forecast Trajectory & Uncertainty Cone",
            "source": f"{imd['base_url']}/api/v1/cyclonecone" if imd_live else "Derived from Scenario Forecast Radii",
            "last_updated": imd["last_success_by_endpoint"].get("cyclone_cone") or now_iso,
            "data_category": "forecast_cone",
            "classification": "OFFICIAL" if "cyclone_cone" in imd["last_success_by_endpoint"] else "DERIVED",
            "quality_status": "live_verified" if "cyclone_cone" in imd["last_success_by_endpoint"] else "derived_from_demo_radii",
        },
        {
            "key": "imd_wind_warning",
            "label": "Cyclone Wind Warnings",
            "source": f"{imd['base_url']}/api/v1/cyclonewindwarning" if "cyclone_wind_warning" in imd["last_success_by_endpoint"] else "Parametric Radial Decay Estimate",
            "last_updated": imd["last_success_by_endpoint"].get("cyclone_wind_warning") or now_iso,
            "data_category": "wind_warning",
            "classification": "OFFICIAL" if "cyclone_wind_warning" in imd["last_success_by_endpoint"] else "ESTIMATED",
            "quality_status": "live_verified" if "cyclone_wind_warning" in imd["last_success_by_endpoint"] else "model_estimated_not_official",
        },
        {
            "key": "rainfall_forecast",
            "label": "Rainfall Forecast Exposure",
            "source": "Scenario Rainfall Attenuation Estimate (No Live IMD Key)",
            "last_updated": now_iso,
            "data_category": "rainfall",
            "classification": "ESTIMATED",
            "quality_status": "demo_model_estimate",
        },
        {
            "key": "imd_district_warnings",
            "label": "Official District Warnings",
            "source": f"{imd['base_url']}/api/v1/districtwarning",
            "last_updated": imd["last_success_by_endpoint"].get("district_warning"),
            "data_category": "district_warnings",
            "classification": "OFFICIAL" if "district_warning" in imd["last_success_by_endpoint"] else "UNAVAILABLE",
            "quality_status": "live_verified" if "district_warning" in imd["last_success_by_endpoint"] else "401_unauthorized_ip_whitelist_required",
        },
        {
            "key": "geo_boundaries",
            "label": f"State & District Boundaries ({geo['state_count']} states / {geo['district_count']} districts)",
            "source": geo["boundary_source"],
            "last_updated": now_iso,
            "data_category": "geographic_boundaries",
            "classification": "DERIVED",
            "quality_status": "bundled_simplified_geojson",
        },
        {
            "key": "village_populations",
            "label": "Village Population & Vulnerability Estimates",
            "source": "District-Anchored Synthetic Demo Settlements + Mangaluru Demo Dataset",
            "last_updated": now_iso,
            "data_category": "population",
            "classification": "SYNTHETIC",
            "quality_status": "demo_only_not_census_verified",
        },
        {
            "key": "road_network",
            "label": "Evacuation Road Network & Bridges",
            "source": "Mangaluru Local NetworkX Graph (33 segments, 5 junctions)",
            "last_updated": now_iso,
            "data_category": "road_network",
            "classification": "DERIVED",
            "quality_status": "demo_graph_ready",
        },
        {
            "key": "shelter_inventory",
            "label": "Shelter Locations & Capacities",
            "source": "Synthetic Demonstration Shelter Inventory (Local + Multi-State)",
            "last_updated": now_iso,
            "data_category": "shelter_inventory",
            "classification": "SYNTHETIC",
            "quality_status": "demo_only_verify_with_state_authority",
        },
        {
            "key": "relief_inventory",
            "label": "Relief Supply Stock Inventory",
            "source": f"Supabase ({db['mode']})" if db["supabase_read_configured"] else "Local Synthetic Fallback Inventory",
            "last_updated": now_iso,
            "data_category": "relief_inventory",
            "classification": "SYNTHETIC",
            "quality_status": "supabase_read_active" if db["supabase_read_configured"] else "local_demo_fallback",
        },
    ]

    return {
        "generated_at": now_iso,
        "dataset_count": len(datasets),
        "official_live_count": sum(1 for d in datasets if d["classification"] == "OFFICIAL"),
        "derived_count": sum(1 for d in datasets if d["classification"] == "DERIVED"),
        "estimated_count": sum(1 for d in datasets if d["classification"] == "ESTIMATED"),
        "synthetic_count": sum(1 for d in datasets if d["classification"] == "SYNTHETIC"),
        "unavailable_count": sum(1 for d in datasets if d["classification"] == "UNAVAILABLE"),
        "datasets": datasets,
    }

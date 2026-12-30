"""Server-side Supabase PostgreSQL repository with automatic local JSON fallback.

Uses Python standard library (urllib.request) against Supabase PostgREST so no extra
heavy client dependency is required. SUPABASE_SERVICE_ROLE_KEY stays strictly on the
backend and is NEVER returned to or exposed in frontend code.
"""

from __future__ import annotations

import json
import logging
import os
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from data import SHELTERS

logger = logging.getLogger("cycloneguard.db")

LOCAL_RUNS_FILE = Path(__file__).parent / "local_runs.json"

PERSISTENT_RBAC_TABLES = [
    "audit_logs",
    "verified_overrides",
    "field_reports",
    "interstate_requests",
    "operational_requests",
    "pending_accounts",
    "verified_road_status",
]

LOCAL_INVENTORY: list[dict[str, Any]] = [
    {"shelter_id": "s-kankanady", "item_key": "water_liters", "item_label": "Potable Water", "unit": "L", "stock_quantity": 14000, "required_quantity": 12000},
    {"shelter_id": "s-kankanady", "item_key": "food_meals", "item_label": "Ready-to-Eat Meals", "unit": "meals", "stock_quantity": 9000, "required_quantity": 8000},
    {"shelter_id": "s-kadri", "item_key": "water_liters", "item_label": "Potable Water", "unit": "L", "stock_quantity": 15000, "required_quantity": 13200},
    {"shelter_id": "s-kadri", "item_key": "medical_kits", "item_label": "ORS & Basic Med Kits", "unit": "kits", "stock_quantity": 250, "required_quantity": 210},
    {"shelter_id": "s-bondel", "item_key": "water_liters", "item_label": "Potable Water", "unit": "L", "stock_quantity": 11000, "required_quantity": 11800},
    {"shelter_id": "s-konaje", "item_key": "water_liters", "item_label": "Potable Water", "unit": "L", "stock_quantity": 18000, "required_quantity": 15000},
    {"shelter_id": "s-deralakatte", "item_key": "medical_kits", "item_label": "ORS & Basic Med Kits", "unit": "kits", "stock_quantity": 300, "required_quantity": 190},
    {"shelter_id": "s-nitk", "item_key": "food_meals", "item_label": "Ready-to-Eat Meals", "unit": "meals", "stock_quantity": 10500, "required_quantity": 9200},
]

LOCAL_EVENTS: list[dict[str, Any]] = [
    {
        "id": "evt-cyclone-karavali",
        "event_type": "cyclone_advisory",
        "severity": "critical",
        "title": "Cyclone Karavali (Demo) Landfall Watch",
        "description": "Simulated VSCS approaching Mangaluru coast with peak winds 135 km/h and 2.8m surge risk.",
        "active": True,
        "created_at": datetime.now(timezone.utc).isoformat(),
    },
    {
        "id": "evt-netravati-advisory",
        "event_type": "evacuation_alert",
        "severity": "warning",
        "title": "Bridge Wind-Gust Advisory: NH-66 Netravati",
        "description": "Demo pre-positioning advisory for high-profile vehicles ahead of storm surge.",
        "road_id": "r-netravati-bridge",
        "active": True,
        "created_at": datetime.now(timezone.utc).isoformat(),
    },
]


def _supabase_url() -> str:
    return os.getenv("SUPABASE_URL", "").strip().rstrip("/")


def _service_key() -> str:
    return os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()


def _anon_key() -> str:
    return os.getenv("SUPABASE_ANON_KEY", "").strip()


def is_supabase_write_configured() -> bool:
    return bool(_supabase_url() and _service_key())


def is_supabase_read_configured() -> bool:
    return bool(_supabase_url() and (_service_key() or _anon_key()))


def get_db_status() -> dict[str, Any]:
    """Return safe database capability metadata (never exposes URLs or keys)."""
    return {
        "mode": "supabase" if is_supabase_read_configured() else "local_json_fallback",
        "supabase_read_configured": is_supabase_read_configured(),
        "supabase_write_configured": is_supabase_write_configured(),
        "tables": [
            "villages",
            "shelters",
            "roads",
            "evacuation_assignments",
            "relief_inventory",
            "disaster_events",
            "optimization_runs",
        ],
        "persistent_rbac_tables": list(PERSISTENT_RBAC_TABLES),
    }


def _rest_request(
    method: str,
    path: str,
    body: Any = None,
    require_write: bool = False,
    prefer: str | None = None,
    timeout: float = 6.0,
) -> Any:
    url = _supabase_url()
    key = _service_key() if require_write else (_service_key() or _anon_key())
    if not url or not key:
        raise RuntimeError("Supabase not configured")

    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    elif method in ("POST", "PATCH"):
        headers["Prefer"] = "return=representation"

    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{url}/rest/v1/{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def select_rows(table: str, query: str = "", require_write: bool = True) -> list[dict[str, Any]]:
    """Fetch rows from a Supabase table. Defaults to service_role for locked-down RBAC tables."""
    if require_write and not is_supabase_write_configured():
        return []
    if not require_write and not is_supabase_read_configured():
        return []
    suffix = f"?{query}" if query else "?select=*"
    rows = _rest_request("GET", f"{table}{suffix}", require_write=require_write)
    return rows if isinstance(rows, list) else []


def upsert_rows(table: str, rows: list[dict[str, Any]], on_conflict: str) -> bool:
    """Idempotently upsert one or more rows via PostgREST merge-duplicates."""
    if not rows or not is_supabase_write_configured():
        return False
    q = urllib.parse.urlencode({"on_conflict": on_conflict})
    try:
        _rest_request(
            "POST",
            f"{table}?{q}",
            body=rows,
            require_write=True,
            prefer="resolution=merge-duplicates,return=minimal",
        )
        return True
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase upsert failed for %s: %s", table, type(exc).__name__)
        return False


def persist_audit_log(entry: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "id": str(entry["id"]),
        "timestamp": entry.get("timestamp") or datetime.now(timezone.utc).isoformat(),
        "actor_id": entry.get("actor_id"),
        "actor_email": entry.get("actor_email"),
        "actor_role": entry.get("actor_role"),
        "action": str(entry.get("action") or "EVENT"),
        "resource": entry.get("resource"),
        "state": entry.get("state"),
        "district": entry.get("district"),
        "detail": {"message": entry.get("detail", "")}
        if isinstance(entry.get("detail"), str)
        else (entry.get("detail") or {}),
    }
    return upsert_rows("audit_logs", [row], on_conflict="id")


def fetch_audit_logs(limit: int = 200) -> list[dict[str, Any]]:
    try:
        rows = select_rows(
            "audit_logs",
            f"select=*&order=timestamp.desc&limit={int(limit)}",
            require_write=True,
        )
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for audit_logs: %s", type(exc).__name__)
        return []
    out: list[dict[str, Any]] = []
    for r in rows:
        det = r.get("detail")
        if isinstance(det, dict) and set(det.keys()) == {"message"}:
            det = det["message"]
        out.append({
            "id": r["id"],
            "timestamp": r.get("timestamp"),
            "actor_id": r.get("actor_id"),
            "actor_email": r.get("actor_email"),
            "actor_role": r.get("actor_role"),
            "state": r.get("state"),
            "district": r.get("district"),
            "action": r.get("action"),
            "resource": r.get("resource"),
            "detail": det,
        })
    return out


def persist_field_report(rec: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "id": str(rec["id"]),
        "status": str(rec.get("status") or "pending_review"),
        "state": rec.get("state"),
        "district": rec.get("district"),
        "payload": rec,
        "created_at": rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
        "updated_at": rec.get("reviewed_at") or rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
    }
    return upsert_rows("field_reports", [row], on_conflict="id")


def fetch_field_reports() -> list[dict[str, Any]]:
    try:
        rows = select_rows("field_reports", "select=payload&order=created_at.desc", require_write=True)
        return [r["payload"] for r in rows if isinstance(r.get("payload"), dict)]
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for field_reports: %s", type(exc).__name__)
        return []


def persist_interstate_request(rec: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "id": str(rec["id"]),
        "status": str(rec.get("status") or "PENDING"),
        "origin_state": rec.get("requesting_state"),
        "dest_state": rec.get("preferred_dest_state"),
        "payload": rec,
        "created_at": rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
        "updated_at": rec.get("reviewed_at") or rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
    }
    return upsert_rows("interstate_requests", [row], on_conflict="id")


def fetch_interstate_requests() -> list[dict[str, Any]]:
    try:
        rows = select_rows("interstate_requests", "select=payload&order=created_at.desc", require_write=True)
        return [r["payload"] for r in rows if isinstance(r.get("payload"), dict)]
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for interstate_requests: %s", type(exc).__name__)
        return []


def persist_operational_request(rec: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "id": str(rec["id"]),
        "status": str(rec.get("status") or "PENDING"),
        "state": rec.get("requesting_state"),
        "district": rec.get("requesting_district"),
        "payload": rec,
        "created_at": rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
        "updated_at": rec.get("reviewed_at") or rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
    }
    return upsert_rows("operational_requests", [row], on_conflict="id")


def fetch_operational_requests() -> list[dict[str, Any]]:
    try:
        rows = select_rows("operational_requests", "select=payload&order=created_at.desc", require_write=True)
        return [r["payload"] for r in rows if isinstance(r.get("payload"), dict)]
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for operational_requests: %s", type(exc).__name__)
        return []


def persist_pending_account(rec: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "id": str(rec["id"]),
        "email": str(rec.get("email") or "").strip().lower(),
        "status": str(rec.get("status") or "PENDING_APPROVAL"),
        "payload": rec,
        "created_at": rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
        "updated_at": rec.get("reviewed_at") or rec.get("created_at") or datetime.now(timezone.utc).isoformat(),
    }
    return upsert_rows("pending_accounts", [row], on_conflict="id")


def fetch_pending_accounts() -> list[dict[str, Any]]:
    try:
        rows = select_rows("pending_accounts", "select=payload&order=created_at.desc", require_write=True)
        return [r["payload"] for r in rows if isinstance(r.get("payload"), dict)]
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for pending_accounts: %s", type(exc).__name__)
        return []


def persist_verified_road_status(rec: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "road_key": str(rec["key"]),
        "status": str(rec.get("status") or "UNKNOWN"),
        "state": rec.get("state"),
        "district": rec.get("district"),
        "payload": rec,
        "updated_at": rec.get("verified_at") or datetime.now(timezone.utc).isoformat(),
    }
    return upsert_rows("verified_road_status", [row], on_conflict="road_key")


def fetch_verified_road_statuses() -> list[dict[str, Any]]:
    try:
        rows = select_rows("verified_road_status", "select=payload&order=updated_at.desc", require_write=True)
        return [r["payload"] for r in rows if isinstance(r.get("payload"), dict)]
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for verified_road_status: %s", type(exc).__name__)
        return []


def persist_verified_override(entity_type: str, entity_id: str, payload: dict[str, Any]) -> bool:
    if not is_supabase_write_configured():
        return False
    row = {
        "entity_type": entity_type,
        "entity_id": entity_id,
        "payload": payload,
        "updated_at": payload.get("timestamp") or datetime.now(timezone.utc).isoformat(),
    }
    return upsert_rows("verified_overrides", [row], on_conflict="entity_type,entity_id")


def fetch_verified_overrides() -> list[dict[str, Any]]:
    try:
        return select_rows(
            "verified_overrides",
            "select=entity_type,entity_id,payload,updated_at",
            require_write=True,
        )
    except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as exc:
        logger.warning("Supabase read failed for verified_overrides: %s", type(exc).__name__)
        return []


def upsert_optimization_run(run_payload: dict[str, Any], deterministic_id: str | None = None) -> bool:
    """Idempotently upsert an optimization_runs record (used by migration script)."""
    if not is_supabase_write_configured():
        return False
    row = dict(run_payload)
    if deterministic_id:
        row["id"] = deterministic_id
    return upsert_rows("optimization_runs", [row], on_conflict="id")


def _load_local_runs() -> list[dict[str, Any]]:
    if not LOCAL_RUNS_FILE.exists():
        return []
    try:
        return json.loads(LOCAL_RUNS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _write_local_runs(runs: list[dict[str, Any]]) -> None:
    LOCAL_RUNS_FILE.write_text(json.dumps(runs[:25], indent=2), encoding="utf-8")


def list_runs(limit: int = 12) -> dict[str, Any]:
    if is_supabase_read_configured():
        try:
            rows = _rest_request(
                "GET",
                f"optimization_runs?select=id,scenario_name,solver_used,demand_multiplier,closed_road_ids,flooded_road_ids,total_evac_target,total_assigned,total_unassigned,avg_travel_min,max_travel_min,compute_time_ms,created_at&order=created_at.desc&limit={int(limit)}",
            )
            if rows:
                return {"storage": "supabase", "runs": rows}
        except (urllib.error.URLError, TimeoutError, RuntimeError):
            pass

    return {"storage": "local", "runs": _load_local_runs()[:limit]}


def save_run(run_payload: dict[str, Any], assignments: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Persist an optimization run (and normalized child assignment rows) via server-side Supabase or local JSON."""
    if is_supabase_write_configured():
        try:
            inserted = _rest_request("POST", "optimization_runs", body=run_payload, require_write=True)
            row = inserted[0] if isinstance(inserted, list) and inserted else inserted
            run_id = row["id"]

            if assignments:
                child_rows = [
                    {
                        "run_id": run_id,
                        "village_id": a["village_id"],
                        "shelter_id": a["shelter_id"],
                        "evacuees": int(a["evacuees"]),
                        "distance_km": float(a["distance_km"]),
                        "travel_min": float(a["travel_min"]),
                        "risk_score": float(a.get("risk_score", 0.0)),
                        "uses_flooded": bool(a.get("uses_flooded", False)),
                        "road_ids": a.get("road_ids", []),
                    }
                    for a in assignments
                ]
                _rest_request("POST", "evacuation_assignments", body=child_rows, require_write=True)

            return {"storage": "supabase", "record": row}
        except (urllib.error.URLError, TimeoutError, RuntimeError, KeyError):
            pass

    record = {
        "id": str(uuid.uuid4()),
        **run_payload,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    runs = _load_local_runs()
    runs.insert(0, record)
    _write_local_runs(runs)
    return {"storage": "local", "record": record}


def list_events(limit: int = 20) -> dict[str, Any]:
    if is_supabase_read_configured():
        try:
            rows = _rest_request(
                "GET",
                f"disaster_events?select=*&active=eq.true&order=created_at.desc&limit={int(limit)}",
            )
            return {"storage": "supabase", "events": rows or []}
        except (urllib.error.URLError, TimeoutError, RuntimeError):
            pass
    return {"storage": "local", "events": LOCAL_EVENTS[:limit]}


def list_inventory() -> dict[str, Any]:
    if is_supabase_read_configured():
        try:
            rows = _rest_request("GET", "relief_inventory?select=*&order=shelter_id.asc")
            return {"storage": "supabase", "items": rows or []}
        except (urllib.error.URLError, TimeoutError, RuntimeError):
            pass
    shelter_names = {s["id"]: s["name"] for s in SHELTERS}
    enriched = [
        {**item, "shelter_name": shelter_names.get(item["shelter_id"], item["shelter_id"])}
        for item in LOCAL_INVENTORY
    ]
    return {"storage": "local", "items": enriched}

"""Idempotent one-shot migration of local CycloneGuard JSON & seeded state to Supabase Postgres.

Usage (requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env or environment):
  cd backend && python migrate_local_to_supabase.py

Never invents credentials, never prints secret values or user emails, and uses
PostgREST merge-duplicates (on_conflict) so re-running never creates duplicates.
"""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auth_service
import db
import sync_service

_RUN_UUID_NS = uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8")


def main() -> int:
    if not db.is_supabase_write_configured():
        print(
            "ABORT: Missing required backend environment variable(s): "
            "SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. "
            "Set SUPABASE_SERVICE_ROLE_KEY in backend/.env (never in frontend/ or GitHub) and re-run."
        )
        return 2

    counts = {
        "optimization_runs": 0,
        "audit_logs": 0,
        "verified_overrides": 0,
        "field_reports": 0,
        "interstate_requests": 0,
        "operational_requests": 0,
        "pending_accounts": 0,
        "verified_road_status": 0,
    }

    # 1. local_runs.json -> public.optimization_runs (deterministic UUIDv5)
    local_runs_file = BASE_DIR / "local_runs.json"
    if local_runs_file.exists():
        runs = json.loads(local_runs_file.read_text(encoding="utf-8"))
        for r in runs:
            det_id = str(uuid.uuid5(_RUN_UUID_NS, str(r.get("id", r.get("scenario_name", "")))))
            payload = {
                "scenario_name": r["scenario_name"],
                "solver_used": r["solver_used"],
                "demand_multiplier": float(r.get("demand_multiplier", 1.0)),
                "risk_weight": float(r.get("risk_weight", 1.0)),
                "closed_road_ids": r.get("closed_road_ids", []),
                "flooded_road_ids": r.get("flooded_road_ids", []),
                "total_evac_target": int(r.get("total_evac_target", 0)),
                "total_assigned": int(r.get("total_assigned", 0)),
                "total_unassigned": int(r.get("total_unassigned", 0)),
                "avg_travel_min": float(r.get("avg_travel_min", 0.0)),
                "max_travel_min": float(r.get("max_travel_min", 0.0)),
                "compute_time_ms": float(r.get("compute_time_ms", 0.0)),
                "created_at": r.get("created_at"),
            }
            if db.upsert_optimization_run(payload, deterministic_id=det_id):
                counts["optimization_runs"] += 1

    # 2. audit_log.json -> public.audit_logs
    audit_file = BASE_DIR / "audit_log.json"
    if audit_file.exists():
        audits = json.loads(audit_file.read_text(encoding="utf-8"))
        for entry in audits:
            if entry.get("id") and db.persist_audit_log(entry):
                counts["audit_logs"] += 1

    # 3. verified overrides -> public.verified_overrides
    ov = sync_service.get_verified_overrides_snapshot()
    for etype in ("villages", "shelters", "inventory"):
        for eid, payload in ov.get(etype, {}).items():
            if db.persist_verified_override(etype, str(eid), payload):
                counts["verified_overrides"] += 1

    # 4. seeded/active workflow records -> Supabase
    for rec in auth_service._FIELD_REPORTS:
        if db.persist_field_report(rec):
            counts["field_reports"] += 1
    for rec in auth_service._INTERSTATE_REQUESTS:
        if db.persist_interstate_request(rec):
            counts["interstate_requests"] += 1
    for rec in auth_service._OPERATIONAL_REQUESTS:
        if db.persist_operational_request(rec):
            counts["operational_requests"] += 1
    for rec in auth_service._PENDING_ACCOUNTS.values():
        if db.persist_pending_account(rec):
            counts["pending_accounts"] += 1
    for rec in auth_service._VERIFIED_ROAD_STATUS.values():
        if db.persist_verified_road_status(rec):
            counts["verified_road_status"] += 1

    print("MIGRATION_COUNTS:", json.dumps(counts))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

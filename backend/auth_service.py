"""Hierarchical Role-Based Access Control (RBAC), authentication & audit logging.

Uses Python standard library only (no heavy external auth dependencies):
  - Password hashing: hashlib.scrypt with unique 16-byte random salt per user
  - Timing-safe verification: hmac.compare_digest
  - Signed session tokens: HMAC-SHA256 signed base64url JSON payload with expiry
  - Server-side revocation set on logout
  - Persistent local JSON audit log fallback (backend/audit_log.json)

Roles:
  - SUPER_ADMIN:        all 10 states, user/role management, global config, all logs
  - STATE_AUTHORITY:    assigned state only, manage district/field users in own state
  - DISTRICT_AUTHORITY: assigned state + district only, approve district field reports
  - FIELD_OFFICER:      assigned operational locations, submit verified field updates
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import Header, HTTPException

from db import (
    fetch_audit_logs,
    fetch_field_reports,
    fetch_interstate_requests,
    fetch_operational_requests,
    fetch_pending_accounts,
    fetch_verified_road_statuses,
    is_supabase_write_configured,
    persist_audit_log,
    persist_field_report,
    persist_interstate_request,
    persist_operational_request,
    persist_pending_account,
    persist_verified_road_status,
)

VALID_ROLES = ("SUPER_ADMIN", "STATE_AUTHORITY", "DISTRICT_AUTHORITY", "FIELD_OFFICER")
ROLE_LEVEL = {
    "FIELD_OFFICER": 1,
    "DISTRICT_AUTHORITY": 2,
    "STATE_AUTHORITY": 3,
    "SUPER_ADMIN": 4,
}

_AUTH_SECRET = os.getenv("AUTH_SECRET_KEY", "").strip() or secrets.token_hex(32)
_TOKEN_TTL_S = max(300, int(os.getenv("AUTH_TOKEN_TTL_SECONDS", "28800") or 28800))
_DEMO_PASSWORD = os.getenv("DEMO_USER_PASSWORD", "Demo@2026!")

# Exclusive CEO / Super Admin configured strictly via backend environment variables
# Fail-closed: if CEO_EMAIL or CEO_PASSWORD_HASH is unset, no CEO login is accepted.
_CEO_EMAIL = os.getenv("CEO_EMAIL", "").strip().lower()
_CEO_PASSWORD_HASH = os.getenv("CEO_PASSWORD_HASH", "").strip()
_CEO_NAME = os.getenv("CEO_NAME", "Chief Executive Officer").strip() or "Chief Executive Officer"

# Sliding-window login rate limiter (5 failed attempts / 5 min -> 429 lockout)
_LOGIN_WINDOW_S = 300
_LOGIN_MAX_FAILURES = 5
_FAILED_LOGINS: dict[str, list[float]] = {}

AUDIT_FILE = Path(__file__).parent / "audit_log.json"
_LOCK = threading.Lock()
_REVOKED_TOKENS: set[str] = set()
_FIELD_REPORTS: list[dict[str, Any]] = []
_PENDING_ACCOUNTS: dict[str, dict[str, Any]] = {}
_INTERSTATE_REQUESTS: list[dict[str, Any]] = []
_OPERATIONAL_REQUESTS: list[dict[str, Any]] = []
_VERIFIED_ROAD_STATUS: dict[str, dict[str, Any]] = {}
_EVENT_VERSION: int = 1
_LAST_EVENT_AT: str = datetime.now(timezone.utc).isoformat()
_LAST_EVENT_NOTE: str = "System initialized"


def bump_event_version(note: str = "") -> int:
    global _EVENT_VERSION, _LAST_EVENT_AT, _LAST_EVENT_NOTE
    with _LOCK:
        _EVENT_VERSION += 1
        _LAST_EVENT_AT = datetime.now(timezone.utc).isoformat()
        if note:
            _LAST_EVENT_NOTE = note[:160]
        return _EVENT_VERSION


def get_event_pulse_meta() -> dict[str, Any]:
    with _LOCK:
        return {
            "event_version": _EVENT_VERSION,
            "last_event_at": _LAST_EVENT_AT,
            "last_event_note": _LAST_EVENT_NOTE,
        }


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]{3,40}$")

from state_district_service import STATE_IDS as _ALL_STATE_IDS, TARGET_STATES as _ALL_TARGET_STATES, UNION_TERRITORIES_8 as _UTS_8

# Canonical state/UT IDs ensuring Andhra Pradesh (IN-AP) & Telangana (IN-TG) are strictly separate
_CANONICAL_STATE_ID: dict[str, str] = {k.lower(): v for k, v in _ALL_STATE_IDS.items()}

_DIST_NORM_ALIAS: dict[str, str] = {
    "mangaluru": "dakshina kannada",
    "kachchh": "kutch",
    "baleshwar": "balasore",
    "kanniyakumari": "kanyakumari",
    "thoothukudi": "thoothukkudi",
    "nellore": "sri potti sriramulu nellore",
}


def _norm_dist(name: str | None) -> str:
    low = (name or "").strip().lower()
    return _DIST_NORM_ALIAS.get(low, low)


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt_bytes = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_bytes,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt_bytes.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt_hex, hash_hex = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt_bytes = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt_bytes,
            n=2**14,
            r=8,
            p=1,
            dklen=32,
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def create_session_token(user: dict[str, Any]) -> tuple[str, int]:
    exp = int(time.time()) + _TOKEN_TTL_S
    payload = {
        "jti": uuid.uuid4().hex,
        "sub": user["id"],
        "email": user["email"],
        "role": user["role"],
        "state": user.get("state"),
        "district": user.get("district"),
        "exp": exp,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    body = _b64url(raw)
    sig = hmac.new(_AUTH_SECRET.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    return f"{body}.{_b64url(sig)}", exp


def verify_session_token(token: str) -> dict[str, Any]:
    if not token or "." not in token:
        raise HTTPException(status_code=401, detail="Invalid authentication token.")
    body, sig_b64 = token.split(".", 1)
    expected_sig = hmac.new(_AUTH_SECRET.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    if not hmac.compare_digest(_b64url(expected_sig), sig_b64):
        raise HTTPException(status_code=401, detail="Invalid token signature.")
    try:
        payload = json.loads(_b64url_decode(body).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Malformed authentication token.") from exc
    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    if payload.get("jti") in _REVOKED_TOKENS:
        raise HTTPException(status_code=401, detail="Session has been signed out.")
    return payload


def _build_demo_users() -> dict[str, dict[str, Any]]:
    # Separate non-CEO administrator demo accounts only (hashed with salted scrypt).
    # CEO / SUPER_ADMIN is NEVER included here — it exists solely via CEO_EMAIL + CEO_PASSWORD_HASH env vars.
    defs = [
        {
            "id": "u-state-ka",
            "username": "karnataka",
            "email": "karnataka@cycloneguard.demo",
            "name": "Karnataka State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Karnataka",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "karavali_demo",
            "jurisdiction_label": "Karnataka (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-dist-mangaluru",
            "username": "mangaluru",
            "email": "mangaluru@cycloneguard.demo",
            "name": "Mangaluru District Authority",
            "role": "DISTRICT_AUTHORITY",
            "state": "Karnataka",
            "district": "Dakshina Kannada",
            "shelter_ids": [],
            "default_scenario": "karavali_demo",
            "jurisdiction_label": "Dakshina Kannada, Karnataka",
            "demo_pw": os.getenv("DEMO_DISTRICT_PASSWORD", "District@123"),
        },
        {
            "id": "u-state-od",
            "username": "odisha",
            "email": "odisha@cycloneguard.demo",
            "name": "Odisha State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Odisha",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "odisha_coastal",
            "jurisdiction_label": "Odisha (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-dist-puri",
            "username": "puri",
            "email": "puri@cycloneguard.demo",
            "name": "Puri District Authority",
            "role": "DISTRICT_AUTHORITY",
            "state": "Odisha",
            "district": "Puri",
            "shelter_ids": [],
            "default_scenario": "odisha_coastal",
            "jurisdiction_label": "Puri, Odisha",
            "demo_pw": os.getenv("DEMO_DISTRICT_PASSWORD", "District@123"),
        },
        {
            "id": "u-state-ap",
            "username": "andhrapradesh",
            "email": "andhrapradesh@cycloneguard.demo",
            "name": "Andhra Pradesh State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Andhra Pradesh",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "andhra_pradesh",
            "jurisdiction_label": "Andhra Pradesh (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-dist-krishna",
            "username": "krishna",
            "email": "krishna@cycloneguard.demo",
            "name": "Krishna District Authority",
            "role": "DISTRICT_AUTHORITY",
            "state": "Andhra Pradesh",
            "district": "Krishna",
            "shelter_ids": [],
            "default_scenario": "andhra_pradesh",
            "jurisdiction_label": "Krishna, Andhra Pradesh",
            "demo_pw": os.getenv("DEMO_DISTRICT_PASSWORD", "District@123"),
        },
        {
            "id": "u-state-gj",
            "username": "gujarat",
            "email": "gujarat@cycloneguard.demo",
            "name": "Gujarat State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Gujarat",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "gujarat_replay",
            "jurisdiction_label": "Gujarat (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-dist-kachchh",
            "username": "kachchh",
            "email": "kachchh@cycloneguard.demo",
            "name": "Kachchh District Authority",
            "role": "DISTRICT_AUTHORITY",
            "state": "Gujarat",
            "district": "Kachchh",
            "shelter_ids": [],
            "default_scenario": "gujarat_replay",
            "jurisdiction_label": "Kachchh, Gujarat",
            "demo_pw": os.getenv("DEMO_DISTRICT_PASSWORD", "District@123"),
        },
        {
            "id": "u-field-mangaluru",
            "username": "field",
            "email": "field.mangaluru@cycloneguard.demo",
            "name": "Field / Relief Officer (Mangaluru)",
            "role": "FIELD_OFFICER",
            "state": "Karnataka",
            "district": "Dakshina Kannada",
            "shelter_ids": ["s-kankanady", "s-kadri"],
            "default_scenario": "karavali_demo",
            "jurisdiction_label": "Dakshina Kannada (Kankanady & Kadri Hubs)",
            "demo_pw": os.getenv("DEMO_FIELD_PASSWORD", "Field@123"),
        },
        {
            "id": "u-state-mh",
            "username": "maharashtra",
            "email": "maharashtra@cycloneguard.demo",
            "name": "Maharashtra State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Maharashtra",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "maharashtra_mumbai",
            "jurisdiction_label": "Maharashtra (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-state-ga",
            "username": "goa",
            "email": "goa@cycloneguard.demo",
            "name": "Goa State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Goa",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "goa_coastal",
            "jurisdiction_label": "Goa (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-state-kl",
            "username": "kerala",
            "email": "kerala@cycloneguard.demo",
            "name": "Kerala State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Kerala",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "kerala_coastal",
            "jurisdiction_label": "Kerala (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-state-tn",
            "username": "tamilnadu",
            "email": "tamilnadu@cycloneguard.demo",
            "name": "Tamil Nadu State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Tamil Nadu",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "tamil_nadu",
            "jurisdiction_label": "Tamil Nadu (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-state-tg",
            "username": "telangana",
            "email": "telangana@cycloneguard.demo",
            "name": "Telangana State Authority",
            "role": "STATE_AUTHORITY",
            "state": "Telangana",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "telangana_inland",
            "jurisdiction_label": "Telangana (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
        {
            "id": "u-state-wb",
            "username": "westbengal",
            "email": "westbengal@cycloneguard.demo",
            "name": "West Bengal State Authority",
            "role": "STATE_AUTHORITY",
            "state": "West Bengal",
            "district": None,
            "shelter_ids": [],
            "default_scenario": "west_bengal_delta",
            "jurisdiction_label": "West Bengal (All Districts)",
            "demo_pw": os.getenv("DEMO_STATE_PASSWORD", "State@123"),
        },
    ]
    users: dict[str, dict[str, Any]] = {}
    existing_states: set[str] = set()
    state_pw = os.getenv("DEMO_STATE_PASSWORD", "State@123")
    for d in defs:
        pw = d.pop("demo_pw")
        if d["role"] == "STATE_AUTHORITY" and d.get("state"):
            existing_states.add(d["state"])
        users[d["id"]] = {
            **d,
            "is_demo_account": True,
            "password_hash": hash_password(pw),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

    # Auto-provision separate State / UT Authority demo accounts for ALL remaining 28 States + 8 UTs!
    for entity in _ALL_TARGET_STATES:
        if entity in existing_states:
            continue
        code = _ALL_STATE_IDS.get(entity, "IN-XX").lower()
        uname = "".join(ch for ch in entity.lower() if ch.isalnum())
        if len(uname) > 22:
            uname = code.replace("-", "")
        uid = f"u-state-{code}"
        is_ut = entity in _UTS_8
        users[uid] = {
            "id": uid,
            "username": uname,
            "email": f"{uname}@cycloneguard.demo",
            "name": f"{entity} {'UT' if is_ut else 'State'} Authority",
            "role": "STATE_AUTHORITY",
            "state": entity,
            "district": None,
            "shelter_ids": [],
            "default_scenario": "multi_state_east_coast",
            "jurisdiction_label": f"{entity} (All Districts)",
            "is_demo_account": True,
            "password_hash": hash_password(state_pw),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    return users


_USERS: dict[str, dict[str, Any]] = _build_demo_users()


def sanitize_user(u: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in u.items() if k != "password_hash"}


def _get_ceo_account() -> dict[str, Any] | None:
    """Return the single designated CEO account strictly from backend env vars (fail-closed)."""
    ceo_email = os.getenv("CEO_EMAIL", "").strip().lower()
    ceo_hash = os.getenv("CEO_PASSWORD_HASH", "").strip()
    ceo_name = os.getenv("CEO_NAME", "Chief Executive Officer").strip() or "Chief Executive Officer"
    if not ceo_email or not ceo_hash.startswith("scrypt$"):
        return None
    return {
        "id": "u-ceo-designated",
        "username": ceo_email,
        "email": ceo_email,
        "name": ceo_name,
        "role": "SUPER_ADMIN",
        "is_ceo": True,
        "is_admin": True,
        "state": None,
        "district": None,
        "shelter_ids": [],
        "default_scenario": "karavali_demo",
        "jurisdiction_label": "All 28 States & 8 Union Territories (Exclusive ADMIN Access)",
        "is_demo_account": False,
        "password_hash": ceo_hash,
    }


def is_ceo_configured() -> bool:
    return _get_ceo_account() is not None


def get_ceo_config_status() -> dict[str, Any]:
    """Return safe CEO env-configuration status (var names only — NEVER values)."""
    missing: list[str] = []
    if not os.getenv("CEO_EMAIL", "").strip():
        missing.append("CEO_EMAIL")
    ceo_hash = os.getenv("CEO_PASSWORD_HASH", "").strip()
    if not ceo_hash:
        missing.append("CEO_PASSWORD_HASH")
    elif not ceo_hash.startswith("scrypt$"):
        missing.append("CEO_PASSWORD_HASH (must be scrypt$... format)")
    return {
        "ceo_configured": len(missing) == 0,
        "missing_env_vars": missing,
    }


def validate_password_strength(password: str) -> None:
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters long.")
    if not re.search(r"[A-Z]", password) or not re.search(r"[a-z]", password) or not re.search(r"\d", password):
        raise HTTPException(
            status_code=400,
            detail="Password must include at least one uppercase letter, one lowercase letter, and one number.",
        )


def register_pending_account(
    full_name: str,
    email: str,
    username: str,
    password: str,
    confirm_password: str,
    state: str,
    district: str,
    designation: str,
) -> dict[str, Any]:
    """Public registration creating strictly PENDING_APPROVAL records (no self-assigned roles)."""
    norm_email = email.strip().lower()
    norm_user = username.strip().lower()
    if not _EMAIL_RE.match(norm_email):
        raise HTTPException(status_code=400, detail="Please enter a valid official email address.")
    if not _USERNAME_RE.match(norm_user):
        raise HTTPException(status_code=400, detail="Username must be 3–40 characters (letters, numbers, ., _, -).")
    if password != confirm_password:
        raise HTTPException(status_code=400, detail="Password and confirm password do not match.")
    validate_password_strength(password)
    if not full_name.strip() or not state.strip() or not district.strip() or not designation.strip():
        raise HTTPException(status_code=400, detail="Full name, state, district, and designation are required.")

    ceo = _get_ceo_account()
    with _LOCK:
        # Check duplicate email/username across active users, pending accounts & CEO
        if ceo and (norm_email == ceo["email"] or norm_user == ceo["email"]):
            raise HTTPException(status_code=409, detail="An account with this email or username already exists.")
        for existing in list(_USERS.values()) + list(_PENDING_ACCOUNTS.values()):
            if existing["email"].lower() == norm_email:
                raise HTTPException(status_code=409, detail="An account with this email already exists.")
            if str(existing.get("username", "")).lower() == norm_user:
                raise HTTPException(status_code=409, detail="This username is already taken.")

        acc_id = f"pend-{uuid.uuid4().hex[:8]}"
        rec = {
            "id": acc_id,
            "full_name": full_name.strip(),
            "name": full_name.strip(),
            "email": norm_email,
            "username": norm_user,
            "state": state.strip(),
            "district": district.strip(),
            "designation": designation.strip(),
            "status": "PENDING_APPROVAL",
            "assigned_role": None,
            "reviewed_by": None,
            "reviewed_at": None,
            "password_hash": hash_password(password),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        _PENDING_ACCOUNTS[acc_id] = rec
        rec_copy = dict(rec)

    persist_pending_account(rec_copy)
    record_audit_event(
        None,
        "REGISTER_PENDING",
        acc_id,
        f"Registration requested by {norm_email} ({state} / {district})",
        state=state.strip(),
        district=district.strip(),
    )
    return sanitize_user(rec)


def list_pending_accounts_for_actor(actor: dict[str, Any]) -> list[dict[str, Any]]:
    if actor["role"] == "SUPER_ADMIN":
        return [sanitize_user(r) for r in _PENDING_ACCOUNTS.values()]
    if actor["role"] == "STATE_AUTHORITY":
        return [
            sanitize_user(r)
            for r in _PENDING_ACCOUNTS.values()
            if r["state"].lower() == (actor.get("state") or "").lower()
        ]
    raise HTTPException(status_code=403, detail="Only CEO or State Authority can view pending registrations.")


_STATE_DEFAULT_SCENARIO: dict[str, str] = {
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


def review_pending_account(
    actor: dict[str, Any],
    account_id: str,
    decision: str,
    role: str | None = None,
    state: str | None = None,
    district: str | None = None,
) -> dict[str, Any]:
    # Strict approval rule: ONLY CEO / SUPER_ADMIN may approve or reject user access requests.
    if actor["role"] != "SUPER_ADMIN":
        raise HTTPException(
            status_code=403,
            detail="Only Admin / CEO can approve or reject user access requests.",
        )
    with _LOCK:
        pending = _PENDING_ACCOUNTS.get(account_id)
        if not pending:
            raise HTTPException(status_code=404, detail="Pending access request not found.")
        if pending["status"] != "PENDING_APPROVAL":
            raise HTTPException(status_code=400, detail=f"Request already processed ({pending['status']}).")

        if decision == "reject":
            pending["status"] = "REJECTED"
            pending["reviewed_by"] = actor["email"]
            pending["reviewed_at"] = datetime.now(timezone.utc).isoformat()
            result = sanitize_user(pending)
        elif decision == "approve":
            chosen_role = (role or pending.get("requested_role") or "FIELD_OFFICER").upper().strip()
            if chosen_role in ("SUPER_ADMIN", "CEO"):
                raise HTTPException(status_code=403, detail="Forbidden: cannot assign CEO / Super Admin role.")
            if chosen_role not in ("STATE_AUTHORITY", "DISTRICT_AUTHORITY", "FIELD_OFFICER"):
                raise HTTPException(status_code=400, detail="Invalid role.")

            assigned_state = state or pending["state"]
            assigned_district = (
                (district or pending["district"])
                if chosen_role in ("DISTRICT_AUTHORITY", "FIELD_OFFICER")
                else None
            )
            uid = f"u-{uuid.uuid4().hex[:8]}"
            jurisdiction = (
                f"{assigned_district}, {assigned_state}"
                if assigned_district
                else f"{assigned_state} (All Districts)"
            )
            new_user = {
                "id": uid,
                "username": pending["username"],
                "email": pending["email"],
                "name": pending["full_name"],
                "role": chosen_role,
                "state": assigned_state,
                "district": assigned_district,
                "shelter_ids": [],
                "default_scenario": _STATE_DEFAULT_SCENARIO.get(assigned_state, "karavali_demo"),
                "jurisdiction_label": jurisdiction,
                "is_demo_account": False,
                "password_hash": pending["password_hash"],
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            _USERS[uid] = new_user
            pending["status"] = "APPROVED"
            pending["assigned_role"] = chosen_role
            pending["reviewed_by"] = actor["email"]
            pending["reviewed_at"] = datetime.now(timezone.utc).isoformat()
            result = {**sanitize_user(pending), "created_user": sanitize_user(new_user)}
        else:
            raise HTTPException(status_code=400, detail="Decision must be 'approve' or 'reject'.")
        pending_copy = dict(pending)

    persist_pending_account(pending_copy)
    record_audit_event(
        actor,
        f"ACCOUNT_{decision.upper()}",
        account_id,
        f"{decision.upper()} {pending['email']} (role={pending.get('assigned_role') or 'none'})",
        state=pending["state"],
        district=pending["district"],
    )
    bump_event_version(f"Account {decision}d: {pending['email']}")
    return result


def _check_rate_limit(client_key: str) -> None:
    now = time.time()
    with _LOCK:
        attempts = [t for t in _FAILED_LOGINS.get(client_key, []) if now - t < _LOGIN_WINDOW_S]
        _FAILED_LOGINS[client_key] = attempts
        if len(attempts) >= _LOGIN_MAX_FAILURES:
            raise HTTPException(
                status_code=429,
                detail="Too many failed login attempts. Please wait 5 minutes and try again.",
            )


def _record_login_failure(client_key: str) -> None:
    now = time.time()
    with _LOCK:
        attempts = [t for t in _FAILED_LOGINS.get(client_key, []) if now - t < _LOGIN_WINDOW_S]
        attempts.append(now)
        _FAILED_LOGINS[client_key] = attempts


def _clear_login_failures(client_key: str) -> None:
    with _LOCK:
        _FAILED_LOGINS.pop(client_key, None)


def list_demo_accounts() -> list[dict[str, Any]]:
    # Explicitly excludes any privileged CEO / SUPER_ADMIN account details.
    return [
        {
            "username": u.get("username", u["email"].split("@")[0]),
            "email": u["email"],
            "name": u["name"],
            "role": u["role"],
            "state": u["state"],
            "district": u["district"],
            "default_scenario": u.get("default_scenario", "karavali_demo"),
            "jurisdiction_label": u["jurisdiction_label"],
            "is_demo_account": True,
        }
        for u in _USERS.values()
        if u.get("is_demo_account") and u.get("role") != "SUPER_ADMIN"
    ]


def record_audit_event(
    user: dict[str, Any] | None,
    action: str,
    resource: str,
    detail: str,
    state: str | None = None,
    district: str | None = None,
) -> dict[str, Any]:
    entry = {
        "id": f"aud-{uuid.uuid4().hex[:8]}",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "actor_id": user["id"] if user else "anonymous",
        "actor_email": user["email"] if user else "anonymous",
        "actor_role": user["role"] if user else "NONE",
        "state": state or (user.get("state") if user else None),
        "district": district or (user.get("district") if user else None),
        "action": action,
        "resource": resource,
        "detail": detail,
    }
    with _LOCK:
        logs = _load_audit_logs_unlocked()
        logs.insert(0, entry)
        try:
            AUDIT_FILE.write_text(json.dumps(logs[:200], indent=2), encoding="utf-8")
        except Exception:
            pass
    persist_audit_log(entry)
    return entry


def _load_audit_logs_unlocked() -> list[dict[str, Any]]:
    if not AUDIT_FILE.exists():
        return []
    try:
        return json.loads(AUDIT_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def authenticate_user(identifier: str, password: str, client_ip: str = "local") -> tuple[dict[str, Any], str, int]:
    norm = identifier.strip().lower()
    rate_key = f"{client_ip}:{norm}"
    _check_rate_limit(rate_key)

    # Check designated env-configured CEO account first (exact email match only)
    ceo = _get_ceo_account()
    user: dict[str, Any] | None = None
    if ceo and norm == ceo["email"]:
        user = ceo
    else:
        user = next(
            (
                u for u in _USERS.values()
                if u.get("role") != "SUPER_ADMIN"
                and (u["email"].lower() == norm or str(u.get("username", "")).lower() == norm)
            ),
            None,
        )

    if not user:
        # Block login cleanly for accounts awaiting admin approval or rejected
        pending = next(
            (
                p for p in _PENDING_ACCOUNTS.values()
                if p["email"].lower() == norm or p["username"].lower() == norm
            ),
            None,
        )
        if pending and verify_password(password, pending["password_hash"]):
            if pending["status"] == "PENDING_APPROVAL":
                raise HTTPException(
                    status_code=403,
                    detail="Your account is PENDING_APPROVAL. An authorized administrator must approve it before sign-in.",
                )
            if pending["status"] == "REJECTED":
                raise HTTPException(
                    status_code=403,
                    detail="Your account registration was rejected by an administrator.",
                )
        _record_login_failure(rate_key)
        raise HTTPException(status_code=401, detail="Invalid username/email or password.")

    if not verify_password(password, user["password_hash"]):
        _record_login_failure(rate_key)
        raise HTTPException(status_code=401, detail="Invalid username/email or password.")

    _clear_login_failures(rate_key)
    token, exp = create_session_token(user)
    record_audit_event(user, "LOGIN", "session", f"Authenticated as {user['role']} ({user['jurisdiction_label']})")
    return sanitize_user(user), token, exp


def revoke_token(token: str, user: dict[str, Any]) -> None:
    payload = verify_session_token(token)
    with _LOCK:
        _REVOKED_TOKENS.add(payload["jti"])
    record_audit_event(user, "LOGOUT", "session", "Session revoked")


def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authorization Bearer token required.")
    token = authorization.split(" ", 1)[1].strip()
    payload = verify_session_token(token)
    if payload["sub"] == "u-ceo-designated":
        ceo = _get_ceo_account()
        if not ceo:
            raise HTTPException(status_code=401, detail="Designated CEO account is disabled.")
        return sanitize_user(ceo)
    user = _USERS.get(payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="User account no longer exists.")
    return sanitize_user(user)


def require_ceo(user: dict[str, Any]) -> None:
    if not (user.get("role") == "SUPER_ADMIN" and user.get("is_ceo") is True and user.get("id") == "u-ceo-designated"):
        raise HTTPException(
            status_code=403,
            detail="Forbidden: exclusive CEO access required.",
        )


def assert_jurisdiction(user: dict[str, Any], state: str | None = None, district: str | None = None) -> None:
    role = user["role"]
    if role == "SUPER_ADMIN":
        return
    if state and user.get("state") and state.strip().lower() != user["state"].strip().lower():
        raise HTTPException(
            status_code=403,
            detail=f"Forbidden: {role} assigned to {user['state']} cannot access {state}.",
        )
    if role in ("DISTRICT_AUTHORITY", "FIELD_OFFICER"):
        if district and user.get("district") and _norm_dist(district) != _norm_dist(user["district"]):
            raise HTTPException(
                status_code=403,
                detail=f"Forbidden: {role} assigned to {user['district']} cannot access {district}.",
            )


def list_users_for_actor(actor: dict[str, Any]) -> list[dict[str, Any]]:
    if actor["role"] == "SUPER_ADMIN":
        ceo = _get_ceo_account()
        out = [sanitize_user(ceo)] if ceo else []
        out.extend(sanitize_user(u) for u in _USERS.values())
        return out
    if actor["role"] == "STATE_AUTHORITY":
        return [
            sanitize_user(u)
            for u in _USERS.values()
            if u.get("state") == actor.get("state") and u.get("role") != "SUPER_ADMIN"
        ]
    raise HTTPException(status_code=403, detail="Only CEO or State Authority can list users.")


def create_user_for_actor(
    actor: dict[str, Any],
    email: str,
    name: str,
    password: str,
    role: str,
    state: str | None,
    district: str | None,
) -> dict[str, Any]:
    role = role.upper().strip()
    # Hard block: NO account creation or escalation to CEO / SUPER_ADMIN is ever permitted!
    if role in ("SUPER_ADMIN", "CEO"):
        raise HTTPException(
            status_code=403,
            detail="Forbidden: CEO / Super Admin accounts cannot be created or assigned.",
        )
    if role not in ("STATE_AUTHORITY", "DISTRICT_AUTHORITY", "FIELD_OFFICER"):
        raise HTTPException(status_code=400, detail="Invalid role.")
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if actor["role"] == "SUPER_ADMIN" and actor.get("is_ceo") is True:
        pass
    elif actor["role"] == "STATE_AUTHORITY":
        if role not in ("DISTRICT_AUTHORITY", "FIELD_OFFICER"):
            raise HTTPException(status_code=403, detail="State Authority can only create District Authority or Field Officer accounts.")
        if state != actor.get("state"):
            raise HTTPException(status_code=403, detail="State Authority can only manage users within their assigned state.")
    else:
        raise HTTPException(status_code=403, detail="Insufficient permissions to create users.")

    norm_email = email.strip().lower()
    ceo = _get_ceo_account()
    if (ceo and norm_email == ceo["email"]) or any(u["email"].lower() == norm_email for u in _USERS.values()):
        raise HTTPException(status_code=409, detail="Email already exists.")
    if any(p["email"].lower() == norm_email and p["status"] == "PENDING_APPROVAL" for p in _PENDING_ACCOUNTS.values()):
        raise HTTPException(status_code=409, detail="A pending access request for this email already exists.")

    # STATE_AUTHORITY CANNOT activate users directly — must send access request to Admin/CEO!
    if actor["role"] == "STATE_AUTHORITY":
        req_id = f"pend-{uuid.uuid4().hex[:8]}"
        req_rec = {
            "id": req_id,
            "full_name": name.strip(),
            "name": name.strip(),
            "email": norm_email,
            "username": norm_email.split("@")[0],
            "state": actor["state"],
            "district": (district or "").strip() or "District HQ",
            "designation": f"Requested by {actor['name']}",
            "requested_role": role,
            "requested_by": actor["email"],
            "status": "PENDING_APPROVAL",
            "assigned_role": None,
            "reviewed_by": None,
            "reviewed_at": None,
            "password_hash": hash_password(password),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        with _LOCK:
            _PENDING_ACCOUNTS[req_id] = req_rec
        record_audit_event(
            actor,
            "USER_ACCESS_REQUEST",
            req_id,
            f"Requested {role} for {norm_email} ({req_rec['district']}, {actor['state']}) — awaiting Admin approval",
            state=actor["state"],
            district=req_rec["district"],
        )
        bump_event_version(f"Access request submitted: {norm_email} ({actor['state']})")
        return sanitize_user(req_rec)

    uid = f"u-{uuid.uuid4().hex[:8]}"
    jurisdiction = (
        "All 28 Indian States & 8 UTs"
        if role == "SUPER_ADMIN"
        else f"{district}, {state}"
        if district
        else f"{state} (All Districts)"
    )
    rec = {
        "id": uid,
        "username": norm_email.split("@")[0],
        "email": norm_email,
        "name": name.strip(),
        "role": role,
        "state": None if role == "SUPER_ADMIN" else state,
        "district": district if role in ("DISTRICT_AUTHORITY", "FIELD_OFFICER") else None,
        "shelter_ids": [],
        "default_scenario": _STATE_DEFAULT_SCENARIO.get(state or "", "karavali_demo"),
        "jurisdiction_label": jurisdiction,
        "is_demo_account": False,
        "password_hash": hash_password(password),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    _USERS[uid] = rec
    record_audit_event(actor, "CREATE_USER", uid, f"Created {role} {norm_email} ({jurisdiction})", state=state, district=district)
    bump_event_version(f"User created: {norm_email} ({role})")
    return sanitize_user(rec)


def list_audit_logs_for_actor(actor: dict[str, Any], limit: int = 50) -> list[dict[str, Any]]:
    with _LOCK:
        logs = _load_audit_logs_unlocked()
    if actor["role"] == "SUPER_ADMIN":
        return logs[:limit]
    if actor["role"] == "STATE_AUTHORITY":
        return [l for l in logs if l.get("state") == actor.get("state")][:limit]
    if actor["role"] == "DISTRICT_AUTHORITY":
        u_dist = _norm_dist(actor.get("district"))
        return [
            l for l in logs
            if str(l.get("state") or "").strip().lower() == str(actor.get("state") or "").strip().lower()
            and _norm_dist(str(l.get("district") or "")) == u_dist
        ][:limit]
    return [l for l in logs if l.get("actor_id") == actor["id"]][:limit]


def filter_sync_for_user(snapshot: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
    """Strictly filter automatic sync data server-side to the user's jurisdiction."""
    role = user["role"]
    if role == "SUPER_ADMIN":
        return {**snapshot, "scoped_role": role, "scoped_jurisdiction": user["jurisdiction_label"]}

    u_state = (user.get("state") or "").strip().lower()
    u_dist = (user.get("district") or "").strip().lower()

    def _match(rec: dict[str, Any]) -> bool:
        if str(rec.get("state", "")).strip().lower() != u_state:
            return False
        if role in ("DISTRICT_AUTHORITY", "FIELD_OFFICER") and u_dist:
            return _norm_dist(str(rec.get("district", ""))) == _norm_dist(u_dist)
        return True

    villages = [v for v in snapshot.get("villages", []) if _match(v)]
    shelters = [s for s in snapshot.get("shelters", []) if _match(s)]
    allocations = [a for a in snapshot.get("allocations", []) if _match(a)]
    relief_rows = [r for r in snapshot.get("relief", {}).get("per_shelter", []) if _match(r)]
    scoped_alerts = [
        a for a in snapshot.get("alerts", [])
        if u_state and u_state in str(a.get("location", "")).lower()
        and (
            role == "STATE_AUTHORITY"
            or not u_dist
            or _norm_dist(u_dist) in str(a.get("location", "")).lower()
            or str(a.get("location", "")).strip().lower() == u_state
        )
    ]

    food_req = sum(r["food_required"] for r in relief_rows)
    water_req = sum(r["water_required"] for r in relief_rows)
    med_req = sum(r["medical_required"] for r in relief_rows)
    daily_food = sum(r.get("daily_food_required", 0) for r in relief_rows)
    daily_water = sum(r.get("daily_water_required", 0) for r in relief_rows)
    blankets_req = sum(r.get("blankets_required", 0) for r in relief_rows)
    essentials_req = sum(r.get("essentials_required", 0) for r in relief_rows)
    food_avail = sum(r.get("food_available") or 0 for r in relief_rows)
    water_avail = sum(r.get("water_available") or 0 for r in relief_rows)
    med_avail = sum(r.get("medical_available") or 0 for r in relief_rows)
    assigned = sum(s["assigned_occupancy"] for s in shelters)
    evac_req = sum(v["estimated_evac_requirement"] for v in villages)

    return {
        "sync_version": snapshot["sync_version"],
        "run_id": snapshot["run_id"],
        "last_updated": snapshot["last_updated"],
        "scenario_id": snapshot["scenario_id"],
        "scenario_name": snapshot["scenario_name"],
        "data_source": snapshot.get("data_source", ""),
        "is_demo_mode": snapshot["is_demo_mode"],
        "estimation_status": snapshot.get("estimation_status", "SYNTHETIC_DEMO"),
        "requires_human_approval": True,
        "approval_notice": snapshot["approval_notice"],
        "scoped_role": role,
        "scoped_state_id": _CANONICAL_STATE_ID.get(u_state),
        "scoped_jurisdiction": user["jurisdiction_label"],
        "summary": {
            "affected_states_count": 1 if villages else 0,
            "affected_states": [user["state"]] if villages and user.get("state") else [],
            "affected_districts_count": len({v["district"] for v in villages}),
            "affected_villages_count": len(villages),
            "estimated_population_at_risk": sum(v["estimated_population"] for v in villages),
            "estimated_evacuees": evac_req,
            "shelter_count": len(shelters),
            "total_shelter_capacity": sum(s["capacity"] for s in shelters),
            "shelter_demand": evac_req,
            "assigned_evacuees": assigned,
            "unassigned_evacuees": max(0, evac_req - assigned),
            "evacuation_progress_pct": round((assigned / evac_req) * 100.0, 1) if evac_req > 0 else 100.0,
            "capacity_shortage": sum(s["capacity_shortage"] for s in shelters),
            "food_required": food_req,
            "water_required": water_req,
            "medical_required": med_req,
        },
        "cyclone": filter_cyclone_for_user(snapshot["cyclone"], user) if isinstance(snapshot.get("cyclone"), dict) and "states" in snapshot["cyclone"] else snapshot.get("cyclone"),
        "villages": villages,
        "shelters": shelters,
        "allocations": allocations,
        "relief": {
            **snapshot.get("relief", {}),
            "totals": {
                "estimated_evacuees": assigned,
                "daily_food_required": daily_food,
                "food_required": food_req,
                "food_available": food_avail,
                "food_shortage": max(0, food_req - food_avail),
                "food_surplus": max(0, food_avail - food_req),
                "daily_water_required": daily_water,
                "water_required": water_req,
                "water_available": water_avail,
                "water_shortage": max(0, water_req - water_avail),
                "water_surplus": max(0, water_avail - water_req),
                "medical_required": med_req,
                "medical_available": med_avail,
                "medical_shortage": max(0, med_req - med_avail),
                "medical_surplus": max(0, med_avail - med_req),
                "blankets_required": blankets_req,
                "essentials_required": essentials_req,
            },
            "per_shelter": relief_rows,
        },
        "alerts": scoped_alerts,
        "ingestion_summary": snapshot.get("ingestion_summary"),
        "mangaluru_optimizer_active": bool(
            snapshot.get("mangaluru_optimizer_active")
            and u_state == "karnataka"
            and (role == "STATE_AUTHORITY" or _norm_dist(u_dist) == "dakshina kannada")
        ),
        "mangaluru_local_plan": (
            snapshot.get("mangaluru_local_plan")
            if u_state == "karnataka"
            and (role == "STATE_AUTHORITY" or _norm_dist(u_dist) == "dakshina kannada")
            else None
        ),
    }


def filter_cyclone_for_user(cyclone: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
    """Strictly isolate cyclone states, districts, risk summary & warnings per user jurisdiction."""
    role = user["role"]
    if role == "SUPER_ADMIN":
        enriched_states = [
            {**s, "state_id": _CANONICAL_STATE_ID.get(str(s["state"]).lower())}
            for s in cyclone.get("states", [])
        ]
        return {**cyclone, "states": enriched_states, "scoped_role": role}

    u_state = (user.get("state") or "").strip().lower()
    u_dist = _norm_dist(user.get("district"))

    # Strict authority isolation: districts, warnings, villages, shelters, relief & routes
    # remain strictly locked to the caller's jurisdiction.
    # For the read-only "State-Level Risk Summary" table ONLY, expose minimal
    # meteorological exposure aggregates (no private or district-level records).
    all_states_summary = [
        {
            "state": s.get("state"),
            "state_id": _CANONICAL_STATE_ID.get(str(s.get("state", "")).lower()),
            "district_count": s.get("district_count", 0),
            "risk_level": s.get("risk_level", "LOW"),
            "max_district_score": s.get("max_district_score", 0),
            "official_warning_level": s.get("official_warning_level"),
            "high_or_very_high_districts": s.get("high_or_very_high_districts", 0),
            "nearest_track_km": s.get("nearest_track_km", 0),
            "max_estimated_wind_kmh": s.get("max_estimated_wind_kmh", 0),
        }
        for s in cyclone.get("states", [])
    ]
    states = [
        s for s in all_states_summary
        if str(s.get("state", "")).strip().lower() == u_state
    ]
    districts = [
        d for d in cyclone.get("districts", [])
        if str(d.get("state", "")).strip().lower() == u_state
        and (role == "STATE_AUTHORITY" or not u_dist or _norm_dist(d.get("district")) == u_dist)
    ]
    top_districts = [
        d for d in cyclone.get("top_high_risk_districts", [])
        if str(d.get("state", "")).strip().lower() == u_state
        and (role == "STATE_AUTHORITY" or not u_dist or _norm_dist(d.get("district")) == u_dist)
    ]
    warnings = [
        w for w in cyclone.get("warnings", [])
        if u_state and u_state in (str(w.get("title", "")) + " " + str(w.get("detail", ""))).lower()
    ]
    return {
        **cyclone,
        "states": states,
        "all_states_summary": all_states_summary,
        "districts": districts,
        "top_high_risk_districts": top_districts,
        "warnings": warnings,
        "risk_summary": {
            "total_states": len(states),
            "total_districts": len(districts),
            "exposed_states": sum(1 for s in states if s.get("risk_level") != "LOW"),
            "high_risk_states": sum(1 for s in states if s.get("risk_level") in ("HIGH", "VERY HIGH")),
            "very_high_districts": sum(1 for d in districts if d.get("risk_level") == "VERY HIGH"),
            "high_districts": sum(1 for d in districts if d.get("risk_level") == "HIGH"),
            "moderate_districts": sum(1 for d in districts if d.get("risk_level") == "MODERATE"),
            "low_districts": sum(1 for d in districts if d.get("risk_level") == "LOW"),
            "official_warning_districts": sum(1 for d in districts if d.get("is_official_warning")),
        },
        "scoped_role": role,
        "scoped_state_id": _CANONICAL_STATE_ID.get(u_state),
        "scoped_jurisdiction": user["jurisdiction_label"],
    }


def filter_geojson_for_user(fc: dict[str, Any], user: dict[str, Any], is_district: bool = False) -> dict[str, Any]:
    """Strictly filter GeoJSON state/district polygons server-side."""
    role = user["role"]
    if role == "SUPER_ADMIN":
        return fc
    u_state = (user.get("state") or "").strip().lower()
    u_dist = _norm_dist(user.get("district"))
    feats = []
    for f in fc.get("features", []):
        props = f.get("properties") or {}
        if str(props.get("state", "")).strip().lower() != u_state:
            continue
        if is_district and role in ("DISTRICT_AUTHORITY", "FIELD_OFFICER") and u_dist:
            if _norm_dist(str(props.get("district", ""))) != u_dist:
                continue
        feats.append(f)
    return {"type": "FeatureCollection", "features": feats}


def create_interstate_request(
    actor: dict[str, Any],
    requesting_state: str,
    requesting_district: str,
    settlement_name: str,
    estimated_evacuees: int,
    reason: str,
    preferred_dest_state: str,
    preferred_dest_district: str,
    urgency_level: str,
    notes: str = "",
) -> dict[str, Any]:
    """Submit a formal Inter-State Evacuation Access Request (enforces requester identity!)."""
    role = actor["role"]
    # Never trust frontend-supplied requesting state/district for non-CEO accounts
    if role == "SUPER_ADMIN":
        req_state = requesting_state.strip()
        req_dist = requesting_district.strip()
    elif role == "STATE_AUTHORITY":
        req_state = actor["state"]
        req_dist = requesting_district.strip()
    elif role == "DISTRICT_AUTHORITY":
        req_state = actor["state"]
        req_dist = actor["district"]
    else:
        raise HTTPException(status_code=403, detail="Field Officers cannot submit inter-state access requests.")

    urg = urgency_level.upper().strip()
    if urg not in ("CRITICAL", "HIGH", "MODERATE"):
        urg = "HIGH"

    req_id = f"isx-{uuid.uuid4().hex[:8]}"
    record: dict[str, Any] = {
        "id": req_id,
        "requesting_state": req_state,
        "requesting_state_id": _CANONICAL_STATE_ID.get(req_state.lower()),
        "requesting_district": req_dist,
        "settlement_name": settlement_name.strip(),
        "estimated_evacuees": max(1, int(estimated_evacuees)),
        "reason": reason.strip(),
        "preferred_dest_state": preferred_dest_state.strip(),
        "preferred_dest_state_id": _CANONICAL_STATE_ID.get(preferred_dest_state.strip().lower()),
        "preferred_dest_district": preferred_dest_district.strip(),
        "urgency_level": urg,
        "notes": notes.strip(),
        "status": "PENDING",
        "requested_by": actor["email"],
        "reviewed_by": None,
        "review_note": None,
        "approved_destinations": [],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "reviewed_at": None,
    }
    with _LOCK:
        _INTERSTATE_REQUESTS.insert(0, record)
        rec_copy = dict(record)
    persist_interstate_request(rec_copy)
    record_audit_event(
        actor,
        "INTERSTATE_REQUEST_CREATE",
        req_id,
        f"{req_dist} ({req_state}) -> {preferred_dest_district} ({preferred_dest_state}) for {estimated_evacuees} evacuees",
        state=req_state,
        district=req_dist,
    )
    bump_event_version(f"Inter-state request: {req_state} -> {preferred_dest_state}")
    return record


def list_interstate_requests_for_actor(actor: dict[str, Any]) -> list[dict[str, Any]]:
    """Strict visibility rule:
    - Only Admin / CEO (SUPER_ADMIN) can view PENDING, REJECTED, or MORE_INFO_REQUIRED requests.
    - Authority logins (STATE_AUTHORITY, DISTRICT_AUTHORITY, FIELD_OFFICER) ONLY see APPROVED
      requests within their jurisdiction after Admin approval.
    """
    role = actor["role"]
    if role == "SUPER_ADMIN":
        return list(_INTERSTATE_REQUESTS)
    u_state = (actor.get("state") or "").strip().lower()
    u_dist = _norm_dist(actor.get("district"))
    if role == "STATE_AUTHORITY":
        return [
            r for r in _INTERSTATE_REQUESTS
            if r["status"] == "APPROVED"
            and (
                r["requesting_state"].lower() == u_state
                or r["preferred_dest_state"].lower() == u_state
            )
        ]
    return [
        r for r in _INTERSTATE_REQUESTS
        if r["status"] == "APPROVED"
        and r["requesting_state"].lower() == u_state
        and _norm_dist(r["requesting_district"]) == u_dist
    ]


def review_interstate_request(
    actor: dict[str, Any],
    request_id: str,
    decision: str,
    review_note: str,
    candidate_shelters: list[dict[str, Any]],
) -> dict[str, Any]:
    """Approve/Reject/Request More Info on an inter-state evacuation request.

    Strict rule: ONLY Admin / CEO (SUPER_ADMIN) may review or approve evacuation requests.
    Once APPROVED, the request becomes visible to the authorized State/District authorities
    along with approved destination shelters & 3-day relief estimates.
    """
    if actor["role"] != "SUPER_ADMIN":
        raise HTTPException(
            status_code=403,
            detail="Only Admin / CEO can review or approve evacuation access requests.",
        )
    dec = decision.upper().strip()
    if dec not in ("APPROVED", "REJECTED", "MORE_INFO_REQUIRED"):
        raise HTTPException(status_code=400, detail="Decision must be APPROVED, REJECTED, or MORE_INFO_REQUIRED.")

    with _LOCK:
        rec = next((r for r in _INTERSTATE_REQUESTS if r["id"] == request_id), None)
        if not rec:
            raise HTTPException(status_code=404, detail="Inter-state request not found.")
        dest_state_low = rec["preferred_dest_state"].lower()

        rec["status"] = dec
        rec["reviewed_by"] = actor["email"]
        rec["review_note"] = (review_note or "").strip()
        rec["reviewed_at"] = datetime.now(timezone.utc).isoformat()

        if dec == "APPROVED":
            needed = int(rec["estimated_evacuees"])
            dest_dist_norm = _norm_dist(rec["preferred_dest_district"])
            matches = [
                s for s in candidate_shelters
                if str(s.get("state", "")).lower() == dest_state_low
                and (not dest_dist_norm or _norm_dist(s.get("district")) == dest_dist_norm)
                and int(s.get("available_beds", 0)) > 0
            ]
            # Fallback to any operational open shelter in destination state if named district has 0 beds
            if not matches:
                matches = [
                    s for s in candidate_shelters
                    if str(s.get("state", "")).lower() == dest_state_low
                    and int(s.get("available_beds", 0)) > 0
                ]
            approved: list[dict[str, Any]] = []
            for s in matches[:3]:
                avail = int(s.get("available_beds", 0))
                take = min(needed, avail) if needed > 0 else avail
                needed = max(0, needed - take)
                approved.append({
                    "shelter_id": s["id"],
                    "shelter_name": s["name"],
                    "state": s["state"],
                    "district": s["district"],
                    "capacity": s.get("total_beds", s.get("capacity", 0)),
                    "available_beds": avail,
                    "bed_status_color": s.get("bed_status_color", "GREEN"),
                    "distance_km": 42.5,
                    "travel_min": 79.0,
                    "food_required_3d": take * 3 * 3,
                    "water_required_3d": take * 3 * 3,
                })
            rec["approved_destinations"] = approved
        else:
            rec["approved_destinations"] = []
        rec_copy = dict(rec)

    persist_interstate_request(rec_copy)
    record_audit_event(
        actor,
        f"INTERSTATE_REQUEST_{dec}",
        request_id,
        f"{dec}: {rec['requesting_district']} ({rec['requesting_state']}) -> {rec['preferred_dest_state']} | {review_note}",
        state=rec["preferred_dest_state"],
        district=rec["preferred_dest_district"],
    )
    bump_event_version(f"Inter-state request {dec}: {rec['requesting_state']} -> {rec['preferred_dest_state']}")
    return rec


def get_approved_interstate_destinations(actor: dict[str, Any], request_id: str) -> dict[str, Any]:
    with _LOCK:
        rec = next((r for r in _INTERSTATE_REQUESTS if r["id"] == request_id), None)
        if not rec:
            raise HTTPException(status_code=404, detail="Inter-state request not found.")
    is_ceo = actor["role"] == "SUPER_ADMIN"
    u_state = (actor.get("state") or "").lower()
    if not (is_ceo or u_state in (rec["requesting_state"].lower(), rec["preferred_dest_state"].lower())):
        raise HTTPException(status_code=403, detail="Forbidden: not authorized for this inter-state request.")
    if rec["status"] != "APPROVED":
        raise HTTPException(
            status_code=403,
            detail=f"Destination shelters remain locked until APPROVED (current status: {rec['status']}).",
        )
    return {
        "request_id": rec["id"],
        "status": rec["status"],
        "approved_destinations": rec["approved_destinations"],
    }


def submit_field_report(
    actor: dict[str, Any],
    shelter_name: str,
    verified_occupancy: int,
    food_stock_meals: int,
    water_stock_liters: int,
    condition_note: str,
    report_type: str = "shelter_update",
    shelter_id: str | None = None,
    shelter_status: str = "operational",
    road_name: str | None = None,
    road_status: str | None = None,
    food_distributed_meals: int = 0,
    water_distributed_liters: int = 0,
    medical_distributed_kits: int = 0,
) -> dict[str, Any]:
    state = actor.get("state") or "Karnataka"
    district = actor.get("district") or "Dakshina Kannada"
    rtype = (report_type or "shelter_update").strip().lower()
    if rtype not in ("shelter_update", "road_status", "relief_distribution"):
        rtype = "shelter_update"
    norm_road_status = (road_status or "").strip().upper() or None
    if norm_road_status and norm_road_status not in ("OPEN", "HIGH_RISK", "FLOODED", "CLOSED"):
        raise HTTPException(status_code=400, detail="road_status must be OPEN, HIGH_RISK, FLOODED, or CLOSED.")
    norm_sh_status = (shelter_status or "operational").strip().lower()
    if norm_sh_status not in ("operational", "closed", "unavailable", "unverified"):
        norm_sh_status = "operational"

    location_label = (road_name or shelter_name).strip() if rtype == "road_status" else shelter_name.strip()
    report = {
        "id": f"fld-{uuid.uuid4().hex[:8]}",
        "report_type": rtype,
        "submitted_by": actor["email"],
        "submitted_by_name": actor.get("name", actor["email"]),
        "submitted_by_role": actor["role"],
        "state": state,
        "district": district,
        "location_label": location_label,
        "shelter_id": shelter_id,
        "shelter_name": shelter_name.strip(),
        "shelter_status": norm_sh_status,
        "verified_occupancy": max(0, int(verified_occupancy)),
        "food_stock_meals": max(0, int(food_stock_meals)),
        "water_stock_liters": max(0, int(water_stock_liters)),
        "road_name": (road_name or "").strip() or None,
        "road_status": norm_road_status,
        "food_distributed_meals": max(0, int(food_distributed_meals)),
        "water_distributed_liters": max(0, int(water_distributed_liters)),
        "medical_distributed_kits": max(0, int(medical_distributed_kits)),
        "condition_note": condition_note.strip(),
        "status": "pending_review",
        "verification_status": "UNVERIFIED_FIELD_REPORT",
        "reviewed_by": None,
        "review_note": None,
        "reviewed_at": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with _LOCK:
        _FIELD_REPORTS.insert(0, report)
        report_copy = dict(report)
    persist_field_report(report_copy)
    record_audit_event(
        actor,
        "FIELD_REPORT_SUBMIT",
        report["id"],
        f"[{rtype}] {location_label}: {condition_note or norm_road_status or f'occ={verified_occupancy}'}",
        state=state,
        district=district,
    )
    bump_event_version(f"Field report submitted ({rtype}): {district}, {state}")
    return report


def list_field_reports_for_actor(actor: dict[str, Any]) -> list[dict[str, Any]]:
    if actor["role"] == "SUPER_ADMIN":
        return list(_FIELD_REPORTS)
    if actor["role"] == "STATE_AUTHORITY":
        return [r for r in _FIELD_REPORTS if r["state"] == actor.get("state")]
    if actor["role"] == "DISTRICT_AUTHORITY":
        return [
            r for r in _FIELD_REPORTS
            if r["state"] == actor.get("state") and _norm_dist(r["district"]) == _norm_dist(actor.get("district"))
        ]
    return [r for r in _FIELD_REPORTS if r["submitted_by"] == actor["email"]]


def set_verified_road_status(
    state: str,
    district: str,
    road_name: str,
    road_status: str,
    reason: str,
    verified_by: str,
) -> dict[str, Any]:
    key = f"{state.strip().lower()}::{_norm_dist(district)}::{road_name.strip().lower()}"
    rec = {
        "key": key,
        "state": state.strip(),
        "district": district.strip(),
        "road_name": road_name.strip(),
        "status": road_status.strip().upper(),
        "reason": reason.strip(),
        "verified_by": verified_by,
        "verified_at": datetime.now(timezone.utc).isoformat(),
        "source_category": "VERIFIED_AUTHORITY",
    }
    with _LOCK:
        _VERIFIED_ROAD_STATUS[key] = rec
        rec_copy = dict(rec)
    persist_verified_road_status(rec_copy)
    bump_event_version(f"Verified road status ({rec['status']}): {rec['road_name']}, {rec['state']}")
    return rec


def get_verified_road_overrides(state: str | None = None, district: str | None = None) -> list[dict[str, Any]]:
    with _LOCK:
        rows = list(_VERIFIED_ROAD_STATUS.values())
    if state:
        s_low = state.strip().lower()
        rows = [r for r in rows if r["state"].lower() == s_low]
    if district:
        d_norm = _norm_dist(district)
        rows = [r for r in rows if _norm_dist(r["district"]) == d_norm]
    return rows


def review_field_report(
    actor: dict[str, Any],
    report_id: str,
    decision: str,
    review_note: str = "",
) -> dict[str, Any]:
    if actor["role"] not in ("DISTRICT_AUTHORITY", "STATE_AUTHORITY", "SUPER_ADMIN"):
        raise HTTPException(status_code=403, detail="Field Officers cannot approve their own reports.")
    dec = decision.strip().lower()
    if dec not in ("approved", "rejected", "more_info_required"):
        raise HTTPException(status_code=400, detail="Decision must be 'approved', 'rejected', or 'more_info_required'.")
    with _LOCK:
        report = next((r for r in _FIELD_REPORTS if r["id"] == report_id), None)
        if not report:
            raise HTTPException(status_code=404, detail="Field report not found.")
        assert_jurisdiction(actor, state=report["state"], district=report["district"])
        report["status"] = dec
        report["verification_status"] = (
            "VERIFIED_AUTHORITY"
            if dec == "approved"
            else "REJECTED"
            if dec == "rejected"
            else "MORE_INFO_REQUIRED"
        )
        report["reviewed_by"] = actor["email"]
        report["review_note"] = (review_note or "").strip() or None
        report["reviewed_at"] = datetime.now(timezone.utc).isoformat()
        snapshot_copy = dict(report)

    persist_field_report(snapshot_copy)
    if dec == "approved" and snapshot_copy.get("report_type") == "road_status" and snapshot_copy.get("road_name"):
        set_verified_road_status(
            state=snapshot_copy["state"],
            district=snapshot_copy["district"],
            road_name=snapshot_copy["road_name"],
            road_status=snapshot_copy.get("road_status") or "CLOSED",
            reason=snapshot_copy.get("condition_note") or "Verified field road status report",
            verified_by=actor["email"],
        )

    record_audit_event(
        actor,
        f"FIELD_REPORT_{dec.upper()}",
        report_id,
        f"{dec.upper()} [{snapshot_copy.get('report_type', 'shelter_update')}] {snapshot_copy.get('location_label', snapshot_copy['shelter_name'])}"
        + (f" | {review_note}" if review_note else ""),
        state=snapshot_copy["state"],
        district=snapshot_copy["district"],
    )
    bump_event_version(f"Field report {dec}: {snapshot_copy.get('location_label', snapshot_copy['shelter_name'])}")
    return snapshot_copy


# === Unified Operational Requests & CEO / State Approval Workflow ===

VALID_OP_REQUEST_TYPES = (
    "CAPACITY_EXPANSION",
    "CROSS_DISTRICT_RELIEF",
    "EMERGENCY_RESOURCE",
    "ROAD_CLOSURE_ALERT",
)


def create_operational_request(
    actor: dict[str, Any],
    request_type: str,
    title: str,
    location_label: str,
    quantity: int,
    unit: str,
    reason: str,
    urgency_level: str = "HIGH",
    target_state: str | None = None,
    target_district: str | None = None,
) -> dict[str, Any]:
    if actor["role"] == "FIELD_OFFICER":
        raise HTTPException(
            status_code=403,
            detail="Field Officers should submit field reports; District/State Authorities submit operational requests.",
        )
    rtype = request_type.strip().upper()
    if rtype not in VALID_OP_REQUEST_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid request_type. Allowed: {', '.join(VALID_OP_REQUEST_TYPES)}")
    urg = urgency_level.strip().upper()
    if urg not in ("CRITICAL", "HIGH", "MODERATE"):
        urg = "HIGH"

    req_state = actor.get("state") or (target_state or "Karnataka")
    req_district = actor.get("district") or (target_district or "State HQ")
    eff_target_state = (target_state or req_state).strip() if actor["role"] == "SUPER_ADMIN" else req_state
    rec = {
        "id": f"opr-{uuid.uuid4().hex[:8]}",
        "request_type": rtype,
        "title": title.strip(),
        "requesting_state": req_state,
        "requesting_state_id": _CANONICAL_STATE_ID.get(req_state.lower()),
        "requesting_district": req_district,
        "target_state": eff_target_state,
        "target_district": (target_district or "").strip() or None,
        "location_label": location_label.strip(),
        "quantity": max(0, int(quantity)),
        "unit": unit.strip() or "units",
        "reason": reason.strip(),
        "urgency_level": urg,
        "status": "PENDING",
        "requested_by": actor["email"],
        "requested_by_role": actor["role"],
        "reviewed_by": None,
        "review_note": None,
        "reviewed_at": None,
        "requester_notified": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with _LOCK:
        _OPERATIONAL_REQUESTS.insert(0, rec)
        rec_copy = dict(rec)
    persist_operational_request(rec_copy)
    record_audit_event(
        actor,
        "OPERATIONAL_REQUEST_CREATE",
        rec["id"],
        f"[{rtype}] {rec['title']} ({rec['quantity']} {rec['unit']}) — {rec['location_label']}",
        state=req_state,
        district=req_district,
    )
    bump_event_version(f"Operational request: {rec['title']} ({req_state})")
    return rec


def list_operational_requests_for_actor(actor: dict[str, Any]) -> list[dict[str, Any]]:
    role = actor["role"]
    if role == "SUPER_ADMIN":
        return list(_OPERATIONAL_REQUESTS)
    u_state = (actor.get("state") or "").strip().lower()
    u_dist = _norm_dist(actor.get("district"))
    if role == "STATE_AUTHORITY":
        return [
            r for r in _OPERATIONAL_REQUESTS
            if r["requesting_state"].lower() == u_state or r["target_state"].lower() == u_state
        ]
    if role == "DISTRICT_AUTHORITY":
        return [
            r for r in _OPERATIONAL_REQUESTS
            if r["requesting_state"].lower() == u_state and _norm_dist(r["requesting_district"]) == u_dist
        ]
    return []


def review_operational_request(
    actor: dict[str, Any],
    request_id: str,
    decision: str,
    review_note: str = "",
) -> dict[str, Any]:
    dec = decision.strip().upper()
    if dec not in ("APPROVED", "REJECTED", "MORE_INFO_REQUIRED"):
        raise HTTPException(status_code=400, detail="Decision must be APPROVED, REJECTED, or MORE_INFO_REQUIRED.")
    with _LOCK:
        rec = next((r for r in _OPERATIONAL_REQUESTS if r["id"] == request_id), None)
        if not rec:
            raise HTTPException(status_code=404, detail="Operational request not found.")
        is_ceo = actor["role"] == "SUPER_ADMIN"
        is_same_state_admin = (
            actor["role"] == "STATE_AUTHORITY"
            and (actor.get("state") or "").lower() in (rec["requesting_state"].lower(), rec["target_state"].lower())
            and rec["requested_by_role"] == "DISTRICT_AUTHORITY"
        )
        if not (is_ceo or is_same_state_admin):
            raise HTTPException(
                status_code=403,
                detail="Only CEO / Admin (or the assigned State Authority for intra-state district requests) may review this request.",
            )
        rec["status"] = dec
        rec["reviewed_by"] = actor["email"]
        rec["review_note"] = (review_note or "").strip() or None
        rec["reviewed_at"] = datetime.now(timezone.utc).isoformat()
        rec["requester_notified"] = True
        rec_copy = dict(rec)

    persist_operational_request(rec_copy)
    if dec == "APPROVED" and rec_copy["request_type"] == "ROAD_CLOSURE_ALERT":
        set_verified_road_status(
            state=rec_copy["requesting_state"],
            district=rec_copy["requesting_district"],
            road_name=rec_copy["location_label"],
            road_status="CLOSED",
            reason=rec_copy["reason"],
            verified_by=actor["email"],
        )

    record_audit_event(
        actor,
        f"OPERATIONAL_REQUEST_{dec}",
        request_id,
        f"{dec} [{rec_copy['request_type']}] {rec_copy['title']}" + (f" | {review_note}" if review_note else ""),
        state=rec_copy["requesting_state"],
        district=rec_copy["requesting_district"],
    )
    bump_event_version(f"Operational request {dec}: {rec_copy['title']}")
    return rec_copy


def get_approvals_summary_for_actor(actor: dict[str, Any]) -> dict[str, Any]:
    pending_field = sum(1 for r in list_field_reports_for_actor(actor) if r["status"] == "pending_review")
    pending_isx = (
        sum(1 for r in list_interstate_requests_for_actor(actor) if r["status"] == "PENDING")
        if actor["role"] == "SUPER_ADMIN"
        else 0
    )
    pending_ops = sum(1 for r in list_operational_requests_for_actor(actor) if r["status"] == "PENDING")
    pending_users = 0
    if actor["role"] in ("SUPER_ADMIN", "STATE_AUTHORITY"):
        pending_users = sum(
            1 for p in list_pending_accounts_for_actor(actor) if p["status"] == "PENDING_APPROVAL"
        )
    return {
        "pending_field_reports": pending_field,
        "pending_interstate_requests": pending_isx,
        "pending_operational_requests": pending_ops,
        "pending_user_requests": pending_users,
        "total_pending": pending_field + pending_isx + pending_ops + pending_users,
    }


def _seed_demo_workflows() -> None:
    """Populate clearly labelled demonstration records at startup so queues are immediately inspectable."""
    now = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        if not _FIELD_REPORTS:
            _FIELD_REPORTS.extend([
                {
                    "id": "fld-demo-ka-1",
                    "report_type": "shelter_update",
                    "submitted_by": "field.mangaluru@cycloneguard.demo",
                    "submitted_by_name": "Field / Relief Officer (Mangaluru)",
                    "submitted_by_role": "FIELD_OFFICER",
                    "state": "Karnataka",
                    "district": "Dakshina Kannada",
                    "location_label": "Ullal Cyclone Relief Center (Demo)",
                    "shelter_id": None,
                    "shelter_name": "Ullal Cyclone Relief Center (Demo)",
                    "shelter_status": "operational",
                    "verified_occupancy": 410,
                    "food_stock_meals": 6200,
                    "water_stock_liters": 7400,
                    "road_name": None,
                    "road_status": None,
                    "food_distributed_meals": 0,
                    "water_distributed_liters": 0,
                    "medical_distributed_kits": 0,
                    "condition_note": "Demo seed: Generator backup online; medical desk staffed; potable water refilled.",
                    "status": "pending_review",
                    "verification_status": "UNVERIFIED_FIELD_REPORT",
                    "reviewed_by": None,
                    "review_note": None,
                    "reviewed_at": None,
                    "created_at": now,
                },
                {
                    "id": "fld-demo-ka-2",
                    "report_type": "road_status",
                    "submitted_by": "field.mangaluru@cycloneguard.demo",
                    "submitted_by_name": "Field / Relief Officer (Mangaluru)",
                    "submitted_by_role": "FIELD_OFFICER",
                    "state": "Karnataka",
                    "district": "Dakshina Kannada",
                    "location_label": "Panambur Coastal Access Road (Demo)",
                    "shelter_id": None,
                    "shelter_name": "Panambur Coastal Access Road (Demo)",
                    "shelter_status": "operational",
                    "verified_occupancy": 0,
                    "food_stock_meals": 0,
                    "water_stock_liters": 0,
                    "road_name": "Panambur Coastal Access Road (Demo)",
                    "road_status": "FLOODED",
                    "food_distributed_meals": 0,
                    "water_distributed_liters": 0,
                    "medical_distributed_kits": 0,
                    "condition_note": "Demo seed: Ankle-deep seawater pooling near jetty bend; recommend inland detour.",
                    "status": "pending_review",
                    "verification_status": "UNVERIFIED_FIELD_REPORT",
                    "reviewed_by": None,
                    "review_note": None,
                    "reviewed_at": None,
                    "created_at": now,
                },
                {
                    "id": "fld-demo-od-1",
                    "report_type": "relief_distribution",
                    "submitted_by": "puri@cycloneguard.demo",
                    "submitted_by_name": "Puri District Authority",
                    "submitted_by_role": "DISTRICT_AUTHORITY",
                    "state": "Odisha",
                    "district": "Puri",
                    "location_label": "Puri High-Ground Relief Hub (Demo)",
                    "shelter_id": None,
                    "shelter_name": "Puri High-Ground Relief Hub (Demo)",
                    "shelter_status": "operational",
                    "verified_occupancy": 520,
                    "food_stock_meals": 5100,
                    "water_stock_liters": 5900,
                    "road_name": None,
                    "road_status": None,
                    "food_distributed_meals": 450,
                    "water_distributed_liters": 600,
                    "medical_distributed_kits": 28,
                    "condition_note": "Demo seed: Evening hot meals & ORS packets distributed to incoming coastal wards.",
                    "status": "pending_review",
                    "verification_status": "UNVERIFIED_FIELD_REPORT",
                    "reviewed_by": None,
                    "review_note": None,
                    "reviewed_at": None,
                    "created_at": now,
                },
                {
                    "id": "fld-demo-ap-1",
                    "report_type": "shelter_update",
                    "submitted_by": "krishna@cycloneguard.demo",
                    "submitted_by_name": "Krishna District Authority",
                    "submitted_by_role": "DISTRICT_AUTHORITY",
                    "state": "Andhra Pradesh",
                    "district": "Krishna",
                    "location_label": "Machilipatnam Cyclone Relief Center (Demo)",
                    "shelter_id": None,
                    "shelter_name": "Machilipatnam Cyclone Relief Center (Demo)",
                    "shelter_status": "operational",
                    "verified_occupancy": 640,
                    "food_stock_meals": 8400,
                    "water_stock_liters": 9200,
                    "road_name": None,
                    "road_status": None,
                    "food_distributed_meals": 0,
                    "water_distributed_liters": 0,
                    "medical_distributed_kits": 0,
                    "condition_note": "Demo seed: Verified headcount; standby ambulance stationed outside hall.",
                    "status": "approved",
                    "verification_status": "VERIFIED_AUTHORITY",
                    "reviewed_by": "andhrapradesh@cycloneguard.demo",
                    "review_note": "Verified by AP State Control Room (Demo).",
                    "reviewed_at": now,
                    "created_at": now,
                },
                {
                    "id": "fld-demo-gj-1",
                    "report_type": "road_status",
                    "submitted_by": "kachchh@cycloneguard.demo",
                    "submitted_by_name": "Kachchh District Authority",
                    "submitted_by_role": "DISTRICT_AUTHORITY",
                    "state": "Gujarat",
                    "district": "Kutch",
                    "location_label": "Jakhau Port Causeway (Demo)",
                    "shelter_id": None,
                    "shelter_name": "Jakhau Port Causeway (Demo)",
                    "shelter_status": "operational",
                    "verified_occupancy": 0,
                    "food_stock_meals": 0,
                    "water_stock_liters": 0,
                    "road_name": "Jakhau Port Causeway (Demo)",
                    "road_status": "CLOSED",
                    "food_distributed_meals": 0,
                    "water_distributed_liters": 0,
                    "medical_distributed_kits": 0,
                    "condition_note": "Demo seed: High tide surge & fallen utility poles blocking coastal causeway.",
                    "status": "approved",
                    "verification_status": "VERIFIED_AUTHORITY",
                    "reviewed_by": "gujarat@cycloneguard.demo",
                    "review_note": "Confirmed closure; divert traffic inland (Demo).",
                    "reviewed_at": now,
                    "created_at": now,
                },
            ])
            _VERIFIED_ROAD_STATUS["gujarat::kutch::jakhau port causeway (demo)"] = {
                "key": "gujarat::kutch::jakhau port causeway (demo)",
                "state": "Gujarat",
                "district": "Kutch",
                "road_name": "Jakhau Port Causeway (Demo)",
                "status": "CLOSED",
                "reason": "Demo seed: High tide surge & fallen utility poles blocking coastal causeway.",
                "verified_by": "gujarat@cycloneguard.demo",
                "verified_at": now,
                "source_category": "VERIFIED_AUTHORITY",
            }

        if not _INTERSTATE_REQUESTS:
            _INTERSTATE_REQUESTS.extend([
                {
                    "id": "isx-demo-ka-kl",
                    "requesting_state": "Karnataka",
                    "requesting_state_id": "IN-KA",
                    "requesting_district": "Dakshina Kannada",
                    "settlement_name": "Ullal",
                    "estimated_evacuees": 480,
                    "reason": "Demo request: Surge overflow near border; seeking standby relief beds in Kasaragod.",
                    "preferred_dest_state": "Kerala",
                    "preferred_dest_state_id": "IN-KL",
                    "preferred_dest_district": "Kasaragod",
                    "urgency_level": "HIGH",
                    "notes": "Synthetic demonstration cross-border evacuation request.",
                    "status": "PENDING",
                    "requested_by": "mangaluru@cycloneguard.demo",
                    "reviewed_by": None,
                    "review_note": None,
                    "approved_destinations": [],
                    "created_at": now,
                    "reviewed_at": None,
                },
                {
                    "id": "isx-demo-od-ap",
                    "requesting_state": "Odisha",
                    "requesting_state_id": "IN-OD",
                    "requesting_district": "Puri",
                    "settlement_name": "Gopalpur Coastal Belt",
                    "estimated_evacuees": 720,
                    "reason": "Demo request: Pre-landfall buffer shelters along Odisha–Andhra corridor.",
                    "preferred_dest_state": "Andhra Pradesh",
                    "preferred_dest_state_id": "IN-AP",
                    "preferred_dest_district": "Visakhapatnam",
                    "urgency_level": "CRITICAL",
                    "notes": "Synthetic demonstration request awaiting approval.",
                    "status": "PENDING",
                    "requested_by": "odisha@cycloneguard.demo",
                    "reviewed_by": None,
                    "review_note": None,
                    "approved_destinations": [],
                    "created_at": now,
                    "reviewed_at": None,
                },
                {
                    "id": "isx-demo-ap-tg",
                    "requesting_state": "Andhra Pradesh",
                    "requesting_state_id": "IN-AP",
                    "requesting_district": "Krishna",
                    "settlement_name": "Machilipatnam",
                    "estimated_evacuees": 600,
                    "reason": "Demo request: Inland shelter capacity support in Telangana (IN-TG).",
                    "preferred_dest_state": "Telangana",
                    "preferred_dest_state_id": "IN-TG",
                    "preferred_dest_district": "Khammam",
                    "urgency_level": "HIGH",
                    "notes": "AP (IN-AP) and TG (IN-TG) cross-state demo coordination.",
                    "status": "APPROVED",
                    "requested_by": "andhrapradesh@cycloneguard.demo",
                    "reviewed_by": "telangana@cycloneguard.demo",
                    "review_note": "Demo approval: 600 standby beds confirmed at Khammam inland relief hub.",
                    "approved_destinations": [
                        {
                            "shelter_id": "demo-tg-khammam-01",
                            "shelter_name": "Khammam Inland Relief Hub (Demo)",
                            "state": "Telangana",
                            "district": "Khammam",
                            "capacity": 950,
                            "available_beds": 620,
                            "bed_status_color": "GREEN",
                            "distance_km": 118.4,
                            "travel_min": 145.0,
                            "food_required_3d": 5400,
                            "water_required_3d": 5400,
                        }
                    ],
                    "created_at": now,
                    "reviewed_at": now,
                },
                {
                    "id": "isx-demo-gj-mh",
                    "requesting_state": "Gujarat",
                    "requesting_state_id": "IN-GJ",
                    "requesting_district": "Kutch",
                    "settlement_name": "Mandvi",
                    "estimated_evacuees": 350,
                    "reason": "Demo request: Contingent medical evacuee beds in northern Maharashtra.",
                    "preferred_dest_state": "Maharashtra",
                    "preferred_dest_state_id": "IN-MH",
                    "preferred_dest_district": "Palghar",
                    "urgency_level": "MODERATE",
                    "notes": "Synthetic demo request needing headcount confirmation.",
                    "status": "MORE_INFO_REQUIRED",
                    "requested_by": "gujarat@cycloneguard.demo",
                    "reviewed_by": "maharashtra@cycloneguard.demo",
                    "review_note": "Please confirm ambulance requirement & expected convoy ETA (Demo).",
                    "approved_destinations": [],
                    "created_at": now,
                    "reviewed_at": now,
                },
            ])

        if not _OPERATIONAL_REQUESTS:
            _OPERATIONAL_REQUESTS.extend([
                {
                    "id": "opr-demo-ka-1",
                    "request_type": "CAPACITY_EXPANSION",
                    "title": "Standby College Auditorium Beds (Demo)",
                    "requesting_state": "Karnataka",
                    "requesting_state_id": "IN-KA",
                    "requesting_district": "Dakshina Kannada",
                    "target_state": "Karnataka",
                    "target_district": "Dakshina Kannada",
                    "location_label": "Surathkal High-Ground Complex (Demo)",
                    "quantity": 450,
                    "unit": "beds",
                    "reason": "Demo request: Buffer capacity for incoming coastal fishing wards.",
                    "urgency_level": "HIGH",
                    "status": "PENDING",
                    "requested_by": "mangaluru@cycloneguard.demo",
                    "requested_by_role": "DISTRICT_AUTHORITY",
                    "reviewed_by": None,
                    "review_note": None,
                    "reviewed_at": None,
                    "requester_notified": False,
                    "created_at": now,
                },
                {
                    "id": "opr-demo-od-1",
                    "request_type": "CROSS_DISTRICT_RELIEF",
                    "title": "Mobile Water Tanker Dispatch (Demo)",
                    "requesting_state": "Odisha",
                    "requesting_state_id": "IN-OD",
                    "requesting_district": "Puri",
                    "target_state": "Odisha",
                    "target_district": "Khordha",
                    "location_label": "Puri Relief Depot (Demo)",
                    "quantity": 12000,
                    "unit": "litres",
                    "reason": "Demo request: Drinking water replenishment ahead of 72-hour peak.",
                    "urgency_level": "CRITICAL",
                    "status": "PENDING",
                    "requested_by": "puri@cycloneguard.demo",
                    "requested_by_role": "DISTRICT_AUTHORITY",
                    "reviewed_by": None,
                    "review_note": None,
                    "reviewed_at": None,
                    "requester_notified": False,
                    "created_at": now,
                },
            ])


def hydrate_persistent_state_from_supabase() -> dict[str, int]:
    """Load persistent RBAC/audit/workflow records from Supabase when service_role is configured.

    Merges by ID so existing DB records survive restarts and never overwrite CEO/env credentials.
    """
    if not is_supabase_write_configured():
        return {}

    fr = fetch_field_reports()
    isx = fetch_interstate_requests()
    opr = fetch_operational_requests()
    pend = fetch_pending_accounts()
    roads = fetch_verified_road_statuses()
    audits = fetch_audit_logs(limit=200)

    with _LOCK:
        if fr:
            by_id = {r["id"]: r for r in _FIELD_REPORTS}
            for r in fr:
                if r.get("id"):
                    by_id[r["id"]] = r
            _FIELD_REPORTS[:] = sorted(by_id.values(), key=lambda x: x.get("created_at", ""), reverse=True)
        if isx:
            by_id = {r["id"]: r for r in _INTERSTATE_REQUESTS}
            for r in isx:
                if r.get("id"):
                    by_id[r["id"]] = r
            _INTERSTATE_REQUESTS[:] = sorted(by_id.values(), key=lambda x: x.get("created_at", ""), reverse=True)
        if opr:
            by_id = {r["id"]: r for r in _OPERATIONAL_REQUESTS}
            for r in opr:
                if r.get("id"):
                    by_id[r["id"]] = r
            _OPERATIONAL_REQUESTS[:] = sorted(by_id.values(), key=lambda x: x.get("created_at", ""), reverse=True)
        if pend:
            for p in pend:
                pid = p.get("id")
                if not pid:
                    continue
                _PENDING_ACCOUNTS[pid] = p
                # Rehydrate approved accounts into _USERS without overwriting CEO or demo users.
                if p.get("status") == "APPROVED" and p.get("assigned_role") in (
                    "STATE_AUTHORITY",
                    "DISTRICT_AUTHORITY",
                    "FIELD_OFFICER",
                ):
                    email_low = str(p.get("email", "")).strip().lower()
                    exists = any(str(u.get("email", "")).strip().lower() == email_low for u in _USERS.values())
                    if not exists and p.get("password_hash"):
                        role = p["assigned_role"]
                        st = p.get("state") or "Karnataka"
                        dist = p.get("district") if role in ("DISTRICT_AUTHORITY", "FIELD_OFFICER") else None
                        uid = f"u-{pid}"
                        _USERS[uid] = {
                            "id": uid,
                            "username": p.get("username") or email_low.split("@")[0],
                            "email": email_low,
                            "name": p.get("full_name") or email_low,
                            "role": role,
                            "state": st,
                            "district": dist,
                            "shelter_ids": [],
                            "default_scenario": _STATE_DEFAULT_SCENARIO.get(st, "karavali_demo"),
                            "jurisdiction_label": f"{dist}, {st}" if dist else f"{st} (All Districts)",
                            "is_demo_account": False,
                            "password_hash": p["password_hash"],
                            "created_at": p.get("created_at") or datetime.now(timezone.utc).isoformat(),
                        }
        if roads:
            for r in roads:
                if r.get("key"):
                    _VERIFIED_ROAD_STATUS[r["key"]] = r
        if audits:
            local = _load_audit_logs_unlocked()
            by_id = {e["id"]: e for e in local if e.get("id")}
            for e in audits:
                if e.get("id"):
                    by_id[e["id"]] = e
            merged = sorted(by_id.values(), key=lambda x: x.get("timestamp") or "", reverse=True)[:200]
            try:
                AUDIT_FILE.write_text(json.dumps(merged, indent=2), encoding="utf-8")
            except Exception:
                pass

    return {
        "field_reports": len(fr),
        "interstate_requests": len(isx),
        "operational_requests": len(opr),
        "pending_accounts": len(pend),
        "verified_road_status": len(roads),
        "audit_logs": len(audits),
    }


_seed_demo_workflows()

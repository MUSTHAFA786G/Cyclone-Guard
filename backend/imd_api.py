"""Official India Meteorological Department (IMD) API client (backend-only).

Verified live behavior on https://api.imd.gov.in:
  - /api/v1/cyclonetrack         -> 401 Unauthorized without API key/JWT + IP whitelist
  - /api/v1/cyclonewindwarning   -> 401 Unauthorized without API key/JWT + IP whitelist
  - /api/v1/cyclonecone          -> 401 Unauthorized without API key/JWT + IP whitelist
  - /api/v1/districtwarning      -> 401 Unauthorized without API key/JWT + IP whitelist

Access Requirements (from https://api.imd.gov.in/):
  1. Register an account on the IMD API Management Platform.
  2. Whitelist your server's static public IP address with IMD.
  3. Set IMD_API_KEY and/or IMD_JWT_TOKEN in backend/.env (NEVER in frontend/.env).

This module gracefully caches responses, enforces configurable polling intervals,
handles 401/403/timeout/network failures cleanly, and NEVER fabricates live data.
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any

DEFAULT_IMD_BASE_URL = "https://api.imd.gov.in"
IMD_ENDPOINTS = {
    "cyclone_track": "/api/v1/cyclonetrack",
    "cyclone_wind_warning": "/api/v1/cyclonewindwarning",
    "cyclone_cone": "/api/v1/cyclonecone",
    "district_warning": "/api/v1/districtwarning",
}


class IMDApiError(RuntimeError):
    """Raised when an official IMD API request cannot be completed."""

    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def get_imd_config() -> dict[str, Any]:
    """Return safe IMD configuration metadata (never exposes secret values)."""
    base_url = os.getenv("IMD_API_BASE_URL", DEFAULT_IMD_BASE_URL).strip().rstrip("/")
    api_key = os.getenv("IMD_API_KEY", "").strip()
    jwt_token = os.getenv("IMD_JWT_TOKEN", "").strip()
    poll_interval = max(60, int(os.getenv("IMD_POLL_INTERVAL_SECONDS", "600") or 600))
    timeout_s = max(3, min(30, int(os.getenv("IMD_TIMEOUT_SECONDS", "8") or 8)))
    return {
        "base_url": base_url,
        "credentials_configured": bool(api_key or jwt_token),
        "api_key_set": bool(api_key),
        "jwt_token_set": bool(jwt_token),
        "poll_interval_seconds": poll_interval,
        "timeout_seconds": timeout_s,
        "endpoints": IMD_ENDPOINTS,
        "portal_url": "https://api.imd.gov.in/public/index.php",
        "setup_requirements": [
            "Register at https://api.imd.gov.in/ (IMD API Management Platform).",
            "Whitelist your backend server's static public IP address with IMD.",
            "Set IMD_API_KEY and/or IMD_JWT_TOKEN in backend/.env (server-side only).",
            "Optionally set IMD_POLL_INTERVAL_SECONDS (default 600s) to respect rate limits.",
        ],
    }


class IMDApiClient:
    """Thin caching client for official IMD cyclone and warning endpoints."""

    def __init__(self) -> None:
        self._cache: dict[str, tuple[float, Any]] = {}
        self._last_error: dict[str, str] = {}
        self._last_success_iso: dict[str, str] = {}

    def _headers(self) -> dict[str, str]:
        headers = {
            "Accept": "application/json",
            "User-Agent": "CycloneGuard-Backend/1.0",
        }
        api_key = os.getenv("IMD_API_KEY", "").strip()
        jwt_token = os.getenv("IMD_JWT_TOKEN", "").strip()
        if api_key:
            headers["X-API-Key"] = api_key
            headers["api-key"] = api_key
        if jwt_token:
            headers["Authorization"] = f"Bearer {jwt_token}"
        return headers

    def is_configured(self) -> bool:
        return bool(os.getenv("IMD_API_KEY", "").strip() or os.getenv("IMD_JWT_TOKEN", "").strip())

    def _fetch(self, key: str, force: bool = False) -> Any:
        cfg = get_imd_config()
        ttl = cfg["poll_interval_seconds"]
        now = time.time()

        if not force and key in self._cache:
            ts, payload = self._cache[key]
            if now - ts < ttl:
                return payload

        if not self.is_configured():
            msg = "IMD credentials not configured (IMD_API_KEY / IMD_JWT_TOKEN missing; IP whitelisting required)."
            self._last_error[key] = msg
            raise IMDApiError(msg, status_code=401)

        path = IMD_ENDPOINTS[key]
        url = f"{cfg['base_url']}{path}"
        req = urllib.request.Request(url, headers=self._headers(), method="GET")
        try:
            with urllib.request.urlopen(req, timeout=cfg["timeout_seconds"]) as resp:
                raw = resp.read().decode("utf-8")
                data = json.loads(raw) if raw else {}
                self._cache[key] = (now, data)
                self._last_success_iso[key] = datetime.now(timezone.utc).isoformat()
                self._last_error.pop(key, None)
                return data
        except urllib.error.HTTPError as exc:
            if exc.code == 401:
                msg = f"IMD {path} returned 401 Unauthorized (check IMD_API_KEY / IMD_JWT_TOKEN and static IP whitelist)."
            elif exc.code == 403:
                msg = f"IMD {path} returned 403 Forbidden (verify server public IP is whitelisted on api.imd.gov.in)."
            else:
                msg = f"IMD {path} returned HTTP {exc.code}."
            self._last_error[key] = msg
            raise IMDApiError(msg, status_code=exc.code) from exc
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            msg = f"IMD {path} unreachable or invalid JSON: {exc}"
            self._last_error[key] = msg
            raise IMDApiError(msg) from exc

    def fetch_cyclone_track(self, force: bool = False) -> Any:
        return self._fetch("cyclone_track", force=force)

    def fetch_cyclone_wind_warning(self, force: bool = False) -> Any:
        return self._fetch("cyclone_wind_warning", force=force)

    def fetch_cyclone_cone(self, force: bool = False) -> Any:
        return self._fetch("cyclone_cone", force=force)

    def fetch_district_warnings(self, force: bool = False) -> Any:
        return self._fetch("district_warning", force=force)

    def status(self) -> dict[str, Any]:
        cfg = get_imd_config()
        return {
            **cfg,
            "last_errors": dict(self._last_error),
            "last_success_by_endpoint": dict(self._last_success_iso),
            "cached_endpoints": list(self._cache.keys()),
        }


imd_client = IMDApiClient()

"""Root ASGI entrypoint shim for hosts running `uvicorn main:app` from the repo root.

Loads `backend/main.py` under a distinct module name to avoid circular imports
while keeping `backend/` as the primary working directory configuration.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

_spec = importlib.util.spec_from_file_location(
    "cycloneguard_backend_main",
    _BACKEND_DIR / "main.py",
)
if _spec is None or _spec.loader is None:
    raise RuntimeError(f"Could not load backend ASGI module from {_BACKEND_DIR / 'main.py'}")

_mod = importlib.util.module_from_spec(_spec)
sys.modules["cycloneguard_backend_main"] = _mod
_spec.loader.exec_module(_mod)

app = _mod.app

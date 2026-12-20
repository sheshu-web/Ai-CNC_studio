"""Application configuration and engine capability checks."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
PROJECTS_DIR = DATA_DIR / "projects"
UPLOADS_DIR = DATA_DIR / "uploads"
SETTINGS_FILE = DATA_DIR / "server_settings.json"
DB_FILE = DATA_DIR / "studio_db.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)
PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def load_server_settings() -> dict[str, Any]:
    """Load non-secret server settings and optional key indicator."""
    defaults: dict[str, Any] = {
        "default_units": "mm",
        "theme": "dark",
        "gemini_model": "gemini-3.5-flash-lite",
        "safety_require_dry_run_ack": True,
        "safety_require_machinist_review": True,
        "default_safe_z_mm": 10.0,
    }
    if SETTINGS_FILE.exists():
        try:
            saved = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            defaults.update({k: v for k, v in saved.items() if k != "gemini_api_key"})
        except Exception:
            pass
    return defaults


def save_server_settings(payload: dict[str, Any]) -> dict[str, Any]:
    """Persist server settings safely without exposing secrets."""
    current = {}
    if SETTINGS_FILE.exists():
        try:
            current = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        except Exception:
            current = {}

    for key in (
        "default_units",
        "theme",
        "gemini_model",
        "safety_require_dry_run_ack",
        "safety_require_machinist_review",
        "default_safe_z_mm",
    ):
        if key in payload and payload[key] is not None:
            current[key] = payload[key]

    if "gemini_api_key" in payload and isinstance(payload["gemini_api_key"], str):
        stripped = payload["gemini_api_key"].strip()
        if stripped:
            current["gemini_api_key"] = stripped
        elif payload.get("clear_gemini_api_key"):
            current.pop("gemini_api_key", None)

    SETTINGS_FILE.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return load_server_settings()


def get_gemini_api_key() -> str | None:
    """Resolve Gemini API key from environment or server-side settings file."""
    env_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if env_key and env_key.strip():
        return env_key.strip()
    if SETTINGS_FILE.exists():
        try:
            data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            key = data.get("gemini_api_key")
            if isinstance(key, str) and key.strip():
                return key.strip()
        except Exception:
            pass
    return None


def _ensure_cadquery_importable() -> None:
    """Ensure CadQuery loads on Windows even if the optional nlopt sketch-solver DLL is missing."""
    import sys
    import types

    try:
        import nlopt  # noqa: F401
    except Exception:
        if "nlopt" not in sys.modules:
            sys.modules["nlopt"] = types.ModuleType("nlopt")


def get_engine_status() -> dict[str, Any]:
    """Probe installed CAD/CAM/AI libraries honestly."""
    _ensure_cadquery_importable()

    def _has(mod: str) -> tuple[bool, str | None]:
        try:
            m = __import__(mod)
            return True, getattr(m, "__version__", "installed")
        except Exception as exc:
            return False, str(exc)

    cq_ok, cq_info = _has("cadquery")
    tm_ok, tm_info = _has("trimesh")
    sh_ok, sh_info = _has("shapely")
    dxf_ok, dxf_info = _has("ezdxf")
    rl_ok, rl_info = _has("reportlab")
    genai_ok, genai_info = _has("google.genai")
    api_key_set = get_gemini_api_key() is not None

    return {
        "cad_kernel": {
            "name": "Open CASCADE (CadQuery)",
            "available": cq_ok,
            "version": cq_info if cq_ok else None,
            "detail": "Real B-Rep solid modeling & STEP/STL export" if cq_ok else cq_info,
        },
        "mesh_engine": {
            "name": "Trimesh",
            "available": tm_ok,
            "version": tm_info if tm_ok else None,
        },
        "cam_geometry": {
            "name": "Shapely + NumPy CAM",
            "available": sh_ok,
            "version": sh_info if sh_ok else None,
        },
        "dxf_engine": {
            "name": "ezdxf",
            "available": dxf_ok,
            "version": dxf_info if dxf_ok else None,
        },
        "pdf_engine": {
            "name": "ReportLab",
            "available": rl_ok,
            "version": rl_info if rl_ok else None,
        },
        "ai_engine": {
            "name": "Google Gemini API",
            "sdk_available": genai_ok,
            "api_key_configured": api_key_set,
            "mode": "gemini_live" if (genai_ok and api_key_set) else "geometric_inspector",
            "detail": (
                "Gemini multimodal engineering analysis ready"
                if (genai_ok and api_key_set)
                else "Server GEMINI_API_KEY not configured; deterministic geometry inspector active"
            ),
        },
    }

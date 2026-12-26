"""Persistent JSON repository for projects and uploaded engineering references."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import shutil
import uuid
from pathlib import Path

from app.config import DB_FILE, UPLOADS_DIR
from app.models.schemas import ActivityEntry, Project
from app.services.samples import build_default_samples

# Canonical sample IDs are descriptive (e.g. "sample-01-2d-plate"), but the
# short form ("sample-01") is the natural handle users/API clients reach for.
# Resolve short aliases to the canonical ID everywhere a project is looked
# up, so list/get/drawing/CAM/G-code all agree on the same project.
SAMPLE_ALIASES: dict[str, str] = {
    "sample-01": "sample-01-2d-plate",
    "sample-02": "sample-02-3d-plate",
    "sample-03": "sample-03-spur-gear",
    "sample-04": "sample-04-stepped-shaft",
    "sample-05": "sample-05-bracket",
    "sample-06": "sample-06-flange",
    "sample-07": "sample-07-enclosure",
    "sample-08": "sample-08-bearing-housing",
}
SAMPLE_IDS: frozenset[str] = frozenset(SAMPLE_ALIASES.values())


def resolve_project_id(project_id: str) -> str:
    """Map a short sample alias (sample-01) to its canonical project ID."""
    return SAMPLE_ALIASES.get(project_id.strip().lower(), project_id)


def _save_raw(items: list[dict]) -> None:
    DB_FILE.parent.mkdir(parents=True, exist_ok=True)
    DB_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")


def _seeded(items: list[dict]) -> list[dict]:
    """Ensure every default sample exists in the DB exactly once.

    Existing rows (including samples mutated by CAM/G-code runs and any
    user-created projects) are preserved as-is; only missing samples are
    appended. This keeps samples usable after ephemeral-disk restarts or
    partial DBs without duplicating them on repeated calls.
    """
    present = {item.get("id") for item in items if isinstance(item, dict)}
    if SAMPLE_IDS <= present:
        return items
    missing = [p.model_dump() for p in build_default_samples() if p.id not in present]
    if not missing:
        return items
    merged = items + missing
    _save_raw(merged)
    return merged


def _load_raw() -> list[dict]:
    if not DB_FILE.exists():
        return _seeded([])
    try:
        data = json.loads(DB_FILE.read_text(encoding="utf-8"))
    except Exception:
        data = []
    if not isinstance(data, list):
        data = []
    # Drop malformed rows rather than failing every project lookup.
    data = [item for item in data if isinstance(item, dict) and item.get("id")]
    return _seeded(data)


def list_projects() -> list[Project]:
    return [Project(**item) for item in _load_raw()]


def get_project(project_id: str) -> Project | None:
    canonical = resolve_project_id(project_id)
    for item in _load_raw():
        if item.get("id") == canonical:
            return Project(**item)
    return None


def save_project(project: Project) -> Project:
    # Persist under the canonical ID so an alias-addressed mutation
    # (CAM/G-code on sample-01) updates the seeded sample row instead of
    # creating a duplicate alias row.
    project.id = resolve_project_id(project.id)
    project.updated_at = datetime.now(timezone.utc).isoformat()
    raw = _load_raw()
    replaced = False
    for idx, item in enumerate(raw):
        if item.get("id") == project.id:
            raw[idx] = project.model_dump()
            replaced = True
            break
    if not replaced:
        raw.insert(0, project.model_dump())
    _save_raw(raw)
    return project


def delete_project(project_id: str) -> bool:
    canonical = resolve_project_id(project_id)
    raw = _load_raw()
    filtered = [item for item in raw if item.get("id") != canonical]
    if len(filtered) == len(raw):
        return False
    _save_raw(filtered)
    proj_upload_dir = UPLOADS_DIR / canonical
    if proj_upload_dir.exists():
        shutil.rmtree(proj_upload_dir, ignore_errors=True)
    return True


def duplicate_project(project_id: str) -> Project | None:
    src = get_project(project_id)
    if src is None:
        return None
    now = datetime.now(timezone.utc).isoformat()
    new_id = f"proj-{uuid.uuid4().hex[:8]}"
    copy = src.model_copy(deep=True)
    copy.id = new_id
    copy.name = f"{src.name} (Copy)"
    copy.is_sample = False
    copy.sample_code = None
    copy.created_at = now
    copy.updated_at = now
    copy.activity_log.insert(
        0,
        ActivityEntry(
            id=f"act-{uuid.uuid4().hex[:6]}",
            timestamp=now,
            category="project",
            title="Project duplicated",
            detail=f"Duplicated from {src.name}",
        ),
    )
    return save_project(copy)


def append_activity(project: Project, category: str, title: str, detail: str) -> None:
    project.activity_log.insert(
        0,
        ActivityEntry(
            id=f"act-{uuid.uuid4().hex[:6]}",
            timestamp=datetime.now(timezone.utc).isoformat(),
            category=category,  # type: ignore[arg-type]
            title=title,
            detail=detail,
        ),
    )
    project.activity_log = project.activity_log[:40]

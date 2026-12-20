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


def _load_raw() -> list[dict]:
    if not DB_FILE.exists():
        samples = build_default_samples()
        _save_raw([p.model_dump() for p in samples])
        return [p.model_dump() for p in samples]
    try:
        data = json.loads(DB_FILE.read_text(encoding="utf-8"))
        if not data:
            samples = build_default_samples()
            _save_raw([p.model_dump() for p in samples])
            return [p.model_dump() for p in samples]
        return data
    except Exception:
        samples = build_default_samples()
        _save_raw([p.model_dump() for p in samples])
        return [p.model_dump() for p in samples]


def _save_raw(items: list[dict]) -> None:
    DB_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")


def list_projects() -> list[Project]:
    return [Project(**item) for item in _load_raw()]


def get_project(project_id: str) -> Project | None:
    for item in _load_raw():
        if item.get("id") == project_id:
            return Project(**item)
    return None


def save_project(project: Project) -> Project:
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
    raw = _load_raw()
    filtered = [item for item in raw if item.get("id") != project_id]
    if len(filtered) == len(raw):
        return False
    _save_raw(filtered)
    proj_upload_dir = UPLOADS_DIR / project_id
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

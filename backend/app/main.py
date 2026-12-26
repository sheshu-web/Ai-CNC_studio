"""AI CNC Studio — FastAPI Backend Application."""

from __future__ import annotations

from datetime import datetime, timezone
import mimetypes
import os
from pathlib import Path
from typing import Any
import uuid

from fastapi import Body, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.config import (
    UPLOADS_DIR,
    get_engine_status,
    load_server_settings,
    save_server_settings,
)
from app.models.schemas import (
    CamOperation,
    GCodeVersion,
    MachineConfig,
    MachiningParams,
    Project,
    ProjectCreate,
    ProjectUpdate,
    ReferenceFile,
    ToolConfig,
)
from app.services.ai_copilot import run_ai_engineering_analysis
from app.services.cad_engine import build_project_cad_shape, export_cad_bytes
from app.services.cam_engine import generate_project_toolpaths
from app.services.drawing_engine import (
    compute_engineering_drawing_data,
    export_dxf_bytes,
    export_pdf_report_bytes,
)
from app.services.materials_machines import (
    CONTROLLER_PROFILES,
    MACHINE_PRESETS,
    MATERIALS_DB,
    calculate_cutting_parameters,
)
from app.services.postprocessor import postprocess_toolpath
from app.services.storage import (
    append_activity,
    delete_project,
    duplicate_project,
    get_project,
    list_projects,
    save_project,
)

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".dxf", ".step", ".stp", ".stl", ".obj"}

app = FastAPI(
    title="AI CNC Studio API",
    description="Industrial CAD/CAM Manufacturing Platform Backend",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "AI CNC Studio", "engines": get_engine_status()}


@app.get("/api/system/engines")
def system_engines() -> dict[str, Any]:
    return get_engine_status()


@app.get("/api/settings")
def get_settings() -> dict[str, Any]:
    return {"settings": load_server_settings(), "engines": get_engine_status()}


@app.put("/api/settings")
def update_settings(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    updated = save_server_settings(payload)
    return {"settings": updated, "engines": get_engine_status()}


@app.get("/api/catalog/materials-machines")
def get_catalog() -> dict[str, Any]:
    return {
        "materials": MATERIALS_DB,
        "machines": MACHINE_PRESETS,
        "controllers": CONTROLLER_PROFILES,
    }


class FeedCalcRequest(BaseModel):
    material: str = "Aluminium 6061-T6"
    tool_diameter_mm: float = 6.0
    flutes: int = 3
    cutting_material: str = "carbide"
    max_spindle_rpm: int = 8100
    max_feed_rate: float = 16500.0
    machine_type: str = "milling"
    stock_diameter_mm: float | None = None
    stepover_pct: float = 45.0
    cutting_depth_mm: float | None = None


@app.post("/api/cam/calculate-feeds")
def calculate_feeds(req: FeedCalcRequest) -> dict[str, Any]:
    return calculate_cutting_parameters(
        material_name=req.material,
        tool_diameter_mm=req.tool_diameter_mm,
        flutes=req.flutes,
        cutting_material=req.cutting_material,
        max_spindle_rpm=req.max_spindle_rpm,
        max_feed_rate=req.max_feed_rate,
        machine_type=req.machine_type,
        stock_diameter_mm=req.stock_diameter_mm,
        stepover_pct=req.stepover_pct,
        cutting_depth_mm=req.cutting_depth_mm,
    )


@app.get("/api/projects")
def api_list_projects() -> list[Project]:
    return list_projects()


@app.post("/api/projects")
def api_create_project(payload: ProjectCreate) -> Project:
    now = datetime.now(timezone.utc).isoformat()
    proj_id = f"proj-{uuid.uuid4().hex[:8]}"
    preset = MACHINE_PRESETS[payload.machine_type][0]
    d = payload.dimensions
    sx = round((d.length_x or d.diameter or 120.0) + 6.0, 2)
    sy = round((d.width_y or d.diameter or 80.0) + 6.0, 2)
    sz = round((d.material_thickness or d.height_z or 12.0) + 2.0, 2)

    default_tool = ToolConfig(
        tool_number=1,
        name="T1 CNMG Turning Insert" if payload.machine_type == "lathe" else "T1 Ø6mm 3FL Carbide Endmill",
        tool_type="turning_od" if payload.machine_type == "lathe" else "flat_endmill",
        diameter=12.0 if payload.machine_type == "lathe" else 6.0,
        flutes=1 if payload.machine_type == "lathe" else 3,
    )
    calc = calculate_cutting_parameters(
        material_name=payload.material,
        tool_diameter_mm=default_tool.diameter,
        flutes=default_tool.flutes,
        cutting_material=default_tool.cutting_material,
        max_spindle_rpm=preset["max_spindle_rpm"],
        max_feed_rate=preset["max_feed_rate"],
        machine_type=payload.machine_type,
        stock_diameter_mm=d.diameter,
    )

    default_op_type = "turning" if payload.machine_type == "lathe" else ("profile" if payload.machine_type == "router" else "contour")
    default_ops = [
        CamOperation(
            id=f"op-{uuid.uuid4().hex[:6]}",
            name="OP10 Primary Contour / Turning" if payload.machine_type != "router" else "OP10 Profile Cutout",
            op_type=default_op_type,
            strategy="od_rough_finish" if payload.machine_type == "lathe" else "contour_offset",
            tool=default_tool,
            stepdown=calc["recommended_stepdown"],
            feed_rate=calc["feed_rate"],
            plunge_rate=calc["plunge_rate"],
            spindle_speed=calc["spindle_speed"],
            target_depth=float(d.material_thickness or d.height_z or 12.0),
        )
    ]

    proj = Project(
        id=proj_id,
        name=payload.name,
        description=payload.description,
        material=payload.material,
        units=payload.units,
        quantity=payload.quantity,
        status="draft",
        part_template=payload.part_template,
        dimensions=d,
        machine_config=MachineConfig(
            machine_type=payload.machine_type,
            controller=preset["controller"],
            machine_model=preset["machine_model"],
            axes=preset["axes"],
            travel_x=preset["travel_x"],
            travel_y=preset["travel_y"],
            travel_z=preset["travel_z"],
            max_spindle_rpm=preset["max_spindle_rpm"],
            max_feed_rate=preset["max_feed_rate"],
            material=payload.material,
            tool=default_tool,
            machining=MachiningParams(
                spindle_speed=calc["spindle_speed"],
                feed_rate=calc["feed_rate"],
                plunge_rate=calc["plunge_rate"],
                cutting_depth=calc["recommended_stepdown"],
                stock_x=sx,
                stock_y=sy,
                stock_z=sz,
                stock_diameter=d.diameter + 4.0 if d.diameter else None,
                coolant=calc["recommended_coolant"],
            ),
        ),
        operations=default_ops,
        created_at=now,
        updated_at=now,
    )
    append_activity(proj, "project", "Created CNC project", f"{proj.name} ({proj.machine_config.machine_type}, {proj.material})")
    return save_project(proj)


@app.get("/api/projects/{project_id}")
def api_get_project(project_id: str) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return proj


@app.patch("/api/projects/{project_id}")
def api_update_project(project_id: str, payload: ProjectUpdate) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")

    if payload.name is not None:
        proj.name = payload.name
    if payload.description is not None:
        proj.description = payload.description
    if payload.material is not None:
        proj.material = payload.material
        proj.machine_config.material = payload.material
    if payload.units is not None:
        proj.units = payload.units
    if payload.quantity is not None:
        proj.quantity = payload.quantity
    if payload.status is not None:
        proj.status = payload.status
    if payload.part_template is not None:
        proj.part_template = payload.part_template
    if payload.dimensions is not None:
        proj.dimensions = payload.dimensions
    if payload.machine_config is not None:
        proj.machine_config = payload.machine_config
    if payload.operations is not None:
        proj.operations = payload.operations
    if payload.custom_annotations is not None:
        proj.custom_annotations = payload.custom_annotations
    if payload.machinist_signoff is not None:
        proj.machinist_signoff = payload.machinist_signoff

    append_activity(proj, "project", "Updated project configuration", f"Status: {proj.status}")
    return save_project(proj)


@app.delete("/api/projects/{project_id}")
def api_delete_project(project_id: str) -> dict[str, Any]:
    ok = delete_project(project_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"deleted": True, "id": project_id}


@app.post("/api/projects/{project_id}/duplicate")
def api_duplicate_project(project_id: str) -> Project:
    dup = duplicate_project(project_id)
    if dup is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return dup


@app.post("/api/projects/{project_id}/references")
async def api_upload_reference(
    project_id: str,
    file: UploadFile = File(...),
    category: str = Form("drawing_2d"),
) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")

    orig_name = file.filename or "reference"
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file extension '{ext}'. Allowed: {sorted(ALLOWED_EXTENSIONS)}")

    proj_dir = UPLOADS_DIR / proj.id  # canonical ID (resolves sample aliases)
    proj_dir.mkdir(parents=True, exist_ok=True)
    ref_id = f"ref-{uuid.uuid4().hex[:8]}"
    dest = proj_dir / f"{ref_id}{ext}"
    content = await file.read()
    dest.write_bytes(content)

    mime = file.content_type or mimetypes.guess_type(orig_name)[0] or "application/octet-stream"
    ref = ReferenceFile(
        id=ref_id,
        filename=orig_name,
        category=category,  # type: ignore[arg-type]
        extension=ext,
        size_bytes=len(content),
        mime_type=mime,
        stored_path=str(dest),
        uploaded_at=datetime.now(timezone.utc).isoformat(),
    )
    proj.references.append(ref)
    if ext in (".step", ".stp", ".stl", ".obj") and proj.part_template == "custom_parametric":
        proj.part_template = "uploaded_cad"
    append_activity(proj, "upload", "Uploaded reference asset", f"{orig_name} ({len(content)} bytes)")
    return save_project(proj)


@app.delete("/api/projects/{project_id}/references/{ref_id}")
def api_delete_reference(project_id: str, ref_id: str) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    kept = []
    for r in proj.references:
        if r.id == ref_id:
            Path(r.stored_path).unlink(missing_ok=True)
        else:
            kept.append(r)
    proj.references = kept
    append_activity(proj, "upload", "Removed reference asset", ref_id)
    return save_project(proj)


@app.get("/api/projects/{project_id}/references/{ref_id}/file")
def api_get_reference_file(project_id: str, ref_id: str):
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    for r in proj.references:
        if r.id == ref_id:
            p = Path(r.stored_path)
            if not p.exists():
                raise HTTPException(status_code=404, detail="File missing on disk")
            return FileResponse(p, media_type=r.mime_type, filename=r.filename)
    raise HTTPException(status_code=404, detail="Reference not found")


@app.post("/api/projects/{project_id}/ai-analyze")
def api_ai_analyze(project_id: str, payload: dict[str, Any] = Body(default={})) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    note = str(payload.get("note", ""))
    analysis = run_ai_engineering_analysis(proj, prompt_note=note)
    proj.ai_analysis = analysis
    if proj.status == "draft":
        proj.status = "analyzed"
    append_activity(proj, "ai", "Ran AI Engineering Analysis", f"Mode: {analysis.engine_mode} | Score: {analysis.feasibility_score}/100")
    return save_project(proj)


@app.post("/api/projects/{project_id}/ai-confirm")
def api_ai_confirm(project_id: str, payload: dict[str, Any] = Body(default={})) -> Project:
    """Human confirmation step before applying AI-extracted dimensions to the project."""
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    if proj.ai_analysis is None:
        raise HTTPException(status_code=400, detail="No AI analysis to confirm.")

    confirmed_keys = set(payload.get("confirmed_keys", []))
    apply_to_dimensions = bool(payload.get("apply_to_dimensions", True))

    for item in proj.ai_analysis.extracted_dimensions:
        if not confirmed_keys or item.key in confirmed_keys:
            item.confirmed = True
            if apply_to_dimensions and isinstance(item.value, (int, float)):
                val = float(item.value)
                if item.key == "length_x":
                    proj.dimensions.length_x = val
                elif item.key == "width_y":
                    proj.dimensions.width_y = val
                elif item.key in ("height_z", "material_thickness"):
                    proj.dimensions.material_thickness = val
                    proj.dimensions.height_z = val
                elif item.key == "diameter":
                    proj.dimensions.diameter = val
                elif item.key == "chamfer":
                    proj.dimensions.chamfer = val
                elif item.key == "radius":
                    proj.dimensions.radius = val

    proj.ai_analysis.human_confirmed = True
    append_activity(proj, "ai", "Human-confirmed AI extracted dimensions", "Operator verified extracted measurements.")
    return save_project(proj)


@app.get("/api/projects/{project_id}/cad-mesh")
def api_get_cad_mesh(project_id: str) -> dict[str, Any]:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    _, mesh_data = build_project_cad_shape(proj)
    return mesh_data


@app.get("/api/projects/{project_id}/drawing")
def api_get_drawing(project_id: str) -> dict[str, Any]:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return compute_engineering_drawing_data(proj)


@app.post("/api/projects/{project_id}/cam/generate")
def api_generate_cam(project_id: str) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    tp = generate_project_toolpaths(proj)
    proj.toolpath_result = tp
    if tp.valid_for_export:
        proj.status = "cam_ready"
    append_activity(
        proj,
        "cam",
        "Generated CAM toolpaths",
        f"{len(tp.segments)} moves | Cut {tp.total_cut_distance_mm:.1f} mm | Est {tp.estimated_cycle_time_sec:.1f} s | Warnings: {len(tp.warnings)}",
    )
    return save_project(proj)


@app.post("/api/projects/{project_id}/gcode/postprocess")
def api_postprocess_gcode(project_id: str, payload: dict[str, Any] = Body(default={})) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    tp = proj.toolpath_result or generate_project_toolpaths(proj)
    proj.toolpath_result = tp
    controller = payload.get("controller") or proj.machine_config.controller
    label = payload.get("label")
    try:
        gv = postprocess_toolpath(proj, tp, controller_override=controller, label=label)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    proj.gcode_versions.insert(0, gv)
    proj.gcode_versions = proj.gcode_versions[:15]
    if gv.validated:
        proj.status = "validated"
    append_activity(proj, "gcode", "Postprocessed NC G-code", f"{gv.label} ({gv.line_count} lines, {controller})")
    return save_project(proj)


@app.post("/api/projects/{project_id}/gcode/save-version")
def api_save_gcode_version(project_id: str, payload: dict[str, Any] = Body(...)) -> Project:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    code = str(payload.get("code", ""))
    label = str(payload.get("label", f"Manual Edit Rev {len(proj.gcode_versions) + 1}"))
    controller = payload.get("controller") or proj.machine_config.controller
    lines = code.splitlines()

    # Basic G-code syntax validation
    warnings: list[str] = []
    if not any("M30" in ln or "M02" in ln or "M2" in ln for ln in lines):
        warnings.append("Missing program end command (M30 or M02).")
    if not any("G90" in ln or "G91" in ln for ln in lines):
        warnings.append("Missing positioning mode (G90/G91).")
    if not any("S" in ln and ("M03" in ln or "M3" in ln) for ln in lines):
        warnings.append("No spindle start command (M03 S...) detected.")

    gv = GCodeVersion(
        id=f"gcode-{uuid.uuid4().hex[:8]}",
        label=label,
        controller=controller,
        created_at=datetime.now(timezone.utc).isoformat(),
        line_count=len(lines),
        code=code,
        line_segment_map=payload.get("line_segment_map", {}),
        validated=len(warnings) == 0,
        warnings=warnings,
    )
    proj.gcode_versions.insert(0, gv)
    proj.gcode_versions = proj.gcode_versions[:15]
    append_activity(proj, "gcode", "Saved G-code version", f"{label} ({len(lines)} lines)")
    return save_project(proj)


@app.post("/api/projects/{project_id}/gcode/validate")
def api_validate_gcode(project_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    code = str(payload.get("code", ""))
    lines = code.splitlines()
    issues: list[dict[str, Any]] = []
    mc = proj.machine_config

    for idx, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line or line.startswith("(") or line.startswith(";") or line == "%":
            continue
        # Parse X, Y, Z values safely
        for axis, limit in (("X", mc.travel_x), ("Y", mc.travel_y), ("Z", mc.travel_z)):
            if axis in line:
                try:
                    part = line.split(axis, 1)[1]
                    num_str = ""
                    for ch in part:
                        if ch in "+-.0123456789":
                            num_str += ch
                        else:
                            break
                    if num_str:
                        val = float(num_str)
                        if abs(val) > limit:
                            issues.append({"line": idx, "severity": "error", "message": f"{axis}{val} exceeds machine travel limit (±{limit} mm)."})
                except Exception:
                    pass

    if not any("M30" in ln or "M02" in ln or "M2" in ln for ln in lines):
        issues.append({"line": len(lines), "severity": "warning", "message": "Program does not terminate with M30 or M02."})

    return {"valid": not any(i["severity"] == "error" for i in issues), "line_count": len(lines), "issues": issues}


@app.get("/api/projects/{project_id}/export/{fmt}")
def api_export_file(project_id: str, fmt: str):
    proj = get_project(project_id)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")

    fmt_l = fmt.lower()
    if fmt_l in ("step", "stp", "stl"):
        try:
            data, mime, fname = export_cad_bytes(proj, fmt_l)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        append_activity(proj, "export", f"Exported {fmt_l.upper()} CAD file", fname)
        save_project(proj)
        return Response(content=data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{fname}"'})

    if fmt_l == "dxf":
        data = export_dxf_bytes(proj)
        fname = f"{proj.id}.dxf"
        append_activity(proj, "export", "Exported DXF engineering drawing", fname)
        save_project(proj)
        return Response(content=data, media_type="application/dxf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})

    if fmt_l == "pdf":
        data = export_pdf_report_bytes(proj)
        fname = f"{proj.id}-manufacturing-report.pdf"
        append_activity(proj, "export", "Exported PDF manufacturing report", fname)
        save_project(proj)
        return Response(content=data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})

    if fmt_l in ("nc", "gcode", "ngc", "mpf"):
        signoff = proj.machinist_signoff or {}
        if not (signoff.get("qualified_review") and signoff.get("machine_verified") and signoff.get("dry_run_acknowledged")):
            raise HTTPException(
                status_code=400,
                detail="Export blocked: Qualified machinist review, machine-specific verification, and controlled dry-run acknowledgement are required before downloading executable G-code.",
            )
        if not proj.toolpath_result or not proj.toolpath_result.valid_for_export:
            raise HTTPException(
                status_code=400,
                detail="Export blocked: Toolpaths must pass collision and travel-limit validation prior to G-code export.",
            )
        if not proj.gcode_versions:
            gv = postprocess_toolpath(proj, proj.toolpath_result)
            proj.gcode_versions.insert(0, gv)
        gv = proj.gcode_versions[0]
        ext = CONTROLLER_PROFILES.get(gv.controller, {}).get("file_extension", ".nc")
        fname = f"{proj.id}_{gv.controller}{ext}"
        append_activity(proj, "export", "Exported validated NC program", fname)
        save_project(proj)
        return Response(content=gv.code.encode("utf-8"), media_type="text/plain", headers={"Content-Disposition": f'attachment; filename="{fname}"'})

    raise HTTPException(status_code=400, detail=f"Unsupported export format: {fmt}")


# ---------------------------------------------------------------------------
# Production frontend serving (single-service hosting, e.g. Render).
# When a built frontend dist is present, serve it same-origin so /api and
# the UI share one origin. API routes above always win; unknown /api paths
# return JSON 404, everything else falls back to index.html (SPA).
# ---------------------------------------------------------------------------
def _find_frontend_dist() -> Path | None:
    candidates: list[Path] = []
    env_dir = os.environ.get("FRONTEND_DIST")
    if env_dir:
        candidates.append(Path(env_dir))
    here = Path(__file__).resolve()
    candidates += [
        Path("/app/frontend/dist"),                 # Docker image layout
        here.parents[2] / "frontend" / "dist",      # repo layout: backend/app -> repo/frontend/dist
        Path.cwd() / "frontend" / "dist",
        Path.cwd() / "dist",
    ]
    for cand in candidates:
        if (cand / "index.html").is_file():
            return cand
    return None


FRONTEND_DIST = _find_frontend_dist()

if FRONTEND_DIST is not None:
    _assets_dir = FRONTEND_DIST / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "Not found"})
        if full_path:
            candidate = (FRONTEND_DIST / full_path).resolve()
            if candidate.is_file() and FRONTEND_DIST.resolve() in candidate.parents:
                return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")

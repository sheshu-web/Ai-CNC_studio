"""Deterministic machine-specific G-code postprocessors (GRBL, Fanuc, Siemens, LinuxCNC)."""

from __future__ import annotations

from datetime import datetime, timezone
import uuid

from app.models.schemas import ControllerType, GCodeVersion, Project, ToolpathResult
from app.services.materials_machines import CONTROLLER_PROFILES


def postprocess_toolpath(
    project: Project,
    toolpath: ToolpathResult,
    controller_override: ControllerType | None = None,
    label: str | None = None,
) -> GCodeVersion:
    """Translate validated CAM ToolpathSegments into machine-specific G-code with line->segment index mapping."""
    if not toolpath.segments:
        raise ValueError("Cannot postprocess empty toolpath. Generate valid CAM toolpaths first.")

    controller: ControllerType = controller_override or project.machine_config.controller
    mc = project.machine_config
    profile = CONTROLLER_PROFILES[controller]
    units_code = "G21" if project.units == "mm" else "G20"
    scale = 1.0 if project.units == "mm" else 1.0 / 25.4
    now_iso = datetime.now(timezone.utc).isoformat()

    lines: list[str] = []
    line_seg_map: dict[str, int] = {}
    warnings: list[str] = [f"[{w.severity.upper()}] {w.message}" for w in toolpath.warnings]

    def emit(txt: str, seg_idx: int | None = None) -> None:
        line_num = len(lines) + 1
        lines.append(txt)
        if seg_idx is not None:
            line_seg_map[str(line_num)] = seg_idx

    comment_open = ";" if controller == "siemens" else "("
    comment_close = "" if controller == "siemens" else ")"

    def cmt(msg: str) -> str:
        return f"{comment_open} {msg}{comment_close}"

    # Program header
    if controller == "fanuc":
        emit("%")
        emit("O1001 " + cmt(f"AI CNC STUDIO - {project.name.upper()}"))
    elif controller == "siemens":
        emit(f";%_N_{project.id.upper()}_MPF")
        emit(cmt(f"AI CNC STUDIO - {project.name}"))
    else:
        emit(cmt(f"AI CNC STUDIO - {project.name}"))

    emit(cmt(f"POSTPROCESSOR: {profile['name']} | MACHINE: {mc.machine_model}"))
    emit(cmt(f"MATERIAL: {project.material} | UNITS: {project.units.upper()} | WCS: {mc.wcs}"))
    emit(cmt("SAFETY: REQUIRE MACHINIST REVIEW AND CONTROLLED DRY-RUN BEFORE MACHINING"))

    if controller == "linuxcnc":
        emit(f"G17 {units_code} G40 G49 G64 P0.05 G80 G90")
    elif controller == "siemens":
        emit(f"G17 {units_code} G40 G90 {mc.wcs}")
    elif controller == "grbl":
        emit(f"G17 {units_code} G90 {mc.wcs}")
    else:
        emit(f"G17 {units_code} G40 G49 G80 G90 {mc.wcs}")

    current_op_id: str | None = None
    current_tool_num: int | None = None
    current_rpm: int | None = None
    last_motion: str | None = None
    op_map = {op.id: op for op in project.operations}

    for seg_idx, seg in enumerate(toolpath.segments):
        if seg.op_id != current_op_id:
            current_op_id = seg.op_id
            op = op_map.get(seg.op_id)
            emit("")
            emit(cmt(f"OPERATION: {seg.op_name}"))
            if op is not None:
                t = op.tool
                if current_tool_num != t.tool_number:
                    current_tool_num = t.tool_number
                    if controller == "grbl":
                        emit(cmt(f"TOOL CHANGE PAUSE: T{t.tool_number} {t.name}"))
                    elif controller == "siemens":
                        emit(f'T="{t.name[:16]}" M6')
                    else:
                        emit(f"T{t.tool_number:02d} M06 {cmt(t.name)}")
                        emit(f"G43 H{t.tool_number:02d} Z{mc.machining.safe_z * scale:.3f}")
                if current_rpm != seg.spindle_rpm:
                    current_rpm = seg.spindle_rpm
                    emit(f"S{seg.spindle_rpm} M03")
                if mc.machining.coolant in ("flood", "mist") and controller != "grbl":
                    emit("M08" if mc.machining.coolant == "flood" else "M07")

        ex = seg.end[0] * scale
        ey = seg.end[1] * scale
        ez = seg.end[2] * scale

        if seg.move_type == "rapid":
            motion = "G00"
            if mc.machine_type == "lathe":
                cmd = f"G00 X{ex * 2:.3f} Z{ez:.3f}"
            else:
                cmd = f"G00 X{ex:.3f} Y{ey:.3f} Z{ez:.3f}"
            emit(cmd, seg_idx)
            last_motion = motion
        else:
            motion = "G01"
            feed = seg.feed * scale
            if mc.machine_type == "lathe":
                cmd = f"G01 X{ex * 2:.3f} Z{ez:.3f} F{feed:.1f}"
            else:
                cmd = f"G01 X{ex:.3f} Y{ey:.3f} Z{ez:.3f}"
                if last_motion != "G01" or seg.move_type == "plunge":
                    cmd += f" F{feed:.1f}"
            emit(cmd, seg_idx)
            last_motion = motion

    # Footer
    emit("")
    emit(cmt("END OF PROGRAM"))
    if controller != "grbl":
        emit("M09")
    emit("M05")
    if controller == "fanuc":
        emit("G28 G91 Z0.")
        emit("G90")
        emit("M30")
        emit("%")
    elif controller == "linuxcnc":
        emit("M02")
    else:
        emit("M30")

    code_text = "\n".join(lines)
    return GCodeVersion(
        id=f"gcode-{uuid.uuid4().hex[:8]}",
        label=label or f"{profile['name']} Rev {len(project.gcode_versions) + 1}",
        controller=controller,
        created_at=now_iso,
        line_count=len(lines),
        code=code_text,
        line_segment_map=line_seg_map,
        validated=toolpath.valid_for_export,
        warnings=warnings,
    )

"""2D Technical Engineering Drawing projection, DXF export (ezdxf), and PDF report/drawing export (ReportLab)."""

from __future__ import annotations

import io
import math
from typing import Any

from app.models.schemas import Project
from app.services.cad_engine import build_project_cad_shape

try:
    import ezdxf
    HAS_EZDXF = True
except Exception:
    HAS_EZDXF = False

try:
    from reportlab.lib.pagesizes import A3, A4, landscape
    from reportlab.lib import colors
    from reportlab.pdfgen import canvas
    HAS_REPORTLAB = True
except Exception:
    HAS_REPORTLAB = False


def compute_engineering_drawing_data(project: Project) -> dict[str, Any]:
    """Compute orthographic Top, Front, Side, Section, and Isometric vector geometry + callouts."""
    d = project.dimensions
    tpl = project.part_template

    # Derive accurate bounding envelope from dimensions or CAD bounding box
    _, cad_info = build_project_cad_shape(project)
    bb = cad_info.get("bounding_box", {})
    size = bb.get("size") if bb else None

    if size and len(size) == 3:
        lx, wy, hz = float(size[0]), float(size[1]), float(size[2])
    else:
        lx = float(d.length_x or d.diameter or 160.0)
        wy = float(d.width_y or d.diameter or 100.0)
        hz = float(d.material_thickness or d.height_z or 12.0)

    holes = [
        {"id": h.id, "x": h.x, "y": h.y, "diameter": h.diameter, "through": h.through, "depth": h.depth}
        for h in (d.hole_positions or [])
    ]

    # Build orthographic outlines per template
    top_lines: list[dict[str, Any]] = []
    front_lines: list[dict[str, Any]] = []
    side_lines: list[dict[str, Any]] = []
    center_lines: list[dict[str, Any]] = []
    hidden_lines: list[dict[str, Any]] = []
    circles: list[dict[str, Any]] = []
    dimensions: list[dict[str, Any]] = []

    if tpl in ("circular_flange", "spur_gear"):
        od = float(d.diameter or lx)
        r = od / 2.0
        cx, cy = r, r
        circles.append({"view": "top", "cx": cx, "cy": cy, "r": r, "kind": "outline"})
        if d.bore_diameter:
            circles.append({"view": "top", "cx": cx, "cy": cy, "r": d.bore_diameter / 2.0, "kind": "outline"})
        if tpl == "circular_flange" and d.bolt_circle_diameter:
            bcd = d.bolt_circle_diameter
            circles.append({"view": "top", "cx": cx, "cy": cy, "r": bcd / 2.0, "kind": "center"})
            bn = d.bolt_count or 6
            bd = d.hole_diameter or 10.5
            for i in range(bn):
                ang = (2 * math.pi * i) / bn
                hx = cx + (bcd / 2.0) * math.cos(ang)
                hy = cy + (bcd / 2.0) * math.sin(ang)
                circles.append({"view": "top", "cx": hx, "cy": hy, "r": bd / 2.0, "kind": "outline"})
                holes.append({"id": f"B{i+1}", "x": round(hx, 2), "y": round(hy, 2), "diameter": bd, "through": True})
        center_lines.extend([
            {"view": "top", "x1": -5, "y1": cy, "x2": od + 5, "y2": cy},
            {"view": "top", "x1": cx, "y1": -5, "x2": cx, "y2": od + 5},
        ])
        front_lines.extend([
            {"x1": 0, "y1": 0, "x2": od, "y2": 0},
            {"x1": od, "y1": 0, "x2": od, "y2": hz},
            {"x1": od, "y1": hz, "x2": 0, "y2": hz},
            {"x1": 0, "y1": hz, "x2": 0, "y2": 0},
        ])
        side_lines.extend([
            {"x1": 0, "y1": 0, "x2": od, "y2": 0},
            {"x1": od, "y1": 0, "x2": od, "y2": hz},
            {"x1": od, "y1": hz, "x2": 0, "y2": hz},
            {"x1": 0, "y1": hz, "x2": 0, "y2": 0},
        ])
        dimensions.append({"view": "top", "kind": "diameter", "label": f"Ø{od:.1f}", "cx": cx, "cy": cy, "r": r})
        dimensions.append({"view": "front", "kind": "linear_v", "label": f"{hz:.1f}", "x1": od, "y1": 0, "x2": od, "y2": hz, "offset": 12})
    elif tpl == "stepped_shaft":
        steps = d.steps or []
        cur_x = 0.0
        max_d = max((s.diameter for s in steps), default=48.0)
        mid_y = max_d / 2.0
        for st in steps:
            r = st.diameter / 2.0
            top_lines.extend([
                {"x1": cur_x, "y1": mid_y - r, "x2": cur_x + st.length, "y2": mid_y - r},
                {"x1": cur_x + st.length, "y1": mid_y - r, "x2": cur_x + st.length, "y2": mid_y + r},
                {"x1": cur_x + st.length, "y1": mid_y + r, "x2": cur_x, "y2": mid_y + r},
                {"x1": cur_x, "y1": mid_y + r, "x2": cur_x, "y2": mid_y - r},
            ])
            front_lines.extend([
                {"x1": cur_x, "y1": mid_y - r, "x2": cur_x + st.length, "y2": mid_y - r},
                {"x1": cur_x + st.length, "y1": mid_y - r, "x2": cur_x + st.length, "y2": mid_y + r},
                {"x1": cur_x + st.length, "y1": mid_y + r, "x2": cur_x, "y2": mid_y + r},
                {"x1": cur_x, "y1": mid_y + r, "x2": cur_x, "y2": mid_y - r},
            ])
            dimensions.append({
                "view": "front",
                "kind": "linear_h",
                "label": f"{st.length:.1f} (Ø{st.diameter:.1f})",
                "x1": cur_x,
                "y1": mid_y - r,
                "x2": cur_x + st.length,
                "y2": mid_y - r,
                "offset": -14,
            })
            cur_x += st.length
            circles.append({"view": "side", "cx": mid_y, "cy": mid_y, "r": r, "kind": "outline"})
        center_lines.append({"view": "top", "x1": -6, "y1": mid_y, "x2": cur_x + 6, "y2": mid_y})
        center_lines.append({"view": "front", "x1": -6, "y1": mid_y, "x2": cur_x + 6, "y2": mid_y})
        lx = cur_x
        wy = max_d
        hz = max_d
    else:
        # Prismatic part (mounting_plate, enclosure, bracket, bearing_housing, custom)
        cr = min(float(d.radius or 0.0), lx * 0.25, wy * 0.25)
        top_lines.extend([
            {"x1": cr, "y1": 0, "x2": lx - cr, "y2": 0},
            {"x1": lx, "y1": cr, "x2": lx, "y2": wy - cr},
            {"x1": lx - cr, "y1": wy, "x2": cr, "y2": wy},
            {"x1": 0, "y1": wy - cr, "x2": 0, "y2": cr},
        ])
        if cr > 0:
            for (acx, acy, sa, ea) in [
                (cr, cr, 180, 270),
                (lx - cr, cr, 270, 360),
                (lx - cr, wy - cr, 0, 90),
                (cr, wy - cr, 90, 180),
            ]:
                circles.append({"view": "top", "cx": acx, "cy": acy, "r": cr, "kind": "arc", "start_angle": sa, "end_angle": ea})

        # Pocket rectangle if present
        if d.pocket_length and d.pocket_width:
            px0 = (lx - d.pocket_length) / 2.0
            py0 = (wy - d.pocket_width) / 2.0
            px1 = px0 + d.pocket_length
            py1 = py0 + d.pocket_width
            top_lines.extend([
                {"x1": px0, "y1": py0, "x2": px1, "y2": py0},
                {"x1": px1, "y1": py0, "x2": px1, "y2": py1},
                {"x1": px1, "y1": py1, "x2": px0, "y2": py1},
                {"x1": px0, "y1": py1, "x2": px0, "y2": py0},
            ])
            pd = d.pocket_depth or (hz * 0.5)
            hidden_lines.extend([
                {"view": "front", "x1": px0, "y1": hz - pd, "x2": px1, "y2": hz - pd},
                {"view": "front", "x1": px0, "y1": hz, "x2": px0, "y2": hz - pd},
                {"view": "front", "x1": px1, "y1": hz, "x2": px1, "y2": hz - pd},
            ])

        # Center lines on part symmetry
        center_lines.extend([
            {"view": "top", "x1": -6, "y1": wy / 2.0, "x2": lx + 6, "y2": wy / 2.0},
            {"view": "top", "x1": lx / 2.0, "y1": -6, "x2": lx / 2.0, "y2": wy + 6},
        ])

        # Front view (X vs Z)
        front_lines.extend([
            {"x1": 0, "y1": 0, "x2": lx, "y2": 0},
            {"x1": lx, "y1": 0, "x2": lx, "y2": hz},
            {"x1": lx, "y1": hz, "x2": 0, "y2": hz},
            {"x1": 0, "y1": hz, "x2": 0, "y2": 0},
        ])
        # Side view (Y vs Z)
        side_lines.extend([
            {"x1": 0, "y1": 0, "x2": wy, "y2": 0},
            {"x1": wy, "y1": 0, "x2": wy, "y2": hz},
            {"x1": wy, "y1": hz, "x2": 0, "y2": hz},
            {"x1": 0, "y1": hz, "x2": 0, "y2": 0},
        ])

        # Holes in Top + Hidden lines in Front & Side
        for h in holes:
            hr = h["diameter"] / 2.0
            circles.append({"view": "top", "cx": h["x"], "cy": h["y"], "r": hr, "kind": "outline"})
            center_lines.extend([
                {"view": "top", "x1": h["x"] - hr - 3, "y1": h["y"], "x2": h["x"] + hr + 3, "y2": h["y"]},
                {"view": "top", "x1": h["x"], "y1": h["y"] - hr - 3, "x2": h["x"], "y2": h["y"] + hr + 3},
            ])
            hd_z = 0.0 if h.get("through", True) else max(0.0, hz - float(h.get("depth") or hz))
            hidden_lines.extend([
                {"view": "front", "x1": h["x"] - hr, "y1": hd_z, "x2": h["x"] - hr, "y2": hz},
                {"view": "front", "x1": h["x"] + hr, "y1": hd_z, "x2": h["x"] + hr, "y2": hz},
                {"view": "side", "x1": h["y"] - hr, "y1": hd_z, "x2": h["y"] - hr, "y2": hz},
                {"view": "side", "x1": h["y"] + hr, "y1": hd_z, "x2": h["y"] + hr, "y2": hz},
            ])
            center_lines.append({"view": "front", "x1": h["x"], "y1": -2, "x2": h["x"], "y2": hz + 2})
            center_lines.append({"view": "side", "x1": h["y"], "y1": -2, "x2": h["y"], "y2": hz + 2})

        # Engineering dimensions
        dimensions.extend([
            {"view": "top", "kind": "linear_h", "label": f"{lx:.2f}", "x1": 0, "y1": wy, "x2": lx, "y2": wy, "offset": 16},
            {"view": "top", "kind": "linear_v", "label": f"{wy:.2f}", "x1": lx, "y1": 0, "x2": lx, "y2": wy, "offset": 16},
            {"view": "front", "kind": "linear_v", "label": f"{hz:.2f}", "x1": lx, "y1": 0, "x2": lx, "y2": hz, "offset": 14},
        ])
        if len(holes) >= 2:
            xs = sorted({round(h["x"], 2) for h in holes})
            ys = sorted({round(h["y"], 2) for h in holes})
            if len(xs) >= 2:
                dimensions.append({"view": "top", "kind": "linear_h", "label": f"{xs[-1] - xs[0]:.2f} (Hole Pitch X)", "x1": xs[0], "y1": 0, "x2": xs[-1], "y2": 0, "offset": -14})
            if len(ys) >= 2:
                dimensions.append({"view": "top", "kind": "linear_v", "label": f"{ys[-1] - ys[0]:.2f} (Hole Pitch Y)", "x1": 0, "y1": ys[0], "x2": 0, "y2": ys[-1], "offset": -14})

    return {
        "bounds": {"lx": round(lx, 3), "wy": round(wy, 3), "hz": round(hz, 3)},
        "units": project.units,
        "projection": "Third-Angle Projection (ISO/ASME Y14.5)",
        "top_lines": top_lines,
        "front_lines": front_lines,
        "side_lines": side_lines,
        "center_lines": center_lines,
        "hidden_lines": hidden_lines,
        "circles": circles,
        "holes": holes,
        "dimensions": dimensions,
        "section_cut": {"label": "A-A", "y": round(wy / 2.0, 2)},
        "title_block": {
            "part_name": project.name,
            "material": project.material,
            "units": project.units.upper(),
            "scale": "1:1",
            "chamfer_note": f"BREAK SHARP EDGES {d.chamfer:.1f} × 45°" if d.chamfer else "DEBURR ALL EDGES",
            "tolerance": "±0.05 mm (ISO 2768-f)",
        },
    }


def export_dxf_bytes(project: Project) -> bytes:
    """Export real multi-layer 2D CAD DXF file using ezdxf."""
    if not HAS_EZDXF:
        raise RuntimeError("ezdxf is not installed on the server.")

    data = compute_engineering_drawing_data(project)
    doc = ezdxf.new("R2010")
    msp = doc.modelspace()

    doc.layers.add("OUTLINE", color=7)
    doc.layers.add("CENTER", color=1, linetype="CENTER")
    doc.layers.add("HIDDEN", color=4, linetype="DASHED")
    doc.layers.add("DIMENSIONS", color=3)
    doc.layers.add("TEXT", color=5)

    lx = data["bounds"]["lx"]
    wy = data["bounds"]["wy"]
    gap = 40.0

    # Top view at origin (0, 0)
    for ln in data["top_lines"]:
        msp.add_line((ln["x1"], ln["y1"]), (ln["x2"], ln["y2"]), dxfattribs={"layer": "OUTLINE"})

    for c in data["circles"]:
        if c["view"] == "top":
            layer = "CENTER" if c["kind"] == "center" else "OUTLINE"
            if c["kind"] == "arc":
                msp.add_arc((c["cx"], c["cy"]), c["r"], c["start_angle"], c["end_angle"], dxfattribs={"layer": layer})
            else:
                msp.add_circle((c["cx"], c["cy"]), c["r"], dxfattribs={"layer": layer})

    # Front view placed below top view (y shifted by -(gap + hz))
    front_y_off = -(gap + data["bounds"]["hz"])
    for ln in data["front_lines"]:
        msp.add_line((ln["x1"], ln["y1"] + front_y_off), (ln["x2"], ln["y2"] + front_y_off), dxfattribs={"layer": "OUTLINE"})

    # Side view placed right of front view
    side_x_off = lx + gap
    for ln in data["side_lines"]:
        msp.add_line((ln["x1"] + side_x_off, ln["y1"] + front_y_off), (ln["x2"] + side_x_off, ln["y2"] + front_y_off), dxfattribs={"layer": "OUTLINE"})

    for cl in data["center_lines"]:
        yo = front_y_off if cl["view"] in ("front", "side") else 0.0
        xo = side_x_off if cl["view"] == "side" else 0.0
        msp.add_line((cl["x1"] + xo, cl["y1"] + yo), (cl["x2"] + xo, cl["y2"] + yo), dxfattribs={"layer": "CENTER"})

    for hl in data["hidden_lines"]:
        yo = front_y_off if hl["view"] in ("front", "side") else 0.0
        xo = side_x_off if hl["view"] == "side" else 0.0
        msp.add_line((hl["x1"] + xo, hl["y1"] + yo), (hl["x2"] + xo, hl["y2"] + yo), dxfattribs={"layer": "HIDDEN"})

    msp.add_text(
        f"{project.name} | {project.material} | {lx:.1f} x {wy:.1f} x {data['bounds']['hz']:.1f} {project.units}",
        height=4.0,
        dxfattribs={"layer": "TEXT"},
    ).set_placement((0, wy + 24))

    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")


def export_pdf_report_bytes(project: Project) -> bytes:
    """Generate a multi-page engineering drawing & CNC manufacturing report PDF via ReportLab."""
    if not HAS_REPORTLAB:
        raise RuntimeError("reportlab is not installed on the server.")

    drawing = compute_engineering_drawing_data(project)
    buf = io.BytesIO()
    page_w, page_h = landscape(A4)
    c = canvas.Canvas(buf, pagesize=landscape(A4))

    # Page 1: Technical Drawing Sheet
    c.setFillColor(colors.HexColor("#0B0E13"))
    c.rect(0, 0, page_w, page_h, fill=1, stroke=0)

    margin = 24
    c.setStrokeColor(colors.HexColor("#26C6DA"))
    c.setLineWidth(1.2)
    c.rect(margin, margin, page_w - 2 * margin, page_h - 2 * margin, fill=0, stroke=1)

    c.setFillColor(colors.HexColor("#EDF3FA"))
    c.setFont("Helvetica-Bold", 14)
    c.drawString(margin + 14, page_h - margin - 24, f"AI CNC STUDIO — ENGINEERING DRAWING: {project.name}")
    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#929EAD"))
    c.drawString(margin + 14, page_h - margin - 40, f"Material: {project.material}   |   Projection: {drawing['projection']}   |   Tolerance: {drawing['title_block']['tolerance']}")

    # Scale orthographic top + front views neatly into drawing area
    lx = max(1.0, drawing["bounds"]["lx"])
    wy = max(1.0, drawing["bounds"]["wy"])
    hz = max(1.0, drawing["bounds"]["hz"])

    avail_w = page_w - 2 * margin - 80
    avail_h = page_h - 2 * margin - 140
    scale = min(avail_w / (lx + wy + 50), avail_h / (wy + hz + 50), 3.2)

    top_ox = margin + 60
    top_oy = margin + 90 + (hz + 35) * scale

    c.setStrokeColor(colors.HexColor("#EDF3FA"))
    c.setLineWidth(1.0)
    for ln in drawing["top_lines"]:
        c.line(top_ox + ln["x1"] * scale, top_oy + ln["y1"] * scale, top_ox + ln["x2"] * scale, top_oy + ln["y2"] * scale)

    for cir in drawing["circles"]:
        if cir["view"] == "top" and cir["kind"] in ("outline", "center"):
            if cir["kind"] == "center":
                c.setDash(4, 3)
                c.setStrokeColor(colors.HexColor("#26C6DA"))
            else:
                c.setDash()
                c.setStrokeColor(colors.HexColor("#EDF3FA"))
            c.circle(top_ox + cir["cx"] * scale, top_oy + cir["cy"] * scale, cir["r"] * scale, stroke=1, fill=0)

    c.setDash()
    c.setStrokeColor(colors.HexColor("#4285F4"))
    front_oy = margin + 70
    for ln in drawing["front_lines"]:
        c.line(top_ox + ln["x1"] * scale, front_oy + ln["y1"] * scale, top_ox + ln["x2"] * scale, front_oy + ln["y2"] * scale)

    side_ox = top_ox + (lx + 35) * scale
    for ln in drawing["side_lines"]:
        c.line(side_ox + ln["x1"] * scale, front_oy + ln["y1"] * scale, side_ox + ln["x2"] * scale, front_oy + ln["y2"] * scale)

    c.setFillColor(colors.HexColor("#26C6DA"))
    c.setFont("Helvetica-Bold", 8)
    c.drawString(top_ox, top_oy + wy * scale + 10, f"TOP VIEW ({lx:.1f} × {wy:.1f} {project.units})")
    c.drawString(top_ox, front_oy - 14, f"FRONT VIEW (Thickness {hz:.1f} {project.units})")
    c.drawString(side_ox, front_oy - 14, "SIDE VIEW")

    # Title block bottom-right
    tb_w, tb_h = 260, 62
    tb_x = page_w - margin - tb_w
    tb_y = margin
    c.setFillColor(colors.HexColor("#151C26"))
    c.setStrokeColor(colors.HexColor("#26C6DA"))
    c.rect(tb_x, tb_y, tb_w, tb_h, fill=1, stroke=1)
    c.setFillColor(colors.HexColor("#EDF3FA"))
    c.setFont("Helvetica-Bold", 9)
    c.drawString(tb_x + 8, tb_y + 46, f"PART: {project.name[:34]}")
    c.setFont("Helvetica", 8)
    c.setFillColor(colors.HexColor("#929EAD"))
    c.drawString(tb_x + 8, tb_y + 32, f"MAT: {project.material}   QTY: {project.quantity}")
    c.drawString(tb_x + 8, tb_y + 18, f"NOTE: {drawing['title_block']['chamfer_note']}")
    c.drawString(tb_x + 8, tb_y + 6, f"MACHINE: {project.machine_config.machine_model}")

    c.showPage()

    # Page 2: Manufacturing & Setup Report
    c.setFillColor(colors.HexColor("#0B0E13"))
    c.rect(0, 0, page_w, page_h, fill=1, stroke=0)
    c.setStrokeColor(colors.HexColor("#2A3544"))
    c.rect(margin, margin, page_w - 2 * margin, page_h - 2 * margin, fill=0, stroke=1)

    y = page_h - margin - 28
    c.setFillColor(colors.HexColor("#26C6DA"))
    c.setFont("Helvetica-Bold", 14)
    c.drawString(margin + 16, y, "AI CNC STUDIO — MANUFACTURING SETUP & CAM REPORT")
    y -= 24

    mc = project.machine_config
    lines = [
        f"Project ID: {project.id}   |   Status: {project.status.upper()}   |   Units: {project.units}",
        f"Machine: {mc.machine_model} ({mc.machine_type.upper()})   |   Controller: {mc.controller.upper()}   |   WCS: {mc.wcs}",
        f"Material: {project.material}   |   Stock Envelope: {mc.machining.stock_x:.1f} × {mc.machining.stock_y:.1f} × {mc.machining.stock_z:.1f} mm",
        f"Primary Tool: T{mc.tool.tool_number} {mc.tool.name} (Ø{mc.tool.diameter} mm, {mc.tool.flutes}FL, {mc.tool.cutting_material})",
    ]
    c.setFillColor(colors.HexColor("#EDF3FA"))
    c.setFont("Helvetica", 10)
    for ln in lines:
        c.drawString(margin + 16, y, ln)
        y -= 16

    y -= 10
    c.setFillColor(colors.HexColor("#26C6DA"))
    c.setFont("Helvetica-Bold", 11)
    c.drawString(margin + 16, y, "CAM OPERATIONS & CYCLE TIME")
    y -= 18

    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#EDF3FA"))
    for idx, op in enumerate(project.operations, 1):
        status_txt = "ENABLED" if op.enabled else "DISABLED"
        c.drawString(
            margin + 20,
            y,
            f"{idx}. {op.name} [{op.op_type.upper()}] — Tool Ø{op.tool.diameter}mm | Stepdown {op.stepdown}mm | Feed {op.feed_rate} mm/min | {op.spindle_speed} RPM ({status_txt})",
        )
        y -= 14

    if project.toolpath_result:
        y -= 10
        tp = project.toolpath_result
        c.setFillColor(colors.HexColor("#26C6DA"))
        c.setFont("Helvetica-Bold", 11)
        c.drawString(margin + 16, y, "TOOLPATH VALIDATION SUMMARY")
        y -= 16
        c.setFillColor(colors.HexColor("#EDF3FA"))
        c.setFont("Helvetica", 9)
        c.drawString(
            margin + 20,
            y,
            f"Cut Distance: {tp.total_cut_distance_mm:.1f} mm  |  Rapid Distance: {tp.total_rapid_distance_mm:.1f} mm  |  Est. Cycle Time: {tp.estimated_cycle_time_sec:.1f} s  |  Warnings: {len(tp.warnings)}",
        )
        y -= 18
        for w in tp.warnings[:8]:
            c.setFillColor(colors.HexColor("#F59E0B") if w.severity == "warning" else colors.HexColor("#EF4444"))
            c.drawString(margin + 24, y, f"[{w.severity.upper()}] {w.code}: {w.message}")
            y -= 13

    y = margin + 36
    c.setFillColor(colors.HexColor("#F59E0B"))
    c.setFont("Helvetica-Bold", 9)
    c.drawString(
        margin + 16,
        y,
        "SAFETY MANDATE: Qualified machinist review, machine-specific verification, and controlled dry-run required prior to live spindle machining.",
    )

    c.save()
    return buf.getvalue()

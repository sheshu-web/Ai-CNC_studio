"""Genuine computational CAM toolpath generator (Shapely + NumPy) & collision/limit validator."""

from __future__ import annotations

import math
from typing import Any

from shapely.geometry import Polygon, box

from app.models.schemas import (
    CamOperation,
    CollisionWarning,
    Project,
    ToolpathResult,
    ToolpathSegment,
)
from app.services.materials_machines import MACHINE_PRESETS


def _dist3(a: list[float], b: list[float]) -> float:
    return math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2)


def _z_passes(target_depth: float, stepdown: float, start_z: float = 0.0) -> list[float]:
    sd = max(0.2, stepdown)
    depth = abs(target_depth)
    passes: list[float] = []
    cur = start_z
    while cur > -depth + 1e-6:
        cur = max(-depth, cur - sd)
        passes.append(round(cur, 4))
    if not passes:
        passes.append(-round(depth, 4))
    return passes


def _part_polygon(project: Project) -> Polygon:
    """Build 2D outer XY polygon of the part for contour/facing/pocketing."""
    d = project.dimensions
    tpl = project.part_template
    if tpl in ("circular_flange", "spur_gear") or (d.diameter and not (d.length_x and d.width_y)):
        od = float(d.diameter or ((d.teeth_count or 20) + 2) * (d.module or 3.0))
        r = od / 2.0
        pts = [(r + r * math.cos(2 * math.pi * i / 48), r + r * math.sin(2 * math.pi * i / 48)) for i in range(48)]
        return Polygon(pts)

    lx = float(d.length_x or 160.0)
    wy = float(d.width_y or 100.0)
    poly = box(0.0, 0.0, lx, wy)
    if d.radius and d.radius > 0:
        cr = min(d.radius, lx * 0.2, wy * 0.2)
        poly = box(cr, cr, lx - cr, wy - cr).buffer(cr, quad_segs=8)
    return poly


def _generate_facing_segments(op: CamOperation, lx: float, wy: float, safe_z: float) -> list[ToolpathSegment]:
    segs: list[ToolpathSegment] = []
    r = op.tool.diameter / 2.0
    stepover = max(0.5, op.tool.diameter * (op.stepover_pct / 100.0))
    overhang = r + 2.0
    y_vals: list[float] = []
    y = 0.0
    while y <= wy + 1e-6:
        y_vals.append(round(y, 3))
        y += stepover
    if not y_vals or y_vals[-1] < wy - 0.5:
        y_vals.append(round(wy, 3))

    z_levels = _z_passes(op.target_depth, op.stepdown, start_z=0.5)
    cur_pos = [0.0, 0.0, safe_z]

    for z in z_levels:
        for idx, yv in enumerate(y_vals):
            x_start = -overhang if idx % 2 == 0 else lx + overhang
            x_end = lx + overhang if idx % 2 == 0 else -overhang
            if idx == 0:
                p_entry = [round(x_start, 3), yv, safe_z]
                if _dist3(cur_pos, p_entry) > 1e-4:
                    segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_entry, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
                p_cut_start = [round(x_start, 3), yv, z]
                segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=p_entry, end=p_cut_start, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
                cur_pos = p_cut_start
            else:
                p_step = [round(x_start, 3), yv, z]
                segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=cur_pos, end=p_step, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
                cur_pos = p_step
            p_end = [round(x_end, 3), yv, z]
            segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=cur_pos, end=p_end, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
            cur_pos = p_end

        p_ret = [cur_pos[0], cur_pos[1], safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=cur_pos, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_ret

    return segs


def _generate_contour_segments(op: CamOperation, part_poly: Polygon, safe_z: float) -> list[ToolpathSegment]:
    segs: list[ToolpathSegment] = []
    r = op.tool.diameter / 2.0
    offset_poly = part_poly.buffer(r + op.allowance, join_style=2)
    coords = list(offset_poly.exterior.coords)
    if len(coords) < 3:
        return segs

    z_levels = _z_passes(op.target_depth, op.stepdown)
    cur_pos = [0.0, 0.0, safe_z]
    lead_x = coords[0][0] - (r + 3.0)
    lead_y = coords[0][1]

    for z in z_levels:
        p_above = [round(lead_x, 3), round(lead_y, 3), safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_above, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_plunge = [round(lead_x, 3), round(lead_y, 3), z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=p_above, end=p_plunge, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_plunge

        for pt in coords:
            p_next = [round(float(pt[0]), 3), round(float(pt[1]), 3), z]
            if _dist3(cur_pos, p_next) > 1e-4:
                segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=cur_pos, end=p_next, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
                cur_pos = p_next

        p_ret = [cur_pos[0], cur_pos[1], safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=cur_pos, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_ret

    return segs


def _generate_pocketing_segments(op: CamOperation, project: Project, safe_z: float) -> list[ToolpathSegment]:
    segs: list[ToolpathSegment] = []
    d = project.dimensions
    lx = float(d.length_x or 150.0)
    wy = float(d.width_y or 100.0)
    pkt_l = float(d.pocket_length or lx * 0.65)
    pkt_w = float(d.pocket_width or wy * 0.65)
    x0, y0 = (lx - pkt_l) / 2.0, (wy - pkt_w) / 2.0
    pocket_poly = box(x0, y0, x0 + pkt_l, y0 + pkt_w)

    r = op.tool.diameter / 2.0
    stepover = max(0.4, op.tool.diameter * (op.stepover_pct / 100.0))

    rings: list[list[tuple[float, float]]] = []
    cur_poly = pocket_poly.buffer(-(r + op.allowance), join_style=2)
    while not cur_poly.is_empty and cur_poly.area > 0.5:
        if cur_poly.geom_type == "Polygon":
            rings.append(list(cur_poly.exterior.coords))
        elif cur_poly.geom_type == "MultiPolygon":
            for g in cur_poly.geoms:
                rings.append(list(g.exterior.coords))
        cur_poly = cur_poly.buffer(-stepover, join_style=2)

    if not rings:
        return segs

    # Machine inside-out for clean climb milling
    rings.reverse()
    z_levels = _z_passes(op.target_depth, op.stepdown)
    cur_pos = [0.0, 0.0, safe_z]

    for z in z_levels:
        first_pt = rings[0][0]
        p_above = [round(float(first_pt[0]), 3), round(float(first_pt[1]), 3), safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_above, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_plunge = [p_above[0], p_above[1], z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=p_above, end=p_plunge, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_plunge

        for ring in rings:
            for pt in ring:
                p_next = [round(float(pt[0]), 3), round(float(pt[1]), 3), z]
                if _dist3(cur_pos, p_next) > 1e-4:
                    segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=cur_pos, end=p_next, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
                    cur_pos = p_next

        p_ret = [cur_pos[0], cur_pos[1], safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=cur_pos, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_ret

    return segs


def _generate_drilling_segments(op: CamOperation, project: Project, safe_z: float) -> list[ToolpathSegment]:
    segs: list[ToolpathSegment] = []
    d = project.dimensions
    holes = list(d.hole_positions or [])

    if not holes and project.part_template == "circular_flange":
        od = float(d.diameter or 140.0)
        bcd = float(d.bolt_circle_diameter or od * 0.76)
        bn = d.bolt_count or 6
        from app.models.schemas import HoleSpec
        for i in range(bn):
            ang = 2 * math.pi * i / bn
            holes.append(HoleSpec(
                id=f"H{i+1}",
                x=round(od / 2.0 + (bcd / 2.0) * math.cos(ang), 3),
                y=round(od / 2.0 + (bcd / 2.0) * math.sin(ang), 3),
                diameter=d.hole_diameter or 10.5,
                through=True,
            ))

    if not holes and d.bore_diameter:
        from app.models.schemas import HoleSpec
        cx = (d.length_x or d.diameter or 100.0) / 2.0
        cy = (d.width_y or d.diameter or 100.0) / 2.0
        holes.append(HoleSpec(id="BORE", x=cx, y=cy, diameter=d.bore_diameter, through=True))

    cur_pos = [0.0, 0.0, safe_z]
    peck = max(1.0, op.stepdown)

    for h in holes:
        p_above = [round(h.x, 3), round(h.y, 3), safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_above, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_above

        target_d = abs(op.target_depth if h.through else (h.depth or op.target_depth))
        if h.diameter > op.tool.diameter * 1.15 and op.tool.tool_type != "drill":
            # Helical bore interpolation for endmills larger-hole boring
            helix_r = (h.diameter - op.tool.diameter) / 2.0
            z_levels = _z_passes(target_d, op.stepdown)
            p_edge = [round(h.x + helix_r, 3), round(h.y, 3), 0.5]
            segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_edge, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
            cur_pos = p_edge
            for z in z_levels:
                for step_i in range(1, 17):
                    ang = (2 * math.pi * step_i) / 16.0
                    pz = cur_pos[2] + (z - cur_pos[2]) / (17 - step_i)
                    pn = [round(h.x + helix_r * math.cos(ang), 3), round(h.y + helix_r * math.sin(ang), 3), round(pz, 3)]
                    segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=cur_pos, end=pn, feed=op.feed_rate * 0.7, spindle_rpm=op.spindle_speed))
                    cur_pos = pn
        else:
            # Peck drill cycle
            z_cur = 0.0
            p_start = [round(h.x, 3), round(h.y, 3), 1.5]
            segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_start, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
            cur_pos = p_start
            while z_cur > -target_d + 1e-6:
                z_next = max(-target_d, z_cur - peck)
                p_down = [round(h.x, 3), round(h.y, 3), round(z_next, 3)]
                segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=cur_pos, end=p_down, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
                p_clear = [round(h.x, 3), round(h.y, 3), 1.5]
                segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=p_down, end=p_clear, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
                cur_pos = p_clear
                z_cur = z_next

        p_ret = [round(h.x, 3), round(h.y, 3), safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=cur_pos, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_ret

    return segs


def _generate_slotting_or_engraving(op: CamOperation, project: Project, safe_z: float) -> list[ToolpathSegment]:
    segs: list[ToolpathSegment] = []
    d = project.dimensions
    lx = float(d.length_x or 140.0)
    wy = float(d.width_y or 80.0)
    y_mid = wy / 2.0
    slot_l = float(d.slot_length or lx * 0.5)
    x0 = (lx - slot_l) / 2.0
    x1 = x0 + slot_l

    z_levels = _z_passes(op.target_depth, op.stepdown)
    cur_pos = [0.0, 0.0, safe_z]
    for z in z_levels:
        p_above = [round(x0, 3), round(y_mid, 3), safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_above, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_plunge = [round(x0, 3), round(y_mid, 3), z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=p_above, end=p_plunge, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
        p_end = [round(x1, 3), round(y_mid, 3), z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=p_plunge, end=p_end, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_ret = [round(x1, 3), round(y_mid, 3), safe_z]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=p_end, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        cur_pos = p_ret
    return segs


def _generate_lathe_segments(op: CamOperation, project: Project, safe_z: float) -> list[ToolpathSegment]:
    """Generate XZ turning toolpaths mapped cleanly into [X_radial, 0, Z_axial] coordinates."""
    segs: list[ToolpathSegment] = []
    d = project.dimensions
    steps = list(d.steps or [])
    if not steps:
        from app.models.schemas import StepSpec
        steps = [
            StepSpec(id="S1", diameter=24.0, length=35.0),
            StepSpec(id="S2", diameter=36.0, length=45.0),
            StepSpec(id="S3", diameter=48.0, length=30.0),
        ]

    stock_d = float(project.machine_config.machining.stock_diameter or max(s.diameter for s in steps) + 4.0)
    stock_r = stock_d / 2.0
    total_len = sum(s.length for s in steps)
    cur_pos = [round(stock_r + 5.0, 3), 0.0, 5.0]

    if op.op_type == "facing":
        p_approach = [round(stock_r + 2.0, 3), 0.0, 0.0]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_approach, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_center = [0.0, 0.0, 0.0]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=p_approach, end=p_center, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_ret = [round(stock_r + 5.0, 3), 0.0, 2.0]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=p_center, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        return segs

    if op.op_type == "grooving":
        groove_z = -steps[0].length
        target_r = max(4.0, (steps[0].diameter / 2.0) - 2.5)
        p_a = [round(stock_r + 3.0, 3), 0.0, round(groove_z, 3)]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_a, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_in = [round(target_r, 3), 0.0, round(groove_z, 3)]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=p_a, end=p_in, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=p_in, end=p_a, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        return segs

    if op.op_type == "drilling":
        depth = min(total_len * 0.5, abs(op.target_depth or 25.0))
        p_a = [0.0, 0.0, 3.0]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_a, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        p_d = [0.0, 0.0, -round(depth, 3)]
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="plunge", start=p_a, end=p_d, feed=op.plunge_rate, spindle_rpm=op.spindle_speed))
        segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=p_d, end=p_a, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
        return segs

    # OD Turning / Threading multi-pass along stepped profile
    doc = max(0.3, op.stepdown)
    z_cursor = 0.0
    for st in steps:
        target_r = st.diameter / 2.0
        z_end = z_cursor - st.length
        r_cur = stock_r
        while r_cur > target_r + 1e-4:
            r_next = max(target_r, r_cur - doc)
            p_start = [round(r_next, 3), 0.0, round(z_cursor + 2.0, 3)]
            segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="rapid", start=cur_pos, end=p_start, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
            p_cut = [round(r_next, 3), 0.0, round(z_end, 3)]
            segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="cut", start=p_start, end=p_cut, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
            p_ret = [round(r_next + 2.0, 3), 0.0, round(z_end, 3)]
            segs.append(ToolpathSegment(op_id=op.id, op_name=op.name, move_type="retract", start=p_cut, end=p_ret, feed=op.feed_rate, spindle_rpm=op.spindle_speed))
            cur_pos = p_ret
            r_cur = r_next
        z_cursor = z_end

    return segs


def generate_project_toolpaths(project: Project) -> ToolpathResult:
    """Compute validated CAM toolpaths and perform collision/limit verification."""
    mc = project.machine_config
    safe_z = max(3.0, mc.machining.safe_z)
    d = project.dimensions
    part_poly = _part_polygon(project)
    minx, miny, maxx, maxy = part_poly.bounds
    lx = maxx - minx
    wy = maxy - miny

    supported_ops = MACHINE_PRESETS[mc.machine_type][0]["supported_operations"]
    segments: list[ToolpathSegment] = []
    warnings: list[CollisionWarning] = []
    op_stats: list[dict[str, Any]] = []

    stock_x = mc.machining.stock_x
    stock_y = mc.machining.stock_y
    stock_z = mc.machining.stock_z

    for op in project.operations:
        if not op.enabled:
            continue

        if op.op_type not in supported_ops:
            warnings.append(CollisionWarning(
                severity="error",
                code="INVALID_OP_FOR_MACHINE",
                message=f"Operation '{op.name}' ({op.op_type}) is not supported on {mc.machine_type.upper()}.",
                op_id=op.id,
            ))
            continue

        if op.spindle_speed > mc.max_spindle_rpm:
            warnings.append(CollisionWarning(
                severity="warning",
                code="SPINDLE_RPM_EXCEEDED",
                message=f"{op.name}: Requested {op.spindle_speed} RPM exceeds machine max ({mc.max_spindle_rpm} RPM).",
                op_id=op.id,
            ))

        if op.feed_rate > mc.max_feed_rate:
            warnings.append(CollisionWarning(
                severity="warning",
                code="FEED_RATE_EXCEEDED",
                message=f"{op.name}: Feed {op.feed_rate} mm/min exceeds machine max ({mc.max_feed_rate} mm/min).",
                op_id=op.id,
            ))

        if op.tool.flute_length < abs(op.target_depth) and op.op_type not in ("facing", "engraving"):
            warnings.append(CollisionWarning(
                severity="warning",
                code="INSUFFICIENT_FLUTE_LENGTH",
                message=f"{op.name}: Target depth {op.target_depth:.1f} mm exceeds tool flute length {op.tool.flute_length:.1f} mm (rubbing/holder risk).",
                op_id=op.id,
            ))

        if op.op_type == "drilling" and d.hole_positions:
            min_hole = min(h.diameter for h in d.hole_positions)
            if op.tool.diameter > min_hole + 0.05:
                warnings.append(CollisionWarning(
                    severity="error",
                    code="TOOL_EXCEEDS_HOLE_DIAMETER",
                    message=f"{op.name}: Tool Ø{op.tool.diameter:.2f} mm is larger than smallest hole Ø{min_hole:.2f} mm.",
                    op_id=op.id,
                ))

        op_segs: list[ToolpathSegment] = []
        if mc.machine_type == "lathe":
            op_segs = _generate_lathe_segments(op, project, safe_z)
        elif op.op_type == "facing":
            op_segs = _generate_facing_segments(op, lx, wy, safe_z)
        elif op.op_type in ("contour", "profile", "finishing"):
            op_segs = _generate_contour_segments(op, part_poly, safe_z)
        elif op.op_type == "pocketing":
            op_segs = _generate_pocketing_segments(op, project, safe_z)
        elif op.op_type == "drilling":
            op_segs = _generate_drilling_segments(op, project, safe_z)
        elif op.op_type in ("slotting", "engraving"):
            op_segs = _generate_slotting_or_engraving(op, project, safe_z)

        cut_d = 0.0
        rapid_d = 0.0
        cut_time_s = 0.0
        for s in op_segs:
            dist = _dist3(s.start, s.end)
            if s.move_type == "rapid":
                rapid_d += dist
                cut_time_s += (dist / max(1000.0, mc.max_feed_rate * 0.7)) * 60.0
            else:
                cut_d += dist
                feed = max(10.0, op.plunge_rate if s.move_type == "plunge" else s.feed)
                cut_time_s += (dist / feed) * 60.0

        op_stats.append({
            "op_id": op.id,
            "name": op.name,
            "op_type": op.op_type,
            "segment_count": len(op_segs),
            "cut_distance_mm": round(cut_d, 2),
            "rapid_distance_mm": round(rapid_d, 2),
            "estimated_time_sec": round(cut_time_s, 1),
        })
        segments.extend(op_segs)

    # Geometric collision & travel envelope audit across all segments
    total_cut = 0.0
    total_rapid = 0.0
    total_time = 0.0
    travel_violated = False
    rapid_collision = False

    for seg in segments:
        dist = _dist3(seg.start, seg.end)
        if seg.move_type == "rapid":
            total_rapid += dist
            total_time += (dist / max(1000.0, mc.max_feed_rate * 0.7)) * 60.0
            # Check rapid inside stock volume below Z=0.1
            if mc.machine_type != "lathe":
                if min(seg.start[2], seg.end[2]) < 0.05:
                    mx = (seg.start[0] + seg.end[0]) / 2.0
                    my = (seg.start[1] + seg.end[1]) / 2.0
                    if -1.0 <= mx <= stock_x + 1.0 and -1.0 <= my <= stock_y + 1.0 and not rapid_collision:
                        rapid_collision = True
                        warnings.append(CollisionWarning(
                            severity="error",
                            code="RAPID_IN_STOCK_COLLISION",
                            message=f"Rapid move below Z=0 detected inside stock envelope in {seg.op_name}.",
                            op_id=seg.op_id,
                            position=seg.end,
                        ))
        else:
            total_cut += dist
            feed = max(10.0, seg.feed)
            total_time += (dist / feed) * 60.0

        for pt in (seg.start, seg.end):
            if (
                abs(pt[0]) > mc.travel_x
                or (mc.machine_type != "lathe" and abs(pt[1]) > mc.travel_y)
                or abs(pt[2]) > mc.travel_z
            ) and not travel_violated:
                travel_violated = True
                warnings.append(CollisionWarning(
                    severity="error",
                    code="TRAVEL_LIMIT_EXCEEDED",
                    message=f"Toolpath coordinate ({pt[0]:.1f}, {pt[1]:.1f}, {pt[2]:.1f}) exceeds machine travel ({mc.travel_x}×{mc.travel_y}×{mc.travel_z} mm).",
                    op_id=seg.op_id,
                    position=pt,
                ))

    if abs(stock_z) > 0 and max((abs(s.end[2]) for s in segments if s.move_type != "rapid"), default=0) > stock_z + 3.0:
        warnings.append(CollisionWarning(
            severity="warning",
            code="DEEP_Z_SPOILBOARD_RISK",
            message="Cutting Z depth extends more than 3 mm past stock thickness; verify fixture clearance.",
        ))

    if not segments:
        warnings.append(CollisionWarning(
            severity="warning",
            code="NO_TOOLPATH_SEGMENTS",
            message="No active toolpath segments were generated. Enable at least one valid operation.",
        ))

    has_errors = any(w.severity == "error" for w in warnings)
    return ToolpathResult(
        segments=segments,
        warnings=warnings,
        total_cut_distance_mm=round(total_cut, 2),
        total_rapid_distance_mm=round(total_rapid, 2),
        estimated_cycle_time_sec=round(total_time, 1),
        operation_stats=op_stats,
        valid_for_export=len(segments) > 0 and not has_errors,
    )

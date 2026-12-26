"""Open CASCADE (CadQuery) + Trimesh real 3D CAD geometry engine."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np

from app.models.schemas import Project, ProjectDimensions
from app.services.materials_machines import MATERIALS_DB

import importlib.util
import sys
import types


def _spec_available(mod: str) -> bool:
    try:
        return importlib.util.find_spec(mod) is not None
    except Exception:
        return False


# CadQuery/Open CASCADE is heavy (hundreds of MB RSS once imported), so it is
# NOT imported at module load: the API must start and pass health checks on
# small free-tier instances (512 MB). It loads lazily on first CAD use;
# no CAD feature is removed.
HAS_CADQUERY = _spec_available("cadquery")
HAS_TRIMESH = _spec_available("trimesh")

cq = None  # populated by _load_cadquery()
trimesh = None  # populated by _load_trimesh()
_CADQUERY_LOAD_ERROR: str | None = None


def _load_cadquery() -> bool:
    """Import CadQuery + OCP once, on first CAD use. Returns success."""
    global cq, HAS_CADQUERY, _CADQUERY_LOAD_ERROR
    global BRepMesh_IncrementalMesh, TopExp_Explorer, TopAbs_EDGE, TopAbs_FACE
    global TopoDS, BRep_Tool, TopLoc_Location, BRepAdaptor_Curve
    global GCPnts_UniformDeflection
    if cq is not None:
        return True
    if not HAS_CADQUERY:
        return False
    try:
        try:
            import nlopt  # noqa: F401
        except Exception:
            # Windows: optional nlopt sketch-solver DLL may be missing.
            if "nlopt" not in sys.modules:
                sys.modules["nlopt"] = types.ModuleType("nlopt")
        import cadquery as _cq
        from OCP.BRepMesh import BRepMesh_IncrementalMesh as _BRepMesh
        from OCP.TopExp import TopExp_Explorer as _TopExp
        from OCP.TopAbs import TopAbs_EDGE as _EDGE, TopAbs_FACE as _FACE
        from OCP.TopoDS import TopoDS as _TopoDS
        from OCP.BRep import BRep_Tool as _BRepTool
        from OCP.TopLoc import TopLoc_Location as _TopLoc
        from OCP.BRepAdaptor import BRepAdaptor_Curve as _BRepAdaptor
        from OCP.GCPnts import GCPnts_UniformDeflection as _GCPnts

        cq = _cq
        BRepMesh_IncrementalMesh = _BRepMesh
        TopExp_Explorer = _TopExp
        TopAbs_EDGE, TopAbs_FACE = _EDGE, _FACE
        TopoDS = _TopoDS
        BRep_Tool = _BRepTool
        TopLoc_Location = _TopLoc
        BRepAdaptor_Curve = _BRepAdaptor
        GCPnts_UniformDeflection = _GCPnts
        return True
    except Exception as exc:  # import failure / OOM guard: report honestly
        HAS_CADQUERY = False
        _CADQUERY_LOAD_ERROR = str(exc)
        return False


def _load_trimesh() -> bool:
    global trimesh, HAS_TRIMESH
    if trimesh is not None:
        return True
    if not HAS_TRIMESH:
        return False
    try:
        import trimesh as _trimesh

        trimesh = _trimesh
        return True
    except Exception:
        HAS_TRIMESH = False
        return False


def _tessellate_cq_shape(shape: Any, linear_deflection: float = 0.25) -> dict[str, Any]:
    """Tessellate a CadQuery Workplane/Shape into triangle mesh + B-Rep feature edges."""
    solid = shape.val() if hasattr(shape, "val") else shape
    ocp_shape = solid.wrapped

    mesh = BRepMesh_IncrementalMesh(ocp_shape, linear_deflection, False, 0.35, True)
    mesh.Perform()

    vertices: list[float] = []
    normals: list[float] = []
    indices: list[int] = []
    vertex_offset = 0

    face_exp = TopExp_Explorer(ocp_shape, TopAbs_FACE)
    while face_exp.More():
        face = TopoDS.Face_s(face_exp.Current())
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face, loc)
        if tri is not None:
            trsf = loc.Transformation()
            nb_nodes = tri.NbNodes()
            nb_tris = tri.NbTriangles()
            is_reversed = face.Orientation() == 1  # TopAbs_REVERSED

            pts = np.zeros((nb_nodes, 3), dtype=np.float64)
            for i in range(1, nb_nodes + 1):
                p = tri.Node(i).Transformed(trsf)
                pts[i - 1] = [p.X(), p.Y(), p.Z()]

            face_normals = np.zeros((nb_nodes, 3), dtype=np.float64)
            face_tris: list[tuple[int, int, int]] = []
            for t_idx in range(1, nb_tris + 1):
                t = tri.Triangle(t_idx)
                n1, n2, n3 = t.Get()
                if is_reversed:
                    n2, n3 = n3, n2
                i0, i1, i2 = n1 - 1, n2 - 1, n3 - 1
                face_tris.append((i0, i1, i2))
                v1 = pts[i1] - pts[i0]
                v2 = pts[i2] - pts[i0]
                fn = np.cross(v1, v2)
                face_normals[i0] += fn
                face_normals[i1] += fn
                face_normals[i2] += fn

            norms = np.linalg.norm(face_normals, axis=1, keepdims=True)
            norms[norms < 1e-12] = 1.0
            face_normals /= norms

            for p, n in zip(pts, face_normals):
                vertices.extend([round(float(p[0]), 4), round(float(p[1]), 4), round(float(p[2]), 4)])
                normals.extend([round(float(n[0]), 4), round(float(n[1]), 4), round(float(n[2]), 4)])

            for i0, i1, i2 in face_tris:
                indices.extend([vertex_offset + i0, vertex_offset + i1, vertex_offset + i2])

            vertex_offset += nb_nodes
        face_exp.Next()

    # Extract crisp B-Rep edge polylines for CAD wireframe/edge overlay
    edge_segments: list[float] = []
    edge_exp = TopExp_Explorer(ocp_shape, TopAbs_EDGE)
    seen_edges = set()
    while edge_exp.More():
        edge = TopoDS.Edge_s(edge_exp.Current())
        h = edge.HashCode(2**31 - 1) if hasattr(edge, "HashCode") else id(edge)
        if h not in seen_edges:
            seen_edges.add(h)
            try:
                adaptor = BRepAdaptor_Curve(edge)
                discretizer = GCPnts_UniformDeflection(adaptor, 0.25)
                if discretizer.IsDone() and discretizer.NbPoints() >= 2:
                    n_pts = discretizer.NbPoints()
                    for k in range(1, n_pts):
                        p1 = discretizer.Value(k)
                        p2 = discretizer.Value(k + 1)
                        edge_segments.extend([
                            round(p1.X(), 4), round(p1.Y(), 4), round(p1.Z(), 4),
                            round(p2.X(), 4), round(p2.Y(), 4), round(p2.Z(), 4),
                        ])
            except Exception:
                pass
        edge_exp.Next()

    vol_mm3 = float(solid.Volume())
    area_mm2 = float(solid.Area())

    if len(vertices) >= 3:
        v_arr = np.array(vertices, dtype=np.float64).reshape(-1, 3)
        bmin = v_arr.min(axis=0)
        bmax = v_arr.max(axis=0)
        bsize = bmax - bmin
        bb_dict = {
            "min": [round(float(bmin[0]), 3), round(float(bmin[1]), 3), round(float(bmin[2]), 3)],
            "max": [round(float(bmax[0]), 3), round(float(bmax[1]), 3), round(float(bmax[2]), 3)],
            "size": [round(float(bsize[0]), 3), round(float(bsize[1]), 3), round(float(bsize[2]), 3)],
        }
    else:
        bb = solid.BoundingBox()
        bb_dict = {
            "min": [round(bb.xmin, 3), round(bb.ymin, 3), round(bb.zmin, 3)],
            "max": [round(bb.xmax, 3), round(bb.ymax, 3), round(bb.zmax, 3)],
            "size": [round(bb.xlen, 3), round(bb.ylen, 3), round(bb.zlen, 3)],
        }

    return {
        "vertices": vertices,
        "normals": normals,
        "indices": indices,
        "edges": edge_segments,
        "bounding_box": bb_dict,
        "volume_cm3": round(vol_mm3 / 1000.0, 3),
        "surface_area_cm2": round(area_mm2 / 100.0, 3),
        "triangle_count": len(indices) // 3,
        "is_watertight": True,
    }


def _build_mounting_plate(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    lx = d.length_x or 160.0
    wy = d.width_y or 100.0
    hz = d.material_thickness or d.height_z or 12.0
    chamfer_val = min(d.chamfer or 2.0, hz * 0.25)
    corner_r = d.radius or 6.0

    # Build centered at XY origin for exact symmetric B-Rep operations, then translate to [0..lx, 0..wy, 0..hz]
    wp = cq.Workplane("XY").rect(lx, wy).extrude(hz)
    if corner_r > 0:
        try:
            wp = wp.edges("|Z").fillet(min(corner_r, lx * 0.2, wy * 0.2))
        except Exception:
            pass

    if chamfer_val > 0.1:
        try:
            wp = wp.faces(">Z").edges().chamfer(chamfer_val)
        except Exception:
            pass

    features: list[dict[str, Any]] = [
        {
            "id": "feat_base_plate",
            "name": f"Base Plate ({lx:.1f} × {wy:.1f} × {hz:.1f} mm)",
            "type": "extrusion",
            "dimensions": f"{lx:.1f} × {wy:.1f} × {hz:.1f} mm",
            "bounds": [0.0, 0.0, 0.0, lx, wy, hz],
        }
    ]

    holes = d.hole_positions or []
    for h in holes:
        hd = h.diameter or d.hole_diameter or 10.5
        depth = hz if h.through or h.depth is None else min(h.depth, hz)
        cyl = (
            cq.Workplane("XY")
            .circle(hd / 2.0)
            .extrude(depth + 0.2)
            .translate((h.x - lx / 2.0, h.y - wy / 2.0, hz - depth if not h.through else -0.1))
        )
        wp = wp.cut(cyl)
        features.append({
            "id": f"feat_{h.id}",
            "name": f"Hole {h.id} (Ø{hd:.2f} mm)",
            "type": "hole",
            "dimensions": f"Ø{hd:.2f} mm @ ({h.x:.1f}, {h.y:.1f})",
            "center": [h.x, h.y, hz / 2.0],
            "diameter": hd,
        })

    if chamfer_val > 0.1:
        features.append({
            "id": "feat_chamfer",
            "name": f"Top Perimeter Chamfer ({chamfer_val:.1f} × 45°)",
            "type": "chamfer",
            "dimensions": f"{chamfer_val:.1f} mm × 45°",
        })

    wp = wp.translate((lx / 2.0, wy / 2.0, 0.0))
    return wp, features


def _build_spur_gear(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    teeth = d.teeth_count or 20
    mod = d.module or 3.0
    thickness = d.material_thickness or d.height_z or 16.0
    pitch_r = (teeth * mod) / 2.0
    outer_r = pitch_r + mod
    root_r = max(4.0, pitch_r - 1.25 * mod)
    bore_d = d.bore_diameter or 20.0

    pts: list[tuple[float, float]] = []
    step_angle = (2.0 * math.pi) / teeth
    for i in range(teeth):
        a0 = i * step_angle
        a1 = a0 + step_angle * 0.18
        a2 = a0 + step_angle * 0.30
        a3 = a0 + step_angle * 0.52
        a4 = a0 + step_angle * 0.64
        pts.extend([
            (root_r * math.cos(a0), root_r * math.sin(a0)),
            (root_r * math.cos(a1), root_r * math.sin(a1)),
            (outer_r * math.cos(a2), outer_r * math.sin(a2)),
            (outer_r * math.cos(a3), outer_r * math.sin(a3)),
            (root_r * math.cos(a4), root_r * math.sin(a4)),
        ])

    cx, cy = outer_r, outer_r
    shifted = [(x + cx, y + cy) for (x, y) in pts]
    wp = cq.Workplane("XY").polyline(shifted).close().extrude(thickness)
    wp = wp.faces(">Z").workplane().center(0, 0).hole(bore_d)

    # Keyway slot on top of bore
    kw_w = max(4.0, round(bore_d * 0.25, 1))
    kw_h = max(2.5, round(bore_d * 0.14, 1))
    wp = wp.faces(">Z").workplane().center(0, bore_d / 2.0).rect(kw_w, kw_h * 2.0).cutThruAll()

    features = [
        {
            "id": "feat_gear_profile",
            "name": f"Spur Gear ({teeth}T, Mod {mod:.1f}, OD {outer_r * 2:.1f} mm)",
            "type": "extrusion",
            "dimensions": f"{teeth} teeth, Pitch Ø{pitch_r * 2:.1f} mm, T={thickness:.1f} mm",
            "bounds": [0.0, 0.0, 0.0, outer_r * 2.0, outer_r * 2.0, thickness],
            "center": [cx, cy, thickness / 2.0],
        },
        {
            "id": "feat_center_bore",
            "name": f"Center Bore & Keyway (Ø{bore_d:.1f} mm)",
            "type": "hole",
            "dimensions": f"Ø{bore_d:.1f} mm + {kw_w:.1f} mm keyway",
            "center": [cx, cy, thickness / 2.0],
            "diameter": bore_d,
            "bounds": [cx - bore_d / 2.0, cy - bore_d / 2.0, 0.0, cx + bore_d / 2.0, cy + bore_d / 2.0, thickness],
        },
    ]
    return wp, features


def _build_stepped_shaft(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    steps = d.steps or []
    if not steps:
        from app.models.schemas import StepSpec
        steps = [
            StepSpec(id="S1", diameter=24.0, length=35.0, chamfer=1.0),
            StepSpec(id="S2", diameter=36.0, length=45.0, chamfer=1.0),
            StepSpec(id="S3", diameter=48.0, length=30.0, chamfer=1.5),
            StepSpec(id="S4", diameter=30.0, length=25.0, chamfer=1.0),
        ]

    # Build shaft along X axis centered at Y=0, Z=0 for CNC lathe convention (Z=length in lathe, X=diameter)
    # In 3D viewer, orient along X so user sees full profile clearly
    wp = None
    cur_x = 0.0
    features: list[dict[str, Any]] = []
    for idx, st in enumerate(steps):
        cyl = (
            cq.Workplane("YZ")
            .circle(st.diameter / 2.0)
            .extrude(st.length)
            .translate((cur_x, 0.0, 0.0))
        )
        wp = cyl if wp is None else wp.union(cyl)
        features.append({
            "id": f"feat_step_{idx+1}",
            "name": f"Step {st.id} (Ø{st.diameter:.1f} × {st.length:.1f} mm)",
            "type": "revolve",
            "dimensions": f"Ø{st.diameter:.1f} mm, L={st.length:.1f} mm",
            "center": [cur_x + st.length / 2.0, 0.0, 0.0],
            "diameter": st.diameter,
            "bounds": [cur_x, -st.diameter / 2.0, -st.diameter / 2.0, cur_x + st.length, st.diameter / 2.0, st.diameter / 2.0],
        })
        cur_x += st.length

    try:
        wp = wp.edges().chamfer(0.8)
    except Exception:
        pass
    return wp, features


def _build_mechanical_bracket(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    lx = d.length_x or 120.0
    wy = d.width_y or 70.0
    hz = d.height_z or 80.0
    t = d.material_thickness or 12.0

    # L-profile in XZ plane extruded along Y
    pts = [(0, 0), (lx, 0), (lx, t), (t, t), (t, hz), (0, hz)]
    wp = cq.Workplane("XZ").polyline(pts).close().extrude(wy).translate((0, wy, 0))
    try:
        wp = wp.edges("|Y").fillet(4.0)
    except Exception:
        pass

    # Base mounting holes
    holes = d.hole_positions or []
    for h in holes:
        hd = h.diameter or 9.0
        wp = wp.faces("<Z").workplane().center(h.x, -h.y).hole(hd)

    # Side main bore on vertical web
    bore_d = d.bore_diameter or 24.0
    wp = wp.faces("<X").workplane().center(wy / 2.0, hz * 0.62).hole(bore_d)

    features = [
        {
            "id": "feat_l_body",
            "name": f"L-Bracket Body ({lx:.0f} × {wy:.0f} × {hz:.0f} mm)",
            "type": "extrusion",
            "dimensions": f"Wall {t:.1f} mm",
            "bounds": [0.0, 0.0, 0.0, lx, wy, hz],
            "center": [lx / 2.0, wy / 2.0, hz / 2.0],
        },
        {
            "id": "feat_web_bore",
            "name": f"Vertical Web Bore (Ø{bore_d:.1f} mm)",
            "type": "hole",
            "dimensions": f"Ø{bore_d:.1f} mm",
            "center": [t / 2.0, wy / 2.0, hz * 0.62],
            "diameter": bore_d,
        },
    ]
    return wp, features


def _build_circular_flange(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    od = d.diameter or 140.0
    hz = d.material_thickness or 14.0
    hub_d = round(od * 0.52, 1)
    hub_h = d.height_z or 24.0
    bore_d = d.bore_diameter or 42.0
    bcd = d.bolt_circle_diameter or round(od * 0.76, 1)
    bolt_n = d.bolt_count or 6
    bolt_d = d.hole_diameter or 10.5
    cx, cy = od / 2.0, od / 2.0

    wp = cq.Workplane("XY").circle(od / 2.0).extrude(hz).translate((cx, cy, 0.0))
    if hub_h > hz:
        hub = cq.Workplane("XY").circle(hub_d / 2.0).extrude(hub_h).translate((cx, cy, 0.0))
        wp = wp.union(hub)
    wp = wp.faces(">Z").workplane().center(0, 0).hole(bore_d)

    for i in range(bolt_n):
        ang = (2.0 * math.pi * i) / bolt_n
        bx = (bcd / 2.0) * math.cos(ang)
        by = (bcd / 2.0) * math.sin(ang)
        wp = wp.faces("<Z").workplane().center(bx, by).hole(bolt_d)

    try:
        wp = wp.edges(">Z").chamfer(min(1.5, hz * 0.2))
    except Exception:
        pass

    features = [
        {"id": "feat_flange_disc", "name": f"Flange Disc (Ø{od:.1f} × {hz:.1f} mm)", "type": "extrusion", "dimensions": f"Ø{od:.1f} mm", "bounds": [0.0, 0.0, 0.0, od, od, hz], "center": [cx, cy, hz / 2.0]},
        {"id": "feat_hub", "name": f"Raised Hub (Ø{hub_d:.1f} × {hub_h:.1f} mm)", "type": "boss", "dimensions": f"Total H={hub_h:.1f} mm", "center": [cx, cy, hub_h / 2.0], "diameter": hub_d},
        {"id": "feat_bore", "name": f"Center Bore (Ø{bore_d:.1f} mm)", "type": "hole", "dimensions": f"Ø{bore_d:.1f} mm", "center": [cx, cy, hub_h / 2.0], "diameter": bore_d},
        {"id": "feat_bolt_pattern", "name": f"{bolt_n}× Bolt Holes (Ø{bolt_d:.1f} on Ø{bcd:.1f} BCD)", "type": "pattern", "dimensions": f"{bolt_n}× Ø{bolt_d:.1f} mm", "center": [cx, cy, hz / 2.0], "diameter": bcd},
    ]
    return wp, features


def _build_enclosure(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    lx = d.length_x or 150.0
    wy = d.width_y or 100.0
    hz = d.height_z or 38.0
    wall = d.material_thickness or 5.0
    p_depth = d.pocket_depth or (hz - wall)
    cr = d.radius or 8.0

    wp = cq.Workplane("XY").rect(lx, wy).extrude(hz).translate((lx / 2.0, wy / 2.0, 0.0))
    try:
        wp = wp.edges("|Z").fillet(cr)
    except Exception:
        pass

    inner_lx = max(20.0, lx - 2 * wall)
    inner_wy = max(20.0, wy - 2 * wall)
    pocket = (
        cq.Workplane("XY")
        .rect(inner_lx, inner_wy)
        .extrude(p_depth)
        .translate((lx / 2.0, wy / 2.0, hz - p_depth))
    )
    try:
        pocket = pocket.edges("|Z").fillet(max(2.0, cr - wall * 0.5))
    except Exception:
        pass
    wp = wp.cut(pocket)

    # Corner lid screw holes
    inset = wall * 0.5 + 3.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            hx = sx * (lx / 2.0 - inset)
            hy = sy * (wy / 2.0 - inset)
            wp = wp.faces(">Z").workplane().center(hx, hy).hole(3.4, 10.0)

    try:
        wp = wp.faces(">Z").edges().chamfer(0.8)
    except Exception:
        pass

    features = [
        {"id": "feat_outer_shell", "name": f"Enclosure Billet ({lx:.0f} × {wy:.0f} × {hz:.0f} mm)", "type": "extrusion", "dimensions": f"Corner R{cr:.1f} mm", "bounds": [0.0, 0.0, 0.0, lx, wy, hz], "center": [lx / 2.0, wy / 2.0, hz / 2.0]},
        {"id": "feat_cavity", "name": f"Main Cavity Pocket ({inner_lx:.0f} × {inner_wy:.0f} × {p_depth:.1f} mm)", "type": "pocket", "dimensions": f"Wall {wall:.1f} mm", "bounds": [wall, wall, hz - p_depth, lx - wall, wy - wall, hz], "center": [lx / 2.0, wy / 2.0, hz - p_depth / 2.0]},
        {"id": "feat_lid_holes", "name": "4× M3 Lid Mounting Holes", "type": "hole", "dimensions": "Ø3.4 mm × 10 mm deep", "center": [inset, inset, hz - 5.0], "diameter": 3.4},
    ]
    return wp, features


def _build_bearing_housing(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    lx = d.length_x or 140.0
    wy = d.width_y or 46.0
    hz = d.height_z or 76.0
    base_h = d.material_thickness or 16.0
    bore_d = d.bore_diameter or 42.0
    center_h = hz * 0.54

    base = cq.Workplane("XY").rect(lx, wy).extrude(base_h).translate((lx / 2.0, wy / 2.0, 0.0))
    tower_w = bore_d + 28.0
    tower = (
        cq.Workplane("XY")
        .rect(tower_w, wy)
        .extrude(center_h)
        .translate((lx / 2.0, wy / 2.0, 0.0))
    )
    arch = (
        cq.Workplane("XZ")
        .circle(tower_w / 2.0)
        .extrude(wy)
        .translate((lx / 2.0, wy, center_h))
    )
    wp = base.union(tower).union(arch)
    wp = wp.faces("<Y").workplane().center(lx / 2.0, center_h).hole(bore_d)

    for hx in (18.0, lx - 18.0):
        wp = wp.faces("<Z").workplane().center(hx - lx / 2.0, 0.0).hole(11.0)

    try:
        wp = wp.edges("|Z").fillet(2.5)
    except Exception:
        pass

    features = [
        {"id": "feat_base", "name": f"Pillow Block Base ({lx:.0f} × {wy:.0f} × {base_h:.0f} mm)", "type": "extrusion", "dimensions": f"{lx:.0f} × {wy:.0f} mm", "bounds": [0.0, 0.0, 0.0, lx, wy, base_h], "center": [lx / 2.0, wy / 2.0, base_h / 2.0]},
        {"id": "feat_bearing_bore", "name": f"Precision Bearing Bore (Ø{bore_d:.1f} H7)", "type": "hole", "dimensions": f"Ø{bore_d:.1f} mm @ Z={center_h:.1f}", "center": [lx / 2.0, wy / 2.0, center_h], "diameter": bore_d},
        {"id": "feat_mount_holes", "name": "2× Base Mounting Holes (Ø11.0 mm)", "type": "hole", "dimensions": "C-to-C 104 mm", "center": [18.0, wy / 2.0, base_h / 2.0], "diameter": 11.0},
    ]
    return wp, features


def _build_custom_parametric(d: ProjectDimensions) -> tuple[Any, list[dict[str, Any]]]:
    """Build custom parametric solid strictly from user-supplied dimensions."""
    hz = d.material_thickness or d.height_z
    if d.diameter and not (d.length_x and d.width_y) and hz:
        r = d.diameter / 2.0
        wp = cq.Workplane("XY").circle(r).extrude(hz).translate((r, r, 0.0))
        if d.bore_diameter and d.bore_diameter < d.diameter:
            wp = wp.faces(">Z").workplane().center(0, 0).hole(d.bore_diameter)
        if d.chamfer and d.chamfer > 0:
            try:
                wp = wp.faces(">Z").edges().chamfer(min(d.chamfer, hz * 0.35))
            except Exception:
                pass
        return wp, [{"id": "feat_cyl", "name": f"Cylindrical Stock (Ø{d.diameter:.1f} × {hz:.1f} mm)", "type": "extrusion"}]

    if not (d.length_x and d.width_y and hz):
        raise ValueError("Insufficient explicit dimensions: specify Length X, Width Y, and Thickness/Height Z (or Diameter and Height Z).")

    lx, wy = d.length_x, d.width_y
    wp = cq.Workplane("XY").rect(lx, wy).extrude(hz).translate((lx / 2.0, wy / 2.0, 0.0))
    features: list[dict[str, Any]] = [
        {"id": "feat_stock", "name": f"Block ({lx:.1f} × {wy:.1f} × {hz:.1f} mm)", "type": "extrusion", "bounds": [0.0, 0.0, 0.0, lx, wy, hz], "center": [lx / 2.0, wy / 2.0, hz / 2.0]}
    ]

    if d.radius and d.radius > 0:
        try:
            wp = wp.edges("|Z").fillet(min(d.radius, lx * 0.25, wy * 0.25))
            features.append({"id": "feat_fillet", "name": f"Corner Radius R{d.radius:.1f} mm", "type": "fillet"})
        except Exception:
            pass

    if d.pocket_length and d.pocket_width and d.pocket_depth:
        pd = min(d.pocket_depth, hz - 1.0)
        if pd > 0:
            pkt = (
                cq.Workplane("XY")
                .rect(d.pocket_length, d.pocket_width)
                .extrude(pd)
                .translate((lx / 2.0, wy / 2.0, hz - pd))
            )
            wp = wp.cut(pkt)
            features.append({"id": "feat_pocket", "name": f"Rectangular Pocket ({d.pocket_length:.1f} × {d.pocket_width:.1f} × {pd:.1f} mm)", "type": "pocket"})

    for h in d.hole_positions:
        hd = h.diameter or d.hole_diameter
        if hd and hd > 0:
            depth = hz if h.through or h.depth is None else min(h.depth, hz)
            cyl = (
                cq.Workplane("XY")
                .circle(hd / 2.0)
                .extrude(depth + 0.2)
                .translate((h.x, h.y, hz - depth if not h.through else -0.1))
            )
            wp = wp.cut(cyl)
            features.append({"id": f"feat_{h.id}", "name": f"Hole {h.id} (Ø{hd:.2f} mm)", "type": "hole", "center": [h.x, h.y, hz / 2.0], "diameter": hd})

    if d.chamfer and d.chamfer > 0:
        try:
            wp = wp.faces(">Z").edges().chamfer(min(d.chamfer, hz * 0.3))
            features.append({"id": "feat_chamfer", "name": f"Edge Chamfer {d.chamfer:.1f} mm", "type": "chamfer"})
        except Exception:
            pass

    return wp, features


def _load_uploaded_cad(project: Project) -> tuple[dict[str, Any] | None, Any | None, list[dict[str, Any]]]:
    """Load an uploaded STEP, STL, or OBJ reference model using CadQuery / Trimesh."""
    cad_refs = [r for r in project.references if r.extension.lower() in (".step", ".stp", ".stl", ".obj")]
    if not cad_refs:
        return None, None, []
    ref = cad_refs[-1]
    path = Path(ref.stored_path)
    if not path.exists():
        return None, None, []

    ext = ref.extension.lower()
    if ext in (".step", ".stp") and _load_cadquery():
        shape = cq.importers.importStep(str(path))
        mesh_data = _tessellate_cq_shape(shape)
        features = [{"id": "feat_imported_step", "name": f"Imported STEP Solid ({ref.filename})", "type": "brep_import"}]
        return mesh_data, shape, features

    if ext in (".stl", ".obj") and _load_trimesh():
        tm = trimesh.load(str(path), force="mesh")
        verts = tm.vertices.astype(np.float64)
        norms = tm.vertex_normals.astype(np.float64)
        faces = tm.faces.astype(np.int32)
        bmin = verts.min(axis=0)
        bmax = verts.max(axis=0)
        size = bmax - bmin

        # Feature edges via face normal angle threshold
        edge_segments: list[float] = []
        try:
            edges = tm.edges_unique
            for e in edges[:6000]:
                p1, p2 = verts[e[0]], verts[e[1]]
                edge_segments.extend([float(p1[0]), float(p1[1]), float(p1[2]), float(p2[0]), float(p2[1]), float(p2[2])])
        except Exception:
            pass

        mesh_data = {
            "vertices": np.round(verts.flatten(), 4).tolist(),
            "normals": np.round(norms.flatten(), 4).tolist(),
            "indices": faces.flatten().tolist(),
            "edges": edge_segments,
            "bounding_box": {
                "min": [round(float(x), 3) for x in bmin],
                "max": [round(float(x), 3) for x in bmax],
                "size": [round(float(x), 3) for x in size],
            },
            "volume_cm3": round(float(abs(tm.volume)) / 1000.0, 3) if tm.is_volume else 0.0,
            "surface_area_cm2": round(float(tm.area) / 100.0, 3),
            "triangle_count": int(len(faces)),
            "is_watertight": bool(tm.is_watertight),
        }
        features = [{"id": "feat_imported_mesh", "name": f"Imported Mesh ({ref.filename})", "type": "mesh_import"}]
        return mesh_data, None, features

    return None, None, []


def build_project_cad_shape(project: Project) -> tuple[Any | None, dict[str, Any]]:
    """Build or load the project's 3D CAD geometry and return (cq_shape_or_None, payload)."""
    mat_props = MATERIALS_DB.get(project.material, MATERIALS_DB["Aluminium 6061-T6"])
    density = mat_props["density_g_cm3"]

    if project.part_template == "uploaded_cad":
        mesh_data, cq_shape, features = _load_uploaded_cad(project)
        if mesh_data is not None:
            mesh_data["mass_grams"] = round(mesh_data["volume_cm3"] * density, 2)
            mesh_data["material"] = project.material
            mesh_data["material_color"] = mat_props["color_hex"]
            mesh_data["feature_tree"] = features
            mesh_data["kernel"] = "Open CASCADE B-Rep" if cq_shape is not None else "Trimesh Mesh Engine"
            mesh_data["status"] = "valid"
            return cq_shape, mesh_data

    if not _load_cadquery():
        return None, {
            "status": "engine_unavailable",
            "message": (
                "Open CASCADE (CadQuery) could not be loaded on the server"
                + (f": {_CADQUERY_LOAD_ERROR}" if _CADQUERY_LOAD_ERROR else " (not installed).")
            ),
            "feature_tree": [],
        }

    builders = {
        "mounting_plate": _build_mounting_plate,
        "spur_gear": _build_spur_gear,
        "stepped_shaft": _build_stepped_shaft,
        "mechanical_bracket": _build_mechanical_bracket,
        "circular_flange": _build_circular_flange,
        "enclosure": _build_enclosure,
        "bearing_housing": _build_bearing_housing,
        "custom_parametric": _build_custom_parametric,
    }
    builder = builders.get(project.part_template, _build_custom_parametric)

    try:
        wp, features = builder(project.dimensions)
        mesh_data = _tessellate_cq_shape(wp)
        mesh_data["mass_grams"] = round(mesh_data["volume_cm3"] * density, 2)
        mesh_data["material"] = project.material
        mesh_data["material_color"] = mat_props["color_hex"]
        mesh_data["feature_tree"] = features
        mesh_data["kernel"] = "Open CASCADE (CadQuery 2.x)"
        mesh_data["status"] = "valid"
        return wp, mesh_data
    except ValueError as val_err:
        return None, {
            "status": "incomplete_dimensions",
            "message": str(val_err),
            "feature_tree": [],
            "material": project.material,
            "material_color": mat_props["color_hex"],
        }
    except Exception as exc:
        return None, {
            "status": "error",
            "message": f"CAD build failed: {exc}",
            "feature_tree": [],
        }


def export_cad_bytes(project: Project, fmt: str) -> tuple[bytes, str, str]:
    """Export real STEP or STL bytes from Open CASCADE."""
    shape, info = build_project_cad_shape(project)
    if shape is None:
        raise ValueError(info.get("message", "No valid B-Rep CAD model available for export."))

    import tempfile

    fmt_l = fmt.lower()
    if fmt_l in ("step", "stp"):
        with tempfile.NamedTemporaryFile(suffix=".step", delete=False) as tf:
            tmp_path = Path(tf.name)
        try:
            cq.exporters.export(shape, str(tmp_path), exportType="STEP")
            data = tmp_path.read_bytes()
        finally:
            tmp_path.unlink(missing_ok=True)
        return data, "application/step", f"{project.id}.step"

    if fmt_l == "stl":
        with tempfile.NamedTemporaryFile(suffix=".stl", delete=False) as tf:
            tmp_path = Path(tf.name)
        try:
            cq.exporters.export(shape, str(tmp_path), exportType="STL", tolerance=0.05)
            data = tmp_path.read_bytes()
        finally:
            tmp_path.unlink(missing_ok=True)
        return data, "model/stl", f"{project.id}.stl"

    raise ValueError(f"Unsupported CAD export format: {fmt}")

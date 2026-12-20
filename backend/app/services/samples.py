"""Pre-built industrial sample engineering projects (Sample 01 & 02 synchronized + 5 gallery parts)."""

from __future__ import annotations

from datetime import datetime, timezone

from app.models.schemas import (
    ActivityEntry,
    CamOperation,
    HoleSpec,
    MachineConfig,
    MachiningParams,
    Project,
    ProjectDimensions,
    StepSpec,
    ToolConfig,
)
from app.services.cam_engine import generate_project_toolpaths
from app.services.postprocessor import postprocess_toolpath


def _plate_dimensions() -> ProjectDimensions:
    """Canonical dimensions shared identically by SAMPLE 01 (2D Drawing) and SAMPLE 02 (3D CAD Model)."""
    return ProjectDimensions(
        length_x=160.0,
        width_y=100.0,
        height_z=12.0,
        material_thickness=12.0,
        hole_diameter=10.5,
        radius=6.0,
        chamfer=2.0,
        hole_positions=[
            HoleSpec(id="H1", x=20.0, y=20.0, diameter=10.5, through=True, callout="4× Ø10.5 THRU (M10 Clearance)"),
            HoleSpec(id="H2", x=140.0, y=20.0, diameter=10.5, through=True, callout="4× Ø10.5 THRU"),
            HoleSpec(id="H3", x=20.0, y=80.0, diameter=10.5, through=True, callout="4× Ø10.5 THRU"),
            HoleSpec(id="H4", x=140.0, y=80.0, diameter=10.5, through=True, callout="4× Ø10.5 THRU"),
        ],
        notes="ISO 2768-f | Bolt Pattern: 120.0 × 60.0 mm centered | 2.0 mm × 45° chamfer on top perimeter & holes.",
    )


def _plate_operations() -> list[CamOperation]:
    face_tool = ToolConfig(tool_number=1, name="T1 Ø50mm Face Mill", tool_type="face_mill", diameter=50.0, flutes=5, flute_length=25.0, overall_length=60.0, stickout=35.0, cutting_material="coated_carbide")
    drill_tool = ToolConfig(tool_number=2, name="T2 Ø10.5mm Carbide Drill", tool_type="drill", diameter=10.5, flutes=2, flute_length=45.0, overall_length=85.0, stickout=55.0, cutting_material="carbide")
    endmill_tool = ToolConfig(tool_number=3, name="T3 Ø10mm 3FL Al Endmill", tool_type="flat_endmill", diameter=10.0, flutes=3, flute_length=25.0, overall_length=65.0, stickout=35.0, cutting_material="carbide")
    return [
        CamOperation(id="op-face", name="OP10 Face Top Surface", op_type="facing", strategy="zig_zag", tool=face_tool, stepdown=0.5, stepover_pct=65.0, feed_rate=1800.0, plunge_rate=450.0, spindle_speed=4500, target_depth=0.5),
        CamOperation(id="op-drill", name="OP20 Drill 4× Ø10.5 Mounting Holes", op_type="drilling", strategy="peck_drill", tool=drill_tool, stepdown=3.0, stepover_pct=100.0, feed_rate=650.0, plunge_rate=320.0, spindle_speed=5200, target_depth=12.5),
        CamOperation(id="op-contour", name="OP30 Finish Outer Perimeter", op_type="contour", strategy="contour_offset", tool=endmill_tool, stepdown=4.0, stepover_pct=40.0, feed_rate=1400.0, plunge_rate=380.0, spindle_speed=7600, target_depth=12.0),
    ]


def build_default_samples() -> list[Project]:
    now = datetime.now(timezone.utc).isoformat()
    samples: list[Project] = []

    # SAMPLE 01 — 2D Engineering Drawing (Mounting Plate)
    s1 = Project(
        id="sample-01-2d-plate",
        name="SAMPLE 01 — Mounting Plate (2D Engineering Drawing)",
        description="Synchronized 2D orthographic engineering drawing reference (Front, Top, Side, Isometric + 4× Ø10.5 mounting holes, 160 × 100 × 12 mm).",
        material="Aluminium 6061-T6",
        units="mm",
        quantity=10,
        status="validated",
        part_template="mounting_plate",
        is_sample=True,
        sample_code="SAMPLE 01",
        dimensions=_plate_dimensions(),
        machine_config=MachineConfig(
            machine_type="milling",
            controller="fanuc",
            machine_model="Haas VF-2 3-Axis VMC",
            axes="X, Y, Z",
            travel_x=762.0,
            travel_y=406.0,
            travel_z=508.0,
            max_spindle_rpm=8100,
            max_feed_rate=16500.0,
            wcs="G54",
            material="Aluminium 6061-T6",
            tool=_plate_operations()[2].tool,
            machining=MachiningParams(spindle_speed=7600, feed_rate=1400.0, plunge_rate=380.0, cutting_depth=4.0, stepover_pct=45.0, stock_x=166.0, stock_y=106.0, stock_z=14.0, safe_z=10.0),
        ),
        operations=_plate_operations(),
        activity_log=[ActivityEntry(id="act-s1", timestamp=now, category="project", title="Loaded Sample 01 (2D Engineering Drawing)", detail="160 × 100 × 12 mm Mounting Plate with 4× Ø10.5 mm holes.")],
        created_at=now,
        updated_at=now,
    )
    samples.append(s1)

    # SAMPLE 02 — 3D Mechanical Model (Exact Matching Mounting Plate)
    s2 = Project(
        id="sample-02-3d-plate",
        name="SAMPLE 02 — Mounting Plate (3D Mechanical Model)",
        description="Corresponding 3D Open CASCADE B-Rep CAD model of the exact 160 × 100 × 12 mm Mounting Plate with chamfered edges and 4× Ø10.5 mm holes.",
        material="Aluminium 6061-T6",
        units="mm",
        quantity=10,
        status="validated",
        part_template="mounting_plate",
        is_sample=True,
        sample_code="SAMPLE 02",
        dimensions=_plate_dimensions(),
        machine_config=s1.machine_config.model_copy(deep=True),
        operations=_plate_operations(),
        activity_log=[ActivityEntry(id="act-s2", timestamp=now, category="cad", title="Loaded Sample 02 (3D B-Rep CAD Model)", detail="Matching 3D geometry synchronized with Sample 01.")],
        created_at=now,
        updated_at=now,
    )
    samples.append(s2)

    # SAMPLE 03 — Spur Gear
    t_gear = ToolConfig(tool_number=1, name="T1 Ø4mm 4FL Carbide Endmill", tool_type="flat_endmill", diameter=4.0, flutes=4, flute_length=18.0, overall_length=50.0, stickout=28.0, cutting_material="coated_carbide")
    s3 = Project(
        id="sample-03-spur-gear",
        name="Involute Spur Gear 20T Mod-3",
        description="Precision 20-tooth spur gear (Module 3.0, OD 66 mm, Pitch Ø60 mm, Bore Ø20 mm with keyway) in Mild Steel 1018.",
        material="Mild Steel 1018",
        units="mm",
        quantity=4,
        status="cam_ready",
        part_template="spur_gear",
        is_sample=True,
        sample_code="GALLERY-GEAR",
        dimensions=ProjectDimensions(diameter=66.0, bore_diameter=20.0, material_thickness=16.0, height_z=16.0, teeth_count=20, module=3.0, chamfer=0.8),
        machine_config=MachineConfig(
            machine_type="milling",
            controller="siemens",
            machine_model="DMG MORI CMX 600 V",
            max_spindle_rpm=12000,
            material="Mild Steel 1018",
            tool=t_gear,
            machining=MachiningParams(spindle_speed=5200, feed_rate=680.0, plunge_rate=220.0, cutting_depth=2.0, stepover_pct=35.0, stock_x=72.0, stock_y=72.0, stock_z=18.0, safe_z=10.0),
        ),
        operations=[
            CamOperation(id="op-gear-bore", name="OP10 Helical Bore Ø20mm", op_type="drilling", strategy="helical_bore", tool=t_gear, stepdown=2.0, feed_rate=520.0, plunge_rate=200.0, spindle_speed=5200, target_depth=16.0),
            CamOperation(id="op-gear-prof", name="OP20 Outer Gear Contour", op_type="contour", strategy="contour_offset", tool=t_gear, stepdown=2.0, feed_rate=680.0, plunge_rate=220.0, spindle_speed=5200, target_depth=16.0),
        ],
        activity_log=[ActivityEntry(id="act-s3", timestamp=now, category="cam", title="Initialized Spur Gear CAM setup", detail="20T Module 3.0 gear in 1018 Steel.")],
        created_at=now,
        updated_at=now,
    )
    samples.append(s3)

    # SAMPLE 04 — Stepped Shaft (CNC Lathe)
    t_turn = ToolConfig(tool_number=1, name="T1 CNMG120408 OD Turning", tool_type="turning_od", diameter=12.0, flutes=1, flute_length=12.0, overall_length=125.0, stickout=40.0, cutting_material="coated_carbide")
    t_groove = ToolConfig(tool_number=2, name="T2 3mm Grooving Insert", tool_type="grooving", diameter=3.0, flutes=1, flute_length=18.0, overall_length=110.0, stickout=35.0, cutting_material="carbide")
    s4 = Project(
        id="sample-04-stepped-shaft",
        name="Precision Stepped Drive Shaft",
        description="4-step turned drive shaft with undercut groove and center drill in Stainless Steel 304.",
        material="Stainless Steel 304",
        units="mm",
        quantity=15,
        status="simulated",
        part_template="stepped_shaft",
        is_sample=True,
        sample_code="GALLERY-SHAFT",
        dimensions=ProjectDimensions(
            diameter=48.0,
            length_x=135.0,
            chamfer=1.0,
            steps=[
                StepSpec(id="S1", diameter=24.0, length=35.0, chamfer=1.0),
                StepSpec(id="S2", diameter=36.0, length=45.0, chamfer=1.0),
                StepSpec(id="S3", diameter=48.0, length=30.0, chamfer=1.5),
                StepSpec(id="S4", diameter=30.0, length=25.0, chamfer=1.0),
            ],
        ),
        machine_config=MachineConfig(
            machine_type="lathe",
            controller="fanuc",
            machine_model="Haas ST-10 CNC Turning Center",
            axes="X, Z",
            travel_x=200.0,
            travel_y=0.0,
            travel_z=406.0,
            max_spindle_rpm=6000,
            max_feed_rate=12000.0,
            material="Stainless Steel 304",
            tool=t_turn,
            machining=MachiningParams(spindle_speed=1400, feed_rate=220.0, plunge_rate=90.0, cutting_depth=1.5, stock_x=52.0, stock_y=52.0, stock_z=140.0, stock_diameter=52.0, safe_z=5.0),
        ),
        operations=[
            CamOperation(id="op-lathe-face", name="OP10 Face End Z0", op_type="facing", strategy="lathe_face", tool=t_turn, stepdown=1.0, feed_rate=180.0, plunge_rate=90.0, spindle_speed=1400, target_depth=1.0),
            CamOperation(id="op-lathe-turn", name="OP20 OD Stepped Turning", op_type="turning", strategy="od_rough_finish", tool=t_turn, stepdown=1.5, feed_rate=220.0, plunge_rate=90.0, spindle_speed=1400, target_depth=12.0),
            CamOperation(id="op-lathe-groove", name="OP30 Relief Groove Z-35", op_type="grooving", strategy="plunge_groove", tool=t_groove, stepdown=1.0, feed_rate=90.0, plunge_rate=60.0, spindle_speed=1100, target_depth=3.0),
        ],
        activity_log=[ActivityEntry(id="act-s4", timestamp=now, category="sim", title="Simulated Stepped Shaft Turning", detail="Lathe XZ multi-pass roughing + grooving.")],
        created_at=now,
        updated_at=now,
    )
    samples.append(s4)

    # SAMPLE 05 — Mechanical Bracket
    t_br = ToolConfig(tool_number=1, name="T1 Ø8mm 3FL Endmill", tool_type="flat_endmill", diameter=8.0, flutes=3, flute_length=24.0, overall_length=60.0, stickout=34.0, cutting_material="carbide")
    s5 = Project(
        id="sample-05-bracket",
        name="Heavy-Duty Servo L-Bracket",
        description="Structural 90° L-bracket (120 × 70 × 80 mm, 12 mm wall) with Ø24 mm actuator bore.",
        material="Aluminium 6061-T6",
        units="mm",
        quantity=6,
        status="modeled",
        part_template="mechanical_bracket",
        is_sample=True,
        sample_code="GALLERY-BRACKET",
        dimensions=ProjectDimensions(
            length_x=120.0,
            width_y=70.0,
            height_z=80.0,
            material_thickness=12.0,
            bore_diameter=24.0,
            radius=4.0,
            hole_positions=[
                HoleSpec(id="M1", x=30.0, y=18.0, diameter=9.0, through=True),
                HoleSpec(id="M2", x=30.0, y=52.0, diameter=9.0, through=True),
            ],
        ),
        machine_config=MachineConfig(
            machine_type="milling",
            controller="linuxcnc",
            machine_model="Tormach 1100MX",
            travel_x=457.0,
            travel_y=279.0,
            travel_z=412.0,
            max_spindle_rpm=10000,
            material="Aluminium 6061-T6",
            tool=t_br,
            machining=MachiningParams(spindle_speed=8500, feed_rate=1200.0, plunge_rate=360.0, cutting_depth=3.0, stock_x=125.0, stock_y=75.0, stock_z=82.0, safe_z=10.0),
        ),
        operations=[
            CamOperation(id="op-br-drill", name="OP10 Drill Base Holes", op_type="drilling", strategy="peck_drill", tool=t_br, stepdown=3.0, feed_rate=550.0, plunge_rate=250.0, spindle_speed=6500, target_depth=12.0),
            CamOperation(id="op-br-contour", name="OP20 Profile Base Contour", op_type="contour", strategy="contour_offset", tool=t_br, stepdown=3.0, feed_rate=1200.0, plunge_rate=360.0, spindle_speed=8500, target_depth=12.0),
        ],
        created_at=now,
        updated_at=now,
    )
    samples.append(s5)

    # SAMPLE 06 — Circular Flange
    t_fl = ToolConfig(tool_number=1, name="T1 Ø10mm 3FL Endmill", tool_type="flat_endmill", diameter=10.0, flutes=3, flute_length=28.0, overall_length=65.0, stickout=38.0, cutting_material="carbide")
    s6 = Project(
        id="sample-06-flange",
        name="DN40 Hydraulic Bolt Flange",
        description="Ø140 mm circular flange with Ø42 mm bore, raised hub, and 6× Ø10.5 mm bolt holes on Ø106 mm BCD.",
        material="Brass 360",
        units="mm",
        quantity=8,
        status="cam_ready",
        part_template="circular_flange",
        is_sample=True,
        sample_code="GALLERY-FLANGE",
        dimensions=ProjectDimensions(diameter=140.0, bore_diameter=42.0, material_thickness=14.0, height_z=24.0, bolt_circle_diameter=106.0, bolt_count=6, hole_diameter=10.5, chamfer=1.5),
        machine_config=MachineConfig(
            machine_type="milling",
            controller="fanuc",
            machine_model="Haas VF-2 3-Axis VMC",
            material="Brass 360",
            tool=t_fl,
            machining=MachiningParams(spindle_speed=6400, feed_rate=1500.0, plunge_rate=420.0, cutting_depth=3.5, stock_x=145.0, stock_y=145.0, stock_z=26.0, safe_z=10.0),
        ),
        operations=[
            CamOperation(id="op-fl-drill", name="OP10 Drill 6× Bolt Pattern", op_type="drilling", strategy="peck_drill", tool=t_fl, stepdown=4.0, feed_rate=800.0, plunge_rate=350.0, spindle_speed=5200, target_depth=14.0),
            CamOperation(id="op-fl-cont", name="OP20 Outer OD Contour", op_type="contour", strategy="contour_offset", tool=t_fl, stepdown=3.5, feed_rate=1500.0, plunge_rate=420.0, spindle_speed=6400, target_depth=14.0),
        ],
        created_at=now,
        updated_at=now,
    )
    samples.append(s6)

    # SAMPLE 07 — Electronics Enclosure (CNC Router)
    t_enc = ToolConfig(tool_number=1, name="T1 Ø6mm 2FL Upcut Router Bit", tool_type="flat_endmill", diameter=6.0, flutes=2, flute_length=25.0, overall_length=55.0, stickout=34.0, cutting_material="carbide")
    s7 = Project(
        id="sample-07-enclosure",
        name="IP65 Controller Housing",
        description="Pocketed CNC billet enclosure (150 × 100 × 38 mm, 5 mm wall, 30 mm cavity pocket, 4× M3 lid holes).",
        material="Aluminium 6061-T6",
        units="mm",
        quantity=12,
        status="cam_ready",
        part_template="enclosure",
        is_sample=True,
        sample_code="GALLERY-ENCLOSURE",
        dimensions=ProjectDimensions(length_x=150.0, width_y=100.0, height_z=38.0, material_thickness=5.0, pocket_length=136.0, pocket_width=86.0, pocket_depth=30.0, radius=8.0, chamfer=0.8),
        machine_config=MachineConfig(
            machine_type="router",
            controller="grbl",
            machine_model="Avid CNC PRO4848 Gantry Router",
            travel_x=1220.0,
            travel_y=1220.0,
            travel_z=200.0,
            max_spindle_rpm=24000,
            max_feed_rate=15000.0,
            material="Aluminium 6061-T6",
            tool=t_enc,
            machining=MachiningParams(spindle_speed=16000, feed_rate=1800.0, plunge_rate=450.0, cutting_depth=2.5, stepover_pct=40.0, stock_x=156.0, stock_y=106.0, stock_z=40.0, safe_z=10.0),
        ),
        operations=[
            CamOperation(id="op-enc-pocket", name="OP10 Rough & Finish Cavity Pocket", op_type="pocketing", strategy="concentric_inward", tool=t_enc, stepdown=3.0, stepover_pct=40.0, feed_rate=1800.0, plunge_rate=420.0, spindle_speed=16000, target_depth=30.0),
            CamOperation(id="op-enc-prof", name="OP20 Outer Profile Cutout", op_type="profile", strategy="contour_offset", tool=t_enc, stepdown=3.0, feed_rate=1800.0, plunge_rate=420.0, spindle_speed=16000, target_depth=38.0),
        ],
        created_at=now,
        updated_at=now,
    )
    samples.append(s7)

    # SAMPLE 08 (7th gallery part) — Bearing Housing
    t_bh = ToolConfig(tool_number=1, name="T1 Ø10mm 4FL Carbide Endmill", tool_type="flat_endmill", diameter=10.0, flutes=4, flute_length=32.0, overall_length=75.0, stickout=45.0, cutting_material="coated_carbide")
    s8 = Project(
        id="sample-08-bearing-housing",
        name="Pillow Block Bearing Housing",
        description="Heavy-duty bearing housing (140 × 46 × 76 mm, Ø42 mm H7 bearing bore, 2× Ø11 mm base mounting holes).",
        material="Mild Steel 1018",
        units="mm",
        quantity=4,
        status="modeled",
        part_template="bearing_housing",
        is_sample=True,
        sample_code="GALLERY-HOUSING",
        dimensions=ProjectDimensions(
            length_x=140.0,
            width_y=46.0,
            height_z=76.0,
            material_thickness=16.0,
            bore_diameter=42.0,
            hole_positions=[
                HoleSpec(id="B1", x=18.0, y=23.0, diameter=11.0, through=True),
                HoleSpec(id="B2", x=122.0, y=23.0, diameter=11.0, through=True),
            ],
        ),
        machine_config=MachineConfig(
            machine_type="milling",
            controller="fanuc",
            machine_model="Haas VF-2 3-Axis VMC",
            material="Mild Steel 1018",
            tool=t_bh,
            machining=MachiningParams(spindle_speed=3800, feed_rate=620.0, plunge_rate=180.0, cutting_depth=2.0, stock_x=146.0, stock_y=52.0, stock_z=78.0, safe_z=12.0),
        ),
        operations=[
            CamOperation(id="op-bh-drill", name="OP10 Drill Base Mounting Holes", op_type="drilling", strategy="peck_drill", tool=t_bh, stepdown=3.0, feed_rate=420.0, plunge_rate=160.0, spindle_speed=3200, target_depth=16.0),
            CamOperation(id="op-bh-contour", name="OP20 Base Profile Cleanup", op_type="contour", strategy="contour_offset", tool=t_bh, stepdown=2.5, feed_rate=620.0, plunge_rate=180.0, spindle_speed=3800, target_depth=16.0),
        ],
        created_at=now,
        updated_at=now,
    )
    samples.append(s8)

    # Pre-generate real CAM toolpaths and postprocessed G-code for all samples!
    for proj in samples:
        tp = generate_project_toolpaths(proj)
        proj.toolpath_result = tp
        if tp.segments:
            gv = postprocess_toolpath(proj, tp, label="Initial Postprocessed Program")
            proj.gcode_versions.append(gv)

    return samples

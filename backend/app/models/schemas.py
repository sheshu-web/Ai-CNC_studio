"""Pydantic schemas for AI CNC Studio."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

MachineType = Literal["milling", "lathe", "router"]
ControllerType = Literal["grbl", "fanuc", "siemens", "linuxcnc"]
UnitsType = Literal["mm", "inch"]
ProjectStatus = Literal[
    "draft",
    "analyzed",
    "modeled",
    "cam_ready",
    "simulated",
    "validated",
    "archived",
]
PartTemplate = Literal[
    "mounting_plate",
    "spur_gear",
    "stepped_shaft",
    "mechanical_bracket",
    "circular_flange",
    "enclosure",
    "bearing_housing",
    "custom_parametric",
    "uploaded_cad",
]


class HoleSpec(BaseModel):
    id: str
    x: float
    y: float
    diameter: float
    depth: float | None = None
    through: bool = True
    callout: str | None = None


class StepSpec(BaseModel):
    id: str
    diameter: float
    length: float
    chamfer: float = 0.5


class ProjectDimensions(BaseModel):
    """Explicit engineering dimensions; missing fields remain None and are never invented."""

    length_x: float | None = None
    width_y: float | None = None
    height_z: float | None = None
    diameter: float | None = None
    bore_diameter: float | None = None
    hole_diameter: float | None = None
    hole_positions: list[HoleSpec] = Field(default_factory=list)
    material_thickness: float | None = None
    radius: float | None = None
    chamfer: float | None = None
    pocket_length: float | None = None
    pocket_width: float | None = None
    pocket_depth: float | None = None
    slot_width: float | None = None
    slot_length: float | None = None
    teeth_count: int | None = None
    module: float | None = None
    bolt_circle_diameter: float | None = None
    bolt_count: int | None = None
    steps: list[StepSpec] = Field(default_factory=list)
    notes: str | None = None


class ToolConfig(BaseModel):
    tool_number: int = 1
    name: str = "T1 Ø6mm 3-Flute Flat Endmill"
    tool_type: Literal[
        "flat_endmill",
        "ball_endmill",
        "drill",
        "chamfer_mill",
        "face_mill",
        "turning_od",
        "grooving",
        "threading",
        "engraving_vbit",
    ] = "flat_endmill"
    diameter: float = 6.0
    flutes: int = 3
    flute_length: float = 20.0
    overall_length: float = 50.0
    stickout: float = 30.0
    cutting_material: Literal["carbide", "hss", "coated_carbide", "ceramic"] = "carbide"
    offset_length: float = 0.0
    offset_diameter: float = 0.0


class MachiningParams(BaseModel):
    spindle_speed: int = 12000
    feed_rate: float = 1200.0
    plunge_rate: float = 400.0
    cutting_depth: float = 2.0
    stepover_pct: float = 45.0
    stock_x: float = 170.0
    stock_y: float = 110.0
    stock_z: float = 15.0
    stock_diameter: float | None = None
    finishing_allowance: float = 0.2
    safe_z: float = 10.0
    coolant: Literal["flood", "mist", "air", "off"] = "flood"


class MachineConfig(BaseModel):
    machine_type: MachineType = "milling"
    controller: ControllerType = "fanuc"
    machine_model: str = "Haas VF-2 3-Axis VMC"
    axes: str = "X, Y, Z"
    travel_x: float = 762.0
    travel_y: float = 406.0
    travel_z: float = 508.0
    max_spindle_rpm: int = 8100
    max_feed_rate: float = 16500.0
    wcs: Literal["G54", "G55", "G56", "G57", "G58", "G59"] = "G54"
    material: str = "Aluminium 6061-T6"
    tool: ToolConfig = Field(default_factory=ToolConfig)
    machining: MachiningParams = Field(default_factory=MachiningParams)


class CamOperation(BaseModel):
    id: str
    name: str
    op_type: str
    enabled: bool = True
    strategy: str = "contour_offset"
    tool: ToolConfig = Field(default_factory=ToolConfig)
    stepdown: float = 2.0
    stepover_pct: float = 45.0
    feed_rate: float = 1200.0
    plunge_rate: float = 400.0
    spindle_speed: int = 8000
    target_depth: float = 12.0
    allowance: float = 0.0
    geometry_ref: str = "auto"


class ToolpathSegment(BaseModel):
    op_id: str
    op_name: str
    move_type: Literal["rapid", "cut", "plunge", "retract"]
    start: list[float]
    end: list[float]
    feed: float
    spindle_rpm: int


class CollisionWarning(BaseModel):
    severity: Literal["error", "warning", "info"]
    code: str
    message: str
    op_id: str | None = None
    position: list[float] | None = None


class ToolpathResult(BaseModel):
    segments: list[ToolpathSegment] = Field(default_factory=list)
    warnings: list[CollisionWarning] = Field(default_factory=list)
    total_cut_distance_mm: float = 0.0
    total_rapid_distance_mm: float = 0.0
    estimated_cycle_time_sec: float = 0.0
    operation_stats: list[dict[str, Any]] = Field(default_factory=list)
    valid_for_export: bool = True


class ReferenceFile(BaseModel):
    id: str
    filename: str
    category: Literal["photo", "drawing_2d", "model_3d", "sketch", "document"]
    extension: str
    size_bytes: int
    mime_type: str
    stored_path: str
    uploaded_at: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class ExtractedDimensionItem(BaseModel):
    key: str
    label: str
    value: float | str
    unit: str
    confidence: float
    source: str
    confirmed: bool = False


class AIAnalysisResult(BaseModel):
    engine_mode: Literal["gemini_live", "geometric_inspector"]
    model_used: str
    analyzed_at: str
    summary: str
    detected_geometry: list[str] = Field(default_factory=list)
    extracted_dimensions: list[ExtractedDimensionItem] = Field(default_factory=list)
    missing_dimensions: list[str] = Field(default_factory=list)
    conflicting_dimensions: list[str] = Field(default_factory=list)
    manufacturing_recommendations: list[str] = Field(default_factory=list)
    feasibility_score: int = 0
    human_confirmed: bool = False


class GCodeVersion(BaseModel):
    id: str
    label: str
    controller: ControllerType
    created_at: str
    line_count: int
    code: str
    line_segment_map: dict[str, int] = Field(default_factory=dict)
    validated: bool = False
    warnings: list[str] = Field(default_factory=list)


class ActivityEntry(BaseModel):
    id: str
    timestamp: str
    category: Literal["project", "upload", "ai", "cad", "cam", "sim", "gcode", "export"]
    title: str
    detail: str


class Project(BaseModel):
    id: str
    name: str
    description: str = ""
    material: str = "Aluminium 6061-T6"
    units: UnitsType = "mm"
    quantity: int = 1
    status: ProjectStatus = "draft"
    part_template: PartTemplate = "custom_parametric"
    is_sample: bool = False
    sample_code: str | None = None
    dimensions: ProjectDimensions = Field(default_factory=ProjectDimensions)
    machine_config: MachineConfig = Field(default_factory=MachineConfig)
    operations: list[CamOperation] = Field(default_factory=list)
    toolpath_result: ToolpathResult | None = None
    gcode_versions: list[GCodeVersion] = Field(default_factory=list)
    references: list[ReferenceFile] = Field(default_factory=list)
    ai_analysis: AIAnalysisResult | None = None
    custom_annotations: list[dict[str, Any]] = Field(default_factory=list)
    activity_log: list[ActivityEntry] = Field(default_factory=list)
    machinist_signoff: dict[str, Any] = Field(
        default_factory=lambda: {
            "qualified_review": False,
            "machine_verified": False,
            "dry_run_acknowledged": False,
            "reviewer_name": "",
            "signed_at": None,
        }
    )
    created_at: str
    updated_at: str


class ProjectCreate(BaseModel):
    name: str
    description: str = ""
    material: str = "Aluminium 6061-T6"
    units: UnitsType = "mm"
    quantity: int = 1
    machine_type: MachineType = "milling"
    part_template: PartTemplate = "custom_parametric"
    dimensions: ProjectDimensions = Field(default_factory=ProjectDimensions)


class ProjectUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    material: str | None = None
    units: UnitsType | None = None
    quantity: int | None = None
    status: ProjectStatus | None = None
    part_template: PartTemplate | None = None
    dimensions: ProjectDimensions | None = None
    machine_config: MachineConfig | None = None
    operations: list[CamOperation] | None = None
    custom_annotations: list[dict[str, Any]] | None = None
    machinist_signoff: dict[str, Any] | None = None

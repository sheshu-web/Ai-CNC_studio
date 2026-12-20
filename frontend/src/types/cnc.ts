export type StudioStep = 1 | 2 | 3 | 4;

export type SectionId =
  | "dashboard"
  | "new-project"
  | "upload"
  | "ai-copilot"
  | "cad-studio"
  | "drawing-studio"
  | "machine-config"
  | "toolpath"
  | "simulation"
  | "gcode-editor"
  | "library"
  | "reports"
  | "settings";

export type MachineType = "milling" | "lathe" | "router";
export type ControllerType = "grbl" | "fanuc" | "siemens" | "linuxcnc";
export type UnitsType = "mm" | "inch";
export type ProjectStatus =
  | "draft"
  | "analyzed"
  | "modeled"
  | "cam_ready"
  | "simulated"
  | "validated"
  | "archived";

export type PartTemplate =
  | "mounting_plate"
  | "spur_gear"
  | "stepped_shaft"
  | "mechanical_bracket"
  | "circular_flange"
  | "enclosure"
  | "bearing_housing"
  | "custom_parametric"
  | "uploaded_cad";

export interface HoleSpec {
  id: string;
  x: number;
  y: number;
  diameter: number;
  depth?: number | null;
  through: boolean;
  callout?: string | null;
}

export interface StepSpec {
  id: string;
  diameter: number;
  length: number;
  chamfer: number;
}

export interface ProjectDimensions {
  length_x?: number | null;
  width_y?: number | null;
  height_z?: number | null;
  diameter?: number | null;
  bore_diameter?: number | null;
  hole_diameter?: number | null;
  hole_positions: HoleSpec[];
  material_thickness?: number | null;
  radius?: number | null;
  chamfer?: number | null;
  pocket_length?: number | null;
  pocket_width?: number | null;
  pocket_depth?: number | null;
  slot_width?: number | null;
  slot_length?: number | null;
  teeth_count?: number | null;
  module?: number | null;
  bolt_circle_diameter?: number | null;
  bolt_count?: number | null;
  steps: StepSpec[];
  notes?: string | null;
}

export interface ToolConfig {
  tool_number: number;
  name: string;
  tool_type:
    | "flat_endmill"
    | "ball_endmill"
    | "drill"
    | "chamfer_mill"
    | "face_mill"
    | "turning_od"
    | "grooving"
    | "threading"
    | "engraving_vbit";
  diameter: number;
  flutes: number;
  flute_length: number;
  overall_length: number;
  stickout: number;
  cutting_material: "carbide" | "hss" | "coated_carbide" | "ceramic";
  offset_length: number;
  offset_diameter: number;
}

export interface MachiningParams {
  spindle_speed: number;
  feed_rate: number;
  plunge_rate: number;
  cutting_depth: number;
  stepover_pct: number;
  stock_x: number;
  stock_y: number;
  stock_z: number;
  stock_diameter?: number | null;
  finishing_allowance: number;
  safe_z: number;
  coolant: "flood" | "mist" | "air" | "off";
}

export interface MachineConfig {
  machine_type: MachineType;
  controller: ControllerType;
  machine_model: string;
  axes: string;
  travel_x: number;
  travel_y: number;
  travel_z: number;
  max_spindle_rpm: number;
  max_feed_rate: number;
  wcs: "G54" | "G55" | "G56" | "G57" | "G58" | "G59";
  material: string;
  tool: ToolConfig;
  machining: MachiningParams;
}

export interface CamOperation {
  id: string;
  name: string;
  op_type: string;
  enabled: boolean;
  strategy: string;
  tool: ToolConfig;
  stepdown: number;
  stepover_pct: number;
  feed_rate: number;
  plunge_rate: number;
  spindle_speed: number;
  target_depth: number;
  allowance: number;
  geometry_ref: string;
}

export interface ToolpathSegment {
  op_id: string;
  op_name: string;
  move_type: "rapid" | "cut" | "plunge" | "retract";
  start: [number, number, number];
  end: [number, number, number];
  feed: number;
  spindle_rpm: number;
}

export interface CollisionWarning {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  op_id?: string | null;
  position?: [number, number, number] | null;
}

export interface ToolpathResult {
  segments: ToolpathSegment[];
  warnings: CollisionWarning[];
  total_cut_distance_mm: number;
  total_rapid_distance_mm: number;
  estimated_cycle_time_sec: number;
  operation_stats: Array<{
    op_id: string;
    name: string;
    op_type: string;
    segment_count: number;
    cut_distance_mm: number;
    rapid_distance_mm: number;
    estimated_time_sec: number;
  }>;
  valid_for_export: boolean;
}

export interface ReferenceFile {
  id: string;
  filename: string;
  category: "photo" | "drawing_2d" | "model_3d" | "sketch" | "document";
  extension: string;
  size_bytes: number;
  mime_type: string;
  stored_path: string;
  uploaded_at: string;
  metadata: Record<string, unknown>;
}

export interface ExtractedDimensionItem {
  key: string;
  label: string;
  value: number | string;
  unit: string;
  confidence: number;
  source: string;
  confirmed: boolean;
}

export interface AIAnalysisResult {
  engine_mode: "gemini_live" | "geometric_inspector";
  model_used: string;
  analyzed_at: string;
  summary: string;
  detected_geometry: string[];
  extracted_dimensions: ExtractedDimensionItem[];
  missing_dimensions: string[];
  conflicting_dimensions: string[];
  manufacturing_recommendations: string[];
  feasibility_score: number;
  human_confirmed: boolean;
}

export interface GCodeVersion {
  id: string;
  label: string;
  controller: ControllerType;
  created_at: string;
  line_count: number;
  code: string;
  line_segment_map: Record<string, number>;
  validated: boolean;
  warnings: string[];
}

export interface ActivityEntry {
  id: string;
  timestamp: string;
  category: string;
  title: string;
  detail: string;
}

export interface MachinistSignoff {
  qualified_review: boolean;
  machine_verified: boolean;
  dry_run_acknowledged: boolean;
  reviewer_name: string;
  signed_at?: string | null;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  material: string;
  units: UnitsType;
  quantity: number;
  status: ProjectStatus;
  part_template: PartTemplate;
  is_sample: boolean;
  sample_code?: string | null;
  dimensions: ProjectDimensions;
  machine_config: MachineConfig;
  operations: CamOperation[];
  toolpath_result?: ToolpathResult | null;
  gcode_versions: GCodeVersion[];
  references: ReferenceFile[];
  ai_analysis?: AIAnalysisResult | null;
  custom_annotations: Array<Record<string, unknown>>;
  activity_log: ActivityEntry[];
  machinist_signoff: MachinistSignoff;
  created_at: string;
  updated_at: string;
}

export interface CadMeshPayload {
  status: "valid" | "incomplete_dimensions" | "engine_unavailable" | "error";
  message?: string;
  vertices?: number[];
  normals?: number[];
  indices?: number[];
  edges?: number[];
  bounding_box?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  volume_cm3?: number;
  surface_area_cm2?: number;
  mass_grams?: number;
  triangle_count?: number;
  is_watertight?: boolean;
  material?: string;
  material_color?: string;
  kernel?: string;
  feature_tree: Array<{
    id: string;
    name: string;
    type: string;
    dimensions?: string;
    bounds?: number[];
    center?: number[];
    diameter?: number;
  }>;
}

export interface EngineeringDrawingData {
  bounds: { lx: number; wy: number; hz: number };
  units: UnitsType;
  projection: string;
  top_lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  front_lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  side_lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  center_lines: Array<{ view: string; x1: number; y1: number; x2: number; y2: number }>;
  hidden_lines: Array<{ view: string; x1: number; y1: number; x2: number; y2: number }>;
  circles: Array<{
    view: string;
    cx: number;
    cy: number;
    r: number;
    kind: string;
    start_angle?: number;
    end_angle?: number;
  }>;
  holes: Array<{ id: string; x: number; y: number; diameter: number; through: boolean; depth?: number | null }>;
  dimensions: Array<{
    view: string;
    kind: string;
    label: string;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    offset?: number;
    cx?: number;
    cy?: number;
    r?: number;
  }>;
  section_cut: { label: string; y: number };
  title_block: {
    part_name: string;
    material: string;
    units: string;
    scale: string;
    chamfer_note: string;
    tolerance: string;
  };
}

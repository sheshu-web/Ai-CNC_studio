import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Ruler,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../../api/client";
import type {
  CadMeshPayload,
  HoleSpec,
  PartTemplate,
  Project,
  ProjectDimensions,
  StepSpec,
} from "../../types/cnc";
import {
  type DisplayMode,
  type FinishPreset,
  type MeasurementRecord,
  type SectionAxis,
  type ToolMode,
  Viewport3D,
} from "../viewport/Viewport3D";

interface Step2Props {
  project: Project;
  cadData: CadMeshPayload | null;
  cadLoading: boolean;
  onProjectUpdated: (p: Project) => void;
  onOpenDrawingModal: () => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const Step2Design: React.FC<Step2Props> = ({
  project,
  cadData,
  cadLoading,
  onProjectUpdated,
  onOpenDrawingModal,
  notify,
}) => {
  const isLathe = project.machine_config.machine_type === "lathe";

  const [template, setTemplate] = useState<PartTemplate>(project.part_template);
  const [dim, setDim] = useState<ProjectDimensions>(project.dimensions);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiConfirming, setAiConfirming] = useState(false);
  const [selectedAiKeys, setSelectedAiKeys] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Advanced 3D Inspection State
  const [displayMode, setDisplayMode] = useState<DisplayMode>("solid_edges");
  const [finishPreset, setFinishPreset] = useState<FinishPreset>("auto");
  const [toolMode, setToolMode] = useState<ToolMode>("inspect");
  const [sectionEnabled, setSectionEnabled] = useState(false);
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>("z");
  const [sectionFlip, setSectionFlip] = useState(false);
  const [sectionRatio, setSectionRatio] = useState(0.55);
  const [showEdges, setShowEdges] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(false);
  const [showBbox, setShowBbox] = useState(false);
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);

  useEffect(() => {
    setTemplate(project.part_template);
    setDim(project.dimensions);
    setSelectedFeatureId(null);
    setMeasurements([]);
    setSelectedAiKeys((project.ai_analysis?.extracted_dimensions ?? []).map((d) => d.key));
  }, [project.id, project.part_template, project.dimensions]);

  const numOrNull = (val: string): number | null => {
    const t = val.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const applyDesign = async () => {
    setSaving(true);
    try {
      const nextDim: ProjectDimensions = { ...dim };
      if (template === "stepped_shaft") {
        const totalL = (nextDim.steps || []).reduce((acc, s) => acc + (s.length || 0), 0);
        const maxD = Math.max(...(nextDim.steps || []).map((s) => s.diameter || 0), 0);
        if (totalL > 0) nextDim.length_x = totalL;
        if (maxD > 0) nextDim.diameter = maxD;
      }
      const updated = await api.updateProject(project.id, {
        part_template: template,
        dimensions: nextDim,
      });
      onProjectUpdated(updated);
      notify("3D Model Updated", "Your design dimensions have been saved.", "success");
    } catch (err: any) {
      notify("Update Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      let updated = project;
      let uploaded3D = false;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const ext = f.name.toLowerCase().split(".").pop() || "";
        const cat = ["step", "stp", "stl", "obj"].includes(ext)
          ? "model_3d"
          : ["png", "jpg", "jpeg", "webp"].includes(ext)
            ? "photo"
            : "drawing_2d";
        if (cat === "model_3d") uploaded3D = true;
        updated = await api.uploadReference(project.id, f, cat);
      }
      if (uploaded3D) {
        updated = await api.updateProject(updated.id, { part_template: "uploaded_cad" });
      }
      onProjectUpdated(updated);
      notify("File Uploaded", `${files.length} file(s) attached to this part.`, "success");
    } catch (err: any) {
      notify("Upload Error", err.message, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleRunAI = async () => {
    setAiRunning(true);
    try {
      const updated = await api.aiAnalyze(project.id, "");
      onProjectUpdated(updated);
      setSelectedAiKeys((updated.ai_analysis?.extracted_dimensions ?? []).map((d) => d.key));
      notify("AI Inspection Finished", "Review the detected dimensions below.", "success");
    } catch (err: any) {
      notify("AI Analysis Failed", err.message, "error");
    } finally {
      setAiRunning(false);
    }
  };

  const handleApplyAI = async () => {
    setAiConfirming(true);
    try {
      const updated = await api.aiConfirm(project.id, selectedAiKeys, true);
      onProjectUpdated(updated);
      notify("Dimensions Applied", "AI-detected dimensions applied to your 3D part.", "success");
    } catch (err: any) {
      notify("Could Not Apply", err.message, "error");
    } finally {
      setAiConfirming(false);
    }
  };

  const steps: StepSpec[] = dim.steps ?? [];
  const updateStep = (idx: number, patch: Partial<StepSpec>) => {
    setDim((prev) => ({
      ...prev,
      steps: (prev.steps ?? []).map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };
  const addShaftSection = () => {
    const prevD = steps[steps.length - 1]?.diameter ?? 32;
    setDim((prev) => ({
      ...prev,
      steps: [
        ...(prev.steps ?? []),
        { id: `S${(prev.steps?.length ?? 0) + 1}`, diameter: prevD, length: 25, chamfer: 1.0 },
      ],
    }));
  };
  const removeShaftSection = (idx: number) => {
    setDim((prev) => ({
      ...prev,
      steps: (prev.steps ?? []).filter((_, i) => i !== idx),
    }));
  };

  const holes: HoleSpec[] = dim.hole_positions ?? [];
  const addHole = () => {
    setDim((prev) => ({
      ...prev,
      hole_positions: [
        ...(prev.hole_positions ?? []),
        { id: `H${(prev.hole_positions?.length ?? 0) + 1}`, x: 20, y: 20, diameter: prev.hole_diameter ?? 10, through: true },
      ],
    }));
  };

  const templateOptions: Array<{ value: PartTemplate; label: string }> = isLathe
    ? [
        { value: "stepped_shaft", label: "Stepped Shaft (Multiple Diameters)" },
        { value: "custom_parametric", label: "Simple Cylinder / Bushing" },
        { value: "uploaded_cad", label: "Uploaded 3D CAD File (STEP/STL)" },
      ]
    : [
        { value: "mounting_plate", label: "Mounting Plate" },
        { value: "circular_flange", label: "Circular Flange" },
        { value: "spur_gear", label: "Spur Gear" },
        { value: "mechanical_bracket", label: "L-Bracket" },
        { value: "enclosure", label: "Hollow Box / Enclosure" },
        { value: "bearing_housing", label: "Bearing Housing" },
        { value: "custom_parametric", label: "Custom Block / Cylinder" },
        { value: "uploaded_cad", label: "Uploaded 3D CAD File (STEP/STL)" },
      ];

  const analysis = project.ai_analysis;
  const totalShaftLength = steps.reduce((acc, s) => acc + (s.length || 0), 0);

  return (
    <div className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-4 sm:p-6 flex flex-col lg:flex-row gap-5 lg:overflow-hidden">
      {/* Left: Simple Design Controls */}
      <div className="w-full lg:w-[440px] xl:w-[470px] shrink-0 studio-card p-5 flex flex-col gap-5 lg:overflow-y-auto">
        <div>
          <h1 className="text-lg font-bold">Step 2: Design Your Part</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Enter your part dimensions or upload a drawing / 3D file.
          </p>
        </div>

        {/* Shape Selector */}
        <div>
          <label className="block text-sm font-medium mb-1.5">Part Shape</label>
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value as PartTemplate)}
            className="w-full studio-input px-3.5 py-2.5 text-sm"
          >
            {templateOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {/* Template-Specific Essential Dimensions */}
        {template === "stepped_shaft" && (
          <div className="studio-subcard p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">Shaft Sections ({project.units})</div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Total Length: <span className="font-mono-tech text-[#26C6DA]">{totalShaftLength.toFixed(1)} {project.units}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={addShaftSection}
                className="studio-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5 text-[#26C6DA]" />
                <span>Add Section</span>
              </button>
            </div>

            {steps.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No sections yet. Click "Add Section" to define shaft diameters and lengths.
              </p>
            ) : (
              <div className="space-y-2.5">
                {steps.map((st, idx) => (
                  <div
                    key={st.id + idx}
                    className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#26C6DA]">
                        Section {idx + 1} {idx === 0 ? "(Right / Free End)" : idx === steps.length - 1 ? "(Chuck Side)" : ""}
                      </span>
                      {steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeShaftSection(idx)}
                          className="text-[var(--text-secondary)] hover:text-red-400 p-1"
                          title="Remove section"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)] mb-0.5">Diameter</label>
                        <input
                          type="number"
                          min={1}
                          step="0.5"
                          value={st.diameter}
                          onChange={(e) => updateStep(idx, { diameter: Number(e.target.value) || 1 })}
                          className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)] mb-0.5">Length</label>
                        <input
                          type="number"
                          min={1}
                          step="0.5"
                          value={st.length}
                          onChange={(e) => updateStep(idx, { length: Number(e.target.value) || 1 })}
                          className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)] mb-0.5">Chamfer</label>
                        <input
                          type="number"
                          min={0}
                          step="0.2"
                          value={st.chamfer}
                          onChange={(e) => updateStep(idx, { chamfer: Number(e.target.value) || 0 })}
                          className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {(template === "circular_flange" || template === "spur_gear" || (template === "custom_parametric" && isLathe)) && (
          <div className="studio-subcard p-4 space-y-3">
            <div className="text-sm font-semibold">Round Part Dimensions ({project.units})</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Outer Diameter</label>
                <input
                  type="number"
                  step="0.5"
                  value={dim.diameter ?? ""}
                  onChange={(e) => setDim({ ...dim, diameter: numOrNull(e.target.value) })}
                  className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  {isLathe ? "Total Length" : "Thickness / Height"}
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={dim.material_thickness ?? dim.height_z ?? ""}
                  onChange={(e) => {
                    const v = numOrNull(e.target.value);
                    setDim({ ...dim, material_thickness: v, height_z: v });
                  }}
                  className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Center Hole Diameter</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={dim.bore_diameter ?? ""}
                  onChange={(e) => setDim({ ...dim, bore_diameter: numOrNull(e.target.value) })}
                  className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                />
              </div>
              {template === "spur_gear" ? (
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Number of Teeth</label>
                  <input
                    type="number"
                    min={6}
                    value={dim.teeth_count ?? 20}
                    onChange={(e) => setDim({ ...dim, teeth_count: Number(e.target.value) || 20 })}
                    className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
              ) : template === "circular_flange" ? (
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Bolt Holes Count</label>
                  <input
                    type="number"
                    min={0}
                    value={dim.bolt_count ?? 6}
                    onChange={(e) => setDim({ ...dim, bolt_count: Number(e.target.value) || 0 })}
                    className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Edge Chamfer</label>
                  <input
                    type="number"
                    step="0.2"
                    placeholder="Optional"
                    value={dim.chamfer ?? ""}
                    onChange={(e) => setDim({ ...dim, chamfer: numOrNull(e.target.value) })}
                    className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {(template === "mounting_plate" ||
          template === "mechanical_bracket" ||
          template === "enclosure" ||
          template === "bearing_housing" ||
          (template === "custom_parametric" && !isLathe)) && (
          <div className="studio-subcard p-4 space-y-3">
            <div className="text-sm font-semibold">Part Dimensions ({project.units})</div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Length</label>
                <input
                  type="number"
                  step="0.5"
                  value={dim.length_x ?? ""}
                  onChange={(e) => setDim({ ...dim, length_x: numOrNull(e.target.value) })}
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Width</label>
                <input
                  type="number"
                  step="0.5"
                  value={dim.width_y ?? ""}
                  onChange={(e) => setDim({ ...dim, width_y: numOrNull(e.target.value) })}
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Height / Thick</label>
                <input
                  type="number"
                  step="0.5"
                  value={dim.material_thickness ?? dim.height_z ?? ""}
                  onChange={(e) => {
                    const v = numOrNull(e.target.value);
                    setDim({ ...dim, material_thickness: v, height_z: v });
                  }}
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Corner Radius</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={dim.radius ?? ""}
                  onChange={(e) => setDim({ ...dim, radius: numOrNull(e.target.value) })}
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Edge Chamfer</label>
                <input
                  type="number"
                  step="0.2"
                  placeholder="Optional"
                  value={dim.chamfer ?? ""}
                  onChange={(e) => setDim({ ...dim, chamfer: numOrNull(e.target.value) })}
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
            </div>

            {/* Holes list */}
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Drilled Holes ({holes.length})
                </span>
                <button
                  type="button"
                  onClick={addHole}
                  className="text-xs text-[#26C6DA] hover:underline flex items-center gap-1 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Hole
                </button>
              </div>
              {holes.map((h, idx) => (
                <div key={h.id + idx} className="grid grid-cols-4 gap-1.5 items-center">
                  <input
                    type="number"
                    value={h.x}
                    onChange={(e) =>
                      setDim((d) => ({
                        ...d,
                        hole_positions: d.hole_positions.map((x, i) =>
                          i === idx ? { ...x, x: Number(e.target.value) } : x,
                        ),
                      }))
                    }
                    placeholder="X"
                    className="studio-input px-2 py-1 text-xs font-mono-tech"
                    title="X Position"
                  />
                  <input
                    type="number"
                    value={h.y}
                    onChange={(e) =>
                      setDim((d) => ({
                        ...d,
                        hole_positions: d.hole_positions.map((x, i) =>
                          i === idx ? { ...x, y: Number(e.target.value) } : x,
                        ),
                      }))
                    }
                    placeholder="Y"
                    className="studio-input px-2 py-1 text-xs font-mono-tech"
                    title="Y Position"
                  />
                  <input
                    type="number"
                    value={h.diameter}
                    onChange={(e) =>
                      setDim((d) => ({
                        ...d,
                        hole_positions: d.hole_positions.map((x, i) =>
                          i === idx ? { ...x, diameter: Number(e.target.value) } : x,
                        ),
                      }))
                    }
                    placeholder="Ø"
                    className="studio-input px-2 py-1 text-xs font-mono-tech"
                    title="Hole Diameter"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDim((d) => ({
                        ...d,
                        hole_positions: d.hole_positions.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-[var(--text-secondary)] hover:text-red-400 justify-self-center p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Primary Update 3D Model Button */}
        {template !== "uploaded_cad" && (
          <button
            type="button"
            onClick={applyDesign}
            disabled={saving}
            className="w-full studio-btn-primary py-3 px-4 text-sm flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${saving ? "animate-spin" : ""}`} />
            <span>{saving ? "Updating 3D Model..." : "Update 3D Model"}</span>
          </button>
        )}

        {/* Simple Upload + AI Helper */}
        <div className="studio-subcard p-4 space-y-3">
          <div className="text-sm font-semibold">Upload Drawing or 3D File (Optional)</div>
          <label className="block border border-dashed border-[var(--border-strong)] hover:border-[#26C6DA] rounded-xl p-4 text-center cursor-pointer transition-colors">
            <input
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.pdf,.dxf,.step,.stp,.stl,.obj"
              onChange={(e) => handleFileUpload(e.target.files)}
              className="hidden"
            />
            <Upload className="w-5 h-5 text-[#26C6DA] mx-auto mb-1" />
            <div className="text-xs font-medium">
              {uploading ? "Uploading..." : "Click to upload a sketch, PDF, DXF, STEP, or STL"}
            </div>
          </label>

          {project.references.length > 0 && (
            <div className="space-y-1.5">
              {project.references.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] text-xs"
                >
                  <span className="truncate">{r.filename}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = await api.deleteReference(project.id, r.id);
                      onProjectUpdated(updated);
                    }}
                    className="text-[var(--text-secondary)] hover:text-red-400"
                    title="Remove file"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleRunAI}
            disabled={aiRunning}
            className="w-full studio-btn-secondary py-2.5 px-3 text-sm flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-[#26C6DA]" />
            <span>{aiRunning ? "Checking Part with AI..." : "Check Part & Read Dimensions with AI"}</span>
          </button>

          {analysis && (
            <div className="p-3 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#26C6DA]">AI Inspection Result</span>
                <span className="font-mono-tech">Score: {analysis.feasibility_score}/100</span>
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">{analysis.summary}</p>
              {analysis.extracted_dimensions.length > 0 && (
                <div className="space-y-1 pt-1">
                  {analysis.extracted_dimensions.map((item, idx) => (
                    <label key={`${item.key}-${idx}`} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={selectedAiKeys.includes(item.key) || item.confirmed}
                          onChange={(e) =>
                            setSelectedAiKeys((prev) =>
                              e.target.checked ? [...prev, item.key] : prev.filter((k) => k !== item.key),
                            )
                          }
                        />
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono-tech text-[#26C6DA]">
                        {item.value} {item.unit}
                      </span>
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={handleApplyAI}
                    disabled={aiConfirming}
                    className="mt-2 w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#091017] text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{aiConfirming ? "Applying..." : "Apply Detected Dimensions"}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Optional Collapsible Advanced Settings */}
        <div className="border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-main)]"
          >
            <span>Advanced Settings</span>
            {showAdvanced ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-4 text-xs">
              {/* 2D Blueprint & CAD Exports */}
              <div className="studio-subcard p-3 space-y-2.5">
                <div className="font-semibold text-[#26C6DA]">2D Blueprint & File Exports</div>
                <button
                  type="button"
                  onClick={onOpenDrawingModal}
                  className="w-full studio-btn-secondary py-2 px-3 text-xs flex items-center justify-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5 text-[#26C6DA]" />
                  <span>Open 2D Technical Drawing</span>
                </button>
                <div className="grid grid-cols-3 gap-2">
                  {(["step", "stl", "dxf"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() =>
                        api
                          .downloadExport(project.id, fmt, `${project.id}.${fmt}`)
                          .catch((e) => notify("Export Failed", e.message, "error"))
                      }
                      className="studio-btn-secondary py-1.5 px-2 text-xs uppercase flex items-center justify-center gap-1"
                    >
                      <Download className="w-3 h-3" /> {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3D Display & Material Finish */}
              <div className="studio-subcard p-3 space-y-2.5">
                <div className="font-semibold text-[#26C6DA]">3D View Appearance</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "solid_edges", label: "Edges" },
                      { id: "solid", label: "Solid" },
                      { id: "wireframe", label: "Wire" },
                      { id: "xray", label: "X-Ray" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDisplayMode(m.id)}
                      className={`py-1.5 rounded border text-[11px] ${
                        displayMode === m.id
                          ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA] font-semibold"
                          : "bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <select
                  value={finishPreset}
                  onChange={(e) => setFinishPreset(e.target.value as FinishPreset)}
                  className="w-full studio-input px-2.5 py-1.5 text-xs"
                >
                  <option value="auto">Appearance: Match Material</option>
                  <option value="aluminium">Aluminium Look</option>
                  <option value="steel">Steel Look</option>
                  <option value="brass">Brass Look</option>
                  <option value="copper">Copper Look</option>
                  <option value="anodized">Dark Anodized</option>
                </select>
                <div className="flex flex-wrap gap-3 pt-1">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={showEdges} onChange={(e) => setShowEdges(e.target.checked)} />
                    <span>Edges</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
                    <span>Grid</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={showAxes} onChange={(e) => setShowAxes(e.target.checked)} />
                    <span>Axes</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={showBbox} onChange={(e) => setShowBbox(e.target.checked)} />
                    <span>Box</span>
                  </label>
                </div>
              </div>

              {/* 3D Measurement & Section Tools */}
              <div className="studio-subcard p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#26C6DA] flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5" /> Measure & Section Cut
                  </span>
                  {measurements.length > 0 && (
                    <button type="button" onClick={() => setMeasurements([])} className="text-red-400 hover:underline">
                      Clear ({measurements.length})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "inspect", label: "Select" },
                      { id: "distance", label: "Distance" },
                      { id: "angle", label: "Angle" },
                      { id: "probe", label: "Probe" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setToolMode(t.id)}
                      className={`py-1.5 rounded border text-[11px] ${
                        toolMode === t.id
                          ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA] font-semibold"
                          : "bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {measurements.length > 0 && (
                  <div className="space-y-1 max-h-24 overflow-y-auto">
                    {measurements.map((m) => (
                      <div key={m.id} className="flex justify-between px-2 py-1 rounded bg-[var(--bg-main)] font-mono-tech">
                        <span className="text-[#26C6DA]">{m.label}</span>
                        <span className="text-[var(--text-secondary)] truncate ml-2">{m.detail}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Cross-Section Slicer</span>
                    <input
                      type="checkbox"
                      checked={sectionEnabled}
                      onChange={(e) => setSectionEnabled(e.target.checked)}
                    />
                  </label>
                  {sectionEnabled && (
                    <div className="flex items-center gap-2">
                      {(["x", "y", "z"] as SectionAxis[]).map((ax) => (
                        <button
                          key={ax}
                          type="button"
                          onClick={() => setSectionAxis(ax)}
                          className={`px-2 py-1 rounded border uppercase ${
                            sectionAxis === ax
                              ? "bg-[#26C6DA] text-[#091017] border-[#26C6DA] font-bold"
                              : "border-[var(--border-subtle)]"
                          }`}
                        >
                          {ax}
                        </button>
                      ))}
                      <input
                        type="range"
                        min={0.05}
                        max={0.95}
                        step={0.01}
                        value={sectionRatio}
                        onChange={(e) => setSectionRatio(Number(e.target.value))}
                        className="flex-1 accent-[#26C6DA]"
                      />
                      <button
                        type="button"
                        onClick={() => setSectionFlip((f) => !f)}
                        className="px-2 py-1 rounded border border-[var(--border-subtle)]"
                      >
                        Flip
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Large 3D Part Preview */}
      <div className="flex-1 min-w-0 min-h-[380px] flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <div className="text-sm font-semibold">
            3D Part Preview — <span className="text-[#26C6DA]">{project.name}</span>
          </div>
          {cadData?.status === "valid" && (
            <div className="text-xs text-[var(--text-secondary)] hidden sm:block font-mono-tech">
              Volume: {cadData.volume_cm3} cm³ · Weight: {cadData.mass_grams} g
            </div>
          )}
        </div>
        <div className="flex-1 min-h-0">
          <Viewport3D
            project={project}
            cadData={cadData}
            cadLoading={cadLoading}
            mode="cad"
            emptyMessage={cadData && cadData.status !== "valid" ? cadData.message : undefined}
            advanced={{
              displayMode,
              finishPreset,
              toolMode,
              sectionEnabled,
              sectionAxis,
              sectionFlip,
              sectionRatio,
              showEdges,
              showGrid,
              showAxes,
              showBbox,
              selectedFeatureId,
              onSelectFeature: setSelectedFeatureId,
              measurements,
              onAddMeasurement: (m) => setMeasurements((prev) => [...prev, m]),
            }}
          />
        </div>
      </div>
    </div>
  );
};

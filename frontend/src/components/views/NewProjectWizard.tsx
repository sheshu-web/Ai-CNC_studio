import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileCode2,
  Layers,
  Plus,
  Ruler,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../../api/client";
import type { HoleSpec, MachineType, PartTemplate, Project, ProjectDimensions, SectionId, UnitsType } from "../../types/cnc";
import { MachineTechnicalIllustration } from "../common/MachineIllustrations";

interface NewProjectWizardProps {
  materials: Record<string, any>;
  machines: Record<string, any[]>;
  onCreated: (project: Project, nextSection: SectionId) => void;
  onCancel: () => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

interface PendingUpload {
  id: string;
  file: File;
  category: "photo" | "drawing_2d" | "model_3d" | "sketch";
  previewUrl?: string;
}

export const NewProjectWizard: React.FC<NewProjectWizardProps> = ({
  materials,
  machines,
  onCreated,
  onCancel,
  notify,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [material, setMaterial] = useState("Aluminium 6061-T6");
  const [units, setUnits] = useState<UnitsType>("mm");
  const [quantity, setQuantity] = useState(1);

  const [machineType, setMachineType] = useState<MachineType>("milling");
  const [partTemplate, setPartTemplate] = useState<PartTemplate>("custom_parametric");
  const [pendingFiles, setPendingFiles] = useState<PendingUpload[]>([]);

  const [dim, setDim] = useState<{
    length_x: string;
    width_y: string;
    height_z: string;
    diameter: string;
    hole_diameter: string;
    material_thickness: string;
    radius: string;
    chamfer: string;
    holes: HoleSpec[];
  }>({
    length_x: "",
    width_y: "",
    height_z: "",
    diameter: "",
    hole_diameter: "",
    material_thickness: "",
    radius: "",
    chamfer: "",
    holes: [],
  });

  const numOrNull = (s: string): number | null => {
    const trimmed = s.trim();
    if (!trimmed) return null;
    const v = Number(trimmed);
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const items: PendingUpload[] = [];
    Array.from(files).forEach((file) => {
      const ext = file.name.toLowerCase().split(".").pop() || "";
      let category: PendingUpload["category"] = "drawing_2d";
      if (["step", "stp", "stl", "obj"].includes(ext)) category = "model_3d";
      else if (["png", "jpg", "jpeg", "webp"].includes(ext)) category = "photo";
      const previewUrl = ["png", "jpg", "jpeg", "webp"].includes(ext) ? URL.createObjectURL(file) : undefined;
      items.push({ id: `${Date.now()}-${Math.random()}`, file, category, previewUrl });
    });
    setPendingFiles((prev) => [...prev, ...items]);
  };

  const addHoleRow = () => {
    const hd = numOrNull(dim.hole_diameter) ?? 8.0;
    setDim((d) => ({
      ...d,
      holes: [...d.holes, { id: `H${d.holes.length + 1}`, x: 20, y: 20, diameter: hd, through: true }],
    }));
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      notify("Project Name Required", "Please enter a valid engineering project name.", "warning");
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const dimensions: ProjectDimensions = {
        length_x: numOrNull(dim.length_x),
        width_y: numOrNull(dim.width_y),
        height_z: numOrNull(dim.height_z),
        diameter: numOrNull(dim.diameter),
        hole_diameter: numOrNull(dim.hole_diameter),
        material_thickness: numOrNull(dim.material_thickness) ?? numOrNull(dim.height_z),
        radius: numOrNull(dim.radius),
        chamfer: numOrNull(dim.chamfer),
        hole_positions: dim.holes,
        steps: [],
      };

      const has3dRef = pendingFiles.some((f) => f.category === "model_3d");
      const finalTemplate: PartTemplate = has3dRef && partTemplate === "custom_parametric" ? "uploaded_cad" : partTemplate;

      let created = await api.createProject({
        name: name.trim(),
        description: description.trim(),
        material,
        units,
        quantity: Math.max(1, quantity),
        machine_type: machineType,
        part_template: finalTemplate,
        dimensions,
      });

      for (let i = 0; i < pendingFiles.length; i++) {
        const pf = pendingFiles[i];
        created = await api.uploadReference(created.id, pf.file, pf.category, (pct) => {
          setUploadPct(Math.round(((i + pct / 100) / pendingFiles.length) * 100));
        });
      }

      notify("Project Created", `${created.name} initialized successfully.`, "success");
      onCreated(created, pendingFiles.length > 0 ? "ai-copilot" : "cad-studio");
    } catch (err: any) {
      notify("Create Project Failed", err.message || "Unable to create project", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const lxVal = numOrNull(dim.length_x);
  const wyVal = numOrNull(dim.width_y);
  const hzVal = numOrNull(dim.material_thickness) ?? numOrNull(dim.height_z);
  const diamVal = numOrNull(dim.diameter);

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="cad-section-label text-[#26C6DA]">PROJECT INITIALIZATION WIZARD</div>
          <h1 className="text-xl font-semibold text-[#EDF3FA] mt-0.5">New CNC Engineering Project</h1>
          <p className="text-xs text-[#929EAD]">
            Configure stock material, CNC machine kinematics, engineering references, and verified dimensions.
          </p>
        </div>
        <button
          onClick={onCancel}
          className="px-3 py-1.5 rounded bg-[#151C26] border border-[#2A3544] text-xs text-[#929EAD] hover:text-white self-start"
        >
          Cancel Wizard
        </button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {[
          { n: 1, code: "01", label: "Project Information" },
          { n: 2, code: "02", label: "Select CNC Machine" },
          { n: 3, code: "03", label: "Engineering References" },
          { n: 4, code: "04", label: "Dimension Configuration" },
        ].map((s) => (
          <button
            key={s.n}
            onClick={() => setStep(s.n as 1 | 2 | 3 | 4)}
            className={`p-3 rounded border text-left text-xs font-medium flex items-center justify-between transition-all ${
              step === s.n
                ? "bg-[#1B2430] border-[#26C6DA] text-[#EDF3FA]"
                : step > s.n
                  ? "bg-[#151C26] border-emerald-500/40 text-emerald-400"
                  : "bg-[#151C26] border-[#242E3D] text-[#929EAD]"
            }`}
          >
            <span className="flex items-center gap-2">
              <span
                className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] ${
                  step === s.n
                    ? "bg-[#26C6DA] text-[#0B0E13] font-bold"
                    : step > s.n
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-[#10151D] text-[#7D8C9E]"
                }`}
              >
                {s.code}
              </span>
              <span>{s.label}</span>
            </span>
            {step > s.n && <Check className="w-3.5 h-3.5" />}
          </button>
        ))}
      </div>

      {/* Step Panel */}
      <div className="cad-panel rounded p-5 sm:p-6">
        {step === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label className="block cad-section-label mb-1.5">Project Name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Servo Actuator Mounting Bracket Rev-B"
                className="w-full cad-input px-3 py-2.5 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block cad-section-label mb-1.5">Engineering Description & Finish Notes</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Specify surface finish requirements, critical bore tolerances, or workholding notes..."
                className="w-full cad-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block cad-section-label mb-1.5">Stock Material</label>
              <select
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className="w-full cad-input px-3 py-2.5 text-sm"
              >
                {Object.keys(materials).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block cad-section-label mb-1.5">Units</label>
                <div className="grid grid-cols-2 gap-2">
                  {(["mm", "inch"] as UnitsType[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnits(u)}
                      className={`py-2.5 rounded border text-xs font-mono-tech uppercase transition-colors ${
                        units === u
                          ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA] font-semibold"
                          : "bg-[#0B0E13] border-[#2A3544] text-[#929EAD]"
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block cad-section-label mb-1.5">Batch Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full cad-input px-3 py-2.5 text-sm font-mono-tech"
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    type: "milling",
                    title: "CNC MILLING",
                    sub: "3-Axis Vertical Machining Center",
                    ops: ["Facing", "Pocketing", "Contour", "Drilling", "Slotting", "Finishing"],
                  },
                  {
                    type: "lathe",
                    title: "CNC LATHE",
                    sub: "2-Axis XZ Turning Center",
                    ops: ["Facing", "OD Turning", "Grooving", "Drilling", "Threading"],
                  },
                  {
                    type: "router",
                    title: "CNC ROUTER",
                    sub: "High-RPM 3-Axis Gantry Router",
                    ops: ["Profile Cutting", "Pocketing", "Drilling", "Engraving"],
                  },
                ] as const
              ).map((m) => {
                const active = machineType === m.type;
                const preset = machines[m.type]?.[0];
                return (
                  <button
                    key={m.type}
                    type="button"
                    onClick={() => setMachineType(m.type)}
                    className={`p-4 rounded border text-left flex flex-col justify-between transition-all ${
                      active
                        ? "bg-[#1B2430] border-[#26C6DA] shadow-lg"
                        : "bg-[#10151D] border-[#242E3D] hover:border-[#3A4A60]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-xs font-mono-tech font-semibold ${active ? "text-[#26C6DA]" : "text-[#EDF3FA]"}`}>
                          {m.title}
                        </span>
                        {active && <Check className="w-4 h-4 text-[#26C6DA]" />}
                      </div>
                      <MachineTechnicalIllustration type={m.type} active={active} />
                      <div className="text-xs font-medium text-[#EDF3FA] mt-2">{preset?.machine_model ?? m.sub}</div>
                      {preset && (
                        <div className="text-[10px] font-mono-tech text-[#7D8C9E] mt-0.5">
                          Travel: {preset.travel_x}×{preset.travel_y}×{preset.travel_z} mm · {preset.max_spindle_rpm} RPM
                        </div>
                      )}
                    </div>
                    <div className="mt-3 pt-3 border-t border-[#242E3D]">
                      <div className="cad-section-label mb-1.5">Supported Operations</div>
                      <div className="flex flex-wrap gap-1">
                        {m.ops.map((op) => (
                          <span key={op} className="px-1.5 py-0.5 rounded bg-[#151C26] border border-[#283344] text-[10px] text-[#EDF3FA]">
                            {op}
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#242E3D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#EDF3FA]">CAD Geometry Starter Mode</div>
                <div className="text-[11px] text-[#929EAD]">Build strictly from explicit dimensions or start from a mechanical template</div>
              </div>
              <select
                value={partTemplate}
                onChange={(e) => setPartTemplate(e.target.value as PartTemplate)}
                className="cad-input px-3 py-2 text-xs"
              >
                <option value="custom_parametric">Custom Parametric Part (From Dimensions)</option>
                <option value="mounting_plate">Mounting Plate Template</option>
                <option value="circular_flange">Circular Flange Template</option>
                <option value="enclosure">Machined Enclosure Template</option>
                <option value="mechanical_bracket">Mechanical L-Bracket Template</option>
                <option value="stepped_shaft">Stepped Shaft Template (Lathe)</option>
                <option value="spur_gear">Spur Gear Template</option>
                <option value="bearing_housing">Bearing Housing Template</option>
              </select>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
              className="block border border-dashed border-[#344358] hover:border-[#26C6DA] bg-[#10151D] cad-grid-bg rounded p-10 text-center cursor-pointer transition-colors"
            >
              <input
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.pdf,.dxf,.step,.stp,.stl,.obj"
                onChange={(e) => addFiles(e.target.files)}
                className="hidden"
              />
              <Upload className="w-8 h-8 text-[#26C6DA] mx-auto mb-2" />
              <div className="text-sm font-medium text-[#EDF3FA]">
                Drag & drop engineering references or click to browse
              </div>
              <p className="text-xs text-[#929EAD] mt-1">
                Photos (PNG, JPG, WEBP) · 2D Technical Drawings (PDF, DXF) · 3D Models (STEP, STL, OBJ)
              </p>
            </label>

            {pendingFiles.length > 0 && (
              <div className="space-y-2">
                {pendingFiles.map((pf) => (
                  <div
                    key={pf.id}
                    className="flex items-center justify-between gap-3 p-3 rounded bg-[#1B2430] border border-[#283344]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {pf.previewUrl ? (
                        <img src={pf.previewUrl} alt={pf.file.name} className="w-10 h-10 object-cover rounded border border-[#2A3544]" />
                      ) : pf.category === "model_3d" ? (
                        <Layers className="w-8 h-8 text-[#26C6DA] shrink-0" />
                      ) : (
                        <FileCode2 className="w-8 h-8 text-[#4285F4] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#EDF3FA] truncate">{pf.file.name}</div>
                        <div className="text-[11px] font-mono-tech text-[#929EAD]">
                          {(pf.file.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={pf.category}
                        onChange={(e) =>
                          setPendingFiles((prev) =>
                            prev.map((x) => (x.id === pf.id ? { ...x, category: e.target.value as any } : x)),
                          )
                        }
                        className="cad-input px-2 py-1 text-xs"
                      >
                        <option value="photo">Object Photograph</option>
                        <option value="drawing_2d">2D Technical Drawing</option>
                        <option value="model_3d">3D Reference Model</option>
                        <option value="sketch">Dimensioned Sketch</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setPendingFiles((prev) => prev.filter((x) => x.id !== pf.id))}
                        className="p-1.5 rounded hover:bg-red-500/15 text-[#929EAD] hover:text-red-400"
                        title="Remove file"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {submitting && uploadPct > 0 && (
              <div className="w-full bg-[#0B0E13] rounded h-2 overflow-hidden border border-[#242E3D]">
                <div className="bg-[#26C6DA] h-full transition-all" style={{ width: `${uploadPct}%` }} />
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Ruler className="w-4 h-4 text-[#26C6DA]" />
                  <h3 className="text-sm font-semibold text-[#EDF3FA]">Explicit Part Dimensions ({units})</h3>
                </div>
                <span className="text-[10px] font-mono-tech px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300">
                  NEVER INVENT MISSING MEASUREMENTS
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { key: "length_x", label: "Length X" },
                  { key: "width_y", label: "Width Y" },
                  { key: "height_z", label: "Height Z" },
                  { key: "diameter", label: "Outer Diameter Ø" },
                  { key: "hole_diameter", label: "Hole Diameter Ø" },
                  { key: "material_thickness", label: "Material Thickness" },
                  { key: "radius", label: "Corner Radius R" },
                  { key: "chamfer", label: "Edge Chamfer C" },
                ].map((f) => (
                  <div key={f.key}>
                    <label className="block text-[11px] text-[#929EAD] mb-1">
                      {f.label} ({units})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="Unspecified"
                      value={(dim as any)[f.key]}
                      onChange={(e) => setDim((d) => ({ ...d, [f.key]: e.target.value }))}
                      className="w-full cad-input px-2.5 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-[#242E3D] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="cad-section-label">Hole Coordinate Schedule (X, Y, Ø)</span>
                  <button
                    type="button"
                    onClick={addHoleRow}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1B2430] border border-[#2C394B] hover:border-[#26C6DA] text-xs text-[#26C6DA]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Hole
                  </button>
                </div>
                {dim.holes.map((h, idx) => (
                  <div key={h.id} className="grid grid-cols-5 gap-2 items-center">
                    <input
                      value={h.id}
                      onChange={(e) =>
                        setDim((d) => ({
                          ...d,
                          holes: d.holes.map((x, i) => (i === idx ? { ...x, id: e.target.value } : x)),
                        }))
                      }
                      className="cad-input px-2 py-1 text-xs font-mono-tech"
                    />
                    <input
                      type="number"
                      value={h.x}
                      onChange={(e) =>
                        setDim((d) => ({
                          ...d,
                          holes: d.holes.map((x, i) => (i === idx ? { ...x, x: Number(e.target.value) } : x)),
                        }))
                      }
                      placeholder="X"
                      className="cad-input px-2 py-1 text-xs font-mono-tech"
                    />
                    <input
                      type="number"
                      value={h.y}
                      onChange={(e) =>
                        setDim((d) => ({
                          ...d,
                          holes: d.holes.map((x, i) => (i === idx ? { ...x, y: Number(e.target.value) } : x)),
                        }))
                      }
                      placeholder="Y"
                      className="cad-input px-2 py-1 text-xs font-mono-tech"
                    />
                    <input
                      type="number"
                      value={h.diameter}
                      onChange={(e) =>
                        setDim((d) => ({
                          ...d,
                          holes: d.holes.map((x, i) => (i === idx ? { ...x, diameter: Number(e.target.value) } : x)),
                        }))
                      }
                      placeholder="Ø"
                      className="cad-input px-2 py-1 text-xs font-mono-tech"
                    />
                    <button
                      type="button"
                      onClick={() => setDim((d) => ({ ...d, holes: d.holes.filter((_, i) => i !== idx) }))}
                      className="p-1 text-[#929EAD] hover:text-red-400 justify-self-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Technical Dimension Schematic */}
            <div className="lg:col-span-5 bg-[#0E131B] border border-[#242E3D] rounded p-4 flex flex-col justify-between cad-grid-bg">
              <div className="flex items-center justify-between mb-2">
                <span className="cad-section-label text-[#26C6DA]">Live Parametric Dimension Schematic</span>
                <span className="text-[10px] font-mono-tech text-[#7D8C9E]">DATUM (0,0,0)</span>
              </div>
              <svg viewBox="0 0 260 200" className="w-full h-56" fill="none">
                <rect x="42" y="34" width="150" height="96" rx={numOrNull(dim.radius) ? 10 : 2} stroke="#EDF3FA" strokeWidth="1.6" fill="#151C26" />
                <line x1="34" y1="82" x2="200" y2="82" stroke="#4285F4" strokeWidth="0.7" strokeDasharray="5 3" />
                <line x1="117" y1="26" x2="117" y2="138" stroke="#4285F4" strokeWidth="0.7" strokeDasharray="5 3" />
                {diamVal && <circle cx="117" cy="82" r="40" stroke="#26C6DA" strokeWidth="1.2" strokeDasharray="4 3" />}
                {dim.holes.map((h) => {
                  const sx = 42 + (h.x / (lxVal || 160)) * 150;
                  const sy = 130 - (h.y / (wyVal || 100)) * 96;
                  return (
                    <circle
                      key={h.id}
                      cx={Math.max(48, Math.min(186, sx))}
                      cy={Math.max(40, Math.min(124, sy))}
                      r="5"
                      stroke="#26C6DA"
                      strokeWidth="1.3"
                      fill="#0B0E13"
                    />
                  );
                })}
                <circle cx="42" cy="130" r="3" fill="#26C6DA" />
                <line x1="42" y1="152" x2="192" y2="152" stroke="#26C6DA" strokeWidth="1" />
                <text x="117" y="166" textAnchor="middle" fill="#26C6DA" fontSize="10" fontFamily="IBM Plex Mono">
                  X = {lxVal !== null ? `${lxVal} ${units}` : "—"}
                </text>
                <line x1="210" y1="34" x2="210" y2="130" stroke="#4285F4" strokeWidth="1" />
                <text x="216" y="84" fill="#4285F4" fontSize="10" fontFamily="IBM Plex Mono">
                  Y = {wyVal !== null ? `${wyVal}` : "—"}
                </text>
                <text x="42" y="20" fill="#929EAD" fontSize="10" fontFamily="IBM Plex Mono">
                  Z/T = {hzVal !== null ? `${hzVal} ${units}` : "—"} {diamVal ? `| Ø${diamVal}` : ""}
                </text>
              </svg>
              <div className="text-[11px] text-[#929EAD] border-t border-[#242E3D] pt-2">
                Origin (0, 0, 0) anchored at bottom-left-bottom corner. Only confirmed dimensions drive CAD/CAM.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Navigation */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => (step > 1 ? setStep((s) => (s - 1) as any) : onCancel())}
          className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#151C26] border border-[#2A3544] text-xs font-medium text-[#EDF3FA]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{step === 1 ? "Back to Dashboard" : "Previous Step"}</span>
        </button>

        {step < 4 ? (
          <button
            type="button"
            onClick={() => setStep((s) => (s + 1) as any)}
            className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold"
          >
            <span>Continue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleCreate}
            className="flex items-center gap-1.5 px-5 py-2 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>{submitting ? "Creating Project..." : "Create Project & Launch Workspace"}</span>
          </button>
        )}
      </div>
    </div>
  );
};

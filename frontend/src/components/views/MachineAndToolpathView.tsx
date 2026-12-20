import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Cpu,
  PanelLeft,
  Play,
  Plus,
  Route,
  Save,
  Trash2,
  Wrench,
} from "lucide-react";
import { api } from "../../api/client";
import type {
  CamOperation,
  ControllerType,
  MachineConfig,
  MachineType,
  Project,
  SectionId,
} from "../../types/cnc";

interface MachineAndCamProps {
  project: Project;
  materials: Record<string, any>;
  machines: Record<string, any[]>;
  controllers: Record<string, any>;
  onProjectUpdated: (p: Project) => void;
  onNavigate: (s: SectionId) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const CncMachineConfigView: React.FC<MachineAndCamProps> = ({
  project,
  materials,
  machines,
  controllers,
  onProjectUpdated,
  onNavigate,
  notify,
}) => {
  const [mc, setMc] = useState<MachineConfig>(project.machine_config);
  const [calcMetrics, setCalcMetrics] = useState<Record<string, any> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMc(project.machine_config);
  }, [project.id]);

  const presetsForType = machines[mc.machine_type] ?? [];

  const switchMachineType = (mt: MachineType) => {
    const first = machines[mt]?.[0];
    setMc((prev) => ({
      ...prev,
      machine_type: mt,
      machine_model: first?.machine_model ?? prev.machine_model,
      controller: (first?.controller as ControllerType) ?? prev.controller,
      axes: first?.axes ?? prev.axes,
      travel_x: first?.travel_x ?? prev.travel_x,
      travel_y: first?.travel_y ?? prev.travel_y,
      travel_z: first?.travel_z ?? prev.travel_z,
      max_spindle_rpm: first?.max_spindle_rpm ?? prev.max_spindle_rpm,
      max_feed_rate: first?.max_feed_rate ?? prev.max_feed_rate,
      tool: {
        ...prev.tool,
        tool_type: mt === "lathe" ? "turning_od" : "flat_endmill",
      },
    }));
  };

  const runVerifiedFeedCalc = async () => {
    try {
      const res = await api.calculateFeeds({
        material: mc.material,
        tool_diameter_mm: mc.tool.diameter,
        flutes: mc.tool.flutes,
        cutting_material: mc.tool.cutting_material,
        max_spindle_rpm: mc.max_spindle_rpm,
        max_feed_rate: mc.max_feed_rate,
        machine_type: mc.machine_type,
        stock_diameter_mm: mc.machining.stock_diameter ?? undefined,
        stepover_pct: mc.machining.stepover_pct,
        cutting_depth_mm: mc.machining.cutting_depth,
      });
      setCalcMetrics(res);
      setMc((prev) => ({
        ...prev,
        machining: {
          ...prev.machining,
          spindle_speed: res.spindle_speed,
          feed_rate: res.feed_rate,
          plunge_rate: res.plunge_rate,
          cutting_depth: res.recommended_stepdown,
          coolant: res.recommended_coolant,
        },
      }));
      notify("Cutting Parameters Verified", `${res.spindle_speed} RPM · ${res.feed_rate} mm/min · MRR ${res.mrr_cm3_min} cm³/min`, "success");
    } catch (err: any) {
      notify("Calculation Error", err.message, "error");
    }
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      const updated = await api.updateProject(project.id, {
        material: mc.material,
        machine_config: mc,
      });
      onProjectUpdated(updated);
      notify("Machine Configuration Saved", `${mc.machine_model} (${mc.controller.toUpperCase()})`, "success");
    } catch (err: any) {
      notify("Save Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const toolTypes =
    mc.machine_type === "lathe"
      ? [
          { id: "turning_od", label: "OD Turning Insert" },
          { id: "grooving", label: "Grooving / Parting Blade" },
          { id: "threading", label: "60° Threading Insert" },
          { id: "drill", label: "Center / Twist Drill" },
        ]
      : [
          { id: "flat_endmill", label: "Flat Endmill" },
          { id: "ball_endmill", label: "Ball Nose Endmill" },
          { id: "face_mill", label: "Indexable Face Mill" },
          { id: "drill", label: "Carbide Twist Drill" },
          { id: "chamfer_mill", label: "Chamfer Mill 90°" },
          { id: "engraving_vbit", label: "Engraving V-Bit" },
        ];

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222C3A] pb-4">
        <div>
          <div className="cad-section-label text-[#26C6DA]">KINEMATICS, TOOLING & CUTTING PHYSICS</div>
          <h1 className="text-lg font-semibold text-[#EDF3FA] mt-0.5">CNC Machine & Tooling Configuration</h1>
          <p className="text-xs text-[#929EAD]">
            Configure machine travel limits, controller postprocessor, cutting tool offsets, and verified feeds/speeds.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={runVerifiedFeedCalc}
            className="flex items-center gap-1.5 px-3 py-2 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#26C6DA]/50 text-xs font-medium text-[#26C6DA]"
          >
            <Calculator className="w-4 h-4" />
            <span>Calculate Verified Feeds</span>
          </button>
          <button
            onClick={saveConfig}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Configuration"}</span>
          </button>
        </div>
      </div>

      {/* Machine Type & Controller Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="cad-panel rounded p-4 space-y-3">
          <div className="cad-section-label text-[#26C6DA]">1. Machine Architecture</div>
          <div className="grid grid-cols-3 gap-2">
            {(["milling", "lathe", "router"] as MachineType[]).map((mt) => (
              <button
                key={mt}
                onClick={() => switchMachineType(mt)}
                className={`py-2 rounded border text-xs font-mono-tech uppercase transition-colors ${
                  mc.machine_type === mt
                    ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA] font-semibold"
                    : "bg-[#0B0E13] border-[#2A3544] text-[#929EAD]"
                }`}
              >
                {mt}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-[11px] text-[#929EAD] mb-1">Machine Preset Model</label>
            <select
              value={mc.machine_model}
              onChange={(e) => {
                const p = presetsForType.find((x) => x.machine_model === e.target.value);
                if (p) {
                  setMc((prev) => ({
                    ...prev,
                    machine_model: p.machine_model,
                    controller: p.controller,
                    axes: p.axes,
                    travel_x: p.travel_x,
                    travel_y: p.travel_y,
                    travel_z: p.travel_z,
                    max_spindle_rpm: p.max_spindle_rpm,
                    max_feed_rate: p.max_feed_rate,
                  }));
                }
              }}
              className="w-full cad-input px-3 py-2 text-xs"
            >
              {presetsForType.map((p) => (
                <option key={p.machine_model} value={p.machine_model}>
                  {p.machine_model} ({p.travel_x}×{p.travel_y}×{p.travel_z} mm)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="cad-panel rounded p-4 space-y-3">
          <div className="cad-section-label text-[#26C6DA]">2. CNC Controller Dialect & WCS</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(["grbl", "fanuc", "siemens", "linuxcnc"] as ControllerType[]).map((c) => (
              <button
                key={c}
                onClick={() => setMc((prev) => ({ ...prev, controller: c }))}
                className={`py-2 rounded border text-xs font-mono-tech uppercase transition-colors ${
                  mc.controller === c
                    ? "bg-[#4285F4]/20 border-[#4285F4] text-[#EDF3FA] font-semibold"
                    : "bg-[#0B0E13] border-[#2A3544] text-[#929EAD]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-[#929EAD]">{controllers[mc.controller]?.notes}</div>
        </div>
      </div>

      {/* Detailed 2x2 Industrial Configuration Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="cad-panel rounded p-4 space-y-3">
          <div className="flex items-center gap-2 cad-section-label text-[#EDF3FA]">
            <Cpu className="w-4 h-4 text-[#26C6DA]" /> Machine Kinematics & Travel Limits
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-[11px] text-[#929EAD]">Axes</label>
              <input value={mc.axes} onChange={(e) => setMc({ ...mc, axes: e.target.value })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Work Offset</label>
              <select value={mc.wcs} onChange={(e) => setMc({ ...mc, wcs: e.target.value as any })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech">
                {["G54", "G55", "G56", "G57", "G58", "G59"].map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Max Spindle RPM</label>
              <input type="number" value={mc.max_spindle_rpm} onChange={(e) => setMc({ ...mc, max_spindle_rpm: Number(e.target.value) })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Travel X (mm)</label>
              <input type="number" value={mc.travel_x} onChange={(e) => setMc({ ...mc, travel_x: Number(e.target.value) })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Travel Y (mm)</label>
              <input type="number" value={mc.travel_y} disabled={mc.machine_type === "lathe"} onChange={(e) => setMc({ ...mc, travel_y: Number(e.target.value) })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech disabled:opacity-40" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Travel Z (mm)</label>
              <input type="number" value={mc.travel_z} onChange={(e) => setMc({ ...mc, travel_z: Number(e.target.value) })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
          </div>
        </div>

        <div className="cad-panel rounded p-4 space-y-3">
          <div className="flex items-center gap-2 cad-section-label text-[#EDF3FA]">
            <Wrench className="w-4 h-4 text-[#26C6DA]" /> Primary Tool Geometry & Offsets
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-[11px] text-[#929EAD]">Tool #</label>
              <input type="number" min={1} value={mc.tool.tool_number} onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, tool_number: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] text-[#929EAD]">Tool Type</label>
              <select value={mc.tool.tool_type} onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, tool_type: e.target.value as any } })} className="w-full mt-1 cad-input px-2.5 py-1.5">
                {toolTypes.map((tt) => (
                  <option key={tt.id} value={tt.id}>{tt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Diameter (mm)</label>
              <input type="number" step="0.5" value={mc.tool.diameter} onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, diameter: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Flute Length (mm)</label>
              <input type="number" value={mc.tool.flute_length} onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, flute_length: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Cutting Material</label>
              <select value={mc.tool.cutting_material} onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, cutting_material: e.target.value as any } })} className="w-full mt-1 cad-input px-2.5 py-1.5">
                <option value="carbide">Solid Carbide</option>
                <option value="coated_carbide">TiAlN Coated Carbide</option>
                <option value="hss">HSS</option>
                <option value="ceramic">Ceramic</option>
              </select>
            </div>
          </div>
        </div>

        <div className="cad-panel rounded p-4 space-y-3">
          <div className="cad-section-label text-[#26C6DA]">Workpiece Material & Stock Envelope</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="col-span-2 sm:col-span-3">
              <label className="text-[11px] text-[#929EAD]">Alloy / Stock Material</label>
              <select value={mc.material} onChange={(e) => setMc({ ...mc, material: e.target.value })} className="w-full mt-1 cad-input px-2.5 py-1.5">
                {Object.keys(materials).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Stock X (mm)</label>
              <input type="number" value={mc.machining.stock_x} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, stock_x: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Stock Y (mm)</label>
              <input type="number" value={mc.machining.stock_y} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, stock_y: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Stock Z (mm)</label>
              <input type="number" value={mc.machining.stock_z} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, stock_z: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
          </div>
        </div>

        <div className="cad-panel rounded p-4 space-y-3">
          <div className="cad-section-label text-[#26C6DA]">Machining Parameters</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-[11px] text-[#929EAD]">Spindle RPM</label>
              <input type="number" value={mc.machining.spindle_speed} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, spindle_speed: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Feed Rate (mm/min)</label>
              <input type="number" value={mc.machining.feed_rate} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, feed_rate: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Plunge Rate (mm/min)</label>
              <input type="number" value={mc.machining.plunge_rate} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, plunge_rate: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Stepdown ap (mm)</label>
              <input type="number" step="0.2" value={mc.machining.cutting_depth} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, cutting_depth: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Step-over (%)</label>
              <input type="number" value={mc.machining.stepover_pct} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, stepover_pct: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
            <div>
              <label className="text-[11px] text-[#929EAD]">Safe Z (mm)</label>
              <input type="number" value={mc.machining.safe_z} onChange={(e) => setMc({ ...mc, machining: { ...mc.machining, safe_z: Number(e.target.value) } })} className="w-full mt-1 cad-input px-2.5 py-1.5 font-mono-tech" />
            </div>
          </div>

          {calcMetrics && (
            <div className="pt-2 border-t border-[#242E3D] flex flex-wrap gap-4 text-[11px] font-mono-tech text-[#26C6DA]">
              <span>Vc: {calcMetrics.recommended_vc_m_min} m/min</span>
              <span>MRR: {calcMetrics.mrr_cm3_min} cm³/min</span>
              <span>Est. Power: {calcMetrics.estimated_power_kw} kW</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          onClick={() => onNavigate("toolpath")}
          className="flex items-center gap-2 px-4 py-2 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#26C6DA]/50 text-xs font-semibold text-[#26C6DA]"
        >
          <Route className="w-4 h-4" />
          <span>Proceed to Toolpath Generator →</span>
        </button>
      </div>
    </div>
  );
};

export const ToolpathGeneratorView: React.FC<MachineAndCamProps> = ({
  project,
  machines,
  onProjectUpdated,
  onNavigate,
  notify,
}) => {
  const [ops, setOps] = useState<CamOperation[]>(project.operations);
  const [selectedOpId, setSelectedOpId] = useState<string>(project.operations[0]?.id ?? "");
  const [generating, setGenerating] = useState(false);
  const [showOpsDrawer, setShowOpsDrawer] = useState(true);
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOps(project.operations);
    setSelectedOpId(project.operations[0]?.id ?? "");
  }, [project.id, project.operations]);

  const supportedOps: string[] = machines[project.machine_config.machine_type]?.[0]?.supported_operations ?? [
    "facing",
    "pocketing",
    "contour",
    "drilling",
  ];

  const selectedOp = ops.find((o) => o.id === selectedOpId) ?? ops[0] ?? null;
  const tp = project.toolpath_result;

  const addOperation = (opType: string) => {
    const newOp: CamOperation = {
      id: `op-${Date.now()}`,
      name: `OP${(ops.length + 1) * 10} ${opType.toUpperCase()}`,
      op_type: opType,
      enabled: true,
      strategy: opType === "pocketing" ? "concentric_inward" : opType === "drilling" ? "peck_drill" : "contour_offset",
      tool: { ...project.machine_config.tool },
      stepdown: project.machine_config.machining.cutting_depth,
      stepover_pct: project.machine_config.machining.stepover_pct,
      feed_rate: project.machine_config.machining.feed_rate,
      plunge_rate: project.machine_config.machining.plunge_rate,
      spindle_speed: project.machine_config.machining.spindle_speed,
      target_depth: project.dimensions.material_thickness || project.dimensions.height_z || 12.0,
      allowance: 0,
      geometry_ref: "auto",
    };
    const next = [...ops, newOp];
    setOps(next);
    setSelectedOpId(newOp.id);
  };

  const saveAndGenerate = async () => {
    setGenerating(true);
    try {
      await api.updateProject(project.id, { operations: ops });
      const updated = await api.generateCam(project.id);
      onProjectUpdated(updated);
      const count = updated.toolpath_result?.segments?.length ?? 0;
      notify("CAM Toolpath Computed", `Generated ${count} validated toolpath segments.`, "success");
    } catch (err: any) {
      notify("CAM Engine Error", err.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B0E13");
    const w = el.clientWidth || 640;
    const h = el.clientHeight || 420;
    const cam = new THREE.PerspectiveCamera(42, w / h, 0.5, 4000);
    cam.position.set(220, 180, 220);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true;

    scene.add(new THREE.AmbientLight("#b9cde0", 0.9));
    const dl = new THREE.DirectionalLight("#ffffff", 1.1);
    dl.position.set(180, 260, 180);
    scene.add(dl);

    const grid = new THREE.GridHelper(500, 25, "#26C6DA", "#1B2430");
    (grid.material as THREE.Material).opacity = 0.3;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const sx = project.machine_config.machining.stock_x;
    const sy = project.machine_config.machining.stock_y;
    const sz = project.machine_config.machining.stock_z;
    const stockBox = new THREE.Box3(new THREE.Vector3(0, -sz, -sy), new THREE.Vector3(sx, 0, 0));
    const stockHelper = new THREE.Box3Helper(stockBox, new THREE.Color("#4285F4"));
    (stockHelper.material as THREE.Material).opacity = 0.4;
    (stockHelper.material as THREE.Material).transparent = true;
    scene.add(stockHelper);
    controls.target.set(sx / 2, -sz / 2, -sy / 2);
    cam.position.set(sx * 1.35, 130, sy * 1.1);
    controls.update();

    const segs = tp?.segments ?? [];
    const buckets: Record<string, number[]> = { rapid: [], cut: [], plunge: [], retract: [] };
    segs.forEach((s) => {
      buckets[s.move_type]?.push(s.start[0], s.start[2], -s.start[1], s.end[0], s.end[2], -s.end[1]);
    });

    const colorMap: Record<string, string> = {
      rapid: "#F59E0B",
      cut: "#26C6DA",
      plunge: "#4285F4",
      retract: "#10B981",
    };

    Object.entries(buckets).forEach(([kind, pts]) => {
      if (pts.length < 6) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: colorMap[kind],
        transparent: kind === "rapid",
        opacity: kind === "rapid" ? 0.55 : 0.95,
      });
      scene.add(new THREE.LineSegments(g, mat));
    });

    const ro = new ResizeObserver(() => {
      const nw = el.clientWidth;
      const nh = el.clientHeight;
      if (nw > 0 && nh > 0) {
        cam.aspect = nw / nh;
        cam.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(el);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, cam);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
    };
  }, [tp, project.id]);

  return (
    <div className="h-full flex flex-col bg-[#0B0E13] overflow-hidden">
      {/* Top Action Bar */}
      <div className="min-h-12 py-1.5 shrink-0 cad-toolbar px-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowOpsDrawer((v) => !v)}
            className={`p-1.5 rounded border ${showOpsDrawer ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Operation Tree"
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>
          <Route className="w-4 h-4 text-[#26C6DA]" />
          <span className="text-sm font-semibold text-[#EDF3FA]">CAM Toolpath Generator</span>
          <span className="hidden sm:inline text-[10.5px] font-mono-tech px-2 py-0.5 rounded bg-[#151C26] border border-[#242E3D] text-[#929EAD]">
            {project.machine_config.machine_type.toUpperCase()} · Shapely Offset Kernel
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={saveAndGenerate}
            disabled={generating}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold disabled:opacity-50"
          >
            <Route className="w-3.5 h-3.5" />
            <span>{generating ? "Computing Toolpaths..." : "Generate Toolpaths"}</span>
          </button>
          <button
            onClick={() => onNavigate("simulation")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#2C394B] text-xs text-[#EDF3FA]"
          >
            <Play className="w-3.5 h-3.5 text-[#26C6DA]" />
            <span>3D Simulation</span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane CAM Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {showOpsDrawer && (
          <aside className="w-64 xl:w-72 shrink-0 bg-[#10151D] border-r border-[#222C3A] flex flex-col overflow-hidden">
            <div className="p-3 border-b border-[#222C3A] space-y-2">
              <div className="cad-section-label">Add {project.machine_config.machine_type} Operation</div>
              <div className="flex flex-wrap gap-1">
                {supportedOps.map((opT) => (
                  <button
                    key={opT}
                    onClick={() => addOperation(opT)}
                    className="px-2 py-1 rounded bg-[#151C26] hover:bg-[#1B2430] border border-[#283344] hover:border-[#26C6DA]/50 text-[10px] font-mono-tech uppercase text-[#EDF3FA] flex items-center gap-1"
                  >
                    <Plus className="w-2.5 h-2.5 text-[#26C6DA]" />
                    {opT}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {ops.map((op) => (
                <div
                  key={op.id}
                  onClick={() => setSelectedOpId(op.id)}
                  className={`p-2.5 rounded border cursor-pointer transition-colors ${
                    selectedOp?.id === op.id
                      ? "bg-[#1B2430] border-[#26C6DA]"
                      : "bg-[#151C26] border-[#222C3A] hover:border-[#344358]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-[#EDF3FA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={op.enabled}
                        onChange={(e) =>
                          setOps((prev) => prev.map((x) => (x.id === op.id ? { ...x, enabled: e.target.checked } : x)))
                        }
                        onClick={(e) => e.stopPropagation()}
                      />
                      <span className={op.enabled ? "" : "line-through text-[#929EAD]"}>{op.name}</span>
                    </label>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setOps((prev) => prev.filter((x) => x.id !== op.id));
                      }}
                      className="text-[#929EAD] hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] font-mono-tech text-[#929EAD]">
                    <span>{op.op_type.toUpperCase()}</span>
                    <span>Ø{op.tool.diameter}mm · Z-{op.target_depth}mm</span>
                  </div>
                </div>
              ))}
            </div>

            {selectedOp && (
              <div className="p-3 border-t border-[#222C3A] bg-[#151C26] space-y-2 text-xs">
                <div className="cad-section-label text-[#26C6DA]">Edit Operation</div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[#929EAD]">Tool Ø (mm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedOp.tool.diameter}
                      onChange={(e) =>
                        setOps((prev) =>
                          prev.map((x) =>
                            x.id === selectedOp.id ? { ...x, tool: { ...x.tool, diameter: Number(e.target.value) } } : x,
                          ),
                        )
                      }
                      className="w-full cad-input px-2 py-1 font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#929EAD]">Target Depth</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedOp.target_depth}
                      onChange={(e) =>
                        setOps((prev) =>
                          prev.map((x) => (x.id === selectedOp.id ? { ...x, target_depth: Number(e.target.value) } : x)),
                        )
                      }
                      className="w-full cad-input px-2 py-1 font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#929EAD]">Stepdown (mm)</label>
                    <input
                      type="number"
                      step="0.2"
                      value={selectedOp.stepdown}
                      onChange={(e) =>
                        setOps((prev) =>
                          prev.map((x) => (x.id === selectedOp.id ? { ...x, stepdown: Number(e.target.value) } : x)),
                        )
                      }
                      className="w-full cad-input px-2 py-1 font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#929EAD]">Feed (mm/min)</label>
                    <input
                      type="number"
                      value={selectedOp.feed_rate}
                      onChange={(e) =>
                        setOps((prev) =>
                          prev.map((x) => (x.id === selectedOp.id ? { ...x, feed_rate: Number(e.target.value) } : x)),
                        )
                      }
                      className="w-full cad-input px-2 py-1 font-mono-tech"
                    />
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Center 3D Toolpath Preview */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 relative min-h-0 overflow-hidden">
            <div ref={previewRef} className="w-full h-full" />
            <div className="absolute top-3 left-3 bg-[#10151D]/90 border border-[#242E3D] rounded px-3 py-1.5 flex items-center gap-3 text-[10px] font-mono-tech">
              <span className="text-[#26C6DA]">■ CUTTING</span>
              <span className="text-[#F59E0B]">■ RAPID G00</span>
              <span className="text-[#4285F4]">■ PLUNGE</span>
              <span className="text-emerald-400">■ RETRACT</span>
            </div>
          </div>

          <div className="h-44 shrink-0 bg-[#10151D] border-t border-[#222C3A] p-3 grid grid-cols-1 lg:grid-cols-2 gap-3 overflow-y-auto">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono-tech">
                <span className="cad-section-label">Calculated CAM Metrics</span>
                {tp && (
                  <span className="text-[#26C6DA]">
                    Cut {tp.total_cut_distance_mm} mm · Rapid {tp.total_rapid_distance_mm} mm · Cycle{" "}
                    {Math.floor(tp.estimated_cycle_time_sec / 60)}m {Math.round(tp.estimated_cycle_time_sec % 60)}s
                  </span>
                )}
              </div>
              <div className="space-y-1 text-[11px] font-mono-tech">
                {(tp?.operation_stats ?? []).map((st) => (
                  <div key={st.op_id} className="flex justify-between px-2.5 py-1.5 rounded bg-[#151C26] border border-[#222C3A]">
                    <span className="text-[#EDF3FA]">{st.name}</span>
                    <span className="text-[#929EAD]">
                      {st.segment_count} moves · {st.cut_distance_mm} mm · {st.estimated_time_sec}s
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="cad-section-label">CAM Validation & Collision Audit</div>
              {!tp || tp.warnings.length === 0 ? (
                <div className="p-2.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Zero travel limit violations or toolpath collisions detected.</span>
                </div>
              ) : (
                tp.warnings.map((w, i) => (
                  <div
                    key={i}
                    className={`p-2 rounded border text-xs flex items-start gap-2 ${
                      w.severity === "error"
                        ? "bg-red-500/10 border-red-500/40 text-red-300"
                        : "bg-amber-500/10 border-amber-500/40 text-amber-300"
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-mono-tech font-semibold mr-1.5">[{w.code}]</span>
                      {w.message}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

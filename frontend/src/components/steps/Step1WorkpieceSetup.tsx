import React, { useEffect, useState } from "react";
import { Calculator, ChevronDown, ChevronRight, Save } from "lucide-react";
import { api } from "../../api/client";
import type {
  CadMeshPayload,
  ControllerType,
  MachineConfig,
  MachineType,
  Project,
  UnitsType,
} from "../../types/cnc";
import { Viewport3D } from "../viewport/Viewport3D";

interface Step1Props {
  project: Project;
  cadData: CadMeshPayload | null;
  cadLoading: boolean;
  materials: Record<string, any>;
  machines: Record<string, any[]>;
  controllers: Record<string, any>;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const Step1WorkpieceSetup: React.FC<Step1Props> = ({
  project,
  cadData,
  cadLoading,
  materials,
  machines,
  controllers,
  onProjectUpdated,
  notify,
}) => {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [units, setUnits] = useState<UnitsType>(project.units);
  const [quantity, setQuantity] = useState(project.quantity);
  const [mc, setMc] = useState<MachineConfig>(project.machine_config);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [calcMetrics, setCalcMetrics] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    setName(project.name);
    setDescription(project.description);
    setUnits(project.units);
    setQuantity(project.quantity);
    setMc(project.machine_config);
    setCalcMetrics(null);
  }, [project.id]);

  const isLathe = mc.machine_type === "lathe";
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
        diameter: mt === "lathe" ? 12 : 6,
        flutes: mt === "lathe" ? 1 : 3,
      },
      machining: {
        ...prev.machining,
        stock_diameter: mt === "lathe" ? prev.machining.stock_diameter ?? 52 : prev.machining.stock_diameter,
        stock_z: mt === "lathe" ? Math.max(prev.machining.stock_z, 140) : prev.machining.stock_z,
      },
    }));
  };

  const applyRecommendedFeeds = async (currentMc: MachineConfig = mc) => {
    try {
      const res = await api.calculateFeeds({
        material: currentMc.material,
        tool_diameter_mm: currentMc.tool.diameter,
        flutes: currentMc.tool.flutes,
        cutting_material: currentMc.tool.cutting_material,
        max_spindle_rpm: currentMc.max_spindle_rpm,
        max_feed_rate: currentMc.max_feed_rate,
        machine_type: currentMc.machine_type,
        stock_diameter_mm: currentMc.machining.stock_diameter ?? undefined,
        stepover_pct: currentMc.machining.stepover_pct,
        cutting_depth_mm: currentMc.machining.cutting_depth,
      });
      setCalcMetrics(res);
      const nextMc: MachineConfig = {
        ...currentMc,
        machining: {
          ...currentMc.machining,
          spindle_speed: res.spindle_speed,
          feed_rate: res.feed_rate,
          plunge_rate: res.plunge_rate,
          cutting_depth: res.recommended_stepdown,
          coolant: res.recommended_coolant,
        },
      };
      setMc(nextMc);
      notify(
        "Speeds & Feeds Updated",
        `Set ${res.spindle_speed} RPM and ${res.feed_rate} mm/min for ${currentMc.material}.`,
        "success",
      );
      return nextMc;
    } catch (err: any) {
      notify("Calculation Error", err.message, "error");
      return currentMc;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateProject(project.id, {
        name: name.trim() || project.name,
        description,
        units,
        quantity: Math.max(1, quantity),
        material: mc.material,
        machine_config: mc,
      });
      onProjectUpdated(updated);
      notify("Workpiece Setup Saved", `${updated.name} is ready for Step 2.`, "success");
    } catch (err: any) {
      notify("Save Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const latheBarLength = mc.machining.stock_z > 30 ? mc.machining.stock_z : mc.machining.stock_x;
  const latheBarDiameter = mc.machining.stock_diameter ?? 52;

  const toolTypes = isLathe
    ? [
        { id: "turning_od", label: "Outer Turning Tool" },
        { id: "grooving", label: "Grooving / Parting Tool" },
        { id: "threading", label: "Threading Tool (60°)" },
        { id: "drill", label: "Center / Twist Drill" },
      ]
    : [
        { id: "flat_endmill", label: "Flat Endmill" },
        { id: "ball_endmill", label: "Ball Nose Endmill" },
        { id: "face_mill", label: "Face Mill" },
        { id: "drill", label: "Twist Drill" },
        { id: "chamfer_mill", label: "Chamfer Tool (90°)" },
        { id: "engraving_vbit", label: "Engraving V-Bit" },
      ];

  return (
    <div className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-4 sm:p-6 flex flex-col lg:flex-row gap-5 lg:overflow-hidden">
      {/* Left: Simple Essential Controls */}
      <div className="w-full lg:w-[440px] xl:w-[470px] shrink-0 studio-card p-5 flex flex-col gap-5 lg:overflow-y-auto">
        <div>
          <h1 className="text-lg font-bold">Step 1: Workpiece Setup</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Set up your raw material block or round bar before designing the part.
          </p>
        </div>

        {/* Part Name */}
        <div>
          <label className="block text-sm font-medium mb-1.5">Part Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Stepped Drive Shaft"
            className="w-full studio-input px-3.5 py-2.5 text-sm"
          />
        </div>

        {/* Machine Type */}
        <div>
          <label className="block text-sm font-medium mb-1.5">CNC Machine Type</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "lathe", label: "CNC Lathe", sub: "Round parts" },
                { id: "milling", label: "CNC Mill", sub: "Blocks & plates" },
                { id: "router", label: "CNC Router", sub: "Flat sheets" },
              ] as const
            ).map((opt) => {
              const active = mc.machine_type === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => switchMachineType(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    active
                      ? "bg-[#26C6DA]/12 border-[#26C6DA] text-[var(--text-main)]"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className={`text-sm font-semibold ${active ? "text-[#26C6DA]" : ""}`}>
                    {opt.label}
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">{opt.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Material & Units */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium mb-1.5">Material</label>
            <select
              value={mc.material}
              onChange={(e) => setMc({ ...mc, material: e.target.value })}
              className="w-full studio-input px-3 py-2.5 text-sm"
            >
              {Object.keys(materials).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Units</label>
            <div className="grid grid-cols-2 gap-1.5">
              {(["mm", "inch"] as UnitsType[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnits(u)}
                  className={`py-2.5 rounded-lg border text-sm font-semibold uppercase ${
                    units === u
                      ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Raw Stock Size */}
        <div className="studio-subcard p-4 space-y-3">
          <div className="text-sm font-semibold">Raw Material Size ({units})</div>
          {isLathe ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Round Bar Diameter
                </label>
                <input
                  type="number"
                  min={5}
                  step="1"
                  value={latheBarDiameter}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 0);
                    setMc({
                      ...mc,
                      machining: {
                        ...mc.machining,
                        stock_diameter: val,
                        stock_x: val,
                        stock_y: val,
                      },
                    });
                  }}
                  className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Round Bar Length
                </label>
                <input
                  type="number"
                  min={10}
                  step="1"
                  value={latheBarLength}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 0);
                    setMc({
                      ...mc,
                      machining: { ...mc.machining, stock_z: val },
                    });
                  }}
                  className="w-full studio-input px-3 py-2 text-sm font-mono-tech"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Length (X)</label>
                <input
                  type="number"
                  min={1}
                  value={mc.machining.stock_x}
                  onChange={(e) =>
                    setMc({ ...mc, machining: { ...mc.machining, stock_x: Number(e.target.value) } })
                  }
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Width (Y)</label>
                <input
                  type="number"
                  min={1}
                  value={mc.machining.stock_y}
                  onChange={(e) =>
                    setMc({ ...mc, machining: { ...mc.machining, stock_y: Number(e.target.value) } })
                  }
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Thickness (Z)</label>
                <input
                  type="number"
                  min={1}
                  value={mc.machining.stock_z}
                  onChange={(e) =>
                    setMc({ ...mc, machining: { ...mc.machining, stock_z: Number(e.target.value) } })
                  }
                  className="w-full studio-input px-2.5 py-2 text-sm font-mono-tech"
                />
              </div>
            </div>
          )}
        </div>

        {/* Large Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex-1 studio-btn-primary py-3 px-4 text-sm flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Workpiece Setup"}</span>
          </button>
          <button
            type="button"
            onClick={() => applyRecommendedFeeds()}
            className="studio-btn-secondary py-3 px-4 text-sm flex items-center justify-center gap-2"
            title="Automatically choose safe RPM and feed rate for your selected material"
          >
            <Calculator className="w-4 h-4 text-[#26C6DA]" />
            <span>Auto Speeds</span>
          </button>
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
            <div className="mt-3 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Machine Model</label>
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
                    className="w-full studio-input px-3 py-2 text-xs"
                  >
                    {presetsForType.map((p) => (
                      <option key={p.machine_model} value={p.machine_model}>
                        {p.machine_model}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Controller Type</label>
                  <select
                    value={mc.controller}
                    onChange={(e) => setMc({ ...mc, controller: e.target.value as ControllerType })}
                    className="w-full studio-input px-3 py-2 text-xs uppercase"
                  >
                    {(["fanuc", "grbl", "siemens", "linuxcnc"] as ControllerType[]).map((c) => (
                      <option key={c} value={c}>
                        {controllers[c]?.name ?? c.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Work Offset</label>
                  <select
                    value={mc.wcs}
                    onChange={(e) => setMc({ ...mc, wcs: e.target.value as any })}
                    className="w-full studio-input px-2.5 py-2 text-xs font-mono-tech"
                  >
                    {["G54", "G55", "G56", "G57", "G58", "G59"].map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full studio-input px-2.5 py-2 text-xs font-mono-tech"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">Coolant</label>
                  <select
                    value={mc.machining.coolant}
                    onChange={(e) =>
                      setMc({ ...mc, machining: { ...mc.machining, coolant: e.target.value as any } })
                    }
                    className="w-full studio-input px-2.5 py-2 text-xs"
                  >
                    <option value="flood">Flood</option>
                    <option value="mist">Mist</option>
                    <option value="air">Air</option>
                    <option value="off">Off</option>
                  </select>
                </div>
              </div>

              {/* Cutting Tool */}
              <div className="studio-subcard p-3 space-y-2.5">
                <div className="text-xs font-semibold text-[#26C6DA]">Primary Cutting Tool</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Tool Type</label>
                    <select
                      value={mc.tool.tool_type}
                      onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, tool_type: e.target.value as any } })}
                      className="w-full studio-input px-2 py-1.5 text-xs"
                    >
                      {toolTypes.map((tt) => (
                        <option key={tt.id} value={tt.id}>{tt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Tool Material</label>
                    <select
                      value={mc.tool.cutting_material}
                      onChange={(e) =>
                        setMc({ ...mc, tool: { ...mc.tool, cutting_material: e.target.value as any } })
                      }
                      className="w-full studio-input px-2 py-1.5 text-xs"
                    >
                      <option value="carbide">Carbide</option>
                      <option value="coated_carbide">Coated Carbide</option>
                      <option value="hss">HSS</option>
                      <option value="ceramic">Ceramic</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Tool Size / Ø (mm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={mc.tool.diameter}
                      onChange={(e) => setMc({ ...mc, tool: { ...mc.tool, diameter: Number(e.target.value) } })}
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Tool Number (#)</label>
                    <input
                      type="number"
                      min={1}
                      value={mc.tool.tool_number}
                      onChange={(e) =>
                        setMc({ ...mc, tool: { ...mc.tool, tool_number: Number(e.target.value) } })
                      }
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                </div>
              </div>

              {/* Cutting Speeds & Travel Limits */}
              <div className="studio-subcard p-3 space-y-2.5">
                <div className="text-xs font-semibold text-[#26C6DA]">Cutting Speeds & Limits</div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Spindle RPM</label>
                    <input
                      type="number"
                      value={mc.machining.spindle_speed}
                      onChange={(e) =>
                        setMc({ ...mc, machining: { ...mc.machining, spindle_speed: Number(e.target.value) } })
                      }
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Feed (mm/min)</label>
                    <input
                      type="number"
                      value={mc.machining.feed_rate}
                      onChange={(e) =>
                        setMc({ ...mc, machining: { ...mc.machining, feed_rate: Number(e.target.value) } })
                      }
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Depth/Pass</label>
                    <input
                      type="number"
                      step="0.2"
                      value={mc.machining.cutting_depth}
                      onChange={(e) =>
                        setMc({ ...mc, machining: { ...mc.machining, cutting_depth: Number(e.target.value) } })
                      }
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Safe Clearance</label>
                    <input
                      type="number"
                      value={mc.machining.safe_z}
                      onChange={(e) =>
                        setMc({ ...mc, machining: { ...mc.machining, safe_z: Number(e.target.value) } })
                      }
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Max RPM</label>
                    <input
                      type="number"
                      value={mc.max_spindle_rpm}
                      onChange={(e) => setMc({ ...mc, max_spindle_rpm: Number(e.target.value) })}
                      className="w-full studio-input px-2 py-1.5 text-xs font-mono-tech"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Travel X / Z</label>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        value={mc.travel_x}
                        onChange={(e) => setMc({ ...mc, travel_x: Number(e.target.value) })}
                        className="w-1/2 studio-input px-1.5 py-1.5 text-xs font-mono-tech"
                        title="Max X Travel"
                      />
                      <input
                        type="number"
                        value={mc.travel_z}
                        onChange={(e) => setMc({ ...mc, travel_z: Number(e.target.value) })}
                        className="w-1/2 studio-input px-1.5 py-1.5 text-xs font-mono-tech"
                        title="Max Z Travel"
                      />
                    </div>
                  </div>
                </div>

                {calcMetrics && (
                  <div className="pt-1 text-xs font-mono-tech text-[#26C6DA]">
                    Cutting Speed: {calcMetrics.recommended_vc_m_min} m/min · Est. Power: {calcMetrics.estimated_power_kw} kW
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Part Notes</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional notes about tolerances or surface finish..."
                  className="w-full studio-input px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Large 3D Raw Workpiece Preview */}
      <div className="flex-1 min-w-0 min-h-[380px] flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <div className="text-sm font-semibold">
            3D Raw Stock Preview —{" "}
            <span className="text-[#26C6DA]">
              {isLathe
                ? `Ø${latheBarDiameter} × ${latheBarLength} ${units} Round Bar`
                : `${mc.machining.stock_x} × ${mc.machining.stock_y} × ${mc.machining.stock_z} ${units} Block`}
            </span>
          </div>
          <div className="text-xs text-[var(--text-secondary)] hidden sm:block">
            {mc.material}
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <Viewport3D
            project={{ ...project, machine_config: mc }}
            cadData={cadData}
            cadLoading={cadLoading}
            mode="stock"
            stockOverride={{
              stock_x: mc.machining.stock_x,
              stock_y: mc.machining.stock_y,
              stock_z: mc.machining.stock_z,
              stock_diameter: mc.machining.stock_diameter,
            }}
          />
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Route,
  Trash2,
} from "lucide-react";
import { api } from "../../api/client";
import type { CadMeshPayload, CamOperation, Project } from "../../types/cnc";
import { Viewport3D } from "../viewport/Viewport3D";

interface Step3Props {
  project: Project;
  cadData: CadMeshPayload | null;
  machines: Record<string, any[]>;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

const OP_FRIENDLY_NAMES: Record<string, string> = {
  facing: "Face End / Flatten Top",
  turning: "Turn Outer Shape",
  grooving: "Cut Groove",
  drilling: "Drill Holes",
  threading: "Cut Threads",
  contour: "Cut Outer Shape",
  profile: "Cut Outer Profile",
  pocketing: "Cut Pocket",
  slotting: "Cut Slot",
  finishing: "Finishing Pass",
  engraving: "Engrave",
};

export const Step3ToolpathSim: React.FC<Step3Props> = ({
  project,
  cadData,
  machines,
  onProjectUpdated,
  notify,
}) => {
  const [ops, setOps] = useState<CamOperation[]>(project.operations);
  const [selectedOpId, setSelectedOpId] = useState<string>(project.operations[0]?.id ?? "");
  const [generating, setGenerating] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [progress, setProgress] = useState(0);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    setOps(project.operations);
    setSelectedOpId(project.operations[0]?.id ?? "");
    setPlaying(false);
    setProgress(0);
  }, [project.id, project.operations]);

  const isLathe = project.machine_config.machine_type === "lathe";
  const supportedOps: string[] =
    machines[project.machine_config.machine_type]?.[0]?.supported_operations ??
    (isLathe ? ["facing", "turning", "grooving", "drilling", "threading"] : ["facing", "pocketing", "contour", "drilling"]);

  const tp = project.toolpath_result;
  const segments = tp?.segments ?? [];
  const selectedOp = ops.find((o) => o.id === selectedOpId) ?? ops[0] ?? null;

  const { cumLengths, totalLen } = useMemo(() => {
    const arr: number[] = [0];
    let acc = 0;
    for (const s of segments) {
      const d = Math.hypot(s.end[0] - s.start[0], s.end[1] - s.start[1], s.end[2] - s.start[2]);
      acc += Math.max(0.1, d);
      arr.push(acc);
    }
    return { cumLengths: arr, totalLen: Math.max(1, acc) };
  }, [segments]);

  const currentPos = useMemo(() => {
    if (segments.length === 0) {
      return {
        pos: (isLathe ? [30, 0, 5] : [0, 0, project.machine_config.machining.safe_z]) as [number, number, number],
        segIdx: 0,
        seg: null,
      };
    }
    const targetD = progress * totalLen;
    let idx = cumLengths.findIndex((c) => c >= targetD) - 1;
    if (idx < 0) idx = 0;
    if (idx >= segments.length) idx = segments.length - 1;
    const s = segments[idx];
    const segStartD = cumLengths[idx];
    const segLen = Math.max(0.001, cumLengths[idx + 1] - segStartD);
    const t = Math.max(0, Math.min(1, (targetD - segStartD) / segLen));
    const px = s.start[0] + (s.end[0] - s.start[0]) * t;
    const py = s.start[1] + (s.end[1] - s.start[1]) * t;
    const pz = s.start[2] + (s.end[2] - s.start[2]) * t;
    return { pos: [px, py, pz] as [number, number, number], segIdx: idx, seg: s };
  }, [progress, segments, cumLengths, totalLen, isLathe, project.machine_config.machining.safe_z]);

  useEffect(() => {
    if (!playing || segments.length === 0) return;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setProgress((prev) => {
        const next = prev + dt * 0.05 * speed;
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, segments.length]);

  const addOperation = (opType: string) => {
    const newOp: CamOperation = {
      id: `op-${Date.now()}`,
      name: `${OP_FRIENDLY_NAMES[opType] ?? opType}`,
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
    setOps((prev) => [...prev, newOp]);
    setSelectedOpId(newOp.id);
  };

  const handleGenerateToolpath = async () => {
    setGenerating(true);
    try {
      await api.updateProject(project.id, { operations: ops });
      const updated = await api.generateCam(project.id);
      onProjectUpdated(updated);
      setProgress(0);
      notify(
        "Toolpath Ready",
        `Generated ${updated.toolpath_result?.segments?.length ?? 0} cutting moves. Press Play to preview!`,
        "success",
      );
    } catch (err: any) {
      notify("Toolpath Error", err.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  const totalSec = tp?.estimated_cycle_time_sec ?? 0;
  const estTimeLabel = `${Math.floor(totalSec / 60)}m ${Math.round(totalSec % 60)}s`;
  const hasErrors = tp?.warnings?.some((w) => w.severity === "error") ?? false;

  return (
    <div className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-4 sm:p-6 flex flex-col lg:flex-row gap-5 lg:overflow-hidden">
      {/* Left: Simple Toolpath & Simulation Controls */}
      <div className="w-full lg:w-[440px] xl:w-[470px] shrink-0 studio-card p-5 flex flex-col gap-5 lg:overflow-y-auto">
        <div>
          <h1 className="text-lg font-bold">Step 3: Toolpath & Simulation</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Choose what cuts to make, generate the toolpath, and watch the 3D simulation.
          </p>
        </div>

        {/* Operations List */}
        <div className="studio-subcard p-4 space-y-3">
          <div className="text-sm font-semibold">Cutting Steps</div>
          <div className="flex flex-wrap gap-1.5">
            {supportedOps.map((opT) => (
              <button
                key={opT}
                type="button"
                onClick={() => addOperation(opT)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-main)] hover:border-[#26C6DA] border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5 text-[#26C6DA]" />
                <span>{OP_FRIENDLY_NAMES[opT] ?? opT}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            {ops.length === 0 ? (
              <div className="text-xs text-[var(--text-secondary)] py-2">
                Click one of the buttons above to add a cutting step.
              </div>
            ) : (
              ops.map((op) => {
                const selected = selectedOp?.id === op.id;
                return (
                  <div
                    key={op.id}
                    onClick={() => setSelectedOpId(op.id)}
                    className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                      selected
                        ? "bg-[#26C6DA]/10 border-[#26C6DA]"
                        : "bg-[var(--bg-main)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <label
                      className="flex items-center gap-2.5 text-sm font-medium cursor-pointer flex-1 min-w-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={op.enabled}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) => (x.id === op.id ? { ...x, enabled: e.target.checked } : x)),
                          )
                        }
                        className="w-4 h-4 accent-[#26C6DA]"
                      />
                      <span className={`truncate ${op.enabled ? "" : "line-through opacity-55"}`}>
                        {op.name}
                      </span>
                    </label>
                    <span className="text-xs font-mono-tech text-[var(--text-secondary)] shrink-0">
                      {op.stepdown} mm/cut
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOps((prev) => prev.filter((x) => x.id !== op.id));
                      }}
                      className="text-[var(--text-secondary)] hover:text-red-400 p-1"
                      title="Remove step"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Generate Toolpath Button */}
        <button
          type="button"
          onClick={handleGenerateToolpath}
          disabled={generating || ops.filter((o) => o.enabled).length === 0}
          className="w-full studio-btn-primary py-3 px-4 text-sm flex items-center justify-center gap-2"
        >
          <Route className="w-4 h-4" />
          <span>{generating ? "Calculating Toolpath..." : "Generate Toolpath"}</span>
        </button>

        {/* Playback Controls */}
        <div className="studio-subcard p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">3D Simulation Player</span>
            <span className="text-xs font-mono-tech text-[#26C6DA]">{Math.round(progress * 100)}%</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={segments.length === 0}
              className="flex-1 studio-btn-primary py-2.5 px-4 text-sm flex items-center justify-center gap-2"
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{playing ? "Pause" : "Play Simulation"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProgress(0);
                setPlaying(true);
              }}
              disabled={segments.length === 0}
              className="studio-btn-secondary py-2.5 px-3.5 text-sm flex items-center gap-1.5"
              title="Restart simulation from beginning"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart</span>
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={1}
            step={0.002}
            value={progress}
            disabled={segments.length === 0}
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number(e.target.value));
            }}
            className="w-full accent-[#26C6DA]"
          />

          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Playback Speed:</span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 5].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`px-2.5 py-1 rounded-md border font-mono-tech ${
                    speed === sp
                      ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA] font-semibold"
                      : "bg-[var(--bg-main)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Simple Time & Safety Summary */}
        {tp && (
          <div className="studio-subcard p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Clock className="w-4 h-4 text-[#26C6DA]" /> Estimated Machining Time
              </span>
              <span className="font-mono-tech font-semibold text-[#26C6DA]">{estTimeLabel}</span>
            </div>

            {tp.warnings.length === 0 ? (
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Looks good! No collisions or machine limit problems found.</span>
              </div>
            ) : (
              <div
                className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                  hasErrors
                    ? "bg-red-500/10 border-red-500/35 text-red-300"
                    : "bg-amber-500/10 border-amber-500/35 text-amber-300"
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  {tp.warnings.map((w, i) => (
                    <div key={i}>{w.message}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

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
              {selectedOp && (
                <div className="studio-subcard p-3 space-y-2.5">
                  <div className="font-semibold text-[#26C6DA]">
                    Edit Selected Step: {selectedOp.name}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Depth per Pass (mm)
                      </label>
                      <input
                        type="number"
                        step="0.2"
                        value={selectedOp.stepdown}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) =>
                              x.id === selectedOp.id ? { ...x, stepdown: Number(e.target.value) } : x,
                            ),
                          )
                        }
                        className="w-full studio-input px-2 py-1.5 font-mono-tech"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Total Cut Depth (mm)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={selectedOp.target_depth}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) =>
                              x.id === selectedOp.id ? { ...x, target_depth: Number(e.target.value) } : x,
                            ),
                          )
                        }
                        className="w-full studio-input px-2 py-1.5 font-mono-tech"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Tool Diameter (mm)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={selectedOp.tool.diameter}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) =>
                              x.id === selectedOp.id
                                ? { ...x, tool: { ...x.tool, diameter: Number(e.target.value) } }
                                : x,
                            ),
                          )
                        }
                        className="w-full studio-input px-2 py-1.5 font-mono-tech"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Spindle Speed (RPM)
                      </label>
                      <input
                        type="number"
                        value={selectedOp.spindle_speed}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) =>
                              x.id === selectedOp.id ? { ...x, spindle_speed: Number(e.target.value) } : x,
                            ),
                          )
                        }
                        className="w-full studio-input px-2 py-1.5 font-mono-tech"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Feed Speed (mm/min)
                      </label>
                      <input
                        type="number"
                        value={selectedOp.feed_rate}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) =>
                              x.id === selectedOp.id ? { ...x, feed_rate: Number(e.target.value) } : x,
                            ),
                          )
                        }
                        className="w-full studio-input px-2 py-1.5 font-mono-tech"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Step-over (%)
                      </label>
                      <input
                        type="number"
                        value={selectedOp.stepover_pct}
                        onChange={(e) =>
                          setOps((prev) =>
                            prev.map((x) =>
                              x.id === selectedOp.id ? { ...x, stepover_pct: Number(e.target.value) } : x,
                            ),
                          )
                        }
                        className="w-full studio-input px-2 py-1.5 font-mono-tech"
                      />
                    </div>
                  </div>
                </div>
              )}

              {tp && (
                <div className="studio-subcard p-3 space-y-2 font-mono-tech">
                  <div className="font-semibold text-[#26C6DA] font-sans">Detailed Toolpath Stats</div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Cutting Distance</span>
                    <span>{tp.total_cut_distance_mm} mm</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Fast Move Distance</span>
                    <span>{tp.total_rapid_distance_mm} mm</span>
                  </div>
                  <div className="pt-1 border-t border-[var(--border-subtle)] space-y-1">
                    {tp.operation_stats.map((st) => (
                      <div key={st.op_id} className="flex justify-between text-[11px]">
                        <span className="truncate max-w-[180px]">{st.name}</span>
                        <span className="text-[var(--text-secondary)]">
                          {st.segment_count} moves · {st.estimated_time_sec}s
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Large 3D Simulation Preview */}
      <div className="flex-1 min-w-0 min-h-[380px] flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-sm font-semibold">
            3D Toolpath & Simulation —{" "}
            <span className="text-[#26C6DA]">
              {currentPos.seg?.op_name ?? (segments.length > 0 ? "Ready to Play" : "Click Generate Toolpath")}
            </span>
          </div>
          <div className="text-xs font-mono-tech text-[var(--text-secondary)]">
            {isLathe
              ? `Ø ${(currentPos.pos[0] * 2).toFixed(1)} · Z ${currentPos.pos[2].toFixed(1)} ${project.units}`
              : `X ${currentPos.pos[0].toFixed(1)} · Y ${currentPos.pos[1].toFixed(1)} · Z ${currentPos.pos[2].toFixed(1)} ${project.units}`}
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <Viewport3D
            project={project}
            cadData={cadData}
            mode="simulation"
            simToolPos={currentPos.pos}
            simSegIdx={currentPos.segIdx}
            emptyMessage={
              segments.length === 0
                ? 'Click "Generate Toolpath" on the left to create and preview your cutting path.'
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import { api } from "../../api/client";
import type { Project, SectionId } from "../../types/cnc";

interface MachiningSimulationViewProps {
  project: Project;
  onProjectUpdated: (p: Project) => void;
  onNavigate: (s: SectionId) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const MachiningSimulationView: React.FC<MachiningSimulationViewProps> = ({
  project,
  onProjectUpdated,
  onNavigate,
  notify,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const toolGroupRef = useRef<THREE.Group | null>(null);
  const spindleBitRef = useRef<THREE.Mesh | null>(null);
  const stockCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stockDispTexRef = useRef<THREE.CanvasTexture | null>(null);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [progress, setProgress] = useState(0);
  const [showTelemetry, setShowTelemetry] = useState(true);

  const tp = project.toolpath_result;
  const segments = tp?.segments ?? [];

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
      return { pos: [0, 0, project.machine_config.machining.safe_z], segIdx: 0, seg: null };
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
    return { pos: [px, py, pz], segIdx: idx, seg: s };
  }, [progress, segments, cumLengths, totalLen]);

  useEffect(() => {
    if (!playing || segments.length === 0) return;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setProgress((prev) => {
        const next = prev + dt * 0.045 * speed;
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

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B0E13");
    const w = el.clientWidth || 800;
    const h = el.clientHeight || 500;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 4000);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    scene.add(new THREE.AmbientLight("#b9cde0", 0.85));
    const key = new THREE.DirectionalLight("#ffffff", 1.3);
    key.position.set(220, 340, 220);
    scene.add(key);
    const fill = new THREE.DirectionalLight("#4285F4", 0.5);
    fill.position.set(-180, 120, -180);
    scene.add(fill);

    const grid = new THREE.GridHelper(600, 30, "#26C6DA", "#1B2430");
    (grid.material as THREE.Material).opacity = 0.25;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const sx = project.machine_config.machining.stock_x || 166;
    const sy = project.machine_config.machining.stock_y || 106;
    const sz = project.machine_config.machining.stock_z || 14;

    if (project.machine_config.machine_type === "lathe") {
      const sd = project.machine_config.machining.stock_diameter || 52;
      const cylGeo = new THREE.CylinderGeometry(sd / 2, sd / 2, sx, 48);
      cylGeo.rotateZ(Math.PI / 2);
      const cylMat = new THREE.MeshStandardMaterial({ color: "#8E9BAA", metalness: 0.78, roughness: 0.3, transparent: true, opacity: 0.45 });
      const cyl = new THREE.Mesh(cylGeo, cylMat);
      cyl.position.set(-sx / 2, 0, 0);
      scene.add(cyl);
      controls.target.set(-sx / 2, 0, 0);
      camera.position.set(-sx / 2 + 120, 90, 140);
    } else {
      const sideGeo = new THREE.BoxGeometry(sx, sz, sy);
      const sideMat = new THREE.MeshStandardMaterial({ color: "#687687", metalness: 0.65, roughness: 0.42, transparent: true, opacity: 0.35 });
      const stockBox = new THREE.Mesh(sideGeo, sideMat);
      stockBox.position.set(sx / 2, -sz / 2, -sy / 2);
      scene.add(stockBox);

      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      stockCanvasRef.current = canvas;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 256, 256);

      const dispTex = new THREE.CanvasTexture(canvas);
      stockDispTexRef.current = dispTex;
      const topGeo = new THREE.PlaneGeometry(sx, sy, 128, 128);
      topGeo.rotateX(-Math.PI / 2);
      const topMat = new THREE.MeshStandardMaterial({
        color: "#A8B5C4",
        metalness: 0.75,
        roughness: 0.28,
        displacementMap: dispTex,
        displacementScale: sz,
      });
      const topPlane = new THREE.Mesh(topGeo, topMat);
      topPlane.position.set(sx / 2, -sz, -sy / 2);
      scene.add(topPlane);

      controls.target.set(sx / 2, -sz / 2, -sy / 2);
      camera.position.set(sx * 1.25, 130, sy * 1.1);
    }
    controls.update();

    const buckets: Record<string, number[]> = { rapid: [], cut: [], plunge: [], retract: [] };
    segments.forEach((s) => {
      buckets[s.move_type]?.push(s.start[0], s.start[2], -s.start[1], s.end[0], s.end[2], -s.end[1]);
    });
    const colorMap: Record<string, string> = {
      rapid: "#F59E0B",
      cut: "#26C6DA",
      plunge: "#4285F4",
      retract: "#10B981",
    };
    Object.entries(buckets).forEach(([k, pts]) => {
      if (pts.length < 6) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      scene.add(
        new THREE.LineSegments(
          g,
          new THREE.LineBasicMaterial({ color: colorMap[k], transparent: true, opacity: k === "rapid" ? 0.45 : 0.85 }),
        ),
      );
    });

    const toolGroup = new THREE.Group();
    const td = Math.max(2, project.machine_config.tool.diameter);
    const fl = Math.max(12, project.machine_config.tool.flute_length);
    const cutter = new THREE.Mesh(
      new THREE.CylinderGeometry(td / 2, td / 2, fl, 24),
      new THREE.MeshStandardMaterial({ color: "#26C6DA", metalness: 0.85, roughness: 0.2 }),
    );
    cutter.position.y = fl / 2;
    spindleBitRef.current = cutter;
    toolGroup.add(cutter);

    const holder = new THREE.Mesh(
      new THREE.CylinderGeometry(td * 1.4, td * 0.9, 24, 24),
      new THREE.MeshStandardMaterial({ color: "#2D3748", metalness: 0.8, roughness: 0.35 }),
    );
    holder.position.y = fl + 12;
    toolGroup.add(holder);

    scene.add(toolGroup);
    toolGroupRef.current = toolGroup;

    const ro = new ResizeObserver(() => {
      const nw = el.clientWidth;
      const nh = el.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(el);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (spindleBitRef.current) {
        spindleBitRef.current.rotation.y += 0.35;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
    };
  }, [project.id, segments]);

  useEffect(() => {
    const tg = toolGroupRef.current;
    if (tg) {
      const [px, py, pz] = currentPos.pos;
      tg.position.set(px, pz, -py);
    }

    const canvas = stockCanvasRef.current;
    const dispTex = stockDispTexRef.current;
    if (canvas && dispTex && project.machine_config.machine_type !== "lathe") {
      const ctx = canvas.getContext("2d")!;
      const sx = project.machine_config.machining.stock_x || 166;
      const sy = project.machine_config.machining.stock_y || 106;
      const sz = project.machine_config.machining.stock_z || 14;
      const td = Math.max(2, project.machine_config.tool.diameter);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 256, 256);

      const maxIdx = currentPos.segIdx;
      ctx.lineCap = "round";
      for (let i = 0; i <= maxIdx && i < segments.length; i++) {
        const s = segments[i];
        if (s.move_type === "rapid" || s.move_type === "retract") continue;
        const zDepth = Math.max(0, Math.min(sz, -Math.min(s.start[2], s.end[2])));
        const gray = Math.max(0, Math.min(255, Math.round(255 * (1 - zDepth / sz))));
        ctx.strokeStyle = `rgb(${gray},${gray},${gray})`;
        ctx.lineWidth = Math.max(3, (td / sx) * 256);
        ctx.beginPath();
        ctx.moveTo((s.start[0] / sx) * 256, ((sy - s.start[1]) / sy) * 256);
        ctx.lineTo((s.end[0] / sx) * 256, ((sy - s.end[1]) / sy) * 256);
        ctx.stroke();
      }
      dispTex.needsUpdate = true;
    }
  }, [currentPos, segments]);

  const totalSec = tp?.estimated_cycle_time_sec ?? 0;
  const remSec = Math.max(0, Math.round(totalSec * (1 - progress)));

  const generateIfNeeded = async () => {
    try {
      const updated = await api.generateCam(project.id);
      onProjectUpdated(updated);
      notify("Toolpath Loaded", "Ready for 3D machining simulation.", "success");
    } catch (err: any) {
      notify("CAM Error", err.message, "error");
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0E13] overflow-hidden">
      {/* Simulation Transport Controls */}
      <div className="min-h-12 py-1.5 shrink-0 cad-toolbar px-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setPlaying((p) => !p)}
            disabled={segments.length === 0}
            className="px-3 py-1.5 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? "Pause" : "Play"}</span>
          </button>
          <button
            onClick={() => {
              setPlaying(false);
              setProgress(0);
            }}
            className="px-2.5 py-1.5 rounded bg-[#151C26] border border-[#263244] text-xs text-[#EDF3FA] flex items-center gap-1"
          >
            <Square className="w-3 h-3" /> Stop
          </button>
          <button
            onClick={() => {
              setProgress(0);
              setPlaying(true);
            }}
            disabled={segments.length === 0}
            className="px-2.5 py-1.5 rounded bg-[#151C26] border border-[#263244] text-xs text-[#EDF3FA] flex items-center gap-1 disabled:opacity-40"
          >
            <RotateCcw className="w-3 h-3" /> Restart
          </button>

          <span className="h-4 w-px bg-[#242E3D] mx-0.5 hidden sm:inline" />

          <div className="flex items-center gap-1">
            {[0.5, 1, 2, 5, 10].map((sp) => (
              <button
                key={sp}
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded text-[11px] font-mono-tech border ${
                  speed === sp
                    ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]"
                    : "bg-[#151C26] border-[#263244] text-[#929EAD]"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        {/* Timeline Scrubber */}
        <div className="flex-1 min-w-[180px] max-w-md flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={1}
            step={0.002}
            value={progress}
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number(e.target.value));
            }}
            className="flex-1 accent-[#26C6DA]"
          />
          <span className="text-xs font-mono-tech text-[#26C6DA] w-10 text-right">
            {Math.round(progress * 100)}%
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onNavigate("gcode-editor")}
            className="px-3 py-1.5 rounded bg-[#1B2430] border border-[#2C394B] hover:border-[#26C6DA] text-xs text-[#EDF3FA] flex items-center gap-1.5"
          >
            <Code2 className="w-3.5 h-3.5 text-[#26C6DA]" />
            <span>G-code</span>
          </button>
          <button
            onClick={() => setShowTelemetry((v) => !v)}
            className={`p-1.5 rounded border ${showTelemetry ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Simulation Telemetry"
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split: 3D Simulation + Telemetry/Collision Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 relative min-w-0 overflow-hidden">
          <div ref={mountRef} className="w-full h-full" />

          {segments.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0B0E13]/80">
              <div className="cad-panel rounded p-6 text-center space-y-3">
                <div className="text-sm font-semibold text-[#EDF3FA]">No Computed Toolpath Available</div>
                <button
                  onClick={generateIfNeeded}
                  className="px-4 py-2 rounded bg-[#26C6DA] text-[#0B0E13] text-xs font-semibold"
                >
                  Compute CAM Toolpaths Now
                </button>
              </div>
            </div>
          )}

          {/* Live CNC Machine DRO Overlay */}
          <div className="absolute top-3 left-3 bg-[#10151D]/92 border border-[#26C6DA]/40 rounded p-2.5 font-mono-tech text-[11px] space-y-1 min-w-[165px] max-w-[calc(100%-24px)] shadow-lg">
            <div className="text-[9.5px] uppercase text-[#26C6DA] tracking-wider">MACHINE DRO ({project.machine_config.wcs})</div>
            <div className="flex justify-between gap-4">
              <span className="text-[#929EAD]">X</span>
              <span className="text-[#EDF3FA]">{currentPos.pos[0].toFixed(3)} mm</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#929EAD]">Y</span>
              <span className="text-[#EDF3FA]">{currentPos.pos[1].toFixed(3)} mm</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#929EAD]">Z</span>
              <span className="text-[#26C6DA]">{currentPos.pos[2].toFixed(3)} mm</span>
            </div>
            <div className="pt-1 border-t border-[#222C3A] flex justify-between text-[10.5px]">
              <span>S{currentPos.seg?.spindle_rpm ?? project.machine_config.machining.spindle_speed}</span>
              <span>F{currentPos.seg?.feed ?? project.machine_config.machining.feed_rate}</span>
            </div>
          </div>
        </div>

        {/* Right Operation & Collision Inspection Panel */}
        {showTelemetry && (
          <aside className="w-64 xl:w-80 shrink-0 bg-[#10151D] border-l border-[#222C3A] p-3.5 flex flex-col gap-3.5 overflow-y-auto">
            <div className="cad-panel rounded p-3 space-y-2 text-xs">
              <div className="cad-section-label">Simulation Telemetry</div>
              <div className="flex justify-between gap-2">
                <span className="text-[#929EAD]">Operation</span>
                <span className="text-[#26C6DA] font-medium text-right truncate max-w-[140px]">
                  {currentPos.seg?.op_name ?? "Idle"}
                </span>
              </div>
              <div className="flex justify-between font-mono-tech">
                <span className="text-[#929EAD]">Move Type</span>
                <span className="uppercase text-[#EDF3FA]">{currentPos.seg?.move_type ?? "—"}</span>
              </div>
              <div className="flex justify-between font-mono-tech">
                <span className="text-[#929EAD]">Remaining</span>
                <span className="text-[#EDF3FA]">
                  {Math.floor(remSec / 60)}m {remSec % 60}s
                </span>
              </div>
              <div className="flex justify-between font-mono-tech">
                <span className="text-[#929EAD]">Progress</span>
                <span className="text-[#26C6DA]">
                  {currentPos.segIdx + 1} / {segments.length}
                </span>
              </div>
            </div>

            <div className="cad-panel rounded p-3 space-y-2">
              <div className="cad-section-label">Toolpath Color Legend</div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tech">
                <div className="text-[#26C6DA]">■ Cutting Feed</div>
                <div className="text-[#F59E0B]">■ Rapid G00</div>
                <div className="text-[#4285F4]">■ Plunge Entry</div>
                <div className="text-emerald-400">■ Safe Retract</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="cad-section-label">Collision & Travel Limit Checks</div>
              {!tp || tp.warnings.length === 0 ? (
                <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-400 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Verified: No rapid-in-stock collisions, travel limit breaches, or tool incompatibilities found.
                  </span>
                </div>
              ) : (
                tp.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded border text-xs flex items-start gap-2 ${
                      w.severity === "error"
                        ? "bg-red-500/10 border-red-500/40 text-red-300"
                        : "bg-amber-500/10 border-amber-500/40 text-amber-300"
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-mono-tech font-semibold text-[11px]">{w.code}</div>
                      <div className="mt-0.5">{w.message}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

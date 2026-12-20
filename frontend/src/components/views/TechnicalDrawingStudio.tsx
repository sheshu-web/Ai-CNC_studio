import React, { useEffect, useState } from "react";
import { Download, PanelRight, ZoomIn, ZoomOut } from "lucide-react";
import { api } from "../../api/client";
import type { EngineeringDrawingData, Project } from "../../types/cnc";

interface TechnicalDrawingStudioProps {
  project: Project;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

type DrawingTool = "select" | "linear" | "diameter" | "radius" | "angle" | "note" | "centerline";

export const TechnicalDrawingStudio: React.FC<TechnicalDrawingStudioProps> = ({
  project,
  onProjectUpdated,
  notify,
}) => {
  const [drawing, setDrawing] = useState<EngineeringDrawingData | null>(null);
  const [activeTool, setActiveTool] = useState<DrawingTool>("select");
  const [zoom, setZoom] = useState(1);
  const [showSection, setShowSection] = useState(true);
  const [showHidden, setShowHidden] = useState(true);
  const [showSchedule, setShowSchedule] = useState(true);
  const [noteInput, setNoteInput] = useState("");
  const [pendingPt, setPendingPt] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    api
      .getDrawing(project.id)
      .then(setDrawing)
      .catch((err) => notify("Drawing Error", err.message, "error"));
  }, [project.id, project.dimensions, project.part_template]);

  const handleSvgClick = async (e: React.MouseEvent<SVGSVGElement>) => {
    if (activeTool === "select") return;
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * 1000;
    const vy = ((e.clientY - rect.top) / rect.height) * 660;

    if (activeTool === "note") {
      const txt = noteInput.trim() || "INSPECT TOLERANCE ±0.05";
      const next = [...project.custom_annotations, { id: `ann-${Date.now()}`, tool: "note", x: vx, y: vy, text: txt }];
      const updated = await api.updateProject(project.id, { custom_annotations: next });
      onProjectUpdated(updated);
      setNoteInput("");
      return;
    }

    if (!pendingPt) {
      setPendingPt({ x: vx, y: vy });
    } else {
      const dist = Math.hypot(vx - pendingPt.x, vy - pendingPt.y);
      const label =
        activeTool === "diameter"
          ? `Ø${(dist * 0.4).toFixed(1)}`
          : activeTool === "radius"
            ? `R${(dist * 0.4).toFixed(1)}`
            : activeTool === "angle"
              ? `${Math.abs((Math.atan2(vy - pendingPt.y, vx - pendingPt.x) * 180) / Math.PI).toFixed(1)}°`
              : `${(dist * 0.4).toFixed(1)} ${project.units}`;
      const next = [
        ...project.custom_annotations,
        { id: `ann-${Date.now()}`, tool: activeTool, x1: pendingPt.x, y1: pendingPt.y, x2: vx, y2: vy, text: label },
      ];
      setPendingPt(null);
      const updated = await api.updateProject(project.id, { custom_annotations: next });
      onProjectUpdated(updated);
    }
  };

  const clearAnnotations = async () => {
    const updated = await api.updateProject(project.id, { custom_annotations: [] });
    onProjectUpdated(updated);
    notify("Annotations Cleared", "Custom drawing markups removed.", "info");
  };

  const lx = drawing?.bounds.lx || 160;
  const wy = drawing?.bounds.wy || 100;
  const hz = drawing?.bounds.hz || 12;

  const scale = Math.min(260 / Math.max(lx, 40), 170 / Math.max(wy, 40), 2.2);
  const topOx = 95;
  const topOy = 65;
  const frontOx = 95;
  const frontOy = topOy + wy * scale + 75;
  const sideOx = frontOx + lx * scale + 70;
  const sideOy = frontOy;

  const isoCx = 760;
  const isoCy = 185;
  const isoS = Math.min(1.15, scale * 0.68);
  const isoPt = (x: number, y: number, z: number): [number, number] => [
    isoCx + (x - lx / 2 - (y - wy / 2)) * 0.866 * isoS,
    isoCy + (x - lx / 2 + (y - wy / 2)) * 0.5 * isoS - z * isoS,
  ];

  return (
    <div className="h-full flex flex-col bg-[#0B0E13] overflow-hidden">
      {/* Grouped Drafting Toolbar */}
      <div className="min-h-11 py-1.5 shrink-0 cad-toolbar px-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="cad-section-label mr-1 hidden sm:inline">DRAFTING</span>
          {(
            [
              { id: "select", label: "Inspect" },
              { id: "linear", label: "Linear" },
              { id: "diameter", label: "Ø Diam" },
              { id: "radius", label: "R Radius" },
              { id: "angle", label: "Angle" },
              { id: "centerline", label: "Center Line" },
              { id: "note", label: "Note" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTool(t.id);
                setPendingPt(null);
              }}
              className={`px-2 py-1 rounded border text-[11px] transition-colors ${
                activeTool === t.id
                  ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]"
                  : "bg-[#151C26] border-[#263244] text-[#929EAD] hover:text-[#EDF3FA]"
              }`}
            >
              {t.label}
            </button>
          ))}
          {activeTool === "note" && (
            <input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Note text..."
              className="cad-input px-2 py-0.5 text-xs w-36"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setShowSection((s) => !s)}
            className={`px-2 py-1 rounded border text-[11px] ${
              showSection ? "bg-[#1B2430] border-[#26C6DA]/50 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"
            }`}
          >
            Section A-A
          </button>
          <button
            onClick={() => setShowHidden((s) => !s)}
            className={`px-2 py-1 rounded border text-[11px] ${
              showHidden ? "bg-[#1B2430] border-[#4285F4]/50 text-[#4285F4]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"
            }`}
          >
            Hidden Lines
          </button>
          <span className="h-4 w-px bg-[#242E3D] mx-0.5" />
          <button onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))} className="p-1.5 rounded bg-[#151C26] border border-[#263244]">
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono-tech w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom((z) => Math.min(2.0, z + 0.15))} className="p-1.5 rounded bg-[#151C26] border border-[#263244]">
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {project.custom_annotations.length > 0 && (
            <button onClick={clearAnnotations} className="px-2 py-1 rounded bg-[#151C26] border border-red-500/40 text-[11px] text-red-400">
              Clear Markups
            </button>
          )}
          <span className="h-4 w-px bg-[#242E3D] mx-0.5" />
          <button
            onClick={() => api.downloadExport(project.id, "dxf", `${project.id}.dxf`).catch((e) => notify("DXF Export", e.message, "error"))}
            className="px-2.5 py-1 rounded bg-[#1B2430] hover:bg-[#26C6DA] hover:text-[#0B0E13] border border-[#2C394B] text-[11px] font-medium flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> DXF
          </button>
          <button
            onClick={() => api.downloadExport(project.id, "pdf", `${project.id}.pdf`).catch((e) => notify("PDF Export", e.message, "error"))}
            className="px-2.5 py-1 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-[11px] font-semibold flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> PDF
          </button>
          <button
            onClick={() => setShowSchedule((s) => !s)}
            className={`p-1.5 rounded border text-xs ${showSchedule ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Hole & Spec Schedule"
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split: Blueprint Canvas + Hole Schedule Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-auto p-4 flex items-center justify-center cad-grid-bg">
          {!drawing ? (
            <div className="text-xs font-mono-tech text-[#929EAD]">GENERATING ORTHOGRAPHIC PROJECTIONS...</div>
          ) : (
            <svg
              viewBox="0 0 1000 660"
              onClick={handleSvgClick}
              style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
              className="w-full max-w-[1120px] bg-[#0F141C] border border-[#2A3544] shadow-2xl transition-transform cursor-crosshair select-none"
            >
              <rect x="14" y="14" width="972" height="632" fill="none" stroke="#26C6DA" strokeWidth="1.2" />
              <rect x="20" y="20" width="960" height="620" fill="none" stroke="#243040" strokeWidth="0.8" />

              {/* Zone Reference Ticks */}
              {["A", "B", "C", "D"].map((lbl, idx) => (
                <text key={lbl} x="16" y={100 + idx * 155} fill="#4A5A6E" fontSize="8" fontFamily="IBM Plex Mono">
                  {lbl}
                </text>
              ))}
              {["1", "2", "3", "4"].map((lbl, idx) => (
                <text key={lbl} x={140 + idx * 240} y="29" fill="#4A5A6E" fontSize="8" fontFamily="IBM Plex Mono">
                  {lbl}
                </text>
              ))}

              <text x={topOx} y={topOy - 18} fill="#26C6DA" fontSize="11" fontFamily="IBM Plex Mono" fontWeight="600">
                TOP VIEW (PLAN) — {lx.toFixed(1)} × {wy.toFixed(1)} {drawing.units}
              </text>
              <text x={frontOx} y={frontOy - 16} fill="#26C6DA" fontSize="11" fontFamily="IBM Plex Mono" fontWeight="600">
                FRONT VIEW (ELEVATION) — THICKNESS {hz.toFixed(1)} {drawing.units}
              </text>
              <text x={sideOx} y={sideOy - 16} fill="#26C6DA" fontSize="11" fontFamily="IBM Plex Mono" fontWeight="600">
                RIGHT SIDE VIEW
              </text>
              <text x={isoCx - 80} y="55" fill="#26C6DA" fontSize="11" fontFamily="IBM Plex Mono" fontWeight="600">
                ISOMETRIC REFERENCE (NTS)
              </text>

              {/* TOP VIEW */}
              <g transform={`translate(${topOx}, ${topOy})`}>
                {drawing.top_lines.map((l, i) => (
                  <line
                    key={`tl-${i}`}
                    x1={l.x1 * scale}
                    y1={(wy - l.y1) * scale}
                    x2={l.x2 * scale}
                    y2={(wy - l.y2) * scale}
                    stroke="#EDF3FA"
                    strokeWidth="1.6"
                  />
                ))}
                {drawing.circles
                  .filter((c) => c.view === "top")
                  .map((c, i) => {
                    const cy = (wy - c.cy) * scale;
                    if (c.kind === "arc") {
                      const r = c.r * scale;
                      const a0 = ((c.start_angle ?? 0) * Math.PI) / 180;
                      const a1 = ((c.end_angle ?? 90) * Math.PI) / 180;
                      const x1 = c.cx * scale + r * Math.cos(a0);
                      const y1 = cy - r * Math.sin(a0);
                      const x2 = c.cx * scale + r * Math.cos(a1);
                      const y2 = cy - r * Math.sin(a1);
                      return (
                        <path
                          key={`tc-${i}`}
                          d={`M ${x1} ${y1} A ${r} ${r} 0 0 0 ${x2} ${y2}`}
                          fill="none"
                          stroke="#EDF3FA"
                          strokeWidth="1.6"
                        />
                      );
                    }
                    return (
                      <circle
                        key={`tc-${i}`}
                        cx={c.cx * scale}
                        cy={cy}
                        r={c.r * scale}
                        fill="none"
                        stroke={c.kind === "center" ? "#4285F4" : "#EDF3FA"}
                        strokeWidth={c.kind === "center" ? "0.9" : "1.5"}
                        strokeDasharray={c.kind === "center" ? "6 3 2 3" : undefined}
                      />
                    );
                  })}
                {drawing.center_lines
                  .filter((c) => c.view === "top")
                  .map((c, i) => (
                    <line
                      key={`tcl-${i}`}
                      x1={c.x1 * scale}
                      y1={(wy - c.y1) * scale}
                      x2={c.x2 * scale}
                      y2={(wy - c.y2) * scale}
                      stroke="#4285F4"
                      strokeWidth="0.85"
                      strokeDasharray="8 3 2 3"
                    />
                  ))}

                {showSection && (
                  <g>
                    <line
                      x1={-18}
                      y1={(wy - drawing.section_cut.y) * scale}
                      x2={lx * scale + 18}
                      y2={(wy - drawing.section_cut.y) * scale}
                      stroke="#F59E0B"
                      strokeWidth="1.2"
                      strokeDasharray="10 3 2 3"
                    />
                    <text x={-28} y={(wy - drawing.section_cut.y) * scale + 4} fill="#F59E0B" fontSize="10" fontFamily="IBM Plex Mono">
                      A
                    </text>
                    <text x={lx * scale + 22} y={(wy - drawing.section_cut.y) * scale + 4} fill="#F59E0B" fontSize="10" fontFamily="IBM Plex Mono">
                      A
                    </text>
                  </g>
                )}

                <g stroke="#26C6DA" strokeWidth="0.9" fill="#26C6DA" fontFamily="IBM Plex Mono" fontSize="10">
                  <line x1={0} y1={wy * scale + 22} x2={lx * scale} y2={wy * scale + 22} />
                  <line x1={0} y1={wy * scale + 4} x2={0} y2={wy * scale + 26} strokeOpacity="0.5" />
                  <line x1={lx * scale} y1={wy * scale + 4} x2={lx * scale} y2={wy * scale + 26} strokeOpacity="0.5" />
                  <text x={(lx * scale) / 2} y={wy * scale + 35} textAnchor="middle" stroke="none">
                    {lx.toFixed(2)} {drawing.units}
                  </text>

                  <line x1={lx * scale + 24} y1={0} x2={lx * scale + 24} y2={wy * scale} />
                  <line x1={lx * scale + 4} y1={0} x2={lx * scale + 28} y2={0} strokeOpacity="0.5" />
                  <line x1={lx * scale + 4} y1={wy * scale} x2={lx * scale + 28} y2={wy * scale} strokeOpacity="0.5" />
                  <text x={lx * scale + 32} y={(wy * scale) / 2 + 3} stroke="none">
                    {wy.toFixed(2)}
                  </text>
                </g>

                {drawing.holes.length > 0 && (
                  <g>
                    <line
                      x1={drawing.holes[0].x * scale}
                      y1={(wy - drawing.holes[0].y) * scale}
                      x2={drawing.holes[0].x * scale - 24}
                      y2={(wy - drawing.holes[0].y) * scale - 26}
                      stroke="#26C6DA"
                      strokeWidth="0.9"
                    />
                    <text
                      x={drawing.holes[0].x * scale - 26}
                      y={(wy - drawing.holes[0].y) * scale - 30}
                      textAnchor="end"
                      fill="#26C6DA"
                      fontSize="10"
                      fontFamily="IBM Plex Mono"
                    >
                      {drawing.holes.length}× Ø{drawing.holes[0].diameter.toFixed(1)} {drawing.holes[0].through ? "THRU" : ""}
                    </text>
                  </g>
                )}
              </g>

              {/* FRONT VIEW */}
              <g transform={`translate(${frontOx}, ${frontOy})`}>
                {drawing.front_lines.map((l, i) => (
                  <line
                    key={`fl-${i}`}
                    x1={l.x1 * scale}
                    y1={(hz - l.y1) * scale}
                    x2={l.x2 * scale}
                    y2={(hz - l.y2) * scale}
                    stroke="#EDF3FA"
                    strokeWidth="1.6"
                  />
                ))}
                {showHidden &&
                  drawing.hidden_lines
                    .filter((h) => h.view === "front")
                    .map((h, i) => (
                      <line
                        key={`fhl-${i}`}
                        x1={h.x1 * scale}
                        y1={(hz - h.y1) * scale}
                        x2={h.x2 * scale}
                        y2={(hz - h.y2) * scale}
                        stroke="#929EAD"
                        strokeWidth="1"
                        strokeDasharray="4 3"
                      />
                    ))}
                {drawing.center_lines
                  .filter((c) => c.view === "front")
                  .map((c, i) => (
                    <line
                      key={`fcl-${i}`}
                      x1={c.x1 * scale}
                      y1={(hz - c.y1) * scale}
                      x2={c.x2 * scale}
                      y2={(hz - c.y2) * scale}
                      stroke="#4285F4"
                      strokeWidth="0.85"
                      strokeDasharray="6 3 2 3"
                    />
                  ))}
                <line x1={lx * scale + 18} y1={0} x2={lx * scale + 18} y2={hz * scale} stroke="#26C6DA" strokeWidth="0.9" />
                <text x={lx * scale + 24} y={(hz * scale) / 2 + 4} fill="#26C6DA" fontSize="10" fontFamily="IBM Plex Mono">
                  {hz.toFixed(2)}
                </text>
              </g>

              {/* SIDE VIEW */}
              <g transform={`translate(${sideOx}, ${sideOy})`}>
                {drawing.side_lines.map((l, i) => (
                  <line
                    key={`sl-${i}`}
                    x1={l.x1 * scale}
                    y1={(hz - l.y1) * scale}
                    x2={l.x2 * scale}
                    y2={(hz - l.y2) * scale}
                    stroke="#EDF3FA"
                    strokeWidth="1.6"
                  />
                ))}
                {showHidden &&
                  drawing.hidden_lines
                    .filter((h) => h.view === "side")
                    .map((h, i) => (
                      <line
                        key={`shl-${i}`}
                        x1={h.x1 * scale}
                        y1={(hz - h.y1) * scale}
                        x2={h.x2 * scale}
                        y2={(hz - h.y2) * scale}
                        stroke="#929EAD"
                        strokeWidth="1"
                        strokeDasharray="4 3"
                      />
                    ))}
              </g>

              {/* ISOMETRIC */}
              <g>
                {(() => {
                  const p000 = isoPt(0, 0, 0);
                  const p100 = isoPt(lx, 0, 0);
                  const p110 = isoPt(lx, wy, 0);
                  const p010 = isoPt(0, wy, 0);
                  const p001 = isoPt(0, 0, hz);
                  const p101 = isoPt(lx, 0, hz);
                  const p111 = isoPt(lx, wy, hz);
                  const p011 = isoPt(0, wy, hz);
                  const segs: Array<[[number, number], [number, number]]> = [
                    [p000, p100], [p100, p110], [p110, p010], [p010, p000],
                    [p001, p101], [p101, p111], [p111, p011], [p011, p001],
                    [p000, p001], [p100, p101], [p110, p111], [p010, p011],
                  ];
                  return (
                    <>
                      {segs.map(([a, b], i) => (
                        <line key={`iso-${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#EDF3FA" strokeWidth="1.2" strokeOpacity="0.85" />
                      ))}
                      {drawing.holes.map((h, i) => {
                        const cTop = isoPt(h.x, h.y, hz);
                        const rx = (h.diameter / 2) * isoS * 0.85;
                        return (
                          <ellipse
                            key={`ih-${i}`}
                            cx={cTop[0]}
                            cy={cTop[1]}
                            rx={Math.max(3, rx)}
                            ry={Math.max(1.8, rx * 0.55)}
                            fill="#0B0E13"
                            stroke="#26C6DA"
                            strokeWidth="1.1"
                          />
                        );
                      })}
                    </>
                  );
                })()}
              </g>

              {/* SECTION A-A */}
              {showSection && (
                <g transform="translate(650, 325)">
                  <text x="0" y="-12" fill="#F59E0B" fontSize="11" fontFamily="IBM Plex Mono" fontWeight="600">
                    SECTION A-A (HATCHED PROFILE)
                  </text>
                  <defs>
                    <pattern id="hatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                      <line x1="0" y1="0" x2="0" y2="8" stroke="#26C6DA" strokeWidth="0.9" strokeOpacity="0.55" />
                    </pattern>
                  </defs>
                  <rect x="0" y="0" width={Math.min(280, lx * 1.4)} height={Math.max(16, hz * 1.8)} fill="url(#hatch)" stroke="#EDF3FA" strokeWidth="1.5" />
                  {drawing.holes.slice(0, 2).map((h, idx) => (
                    <rect
                      key={`sec-h-${idx}`}
                      x={Math.min(260, (h.x / lx) * Math.min(280, lx * 1.4) - 6)}
                      y="0"
                      width="12"
                      height={Math.max(16, hz * 1.8)}
                      fill="#0F141C"
                      stroke="#EDF3FA"
                      strokeWidth="1.1"
                    />
                  ))}
                </g>
              )}

              {/* Custom Markups */}
              {project.custom_annotations.map((ann: any) =>
                ann.tool === "note" ? (
                  <text key={ann.id} x={ann.x} y={ann.y} fill="#26C6DA" fontSize="11" fontFamily="IBM Plex Mono">
                    {ann.text}
                  </text>
                ) : (
                  <g key={ann.id}>
                    <line
                      x1={ann.x1}
                      y1={ann.y1}
                      x2={ann.x2}
                      y2={ann.y2}
                      stroke={ann.tool === "centerline" ? "#4285F4" : "#26C6DA"}
                      strokeWidth="1.2"
                      strokeDasharray={ann.tool === "centerline" ? "8 3 2 3" : undefined}
                    />
                    {ann.tool !== "centerline" && (
                      <text x={(ann.x1 + ann.x2) / 2} y={(ann.y1 + ann.y2) / 2 - 5} fill="#26C6DA" fontSize="10" fontFamily="IBM Plex Mono">
                        {ann.text}
                      </text>
                    )}
                  </g>
                ),
              )}

              {/* Title Block */}
              <g transform="translate(610, 505)">
                <rect x="0" y="0" width="366" height="130" fill="#151C26" stroke="#26C6DA" strokeWidth="1.1" />
                <line x1="0" y1="32" x2="366" y2="32" stroke="#263244" />
                <line x1="0" y1="64" x2="366" y2="64" stroke="#263244" />
                <line x1="0" y1="96" x2="366" y2="96" stroke="#263244" />
                <line x1="190" y1="32" x2="190" y2="130" stroke="#263244" />
                <text x="10" y="21" fill="#EDF3FA" fontSize="11" fontFamily="IBM Plex Mono" fontWeight="600">
                  {drawing.title_block.part_name.slice(0, 44)}
                </text>
                <text x="10" y="52" fill="#929EAD" fontSize="10" fontFamily="IBM Plex Mono">
                  MAT: {drawing.title_block.material}
                </text>
                <text x="198" y="52" fill="#26C6DA" fontSize="10" fontFamily="IBM Plex Mono">
                  UNITS: {drawing.title_block.units} · {drawing.title_block.scale}
                </text>
                <text x="10" y="84" fill="#929EAD" fontSize="9.5" fontFamily="IBM Plex Mono">
                  TOL: {drawing.title_block.tolerance}
                </text>
                <text x="198" y="84" fill="#929EAD" fontSize="9.5" fontFamily="IBM Plex Mono">
                  QTY: {project.quantity}
                </text>
                <text x="10" y="116" fill="#26C6DA" fontSize="9.5" fontFamily="IBM Plex Mono">
                  {drawing.title_block.chamfer_note}
                </text>
                <text x="198" y="116" fill="#929EAD" fontSize="9" fontFamily="IBM Plex Mono">
                  {drawing.projection.slice(0, 22)}
                </text>
              </g>
            </svg>
          )}
        </div>

        {/* Right Hole & Spec Schedule */}
        {showSchedule && drawing && (
          <aside className="hidden lg:flex w-64 xl:w-72 shrink-0 bg-[#10151D] border-l border-[#222C3A] flex-col overflow-y-auto p-3 space-y-3 text-xs">
            <div className="cad-panel rounded p-3 space-y-1.5">
              <div className="cad-section-label text-[#26C6DA]">Drawing Standard</div>
              <div className="text-[#EDF3FA] font-medium">{drawing.projection}</div>
              <div className="text-[11px] font-mono-tech text-[#929EAD]">{drawing.title_block.tolerance}</div>
            </div>

            <div className="cad-panel rounded p-3 space-y-2">
              <div className="cad-section-label">Hole Coordinate Table ({drawing.holes.length})</div>
              {drawing.holes.length === 0 ? (
                <div className="text-[11px] text-[#929EAD]">No drilled holes defined.</div>
              ) : (
                <table className="w-full text-[11px] font-mono-tech">
                  <thead>
                    <tr className="text-[#7D8C9E] border-b border-[#242E3D] text-left">
                      <th className="py-1">ID</th>
                      <th className="py-1">X</th>
                      <th className="py-1">Y</th>
                      <th className="py-1">Ø</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2734]">
                    {drawing.holes.map((h) => (
                      <tr key={h.id}>
                        <td className="py-1 text-[#26C6DA]">{h.id}</td>
                        <td className="py-1">{h.x.toFixed(1)}</td>
                        <td className="py-1">{h.y.toFixed(1)}</td>
                        <td className="py-1">{h.diameter.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

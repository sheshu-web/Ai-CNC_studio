import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileText,
  Layers,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../../api/client";
import type { Project, SectionId } from "../../types/cnc";

interface UploadViewProps {
  project: Project;
  onProjectUpdated: (p: Project) => void;
  onNavigate: (s: SectionId) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const DesignUploadCenter: React.FC<UploadViewProps> = ({
  project,
  onProjectUpdated,
  onNavigate,
  notify,
}) => {
  const [category, setCategory] = useState<"photo" | "drawing_2d" | "model_3d" | "sketch">("drawing_2d");
  const [progress, setProgress] = useState<number | null>(null);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      let updated = project;
      for (let i = 0; i < files.length; i++) {
        setProgress(0);
        updated = await api.uploadReference(project.id, files[i], category, (pct) => setProgress(pct));
      }
      setProgress(null);
      onProjectUpdated(updated);
      notify("Upload Complete", `${files.length} engineering reference(s) attached.`, "success");
    } catch (err: any) {
      setProgress(null);
      notify("Upload Error", err.message, "error");
    }
  };

  const handleRemove = async (refId: string) => {
    try {
      const updated = await api.deleteReference(project.id, refId);
      onProjectUpdated(updated);
      notify("Reference Removed", "File removed from project.", "info");
    } catch (err: any) {
      notify("Delete Failed", err.message, "error");
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222C3A] pb-4">
        <div>
          <div className="cad-section-label text-[#26C6DA]">ASSET & REFERENCE INGESTION</div>
          <h1 className="text-lg font-semibold text-[#EDF3FA] mt-0.5">Design Upload Center</h1>
          <p className="text-xs text-[#929EAD]">
            Attach part photographs, 2D drawings (PNG, JPG, PDF, DXF), and 3D CAD models (STEP, STL, OBJ) for{" "}
            <span className="text-[#26C6DA]">{project.name}</span>.
          </p>
        </div>
        <button
          onClick={() => onNavigate("ai-copilot")}
          className="flex items-center gap-2 px-4 py-2 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>Analyze with AI Copilot</span>
        </button>
      </div>

      <div className="cad-panel rounded p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="cad-section-label mr-1">Reference Class</span>
          {(
            [
              { id: "drawing_2d", label: "2D Technical Drawing" },
              { id: "photo", label: "Object Photograph" },
              { id: "model_3d", label: "3D CAD Model (STEP/STL/OBJ)" },
              { id: "sketch", label: "Dimensioned Sketch" },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 rounded border text-xs font-medium transition-colors ${
                category === c.id
                  ? "bg-[#1B2430] border-[#26C6DA] text-[#26C6DA]"
                  : "bg-[#0B0E13] border-[#2A3544] text-[#929EAD] hover:text-[#EDF3FA]"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleUpload(e.dataTransfer.files);
          }}
          className="block border border-dashed border-[#344358] hover:border-[#26C6DA] bg-[#0E131B] cad-grid-bg rounded p-10 text-center cursor-pointer transition-colors"
        >
          <input
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.pdf,.dxf,.step,.stp,.stl,.obj"
            onChange={(e) => handleUpload(e.target.files)}
            className="hidden"
          />
          <Upload className="w-8 h-8 text-[#26C6DA] mx-auto mb-2" />
          <div className="text-sm font-medium text-[#EDF3FA]">Drop engineering files here or click to browse</div>
          <div className="text-xs font-mono-tech text-[#929EAD] mt-1">
            PNG · JPG · WEBP · PDF · DXF · STEP · STL · OBJ
          </div>
        </label>

        {progress !== null && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono-tech text-[#26C6DA]">
              <span>UPLOADING ASSET...</span>
              <span>{progress}%</span>
            </div>
            <div className="h-1.5 bg-[#0B0E13] rounded overflow-hidden">
              <div className="h-full bg-[#26C6DA] transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
      </div>

      <div className="cad-panel rounded p-5">
        <h2 className="text-sm font-semibold text-[#EDF3FA] mb-3">
          Attached Engineering References ({project.references.length})
        </h2>
        {project.references.length === 0 ? (
          <div className="p-8 text-center border border-dashed border-[#242E3D] rounded text-xs text-[#929EAD]">
            No external reference files attached yet. Configured CAD dimensions and sample blueprints remain active.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {project.references.map((r) => {
              const isImg = [".png", ".jpg", ".jpeg", ".webp"].includes(r.extension.toLowerCase());
              return (
                <div key={r.id} className="cad-panel-elevated rounded overflow-hidden flex flex-col">
                  <div className="h-36 bg-[#0B0E13] flex items-center justify-center border-b border-[#242E3D] overflow-hidden relative">
                    {isImg ? (
                      <img src={api.referenceFileUrl(project.id, r.id)} alt={r.filename} className="w-full h-full object-contain" />
                    ) : r.category === "model_3d" ? (
                      <Layers className="w-10 h-10 text-[#26C6DA]" />
                    ) : (
                      <FileText className="w-10 h-10 text-[#4285F4]" />
                    )}
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#151C26] border border-[#283344] text-[9px] font-mono-tech uppercase text-[#26C6DA]">
                      {r.extension.replace(".", "")}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#EDF3FA] truncate">{r.filename}</div>
                      <div className="text-[10px] font-mono-tech text-[#929EAD] uppercase">
                        {r.category} · {(r.size_bytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <button
                      onClick={() => handleRemove(r.id)}
                      className="p-1.5 rounded hover:bg-red-500/15 text-[#929EAD] hover:text-red-400"
                      title="Remove Reference"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const AIEngineeringCopilotView: React.FC<UploadViewProps> = ({
  project,
  onProjectUpdated,
  onNavigate,
  notify,
}) => {
  const [note, setNote] = useState("");
  const [running, setRunning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const analysis = project.ai_analysis;

  const runAnalysis = async () => {
    setRunning(true);
    try {
      const updated = await api.aiAnalyze(project.id, note);
      onProjectUpdated(updated);
      const keys = (updated.ai_analysis?.extracted_dimensions || []).map((d) => d.key);
      setSelectedKeys(keys);
      notify(
        "Engineering Analysis Complete",
        `Engine: ${updated.ai_analysis?.engine_mode} (${updated.ai_analysis?.model_used})`,
        "success",
      );
    } catch (err: any) {
      notify("AI Analysis Failed", err.message, "error");
    } finally {
      setRunning(false);
    }
  };

  const confirmDimensions = async () => {
    setConfirming(true);
    try {
      const updated = await api.aiConfirm(project.id, selectedKeys, true);
      onProjectUpdated(updated);
      notify("Dimensions Confirmed", "Human-verified measurements applied to project CAD state.", "success");
    } catch (err: any) {
      notify("Confirmation Failed", err.message, "error");
    } finally {
      setConfirming(false);
    }
  };

  const score = analysis?.feasibility_score ?? 0;
  const dashOffset = 157 - (157 * score) / 100;

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#222C3A] pb-4">
        <div>
          <div className="cad-section-label text-[#26C6DA]">MULTIMODAL DFM & GEOMETRY INTERPRETATION</div>
          <div className="flex items-center gap-2 mt-0.5">
            <Sparkles className="w-5 h-5 text-[#26C6DA]" />
            <h1 className="text-lg font-semibold text-[#EDF3FA]">CNC Engineering Copilot</h1>
          </div>
          <p className="text-xs text-[#929EAD] mt-0.5">
            Structured extraction of geometry, dimensions, missing callouts, conflicts, and manufacturability telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigate("upload")}
            className="px-3 py-2 rounded bg-[#151C26] border border-[#2A3544] hover:border-[#26C6DA]/50 text-xs text-[#EDF3FA]"
          >
            References ({project.references.length})
          </button>
          <button
            onClick={runAnalysis}
            disabled={running}
            className="flex items-center gap-2 px-4 py-2 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold disabled:opacity-50"
          >
            <Cpu className="w-4 h-4" />
            <span>{running ? "Analyzing Engineering Data..." : "Run AI Engineering Analysis"}</span>
          </button>
        </div>
      </div>

      {/* Operator Guidance Input */}
      <div className="cad-panel rounded p-3.5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional engineering note (e.g., 'Focus on 4x M10 bolt pattern & top chamfer tolerance')..."
          className="flex-1 cad-input px-3 py-2 text-xs"
        />
        <span className="text-[11px] font-mono-tech text-[#929EAD] shrink-0">
          Server-side Gemini API · Zero invented dimensions
        </span>
      </div>

      {!analysis ? (
        <div className="cad-panel rounded p-12 text-center space-y-2.5 cad-grid-bg">
          <Sparkles className="w-9 h-9 text-[#26C6DA] mx-auto" />
          <div className="text-sm font-semibold text-[#EDF3FA]">No AI Engineering Analysis Run Yet</div>
          <p className="text-xs text-[#929EAD] max-w-lg mx-auto">
            Click <strong>Run AI Engineering Analysis</strong> to inspect attached photos, 2D drawings, DXF/STL/STEP
            models, and configured dimensions for missing measurements, conflicts, and DFM feasibility.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Status + Radial Feasibility Gauge */}
          <div className="cad-panel rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono-tech uppercase border ${
                    analysis.engine_mode === "gemini_live"
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                      : "bg-amber-500/10 border-amber-500/40 text-amber-300"
                  }`}
                >
                  {analysis.engine_mode === "gemini_live" ? "GOOGLE GEMINI LIVE" : "GEOMETRIC INSPECTOR"}
                </span>
                <span className="text-xs font-mono-tech text-[#929EAD]">{analysis.model_used}</span>
              </div>
              <p className="text-xs text-[#EDF3FA] leading-relaxed">{analysis.summary}</p>
            </div>

            <div className="flex items-center gap-3 shrink-0 bg-[#10151D] border border-[#242E3D] rounded px-3.5 py-2">
              <svg viewBox="0 0 60 60" className="w-12 h-12 -rotate-90">
                <circle cx="30" cy="30" r="25" fill="none" stroke="#1B2430" strokeWidth="5" />
                <circle
                  cx="30"
                  cy="30"
                  r="25"
                  fill="none"
                  stroke="#26C6DA"
                  strokeWidth="5"
                  strokeDasharray="157"
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div>
                <div className="cad-section-label">DFM FEASIBILITY</div>
                <div className="text-xl font-mono-tech font-semibold text-[#26C6DA]">
                  {score}
                  <span className="text-xs text-[#7D8C9E]">/100</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2x2 Engineering Analysis Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="cad-panel rounded p-4 space-y-2.5">
              <h3 className="cad-section-label text-[#26C6DA]">Detected Geometry Features</h3>
              <ul className="space-y-1.5 text-xs">
                {analysis.detected_geometry.map((g, i) => (
                  <li key={i} className="flex items-start gap-2 text-[#EDF3FA]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#26C6DA] shrink-0 mt-0.5" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="cad-panel rounded p-4 space-y-2.5">
              <h3 className="cad-section-label text-[#4285F4]">Manufacturing Recommendations</h3>
              <ul className="space-y-1.5 text-xs">
                {analysis.manufacturing_recommendations.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-[#EDF3FA]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#4285F4] shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="cad-panel rounded p-4 space-y-2">
              <h3 className="cad-section-label text-amber-400">
                Missing Dimensions ({analysis.missing_dimensions.length})
              </h3>
              {analysis.missing_dimensions.length === 0 ? (
                <div className="text-xs text-emerald-400">All critical manufacturing dimensions are present.</div>
              ) : (
                <ul className="space-y-1 text-xs text-amber-200">
                  {analysis.missing_dimensions.map((m, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="cad-panel rounded p-4 space-y-2">
              <h3 className="cad-section-label text-red-400">
                Conflicting Dimensions ({analysis.conflicting_dimensions.length})
              </h3>
              {analysis.conflicting_dimensions.length === 0 ? (
                <div className="text-xs text-emerald-400">No dimension conflicts detected across features.</div>
              ) : (
                <ul className="space-y-1 text-xs text-red-300">
                  {analysis.conflicting_dimensions.map((c, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Extracted Dimensions + Human Confirmation Gate */}
          <div className="cad-panel rounded p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#222C3A] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#EDF3FA]">
                  Extracted Dimensions — Human Verification Required
                </h3>
                <p className="text-xs text-[#929EAD]">
                  Review confidence indicators and confirm measurements before committing to CAD geometry.
                </p>
              </div>
              <button
                onClick={confirmDimensions}
                disabled={confirming || analysis.extracted_dimensions.length === 0}
                className="flex items-center gap-2 px-4 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-[#0B0E13] text-xs font-semibold disabled:opacity-50 shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{analysis.human_confirmed ? "Re-Confirm Extracted Dimensions" : "Confirm & Apply to CAD"}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#242E3D] text-[#7D8C9E] font-mono-tech text-left">
                    <th className="py-2 pr-3">Accept</th>
                    <th className="py-2 pr-3">Parameter</th>
                    <th className="py-2 pr-3">Value</th>
                    <th className="py-2 pr-3">Confidence</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2734]">
                  {analysis.extracted_dimensions.map((item, idx) => {
                    const checked = selectedKeys.includes(item.key) || item.confirmed;
                    return (
                      <tr key={`${item.key}-${idx}`} className="hover:bg-[#1B2430]/50">
                        <td className="py-2 pr-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedKeys((prev) =>
                                e.target.checked ? [...prev, item.key] : prev.filter((k) => k !== item.key),
                              )
                            }
                          />
                        </td>
                        <td className="py-2 pr-3 font-medium text-[#EDF3FA]">{item.label}</td>
                        <td className="py-2 pr-3 font-mono-tech text-[#26C6DA]">
                          {item.value} {item.unit}
                        </td>
                        <td className="py-2 pr-3 font-mono-tech">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-[#0B0E13] rounded overflow-hidden">
                              <div
                                className="h-full bg-[#26C6DA]"
                                style={{ width: `${Math.round(item.confidence * 100)}%` }}
                              />
                            </div>
                            <span>{Math.round(item.confidence * 100)}%</span>
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-[#929EAD]">{item.source}</td>
                        <td className="py-2">
                          {item.confirmed ? (
                            <span className="text-emerald-400 font-mono-tech">CONFIRMED</span>
                          ) : (
                            <span className="text-amber-400 font-mono-tech">PENDING REVIEW</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

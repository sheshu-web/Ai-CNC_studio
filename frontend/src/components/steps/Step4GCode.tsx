import React, { useEffect, useMemo, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Save,
  ShieldCheck,
} from "lucide-react";
import { api } from "../../api/client";
import type { CadMeshPayload, ControllerType, Project } from "../../types/cnc";
import { Viewport3D } from "../viewport/Viewport3D";

interface Step4Props {
  project: Project;
  cadData: CadMeshPayload | null;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const Step4GCode: React.FC<Step4Props> = ({
  project,
  cadData,
  onProjectUpdated,
  notify,
}) => {
  const activeVersion = project.gcode_versions[0] ?? null;
  const [controller, setController] = useState<ControllerType>(
    activeVersion?.controller ?? project.machine_config.controller,
  );
  const [code, setCode] = useState(activeVersion?.code ?? "");
  const [cursorLine, setCursorLine] = useState(1);
  const [busy, setBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [validation, setValidation] = useState<{
    valid: boolean;
    issues: Array<{ line: number; severity: string; message: string }>;
  } | null>(null);

  const editorRef = useRef<any>(null);

  useEffect(() => {
    const v = project.gcode_versions[0];
    setCode(v?.code ?? "");
    setController(v?.controller ?? project.machine_config.controller);
    setValidation(null);
  }, [project.id, project.gcode_versions.length]);

  const structureLines = useMemo(() => {
    const out: Array<{ line: number; label: string }> = [];
    code.split("\n").forEach((ln, idx) => {
      if (ln.includes("OPERATION:") || ln.includes("POSTPROCESSOR:") || ln.includes("END OF PROGRAM")) {
        out.push({ line: idx + 1, label: ln.replace(/[();]/g, "").trim() });
      }
    });
    return out;
  }, [code]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    if (!monaco.languages.getLanguages().some((l: any) => l.id === "cnc-gcode")) {
      monaco.languages.register({ id: "cnc-gcode" });
      monaco.languages.setMonarchTokensProvider("cnc-gcode", {
        tokenizer: {
          root: [
            [/\(.*?\)/, "comment"],
            [/;.*$/, "comment"],
            [/\bG0?0\b/, "keyword.rapid"],
            [/\bG0?[123]\b/, "keyword.cut"],
            [/\b[GM]\d+\b/, "keyword"],
            [/\b[XYZIJKR][-+]?\d*\.?\d+/, "number.coord"],
            [/\b[FSTH][-+]?\d*\.?\d+/, "type.feed"],
            [/^O\d+/, "string"],
          ],
        },
      });
      monaco.editor.defineTheme("cnc-dark", {
        base: "vs-dark",
        inherit: true,
        rules: [
          { token: "comment", foreground: "7C8B9E", fontStyle: "italic" },
          { token: "keyword.rapid", foreground: "F59E0B", fontStyle: "bold" },
          { token: "keyword.cut", foreground: "26C6DA", fontStyle: "bold" },
          { token: "keyword", foreground: "60A5FA" },
          { token: "number.coord", foreground: "F0F5FA" },
          { token: "type.feed", foreground: "34D399" },
        ],
        colors: {
          "editor.background": "#0B0F16",
          "editorLineNumber.foreground": "#4B586B",
          "editorLineNumber.activeForeground": "#26C6DA",
          "editor.lineHighlightBackground": "#161E29",
        },
      });
    }
    monaco.editor.setTheme("cnc-dark");
    editor.onDidChangeCursorPosition((e: any) => {
      setCursorLine(e.position.lineNumber);
    });
  };

  const handleGenerateGCode = async () => {
    setBusy(true);
    try {
      const updated = await api.postprocessGcode(project.id, controller);
      onProjectUpdated(updated);
      notify("G-Code Generated", `Created ${controller.toUpperCase()} CNC program.`, "success");
    } catch (err: any) {
      notify("Could Not Generate G-Code", err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckErrors = async () => {
    try {
      const res = await api.validateGcode(project.id, code);
      setValidation(res);
      notify(
        res.valid ? "No Errors Found" : "Warnings Found",
        res.valid
          ? `Checked ${res.line_count} lines — everything is within machine limits.`
          : `${res.issues.length} issue(s) found.`,
        res.valid ? "success" : "warning",
      );
    } catch (err: any) {
      notify("Check Failed", err.message, "error");
    }
  };

  const handleSaveRevision = async () => {
    try {
      const updated = await api.saveGcodeVersion(
        project.id,
        code,
        controller,
        `Edited Version ${project.gcode_versions.length + 1}`,
        activeVersion?.line_segment_map ?? {},
      );
      onProjectUpdated(updated);
      notify("Version Saved", "Your G-code edits were saved.", "success");
    } catch (err: any) {
      notify("Save Failed", err.message, "error");
    }
  };

  const signoff = project.machinist_signoff ?? {
    qualified_review: false,
    machine_verified: false,
    dry_run_acknowledged: false,
    reviewer_name: "",
  };
  const signoffComplete =
    Boolean(signoff.qualified_review) &&
    Boolean(signoff.machine_verified) &&
    Boolean(signoff.dry_run_acknowledged);

  const updateSignoff = async (patch: Partial<typeof signoff>) => {
    const next = { ...signoff, ...patch, signed_at: new Date().toISOString() };
    const updated = await api.updateProject(project.id, { machinist_signoff: next });
    onProjectUpdated(updated);
  };

  const highlightSegIdx = activeVersion?.line_segment_map?.[String(cursorLine)];

  return (
    <div className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-4 sm:p-6 flex flex-col lg:flex-row gap-5 lg:overflow-hidden">
      {/* Left: Essential G-Code Actions & Safety Checklist */}
      <div className="w-full lg:w-[400px] xl:w-[430px] shrink-0 studio-card p-5 flex flex-col gap-5 lg:overflow-y-auto">
        <div>
          <h1 className="text-lg font-bold">Step 4: G-Code & Export</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Generate your CNC machine code, complete the safety check, and download.
          </p>
        </div>

        {/* Controller Selection + Generate */}
        <div className="studio-subcard p-4 space-y-3">
          <div>
            <label className="block text-sm font-medium mb-1.5">CNC Machine Controller</label>
            <select
              value={controller}
              onChange={(e) => setController(e.target.value as ControllerType)}
              className="w-full studio-input px-3 py-2.5 text-sm"
            >
              <option value="fanuc">FANUC (.nc) — Most Industrial Machines</option>
              <option value="grbl">GRBL (.nc) — Hobby & Desktop CNC</option>
              <option value="siemens">Siemens (.mpf) — Sinumerik</option>
              <option value="linuxcnc">LinuxCNC / PathPilot (.ngc)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleGenerateGCode}
            disabled={busy}
            className="w-full studio-btn-primary py-3 px-4 text-sm flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`} />
            <span>{busy ? "Generating G-Code..." : "Generate G-Code"}</span>
          </button>
        </div>

        {/* Plain-English Safety Checklist */}
        <div className="studio-subcard p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#26C6DA]">
            <ShieldCheck className="w-4 h-4" />
            <span>Quick Safety Check (Required)</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Check all 3 boxes before downloading the G-code to run on a real machine:
          </p>

          <label className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(signoff.qualified_review)}
              onChange={(e) => updateSignoff({ qualified_review: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#26C6DA]"
            />
            <span>I checked the cutting speeds and tool clearance.</span>
          </label>

          <label className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(signoff.machine_verified)}
              onChange={(e) => updateSignoff({ machine_verified: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#26C6DA]"
            />
            <span>
              I selected the right controller ({controller.toUpperCase()}) and origin ({project.machine_config.wcs}).
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(signoff.dry_run_acknowledged)}
              onChange={(e) => updateSignoff({ dry_run_acknowledged: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-[#26C6DA]"
            />
            <span>I will run a dry-run (air cut) before cutting real material.</span>
          </label>
        </div>

        {/* Download & Copy Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() =>
              api
                .downloadExport(project.id, "nc", `${project.id}.nc`)
                .catch((e) => notify("Download Blocked", e.message, "warning"))
            }
            className={`w-full py-3 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              signoffComplete
                ? "bg-emerald-500 hover:bg-emerald-400 text-[#091017]"
                : "studio-btn-secondary border-amber-500/40 text-amber-300"
            }`}
          >
            <Download className="w-4 h-4" />
            <span>{signoffComplete ? "Download G-Code File" : "Complete Safety Check to Download"}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(code);
                notify("Copied", "G-code copied to clipboard.", "info");
              }}
              disabled={!code}
              className="studio-btn-secondary py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy G-Code</span>
            </button>
            <button
              type="button"
              onClick={handleCheckErrors}
              disabled={!code}
              className="studio-btn-secondary py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Check Errors</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              api
                .downloadExport(project.id, "pdf", `${project.id}-setup-sheet.pdf`)
                .catch((e) => notify("PDF Error", e.message, "error"))
            }
            className="w-full studio-btn-secondary py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#26C6DA]" />
            <span>Download Lab Setup Sheet (PDF)</span>
          </button>
        </div>

        {validation && (
          <div className="p-3 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] text-xs space-y-1">
            {validation.issues.length === 0 ? (
              <div className="text-emerald-400 flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-4 h-4" /> All machine travel limits & syntax checks passed.
              </div>
            ) : (
              validation.issues.map((iss, idx) => (
                <div key={idx} className="text-amber-300 font-mono-tech">
                  Line {iss.line}: {iss.message}
                </div>
              ))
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
            <div className="mt-3 space-y-3 text-xs">
              <button
                type="button"
                onClick={handleSaveRevision}
                disabled={!code}
                className="w-full studio-btn-secondary py-2 px-3 flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5 text-[#26C6DA]" />
                <span>Save Edited G-Code Version</span>
              </button>

              {structureLines.length > 0 && (
                <div className="studio-subcard p-3 space-y-1.5">
                  <div className="font-semibold text-[#26C6DA]">Jump to Section</div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {structureLines.map((s) => (
                      <button
                        key={s.line}
                        type="button"
                        onClick={() => {
                          editorRef.current?.revealLineInCenter(s.line);
                          editorRef.current?.setPosition({ lineNumber: s.line, column: 1 });
                          setCursorLine(s.line);
                        }}
                        className="w-full text-left px-2 py-1 rounded bg-[var(--bg-main)] hover:border-[#26C6DA] border border-[var(--border-subtle)] truncate"
                      >
                        <span className="font-mono-tech text-[#26C6DA] mr-1.5">L{s.line}</span>
                        <span>{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {project.gcode_versions.length > 0 && (
                <div className="studio-subcard p-3 space-y-1.5">
                  <div className="font-semibold text-[#26C6DA]">Saved Versions ({project.gcode_versions.length})</div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {project.gcode_versions.map((gv) => (
                      <button
                        key={gv.id}
                        type="button"
                        onClick={() => setCode(gv.code)}
                        className="w-full text-left px-2 py-1.5 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[#26C6DA]"
                      >
                        <div className="font-medium truncate">{gv.label}</div>
                        <div className="text-[10px] font-mono-tech text-[var(--text-secondary)]">
                          {gv.controller.toUpperCase()} · {gv.line_count} lines
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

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
                    className="studio-btn-secondary py-1.5 px-2 uppercase flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" /> {fmt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Clean G-Code Viewer + Large 3D Toolpath Preview */}
      <div className="flex-1 min-w-0 min-h-[420px] grid grid-cols-1 xl:grid-cols-2 gap-4 lg:overflow-hidden">
        {/* G-Code Editor */}
        <div className="studio-card overflow-hidden flex flex-col min-h-[320px]">
          <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="font-semibold">G-Code Program ({code ? code.split("\n").length : 0} lines)</span>
            <span className="font-mono-tech text-[#26C6DA]">Line {cursorLine}</span>
          </div>
          <div className="flex-1 min-h-0">
            <Editor
              height="100%"
              language="cnc-gcode"
              theme="cnc-dark"
              value={code || "(No G-code generated yet. Click 'Generate G-Code' on the left.)"}
              onChange={(val) => setCode(val ?? "")}
              onMount={handleEditorMount}
              options={{
                fontFamily: "IBM Plex Mono, monospace",
                fontSize: 13,
                minimap: { enabled: false },
                lineNumbers: "on",
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>
        </div>

        {/* 3D Toolpath Preview Synced to Cursor Line */}
        <div className="flex flex-col gap-2 min-h-[320px]">
          <div className="flex items-center justify-between px-1">
            <span className="text-sm font-semibold">3D Toolpath Preview</span>
            <span className="text-xs text-[var(--text-secondary)]">
              Click any G-code line to see that point
            </span>
          </div>
          <div className="flex-1 min-h-0">
            <Viewport3D
              project={project}
              cadData={cadData}
              mode="backplot"
              highlightSegIdx={highlightSegIdx}
              emptyMessage={
                (project.toolpath_result?.segments?.length ?? 0) === 0
                  ? "Generate a toolpath in Step 3 first to preview it here."
                  : undefined
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
};

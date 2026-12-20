import React, { useEffect, useMemo, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  History,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
} from "lucide-react";
import { api } from "../../api/client";
import type { ControllerType, Project } from "../../types/cnc";

interface GCodeEditorViewProps {
  project: Project;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const GCodeEditorView: React.FC<GCodeEditorViewProps> = ({
  project,
  onProjectUpdated,
  notify,
}) => {
  const activeVersion = project.gcode_versions[0] ?? null;
  const [controller, setController] = useState<ControllerType>(
    activeVersion?.controller ?? project.machine_config.controller,
  );
  const [code, setCode] = useState(activeVersion?.code ?? "");
  const [cursorLine, setCursorLine] = useState(1);
  const [validation, setValidation] = useState<{
    valid: boolean;
    issues: Array<{ line: number; severity: string; message: string }>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOutline, setShowOutline] = useState(true);
  const [showBackplot, setShowBackplot] = useState(true);

  const editorRef = useRef<any>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const highlightMarkerRef = useRef<THREE.Mesh | null>(null);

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
          { token: "comment", foreground: "6B7A8F", fontStyle: "italic" },
          { token: "keyword.rapid", foreground: "F59E0B", fontStyle: "bold" },
          { token: "keyword.cut", foreground: "26C6DA", fontStyle: "bold" },
          { token: "keyword", foreground: "4285F4" },
          { token: "number.coord", foreground: "EDF3FA" },
          { token: "type.feed", foreground: "34D399" },
        ],
        colors: {
          "editor.background": "#0B0E13",
          "editorLineNumber.foreground": "#4B586B",
          "editorLineNumber.activeForeground": "#26C6DA",
          "editor.lineHighlightBackground": "#151C26",
        },
      });
    }
    monaco.editor.setTheme("cnc-dark");

    editor.onDidChangeCursorPosition((e: any) => {
      setCursorLine(e.position.lineNumber);
    });
  };

  useEffect(() => {
    const el = previewRef.current;
    if (!el || !showBackplot) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B0E13");
    const w = el.clientWidth || 320;
    const h = el.clientHeight || 256;
    const cam = new THREE.PerspectiveCamera(42, w / h, 0.5, 4000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true;

    const grid = new THREE.GridHelper(400, 20, "#26C6DA", "#1B2430");
    (grid.material as THREE.Material).opacity = 0.25;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const sx = project.machine_config.machining.stock_x || 160;
    const sy = project.machine_config.machining.stock_y || 100;
    const sz = project.machine_config.machining.stock_z || 12;
    controls.target.set(sx / 2, -sz / 2, -sy / 2);
    cam.position.set(sx * 1.25, 110, sy * 1.15);
    controls.update();

    const segs = project.toolpath_result?.segments ?? [];
    const cutPts: number[] = [];
    const rapidPts: number[] = [];
    segs.forEach((s) => {
      const target = s.move_type === "rapid" ? rapidPts : cutPts;
      target.push(s.start[0], s.start[2], -s.start[1], s.end[0], s.end[2], -s.end[1]);
    });
    if (cutPts.length >= 6) {
      const cg = new THREE.BufferGeometry();
      cg.setAttribute("position", new THREE.Float32BufferAttribute(cutPts, 3));
      scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: "#26C6DA" })));
    }
    if (rapidPts.length >= 6) {
      const rg = new THREE.BufferGeometry();
      rg.setAttribute("position", new THREE.Float32BufferAttribute(rapidPts, 3));
      scene.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: "#F59E0B", transparent: true, opacity: 0.45 })));
    }

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 16, 16),
      new THREE.MeshBasicMaterial({ color: "#FFFFFF" }),
    );
    scene.add(marker);
    highlightMarkerRef.current = marker;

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
  }, [project.id, project.toolpath_result, showBackplot]);

  useEffect(() => {
    const m = highlightMarkerRef.current;
    const segIdx = activeVersion?.line_segment_map?.[String(cursorLine)];
    const seg = segIdx !== undefined ? project.toolpath_result?.segments?.[segIdx] : undefined;
    if (m && seg) {
      m.visible = true;
      m.position.set(seg.end[0], seg.end[2], -seg.end[1]);
    } else if (m) {
      m.visible = false;
    }
  }, [cursorLine, activeVersion, project.toolpath_result]);

  const postprocess = async () => {
    setBusy(true);
    try {
      const updated = await api.postprocessGcode(project.id, controller);
      onProjectUpdated(updated);
      notify("Postprocessed NC Program", `Generated ${controller.toUpperCase()} G-code from validated CAM toolpaths.`, "success");
    } catch (err: any) {
      notify("Postprocessor Error", err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const validateCode = async () => {
    try {
      const res = await api.validateGcode(project.id, code);
      setValidation(res);
      notify(
        res.valid ? "G-Code Validation Passed" : "G-Code Validation Issues",
        `${res.issues.length} issue(s) found across ${res.line_count} lines.`,
        res.valid ? "success" : "warning",
      );
    } catch (err: any) {
      notify("Validation Error", err.message, "error");
    }
  };

  const saveVersion = async () => {
    try {
      const updated = await api.saveGcodeVersion(
        project.id,
        code,
        controller,
        `Manual Edit Rev ${project.gcode_versions.length + 1}`,
        activeVersion?.line_segment_map ?? {},
      );
      onProjectUpdated(updated);
      notify("Version Saved", "G-code revision stored in project history.", "success");
    } catch (err: any) {
      notify("Save Version Error", err.message, "error");
    }
  };

  const signoff = project.machinist_signoff;
  const signoffComplete = signoff.qualified_review && signoff.machine_verified && signoff.dry_run_acknowledged;

  const updateSignoff = async (patch: Partial<typeof signoff>) => {
    const next = { ...signoff, ...patch, signed_at: new Date().toISOString() };
    const updated = await api.updateProject(project.id, { machinist_signoff: next });
    onProjectUpdated(updated);
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0E13] overflow-hidden">
      {/* Grouped Editor Toolbar */}
      <div className="min-h-12 py-1.5 shrink-0 cad-toolbar px-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowOutline((v) => !v)}
            className={`p-1.5 rounded border ${showOutline ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Program Structure"
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>
          <Code2 className="w-4 h-4 text-[#26C6DA]" />
          <span className="cad-section-label hidden sm:inline">POST</span>
          <select
            value={controller}
            onChange={(e) => setController(e.target.value as ControllerType)}
            className="cad-input px-2.5 py-1 text-xs font-mono-tech text-[#26C6DA]"
          >
            <option value="fanuc">FANUC 0i / 31i (.nc)</option>
            <option value="grbl">GRBL 1.1 (.nc)</option>
            <option value="siemens">Siemens Sinumerik 840D (.mpf)</option>
            <option value="linuxcnc">LinuxCNC / PathPilot (.ngc)</option>
          </select>
          <button
            onClick={postprocess}
            disabled={busy}
            className="px-3 py-1.5 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            <span>Postprocess</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => editorRef.current?.getAction("actions.find")?.run()}
            className="px-2.5 py-1.5 rounded bg-[#151C26] border border-[#263244] text-xs text-[#EDF3FA] flex items-center gap-1"
            title="Find / Replace (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5" /> Find
          </button>
          <button
            onClick={validateCode}
            className="px-2.5 py-1.5 rounded bg-[#151C26] border border-[#263244] hover:border-[#26C6DA] text-xs text-[#EDF3FA] flex items-center gap-1"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Validate
          </button>
          <button
            onClick={saveVersion}
            className="px-2.5 py-1.5 rounded bg-[#151C26] border border-[#263244] text-xs text-[#EDF3FA] flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5 text-[#4285F4]" /> Save Rev
          </button>
          <button
            onClick={() => {
              navigator.clipboard.writeText(code);
              notify("Copied", "NC G-code copied to clipboard.", "info");
            }}
            className="px-2.5 py-1.5 rounded bg-[#151C26] border border-[#263244] text-xs text-[#EDF3FA] flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
          <button
            onClick={() =>
              api.downloadExport(project.id, "nc", `${project.id}.nc`).catch((e) => notify("Export Blocked", e.message, "warning"))
            }
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 ${
              signoffComplete
                ? "bg-emerald-500 hover:bg-emerald-400 text-[#0B0E13]"
                : "bg-[#1B2430] border border-amber-500/40 text-amber-300"
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export NC</span>
          </button>
          <button
            onClick={() => setShowBackplot((v) => !v)}
            className={`p-1.5 rounded border ${showBackplot ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Backplot & Safety Gate"
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {showOutline && (
          <aside className="hidden lg:flex w-52 xl:w-56 shrink-0 bg-[#10151D] border-r border-[#222C3A] flex-col overflow-hidden">
            <div className="px-3 py-2 border-b border-[#222C3A] cad-section-label">Program Structure</div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {structureLines.map((s) => (
                <button
                  key={s.line}
                  onClick={() => {
                    editorRef.current?.revealLineInCenter(s.line);
                    editorRef.current?.setPosition({ lineNumber: s.line, column: 1 });
                    setCursorLine(s.line);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded bg-[#151C26] hover:bg-[#1B2430] border border-[#222C3A] text-[11px] truncate"
                >
                  <span className="font-mono-tech text-[#26C6DA] mr-1.5">L{s.line}</span>
                  <span className="text-[#EDF3FA]">{s.label}</span>
                </button>
              ))}
            </div>

            <div className="px-3 py-2 border-t border-b border-[#222C3A] cad-section-label flex items-center gap-1.5">
              <History className="w-3 h-3" /> Revisions ({project.gcode_versions.length})
            </div>
            <div className="h-36 overflow-y-auto p-2 space-y-1">
              {project.gcode_versions.map((gv) => (
                <button
                  key={gv.id}
                  onClick={() => setCode(gv.code)}
                  className="w-full text-left px-2 py-1.5 rounded bg-[#151C26] hover:bg-[#1B2430] border border-[#222C3A] text-[11px]"
                >
                  <div className="font-medium text-[#EDF3FA] truncate">{gv.label}</div>
                  <div className="text-[10px] font-mono-tech text-[#929EAD]">
                    {gv.controller.toUpperCase()} · {gv.line_count} lines
                  </div>
                </button>
              ))}
            </div>
          </aside>
        )}

        {/* Center Monaco Editor */}
        <div className="flex-1 min-w-[260px] flex flex-col">
          <div className="flex-1 min-h-0">
            <Editor
              height="100%"
              language="cnc-gcode"
              theme="cnc-dark"
              value={code}
              onChange={(val) => setCode(val ?? "")}
              onMount={handleEditorMount}
              options={{
                fontFamily: "IBM Plex Mono, monospace",
                fontSize: 12.5,
                minimap: { enabled: true },
                lineNumbers: "on",
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>
          {validation && (
            <div className="h-28 shrink-0 bg-[#10151D] border-t border-[#222C3A] p-2.5 overflow-y-auto space-y-1 text-xs">
              {validation.issues.length === 0 ? (
                <div className="text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> All travel limits & syntax checks passed.
                </div>
              ) : (
                validation.issues.map((iss, idx) => (
                  <div key={idx} className="text-amber-300 font-mono-tech text-[11px]">
                    Line {iss.line}: [{iss.severity.toUpperCase()}] {iss.message}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Side-by-Side 3D Backplot + Safety Gate */}
        {showBackplot && (
          <aside className="w-64 xl:w-80 shrink-0 bg-[#10151D] border-l border-[#222C3A] flex flex-col overflow-hidden">
            <div className="px-3 py-2 border-b border-[#222C3A] cad-section-label text-[#26C6DA]">
              Live Toolpath Backplot (Line {cursorLine})
            </div>
            <div ref={previewRef} className="h-60 shrink-0 border-b border-[#222C3A]" />

            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              <div className="cad-panel rounded p-3 border-amber-500/40 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-300 font-semibold">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Pre-Machining Safety Sign-Off</span>
                </div>
                <p className="text-[11px] text-[#929EAD]">
                  NC download is gated until all three shop-floor verification steps are confirmed:
                </p>

                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={signoff.qualified_review}
                    onChange={(e) => updateSignoff({ qualified_review: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>Qualified machinist reviewed feeds, speeds, and tool clearances.</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={signoff.machine_verified}
                    onChange={(e) => updateSignoff({ machine_verified: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>Postprocessor ({controller.toUpperCase()}) & WCS ({project.machine_config.wcs}) verified.</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={signoff.dry_run_acknowledged}
                    onChange={(e) => updateSignoff({ dry_run_acknowledged: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>Controlled dry-run (single-block / air cut) acknowledged.</span>
                </label>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

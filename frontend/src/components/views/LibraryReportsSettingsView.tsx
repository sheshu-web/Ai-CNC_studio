import React, { useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderOpen,
  Grid,
  Key,
  List,
  Moon,
  Search,
  Server,
  ShieldCheck,
  Sun,
  Trash2,
} from "lucide-react";
import { api } from "../../api/client";
import type { Project, SectionId } from "../../types/cnc";
import { PartThumbnailSvg } from "../common/MachineIllustrations";

interface LibraryProps {
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (id: string) => void;
  onNavigate: (s: SectionId) => void;
  onRefreshProjects: () => Promise<void>;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const ProjectLibraryView: React.FC<LibraryProps> = ({
  projects,
  activeProject,
  onSelectProject,
  onNavigate,
  onRefreshProjects,
  notify,
}) => {
  const [search, setSearch] = useState("");
  const [machineFilter, setMachineFilter] = useState("all");
  const [materialFilter, setMaterialFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"date" | "name">("date");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showArchived, setShowArchived] = useState(false);

  const uniqueMaterials = Array.from(new Set(projects.map((p) => p.material)));

  const filtered = projects
    .filter((p) => (showArchived ? true : p.status !== "archived"))
    .filter((p) => (machineFilter === "all" ? true : p.machine_config.machine_type === machineFilter))
    .filter((p) => (materialFilter === "all" ? true : p.material === materialFilter))
    .filter(
      (p) =>
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.description.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => (sortBy === "date" ? b.updated_at.localeCompare(a.updated_at) : a.name.localeCompare(b.name)));

  const handleDuplicate = async (id: string) => {
    await api.duplicateProject(id);
    await onRefreshProjects();
    notify("Project Duplicated", "Created editable clone in library.", "success");
  };

  const handleRename = async (p: Project) => {
    const next = window.prompt("Rename project:", p.name);
    if (next && next.trim()) {
      await api.updateProject(p.id, { name: next.trim() });
      await onRefreshProjects();
      notify("Project Renamed", next.trim(), "info");
    }
  };

  const handleArchive = async (p: Project) => {
    const nextStatus = p.status === "archived" ? "draft" : "archived";
    await api.updateProject(p.id, { status: nextStatus });
    await onRefreshProjects();
    notify(nextStatus === "archived" ? "Project Archived" : "Project Restored", p.name, "info");
  };

  const handleDelete = async (p: Project) => {
    if (!window.confirm(`Delete project "${p.name}" permanently?`)) return;
    await api.deleteProject(p.id);
    await onRefreshProjects();
    notify("Project Deleted", p.name, "warning");
  };

  return (
    <div className="p-4 sm:p-6 max-w-[1640px] mx-auto space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#222C3A] pb-4">
        <div>
          <div className="cad-section-label text-[#26C6DA]">REPOSITORY & REVISION CONTROL</div>
          <h1 className="text-lg font-semibold text-[#EDF3FA] mt-0.5">Engineering Project Library</h1>
          <p className="text-xs text-[#929EAD]">Search, filter, duplicate, rename, archive, and manage CNC manufacturing projects.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#929EAD] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="cad-input pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select value={machineFilter} onChange={(e) => setMachineFilter(e.target.value)} className="cad-input px-2.5 py-1.5 text-xs">
            <option value="all">All Machines</option>
            <option value="milling">CNC Milling</option>
            <option value="lathe">CNC Lathe</option>
            <option value="router">CNC Router</option>
          </select>
          <select value={materialFilter} onChange={(e) => setMaterialFilter(e.target.value)} className="cad-input px-2.5 py-1.5 text-xs">
            <option value="all">All Materials</option>
            {uniqueMaterials.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="cad-input px-2.5 py-1.5 text-xs">
            <option value="date">Sort: Modified</option>
            <option value="name">Sort: Name</option>
          </select>
          <button
            onClick={() => setShowArchived((s) => !s)}
            className={`px-2.5 py-1.5 rounded border text-xs ${showArchived ? "border-[#26C6DA] text-[#26C6DA]" : "border-[#2A3544] text-[#929EAD]"} bg-[#151C26]`}
          >
            Archived
          </button>
          <div className="flex border border-[#2A3544] rounded overflow-hidden">
            <button onClick={() => setViewMode("grid")} className={`p-1.5 ${viewMode === "grid" ? "bg-[#26C6DA] text-[#0B0E13]" : "bg-[#151C26]"}`}>
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setViewMode("list")} className={`p-1.5 ${viewMode === "list" ? "bg-[#26C6DA] text-[#0B0E13]" : "bg-[#151C26]"}`}>
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className={`cad-panel rounded p-3.5 flex flex-col justify-between transition-colors ${
                activeProject?.id === p.id ? "border-[#26C6DA]" : "hover:border-[#3A4A60]"
              }`}
            >
              <div>
                <div className="h-24 bg-[#0B0E13] border border-[#222C3A] rounded mb-3 p-2 relative">
                  <PartThumbnailSvg template={p.part_template} />
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#1B2430] text-[9px] font-mono-tech uppercase text-[#26C6DA]">
                    {p.status}
                  </span>
                </div>
                <h3 className="text-xs font-semibold text-[#EDF3FA] line-clamp-1">{p.name}</h3>
                <p className="text-[11px] text-[#929EAD] mt-1 line-clamp-2">{p.description || "No description"}</p>
                <div className="mt-2.5 text-[10px] font-mono-tech text-[#929EAD] space-y-0.5">
                  <div>{p.machine_config.machine_type.toUpperCase()} · {p.material}</div>
                  <div>Updated {new Date(p.updated_at).toLocaleString()}</div>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-[#222C3A] flex items-center justify-between gap-1">
                <button
                  onClick={() => {
                    onSelectProject(p.id);
                    onNavigate("cad-studio");
                  }}
                  className="px-2.5 py-1 rounded bg-[#26C6DA]/15 hover:bg-[#26C6DA] text-[#26C6DA] hover:text-[#0B0E13] text-[11px] font-semibold flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" /> Open
                </button>
                <div className="flex items-center gap-1">
                  <button onClick={() => handleDuplicate(p.id)} className="p-1.5 rounded hover:bg-[#1B2430] text-[#929EAD]" title="Duplicate"><Copy className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleRename(p)} className="p-1.5 rounded hover:bg-[#1B2430] text-[#929EAD]" title="Rename"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleArchive(p)} className="p-1.5 rounded hover:bg-[#1B2430] text-[#929EAD]" title="Archive/Restore"><Archive className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleDelete(p)} className="p-1.5 rounded hover:bg-red-500/15 text-[#929EAD] hover:text-red-400" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="cad-panel rounded overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#1B2430] text-[#929EAD] font-mono-tech text-left">
              <tr>
                <th className="p-3">Project</th>
                <th className="p-3">Machine</th>
                <th className="p-3">Material</th>
                <th className="p-3">Status</th>
                <th className="p-3">Modified</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222C3A]">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[#1B2430]/50">
                  <td className="p-3 font-medium text-[#EDF3FA]">{p.name}</td>
                  <td className="p-3 font-mono-tech uppercase">{p.machine_config.machine_type}</td>
                  <td className="p-3">{p.material}</td>
                  <td className="p-3 font-mono-tech text-[#26C6DA] uppercase">{p.status}</td>
                  <td className="p-3 font-mono-tech text-[#929EAD]">{new Date(p.updated_at).toLocaleDateString()}</td>
                  <td className="p-3 text-right space-x-2">
                    <button onClick={() => { onSelectProject(p.id); onNavigate("cad-studio"); }} className="text-[#26C6DA] hover:underline">Open</button>
                    <button onClick={() => handleDuplicate(p.id)} className="text-[#929EAD] hover:text-white">Duplicate</button>
                    <button onClick={() => handleRename(p)} className="text-[#929EAD] hover:text-white">Rename</button>
                    <button onClick={() => handleDelete(p)} className="text-red-400 hover:underline">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

interface ReportsProps {
  project: Project;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const ReportsAndExportView: React.FC<ReportsProps> = ({
  project,
  onProjectUpdated,
  notify,
}) => {
  const tp = project.toolpath_result;
  const gv = project.gcode_versions[0];
  const signoff = project.machinist_signoff;
  const signoffReady = signoff.qualified_review && signoff.machine_verified && signoff.dry_run_acknowledged;

  const download = (fmt: "pdf" | "step" | "stl" | "dxf" | "nc", fname: string) => {
    api.downloadExport(project.id, fmt, fname).catch((e) => notify("Export Failed", e.message, "error"));
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[#222C3A] pb-4">
        <div className="cad-section-label text-[#26C6DA]">SHOP-FLOOR DELIVERABLES & SETUP DOCUMENTATION</div>
        <div className="flex items-center gap-2 mt-0.5">
          <FileSpreadsheet className="w-5 h-5 text-[#26C6DA]" />
          <h1 className="text-lg font-semibold text-[#EDF3FA]">Manufacturing Setup Sheet & Exports</h1>
        </div>
        <p className="text-xs text-[#929EAD]">
          Verified engineering deliverables for <span className="text-[#26C6DA]">{project.name}</span>.
        </p>
      </div>

      {/* Export Deliverable Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { fmt: "pdf" as const, title: "PDF Report", sub: "Drawing + CAM Sheet", fname: `${project.id}-report.pdf`, accent: "text-[#26C6DA]" },
          { fmt: "step" as const, title: "STEP B-Rep", sub: "ISO 10303-21 CAD", fname: `${project.id}.step`, accent: "text-[#4285F4]" },
          { fmt: "stl" as const, title: "STL Mesh", sub: "Binary 3D Mesh", fname: `${project.id}.stl`, accent: "text-[#EDF3FA]" },
          { fmt: "dxf" as const, title: "DXF Drawing", sub: "Layered R2010 CAD", fname: `${project.id}.dxf`, accent: "text-[#26C6DA]" },
          { fmt: "nc" as const, title: "NC / G-Code", sub: signoffReady ? "Validated Program" : "Requires Sign-off", fname: `${project.id}.nc`, accent: signoffReady ? "text-emerald-400" : "text-amber-400" },
        ].map((ex) => (
          <button
            key={ex.fmt}
            onClick={() => download(ex.fmt, ex.fname)}
            className="cad-panel hover:border-[#26C6DA]/60 rounded p-3.5 text-left transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold ${ex.accent}`}>{ex.title}</span>
              <Download className={`w-4 h-4 ${ex.accent}`} />
            </div>
            <div className="text-[11px] text-[#929EAD] mt-1 font-mono-tech">{ex.sub}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="cad-panel rounded p-4 space-y-3 text-xs">
          <h2 className="cad-section-label text-[#26C6DA]">Part & Machine Specification</h2>
          <div className="grid grid-cols-2 gap-2 font-mono-tech">
            <div className="text-[#929EAD]">Material</div><div className="text-[#EDF3FA]">{project.material}</div>
            <div className="text-[#929EAD]">Quantity</div><div className="text-[#EDF3FA]">{project.quantity} pcs</div>
            <div className="text-[#929EAD]">Dimensions</div>
            <div className="text-[#EDF3FA]">
              {project.dimensions.length_x ?? project.dimensions.diameter ?? "—"} × {project.dimensions.width_y ?? project.dimensions.diameter ?? "—"} × {project.dimensions.material_thickness ?? project.dimensions.height_z ?? "—"} {project.units}
            </div>
            <div className="text-[#929EAD]">CNC Machine</div><div className="text-[#EDF3FA]">{project.machine_config.machine_model}</div>
            <div className="text-[#929EAD]">Controller / WCS</div><div className="text-[#EDF3FA]">{project.machine_config.controller.toUpperCase()} / {project.machine_config.wcs}</div>
            <div className="text-[#929EAD]">Cycle Time</div><div className="text-[#26C6DA]">{tp ? `${Math.floor(tp.estimated_cycle_time_sec / 60)}m ${Math.round(tp.estimated_cycle_time_sec % 60)}s` : "Not computed"}</div>
            <div className="text-[#929EAD]">G-Code Program</div><div className="text-[#EDF3FA]">{gv ? `${gv.label} (${gv.line_count} lines)` : "None"}</div>
          </div>
        </div>

        <div className="cad-panel rounded p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#26C6DA] cad-section-label">
            <ShieldCheck className="w-4 h-4" />
            <span>Manufacturing Release Gate</span>
          </div>
          {[
            { key: "qualified_review" as const, text: "Qualified machinist reviewed setup sheet, fixtures, and tool stickout." },
            { key: "machine_verified" as const, text: "Controller postprocessor & work coordinate system verified." },
            { key: "dry_run_acknowledged" as const, text: "Controlled dry-run acknowledged prior to live cutting." },
          ].map((item) => (
            <label key={item.key} className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(signoff[item.key])}
                onChange={async (e) => {
                  const updated = await api.updateProject(project.id, {
                    machinist_signoff: { ...signoff, [item.key]: e.target.checked, signed_at: new Date().toISOString() },
                  });
                  onProjectUpdated(updated);
                }}
              />
              <span className="text-[#EDF3FA]">{item.text}</span>
            </label>
          ))}
          <div className="pt-1">
            {signoffReady ? (
              <div className="text-emerald-400 flex items-center gap-1.5 font-mono-tech">
                <CheckCircle2 className="w-4 h-4" /> RELEASED FOR NC DOWNLOAD
              </div>
            ) : (
              <div className="text-amber-400 font-mono-tech">Complete all 3 checks to unlock NC download.</div>
            )}
          </div>
        </div>
      </div>

      <div className="cad-panel rounded p-4 overflow-x-auto">
        <h2 className="cad-section-label mb-3">Tool List & CAM Operations</h2>
        <table className="w-full text-xs">
          <thead className="border-b border-[#242E3D] text-[#7D8C9E] font-mono-tech text-left">
            <tr>
              <th className="py-2 pr-3">Operation</th>
              <th className="py-2 pr-3">Tool</th>
              <th className="py-2 pr-3">Strategy</th>
              <th className="py-2 pr-3">Depth</th>
              <th className="py-2">RPM / Feed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2734] font-mono-tech">
            {project.operations.map((op) => (
              <tr key={op.id}>
                <td className="py-2 pr-3 text-[#EDF3FA]">{op.name}</td>
                <td className="py-2 pr-3 text-[#26C6DA]">T{op.tool.tool_number} Ø{op.tool.diameter}mm {op.tool.tool_type}</td>
                <td className="py-2 pr-3 text-[#929EAD]">{op.strategy}</td>
                <td className="py-2 pr-3">Z-{op.target_depth} mm (ap {op.stepdown})</td>
                <td className="py-2">{op.spindle_speed} RPM / {op.feed_rate} mm/min</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface SettingsViewProps {
  theme: "dark" | "light";
  onToggleTheme: (t: "dark" | "light") => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ theme, onToggleTheme, notify }) => {
  const [engines, setEngines] = useState<Record<string, any>>({});
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getSettings().then((res) => {
      setSettings(res.settings);
      setEngines(res.engines);
    });
  }, []);

  const saveSettings = async (extra: Record<string, unknown> = {}) => {
    setSaving(true);
    try {
      const payload = { ...settings, ...extra };
      if (apiKeyInput.trim()) payload.gemini_api_key = apiKeyInput.trim();
      const res = await api.updateSettings(payload);
      setSettings(res.settings);
      setEngines(res.engines);
      setApiKeyInput("");
      notify("Settings Updated", "Server configuration and engine status synced.", "success");
    } catch (err: any) {
      notify("Settings Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
      <div className="border-b border-[#222C3A] pb-4">
        <div className="cad-section-label text-[#26C6DA]">SYSTEM DIAGNOSTICS & PREFERENCES</div>
        <h1 className="text-lg font-semibold text-[#EDF3FA] mt-0.5">Workstation & Engine Settings</h1>
        <p className="text-xs text-[#929EAD]">Manage CAD/CAM backend engines, server-side Gemini API key, theme, and safety defaults.</p>
      </div>

      <div className="cad-panel rounded p-4 space-y-3">
        <div className="flex items-center gap-2 cad-section-label text-[#26C6DA]">
          <Server className="w-4 h-4" /> Integrated CAD / CAM / AI Engine Status
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {Object.entries(engines).map(([key, eng]: [string, any]) => {
            const ok = eng.available ?? eng.api_key_configured;
            return (
              <div key={key} className="cad-panel-elevated rounded p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#EDF3FA]">{eng.name}</span>
                  <span className={`text-[10px] font-mono-tech px-1.5 py-0.5 rounded ${ok ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-300"}`}>
                    {ok ? "ONLINE" : "FALLBACK"}
                  </span>
                </div>
                <div className="text-[11px] font-mono-tech text-[#929EAD]">
                  {eng.version ? `v${eng.version}` : eng.detail || eng.mode}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="cad-panel rounded p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 cad-section-label text-[#26C6DA]">
            <Key className="w-4 h-4" /> Server-Side Gemini API Configuration
          </div>
          <p className="text-[#929EAD]">
            API keys are stored exclusively on the FastAPI backend (never exposed to browser clients).
          </p>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={engines.ai_engine?.api_key_configured ? "Key configured on server (enter new key to replace)" : "Paste Google Gemini API key..."}
            className="w-full cad-input px-3 py-2 font-mono-tech"
          />
          <div className="flex gap-2">
            <button onClick={() => saveSettings()} disabled={saving} className="px-4 py-1.5 rounded bg-[#26C6DA] text-[#0B0E13] font-semibold">
              Save Server Settings
            </button>
            {engines.ai_engine?.api_key_configured && (
              <button onClick={() => saveSettings({ clear_gemini_api_key: true })} className="px-3 py-1.5 rounded bg-[#1B2430] border border-red-500/40 text-red-400">
                Clear Key
              </button>
            )}
          </div>
        </div>

        <div className="cad-panel rounded p-4 space-y-3 text-xs">
          <div className="cad-section-label text-[#26C6DA]">Interface & Safety Preferences</div>
          <div className="flex items-center justify-between py-1">
            <span>Workspace Theme</span>
            <div className="flex gap-2">
              <button
                onClick={() => onToggleTheme("dark")}
                className={`px-3 py-1.5 rounded border flex items-center gap-1.5 ${theme === "dark" ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]" : "border-[#2A3544]"}`}
              >
                <Moon className="w-3.5 h-3.5" /> Dark Industrial
              </button>
              <button
                onClick={() => onToggleTheme("light")}
                className={`px-3 py-1.5 rounded border flex items-center gap-1.5 ${theme === "light" ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]" : "border-[#2A3544]"}`}
              >
                <Sun className="w-3.5 h-3.5" /> Light
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between py-1">
            <span>Default Safe Retract Z (mm)</span>
            <input
              type="number"
              value={settings.default_safe_z_mm ?? 10}
              onChange={(e) => setSettings((s) => ({ ...s, default_safe_z_mm: Number(e.target.value) }))}
              className="w-24 cad-input px-2 py-1 font-mono-tech text-right"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

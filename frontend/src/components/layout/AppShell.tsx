import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  FileSpreadsheet,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  Menu,
  PencilRuler,
  Play,
  PlusSquare,
  Route,
  Settings,
  Sliders,
  Sparkles,
  Upload,
  User,
  X,
} from "lucide-react";
import type { Project, SectionId } from "../../types/cnc";

interface NavItem {
  id: SectionId;
  label: string;
  group: string;
  icon: React.FC<{ className?: string }>;
  shortcut?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Overview Dashboard", group: "WORKSPACE", icon: LayoutDashboard, shortcut: "1" },
  { id: "new-project", label: "New CNC Project", group: "WORKSPACE", icon: PlusSquare, shortcut: "2" },
  { id: "upload", label: "Design Upload Center", group: "DESIGN & AI", icon: Upload, shortcut: "3" },
  { id: "ai-copilot", label: "AI Engineering Analysis", group: "DESIGN & AI", icon: Sparkles, shortcut: "4" },
  { id: "cad-studio", label: "CAD Model Studio", group: "GEOMETRY", icon: Box, shortcut: "5" },
  { id: "drawing-studio", label: "Technical Drawing Studio", group: "GEOMETRY", icon: PencilRuler, shortcut: "6" },
  { id: "machine-config", label: "CNC Machine Config", group: "CAM & CNC", icon: Sliders, shortcut: "7" },
  { id: "toolpath", label: "Toolpath Generator", group: "CAM & CNC", icon: Route, shortcut: "8" },
  { id: "simulation", label: "Machining Simulation", group: "CAM & CNC", icon: Play, shortcut: "9" },
  { id: "gcode-editor", label: "G-code Editor", group: "OUTPUT", icon: Code2 },
  { id: "library", label: "Project Library", group: "MANAGEMENT", icon: FolderKanban },
  { id: "reports", label: "Reports & Export", group: "OUTPUT", icon: FileSpreadsheet },
  { id: "settings", label: "Settings", group: "MANAGEMENT", icon: Settings },
];

const PIPELINE_STEPS: Array<{ id: SectionId; label: string }> = [
  { id: "upload", label: "References" },
  { id: "ai-copilot", label: "AI Analysis" },
  { id: "cad-studio", label: "3D CAD" },
  { id: "drawing-studio", label: "2D Drawing" },
  { id: "machine-config", label: "Machine" },
  { id: "toolpath", label: "CAM" },
  { id: "simulation", label: "Sim" },
  { id: "gcode-editor", label: "G-Code" },
  { id: "reports", label: "Export" },
];

interface AppShellProps {
  activeSection: SectionId;
  onSelectSection: (s: SectionId) => void;
  activeProject: Project | null;
  projects: Project[];
  onSelectProject: (id: string) => void;
  saveStatus: "saved" | "saving" | "unsaved";
  notifications: Array<{ id: string; title: string; detail: string; severity: "info" | "warning" | "error" | "success" }>;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onSelectSection,
  activeProject,
  projects,
  onSelectProject,
  saveStatus,
  notifications,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const hasWarnings = (activeProject?.toolpath_result?.warnings?.length ?? 0) > 0;
  const hasErrors = activeProject?.toolpath_result?.warnings?.some((w) => w.severity === "error") ?? false;

  const machineStatus = !activeProject
    ? { label: "NO PART", dot: "bg-[#929EAD]", color: "text-[#929EAD] border-[#2A3544] bg-[#151C26]" }
    : hasErrors
      ? { label: "LIMIT / COLLISION", dot: "bg-red-400", color: "text-red-400 border-red-500/40 bg-red-500/10" }
      : hasWarnings
        ? { label: "CAM WARNING", dot: "bg-amber-400", color: "text-amber-400 border-amber-500/40 bg-amber-500/10" }
        : activeProject.toolpath_result?.valid_for_export
          ? { label: "CAM VALIDATED", dot: "bg-emerald-400", color: "text-emerald-400 border-emerald-500/40 bg-emerald-500/10" }
          : { label: "MACHINE READY", dot: "bg-[#26C6DA]", color: "text-[#26C6DA] border-[#26C6DA]/35 bg-[#26C6DA]/10" };

  const groups = ["WORKSPACE", "DESIGN & AI", "GEOMETRY", "CAM & CNC", "OUTPUT", "MANAGEMENT"];

  const renderSidebarContent = (isMobile = false) => (
    <>
      <div className="flex-1 overflow-y-auto py-2.5 px-2 space-y-3.5">
        {groups.map((grp) => {
          const items = NAV_ITEMS.filter((i) => i.group === grp);
          return (
            <div key={grp}>
              {(!collapsed || isMobile) && (
                <div className="px-2.5 pb-1.5 text-[9.5px] font-mono-tech font-semibold tracking-[0.16em] text-[#5D6D82]">
                  {grp}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectSection(item.id);
                        if (isMobile) setMobileNavOpen(false);
                      }}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-[12px] font-medium transition-all relative ${
                        isActive
                          ? "bg-[#1B2430] text-[#26C6DA] border border-[#26C6DA]/35 shadow-sm"
                          : "text-[#929EAD] hover:text-[#EDF3FA] hover:bg-[#151C26] border border-transparent"
                      }`}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-[#26C6DA] rounded-r" />
                      )}
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#26C6DA]" : "text-[#7A889B]"}`} />
                      {(!collapsed || isMobile) && (
                        <>
                          <span className="truncate flex-1 text-left">{item.label}</span>
                          {item.shortcut && (
                            <span className="text-[9.5px] font-mono-tech px-1 py-0.5 rounded bg-[#0B0E13]/60 text-[#5B6B7F]">
                              ^{item.shortcut}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {!isMobile && (
        <div className="p-2 border-t border-[#222C3A] flex items-center justify-between gap-2 bg-[#0E131B]">
          {!collapsed && (
            <span className="text-[10px] font-mono-tech text-[#5D6D82] px-1 truncate">
              v1.0 · INDUSTRIAL CAM
            </span>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded bg-[#151C26] border border-[#242E3D] hover:border-[#26C6DA]/50 text-[#929EAD] hover:text-[#EDF3FA] ml-auto"
            title="Toggle Sidebar"
          >
            {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}
    </>
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E13] text-[#EDF3FA] overflow-hidden">
      {/* Top Industrial Navigation Bar */}
      <header className="h-12 shrink-0 bg-[#10151D] border-b border-[#222C3A] px-3 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setMobileNavOpen(true)}
            className="md:hidden p-1.5 rounded bg-[#151C26] border border-[#242E3D] text-[#929EAD]"
            title="Open Navigation"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            onClick={() => onSelectSection("dashboard")}
            className="flex items-center gap-2.5 group focus:outline-none shrink-0"
            title="AI CNC Studio — Overview Dashboard"
          >
            <div className="w-7 h-7 rounded bg-[#151C26] border border-[#26C6DA]/55 flex items-center justify-center shadow-inner">
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                <path d="M12 2L20 6.5V17.5L12 22L4 17.5V6.5L12 2Z" stroke="#26C6DA" strokeWidth="1.6" />
                <circle cx="12" cy="12" r="3" stroke="#EDF3FA" strokeWidth="1.4" />
                <path d="M12 2V9M12 15V22M4 6.5L9.5 9.8M14.5 14.2L20 17.5" stroke="#4285F4" strokeWidth="1.2" />
              </svg>
            </div>
            <div className="flex flex-col text-left leading-tight">
              <span className="text-[13px] font-semibold tracking-wider text-[#EDF3FA] group-hover:text-[#26C6DA] transition-colors">
                AI CNC STUDIO
              </span>
              <span className="text-[9px] font-mono-tech uppercase tracking-[0.18em] text-[#7D8C9E]">
                CAD · CAM · POST
              </span>
            </div>
          </button>

          <div className="h-5 w-px bg-[#242E3D] mx-1 hidden sm:block" />

          {/* Active Project Selector */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono-tech uppercase tracking-wider text-[#6D7D90] hidden lg:inline">
              PART
            </span>
            <select
              value={activeProject?.id ?? ""}
              onChange={(e) => e.target.value && onSelectProject(e.target.value)}
              className="bg-[#151C26] border border-[#283344] hover:border-[#26C6DA]/50 rounded px-2.5 py-1 text-xs font-medium text-[#EDF3FA] max-w-[170px] sm:max-w-[240px] truncate focus:outline-none focus:border-[#26C6DA]"
              title="Switch active CNC project"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sample_code ? `[${p.sample_code}] ` : ""}
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Center Compact Workflow Breadcrumb on wide viewports */}
        <div className="hidden 2xl:flex items-center gap-1 px-2 py-1 rounded bg-[#0B0E13] border border-[#202937]">
          {PIPELINE_STEPS.map((st, idx) => {
            const active = activeSection === st.id;
            return (
              <React.Fragment key={st.id}>
                <button
                  onClick={() => onSelectSection(st.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono-tech transition-colors ${
                    active ? "bg-[#26C6DA]/15 text-[#26C6DA] font-semibold" : "text-[#7D8C9E] hover:text-[#EDF3FA]"
                  }`}
                >
                  {st.label}
                </button>
                {idx < PIPELINE_STEPS.length - 1 && <span className="text-[#2D3A4D] text-[10px]">›</span>}
              </React.Fragment>
            );
          })}
        </div>

        {/* Right Telemetry & Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {activeProject && (
            <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded bg-[#151C26] border border-[#222C3A] text-[11px] font-mono-tech text-[#929EAD]">
              <Cpu className="w-3.5 h-3.5 text-[#4285F4]" />
              <span className="truncate max-w-[160px]">{activeProject.machine_config.machine_model}</span>
              <span className="text-[#2D3A4D]">|</span>
              <span className="text-[#EDF3FA]">{activeProject.machine_config.controller.toUpperCase()}</span>
              <span className="text-[#2D3A4D]">|</span>
              <span className="text-[#26C6DA]">{activeProject.machine_config.wcs}</span>
            </div>
          )}

          {/* Machine Status Indicator */}
          <div className={`px-2 sm:px-2.5 py-1 rounded border text-[10px] font-mono-tech font-semibold flex items-center gap-1.5 ${machineStatus.color}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${machineStatus.dot}`} />
            <span className="hidden sm:inline">{machineStatus.label}</span>
          </div>

          {/* Save Status */}
          <div
            className="px-2 py-1 rounded bg-[#151C26] border border-[#222C3A] text-[10px] font-mono-tech flex items-center gap-1.5 text-[#929EAD]"
            title="Persistence Status"
          >
            {saveStatus === "saving" ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                <span className="hidden md:inline text-amber-300">SAVING</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span className="hidden md:inline">SYNCED</span>
              </>
            )}
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifications((v) => !v);
                setShowProfile(false);
              }}
              className="p-1.5 rounded bg-[#151C26] border border-[#222C3A] hover:border-[#26C6DA]/60 text-[#929EAD] hover:text-[#EDF3FA] relative transition-colors"
              title="System Notifications"
            >
              <Bell className="w-4 h-4" />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#26C6DA] text-[#0B0E13] text-[9px] font-bold flex items-center justify-center">
                  {Math.min(9, notifications.length)}
                </span>
              )}
            </button>
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-[#1B2430] border border-[#2D3A4D] rounded shadow-2xl z-50 overflow-hidden">
                <div className="px-3 py-2 border-b border-[#263244] flex items-center justify-between">
                  <span className="text-[11px] font-mono-tech font-semibold tracking-wider uppercase">System Telemetry Log</span>
                  <button onClick={() => setShowNotifications(false)} className="text-[#929EAD] hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#242E3D]">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-[#929EAD] text-center">No recent events.</div>
                  ) : (
                    notifications.slice(0, 12).map((n) => (
                      <div key={n.id} className="p-2.5 text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-[#EDF3FA]">
                          {n.severity === "error" && <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                          {n.severity === "warning" && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          {n.severity === "success" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          <span>{n.title}</span>
                        </div>
                        <p className="text-[11px] text-[#929EAD] mt-0.5">{n.detail}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setShowHelp(true)}
            className="p-1.5 rounded bg-[#151C26] border border-[#222C3A] hover:border-[#26C6DA]/60 text-[#929EAD] hover:text-[#EDF3FA] transition-colors"
            title="Engineering Help & Keyboard Shortcuts"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <div className="relative">
            <button
              onClick={() => {
                setShowProfile((v) => !v);
                setShowNotifications(false);
              }}
              className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#151C26] border border-[#222C3A] hover:border-[#26C6DA]/50 text-xs text-[#EDF3FA]"
              title="Manufacturing Engineer Profile"
            >
              <User className="w-3.5 h-3.5 text-[#26C6DA]" />
              <span className="hidden lg:inline">Lead CAM Eng.</span>
            </button>
            {showProfile && (
              <div className="absolute right-0 mt-2 w-60 bg-[#1B2430] border border-[#2D3A4D] rounded shadow-2xl z-50 p-3 text-xs space-y-2">
                <div className="font-semibold text-[#EDF3FA]">Lead Manufacturing Engineer</div>
                <div className="text-[#929EAD] font-mono-tech text-[11px]">Station: CNC-CAM-WS01</div>
                <div className="pt-2 border-t border-[#263244] flex justify-between">
                  <button
                    onClick={() => {
                      setShowProfile(false);
                      onSelectSection("settings");
                    }}
                    className="text-[#26C6DA] hover:underline"
                  >
                    Open Workstation Settings
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden md:flex ${
            collapsed ? "w-14" : "w-60"
          } shrink-0 bg-[#10151D] border-r border-[#222C3A] flex-col transition-all duration-200 select-none`}
        >
          {renderSidebarContent(false)}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div className="w-64 bg-[#10151D] border-r border-[#222C3A] flex flex-col h-full shadow-2xl">
              <div className="h-12 px-3 border-b border-[#222C3A] flex items-center justify-between">
                <span className="text-xs font-mono-tech font-semibold text-[#26C6DA]">NAVIGATION</span>
                <button onClick={() => setMobileNavOpen(false)} className="text-[#929EAD] hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderSidebarContent(true)}
            </div>
            <div className="flex-1 bg-black/60" onClick={() => setMobileNavOpen(false)} />
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 min-w-0 min-h-0 overflow-auto bg-[#0B0E13]">{children}</main>
      </div>

      {/* Industrial Workstation Bottom Status Strip */}
      <footer className="h-6 shrink-0 bg-[#10151D] border-t border-[#222C3A] px-3 flex items-center justify-between text-[10px] font-mono-tech text-[#7D8C9E] select-none">
        <div className="flex items-center gap-3 truncate">
          <span className="text-[#26C6DA] font-semibold">AI CNC STUDIO</span>
          <span className="hidden sm:inline">From Design to Manufacturing. Powered by AI.</span>
          {activeProject && (
            <>
              <span className="text-[#2B3748]">|</span>
              <span className="hidden md:inline">UNITS: {activeProject.units.toUpperCase()}</span>
              <span className="hidden lg:inline">MAT: {activeProject.material}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline">B-REP: Open CASCADE</span>
          <span className="hidden md:inline">CAM: Shapely Offset</span>
          <span className="text-[#EDF3FA]">Ctrl+1..9 Nav</span>
        </div>
      </footer>

      {/* Help & Documentation Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#151C26] border border-[#2A3544] rounded w-full max-w-2xl shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-[#1B2430] border-b border-[#2A3544] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#26C6DA]" />
                <h3 className="text-sm font-semibold">AI CNC Studio — Engineering Reference & Shortcuts</h3>
              </div>
              <button onClick={() => setShowHelp(false)} className="text-[#929EAD] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4 text-xs text-[#929EAD] max-h-[75vh] overflow-y-auto">
              <div>
                <h4 className="text-[#EDF3FA] font-semibold mb-1.5">Recommended CAD → CAM → CNC Workflow</h4>
                <ol className="list-decimal list-inside space-y-1">
                  <li>Create a project or open <strong className="text-[#EDF3FA]">SAMPLE 01 / SAMPLE 02</strong> from the Overview Dashboard.</li>
                  <li>Upload photos, 2D drawings (PNG/PDF/DXF), or 3D models (STEP/STL/OBJ) in <strong className="text-[#EDF3FA]">Design Upload Center</strong>.</li>
                  <li>Run <strong className="text-[#EDF3FA]">CNC Engineering Copilot</strong> and human-confirm extracted dimensions before updating geometry.</li>
                  <li>Inspect B-Rep solid geometry, bounding box, volume, and feature tree in <strong className="text-[#EDF3FA]">CAD Model Studio</strong>.</li>
                  <li>Configure machine, controller, tooling, and verified cutting parameters in <strong className="text-[#EDF3FA]">CNC Machine Config</strong>.</li>
                  <li>Generate computational toolpaths in <strong className="text-[#EDF3FA]">Toolpath Generator</strong> and verify zero collisions in <strong className="text-[#EDF3FA]">Machining Simulation</strong>.</li>
                  <li>Postprocess & review machine-specific G-code in <strong className="text-[#EDF3FA]">G-code Editor</strong>, complete machinist sign-off, and export.</li>
                </ol>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#242E3D]">
                <div>
                  <h4 className="text-[#EDF3FA] font-semibold mb-1">Keyboard Shortcuts</h4>
                  <div className="space-y-1 font-mono-tech text-[11px]">
                    <div className="flex justify-between"><span>Ctrl + 1..9</span><span className="text-[#26C6DA]">Switch Modules</span></div>
                    <div className="flex justify-between"><span>LMB / RMB / Wheel</span><span className="text-[#26C6DA]">Orbit / Pan / Zoom</span></div>
                  </div>
                </div>
                <div>
                  <h4 className="text-[#EDF3FA] font-semibold mb-1">Safety Verification Mandate</h4>
                  <p className="text-[11px] leading-relaxed">
                    All generated NC programs require qualified machinist review, machine-specific tool offset verification,
                    and a controlled dry-run above part Z0 prior to cutting stock.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

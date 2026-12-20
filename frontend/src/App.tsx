import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { api } from "./api/client";
import { AppShell, NAV_ITEMS } from "./components/layout/AppShell";
import { OverviewDashboard } from "./components/views/OverviewDashboard";
import { NewProjectWizard } from "./components/views/NewProjectWizard";
import { AIEngineeringCopilotView, DesignUploadCenter } from "./components/views/UploadAndCopilotView";
import { CadModelStudio } from "./components/views/CadModelStudio";
import { TechnicalDrawingStudio } from "./components/views/TechnicalDrawingStudio";
import { CncMachineConfigView, ToolpathGeneratorView } from "./components/views/MachineAndToolpathView";
import { MachiningSimulationView } from "./components/views/MachiningSimulationView";
import { GCodeEditorView } from "./components/views/GCodeEditorView";
import { ProjectLibraryView, ReportsAndExportView, SettingsView } from "./components/views/LibraryReportsSettingsView";
import type { Project, SectionId } from "./types/cnc";

interface ToastItem {
  id: string;
  title: string;
  detail: string;
  severity: "info" | "warning" | "error" | "success";
}

export function App() {
  const [activeSection, setActiveSection] = useState<SectionId>("dashboard");
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [catalog, setCatalog] = useState<{
    materials: Record<string, any>;
    machines: Record<string, any[]>;
    controllers: Record<string, any>;
  }>({ materials: {}, machines: {}, controllers: {} });
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (title: string, detail: string, severity: "info" | "warning" | "error" | "success" = "info") => {
      const item: ToastItem = { id: `${Date.now()}-${Math.random()}`, title, detail, severity };
      setToasts((prev) => [...prev.slice(-3), item]);
      setNotifications((prev) => [item, ...prev.slice(0, 19)]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id));
      }, 4500);
    },
    [],
  );

  const loadAll = useCallback(async () => {
    try {
      const [projList, cat] = await Promise.all([api.listProjects(), api.getCatalog()]);
      setProjects(projList);
      setCatalog(cat);
      setActiveProjectId((prev) => {
        if (prev && projList.some((p) => p.id === prev)) return prev;
        return projList[0]?.id ?? "";
      });
    } catch (err: any) {
      notify("Backend Connection Error", err.message || "Failed to reach FastAPI server on port 8000.", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === "light") {
      html.classList.remove("dark");
      html.classList.add("light");
    } else {
      html.classList.remove("light");
      html.classList.add("dark");
    }
  }, [theme]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key >= "1" && e.key <= "9") {
        const idx = Number(e.key) - 1;
        if (NAV_ITEMS[idx]) {
          e.preventDefault();
          setActiveSection(NAV_ITEMS[idx].id);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const handleProjectUpdated = (updated: Project) => {
    setSaveStatus("saving");
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
    });
    setActiveProjectId(updated.id);
    setTimeout(() => setSaveStatus("saved"), 250);
  };

  const renderSection = () => {
    if (loading) {
      return (
        <div className="p-8 space-y-4 max-w-6xl mx-auto animate-pulse">
          <div className="h-28 bg-[#151C26] border border-[#242E3D] rounded" />
          <div className="grid grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 bg-[#151C26] border border-[#242E3D] rounded" />
            ))}
          </div>
          <div className="h-80 bg-[#151C26] border border-[#242E3D] rounded" />
        </div>
      );
    }

    if (activeSection === "dashboard") {
      return (
        <OverviewDashboard
          projects={projects}
          activeProject={activeProject}
          onSelectProject={(id) => setActiveProjectId(id)}
          onNavigate={setActiveSection}
        />
      );
    }

    if (activeSection === "new-project") {
      return (
        <NewProjectWizard
          materials={catalog.materials}
          machines={catalog.machines}
          onCreated={(proj, next) => {
            handleProjectUpdated(proj);
            setActiveSection(next);
          }}
          onCancel={() => setActiveSection("dashboard")}
          notify={notify}
        />
      );
    }

    if (activeSection === "library") {
      return (
        <ProjectLibraryView
          projects={projects}
          activeProject={activeProject}
          onSelectProject={(id) => setActiveProjectId(id)}
          onNavigate={setActiveSection}
          onRefreshProjects={loadAll}
          notify={notify}
        />
      );
    }

    if (activeSection === "settings") {
      return <SettingsView theme={theme} onToggleTheme={setTheme} notify={notify} />;
    }

    if (!activeProject) {
      return (
        <div className="p-12 text-center space-y-3">
          <div className="text-sm font-semibold text-[#EDF3FA]">No Active Engineering Project</div>
          <button
            onClick={() => setActiveSection("new-project")}
            className="px-4 py-2 rounded bg-[#26C6DA] text-[#0B0E13] text-xs font-semibold"
          >
            Create New CNC Project
          </button>
        </div>
      );
    }

    switch (activeSection) {
      case "upload":
        return (
          <DesignUploadCenter
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            onNavigate={setActiveSection}
            notify={notify}
          />
        );
      case "ai-copilot":
        return (
          <AIEngineeringCopilotView
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            onNavigate={setActiveSection}
            notify={notify}
          />
        );
      case "cad-studio":
        return (
          <CadModelStudio
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            notify={notify}
          />
        );
      case "drawing-studio":
        return (
          <TechnicalDrawingStudio
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            notify={notify}
          />
        );
      case "machine-config":
        return (
          <CncMachineConfigView
            project={activeProject}
            materials={catalog.materials}
            machines={catalog.machines}
            controllers={catalog.controllers}
            onProjectUpdated={handleProjectUpdated}
            onNavigate={setActiveSection}
            notify={notify}
          />
        );
      case "toolpath":
        return (
          <ToolpathGeneratorView
            project={activeProject}
            materials={catalog.materials}
            machines={catalog.machines}
            controllers={catalog.controllers}
            onProjectUpdated={handleProjectUpdated}
            onNavigate={setActiveSection}
            notify={notify}
          />
        );
      case "simulation":
        return (
          <MachiningSimulationView
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            onNavigate={setActiveSection}
            notify={notify}
          />
        );
      case "gcode-editor":
        return (
          <GCodeEditorView
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            notify={notify}
          />
        );
      case "reports":
        return (
          <ReportsAndExportView
            project={activeProject}
            onProjectUpdated={handleProjectUpdated}
            notify={notify}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        activeProject={activeProject}
        projects={projects}
        onSelectProject={(id) => setActiveProjectId(id)}
        saveStatus={saveStatus}
        notifications={notifications}
      >
        {renderSection()}
      </AppShell>

      <div className="fixed bottom-4 right-4 z-50 space-y-2 w-80 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto bg-[#1B2430] border border-[#2D3A4D] rounded p-3 shadow-2xl flex items-start gap-2.5 text-xs"
          >
            {t.severity === "success" && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
            {t.severity === "warning" && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
            {t.severity === "error" && <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />}
            {t.severity === "info" && <Info className="w-4 h-4 text-[#26C6DA] shrink-0 mt-0.5" />}
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[#EDF3FA]">{t.title}</div>
              <div className="text-[11px] text-[#929EAD] mt-0.5">{t.detail}</div>
            </div>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-[#929EAD] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

export default App;

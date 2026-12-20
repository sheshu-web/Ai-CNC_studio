import React from "react";
import {
  ArrowRight,
  Box,
  CheckCircle2,
  Clock,
  Code2,
  FolderOpen,
  Layers,
  Play,
  Plus,
  Route,
  Sparkles,
  Upload,
} from "lucide-react";
import type { Project, SectionId } from "../../types/cnc";
import { PartThumbnailSvg } from "../common/MachineIllustrations";

interface OverviewDashboardProps {
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (id: string) => void;
  onNavigate: (section: SectionId) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  projects,
  activeProject,
  onSelectProject,
  onNavigate,
}) => {
  const nonArchived = projects.filter((p) => p.status !== "archived");
  const totalProjects = nonArchived.length;
  const cadModelsCreated = nonArchived.filter((p) => p.part_template !== "custom_parametric" || p.dimensions.length_x).length;
  const toolpathsGenerated = nonArchived.filter((p) => (p.toolpath_result?.segments?.length ?? 0) > 0).length;
  const gcodeExported = nonArchived.reduce((acc, p) => acc + p.gcode_versions.length, 0);

  const recentProjects = nonArchived.slice(0, 6);
  const sampleGallery = nonArchived.filter((p) => p.is_sample);

  const timeline = nonArchived
    .flatMap((p) =>
      p.activity_log.map((a) => ({
        ...a,
        projectName: p.name,
        projectId: p.id,
      })),
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 8);

  const openAndGo = (projectId: string, target: SectionId) => {
    onSelectProject(projectId);
    onNavigate(target);
  };

  return (
    <div className="p-4 sm:p-6 max-w-[1640px] mx-auto space-y-6">
      {/* Welcome Workstation Header */}
      <section className="cad-panel rounded p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6 cad-grid-bg relative overflow-hidden">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-[#10151D] border border-[#26C6DA]/35 text-[10px] font-mono-tech uppercase tracking-[0.16em] text-[#26C6DA]">
            <Sparkles className="w-3 h-3" />
            <span>AI CNC STUDIO WORKSTATION · PRODUCTION CAM SUITE</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#EDF3FA]">
            Engineering starts with an idea.
          </h1>
          <p className="text-sm text-[#929EAD] leading-relaxed">
            Transform drawings and concepts into manufacturing-ready CNC workflows. Built on Open CASCADE B-Rep
            solid modeling, Shapely computational toolpaths, and server-side Gemini Vision Copilot.
          </p>
        </div>

        {/* 4 Quick Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0 xl:w-[460px]">
          <button
            onClick={() => onNavigate("new-project")}
            className="flex items-center justify-between gap-3 px-4 py-3 rounded bg-[#26C6DA] hover:bg-[#33D1E4] text-[#0B0E13] text-xs font-semibold transition-colors shadow-sm"
          >
            <span className="flex items-center gap-2">
              <Plus className="w-4 h-4" />
              Create New Project
            </span>
            <span className="font-mono-tech text-[10px] opacity-75">01</span>
          </button>
          <button
            onClick={() => onNavigate("upload")}
            className="flex items-center justify-between gap-3 px-4 py-3 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#2C394B] hover:border-[#26C6DA]/50 text-[#EDF3FA] text-xs font-medium transition-colors"
          >
            <span className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#26C6DA]" />
              Upload Technical Drawing
            </span>
            <span className="font-mono-tech text-[10px] text-[#7D8C9E]">02</span>
          </button>
          <button
            onClick={() => openAndGo("sample-02-3d-plate", "cad-studio")}
            className="flex items-center justify-between gap-3 px-4 py-3 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#2C394B] hover:border-[#4285F4]/50 text-[#EDF3FA] text-xs font-medium transition-colors"
          >
            <span className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#4285F4]" />
              Open Sample Project
            </span>
            <span className="font-mono-tech text-[10px] text-[#7D8C9E]">03</span>
          </button>
          <button
            onClick={() => activeProject && onNavigate("cad-studio")}
            disabled={!activeProject}
            className="flex items-center justify-between gap-3 px-4 py-3 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#2C394B] hover:border-emerald-400/50 text-[#EDF3FA] text-xs font-medium transition-colors disabled:opacity-40"
          >
            <span className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-emerald-400" />
              Continue Previous Project
            </span>
            <span className="font-mono-tech text-[10px] text-[#7D8C9E]">04</span>
          </button>
        </div>
      </section>

      {/* Project Statistics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Projects", sub: "Active workspace parts", value: totalProjects, icon: Layers, accent: "text-[#EDF3FA]", rail: "bg-[#929EAD]" },
          { label: "CAD Models Created", sub: "B-Rep & mesh geometry", value: cadModelsCreated, icon: Box, accent: "text-[#26C6DA]", rail: "bg-[#26C6DA]" },
          { label: "Toolpaths Generated", sub: "Validated CAM operations", value: toolpathsGenerated, icon: Route, accent: "text-[#4285F4]", rail: "bg-[#4285F4]" },
          { label: "G-Code Programs", sub: "Postprocessed NC revs", value: gcodeExported, icon: Code2, accent: "text-emerald-400", rail: "bg-emerald-400" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="cad-panel rounded p-4 relative overflow-hidden flex items-center justify-between">
              <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${stat.rail}`} />
              <div className="pl-1.5">
                <div className="cad-section-label">{stat.label}</div>
                <div className={`text-2xl font-mono-tech font-semibold mt-1 ${stat.accent}`}>{stat.value}</div>
                <div className="text-[11px] text-[#7D8C9E] mt-0.5">{stat.sub}</div>
              </div>
              <div className="w-10 h-10 rounded bg-[#10151D] border border-[#263244] flex items-center justify-center shrink-0">
                <Icon className={`w-4 h-4 ${stat.accent}`} />
              </div>
            </div>
          );
        })}
      </section>

      {/* Main Split: Recent Projects + Manufacturing Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-8 cad-panel rounded p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#222C3A] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#EDF3FA]">Recent Engineering Projects</h2>
              <p className="text-xs text-[#929EAD]">Active CAD/CAM workspaces, stock specifications, and machining readiness</p>
            </div>
            <button
              onClick={() => onNavigate("library")}
              className="px-2.5 py-1 rounded bg-[#1B2430] border border-[#2A3544] hover:border-[#26C6DA]/60 text-xs text-[#26C6DA] flex items-center gap-1"
            >
              <span>Library</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {recentProjects.map((p) => {
              const isSelected = activeProject?.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`cad-panel-elevated rounded p-3.5 flex flex-col justify-between transition-all ${
                    isSelected ? "border-[#26C6DA]/70" : "hover:border-[#3A4A60]"
                  }`}
                >
                  <div>
                    <div className="h-24 bg-[#0B0E13] border border-[#222C3A] rounded mb-3 p-2 relative">
                      <PartThumbnailSvg template={p.part_template} />
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#151C26] border border-[#2A3544] text-[9px] font-mono-tech uppercase text-[#26C6DA]">
                        {p.status}
                      </span>
                    </div>
                    <h3 className="text-xs font-semibold text-[#EDF3FA] line-clamp-1" title={p.name}>
                      {p.name}
                    </h3>
                    <div className="mt-2.5 space-y-1 text-[11px] font-mono-tech border-t border-[#242E3D] pt-2">
                      <div className="flex justify-between">
                        <span className="text-[#7D8C9E]">MACHINE</span>
                        <span className="text-[#EDF3FA] uppercase">{p.machine_config.machine_type}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#7D8C9E]">MATERIAL</span>
                        <span className="text-[#EDF3FA] truncate max-w-[130px]">{p.material}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#7D8C9E]">MODIFIED</span>
                        <span className="text-[#929EAD]">{new Date(p.updated_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => openAndGo(p.id, p.sample_code === "SAMPLE 01" ? "drawing-studio" : "cad-studio")}
                    className="mt-3 w-full py-1.5 rounded bg-[#10151D] hover:bg-[#26C6DA] hover:text-[#0B0E13] border border-[#2C394B] text-xs font-medium text-[#EDF3FA] transition-colors"
                  >
                    Open Project
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Manufacturing Activity Timeline */}
        <section className="xl:col-span-4 cad-panel rounded p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between border-b border-[#222C3A] pb-3 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#EDF3FA]">Manufacturing Activity</h2>
              <p className="text-xs text-[#929EAD]">Real-time CAD, CAM, and NC audit trail</p>
            </div>
            <Clock className="w-4 h-4 text-[#7D8C9E]" />
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[430px] pr-1">
            {timeline.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectProject(item.projectId)}
                className="p-2.5 rounded bg-[#10151D] border border-[#232D3B] hover:border-[#26C6DA]/45 cursor-pointer transition-colors relative pl-4"
              >
                <span className="absolute left-1.5 top-3.5 w-1.5 h-1.5 rounded-full bg-[#26C6DA]" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-mono-tech uppercase px-1.5 py-0.5 rounded bg-[#151C26] border border-[#242E3D] text-[#26C6DA]">
                    {item.category}
                  </span>
                  <span className="text-[10px] font-mono-tech text-[#637387]">
                    {new Date(item.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <div className="text-xs font-medium text-[#EDF3FA] mt-1">{item.title}</div>
                <div className="text-[11px] text-[#929EAD] mt-0.5 line-clamp-2">{item.detail}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Sample Project Gallery */}
      <section className="cad-panel rounded p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-[#222C3A] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#EDF3FA]">
              Sample Mechanical Component Gallery — Functional CAD/CAM References
            </h2>
            <p className="text-xs text-[#929EAD] mt-0.5">
              Synchronized <span className="text-[#26C6DA] font-medium">SAMPLE 01 (2D Engineering Drawing)</span> &{" "}
              <span className="text-[#26C6DA] font-medium">SAMPLE 02 (3D B-Rep CAD Model)</span> describe the identical
              160 × 100 × 12 mm Mounting Plate.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {sampleGallery.map((s) => (
            <div
              key={s.id}
              className="cad-panel-elevated hover:border-[#26C6DA]/60 rounded p-3.5 flex flex-col justify-between transition-all"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono-tech uppercase px-1.5 py-0.5 rounded bg-[#0B0E13] border border-[#26C6DA]/35 text-[#26C6DA]">
                    {s.sample_code || s.part_template}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] font-mono-tech text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" /> READY
                  </span>
                </div>
                <div className="h-20 bg-[#0B0E13] border border-[#222C3A] rounded mb-2.5 p-1.5">
                  <PartThumbnailSvg template={s.part_template} />
                </div>
                <h3 className="text-xs font-semibold text-[#EDF3FA]">{s.name}</h3>
                <p className="text-[11px] text-[#929EAD] mt-1 line-clamp-2">{s.description}</p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#242E3D] flex gap-1.5">
                <button
                  onClick={() => openAndGo(s.id, s.sample_code === "SAMPLE 01" ? "drawing-studio" : "cad-studio")}
                  className="flex-1 py-1.5 rounded bg-[#26C6DA]/15 hover:bg-[#26C6DA] text-[#26C6DA] hover:text-[#0B0E13] border border-[#26C6DA]/40 text-[11px] font-semibold transition-colors"
                >
                  {s.sample_code === "SAMPLE 01" ? "Open 2D Drawing" : "Open 3D CAD"}
                </button>
                <button
                  onClick={() => openAndGo(s.id, "simulation")}
                  className="px-2.5 py-1.5 rounded bg-[#10151D] hover:bg-[#222C3A] border border-[#2C394B] text-[11px] text-[#EDF3FA] flex items-center gap-1"
                  title="Simulate Machining"
                >
                  <Play className="w-3 h-3 text-[#26C6DA]" />
                  <span>Sim</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

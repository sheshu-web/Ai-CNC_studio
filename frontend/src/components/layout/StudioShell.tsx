import React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FolderOpen,
  HelpCircle,
  Moon,
  Plus,
  Settings,
  Sun,
} from "lucide-react";
import type { Project, StudioStep } from "../../types/cnc";

export const STEPS: Array<{ step: StudioStep; title: string; hint: string }> = [
  { step: 1, title: "Workpiece Setup", hint: "Choose your machine, material, and raw stock size." },
  { step: 2, title: "Design", hint: "Set part dimensions or upload a drawing / 3D file." },
  { step: 3, title: "Toolpath & Simulation", hint: "Generate cutting paths and preview the machining." },
  { step: 4, title: "G-Code", hint: "Review, verify safety, and download your CNC program." },
];

interface StudioShellProps {
  currentStep: StudioStep;
  onSelectStep: (s: StudioStep) => void;
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (id: string) => void;
  onOpenNewPart: () => void;
  onOpenMyParts: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  saveStatus: "saved" | "saving" | "unsaved";
  children: React.ReactNode;
}

export const StudioShell: React.FC<StudioShellProps> = ({
  currentStep,
  onSelectStep,
  projects,
  activeProject,
  onSelectProject,
  onOpenNewPart,
  onOpenMyParts,
  onOpenSettings,
  onOpenHelp,
  theme,
  onToggleTheme,
  saveStatus,
  children,
}) => {
  const nonArchived = projects.filter((p) => p.status !== "archived");
  const currentStepMeta = STEPS.find((s) => s.step === currentStep)!;
  const prevStep = currentStep > 1 ? ((currentStep - 1) as StudioStep) : null;
  const nextStep = currentStep < 4 ? ((currentStep + 1) as StudioStep) : null;
  const prevTitle = prevStep ? STEPS.find((s) => s.step === prevStep)?.title : "";
  const nextTitle = nextStep ? STEPS.find((s) => s.step === nextStep)?.title : "";

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] lg:overflow-hidden">
      {/* Clean Minimal Top Bar */}
      <header className="shrink-0 bg-[var(--bg-header)] border-b border-[var(--border-subtle)] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Brand + Active Part Selector */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#26C6DA]/15 border border-[#26C6DA]/45 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                <rect x="3" y="8" width="5" height="8" rx="1" stroke="#26C6DA" strokeWidth="1.8" />
                <path d="M8 9.5H15V10.8H19V13.2H15V14.5H8" stroke="currentColor" strokeWidth="1.6" />
                <path d="M17 5L14 9" stroke="#26C6DA" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <div className="text-sm sm:text-base font-bold tracking-tight leading-tight">
                AI CNC Lathe Studio
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Beginner-Friendly 4-Step CNC Studio
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-[var(--border-subtle)] hidden md:block" />

          {/* Active Part Picker */}
          <div className="flex items-center gap-2">
            <select
              value={activeProject?.id ?? ""}
              onChange={(e) => e.target.value && onSelectProject(e.target.value)}
              aria-label="Active Part"
              className="studio-input px-3 py-1.5 text-sm font-medium max-w-[210px] sm:max-w-[270px] truncate"
            >
              {nonArchived.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenNewPart}
              className="studio-btn-primary px-3.5 py-1.5 text-sm flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Part</span>
            </button>

            <button
              type="button"
              onClick={onOpenMyParts}
              className="studio-btn-secondary px-3 py-1.5 text-sm flex items-center gap-1.5 shrink-0"
            >
              <FolderOpen className="w-4 h-4 text-[#26C6DA]" />
              <span className="hidden sm:inline">My Parts</span>
            </button>
          </div>
        </div>

        {/* Right Minimal Utilities */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-[var(--text-secondary)] hidden xl:inline mr-1">
            {saveStatus === "saving" ? "Saving..." : "Saved"}
          </span>

          <button
            type="button"
            onClick={onToggleTheme}
            className="studio-btn-secondary p-2"
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenHelp}
            className="studio-btn-secondary px-3 py-1.5 text-sm flex items-center gap-1.5"
          >
            <HelpCircle className="w-4 h-4 text-[#26C6DA]" />
            <span className="hidden sm:inline">Help</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="studio-btn-secondary px-3 py-1.5 text-sm flex items-center gap-1.5"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* 4-Step Workflow Progress Bar */}
      <nav
        aria-label="4-Step Workflow"
        className="shrink-0 bg-[var(--bg-header)]/70 border-b border-[var(--border-subtle)] px-4 sm:px-6 py-2.5"
      >
        <div className="max-w-[1600px] mx-auto grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
          {STEPS.map((st) => {
            const isActive = currentStep === st.step;
            const isPast = currentStep > st.step;
            return (
              <button
                key={st.step}
                type="button"
                onClick={() => onSelectStep(st.step)}
                className={`px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-all ${
                  isActive
                    ? "bg-[#26C6DA]/12 border-[#26C6DA] shadow-sm"
                    : isPast
                      ? "bg-[var(--bg-panel)] border-emerald-500/45 hover:border-[#26C6DA]/60"
                      : "bg-[var(--bg-panel)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    isActive
                      ? "bg-[#26C6DA] text-[#091017]"
                      : isPast
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  {isPast ? <Check className="w-4 h-4" /> : st.step}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--text-secondary)] font-medium">
                    Step {st.step}
                  </div>
                  <div
                    className={`text-sm font-semibold truncate ${
                      isActive ? "text-[#26C6DA]" : "text-[var(--text-main)]"
                    }`}
                  >
                    {st.title}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:overflow-hidden">
        {children}
      </main>

      {/* Clear Bottom Back / Next Navigation Bar */}
      <footer className="shrink-0 bg-[var(--bg-header)] border-t border-[var(--border-subtle)] px-4 sm:px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {prevStep ? (
              <button
                type="button"
                onClick={() => onSelectStep(prevStep)}
                className="studio-btn-secondary px-5 py-2.5 text-sm font-semibold flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back: {prevTitle}</span>
              </button>
            ) : (
              <div className="text-xs sm:text-sm text-[var(--text-secondary)] hidden sm:block">
                Start here by confirming your workpiece & material.
              </div>
            )}
          </div>

          <div className="text-xs sm:text-sm text-[var(--text-secondary)] text-center hidden md:block">
            <span className="font-semibold text-[var(--text-main)]">Step {currentStep} of 4:</span>{" "}
            {currentStepMeta.hint}
          </div>

          <div>
            {nextStep ? (
              <button
                type="button"
                onClick={() => onSelectStep(nextStep)}
                className="studio-btn-primary px-6 py-2.5 text-sm font-semibold flex items-center gap-2 shadow-sm"
              >
                <span>Next: {nextTitle}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSelectStep(1)}
                className="studio-btn-secondary px-5 py-2.5 text-sm font-semibold flex items-center gap-2"
              >
                <span>Start Over (Step 1)</span>
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};

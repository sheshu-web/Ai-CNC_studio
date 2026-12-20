import React from "react";
import { X } from "lucide-react";
import type { Project } from "../../types/cnc";
import { TechnicalDrawingStudio } from "../views/TechnicalDrawingStudio";

interface DrawingModalProps {
  open: boolean;
  onClose: () => void;
  project: Project;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const DrawingModal: React.FC<DrawingModalProps> = ({
  open,
  onClose,
  project,
  onProjectUpdated,
  notify,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-6">
      <div className="studio-card w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">2D Engineering Drawing</h2>
            <p className="text-xs text-[var(--text-secondary)]">{project.name}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <TechnicalDrawingStudio project={project} onProjectUpdated={onProjectUpdated} notify={notify} />
        </div>
      </div>
    </div>
  );
};

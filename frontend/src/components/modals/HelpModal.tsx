import React from "react";
import { HelpCircle, X } from "lucide-react";

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="studio-card w-full max-w-xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#26C6DA]" />
            <h2 className="text-base font-bold">How to Use AI CNC Lathe Studio</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          <div className="space-y-2.5">
            <div className="studio-subcard p-3">
              <div className="font-semibold text-[#26C6DA]">Step 1: Workpiece Setup</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                Pick your machine (CNC Lathe, Mill, or Router), material (like Aluminium or Steel), and the size of your raw stock bar or block.
              </div>
            </div>
            <div className="studio-subcard p-3">
              <div className="font-semibold text-[#26C6DA]">Step 2: Design</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                Enter your shaft sections or part dimensions, or upload a sketch / 3D CAD file. Click "Update 3D Model" to see your part immediately.
              </div>
            </div>
            <div className="studio-subcard p-3">
              <div className="font-semibold text-[#26C6DA]">Step 3: Toolpath & Simulation</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                Choose your cutting steps, click "Generate Toolpath", and press "Play Simulation" to watch how the cutting tool will machine your part.
              </div>
            </div>
            <div className="studio-subcard p-3">
              <div className="font-semibold text-[#26C6DA]">Step 4: G-Code</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                Pick your CNC controller, generate the G-Code, tick the 3 safety checkboxes, and download your program or PDF lab sheet.
              </div>
            </div>
          </div>

          <div className="text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)] flex flex-wrap justify-between gap-2">
            <span><strong>3D Mouse Controls:</strong> Left-drag = Rotate · Right-drag = Move · Scroll = Zoom</span>
          </div>
        </div>
      </div>
    </div>
  );
};

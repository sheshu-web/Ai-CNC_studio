import React, { useState } from "react";
import { Archive, Copy, Edit3, FolderOpen, Search, Trash2, X } from "lucide-react";
import { api } from "../../api/client";
import type { Project } from "../../types/cnc";

interface MyPartsModalProps {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onRefreshProjects: () => Promise<void>;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const MyPartsModal: React.FC<MyPartsModalProps> = ({
  open,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onRefreshProjects,
  notify,
}) => {
  const [search, setSearch] = useState("");
  const [machineFilter, setMachineFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);

  if (!open) return null;

  const filtered = projects
    .filter((p) => (showArchived ? true : p.status !== "archived"))
    .filter((p) => (machineFilter === "all" ? true : p.machine_config.machine_type === machineFilter))
    .filter(
      (p) =>
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.material.toLowerCase().includes(search.toLowerCase()),
    );

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="studio-card w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">My Saved Parts & Examples</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Open an example part or manage your saved CNC parts.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by part name or material..."
              className="w-full studio-input pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={machineFilter}
            onChange={(e) => setMachineFilter(e.target.value)}
            className="studio-input px-3 py-2 text-sm"
          >
            <option value="all">All Machines</option>
            <option value="lathe">CNC Lathe</option>
            <option value="milling">CNC Mill</option>
            <option value="router">CNC Router</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            <span>Show Archived</span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((p) => {
            const isActive = p.id === activeProjectId;
            return (
              <div
                key={p.id}
                className={`studio-subcard p-4 flex flex-col justify-between gap-3 border ${
                  isActive ? "border-[#26C6DA]" : "border-[var(--border-subtle)]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#26C6DA]/15 text-[#26C6DA] uppercase">
                      {p.machine_config.machine_type}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">{p.material}</span>
                  </div>
                  <h3 className="text-sm font-bold mt-2 line-clamp-1">{p.name}</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                    {p.description || "Custom CNC part"}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProject(p.id);
                      onClose();
                    }}
                    className="studio-btn-primary px-3.5 py-1.5 text-xs flex items-center gap-1.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Open Part</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.duplicateProject(p.id);
                        await onRefreshProjects();
                        notify("Part Copied", `Created a copy of ${p.name}.`, "success");
                      }}
                      className="p-1.5 rounded hover:bg-[var(--bg-main)] text-[var(--text-secondary)]"
                      title="Make a Copy"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = window.prompt("New part name:", p.name);
                        if (next && next.trim()) {
                          await api.updateProject(p.id, { name: next.trim() });
                          await onRefreshProjects();
                        }
                      }}
                      className="p-1.5 rounded hover:bg-[var(--bg-main)] text-[var(--text-secondary)]"
                      title="Rename"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateProject(p.id, {
                          status: p.status === "archived" ? "draft" : "archived",
                        });
                        await onRefreshProjects();
                      }}
                      className="p-1.5 rounded hover:bg-[var(--bg-main)] text-[var(--text-secondary)]"
                      title="Archive / Restore"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete "${p.name}"?`)) return;
                        await api.deleteProject(p.id);
                        await onRefreshProjects();
                        notify("Part Deleted", p.name, "info");
                      }}
                      className="p-1.5 rounded hover:bg-red-500/15 text-[var(--text-secondary)] hover:text-red-400"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { api } from "../../api/client";
import type { MachineType, PartTemplate, Project, ProjectDimensions, UnitsType } from "../../types/cnc";

interface NewPartModalProps {
  open: boolean;
  onClose: () => void;
  materials: Record<string, any>;
  onCreated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const NewPartModal: React.FC<NewPartModalProps> = ({
  open,
  onClose,
  materials,
  onCreated,
  notify,
}) => {
  const [name, setName] = useState("");
  const [machineType, setMachineType] = useState<MachineType>("lathe");
  const [material, setMaterial] = useState("Aluminium 6061-T6");
  const [units, setUnits] = useState<UnitsType>("mm");
  const [creating, setCreating] = useState(false);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || (machineType === "lathe" ? "New Turned Shaft" : "New CNC Part");
    setCreating(true);
    try {
      const partTemplate: PartTemplate =
        machineType === "lathe" ? "stepped_shaft" : "mounting_plate";
      const dimensions: ProjectDimensions =
        machineType === "lathe"
          ? {
              diameter: 40,
              length_x: 100,
              chamfer: 1.0,
              hole_positions: [],
              steps: [
                { id: "S1", diameter: 24, length: 40, chamfer: 1.0 },
                { id: "S2", diameter: 38, length: 60, chamfer: 1.0 },
              ],
            }
          : {
              length_x: 120,
              width_y: 80,
              height_z: 12,
              material_thickness: 12,
              radius: 5,
              chamfer: 1,
              hole_positions: [],
              steps: [],
            };

      const created = await api.createProject({
        name: cleanName,
        description: "",
        material,
        units,
        quantity: 1,
        machine_type: machineType,
        part_template: partTemplate,
        dimensions,
      });
      onCreated(created);
      setName("");
      onClose();
      notify("New Part Created", `${created.name} is ready in Step 1.`, "success");
    } catch (err: any) {
      notify("Could Not Create Part", err.message, "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <form
        onSubmit={handleCreate}
        className="studio-card w-full max-w-md overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="text-base font-bold">Create a New Part</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-elevated)]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">Part Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={machineType === "lathe" ? "e.g. Lab 2 Stepped Shaft" : "e.g. Motor Bracket"}
              className="w-full studio-input px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Machine Type</label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "lathe", label: "CNC Lathe" },
                  { id: "milling", label: "CNC Mill" },
                  { id: "router", label: "CNC Router" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMachineType(m.id)}
                  className={`py-2.5 px-2 rounded-lg border text-xs font-semibold ${
                    machineType === m.id
                      ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-sm font-medium mb-1.5">Material</label>
              <select
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className="w-full studio-input px-3 py-2.5 text-sm"
              >
                {Object.keys(materials).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Units</label>
              <select
                value={units}
                onChange={(e) => setUnits(e.target.value as UnitsType)}
                className="w-full studio-input px-3 py-2.5 text-sm uppercase"
              >
                <option value="mm">mm</option>
                <option value="inch">inch</option>
              </select>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className="studio-btn-secondary px-4 py-2 text-sm">
            Cancel
          </button>
          <button type="submit" disabled={creating} className="studio-btn-primary px-5 py-2 text-sm flex items-center gap-1.5">
            <Plus className="w-4 h-4" />
            <span>{creating ? "Creating..." : "Create Part"}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

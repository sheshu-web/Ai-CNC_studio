import type {
  CadMeshPayload,
  ControllerType,
  EngineeringDrawingData,
  MachineType,
  PartTemplate,
  Project,
  ProjectDimensions,
  UnitsType,
} from "../types/cnc";

const API_BASE = "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      msg = err.detail || err.message || msg;
    } catch {
      msg = await res.text().catch(() => msg);
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<{ status: string; engines: Record<string, any> }>("/health"),
  getCatalog: () =>
    req<{
      materials: Record<string, any>;
      machines: Record<string, any[]>;
      controllers: Record<string, any>;
    }>("/catalog/materials-machines"),
  getSettings: () => req<{ settings: Record<string, any>; engines: Record<string, any> }>("/settings"),
  updateSettings: (payload: Record<string, unknown>) =>
    req<{ settings: Record<string, any>; engines: Record<string, any> }>("/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  calculateFeeds: (payload: Record<string, unknown>) =>
    req<Record<string, any>>("/cam/calculate-feeds", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listProjects: () => req<Project[]>("/projects"),
  getProject: (id: string) => req<Project>(`/projects/${id}`),
  createProject: (payload: {
    name: string;
    description: string;
    material: string;
    units: UnitsType;
    quantity: number;
    machine_type: MachineType;
    part_template: PartTemplate;
    dimensions: ProjectDimensions;
  }) => req<Project>("/projects", { method: "POST", body: JSON.stringify(payload) }),
  updateProject: (id: string, payload: Partial<Project>) =>
    req<Project>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteProject: (id: string) => req<{ deleted: boolean; id: string }>(`/projects/${id}`, { method: "DELETE" }),
  duplicateProject: (id: string) => req<Project>(`/projects/${id}/duplicate`, { method: "POST" }),

  uploadReference: (
    projectId: string,
    file: File,
    category: string,
    onProgress?: (pct: number) => void,
  ): Promise<Project> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE}/projects/${projectId}/references`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          try {
            const j = JSON.parse(xhr.responseText);
            reject(new Error(j.detail || `Upload failed (${xhr.status})`));
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        }
      };
      xhr.onerror = () => reject(new Error("Network error during upload"));
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      xhr.send(form);
    }),

  deleteReference: (projectId: string, refId: string) =>
    req<Project>(`/projects/${projectId}/references/${refId}`, { method: "DELETE" }),

  referenceFileUrl: (projectId: string, refId: string) => `${API_BASE}/projects/${projectId}/references/${refId}/file`,

  aiAnalyze: (projectId: string, note = "") =>
    req<Project>(`/projects/${projectId}/ai-analyze`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),
  aiConfirm: (projectId: string, confirmedKeys: string[], applyToDimensions = true) =>
    req<Project>(`/projects/${projectId}/ai-confirm`, {
      method: "POST",
      body: JSON.stringify({ confirmed_keys: confirmedKeys, apply_to_dimensions: applyToDimensions }),
    }),

  getCadMesh: (projectId: string) => req<CadMeshPayload>(`/projects/${projectId}/cad-mesh`),
  getDrawing: (projectId: string) => req<EngineeringDrawingData>(`/projects/${projectId}/drawing`),

  generateCam: (projectId: string) => req<Project>(`/projects/${projectId}/cam/generate`, { method: "POST" }),

  postprocessGcode: (projectId: string, controller?: ControllerType, label?: string) =>
    req<Project>(`/projects/${projectId}/gcode/postprocess`, {
      method: "POST",
      body: JSON.stringify({ controller, label }),
    }),
  saveGcodeVersion: (
    projectId: string,
    code: string,
    controller: ControllerType,
    label: string,
    line_segment_map: Record<string, number> = {},
  ) =>
    req<Project>(`/projects/${projectId}/gcode/save-version`, {
      method: "POST",
      body: JSON.stringify({ code, controller, label, line_segment_map }),
    }),
  validateGcode: (projectId: string, code: string) =>
    req<{ valid: boolean; line_count: number; issues: Array<{ line: number; severity: string; message: string }> }>(
      `/projects/${projectId}/gcode/validate`,
      { method: "POST", body: JSON.stringify({ code }) },
    ),

  async downloadExport(projectId: string, fmt: "step" | "stl" | "dxf" | "pdf" | "nc", fallbackName: string) {
    const res = await fetch(`${API_BASE}/projects/${projectId}/export/${fmt}`);
    if (!res.ok) {
      let msg = `Export failed (${res.status})`;
      try {
        const j = await res.json();
        msg = j.detail || msg;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") || "";
    const match = /filename="?([^"]+)"?/i.exec(disp);
    const fname = match?.[1] || fallbackName;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

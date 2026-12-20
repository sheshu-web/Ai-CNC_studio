import React, { useEffect, useState } from "react";
import { Key, Moon, Server, Sun, X } from "lucide-react";
import { api } from "../../api/client";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: "dark" | "light";
  onToggleTheme: (t: "dark" | "light") => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  theme,
  onToggleTheme,
  notify,
}) => {
  const [engines, setEngines] = useState<Record<string, any>>({});
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    api.getSettings().then((res) => {
      setSettings(res.settings);
      setEngines(res.engines);
    });
  }, [open]);

  if (!open) return null;

  const saveSettings = async (extra: Record<string, unknown> = {}) => {
    setSaving(true);
    try {
      const payload = { ...settings, ...extra };
      if (apiKeyInput.trim()) payload.gemini_api_key = apiKeyInput.trim();
      const res = await api.updateSettings(payload);
      setSettings(res.settings);
      setEngines(res.engines);
      setApiKeyInput("");
      notify("Settings Saved", "Your preferences were updated.", "success");
    } catch (err: any) {
      notify("Settings Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="studio-card w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="text-base font-bold">Studio Settings</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
          {/* Theme */}
          <div className="studio-subcard p-4 flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold">Color Theme</div>
              <div className="text-xs text-[var(--text-secondary)]">Switch between dark and light screen mode</div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onToggleTheme("dark")}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                  theme === "dark" ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]" : "border-[var(--border-subtle)]"
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> Dark
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme("light")}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                  theme === "light" ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]" : "border-[var(--border-subtle)]"
                }`}
              >
                <Sun className="w-3.5 h-3.5" /> Light
              </button>
            </div>
          </div>

          {/* Default Safe Height */}
          <div className="studio-subcard p-4 flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold">Default Safe Tool Clearance (mm)</div>
              <div className="text-xs text-[var(--text-secondary)]">Height above the part for fast tool moves</div>
            </div>
            <input
              type="number"
              value={settings.default_safe_z_mm ?? 10}
              onChange={(e) => setSettings((s) => ({ ...s, default_safe_z_mm: Number(e.target.value) }))}
              className="w-24 studio-input px-3 py-1.5 text-sm font-mono-tech text-right"
            />
          </div>

          {/* Gemini AI Key */}
          <div className="studio-subcard p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold">
              <Key className="w-4 h-4 text-[#26C6DA]" />
              <span>AI Drawing Reader (Gemini API Key)</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Optional. Without an API key, the app still analyzes CAD/DXF/STL files automatically.
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                engines.ai_engine?.api_key_configured
                  ? "Key saved on server (paste new key to replace)"
                  : "Paste Google Gemini API key..."
              }
              className="w-full studio-input px-3 py-2 text-xs font-mono-tech"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => saveSettings()}
                disabled={saving}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                {saving ? "Saving..." : "Save Settings"}
              </button>
              {engines.ai_engine?.api_key_configured && (
                <button
                  type="button"
                  onClick={() => saveSettings({ clear_gemini_api_key: true })}
                  className="studio-btn-secondary px-3 py-2 text-xs text-red-400"
                >
                  Remove Key
                </button>
              )}
            </div>
          </div>

          {/* System Engines */}
          <div className="studio-subcard p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold">
              <Server className="w-4 h-4 text-[#26C6DA]" />
              <span>CAD & CAM Backend Status</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {Object.entries(engines).map(([key, eng]: [string, any]) => {
                const ok = eng.available ?? eng.api_key_configured;
                return (
                  <div
                    key={key}
                    className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-between"
                  >
                    <span className="font-medium">{eng.name}</span>
                    <span className={ok ? "text-emerald-400 font-semibold" : "text-amber-300 font-semibold"}>
                      {ok ? "Ready" : "Offline / Fallback"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

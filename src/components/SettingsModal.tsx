import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X, RotateCcw } from "lucide-react";

interface AppConfig {
  ollamaUrl: string;
  model: string;
  maxTextLength: number;
  requestTimeoutSecs: number;
  numRewrites: number;
  globalShortcut: string;
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (config: AppConfig) => void;
}

export function SettingsModal({ isOpen, onClose, onSaved }: SettingsModalProps) {
  const [config, setConfig] = useState<AppConfig>({
    ollamaUrl: "http://localhost:11434",
    model: "ministral-3:14b",
    maxTextLength: 5000,
    requestTimeoutSecs: 30,
    numRewrites: 3,
    globalShortcut: "CommandOrControl+Shift+M",
  });
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadConfig();
    }
  }, [isOpen]);

  const loadConfig = async () => {
    try {
      const loadedConfig = await invoke<AppConfig>("get_config");
      setConfig(loadedConfig);
      setError("");
    } catch (err) {
      setError(`Failed to load config: ${err}`);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError("");

    try {
      await invoke("update_config", { config });
      onSaved(config);
      onClose();
    } catch (err) {
      setError(`${err}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm("Reset all settings to defaults?")) return;

    setIsSaving(true);
    setError("");

    try {
      const defaultConfig = await invoke<AppConfig>("reset_config");
      setConfig(defaultConfig);
      onSaved(defaultConfig);
      setError("");
    } catch (err) {
      setError(`Failed to reset config: ${err}`);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-800 rounded-lg shadow-2xl border border-slate-700 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-700">
          <h2 className="text-2xl font-bold">Settings</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6">
          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded text-red-300 text-sm">
              {error}
            </div>
          )}

          {/* Ollama URL */}
          <div>
            <label className="block text-sm font-semibold mb-2">
              Ollama API URL
            </label>
            <input
              type="text"
              value={config.ollamaUrl}
              onChange={(e) =>
                setConfig({ ...config, ollamaUrl: e.target.value })
              }
              className="w-full bg-slate-900 text-white rounded px-4 py-2 border border-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              placeholder="http://localhost:11434"
            />
            <p className="text-slate-400 text-xs mt-1">
              The base URL for your Ollama instance
            </p>
          </div>

          {/* Model */}
          <div>
            <label className="block text-sm font-semibold mb-2">
              Model Name
            </label>
            <input
              type="text"
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              className="w-full bg-slate-900 text-white rounded px-4 py-2 border border-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              placeholder="ministral-3:14b"
            />
            <p className="text-slate-400 text-xs mt-1">
              The Ollama model to use for rewriting
            </p>
          </div>

          {/* Number of Rewrites */}
          <div>
            <label className="block text-sm font-semibold mb-2">
              Number of Rewrites
            </label>
            <input
              type="number"
              min="1"
              max="10"
              value={config.numRewrites}
              onChange={(e) =>
                setConfig({
                  ...config,
                  numRewrites: parseInt(e.target.value) || 3,
                })
              }
              className="w-full bg-slate-900 text-white rounded px-4 py-2 border border-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <p className="text-slate-400 text-xs mt-1">
              How many versions to generate (1-10)
            </p>
          </div>

          {/* Max Text Length */}
          <div>
            <label className="block text-sm font-semibold mb-2">
              Max Text Length (characters)
            </label>
            <input
              type="number"
              min="100"
              max="100000"
              value={config.maxTextLength}
              onChange={(e) =>
                setConfig({
                  ...config,
                  maxTextLength: parseInt(e.target.value) || 5000,
                })
              }
              className="w-full bg-slate-900 text-white rounded px-4 py-2 border border-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <p className="text-slate-400 text-xs mt-1">
              Maximum allowed text length (100-100,000)
            </p>
          </div>

          {/* Request Timeout */}
          <div>
            <label className="block text-sm font-semibold mb-2">
              Request Timeout (seconds)
            </label>
            <input
              type="number"
              min="5"
              max="300"
              value={config.requestTimeoutSecs}
              onChange={(e) =>
                setConfig({
                  ...config,
                  requestTimeoutSecs: parseInt(e.target.value) || 30,
                })
              }
              className="w-full bg-slate-900 text-white rounded px-4 py-2 border border-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <p className="text-slate-400 text-xs mt-1">
              How long to wait for Ollama response (5-300)
            </p>
          </div>

          {/* Global Shortcut */}
          <div>
            <label className="block text-sm font-semibold mb-2">
              Global Keyboard Shortcut
            </label>
            <input
              type="text"
              value={config.globalShortcut}
              onChange={(e) =>
                setConfig({ ...config, globalShortcut: e.target.value })
              }
              className="w-full bg-slate-900 text-white rounded px-4 py-2 border border-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              placeholder="CommandOrControl+Shift+M"
            />
            <p className="text-slate-400 text-xs mt-1">
              Keyboard shortcut to trigger rewrite. Requires app restart to take effect.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-6 border-t border-slate-700">
          <button
            onClick={handleReset}
            disabled={isSaving}
            className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-4 h-4" />
            Reset to Defaults
          </button>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

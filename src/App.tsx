import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Copy, Zap, CheckCircle2, Settings } from "lucide-react";
import { Toast } from "./components/Toast";
import { SettingsModal } from "./components/SettingsModal";
import "./index.css";

interface AppConfig {
  ollamaUrl: string;
  model: string;
  maxTextLength: number;
  requestTimeoutSecs: number;
  numRewrites: number;
  globalShortcut: string;
}

interface RewriteResult {
  original: string;
  rewrites: string[];
}

function App() {
  const [inputText, setInputText] = useState("");
  const [rewrites, setRewrites] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [showToast, setShowToast] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState<AppConfig>({
    ollamaUrl: "http://localhost:11434",
    model: "ministral-3:14b",
    maxTextLength: 5000,
    requestTimeoutSecs: 30,
    numRewrites: 3,
    globalShortcut: "CommandOrControl+Shift+M",
  });
  const toastTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    // Load config on mount
    loadConfig();

    const window = getCurrentWebviewWindow();
    
    // Listen for rewrite results
    const unlistenResult = window.listen<RewriteResult>("rewrite-result", (event) => {
      setInputText(event.payload.original);
      setRewrites(event.payload.rewrites);
      setError("");
    });

    // Listen for errors from global shortcut
    const unlistenError = window.listen<string>("rewrite-error", (event) => {
      setError(event.payload);
      setShowToast(false);
      // Show the window so user can see the error
      window.show();
      window.setFocus();
    });

    return () => {
      unlistenResult.then((fn) => fn());
      unlistenError.then((fn) => fn());
      // Cleanup timeout on unmount
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  const loadConfig = async () => {
    try {
      const loadedConfig = await invoke<AppConfig>("get_config");
      setConfig(loadedConfig);
    } catch (err) {
      console.error("Failed to load config:", err);
      // Continue with defaults
    }
  };

  async function rewriteText() {
    if (!inputText.trim()) {
      setError("Please enter text to rewrite");
      return;
    }

    setIsLoading(true);
    setError("");
    setRewrites([]);

    try {
      const result = await invoke<string[]>("rewrite_text", { text: inputText });
      setRewrites(result);
    } catch (err) {
      setError(`Error: ${err}`);
    } finally {
      setIsLoading(false);
    }
  }

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setShowToast(true);
    
    // Clear existing timeout if any
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    
    // Set new timeout and store the ID
    toastTimeoutRef.current = window.setTimeout(() => {
      setCopiedIndex(null);
      setShowToast(false);
      toastTimeoutRef.current = null;
    }, 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Submit on Ctrl+Enter or Cmd+Enter
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      rewriteText();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-8">
      {/* Header */}
      <div className="max-w-7xl mx-auto mb-12">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Zap className="w-8 h-8 text-blue-400" />
            <h1 className="text-4xl font-bold">Text Rewriter</h1>
          </div>
          <button
            onClick={() => setShowSettings(true)}
            className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
            aria-label="Settings"
          >
            <Settings className="w-6 h-6 text-slate-400 hover:text-white" />
          </button>
        </div>
        <p className="text-slate-400 text-sm">
          ✨ Select text anywhere and press <kbd className="bg-slate-700 px-2 py-1 rounded font-mono text-xs">{config.globalShortcut}</kbd> to rewrite it!<br />
          ⌨️ Or press <kbd className="bg-slate-700 px-2 py-1 rounded font-mono text-xs">Ctrl+Enter</kbd> / <kbd className="bg-slate-700 px-2 py-1 rounded font-mono text-xs">Cmd+Enter</kbd> to submit from the text area.
        </p>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left Panel - Input */}
        <div className="flex flex-col">
          <div className="bg-slate-800 rounded-lg p-6 shadow-xl border border-slate-700">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">Original Text</h2>
              <span className={`text-sm font-mono ${
                inputText.length > config.maxTextLength 
                  ? "text-red-400" 
                  : inputText.length > config.maxTextLength * 0.9 
                    ? "text-yellow-400" 
                    : "text-slate-500"
              }`}>
                {inputText.length} / {config.maxTextLength}
              </span>
            </div>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.currentTarget.value)}
              onKeyDown={handleKeyDown}
              placeholder="Paste or type text here..."
              disabled={isLoading}
              className={`w-full h-48 bg-slate-900 text-white placeholder-slate-500 rounded px-4 py-3 border ${
                inputText.length > config.maxTextLength
                  ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
                  : "border-slate-600 focus:border-blue-500 focus:ring-blue-500/20"
              } focus:outline-none focus:ring-2 resize-none disabled:opacity-50 transition-all`}
            />

            {error && (
              <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded text-red-300 text-sm">
                {error}
              </div>
            )}

            <button
              onClick={rewriteText}
              disabled={isLoading || inputText.length > config.maxTextLength || inputText.trim().length === 0}
              className={`mt-6 w-full py-3 px-4 rounded-lg font-semibold transition-all duration-200 flex items-center justify-center gap-2 ${
                isLoading || inputText.length > config.maxTextLength || inputText.trim().length === 0
                  ? "bg-slate-600 text-slate-300 cursor-not-allowed"
                  : "bg-blue-600 hover:bg-blue-700 text-white shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
              }`}
            >
              {isLoading ? (
                <>
                  <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full"></div>
                  Rewriting...
                </>
              ) : (
                <>
                  <Zap className="w-5 h-5" />
                  Rewrite
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Panel - Results */}
        <div className="flex flex-col gap-4">
          {rewrites.length > 0 && (
            <>
              <h2 className="text-xl font-semibold">Generated Versions</h2>
              {rewrites.map((rewrite, index) => (
                <div
                  key={index}
                  className="bg-slate-800 rounded-lg p-5 shadow-lg border border-slate-700 hover:border-blue-500/50 transition-all hover:shadow-xl"
                >
                  <div className="flex items-start justify-between mb-3">
                    <h3 className="font-semibold text-lg">Version {index + 1}</h3>
                    <button
                      onClick={() => handleCopy(rewrite, index)}
                      className={`p-2 rounded-lg transition-all duration-200 ${
                        copiedIndex === index
                          ? "bg-green-500/20 text-green-400"
                          : "bg-slate-700 text-slate-400 hover:bg-blue-600/20 hover:text-blue-400"
                      }`}
                      title="Copy to clipboard"
                    >
                      {copiedIndex === index ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Copy className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                  <p className="text-slate-300 leading-relaxed text-sm">
                    {rewrite}
                  </p>
                </div>
              ))}
            </>
          )}

          {rewrites.length === 0 && !isLoading && inputText && (
            <div className="flex items-center justify-center h-64 bg-slate-800 rounded-lg border border-slate-700 border-dashed">
              <p className="text-slate-400 text-center">
                Click "Rewrite" to generate versions
              </p>
            </div>
          )}

          {!inputText && rewrites.length === 0 && !isLoading && (
            <div className="flex items-center justify-center h-64 bg-slate-800 rounded-lg border border-slate-700 border-dashed">
              <p className="text-slate-500 text-center">
                Enter text or select text from your system
              </p>
            </div>
          )}
        </div>
      </div>

      <Toast show={showToast} message="Copied to clipboard!" />
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        onSaved={(newConfig) => {
          setConfig(newConfig);
          setShowToast(true);
          setTimeout(() => setShowToast(false), 2000);
        }}
      />
    </div>
  );
}

export default App;

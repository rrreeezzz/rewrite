import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Copy, CheckCircle2, Zap } from "lucide-react";
import "./index.css";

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

  useEffect(() => {
    const window = getCurrentWebviewWindow();
    const unlisten = window.listen<RewriteResult>("rewrite-result", (event) => {
      setInputText(event.payload.original);
      setRewrites(event.payload.rewrites);
      setError("");
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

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
    setTimeout(() => {
      setCopiedIndex(null);
      setShowToast(false);
    }, 2000);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-8">
      {/* Header */}
      <div className="max-w-7xl mx-auto mb-12">
        <div className="flex items-center gap-3 mb-4">
          <Zap className="w-8 h-8 text-blue-400" />
          <h1 className="text-4xl font-bold">Text Rewriter</h1>
        </div>
        <p className="text-slate-400 text-sm">
          ✨ Select text anywhere and press <kbd className="bg-slate-700 px-2 py-1 rounded font-mono text-xs">Cmd+Shift+M</kbd> (macOS) or <kbd className="bg-slate-700 px-2 py-1 rounded font-mono text-xs">Ctrl+Shift+M</kbd> to rewrite it!
        </p>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left Panel - Input */}
        <div className="flex flex-col">
          <div className="bg-slate-800 rounded-lg p-6 shadow-xl border border-slate-700">
            <h2 className="text-xl font-semibold mb-4">Original Text</h2>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.currentTarget.value)}
              placeholder="Paste or type text here..."
              disabled={isLoading}
              className="w-full h-48 bg-slate-900 text-white placeholder-slate-500 rounded px-4 py-3 border border-slate-600 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 resize-none disabled:opacity-50 transition-all"
            />

            {error && (
              <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded text-red-300 text-sm">
                {error}
              </div>
            )}

            <button
              onClick={rewriteText}
              disabled={isLoading}
              className={`mt-6 w-full py-3 px-4 rounded-lg font-semibold transition-all duration-200 flex items-center justify-center gap-2 ${
                isLoading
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

      {/* Toast Notification */}
      {showToast && (
        <div className="fixed bottom-6 right-6 bg-green-500 text-white px-5 py-3 rounded-lg shadow-xl flex items-center gap-2 animate-fadeInOut">
          <CheckCircle2 className="w-5 h-5" />
          Copied to clipboard!
        </div>
      )}
    </div>
  );
}

export default App;

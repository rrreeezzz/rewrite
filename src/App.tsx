import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import "./App.css";

interface RewriteResult {
  original: string;
  rewrites: string[];
}

function App() {
  const [inputText, setInputText] = useState("");
  const [rewrites, setRewrites] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [hotkeyResult, setHotkeyResult] = useState<RewriteResult | null>(null);

  useEffect(() => {
    const window = getCurrentWebviewWindow();
    const unlisten = window.listen<RewriteResult>("rewrite-result", (event) => {
      setHotkeyResult(event.payload);
      setInputText(event.payload.original);
      setRewrites(event.payload.rewrites);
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

  return (
    <main className="container">
      <h1>Text Rewriter</h1>
      
      <p style={{ fontSize: "0.9em", color: "#888", marginBottom: "1rem" }}>
        💡 Tip: Select text anywhere and press <kbd>Cmd+Shift+M</kbd> (macOS) or <kbd>Ctrl+Shift+R</kbd> to rewrite it!
      </p>
      
      <div className="rewriter-section">
        <h2>Original Text</h2>
        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.currentTarget.value)}
          placeholder="Enter text to rewrite..."
          rows={6}
          disabled={isLoading}
        />
        
        <button onClick={rewriteText} disabled={isLoading}>
          {isLoading ? "Rewriting..." : "Rewrite"}
        </button>

        {error && <p style={{ color: "red" }}>{error}</p>}
      </div>

      {rewrites.length > 0 && (
        <div className="rewriter-section">
          <h2>Rewritten Versions</h2>
          {rewrites.map((rewrite, index) => (
            <div key={index} style={{ marginBottom: "1rem" }}>
              <h3>Version {index + 1}</h3>
              <textarea
                value={rewrite}
                readOnly
                rows={4}
                style={{ marginBottom: "0.5rem" }}
              />
              <button 
                onClick={() => navigator.clipboard.writeText(rewrite)}
                style={{ marginBottom: "1rem" }}
              >
                Copy Version {index + 1}
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

export default App;

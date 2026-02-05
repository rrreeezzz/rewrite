import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import "./App.css";

interface RewriteResult {
  original: string;
  rewritten: string;
}

function App() {
  const [inputText, setInputText] = useState("");
  const [outputText, setOutputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [hotkeyResult, setHotkeyResult] = useState<RewriteResult | null>(null);

  useEffect(() => {
    const window = getCurrentWebviewWindow();
    const unlisten = window.listen<RewriteResult>("rewrite-result", (event) => {
      setHotkeyResult(event.payload);
      setInputText(event.payload.original);
      setOutputText(event.payload.rewritten);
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
    setOutputText("");

    try {
      const result = await invoke<string>("rewrite_text", { text: inputText });
      setOutputText(result);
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

      {outputText && (
        <div className="rewriter-section">
          <h2>Rewritten Text</h2>
          <textarea
            value={outputText}
            readOnly
            rows={6}
          />
          <button onClick={() => navigator.clipboard.writeText(outputText)}>
            Copy to Clipboard
          </button>
        </div>
      )}
    </main>
  );
}

export default App;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use reqwest::Client;
use serde_json::json;
use tauri::{Manager, Emitter};
use tauri_plugin_global_shortcut::GlobalShortcutExt;

#[tauri::command]
async fn rewrite_text(text: &str) -> Result<String, String> {
    call_ollama(text).await
}

#[tauri::command]
async fn rewrite_selected_text(app: tauri::AppHandle) -> Result<(), String> {
    // Get clipboard plugin
    let clipboard = app.state::<tauri_plugin_clipboard_manager::Clipboard<tauri::Wry>>();
    
    // Simulate Cmd+C to copy selected text
    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        // Use osascript to simulate Cmd+C
        Command::new("osascript")
            .arg("-e")
            .arg(r#"tell application "System Events" to keystroke "c" using command down"#)
            .output()
            .map_err(|e| format!("Failed to simulate copy: {}", e))?;
        
        // Wait a bit for clipboard to update
        tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
    }
    
    // Read from clipboard
    let selected_text = clipboard
        .read_text()
        .map_err(|e| format!("Failed to read clipboard: {}", e))?;
    if selected_text.trim().is_empty() {
        return Err("No text in clipboard".to_string());
    }
    
    // Rewrite the text
    let rewritten = call_ollama(&selected_text).await?;
    
    // Show result in a window
    let window = app.get_webview_window("main").ok_or("Main window not found")?;
    window
        .emit("rewrite-result", RewriteResult {
            original: selected_text,
            rewritten,
        })
        .map_err(|e| format!("Failed to emit event: {}", e))?;
    
    // Show and focus the window
    window.show().map_err(|e| format!("Failed to show window: {}", e))?;
    window.set_focus().map_err(|e| format!("Failed to focus window: {}", e))?;
    
    Ok(())
}

#[derive(Clone, serde::Serialize)]
struct RewriteResult {
    original: String,
    rewritten: String,
}

async fn call_ollama(text: &str) -> Result<String, String> {
    let client = Client::new();
    
    // Construct the prompt
    let prompt = format!("Rewrite the following text:\n\n{}", text);
    
    // Call Ollama API
    let response = client
        .post("http://localhost:11434/api/generate")
        .json(&json!({
            "model": "ministral-3:14b",
            "prompt": prompt,
            "stream": false
        }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    // Parse the response
    let body = response
        .json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Failed to parse response: {}", e))?;
    
    let result = body["response"]
        .as_str()
        .ok_or("No response field in API response".to_string())?
        .to_string();

    Ok(result)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![rewrite_text, rewrite_selected_text])
        .setup(|app| {
            // Register global shortcut: Cmd+Shift+M (macOS) or Ctrl+Shift+R (others)
            #[cfg(target_os = "macos")]
            let shortcut = "CommandOrControl+Shift+M";
            #[cfg(not(target_os = "macos"))]
            let shortcut = "Ctrl+Shift+M";
            
            app.global_shortcut()
                .on_shortcut(shortcut, move |app, _event, _shortcut| {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = rewrite_selected_text(app).await {
                            eprintln!("Error rewriting selected text: {}", e);
                        }
                    });
                })
                .map_err(|e| format!("Failed to register shortcut: {}", e))?;
            
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

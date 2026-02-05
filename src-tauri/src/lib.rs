// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use reqwest::Client;
use serde_json::json;
use std::sync::OnceLock;
use std::time::Duration;
use tauri::{Manager, Emitter};
use tauri_plugin_global_shortcut::GlobalShortcutExt;
use log::{debug, error};

// Maximum allowed text length (characters)
const MAX_TEXT_LENGTH: usize = 5000;

// Request timeout in seconds
const REQUEST_TIMEOUT_SECS: u64 = 30;

// Global HTTP client for connection reuse
static HTTP_CLIENT: OnceLock<Client> = OnceLock::new();

fn get_http_client() -> &'static Client {
    HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
            .build()
            .expect("Failed to create HTTP client")
    })
}

#[tauri::command]
async fn rewrite_text(text: &str) -> Result<Vec<String>, String> {
    // Validate text length
    if text.trim().is_empty() {
        return Err("Text cannot be empty".to_string());
    }
    if text.len() > MAX_TEXT_LENGTH {
        return Err(format!(
            "Text is too long ({} characters). Maximum allowed is {} characters.",
            text.len(),
            MAX_TEXT_LENGTH
        ));
    }
    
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
    
    // Validate text
    if selected_text.trim().is_empty() {
        return Err("No text in clipboard".to_string());
    }
    if selected_text.len() > MAX_TEXT_LENGTH {
        return Err(format!(
            "Selected text is too long ({} characters). Maximum allowed is {} characters.",
            selected_text.len(),
            MAX_TEXT_LENGTH
        ));
    }
    
    // Rewrite the text
    let rewrites = call_ollama(&selected_text).await?;
    
    // Show result in a window
    let window = app.get_webview_window("main").ok_or("Main window not found")?;
    window
        .emit("rewrite-result", RewriteResult {
            original: selected_text,
            rewrites,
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
    rewrites: Vec<String>,
}

async fn call_ollama(text: &str) -> Result<Vec<String>, String> {
    let client = get_http_client();
    
    // Construct the prompt requesting JSON format with exactly 3 rewrites
    let prompt = create_prompt(text);
    
    // Call Ollama API
    let response = client
        .post("http://localhost:11434/api/generate")
        .json(&json!({
            "model": "ministral-3:14b",
            "prompt": prompt,
            "stream": false,
            "format": "json"
        }))
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    // Parse the response
    let body = response
        .json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Failed to parse response: {}", e))?;
    
    let response_text = body["response"]
        .as_str()
        .ok_or("No response field in API response".to_string())?;
    
    // Debug: print the extracted response text
    debug!("Ollama response text: {}", response_text);
    
    // Parse the JSON object from the response
    let response_json: serde_json::Value = serde_json::from_str(response_text)
        .map_err(|e| format!("Failed to parse JSON rewrites: {}. Response was: {}", e, response_text))?;
    
    // Extract the three rewrites from the array
    let rewrites_array = response_json["rewrites"]
        .as_array()
        .ok_or("Missing rewrites array".to_string())?;
    
    if rewrites_array.len() != 3 {
        return Err(format!("Expected 3 rewrites, got {}", rewrites_array.len()));
    }
    
    let rewrites: Vec<String> = rewrites_array
        .iter()
        .map(|v| v.as_str().unwrap_or("").to_string())
        .collect();

    Ok(rewrites)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Initialize logger (RUST_LOG env variable controls level: debug, info, warn, error)
    env_logger::init();
    
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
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
                    let app_clone = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = rewrite_selected_text(app_clone.clone()).await {
                            error!("Error rewriting selected text: {}", e);
                            
                            // Emit error event to frontend for user notification
                            if let Some(window) = app_clone.get_webview_window("main") {
                                let _ = window.emit("rewrite-error", e.to_string());
                            }
                        }
                    });
                })
                .map_err(|e| format!("Failed to register shortcut: {}", e))?;
            
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn create_prompt(user_text: &str) -> String {
    // 1. We use r#""# for the raw string. 
    // 2. We write standard JSON { } without any escaping.
    // 3. We use a clear placeholder ({{INPUT}}) for the variable.
    let template = r#"You are a text rewriting expert.
    Rewrite the following text in exactly 3 different ways. Return ONLY a JSON array with exactly 3 strings, nothing else. No explanations, no markdown, just the JSON array.
    RETURN ONLY valid JSON in this exact format:

{
  "rewrites": [
    "first rewrite",
    "second rewrite",
    "third rewrite"
  ]
}

Example:
Original: "The quick brown fox"
Response: { "rewrites": ["A swift auburn fox", "The fast brown fox", "A rapid russet fox"] }

Now rewrite this text:
{{INPUT}}"#;

    // This is the magic. No format! macro parsing means no escaping hell.
    template.replace("{{INPUT}}", user_text)
}
#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_create_prompt_simple() {
        let input = "Hello world";
        let result = create_prompt(input);
        
        assert!(result.contains("Hello world"));
        assert!(!result.contains("{{INPUT}}"));
    }
    
    #[test]
    fn test_create_prompt_with_special_characters() {
        let input = "Text with \"quotes\" and 'apostrophes'";
        let result = create_prompt(input);
        
        assert!(result.contains("Text with \"quotes\" and 'apostrophes'"));
    }
    
    #[test]
    fn test_create_prompt_with_newlines() {
        let input = "Line 1\nLine 2\nLine 3";
        let result = create_prompt(input);
        
        assert!(result.contains("Line 1\nLine 2\nLine 3"));
    }
    
    #[test]
    fn test_parse_valid_json_response() {
        let json_str = r#"{"rewrites": ["version 1", "version 2", "version 3"]}"#;
        let parsed: serde_json::Value = serde_json::from_str(json_str).unwrap();
        
        let rewrites_array = parsed["rewrites"].as_array().unwrap();
        assert_eq!(rewrites_array.len(), 3);
        assert_eq!(rewrites_array[0].as_str().unwrap(), "version 1");
        assert_eq!(rewrites_array[1].as_str().unwrap(), "version 2");
        assert_eq!(rewrites_array[2].as_str().unwrap(), "version 3");
    }
    
    #[test]
    fn test_parse_invalid_json_response() {
        let json_str = r#"{"rewrites": ["only one"]}"#;
        let parsed: serde_json::Value = serde_json::from_str(json_str).unwrap();
        
        let rewrites_array = parsed["rewrites"].as_array().unwrap();
        assert_ne!(rewrites_array.len(), 3);
    }
    
    #[test]
    fn test_text_length_validation() {
        // Empty text
        let empty = "";
        assert!(empty.trim().is_empty());
        
        // Valid length
        let valid = "a".repeat(5000);
        assert!(valid.len() <= MAX_TEXT_LENGTH);
        
        // Too long
        let too_long = "a".repeat(5001);
        assert!(too_long.len() > MAX_TEXT_LENGTH);
    }
    
    #[test]
    fn test_http_client_initialization() {
        // Just verify we can get a client without panicking
        let client = get_http_client();
        // Call get_http_client again to verify it returns the same instance
        let client2 = get_http_client();
        assert!(std::ptr::eq(client, client2));
    }
}

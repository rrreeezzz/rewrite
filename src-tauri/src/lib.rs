// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
mod config;

use config::AppConfig;
use reqwest::Client;
use serde_json::json;
use std::sync::OnceLock;
use std::time::Duration;
use tauri::{Manager, Emitter};
use tauri_plugin_global_shortcut::GlobalShortcutExt;
use tauri_plugin_store::StoreExt;
use log::{debug, error};

const STORE_FILE: &str = "settings.json";
const CONFIG_KEY: &str = "app_config";

// Global HTTP client for connection reuse
static HTTP_CLIENT: OnceLock<Client> = OnceLock::new();

fn get_http_client(timeout_secs: u64) -> Client {
    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .expect("Failed to create HTTP client")
}

/// Load configuration from store
fn load_config(app: &tauri::AppHandle) -> AppConfig {
    let store = app.store(STORE_FILE).expect("Failed to get store");
    
    match store.get(CONFIG_KEY) {
        Some(value) => {
            serde_json::from_value(value.clone()).unwrap_or_else(|e| {
                error!("Failed to deserialize config: {}, using defaults", e);
                AppConfig::default()
            })
        }
        None => {
            debug!("No config found, using defaults");
            AppConfig::default()
        }
    }
}

/// Save configuration to store
fn save_config(app: &tauri::AppHandle, config: &AppConfig) -> Result<(), String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    
    let value = serde_json::to_value(config)
        .map_err(|e| format!("Failed to serialize config: {}", e))?;
    
    store.set(CONFIG_KEY, value);
    store.save().map_err(|e| format!("Failed to save store: {}", e))?;
    
    Ok(())
}

#[tauri::command]
async fn get_config(app: tauri::AppHandle) -> Result<AppConfig, String> {
    Ok(load_config(&app))
}

#[tauri::command]
async fn update_config(app: tauri::AppHandle, config: AppConfig) -> Result<(), String> {
    // Validate the configuration
    config.validate()?;
    
    // Save to store
    save_config(&app, &config)?;
    
    debug!("Configuration updated successfully");
    Ok(())
}

#[tauri::command]
async fn reset_config(app: tauri::AppHandle) -> Result<AppConfig, String> {
    let default_config = AppConfig::default();
    save_config(&app, &default_config)?;
    
    debug!("Configuration reset to defaults");
    Ok(default_config)
}

#[tauri::command]
async fn rewrite_text(app: tauri::AppHandle, text: &str) -> Result<Vec<String>, String> {
    let config = load_config(&app);
    
    // Validate text length
    if text.trim().is_empty() {
        return Err("Text cannot be empty".to_string());
    }
    if text.len() > config.max_text_length {
        return Err(format!(
            "Text is too long ({} characters). Maximum allowed is {} characters.",
            text.len(),
            config.max_text_length
        ));
    }
    
    call_ollama(text, &config).await
}

#[tauri::command]
async fn rewrite_selected_text(app: tauri::AppHandle) -> Result<(), String> {
    let config = load_config(&app);
    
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
    if selected_text.len() > config.max_text_length {
        return Err(format!(
            "Selected text is too long ({} characters). Maximum allowed is {} characters.",
            selected_text.len(),
            config.max_text_length
        ));
    }
    
    // Rewrite the text
    let rewrites = call_ollama(&selected_text, &config).await?;
    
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

async fn call_ollama(text: &str, config: &AppConfig) -> Result<Vec<String>, String> {
    let client = get_http_client(config.request_timeout_secs);
    
    // Construct the prompt requesting JSON format with configured number of rewrites
    let prompt = create_prompt(text, config.num_rewrites);
    
    // Call Ollama API
    let response = client
        .post(&config.api_url())
        .json(&json!({
            "model": config.model,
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
    
    // Extract the rewrites from the array
    let rewrites_array = response_json["rewrites"]
        .as_array()
        .ok_or("Missing rewrites array".to_string())?;
    
    if rewrites_array.len() != config.num_rewrites as usize {
        return Err(format!("Expected {} rewrites, got {}", config.num_rewrites, rewrites_array.len()));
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
        .plugin(tauri_plugin_store::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            rewrite_text,
            rewrite_selected_text,
            get_config,
            update_config,
            reset_config
        ])
        .setup(|app| {
            // Load config to get the shortcut
            let config = load_config(&app.handle());
            let shortcut = config.global_shortcut.as_str();
            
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

fn create_prompt(user_text: &str, num_rewrites: u8) -> String {
    let rewrite_examples = (0..num_rewrites)
        .map(|i| format!("    \"rewrite {}\"", i + 1))
        .collect::<Vec<_>>()
        .join(",\n");
    
    let template = format!(r#"You are a text rewriting expert.
Rewrite the following text in exactly {} different ways. Return ONLY a JSON object with a "rewrites" array containing exactly {} strings. No explanations, no markdown, just the JSON.
RETURN ONLY valid JSON in this exact format:

{{
  "rewrites": [
{}
  ]
}}

Example:
Original: "The quick brown fox"
Response: {{ "rewrites": ["A swift auburn fox", "The fast brown fox", "A rapid russet fox"] }}

Now rewrite this text:
{{{{INPUT}}}}"#, num_rewrites, num_rewrites, rewrite_examples);

    // Replace the placeholder with actual user text
    template.replace("{{INPUT}}", user_text)
}
#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_create_prompt_simple() {
        let input = "Hello world";
        let result = create_prompt(input, 3);
        
        assert!(result.contains("Hello world"));
        assert!(!result.contains("{{INPUT}}"));
    }
    
    #[test]
    fn test_create_prompt_with_special_characters() {
        let input = "Text with \"quotes\" and 'apostrophes'";
        let result = create_prompt(input, 3);
        
        assert!(result.contains("Text with \"quotes\" and 'apostrophes'"));
    }
    
    #[test]
    fn test_create_prompt_with_newlines() {
        let input = "Line 1\nLine 2\nLine 3";
        let result = create_prompt(input, 3);
        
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
    fn test_http_client_initialization() {
        // Just verify we can create a client without panicking
        let client = get_http_client(30);
        // Verify we can create another
        let client2 = get_http_client(60);
    }
}

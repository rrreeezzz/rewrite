use serde::{Deserialize, Serialize};

/// Application configuration for Ollama integration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    /// Ollama API base URL (e.g., "http://localhost:11434")
    pub ollama_url: String,
    
    /// Ollama model name (e.g., "ministral-3:14b")
    pub model: String,
    
    /// Maximum text length in characters
    pub max_text_length: usize,
    
    /// Request timeout in seconds
    pub request_timeout_secs: u64,
    
    /// Number of rewrites to generate
    pub num_rewrites: u8,
    
    /// Global keyboard shortcut (e.g., "CommandOrControl+Shift+M")
    pub global_shortcut: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            ollama_url: "http://localhost:11434".to_string(),
            model: "ministral-3:14b".to_string(),
            max_text_length: 5000,
            request_timeout_secs: 30,
            num_rewrites: 3,
            #[cfg(target_os = "macos")]
            global_shortcut: "CommandOrControl+Shift+M".to_string(),
            #[cfg(not(target_os = "macos"))]
            global_shortcut: "Ctrl+Shift+M".to_string(),
        }
    }
}

impl AppConfig {
    /// Validate configuration values
    pub fn validate(&self) -> Result<(), String> {
        // Validate URL format
        if self.ollama_url.is_empty() {
            return Err("Ollama URL cannot be empty".to_string());
        }
        
        if !self.ollama_url.starts_with("http://") && !self.ollama_url.starts_with("https://") {
            return Err("Ollama URL must start with http:// or https://".to_string());
        }
        
        // Validate model name
        if self.model.trim().is_empty() {
            return Err("Model name cannot be empty".to_string());
        }
        
        // Validate numeric ranges
        if self.max_text_length < 100 || self.max_text_length > 100_000 {
            return Err("Max text length must be between 100 and 100,000".to_string());
        }
        
        if self.request_timeout_secs < 5 || self.request_timeout_secs > 300 {
            return Err("Request timeout must be between 5 and 300 seconds".to_string());
        }
        
        if self.num_rewrites < 1 || self.num_rewrites > 10 {
            return Err("Number of rewrites must be between 1 and 10".to_string());
        }
        
        // Validate shortcut
        if self.global_shortcut.trim().is_empty() {
            return Err("Global shortcut cannot be empty".to_string());
        }
        
        Ok(())
    }
    
    /// Get the full Ollama API endpoint URL
    pub fn api_url(&self) -> String {
        format!("{}/api/generate", self.ollama_url.trim_end_matches('/'))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_default_config_is_valid() {
        let config = AppConfig::default();
        assert!(config.validate().is_ok());
    }
    
    #[test]
    fn test_validate_empty_url() {
        let mut config = AppConfig::default();
        config.ollama_url = "".to_string();
        assert!(config.validate().is_err());
    }
    
    #[test]
    fn test_validate_invalid_url_scheme() {
        let mut config = AppConfig::default();
        config.ollama_url = "ftp://localhost:11434".to_string();
        assert!(config.validate().is_err());
    }
    
    #[test]
    fn test_validate_empty_model() {
        let mut config = AppConfig::default();
        config.model = "".to_string();
        assert!(config.validate().is_err());
    }
    
    #[test]
    fn test_validate_text_length_bounds() {
        let mut config = AppConfig::default();
        config.max_text_length = 50;
        assert!(config.validate().is_err());
        
        config.max_text_length = 200_000;
        assert!(config.validate().is_err());
        
        config.max_text_length = 5000;
        assert!(config.validate().is_ok());
    }
    
    #[test]
    fn test_validate_timeout_bounds() {
        let mut config = AppConfig::default();
        config.request_timeout_secs = 1;
        assert!(config.validate().is_err());
        
        config.request_timeout_secs = 500;
        assert!(config.validate().is_err());
        
        config.request_timeout_secs = 30;
        assert!(config.validate().is_ok());
    }
    
    #[test]
    fn test_validate_num_rewrites_bounds() {
        let mut config = AppConfig::default();
        config.num_rewrites = 0;
        assert!(config.validate().is_err());
        
        config.num_rewrites = 20;
        assert!(config.validate().is_err());
        
        config.num_rewrites = 3;
        assert!(config.validate().is_ok());
    }
    
    #[test]
    fn test_api_url_formatting() {
        let config = AppConfig::default();
        assert_eq!(config.api_url(), "http://localhost:11434/api/generate");
        
        let mut config = AppConfig::default();
        config.ollama_url = "http://localhost:11434/".to_string();
        assert_eq!(config.api_url(), "http://localhost:11434/api/generate");
    }
}

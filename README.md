# Text Rewriter

A desktop application that rewrites text using a local Ollama LLM. Select text anywhere on your system, press a keyboard shortcut, and get multiple rewritten versions instantly.

## Prerequisites

- [Ollama](https://ollama.ai/) installed and running locally
- A model installed in Ollama (default: `ministral-3:14b`)
- Node.js 18+ and npm
- Rust (for development)

## Running the Project

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start Ollama** (in a separate terminal):
   ```bash
   ollama serve
   ```

3. **Pull a model** (if you haven't already):
   ```bash
   ollama pull ministral-3:14b
   ```

4. **Run in development mode:**
   ```bash
   npm run tauri dev
   ```

5. **Build for production:**
   ```bash
   npm run tauri build
   ```

## Usage

- **Global Shortcut**: Press `Cmd+Shift+M` (macOS) or `Ctrl+Shift+M` (Windows/Linux) to rewrite selected text
- **In-App**: Type or paste text in the app, then click "Rewrite" or press `Ctrl/Cmd+Enter`
- **Settings**: Click the gear icon to configure Ollama URL, model, and other options

## Configuration

Access settings through the gear icon in the app to customize:
- Ollama API URL
- Model name
- Number of rewrites (1-10)
- Text length limits
- Request timeout
- Global keyboard shortcut

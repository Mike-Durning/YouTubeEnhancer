Inherits ../AGENTS.md. watch.ts owns navigation and startup lifetime. quality.ts adapts page values to the Wasm ABI. Scope layout changes to watch pages and run tests/firefox.py.
Keep responsive sizing in watch.css. Verify resizing in both directions without moving or hiding secondary content.
lighting.ts owns video lifetime. glow.ts owns WebGPU resources. xtask embeds edges.wgsl into glow.js. Preserve the shared 32-segment ordering and WebGPU-only behavior. theme.ts is the sole native theme writer. Preserve the empty-theme guard and per-window release checks. Verify native rendering after removal.
Window blur must not release the tint or stop the GPU. Use tab and player visibility.

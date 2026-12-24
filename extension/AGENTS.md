Inherits ../AGENTS.md. watch.ts owns navigation and startup lifetime. quality.ts adapts page values to the Wasm ABI. Scope layout changes to watch pages and run tests/firefox.py.
captions.ts owns per-video CC state. Keep trusted manual overrides independent of quality and reuse the watch timer and player identity check.
Keep responsive sizing in watch.css. Verify resizing in both directions without moving or hiding secondary content.
lighting.ts owns video lifetime and fullscreen eligibility. Keep fullscreenGlow opt-in and let canvas presence control glow sizing. glow.ts owns WebGPU resources. xtask embeds edges.wgsl into glow.js. Preserve the packed top/right/bottom/left ordering and WebGPU-only behavior. theme.ts is the sole native theme writer. Preserve the empty-theme guard and per-window release checks. Verify native rendering after removal.
Window blur must not release the tint or stop the GPU. Use tab and player visibility.
preferences.ts owns defaults and normalization. popup.ts is the local settings writer. Verify the action on a non-YouTube page and run the --popup test after changing the contract.
Keep the Gecko ID and GitHub latest update URL stable across releases. Review crates/xtask/src/release.rs for matching validation.
Keep 256 composite entries before both 1,024-entry layer buffers and the fine samples so CPU readback remains bounded. updates.ts checks metadata only. Keep version comparisons aligned with xtask.
Keep --ye-aspect and the glow canvas in place before measuring the standard player in glow.ts.
Read only active zones from the shared smoothed palette and enforce white text contrast after brightness adjustments in theme.ts.
Keep prior preference snapshots immutable. Reset depth history and recapture paused playback when layer or zone count changes.
Preserve the elapsed-time uniform and per-zone impulse markers. Keep staging bounded and drop stale readbacks and pending theme colors.
Keep themeRate independent of glow FPS. Count completed writes per lease and exclude skipped or coalesced updates.

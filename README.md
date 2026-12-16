# YouTubeEnhancer

A Firefox extension for desktop YouTube watch pages. The standard player uses the available height within its own column. YouTube keeps control of the sidebar and viewing mode. The picture keeps its aspect ratio, so some videos have black bars. Scroll down to see video details, Subscribe, actions and comments. Hover within six pixels of the webpage's top edge or use keyboard focus to show navigation.

At startup each video requests standard 1080p. If missing after four seconds, the extension prefers the highest recognized lower resolution. Opening player settings stops further selection for that video. The extension relies on undocumented YouTube controls. It cannot guarantee uninterrupted HD playback or override unavailable formats. It leaves fullscreen to YouTube.

## WebGPU ambient light

During playback the player margins pick up softly changing colors from the nearest video edges. The effect needs a visible standard watch page with an accessible video texture in Firefox Nightly. A video filling the entire player leaves no margins for light. Pause holds the last colors. Leaving the tab releases the GPU session. Unsupported adapters and protected videos keep the usual layout and quality controls. There is no alternate renderer.

The theme permission lets the foreground window blend top and right video colors into Firefox's shared background. This runs only when Nightly reports no theme colors, images or properties. An existing custom theme skips tinting. Pausing keeps the tint. Switching applications keeps it active while the tab remains visible. Ending playback, leaving the tab or scrolling the player out of view releases it. See tests/theme-restoration.md for the Nightly checks.

## Install once in Firefox Nightly

In a Nightly profile that already permits unsigned extensions, open `about:addons`, use the gear menu and select **Install Add-on From File**. Choose `dist/YouTubeEnhancer-0.1.1.xpi` and review the installation prompt. If a temporary copy is active, restart Firefox first. Refresh existing YouTube tabs. The installed package survives restart. Install subsequent versions over it using the same ID. No automatic update feed is configured. Standard Firefox requires signing.

## Build and test

Install Rust with the wasm32-unknown-unknown target. Run from the project root.

```powershell
cargo test --workspace
cargo run -p xtask -- package
cargo run -p xtask -- verify
python tests/firefox.py
python tests/firefox.py --live
python tests/firefox.py --gpu
```

The Python tests require geckodriver on PATH or in GECKODRIVER and default to Firefox Nightly on Windows. Set FIREFOX to override its path. The fixture uses loopback with a modified match pattern. The optional live probe opens a public YouTube video in a fresh headless profile and prints observations for review. The GPU smoke test uses a regular Nightly window with an isolated profile and needs hardware access. None of these tests modifies your normal profile.

See ARCHITECTURE.md for ownership and packaging.

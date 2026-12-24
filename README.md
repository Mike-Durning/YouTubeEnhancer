# YouTubeEnhancer

A Firefox extension for desktop YouTube watch pages. The standard player uses the available height within its own column. YouTube keeps control of the sidebar and viewing mode. The picture keeps its aspect ratio, so some videos have black bars. Scroll down to see video details, Subscribe, actions and comments. Hover within six pixels of the webpage's top edge or use keyboard focus to show navigation.

At startup each video requests standard 1080p. If missing after four seconds, the extension prefers the highest recognized lower resolution. Opening player settings stops further selection for that video. The extension relies on undocumented YouTube controls. It cannot guarantee uninterrupted HD playback or override unavailable formats. It leaves fullscreen to YouTube.

Each new watch video starts with captions off when YouTube exposes its CC control. Turn them on with CC, the C key or the settings menu to keep them on for that video. The next video defaults to off again, including autoplay and playlists.

## Lighting controls

Open Firefox’s Extensions menu and click the YouTubeEnhancer icon or name on any page. Adjustments save automatically in this Firefox profile and update open YouTube players. The illustrated scene previews the glow. Motion and performance changes are visible during playback.

**Basic** controls brightness, saturation, spread, blur, smoothing, the glow frame cap, each edge and browser tint intensity. The browser switch is independent of the four page edges. Set brightness to zero to hide the page glow.

**Basic → Ambient light in fullscreen** is off by default. Entering YouTube fullscreen releases the lighting GPU session and browser tint. Turn the switch on to light the margins around the picture during fullscreen playback. A picture that fills the screen leaves no visible margins, but lighting still uses GPU resources when enabled. Theater mode outside fullscreen stays unlit. Presets save the switch.

New profiles use a 60 fps cap, 15% smoothing, 20% flicker reduction and 0% frame blending. Changes in edge colors are filtered by elapsed time. Large persistent changes catch up faster than small variations. A sudden brightness change gets a one-sample check to soften flashes. This applies only to the ambient effect. Existing saved values and presets take precedence. **Advanced → Browser theme → Update rate** switches live between 15 Hz (default) and 30 Hz. The counter shows completed theme updates over the last second. Repeated colors, a lower glow frame cap and energy saving can reduce this count. The setting saves with presets. Actual rates depend on video callbacks, WebGPU and Firefox.

**Advanced → Lighting zones** splits the glow evenly across all four edges. Choose 12 Low, 16 Medium, 32 High (default), 64 Ultra, 128 Experimental or 256 Maximum. Changes preview live and are saved with presets. Firefox uses the top and right zones for a horizontal toolbar gradient and a vertical right-hand tab gradient. Placement assumes the sidebar is on the right and is approximate near window borders.

**Lighting layers** defaults to 2 and accepts 1 through 4. Each layer samples a different depth within Edge size. The glow transitions from the outermost video pixels near the picture to deeper samples farther away. Firefox mixes the layers per zone, giving more weight to the edge. For faster color changes, lower Smoothing or Frame blending. Higher Flicker reduction limits sudden changes.

**Advanced** controls sample depth, fade start and curve, contrast, flicker reduction and blending with the previous sample. Expand Browser theme for separate brightness and saturation. Performance & detection sets linear render resolution (25% means one quarter of the player width and height). Static edge colors for two seconds reduce the glow to roughly two updates per second when energy saving is on. Black bar detection moves samples inside matching dark borders without cropping playback. Statistics report submitted glow frames over the last second and the glow canvas size, not video FPS or GPU utilization.

Save the current settings under a unique preset name. Select a preset to apply it. Reset restores settings but retains named presets. To delete a selected preset, click Delete and Confirm.

## WebGPU ambient light

During playback the player margins pick up softly changing colors from the nearest video edges. The effect needs a visible watch page with an accessible video texture in Firefox Nightly. A video filling the entire player leaves no margins for light. Pause holds the last colors. Leaving the tab releases the GPU session. Unsupported adapters and protected videos keep the usual layout and quality controls. There is no alternate renderer.

The theme permission lets the foreground window blend top and right video colors into Firefox's shared background. This runs only when Nightly reports no theme colors, images or properties. An existing custom theme skips tinting. Pausing keeps the tint. Switching applications keeps it active while the tab remains visible. Ending playback, leaving the tab or scrolling the player out of view releases it. See tests/theme-restoration.md for the Nightly checks.

## Install once in Firefox Nightly

In a Nightly profile that already permits unsigned extensions, open `about:addons`, use the gear menu and select **Install Add-on From File**. Choose the XPI from the [latest release](https://github.com/Mike-Durning/YouTubeEnhancer/releases/latest) and review the installation prompt. If a temporary copy is active, restart Firefox first. Refresh existing YouTube tabs. The installed package survives restart. Install over an older permanent copy to retain preferences. Versions before 0.2.1 require this one manual upgrade. Leave automatic updates enabled. Firefox periodically reads [updates.json](https://github.com/Mike-Durning/YouTubeEnhancer/releases/latest/download/updates.json) and checks the SHA-256 hash of the versioned XPI. You can also use **Check for Updates** in the gear menu. This trusts the GitHub repository and its maintainers. The hash does not authenticate the publisher. Standard Firefox requires signing.

Use **Check for updates** at the bottom of the popup to compare your version with the latest GitHub release. It reads public metadata only when clicked and sends no tab or viewing data. Firefox handles downloading and installing updates. To request installation immediately, use the gear menu in `about:addons` and choose **Check for Updates**.

## Build and test

Install Rust with the wasm32-unknown-unknown target. Run from the project root.

```powershell
cargo test --workspace
cargo run -p xtask -- package
cargo run -p xtask -- verify
python tests/firefox.py
python tests/firefox.py --live
python tests/firefox.py --captions
python tests/firefox.py --gpu
python tests/firefox.py --popup
node --test tests/updates.test.mjs
```

The popup update tests use Node’s built-in test runner. The Python tests require geckodriver on PATH or in GECKODRIVER and default to Firefox Nightly on Windows. Set FIREFOX to override its path. The fixture uses loopback with a modified match pattern. The optional live probe opens a public YouTube video in a fresh headless profile and prints observations for review. The GPU smoke test uses a regular Nightly window with an isolated profile and needs hardware access. The popup test opens a separate settings window with a test-only copy of the extension during real playback. None of these tests modifies your normal profile.

See ARCHITECTURE.md for ownership and packaging.

## Publish an update

Increment the three-part version in extension/manifest.json and crates/watch-policy/Cargo.toml and add releases/vVERSION.md. Keep the Gecko ID and update URL stable. Run the checks above, review changes and push the release commit to main. With explicit publication approval, run `cargo run --locked -p xtask -- publish` on clean main matching GitHub. It packages and publishes the XPI and updates.json together. Never replace a released version. Every latest release must provide both assets. Verify anonymous downloads and compare the feed hash to the downloaded XPI.

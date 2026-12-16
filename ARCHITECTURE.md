# YouTubeEnhancer

Firefox loads classic TypeScript scripts compiled by Oxc, plus CSS. The desktop YouTube match includes the home page so client-side navigation into watch pages works. A Firefox background event page owns temporary theme overrides. The popup owns edits to local preferences and named presets.

- The watch controller owns the active video ID, one startup timer and manual settings override. A changed URL invalidates prior work. CSS responds to the root attribute, native theater state, focus and pointer position. The standard player column grows into available width and reserves viewport height. YouTube fits the video to that box at its native aspect ratio. The page manager clips horizontal overflow on watch pages while the document owns vertical scrolling. Metadata stays in normal document flow. Never toggle YouTube's viewing mode.
- The quality adapter owns one Wasm instance per document and a bounded selection session per video. It reads the matching page player through Firefox's wrappedJSObject, maps known names to heights and calls the pure Rust prefer export. Only recognized quality labels should be passed back to the page. No privileged functions are exposed.
- The Cargo xtask builds Wasm and transpiles classic scripts. The ZIP allowlist excludes fixtures. Verify compares each archived file with the unpacked build. The packaging pipeline derives from Tab Unloader under the included MPL-2.0 license.

## Ambient lighting

Window focus is independent of visibility. Only tab visibility, player visibility and playback lifecycle control lighting. The document owns one Wasm policy instance. The quality and lighting controllers independently consume its numeric exports. The lighting controller owns session identity, cancellation, frame callbacks and the current video. A stale GPU initialization destroys its device. A failed video does not retry during its current playback.

The renderer imports HTMLVideoElement through WebGPU in the same task as submission. Rust gates dispatch cadence. At each dispatch 32 WGSL invocations sample 32 points apiece into a 17,408-byte persistent storage buffer including history and 256 fine samples per edge. Each invocation smooths its own segment with a bounded step. A single render pass interpolates the segments outside the video rectangle on a configurable transparent canvas. Fine samples meet the picture at full strength and transition to the blurred palette outward. The fine samples stay on the GPU. In standard mode with glow active, watch.css centers the picture using the intrinsic aspect ratio supplied by glow.ts before measuring the video rectangle. Pause and seek completion refresh the edge samples. Paused resizes reuse those colors.

The optional theme consumer receives six floats from the same top and right segments. The first 256 bytes are staged for the theme or 512 bytes for static edge detection, at most once per 125 ms for tint or 250 ms for energy detection alone with one outstanding map. The content script holds a port while active. The background serializes writes and releases, checks the active tab in the sender’s window, and refuses any initial theme with non-null colors, images or properties. A disconnect stops readback for the session. Only a matching owned gradient may be reset. glow.ts weights each smoothed segment by its chroma. theme.ts scales RGB uniformly as needed for at least 4.6:1 contrast against white at both stops. Firefox paints one horizontal gradient underneath the toolbar and vertical tabs. See tests/theme-restoration.md.

## Preferences

The manifest registers a global Firefox action. No extra host scope is needed. preferences.ts defines defaults, normalization and the storage subscriber shared with the popup. Each input writes a local key immediately. Presets store normalized snapshots under a separate key. The lighting controller observes settings independent of quality and navigation. It updates uniforms and the Wasm frame cap without recreating the device. A paused video repaints its last palette. Advanced polls light-stats only while open. These counters describe submissions, not GPU completion time.

The GPU uses a workgroup to estimate symmetric black bars. The same palette supplies page colors, browser tint and energy detection. Disabling theme sync disconnects only the theme port. The theme writer validates six scaled color channels and a separate brightness percentage.

## Firefox updates

Firefox owns update discovery, compatibility checks, download verification and installation. Only the release task writes the feed. It validates the stable add-on ID and GitHub latest URL and binds the archive hash and versioned download URL to the manifest version. Packaging stays local. Publishing checks clean main against the public repository before creating a GitHub release.

The popup update button checks public GitHub release metadata without host permissions. It requires both versioned XPI and feed links before offering release notes. Only Firefox downloads or installs the update through the manifest URL.

# YouTubeEnhancer

Firefox loads classic TypeScript scripts compiled by Oxc, plus CSS. The desktop YouTube match includes the home page so client-side navigation into watch pages works. A Firefox background event page owns temporary theme overrides. The popup owns edits to local preferences and named presets.

- The watch controller owns the active video ID, one startup timer and manual settings override. A changed URL invalidates prior work. CSS responds to the root attribute, native theater state, focus and pointer position. The standard player column grows into available width and reserves viewport height. YouTube fits the video to that box at its native aspect ratio. The page manager clips horizontal overflow on watch pages while the document owns vertical scrolling. Metadata stays in normal document flow. Never toggle YouTube's viewing mode.
- The quality adapter owns one Wasm instance per document and a bounded selection session per video. It reads the matching page player through Firefox's wrappedJSObject, maps known names to heights and calls the pure Rust prefer export. Only recognized quality labels should be passed back to the page. No privileged functions are exposed.
- The Cargo xtask builds Wasm and transpiles classic scripts. The ZIP allowlist excludes fixtures. Verify compares each archived file with the unpacked build. The packaging pipeline derives from Tab Unloader under the included MPL-2.0 license.

## Ambient lighting

Window focus is independent of visibility. Only tab visibility, player visibility and playback lifecycle control lighting. The document owns one Wasm policy instance. The quality and lighting controllers independently consume its numeric exports. The lighting controller owns session identity, cancellation, frame callbacks and the current video. A stale GPU initialization destroys its device. A failed video does not retry during its current playback.

The renderer imports HTMLVideoElement through WebGPU in the same task as submission. Rust gates dispatch cadence. One 32-lane workgroup owns 3, 4, 8, 16 or 32 zones per side. The 20,480-byte buffer holds 128 smoothed colors, 128 previous values and 256 fine samples per edge. Active colors are packed in top, right, bottom, left order. Above eight zones per side, each lane splits its 32 depth samples across two or four zones and mixes in one quarter rim detail. Zone changes reset history and trigger a one-shot paused preview. A single render pass interpolates the segments outside the video rectangle on a configurable transparent canvas. Fine samples meet the picture at full strength and transition to the blurred palette outward. The fine samples stay on the GPU. In standard mode with glow active, watch.css centers the picture using the intrinsic aspect ratio supplied by glow.ts before measuring the video rectangle. Pause and seek completion refresh the edge samples. Paused resizes reuse those colors.

Theme readback uses 8 bytes per total zone for the top and right combined (256 bytes by default). Energy detection reads all four sides at twice this size. Regular sampling is capped at one read per 125 ms for tint or 250 ms for energy detection alone with one outstanding map. The content script holds a port while active. The background serializes writes and releases, checks the active tab in the sender’s window, and refuses any initial theme with non-null colors, images or properties. A disconnect stops readback for the session. Only a matching owned gradient may be reset. lighting.ts adjusts each zone independently and sends normalized video bounds. theme.ts scales each stop for white text contrast of at least 4.6:1. A horizontal toolbar gradient fades at the tab content boundary to reveal a vertical gradient behind right-hand tabs. Both layers identify the owned theme. See tests/theme-restoration.md.

## Preferences

The manifest registers a global Firefox action. No extra host scope is needed. preferences.ts defines defaults, normalization and the storage subscriber shared with the popup. Each input writes a local key immediately. Presets store normalized snapshots under a separate key. The lighting controller observes settings independent of quality and navigation. It updates uniforms and the Wasm frame cap without recreating the device. A paused video repaints its last palette. Advanced polls light-stats only while open. These counters describe submissions, not GPU completion time.

The GPU uses a workgroup to estimate symmetric black bars. The same palette supplies page colors, browser tint and energy detection. Disabling theme sync disconnects only the theme port. The theme writer validates the zone count, scaled channels, bounds and brightness percentage.

## Firefox updates

Firefox owns update discovery, compatibility checks, download verification and installation. Only the release task writes the feed. It validates the stable add-on ID and GitHub latest URL and binds the archive hash and versioned download URL to the manifest version. Packaging stays local. Publishing checks clean main against the public repository before creating a GitHub release.

The popup update button checks public GitHub release metadata without host permissions. It requires both versioned XPI and feed links before offering release notes. Only Firefox downloads or installs the update through the manifest URL.

Inherits ../AGENTS.md. Restrict fixture changes to target/fixture.xpi. Use isolated profiles and the unmodified package for live probes.
Use WebDriver input for manual caption overrides in firefox.py. Synthetic clicks simulate player changes and must not cancel startup.
The --captions live test needs an available caption track during startup. It simulates a restored track, then checks the real C shortcut.
Use --gpu for a headed Nightly check in an isolated profile. Headless adapter absence does not verify lighting. See theme-restoration.md for the native gradient limitation.
The GPU check distinguishes a second window gaining focus from switching tabs within the same window.
--popup uses a test-only XPI in target to open the packaged settings document while a live player stays visible.
Run node --test tests/updates.test.mjs after packaging to check popup release comparisons without hitting GitHub.
The GPU test also forces stale inline video dimensions while paused and checks the picture against the canvas bounds.
Run node --test tests/theme.test.mjs after packaging to check zone and layer normalization, layered gradients and theme contrast.
Theme tests also cover explicit preference overrides and coalescing queued Firefox color updates. Measure rendered latency separately from submission counts.
The popup check uses YouTube’s F shortcut to verify default fullscreen shutdown and live opt-in. It also covers 15/30 Hz switching, disabled state, reset and preset restoration.

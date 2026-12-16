Inherits ../AGENTS.md. Keep script names and execution order aligned with extension/manifest.json. Verify ZIP entries against the built files.
Load preferences.js before the popup and player scripts. Keep the action assets in the verified package allowlist.
release.rs owns the GitHub repository, identity and feed. Package writes the feed, verify checks it, and only explicit publish may create a release.
Package updates.js for the popup. Check tests/updates.test.mjs if release paths change.

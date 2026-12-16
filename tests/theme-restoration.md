# Native theme compatibility check

Firefox Nightly 164.0a1 on Windows, disposable profile, vertical tabs on the right. No user profile or theme assets were accessed.

1. Install a temporary theme with frame #101020 and a theme_frame linear gradient from #123 to #456 at 90 degrees. Observe the computed background image of the common ancestor of nav-bar and vertical-tabs.
2. In a separate temporary extension use theme.update for the test window only. Set frame #330000, toolbar #441111 and sidebar #002233.
3. Observe that toolbar and sidebar variables differ, but both visible ancestor backgrounds resolve to #330000. The individual tab strip and navigation bar are transparent.
4. Uninstall the tint extension during the override. Compare theme.getCurrent from an independent extension with the actual computed background. Also test an explicit update followed by reset.

The API returned the original 90-degree gradient. The visible background instead used a 96-degree default gradient after removal and after reset. Exact restoration failed. Reading the API alone gives a false positive. See [Mozilla's reset warning](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/theme/reset).

## Default theme

With the built-in default selected, theme.getCurrent returned null colors, images and properties. The native background used a 96-degree gradient. In a disposable profile, the packaged theme script with simulated top and right colors produced a 108-degree green-to-blue gradient. Both port disconnect and removing the add-on restored the complete computed backgrounds and root inline styles exactly. Only the empty default API state qualifies for tinting. Separate solid colors for each surface are unreliable, so the extension uses one continuous gradient.

Recheck with custom themes and a clean profile when changing theme ownership. Only use disposable profiles for native theme mutation tests.

## Spatial tint in v0.2.6

In an isolated Windows Nightly profile with right-hand tabs, a loopback fixture used a 1280 × 720 canvas video with a dark corner, blue top center and red middle right. The shared native background computed two gradients. At 32 zones the corner was rgb(16, 24, 40), the top center rgb(0, 68, 238) and the middle sidebar rgb(187, 34, 17). While paused, changing to 12, 16, 64, 128 and back to 32 changed the stop counts. Removing the fixture restored the original computed background. This tests the native styles, not pixel placement for every window configuration.

An instrumented build on live 1080p playback at 25% rendering (188 × 177 canvas) recorded 12.2–12.4 glow submissions per second in three-second samples per setting with the default 15 fps cap. Median time from encoding to the queue completion callback ranged from 49 to 59 ms including browser scheduling. These short measurements do not isolate GPU time or establish CPU usage.

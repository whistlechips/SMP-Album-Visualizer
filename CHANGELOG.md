# Changelog

**Current script version:** v159.11  
**Documentation updated:** December 28, 2026  
**Target:** foobar2000 1.6.x (32-bit) / Spider Monkey Panel 1.6.1

This file records documented project changes in reverse version order. Entries for development revisions describe the outcome of each revision, including corrections superseded by later versions. The current implementation is documented in [SMP_Album_Visualizer.md](SMP_Album_Visualizer.md); installation and an overview are in [README.md](README.md).

## v159.11 — Searchable HTML Help / Documentation — December 28, 2026

- Reused SMP_PlayControl v2.0.59's self-contained IE-compatible HTML help renderer with linked Contents, case-insensitive search, selectable examples and a resizable dialog.
- Retained all existing Help sections and a plain-text fallback when opening the HTML dialog fails.
- Reused the visualizer's animation/tooltip hold during modal Help; preserve a pre-existing hold, flush pending font sizes, and resume according to playback state after the guide closes. No audio transport calls are added.
- No new settings or changes to title formatting, track list, artwork, keyboard/mouse controls or Properties/Configure handling.
- Updated README, technical reference and provenance; the existing screenshots and historical revision entries are retained.
- Complete distribution includes standalone Help text, license, authorship, third-party notices and the keyboard regression test. Corrected two outdated property descriptions in Help (subtitle format category and enabled-by-default background overlay animation).
- JavaScript syntax, complete HTML content, mock dialog/animation recovery and search/navigation checks; Windows foobar2000/SMP runtime validation remains pending.

## v159.10 — Keyboard track-list scrolling — December 13, 2026

### Added

- Up/Down scroll one row; Page Up/Down scroll `max(1, visibleRows - 1)` rows; Home/End show the first/last page. Held keys use normal keyboard repeat.
- Clamp offsets using current layout and track count. Ignore modified keys, menu/dialog holds, tooltip suspension, empty albums and zero-sized panels.
- Clear stale row geometry, hover and tooltip state after an actual keyboard scroll; avoid repaint requests at boundaries.
- Add Keyboard Navigation to built-in Help, controls tables, focus/shortcut notes and regression documentation. Correct stale installation/version references in the technical reference.

### Preserved

- Track selection, playlist focus, playback, automatic current-track centering, wheel scrolling, Ctrl+wheel sizing, mouse actions, metadata caching, artwork and animations retain their existing behavior.
- Target remains foobar2000 1.6.x (32-bit) / Spider Monkey Panel 1.6.1, with no new Properties or runtime dependencies.
- Existing screenshot, authorship, license/notices and historical changelog entries are retained.

### Validation

- JavaScript syntax, focused mock-host keyboard/mouse dispatch checks and ZIP integrity checks passed.
- Actual v159.10 operation inside Windows foobar2000/SMP remains unverified; use the included manual checklist.
- Rollback: reload the previous v159.9 script using the existing loading method. No settings migration is required.

## Documentation update — December 12, 2026

- Updated the README and changelog to describe v159.9 while retaining existing controls, earlier release details and revision history.
- Preserved the README's original screenshot link.
- Documented title-format result caching, cache invalidation, dynamic-expression and stream bypasses, bounded memory and unchanged saved Properties.
- Updated installation and package descriptions for v159.9.
- Distinguished v159.9 automated checks from earlier v159.8 Windows runtime testing. Full v159.9 foobar2000/SMP runtime verification remains pending.
- This documentation refresh does not change the script version.

## v159.9 — Runtime title-format caching — December 7, 2026

### Changed

- Reused recognized metadata title-format results between repaints, reducing repeated evaluations for album headings, track titles, subtitles and track numbers during animations and mouse activity.
- Included the default colored track-title expression and its loved-track heart indicators in the cacheable expressions.
- Compared configured album-title and track-title format strings with their previously compiled values. Resize callbacks now reuse unchanged compiled objects instead of recompiling them.
- Cleared cached results on album/track updates, stop, pause/resume and metadata notifications, including notifications affecting displayed non-playing album tracks.
- Keyed cached results by file path and subsong so cue-sheet subsongs remain distinct.
- Limited each cached expression to 512 results. Reaching the limit clears that expression's entries before another result is stored.
- Removed obsolete expression-cache entries when replacing compiled album/track formats, and cleared cached results on script unload.

### Preserved behavior

- Expressions with unrecognized fields or functions continue through the existing live evaluation path. Playback-dependent fields, unknown custom tags and functions such as `$rand()` and `$get()`/`$put()` bypass result caching.
- Radio streams and other non-file sources bypass the new cache, preserving changing stream metadata.
- Empty evaluated strings retain the caller's fallback. Evaluation failures are not cached, allowing the next request to retry.
- Tooltip evaluation and its existing hovered-row cache are unchanged.
- Existing saved Properties, independent Artist/Album font controls, shared Track/Subtitle resizing, artwork, navigation, playback indicators and animation controls are retained.
- No new Property, component or runtime dependency is required. The target remains foobar2000 1.6.x (32-bit) and Spider Monkey Panel 1.6.1.

### Documentation and packaging

- Added a Title-format Performance section to built-in Help.
- Updated the packaged technical reference with cache behavior, recognized expressions, invalidation and limits.
- Packaged the script, installation README, technical reference, version-specific changelog and development regression runner in the v159.9 release ZIP.
- Node.js is required only to run the supplied development checks; it is not required by the panel.

### Validation

- JavaScript syntax and release ZIP integrity checks passed.
- Mocked callback/API regression checks passed for repeated repaint requests, metadata edits, distinct subsongs, changing fallback strings, dynamic/unknown expressions, changing stream metadata, transient evaluation failures, bounded cache size, unchanged/changed format compilation and non-playing track notifications.
- In the repeated-request check, 1,001 requests for the same cached title required one underlying title-format evaluation. This verifies cache reuse in the test harness; it is not a measured foobar2000 CPU-performance benchmark.
- Actual v159.9 rendering and performance have not been verified inside foobar2000/SMP. Earlier v159.8 runtime results below apply to that tested version.
- The manual regression checklist covers displayed text and colors, loved-track hearts, tooltips, scrolling and playback, current/non-playing track metadata edits, resize/font controls, dialog hold/resume, cue subsongs, custom dynamic expressions and changing radio-stream metadata.
- Rollback uses the previous v159.8 script and the existing loading method; this release adds no Properties.

## Documentation update — December 4, 2026

- Updated the README, technical reference and changelog to describe v159.8.
- Corrected Artist and Album controls: each has its own Ctrl + wheel scale; Track and Subtitle share the Track scale.
- Documented the 250 ms save debounce, saving all pending font targets, and flushing before dialog requests/unload.
- Replaced the assumption that a native dialog request return means the dialog has closed with the tested hold/resume lifecycle.
- Added focus-based recovery, click/menu fallbacks, runtime verification results, limitations and regression checks.
- Retained the earlier version history. This documentation refresh does not change the script version.

## v159.8 — Responsive panel dialogs during playback — December 3, 2026

### Fixed

- Addressed the prolonged Properties/Configure opening delay observed during active playback by retaining the animation hold after the native dialog request returns.
- Stopped treating a quick return from `ShowProperties()` or `ShowConfigureV2()` as evidence that the dialog closed.
- Prevented animation-start functions and timer callbacks from restarting held animations through playback events.

### Changed

- Deferred Properties/Configure dispatch until the right-click/menu callback returns.
- Stopped all four panel animation timers and tooltip activity, canceled a pending font repaint, and flushed pending font-scale writes before requesting the dialog.
- Retained the hold until focus returns after an observed focus loss, or the user clicks the panel. Saving settings may reload the script and restore animation through initialization.
- Synchronized saved font scales, Floating Lights numeric settings and the tooltip format when the same script resumes after a dialog.
- Restarted enabled animations only during active, unpaused playback. This handling does not pause or resume audio.
- Retained the v159.7 Track/Subtitle resizing and font-persistence fixes.
- Canceled queued dialog requests on unload.

### Added

- Added a panel-click fallback and a conditional **Resume animations** menu command for cases where focus does not return automatically.
- Added the **Dialogs and Animation** section to built-in Help.

### Release cleanup

- Removed temporary diagnostic timing output and test-only labels.
- Retained the tested behavior from v159.8-test3. Earlier test builds isolated the premature animation restart and established Cancel/reload recovery paths.

### Validation

- JavaScript syntax, ZIP integrity and focused mock-host regression checks passed.
- Runtime testing confirmed prompt dialog opening during playback, continued audio, animation hold while dialogs are open and immediate animation resume on **Cancel**.
- Settings saves that reload the script restored animation automatically.
- Focus/input indicates a return to the panel, not a native dialog-closed event. Returning to an enabled panel while a modeless dialog remains open can resume animation.

## v159.7 — Track/Subtitle resizing and font persistence

### Fixed

- Removed an unrelated, undefined `albumScale` statement from the Track resizing branch, fixing the `albumScale is not defined` crash when using Ctrl + wheel over Track/Subtitle.
- Changed the shared 250 ms save callback to commit all three current font scales. Switching targets quickly no longer cancels an earlier target's pending save.
- Flushed pending font scales before script unload instead of discarding the timeout. Existing Properties/Configure flush paths were retained.
- Corrected Help wording to match the independent Artist and Album controls.

### Validation and follow-up

- Syntax, archive integrity and mock-host checks passed for resizing, hit testing, target switching, saved values, unload flush and size limits.
- Runtime testing confirmed the resizing functionality worked, but found an extended dialog-opening delay during playback. That follow-up was addressed in v159.8.

## Documentation update — November 23, 2026

- Updated `SMP_Album_Visualizer.md` and `README.md` to describe v159.6 consistently.
- Checked all 46 current Property names and source defaults against the v159.6 script.
- Added the independent tooltip-format instructions, examples, display limits and validation status.
- Corrected stale version labels and defaults in the older documents.
- Updated `CHANGELOG.md` through v159.6 while retaining the recorded earlier history.
- Included all three Markdown files in the complete documentation ZIP. This documentation refresh does not change the script version.

## v159.6 — Configurable track tooltip format — November 22, 2026

### Added

- Added `FORMATS | Track tooltip format` to control the complete tooltip independently of the track title, subtitle format and subtitle visibility.
- Set the default expression to display available Artist, Genre, Date and Composer fields:

  ```text
  [Artist: %artist%]$char(10)[Genre: %genre%]$char(10)[Date: %date%]$char(10)[Composer: %composer%]
  ```

- Supported custom tag fields and multiline expressions using standard foobar2000 title formatting.
- Evaluated the expression against the hovered track, which may differ from the playing track.
- Allowed an empty or whitespace-only Property to disable tooltips, retaining that value across reloads.

### Changed

- Compiled the expression at initialization and when the saved format changes.
- Cached the hovered-row result, including an empty result, to avoid evaluation during repeated mouse movement or animation repaints.
- Removed empty lines and standalone missing-value markers from the displayed result; retained color-control removal and Unicode handling.
- Synchronized the new Property after Properties or Configure closes, allowing changes without restarting foobar2000.
- Suppressed tooltips on detected compilation/evaluation exceptions, logged once per format change, and retained the saved expression for correction.
- Retained the working v159.5 panel-drawn tooltip renderer, hover delay, wrapping, panel boundaries and existing mouse controls.
- Updated built-in Help with a Track Tooltip Format section.

### Validation

- JavaScript syntax and mock-host regression checks passed for the new Property and retained tooltip behavior.
- Extended runtime testing of v159.6 is pending before GitHub publication.

## v159.5 — Tooltips drawn inside the panel — November 22, 2026

- Replaced the separate native Windows tooltip window with an overlay drawn after the panel content.
- Drew the opaque tooltip background, border and text in the same paint cycle as the panel, including animation repaints.
- Addressed the intermittent shadow-only tooltip display observed during playback with the native implementation.
- Retained an approximately 450 ms hover delay, plain-text formatting, Unicode support and wrapping up to 600 pixels.
- Kept the tooltip within panel boundaries, shortening exceptionally long text with an ellipsis when it cannot fit vertically.
- Cached the tooltip layout and cleared it on the existing navigation, layout, menu/dialog and unload paths.
- Updated built-in Help and installation instructions.
- Panel-drawn tooltip display was confirmed working during playback, pause and stop.

## v159.4 — Native tooltip activation correction — November 22, 2026

- Revised the activation sequence to enable the native tooltip window and register its tracking flags through a text update before requesting tracking display.
- Added one-time console reporting for tooltip exceptions instead of silently suppressing all failures.
- Improved the mock-host checks to model separate native-window activation and tracking state.
- Paused display worked again, but intermittent shadow-only display remained during playback. The native renderer was subsequently replaced in v159.5.

## v159.3 — Native tracking tooltip attempt — November 22, 2026

- Added an explicit 450 ms hover delay and native tracking display to address tooltips appearing only while playback was paused.
- Canceled pending hover timeouts when leaving a row, scrolling, switching targets or opening menus/dialogs.
- This revision failed to display tooltips in runtime testing. Its activation sequence was corrected in v159.4; its native renderer was superseded by v159.5.

## v159.2 — Initial track tooltips — November 22, 2026

- Added hover tooltips showing the full formatted track title and the enabled subtitle from the track list.
- Removed title-format color controls from tooltip text while preserving Unicode and punctuation.
- Added multiline wrapping and avoided repeated activation while hovering the same unchanged row.
- Cleared tooltip state on leaving, scrolling, resizing, album/layout changes, menus/dialogs and unload.
- Updated built-in Track List Help and packaged the script with Help and installation instructions.
- Runtime testing found that tooltips appeared while paused but not during active playback, prompting the subsequent corrections.

## v158.0 — Color alpha rendering fix

- Fixed translucent text rendering for color Properties by rendering text to an off-screen bitmap and compositing it with the configured alpha. This addresses GDI text drawing paths that do not honor the alpha byte in the supplied color value.
- Routed formatted track-title color runs through the same alpha-aware text renderer.
- Left existing RGB values and default opaque rendering unchanged.

## v156.0 — Stable baseline

- Established `156.0` consistently across the script and documentation.
- Removes the ambiguous `Version 2.0` source-header label; the script header now names release version `156.0` and `window.DefineScript()` declares `156.0`.
- Consolidates Floating Lights behavior: enabled by default, 60 particles by default, brightness `3`, and size `0.4`.
- Uses artwork-derived accent colors and warm-neutral sparks.
- Gives each particle independent horizontal drift with gradual random direction changes and occasional stronger sideways movement.
- Applies an RGB brightness floor of 178 to sampled artwork colors only when their strongest channel is below 178, scaling channels proportionally to preserve hue. The adjustment is not repeated on every animation tick.
- Retains the 40 ms EQ/frequency-bars timer default.
- Retains the optional slow dark-overlay animation and cached blurred-background handling.
- Includes the corrected Properties naming and cleanup for renamed/placeholder properties.
- Runtime testing completed, as confirmed by the project owner.

## v155.0

- Added and refined Floating Lights over the blurred wallpaper layer.
- Added Properties for enable/disable, particle count, brightness, and size.
- Added artwork-derived particle colors and improved particle motion.
- Improved Properties/Configure animation handling and background redraw behavior.

## v154.0

- Background dark-overlay animation cycle changed to 24 seconds.

## v153.0

- Background dark-overlay animation range changed to ±40 alpha.
- Animation cycle set to 16 seconds.

## v152.0

- Background dark-overlay animation range changed to ±24 alpha.
- Animation cycle set to 16 seconds.

## v151.0

- Added `BACKGROUND | Animate dark overlay`.
- Overlay animation reuses the cached blurred background bitmap.

## v150.0

- Added Album Artist + Album lookup preference.
- Falls back to Artist + Album when Album Artist is missing.
- Final fallback uses Album only.
- Verifies that the playing handle is represented in the resulting album list.

## v148.0

- Retained cached rounded artwork.
- Added no-cover image caching by path.
- Included effective background blur radius in the background cache key.
- Reviewed GDI bitmap creation and cache lifetimes.

## v146.0

- Replaced per-paint track-count badge font creation with cached font creation.
- Improved GDI font resource lifetime.

For revisions without a detailed entry here, consult the repository history. No undocumented release details have been inferred.


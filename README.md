# SMP Album Visualizer for foobar2000

**Current script version: v159.11**  
**Documentation updated: December 28, 2026**  
**Target: foobar2000 1.6.x (32-bit) / Spider Monkey Panel 1.6.1**

An album-focused Spider Monkey Panel script combining album artwork, a track list, artist/album information, playback indicators, configurable metadata tooltips and optional visual effects.

See [SMP_Album_Visualizer.md](SMP_Album_Visualizer.md) for the complete configuration reference, source defaults and implementation details.

<img width="1020" height="558" alt="image" src="https://github.com/user-attachments/assets/ea2090d1-f2b6-4d1f-bcb2-765e830b961c" />

## What's new in v159.11

- Updated **Help / Documentation** to the same self-contained, searchable HTML dialog used in SMP_PlayControl v2.0.59.
- Linked table of contents, case-insensitive section search, selectable text, resizable window and an automatic plain-text fallback if the HTML dialog cannot open.
- Reused the existing animation hold and tooltip suspension while Help is modal; music continues playing and the panel's own animations resume on return according to playback state. A pre-existing Properties/Configure hold is not released by Help.
- Preserved all current help topics, panel settings, playback and track controls. No additional HTML file or component is required.

## What's new in v159.10

- Added focused-panel keyboard scrolling: Up/Down, Page Up/Down and Home/End. Keyboard scrolling changes only the displayed rows.
- Updated built-in Help, controls and technical documentation; no new Properties.

## What's new in v159.9

- **Reuse metadata title-format results between repaints.** Recognized metadata expressions for album headings, track titles, subtitles and track numbers use cached results during repeated animation and mouse repaints. This includes the default colored track-title expression and its loved-track hearts.
- **Compile formats only when they change.** Resizing compares the album-title and track-title format strings with the previously compiled strings and reuses unchanged compiled objects.
- **Refresh text when its data changes.** Album/track updates, stop, pause/resume and metadata notifications clear cached results. Metadata notifications also refresh displayed non-playing album tracks.
- **Keep dynamic formats live.** Expressions with unrecognized fields or functions bypass the new result cache. Playback-dependent expressions, unknown custom tags and functions such as `$rand()` or `$get()`/`$put()` retain their existing evaluation behavior. Radio streams and other non-file sources also bypass the cache.
- **Bound cache memory and preserve fallbacks.** Each cached expression retains at most 512 file/subsong results. Empty values retain the caller's fallback, and failed evaluations are retried.
- **No new settings.** Existing saved Properties, tooltip behavior, font controls, artwork, navigation and animation controls are retained. Built-in Help and the packaged technical reference describe the optimization.

The benefit is fewer repeated title-format evaluations during repaints; no foobar2000 CPU-performance benchmark has been measured. See [Verification status](#verification-status) for the scope of completed checks.

## Retained improvements from v159.8

- **Responsive dialogs during playback.** Opening **Panel properties...** or **Configure...** holds this panel's animations while music continues playing. Animations resume when focus returns; saving settings may reload the script and restore animation directly.
- **Track/Subtitle font resizing fixed.** Ctrl + wheel over the track list no longer crashes with `albumScale is not defined`.
- **Reliable font-size saving.** Rapid changes across Artist, Album and Track/Subtitle retain all pending scales. Changes are saved after a short delay and flushed before dialog requests or script unload.
- **Recovery after Cancel.** Focus return restores animations automatically. A click on empty panel space or the conditional **Resume animations** menu command provides a fallback.
- **Release cleanup.** Temporary timing logs and diagnostic menu labels have been removed, and built-in Help has been updated.

Artist and Album have independent font controls. Track and Subtitle resize together. These fixes retain the tooltip-format feature introduced in v159.6.

## Tooltip formatting introduced in v159.6

**`FORMATS | Track tooltip format`** lets the tooltip show additional tags independently of the track title and subtitle.

- Evaluate the hovered track, even when a different track is playing.
- Use standard foobar2000 title-format expressions and custom tags.
- Add line breaks with `$char(10)` and optional fields with square brackets.
- Apply edits after closing Panel properties, without restarting foobar2000.
- Leave the Property blank to disable tooltips; the blank value survives reloads.
- Cache hovered-row results so animation repaints do not repeat the expression evaluation.

The working panel-drawn tooltip renderer from v159.5 is retained. The tooltip's text and background share the panel's paint cycle.

## Features

- Album artwork with configurable border and corner radius, plus no-cover fallback handling.
- Artwork-derived blurred background with tint and dark-overlay controls.
- Optional slow dark-overlay animation and artwork-colored Floating Lights.
- Artist/album header, track numbers, optional subtitles and a track-count badge.
- Current-track and hover highlighting.
- Eight-band simulated RTA-style animation.
- Configurable album-title, track-title, subtitle and tooltip formats.
- Track-list scrolling, current-track centering and double-click playback.
- Ctrl + wheel font sizing and context-sensitive menus.
- Built-in Help / Documentation and reusable artwork/font/background caches.
- Bounded result caching for recognized metadata title-format expressions, with refreshes on track and metadata changes.

The frequency display is simulated; it is not a true FFT/audio-spectrum analyzer. The panel has no seekbar or elapsed-time display.

## Requirements

- **foobar2000 1.6.x, 32-bit**.
- **Spider Monkey Panel 1.6.1**.
- Windows supported by that installation.

The JavaScript is self-contained. Compatibility with other foobar2000/SMP versions is not established by this release.

## Installation or upgrade

1. Back up your current script and customized panel settings.
2. Extract the v159.11 source update ZIP containing `SMP_Album_Visualizer.js`.
3. Add a Spider Monkey Panel to the foobar2000 layout if needed.
4. Open **Configure...** by right-clicking outside the track list.
5. Replace the entire editor contents with the v159.11 script and apply/save. If the panel loads a script file, select the extracted JS file through that existing configuration instead.
6. Start playback to populate the album view.

Existing saved Properties remain; v159.11 adds no new Properties. When upgrading from a version without the tooltip Property, that Property receives its default only when first created. A repository using `SMP_Album_Visualizer.js` as its canonical source filename can retain that name while using the v159.11 contents and declared version. Check the script header or declared version when upgrading; a matching filename alone does not establish the version.

The complete v159.11 ZIP includes the canonical JavaScript, README, technical reference, changelog, standalone HELP.txt, source provenance, authorship, license, third-party notices and keyboard regression test. Apply these files over the existing repository or replace the currently loaded script. Existing screenshot links are preserved. Help is built into the script; HELP.txt is an optional offline reference. Node.js is needed only to run development checks; it is not required by the panel.

## Configure the tooltip

1. Right-click outside the track list and choose **Panel properties...**.
2. Find **FORMATS | Track tooltip format**.
3. Enter a title-format expression and close Properties with **OK**.
4. Hover a track row for approximately half a second.

The default expression shows available Artist, Genre, Date and Composer values:

```text
[Artist: %artist%]$char(10)[Genre: %genre%]$char(10)[Date: %date%]$char(10)[Composer: %composer%]
```

A custom-tag example:

```text
[Genre: %genre%]$char(10)[Style: %style%]$char(10)[Composer: %composer%]
```

The tooltip does not automatically append the track-list subtitle. Its format controls the whole result, independently of subtitle visibility. Optional sections hide absent fields according to foobar2000's rules; empty lines and standalone missing-value markers are removed. Evaluated color controls are stripped, leaving plain text.

Clear the Property to disable tooltips. Empty evaluated results also show no tooltip. Detected compilation/evaluation exceptions are reported once per format change in the console without overwriting the saved expression.

The box wraps at up to 600 pixels and stays inside the panel. Very long text is shortened with an ellipsis if it cannot fit vertically. Move the pointer again after scrolling, resizing or other hover-resetting changes. The technical reference explains the remaining display limits and update behavior.

## Controls

| Action | Behavior |
|---|---|
| Hover a track | Highlight the row and show its configured tooltip after a brief delay. |
| Double-click a track | Play it. |
| Left-click artwork | Center the playing track, subject to the centering setting. |
| Mouse wheel | Scroll the album track list. |
| Up / Down | Scroll up / down one track row. |
| Page Up / Page Down | Scroll one screen with one overlapping row (minimum one row). |
| Home / End | Show the beginning / last page of the track list. |
| Ctrl + wheel over Artist | Adjust the Artist font scale independently. |
| Ctrl + wheel over Album | Adjust the Album font scale independently. |
| Ctrl + wheel over Track/Subtitle | Adjust Track and Subtitle sizing together. |
| Right-click a track | Open its foobar2000 context menu. |
| Right-click elsewhere | Open Help / Resources and panel commands. |
| Return focus after a panel dialog | Resume held animations; if needed, left-click empty panel space. |
| Resume animations (shown only while held) | Restore animation when focus does not return automatically. |

### Keyboard navigation

Click empty panel space to give the panel keyboard focus. Up/Down scroll one row, independently of `NAVIGATION | Mouse wheel rows`. Page Up/Down use `max(1, visibleRows - 1)`, retaining one overlapping row when more than one row fits. Home/End show the first/last page. Holding a key uses normal keyboard repeat. Offsets are clamped to `0..max(0, trackCount - visibleRows)` using the current layout, including after font sizing or a resize.

Keyboard navigation scrolls only; it does not select tracks, change playlist focus, or start playback. Ctrl/Alt/Shift combinations and keys received during popup menus, tooltip suspension or a panel dialog hold are ignored. Empty albums and zero-sized panels do nothing. foobar2000 shortcuts may take priority before input reaches the panel; check shortcut assignments if a key does not work. Existing `grab_focus: true` is retained.

An actual scroll cancels the tooltip and pending tooltip timer, clears row hit-test geometry and hover highlighting, restores the arrow cursor, and repaints. Move the pointer again to establish a new hover. Input at a list boundary does not request another repaint. Automatic current-track centering on track changes remains in effect. No new Property or runtime dependency is required.



Font adjustments use 0.1 scale steps within the existing 0.5–2.0 range, subject to panel-dependent font-size limits. Subtitle text uses half the Track scale. Artist and Album retain separate saved values.

## Dialogs and animation

Use **Panel properties...** or **Configure...** from this panel's context menu. Pending font adjustments are saved before the dialog request. The animation hold covers frequency bars, current-track blinking, the dark overlay and Floating Lights; tooltip activity is also suspended. It affects this panel, not audio playback or other panels.

The script does not treat the native dialog request returning as proof that the window closed. It retains the hold until focus returns after an observed focus loss, or the user clicks the panel. **Cancel** normally restores animation immediately through focus return. **OK/Apply** may reload the script and restore it through initialization.

If animation remains stopped after closing a dialog, left-click empty panel space or choose **Resume animations** from the panel context menu. The command appears only while animations are held. Use empty space to avoid triggering the artwork's existing centering action. Paused or stopped audio remains paused or stopped.

Focus/input is a return-to-panel signal, not a native dialog-closed notification. If a modeless dialog permits returning to the panel while still open, that return can resume animation.

## Configuration

Settings are grouped by prefixes in the normal SMP Properties dialog:

| Category | Controls |
|---|---|
| `ANIMATION` | Frequency-bar updates and Floating Lights. |
| `ARTWORK` | Artwork area, border, corners and no-cover fallback. |
| `BACKGROUND` | Blur, tint, dark overlay and overlay animation. |
| `COLORS` | Text, track-number, current-track and hover colors. |
| `FONTS` | Header and track font choices. |
| `FORMATS` | Album title, track title, subtitle and track tooltip expressions. |
| `LAYOUT` | Margins, header spacing and track geometry. |
| `NAVIGATION` | Current-track centering and wheel row count. |
| `TEXT` | Artist, album and track scales plus header spacing. |
| `TRACK` | Subtitle and track-count-badge visibility. |

Important source defaults:

| Property | Default |
|---|---|
| `ANIMATION \| EQ / frequency bars timer interval (ms)` | `40` |
| `ANIMATION \| EQ / frequency bars enable` | `true` |
| `ANIMATION \| Floating lights enable` | `true` |
| `ANIMATION \| Floating lights number (4-100)` | `60` |
| `ANIMATION \| Floating lights brightness (0.25-5.0)` | `3` |
| `ANIMATION \| Floating lights size (0.25-2.5)` | `0.4` |
| `BACKGROUND \| Animate dark overlay` | `true` |

Saved values take precedence over defaults. Color Properties use `R,G,B,A`, with alpha 0 transparent and 255 opaque. Full defaults and formatting details are in [SMP_Album_Visualizer.md](SMP_Album_Visualizer.md).

## Runtime title-format caching

Caching is automatic and requires no additional Property. The panel still draws the current content on each repaint, while recognized metadata results are reused until invalidated.

The conservative cache recognizes these fields: `%album artist%`, `%artist%`, `%album%`, `%date%`, `%title%`, `%tracknumber%`, `%discnumber%`, `%subtitle%`, `%genre%`, `%style%`, `%composer%`, `%lfm_loved%` and `%smp_loved%`. It also recognizes a limited set of pure formatting functions, including the conditionals and color functions used by the default track-title expression.

Expressions outside that recognized set remain valid and continue through the existing live evaluation path. They do not need to be rewritten to use the panel. The new cache does not change how hovered-row tooltips are evaluated or cached.

Results are keyed by file path and subsong, so cue-sheet subsongs remain distinct. Entries are cleared on album/track updates, stop, pause/resume and metadata notifications. Once an expression reaches its 512-entry limit, its entries are cleared before storing another result. Failed evaluations are not cached. A script reload discards all cached results.

## Album discovery and visual effects

The Media Library is preferred for album membership; the active playlist is used when the library is unavailable or empty. Album matching tries Album Artist + Album, then Artist + Album, then Album-only, and retains the playing handle when needed.

The blurred background comes from artwork. Overlay animation varies drawing alpha while leaving the saved overlay value unchanged. Floating Lights are drawn over the wallpaper and behind artwork/text. These animations are gated by playback state and held during panel Properties/Configure requests as described above.

## Help and troubleshooting

Right-click outside the track list and choose **Help / Documentation**. Use the table of contents to jump to a topic, or search for text to filter matching sections. Clear search restores all topics. The 900 x 700 initial dialog is resizable, and text can be selected and copied. Help uses the installed Internet Explorer engine through SMP 1.6.1's `utils.ShowHtmlDialog()`; if the call fails, the plain-text guide is displayed. No external viewer or browser window is needed. The menu also offers documentation links, Reload, Open component folder, Panel properties... and Configure....

If no tooltip appears, check that its Property is nonblank and the hovered track produces a nonempty result. Try the default expression, allow the brief hover delay, and ensure the panel has enough room for a tooltip. Check the foobar2000 console for reported tooltip exceptions.

## Verification status

### v159.11 HTML Help validation

Check the Help menu while playing, paused and stopped. Verify contents navigation, search/clear, selectable Title Formatting examples, resizing/closing, continued audio, suspension of tooltips while open, and animation recovery after closing. Recheck Properties/Configure, track hover, keyboard/wheel scrolling and double-click playback. No Windows runtime result is claimed for this revision.


### v159.10 keyboard validation

Run `node --check SMP_Album_Visualizer.js` and `node tests/verify_keyboard.cjs` from the extracted folder. The mock-host tests exercise the source callbacks, all six keys, repeated input, boundary clamping, short/empty albums, a one-row layout, layout changes, zero-sized panels, modifiers, menu/dialog holds, tooltip timer cleanup, hover/cursor cleanup and unchanged mouse-wheel/Ctrl+wheel dispatch. They also reject playback or playlist calls from keyboard handling.

Windows runtime verification of v159.10 remains pending. In foobar2000 1.6.x / SMP 1.6.1, click empty panel space and check all six keys, held Up/Down, both boundaries, short and long albums, and resizing/Track font changes. Confirm that playback and playlist selection stay unchanged, that stale tooltips disappear, and that pointer movement restores hover. Check keys while another panel or Properties/Configure has focus, shortcut conflicts, menu/dialog recovery, wheel/font sizing, artwork centering, double-click playback, metadata caching and animations. Earlier runtime results elsewhere apply to the versions explicitly named.

### v159.9 automated checks

JavaScript syntax, release ZIP integrity and mocked callback/API regression checks passed. The checks cover repeated repaint requests, metadata edits, cue subsongs, changing fallback strings, dynamic/unknown expressions, changing stream metadata, transient evaluation failures, bounded cache size, unchanged/changed format compilation and metadata notifications for non-playing album rows.

In the repeated-request check, 1,001 requests for the same cached title required one underlying title-format evaluation. This verifies reuse in the test harness; it is not a measured Windows CPU-performance result.

Actual v159.9 rendering and performance have not been verified inside foobar2000 1.6.x / Spider Monkey Panel 1.6.1. Before treating the update as fully runtime-tested, check:

1. Headings, track numbers, colored titles, loved-track hearts and subtitles while animations run.
2. Scrolling, tooltip display, current-track centering and double-click playback.
3. Track/album changes, pause/resume, stop and retained stopped content.
4. Metadata edits to both the current track and a displayed non-playing album track.
5. Resizing, maximize/restore, Ctrl + wheel font controls and Properties/Configure hold/resume behavior.
6. Cue subsongs, custom dynamic formats and changing radio-stream metadata, if used.

### Earlier v159.8 verification retained

JavaScript syntax, ZIP integrity and mock-host regression checks passed for v159.8. Checks covered Track/Subtitle resizing, independent header controls, rapid font-target changes and persistence, size limits, queued dialog requests, saving before opening, holding animations after the native request returns, focus-based resume, the click fallback, paused playback and cancellation of queued requests on unload.

Runtime testing on foobar2000 1.6.x with Spider Monkey Panel 1.6.1 confirmed that the tested dialog handling removes the reported opening delay during playback: audio continues, animations pause while dialogs are open and resume immediately on **Cancel**. Saving settings that reload the script also restores animation. The v159.8 release retained this tested behavior and removed diagnostic logging; v159.9 retains the same dialog implementation.

These focused checks do not establish compatibility with other foobar2000/SMP versions or replace a full Windows regression pass. Panel-drawn tooltip display was confirmed in earlier testing.

## Documentation and maintenance

- [README.md](README.md): overview, installation, common controls, runtime title-format caching and dialog behavior.
- [SMP_Album_Visualizer.md](SMP_Album_Visualizer.md): complete property reference, tooltip formatting, technical behavior, limits and regression checklist.
- [CHANGELOG.md](CHANGELOG.md): revision history.
- Repository `AUTHORS.md` and `THIRD_PARTY_NOTICES.md`: authorship, development provenance and third-party notices.

This README describes **v159.11** and accompanies the matching canonical source, technical reference and full changelog. Keep declared script versions, documentation and archive contents synchronized. See `SOURCE_PROVENANCE.md` for the exact GitHub source snapshots used to prepare this package.

## Provenance and license

SMP Album Visualizer is an independent community script developed with assistance from OpenAI's ChatGPT during design, debugging, refactoring, documentation and test analysis.

The project is licensed under the **MIT License**; see the repository's `LICENSE` file. Preserve the repository's `LICENSE`, `AUTHORS.md` and `THIRD_PARTY_NOTICES.md` files when preparing a release.

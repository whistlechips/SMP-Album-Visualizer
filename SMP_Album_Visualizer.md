# SMP Album Visualizer — Technical Reference

**Current script version:** v159.11  
**Canonical source:** `SMP_Album_Visualizer.js` (v159.11)  
**Target:** foobar2000 1.6.x (32-bit) / Spider Monkey Panel 1.6.1  
**Documentation updated:** December 28, 2026

This reference describes the v159.11 implementation. The JavaScript source remains authoritative. The companion [README.md](README.md) provides installation and a shorter overview.

## Overview

SMP Album Visualizer displays the current album using album artwork, a blurred artwork-derived background, an artist/album header, an album track list, current-track and hover indicators, optional subtitles, a track-count badge, eight simulated frequency bands, and optional background animations.

Version 159.11 renders built-in Help as a searchable HTML dialog, with the same renderer as SMP_PlayControl v2.0.59, a native text fallback, and a temporary hold of this panel's animations/tooltips while the guide is modal.

Version 159.10 adds six-key track-list scrolling without changing track selection or playback.

Version 159.9 caches recognized metadata title-format results between repaints and compares format strings before recompiling them. Track changes and metadata notifications invalidate cached results. Dynamic or unrecognized expressions and streams continue to evaluate live. No additional settings are required.

Version 159.8 fixes Track/Subtitle Ctrl + wheel resizing and preserves pending font-scale changes when switching text areas quickly. It also holds animations through asynchronous dialog requests and restores them when the panel regains focus. The independent tooltip-format expression introduced in v159.6 is retained. Tooltips use the panel-drawn renderer introduced in v159.5, keeping their background and text in the same paint cycle as the animations. There is no seekbar or elapsed-time display.

## Requirements and installation

- foobar2000 1.6.x, 32-bit.
- Spider Monkey Panel 1.6.1.
- Windows supported by that foobar2000/SMP installation.

The script is self-contained. It does not require an external Markdown viewer for its built-in Help. Configured fonts are used when available; font creation includes fallback choices.

1. Back up the current script and any customized panel settings.
2. Extract the script release ZIP.
3. Open the panel's **Configure...** command by right-clicking outside the track list.
4. Replace the entire existing script with `SMP_Album_Visualizer.js` (v159.11), then apply/save. For a panel configured to load a file, select the extracted file through that existing configuration.
5. Start playback to populate the album display.

A repository may retain the canonical filename `SMP_Album_Visualizer.js`. If the versioned source is renamed for that purpose, its contents and declared version must be v159.11. The complete v159.11 ZIP includes the JavaScript, README, technical reference, changelog, standalone HELP.txt, source provenance, authorship, license, third-party notices and keyboard regression test. Existing screenshot links are preserved. Help is built into the script; HELP.txt is an optional offline reference.

## Interaction

| Action | Result |
|---|---|
| Left-click artwork | Center the playing track in the panel's track list, subject to the current-track centering setting. |
| Hover a track row | Highlight the row and, after approximately 450 ms, show its configured tooltip if the result is nonempty. |
| Double-click a track | Play that track. |
| Right-click a track | Open the normal foobar2000 context menu for that track. |
| Right-click elsewhere | Open Help / Resources and panel commands. |
| Mouse wheel | Scroll by the configured mouse-wheel row count. |
| Up / Down | Scroll up / down one track row. |
| Page Up / Page Down | Scroll one screen with one overlapping row (minimum one row). |
| Home / End | Show the beginning / last page of the track list. |
| Ctrl + mouse wheel over Artist | Adjust the Artist font scale independently by 0.1. |
| Ctrl + mouse wheel over Album | Adjust the Album font scale independently by 0.1. |
| Ctrl + mouse wheel over Track/Subtitle | Adjust Track and Subtitle together through the Track scale by 0.1. |
| Return focus after a panel dialog | Resume held animation after an observed focus loss. |
| Left-click empty panel space after a dialog | Resume held animation if focus did not return automatically. |
| Resume animations (conditional panel command) | Restore animation manually while the dialog hold is active. |

Font-size ceilings can limit the effective scale. Font-scale writes use a 250 ms debounce, avoiding a Property write on every wheel event. A save commits all three current scale values, so switching targets during that interval does not discard an earlier target's pending change. Pending changes are flushed before Properties/Configure requests and script unload.

### Keyboard navigation

Click empty panel space to give the panel keyboard focus. Up/Down scroll one row, independently of `NAVIGATION | Mouse wheel rows`. Page Up/Down use `max(1, visibleRows - 1)`, retaining one overlapping row when more than one row fits. Home/End show the first/last page. Holding a key uses normal keyboard repeat. Offsets are clamped to `0..max(0, trackCount - visibleRows)` using the current layout, including after font sizing or a resize.

Keyboard navigation scrolls only; it does not select tracks, change playlist focus, or start playback. Ctrl/Alt/Shift combinations and keys received during popup menus, tooltip suspension or a panel dialog hold are ignored. Empty albums and zero-sized panels do nothing. foobar2000 shortcuts may take priority before input reaches the panel; check shortcut assignments if a key does not work. Existing `grab_focus: true` is retained.

An actual scroll cancels the tooltip and pending tooltip timer, clears row hit-test geometry and hover highlighting, restores the arrow cursor, and repaints. Move the pointer again to establish a new hover. Input at a list boundary does not request another repaint. Automatic current-track centering on track changes remains in effect. No new Property or runtime dependency is required.

### Font sizing and limits

Artist and Album have independent saved scales. Track and Subtitle share the Track scale; the Subtitle scale is derived internally as half that value. There is no separate Subtitle scale Property.

Ctrl + wheel uses 0.1 scale steps with a nominal 0.5–2.0 range. Panel-dependent drawing limits can reduce the effective maximum: Artist is capped at 52 pixels, Album at 36 pixels and Track at 30 pixels. The shared Track/Subtitle control stops at the Track ceiling. At a limit, an unchanged adjustment does not rebuild fonts, schedule a save or request a repaint. Ordinary wheel scrolling remains separate.

The v159.7 correction removed an unrelated, undefined `albumScale` reference from the Track adjustment branch. v159.8 retains that correction.

## Properties and source defaults

Names below include their exact category prefixes. Defaults apply when the relevant Property is first created; existing saved values remain in use. Numeric and font-scale Properties can be stored as strings while the script uses numeric values internally.

### ANIMATION

| Property | Default |
|---|---|
| `ANIMATION \| EQ / frequency bars timer interval (ms)` | `40` |
| `ANIMATION \| EQ / frequency bars enable` | `true` |
| `ANIMATION \| Floating lights enable` | `true` |
| `ANIMATION \| Floating lights size (0.25-2.5)` | `0.4` |
| `ANIMATION \| Floating lights brightness (0.25-5.0)` | `3` |
| `ANIMATION \| Floating lights number (4-100)` | `60` |

### ARTWORK

| Property | Default |
|---|---|
| `ARTWORK \| Artwork area width ratio` | `0.46` |
| `ARTWORK \| Artwork border` | `255,255,255,25` |
| `ARTWORK \| Artwork corner radius ratio` | `0.04` |
| `ARTWORK \| Artwork top ratio` | `0.12` |
| `ARTWORK \| No cover image path` | Empty string |
| `ARTWORK \| No cover text` | `NO COVER` |

### BACKGROUND

| Property | Default |
|---|---|
| `BACKGROUND \| Background - purple tint` | `36,31,54,42` |
| `BACKGROUND \| Background blur radius` | `48` |
| `BACKGROUND \| Background dark overlay` | `0,0,0,125` |
| `BACKGROUND \| Animate dark overlay` | `true` |

### COLORS

| Property | Default |
|---|---|
| `COLORS \| Album text` | `211,209,216,255` |
| `COLORS \| Artist text` | `248,248,249,255` |
| `COLORS \| Font text` | `215,214,220,255` |
| `COLORS \| Muted text` | `130,128,137,255` |
| `COLORS \| Subtitle text` | `185,182,191,255` |
| `COLORS \| Track text` | `215,214,220,255` |
| `COLORS \| Track number text` | Inherits `COLORS \| Track text` when first created. |
| `COLORS \| Current track background color` | `255,255,255,70` |
| `COLORS \| Hover background color` | `255,255,255,70` |

### FONTS

| Property | Default |
|---|---|
| `FONTS \| Artist font` | `Roboto Condensed Bold` |
| `FONTS \| Artist font style` | `1` |
| `FONTS \| Track Font` | `Roboto Condensed Light` |

### FORMATS

| Property | Default |
|---|---|
| `FORMATS \| Album title format` | `%album%` |
| `FORMATS \| Track tooltip format` | Artist, Genre, Date and Composer expression; see below. |
| `FORMATS \| Track title format` | Built-in title / Various Artists / loved-track expression; see below. |
| `FORMATS \| Subtitle title format` | `%subtitle%` |

### LAYOUT

| Property | Default |
|---|---|
| `LAYOUT \| Header height ratio` | `0.105` |
| `LAYOUT \| Header left margin` | `0.115` |
| `LAYOUT \| Outer margin` | `0.04` |
| `LAYOUT \| Track gap ratio` | `0.014` |
| `LAYOUT \| Track list left margin` | `0.05` |
| `LAYOUT \| Track number width ratio` | `0.04` |

### NAVIGATION

| Property | Default |
|---|---|
| `NAVIGATION \| Center current track automatically` | `true` |
| `NAVIGATION \| Mouse wheel rows` | `3` |

### TEXT

| Property | Default |
|---|---|
| `TEXT \| Artist / Album title gap` | `24` |
| `TEXT \| Artist font scale` | `1.14` |
| `TEXT \| Album font scale` | Inherits `TEXT \| Artist font scale` when first created. |
| `TEXT \| Track font scale` | `0.90` |

### TRACK

| Property | Default |
|---|---|
| `TRACK \| Show subtitle/tag line` | `true` |
| `TRACK \| Show track count badge` | `true` |

The source default for `BACKGROUND | Animate dark overlay` is **true**. Existing installations keep their saved value. The default frequency update interval is **40 ms**; the implementation clamps its actual interval to at least **30 ms** and throttles the animation's repaint requests separately.

`TEXT | Album font scale` and `TEXT | Artist font scale` are separate saved Properties and are adjusted independently by Ctrl + wheel. Track and Subtitle share the Track control. See [Font sizing and limits](#font-sizing-and-limits) for scale steps, persistence and drawing limits.

## Title formatting

The format Properties use foobar2000 title-format expressions. Album title, track title, subtitle and tooltip formats have distinct roles.

### Runtime title-format optimization (v159.9)

Recognized metadata expressions for headings, titles, subtitles and track numbers reuse evaluated strings between repaints. This reduces repeated title-format evaluations during animations and mouse activity. Resize callbacks compare the configured album and track expressions with their previously compiled values and reuse unchanged compiled objects.

The cache recognizes these fields: `album artist`, `artist`, `album`, `date`, `title`, `tracknumber`, `discnumber`, `subtitle`, `genre`, `style`, `composer`, `lfm_loved`, and `smp_loved`. Recognized pure functions are `$if`, `$if2`, `$if3`, `$ifequal`, `$ifgreater`, `$iflonger`, `$stricmp`, `$strcmp`, `$rgb`, `$char`, `$upper`, `$lower`, `$caps`, `$caps2`, `$trim`, `$replace`, `$num`, and `$len`.

Other fields or functions bypass result caching, preserving their existing evaluation on each paint. This includes playback-dependent fields, unknown custom tags, `$rand`, and `$get`/`$put`. Radio streams and other non-file sources also bypass the result cache. Tooltip evaluation retains its existing behavior.

Cached values are cleared on album updates (including track changes and stop), pause/resume, and metadata notifications. Notifications for non-playing tracks invalidate cached text too. Each expression retains at most 512 file/subsong results; reaching the limit clears that expression's entries. Empty results preserve the caller's fallback, and failed evaluations are retried. The existing drawing, artwork, navigation and animation behavior is retained. No new Property is required.

### Track title format

The default track-title expression shows the title and, for Various Artists albums, an artist suffix. It also appends a heart when supported `lfm_loved` or `smp_loved` fields indicate a loved track. The source default is:

```text
$if($stricmp(%album artist%,Various Artists),%title%$rgb(130,128,137) • %artist%$rgb()$ifequal([%lfm_loved%],1,  ♥,$ifequal([%smp_loved%],1,  ♥,)),%title%$ifequal([%lfm_loved%],1,  ♥,$ifequal([%smp_loved%],1,  ♥,)))
```

The track-title renderer interprets evaluated `$rgb()` color sequences. Text color Properties use the RGBA form described below.

### Subtitle title format

`FORMATS | Subtitle title format` defaults to `%subtitle%`. It can use another field or expression, such as `%genre%`, `%date%`, `%style%`, or `$if(%genre%,%genre%,%style%)`. `TRACK | Show subtitle/tag line` controls whether this secondary line appears in the track list.

### Track tooltip format

**`FORMATS | Track tooltip format` controls the entire tooltip independently of the track title, subtitle expression, and subtitle visibility.** It is evaluated against the hovered track, which may differ from the currently playing track.

Default expression, entered as one line:

```text
[Artist: %artist%]$char(10)[Genre: %genre%]$char(10)[Date: %date%]$char(10)[Composer: %composer%]
```

Example using an additional custom tag:

```text
[Genre: %genre%]$char(10)[Style: %style%]$char(10)[Composer: %composer%]
```

| Syntax or setting | Behavior |
|---|---|
| `$char(10)` | Insert a line break. |
| `[Genre: %genre%]` | Make the labeled field optional according to foobar2000's title-format rules. |
| `%style%` | Read the corresponding tag/field; use the names present in your own files. |
| Empty or whitespace-only tooltip Property | Disable tooltips; an explicitly blank value survives reloads. |
| Empty evaluated result | Show no tooltip. |
| Empty lines or standalone `?` / `[?]` lines | Remove them from the displayed result. |
| Evaluated color controls | Remove them; tooltip text uses its own fixed colors. |

Use optional sections around fields that may be absent. The script does not remove arbitrary question marks embedded in otherwise meaningful text. Standard foobar2000 field fallback behavior still applies.

#### Applying an edit

1. Right-click outside the track list and choose **Panel properties...**.
2. Edit **FORMATS | Track tooltip format**.
3. Close Properties with **OK**.
4. Move onto a track row and pause briefly.

The expression is read and compiled during script initialization or when the panel resumes after the dialog. A settings save may reload the script. If the same script remains running, focus return, a panel click or the fallback Resume animations command synchronizes the saved font scales, Floating Lights numeric settings and tooltip format before animation resumes. Restarting foobar2000 is unnecessary. The native dialog request returning does not itself trigger synchronization. Other Properties retain their existing update behavior; this does not promise live synchronization for every setting.

#### Tooltip rendering and limits

- The tooltip is drawn inside the panel after its normal content, including during animation repaints.
- Its appearance is pale opaque background, dark text, a border, and Segoe UI at the script's 12-pixel font setting, with normal font fallback.
- It wraps at up to 600 pixels and stays within panel boundaries.
- Exceptionally long text is shortened with an ellipsis when the available panel height cannot contain it. Panels too small to fit a tooltip line and padding cannot display the box.
- Leaving the list, scrolling, resizing, album/layout changes, menus/dialogs, double-click playback, and unloading clear the tooltip. After such a change, move the pointer again to establish a new hover.
- Metadata notifications invalidate the cached hover text, including for non-playing tracks.

The expression is compiled at initialization and when its saved text changes. Results, including empty results, are cached for the hovered row rather than evaluated during every mouse movement or animation repaint. This is a metadata tooltip, not a continuously updating playback-time display.

Detected compilation or evaluation exceptions suppress the tooltip and produce one console message per format change. The saved expression is retained for correction. Expressions that foobar2000 accepts as literal text remain literal text; the script does not provide a separate title-format syntax validator.

## Album discovery and navigation

The Media Library is the preferred source for album membership; the active playlist is used when the library is unavailable or empty. Matching attempts Album Artist + Album, then Artist + Album, then an Album-only fallback. When necessary, the currently playing handle is retained in the album list and the result is sorted.

The current-track centering Property controls automatic centering behavior. Mouse-wheel scrolling uses `NAVIGATION | Mouse wheel rows` and remains separate from Ctrl + wheel font sizing.

## Artwork, background and color handling

Embedded artwork is preferred by the implemented lookup path. A configured no-cover image and generated no-cover artwork/text provide fallbacks. Artwork is retained while a replacement loads to reduce blank frames. The script caches rounded artwork, fallback images, blurred backgrounds and fonts where appropriate.

The background comes from album artwork, with blur, purple tint and dark-overlay settings. `BACKGROUND | Animate dark overlay` adds slow variation to the overlay alpha during active playback. The implementation uses a 30-second cycle, a 40-alpha modulation range and a 200 ms update interval. This changes only drawing state, leaving the saved overlay value unchanged and reusing the blurred-background cache.

Color Properties use comma-separated `R,G,B,A` byte values, each from 0 to 255. Alpha 0 is transparent and alpha 255 is opaque. The shared text renderer composites translucent text off-screen at the selected opacity, including formatted track-title runs; opaque text retains its direct drawing path. Tooltip colors are fixed by its renderer rather than drawn from track-text color Properties.

## Floating Lights

Floating Lights appear over the blurred wallpaper and behind artwork and text. Source defaults are enabled, 60 particles, brightness 3 and size 0.4. They animate during active playback and stop when playback is paused/stopped or the Properties/Configure animation hold is active, resuming as described below.

Particle accents are derived from artwork. Selected accents whose strongest RGB channel is below 178 are proportionally brightened to that floor; brighter selections remain unchanged. The adjustment occurs when choosing the accent. Warm-neutral sparks, randomized horizontal drift and occasional stronger sideways changes provide variation.

## Frequency and current-track animation

The eight frequency bands are a **simulated RTA-style effect**, not FFT or PCM analysis. Motion is slower in the bass and faster toward the treble. Frequency state advances through the animation timer, not through painting. Playback state gates the effect; pause/stop freezes the bars. The timer and limited/throttled repaint requests are separate concerns.

The current-track indicator includes a bright leading edge that blinks during active playback and remains visible when inactive. Animation timers are stopped during the panel-dialog hold and script unload.

## Properties/Configure lifecycle and animation hold

The SMP native dialog methods can return before their windows appear. Their return must not be treated as a dialog-closed notification. Earlier handling restarted playback animations immediately after that return and was associated with a long dialog-opening delay during playback.

v159.8 uses this sequence:

1. Queue the selected Properties/Configure command with a 1 ms timeout, allowing the right-click/menu callback to finish. The timeout is a scheduling boundary; actual dispatch can take longer.
2. Set the dialog animation hold, suspend/reset tooltips, stop frequency bars, current-track blinking, background overlay animation and Floating Lights, and cancel a pending font repaint.
3. Flush pending font scales, then request the native dialog.
4. Retain the hold after the native request returns. Animation-start functions and timer callbacks check the hold, so playback events cannot restart these timers while it is active.
5. Resume after panel focus returns following an observed focus loss. Re-read font scales, Floating Lights numeric settings and the tooltip format, clear the hold, and restart enabled animations only if playback is active and not paused.

A left click on the panel provides a fallback if SMP does not deliver the expected focus sequence. The conditional **Resume animations** menu command provides the same recovery. Use empty panel space to avoid triggering an existing artwork or track action. The fallback command disappears once the hold clears. A settings save that reloads the script restores animation through initialization.

Audio playback is never paused or resumed by this handling. The hold applies to this panel's animation timers and tooltip activity, not to other panels, metadata callbacks or every host-requested redraw. Paused/stopped audio remains paused/stopped when the hold clears. Unload cancels a queued dialog request and flushes pending font scales. A caught native-dialog request error releases the hold through the same recovery path.

**Focus limitation:** the script detects a return to the panel, not native dialog closure itself. If a modeless dialog allows focusing or clicking the panel while still open, that return can resume animation. Moving the pointer over the panel alone is not the explicit click fallback.

## Help / Resources

Right-clicking outside the track list opens the custom menu. It includes:

- **Help / Documentation**, a self-contained HTML dialog rendered through SMP with a plain-text fallback.
- Spider Monkey Panel Documentation, Title Formatting Reference and Query Syntax.
- foobar2000 Homepage, Components, Wiki and Forums.
- Reload, Open component folder, Panel properties... and Configure....
- **Resume animations**, shown only while a dialog animation hold remains active.

The built-in Help retains **Track Tooltip Format**, **Dialogs and Animation**, **Keyboard Navigation** and all other existing topics. The HTML renderer uses an escaped shared HELP object, a linked contents sidebar, case-insensitive section filtering, selectable examples and an initially 900 x 700 resizable modal dialog. It uses IE-compatible HTML/CSS/ES5 browser JavaScript, not an external HTML file or browser window. `showTextHelp()` uses the same HELP sections when the HTML call fails.

When the guide is opened, the existing dialog hold stops visualizer animations, suspends the track tooltip and flushes pending font-scale changes. The modal help returns before the newly acquired hold is released. A pre-existing hold is preserved. Music playback is not paused or resumed by this mechanism. The existing native Properties/Configure handling is unchanged. This reference and the updated README describe v159.11.

## Validation and regression checks

### v159.11 HTML Help validation

Run `node --check SMP_Album_Visualizer.js`. In SMP, test Help during playing, paused and stopped states, contents links, case-insensitive search, Clear search, text copying, resizing, closing, animation and tooltip recovery, continued audio and unchanged Properties/Configure and track menu behavior. The HTML fallback and hold/resume are suitable for mock-host verification; actual Windows runtime testing remains necessary.


### v159.10 keyboard validation

Run `node --check SMP_Album_Visualizer.js` and `node tests/verify_keyboard.cjs` from the extracted folder. The mock-host tests exercise the source callbacks, all six keys, repeated input, boundary clamping, short/empty albums, a one-row layout, layout changes, zero-sized panels, modifiers, menu/dialog holds, tooltip timer cleanup, hover/cursor cleanup and unchanged mouse-wheel/Ctrl+wheel dispatch. They also reject playback or playlist calls from keyboard handling.

Windows runtime verification of v159.10 remains pending. In foobar2000 1.6.x / SMP 1.6.1, click empty panel space and check all six keys, held Up/Down, both boundaries, short and long albums, and resizing/Track font changes. Confirm that playback and playlist selection stay unchanged, that stale tooltips disappear, and that pointer movement restores hover. Check keys while another panel or Properties/Configure has focus, shortcut conflicts, menu/dialog recovery, wheel/font sizing, artwork centering, double-click playback, metadata caching and animations. Earlier runtime results below apply to the versions explicitly named.


Release JavaScript syntax, ZIP integrity and mock-host regression checks passed for v159.8. Focused checks cover:

- Track/Subtitle resizing without the undefined `albumScale` failure, independent Artist/Album controls, drawing ceilings and no-op input at limits.
- Repeated wheel input, rapid target changes, delayed saves, flushing before dialogs/unload and retaining saved scales.
- Deferred dialog dispatch, duplicate queued-request suppression, stopping animations before property writes, and pending repaint cancellation.
- Holding animation after the native request returns; blocking animation-start attempts while held.
- Focus-loss/gain resume, ignoring focus gain without a fresh observed loss, the panel-click fallback, avoiding resume during active request dispatch, paused playback behavior and queued-dialog cancellation on unload.

Existing tooltip checks cover default/blank Properties, compilation reuse, hovered-handle evaluation, cached empty results, no repeated evaluation during animation repaints, metadata invalidation, format synchronization, exception containment and recovery. Earlier overlay checks cover delayed hover, repeated paints, wrapping, Unicode, bounded layout, cancellation and mouse controls.

Runtime testing of the dialog-handling implementation on foobar2000 1.6.x / SMP 1.6.1 confirmed that the reported opening delay is absent during playback, audio continues while dialogs are open, animation stays held and resumes immediately on **Cancel**, and settings saves that reload the script restore animation. The v159.8 release retains that behavior and removes diagnostic timing output. Track/Subtitle resizing was also confirmed working after its crash fix.

Mock-host checks do not execute Windows GDI, native dialogs or foobar2000's title-format parser. These focused runtime results do not replace a full Windows regression pass or establish compatibility with other versions.

Suggested runtime checks:

1. Resize Artist and Album independently, then resize Track/Subtitle in both directions.
2. Switch font targets quickly, wait briefly, reload and verify all sizes remain saved.
3. Adjust a font and immediately open Properties/Configure during playback. Check prompt opening, continued audio, animation hold and recovery through Cancel and OK/Apply.
4. Verify paused/stopped playback stays paused/stopped, and check the click/menu fallback if focus does not return.
5. Hover a non-playing track and verify its own Artist, Genre, Date and Composer values.
6. Edit the tooltip expression; verify custom/missing fields, line breaks, Unicode, long values and Various Artists albums after returning to the panel.
7. Clear the expression, reload and verify it stays disabled; restore an expression and check recovery.
8. Check tooltip cleanup after leaving, scrolling, resizing, metadata changes and dialogs.
9. Recheck artwork centering, double-click playback, ordinary scrolling, menus and saved settings.

## Revision notes

| Version | Relevant change |
|---|---|
| v159.11 | Searchable embedded HTML Help with plain-text fallback, modal animation/tooltip hold, and updated documentation. |
| v159.10 | Up/Down, Page Up/Down and Home/End scrolling, input guards, tooltip/hover cleanup and updated Help. |
| v159.9 | Cache recognized metadata title-format results between repaints with bounded storage and invalidation. |
| v159.8 | Hold animations through asynchronous Properties/Configure requests, automatic focus-based resume, click/menu fallback, release cleanup and updated Help. |
| v159.7 | Fix Track/Subtitle Ctrl + wheel crash and pending font saves across rapid target changes or unload. |
| v159.6 | Independent `FORMATS \| Track tooltip format`, hovered-track evaluation, caching, persistent blank disable, post-dialog synchronization and Help update. |
| v159.5 | Tooltip background and text rendered within the panel to address intermittent native-window drawing problems during playback. |
| v159.2–v159.4 | Initial native-tooltip implementation and subsequent display/activation corrections; superseded by the panel-drawn renderer. |
| v158.0 | Alpha-aware shared text rendering, including formatted title runs. |

## Maintenance and provenance

Keep `README.md`, `SMP_Album_Visualizer.md`, the source header, the `window.DefineScript()` version and release ZIP naming synchronized. A documentation-only correction does not require changing the script version; these files document **v159.11** and were refreshed on December 28, 2026.

The project is an independent community script developed with assistance from OpenAI's ChatGPT. Preserve the repository's existing `AUTHORS.md`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md` and `LICENSE` files when preparing a release. The project is licensed under the MIT License; see the repository's `LICENSE` file.



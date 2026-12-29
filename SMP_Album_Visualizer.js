/*
    SMP Album Visualizer - Spider Monkey Panel
    Release version 159.11

    Target:
      foobar2000 1.6.x 32-bit
      foo_spider_monkey_panel

    Layout:
      - Uses the COMPLETE current panel/window dimensions.
      - Responsive typography and artwork sizing.
      - Album artwork occupies the available right-side artwork area.
      - Track list occupies the left side.
      - No "videos" badge.
      - Visual styling follows the supplied SMP Album Visualizer reference.

    Interaction:
      - Mouse wheel: scroll album tracks.
      - Up/Down, Page Up/Down, Home/End: scroll the focused track list.
      - Hover a track: show its configurable track tooltip format.
      - Double-click a track: play it.
      - Right-click: reload / properties / edit script.

    Notes:
      - Album membership is obtained from the Media Library first.
      - If the Media Library is unavailable/empty, the active playlist is used.
      - Album Artist + Album are preferred for matching.
      - A conservative Album-only fallback is used when necessary.
      - The currently playing handle is always retained in the album track list.
*/

'use strict';

// Enable only when diagnosing startup/property issues.
const DEBUG_LOGGING = false;

window.DefineScript('SMP Album Visualizer', {
    author: 'SMP Album Visualizer Project',
    version: '159.11',
    features: {
        grab_focus: true
    }
});

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const DT_LEFT         = 0x00000000;
const DT_CENTER       = 0x00000001;
const DT_RIGHT        = 0x00000002;
const DT_VCENTER      = 0x00000004;
const DT_SINGLELINE   = 0x00000020;
const DT_NOPREFIX     = 0x00000800;
const DT_END_ELLIPSIS = 0x00008000;

const IDC_ARROW = 32512;
const IDC_HAND  = 32649;

// Win32 popup-menu flags used by CreatePopupMenu().  SMP v1.6.1 does not
// define these as JavaScript globals.
const MF_STRING    = 0x0000;
const MF_SEPARATOR = 0x0800;

// -----------------------------------------------------------------------------
// Color / utility helpers
// -----------------------------------------------------------------------------

function RGBA(r, g, b, a) {
    return (((a & 255) << 24) |
        ((r & 255) << 16) |
        ((g & 255) << 8) |
        (b & 255)) >>> 0;
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function sameHandle(a, b) {
    if (!a || !b) return false;

    try {
        if (
            a.Path !== undefined &&
            b.Path !== undefined &&
            a.SubSong !== undefined &&
            b.SubSong !== undefined
        ) {
            return a.Path === b.Path &&
                a.SubSong === b.SubSong;
        }
    } catch (e) {
        // Fall through to Compare().
    }

    try {
        const result = a.Compare(b);
        return result === 0 || result === true;
    } catch (e2) {
        return false;
    }
}

function escapeQueryValue(s) {
    return String(s || '').replace(/"/g, '""');
}

// Cache only explicitly recognized metadata expressions. Unknown fields and
// functions (including playback state, $rand and $get/$put) stay live.
const titleFormatResultCache = new Map();
const TF_RESULT_CACHE_LIMIT = 512; // Per expression; bounded even on very large albums.

function isCacheableTitleFormat(source) {
    const fields = String(source).match(/%[^%]*%/g) || [];
    const allowedFields = /^(album artist|artist|album|date|title|tracknumber|discnumber|subtitle|genre|style|composer|lfm_loved|smp_loved)$/i;
    for (let i = 0; i < fields.length; i++) {
        if (!allowedFields.test(fields[i].slice(1, -1))) return false;
    }
    // An unmatched percent sign is treated conservatively too.
    if (String(source).replace(/%[^%]*%/g, '').indexOf('%') >= 0) return false;
    const functions = String(source).match(/\$[a-z_][a-z0-9_]*\s*\(/gi) || [];
    const allowedFunctions = /^(if|if2|if3|ifequal|ifgreater|iflonger|stricmp|strcmp|rgb|char|upper|lower|caps|caps2|trim|replace|num|len)$/i;
    for (let i = 0; i < functions.length; i++) {
        const name = functions[i].slice(1).replace(/\s*\($/, '');
        if (!allowedFunctions.test(name)) return false;
    }
    // Reject unrecognized dollar syntax rather than assuming it is static.
    return String(source).replace(/\$[a-z_][a-z0-9_]*\s*\(/gi, '').indexOf('$') < 0;
}

function registerTitleFormatCache(tf, source) {
    if (isCacheableTitleFormat(source)) {
        titleFormatResultCache.set(tf, new Map());
    }
    return tf;
}

function clearTitleFormatResults() {
    titleFormatResultCache.forEach(function (values) { values.clear(); });
}

function evalTF(tf, handle, fallback) {
    if (!handle) return fallback || '';

    try {
        const values = titleFormatResultCache.get(tf);
        let key = null;
        if (values && typeof handle.RawPath === 'string' &&
            typeof handle.SubSong === 'number' &&
            /^file:\/\//i.test(handle.RawPath)) {
            key = JSON.stringify([handle.RawPath, handle.SubSong]);
            if (values.has(key)) return values.get(key) || fallback || '';
        }

        const v = tf.EvalWithMetadb(handle);
        const result = v === undefined || v === null ? '' : String(v);
        if (values && key !== null) {
            if (values.size >= TF_RESULT_CACHE_LIMIT) values.clear();
            values.set(key, result);
        }
        return result || fallback || '';
    } catch (e) {
        // Transient evaluation failures must be retried on the next request.
        return fallback || '';
    }
}

function textWidth(gr, text, font) {
    try {
        return gr.CalcTextWidth(text, font);
    } catch (e) {
        return 0;
    }
}



// Translucent text only: oldest entry first, most recently used last.
// Bitmaps never contain wallpaper or overlays. Alpha and position are applied
// at composition time. Font objects are compared by identity.
const translucentTextCache = [];
const translucentTextCacheMaxBytes = 8 * 1024 * 1024;
let translucentTextCacheBytes = 0;

function clearTranslucentTextCache() {
    translucentTextCache.length = 0;
    translucentTextCacheBytes = 0;
}

function findTranslucentText(text, font, colour, w, h, flags) {
    for (let i = 0; i < translucentTextCache.length; i++) {
        const entry = translucentTextCache[i];
        if (entry.text === text && entry.font === font &&
            entry.colour === colour && entry.w === w &&
            entry.h === h && entry.flags === flags) {
            translucentTextCache.splice(i, 1);
            translucentTextCache.push(entry);
            return entry.image;
        }
    }
    return null;
}

function rememberTranslucentText(image, text, font, colour, w, h, flags) {
    const bytes = w * h * 4;
    if (!isFinite(bytes) || bytes > translucentTextCacheMaxBytes) return;
    while (translucentTextCache.length &&
        (translucentTextCache.length >= 32 ||
         translucentTextCacheBytes + bytes > translucentTextCacheMaxBytes)) {
        translucentTextCacheBytes -= translucentTextCache.shift().bytes;
    }
    translucentTextCache.push({image: image, text: text, font: font,
        colour: colour, w: w, h: h, flags: flags, bytes: bytes});
    translucentTextCacheBytes += bytes;
}

function drawText(gr, text, font, colour, x, y, w, h, flags) {
    if (!text || w <= 0 || h <= 0) return;

    const alpha = (colour >>> 24) & 255;
    const drawX = Math.round(x);
    const drawY = Math.round(y);
    const drawW = Math.max(1, Math.round(w));
    const drawH = Math.max(1, Math.round(h));

    // GDI DrawText does not reliably composite the alpha byte of its colour
    // argument. For translucent text, render the glyphs to a transparent
    // off-screen bitmap in an opaque RGB colour, then composite that bitmap
    // using DrawImage's global alpha. Keep the native fast path for opaque
    // text, which is the default for most labels.
    if (alpha < 255) {
        let textImage = null;
        let textGraphics = null;

        try {
            const opaqueColour = (colour | 0xFF000000) >>> 0;
            // A cache failure must not prevent the existing rendering path.
            try {
                textImage = findTranslucentText(text, font, opaqueColour,
                    drawW, drawH, flags);
            } catch (cacheError) {
                clearTranslucentTextCache();
            }
            if (!textImage) {
                textImage = gdi.CreateImage(drawW, drawH);
                textGraphics = textImage.GetGraphics();
                textGraphics.GdiDrawText(text, font, opaqueColour,
                    0, 0, drawW, drawH, flags);
                textImage.ReleaseGraphics(textGraphics);
                textGraphics = null;
                try {
                    rememberTranslucentText(textImage, text, font, opaqueColour,
                        drawW, drawH, flags);
                } catch (cacheError) {
                    clearTranslucentTextCache();
                }
            }

            gr.DrawImage(
                textImage,
                drawX,
                drawY,
                drawW,
                drawH,
                0,
                0,
                drawW,
                drawH,
                0,
                alpha
            );
            return;
        } catch (e) {
            // Preserve legibility if off-screen compositing is unavailable.
        } finally {
            if (textGraphics && textImage) {
                try { textImage.ReleaseGraphics(textGraphics); } catch (e2) {}
            }
        }
    }

    gr.GdiDrawText(
        text,
        font,
        colour,
        drawX,
        drawY,
        drawW,
        drawH,
        flags
    );
}

function drawFormattedTrackTitle(
    gr,
    text,
    font,
    defaultColour,
    x,
    y,
    w,
    h,
    flags
) {
    if (!text || w <= 0 || h <= 0) return;

    // Important: '[' and ']' are title-format syntax characters.
    // If the evaluated TF expression returns a literal '[' character,
    // it remains in the drawable text below. Brackets used by foobar2000
    // as optional-section syntax are resolved before this renderer sees
    // the resulting string.

    // foobar2000 title formatting represents $rgb() / $transition() colours
    // as ETX-delimited colour control sequences. GDI does not interpret those
    // sequences itself, so parse them and draw the affected text runs using
    // the corresponding colours.
    const ETX = String.fromCharCode(3);
    const segments = [];
    let colour = defaultColour;
    let pos = 0;

    while (pos < text.length) {
        const start = text.indexOf(ETX, pos);

        if (start < 0) {
            if (pos < text.length) {
                segments.push({
                    text: text.substring(pos),
                    colour: colour
                });
            }
            break;
        }

        if (start > pos) {
            segments.push({
                text: text.substring(pos, start),
                colour: colour
            });
        }

        const end = text.indexOf(ETX, start + 1);

        if (end < 0) {
            // Malformed/incomplete colour sequence. Treat the remaining
            // control character as non-display data.
            break;
        }

        const code = text.substring(start + 1, end);

        if (!code) {
            colour = defaultColour;
        } else {
            const normal = code.substring(0, 6);
            const match = /^([0-9A-Fa-f]{6})(?:\|[0-9A-Fa-f]{6})?$/.exec(
                code
            );

            if (match) {
                // foobar2000 colour codes are BGR hexadecimal.
                const b = parseInt(normal.substring(0, 2), 16);
                const g = parseInt(normal.substring(2, 4), 16);
                const r = parseInt(normal.substring(4, 6), 16);

                colour = RGBA(r, g, b, 255);
            }
        }

        pos = end + 1;
    }

    if (!segments.length) return;

    // If no colour control sequences were present, retain native
    // DT_END_ELLIPSIS behaviour exactly as before.
    if (text.indexOf(ETX) < 0) {
        drawText(
            gr,
            text,
            font,
            defaultColour,
            x,
            y,
            w,
            h,
            flags
        );
        return;
    }

    // Flatten the formatted string into drawable characters. This allows
    // ellipsis to be applied without displaying the internal colour codes.
    const chars = [];

    for (let i = 0; i < segments.length; i++) {
        const part = segments[i].text;
        const charsInPart = Array.from(part);

        for (let j = 0; j < charsInPart.length; j++) {
            chars.push({
                ch: charsInPart[j],
                colour: segments[i].colour
            });
        }
    }

    const ellipsis = '\u2026';

    function widthOf(items, addEllipsis) {
        let value = '';

        for (let i = 0; i < items.length; i++) {
            value += items[i].ch;
        }

        if (addEllipsis) value += ellipsis;

        return textWidth(
            gr,
            value,
            font
        );
    }

    let visible = chars;

    if (widthOf(chars, false) > w) {
        let lo = 0;
        let hi = chars.length;

        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (widthOf(chars.slice(0, mid), true) <= w) {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }

        visible = chars.slice(0, lo);

        if (visible.length) {
            visible.push({
                ch: ellipsis,
                colour: visible[visible.length - 1].colour
            });
        } else {
            visible = [{
                ch: ellipsis,
                colour: defaultColour
            }];
        }
    }

    // Draw contiguous runs that share the same colour.
    let runStart = 0;
    let cursorX = Math.round(x);

    while (runStart < visible.length) {
        const runColour = visible[runStart].colour;
        let runEnd = runStart + 1;

        while (
            runEnd < visible.length &&
            visible[runEnd].colour === runColour
        ) {
            runEnd++;
        }

        let runText = '';

        for (let i = runStart; i < runEnd; i++) {
            runText += visible[i].ch;
        }

        const runW = textWidth(
            gr,
            runText,
            font
        );

        if (runW > 0) {
            drawText(
                gr,
                runText,
                font,
                runColour,
                cursorX,
                Math.round(y),
                Math.max(1, Math.round(x + w - cursorX)),
                Math.round(h),
                flags & ~DT_END_ELLIPSIS
            );

            cursorX += Math.round(runW);
        }

        runStart = runEnd;
    }
}

// -----------------------------------------------------------------------------
// Persistent properties
// -----------------------------------------------------------------------------

// The SMP Properties dialog permits a user to leave an editable Property
// blank.  For nearly all user-facing settings in this script, blank is not a
// meaningful value and can propagate into numeric, boolean, color, font, or
// title-format calculations.  Normalize those values immediately back to the
// property's documented default.  The No cover image path is the deliberate
// exception because an empty path means 'no external fallback image'.
function getSafeProperty(name, fallback, allowBlank) {
    const raw = window.GetProperty(name, fallback);

    if (allowBlank) {
        return raw;
    }

    const text = String(raw == null ? '' : raw).trim();

    if (text === '') {
        debugLog('Property BLANK: ' + name + ' -> default=' + fallback);
        window.SetProperty(name, fallback);
        return fallback;
    }

    return raw;
}

// Numeric Properties are stored as strings for the same reason as font-scale
// Properties: the SMP Properties dialog can behave badly when a numeric
// Property is cleared to blank.  Keep the persisted representation text-based
// and convert it to a number for all internal calculations.
function normalizeNumericProperty(name, fallback) {
    const raw = window.GetProperty(name, String(fallback));
    const text = String(raw == null ? '' : raw).trim();

    if (text === '') {
        debugLog('Numeric property BLANK: ' + name + ' -> default=' + fallback);
        window.SetProperty(name, String(fallback));
        return fallback;
    }

    const value = Number(text);

    if (!isFinite(value)) {
        debugLog('Numeric property INVALID: ' + name + ' raw=\"' + text + '\" -> default=' + fallback);
        window.SetProperty(name, String(fallback));
        return fallback;
    }

    // Migrate older numeric-backed Properties to strings so the Properties
    // editor cannot enter the problematic numeric/blank state.
    if (typeof raw !== 'string') {
        debugLog('Numeric property MIGRATE: ' + name + ' raw=' + raw + ' -> string=\"' + text + '\"');
        window.SetProperty(name, text);
    }

    return value;
}

function parseRGBAProperty(value, fallback) {
    if (value === undefined || value === null) return fallback;

    const text = String(value).trim();
    const parts = text.split(/[\s,;-]+/).filter(Boolean);

    if (parts.length === 4) {
        const r = Number(parts[0]);
        const g = Number(parts[1]);
        const b = Number(parts[2]);
        const a = Number(parts[3]);

        if (
            Number.isFinite(r) &&
            Number.isFinite(g) &&
            Number.isFinite(b) &&
            Number.isFinite(a)
        ) {
            return RGBA(
                clamp(Math.round(r), 0, 255),
                clamp(Math.round(g), 0, 255),
                clamp(Math.round(b), 0, 255),
                clamp(Math.round(a), 0, 255)
            );
        }
    }

    // Backward compatibility with packed numeric properties saved by older
    // versions.
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value >>> 0;
    }

    return fallback;
}

const TRACK_TOOLTIP_PROPERTY = 'FORMATS | Track tooltip format';
const DEFAULT_TRACK_TOOLTIP_FORMAT =
    '[Artist: %artist%]$char(10)[Genre: %genre%]$char(10)' +
    '[Date: %date%]$char(10)[Composer: %composer%]';

// Unlike general Properties, an explicitly empty tooltip format is valid:
// it disables tooltips and must survive panel reloads.
function readTrackTooltipFormat() {
    const raw = window.GetProperty(TRACK_TOOLTIP_PROPERTY, DEFAULT_TRACK_TOOLTIP_FORMAT);
    return String(raw == null ? '' : raw);
}

const P = {
    frequencyBarInterval: normalizeNumericProperty(
        'ANIMATION | EQ / frequency bars timer interval (ms)',
        40
    ),

    showFrequencyBars: getSafeProperty(
        'ANIMATION | EQ / frequency bars enable',
        true
    ),

    artworkWidthRatio: normalizeNumericProperty(
        'ARTWORK | Artwork area width ratio',
        0.46
    ),

    artworkBorder: getSafeProperty(
        'ARTWORK | Artwork border',
        '255,255,255,25'
    ),

    artworkRadiusRatio: normalizeNumericProperty(
        'ARTWORK | Artwork corner radius ratio',
        0.04
    ),

    artworkTopRatio: normalizeNumericProperty(
        'ARTWORK | Artwork top ratio',
        0.12
    ),

    noCoverImagePath: getSafeProperty(
        'ARTWORK | No cover image path',
        '',
        true
    ),

    noCoverText: getSafeProperty(
        'ARTWORK | No cover text',
        'NO COVER'
    ),

    bgGlow: getSafeProperty(
        'BACKGROUND | Background - purple tint',
        '36,31,54,42'
    ),

    bgBlurRadius: normalizeNumericProperty(
        'BACKGROUND | Background blur radius',
        48
    ),

    bgOverlay: getSafeProperty(
        'BACKGROUND | Background dark overlay',
        '0,0,0,125'
    ),

    animateBackgroundOverlay: getSafeProperty(
        'BACKGROUND | Animate dark overlay',
        true
    ),

    enableFloatingLights: getSafeProperty(
        'ANIMATION | Floating lights enable',
        true
    ),

    floatingLightSize: normalizeNumericProperty(
        'ANIMATION | Floating lights size (0.25-2.5)',
        0.4
    ),

    floatingLightBrightness: normalizeNumericProperty(
        'ANIMATION | Floating lights brightness (0.25-5.0)',
        3
    ),

    floatingLightCount: normalizeNumericProperty(
        'ANIMATION | Floating lights number (4-100)',
        60
    ),

    albumText: getSafeProperty(
        'COLORS | Album text',
        '211,209,216,255'
    ),

    artistText: getSafeProperty(
        'COLORS | Artist text',
        '248,248,249,255'
    ),

    fontText: getSafeProperty(
        'COLORS | Font text',
        '215,214,220,255'
    ),

    mutedText: getSafeProperty(
        'COLORS | Muted text',
        '130,128,137,255'
    ),

    subtitleText: getSafeProperty(
        'COLORS | Subtitle text',
        '185,182,191,255'
    ),

    trackText: getSafeProperty(
        'COLORS | Track text',
        '215,214,220,255'
    ),

    trackNumberText: getSafeProperty(
        'COLORS | Track number text',
        getSafeProperty('COLORS | Track text', '215,214,220,255')
    ),

    currentTrackBackgroundColor: getSafeProperty(
        'COLORS | Current track background color',
        '255,255,255,70'
    ),

    hoverBackgroundColor: getSafeProperty(
        'COLORS | Hover background color',
        '255,255,255,70'
    ),

    artistFontName: getSafeProperty(
        'FONTS | Artist font',
        'Roboto Condensed Bold'
    ),

    artistWeight: normalizeNumericProperty(
        'FONTS | Artist font style',
        1
    ),

    fontName: getSafeProperty(
        'FONTS | Track Font',
        'Roboto Condensed Light'
    ),

    albumTitleFormat: getSafeProperty(
        'FORMATS | Album title format',
        '%album%'
    ),

    trackTooltipFormat: readTrackTooltipFormat(),

    trackTitleFormat: getSafeProperty(
        'FORMATS | Track title format',
        '$if($stricmp(%album artist%,Various Artists),%title%$rgb(130,128,137)\u200A\u2022\u200A%artist%$rgb()$ifequal([%lfm_loved%],1,  \u2665,$ifequal([%smp_loved%],1,  \u2665,)),%title%$ifequal([%lfm_loved%],1,  \u2665,$ifequal([%smp_loved%],1,  \u2665,)))'
    ),

    headerHeight: normalizeNumericProperty(
        'LAYOUT | Header height ratio',
        0.105
    ),

    headerLeftMargin: normalizeNumericProperty(
        'LAYOUT | Header left margin',
        0.115
    ),

    outerMargin: normalizeNumericProperty(
        'LAYOUT | Outer margin',
        0.040
    ),

    trackGapRatio: normalizeNumericProperty(
        'LAYOUT | Track gap ratio',
        0.014
    ),

    trackListLeftMargin: normalizeNumericProperty(
        'LAYOUT | Track list left margin',
        0.050
    ),

    trackNumberWidthRatio: normalizeNumericProperty(
        'LAYOUT | Track number width ratio',
        0.040
    ),

    centerCurrentTrack: getSafeProperty(
        'NAVIGATION | Center current track automatically',
        true
    ),

    wheelRows: normalizeNumericProperty(
        'NAVIGATION | Mouse wheel rows',
        3
    ),

    albumTitleGap: normalizeNumericProperty(
        'TEXT | Artist / Album title gap',
        24
    ),

    artistScale: getSafeProperty(
        'TEXT | Artist font scale',
        '1.14'
    ),

    albumScale: getSafeProperty(
        'TEXT | Album font scale',
        getSafeProperty('TEXT | Artist font scale', '1.14')
    ),

    trackScale: getSafeProperty(
        'TEXT | Track font scale',
        '0.90'
    ),

    showSubtitles: getSafeProperty(
        'TRACK | Show subtitle/tag line',
        true
    ),

    showTrackCountBadge: getSafeProperty(
        'TRACK | Show track count badge',
        true
    ),

    subtitleFormat: getSafeProperty(
        'FORMATS | Subtitle title format',
        '%subtitle%'
    )
};

// Font-scale Properties are deliberately stored as strings.  SMP's Properties
// dialog can otherwise retain an integer-valued property after a wheel change
// lands exactly on 1, causing decimal edits such as 0.9 to be coerced back to
// the integer value.  Keep the persisted representation text-based while all
// internal calculations continue to use numbers.
function normalizeFontScaleProperty(name, fallback) {
    const raw = window.GetProperty(name, fallback);
    const text = String(raw == null ? '' : raw).trim();
    const value = Number(text);

    if (text === '' || !isFinite(value)) {
        debugLog('Font scale property INVALID: ' + name + ' raw="' + text + '" fallback=' + fallback);
        window.SetProperty(name, String(fallback));
        return fallback;
    }

    // Migrate older numeric-backed Properties to the string-backed form.
    // This is what prevents an existing integer value such as 1 from making
    // the Properties editor treat subsequent decimal input as invalid.
    if (typeof raw !== 'string') {
        debugLog('Font scale property MIGRATE: ' + name + ' raw=' + raw + ' -> string="' + text + '"');
        window.SetProperty(name, text);
    }

    return value;
}

P.artistScale = normalizeFontScaleProperty(
    'TEXT | Artist font scale',
    1.14
);
P.albumScale = normalizeFontScaleProperty(
    'TEXT | Album font scale',
    P.artistScale
);
P.trackScale = normalizeFontScaleProperty(
    'TEXT | Track font scale',
    0.90
);

// User-facing color properties are stored/read as RGBA strings.
// Convert them to packed colors for GDI drawing.

P.bgGlow = parseRGBAProperty(P.bgGlow, RGBA(36,31,54,42));
P.bgOverlay = parseRGBAProperty(P.bgOverlay, RGBA(0,0,0,125));
P.trackText = parseRGBAProperty(P.trackText, RGBA(215,214,220,255));
P.trackNumberText = parseRGBAProperty(P.trackNumberText, P.trackText);
P.subtitleText = parseRGBAProperty(P.subtitleText, RGBA(185,182,191,255));
P.mutedText = parseRGBAProperty(P.mutedText, RGBA(130,128,137,255));
P.artistText = parseRGBAProperty(P.artistText, RGBA(248,248,249,255));
P.fontText = parseRGBAProperty(P.fontText, RGBA(215,214,220,255));
P.albumText = parseRGBAProperty(P.albumText, RGBA(211,209,216,255));
P.artworkBorder = parseRGBAProperty(
    P.artworkBorder,
    RGBA(255,255,255,25)
);

// -----------------------------------------------------------------------------
// Title formatting
// -----------------------------------------------------------------------------

const TF = {
    albumArtist: fb.TitleFormat('%album artist%'),
    artist: fb.TitleFormat('%artist%'),
    album: fb.TitleFormat('%album%'),
    albumTitle: fb.TitleFormat(
P.albumTitleFormat
    ),
    date: fb.TitleFormat('%date%'),
    title: fb.TitleFormat('%title%'),
    track: fb.TitleFormat('%tracknumber%'),
    disc: fb.TitleFormat('%discnumber%'),
    subtitle: fb.TitleFormat(
        P.subtitleFormat
    )
};

Object.keys(TF).forEach(function (name) {
    // TF.albumTitle is unused; configurable header formatting is handled below.
    if (name !== 'albumTitle') {
        registerTitleFormatCache(TF[name], name === 'subtitle' ?
            P.subtitleFormat : '%' + (name === 'albumArtist' ? 'album artist' :
                name === 'track' ? 'tracknumber' : name === 'disc' ? 'discnumber' : name) + '%');
    }
});


function syncFloatingLightProperties() {
    const readClamped = function (name, fallback, min, max) {
        const raw = window.GetProperty(name, String(fallback));
        const value = Number(String(raw == null ? '' : raw).trim());
        if (!isFinite(value)) return fallback;
        return Math.max(min, Math.min(max, value));
    };

    P.floatingLightSize = readClamped(
        'ANIMATION | Floating lights size (0.25-2.5)', 0.4, 0.25, 2.5
    );
    P.floatingLightBrightness = readClamped(
        'ANIMATION | Floating lights brightness (0.25-5.0)', 3, 0.25, 5.0
    );
    P.floatingLightCount = Math.round(readClamped(
        'ANIMATION | Floating lights number (4-100)', 60, 4, 100
    ));
    floatingLightCount = P.floatingLightCount;
}

// -----------------------------------------------------------------------------
// State
// -----------------------------------------------------------------------------

let nowPlaying = null;
let albumTracks = new FbMetadbHandleList();

let albumArtist = '';
let albumTitle = '';
let albumDate = '';

let artwork = null;
let artworkIsFallback = false;
let noCoverFallback = null;
let noCoverImageCache = null;
let noCoverImageCachePath = '';
let artworkRequestId = 0;

let blurredBackground = null;
let blurredBackgroundW = 0;
let blurredBackgroundH = 0;
let blurredBackgroundSource = null;
let blurredBackgroundRadius = 0;
let floatingLightAccent = null;

// Cached rounded artwork used by the paint path. Creating GDI bitmaps on
// every repaint is unnecessary and can put sustained pressure on GDI/GC
// resources when the frequency animation is active.
let roundedArtworkCache = null;
let roundedArtworkSource = null;
let roundedArtworkSize = 0;
let roundedArtworkRadius = 0;

// Artwork is deliberately retained while a new cover is loading. This avoids
// a blank/fallback frame (and therefore the visible panel blinking) whenever
// playback moves to another track.

// Accent color sampled from the album cover.
let artworkAccent = null;

let scrollOffset = 0;
let hoveredTrack = -1;

// Draw the tooltip last in this panel's paint callback. Its background and
// text share the panel's paint cycle, including partial animation repaints.
let trackTooltip = null;
let trackTooltipIndex = -1;
let trackTooltipText = '';
let trackTooltipSuspended = false;
let trackTooltipTimer = null;
let trackTooltipErrorReported = false;
const trackTooltipDelayMs = 450;
let trackTooltipTF = null;
let trackTooltipFormatSource = null;

function syncTrackTooltipFormat() {
    const source = readTrackTooltipFormat();
    if (source === trackTooltipFormatSource) return;
    resetTrackTooltip();
    P.trackTooltipFormat = source;
    trackTooltipFormatSource = source;
    trackTooltipTF = null;
    trackTooltipErrorReported = false;
    if (!source.trim()) return;
    try {
        trackTooltipTF = fb.TitleFormat(source);
    } catch (e) {
        // Keep the user's expression for correction; do not overwrite it.
        reportTrackTooltipError('Cannot compile Track tooltip format: ' + e);
    }
}

function evaluateTrackTooltip(handle) {
    if (!trackTooltipTF || !handle) return '';
    try {
        return plainTrackTooltipText(trackTooltipTF.EvalWithMetadb(handle))
            .split(/\r?\n/)
            .map(function (line) { return line.trim(); })
            .filter(function (line) { return line && line !== '?' && line !== '[?]'; })
            .join('\n');
    } catch (e) {
        reportTrackTooltipError('Cannot evaluate Track tooltip format: ' + e);
        return '';
    }
}

function reportTrackTooltipError(error) {
    if (trackTooltipErrorReported) return;
    trackTooltipErrorReported = true;
    console.log('SMP Album Visualizer v159.11 tooltip error: ' + error);
}

function plainTrackTooltipText(text) {
    // Evaluated $rgb() / $transition() output uses ETX-delimited BGR codes.
    // Keep Unicode, brackets and punctuation in the actual track text.
    return String(text || '')
        .replace(/\x03[^\x03]*\x03/g, '')
        .replace(/\x03[^\x03]*$/, '')
        .replace(/\$rgb\([^)]*\)/gi, '')
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
        .trim();
}

function resetTrackTooltip(repaint) {
    if (trackTooltipTimer !== null) {
        window.ClearTimeout(trackTooltipTimer);
        trackTooltipTimer = null;
    }
    const old = trackTooltip;
    trackTooltip = null;
    trackTooltipIndex = -1;
    trackTooltipText = '';
    if (repaint !== false && old) {
        if (old.layout) {
            const r = old.layout;
            window.RepaintRect(r.x, r.y, r.w + 1, r.h + 1);
        } else {
            window.Repaint();
        }
    }
}

function invalidateTrackTooltipRows() {
    resetTrackTooltip();
    // Geometry and text will be repopulated by the next normal repaint.
    rowRects = [];
}

function withTrackTooltipSuspended(callback) {
    const previous = trackTooltipSuspended;
    trackTooltipSuspended = true;
    resetTrackTooltip();
    try {
        return callback();
    } finally {
        trackTooltipSuspended = previous;
    }
}

function updateTrackTooltip(index, x, y) {
    if (!trackTooltipTF || trackTooltipSuspended || popupMenuActive || index < 0 ||
        index >= albumTracks.Count || x < 0 || y < 0 ||
        x >= window.Width || y >= window.Height) {
        if (trackTooltipIndex !== -1) resetTrackTooltip();
        return;
    }

    // Use painted row geometry for hit testing only. The independent format
    // is evaluated once per hovered row, never in the animation paint path.
    const row = rowRects.find(function (r) { return r.index === index; });
    if (!row || y >= row.tooltipBottom) {
        if (trackTooltipIndex !== -1) resetTrackTooltip();
        return;
    }
    if (index === trackTooltipIndex) return;

    resetTrackTooltip();
    const text = evaluateTrackTooltip(albumTracks[index]);
    // Cache empty results too, avoiding repeated evaluation on mouse movement.
    trackTooltipIndex = index;
    trackTooltipText = text;
    if (!text) return;
    trackTooltipTimer = window.SetTimeout(function () {
        trackTooltipTimer = null;
        if (trackTooltipSuspended || popupMenuActive ||
            trackTooltipIndex !== index) return;
        trackTooltip = { text: text, x: x, y: y, layout: null };
        window.Repaint();
    }, trackTooltipDelayMs);
}

function wrapTrackTooltipText(gr, text, font, maxWidth) {
    const lines = [];
    String(text).split(/\r?\n/).forEach(function (paragraph) {
        let line = '';
        paragraph.split(/\s+/).forEach(function (word) {
            if (!word) return;
            const candidate = line ? line + ' ' + word : word;
            if (textWidth(gr, candidate, font) <= maxWidth) {
                line = candidate;
                return;
            }
            if (line) lines.push(line);
            line = '';
            // Split long unbroken tags/paths without breaking surrogate pairs.
            Array.from(word).forEach(function (character) {
                if (line && textWidth(gr, line + character, font) > maxWidth) {
                    lines.push(line);
                    line = '';
                }
                line += character;
            });
        });
        lines.push(line);
    });
    return lines;
}

function drawTrackTooltip(gr) {
    if (!trackTooltip || trackTooltipSuspended || popupMenuActive) return;
    try {
        const tip = trackTooltip;
        if (!tip.layout) {
            const padding = 8;
            const lineHeight = 18;
            const maxWidth = Math.min(600, window.Width - 8);
            if (maxWidth <= padding * 2 || window.Height < lineHeight + padding * 2 + 8) return;
            const font = createFont(12, 0, 'Segoe UI');
            const lines = wrapTrackTooltipText(gr, tip.text, font, maxWidth - padding * 2);
            const maxLines = Math.max(1, Math.floor((window.Height - 8 - padding * 2) / lineHeight));
            const visible = lines.slice(0, maxLines);
            if (lines.length > maxLines) {
                let last = Array.from(visible[maxLines - 1]);
                while (last.length && textWidth(gr, last.join('') + '\u2026', font) > maxWidth - padding * 2) last.pop();
                visible[maxLines - 1] = last.join('') + '\u2026';
            }
            let width = 0;
            visible.forEach(function (line) { width = Math.max(width, textWidth(gr, line, font)); });
            const w = Math.min(maxWidth, Math.ceil(width) + padding * 2);
            const h = visible.length * lineHeight + padding * 2;
            const x = clamp(tip.x + 16, 4, Math.max(4, window.Width - w - 4));
            let y = tip.y + 24;
            if (y + h > window.Height - 4) y = tip.y - h - 16;
            y = clamp(y, 4, Math.max(4, window.Height - h - 4));
            tip.layout = { x: x, y: y, w: w, h: h, font: font,
                lines: visible, padding: padding, lineHeight: lineHeight };
        }
        const r = tip.layout;
        // An opaque background prevents animation from showing through. This
        // entire overlay is composed after the artwork, text and animations.
        gr.FillSolidRect(r.x, r.y, r.w, r.h, RGBA(255, 255, 225, 255));
        gr.DrawRect(r.x, r.y, r.w, r.h, 1, RGBA(90, 90, 80, 255));
        r.lines.forEach(function (line, i) {
            gr.GdiDrawText(line, r.font, RGBA(20, 20, 20, 255),
                r.x + r.padding, r.y + r.padding + i * r.lineHeight,
                r.w - r.padding * 2, r.lineHeight,
                DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
        });
    } catch (e) {
        reportTrackTooltipError(e);
        resetTrackTooltip();
    }
}

// Bright leading edge of the current-track indicator blinks while playback
// is active. It stays visible when paused/stopped.
let trackIndicatorBlink = true;
let trackIndicatorTimer = null;

// Animated EQ-style bars shown on the currently playing track.
let frequencyTimer = null;

// Optional, deliberately slow background "breathing" effect. The user's
// Background dark overlay Property remains unchanged; only the alpha used
// for drawing is varied temporarily while playback is active.
const backgroundOverlayAnimationRange = 40;
const backgroundOverlayAnimationCycleMs = 30000;
const backgroundOverlayAnimationIntervalMs = 200;
let backgroundOverlayTimer = null;
let floatingLightCount = Math.round(Math.max(4, Math.min(100, P.floatingLightCount)));
const floatingLightIntervalMs = 100;
let floatingLightsTimer = null;
let floatingLights = [];
let floatingLightsWidth = 0;
let floatingLightsHeight = 0;

let backgroundOverlayPhase = 0;

let popupMenuActive = false;
let frequencyPhase = 0;

let rowRects = [];
let fontScaleHeaderRects = null;
let fontsDirty = false;

let fonts = {
    artist: null,
    album: null,
    track: null,
    subtitle: null,
};

let albumTitleTF = null;
let trackTitleTF = null;
let compiledAlbumFormat = null;
let compiledTrackFormat = null;

function rebuildTitleFormat() {
    const albumFormat = P.albumTitleFormat || '%album%';
    const trackFormat = P.trackTitleFormat || '%title%';
    const rebuild = function (oldTF, oldSource, source, fallback) {
        if (oldTF && oldSource === source) return oldTF;
        if (oldTF) titleFormatResultCache.delete(oldTF);
        try {
            return registerTitleFormatCache(fb.TitleFormat(source), source);
        } catch (e) {
            return registerTitleFormatCache(fb.TitleFormat(fallback), fallback);
        }
    };
    albumTitleTF = rebuild(albumTitleTF, compiledAlbumFormat, albumFormat, '%album%');
    trackTitleTF = rebuild(trackTitleTF, compiledTrackFormat, trackFormat, '%title%');
    compiledAlbumFormat = albumFormat;
    compiledTrackFormat = trackFormat;
}

// -----------------------------------------------------------------------------
// Responsive typography
// -----------------------------------------------------------------------------

// All persistent/repeated font creation goes through this cache.
// In particular, never create GDI fonts directly from the paint path.
const fontCache = Object.create(null);

function createFont(size, style, fontName) {
    // Prefer the requested font. Fall back gracefully if it is not installed.
    const name = fontName || P.fontName;
    const key =
        name + '|' +
        Math.round(size * 10) / 10 + '|' +
        style;

    if (fontCache[key]) {
        return fontCache[key];
    }

    const font =
        gdi.Font(name, size, style) ||
        gdi.Font('Roboto Condensed', size, style) ||
        gdi.Font('Arial Narrow', size, style) ||
        gdi.Font('Segoe UI', size, style);

    if (font) {
        fontCache[key] = font;
    }

    return font;
}

function rebuildFonts() {
    clearTranslucentTextCache();
    const h = Math.max(1, window.Height);

    const scale = clamp(h / 250, 0.70, 2.80);

    const artistSize = clamp(
        17.5 * scale * P.artistScale,
        11,
        52
    );

    const albumSize = clamp(
        13.0 * scale * P.albumScale,
        9,
        36
    );

    const trackSize = clamp(
        11.0 * scale * P.trackScale,
        8,
        30
    );

    const subtitleScale = P.trackScale * 0.5;

    const subtitleSize = clamp(
        11.0 * scale * subtitleScale,
        6,
        24
    );

    // Artist font is independently configurable from the normal panel font.
    // This permits, for example, Roboto Condensed Black/Bold for the artist
    // while the track list continues using the regular Font property.
    fonts.artist = createFont(
        artistSize,
        P.artistWeight,
        P.artistFontName
    );

    fonts.album = createFont(
        albumSize,
        0
    );

    fonts.track = createFont(
        trackSize,
        0
    );

    fonts.currentTrack = createFont(
        trackSize,
        0
    );

    fonts.subtitle = createFont(
        subtitleSize,
        0
    );

    fontsDirty = false;
}

// -----------------------------------------------------------------------------
// Album source / lookup
// -----------------------------------------------------------------------------

function getSourceHandles() {
    // Media Library is the preferred source.
    try {
        if (fb.IsLibraryEnabled()) {
            const library = fb.GetLibraryItems();

            if (library && library.Count > 0) {
                return library;
            }
        }
    } catch (e) {
        // Continue to playlist fallback.
    }

    // Active playlist fallback.
    try {
        const ap = plman.ActivePlaylist;

        if (ap >= 0) {
            const playlist = plman.GetPlaylistItems(ap);

            if (playlist && playlist.Count > 0) {
                return playlist;
            }
        }
    } catch (e2) {
        // Continue.
    }

    return new FbMetadbHandleList();
}

function sortAlbumTracks(handles) {
    if (!handles || handles.Count < 2) return handles;

    try {
        handles.OrderByFormat(
            fb.TitleFormat(
                '$num(%discnumber%,3)|$num(%tracknumber%,4)|%title%'
            ),
            1
        );
    } catch (e) {
        // Keep source order if sorting isn't available.
    }

    return handles;
}

function ensureCurrentTrackInAlbum(handles, handle) {
    if (!handle) return handles;

    const result = handles || new FbMetadbHandleList();

    for (let i = 0; i < result.Count; i++) {
        if (sameHandle(result[i], handle)) {
            return result;
        }
    }

    // Album discovery is allowed to use metadata fallbacks, but the track
    // that is actually playing must never disappear simply because its
    // metadata does not match the query used to build the album list.
    result.Add(handle);

    return result;
}

function queryAlbum(source, handle) {
    const album = evalTF(TF.album, handle, '');

    if (!album) {
        return new FbMetadbHandleList(handle);
    }

    const albumArtistValue = evalTF(
        TF.albumArtist,
        handle,
        ''
    );

    const artistValue = evalTF(
        TF.artist,
        handle,
        ''
    );

    const albumQ = escapeQueryValue(album);
    let result = null;

    // First attempt: Album Artist + Album.
    if (albumArtistValue) {
        try {
            const q = 'album artist IS "' +
                escapeQueryValue(albumArtistValue) +
                '" AND album IS "' +
                albumQ +
                '"';

            result = fb.GetQueryItems(source, q);

            if (result && result.Count > 0) {
                result = ensureCurrentTrackInAlbum(result, handle);
                return sortAlbumTracks(result);
            }
        } catch (e) {
            // Continue to Artist + Album.
        }
    }

    // Second attempt: Artist + Album. This is the normal fallback when
    // Album Artist is missing.
    if (artistValue) {
        try {
            const q = 'artist IS "' +
                escapeQueryValue(artistValue) +
                '" AND album IS "' +
                albumQ +
                '"';

            result = fb.GetQueryItems(source, q);

            if (result && result.Count > 0) {
                result = ensureCurrentTrackInAlbum(result, handle);
                return sortAlbumTracks(result);
            }
        } catch (e2) {
            // Continue to Album-only.
        }
    }

    // Third attempt: Album only.
    try {
        result = fb.GetQueryItems(
            source,
            'album IS "' + albumQ + '"'
        );

        if (result && result.Count > 0) {
            result = ensureCurrentTrackInAlbum(result, handle);
            return sortAlbumTracks(result);
        }
    } catch (e3) {
        // Continue to final fallback.
    }

    return new FbMetadbHandleList(handle);
}

function centerCurrentTrack() {
    invalidateTrackTooltipRows();
    if (
        !P.centerCurrentTrack ||
        !nowPlaying ||
        !albumTracks ||
        albumTracks.Count === 0
    ) {
        return;
    }

    const L = getLayout();

    if (L.visibleRows <= 0) return;

    let currentIndex = -1;

    for (let i = 0; i < albumTracks.Count; i++) {
        if (sameHandle(albumTracks[i], nowPlaying)) {
            currentIndex = i;
            break;
        }
    }

    if (currentIndex < 0) return;

    // Center the current track in the visible portion of the list.
    const targetOffset =
        currentIndex -
        Math.floor((L.visibleRows - 1) / 2);

    const maxOffset = Math.max(
        0,
        albumTracks.Count - L.visibleRows
    );

    scrollOffset = clamp(
        targetOffset,
        0,
        maxOffset
    );
}

function createNoCoverFallback() {
    const size = 512;
    const img = gdi.CreateImage(size, size);
    const gr = img.GetGraphics();

    gr.FillSolidRect(
        0,
        0,
        size,
        size,
        RGBA(38, 38, 42, 255)
    );

    gr.DrawRect(
        1,
        1,
        size - 3,
        size - 3,
        2,
        RGBA(255, 255, 255, 28)
    );

    const iconFont = createFont(
        82,
        0,
        'Segoe Fluent Icons'
    );

    if (iconFont) {
        gr.GdiDrawText(
            '\uE93C',
            iconFont,
            RGBA(255, 255, 255, 85),
            0,
            108,
            size,
            105,
            DT_CENTER |
            DT_VCENTER |
            DT_SINGLELINE |
            DT_NOPREFIX
        );
    }

    const textFont = createFont(
        34,
        1,
        P.artistFontName
    );

    gr.GdiDrawText(
        P.noCoverText || 'NO COVER',
        textFont,
        RGBA(255, 255, 255, 220),
        18,
        235,
        size - 36,
        70,
        DT_CENTER |
        DT_VCENTER |
        DT_SINGLELINE |
        DT_END_ELLIPSIS |
        DT_NOPREFIX
    );

    img.ReleaseGraphics(gr);
    return img;
}

function getNoCoverImage() {
    const path = (P.noCoverImagePath || '').trim();

    if (path) {
        // Cache a user-supplied no-cover image by path.  Without this cache,
        // moving through multiple tracks with missing artwork would reload
        // the same GDI bitmap repeatedly.
        if (
            noCoverImageCache &&
            noCoverImageCachePath === path
        ) {
            return noCoverImageCache;
        }

        try {
            const img = gdi.Image(path);

            if (img && img.Width > 0 && img.Height > 0) {
                noCoverImageCache = img;
                noCoverImageCachePath = path;
                return noCoverImageCache;
            }
        } catch (e) {}
    }

    return noCoverFallback || (
        noCoverFallback = createNoCoverFallback()
    );
}

function updateAlbum(handle) {
    clearTitleFormatResults();
    invalidateTrackTooltipRows();
    nowPlaying = handle || null;

    scrollOffset = 0;
    hoveredTrack = -1;

    if (!handle) {
        // Do not clear the current album immediately. This prevents the
        // transient "Nothing is playing" frame that can occur between tracks.
        // The existing content remains visible until a new track is ready.
        window.Repaint();
        return;
    }

    albumArtist = evalTF(
        TF.artist,
        handle,
        'Unknown Artist'
    );

    albumTitle = evalTF(
        TF.album,
        handle,
        'Unknown Album'
    );

    albumDate = evalTF(
        TF.date,
        handle,
        ''
    );

    const source = getSourceHandles();

    if (source && source.Count > 0) {
        albumTracks = queryAlbum(source, handle);
    } else {
        albumTracks = new FbMetadbHandleList(handle);
    }

    centerCurrentTrack();

    loadArtwork(handle);

    window.Repaint();
}

// -----------------------------------------------------------------------------
// Album-art accent color
// -----------------------------------------------------------------------------

function parseRGBA(value, fallback) {
    if (value === undefined || value === null) {
        return fallback || null;
    }

    const text = String(value).trim();

    if (!text || text.toLowerCase() === 'auto') {
        return fallback || null;
    }

    // Accept both comma and dash separators.
    const parts = text.split(/[\s,;-]+/).filter(Boolean);

    if (parts.length !== 4) {
        return fallback || null;
    }

    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    const a = Number(parts[3]);

    if (
        !Number.isFinite(r) ||
        !Number.isFinite(g) ||
        !Number.isFinite(b) ||
        !Number.isFinite(a)
    ) {
        return fallback || null;
    }

    return {
        r: clamp(Math.round(r), 0, 255),
        g: clamp(Math.round(g), 0, 255),
        b: clamp(Math.round(b), 0, 255),
        a: clamp(Math.round(a), 0, 255)
    };
}

function getGradientColour(
    configuredValue,
    alpha,
    paletteIndex
) {
    const configured = parseRGBA(
        configuredValue,
        null
    );

    if (configured) {
        // Preserve the requested RGB but allow the gradient endpoint to
        // control opacity. This guarantees the far end remains transparent.
        return RGBA(
            configured.r,
            configured.g,
            configured.b,
            clamp(
                Math.round(
                    alpha * configured.a / 255
                ),
                0,
                255
            )
        );
    }

    return makeAccentColour(
        alpha,
        paletteIndex
    );
}

function liftFloatingLightColor(color) {
    if (!color) return null;

    // Preserve the sampled artwork hue, but prevent dark covers from producing
    // nearly invisible particles. Scale RGB proportionally so the hue is kept;
    // bright artwork colors are left unchanged. This runs only when artwork
    // changes, not during the animation timer.
    const minimumChannel = 178;
    const peak = Math.max(color.r, color.g, color.b);
    if (!isFinite(peak) || peak <= 0 || peak >= minimumChannel) {
        return { r: color.r, g: color.g, b: color.b };
    }

    const scale = minimumChannel / peak;
    return {
        r: Math.min(255, Math.round(color.r * scale)),
        g: Math.min(255, Math.round(color.g * scale)),
        b: Math.min(255, Math.round(color.b * scale))
    };
}

function sampleFloatingLightAccent(img) {
    if (!img) return null;

    try {
        const colours = JSON.parse(img.GetColourSchemeJSON(8));
        if (!colours || !colours.length) return null;

        let best = null;
        let bestFrequency = -Infinity;
        let bestFallback = null;
        let bestFallbackFrequency = -Infinity;

        for (let i = 0; i < colours.length; i++) {
            const entry = colours[i];
            const packed = Number(entry.col);
            if (!isFinite(packed)) continue;

            // GetColourSchemeJSON returns the color as conventional 0xRRGGBB.
            // Decode in RGB order; interpreting the low byte as red swaps red
            // and blue, which makes warm album artwork appear blue.
            const r = (packed >> 16) & 255;
            const g = (packed >> 8) & 255;
            const b = packed & 255;
            const maxc = Math.max(r, g, b);
            const minc = Math.min(r, g, b);
            const saturation = maxc - minc;
            const frequency = Number(entry.freq || 0);

            if (maxc >= 35 && frequency > bestFallbackFrequency) {
                bestFallback = { r: r, g: g, b: b };
                bestFallbackFrequency = frequency;
            }

            if (maxc < 35 || minc > 238 || saturation < 18) continue;

            if (frequency > bestFrequency) {
                best = { r: r, g: g, b: b };
                bestFrequency = frequency;
            }
        }

        return best || bestFallback;
    } catch (e) {
        return null;
    }
}

function sampleArtworkAccent(img) {
    if (!img) return null;

    try {
        // SMP's colour-scheme API returns dominant colours from the actual
        // bitmap. Keep several candidates so the row gradients can use a
        // palette rather than an arbitrary single/fixed colour.
        const json = img.GetColourSchemeJSON(8);
        const colours = JSON.parse(json);

        if (colours && colours.length) {
            const palette = [];

            for (let i = 0; i < colours.length; i++) {
                const entry = colours[i];
                const c = Number(entry.col);

                const r = c & 255;
                const g = (c >> 8) & 255;
                const b = (c >> 16) & 255;

                const maxc = Math.max(r, g, b);
                const minc = Math.min(r, g, b);
                const saturation = maxc - minc;

                // Reject near-black/near-white colours which make poor
                // transparent row indicators.
                if (maxc < 30 || minc > 235 || saturation < 12) {
                    continue;
                }

                palette.push({
                    r: r,
                    g: g,
                    b: b,
                    freq: Number(entry.freq || 0),
                    sat: saturation
                });
            }

            if (palette.length) {
                // Dominant colour remains the primary choice, but retain the
                // next two meaningful dominant colours for a richer gradient.
                palette.sort(function(a, b) {
                    return (
                        (b.freq * 0.72 + b.sat * 0.28) -
                        (a.freq * 0.72 + a.sat * 0.28)
                    );
                });

                return palette.slice(0, 3);
            }
        }
    } catch (e) {
        // If the colour-scheme API fails, do not invent an album-specific
        // colour. The caller will use a neutral transparent fallback.
    }

    return null;
}

function makeAccentColour(alpha, index) {
    if (!artworkAccent || !artworkAccent.length) {
        return RGBA(255, 255, 255, alpha);
    }

    const p = artworkAccent[
        clamp(index || 0, 0, artworkAccent.length - 1)
    ];

    return RGBA(
        p.r,
        p.g,
        p.b,
        clamp(Math.round(alpha), 0, 255)
    );
}



// -----------------------------------------------------------------------------
// Blurred album-art background
// -----------------------------------------------------------------------------

function invalidateArtworkRenderCache() {
    roundedArtworkCache = null;
    roundedArtworkSource = null;
    roundedArtworkSize = 0;
    roundedArtworkRadius = 0;
}

function getRoundedArtwork(size, radius) {
    if (!artwork || size <= 0) return null;

    if (
        roundedArtworkCache &&
        roundedArtworkSource === artwork &&
        roundedArtworkSize === size &&
        roundedArtworkRadius === radius
    ) {
        return roundedArtworkCache;
    }

    let roundedArtwork = null;
    let artworkMask = null;

    try {
        roundedArtwork = gdi.CreateImage(size, size);
        const artGr = roundedArtwork.GetGraphics();

        if (!drawArtwork(artGr, artwork, 0, 0, size, 255)) {
            throw new Error('Artwork draw failed');
        }

        roundedArtwork.ReleaseGraphics(artGr);

        // SMP ApplyMask uses grayscale mask values to control alpha:
        // black = visible, white = transparent.
        artworkMask = gdi.CreateImage(size, size);
        const maskGr = artworkMask.GetGraphics();

        maskGr.FillSolidRect(
            0,
            0,
            size,
            size,
            0xFFFFFFFF
        );

        maskGr.FillRoundRect(
            0,
            0,
            size,
            size,
            radius,
            radius,
            0xFF000000
        );

        artworkMask.ReleaseGraphics(maskGr);
        roundedArtwork.ApplyMask(artworkMask);

        roundedArtworkCache = roundedArtwork;
        roundedArtworkSource = artwork;
        roundedArtworkSize = size;
        roundedArtworkRadius = radius;

        // The mask is no longer needed after ApplyMask(). Its reference is
        // released here so the GDI bitmap can be reclaimed immediately.
        artworkMask = null;

        return roundedArtworkCache;
    } catch (e) {
        if (artworkMask) artworkMask = null;
        if (roundedArtwork) roundedArtwork = null;
        return null;
    }
}

function invalidateBlurredBackground() {
    blurredBackground = null;
    blurredBackgroundW = 0;
    blurredBackgroundH = 0;
    blurredBackgroundSource = null;
    blurredBackgroundRadius = 0;
    floatingLightAccent = null;
}



function rebuildBlurredBackground() {
    if (!artwork || !window.Width || !window.Height) {
        invalidateBlurredBackground();
        return;
    }

    const w = Math.max(1, window.Width);
    const h = Math.max(1, window.Height);

    if (
        blurredBackground &&
        blurredBackgroundW === w &&
        blurredBackgroundH === h &&
        blurredBackgroundSource === artwork &&
        blurredBackgroundRadius === clamp(P.bgBlurRadius, 2, 254)
    ) {
        return;
    }

    try {
        const iw = artwork.Width;
        const ih = artwork.Height;

        if (!iw || !ih) {
            invalidateBlurredBackground();
            return;
        }

        // Create a true "cover" image: preserve the album-art aspect ratio
        // and crop the excess so the art fills the entire panel.
        let srcX = 0;
        let srcY = 0;
        let srcW = iw;
        let srcH = ih;

        const panelRatio = w / h;
        const artRatio = iw / ih;

        if (artRatio > panelRatio) {
            // Art is wider than the panel.
            srcW = ih * panelRatio;
            srcX = (iw - srcW) / 2;
        } else {
            // Art is taller/narrower than the panel.
            srcH = iw / panelRatio;
            srcY = (ih - srcH) / 2;
        }

        // Work at a reduced resolution for the blur. It is then drawn across
        // the complete panel, which is considerably cheaper than repeatedly
        // blurring a full-size bitmap.
        const scale = Math.min(1, 900 / Math.max(w, h));
        const bw = Math.max(1, Math.round(w * scale));
        const bh = Math.max(1, Math.round(h * scale));

        const bg = gdi.CreateImage(bw, bh);
        const bgGr = bg.GetGraphics();

        bgGr.SetInterpolationMode(7);
        bgGr.DrawImage(
            artwork,
            0,
            0,
            bw,
            bh,
            srcX,
            srcY,
            srcW,
            srcH,
            0,
            255
        );

        bg.ReleaseGraphics(bgGr);

        bg.StackBlur(
            clamp(P.bgBlurRadius, 2, 254)
        );

        blurredBackground = bg;
        blurredBackgroundW = w;
        blurredBackgroundH = h;
        blurredBackgroundSource = artwork;
        blurredBackgroundRadius = clamp(P.bgBlurRadius, 2, 254);

        // Sample the original album artwork, not the blurred bitmap. Blur and
        // dark-overlay processing can bias the palette toward blue-violet.
        // This runs only when the background cache is rebuilt.
        const dominantArtworkColor = sampleFloatingLightAccent(artwork);
        const artworkPalette = artworkAccent || sampleArtworkAccent(artwork);
        const sampledAccent = (
            dominantArtworkColor ||
            (artworkPalette && artworkPalette.length ? artworkPalette[0] : null) ||
            { r: 255, g: 184, b: 96 }
        );
        floatingLightAccent = liftFloatingLightColor(sampledAccent);
    } catch (e) {
        invalidateBlurredBackground();
    }
}

// -----------------------------------------------------------------------------
// Album artwork
// -----------------------------------------------------------------------------

function loadArtwork(handle) {
    if (!handle) return;

    const requestId = ++artworkRequestId;

    try {
        utils.GetAlbumArtAsyncV2(
            window.ID,
            handle,
            0,
            true,
            false,
            false
        ).then(function(result) {
            if (requestId !== artworkRequestId) return;

            const newArtwork = result && result.image
                ? result.image
                : null;

            if (!newArtwork) {
                artwork = getNoCoverImage();
                artworkIsFallback = true;
                artworkAccent = sampleArtworkAccent(artwork);
            } else {
                artwork = newArtwork;
                artworkIsFallback = false;
                artworkAccent = sampleArtworkAccent(artwork);
            }
            invalidateArtworkRenderCache();
            invalidateBlurredBackground();
            rebuildBlurredBackground();
            window.Repaint();
        }).catch(function() {
            // Retain the previous artwork/background on failure.
        });

        return;
    } catch (e) {
        // Older SMP compatibility.
    }

    try {
        const newArtwork = utils.GetAlbumArtV2(
            handle,
            0,
            true
        );

        if (newArtwork) {
            artwork = newArtwork;
            artworkIsFallback = false;
            artworkAccent = sampleArtworkAccent(artwork);
            invalidateArtworkRenderCache();
            invalidateBlurredBackground();
            rebuildBlurredBackground();
            window.Repaint();
        }
    } catch (e2) {
        artwork = getNoCoverImage();
        artworkIsFallback = true;
        artworkAccent = sampleArtworkAccent(artwork);
        invalidateArtworkRenderCache();
        invalidateBlurredBackground();
        rebuildBlurredBackground();
        window.Repaint();
    }
}

function drawArtwork(gr, img, x, y, size, alpha) {
    if (!img || size <= 0) return false;

    const iw = img.Width;
    const ih = img.Height;

    if (!iw || !ih) return false;

    let sx = 0;
    let sy = 0;
    let sw = iw;
    let sh = ih;

    // Center crop to square.
    if (iw > ih) {
        sw = ih;
        sx = (iw - sw) / 2;
    } else if (ih > iw) {
        sh = iw;
        sy = (ih - sh) / 2;
    }

    try {
        gr.SetInterpolationMode(7);

        gr.DrawImage(
            img,
            x,
            y,
            size,
            size,
            sx,
            sy,
            sw,
            sh,
            0,
            alpha
        );

        return true;
    } catch (e) {
        return false;
    }
}

// -----------------------------------------------------------------------------
// Layout
// -----------------------------------------------------------------------------

function getLayout(gr) {
    const w = Math.max(1, window.Width);
    const h = Math.max(1, window.Height);

    const margin = Math.max(
        5,
        Math.round(Math.min(w, h) * P.outerMargin)
    );

    const headerH = Math.max(
        28,
        Math.round(h * P.headerHeight)
    );

    // Artwork rectangle.
    // Size artwork from BOTH dimensions.  It must leave enough room for
    // the track list while still using the available vertical space.
    const availableArtHeight = h - margin * 2;
    const availableArtWidth = Math.round(w * P.artworkWidthRatio);

    // Match the artwork's right edge to the exact same pixel margin used
    // by the track number on the left. This is L.listX's effective margin.
    const trackListLeftMarginPx = Math.max(
        margin,
        Math.round(w * P.trackListLeftMargin)
    );

    const artRight = w - trackListLeftMarginPx;
    const artSize = Math.max(
        60,
        Math.min(
            Math.round(availableArtHeight * 0.82),
            Math.round(availableArtWidth * 0.94),
            artRight - margin
        )
    );

    // Keep the top edge below the Artist / Album header, while allowing the
    // enlarged cover to extend farther down and slightly left.
    const artTop = Math.max(
        headerH + Math.round(h * 0.012),
        Math.round(h * P.artworkTopRatio)
    );

    const artX = artRight - artSize;

    // Artwork uses the same margin on the right and bottom as the
    // panel's current outer margin.
    const artworkEdgeMargin = margin;

    const artY = clamp(
        artTop,
        margin + 5,
        Math.max(
            margin + 5,
            h - artSize - artworkEdgeMargin
        )
    );

    // Left side ends before the artwork.
    const listX = Math.max(
        margin,
        Math.round(w * P.trackListLeftMargin)
    );

    const listRight = artX - Math.max(
        12,
        Math.round(w * 0.010)
    );
    const listW = Math.max(100, listRight - listX);

    const listY = headerH + Math.max(2, Math.round(h * 0.012));
    const listBottom = h - margin;

    const trackGap = Math.max(
        2,
        Math.round(h * P.trackGapRatio)
    );

    // Preserve the original compact row-height calculation at the default
    // Track scale (0.90). Above that point, add only the amount needed to
    // accommodate the larger Track font. This makes row height increase as
    // the Track font grows and decrease again when the font is reduced.
    const baseRowH = clamp(
        Math.round(30 * clamp(h / 250, 0.85, 1.45)),
        26,
        38
    );

    const panelScale = clamp(h / 250, 0.70, 2.80);
    const defaultTrackSize = 11.0 * panelScale * 0.90;
    const trackSize = clamp(
        11.0 * panelScale * P.trackScale,
        8,
        30
    );

    // Use the actual Track font-size delta rather than CalcTextHeight().
    // This avoids per-paint GDI metric calls while allowing one additional
    // additional headroom for descenders at the largest usable scale.
    const extraTextH = Math.min(
        8,
        Math.max(
            0,
            Math.round(trackSize - defaultTrackSize)
        )
    );

    const rowH = baseRowH + extraTextH + trackGap;

    const visibleRows = Math.max(
        1,
        Math.floor(
            (listBottom - listY) / rowH
        )
    );

    return {
        w: w,
        h: h,
        margin: margin,
        headerH: headerH,

        artX: artX,
        artY: artY,
        artSize: artSize,

        listX: listX,
        listY: listY,
        listW: listW,
        listBottom: listBottom,

        trackGap: trackGap,
        rowH: rowH,
        trackFontSize: trackSize,
        visibleRows: visibleRows,

        numberW: Math.max(
            28,
            Math.round(w * P.trackNumberWidthRatio)
        ),

        artRadius: Math.max(
            0,
            Math.min(
                Math.floor(artSize / 2),
                Math.round(
                    Math.min(w, h) *
                    P.artworkRadiusRatio
                )
            )
        )
    };
}

// -----------------------------------------------------------------------------
// Painting
// -----------------------------------------------------------------------------


let frequencyBarLevels = null;
let frequencyBarVelocity = null;
let frequencyBarTransient = null;

// Eight-band RTA-style response profiles. These don't represent actual FFT
// data; instead they give each bar the characteristic movement of its
// frequency region so the simulated display behaves more like an RTA.
// Height/energy weighting only. These values determine the typical
// vertical height of each simulated frequency band.
const frequencyBarEnergy = [
    1.00,  // 20ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“60 Hz
    0.90,  // 60ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“120 Hz
    0.72,  // 120ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“250 Hz
    0.52,  // 250ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“500 Hz
    0.34,  // 500 HzÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“1 kHz
    0.18,  // 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“2 kHz
    0.075, // 2ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“5 kHz
    0.030  // 5ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“20 kHz
];

// Motion only. Lower frequencies have greater inertia and therefore move
// more slowly; upper frequencies respond progressively faster.
const frequencyBarMotion = [
    { inertia: 0.965, variation: 0.28 }, // 20ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“60 Hz: slow, heavy
    { inertia: 0.945, variation: 0.30 }, // 60ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“120 Hz: somewhat slower
    { inertia: 0.915, variation: 0.34 }, // 120ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“250 Hz: low-mid
    { inertia: 0.885, variation: 0.38 }, // 250ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“500 Hz: mid
    { inertia: 0.855, variation: 0.42 }, // 500 HzÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“1 kHz: more active
    { inertia: 0.820, variation: 0.46 }, // 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“2 kHz: quicker
    { inertia: 0.785, variation: 0.50 }, // 2ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“5 kHz: faster
    { inertia: 0.745, variation: 0.54 }  // 5ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“20 kHz: fastest
];

function initFrequencyBars() {
    frequencyBarLevels = [];
    frequencyBarVelocity = [];
    frequencyBarTransient = [];

    for (let i = 0; i < frequencyBarEnergy.length; i++) {
        const energy = frequencyBarEnergy[i];
        const motion = frequencyBarMotion[i];

        // Initial height follows the frequency energy profile.
        const initial =
            energy *
            (0.68 + Math.random() * 0.32);

        frequencyBarLevels.push(
            clamp(initial, 0.015, 1.0)
        );

        frequencyBarVelocity.push(
            (Math.random() - 0.5) *
            0.055 *
            motion.variation
        );

        frequencyBarTransient.push(0);
    }
}

function updateFrequencyBars() {
    if (
        !frequencyBarLevels ||
        !frequencyBarVelocity
    ) {
        initFrequencyBars();
    }

    const count = frequencyBarEnergy.length;

    for (let i = 0; i < count; i++) {
        const energy = frequencyBarEnergy[i];
        const motion = frequencyBarMotion[i];

        if (Math.random() < 0.20) {
            const target =
                energy *
                (0.38 + Math.random() * 0.42);

            frequencyBarVelocity[i] +=
                (target - frequencyBarLevels[i]) *
                (1.0 - motion.inertia);
        }

        // Occasionally allow the two highest bands to jump sharply, giving
        // the visual impression of a cymbal/crash transient.  This is still
        // simulated and does not represent actual audio analysis.
        if (
            i >= 6 &&
            Math.random() <
                (i === 7 ? 0.012 : 0.018)
        ) {
            frequencyBarTransient[i] =
                4 + Math.floor(Math.random() * 3);

            const crashTarget =
                i === 7
                    ? 0.72 + Math.random() * 0.23
                    : 0.48 + Math.random() * 0.24;

            frequencyBarVelocity[i] +=
                (crashTarget - frequencyBarLevels[i]) *
                0.38;
        }

        frequencyBarVelocity[i] *= motion.inertia;

        frequencyBarLevels[i] +=
            frequencyBarVelocity[i];

        frequencyBarLevels[i] +=
            (Math.random() - 0.5) *
            0.018 *
            motion.variation;

        const floor =
            Math.max(
                0.015,
                energy * 0.07
            );

        if (frequencyBarTransient[i] > 0) {
            frequencyBarTransient[i]--;
        }

        const ceiling =
            frequencyBarTransient[i] > 0
                ? (
                    i === 7
                        ? 0.92
                        : 0.70
                )
                : Math.min(
                    1.0,
                    energy * 1.02
                );

        if (frequencyBarLevels[i] < floor) {
            frequencyBarLevels[i] = floor;
            frequencyBarVelocity[i] =
                Math.abs(frequencyBarVelocity[i]) * 0.5;
        }

        if (frequencyBarLevels[i] > ceiling) {
            frequencyBarLevels[i] = ceiling;
            frequencyBarVelocity[i] =
                -Math.abs(frequencyBarVelocity[i]) * 0.5;
        }
    }
}


function drawFrequencyBars(gr, x, y, w, h) {
    const count = frequencyBarEnergy.length;

    if (
        !frequencyBarLevels ||
        frequencyBarLevels.length !== count
    ) {
        initFrequencyBars();
    }

    const gap = Math.max(
        2,
        Math.round(w * 0.060)
    );

    const barW = Math.max(
        2,
        Math.floor(
            (w - gap * (count - 1)) / count
        )
    );

    const minH = Math.max(
        3,
        Math.round(h * 0.18)
    );

    const maxH = Math.max(
        minH + 2,
        Math.round(h * 0.92)
    );

    for (let i = 0; i < count; i++) {
        const normalized = clamp(
            frequencyBarLevels[i],
            0.0,
            1.0
        );

        const barH = clamp(
            Math.round(
                minH +
                (maxH - minH) *
                normalized
            ),
            minH,
            maxH
        );

        const barX =
            x +
            i * (barW + gap);

        const barY =
            y +
            h -
            barH;

        gr.FillSolidRect(
            barX,
            barY,
            barW,
            barH,
            P.mutedText
        );
    }
}



// Return the small rectangle occupied by the currently displayed EQ bars.
// rowRects is populated during the most recent panel paint, so this lookup
// avoids scanning the complete album on every animation timer tick.
function getFrequencyBarRect() {
    if (
        !P.showFrequencyBars ||
        !fb.IsPlaying ||
        !rowRects ||
        rowRects.length === 0
    ) {
        return null;
    }

    let currentRow = null;

    for (let i = 0; i < rowRects.length; i++) {
        const row = rowRects[i];

        if (
            nowPlaying &&
            albumTracks &&
            row.index >= 0 &&
            row.index < albumTracks.Count &&
            sameHandle(albumTracks[row.index], nowPlaying)
        ) {
            currentRow = row;
            break;
        }
    }

    if (!currentRow) return null;

    const L = getLayout();

    const frequencyW = Math.max(
        38,
        Math.min(
            58,
            Math.round(L.w * 0.050)
        )
    );

    const frequencyGap = Math.max(
        6,
        Math.round(L.w * 0.010)
    );

    const barH = Math.max(
        7,
        Math.round(L.rowH * 0.52)
    );

    return {
        x: L.artX - frequencyW - frequencyGap,
        y:
            currentRow.y +
            Math.max(
                3,
                Math.round(L.rowH * 0.10)
            ),
        w: frequencyW,
        h: barH
    };
}


// ---------------------------------------------------------------------------
// Interactive font scaling
// ---------------------------------------------------------------------------

const FONT_SCALE_MIN = 0.5;
const FONT_SCALE_MAX = 2.0;
const FONT_SCALE_STEP = 0.1;

// Diagnostic logging is disabled in the release build.
// The debugLog() calls are retained so diagnostic logging can be re-enabled
// easily if another stability investigation is required.
function debugLog(message) {
    if (!DEBUG_LOGGING) return;
    try {
        if (typeof console !== 'undefined' && console.log) {
            console.log('[SMP Album Visualizer] ' + message);
        }
    } catch (e) {
        // Diagnostics must never interfere with panel operation.
    }
}

let fontScaleSaveTimer = null;
let fontRepaintTimer = null;
const FONT_SCALE_SAVE_DELAY = 250;

function requestFontRepaint(reason) {
    debugLog("Font repaint REQUEST: " + reason);
    if (fontRepaintTimer) {
        debugLog("Font repaint COALESCE: existing request pending");
        return;
    }
    fontRepaintTimer = window.SetTimeout(function () {
        fontRepaintTimer = null;
        debugLog("Font repaint CALL: window.Repaint()");
        window.Repaint();
        debugLog("Font repaint RETURN: window.Repaint()");
    }, 0);
}

function scheduleFontScaleSave(propertyKey, value) {
    const propertyNames = {
        artistScale: 'TEXT | Artist font scale',
        albumScale: 'TEXT | Album font scale',
        trackScale: 'TEXT | Track font scale'
    };

    if (fontScaleSaveTimer) {
        window.ClearTimeout(fontScaleSaveTimer);
        fontScaleSaveTimer = null;
    }

    debugLog('Font property SAVE SCHEDULE: ' + propertyNames[propertyKey] + ' = ' + value);

    fontScaleSaveTimer = window.SetTimeout(function () {
        // Save every scale: a later wheel event may have switched targets
        // while this shared debounce timer was still pending.
        flushFontScaleSave();
    }, FONT_SCALE_SAVE_DELAY);
}

function flushFontScaleSave() {
    if (!fontScaleSaveTimer) return;

    window.ClearTimeout(fontScaleSaveTimer);
    fontScaleSaveTimer = null;

    debugLog('Font property SAVE FLUSH BEGIN');
    window.SetProperty('TEXT | Artist font scale', String(P.artistScale));
    window.SetProperty('TEXT | Album font scale', String(P.albumScale));
    window.SetProperty('TEXT | Track font scale', String(P.trackScale));
    debugLog('Font property SAVE FLUSH END: trackScale=' + P.trackScale + ', artistScale=' + P.artistScale);
}

function getArtistMaxScale() {
    const panelScale = clamp(
        Math.max(1, window.Height) / 250,
        0.70,
        2.80
    );

    // Artist and Album have independent controls. Use only the Artist font's
    // practical ceiling here; Album retains its own 36 px draw-time ceiling.
    const artistMaxScale = 52 / (17.5 * panelScale);

    return Math.min(
        FONT_SCALE_MAX,
        artistMaxScale
    );
}

function adjustFontScale(propertyKey, delta) {
    const oldValue = Number(P[propertyKey]);
    debugLog('Font scale adjustment BEGIN: ' + propertyKey + ' old=' + oldValue + ' delta=' + delta);

    let value = oldValue;

    if (!isFinite(value)) {
        value = 1.0;
    }

    value += delta;

    let maxScale = FONT_SCALE_MAX;

    if (propertyKey === 'artistScale') {
        maxScale = getArtistMaxScale();
    }

    if (propertyKey === 'albumScale') {
        const panelScale = clamp(Math.max(1, window.Height) / 250, 0.70, 2.80);
        maxScale = Math.min(FONT_SCALE_MAX, 36 / (13.0 * panelScale));
    }

    if (propertyKey === 'trackScale') {
        const panelScale = clamp(
            Math.max(1, window.Height) / 250,
            0.70,
            2.80
        );

        // The Track font itself is capped at 30 px. Because Subtitle
        // follows this same scale, the shared scale must stop when the
        // Track font reaches that cap.
        const trackMaxScale = 30 / (11.0 * panelScale);

        maxScale = Math.min(
            FONT_SCALE_MAX,
            trackMaxScale
        );
    }

    value = Math.max(
        FONT_SCALE_MIN,
        Math.min(
            maxScale,
            Math.round(value * 10) / 10
        )
    );

    // Once the scale is at its limit, do nothing. In particular, don't
    // rebuild fonts, schedule a property write, or request a repaint when
    // the value has not actually changed.
    if (value === oldValue) {
        debugLog('Font scale adjustment NO-OP: ' + propertyKey + ' value=' + value + ' max=' + maxScale);
        return;
    }

    invalidateTrackTooltipRows();
    P[propertyKey] = value;

    rebuildFontPair(propertyKey);
    scheduleFontScaleSave(propertyKey, value);
    requestFontRepaint('font scale adjustment: ' + propertyKey);

    debugLog('Font scale adjustment END: ' + propertyKey + ' new=' + P[propertyKey] + ' max=' + maxScale);
}
function syncFontScalesFromProperties() {
    const propertyNames = {
        artistScale: 'TEXT | Artist font scale',
        albumScale: 'TEXT | Album font scale',
        trackScale: 'TEXT | Track font scale'
    };

    const artistRaw = window.GetProperty(propertyNames.artistScale, String(P.artistScale));
    const albumRaw = window.GetProperty(propertyNames.albumScale, String(P.albumScale));
    const trackRaw = window.GetProperty(propertyNames.trackScale, String(P.trackScale));

    const artistText = String(artistRaw == null ? '' : artistRaw).trim();
    const albumText = String(albumRaw == null ? '' : albumRaw).trim();
    const trackText = String(trackRaw == null ? '' : trackRaw).trim();

    let artistScale = Number(artistText);
    let albumScale = Number(albumText);
    let trackScale = Number(trackText);

    if (artistText === '' || !isFinite(artistScale)) {
        debugLog('Font scale property INVALID after dialog: ' + propertyNames.artistScale + ' raw="' + artistText + '" fallback=' + P.artistScale);
        artistScale = P.artistScale;
        window.SetProperty(propertyNames.artistScale, String(artistScale));
    }

    if (albumText === '' || !isFinite(albumScale)) {
        debugLog('Font scale property INVALID after dialog: ' + propertyNames.albumScale + ' raw="' + albumText + '" fallback=' + P.albumScale);
        albumScale = P.albumScale;
        window.SetProperty(propertyNames.albumScale, String(albumScale));
    }

    if (trackText === '' || !isFinite(trackScale)) {
        debugLog('Font scale property INVALID after dialog: ' + propertyNames.trackScale + ' raw="' + trackText + '" fallback=' + P.trackScale);
        trackScale = P.trackScale;
        window.SetProperty(propertyNames.trackScale, String(trackScale));
    }

    artistScale = clamp(
        artistScale,
        FONT_SCALE_MIN,
        getArtistMaxScale()
    );

    const panelScale = clamp(
        Math.max(1, window.Height) / 250,
        0.70,
        2.80
    );

    const trackMaxScale = 30 / (11.0 * panelScale);

    trackScale = clamp(
        trackScale,
        FONT_SCALE_MIN,
        Math.min(FONT_SCALE_MAX, trackMaxScale)
    );

    const changed =
        artistScale !== P.artistScale ||
        albumScale !== P.albumScale ||
        trackScale !== P.trackScale;

    P.artistScale = artistScale;
    P.albumScale = albumScale;
    P.trackScale = trackScale;

    if (changed) {
        rebuildFonts();
        requestFontRepaint('Properties synchronization');
    }
}

function rebuildFontPair(propertyKey) {
    clearTranslucentTextCache();
    const h = Math.max(1, window.Height);
    const scale = clamp(h / 250, 0.70, 2.80);

    if (propertyKey === 'artistScale') {
        const artistSize = clamp(
            17.5 * scale * P.artistScale,
            11,
            52
        );

        fonts.artist = createFont(
            artistSize,
            P.artistWeight,
            P.artistFontName
        );

        return;
    }

    if (propertyKey === 'albumScale') {
        const albumSize = clamp(13.0 * scale * P.albumScale, 9, 36);
        fonts.album = createFont(albumSize, 0);
        return;
    }

    if (propertyKey === 'trackScale') {
        const trackSize = clamp(
            11.0 * scale * P.trackScale,
            8,
            30
        );

        const subtitleScale = P.trackScale * 0.5;

        const subtitleSize = clamp(
            11.0 * scale * subtitleScale,
            6,
            24
        );

        fonts.track = createFont(
            trackSize,
            0
        );

        // Current-track text uses the same font as normal Track text.
        // Reuse the object instead of creating a second identical GDI font.
        fonts.currentTrack = fonts.track;

        fonts.subtitle = createFont(
            subtitleSize,
            0
        );
    }
}

function getFontScaleTarget(x, y) {
    // Header geometry is cached from the same measured rectangles used by
    // on_paint_content(). Artist and Album share one horizontal header line.
    if (fontScaleHeaderRects) {
        const artist = fontScaleHeaderRects.artist;

        if (
            artist &&
            x >= artist.x &&
            x < artist.x + artist.w &&
            y >= artist.y &&
            y < artist.y + artist.h
        ) {
            return 'artistScale';
        }

        const album = fontScaleHeaderRects.album;

        if (
            album &&
            x >= album.x &&
            x < album.x + album.w &&
            y >= album.y &&
            y < album.y + album.h
        ) {
            return 'albumScale';
        }
    }

    // Track/subtitle geometry follows the actual row rectangles and the
    // subtitle state captured while each row was drawn.
    for (let i = 0; i < rowRects.length; i++) {
        const row = rowRects[i];

        if (
            x >= row.x &&
            x < row.x + row.w &&
            y >= row.y &&
            y < row.y + row.h
        ) {
            const titleH = row.subtitle
                ? Math.floor(row.h * 0.61)
                : row.h;

            if (y < row.y + titleH) {
                return 'trackScale';
            }

            if (row.subtitle) {
                const subtitleY = row.y + Math.floor(row.h * 0.56);
                const subtitleH = Math.floor(row.h * 0.42);

                if (
                    y >= subtitleY &&
                    y < subtitleY + subtitleH
                ) {
                    return 'trackScale';
                }
            }
        }
    }

    return null;
}

// Album font scale is independently configurable. Existing installations
// inherit the Artist scale as the default when no Album scale is stored.

// ---------------------------------------------------------------------------
// Built-in Help / Documentation
// ---------------------------------------------------------------------------

const HELP = {
    title: 'SMP Album Visualizer - Help / Documentation',
    sections: [
        {
            title: 'Overview',
            text:
                'Displays album artwork, a blurred artwork-derived background, ' +
                'album and artist information, a track list, playback indicators, ' +
                'a track-count badge and an eight-band simulated RTA-style animation.'
        },
        {
            title: 'Artwork',
            text:
                'Left-clicking the artwork centers the currently playing track ' +
                'in this panel\'s track list. Artwork corner radius applies to the ' +
                'cover only. Embedded artwork is preferred; configured fallback ' +
                'artwork and NO COVER text are used when appropriate.'
        },
        {
            title: 'Track List',
            text:
                'Tracks display a number, title and optional subtitle/tag line. ' +
                'Hovering updates the hover indicator. Hover over a track row to ' +
                'view information from FORMATS | Track tooltip format. Long text ' +
                'wraps in a tooltip drawn inside this panel; title-format color codes ' +
                'are omitted. The tooltip stays within the panel edges; exceptionally ' +
                'long text is shortened if the panel is too small to fit it. ' +
                'Tooltips appear after a brief hover during playback, pause or stop. ' +
                'Double-clicking a displayed ' +
                'track plays it. Right-clicking within the track list retains the ' +
                'normal foobar2000 track context menu.'
        },
        {
            title: 'Keyboard Navigation',
            text:
                'Click empty panel space to give this panel keyboard focus. ' +
                'Up and Down scroll one track row. Page Up and Page Down scroll ' +
                'one screen with one overlapping row (at least one row per press). ' +
                'Home shows the beginning; End shows the last page. Holding a key ' +
                'uses normal keyboard repeat and stops at the list boundaries. ' +
                'These controls scroll only; they do not select or play tracks. ' +
                'Ctrl, Alt and Shift combinations are ignored, as is navigation ' +
                'during panel dialog holds or popup menus. foobar2000 shortcuts ' +
                'can take priority before a key reaches the panel; check shortcut ' +
                'assignments if a key does not reach it. Scrolling clears hover ' +
                'and tooltip state; move the pointer again to establish a new hover. ' +
                'Automatic current-track centering still applies on track changes.'
        },
        {
            title: 'Track Tooltip Format',
            text:
                'FORMATS | Track tooltip format controls the entire tooltip independently ' +
                'of the track title, subtitle format and subtitle visibility. The default ' +
                'shows Artist, Genre, Date and Composer when those fields are available. ' +
                'Use any foobar2000 title-format expression and custom tags. For example: ' +
                '[Artist: %artist%]$char(10)[Genre: %genre%]$char(10)' +
                '[Date: %date%]$char(10)[Composer: %composer%]. ' +
                '$char(10) inserts a line break. Square brackets hide optional fields; ' +
                'empty lines and standalone missing-value markers are removed. The format ' +
                'is evaluated for the hovered track, not necessarily the playing track. ' +
                'An empty property disables tooltips; an empty result shows no tooltip. ' +
                'Changes take effect after Properties closes, without restarting. ' +
                'Compilation/evaluation errors suppress the tooltip and are logged once ' +
                'per format change; the saved expression is retained for correction.'
        },
        {
            title: 'Subtitle',
            text:
                'When TRACK | Show subtitle/tag line is enabled, FORMATS | Subtitle ' +
                'title format determines the secondary line. Its default is ' +
                '%subtitle%, but any foobar2000 title-format expression may be used, ' +
                'such as %genre%, %date%, %style% or a conditional expression.'
        },
        {
            title: 'Title-format Performance',
            text:
                'Metadata-based headings and track text are reused between repaints. ' +
                'Track changes and metadata notifications refresh the saved text. ' +
                'Expressions with unrecognized fields or functions remain live. ' +
                'No additional Property or setup is required.'
        },
        {
            title: 'Frequency Bars',
            text:
                'Eight simulated frequency bands provide an RTA-style display. ' +
                'Bass and mid-bass have greater apparent height/energy, while ' +
                'movement becomes faster toward the treble. The highest two bands ' +
                'can occasionally produce short transient peaks to suggest cymbal ' +
                'crashes. This is a visual simulation, not a true audio FFT analyzer.'
        },
        {
            title: 'Animation',
            text:
                'Frequency-bar animation can be enabled or disabled. It runs only ' +
                'while playback is active; pausing or stopping playback freezes the ' +
                'bars. The timer interval controls update frequency. Very small timer ' +
                'intervals update the simulation rapidly, while repainting is throttled ' +
                'and limited to the small EQ-bar rectangle to protect mouse/menu ' +
                'responsiveness. Mouse movement and ordinary panel repainting do not ' +
                'advance the animation.'
        },
        {
            title: 'Background',
            text:
                'The panel background is derived from the album artwork and can be ' +
                'blurred, tinted and darkened. BACKGROUND | Animate dark overlay adds ' +
                'a very slow, subtle breathing effect by varying the dark overlay alpha ' +
                'while playback is active. The configured Background dark overlay value ' +
                'remains unchanged. There is no panel-wide corner-radius setting and no ' +
                'background top/bottom gradient Property.'
        },
        {
            title: 'Properties',
            text:
                'Properties are pseudo-categorized as ANIMATION, ARTWORK, BACKGROUND, ' +
                'COLORS, FONTS, FORMATS, LAYOUT, NAVIGATION, TEXT and TRACK. The ' +
                'current EQ/frequency timer default is 40 ms, artwork corner radius ' +
                'default is 0.04, and Background overlay animation is enabled by ' +
                'default. Hold Ctrl and rotate the mouse wheel over Artist or Album ' +
                'text to change that font by 0.1, or over Track or Subtitle text ' +
                'to change both together by 0.1. Subtitle text is sized internally at ' +
                'one-half of the Track scale; the shared scale range is 0.5 through 2.0. ' +
                'Font adjustments are saved after a short delay, including when you ' +
                'switch text areas quickly, or immediately before a script unload.'
        },
        {
            title: 'Dialogs and Animation',
            text:
                'Opening Panel properties or Configure temporarily holds panel ' +
                'animations while music playback continues. Animation resumes ' +
                'when focus returns to the panel. Saving settings may reload the ' +
                'script and restore animation directly. If focus is not restored, ' +
                'click empty panel space or choose Resume animations from the ' +
                'panel context menu. The command appears only while held. Pending ' +
                'font adjustments are saved before the dialog request.'
        },
        {
            title: 'Context Menu',
            text:
                'Right-clicking a track retains the normal foobar2000 track menu. ' +
                'Right-clicking elsewhere opens the Help / Resources menu. Its first ' +
                'item is Help / Documentation, followed by external documentation ' +
                'links and panel commands including Reload, Open component folder, ' +
                'Panel properties and Configure.'
        },
        {
            title: 'Help / Documentation',
            text:
                'This guide opens in a searchable HTML dialog rendered by Spider Monkey Panel. ' +
                'Select a topic from Contents, or enter text in Search documentation to filter ' +
                'matching sections. Clear search restores all topics. Text and examples can be ' +
                'selected and copied; the window can be resized. Panel animations and track ' +
                'tooltips are held while the modal guide is open; music continues. ' +
                'If the HTML dialog cannot open, the original plain-text guide is displayed. ' +
                'No external Markdown viewer, browser or other program is required.'
        }
    ]
};

// Escape documentation as text, including literal TF syntax and command URLs.
// Keep HTML source ASCII-safe where possible, including the Unicode bullet.
function escapeHelpHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/[^\x00-\x7f]/g, function (ch) {
            return '&#' + ch.charCodeAt(0) + ';';
        });
}

function showTextHelp() {
    const text = HELP.sections.map(function (section) {
        return section.title.toUpperCase() + '\n' + section.text;
    }).join('\n\n');
    fb.ShowPopupMessage(text, HELP.title);
}

function buildHelpHtml() {
    const navigation = HELP.sections.map(function (section, index) {
        return '<li id="nav-' + index + '"><a href="#section-' + index +
            '" onclick="return goToSection(' + index + ');">' +
            escapeHelpHtml(section.title) + '</a></li>';
    }).join('');

    const content = HELP.sections.map(function (section, index) {
        const paragraphs = section.text.split('\n').map(function (line) {
            if (!line)
                return '<div class="space"></div>';
            // Render standalone command examples distinctly, without changing
            // their text or making the commands executable or clickable.
            const isCommand = /^(?:https?:\/\/|URL(?:ENC)?\||EXE\||CONTEXT\||MENU\||Mp3tag\.exe\s|Example: \$rgb)/i.test(line);
            return '<div class="' + (isCommand ? 'code' : 'paragraph') + '">' +
                escapeHelpHtml(line) + '</div>';
        }).join('');

        return '<div class="help-section" id="section-' + index + '">' +
            '<h2>' + escapeHelpHtml(section.title) + '</h2>' +
            '<div class="section-text">' + paragraphs + '</div></div>';
    }).join('');

    // The dialog runs in the installed Internet Explorer engine, not SMP's
    // SpiderMonkey engine. Use ordinary CSS and ES5-compatible browser JS.
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta charset="UTF-8">
<title>${escapeHelpHtml(HELP.title)}</title>
<style>
html, body { height: 100%; margin: 0; padding: 0; }
body { font: 13px/1.55 "Segoe UI", Arial, sans-serif; color: #28313b; background: #fff; }
#header { position: absolute; top: 0; left: 0; right: 0; height: 58px; padding: 0 18px; background: #26374b; color: #fff; }
#header h1 { font-size: 19px; font-weight: normal; line-height: 58px; margin: 0; }
#navigation { position: absolute; top: 58px; bottom: 44px; left: 0; width: 226px; overflow: auto; background: #f3f5f7; border-right: 1px solid #d7dfe6; }
#navigation h2 { color: #4a5b6b; font-size: 12px; text-transform: uppercase; font-weight: bold; margin: 16px 14px 8px; }
#navigation ul { list-style: none; margin: 0; padding: 0 8px 16px; }
#navigation a { display: block; color: #31475c; text-decoration: none; padding: 7px 9px; border: 1px solid transparent; }
#navigation a:hover, #navigation a:focus { background: #fff; border-color: #c8d5df; text-decoration: underline; }
#search-tools { margin: 14px; }
#search-tools label { display: block; color: #4a5b6b; font-size: 12px; font-weight: bold; margin: 0 0 5px; }
#help-search { display: block; box-sizing: border-box; width: 100%; height: 29px; padding: 4px 6px; margin: 0 0 6px; font: inherit; border: 1px solid #b7c5d0; background: #fff; color: #28313b; }
button { font: inherit; cursor: pointer; padding: 4px 12px; border: 1px solid #aebbc6; background: #fff; color: #25394c; }
button:hover, button:focus { background: #e3ebf1; }
#main { position: absolute; top: 58px; bottom: 44px; left: 227px; right: 0; overflow: auto; padding: 0 22px 24px; }
.help-section { padding: 14px 0 18px; }
.help-section h2 { font-size: 18px; font-weight: normal; color: #294a67; margin: 0 0 12px; padding: 0 0 6px; border-bottom: 1px solid #d9e2e9; }
.paragraph { margin: 0 0 8px; white-space: pre-wrap; word-wrap: break-word; }
.code { margin: 6px 0 10px; padding: 8px 10px; color: #263c52; background: #f0f4f7; border-left: 3px solid #829cb3; font: 12px/1.5 Consolas, "Courier New", monospace; white-space: pre-wrap; word-wrap: break-word; }
.space { height: 7px; }
#no-results { display: none; margin: 24px 0; color: #657585; }
#footer { position: absolute; bottom: 0; left: 0; right: 0; height: 43px; border-top: 1px solid #d7dfe6; background: #f3f5f7; }
#status { position: absolute; top: 12px; left: 15px; right: 95px; color: #4a5b6b; font-size: 12px; }
#close-help { position: absolute; top: 7px; right: 13px; }
@media screen and (max-width: 660px) {
    #header h1 { font-size: 16px; }
    #navigation { width: 180px; }
    #main { left: 181px; padding-left: 14px; padding-right: 14px; }
}
@media screen and (max-width: 430px) {
    #navigation { width: auto; right: 0; height: 180px; bottom: auto; border-right: 0; border-bottom: 1px solid #d7dfe6; }
    #main { top: 239px; left: 0; }
    #header h1 { font-size: 14px; }
}
</style>
</head>
<body>
<div id="header"><h1>${escapeHelpHtml(HELP.title)}</h1></div>
<div id="navigation">
    <div id="search-tools" style="display:none">
        <label for="help-search">Search documentation</label>
        <input type="text" id="help-search" autocomplete="off">
        <button type="button" id="clear-search">Clear search</button>
    </div>
    <h2>Contents</h2>
    <ul>${navigation}</ul>
</div>
<div id="main">
    <div id="no-results">No matching sections. Try a different word or clear the search.</div>
    ${content}
</div>
<div id="footer">
    <span id="status">${HELP.sections.length} sections</span>
    <button type="button" id="close-help" onclick="window.close();">Close</button>
</div>
<script type="text/javascript">
(function () {
    var count = ${HELP.sections.length};
    var search = document.getElementById('help-search');
    var main = document.getElementById('main');
    var sections = [];
    var links = [];
    var texts = [];
    var i;
    function setText(element, value) {
        if (typeof element.textContent !== 'undefined') {
            element.textContent = value;
        } else {
            element.innerText = value;
        }
    }
    // Cache the original text before hiding sections; IE innerText can differ
    // for hidden elements. No external libraries or network requests.
    for (i = 0; i < count; i++) {
        sections[i] = document.getElementById('section-' + i);
        links[i] = document.getElementById('nav-' + i);
        texts[i] = (sections[i].textContent || sections[i].innerText || '').toLowerCase();
    }
    function filterSections() {
        var query = search.value.replace(/^\\s+|\\s+$/g, '').toLowerCase();
        var matches = 0;
        var n;
        for (n = 0; n < count; n++) {
            var show = !query || texts[n].indexOf(query) !== -1;
            sections[n].style.display = show ? '' : 'none';
            links[n].style.display = show ? '' : 'none';
            if (show) matches++;
        }
        document.getElementById('no-results').style.display = matches ? 'none' : 'block';
        setText(document.getElementById('status'), query ?
            matches + ' of ' + count + ' sections' : count + ' sections');
        main.scrollTop = 0;
    }
    window.goToSection = function (index) {
        if (!sections[index]) return true;
        main.scrollTop = sections[index].offsetTop;
        return false;
    };
    search.onkeyup = filterSections;
    search.oninput = filterSections;
    search.onchange = filterSections;
    document.getElementById('clear-search').onclick = function () {
        search.value = '';
        filterSections();
        search.focus();
    };
    document.getElementById('search-tools').style.display = 'block';
}());
</script>
</body>
</html>`;
}

function showHelp() {
    resetTrackTooltip();

    // This panel has its own animation and tooltip timers. Reuse the existing
    // dialog hold while ShowHtmlDialog (or its text fallback) is modal. Do not
    // release a hold that was already active before opening Help.
    const wasHeld = dialogAnimationHold;
    const wasActive = panelDialogActive;
    panelDialogActive = true;

    try {
        if (!wasHeld) {
            holdPanelForDialog();
            flushFontScaleSave();
        }

        withTrackTooltipSuspended(function () {
            try {
                utils.ShowHtmlDialog(0, buildHelpHtml(), {
                    width: 900,
                    height: 700,
                    center: true,
                    resizable: true,
                    selection: true,
                    context_menu: true,
                    scroll: true
                });
            } catch (e) {
                debugLog('HTML help unavailable: ' + e);
                showTextHelp();
            }
        });
    } catch (e) {
        // Help remains non-destructive if the host does not expose the method.
        debugLog('Help dialog error: ' + e);
    } finally {
        panelDialogActive = wasActive;
        if (!wasHeld && dialogAnimationHold) {
            resumePanelAfterDialog();
        }
    }
}

function on_paint_content(gr) {
    if (fontsDirty) {
        rebuildFonts();
    }

    const L = getLayout(gr);

    rowRects = [];

    // Full-panel background derived from the current album artwork.
    // It is heavily blurred so the artwork provides the colour/atmosphere
    // without competing with the readable foreground content.
    rebuildBlurredBackground();

    if (blurredBackground) {
        gr.SetInterpolationMode(7);
        gr.DrawImage(
            blurredBackground,
            -1,
            -1,
            L.w + 2,
            L.h + 2,
            0,
            0,
            blurredBackground.Width,
            blurredBackground.Height,
            0,
            255
        );

        // Darken the blurred art to reproduce the subdued SMP visualizer
        // background and maintain text contrast.
        gr.FillSolidRect(
            -1,
            -1,
            L.w + 2,
            L.h + 2,
            getAnimatedBackgroundOverlay()
        );

        // Very subtle cool/purple veil.
        gr.FillSolidRect(
            -1,
            -1,
            L.w + 2,
            L.h + 2,
            P.bgGlow
        );

        // Floating lights stay on the blurred wallpaper layer, behind
        // the artwork and all foreground text.
        drawFloatingLights(gr, L.w, L.h);
    } else {
        // Fallback while artwork is loading.
        gr.FillGradRect(
            -1,
            -1,
            L.w + 2,
            L.h + 2,
            90,
            RGBA(25, 25, 31, 255),RGBA(10, 10, 14, 255));
    }

    if (
        !nowPlaying &&
        (!albumTracks || albumTracks.Count === 0)
    ) {
        drawText(
            gr,
            'Nothing is playing',
            fonts.album,
            P.mutedText,
            L.margin,
            0,
            L.w - L.margin * 2,
            L.h,
            DT_LEFT |
            DT_VCENTER |
            DT_SINGLELINE |
            DT_NOPREFIX
        );

        return;
    }

    // -------------------------------------------------------------------------
    // Header
    // -------------------------------------------------------------------------

    // The header is intentionally independent of the track-list/artwork split.
    // Artist and Album can therefore use the full panel width.  The cover does
    // not truncate the header; only the actual right edge of the panel does.
    const headerX = Math.max(
        L.margin,
        Math.round(L.w * P.headerLeftMargin)
    );

    const headerW = Math.max(
        40,
        L.w - headerX - L.margin
    );

    const artistUpper = albumArtist.toUpperCase();

    // Artist gets its own full-width drawing rectangle.  Its font is large
    // and bold; DT_END_ELLIPSIS handles only genuine panel-edge overflow.
    drawFormattedTrackTitle(
        gr,
        artistUpper,
        fonts.artist,
        P.artistText,
        headerX,
        Math.round(L.margin * 0.15),
        headerW,
        L.headerH,
        DT_LEFT |
        DT_VCENTER |
        DT_SINGLELINE |
        DT_END_ELLIPSIS |
        DT_NOPREFIX
    );

    // Album title is drawn immediately after the artist on the same line.
    // Measure the actual artist text so the title follows it naturally.
    const artistMeasured = textWidth(
        gr,
        artistUpper,
        fonts.artist
    );

    const titleX = Math.min(
        headerX + artistMeasured + Math.max(2, P.albumTitleGap),
        headerX + headerW - 20
    );

    const titleW = Math.max(
        20,
        headerX + headerW - titleX
    );

    // Cache the actual header text rectangles for Ctrl + mouse-wheel hit
    // testing. Artist and Album are on the same horizontal line.
    fontScaleHeaderRects = {
        artist: {
            x: headerX,
            y: Math.round(L.margin * 0.15),
            w: Math.min(artistMeasured, headerW),
            h: L.headerH
        },
        album: {
            x: titleX,
            y: Math.round(L.margin * 0.15),
            w: titleW,
            h: L.headerH
        }
    };

    let titleWithFormat = albumTitle;

    try {
        titleWithFormat = evalTF(
            albumTitleTF,
            nowPlaying,
            ''
        );

        if (!titleWithFormat) {
            titleWithFormat = albumTitle;
        }
    } catch (e) {
        titleWithFormat = albumTitle;
    }

    // Keep Artist and Album in the same header text rectangle.  With
    // DT_VCENTER this gives the two font faces a common visual center; the
    // previous font-height-based positioning pushed the larger album font
    // below the Artist baseline.
    drawFormattedTrackTitle(
        gr,
        titleWithFormat,
        fonts.album,
        P.albumText,
        titleX,
        Math.round(L.margin * 0.15),
        titleW,
        L.headerH,
        DT_LEFT |
        DT_VCENTER |
        DT_SINGLELINE |
        DT_END_ELLIPSIS |
        DT_NOPREFIX
    );

    // -------------------------------------------------------------------------
    // Artwork
    // -------------------------------------------------------------------------

    try {
        gr.FillRoundRect(
            L.artX,
            L.artY,
            L.artSize,
            L.artSize,
            L.artRadius,
            L.artRadius,
            RGBA(0, 0, 0, 70)
        );
    } catch (e) {
        gr.FillSolidRect(
            L.artX,
            L.artY,
            L.artSize,
            L.artSize,
            RGBA(0, 0, 0, 70)
        );
    }

    if (artwork) {
        const roundedArtwork = getRoundedArtwork(
            L.artSize,
            L.artRadius
        );

        if (roundedArtwork) {
            gr.DrawImage(
                roundedArtwork,
                L.artX,
                L.artY,
                L.artSize,
                L.artSize,
                0,
                0,
                L.artSize,
                L.artSize,
                0,
                255
            );
        } else {
            // Fall back to the normal artwork path if masking fails.
            drawArtwork(
                gr,
                artwork,
                L.artX,
                L.artY,
                L.artSize,
                255
            );
        }
    } else {
        drawText(
            gr,
            'NO ART',
            fonts.album,
            P.mutedText,
            L.artX,
            L.artY,
            L.artSize,
            L.artSize,
            DT_CENTER |
            DT_VCENTER |
            DT_SINGLELINE |
            DT_NOPREFIX
        );
    }

    try {
        gr.DrawRoundRect(
            L.artX,
            L.artY,
            L.artSize - 1,
            L.artSize - 1,
            L.artRadius,
            L.artRadius,
            1,
            P.artworkBorder
        );
    } catch (e2) {
        // Ignore.
    }

    // -------------------------------------------------------------------------
    // Album track-count badge
    // -------------------------------------------------------------------------

    if (
        P.showTrackCountBadge &&
        albumTracks &&
        albumTracks.Count > 0
    ) {
        const badgeText = String(
            albumTracks.Count
        ) + ' tracks';

        // Reuse the shared GDI font cache.  These fonts used to be created
        // directly on every paint, which can exhaust GDI font resources when
        // the animation causes frequent repaints.
        const badgeFont = createFont(
            Math.max(
                10,
                Math.round(
                    Math.min(L.w, L.h) * 0.025
                )
            ),
            1,
            'Roboto'
        );

        const badgeIconFont = createFont(
            Math.max(
                12,
                Math.round(
                    Math.min(L.w, L.h) * 0.030
                )
            ),
            0,
            'Segoe Fluent Icons'
        );

        const badgeH = Math.max(
            22,
            Math.round(L.h * 0.045)
        );

        const badgeTextW = gr.MeasureString
            ? gr.MeasureString(
                badgeText,
                badgeFont,
                0,
                0,
                300,
                badgeH
            ).Width
            : Math.round(L.w * 0.11);

        const badgeIconW = Math.max(
            18,
            Math.round(L.w * 0.024)
        );

        const badgePad = Math.max(
            8,
            Math.round(L.w * 0.009)
        );

        const badgeW =
            badgePad * 2 +
            badgeIconW +
            5 +
            Math.max(
                45,
                badgeTextW
            );

        // Match the artwork's right margin exactly: use the same
        // track-list margin that positions the cover's right edge.
        const badgeRightMargin = Math.max(
            L.margin,
            Math.round(
                L.w * P.trackListLeftMargin
            )
        );

        const badgeX =
            L.w -
            badgeRightMargin -
            badgeW;

        const badgeY =
            L.h -
            L.margin -
            badgeH;

        try {
            gr.FillRoundRect(
                badgeX,
                badgeY,
                badgeW,
                badgeH,
                badgeH / 2,
                badgeH / 2,
                RGBA(0, 0, 0, 105)
            );
        } catch (e) {
            gr.FillSolidRect(
                badgeX,
                badgeY,
                badgeW,
                badgeH,
                RGBA(0, 0, 0, 105)
            );
        }

        if (badgeIconFont) {
            gr.GdiDrawText(
                '\uE93C',
                badgeIconFont,
                P.mutedText,
                badgeX + badgePad,
                badgeY,
                badgeIconW,
                badgeH,
                DT_CENTER |
                DT_VCENTER |
                DT_SINGLELINE |
                DT_NOPREFIX
            );
        }

        gr.GdiDrawText(
            badgeText,
            badgeFont,
            P.mutedText,
            badgeX +
                badgePad +
                badgeIconW +
                5,
            badgeY,
            badgeW -
                badgePad * 2 -
                badgeIconW -
                5,
            badgeH,
            DT_LEFT |
            DT_VCENTER |
            DT_SINGLELINE |
            DT_END_ELLIPSIS |
            DT_NOPREFIX
        );
    }

    // -------------------------------------------------------------------------
    // Track list
    // -------------------------------------------------------------------------

    const maxOffset = Math.max(
        0,
        albumTracks.Count - L.visibleRows
    );

    scrollOffset = clamp(
        scrollOffset,
        0,
        maxOffset
    );

    for (
        let index = scrollOffset;
        index < albumTracks.Count;
        index++
    ) {
        const visible = index - scrollOffset;

        const y =
            L.listY +
            visible * L.rowH;

        if (y >= L.listBottom) break;

        const handle = albumTracks[index];

        let title = '';

        try {
            title = evalTF(trackTitleTF, handle, '');

            if (!title) {
                title = evalTF(TF.title, handle, 'Unknown Title');
            }
        } catch (e) {
            title = evalTF(TF.title, handle, 'Unknown Title');
        }

        let subtitle = '';

        if (P.showSubtitles) {
            subtitle = evalTF(
                TF.subtitle,
                handle,
                ''
            );

            if (
                subtitle === '?' ||
                subtitle === '[?]' ||
                subtitle.toLowerCase() === 'unknown'
            ) {
                subtitle = '';
            }
        }

        const trackNo = evalTF(
            TF.track,
            handle,
            ''
        );

        const number =
            trackNo ||
            String(index + 1);

        const isCurrent = sameHandle(
            handle,
            nowPlaying
        );

        const isHovered =
            index === hoveredTrack;

        rowRects.push({
            index: index,
            x: L.listX,
            y: y,
            w: L.listW,
            h: L.rowH,
            subtitle: !!subtitle,
            tooltipBottom: Math.min(y + L.rowH, L.listBottom)
        });

        // Current-track strip.
        if (isCurrent) {
            try {
                // Transparent left-to-right gradient.  The stronger left
                // edge fades smoothly into the blurred-art background.
                gr.FillGradRect(
                    0,
                    y,
                    L.artX,
                    L.rowH,
                    0,
                    getGradientColour(
                        P.currentTrackBackgroundColor,
                        155,
                        0
                    ),
                    getGradientColour(
                        P.currentTrackBackgroundColor,
                        0,
                        1
                    )
                );

                // Small bright leading edge.
                if (trackIndicatorBlink) {
                    gr.FillSolidRect(
                        0,
                        y,
                        Math.max(3, Math.round(L.w * 0.003)),
                        L.rowH,
                        P.artistText
                    );
                }
            } catch (e) {
                gr.FillSolidRect(
                    0,
                    y,
                    L.artX,
                    L.rowH,
                    getGradientColour(
                        P.currentTrackBackgroundColor,
                        155,
                        0
                    )
                );
            }
        } else if (isHovered) {
            try {
                gr.FillGradRect(
                    0,
                    y,
                    L.artX,
                    L.rowH,
                    0,
                    getGradientColour(
                        P.hoverBackgroundColor,
                        70,
                        1
                    ),
                    getGradientColour(
                        P.hoverBackgroundColor,
                        0,
                        2
                    )
                );
            } catch (e2) {
                gr.FillSolidRect(
                    0,
                    y,
                    L.artX,
                    L.rowH,
                    getGradientColour(
                        P.hoverBackgroundColor,
                        70,
                        1
                    )
                );
            }
        }

        // Keep the track-title area large enough for the actual Track font.
        // The fixed 61% split is compact at the default scale, but can leave
        // descenders clipped as the Track font approaches its maximum size.
        // Use a small font-size-based floor rather than increasing every row.
        const titleH = subtitle
            ? Math.max(
                Math.floor(L.rowH * 0.61),
                Math.ceil(L.trackFontSize + 4)
            )
            : L.rowH;

        // Track number.
        drawText(
            gr,
            String(number).padStart(2, '0'),
            fonts.track,
            P.trackNumberText,
            L.listX,
            y,
            L.numberW,
            titleH,
            DT_LEFT |
            DT_VCENTER |
            DT_SINGLELINE |
            DT_NOPREFIX
        );

        // Track title.
        const titleX =
            L.listX +
            L.numberW;

        const titleW =
            L.listW -
            (titleX - L.listX);

        // Reserve a small area at the right side of the current row for
        // the animated EQ bars.  Only the playing track loses title width;
        // other tracks retain the full available width.
        const frequencyW = Math.max(
            38,
            Math.min(
                58,
                Math.round(L.w * 0.050)
            )
        );

        const frequencyGap = Math.max(
            8,
            Math.round(L.w * 0.008)
        );

        const showFrequency =
            P.showFrequencyBars &&
            isCurrent &&
            fb.IsPlaying;

        const textW = showFrequency
            ? Math.max(
                20,
                titleW -
                frequencyW -
                frequencyGap
            )
            : titleW;

        drawFormattedTrackTitle(
            gr,
            title,
            fonts.track,
            P.fontText,
            titleX,
            y,
            textW,
            titleH,
            DT_LEFT |
            DT_VCENTER |
            DT_SINGLELINE |
            DT_END_ELLIPSIS |
            DT_NOPREFIX
        );

        if (showFrequency) {
            drawFrequencyBars(
                gr,
                L.artX -
                    frequencyW -
                    Math.max(
                        6,
                        Math.round(L.w * 0.010)
                    ),
                y +
                    Math.max(
                        3,
                        Math.round(L.rowH * 0.10)
                    ),
                frequencyW,
                Math.max(
                    7,
                    Math.round(
                        L.rowH * 0.52
                    )
                )
            );
        }

        // Subtitle / bracketed description.
        if (subtitle) {
            const subtitleText =
                subtitle;

            drawFormattedTrackTitle(
                gr,
                subtitleText,
                fonts.subtitle,
                P.subtitleText,
                titleX,
                y + Math.floor(L.rowH * 0.56),
                textW,
                Math.floor(L.rowH * 0.42),
                DT_LEFT |
                DT_VCENTER |
                DT_SINGLELINE |
                DT_END_ELLIPSIS |
                DT_NOPREFIX
            );
        }
    }
}

// -----------------------------------------------------------------------------
// Mouse
// -----------------------------------------------------------------------------

function trackAt(x, y) {
    for (let i = 0; i < rowRects.length; i++) {
        const r = rowRects[i];

        if (
            x >= r.x &&
            x <= r.x + r.w &&
            y >= r.y &&
            y <= r.y + r.h
        ) {
            return r.index;
        }
    }

    return -1;
}


function on_paint(gr) {
    on_paint_content(gr);
    drawTrackTooltip(gr);
}

// Keyboard input is delivered by SMP while this panel has focus. Leave modified
// shortcuts to the host and do not navigate while a popup/dialog owns input.
function on_key_down(vkey) {
    if (vkey !== 0x26 && vkey !== 0x28 && vkey !== 0x21 &&
        vkey !== 0x22 && vkey !== 0x24 && vkey !== 0x23) return;
    if (dialogAnimationHold || popupMenuActive || trackTooltipSuspended ||
        utils.IsKeyPressed(0x10) || utils.IsKeyPressed(0x11) ||
        utils.IsKeyPressed(0x12)) return;
    if (!albumTracks || albumTracks.Count === 0 ||
        window.Width <= 0 || window.Height <= 0) return;

    const L = getLayout();
    if (L.visibleRows <= 0) return;
    const maxOffset = Math.max(0, albumTracks.Count - L.visibleRows);
    const pageRows = Math.max(1, L.visibleRows - 1);
    let nextOffset = scrollOffset;

    switch (vkey) {
        case 0x26: nextOffset--; break; // Up: one row
        case 0x28: nextOffset++; break; // Down: one row
        case 0x21: nextOffset -= pageRows; break; // Page Up
        case 0x22: nextOffset += pageRows; break; // Page Down
        case 0x24: nextOffset = 0; break; // Home
        case 0x23: nextOffset = maxOffset; break; // End
    }

    nextOffset = clamp(nextOffset, 0, maxOffset);
    if (nextOffset === scrollOffset) return;
    scrollOffset = nextOffset;
    invalidateTrackTooltipRows();
    hoveredTrack = -1;
    window.SetCursor(IDC_ARROW);
    window.Repaint();
}

function on_mouse_wheel(step) {
    resetTrackTooltip();
    // Ctrl + wheel adjusts the font area currently under the pointer.
    // Without Ctrl, preserve the original track-list wheel behavior.
    if (utils.IsKeyPressed(0x11)) { // VK_CONTROL
        const propertyKey = getFontScaleTarget(mouseX, mouseY);

        if (propertyKey) {
            debugLog('Ctrl+wheel: target=' + propertyKey + ' step=' + step + ' mouse=' + mouseX + ',' + mouseY);
            adjustFontScale(
                propertyKey,
                step > 0 ? FONT_SCALE_STEP : -FONT_SCALE_STEP
            );
        }

        // Ctrl + wheel is reserved for font scaling. Do not fall through to
        // playlist scrolling, even when the scale is already at its limit.
        return;
    }

    if (!albumTracks || albumTracks.Count === 0) {
        return;
    }

    const L = getLayout();

    const maxOffset = Math.max(
        0,
        albumTracks.Count - L.visibleRows
    );

    const old = scrollOffset;

    scrollOffset +=
        step > 0
            ? -P.wheelRows
            : P.wheelRows;

    scrollOffset = clamp(
        scrollOffset,
        0,
        maxOffset
    );

    if (old !== scrollOffset) {
        invalidateTrackTooltipRows();
        window.Repaint();
    }
}

let mouseX = 0;
let mouseY = 0;

function on_mouse_move(x, y) {
    mouseX = x;
    mouseY = y;

    const index = trackAt(x, y);
    updateTrackTooltip(index, x, y);

    if (index !== hoveredTrack) {
        hoveredTrack = index;

        window.SetCursor(
            index >= 0
                ? IDC_HAND
                : IDC_ARROW
        );

        window.Repaint();
    }
}

function on_mouse_leave() {
    resetTrackTooltip();
    if (hoveredTrack !== -1) {
        hoveredTrack = -1;
        window.SetCursor(IDC_ARROW);
        window.Repaint();
    }
}


// -----------------------------------------------------------------------------
// Playback
// -----------------------------------------------------------------------------

function playTrack(handle) {
    if (!handle) return;

    // Try direct context playback first.
    try {
        if (
            fb.RunContextCommandWithMetadb(
                'Play',
                handle,
                8
            )
        ) {
            return;
        }
    } catch (e) {
        // Continue with playlist fallback.
    }

    // Playlist fallback.
    try {
        const ap = plman.ActivePlaylist;

        if (ap < 0) return;

        const items =
            plman.GetPlaylistItems(ap);

        for (let i = 0; i < items.Count; i++) {
            if (sameHandle(items[i], handle)) {
                plman.SetPlaylistSelectionSingle(
                    ap,
                    i,
                    true
                );

                plman.SetPlaylistFocusItem(
                    ap,
                    i
                );

                plman.ExecutePlaylistDefaultAction(
                    ap,
                    i
                );

                return;
            }
        }
    } catch (e2) {
        // Nothing else to do.
    }
}

function on_mouse_lbtn_up(x, y, mask) {
    resumeDialogOnPanelClick();
    const L = getLayout();

    // Clicking the album artwork centers the current playing track
    // in this panel's track list.
    if (
        x >= L.artX &&
        x <= L.artX + L.artSize &&
        y >= L.artY &&
        y <= L.artY + L.artSize
    ) {
        centerCurrentTrack();
        window.Repaint();
        return true;
    }

    return false;
}


function on_mouse_lbtn_dblclk(x, y) {
    resetTrackTooltip();
    const index = trackAt(x, y);

    if (
        index >= 0 &&
        index < albumTracks.Count
    ) {
        playTrack(albumTracks[index]);
    }
}

// -----------------------------------------------------------------------------
// Context menu
// -----------------------------------------------------------------------------


const helpLinks = [
    [
        'Spider Monkey Panel Documentation',
        'https://theqwertiest.github.io/foo_spider_monkey_panel/assets/generated_files/docs/html/index.html'
    ],
    [
        'Title Formatting Reference',
        'https://wiki.hydrogenaud.io/index.php?title=Foobar2000:Title_Formatting_Reference'
    ],
    [
        'Query Syntax',
        'https://wiki.hydrogenaud.io/index.php?title=Foobar2000:Query_syntax'
    ],
    [
        'Homepage',
        'https://www.foobar2000.org/'
    ],
    [
        'Components',
        'https://www.foobar2000.org/components'
    ],
    [
        'Wiki',
        'https://wiki.hydrogenaud.io/index.php?title=Foobar2000:Foobar2000'
    ],
    [
        'Forums',
        'https://hydrogenaud.io/index.php/board,28.0.html'
    ]
];

function runHelpLink(url) {
    try {
        const shell = new ActiveXObject(
            'Shell.Application'
        );

        shell.ShellExecute(
            url,
            '',
            '',
            'open',
            1
        );
    } catch (e) {
        // Keep the menu harmless if URL launching is unavailable.
    }
}

let panelDialogTimer = null;
let panelDialogActive = false;

function queuePanelDialog(kind) {
    if (panelDialogTimer !== null || panelDialogActive) return;
    panelDialogTimer = window.SetTimeout(function () {
        panelDialogTimer = null;
        panelDialogActive = true;
        try {
            if (kind === 'Properties') showPanelProperties();
            else showPanelConfigure();
        } finally {
            panelDialogActive = false;
        }
    }, 1);
}

// A native dialog request can return before its window appears. Hold
// animation until focus returns to the panel or the user clicks the panel.
let dialogAnimationHold = false;
let dialogTooltipWasSuspended = false;
let dialogPanelLostFocus = false;

function holdPanelForDialog() {
    if (!dialogAnimationHold) {
        dialogTooltipWasSuspended = trackTooltipSuspended;
        dialogAnimationHold = true;
    }
    dialogPanelLostFocus = false;
    trackTooltipSuspended = true;
    resetTrackTooltip(false);
    stopFrequencyAnimation();
    stopTrackIndicatorBlink();
    stopBackgroundOverlayAnimation();
    stopFloatingLightsAnimation();
    if (fontRepaintTimer) {
        window.ClearTimeout(fontRepaintTimer);
        fontRepaintTimer = null;
    }
}

function resumePanelAfterDialog() {
    if (!dialogAnimationHold) return;
    // Resume only on observed panel return, an explicit panel click, or
    // the fallback menu command; native request return alone is insufficient.
    syncFontScalesFromProperties();
    syncFloatingLightProperties();
    syncTrackTooltipFormat();
    trackTooltipSuspended = dialogTooltipWasSuspended;
    dialogAnimationHold = false;
    dialogPanelLostFocus = false;
    if (fb.IsPlaying && !fb.IsPaused) {
        startTrackIndicatorBlink();
        if (P.showFrequencyBars) startFrequencyAnimation();
        if (P.animateBackgroundOverlay) startBackgroundOverlayAnimation();
        if (P.enableFloatingLights) startFloatingLightsAnimation();
    }
    requestFontRepaint('return to panel after dialog');
}

function requestPanelDialog(kind) {
    holdPanelForDialog();
    flushFontScaleSave();
    try {
        if (kind === 'Properties') window.ShowProperties();
        else window.ShowConfigureV2();
    } catch (e) {
        debugLog('Dialog request error: ' + e);
        resumePanelAfterDialog();
    }
}

function on_focus(isFocused) {
    if (!dialogAnimationHold) return;
    if (!isFocused) {
        dialogPanelLostFocus = true;
        return;
    }
    // Require a focus loss observed after requesting the dialog. Ignore
    // focus notifications from the menu that preceded the dialog request.
    if (dialogPanelLostFocus && !panelDialogActive && panelDialogTimer === null) {
        resumePanelAfterDialog();
    }
}

function resumeDialogOnPanelClick() {
    if (dialogAnimationHold && !panelDialogActive && panelDialogTimer === null) {
        resumePanelAfterDialog();
    }
}

function showPanelProperties() {
    requestPanelDialog('Properties');
}

function showPanelConfigure() {
    requestPanelDialog('Configure');
}

function showHelpMenu(x, y, flags) {
    resetTrackTooltip();
    const menu = window.CreatePopupMenu();

    // Built-in Help is the first menu item.
    menu.AppendMenuItem(
        MF_STRING,
        1,
        'Help / Documentation'
    );

    menu.AppendMenuSeparator();

    for (let i = 0; i < helpLinks.length; i++) {
        menu.AppendMenuItem(
            MF_STRING,
            i + 100,
            helpLinks[i][0]
        );

        // Keep Query Syntax above the external-resource separator.
        if (i === 2) {
            menu.AppendMenuSeparator();
        }
    }

    menu.AppendMenuSeparator();

    menu.AppendMenuItem(
        MF_STRING,
        2,
        'Reload'
    );

    menu.AppendMenuItem(
        MF_STRING,
        3,
        'Open component folder'
    );

    menu.AppendMenuItem(
        MF_STRING,
        4,
        'Panel properties...'
    );

    menu.AppendMenuItem(
        MF_STRING,
        5,
        'Configure...'
    );

    if (dialogAnimationHold) {
        menu.AppendMenuItem(MF_STRING, 6, 'Resume animations');
    }

    popupMenuActive = true;
    debugLog('Help menu BEGIN: TrackPopupMenu()');

    let id = 0;

    try {
        id = menu.TrackPopupMenu(
            x,
            y,
            flags || 0
        );
    } catch (e) {
        id = 0;
    } finally {
        popupMenuActive = false;
        debugLog('Help menu RETURN: TrackPopupMenu() returned id=' + id);
    }

    debugLog('Help menu DISPATCH: selected id=' + id);

    switch (id) {
        case 1:
            showHelp();
            break;

        case 2:
            window.Reload();
            break;

        case 3:
            try {
                const shell = new ActiveXObject(
                    'Shell.Application'
                );

                shell.Open(
                    fb.ComponentPath
                );
            } catch (e) {
                // Keep the menu harmless if Explorer cannot be opened.
            }
            break;

        case 4:
            queuePanelDialog('Properties');
            break;

        case 5:
            queuePanelDialog('Configure');
            break;

        case 6:
            resumePanelAfterDialog();
            break;

        default:
            if (
                id >= 100 &&
                id < 100 + helpLinks.length
            ) {
                runHelpLink(
                    helpLinks[id - 100][1]
                );
            }
            break;
    }
}



function on_mouse_rbtn_up(x, y) {
    resetTrackTooltip();
    const index = trackAt(x, y);
    debugLog('Right-click BEGIN: x=' + x + ' y=' + y + ' trackIndex=' + index);

    // Right-clicking an actual track opens the normal foobar2000 Context Menu
    // for that track.
    if (index >= 0 && index < albumTracks.Count) {
        const handle = albumTracks[index];

        try {
            const manager = fb.CreateContextMenuManager();

            manager.InitContext(
                new FbMetadbHandleList(handle)
            );

            const menu = window.CreatePopupMenu();

            manager.BuildMenu(
                menu,
                1,
                1000
            );

            popupMenuActive = true;
            debugLog('Track context menu BEGIN: TrackPopupMenu()');

            let commandId = 0;

            try {
                commandId = menu.TrackPopupMenu(
                    x,
                    y
                );
            } finally {
                popupMenuActive = false;
                debugLog('Track context menu RETURN: commandId=' + commandId);
            }

            if (commandId > 0) {
                debugLog('Track context menu EXECUTE: commandId=' + commandId);
                manager.ExecuteByID(commandId - 1);
                debugLog('Track context menu EXECUTE RETURN');
            }

        } catch (e) {
            debugLog('Track context menu ERROR: ' + e);
            // Do not let a context-menu failure interrupt the panel.
        }

        debugLog('Right-click END: track context menu path');
        return true;
    }

    // Everywhere outside the track list uses the Help / Resources menu.
    // The track-list right-click branch above remains unchanged.
    showHelpMenu(x, y);
    window.Repaint();
    debugLog('Right-click END: custom Help / Resources menu path');
    return true;
}

// -----------------------------------------------------------------------------
// Background overlay animation
// -----------------------------------------------------------------------------


function randomFloatingLight(y, width, height) {
    const spark = Math.random() < 0.18;
    const initialDrift = (Math.random() - 0.5) * 1.4;
    return {
        x: Math.random() * Math.max(1, width),
        y: y == null ? Math.random() * Math.max(1, height) : y,
        size: spark ? 1.2 + Math.random() * 1.1 : 2.5 + Math.random() * 5.5,
        speed: 0.25 + Math.random() * 0.8,
        // Horizontal movement has its own target and change interval per light.
        // Targets are approached gradually to avoid twitchy, per-frame randomness.
        drift: initialDrift,
        driftTarget: initialDrift,
        driftTicks: 4 + Math.floor(Math.random() * 20),
        phase: Math.random() * Math.PI * 2,
        pulse: 0.4 + Math.random() * 0.6,
        spark: spark,
        hue: Math.random() < 0.72 ? 0 : 1
    };
}

function resetFloatingLights(width, height) {
    floatingLightsWidth = Math.max(1, width);
    floatingLightsHeight = Math.max(1, height);
    floatingLights = [];
    for (let i = 0; i < floatingLightCount; i++) {
        floatingLights.push(randomFloatingLight(null, floatingLightsWidth, floatingLightsHeight));
    }
}

function drawFloatingLights(gr, width, height) {
    if (!P.enableFloatingLights) return;
    if (floatingLights.length !== floatingLightCount ||
        floatingLightsWidth !== width || floatingLightsHeight !== height) {
        resetFloatingLights(width, height);
    }
    for (let i = 0; i < floatingLights.length; i++) {
        const p = floatingLights[i];
        const d = p.size * P.floatingLightSize * (p.spark ? 1 : 1.8);
        const x = p.x - d / 2;
        const y = p.y - d / 2;
        const alpha = Math.max(1, Math.min(255,
            Math.round((18 + 42 * p.pulse) * P.floatingLightBrightness)
        ));
        const accent = floatingLightAccent || { r: 255, g: 184, b: 96 };

        // p.hue selects between the artwork's dominant color and a lighter
        // tint of that same color. Sparks use warm neutral white, not blue-white.
        const tint = p.hue ? 0.28 : 0;
        const r = p.spark ? 255 : Math.round(accent.r + (255 - accent.r) * tint);
        const g = p.spark ? 244 : Math.round(accent.g + (255 - accent.g) * tint);
        const b = p.spark ? 226 : Math.round(accent.b + (255 - accent.b) * tint);

        if (!p.spark) {
            gr.FillEllipse(x - d * 0.65, y - d * 0.65, d * 2.3, d * 2.3,
                RGBA(r, g, b, Math.max(5, Math.round(alpha * 0.18))));
        }
        gr.FillEllipse(x, y, d, d, RGBA(r, g, b, alpha));
    }
}

function updateFloatingLights() {
    if (dialogAnimationHold) return;
    if (!P.enableFloatingLights || !floatingLightsTimer) return;
    if (!fb.IsPlaying || fb.IsPaused) {
        stopFloatingLightsAnimation();
        window.Repaint();
        return;
    }
    for (let i = 0; i < floatingLights.length; i++) {
        const p = floatingLights[i];
        p.y -= p.speed;

        // Give each light an independent wandering path. Most changes are
        // moderate; occasional stronger sideways targets create natural bursts.
        p.driftTicks--;
        if (p.driftTicks <= 0) {
            const burst = Math.random() < 0.14;
            p.driftTarget = burst
                ? (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.1)
                : (Math.random() - 0.5) * 2.2;
            p.driftTicks = burst
                ? 3 + Math.floor(Math.random() * 7)
                : 7 + Math.floor(Math.random() * 20);
        }

        // Smoothly accelerate/decelerate toward the next target instead of
        // snapping direction, keeping the motion organic rather than jittery.
        p.drift += (p.driftTarget - p.drift) * 0.14;
        p.x += p.drift;
        p.phase += 0.09;
        p.pulse = 0.42 + (Math.sin(p.phase) + 1) * 0.29;
        if (p.x < -8) p.x = floatingLightsWidth + 8;
        if (p.x > floatingLightsWidth + 8) p.x = -8;
        if (p.y < -12) {
            floatingLights[i] = randomFloatingLight(
                floatingLightsHeight + Math.random() * 16,
                floatingLightsWidth, floatingLightsHeight
            );
        }
    }
    window.Repaint();
}

function startFloatingLightsAnimation() {
    if (dialogAnimationHold) return;
    if (!P.enableFloatingLights || floatingLightsTimer || 
        !fb.IsPlaying || fb.IsPaused) return;
    floatingLightsTimer = window.SetInterval(updateFloatingLights, floatingLightIntervalMs);
}

function stopFloatingLightsAnimation() {
    if (floatingLightsTimer) {
        window.ClearInterval(floatingLightsTimer);
        floatingLightsTimer = null;
    }
}

function getAnimatedBackgroundOverlay() {
    if (
        !P.animateBackgroundOverlay ||
        !backgroundOverlayTimer
    ) {
        return P.bgOverlay;
    }

    const baseAlpha = (P.bgOverlay >>> 24) & 255;
    const offset =
        Math.sin(backgroundOverlayPhase) *
        backgroundOverlayAnimationRange;

    return RGBA(
        (P.bgOverlay >>> 16) & 255,
        (P.bgOverlay >>> 8) & 255,
        P.bgOverlay & 255,
        clamp(
            Math.round(baseAlpha + offset),
            0,
            255
        )
    );
}

function startBackgroundOverlayAnimation() {
    if (dialogAnimationHold) return;
    if (
        !P.animateBackgroundOverlay ||
        backgroundOverlayTimer
    ) {
        return;
    }

    debugLog('Background overlay animation START');

    backgroundOverlayPhase = 0;

    backgroundOverlayTimer = window.SetInterval(
        function () {
            if (popupMenuActive || dialogAnimationHold) return;

            if (!fb.IsPlaying || fb.IsPaused) {
                backgroundOverlayPhase = 0;
                stopBackgroundOverlayAnimation();
                window.Repaint();
                return;
            }

            backgroundOverlayPhase +=
                (Math.PI * 2 * backgroundOverlayAnimationIntervalMs) /
                backgroundOverlayAnimationCycleMs;

            if (backgroundOverlayPhase > Math.PI * 1000) {
                backgroundOverlayPhase = 0;
            }

            // The blurred bitmap is cached and is not rebuilt. Only the
            // overlay alpha changes, so this remains an intentionally low-rate
            // full-panel repaint.
            window.Repaint();
        },
        backgroundOverlayAnimationIntervalMs
    );
}

function stopBackgroundOverlayAnimation() {
    if (backgroundOverlayTimer) {
        debugLog('Background overlay animation STOP');
        window.ClearInterval(backgroundOverlayTimer);
        backgroundOverlayTimer = null;
    }

    backgroundOverlayPhase = 0;
}

// -----------------------------------------------------------------------------
// Current-track frequency-bar animation
// -----------------------------------------------------------------------------

function startFrequencyAnimation() {
    if (dialogAnimationHold) return;
    if (!P.showFrequencyBars || frequencyTimer) return;

    debugLog('Frequency animation START');

    frequencyPhase = 0;
    initFrequencyBars();

    let lastFrequencyRepaint = 0;

    frequencyTimer = window.SetInterval(
        function () {
            // Popup menus run a nested Windows message loop. Avoid repainting
            // from animation timers while a menu is active; this prevents
            // menu interaction from competing with panel redraws.
            if (popupMenuActive || dialogAnimationHold) return;

            if (!fb.IsPlaying || fb.IsPaused) {
                debugLog('Frequency timer detected playback inactive: IsPlaying=' + fb.IsPlaying + ' IsPaused=' + fb.IsPaused);
                const rect = getFrequencyBarRect();

                stopFrequencyAnimation();

                if (rect) {
                    window.RepaintRect(
                        rect.x,
                        rect.y,
                        rect.w,
                        rect.h
                    );
                } else {
                    window.Repaint();
                }

                return;
            }

            updateFrequencyBars();

            frequencyPhase += 0.34;

            if (frequencyPhase > Math.PI * 1000) {
                frequencyPhase = 0;
            }

            // Updating the simulation can run at the requested interval,
            // but repainting is deliberately throttled. Only the small EQ
            // rectangle is invalidated, reducing GDI/UI work compared with
            // a full-panel window.Repaint().
            const now = Date.now();

            if (
                now - lastFrequencyRepaint >= 50
            ) {
                lastFrequencyRepaint = now;

                const rect = getFrequencyBarRect();

                if (rect) {
                    window.RepaintRect(
                        rect.x,
                        rect.y,
                        rect.w,
                        rect.h
                    );
                } else {
                    window.Repaint();
                }
            }
        },
        Math.max(
            30,
            Number(P.frequencyBarInterval) || 40
        )
    );
}

function stopFrequencyAnimation() {
    if (frequencyTimer) {
        debugLog('Frequency animation STOP');
        window.ClearInterval(frequencyTimer);
        frequencyTimer = null;
    }
}

// -----------------------------------------------------------------------------
// Current-track indicator blink
// -----------------------------------------------------------------------------

function startTrackIndicatorBlink() {
    if (dialogAnimationHold) return;
    if (trackIndicatorTimer) return;

    debugLog('Track indicator timer START');

    trackIndicatorTimer = window.SetInterval(
        function () {
            if (popupMenuActive || dialogAnimationHold) return;

            // Do not merely stop toggling: terminate the timer itself when
            // playback is no longer active. This prevents a stale timer from
            // continuing to repaint the indicator after Stop/Pause.
            if (!fb.IsPlaying || fb.IsPaused) {
                debugLog('Track indicator timer detected playback inactive: IsPlaying=' + fb.IsPlaying + ' IsPaused=' + fb.IsPaused);
                trackIndicatorBlink = true;
                stopTrackIndicatorBlink();
                window.Repaint();
                return;
            }

            trackIndicatorBlink = !trackIndicatorBlink;
            window.Repaint();
        },
        1000
    );
}

function stopTrackIndicatorBlink() {
    if (trackIndicatorTimer) {
        debugLog('Track indicator timer STOP');
        window.ClearInterval(trackIndicatorTimer);
        trackIndicatorTimer = null;
    }
}

// -----------------------------------------------------------------------------
// foobar2000 callbacks
// -----------------------------------------------------------------------------

function on_size() {
    invalidateTrackTooltipRows();
    fontsDirty = true;
    rebuildFonts();
    rebuildTitleFormat();
    invalidateArtworkRenderCache();

    // Do not discard the blurred-background bitmap unconditionally here.
    // rebuildBlurredBackground() already checks panel dimensions, artwork
    // identity, and blur radius, and rebuilds the cache when any has changed.
    // Keeping a valid cache avoids an unnecessary expensive blur rebuild
    // during a size notification that does not actually change the panel.
    centerCurrentTrack();
    // SMP 1.6.1 repaints after on_size(); do not request a repaint here.
}

function on_playback_new_track(handle) {
    trackIndicatorBlink = true;
    startTrackIndicatorBlink();

    if (
        P.showFrequencyBars &&
        fb.IsPlaying
    ) {
        startFrequencyAnimation();
    }

    if (
        P.animateBackgroundOverlay &&
        fb.IsPlaying
    ) {
        startBackgroundOverlayAnimation();
    }

    startFloatingLightsAnimation();
    updateAlbum(handle);
}

function on_playback_stop() {
    debugLog('Playback STOP callback');
    trackIndicatorBlink = true;
    stopTrackIndicatorBlink();
    stopFrequencyAnimation();
    stopBackgroundOverlayAnimation();
    stopFloatingLightsAnimation();
    updateAlbum(null);
}

function on_playback_pause(state) {
    clearTitleFormatResults();
    debugLog('Playback PAUSE callback: state=' + state);
    trackIndicatorBlink = true;

    if (state) {
        // Paused: no blinking or frequency animation.
        stopTrackIndicatorBlink();
        stopFrequencyAnimation();
        stopBackgroundOverlayAnimation();
        stopFloatingLightsAnimation();
    } else {
        // Resumed: restart active animations.
        startTrackIndicatorBlink();
        startFrequencyAnimation();
        startBackgroundOverlayAnimation();
        startFloatingLightsAnimation();
    }

    window.Repaint();
}

function on_metadb_changed(handleList) {
    // Any affected album row (including a non-playing track) must refresh.
    clearTitleFormatResults();
    invalidateTrackTooltipRows();
    window.Repaint();
    const np = fb.GetNowPlaying();

    if (!np || !handleList) return;

    for (let i = 0; i < handleList.Count; i++) {
        if (sameHandle(handleList[i], np)) {
            updateAlbum(np);
            return;
        }
    }
}

function on_script_unload() {
    titleFormatResultCache.clear();
    if (panelDialogTimer !== null) {
        window.ClearTimeout(panelDialogTimer);
        panelDialogTimer = null;
    }
    resetTrackTooltip(false);
    clearTranslucentTextCache();
    flushFontScaleSave();

    stopTrackIndicatorBlink();
    stopFrequencyAnimation();
    stopBackgroundOverlayAnimation();
    stopFloatingLightsAnimation();
    artwork = null;
    invalidateArtworkRenderCache();
    noCoverFallback = null;
    noCoverImageCache = null;
    noCoverImageCachePath = '';
    invalidateBlurredBackground();
    albumTracks = new FbMetadbHandleList();
}

// -----------------------------------------------------------------------------
// Initialisation
// -----------------------------------------------------------------------------

rebuildFonts();
rebuildTitleFormat();
syncTrackTooltipFormat();
startTrackIndicatorBlink();

if (
    P.showFrequencyBars &&
    fb.IsPlaying
) {
    startFrequencyAnimation();
}

if (
    P.animateBackgroundOverlay &&
    fb.IsPlaying &&
    !fb.IsPaused
) {
    startBackgroundOverlayAnimation();
}

// Start floating lights during initialization too. This matters when the
// panel is loaded/reloaded while a track is already playing, because no
// on_playback_new_track callback is guaranteed to follow initialization.
startFloatingLightsAnimation();

updateAlbum(fb.GetNowPlaying());


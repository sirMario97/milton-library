/*
 * Milton — webview renderer.
 *
 * Draws a small pixel-art computer whose CRT shows an eye. The eye blinks and
 * looks at the mouse pointer; what he says is typed out underneath it, or on
 * the whole glass when it is long. Everything is rasterised here on a
 * low-resolution grid ("logical pixels") that the browser scales up with
 * nearest-neighbour, so the picture stays crisp at any size.
 *
 * This file runs inside the webview. It knows nothing about VS Code beyond the
 * message channel: the extension host decides what Milton says and tells him
 * what the developer is doing (see src/).
 */
(function () {
  'use strict';

  const Font = globalThis.MiltonFont;
  const vscodeApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
  const post = (message) => {
    if (vscodeApi) vscodeApi.postMessage(message);
  };

  /* ====================================================================
   * Utilities
   * ================================================================== */

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  /** Frame-rate independent smoothing factor for a time constant `tau` (s). */
  const approach = (dt, tau) => 1 - Math.exp(-dt / tau);
  /** Pack a colour the way a little-endian Uint32 view of ImageData wants it. */
  const rgba = (r, g, b, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

  /** A small seeded random number generator (mulberry32), so that a test can replay the same behaviour. */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** The middle value of a list of numbers. */
  function median(values) {
    const s = values.slice().sort((p, q) => p - q);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* ====================================================================
   * Configuration (pushed by the extension host)
   * ================================================================== */

  const cfg = {
    phosphor: 'cream', // cream | green | amber | blue
    caseColor: 'classic', // classic | blue | gold | black
    /** @type {{text: string, sealed?: boolean}[]} what may show through a glitch (see "What shows through") */
    fragments: [],
    eyeStyle: 'ascii', // ascii | human | serpent
    crtEffects: true,
    showCaption: false,
    sleepAfter: 300, // seconds without any sign of life before dozing off; 0 = never
    sleepFor: 300, // seconds a nap lasts before he stirs on his own; 0 = until something happens
    tracking: false, // the helper that reads the pointer anywhere on screen is running
    pointerUnits: 'px', // what that helper reports: device pixels, or points ('pt') on macOS
    reducedMotion: false,
  };

  const PHOSPHORS = {
    // the default follows the game's terminals: cream text on black
    cream: { bg: [9, 9, 8], fg: [228, 220, 198] },
    green: { bg: [5, 17, 10], fg: [102, 255, 153] },
    amber: { bg: [20, 11, 3], fg: [255, 186, 64] },
    blue: { bg: [4, 11, 22], fg: [120, 205, 255] },
  };
  // the terminals' one spot of colour: a small blue indicator light
  const LED_ON = [140, 202, 230];
  const LED_OFF = [30, 38, 46];
  /** Brightness of the five phosphor levels (0 = unlit glass). */
  const LEVEL_T = [0, 0.17, 0.38, 0.66, 1];

  /**
   * The colours of the case. "classic" is the beige of the game's terminals;
   * the others are the same case in another plastic.
   *   hi .. deep – the body, from its lit edge down to its darkest shade
   *   ink, bar   – what is printed on it (the badge, the keys) and the space bar
   */
  const CASES = (() => {
    const shared = {
      glassEdge: rgba(18, 20, 19),
      shadow: rgba(0, 0, 0, 64),
      // the black metal pedestal the terminal stands on
      metal: rgba(30, 30, 33),
      metalHi: rgba(74, 74, 82),
      metalLo: rgba(16, 16, 18),
    };
    const tones = {
      classic: { outline: [40, 36, 33], hi: [238, 231, 210], light: [216, 208, 185], mid: [194, 185, 161], dark: [153, 144, 122], deep: [112, 104, 88], ink: [112, 104, 88], bar: [153, 144, 122] },
      blue: { outline: [9, 13, 24], hi: [118, 150, 202], light: [72, 103, 158], mid: [46, 70, 116], dark: [29, 46, 82], deep: [17, 28, 54], ink: [17, 28, 54], bar: [29, 46, 82] },
      gold: { outline: [58, 40, 14], hi: [255, 243, 186], light: [247, 216, 120], mid: [224, 182, 76], dark: [172, 130, 46], deep: [118, 84, 28], ink: [118, 84, 28], bar: [172, 130, 46] },
      // on black nothing darker would show, so the print is light
      black: { outline: [6, 6, 8], hi: [100, 102, 110], light: [68, 70, 78], mid: [42, 43, 49], dark: [27, 28, 33], deep: [14, 14, 17], ink: [112, 114, 124], bar: [112, 114, 124] },
    };
    const out = {};
    for (const name of Object.keys(tones)) {
      out[name] = Object.assign({}, shared);
      for (const part of Object.keys(tones[name])) out[name][part] = rgba(...tones[name][part]);
    }
    return out;
  })();
  const GLASS_OFF = rgba(13, 16, 15);

  /* ====================================================================
   * Expressions
   * ================================================================== */

  /**
   * open  – how far the upper lid arcs up (1 = wide)
   * flat  – how much of the top is cut off by a straight lid (the "unimpressed" look)
   * tilt  – slope of that straight lid; gives the raised-eyebrow asymmetry
   * lower – how far the lower lid rises (squint / amusement)
   * pupil – pupil size multiplier
   */
  const MOODS = {
    neutral: { open: 0.9, flat: 0.3, tilt: 0.0, lower: 0.0, pupil: 1.0 },
    bored: { open: 0.8, flat: 0.62, tilt: 0.0, lower: 0.0, pupil: 0.9 },
    skeptical: { open: 0.85, flat: 0.52, tilt: 0.16, lower: 0.12, pupil: 0.8 },
    amused: { open: 0.85, flat: 0.38, tilt: -0.06, lower: 0.42, pupil: 1.15 },
    curious: { open: 1.0, flat: 0.04, tilt: 0.0, lower: 0.0, pupil: 1.6 },
    alarmed: { open: 1.0, flat: 0.0, tilt: 0.0, lower: 0.0, pupil: 0.5 },
    stern: { open: 0.8, flat: 0.5, tilt: 0.0, lower: 0.3, pupil: 0.65 },
  };

  /* ====================================================================
   * State
   * ================================================================== */

  let T = 0; // simulation clock in seconds; only ever advanced by step()
  let rng = mulberry32((Date.now() ^ 0x9e3779b9) >>> 0);

  /** @type {ReturnType<typeof chooseLayout>} */
  let L = null;
  let lut = new Uint32Array(5);
  let lutDim = new Uint32Array(5);

  let canvas = null;
  let ctx = null;
  let glow = null;
  let glowCtx = null;
  let captionEl = null;
  let image = null;
  let frame32 = null;

  const eye = {
    ox: 0, // smoothed gaze, normalised -1..1
    oy: 0,
    gx: 0, // where the gaze wants to be
    gy: 0,
    open: MOODS.neutral.open,
    flat: MOODS.neutral.flat,
    tilt: 0,
    lower: 0,
    pupil: 1,
    k: 1, // blink factor, 1 = lids where the mood puts them, 0 = shut
    awake: 0, // eased 0..1; multiplies k
    baseMood: 'neutral',
    moodName: '',
    moodUntil: -1,
  };

  /**
   * Seconds for the lids to come down, stay shut, and go back up; then how
   * long he goes between blinks (`every`: shortest and longest wait), how
   * soon after a blink a jump of the gaze may bring another (`apart`), and
   * how often such a jump does (`onJump`). Three or four blinks a minute:
   * each one is heard as well as seen, and at eight he still looked nervous.
   */
  const BLINK = { close: 0.1, shut: 0.057, open: 0.17, every: [10, 26], apart: 8, onJump: 0.06 };
  const blink = { phase: 'idle', t: 0, next: 1.5, hold: BLINK.shut, endedAt: -1e9 };

  const idle = { until: 0, x: 0, y: 0 };

  /**
   * Milton does not stare at the pointer all day. His time is cut into short
   * stretches, and in each one he either follows what is going on (the
   * pointer, the text cursor, a build starting) or looks around on his own.
   * `grabUntil` is for things he cannot ignore, like being clicked.
   */
  const attention = { mode: 'follow', until: 0, grabUntil: -1 };
  /** Share of his time spent following, with and without the whole-screen helper. */
  const FOLLOW_SHARE = { screen: 0.8, window: 0.2 };

  /** Something the host pointed out in the window ("a task started in the panel"). */
  const focus = { where: '', u: 0.5, v: 0.5, t: -1e9, holdUntil: -1 };

  /** Pointer as seen by this webview (only valid while it is over us). */
  const ptr = {
    inside: false,
    x: 0,
    y: 0,
    t: -1e9,
    leftAt: -1e9,
    exitX: 1, // direction the pointer left in; the editor is usually to our right
    exitY: 0,
  };

  /** Where this webview sits inside the VS Code window, learned from mouse events. */
  const geo = { valid: false, left: 0, top: 0, savedAt: -1e9, triedFor: '' };

  /** 'view' in the sidebar, 'panel' in the editor area; set by the host in the page. */
  let surfaceKind = '';

  /**
   * Sizes of the fixed strips of a VS Code window, in CSS px, as measured in
   * its DOM: title bar, tabs, breadcrumbs, status bar, activity bar, and the
   * gap between the sidebar and the editor. With them, a row and a column of
   * the editor can be placed on screen, which VS Code itself will not do for
   * an extension. The integration tests check them against the real thing.
   */
  const CHROME = { title: 35, tabs: 33, crumbs: 22, status: 28, activity: 48, gap: 7 };

  /** Size of the whole VS Code window, in CSS px. (The tests put their own here.) */
  let windowSize = () => ({ w: globalThis.outerWidth, h: globalThis.outerHeight });

  /**
   * Caret / hover position in the editor, sent by the host. Two ways: as
   * fractions of the editor area (u, v), and, when `px` is set, as a row
   * and a column with the size of a line and of a character.
   */
  const hint = { u: 0.5, v: 0.5, t: -1e9, px: false, row: 0, col: 0, lineH: 19, charW: 7.7, gutter: 68, group: 0, groups: 1 };

  /**
   * OS-level pointer reported by the optional helper process, in whatever
   * units the OS uses. `a`/`bx`/`by` map it into our client coordinates; the
   * map is learned whenever the pointer crosses the webview, because that is
   * the only time we see both coordinate systems at once.
   */
  const far = {
    hx: 0,
    hy: 0,
    seen: false,
    movedAt: -1e9,
    a: 1,
    bx: 0,
    by: 0,
    ready: false,
    scaleKnown: false,
    rough: false, // a/bx/by are a guess, good for a direction and little else
    pairs: [],
    savedAt: -1e9,
    winX: NaN, // where the window was when the offsets were last right
    winY: NaN,
    restX: 0, // where the pointer last came to rest; see onFarSample
    restY: 0,
  };

  let lastSignOfLife = 0;
  let asleep = false;
  let fellAsleepAt = 0;
  /** When the nap began: he may have opened his eye and shut it again since. */
  let dozedAt = 0;
  /**
   * Up in the middle of a nap, with nobody there: until when (-1 = he is
   * not). He stirred by himself, or had something to say; either way he
   * makes no sound, and goes back to sleep.
   */
  let stirUntil = -1;
  /** The host says nobody is at this window (it is in the background): he rests until it says otherwise. */
  let resting = false;
  /** Seconds a look around lasts when he stirs by himself, and that he stays up after saying something in his sleep. */
  const STIR = 10;
  const STIR_AFTER_WORDS = 4;
  /** A nap shorter than this ends without a sound: whoever woke him had hardly gone. */
  const WAKE_HEARD = 60;
  /** Milliseconds from one step to the next while his eye is shut: nothing moves then but the z's and the light. */
  const DOZE_TICK = 250;
  let power = 0; // CRT warm-up, 0 = dark glass, 1 = on
  let reveal = 0; // 0 = eye centred, 1 = eye moved up to make room for text under it
  let away = 0; // 1 = eye gone off the top: what he is saying takes the whole glass

  // phase: off | power | text | textHold | wake | done | shutdown ('was' = the phase a shutdown interrupted)
  const boot = { phase: 'off', was: 'off', t: 0, lines: [], cur: 0, typed: 0, greeting: '', greetingMood: '' };

  const speech = {
    text: '',
    lines: [], // the text, wrapped for where it is written
    starts: [], // when each line begins, in seconds from the start of the writing
    end: 0, // and when the last one is finished
    full: false, // written on the whole glass, his eye out of the way, and not under his eye
    typed: 0, // letters on the glass so far
    instant: false, // it appears a line at a time and in silence, not letter by letter (see unwritten)
    phase: 'none', // none | wait | typing | hold | out
    t: 0,
    hold: 0,
    cps: 15,
    mood: '', // the look he says it with
    next: null, // a message from the host that waits for him to finish this sentence
    sounding: false, // the host was told about the letters being written now
  };

  /**
   * How fast he writes, in letters a second. In the game the terminal gives
   * one high blip every 67 ms while it prints; at this pace each of his
   * letters gets a blip of its own.
   */
  const TYPE_CPS = 15;
  const BOOT_CPS = 120; // the start-up text scrolls by much faster, and blips at the same pace as ever
  /**
   * Seconds between telling the host what is about to be written and the
   * first letter appearing: the time it takes the host to make the sound
   * and the system to start playing it.
   */
  const TYPE_LEAD = 0.09;
  /** Seconds a finished line stays on the glass, at the least, before a longer text may push it off the top. */
  const LINE_STAY = 4;
  /** Seconds a finished sentence stays up when there is another one waiting to be said. */
  const NEXT_AFTER = 2.5;
  /** Seconds his eye, back on the glass, keeps the look of what he has just said. */
  const LOOK_AFTER = 2.5;
  /** The smallest glass worth writing on, in letters. */
  const MIN_GLASS = { cols: 8, rows: 2 };

  const glitch = { until: -1, nextShuffle: 0, shift: null, nextRandom: 40 };

  /** Share of his own glitches that let a block of the Archive through (see "What shows through"). */
  const LEAK_CHANCE = 0.05;
  /**
   * tear – seconds of torn picture before the block appears and after it goes
   * hold – seconds it stands still on the glass
   * rot  – share of its letters shown as bytes, when the screen has the room
   */
  const LEAK = { tear: 0.22, hold: 2.6, rot: 0.5 };
  const leak = { from: -1, until: -1, closing: false, lines: [], text: '', bag: [], shown: 0 };
  const leaking = () => T >= leak.from && T < leak.until;

  /**
   * A question with lines to pick an answer from (see "Being answered").
   * `asked` is what the host sent, waiting for him to finish saying it;
   * once the lines are on the glass it is `open`. `unseen`: there is no room
   * for the question above its answers.
   */
  const menu = { open: false, asked: null, id: '', question: '', options: [], rows: [], unseen: false, hover: -1, echo: null };
  /**
   * The answer picked is then typed in as if by hand, as the game does:
   * lead – seconds before the first key; gap – shortest and longest time from
   * one key to the next; enter – from the last key to the one that sends it;
   * hold – how long it stays up after that.
   */
  const ECHO = { lead: 0.12, gap: [0.05, 0.13], enter: 0.14, hold: 0.3 };

  let lastSignature = '';
  let needsLayout = true;
  /** When (on T's clock) a panel that is changing size gets drawn afresh; see onResize. */
  let settleAt = Infinity;
  const SETTLE = 0.14; // seconds the size must hold still first

  /** The panel's size in CSS px and the screen's pixel density. (The tests put their own here.) */
  let panelSize = () => ({
    w: document.documentElement.clientWidth,
    h: document.documentElement.clientHeight,
    dpr: globalThis.devicePixelRatio || 1,
  });

  /* ====================================================================
   * Layout
   * ================================================================== */

  const ASPECT = 0.8; // monitor height / width
  const MAX_MON_W = 170;
  const ASCII_GOOD_HW = 26; // eye half-width, in logical px, from which the character eye reads well
  const DECK_H = 9; // height of the keyboard deck under the monitor
  const KB_MIN_W = 96; // narrowest monitor that gets the keyboard deck
  const LINE_H = 10; // 9-row glyph cell + 1

  /**
   * Place every part of the picture on a W x H logical grid.
   * Returns null when the view is too small to draw anything sensible.
   */
  function geometry(W, H) {
    const top = 2;
    const side = 2;
    const feet = 3;
    // even widths keep the eye symmetric
    const widest = (margin, below) => Math.min(W - margin * 2, Math.floor((H - top - below) / ASPECT), MAX_MON_W) & ~1;
    // The keyboard deck is part of the terminal's silhouette, so it gets its
    // room first, unless that would leave the monitor too small to read.
    let mw = widest(5, DECK_H + 2);
    const hasKb = mw >= KB_MIN_W;
    // Without the deck there is room for a bigger monitor than the smallest
    // one that has it. Holding it at that size means that, as the panel
    // grows, the monitor waits for the keyboard instead of shrinking the
    // moment it turns up.
    if (!hasKb) mw = Math.min(widest(side, feet + 1), KB_MIN_W);
    if (mw < 30) return null;
    const mh = Math.round(mw * ASPECT);
    const roomy = mw >= 84;
    const bz = roomy ? 6 : 4;
    const chin = roomy ? 14 : 8;
    const sw = mw - bz * 2;
    const sh = mh - bz - chin;

    // The pedestal is pure decoration: it only uses height nothing else wants.
    let spare = H - top - mh - (hasKb ? DECK_H + 1 : feet);
    const pedH = hasKb && spare >= 12 ? Math.min(spare - 2, Math.round(mh * 0.5)) : 0;
    spare -= pedH;
    const mx = (W - mw) >> 1;
    const my = top + Math.floor(Math.max(0, spare) * 0.38);

    let cols = Math.floor((sw - 6) / Font.ADVANCE);
    let rows = sh >= 88 ? 3 : sh >= 60 ? 2 : sh >= 46 ? 1 : 0;
    if (cols < 9) rows = 0;
    if (!rows) cols = 0;
    const textH = rows ? rows * LINE_H + 4 : 0;
    const eyeAreaH = sh - textH;
    const hw = Math.max(6, Math.floor(Math.min(sw * 0.4, (eyeAreaH - 6) / 0.9)));

    return {
      W,
      H,
      mx,
      my,
      mw,
      mh,
      bz,
      chin,
      sx: mx + bz,
      sy: my + bz,
      sw,
      sh,
      hasKb,
      pedH,
      cols,
      rows,
      textH,
      hw, // eye half-width
      a: hw * 0.45, // upper lid height when wide open
      b: hw * 0.45, // lower lid depth
      bootCols: Math.max(0, Math.floor((sw - 6) / Font.ADVANCE)),
      bootRows: Math.max(0, Math.floor((sh - 5) / LINE_H)),
    };
  }

  /**
   * Pick the size of a logical pixel (in device pixels). Bigger pixels look
   * better but leave fewer of them for text, so each candidate is scored on
   * how legible the type would be and how many characters fit on a line.
   */
  function chooseLayout(cssW, cssH, dpr) {
    const dw = Math.floor(cssW * dpr);
    const dh = Math.floor(cssH * dpr);
    let best = null;
    for (let P = 1; P <= 16; P++) {
      const g = geometry(Math.floor(dw / P), Math.floor(dh / P));
      if (!g) break;
      const glyphCss = (Font.CAP_H * P) / dpr;
      // An eye made of characters needs enough of them to read as an eye, so
      // for that style a size that leaves it too few columns loses.
      const eyeOk = cfg.eyeStyle === 'ascii' ? Math.min(g.hw / ASCII_GOOD_HW, 1) : 1;
      const score = (Math.min(glyphCss / 13, 1) * Math.min(g.cols / 18, 1) + 0.05) * eyeOk * eyeOk + P * 0.001;
      if (!best || score >= best.score) {
        best = Object.assign(g, { P, score, dpr });
      }
    }
    return best;
  }

  /* ====================================================================
   * Painting the case (static; redone only when the layout changes)
   * ================================================================== */

  const CORNERS = [[], [1], [2, 1], [3, 1, 1], [4, 2, 1, 1]];

  /** Drawing primitives over a W x H buffer of colours: rectangles, rounded boxes, single pixels and text. */
  function painter(buf, W, H) {
    function rect(x, y, w, h, c) {
      const x0 = Math.max(0, x);
      const x1 = Math.min(W, x + w);
      const y0 = Math.max(0, y);
      const y1 = Math.min(H, y + h);
      if (x1 <= x0) return;
      for (let yy = y0; yy < y1; yy++) buf.fill(c, yy * W + x0, yy * W + x1);
    }
    function round(x, y, w, h, r, c) {
      const ins = CORNERS[Math.min(r, CORNERS.length - 1)];
      for (let i = 0; i < h; i++) {
        const fromEnd = h - 1 - i;
        const k = i < ins.length ? ins[i] : fromEnd < ins.length ? ins[fromEnd] : 0;
        rect(x + k, y + i, w - k * 2, 1, c);
      }
    }
    function set(x, y, c) {
      if (x >= 0 && x < W && y >= 0 && y < H) buf[y * W + x] = c;
    }
    function text(x, y, str, c) {
      let pen = x;
      for (const ch of str) {
        const g = Font.glyphFor(ch);
        for (let row = 0; row < Font.GLYPH_H; row++) {
          for (let col = 0; col < Font.GLYPH_W; col++) {
            if (g[row] & (1 << (Font.GLYPH_W - 1 - col))) set(pen + col, y + row, c);
          }
        }
        pen += Font.ADVANCE;
      }
    }
    return { rect, round, set, text };
  }

  /**
   * Paint the terminal's case for a layout: body, tube well, badge and light,
   * keyboard deck and pedestal, in the colours of the case chosen. Returns the
   * picture, which is used again until the layout changes.
   */
  function paintCase(g) {
    const buf = new Uint32Array(g.W * g.H);
    const p = painter(buf, g.W, g.H);
    const C = CASES[cfg.caseColor] || CASES.classic;
    const { mx, my, mw, mh, sx, sy, sw, sh } = g;
    const footY = my + mh;

    if (!g.hasKb) {
      // no room for the keyboard: little feet and the shadow they stand on
      const fw = Math.max(4, Math.round(mw * 0.09));
      p.rect(mx + 2, footY + 2, mw - 4, 1, C.shadow);
      p.rect(mx + 6, footY, fw, 2, C.outline);
      p.rect(mx + mw - 6 - fw, footY, fw, 2, C.outline);
    }

    // body, lit from the top-left
    p.round(mx, my, mw, mh, 4, C.outline);
    p.round(mx + 1, my + 1, mw - 2, mh - 2, 3, C.mid);
    p.rect(mx + 4, my + 1, mw - 8, 1, C.hi);
    p.rect(mx + 1, my + 4, 1, mh - 8, C.light);
    p.rect(mx + 4, my + mh - 3, mw - 8, 2, C.dark);
    p.rect(mx + mw - 2, my + 4, 1, mh - 8, C.dark);

    // the well the tube sits in
    if (g.bz >= 6) {
      p.round(sx - 3, sy - 3, sw + 6, sh + 6, 4, C.dark);
      p.rect(sx, sy + sh + 2, sw, 1, C.hi);
      p.rect(sx + sw + 2, sy, 1, sh, C.light);
    }
    p.round(sx - 2, sy - 2, sw + 4, sh + 4, 3, C.outline);
    p.round(sx - 1, sy - 1, sw + 2, sh + 2, 3, C.glassEdge);

    // chin: badge, drive slot, power light
    if (g.chin >= 14) {
      const y0 = my + mh - 10; // seven free rows
      p.text(sx + 1, y0, 'MLA', C.ink);
      const slotW = Math.min(30, Math.round(sw * 0.26));
      const slotX = sx + sw - slotW - 1;
      p.rect(slotX, y0 + 2, slotW, 2, C.outline);
      p.rect(slotX, y0 + 4, slotW, 1, C.hi);
      g.led = { x: slotX - 9, y: y0 + 2, w: 3, h: 2 };
      p.rect(g.led.x - 1, g.led.y - 1, g.led.w + 2, g.led.h + 2, C.deep);
    } else {
      g.led = { x: sx + sw - 3, y: my + mh - 5, w: 2, h: 1 };
    }
    // The light doubles as the power switch. It is tiny, so the whole strip of
    // chin around it takes the click.
    g.powerZone = { x: g.led.x - 5, y: my + mh - g.chin, w: g.led.w + 10, h: g.chin };

    if (g.hasKb) {
      // Keyboard deck, part of the same case: it slopes towards the viewer,
      // so from the front it is a band that widens a little as it comes down.
      const flare = (i) => Math.min(3, Math.round((i * 3) / (DECK_H - 3)));
      for (let i = 0; i < DECK_H; i++) {
        const e = flare(i);
        const y = footY + i;
        const x0 = mx - e;
        const w = mw + e * 2;
        const front = i >= DECK_H - 3; // the deck's front edge
        p.rect(x0, y, w, 1, i === DECK_H - 1 ? C.outline : front ? C.mid : C.light);
        p.set(x0, y, C.outline);
        p.set(x0 + w - 1, y, C.outline);
        if (i === DECK_H - 2) p.rect(x0 + 1, y, w - 2, 1, C.dark);
      }
      // key rows: two of keys, one with a space bar
      for (let row = 0; row < 3; row++) {
        const y = footY + 1 + row * 2;
        const e = flare(1 + row * 2);
        const x0 = mx - e + 4;
        const x1 = mx + mw + e - 4;
        if (row < 2) {
          for (let x = x0 + (row & 1); x < x1; x += 2) p.set(x, y, C.ink);
        } else {
          const bar = Math.round((x1 - x0) * 0.44);
          const bx = x0 + (((x1 - x0) - bar) >> 1);
          for (let x = x0; x < x1; x += 2) if (x < bx - 1 || x > bx + bar) p.set(x, y, C.ink);
          p.rect(bx, y, bar, 1, C.bar);
        }
      }
      const deckBottom = footY + DECK_H;

      if (g.pedH) {
        // black metal pedestal: a plate, then a column that widens downwards
        const plateW = Math.round(mw * 0.74) & ~1;
        const plateX = mx + ((mw - plateW) >> 1);
        p.rect(plateX, deckBottom, plateW, 3, C.metal);
        p.rect(plateX, deckBottom, plateW, 1, C.metalHi);
        p.rect(plateX, deckBottom + 2, plateW, 1, C.metalLo);
        const colH = g.pedH - 6;
        const topW = Math.round(mw * 0.4);
        const botW = Math.round(mw * 0.56);
        // foot plate and the shadow under it
        const footW = Math.round(mw * 0.8) & ~1;
        const footX = mx + ((mw - footW) >> 1);
        const footTop = deckBottom + 3 + colH;
        p.rect(footX, footTop, footW, 3, C.metal);
        p.rect(footX, footTop, footW, 1, C.metalHi);
        p.rect(footX + 2, footTop + 3, footW - 4, 1, C.shadow);
        for (let i = 0; i < colH; i++) {
          const w = Math.round(lerp(topW, botW, colH > 1 ? i / (colH - 1) : 0)) & ~1;
          const x0 = mx + ((mw - w) >> 1);
          const y = deckBottom + 3 + i;
          p.rect(x0, y, w, 1, C.metal);
          p.set(x0, y, C.metalHi);
          p.set(x0 + 1, y, C.metalHi);
          p.set(x0 + w - 1, y, C.metalLo);
          p.set(mx + (mw >> 1), y, C.metalLo); // seam down the middle
        }
      } else {
        p.rect(mx - 1, deckBottom, mw + 2, 1, C.shadow);
      }
    }
    return buf;
  }

  /* ====================================================================
   * Building / resizing the stage
   * ================================================================== */

  function rebuildPalette() {
    const ph = PHOSPHORS[cfg.phosphor] || PHOSPHORS.green;
    for (let i = 0; i < 5; i++) {
      const t = LEVEL_T[i];
      const r = lerp(ph.bg[0], ph.fg[0], t);
      const g = lerp(ph.bg[1], ph.fg[1], t);
      const b = lerp(ph.bg[2], ph.fg[2], t);
      lut[i] = rgba(Math.round(r), Math.round(g), Math.round(b));
      // every other row is a touch darker: cheap scanlines
      const d = i === 0 ? 0.72 : 0.8;
      lutDim[i] = rgba(Math.round(r * d), Math.round(g * d), Math.round(b * d));
    }
    lastSignature = '';
  }

  /** What there is to draw in: the panel, less the room the caption takes. */
  function viewport() {
    const size = panelSize();
    return { w: size.w, h: size.h - (cfg.showCaption ? 46 : 0), dpr: size.dpr };
  }

  /** CSS pixels per logical pixel, as the picture is shown right now. */
  const cssScale = () => (L.P / L.dpr) * L.fit;

  /** Put the canvases, and the caption under them, where L says they go. */
  function place() {
    const sc = cssScale();
    for (const el of glow ? [canvas, glow] : [canvas]) {
      el.style.left = L.cssLeft + 'px';
      el.style.top = L.cssTop + 'px';
      el.style.width = L.W * sc + 'px';
      el.style.height = L.H * sc + 'px';
    }
    if (captionEl) {
      const below = L.my + L.mh + (L.hasKb ? DECK_H + 1 + L.pedH : 4);
      captionEl.style.top = L.cssTop + below * sc + 4 + 'px';
    }
  }

  /** Work out the layout for the panel as it is now, repaint the case and size the canvases. */
  function layout() {
    needsLayout = false;
    settleAt = Infinity;
    const { w: cssW, h: cssH, dpr } = viewport();
    const next = cssW > 0 && cssH > 0 ? chooseLayout(cssW, cssH, dpr) : null;

    if (!next) {
      L = null;
      canvas.style.display = 'none';
      if (glow) glow.style.display = 'none';
      return;
    }
    const changed = !L || L.W !== next.W || L.H !== next.H || L.P !== next.P || L.dpr !== next.dpr;
    L = next;
    L.caseBuf = paintCase(L);
    L.lv = new Uint8Array(L.sw * L.sh);
    L.cssEyeR = (L.hw * L.P) / dpr;
    L.fit = 1; // not stretched: one logical pixel is exactly P device pixels
    L.forW = cssW;
    L.forH = cssH;

    if (changed || canvas.width !== L.W || canvas.height !== L.H) {
      canvas.width = L.W;
      canvas.height = L.H;
      image = ctx.createImageData(L.W, L.H);
      frame32 = new Uint32Array(image.data.buffer);
      if (glow) {
        glow.width = L.W;
        glow.height = L.H;
      }
      glitch.shift = null; // it was made for the old screen's rows
    }
    // Snap to whole device pixels so nearest-neighbour scaling stays even.
    L.cssLeft = Math.floor((Math.floor(cssW * dpr) - L.W * L.P) / 2) / dpr;
    L.cssTop = 0;
    canvas.style.display = 'block';
    if (glow) {
      glow.style.filter = 'blur(' + Math.max(1.5, (L.P / dpr) * 1.4).toFixed(2) + 'px)';
      glow.style.display = cfg.crtEffects ? 'block' : 'none';
    }
    if (captionEl) captionEl.classList.toggle('visible', !!cfg.showCaption);
    place();

    // Text was wrapped for the old width.
    if (changed) {
      endLeak();
      if (menu.open) layMenu();
      if (speech.phase !== 'none') relaySpeech();
      if (boot.phase === 'text' || boot.phase === 'textHold') wrapBootLines();
    }
    lastSignature = '';
  }

  /**
   * The panel changed size. Drawing the terminal afresh for every pixel of a
   * drag makes it hop about: its pixels change size, the keyboard comes and
   * goes, and every character of the eye is swapped for another. So while the
   * size is changing the picture he already has is only stretched, to exactly
   * where the new layout will put the monitor, and he is drawn afresh once
   * the size has held still for a moment. Styles alone, set before the
   * browser paints: the picture never lags behind the edge being dragged.
   */
  function onResize() {
    kick(); // asleep or not, the picture follows the edge being dragged
    const real = viewport();
    const dpr = real.dpr;
    const { w, h } = steadySize(real.w, real.h);
    const next = L && w > 0 && h > 0 ? chooseLayout(w, h, dpr) : null;
    if (!next) {
      // nothing on screen to stretch, or no room left for anything
      needsLayout = true;
      return;
    }
    // Drawn afresh once the size has held still, and not while it is flicking
    // between two; never, if he is already drawn for exactly this.
    const unsteady = Math.max(axes.w.until, axes.h.until);
    const drawnForThis = real.w === L.forW && real.h === L.forH && dpr === L.dpr;
    settleAt = drawnForThis && T >= unsteady ? Infinity : Math.max(T + SETTLE, unsteady);
    const sc = next.P / dpr;
    L.fit = (next.mw * sc) / (L.mw * (L.P / L.dpr));
    const mine = cssScale();
    const left = Math.floor((Math.floor(w * dpr) - next.W * next.P) / 2) / dpr;
    L.cssLeft = left + next.mx * sc - L.mx * mine;
    L.cssTop = next.my * sc - L.my * mine;
    place();
  }

  /*
   * The corner of a pane can be dragged, which changes its width and its
   * height at once. VS Code then lays the pane out twice for every move of
   * the mouse: first with the new width and the height it had before the
   * drag began, then with the new height. The page inside is told both, and
   * for a frame or more at a time it really is given the old height: whatever
   * it draws below that line is not shown. A picture that followed every size
   * it was told would flick between two sizes for as long as the drag lasts.
   *
   * The giveaway is one side that keeps coming back to the same length while
   * the other side is changing. For as long as that goes on, the shorter of
   * the two lengths is the only room that is there in every frame, so that is
   * the room he takes; the rest he takes when the size has settled.
   */
  const FLICK_HOLD = 0.6; // seconds a side stays under suspicion after it last came back
  const FLICK_MEMORY = 3; // seconds the length it came back to is remembered
  const newAxis = () => ({ last: NaN, prior: NaN, changedAt: -1e9, stale: NaN, staleAt: -1e9, real: NaN, until: -1 });
  const axes = { w: newAxis(), h: newAxis() };

  /**
   * Note a side's new length. Says whether it has just come back: to the
   * length it left a moment ago for another, or to the one it was caught
   * coming back to not long since.
   */
  function turnAxis(a, value) {
    if (value === a.last) return false;
    // (changedAt is when it took the length it is leaving now, which is when it left the one before)
    const back = (value === a.prior && T - a.changedAt < 0.6) || (value === a.stale && T - a.staleAt < FLICK_MEMORY);
    a.prior = a.last;
    a.last = value;
    a.changedAt = T;
    return back;
  }

  /** Mark a side as unreliable for a while if it has just come back while the other side was changing. */
  function suspectAxis(a, back, other) {
    // Only a corner drag does this, and a corner drag moves the other side
    // too. (Without that, a hand that wavers by a pixel would be suspect.)
    if (back && T - other.changedAt < 0.5) {
      a.stale = a.last;
      a.staleAt = T;
      a.until = T + FLICK_HOLD;
    }
    if (a.last !== a.stale) a.real = a.last;
  }

  /** The length of a side that can be relied on from one frame to the next. */
  function steadyAxis(a) {
    if (T >= a.until || !Number.isFinite(a.real)) return a.last;
    return Math.min(a.stale, a.real);
  }

  /** The room that is there in every frame, given the size the panel says it has now. */
  function steadySize(w, h) {
    const backW = turnAxis(axes.w, w);
    const backH = turnAxis(axes.h, h);
    suspectAxis(axes.w, backW, axes.h);
    suspectAxis(axes.h, backH, axes.w);
    return { w: steadyAxis(axes.w), h: steadyAxis(axes.h) };
  }

  /* ====================================================================
   * Gaze: where is there something to look at?
   * ================================================================== */

  function eyeCentreCss() {
    const sc = cssScale();
    return {
      x: L.cssLeft + (L.sx + L.sw / 2) * sc,
      y: L.cssTop + (L.sy + eyeHomeY()) * sc,
    };
  }

  /** Where the centre of the eye belongs inside the screen, in logical px from the top: what he looks at is measured from here. */
  function eyeHomeY() {
    const idleY = L.sh / 2;
    const talkY = (L.sh - L.textH) / 2;
    return lerp(idleY, talkY, ease(reveal));
  }

  /** Where it is drawn: there, or on its way off the top of the glass. */
  function eyeCentreY() {
    return Math.round(lerp(eyeHomeY(), -L.b * 1.6 - 3, ease(away)));
  }

  /** Turn a point in our client coordinates into a normalised gaze. */
  function gazeAt(x, y) {
    const c = eyeCentreCss();
    const dx = x - c.x;
    const dy = y - c.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) return { x: 0, y: 0 };
    // Saturates: things far away all pull the iris to the edge.
    const reach = 1 - Math.exp(-dist / (L.cssEyeR * 1.6));
    return { x: (dx / dist) * reach, y: (dy / dist) * reach };
  }

  /**
   * Where this panel sits in the VS Code window: learned from a mouse event,
   * remembered from last time or, failing both, assumed to be where the view
   * starts out, low in the left sidebar. Null when the window's size says
   * nothing useful (a browser tab, the test pages).
   */
  function placeInWindow() {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const { w, h } = windowSize();
    if (!(w > vw + 60 && h > 200)) return null;
    if (!geo.valid) recallGeometry();
    if (geo.valid) return { left: geo.left, top: geo.top, w, h, vw, vh };
    if (surfaceKind === 'view' && h > vh + 150) {
      return { left: CHROME.activity, top: Math.max(80, h - vh - 45), w, h, vw, vh };
    }
    return null;
  }

  /**
   * Best guess at where the text of the editor is, in our client
   * coordinates: x0..x1 across the editor groups, y0 the top of the first
   * line, y1 the lowest a line can be. `exact` means the guess rests on the
   * layout of the window, not just on which way the pointer left.
   */
  function editorRect() {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const place = placeInWindow();
    if (place) {
      const { left, top, w, h } = place;
      const cxFrac = (left + vw / 2) / w;
      const cyFrac = (top + vh / 2) / h;
      let x0;
      let x1;
      const y0 = CHROME.title + CHROME.tabs + CHROME.crumbs;
      let y1 = h - CHROME.status;
      if (cyFrac > 0.6 && vw > w * 0.45) {
        // we are docked in the bottom panel: the editor is above us
        x0 = w * 0.2;
        x1 = w - 15;
        y1 = top - 40;
      } else if (cxFrac < 0.5) {
        // in the left sidebar, which ends where we do
        x0 = left + vw + CHROME.gap;
        x1 = w - 15;
      } else {
        x0 = CHROME.activity;
        x1 = left - 5;
      }
      if (x1 - x0 > 80 && y1 - y0 > 80) {
        return { x0: x0 - left, x1: x1 - left, y0: y0 - top, y1: y1 - top, exact: true };
      }
    }
    // Nothing learned yet: assume the editor lies the way the pointer left.
    if (Math.abs(ptr.exitY) > Math.abs(ptr.exitX)) {
      const up = ptr.exitY < 0;
      return { x0: -200, x1: vw + 700, y0: up ? -700 : vh + 60, y1: up ? -60 : vh + 700, exact: false };
    }
    const right = ptr.exitX >= 0;
    return { x0: right ? vw + 40 : -900, x1: right ? vw + 900 : -40, y0: -420, y1: vh + 420, exact: false };
  }

  /**
   * Where the caret (or the hovered word) is. Counting rows and columns
   * from the corner of the editor lands within a few pixels; the fractions
   * are for when the window's layout is unknown, and are only good for a
   * direction.
   */
  function hintPoint() {
    const r = editorRect();
    if (hint.px && r.exact) {
      const groupW = (r.x1 - r.x0) / hint.groups;
      const gx = r.x0 + groupW * clamp(hint.group, 0, hint.groups - 1);
      return {
        // a long line scrolls sideways and we are not told: stay inside the group
        x: clamp(gx + hint.gutter + (hint.col + 0.5) * hint.charW, gx, gx + Math.max(0, groupW - 20)),
        y: clamp(r.y0 + (hint.row + 0.5) * hint.lineH, r.y0, r.y1),
      };
    }
    return { x: lerp(r.x0, r.x1, clamp(hint.u, 0, 1)), y: lerp(r.y0, r.y1, clamp(hint.v, 0, 1)) };
  }

  function farPoint() {
    return { x: far.a * far.hx + far.bx, y: far.a * far.hy + far.by };
  }

  /** Is the OS-level pointer known well enough to look at? */
  function farUsable() {
    return far.seen && (far.ready || far.rough);
  }

  /**
   * A place in the VS Code window the host named, in our client coordinates.
   * Only a rough idea of the workbench's layout is needed: the eye turns
   * towards it, it does not have to land on it.
   */
  function focusPoint() {
    const r = editorRect();
    if (focus.where === 'editor') {
      return { x: lerp(r.x0, r.x1, clamp(focus.u, 0, 1)), y: lerp(r.y0, r.y1, clamp(focus.v, 0, 1)) };
    }
    const midX = (r.x0 + r.x1) / 2;
    const vw = document.documentElement.clientWidth;
    const place = r.exact ? placeInWindow() : null;
    if (place) {
      const bottom = place.h - CHROME.status - place.top; // top edge of the status bar
      switch (focus.where) {
        case 'panel': // terminal, problems, output: the lower part of the editor's column
          return { x: midX, y: bottom - 150 };
        case 'status': // the error count, at the left end of the status bar
          return { x: 75 - place.left, y: bottom + CHROME.status / 2 };
        case 'top': // debug toolbar, command palette
          return { x: place.w / 2 - place.left, y: CHROME.title / 2 - place.top };
        case 'sidebar': // the file tree and its neighbours
          return { x: CHROME.activity + 100 - place.left, y: place.h * 0.3 - place.top };
        default:
          return { x: midX, y: (r.y0 + r.y1) / 2 };
      }
    }
    switch (focus.where) {
      case 'panel':
        return { x: midX, y: r.y1 + 140 };
      case 'status':
        return { x: r.x0, y: r.y1 + 320 };
      case 'top':
        return { x: midX, y: r.y0 - 60 };
      case 'sidebar':
        return { x: vw / 2, y: -260 };
      default:
        return { x: midX, y: (r.y0 + r.y1) / 2 };
    }
  }

  /** Whatever was interesting last, for idle glances: the caret or the pointer. */
  function lastInterest() {
    const pointerAt = farUsable() ? far.movedAt : -Infinity;
    if (hint.t > -1e8 && hint.t >= pointerAt) return hintPoint();
    return farUsable() ? farPoint() : null;
  }

  const ATTENTION = 5; // seconds an input holds Milton's gaze after it stops
  const GAZE_Y = 0.5; // vertical travel of the iris, as a fraction of the lid height

  function followShare() {
    return cfg.tracking ? FOLLOW_SHARE.screen : FOLLOW_SHARE.window;
  }

  /** Start the next stretch of following or of minding his own business. */
  function updateAttention() {
    if (T < attention.until) return;
    attention.mode = rng() < followShare() ? 'follow' : 'wander';
    // Both kinds last equally long on average, so the odds above are also
    // the share of time each one gets.
    attention.until = T + 3 + rng() * 5;
    idle.until = 0;
  }

  /** Make him follow for a while, whatever he was doing. */
  function grabAttention(seconds) {
    attention.grabUntil = Math.max(attention.grabUntil, T + seconds);
  }

  const following = () => attention.mode === 'follow' || T < attention.grabUntil;

  /** Where the latest thing that happened is, as a gaze; null when nothing happened lately. */
  function eventGaze() {
    if (T < focus.holdUntil) {
      const p = focusPoint();
      return gazeAt(p.x, p.y);
    }
    let source = '';
    let latest = T - ATTENTION;
    // the pointer over this panel is the one thing seen exactly, so it wins ties
    if (ptr.inside && ptr.t + 0.4 > latest) {
      source = 'ptr';
      latest = ptr.t + 0.4;
    }
    if (farUsable() && far.movedAt > latest) {
      source = 'far';
      latest = far.movedAt;
    }
    if (hint.t > latest) {
      source = 'hint';
      latest = hint.t;
    }
    if (focus.t > latest) source = 'focus';

    if (source === 'ptr') return gazeAt(ptr.x, ptr.y);
    const p = source === 'far' ? farPoint() : source === 'hint' ? hintPoint() : source === 'focus' ? focusPoint() : null;
    if (p) return gazeAt(p.x, p.y);
    if (!ptr.inside && T - ptr.leftAt < 2.5) {
      // watch the pointer go
      return { x: ptr.exitX * 0.95, y: ptr.exitY * 0.95 };
    }
    return null;
  }

  /**
   * Nothing to follow, or no wish to. While following he keeps half an eye on
   * where things last happened; while wandering he looks anywhere but.
   */
  function wanderGaze(attentive) {
    if (T >= idle.until) {
      const roll = rng();
      const interest = attentive ? lastInterest() : null;
      if (interest && roll < 0.45) {
        const g = gazeAt(interest.x, interest.y);
        idle.x = g.x;
        idle.y = g.y;
      } else if (roll < (attentive ? 0.8 : 0.25)) {
        // straight ahead, at whoever is in front of the screen
        idle.x = 0;
        idle.y = 0;
      } else {
        idle.x = (rng() * 2 - 1) * 0.85;
        idle.y = (rng() * 2 - 1) * 0.55;
      }
      idle.until = T + 1.2 + rng() * 2.8;
    }
    return { x: idle.x, y: idle.y };
  }

  /** Where his eye should point this frame: nowhere when asleep, at what is going on, or wherever he likes. */
  function chooseGaze() {
    if (asleep) return { x: 0, y: 0.35 };
    updateAttention();
    if (following()) return eventGaze() || wanderGaze(true);
    return wanderGaze(false);
  }

  /* ====================================================================
   * Pointer bookkeeping
   * ================================================================== */

  /** Somebody is there: the mouse moved, a key was pressed, something happened in the editor. */
  function signOfLife() {
    if (resting) return; // the window is in the background: whatever moves is not meant for him
    lastSignOfLife = T;
    if (asleep) wake();
    else if (stirUntil >= 0) {
      // he was up by himself, and now there is somebody
      stirUntil = -1;
      blink.next = T + firstBlink();
      post({ type: 'woke', napped: T - dozedAt, self: false });
    }
  }

  /**
   * Doze off: the lids come down, and from now on he makes no sound.
   * @param {boolean} [quiet] not even that of his eye closing: nobody is there to hear it
   */
  function fallAsleep(quiet) {
    if (asleep || boot.phase !== 'done' || menu.open) return;
    endLeak();
    if (!quiet) gesture('sleep');
    if (stirUntil < 0) {
      // a nap begins (and does not merely go on after a look around): the host stops reading the pointer for him
      dozedAt = T;
      post({ type: 'dozed' });
    }
    stirUntil = -1;
    asleep = true;
    fellAsleepAt = T;
  }

  /** @param {boolean} [self] he stirred on his own; nobody did anything */
  function wake(self) {
    if (!asleep) return;
    asleep = false;
    kick();
    if (self) {
      // Nothing woke him, so there is nothing to look at and nobody to hear
      // him: a look around, in silence, and back to sleep.
      stirUntil = T + STIR;
      attention.mode = 'wander';
      attention.until = stirUntil + 1;
      idle.until = 0;
      blink.next = T + STIR * (0.3 + 0.4 * rng());
    } else {
      stirUntil = -1;
      lastSignOfLife = T;
      blink.next = T + firstBlink();
      if (T - dozedAt >= WAKE_HEARD) gesture('wake');
    }
    post({ type: 'woke', napped: T - dozedAt, self: !!self });
  }

  /**
   * The host says whether anybody is at this window. With nobody there he
   * rests: no sound, nothing written a letter at a time, and his eye shut
   * as soon as what was on the glass has had its time (see updateEye).
   * @param {boolean} on
   */
  function setResting(on) {
    on = !!on;
    if (on === resting) return;
    resting = on;
    if (on && speech.phase === 'typing') {
      // what he was writing is there at once, and in silence (one that has to scroll goes on a line at a time)
      hushTyping();
      speech.instant = true;
      if (speech.lines.length <= speechRows()) finishTyping();
    }
    if (!on) signOfLife(); // whoever was away is back
  }

  /**
   * Something happened in the window that may be nobody's doing: a build
   * ended, a file appeared. Awake, he looks. Asleep, he opens his eye to
   * look, in silence, and shuts it again. It does not mean somebody is
   * there, and it does not keep him from dozing off.
   */
  function notice() {
    if (resting) return;
    if (asleep) wake(true);
    if (stirUntil < 0) return;
    stirUntil = Math.max(stirUntil, T + STIR / 2);
    attention.mode = 'follow';
    attention.until = stirUntil;
  }

  /** The mouse moved over the panel. */
  function onPointerMove(e) {
    if (menu.open && !menu.echo) {
      const over = menuHit(e);
      if (over !== menu.hover) {
        menu.hover = over;
        lastSignature = '';
      }
    }
    ptr.inside = true;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.t = T;
    learnGeometry(e);
    signOfLife();
  }

  /** The mouse left the panel: remember through which edge, so that his eye can go on looking that way. */
  function onPointerLeave(e) {
    if (!ptr.inside) return;
    ptr.inside = false;
    ptr.leftAt = T;
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    const x = e && typeof e.clientX === 'number' ? e.clientX : ptr.x;
    const y = e && typeof e.clientY === 'number' ? e.clientY : ptr.y;
    // Which edge did it cross? Use the nearest one.
    const d = [x, w - x, y, h - y];
    const side = d.indexOf(Math.min.apply(null, d));
    const along = side < 2 ? clamp(y / Math.max(1, h) - 0.5, -0.5, 0.5) : clamp(x / Math.max(1, w) - 0.5, -0.5, 0.5);
    if (side === 0) {
      ptr.exitX = -1;
      ptr.exitY = along * 0.6;
    } else if (side === 1) {
      ptr.exitX = 1;
      ptr.exitY = along * 0.6;
    } else if (side === 2) {
      ptr.exitX = along * 0.6;
      ptr.exitY = -1;
    } else {
      ptr.exitX = along * 0.6;
      ptr.exitY = 1;
    }
  }

  /**
   * A mouse event carries both client and screen coordinates, which tells us
   * where this iframe sits inside the VS Code window. Good enough to work out
   * where the editor is when the host reports a caret or hover position.
   */
  function learnGeometry(e) {
    const { w, h } = windowSize();
    const left = e.screenX - e.clientX - globalThis.screenX;
    const top = e.screenY - e.clientY - globalThis.screenY;
    const vw = document.documentElement.clientWidth;
    geo.valid = Number.isFinite(left) && Number.isFinite(top) && w > vw + 60 && h > 200 && left > -40 && top > -40 && left < w && top < h;
    if (!geo.valid) return;
    const moved = Math.abs(left - geo.left) > 1 || Math.abs(top - geo.top) > 1;
    geo.left = left;
    geo.top = top;
    if (moved || geo.savedAt < 0) rememberGeometry();
  }

  /** What the page was allowed to keep from last time. */
  function readState() {
    try {
      return (vscodeApi && vscodeApi.getState && vscodeApi.getState()) || {};
    } catch {
      return {};
    }
  }

  /** Merge something into what VS Code keeps for this page from one load to the next. */
  function writeState(part) {
    try {
      if (vscodeApi && vscodeApi.setState) vscodeApi.setState(Object.assign({}, readState(), part));
    } catch {
      // state is a convenience; the next crossing measures again
    }
  }

  /** Our place in the window holds for as long as neither changes size. */
  function sizeKey() {
    const de = document.documentElement;
    const { w, h } = windowSize();
    return [w, h, de.clientWidth, de.clientHeight].join(',');
  }

  /** Keep our place in the window for the next load (at most every two seconds). */
  function rememberGeometry() {
    if (T - geo.savedAt < 2) return;
    geo.savedAt = T;
    writeState({ geo: { left: geo.left, top: geo.top, size: sizeKey() } });
  }

  /** After a reload the mouse may not come by for a long time; use what was learned before. */
  function recallGeometry() {
    const key = sizeKey();
    if (geo.triedFor === key) return;
    geo.triedFor = key;
    const g = readState().geo;
    if (g && g.size === key && Number.isFinite(g.left) && Number.isFinite(g.top)) {
      geo.left = g.left;
      geo.top = g.top;
      geo.valid = true;
    }
  }

  /** A sample from the OS-level helper: (hx, hy) in the OS's own units. */
  function onFarSample(hx, hy) {
    const first = !far.seen;
    const moved = first || hx !== far.hx || hy !== far.hy;
    far.hx = hx;
    far.hy = hy;
    if (!far.seen) {
      far.seen = true;
      if (!far.ready) recallCalibration();
    }
    followWindow();
    // A mouse lying on a desk someone is typing at trembles by a pixel now
    // and then. That is not the user pointing at something: it must not pull
    // the eye off the caret, nor keep him from falling asleep.
    if (first || Math.hypot(hx - far.restX, hy - far.restY) >= 4) {
      far.restX = hx;
      far.restY = hy;
      far.movedAt = T;
      signOfLife();
    }
    // While the pointer is over us we see it in both coordinate systems.
    if (moved && ptr.inside && T - ptr.t < 0.25) calibrate(hx, hy, ptr.x, ptr.y);
  }

  /** Helper units per CSS pixel, before anything has been measured. */
  function assumedScale() {
    return cfg.pointerUnits === 'pt' ? 1 : 1 / (globalThis.devicePixelRatio || 1);
  }

  /** Everything the offsets depend on; if it is unchanged, so are they. */
  function windowKey() {
    const de = document.documentElement;
    return [globalThis.screenX, globalThis.screenY, globalThis.outerWidth, globalThis.outerHeight, de.clientWidth, de.clientHeight].join(',');
  }

  /**
   * The mapping can only be measured while the pointer crosses this panel,
   * which may not happen for a long time. Until then: reuse the last
   * measurement if the window has not moved since, and otherwise assume the
   * usual arrangement (this view in the left sidebar, near the bottom). A
   * guess is enough to turn the eye the right way.
   */
  function recallCalibration() {
    const f = readState().far;
    const scaleOk = f && f.a > 0.2 && f.a < 5;
    far.winX = globalThis.screenX;
    far.winY = globalThis.screenY;
    if (scaleOk && f.win === windowKey() && Number.isFinite(f.bx) && Number.isFinite(f.by)) {
      far.a = f.a;
      far.bx = f.bx;
      far.by = f.by;
      far.scaleKnown = true;
      far.ready = true;
      far.rough = false;
      return;
    }
    far.a = scaleOk ? f.a : assumedScale();
    far.scaleKnown = !!scaleOk;
    const place = placeInWindow();
    const left = place ? place.left : CHROME.activity;
    const top = place ? place.top : Math.max(80, (globalThis.outerHeight || 0) - document.documentElement.clientHeight - 45);
    far.bx = -(globalThis.screenX || 0) - left;
    far.by = -(globalThis.screenY || 0) - top;
    far.rough = true;
  }

  /** Keep the mapping from the helper's units to ours for the next load. */
  function rememberCalibration() {
    if (!far.scaleKnown || T - far.savedAt < 2) return;
    far.savedAt = T;
    writeState({ far: { a: far.a, bx: far.bx, by: far.by, win: windowKey() } });
  }

  /** A dragged window takes this panel with it; shift the offsets to match. */
  function followWindow() {
    const x = globalThis.screenX;
    const y = globalThis.screenY;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (Number.isFinite(far.winX) && (x !== far.winX || y !== far.winY)) {
      far.bx -= x - far.winX;
      far.by -= y - far.winY;
    }
    far.winX = x;
    far.winY = y;
  }

  /**
   * The pointer is over the panel, where its position is known both as the helper
   * reports it (hx, hy) and as the page sees it (cx, cy): use the pair to learn
   * how the first maps onto the second, scale and offset.
   */
  function calibrate(hx, hy, cx, cy) {
    if (!far.scaleKnown) far.a = assumedScale();
    if (far.ready && far.scaleKnown) {
      // The window moved or the layout changed: the old offsets are useless.
      // (While the scale is still a guess a large error proves nothing, and
      // throwing the samples away would keep it from ever being measured.)
      const ex = far.a * hx + far.bx - cx;
      const ey = far.a * hy + far.by - cy;
      if (Math.hypot(ex, ey) > 90) far.pairs.length = 0;
    }
    far.pairs.push({ hx, hy, cx, cy });
    if (far.pairs.length > 48) far.pairs.shift();

    // Scale: one isotropic least-squares slope over both axes, once the
    // samples are spread out enough to say anything.
    const n = far.pairs.length;
    if (n >= 8) {
      let mhx = 0;
      let mhy = 0;
      let mcx = 0;
      let mcy = 0;
      for (const q of far.pairs) {
        mhx += q.hx;
        mhy += q.hy;
        mcx += q.cx;
        mcy += q.cy;
      }
      mhx /= n;
      mhy /= n;
      mcx /= n;
      mcy /= n;
      let num = 0;
      let den = 0;
      for (const q of far.pairs) {
        num += (q.hx - mhx) * (q.cx - mcx) + (q.hy - mhy) * (q.cy - mcy);
        den += (q.hx - mhx) * (q.hx - mhx) + (q.hy - mhy) * (q.hy - mhy);
      }
      if (den / n > 24 * 24) {
        const slope = num / den;
        if (slope > 0.2 && slope < 5) {
          far.a = slope;
          far.scaleKnown = true;
        }
      }
    }
    // Offset: from the freshest samples, so a moved window is picked up fast.
    const recent = far.pairs.slice(-5);
    far.bx = median(recent.map((q) => q.cx - far.a * q.hx));
    far.by = median(recent.map((q) => q.cy - far.a * q.hy));
    far.rough = false;
    far.winX = globalThis.screenX;
    far.winY = globalThis.screenY;
    if (!far.ready) {
      far.ready = true;
      post({ type: 'calibrated' });
    }
    rememberCalibration();
  }

  /** Forget everything learned about the helper's positions (it was stopped). */
  function resetFar() {
    far.seen = false;
    far.ready = false;
    far.rough = false;
    far.scaleKnown = false;
    far.pairs.length = 0;
    far.movedAt = -1e9;
  }

  /* ====================================================================
   * Eye animation
   * ================================================================== */

  function setMood(name, seconds) {
    if (!MOODS[name]) return;
    // a new look on his face is a gesture; the same one held a little longer is not
    const showing = eye.moodName && T < eye.moodUntil ? eye.moodName : eye.baseMood;
    if (name !== showing) gesture('mood');
    if (seconds > 0) {
      eye.moodName = name;
      eye.moodUntil = T + seconds;
    } else {
      eye.baseMood = name;
    }
  }

  /**
   * Tell the host that the eye did something: in the game the terminal gives
   * a short low beep whenever its eye moves, and the host plays it. Only an
   * eye that is on the screen makes a sound, and not one that is asleep,
   * nor one with nobody there to hear it.
   * @param {'blink' | 'mood' | 'wake' | 'sleep'} kind
   */
  function gesture(kind) {
    if (boot.phase !== 'done' && boot.phase !== 'wake') return;
    if (asleep && kind !== 'wake') return;
    if (resting || stirUntil >= 0) return;
    if (eyeAway() && speech.phase !== 'wait') return;
    post({ type: 'gesture', kind });
  }

  /** Seconds until the first blink after his eye opens: not at once, the opening was a gesture already. */
  const firstBlink = () => BLINK.every[0] * (0.4 + 0.6 * rng());

  /** The expression his eye is settling into right now. */
  function currentMood() {
    if (eye.moodName && T < eye.moodUntil) return MOODS[eye.moodName];
    // getting sleepy: the lid starts to droop before he dozes off
    if (cfg.sleepAfter > 0 && T - lastSignOfLife > cfg.sleepAfter * 0.7) return MOODS.bored;
    return MOODS[eye.baseMood] || MOODS.neutral;
  }

  /**
   * Start a blink, unless one is under way or his eye is not on the glass.
   * @param {number} [hold] seconds to keep the lids shut
   */
  function blinkNow(hold) {
    if (blink.phase !== 'idle') return;
    if (leak.closing || menu.open || eyeAway()) return; // his eye is not on the glass: a blink nobody can see would still be heard
    blink.phase = 'closing';
    blink.t = 0;
    blink.hold = hold || BLINK.shut;
    if (eye.awake > 0.5) gesture('blink');
  }

  /** Move the lids through a blink, and start the next one when it is due. */
  function updateBlink(dt) {
    const b = blink;
    if (b.phase === 'held') return; // lids pinned from outside (tests)
    if (b.phase === 'idle') {
      eye.k = 1;
      if (T >= b.next && eye.awake > 0.85) blinkNow(currentMood() === MOODS.bored ? 0.2 : 0);
      return;
    }
    b.t += dt;
    if (b.phase === 'closing') {
      eye.k = 1 - ease(clamp(b.t / BLINK.close, 0, 1));
      if (b.t >= BLINK.close) {
        b.phase = 'closed';
        b.t = 0;
      }
    } else if (b.phase === 'closed') {
      eye.k = 0;
      if (b.t >= b.hold) {
        b.phase = 'opening';
        b.t = 0;
      }
    } else {
      eye.k = ease(clamp(b.t / BLINK.open, 0, 1));
      if (b.t >= BLINK.open) {
        b.phase = 'idle';
        eye.k = 1;
        b.endedAt = T;
        b.next = T + BLINK.every[0] + rng() * (BLINK.every[1] - BLINK.every[0]);
      }
    }
  }

  /** One step of his eye: where it looks, its expression, its lids, and whether it is time to sleep or to wake. */
  function updateEye(dt) {
    const goal = chooseGaze();
    // A big jump of attention sometimes comes with a blink, unless he has
    // blinked lately: blinks close together read as a nervous flutter.
    if (Math.hypot(goal.x - eye.gx, goal.y - eye.gy) > 1.1 && blink.phase === 'idle' && T - blink.endedAt > BLINK.apart && rng() < BLINK.onJump) {
      blinkNow();
    }
    eye.gx = goal.x;
    eye.gy = goal.y;
    const k = approach(dt, ptr.inside && following() ? 0.05 : 0.09);
    eye.ox += (eye.gx - eye.ox) * k;
    eye.oy += (eye.gy - eye.oy) * k;

    const m = currentMood();
    const mk = approach(dt, 0.12);
    eye.open += (m.open - eye.open) * mk;
    eye.flat += (m.flat - eye.flat) * mk;
    eye.tilt += (m.tilt - eye.tilt) * mk;
    eye.lower += (m.lower - eye.lower) * mk;
    eye.pupil += (m.pupil - eye.pupil) * mk;

    const eyesOpen = !asleep && (boot.phase === 'wake' || boot.phase === 'done' || boot.phase === 'shutdown');
    eye.awake += ((eyesOpen ? 1 : 0) - eye.awake) * approach(dt, eyesOpen ? 0.16 : 0.5);
    updateBlink(dt);

    // With nobody around he dozes off. Now and then he opens his eye, sees
    // that nothing has changed, and shuts it again. In a window that is in
    // the background he does not even do that.
    const occupied = speech.phase !== 'none' || menu.open || !!menu.asked;
    if (asleep) {
      if (!resting && cfg.sleepFor > 0 && T - fellAsleepAt >= cfg.sleepFor) wake(true);
    } else if (resting) {
      if (!occupied) fallAsleep(true); // once what was on the glass has had its time
    } else if (stirUntil >= 0) {
      if (occupied) stirUntil = Math.max(stirUntil, T + STIR_AFTER_WORDS);
      else if (T >= stirUntil) fallAsleep(true);
    } else if (!occupied && cfg.sleepAfter > 0 && T - lastSignOfLife > cfg.sleepAfter) {
      fallAsleep();
    }
  }

  /* ====================================================================
   * Speech
   * ================================================================== */

  function setCaption(text) {
    if (captionEl) captionEl.textContent = text;
  }

  /*
   * A sentence is never cut into pieces. One that fits under his eye is
   * written there. One that does not gets the whole glass: his eye goes off
   * the top, as the text of a terminal does, and comes back when it has been
   * read. And one that does not fit even there scrolls, a line at a time,
   * each line staying up long enough to be read.
   */

  /** He is in the middle of a sentence. */
  const writing = () => speech.phase === 'wait' || speech.phase === 'typing';

  /**
   * What he says now appears a line at a time and in silence: no motion is
   * wanted, or nobody is there to watch it being written (the window is in
   * the background, or he is saying it in the middle of a nap).
   */
  const unwritten = () => cfg.reducedMotion || resting || stirUntil >= 0;

  /** His eye has left the glass to what he is saying (or is on its way out). */
  const eyeAway = () => speech.full && (writing() || speech.phase === 'hold');

  /** How many lines of it can be seen at once. */
  const speechRows = () => (speech.full ? L.bootRows : L.rows);

  /** Decide where the text goes and wrap it for there. False if there is no room for it anywhere. */
  function placeSpeech() {
    const s = speech;
    const under = L && L.rows ? Font.wrap(s.text, L.cols) : [];
    s.full = !under.length || under.length > L.rows;
    if (!s.full) s.lines = under;
    else s.lines = L && L.bootCols >= MIN_GLASS.cols && L.bootRows >= MIN_GLASS.rows ? Font.wrap(s.text, L.bootCols) : [];
    return s.lines.length > 0;
  }

  /**
   * Have him say something: the text is typed out under his eye, or on the whole glass.
   * @param {string} text
   * @param {{mood?: string, moodSeconds?: number, cps?: number}} [opts]
   */
  function say(text, opts) {
    opts = opts || {};
    text = String(text || '').trim();
    if (!text) return;
    endLeak(); // what he has to say comes first
    setCaption(text);
    lastSignOfLife = T;
    if (asleep) {
      // being spoken through wakes him, but it is not the user's doing: once it is said, he goes back to sleep
      asleep = false;
      stirUntil = T;
      kick();
    }
    if (opts.mood) setMood(opts.mood, opts.moodSeconds || 6);
    hushTyping();
    const s = speech;
    s.text = text;
    s.cps = opts.cps || TYPE_CPS;
    s.mood = opts.mood || '';
    s.next = null;
    s.typed = 0;
    s.t = 0;
    s.phase = placeSpeech() ? 'wait' : 'none'; // no room on the glass; the caption carries it
    lastSignature = '';
  }

  /** Say what the host asks for, or keep it for when he has finished the sentence he is writing. */
  function tell(msg) {
    if (writing()) speech.next = msg;
    else if (msg.type === 'menu') askMenu(msg);
    else say(msg.text, msg);
  }

  /** The glass has another size: lay out again what he is saying. What was being written is there at once, if it fits. */
  function relaySpeech() {
    const s = speech;
    const midway = writing();
    hushTyping();
    if (!placeSpeech()) {
      s.phase = 'none';
      return;
    }
    if (s.phase !== 'out') {
      away = s.full ? 1 : 0;
      reveal = s.full ? 0 : 1;
    }
    if (!midway) return;
    if (s.lines.length <= speechRows()) finishTyping();
    else startTyping(); // its first lines would be gone unread
  }

  /** Seconds a text stays up once it is written. */
  const holdTime = (letters) => clamp(1.2 + letters * 0.06, 2, 7) + 1.2;

  /**
   * Work out when each line begins. One follows the other without a pause,
   * except that a line that has to push another off the glass waits until
   * that one has been up for LINE_STAY.
   */
  function schedule() {
    const s = speech;
    const rows = speechRows();
    const ends = [];
    s.starts = s.lines.map((line, i) => {
      const from = Math.max(i ? ends[i - 1] : 0, i >= rows ? ends[i - rows] + LINE_STAY : 0);
      ends.push(from + (s.instant ? 0 : Font.length(line) / s.cps));
      return from;
    });
    s.end = ends[ends.length - 1];
  }

  /** How many letters are on the glass this many seconds into the writing. */
  function typedAt(t) {
    const s = speech;
    let n = 0;
    for (let i = 0; i < s.lines.length && t >= s.starts[i]; i++) {
      const whole = Font.length(s.lines[i]);
      n += s.instant ? whole : Math.min(whole, (t - s.starts[i]) * s.cps);
    }
    return n;
  }

  /**
   * Start writing, and tell the host when each letter will appear so that it
   * can make them heard: a blip for every letter, none for a space.
   */
  function startTyping() {
    const s = speech;
    s.phase = 'typing';
    s.instant = unwritten();
    schedule();
    s.t = s.instant ? 0 : -TYPE_LEAD;
    s.typed = typedAt(s.t);
    if (s.instant) return; // whole lines at a time, and in silence
    const at = [];
    s.lines.forEach((line, i) => {
      Array.from(line).forEach((ch, k) => {
        if (ch.trim()) at.push(Math.round((TYPE_LEAD + s.starts[i] + (k + 1) / s.cps) * 1000));
      });
    });
    announceTyping(at);
  }

  /** All of it is on the glass; now it stays there to be read. */
  function finishTyping() {
    const s = speech;
    s.typed = Infinity;
    s.phase = 'hold';
    s.t = 0;
    s.hold = holdTime(s.lines.reduce((n, line) => n + Font.length(line), 0));
    lastSignature = '';
  }

  /** Prodded in mid-sentence: the rest of it comes at once. (One that has to scroll goes on at its own pace.) */
  function hurry() {
    if (speech.phase !== 'typing' || speech.lines.length > speechRows()) return;
    hushTyping();
    finishTyping();
  }

  /**
   * @param {number[]} at when each blip is due, in ms from now. "Now" goes
   * along as the time on the clock, so that the host can tell how long the
   * message took to reach it and still be on time.
   */
  function announceTyping(at) {
    speech.sounding = at.length > 0;
    if (at.length) post({ type: 'typing', at, sent: Date.now() });
  }

  /** The writing was cut short; so is its sound. */
  function hushTyping() {
    if (!speech.sounding) return;
    speech.sounding = false;
    post({ type: 'typing', stop: true });
  }

  /** One step of his speech: wait for the eye to make room, write, leave it up to be read, and finish or go on to the next thing. */
  function updateSpeech(dt) {
    const s = speech;
    const talking = s.phase !== 'none' && s.phase !== 'out';
    const towards = (now, goal) => {
      now += (goal - now) * approach(dt, 0.09);
      return Math.abs(goal - now) < 0.004 ? goal : now;
    };
    reveal = towards(reveal, talking && !s.full ? 1 : 0);
    away = towards(away, talking && s.full ? 1 : 0);

    if (s.phase === 'wait') {
      // let the eye get out of the way first
      if (s.full ? away > 0.93 : reveal > 0.93 && away < 0.07) startTyping();
    } else if (s.phase === 'typing') {
      s.t += dt;
      s.typed = typedAt(s.t);
      if (s.t >= s.end) {
        s.sounding = false; // its sound has run out by itself
        finishTyping();
      }
    } else if (s.phase === 'hold') {
      s.t += dt;
      if (s.next && s.t >= Math.min(s.hold, NEXT_AFTER)) {
        const next = s.next;
        s.next = null;
        tell(next);
      } else if (s.t >= s.hold) {
        if (s.full) {
          // his eye comes back with the look he said it with, and does not blink at once
          if (MOODS[s.mood]) {
            eye.moodName = s.mood;
            eye.moodUntil = T + LOOK_AFTER;
          }
          blink.next = Math.max(blink.next, T + 1.5);
        }
        // asked something, the answers take the glass from the question: his eye does not come back in between
        s.phase = s.full && menu.asked ? 'none' : 'out';
      }
    } else if (s.phase === 'out') {
      if (Math.max(reveal, away) < 0.02) s.phase = 'none';
    }
  }

  /* ====================================================================
   * Boot sequence
   * ================================================================== */

  let bootSource = [];

  /** Wrap the start-up text for the width of the screen. */
  function wrapBootLines() {
    boot.lines = [];
    if (!L || !L.bootCols) return;
    for (const line of bootSource) {
      const wrapped = Font.wrap(line, L.bootCols);
      boot.lines.push.apply(boot.lines, wrapped.length ? wrapped : ['']);
    }
    boot.cur = Math.min(boot.cur, Math.max(0, boot.lines.length - 1));
  }

  /**
   * @param {{lines?: string[], greeting?: string, greetingMood?: string, quick?: boolean}} opts
   */
  function startBoot(opts) {
    opts = opts || {};
    bootSource = opts.quick ? [] : (opts.lines || []).slice();
    boot.greeting = opts.greeting || '';
    boot.greetingMood = opts.greetingMood || '';
    boot.cur = 0;
    boot.typed = 0;
    boot.t = 0;
    wrapBootLines();
    hushTyping();
    endLeak();
    closeMenu();
    speech.phase = 'none';
    speech.next = null;
    reveal = away = 0;
    asleep = false;
    stirUntil = -1;
    eye.awake = 0;
    lastSignOfLife = T;
    if (cfg.reducedMotion) {
      power = 1;
      openEye();
    } else {
      power = 0;
      boot.phase = 'power';
    }
    lastSignature = '';
  }

  /**
   * Switch the terminal off: the picture collapses and the light goes out.
   * (The sound that goes with it is played by the host: a webview is not
   * allowed to make any until it has been clicked.)
   */
  function shutDown(instant) {
    if (boot.phase === 'off') return;
    if (boot.phase !== 'shutdown') boot.was = boot.phase;
    asleep = false;
    stirUntil = -1;
    hushTyping();
    endLeak();
    closeMenu();
    speech.phase = 'none';
    speech.next = null;
    away = 0; // it is he who goes out, not an empty glass
    setCaption('');
    glitch.until = -1;
    boot.t = 0;
    if (instant || cfg.reducedMotion || power <= 0) {
      power = 0;
      boot.phase = 'off';
    } else {
      boot.phase = 'shutdown';
    }
    lastSignature = '';
  }

  /** The eye comes up on the screen, at the end of a start. */
  function openEye() {
    boot.phase = 'wake';
    boot.t = 0;
    gesture('wake');
  }

  /**
   * The start-up text is on its way: tell the host when to blip. It is
   * printed far too fast for a blip a letter, so, as in the game, the blips
   * keep their own pace while a line is being printed and pause between
   * lines.
   */
  function startBootText() {
    boot.phase = 'text';
    boot.t = 0;
    boot.typed = -TYPE_LEAD * BOOT_CPS;
    const at = [];
    let t = TYPE_LEAD;
    let last = -1;
    for (const line of boot.lines) {
      const seconds = Font.length(line) / BOOT_CPS;
      for (let b = 0; b / TYPE_CPS < seconds; b++) {
        const when = t + b / TYPE_CPS;
        if (when - last < 0.9 / TYPE_CPS) continue;
        at.push(Math.round(when * 1000));
        last = when;
      }
      t += seconds + 8 / BOOT_CPS;
    }
    announceTyping(at);
  }

  /** One step of switching on or off: the picture opening, the start-up text, the eye opening; or the picture collapsing. */
  function updateBoot(dt) {
    const b = boot;
    switch (b.phase) {
      case 'shutdown':
        b.t += dt;
        power = 1 - clamp(b.t / 0.42, 0, 1);
        if (power <= 0) b.phase = 'off';
        break;
      case 'power':
        b.t += dt;
        power = clamp(b.t / 0.55, 0, 1);
        if (power >= 1) {
          if (b.lines.length) startBootText();
          else openEye();
        }
        break;
      case 'text': {
        b.typed += dt * BOOT_CPS;
        // each finished line costs a few extra "characters" of pause
        while (b.cur < b.lines.length && b.typed >= Font.length(b.lines[b.cur]) + 8) {
          b.typed -= Font.length(b.lines[b.cur]) + 8;
          b.cur++;
        }
        if (b.cur >= b.lines.length) {
          b.cur = b.lines.length - 1;
          b.typed = Infinity;
          speech.sounding = false;
          b.phase = 'textHold';
          b.t = 0;
        }
        break;
      }
      case 'textHold':
        b.t += dt;
        if (b.t > 0.8) openEye();
        break;
      case 'wake':
        b.t += dt;
        if (b.t > 0.55) {
          b.phase = 'done';
          blink.next = T + firstBlink();
          lastSignOfLife = T;
          if (b.greeting) say(b.greeting, { mood: b.greetingMood });
          post({ type: 'booted' });
        }
        break;
      default:
        break;
    }
  }

  /* ====================================================================
   * Glitches (the Archive is old; some of it has rotted)
   * ================================================================== */

  function startGlitch(seconds) {
    if (cfg.reducedMotion || !cfg.crtEffects) return;
    glitch.until = T + (seconds || 0.3);
    glitch.nextShuffle = 0;
  }

  /** One step of the glitches: tear the picture while one lasts, and now and then start one. */
  function updateGlitch() {
    if (leak.closing && T >= leak.until) {
      // the block goes the way it came: the picture tears, and his eye is back
      endLeak();
      startGlitch(LEAK.tear);
    }
    if (T >= glitch.until) {
      if (glitch.shift) {
        glitch.shift = null;
        lastSignature = '';
      }
      // a rare spontaneous hiccup
      if (T >= glitch.nextRandom) {
        glitch.nextRandom = T + 50 + rng() * 140;
        if (boot.phase === 'done' && !asleep) {
          // and, rarer still, one that lets a block of the Archive through
          if (!(rng() < LEAK_CHANCE && showFragment())) startGlitch(0.12 + rng() * 0.2);
        }
      }
      return;
    }
    if (T >= glitch.nextShuffle && L) {
      glitch.nextShuffle = T + 0.06;
      const shift = new Int8Array(L.sh);
      const bands = 4 + Math.floor(rng() * 4);
      for (let i = 0; i < bands; i++) {
        const y0 = Math.floor(rng() * L.sh);
        const h = 1 + Math.floor(rng() * 6);
        const dx = (rng() < 0.5 ? -1 : 1) * (2 + Math.floor(rng() * 8));
        for (let y = y0; y < Math.min(L.sh, y0 + h); y++) shift[y] = dx;
      }
      glitch.shift = shift;
      lastSignature = '';
    }
  }

  /* ====================================================================
   * What shows through
   *
   * Once in a long while a glitch lets a block of the Archive onto the
   * glass, in place of his eye, for a couple of seconds. Some of its words
   * can be read; the others have rotted and are shown as the bytes they are
   * stored in. The sentences come from the host (src/hidden.js).
   * ================================================================== */

  /** Bytes of a word as it is stored (UTF-8), each as two hexadecimal digits. */
  const hexOf = (word) => Array.from(new TextEncoder().encode(word), (b) => (b < 16 ? '0' : '') + b.toString(16).toUpperCase());

  /**
   * Lay a sentence out for a screen of cols x rows characters, with about
   * half of its letters rotted. A rotted word becomes its bytes, and so does
   * the space between two rotted words, so that decoding the bytes and
   * keeping the rest gives the sentence back. A sealed one is all bytes.
   *
   * Bytes take three times the room of letters, so on a small screen fewer
   * words rot. Returns the lines, each a list of {s, hex}, or null when the
   * screen cannot hold the sentence with at least one of its words rotted.
   * @param {() => number} random
   */
  function layFragment(text, sealed, cols, rows, random) {
    const words = String(text || '').split(' ').filter(Boolean);
    if (!words.length || cols < 2 || rows < 1) return null;
    const size = words.map((word) => Font.length(word));
    const rotten = words.map((word, i) => !!sealed || size[i] > cols); // a word too long for a line can only go in as bytes

    const lay = () => {
      const lines = [[]];
      let used = 0;
      const put = (s, hex) => {
        const n = Font.length(s);
        if (used && used + 1 + n > cols) {
          lines.push([]);
          used = 0;
        }
        used += (used ? 1 : 0) + n;
        lines[lines.length - 1].push({ s, hex });
      };
      words.forEach((word, i) => {
        if (!rotten[i]) return put(word, false);
        for (const byte of hexOf(word)) put(byte, true);
        if (i + 1 < words.length && rotten[i + 1]) put('20', true);
      });
      return lines.length <= rows ? lines : null;
    };

    if (sealed) return lay();

    // Rot words in a random order until about half the letters are gone,
    // leaving at least one to read. Then, while it does not fit, give back
    // the last ones taken.
    const order = words.map((_, i) => i).filter((i) => !rotten[i]);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const letters = size.reduce((a, b) => a + b, 0);
    let gone = size.reduce((sum, n, i) => sum + (rotten[i] ? n : 0), 0);
    const taken = [];
    for (const i of order) {
      if (gone >= letters * LEAK.rot || taken.length >= order.length - 1) break;
      rotten[i] = true;
      gone += size[i];
      taken.push(i);
    }
    for (;;) {
      const lines = rotten.some(Boolean) ? lay() : null;
      if (lines || !taken.length) return lines;
      rotten[taken.pop()] = false;
    }
  }

  /**
   * Let a block through now. Without an argument it is the next of those
   * that fit this screen, each coming up once before any comes again.
   * Says whether there was one to show.
   * @param {number} [which] index into cfg.fragments
   */
  function showFragment(which) {
    const all = Array.isArray(cfg.fragments) ? cfg.fragments : [];
    if (!L || !all.length || cfg.reducedMotion || !cfg.crtEffects) return false;
    // not over what he is saying, and not in his sleep
    if (boot.phase !== 'done' || asleep || speech.phase !== 'none' || menu.open || menu.asked) return false;
    for (let tries = which === undefined ? all.length : 1; tries > 0; tries--) {
      let i = which;
      if (i === undefined) {
        if (!leak.bag.length) {
          leak.bag = all.map((_, n) => n);
          for (let a = leak.bag.length - 1; a > 0; a--) {
            const b = Math.floor(rng() * (a + 1));
            [leak.bag[a], leak.bag[b]] = [leak.bag[b], leak.bag[a]];
          }
        }
        i = leak.bag.pop();
      }
      const fragment = all[i];
      const lines = fragment ? layFragment(fragment.text, !!fragment.sealed, L.bootCols, L.bootRows, rng) : null;
      if (!lines) continue;
      leak.lines = lines;
      leak.text = fragment.text;
      leak.from = T + LEAK.tear;
      leak.until = leak.from + LEAK.hold;
      leak.closing = true;
      leak.shown++;
      blink.next = Math.max(blink.next, leak.until + 1); // and not the moment he is back, either
      startGlitch(LEAK.tear);
      return true;
    }
    return false;
  }

  /** Take the block off the glass, if there is one. */
  function endLeak() {
    if (!leak.closing) return;
    leak.closing = false;
    leak.from = leak.until = -1;
    lastSignature = '';
  }

  /** Draw the block of the Archive that is showing through. */
  function drawLeak(lv) {
    const y0 = Math.max(3, (L.sh - leak.lines.length * LINE_H) >> 1);
    leak.lines.forEach((line, i) => {
      let x = 3;
      for (const part of line) {
        // what can be read is brighter than what has to be decoded
        Font.draw(lv, L.sw, L.sh, x, y0 + i * LINE_H, part.s, part.hex ? 3 : 4);
        x += (Font.length(part.s) + 1) * Font.ADVANCE;
      }
    });
  }

  /* ====================================================================
   * Being answered
   *
   * The host can put a question to the user: something for Milton to say,
   * and then lines to pick an answer from, which take the glass until one
   * is picked (a click on it, its number, or the arrows and Enter) or the
   * host takes them away. As in the game, the terminal asks and waits.
   * ================================================================== */

  /** @param {{id: string, say?: string, mood?: string, question?: string, options: string[]}} msg */
  function askMenu(msg) {
    if (boot.phase === 'off' || boot.phase === 'shutdown') return;
    closeMenu();
    const options = (Array.isArray(msg.options) ? msg.options : []).map(String).slice(0, 9);
    if (!options.length) return;
    menu.asked = { id: String(msg.id || ''), options, question: String(msg.question || '') };
    if (!msg.say) return;
    if (boot.phase === 'done') say(msg.say, msg);
    else {
      // still starting up: he asks once his eye is open
      boot.greeting = msg.say;
      boot.greetingMood = msg.mood || '';
    }
  }

  /** Where the first line goes, from the top of the glass. */
  const menuTop = () => Math.max(3, (L.sh - menu.rows.length * LINE_H) >> 1);

  /** Lay the lines out for the glass as it is now. */
  function layMenu() {
    const cols = Math.max(4, L.bootCols);
    const rows = [];
    // each answer on a line of its own, numbered; a long one runs on underneath
    menu.options.forEach((text, i) => {
      Font.wrap(text, Math.max(2, cols - 2)).forEach((line, k) => rows.push({ option: i, text: (k === 0 ? i + 1 + ' ' : '  ') + line }));
    });
    // the question again above them, dimmer, where there is room for it
    const above = (menu.question ? Font.wrap(menu.question, cols) : []).map((text) => ({ option: -1, text, dim: true }));
    const spare = L.bootRows - above.length - rows.length;
    if (above.length && spare > 0) above.push({ option: -1, text: '' });
    menu.unseen = above.length > 0 && spare < 0;
    menu.rows = menu.unseen ? rows : above.concat(rows);
    lastSignature = '';
  }

  /** He has finished asking: the lines go up. */
  function openMenu() {
    const asked = menu.asked;
    menu.asked = null;
    if (!L || !asked) return;
    endLeak();
    menu.id = asked.id;
    menu.question = asked.question;
    menu.options = asked.options;
    menu.hover = -1;
    menu.open = true;
    layMenu();
    lastSignOfLife = T;
    setCaption((menu.question ? menu.question + ' ' : '') + menu.options.map((text, i) => i + 1 + ') ' + text).join('  '));
    post({ type: 'menuShown', id: menu.id });
  }

  /** Take the answers off the glass, whether they were up or still to come. */
  function closeMenu() {
    if (!menu.open && !menu.asked) return;
    menu.open = false;
    menu.asked = null;
    menu.rows = [];
    menu.hover = -1;
    menu.echo = null;
    lastSignature = '';
  }

  /** A click that is no answer, with the question out of sight: he asks it again, and then shows the answers again. */
  function askAgain() {
    if (!menu.open || menu.echo || !menu.unseen) return;
    const asked = { id: menu.id, options: menu.options, question: menu.question };
    closeMenu();
    menu.asked = asked;
    away = 1; // the glass is already his words'
    say(asked.question);
  }

  /** Which answer is under a mouse event, or -1. */
  function menuHit(e) {
    if (!L || !menu.open) return -1;
    const sc = cssScale();
    const x = (e.clientX - L.cssLeft) / sc - L.sx;
    const y = (e.clientY - L.cssTop) / sc - L.sy;
    if (x < 0 || x >= L.sw || y < menuTop() || y >= L.sh) return -1;
    const row = menu.rows[Math.floor((y - menuTop()) / LINE_H)];
    return row ? row.option : -1;
  }

  /**
   * An answer was picked. The other lines go, and it is typed in key by
   * key; the host is told at once (for the click, and when each key will
   * sound), and again when it has been typed and is sent.
   */
  function pickOption(i) {
    if (!menu.open || menu.echo || !(i >= 0 && i < menu.options.length)) return false;
    const letters = Array.from(menu.options[i]);
    const at = [];
    let t = ECHO.lead;
    if (!cfg.reducedMotion) {
      for (let k = 0; k < letters.length; k++) {
        at.push(Math.round(t * 1000));
        t += k < letters.length - 1 ? ECHO.gap[0] + rng() * (ECHO.gap[1] - ECHO.gap[0]) : ECHO.enter;
      }
      at.push(Math.round(t * 1000)); // the key that sends it
    }
    menu.echo = { choice: i, letters, at, t: 0, end: cfg.reducedMotion ? 0 : t + ECHO.hold };
    menu.hover = -1;
    lastSignOfLife = T;
    lastSignature = '';
    post({ type: 'picked', id: menu.id, choice: i, at, sent: Date.now() });
    return true;
  }

  /** How many of its letters are typed in so far. */
  const echoed = () => menu.echo.at.filter((ms, k) => k < menu.echo.letters.length && ms / 1000 <= menu.echo.t).length;

  /** One step of a question: put the answers up when he has finished asking, and type in the one picked. */
  function updateMenu(dt) {
    if (menu.asked && speech.phase === 'none' && boot.phase === 'done') openMenu();
    if (!menu.echo) return;
    menu.echo.t += dt;
    if (menu.echo.t < menu.echo.end) return;
    // typed in and sent: the glass is his again
    const id = menu.id;
    const choice = menu.echo.choice;
    closeMenu();
    setCaption('');
    post({ type: 'answer', id, choice });
  }

  /** A key was pressed while the lines are up. Says whether it was one of theirs. */
  function menuKey(key) {
    if (!menu.open || menu.echo) return false;
    const count = menu.options.length;
    if (key >= '1' && key <= '9') return pickOption(Number(key) - 1);
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const down = key === 'ArrowDown';
      menu.hover = menu.hover < 0 ? (down ? 0 : count - 1) : (menu.hover + (down ? 1 : count - 1)) % count;
      lastSignature = '';
      return true;
    }
    if (key === 'Enter' && menu.hover >= 0) return pickOption(menu.hover);
    return false;
  }

  /** Draw the question and its answers, or the answer picked being typed in. */
  function drawMenu(lv) {
    const top = menuTop();
    const blinkOn = Math.floor(T * 2.2) % 2 === 0;
    if (menu.echo) {
      // the question stays; where the answers were, the one picked is typed in
      const first = menu.rows.findIndex((row) => row.option >= 0);
      for (let i = 0; i < first; i++) Font.draw(lv, L.sw, L.sh, 3, top + i * LINE_H, menu.rows[i].text, 2);
      const n = echoed();
      const typed = Font.wrap(menu.echo.letters.slice(0, n).join(''), Math.max(2, L.bootCols - 1));
      let end = 3;
      typed.forEach((line, k) => (end = Font.draw(lv, L.sw, L.sh, 3, top + (first + k) * LINE_H, line, 3)));
      const sent = menu.echo.t * 1000 >= menu.echo.at[menu.echo.at.length - 1];
      if (!sent && end + Font.GLYPH_W <= L.sw - 1) Font.draw(lv, L.sw, L.sh, end, top + (first + Math.max(0, typed.length - 1)) * LINE_H, '█', 4);
      return;
    }
    menu.rows.forEach((row, i) => {
      const lit = row.option >= 0 && row.option === menu.hover;
      const end = Font.draw(lv, L.sw, L.sh, 3, top + i * LINE_H, row.text, row.dim ? 2 : lit ? 4 : 3);
      // the block cursor waits at the end of the answer under the pointer
      const last = !menu.rows[i + 1] || menu.rows[i + 1].option !== row.option;
      if (lit && last && blinkOn && end + Font.GLYPH_W <= L.sw - 1) Font.draw(lv, L.sw, L.sh, end, top + i * LINE_H, '█', 4);
    });
  }

  /* ====================================================================
   * Drawing the screen contents (phosphor levels 0..4)
   * ================================================================== */

  /*
   * In the game, Milton's eye is ASCII art: a picture built from characters,
   * where a denser character stands for a brighter spot. The 'ascii' style
   * does the same thing live. The eye is first computed as a brightness field
   * and then every 4x6 cell of it is replaced by a tiny 3x5 character from the
   * ramp below, which is the game's own ramp ( . ' , ; : c l o d x k 0 K X N W M )
   * re-ordered by how much of the cell each of these little glyphs lights.
   */
  const CELL_W = 4;
  const CELL_H = 6;
  const RAMP = [
    '.../.../.../.../...', // (space)
    '.../.../.../.../.#.', // .
    '.../.#./.../.#./...', // :
    '.#./.#./.../.../...', // '
    '.../.../.../.#./#..', // ,
    '.../.#./.../.#./#..', // ;
    '.../.##/#../#../.##', // c
    '.../.#./#.#/#.#/.#.', // o
    '.../#.#/.#./.#./#.#', // x
    '##./.#./.#./.#./###', // l
    '..#/.##/#.#/#.#/.##', // d
    '#.#/#.#/.#./#.#/#.#', // X
    '#../#.#/##./#.#/#.#', // k
    '#.#/##./#../##./#.#', // K
    '###/#.#/#.#/#.#/###', // 0
    '#.#/###/###/###/#.#', // N
    '#.#/#.#/###/###/###', // W
    '###/###/###/#.#/#.#', // M
  ].map((glyph) => glyph.split('/').map((row) => (row[0] === '#' ? 4 : 0) | (row[1] === '#' ? 2 : 0) | (row[2] === '#' ? 1 : 0)));

  let field = new Float32Array(0);

  /** Lid positions for the column at `px`; fills LID and returns false outside the eye. */
  const LID = { yu: 0, yl: 0, yOpen: 0 };
  function lidsAt(px, cx, cy, K, flat) {
    const t = (px - cx) / L.hw;
    if (t <= -1 || t >= 1) return false;
    const c = Math.cos((t * Math.PI) / 2);
    const yOpen = cy - L.a * eye.open * Math.pow(c, 0.7);
    let yu = yOpen;
    const yFlat = cy - L.a * (1 - flat) + eye.tilt * (px - cx);
    if (yFlat > yu) yu = yFlat;
    const yl = cy + L.b * (1 - eye.lower) * Math.pow(c, 0.85);
    if (yu > yl) yu = yl;
    LID.yu = yl - K * (yl - yu); // a blink brings the upper lid down onto the lower one
    LID.yl = yl;
    LID.yOpen = yOpen;
    return true;
  }

  /**
   * The eye as characters. Its shape (brow, lids, iris, pupil) is first worked
   * out as brightness on the grid of pixels; then each cell of CELL_W x CELL_H
   * gets the character of RAMP whose weight comes closest.
   */
  function drawEyeAscii(lv) {
    const sw = L.sw;
    const sh = L.sh;
    const cx = sw / 2;
    const cy = eyeCentreY();
    const hw = L.hw;
    const a = L.a;
    const b = L.b;
    const K = clamp(eye.k * eye.awake, 0, 1);
    const ix = Math.round(eye.ox * hw * 0.5);
    const iy = Math.round(eye.oy * a * GAZE_Y);
    const icx = cx + ix;
    const icy = cy + iy;
    const ri = (a + b) * 0.49;
    const ri2 = ri * ri;
    const rim2 = (ri - 1.5) * (ri - 1.5);
    const pr = ri * 0.42 * clamp(eye.pupil, 0.5, 1.6);
    const pr2 = pr * pr;
    const flat = clamp(eye.flat + (iy / Math.max(1, a)) * 0.45, 0, 0.92);

    // keep clear of the text when Milton is speaking
    const floor = L.textH ? Math.floor(sh - L.textH * ease(reveal)) - 1 : sh;
    const REACH = 1.14; // the skin around the eye extends a little past its corners
    const fx0 = Math.max(0, Math.floor(cx - hw * REACH));
    const fx1 = Math.min(sw, Math.ceil(cx + hw * REACH));
    const fy0 = Math.max(0, Math.floor(cy - a * 1.45));
    const fy1 = Math.min(floor, Math.ceil(cy + b * 1.6));
    const fw = fx1 - fx0;
    const fh = fy1 - fy0;
    if (fw <= 0 || fh <= 0) return;
    if (field.length < fw * fh) field = new Float32Array(fw * fh);
    else field.fill(0, 0, fw * fh);

    const lowerDepth = b * 0.6;
    for (let x = fx0; x < fx1; x++) {
      const px = x + 0.5;
      const t = (px - cx) / hw;
      const at = Math.abs(t);
      // the lid's skin starts at a wider arc above the eye
      const browY = cy - a * (1.05 + 0.25 * eye.open) * Math.pow(Math.cos(((t / REACH) * Math.PI) / 2), 0.8);
      let yu = cy;
      let yl = cy;
      if (lidsAt(px, cx, cy, K, flat)) {
        yu = LID.yu;
        yl = LID.yl;
      }
      const fade = clamp((REACH - at) / 0.3, 0, 1);
      for (let y = fy0; y < fy1; y++) {
        const py = y + 0.5;
        let v = 0;
        if (py < yu) {
          if (py >= browY) {
            const d = (py - browY) / Math.max(1, yu - browY); // 0 at the brow, 1 at the lashes
            v = yu - py < 1.6 ? 0.85 * Math.max(fade, 0.5) : (0.16 + 0.44 * d * d) * fade;
          }
        } else if (py < yl) {
          const dx = px - icx;
          const dy = py - icy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= ri2) v = 0; // the white of the eye stays dark, as in the original
          else if (d2 < pr2) v = 0;
          else v = d2 > rim2 ? 0.72 : 0.97;
        } else if (py < yl + lowerDepth) {
          const d = (py - yl) / lowerDepth;
          v = (py - yl < 1.2 ? 0.62 : 0.4 * (1 - d) * (1 - d)) * fade;
        }
        field[(y - fy0) * fw + (x - fx0)] = v;
      }
    }

    // catch-light: a speck inside the pupil, which comes out as a dot or two
    if (K > 0.5) {
      const gx = Math.round(icx - pr * 0.5) - fx0;
      const gy = Math.round(icy - pr * 0.5) - fy0;
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < 3; i++) {
          const x = gx + i;
          const y = gy + j;
          if (x >= 0 && x < fw && y >= 0 && y < fh && field[y * fw + x] === 0) field[y * fw + x] = 1;
        }
      }
    }

    // one character per cell; the grid has a boundary on the screen's centre line
    const gx0 = (((sw / 2) % CELL_W) + CELL_W) % CELL_W - CELL_W;
    const top = RAMP.length - 1;
    for (let cy0 = 1; cy0 + CELL_H - 1 <= fy1; cy0 += CELL_H) {
      if (cy0 + CELL_H <= fy0) continue;
      for (let cx0 = gx0; cx0 < fx1; cx0 += CELL_W) {
        if (cx0 + CELL_W <= fx0) continue;
        let sum = 0;
        for (let j = 0; j < CELL_H; j++) {
          const fyy = cy0 + j - fy0;
          if (fyy < 0 || fyy >= fh) continue;
          for (let i = 0; i < CELL_W; i++) {
            const fxx = cx0 + i - fx0;
            if (fxx >= 0 && fxx < fw) sum += field[fyy * fw + fxx];
          }
        }
        const idx = Math.round(Math.pow(sum / (CELL_W * CELL_H), 0.8) * top);
        if (idx <= 0) continue;
        const glyph = RAMP[Math.min(top, idx)];
        for (let j = 0; j < 5; j++) {
          const y = cy0 + j;
          if (y < 0 || y >= sh) continue;
          const bits = glyph[j];
          for (let i = 0; i < 3; i++) {
            const x = cx0 + i;
            if (bits & (4 >> i) && x >= 0 && x < sw) lv[y * sw + x] = 4;
          }
        }
      }
    }
  }

  /** Draw his eye in the style chosen, and the z's that drift off it while he sleeps. */
  function drawEye(lv) {
    // The character eye is characters at every size; chooseLayout() sees to
    // it that there are enough of them.
    if (cfg.eyeStyle === 'ascii') drawEyeAscii(lv);
    else drawEyeSmooth(lv);

    // asleep: a few z's drifting off
    if (asleep && eye.awake < 0.2 && L.hw >= 16) {
      const n = 1 + (Math.floor((T - fellAsleepAt) * 0.9) % 3);
      for (let i = 0; i < n; i++) {
        const x = Math.round(L.sw / 2 + L.hw * 0.45) + i * 7;
        const y = Math.round(eyeCentreY() - L.a * 0.6) - 8 - i * 5;
        Font.draw(lv, L.sw, L.sh, x, y, 'z', 2);
      }
    }
  }

  /** The eye as plain pixel art, for the "human" and "serpent" styles: lids, iris, and a round pupil or a slit. */
  function drawEyeSmooth(lv) {
    const sw = L.sw;
    const sh = L.sh;
    const cx = sw / 2;
    const cy = eyeCentreY();
    const hw = L.hw;
    const a = L.a;
    const b = L.b;
    const K = clamp(eye.k * eye.awake, 0, 1);

    // iris position, snapped to whole pixels so its shape never shimmers
    const maxX = hw * 0.5;
    const maxY = a * GAZE_Y;
    const ix = Math.round(eye.ox * maxX);
    const iy = Math.round(eye.oy * maxY);
    const icx = cx + ix;
    const icy = cy + iy;
    const ri = (a + b) * 0.49;
    const ri2 = ri * ri;
    const rim2 = (ri - 1.4) * (ri - 1.4);
    const serpent = cfg.eyeStyle === 'serpent';
    const pw = Math.max(0.9, ri * 0.15 * eye.pupil); // slit half-width
    const pyr = ri * 0.82; // slit half-height
    const pr = ri * 0.42 * clamp(eye.pupil, 0.5, 1.6); // round pupil radius
    const lidT = hw >= 30 ? 2 : 1;

    // the upper lid follows the gaze a little, as real ones do
    const flat = clamp(eye.flat + (iy / Math.max(1, a)) * 0.45, 0, 0.92);

    const x0 = Math.max(0, Math.floor(cx - hw));
    const x1 = Math.min(sw - 1, Math.ceil(cx + hw) - 1);
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const t = (px - cx) / hw;
      if (t <= -1 || t >= 1) continue;
      const c = Math.cos((t * Math.PI) / 2);
      const arcU = Math.pow(c, 0.7);
      const arcL = Math.pow(c, 0.85);
      const yOpen = cy - a * eye.open * arcU;
      let yu = yOpen;
      const yFlat = cy - a * (1 - flat) + eye.tilt * (px - cx);
      if (yFlat > yu) yu = yFlat;
      const yl = cy + b * (1 - eye.lower) * arcL;
      if (yu > yl) yu = yl;
      yu = yl - K * (yl - yu);

      const top = Math.round(yu);
      const bot = Math.round(yl);

      // crease above the lid; it stays put while the lid comes down
      if (hw >= 24 && Math.abs(t) < 0.78) {
        const yc = Math.round(yOpen) - 3;
        if (yc >= 0 && yc < sh && yc < top - 1) lv[yc * sw + x] = 1;
      }

      if (bot - top < 1) {
        // closed here: just the lash line
        const y = Math.min(bot - 1, sh - 1);
        if (y >= 0) lv[y * sw + x] = 4;
        continue;
      }
      for (let y = Math.max(0, top); y < Math.min(sh, bot); y++) {
        let level;
        if (y - top < lidT) {
          level = 4;
        } else if (y === bot - 1) {
          level = 3;
        } else {
          const dx = px - icx;
          const dy = y + 0.5 - icy;
          const d2 = dx * dx + dy * dy;
          if (d2 < ri2) {
            let inPupil;
            if (serpent) {
              const v = dy / pyr;
              inPupil = v > -1 && v < 1 && Math.abs(dx) < pw * (1 - v * v) + 0.35;
            } else {
              inPupil = d2 < pr * pr;
            }
            if (inPupil) level = 0;
            else if (d2 > rim2) level = 4;
            else level = (x + y) & 1 ? 3 : 2;
          } else {
            level = 1;
          }
        }
        lv[y * sw + x] = level;
      }
    }

    // catch-light, only where the iris is actually visible
    if (K > 0.5 && ri >= 5) {
      const gx = Math.round(icx - ri * 0.42);
      const gy = Math.round(icy - ri * 0.38);
      const n = ri >= 12 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const x = gx + i;
          const y = gy + j;
          if (x < 0 || x >= sw || y < 0 || y >= sh) continue;
          const cur = lv[y * sw + x];
          if (cur === 2 || cur === 3) lv[y * sw + x] = 4;
        }
      }
    }
  }

  /** Which of his lines are on the glass: from `first` to `cur`, the one being written, with `left` letters of it. */
  function speechWindow() {
    const s = speech;
    const last = s.lines.length - 1;
    let cur = 0;
    let left = s.typed;
    while (cur < last && left > Font.length(s.lines[cur])) left -= Font.length(s.lines[cur++]);
    return { first: Math.max(0, cur - speechRows() + 1), cur, left };
  }

  /** Draw what he is saying, as far as it has been typed, with the block cursor. */
  function drawSpeech(lv) {
    const s = speech;
    if (s.phase === 'none' || s.phase === 'wait') return;
    if (s.phase === 'out' && (s.full || reveal < 0.5)) return;
    const { first, cur, left } = speechWindow();
    // where its first line goes does not depend on how much is written: nothing moves until it has to scroll
    const rows = speechRows();
    const x0 = 3;
    const y0 = s.full ? Math.max(3, (L.sh - Math.min(s.lines.length, rows) * LINE_H) >> 1) : L.sh - L.textH + 3;
    let end = x0;
    for (let i = first; i <= cur; i++) {
      const shown = i < cur || left >= Font.length(s.lines[i]) ? s.lines[i] : Array.from(s.lines[i]).slice(0, Math.max(0, Math.floor(left))).join('');
      end = Font.draw(lv, L.sw, L.sh, x0, y0 + (i - first) * LINE_H, shown, 4);
    }
    // block cursor: solid while typing, blinking afterwards
    const blinkOn = Math.floor(T * 2.2) % 2 === 0;
    if (s.phase === 'typing' || (s.phase === 'hold' && blinkOn)) {
      if (end + Font.GLYPH_W <= L.sw - 1) Font.draw(lv, L.sw, L.sh, end, y0 + (cur - first) * LINE_H, '█', 4);
    }
  }

  /** Draw the start-up text, scrolled so that the line being written is the last one. */
  function drawBootText(lv) {
    const b = boot;
    const rows = L.bootRows;
    if (!rows || !b.lines.length) return;
    const first = Math.max(0, b.cur - rows + 1);
    for (let i = first; i <= b.cur && i < b.lines.length; i++) {
      const line = b.lines[i];
      const y = 3 + (i - first) * LINE_H;
      const shown = i < b.cur || b.typed >= Font.length(line) ? line : Array.from(line).slice(0, Math.max(0, Math.floor(b.typed))).join('');
      const end = Font.draw(lv, L.sw, L.sh, 3, y, shown, i === b.cur ? 4 : 3);
      if (i === b.cur && end + Font.GLYPH_W <= L.sw - 1 && Math.floor(T * 4) % 2 === 0) {
        Font.draw(lv, L.sw, L.sh, end, y, '█', 4);
      }
    }
  }

  /* ====================================================================
   * Composing the frame
   * ================================================================== */

  function composeScreen(lv) {
    const { W, sx, sy, sw, sh } = L;
    // CRT warm-up: a line that opens into the picture
    let band = sh;
    let lineW = sw;
    if (power <= 0) band = 0;
    else if (power < 0.3) {
      band = 1;
      lineW = Math.max(2, Math.round(sw * (power / 0.3)));
    } else if (power < 1) {
      band = Math.max(1, Math.round(sh * ease((power - 0.3) / 0.7)));
    }
    const bandTop = (sh - band) >> 1;
    const bandBot = bandTop + band;
    const scan = cfg.crtEffects;
    const shift = glitch.shift;

    for (let y = 0; y < sh; y++) {
      const fromEnd = sh - 1 - y;
      const cut = y < 2 ? 2 - y : fromEnd < 2 ? 2 - fromEnd : 0; // rounded tube corners
      const lit = y >= bandTop && y < bandBot;
      const table = scan && y & 1 ? lutDim : lut;
      const dx = shift ? shift[y] : 0;
      const row = (sy + y) * W + sx;
      for (let x = cut; x < sw - cut; x++) {
        let c;
        if (!lit) {
          c = GLASS_OFF;
        } else if (band === 1) {
          c = Math.abs(x + 0.5 - sw / 2) <= lineW / 2 ? lut[4] : GLASS_OFF;
        } else {
          const src = x - dx;
          c = table[src >= 0 && src < sw ? lv[y * sw + src] : 0];
        }
        frame32[row + x] = c;
      }
    }

    // a glint on the glass, top-left
    if (sw >= 40) {
      const shine = [
        [3, 2],
        [4, 2],
        [5, 2],
        [2, 3],
        [2, 4],
      ];
      for (const [gx, gy] of shine) {
        const i = (sy + gy) * W + sx + gx;
        const c = frame32[i];
        const r = c & 255;
        const g = (c >> 8) & 255;
        const b = (c >> 16) & 255;
        frame32[i] = rgba(Math.round(lerp(r, 255, 0.2)), Math.round(lerp(g, 255, 0.2)), Math.round(lerp(b, 255, 0.2)));
      }
    }
  }

  /** How bright the light on the case is: steady when he is on, flickering as he writes, slowly pulsing as he sleeps. */
  function ledLevel() {
    if (boot.phase === 'off') return 0;
    if (boot.phase === 'shutdown') return power > 0.5 ? 3 : 1;
    if (asleep) return Math.sin(T * 1.6) > 0.3 ? 2 : 1;
    if (speech.phase === 'typing' || boot.phase === 'text') return Math.floor(T * 14) % 2 ? 4 : 2;
    return 4;
  }

  /** Paint the light on the case. */
  function drawLed(level) {
    const { W, led } = L;
    const k = LEVEL_T[level];
    const c = rgba(
      Math.round(lerp(LED_OFF[0], LED_ON[0], k)),
      Math.round(lerp(LED_OFF[1], LED_ON[1], k)),
      Math.round(lerp(LED_OFF[2], LED_ON[2], k))
    );
    for (let y = led.y; y < led.y + led.h; y++) {
      for (let x = led.x; x < led.x + led.w; x++) frame32[y * W + x] = c;
    }
  }

  /** Draw one frame: the case, whatever is on the glass, the light, and the glow. */
  function render() {
    if (!L || !frame32) return;
    frame32.set(L.caseBuf);
    const lv = L.lv;
    lv.fill(0);
    // a shutdown collapses whatever was on the glass at the time
    const phase = boot.phase === 'shutdown' ? boot.was : boot.phase;
    if (phase === 'text' || phase === 'textHold') {
      drawBootText(lv);
    } else if (menu.open && (phase === 'wake' || phase === 'done')) {
      drawMenu(lv);
    } else if (leaking()) {
      drawLeak(lv);
    } else if (phase === 'wake' || phase === 'done') {
      if (!eyeAway() || speech.phase === 'wait') drawEye(lv);
      drawSpeech(lv);
    }
    composeScreen(lv);
    drawLed(ledLevel());
    ctx.putImageData(image, 0, 0);

    if (glowCtx && cfg.crtEffects) {
      glowCtx.clearRect(0, 0, L.W, L.H);
      glowCtx.drawImage(canvas, L.sx, L.sy, L.sw, L.sh, L.sx, L.sy, L.sw, L.sh);
    }
  }

  /** Everything that affects the picture, quantised; equal string = same frame. */
  function signature() {
    if (!L) return '';
    const q = (v) => Math.round(v * 24);
    const s = speech;
    return [
      Math.round(eye.ox * L.hw * 0.5),
      Math.round(eye.oy * L.a * GAZE_Y),
      q(eye.k * eye.awake),
      q(eye.open),
      q(eye.flat),
      Math.round(eye.tilt * 80),
      q(eye.lower),
      q(eye.pupil),
      eyeCentreY(),
      s.phase,
      Math.floor(Math.min(s.typed, 9999)),
      s.phase === 'hold' || menu.open ? Math.floor(T * 2.2) % 2 : 0, // the cursor after his words, or on the line to pick
      boot.phase,
      boot.cur,
      Math.floor(Math.min(boot.typed, 9999)),
      boot.phase === 'text' ? Math.floor(T * 4) % 2 : 0,
      q(power),
      glitch.shift ? glitch.nextShuffle : 0,
      leaking() ? leak.shown : 0,
      menu.open ? menu.id + '/' + menu.rows.length + '/' + menu.hover + (menu.echo ? '/' + echoed() + (menu.echo.t * 1000 >= menu.echo.at[menu.echo.at.length - 1]) : '') : '',
      ledLevel(),
      asleep ? Math.floor((T - fellAsleepAt) * 0.9) % 3 : 0,
    ].join(',');
  }

  /* ====================================================================
   * Main loop
   * ================================================================== */

  function step(dt) {
    T += dt;
    if (T >= settleAt) needsLayout = true;
    if (needsLayout) layout();
    if (!L) return;
    updateBoot(dt);
    updateSpeech(dt);
    updateMenu(dt);
    updateEye(dt);
    updateGlitch();
    const sig = signature();
    if (sig !== lastSignature) {
      lastSignature = sig;
      render();
    }
  }

  let lastFrame = 0;
  let running = false;
  let dozeTimer = 0;

  /**
   * His eye is shut and nothing else is on the glass: all that moves is the
   * z's and the light on the case, a few times a second. There is no need
   * to look sixty times a second whether anything has changed.
   */
  const dozing = () =>
    asleep && eye.awake < 0.02 && boot.phase === 'done' && speech.phase === 'none' && !menu.open && !menu.asked && T >= glitch.until && !needsLayout && settleAt === Infinity;

  /** The real-time loop: one step of the simulation, at most every 22 ms; while he sleeps, every DOZE_TICK. */
  function frame(now) {
    if (!running) return;
    const elapsed = now - lastFrame;
    if (elapsed >= 22) {
      lastFrame = now;
      // Awake, a frame that comes late does not make him jump. Asleep, his
      // clock keeps up with the one on the wall, however seldom it is looked at.
      step(dozing() ? Math.max(0, elapsed / 1000) : Math.min(0.1, elapsed / 1000));
    }
    if (dozing()) {
      dozeTimer = setTimeout(() => {
        dozeTimer = 0;
        frame(performance.now());
      }, DOZE_TICK);
    } else requestAnimationFrame(frame);
  }

  /** Something happened: do not wait for the slow clock. */
  function kick() {
    if (!dozeTimer) return;
    clearTimeout(dozeTimer);
    dozeTimer = 0;
    requestAnimationFrame(frame);
  }

  /* ====================================================================
   * Messages from the extension host
   * ================================================================== */

  function applyConfig(next) {
    if (!next) return;
    const before = cfg.showCaption;
    const had = JSON.stringify(cfg.fragments);
    for (const key of Object.keys(cfg)) {
      if (next[key] !== undefined && key !== 'reducedMotion') cfg[key] = next[key];
    }
    if (!Array.isArray(cfg.fragments)) cfg.fragments = [];
    if (JSON.stringify(cfg.fragments) !== had) leak.bag = []; // other sentences, or another language: start the round again
    cfg.sleepAfter = Math.max(0, Number(cfg.sleepAfter) || 0);
    cfg.sleepFor = Math.max(0, Number(cfg.sleepFor) || 0);
    rebuildPalette();
    if (glow) glow.style.display = cfg.crtEffects && L ? 'block' : 'none';
    if (before !== cfg.showCaption || L) needsLayout = true;
  }

  /** A message from the extension host. */
  function onMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'config':
        applyConfig(msg.config);
        break;
      case 'boot':
        startBoot(msg);
        break;
      case 'say':
        if (menu.open || menu.asked) break; // he is waiting for an answer: one thing at a time
        if (boot.phase === 'done') tell(msg);
        else if (boot.phase !== 'off') {
          // still starting up: say it once the eye is open
          boot.greeting = msg.text;
          boot.greetingMood = msg.mood || '';
        }
        break;
      case 'mood':
        setMood(msg.mood, msg.seconds || 0);
        break;
      case 'hint':
        hint.u = Number(msg.u) || 0;
        hint.v = Number(msg.v) || 0;
        hint.px = Number.isFinite(msg.row) && msg.lineH > 0 && msg.charW > 0;
        if (hint.px) {
          hint.row = Number(msg.row);
          hint.col = Number(msg.col) || 0;
          hint.lineH = Number(msg.lineH);
          hint.charW = Number(msg.charW);
          hint.gutter = Number(msg.gutter) || 0;
          hint.groups = Math.max(1, Number(msg.groups) || 1);
          hint.group = Number(msg.group) || 0;
        }
        hint.t = T;
        signOfLife();
        break;
      case 'attend':
        // something happened somewhere in the window
        focus.where = String(msg.where || 'editor');
        focus.u = msg.u === undefined ? 0.5 : Number(msg.u) || 0;
        focus.v = msg.v === undefined ? 0.5 : Number(msg.v) || 0;
        focus.t = T;
        if (msg.grab) {
          // worth dropping everything for, and the pointer does not get to steal it back at once
          focus.holdUntil = T + 1.6;
          grabAttention(4);
        }
        notice();
        break;
      case 'power':
        if (!msg.on) shutDown(!!msg.instant);
        break;
      case 'pointer':
        onFarSample(Number(msg.x) || 0, Number(msg.y) || 0);
        break;
      case 'pointerOff':
        resetFar();
        break;
      case 'activity':
        signOfLife();
        break;
      case 'glitch':
        startGlitch(msg.seconds);
        break;
      case 'menu':
        if (msg.close) {
          if (speech.next && speech.next.type === 'menu') speech.next = null;
          closeMenu();
          setCaption('');
        } else tell(msg);
        break;
      case 'blink':
        blinkNow(msg.hold);
        break;
      case 'sleep':
        fallAsleep();
        break;
      case 'rest':
        // the window went to the background, or came back
        setResting(msg.on);
        break;
      default:
        break;
    }
    kick(); // whatever it was, it is acted on now and not at the next tick of a sleeper's clock
  }

  /* ====================================================================
   * Start-up
   * ================================================================== */

  function hitTest(e) {
    if (!L) return null;
    const sc = cssScale();
    const lx = (e.clientX - L.cssLeft) / sc;
    const ly = (e.clientY - L.cssTop) / sc;
    if (lx < L.mx || lx >= L.mx + L.mw || ly < L.my || ly >= L.my + L.mh) return null;
    const z = L.powerZone;
    if (lx >= z.x && lx < z.x + z.w && ly >= z.y && ly < z.y + z.h) return 'power';
    const ex = lx - (L.sx + L.sw / 2);
    const ey = ly - (L.sy + eyeCentreY());
    if (!eyeAway() && Math.abs(ex) <= L.hw && Math.abs(ey) <= L.a) return 'eye';
    return 'case';
  }

  /** He was clicked: on his light (the switch), on his eye, or anywhere else on the terminal. */
  function poke(target) {
    // The host owns the power state (there may be several Miltons on screen),
    // so the switch only asks.
    if (boot.phase === 'off' || boot.phase === 'shutdown') {
      if (boot.phase === 'off') post({ type: 'power', on: true });
      return;
    }
    if (target === 'power') {
      post({ type: 'power', on: false });
      return;
    }
    signOfLife();
    if (boot.phase !== 'done') return;
    if (menu.open || menu.asked) return; // he is asking something: a prod is not an answer
    grabAttention(4); // he looks at whoever is prodding him
    if (target === 'eye') {
      blinkNow(0.3);
      setMood('stern', 2.5);
    }
    if (writing()) hurry(); // he finishes what he is saying before he answers anything else
    else post({ type: 'poke', target });
  }

  /** Find the page's elements, listen for events, and tell the host that the page is ready. */
  function init() {
    surfaceKind = (document.body && document.body.dataset.surface) || '';
    canvas = document.getElementById('crt');
    glow = document.getElementById('glow');
    captionEl = document.getElementById('caption');
    ctx = canvas.getContext('2d');
    glowCtx = glow ? glow.getContext('2d') : null;

    const motion = globalThis.matchMedia ? globalThis.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const readMotion = () => {
      cfg.reducedMotion = !!(motion && motion.matches) || document.body.classList.contains('vscode-reduce-motion');
    };
    readMotion();
    if (motion && motion.addEventListener) motion.addEventListener('change', readMotion);

    rebuildPalette();
    layout();

    window.addEventListener('resize', onResize);
    if (typeof ResizeObserver === 'function') new ResizeObserver(onResize).observe(document.documentElement);
    window.addEventListener('mousemove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('blur', () => onPointerLeave(null));
    window.addEventListener('message', (ev) => onMessage(ev.data));
    window.addEventListener('contextmenu', (ev) => ev.preventDefault());
    canvas.addEventListener('click', (ev) => {
      signOfLife();
      const target = hitTest(ev);
      // with lines up to pick from, a click is an answer (the light is still the switch)
      if (menu.open && target !== 'power') {
        const answer = menuHit(ev);
        if (answer >= 0) pickOption(answer);
        else if (target) askAgain();
      } else if (target) poke(target);
    });
    window.addEventListener('keydown', (ev) => {
      signOfLife();
      if (menuKey(ev.key)) ev.preventDefault();
    });
    canvas.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        poke('case');
      }
    });

    running = true;
    lastFrame = performance.now();
    requestAnimationFrame(frame);
    post({ type: 'ready' });
  }

  // Hooks for the test harness (and for poking at things from DevTools).
  globalThis.MiltonDebug = {
    cfg,
    eye,
    blink,
    far,
    ptr,
    geo,
    hint,
    speech,
    boot,
    attention,
    focus,
    BLINK,
    TYPE_CPS,
    TYPE_LEAD,
    LINE_STAY,
    MOODS,
    get eyeAway() {
      return eyeAway();
    },
    speechWindow,
    get following() {
      return following();
    },
    get power() {
      return power;
    },
    shutDown,
    get layout() {
      return L;
    },
    get time() {
      return T;
    },
    get asleep() {
      return asleep;
    },
    get resting() {
      return resting;
    },
    /** Up in the middle of a nap, with nobody there. */
    get stirring() {
      return stirUntil >= 0;
    },
    get dozing() {
      return dozing();
    },
    STIR,
    WAKE_HEARD,
    DOZE_TICK,
    seed(n) {
      rng = mulberry32(n >>> 0);
    },
    /** Stop the real-time loop and drive the simulation by hand. */
    freeze() {
      running = false;
    },
    /** Run the simulation for this many seconds, in steps of dt. */
    advance(seconds, dt) {
      dt = dt || 1 / 60;
      for (let t = 0; t < seconds - 1e-9; t += dt) step(dt);
      lastSignature = '';
      step(0);
    },
    step,
    hitTest,
    message: onMessage,
    say,
    startBoot,
    setMood,
    blinkNow,
    startGlitch,
    glitch,
    leak,
    LEAK,
    LEAK_CHANCE,
    get leaking() {
      return leaking();
    },
    layFragment,
    showFragment,
    menu,
    askMenu,
    pickOption,
    menuHit,
    menuKey,
    ECHO,
    CASES,
    chooseLayout,
    geometry,
    gazeAt,
    CHROME,
    hintPoint,
    focusPoint,
    editorRect,
    placeInWindow,
    eyeCentre: eyeCentreCss,
    SETTLE,
    FLICK_HOLD,
    axes,
    /** Pretend the panel has this size ({w, h, dpr}) and say so, as a resize would. */
    resizeTo(size) {
      panelSize = size ? () => size : () => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight, dpr: globalThis.devicePixelRatio || 1 });
      onResize();
    },
    /** The monitor's box on the page, in CSS px, as it is shown right now. */
    monitorBox() {
      const sc = cssScale();
      return { x: L.cssLeft + L.mx * sc, y: L.cssTop + L.my * sc, w: L.mw * sc, h: L.mh * sc };
    },
    /** Pretend the VS Code window is this big, and that this page is that kind of surface. */
    pretend(size, kind) {
      windowSize = size ? () => size : () => ({ w: globalThis.outerWidth, h: globalThis.outerHeight });
      if (kind !== undefined) surfaceKind = kind;
      geo.valid = false;
      geo.triedFor = '';
      geo.savedAt = -1e9;
    },
    relayout() {
      needsLayout = true;
    },
  };

  // If anything throws in here, say so where it can be read (Output > Milton).
  window.addEventListener('error', (ev) => {
    post({ type: 'error', message: String(ev.message || ev.error) + ' @' + (ev.lineno || 0) + ':' + (ev.colno || 0) });
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

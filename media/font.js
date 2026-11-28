/*
 * Milton — 5x7 bitmap font (in a 5x9 cell).
 *
 * Every glyph is 5 cells wide ('#' = lit). Capitals and digits fill rows 0-6;
 * row 6 is the baseline. Lowercase letters use rows 2-6, which leaves rows
 * 0-1 free for the Spanish accents, and the few letters with a tail (g j p q
 * y , ;) continue into rows 7-8. Glyphs written with 7 rows are padded.
 *
 * Loaded as a plain script in the webview (no bundler) and attached to
 * globalThis so it can also be exercised from Node in tests.
 */
(function (root) {
  'use strict';

  const GLYPH_W = 5;
  const GLYPH_H = 9; // cell height, including the two descender rows
  const CAP_H = 7; // height of a capital letter
  const ADVANCE = 6; // glyph width + 1px of tracking

  const SOURCE = {
    ' ': '...../...../...../...../...../...../.....',

    // ---- capitals ----
    A: '.###./#...#/#...#/#####/#...#/#...#/#...#',
    B: '####./#...#/#...#/####./#...#/#...#/####.',
    C: '.###./#...#/#..../#..../#..../#...#/.###.',
    D: '####./#...#/#...#/#...#/#...#/#...#/####.',
    E: '#####/#..../#..../####./#..../#..../#####',
    F: '#####/#..../#..../####./#..../#..../#....',
    G: '.###./#...#/#..../#.###/#...#/#...#/.####',
    H: '#...#/#...#/#...#/#####/#...#/#...#/#...#',
    I: '.###./..#../..#../..#../..#../..#../.###.',
    J: '..###/...#./...#./...#./...#./#..#./.##..',
    K: '#...#/#..#./#.#../##.../#.#../#..#./#...#',
    L: '#..../#..../#..../#..../#..../#..../#####',
    M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
    N: '#...#/#...#/##..#/#.#.#/#..##/#...#/#...#',
    O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
    P: '####./#...#/#...#/####./#..../#..../#....',
    Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#',
    R: '####./#...#/#...#/####./#.#../#..#./#...#',
    S: '.####/#..../#..../.###./....#/....#/####.',
    T: '#####/..#../..#../..#../..#../..#../..#..',
    U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
    V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
    W: '#...#/#...#/#...#/#.#.#/#.#.#/#.#.#/.#.#.',
    X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
    Y: '#...#/#...#/#...#/.#.#./..#../..#../..#..',
    Z: '#####/....#/...#./..#../.#.../#..../#####',

    // ---- lowercase ----
    a: '...../...../.###./....#/.####/#...#/.####',
    b: '#..../#..../#.##./##..#/#...#/#...#/####.',
    c: '...../...../.###./#..../#..../#...#/.###.',
    d: '....#/....#/.##.#/#..##/#...#/#...#/.####',
    e: '...../...../.###./#...#/#####/#..../.###.',
    f: '..##./.#..#/.#.../###../.#.../.#.../.#...',
    g: '...../...../.####/#...#/#...#/#...#/.####/....#/.###.',
    h: '#..../#..../#.##./##..#/#...#/#...#/#...#',
    i: '..#../...../.##../..#../..#../..#../.###.',
    j: '...#./...../..##./...#./...#./...#./...#./#..#./.##..',
    k: '#..../#..../#..#./#.#../##.../#.#../#..#.',
    l: '.##../..#../..#../..#../..#../..#../.###.',
    m: '...../...../##.#./#.#.#/#.#.#/#...#/#...#',
    n: '...../...../#.##./##..#/#...#/#...#/#...#',
    o: '...../...../.###./#...#/#...#/#...#/.###.',
    p: '...../...../####./#...#/#...#/#...#/####./#..../#....',
    q: '...../...../.####/#...#/#...#/#...#/.####/....#/....#',
    r: '...../...../#.##./##..#/#..../#..../#....',
    s: '...../...../.###./#..../.###./....#/####.',
    t: '.#.../.#.../###../.#.../.#.../.#..#/..##.',
    u: '...../...../#...#/#...#/#...#/#..##/.##.#',
    v: '...../...../#...#/#...#/#...#/.#.#./..#..',
    w: '...../...../#...#/#...#/#.#.#/#.#.#/.#.#.',
    x: '...../...../#...#/.#.#./..#../.#.#./#...#',
    y: '...../...../#...#/#...#/#...#/#...#/.####/....#/.###.',
    z: '...../...../#####/...#./..#../.#.../#####',

    // ---- digits ----
    0: '.###./#...#/#..##/#.#.#/##..#/#...#/.###.',
    1: '..#../.##../..#../..#../..#../..#../.###.',
    2: '.###./#...#/....#/...#./..#../.#.../#####',
    3: '#####/...#./..#../...#./....#/#...#/.###.',
    4: '...#./..##./.#.#./#..#./#####/...#./...#.',
    5: '#####/#..../####./....#/....#/#...#/.###.',
    6: '..##./.#.../#..../####./#...#/#...#/.###.',
    7: '#####/....#/...#./..#../.#.../.#.../.#...',
    8: '.###./#...#/#...#/.###./#...#/#...#/.###.',
    9: '.###./#...#/#...#/.####/....#/...#./.##..',

    // ---- punctuation ----
    '!': '..#../..#../..#../..#../..#../...../..#..',
    '"': '.#.#./.#.#./.#.#./...../...../...../.....',
    '#': '.#.#./.#.#./#####/.#.#./#####/.#.#./.#.#.',
    $: '..#../.####/#.#../.###./..#.#/####./..#..',
    '%': '##.../##..#/...#./..#../.#.../#..##/...##',
    '&': '.##../#..#./#.#../.#.../#.#.#/#..#./.##.#',
    "'": '..#../..#../.#.../...../...../...../.....',
    '(': '...#./..#../.#.../.#.../.#.../..#../...#.',
    ')': '.#.../..#../...#./...#./...#./..#../.#...',
    '*': '...../..#../#.#.#/.###./#.#.#/..#../.....',
    '+': '...../..#../..#../#####/..#../..#../.....',
    ',': '...../...../...../...../...../.##../.##../..#../.#...',
    '-': '...../...../...../#####/...../...../.....',
    '.': '...../...../...../...../...../.##../.##..',
    '/': '...../....#/...#./..#../.#.../#..../.....',
    ':': '...../.##../.##../...../.##../.##../.....',
    ';': '...../...../.##../.##../...../.##../.##../..#../.#...',
    '<': '...#./..#../.#.../#..../.#.../..#../...#.',
    '=': '...../...../#####/...../#####/...../.....',
    '>': '.#.../..#../...#./....#/...#./..#../.#...',
    '?': '.###./#...#/....#/...#./..#../...../..#..',
    '@': '.###./#...#/....#/.##.#/#.#.#/#.#.#/.###.',
    '[': '.###./.#.../.#.../.#.../.#.../.#.../.###.',
    '\\': '...../#..../.#.../..#../...#./....#/.....',
    ']': '.###./...#./...#./...#./...#./...#./.###.',
    '^': '..#../.#.#./#...#/...../...../...../.....',
    _: '...../...../...../...../...../...../#####',
    '`': '.#.../..#../...#./...../...../...../.....',
    '{': '...#./..#../..#../.#.../..#../..#../...#.',
    '|': '..#../..#../..#../..#../..#../..#../..#..',
    '}': '.#.../..#../..#../...#./..#../..#../.#...',
    '~': '...../...../.#.../#.#.#/...#./...../.....',

    // ---- Spanish (accented capitals trade a row of height for the accent) ----
    'á': '...#./..#../.###./....#/.####/#...#/.####',
    'é': '...#./..#../.###./#...#/#####/#..../.###.',
    'í': '...#./..#../.##../..#../..#../..#../.###.',
    'ó': '...#./..#../.###./#...#/#...#/#...#/.###.',
    'ú': '...#./..#../#...#/#...#/#...#/#..##/.##.#',
    'ü': '.#.#./...../#...#/#...#/#...#/#..##/.##.#',
    'ñ': '.##.#/#.##./...../#.##./##..#/#...#/#...#',
    'Ñ': '.##.#/#.##./#...#/##..#/#.#.#/#..##/#...#',
    '¿': '..#../...../..#../.#.../#..../#...#/.###.',
    '¡': '..#../...../..#../..#../..#../..#../..#..',
    'Á': '...#./.###./#...#/#...#/#####/#...#/#...#',
    'É': '...#./#####/#..../####./#..../#..../#####',
    'Í': '...#./.###./..#../..#../..#../..#../.###.',
    'Ó': '...#./.###./#...#/#...#/#...#/#...#/.###.',
    'Ú': '...#./#...#/#...#/#...#/#...#/#...#/.###.',
    'Ü': '.#.#./#...#/#...#/#...#/#...#/#...#/.###.',

    // ---- terminal symbols ----
    '█': '#####/#####/#####/#####/#####/#####/#####',
    '▒': '#.#.#/.#.#./#.#.#/.#.#./#.#.#/.#.#./#.#.#',
    '░': '#.#.#/...../.#.#./...../#.#.#/...../.#.#.',
    '…': '...../...../...../...../...../...../#.#.#',
    '—': '...../...../...../#####/...../...../.....',
    '•': '...../...../.###./.###./.###./...../.....',
    '→': '...../..#../...#./#####/...#./..#../.....',
    '←': '...../..#../.#.../#####/.#.../..#../.....',
    '↑': '..#../.###./#.#.#/..#../..#../..#../.....',
    '↓': '...../..#../..#../..#../#.#.#/.###./..#..',
    '°': '.##../#..#./#..#./.##../...../...../.....',
    '✓': '...../....#/....#/...#./#.#../.#.../.....',
    '×': '...../#...#/.#.#./..#../.#.#./#...#/.....',

    // drawn for anything we have no glyph for
    '�': '#####/#...#/#...#/#...#/#...#/#...#/#####',
  };

  // Typographic characters that should fall back to something we do have.
  const ALIASES = {
    '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"',
    '–': '-', '−': '-', ' ': ' ', '\t': ' ', '«': '"', '»': '"',
    '·': '•', '█': '█',
  };

  /** @type {Map<string, number[]>} glyph -> 7 row bitmasks (bit 4 = leftmost cell) */
  const glyphs = new Map();
  for (const ch of Object.keys(SOURCE)) {
    const rows = SOURCE[ch].split('/');
    if (rows.length === CAP_H) rows.push('.....', '.....');
    if (rows.length !== GLYPH_H || rows.some((r) => r.length !== GLYPH_W)) {
      throw new Error('MiltonFont: malformed glyph ' + JSON.stringify(ch));
    }
    glyphs.set(ch, rows.map((row) => {
      let bits = 0;
      for (let i = 0; i < GLYPH_W; i++) {
        bits = (bits << 1) | (row[i] === '#' ? 1 : 0);
      }
      return bits;
    }));
  }

  const MISSING = glyphs.get('�');

  /** The bitmap of a character: its own, that of a look-alike, that of the letter without its accent, or a box. */
  function glyphFor(ch) {
    let g = glyphs.get(ch);
    if (g) return g;
    const alias = ALIASES[ch];
    if (alias) return glyphs.get(alias);
    // Unknown accented letter: drop the diacritic rather than show a box.
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (base && base !== ch) {
      g = glyphs.get(base[0]);
      if (g) return g;
    }
    return MISSING;
  }

  /** True when the font can draw `ch` without falling back to the box. */
  function has(ch) {
    return glyphFor(ch) !== MISSING;
  }

  /**
   * Draw `text` into a one-byte-per-pixel buffer.
   * @param {Uint8Array} buf   target buffer (row-major)
   * @param {number} bw        buffer width
   * @param {number} bh        buffer height
   * @param {number} x         left of the first glyph
   * @param {number} y         top of the glyph row
   * @param {string} text
   * @param {number} value     byte to write for lit cells
   * @returns {number} x position after the last glyph
   */
  function draw(buf, bw, bh, x, y, text, value) {
    let pen = x;
    for (const ch of text) {
      const g = glyphFor(ch);
      for (let row = 0; row < GLYPH_H; row++) {
        const py = y + row;
        if (py < 0 || py >= bh) continue;
        const bits = g[row];
        if (!bits) continue;
        for (let col = 0; col < GLYPH_W; col++) {
          if (bits & (1 << (GLYPH_W - 1 - col))) {
            const px = pen + col;
            if (px >= 0 && px < bw) buf[py * bw + px] = value;
          }
        }
      }
      pen += ADVANCE;
    }
    return pen;
  }

  /** Number of characters as the renderer counts them (code points). */
  function length(text) {
    let n = 0;
    // eslint-disable-next-line no-unused-vars
    for (const _ of text) n++;
    return n;
  }

  /**
   * Greedy word wrap to `cols` characters. Explicit "\n" forces a break and
   * words longer than a line are split.
   * @returns {string[]}
   */
  function wrap(text, cols) {
    const out = [];
    if (cols < 1) return out;
    for (const para of String(text).split('\n')) {
      let line = []; // code points on the line being built
      for (const rawWord of para.split(/\s+/)) {
        if (!rawWord) continue;
        let word = Array.from(rawWord);
        while (word.length) {
          const gap = line.length ? 1 : 0;
          if (line.length + gap + word.length <= cols) {
            if (gap) line.push(' ');
            line.push(...word);
            word = [];
          } else if (word.length <= cols) {
            // fits on a line of its own: flush and retry
            out.push(line.join(''));
            line = [];
          } else {
            // longer than a whole line: use what is left, then keep splitting
            const room = cols - line.length - gap;
            if (room >= 2) {
              if (gap) line.push(' ');
              line.push(...word.slice(0, room));
              word = word.slice(room);
            }
            out.push(line.join(''));
            line = [];
          }
        }
      }
      out.push(line.join(''));
    }
    // collapse the blank line a trailing "\n" would leave behind
    while (out.length && out[out.length - 1] === '') out.pop();
    return out;
  }

  root.MiltonFont = {
    GLYPH_W,
    GLYPH_H,
    CAP_H,
    ADVANCE,
    glyphFor,
    has,
    draw,
    length,
    wrap,
    /** every character with its own glyph, for the test sheet */
    characters: () => Array.from(glyphs.keys()).filter((c) => c !== '�'),
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

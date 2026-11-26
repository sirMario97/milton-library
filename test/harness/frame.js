/*
 * Drives one Milton webview deterministically from URL parameters, so a
 * headless browser can photograph a known state. Not shipped with the
 * extension (see .vscodeignore).
 *
 *   bg        page background (stands in for the VS Code theme)
 *   phosphor  cream | green | amber | blue
 *   case      classic | blue | gold | black
 *   leak      a sentence to let through a glitch; sealed=1 shows it as bytes only
 *   menu      answers to pick from, "Yes|No"; ask = the question above them; hover = the one under the pointer
 *   eye       ascii | human | serpent
 *   fx        0 disables CRT effects
 *   caption   1 shows the caption
 *   boot      quick (default) | full | none
 *   t0        seconds to run after boot starts (default: long enough to finish)
 *   mood      expression to hold
 *   mx,my     pointer position inside the frame, as fractions of its size
 *   far       "x,y" OS pointer position to feed after calibrating (see calib)
 *   hint      "u,v" caret position in the editor
 *   say       text to speak
 *   blink     0..1 force the lids to this openness
 *   glitch    1 freezes a glitch on screen
 *   sleep     1 puts him to sleep
 *   t         seconds to run after applying the above (default 1.5)
 *   off       switch him off and run this many more seconds
 *   live      1 keeps the real-time loop running instead of freezing
 */
(function () {
  'use strict';
  // milton.js initialises on DOMContentLoaded; registering afterwards runs us after it.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main);
  else main();

  function main() {
  const q = new URLSearchParams(location.search);
  const D = globalThis.MiltonDebug;
  const num = (key, fallback) => (q.has(key) ? Number(q.get(key)) : fallback);
  const pair = (key) => q.get(key).split(',').map(Number);

  document.body.style.background = q.get('bg') || '#1e1e1e';
  const live = q.get('live') === '1';
  if (!live) D.freeze();
  D.seed(num('seed', 7));

  D.message({
    type: 'config',
    config: {
      phosphor: q.get('phosphor') || 'cream',
      caseColor: q.get('case') || 'classic',
      fragments: q.has('leak') ? [{ text: q.get('leak'), sealed: q.get('sealed') === '1' }] : [],
      eyeStyle: q.get('eye') || 'ascii',
      crtEffects: q.get('fx') !== '0',
      showCaption: q.get('caption') === '1',
      sleepAfter: num('sleepAfter', 300),
    },
  });
  // Photographs are of him looking at something, not of where his mind
  // happened to wander: keep him attentive unless a frame asks otherwise.
  if (q.get('wander') !== '1') {
    D.attention.mode = 'follow';
    D.attention.until = 1e9;
  }

  const BOOT_LINES = [
    'MLA 9.71 library assistant',
    'checking archive... 4% readable',
    'plain language interface: ok',
    'support session opened',
    '',
    'hello, guest.',
  ];
  const bootMode = q.get('boot') || 'quick';
  if (bootMode === 'full') D.startBoot({ lines: BOOT_LINES, greeting: q.get('greet') || '' });
  else if (bootMode === 'quick') D.startBoot({ quick: true, greeting: q.get('greet') || '' });

  if (live) return;

  const w = document.documentElement.clientWidth;
  const h = document.documentElement.clientHeight;
  const move = (fx, fy) => {
    window.dispatchEvent(
      new MouseEvent('mousemove', { clientX: fx * w, clientY: fy * h, screenX: 100 + fx * w, screenY: 400 + fy * h })
    );
  };

  D.advance(num('t0', bootMode === 'full' ? 0 : 2));
  D.blink.next = 1e9; // no surprise blinks in still photographs

  if (q.has('mood')) D.setMood(q.get('mood'), 0);
  if (q.has('mx')) move(num('mx', 0.5), num('my', 0.5));
  if (q.has('hint')) {
    const [u, v] = pair('hint');
    D.message({ type: 'hint', u, v });
  }
  if (q.has('far')) {
    // Teach the mapping by sweeping the pointer across the frame while the
    // "OS" reports the same motion in its own units (here: 2x scale, offset).
    const scale = num('farScale', 2);
    const ox = 640;
    const oy = 300;
    for (let i = 0; i <= 12; i++) {
      const fx = 0.1 + (0.8 * i) / 12;
      const fy = 0.2 + (0.5 * i) / 12;
      move(fx, fy);
      D.message({ type: 'pointer', x: ox + fx * w * scale, y: oy + fy * h * scale });
      D.advance(0.03);
    }
    document.documentElement.dispatchEvent(new MouseEvent('mouseleave', { clientX: w + 2, clientY: h / 2 }));
    const [px, py] = pair('far');
    // target given in client coordinates; convert to "OS" units
    D.message({ type: 'pointer', x: ox + px * scale, y: oy + py * scale });
  }
  if (q.has('say')) D.say(q.get('say'));
  if (q.get('sleep') === '1') D.message({ type: 'sleep' });
  if (q.get('glitch') === '1') D.startGlitch(1e6);
  if (q.has('leak')) D.showFragment(0); // on the glass from 0.22 s to 2.8 s after this
  if (q.has('menu')) D.message({ type: 'menu', id: 'photo', question: q.get('ask') || '', options: q.get('menu').split('|') });

  D.advance(num('t', 1.5));
  if (q.has('hover')) {
    D.menu.hover = num('hover', -1);
    D.advance(0);
  }

  if (q.has('off')) {
    // switch off and stop the clock this many seconds into it
    D.message({ type: 'power', on: false });
    D.advance(num('off', 1));
  }

  if (q.has('blink')) {
    D.eye.k = num('blink', 1);
    D.blink.phase = 'held';
    D.advance(0);
  }

  // Report the layout so the sheet can label each frame.
  const L = D.layout;
  if (L && parent !== window) {
    parent.postMessage(
      { frame: location.search, P: L.P, mw: L.mw, mh: L.mh, cols: L.cols, rows: L.rows, hw: L.hw, calibrated: D.far.ready, a: D.far.a },
      '*'
    );
  }
  }
})();

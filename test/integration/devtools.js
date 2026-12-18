'use strict';

/*
 * A few lines of the Chrome DevTools protocol, for the one thing the VS Code
 * API cannot tell a test: where things really are on screen. Start VS Code
 * with --remote-debugging-port=<n> and set MILTON_CDP_PORT=<n>; without them
 * the checks that need this are skipped.
 *
 * Uses the fetch and WebSocket built into the extension host: no packages.
 */

const PORT = Number(process.env.MILTON_CDP_PORT) || 0;

function open(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let count = 0;
    const waiting = new Map();
    const session = {
      send(method, params) {
        return new Promise((res, rej) => {
          const id = ++count;
          waiting.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
        });
      },
      /** Run an expression in the page and return its (JSON-able) value. */
      async evaluate(expression) {
        const r = await session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error('evaluate: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
        return r.result.value;
      },
      close: () => ws.close(),
    };
    ws.addEventListener('open', () => resolve(session));
    ws.addEventListener('message', (ev) => {
      const message = JSON.parse(ev.data);
      const w = waiting.get(message.id);
      if (!w) return;
      waiting.delete(message.id);
      if (message.error) w.rej(new Error(message.error.message));
      else w.res(message.result);
    });
    ws.addEventListener('error', (e) => reject(new Error('DevTools socket: ' + ((e && e.message) || 'error'))));
  });
}

/** Runs inside Milton's webview: what he believes about the window and the caret, and how he is drawn. */
const MILTON = `(() => {
  const frame = document.getElementById('active-frame');
  const D = frame && frame.contentWindow && frame.contentWindow.MiltonDebug;
  if (!D) return null;
  const root = frame.contentWindow.document.documentElement;
  const L = D.layout;
  return {
    geo: { valid: D.geo.valid, left: D.geo.left, top: D.geo.top },
    hint: Object.assign({}, D.hint),
    point: D.hintPoint(),
    eye: D.eyeCentre(),
    size: root.clientWidth + 'x' + root.clientHeight,
    // which drawing is on screen, the panel size it was made for, and how much it is stretched
    drawing: L ? [L.P, L.W, L.H].join('/') : '',
    drawnFor: L ? L.forW + 'x' + L.forH : '',
    fit: L ? L.fit : 0,
    monitor: L ? D.monitorBox() : null,
  };
})()`;

/**
 * Runs inside Milton's webview: the colour his case is painted (a pixel of
 * its lit top edge, read off the canvas), and what is showing through a
 * glitch, if anything. Given a number, first lets that one of the hidden
 * sentences through.
 */
const LOOK = (show) => `(() => {
  const w = document.getElementById('active-frame').contentWindow;
  const D = w.MiltonDebug;
  const L = D.layout;
  if (!L) return null;
  const shown = ${Number.isInteger(show) ? 'D.showFragment(' + show + ')' : 'false'};
  const px = w.document.getElementById('crt').getContext('2d').getImageData(L.mx + (L.mw >> 1), L.my + 1, 1, 1).data;
  return {
    caseColor: D.cfg.caseColor,
    pixel: [px[0], px[1], px[2]],
    fragments: D.cfg.fragments.map((f) => f.text),
    screen: L.bootCols + ' x ' + L.bootRows,
    speaking: D.speech.phase !== 'none',
    shown,
    leaking: D.leaking,
    text: D.leak.text,
    lines: D.leak.lines.map((line) => line.map((part) => [part.s, part.hex])),
  };
})()`;

/** Runs inside Milton's webview: the answers he is showing to pick from, and where the first of them is on his page. */
const MENU = `(() => {
  const w = document.getElementById('active-frame').contentWindow;
  const D = w.MiltonDebug;
  const L = D.layout;
  if (!L) return null;
  const sc = L.P / L.dpr;
  const top = Math.max(3, (L.sh - D.menu.rows.length * 10) >> 1);
  const row = D.menu.rows.findIndex((r) => r.option === 0);
  return {
    open: D.menu.open,
    typing: !!D.menu.echo,
    id: D.menu.id,
    lines: D.menu.rows.map((r) => r.text),
    x: L.cssLeft + (L.sx + 14) * sc,
    y: L.cssTop + (L.sy + top + row * 10 + 4) * sc,
  };
})()`;

/**
 * Runs inside Milton's webview: whether his eye is shut, and how often his
 * clock moves. It is looked at every few milliseconds for the time given; the
 * count is how many times it had moved on.
 */
const REST = (ms) => `new Promise((resolve) => {
  const D = document.getElementById('active-frame').contentWindow.MiltonDebug;
  const started = performance.now();
  let last = D.time;
  let steps = 0;
  (function look() {
    if (D.time !== last) {
      last = D.time;
      steps++;
    }
    if (performance.now() - started < ${Number(ms) || 0}) setTimeout(look, 4);
    else resolve({ asleep: D.asleep, resting: D.resting, dozing: D.dozing, open: D.eye.awake, speaking: D.speech.phase !== 'none', steps });
  })();
})`;

/** Runs inside Milton's webview: start noting, frame by frame, the size the page has and how wide the monitor is drawn. */
const RECORD = `(() => {
  const w = document.getElementById('active-frame').contentWindow;
  const D = w.MiltonDebug;
  w.__frames = [];
  if (!w.__recording) {
    w.__recording = true;
    (function tick() {
      const root = w.document.documentElement;
      if (w.__frames.length < 20000) w.__frames.push([root.clientWidth, root.clientHeight, D.layout ? Math.round(D.monitorBox().w) : 0, D.layout ? [D.layout.P, D.layout.W, D.layout.H].join('/') : '']);
      w.requestAnimationFrame(tick);
    })();
  }
  return true;
})()`;
const RECORDED = `(() => { const w = document.getElementById('active-frame').contentWindow; const frames = w.__frames; w.__frames = []; return frames; })()`;

/**
 * Runs inside the workbench: the little square where the sash above Milton's
 * pane meets the edge of the sidebar. Dragging it moves both.
 */
const CORNER = `(() => {
  const frame = [...document.querySelectorAll('iframe.webview')].find((f) => getComputedStyle(f).visibility === 'visible');
  if (!frame) return null;
  const top = frame.getBoundingClientRect().top;
  const sash = [...document.querySelectorAll('.part.sidebar .monaco-sash.horizontal:not(.disabled)')]
    .map((el) => el.getBoundingClientRect())
    .filter((b) => b.top < top)
    .sort((a, b) => b.top - a.top)[0];
  if (!sash) return null;
  const y = sash.top + sash.height / 2;
  const handle = [...document.querySelectorAll('.orthogonal-drag-handle')]
    .map((el) => el.getBoundingClientRect())
    .filter((b) => b.width > 0 && Math.abs(b.top + b.height / 2 - y) <= 3)
    .sort((a, b) => b.left - a.left)[0];
  return handle ? { x: handle.left + 2, y: handle.top + handle.height / 2 } : null;
})()`;

/** Runs inside the workbench: where the caret and Milton's frame really are. */
const WORKBENCH = `(() => {
  const box = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  };
  const group = document.querySelector('.part.editor .editor-group-container.active') || document;
  const frames = [...document.querySelectorAll('iframe.webview')].filter((f) => getComputedStyle(f).visibility === 'visible').map(box);
  return {
    caret: box(group.querySelector('.monaco-editor .cursors-layer .cursor')),
    editor: box(group.querySelector('.monaco-editor')),
    margin: box(group.querySelector('.monaco-editor .margin')),
    line: box(group.querySelector('.monaco-editor .view-lines .view-line')),
    title: box(document.querySelector('.part.titlebar')),
    status: box(document.querySelector('.part.statusbar')),
    sidebar: box(document.querySelector('.part.sidebar')),
    frames,
  };
})()`;

/**
 * Connect to the workbench and to Milton's webview.
 * @returns {Promise<null | {workbench: Function, milton: Function, look: Function, menu: Function, rest: Function, record: Function, recorded: Function, corner: Function, mouse: Function, close: Function}>} null when no port was given
 */
async function connect() {
  if (!PORT) return null;
  const targets = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = targets.find((t) => t.type === 'page' && /workbench/.test(t.url));
  if (!page) throw new Error('no workbench among the DevTools targets');
  const bench = await open(page.webSocketDebuggerUrl);
  let view = null;
  for (const target of targets) {
    if (view || !/^vscode-webview:/.test(target.url) || !target.webSocketDebuggerUrl) continue;
    const session = await open(target.webSocketDebuggerUrl);
    // other targets of a webview (its service worker) have no document
    const found = await session.evaluate(MILTON).catch(() => null);
    if (found) view = session;
    else session.close();
  }
  if (!view) {
    bench.close();
    throw new Error("Milton's webview is not among the DevTools targets");
  }
  return {
    workbench: () => bench.evaluate(WORKBENCH),
    milton: () => view.evaluate(MILTON),
    /** The colour of his case and what shows through a glitch; look(n) first lets hidden sentence n through. */
    look: (show) => view.evaluate(LOOK(show)),
    /** The answers on his screen, and where to click for the first. */
    menu: () => view.evaluate(MENU),
    /** Whether his eye is shut; rest(ms) also counts the steps of his clock in that time. */
    rest: (ms) => view.evaluate(REST(ms)),
    /** Start noting what the page draws at every frame; recorded() hands the notes over and starts afresh. */
    record: () => view.evaluate(RECORD),
    recorded: () => view.evaluate(RECORDED),
    corner: () => bench.evaluate(CORNER),
    /**
     * Move the mouse to a point of the window, as a person would; or 'press'
     * the button there, 'drag' to it with the button held, 'release' it.
     */
    mouse(x, y, action) {
      const type = action === 'press' ? 'mousePressed' : action === 'release' ? 'mouseReleased' : 'mouseMoved';
      const held = action === 'press' || action === 'drag';
      return bench.send('Input.dispatchMouseEvent', { type, x, y, button: action ? 'left' : 'none', buttons: held ? 1 : 0, clickCount: action === 'press' || action === 'release' ? 1 : 0 });
    },
    close() {
      bench.close();
      view.close();
    },
  };
}

module.exports = { connect, port: PORT };

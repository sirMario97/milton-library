'use strict';

/*
 * A headless Chrome driven over the DevTools protocol, for the harness
 * scripts (shoot.js, render-sounds.js). No packages: it uses the fetch and
 * WebSocket built into Node 22 and into VS Code's own runtime.
 *
 * Chrome is looked for in the usual places; set CHROME to point at another.
 *
 * The DevTools port is the way in to that browser, so it is kept narrow: on
 * this machine only, on a port picked at random for each run, and without
 * --remote-allow-origins, so that Chrome turns away any page in another
 * browser that tries to connect (a page always says where it comes from;
 * these scripts do not).
 */

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((file) => file && fs.existsSync(file));
}

/** A port on this machine that nothing is listening on. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** A DevTools session: send(method, params) resolves with the result. */
function connect(url) {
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
      /** Run an expression in the page and return its (JSON-able) value; promises are awaited. */
      async evaluate(expression) {
        const r = await session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error('in the page: ' + JSON.stringify(r.exceptionDetails).slice(0, 1200));
        return r.result.value;
      },
      /** Photograph a rectangle of the page (CSS px); `scale` multiplies the pixels. */
      async capture(file, width, height, scale) {
        const shot = await session.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: true,
          clip: { x: 0, y: 0, width, height, scale: scale || 1 },
        });
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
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

/**
 * Start a headless Chrome and connect to its page.
 * @param {{port?: number, width?: number, height?: number}} [options] the window size, and the DevTools port if it must be a particular one
 * @returns {Promise<{session: Awaited<ReturnType<typeof connect>>, close: () => Promise<void>}>}
 */
async function launch({ port, width = 1800, height = 1000 } = {}) {
  port = port || (await freePort());
  const chromePath = findChrome();
  if (!chromePath) throw new Error('No Chrome found; set CHROME to its path.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'milton-chrome-'));
  const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=' + width + ',' + height, 'about:blank'];
  const chrome = spawn(chromePath, args, { stdio: 'ignore' });
  const close = async () => {
    chrome.kill();
    await sleep(400); // let it go of its profile
    fs.rmSync(profile, { recursive: true, force: true });
  };
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) {
      await sleep(250);
      try {
        list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      } catch {
        list = null;
      }
    }
    if (!list) throw new Error('Chrome did not start');
    const session = await connect(list.find((target) => target.type === 'page').webSocketDebuggerUrl);
    await session.send('Page.enable');
    return {
      session,
      close: async () => {
        session.close();
        await close();
      },
    };
  } catch (err) {
    await close();
    throw err;
  }
}

module.exports = { findChrome, freePort, launch, sleep };

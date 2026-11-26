'use strict';
/*
 * Makes Milton's sounds again. There are two sets of the same four:
 *
 *   game   cut out of the recordings in "media/original recording/" by
 *          game-sounds.html, written to media/sounds/game/
 *   synth  synthesised by make-sounds.html, written to media/sounds/synth/
 *
 * Both pages need a browser: to decode the recordings (AAC inside mp4; there
 * is no ffmpeg here) and for Web Audio. This script serves the project to a
 * headless Chrome on 127.0.0.1, waits for the page to finish, saves the WAV
 * files it sends back, and can photograph the page. For the game set that
 * picture shows each recording and its result as spectrograms, which is how
 * to judge a change without ears.
 *
 *   node test/harness/render-sounds.js game|synth [picture.png]
 *
 * (Without Node: ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/harness/render-sounds.js game)
 * Chrome is looked for in the usual places; set CHROME to point at another.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const PAGES = { game: 'game-sounds.html', synth: 'make-sounds.html' };
const set = process.argv[2];
if (!PAGES[set]) {
  console.error('usage: render-sounds.js game|synth [picture.png]');
  process.exit(1);
}
const outDir = path.join(root, 'media', 'sounds', set);
const picture = process.argv[3] || '';
const DEVTOOLS = Number(process.env.MILTON_SOUNDS_PORT) || 9336;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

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

const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1));
  if (name.includes('..')) {
    res.writeHead(400);
    res.end();
    return;
  }
  if (req.method === 'POST') {
    // the page hands a finished sound over
    const match = /^out\/([a-z-]+\.wav)$/.exec(name);
    if (!match) {
      res.writeHead(400);
      res.end();
      return;
    }
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, match[1]), Buffer.concat(chunks));
      res.writeHead(200);
      res.end('ok');
    });
    return;
  }
  const file = path.join(root, name);
  fs.readFile(file, (err, bytes) => {
    if (err) {
      res.writeHead(404);
      res.end('not found: ' + name);
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(bytes);
  });
});

/** A DevTools session: send(method, params) resolves with the result. */
function open(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let n = 0;
    const waiting = new Map();
    ws.addEventListener('open', () =>
      resolve({
        send(method, params) {
          return new Promise((res, rej) => {
            const id = ++n;
            waiting.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params: params || {} }));
          });
        },
        close: () => ws.close(),
      })
    );
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error) w.rej(new Error(m.error.message));
      else w.res(m.result);
    });
    ws.addEventListener('error', (e) => reject(new Error('websocket ' + ((e && e.message) || ''))));
  });
}

server.listen(0, '127.0.0.1', async () => {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error('No Chrome found; set CHROME to its path.');
    process.exit(1);
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'milton-sounds-'));
  const chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=' + DEVTOOLS, '--remote-allow-origins=*', '--user-data-dir=' + profile, '--window-size=1800,1000', 'about:blank'], { stdio: 'ignore' });
  let failed = false;
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) {
      await sleep(250);
      try {
        list = await (await fetch('http://127.0.0.1:' + DEVTOOLS + '/json/list')).json();
      } catch {
        list = null;
      }
    }
    if (!list) throw new Error('Chrome did not start');
    const session = await open(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await session.send('Page.enable');
    await session.send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/test/harness/' + PAGES[set] });
    await sleep(500);
    const done = await session.send('Runtime.evaluate', { expression: 'window.ready', awaitPromise: true, returnByValue: true });
    if (done.exceptionDetails) throw new Error(JSON.stringify(done.exceptionDetails).slice(0, 1200));
    console.log(done.result.value);
    console.log('written to ' + outDir);
    if (picture) {
      const size = await session.send('Runtime.evaluate', { expression: '({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })', returnByValue: true });
      const { w, h } = size.result.value;
      const shot = await session.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
      fs.writeFileSync(picture, Buffer.from(shot.data, 'base64'));
      console.log('picture ' + w + 'x' + h + ' -> ' + picture);
    }
    session.close();
  } catch (err) {
    failed = true;
    console.error(String((err && err.stack) || err));
  } finally {
    chrome.kill();
    server.close();
    setTimeout(() => {
      fs.rmSync(profile, { recursive: true, force: true });
      process.exit(failed ? 1 : 0);
    }, 400);
  }
});

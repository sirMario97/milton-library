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
 *   node test/harness/render-sounds.js game|synth [picture.png [parameters]]
 *
 * The parameters go to the page as in its address ("only=prompt"): each page
 * says at its end which ones it takes.
 *
 * (Without Node: ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/harness/render-sounds.js game)
 * Chrome is looked for in the usual places; set CHROME to point at another.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { launch, sleep } = require('./chrome');

const root = path.join(__dirname, '..', '..');
const PAGES = { game: 'game-sounds.html', synth: 'make-sounds.html' };
const set = process.argv[2];
if (!PAGES[set]) {
  console.error('usage: render-sounds.js game|synth [picture.png]');
  process.exit(1);
}
const outDir = path.join(root, 'media', 'sounds', set);
const picture = process.argv[3] || '';
// parameters for the page, as in its address: "only=prompt&ptop=3600"
const query = process.argv[4] ? '?' + process.argv[4] : '';
const DEVTOOLS = Number(process.env.MILTON_SOUNDS_PORT) || 0; // 0: one picked at random
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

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

server.listen(0, '127.0.0.1', async () => {
  let chrome = null;
  let failed = false;
  try {
    chrome = await launch({ port: DEVTOOLS });
    const { session } = chrome;
    await session.send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/test/harness/' + PAGES[set] + query });
    await sleep(500);
    // the page's promise resolves, with a summary, once every sound has been handed over
    console.log(await session.evaluate('window.ready'));
    console.log('written to ' + outDir);
    if (picture) {
      const { w, h } = await session.evaluate('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })');
      await session.capture(picture, w, h);
      console.log('picture ' + w + 'x' + h + ' -> ' + picture);
    }
  } catch (err) {
    failed = true;
    console.error(String((err && err.stack) || err));
  } finally {
    if (chrome) await chrome.close();
    server.close();
    process.exit(failed ? 1 : 0);
  }
});

'use strict';

/*
 * Builds test/harness/sim.html: the exact page the extension gives its
 * webview (same markup, same Content-Security-Policy), plus a small script
 * that plays the host's side of the conversation. Open it in a browser to see
 * Milton start up the way he does in VS Code, without VS Code.
 *
 *   ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/harness/make-sim.js [es]
 *
 * The messages are not written by hand: the real controller is run against a
 * stand-in `vscode` module and whatever it posts after "ready" is recorded.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { vscode, makeWebviewHost, makeContext } = require('../unit/fake-vscode');

const root = path.resolve(__dirname, '..', '..');
const { MiltonController } = require(path.join(root, 'src', 'controller.js'));

const language = process.argv[2] === 'es' ? 'es' : 'en';
vscode.__settings.language = language;
// recording a conversation should not start the pointer helper or make a sound
vscode.__settings.globalMouseTracking = false;
vscode.__settings.sound = false;

const context = makeContext();
const controller = new MiltonController(context);

const view = makeWebviewHost();
view.webview.cspSource = 'file:';
view.webview.asWebviewUri = (uri) => pathToFileURL(uri.path).href;
controller.resolveWebviewView(view);
view.fromPage({ type: 'ready' });
const onReady = view.posted.slice();
controller.brain.random = () => 0;
view.posted.length = 0;
view.fromPage({ type: 'poke', target: 'case' });
const onPoke = view.posted.slice();
controller.dispose();

const nonce = /script-src 'nonce-([^']+)'/.exec(view.webview.html)[1];
const host = `<script nonce="${nonce}">
// Stand-in for the extension host. Defined before milton.js runs.
(function () {
  const onReady = ${JSON.stringify(onReady)};
  const onPoke = ${JSON.stringify(onPoke)};
  const sent = [];
  window.__sent = sent;
  const deliver = (messages) => messages.forEach((m) => window.postMessage(m, '*'));
  window.acquireVsCodeApi = () => ({
    postMessage(message) {
      sent.push(message);
      document.title = 'Milton sim: ' + sent.map((m) => m.type).join(' ');
      if (message.type === 'ready') deliver(onReady);
      if (message.type === 'poke') deliver(onPoke);
    },
    getState: () => undefined,
    setState: () => {},
  });
  document.documentElement.style.background = '#1e1e1e';
  const params = new URLSearchParams(location.search);
  // ?poke=<seconds> has Milton answer a click after the boot
  const poke = Number(params.get('poke'));
  if (poke > 0) setTimeout(() => deliver(onPoke), poke * 1000);
  // ?drive=1 steps the animation from a timer instead of requestAnimationFrame.
  // Headless browsers taking a screenshot after a "virtual time budget" advance
  // timers but hardly ever call requestAnimationFrame.
  if (params.get('drive') === '1') {
    window.addEventListener('load', () => {
      window.MiltonDebug.freeze();
      setInterval(() => window.MiltonDebug.advance(1 / 30, 1 / 60), 33);
    });
  }
})();
</script>`;

const html = view.webview.html.replace('<div id="stage">', host + '\n<div id="stage">');
const out = path.join(__dirname, 'sim.html');
fs.writeFileSync(out, html);
console.log('wrote ' + out);
console.log('host messages on ready: ' + onReady.map((m) => m.type).join(', '));
console.log('greeting: ' + onReady.find((m) => m.type === 'boot').greeting);

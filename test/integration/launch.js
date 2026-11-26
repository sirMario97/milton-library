'use strict';

/*
 * Runs the integration tests (index.js) in a VS Code of their own: a fresh
 * profile and no other extensions, so your settings are neither read nor
 * changed. Prints the results and exits with 1 if a check failed.
 *
 *   node test/integration/launch.js
 *
 * (Without Node: ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/integration/launch.js)
 *
 * VS Code is looked for in the usual places; set VSCODE to its executable:
 * the program itself (Code.exe, .../MacOS/Electron, /usr/share/code/code),
 * not the `code` command, which returns before the tests have run.
 *
 * A window opens for a minute or two and Milton's sounds are played out
 * loud. Some checks move the mouse inside that window over the DevTools
 * protocol. That port is a way in to the window, and through it to this
 * machine, so it is kept narrow: local, picked at random for each run
 * (unless MILTON_CDP_PORT names one), and without --remote-allow-origins,
 * so that a page in a browser cannot connect to it.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { freePort } = require('../harness/chrome');

const root = path.resolve(__dirname, '..', '..');
const TIMEOUT_MS = 10 * 60 * 1000;

function findVsCode() {
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    process.env.VSCODE,
    local && path.join(local, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    'C:/Program Files/Microsoft VS Code/Code.exe',
    '/Applications/Visual Studio Code.app/Contents/MacOS/Electron',
    '/usr/share/code/code',
    '/snap/code/current/usr/share/code/code',
    '/opt/visual-studio-code/code',
  ];
  return candidates.find((file) => file && fs.existsSync(file));
}

const exe = findVsCode();
if (!exe) {
  console.error('VS Code not found; set VSCODE to its executable.');
  process.exit(1);
}

run().catch((err) => {
  console.error(String((err && err.stack) || err));
  process.exit(1);
});

async function run() {
const PORT = Number(process.env.MILTON_CDP_PORT) || (await freePort());
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'milton-vscode-'));
const workspace = path.join(scratch, 'workspace');
const out = path.join(scratch, 'results.json');
fs.mkdirSync(workspace);

const env = Object.assign({}, process.env, { MILTON_CDP_PORT: String(PORT), MILTON_TEST_OUT: out });
// set when this script is itself run by VS Code's runtime; the window must not inherit it
delete env.ELECTRON_RUN_AS_NODE;

const args = [
  '--remote-debugging-port=' + PORT,
  '--extensionDevelopmentPath=' + root,
  '--extensionTestsPath=' + path.join(root, 'test', 'integration', 'index.js'),
  '--user-data-dir=' + path.join(scratch, 'data'),
  '--extensions-dir=' + path.join(scratch, 'extensions'),
  '--disable-workspace-trust',
  '--skip-welcome',
  '--skip-release-notes',
  '--new-window',
  workspace,
];

const code = spawn(exe, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
code.stdout.on('data', (chunk) => (log += chunk));
code.stderr.on('data', (chunk) => (log += chunk));
const timer = setTimeout(() => {
  console.error('still running after ' + TIMEOUT_MS / 60000 + ' minutes: stopping it');
  code.kill();
}, TIMEOUT_MS);

code.on('exit', (status) => {
  clearTimeout(timer);
  let failed = true;
  if (fs.existsSync(out)) {
    const { summary, results } = JSON.parse(fs.readFileSync(out, 'utf8'));
    console.log(summary);
    for (const r of results) {
      console.log((r.ok ? '  ok   ' : '  FAIL ') + r.name + (r.note ? '  [' + r.note + ']' : ''));
      if (!r.ok) console.log('       ' + String(r.error).split('\n').slice(0, 3).join('\n       '));
    }
    failed = results.some((r) => !r.ok);
  } else {
    // nothing was written: VS Code did not get as far as running the tests
    console.error('no results (VS Code exited with ' + status + '). What it said:\n' + log.split('\n').slice(-25).join('\n'));
  }
  try {
    fs.rmSync(scratch, { recursive: true, force: true });
  } catch {
    // a file still held by a closing process; it is in the temp folder anyway
  }
  process.exit(failed ? 1 : 0);
});
}

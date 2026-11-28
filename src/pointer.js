'use strict';

const cp = require('child_process');
const path = require('path');

/*
 * VS Code gives extensions no way to ask where the mouse pointer is: a
 * webview only receives mouse events while the pointer is over it. To let the
 * eye follow the pointer anywhere, this module runs a tiny helper process
 * that asks the operating system instead and prints "x,y" whenever the
 * pointer moves.
 *
 * The helper reads nothing but the pointer position, uses only what the
 * system already ships with, and ends by itself if VS Code goes away. It can
 * be switched off with milton.globalMouseTracking.
 *
 *   Windows  Windows PowerShell and System.Windows.Forms
 *   macOS    osascript (JavaScript for Automation) and AppKit
 *   Linux    python3 and libX11 (X11, or XWayland under Wayland)
 *
 * Each prints positions in its platform's own units. The webview learns how
 * they map onto its own coordinates (see calibrate() in media/milton.js).
 */

const POLL_MS = 33;

/** PowerShell, written without double quotes so it survives argument quoting. */
function windowsScript(parentPid) {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    'Add-Type -AssemblyName System.Windows.Forms',
    `$parent = ${parentPid}`,
    '$lx = -99999; $ly = -99999; $n = 0',
    'while ($true) {',
    '  $p = [System.Windows.Forms.Cursor]::Position',
    '  if ($p.X -ne $lx -or $p.Y -ne $ly) {',
    '    $lx = $p.X; $ly = $p.Y',
    "    [Console]::Out.WriteLine([string]$lx + ',' + [string]$ly)",
    '  }',
    '  $n++',
    // every ~2s: stop if the extension host is gone, and prove we are alive
    '  if ($n % 60 -eq 0) {',
    '    if (-not (Get-Process -Id $parent)) { break }',
    "    [Console]::Out.WriteLine('.')",
    '  }',
    `  Start-Sleep -Milliseconds ${POLL_MS}`,
    '}',
  ].join('\n');
}

/**
 * JavaScript for Automation. NSEvent.mouseLocation needs no permission and
 * counts from the bottom-left of the main screen, in points; flip it so that
 * y grows downwards like everywhere else. The heartbeat doubles as the exit:
 * writing to a pipe nobody reads ends the process.
 */
function macScript() {
  return [
    "ObjC.import('AppKit');",
    'var out = $.NSFileHandle.fileHandleWithStandardOutput;',
    "function put(s) { out.writeData($(s + '\\n').dataUsingEncoding(4)); }",
    'var lx = -99999, ly = -99999, n = 0;',
    'while (true) {',
    '  var h = $.NSScreen.screens.objectAtIndex(0).frame.size.height;',
    '  var p = $.NSEvent.mouseLocation;',
    '  var x = Math.round(p.x), y = Math.round(h - p.y);',
    "  if (x !== lx || y !== ly) { lx = x; ly = y; put(x + ',' + y); }",
    '  n++;',
    "  if (n % 60 === 0) put('.');",
    `  delay(${POLL_MS / 1000});`,
    '}',
  ].join('\n');
}

/**
 * Python with nothing but the standard library: ctypes straight into libX11.
 * Under Wayland this talks to XWayland, which only knows where the pointer is
 * while it is over an X11 window; that still covers VS Code itself unless it
 * was started as a native Wayland client. Exit code 3 = no display to ask.
 */
function linuxScript() {
  return [
    'import ctypes, ctypes.util, sys, time',
    "lib = ctypes.cdll.LoadLibrary(ctypes.util.find_library('X11') or 'libX11.so.6')",
    'lib.XOpenDisplay.restype = ctypes.c_void_p',
    'lib.XOpenDisplay.argtypes = [ctypes.c_char_p]',
    'lib.XDefaultRootWindow.restype = ctypes.c_ulong',
    'lib.XDefaultRootWindow.argtypes = [ctypes.c_void_p]',
    'display = lib.XOpenDisplay(None)',
    'if not display:',
    '    sys.exit(3)',
    'root = lib.XDefaultRootWindow(display)',
    'win = ctypes.POINTER(ctypes.c_ulong)',
    'num = ctypes.POINTER(ctypes.c_int)',
    'lib.XQueryPointer.argtypes = [ctypes.c_void_p, ctypes.c_ulong, win, win, num, num, num, num, ctypes.POINTER(ctypes.c_uint)]',
    'r, c = ctypes.c_ulong(), ctypes.c_ulong()',
    'x, y, wx, wy = ctypes.c_int(), ctypes.c_int(), ctypes.c_int(), ctypes.c_int()',
    'mask = ctypes.c_uint()',
    'lx = ly = None',
    'n = 0',
    'while True:',
    '    lib.XQueryPointer(display, root, ctypes.byref(r), ctypes.byref(c), ctypes.byref(x), ctypes.byref(y), ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask))',
    '    if x.value != lx or y.value != ly:',
    '        lx, ly = x.value, y.value',
    "        print('%d,%d' % (lx, ly), flush=True)",
    '    n += 1',
    '    if n % 60 == 0:',
    "        print('.', flush=True)",
    `    time.sleep(${POLL_MS / 1000})`,
  ].join('\n');
}

/**
 * The program to run for a platform, or null where there is no helper.
 * @param {string} [platform]
 * @param {number} [parentPid]
 * @returns {{exe: string, args: string[], units: 'px' | 'pt'} | null}
 */
function helperCommand(platform = process.platform, parentPid = process.pid) {
  if (platform === 'win32') {
    return {
      exe: path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', windowsScript(parentPid)],
      units: 'px',
    };
  }
  if (platform === 'darwin') {
    return { exe: '/usr/bin/osascript', args: ['-l', 'JavaScript', '-e', macScript()], units: 'pt' };
  }
  if (platform === 'linux') {
    return { exe: 'python3', args: ['-c', linuxScript()], units: 'px' };
  }
  return null;
}

/**
 * Runs the helper process that reads where the mouse pointer is, and reports
 * each new position. If the helper dies it is started again a few times; after
 * that the failure is reported and nothing more is tried.
 */
class PointerTracker {
  /**
   * @param {(x: number, y: number) => void} onSample
   * @param {(state: 'running' | 'stopped' | 'failed', detail?: string) => void} [onState]
   */
  constructor(onSample, onState) {
    this.onSample = onSample;
    this.onState = onState || (() => {});
    this.child = null;
    this.wanted = false;
    this.failures = 0;
    this.retryTimer = null;
    this.buffer = '';
  }

  /** Is there a helper for this system? */
  static get supported() {
    return helperCommand() !== null;
  }

  /** Units of the positions reported here: device pixels, or points on macOS. */
  static get units() {
    const command = helperCommand();
    return command ? command.units : 'px';
  }

  get running() {
    return !!this.child;
  }

  /** @returns {boolean} false when this platform has no helper */
  start() {
    if (!PointerTracker.supported) return false;
    this.wanted = true;
    if (!this.child && !this.retryTimer) this.spawn();
    return true;
  }

  /** Stop following: the helper is killed, and any retry forgotten. */
  stop() {
    this.wanted = false;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const child = this.child;
    this.child = null;
    if (child) {
      child.removeAllListeners();
      child.stdout.removeAllListeners();
      try {
        child.kill();
      } catch {
        // already gone
      }
      this.onState('stopped');
    }
  }

  dispose() {
    this.stop();
  }

  /** Start the helper and read what it prints: a line "x,y" for each new position, and a dot now and then to show it is alive. */
  spawn() {
    const command = helperCommand();
    let child;
    try {
      child = cp.spawn(command.exe, command.args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (err) {
      this.fail(String(err && err.message ? err.message : err));
      return;
    }
    this.child = child;
    this.buffer = '';
    const startedAt = Date.now();

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let nl;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        const comma = line.indexOf(',');
        if (comma <= 0) continue; // heartbeat or noise
        const x = Number(line.slice(0, comma));
        const y = Number(line.slice(comma + 1));
        if (Number.isFinite(x) && Number.isFinite(y)) {
          this.failures = 0;
          this.onSample(x, y);
        }
      }
    });
    child.on('error', (err) => {
      if (this.child !== child) return;
      this.child = null;
      // a program that is not installed will not be there next time either
      if (err && err.code === 'ENOENT') this.failures = Infinity;
      this.fail(String(err && err.message ? err.message : err));
    });
    child.on('exit', (code) => {
      if (this.child !== child) return;
      this.child = null;
      if (!this.wanted) return;
      // Died on its own. Try again a few times, then give up quietly.
      if (Date.now() - startedAt > 60000) this.failures = 0;
      if (code === 3) this.failures = Infinity; // no display to ask; retrying changes nothing
      this.fail(code === 3 ? 'no X11 display' : 'helper exited with code ' + code);
    });
    this.onState('running');
  }

  /** The helper could not start, or died: try again a little later, or report the failure once that has happened too often. */
  fail(detail) {
    this.failures++;
    if (!this.wanted) return;
    if (this.failures > 3) {
      this.wanted = false;
      this.onState('failed', detail);
      return;
    }
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.wanted && !this.child) this.spawn();
    }, 1500 * this.failures);
  }
}

module.exports = { PointerTracker, helperCommand, windowsScript, macScript, linuxScript };

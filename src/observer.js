'use strict';

const vscode = require('vscode');

/*
 * Watches what the developer is doing and turns it into two things:
 *   - events for the Brain ("saved a file that still has errors"), and
 *   - gaze hints for the eye (where the text cursor or the hovered word is).
 *
 * Nothing here reads file contents beyond the line the caret is on, and
 * nothing leaves the machine.
 */

const EDITABLE_SCHEMES = new Set(['file', 'untitled', 'vscode-remote', 'vscode-notebook-cell', 'vscode-userdata']);
const MANY_ERRORS = 30;
const AWAY_MINUTES = 10;
const TODO_TAG = /\b(TODO|FIXME|HACK|XXX)$/;

// VS Code does not tell an extension where the caret is on screen, only its
// line and character. These turn that into pixels the way the editor does:
// a line is this many times the font size unless editor.lineHeight says
// otherwise, and a character of the usual monospace fonts (Consolas on
// Windows; Menlo, DejaVu and Droid Sans Mono elsewhere) is this wide.
const LINE_HEIGHT_RATIO = process.platform === 'darwin' ? 1.5 : 1.35;
const CHAR_WIDTH_RATIO = process.platform === 'win32' ? 0.55 : 0.6;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Watches what happens in the editor and turns it into two things: events for
 * the Brain to remark on (a save with errors, a task that failed...) and hints
 * for the eye about where to look. It works with positions and counts; of the
 * text of a file it reads only the line being typed on, and keeps none of it.
 */
class Observer {
  /**
   * @param {object} opts
   * @param {import('./brain').Brain} opts.brain
   * @param {(message: object) => void} opts.send  post a message to the visible webviews
   * @param {() => boolean} opts.watching           is any Milton on screen?
   * @param {() => {followEditor: boolean}} opts.settings
   */
  constructor(opts) {
    this.brain = opts.brain;
    this.send = opts.send;
    this.watching = opts.watching;
    this.settings = opts.settings;
    this.disposables = [];
    this.timers = new Set();

    this.lastActivity = Date.now();
    this.activeSince = Date.now();
    this.lastPing = 0;
    this.focused = true;
    /** VS Code's own word, when last heard, on whether the window is in use (version 1.89 and later; undefined before) */
    this.active = undefined;
    this.blurredAt = 0;
    this.totalErrors = 0;
    this.lastErrorGlance = 0;
    /** documents that were last saved with errors in them */
    this.brokenOnSave = new Set();
    this.hintTimer = null;
    this.pendingHint = null;
    this.lastHintAt = 0;
    /** when the text cursor last moved */
    this.lastCaretAt = 0;
    /** sizes of a line and a character, per language (settings can differ) */
    this.metricsCache = new Map();
  }

  /** Subscribe to everything worth noticing. */
  start() {
    const d = this.disposables;
    d.push(vscode.workspace.onDidSaveTextDocument((doc) => this.onSave(doc)));
    d.push(vscode.workspace.onDidChangeTextDocument((e) => this.onEdit(e)));
    d.push(vscode.languages.onDidChangeDiagnostics(() => this.onDiagnostics()));
    d.push(vscode.window.onDidChangeTextEditorSelection((e) => this.onSelection(e)));
    d.push(vscode.window.onDidChangeActiveTextEditor((editor) => this.onEditor(editor)));
    // (the window gaining and losing the focus comes by way of the controller, which has to act on it first)
    d.push(
      vscode.debug.onDidStartDebugSession(() => {
        this.attend('top', { grab: true }); // the debug toolbar appears up there
        this.brain.trigger('debugStart');
      })
    );
    d.push(
      vscode.debug.onDidTerminateDebugSession(() => {
        this.attend('top');
        this.brain.trigger('debugEnd');
      })
    );
    d.push(vscode.tasks.onDidEndTaskProcess((e) => this.onTaskEnd(e)));
    d.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('editor')) this.metricsCache.clear();
      })
    );

    // Things that draw the eye without being worth a remark. Each of these
    // is optional: older versions of VS Code lack some of them.
    const watch = (event, where, opts) => {
      if (typeof event === 'function') d.push(event(() => this.attend(where, opts)));
    };
    watch(vscode.tasks.onDidStartTask, 'panel', { grab: true }); // a build starting
    watch(vscode.window.onDidOpenTerminal, 'panel', { grab: true });
    watch(vscode.window.onDidChangeActiveTerminal, 'panel');
    watch(vscode.window.onDidStartTerminalShellExecution, 'panel', { grab: true }); // a command run by hand
    watch(vscode.window.onDidEndTerminalShellExecution, 'panel');
    watch(vscode.workspace.onDidCreateFiles, 'sidebar');
    watch(vscode.workspace.onDidDeleteFiles, 'sidebar');
    watch(vscode.workspace.onDidRenameFiles, 'sidebar');
    if (typeof vscode.window.onDidChangeTextEditorVisibleRanges === 'function') {
      d.push(vscode.window.onDidChangeTextEditorVisibleRanges((e) => this.onScroll(e)));
    }
    // VS Code will not say where the mouse is, but it does ask hover providers
    // about the word under it. Answering "nothing" still tells us where to look.
    d.push(
      vscode.languages.registerHoverProvider(Array.from(EDITABLE_SCHEMES, (scheme) => ({ scheme })), {
        provideHover: (document, position) => {
          this.onHover(document, position);
          return undefined;
        },
      })
    );
    const tick = setInterval(() => this.tick(), 30000);
    d.push({ dispose: () => clearInterval(tick) });
    this.totalErrors = this.countErrors();
  }

  /** Unsubscribe, and cancel what was pending. */
  dispose() {
    for (const item of this.disposables.splice(0)) item.dispose();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    if (this.hintTimer) clearTimeout(this.hintTimer);
  }

  /** Like setTimeout, but cancelled if the extension stops first. */
  later(ms, fn) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      fn();
    }, ms);
    this.timers.add(timer);
  }

  /**
   * Note that the user did something just now, and let the eye know: it is
   * what keeps him awake, and what wakes him. (No more than once a second.)
   * @param {boolean} [shown] the eye is being told anyway, as something to look at
   */
  activity(shown) {
    const now = Date.now();
    // a long silence ends the "session" used for the long-session remark
    if (now - this.lastActivity > 15 * 60000) this.activeSince = now;
    this.lastActivity = now;
    if (!shown && now - this.lastPing >= 1000 && this.watching()) {
      this.lastPing = now;
      this.send({ type: 'activity' });
    }
  }

  /**
   * Tell the eye that something happened in a part of the window: 'editor',
   * 'panel' (terminal, problems), 'top' (debug toolbar), 'status', 'sidebar'.
   * With `grab` he looks even if he was busy looking elsewhere.
   * @param {string} where
   * @param {{u?: number, v?: number, grab?: boolean}} [opts]
   */
  attend(where, opts) {
    this.activity(true);
    if (!this.watching()) return;
    this.send(Object.assign({ type: 'attend', where }, opts));
  }

  /** How far across the editor area an editor's column sits, 0..1. */
  columnCentre(editor) {
    let columns = 1;
    for (const item of vscode.window.visibleTextEditors) columns = Math.max(columns, item.viewColumn || 1);
    return (Math.max(1, (editor && editor.viewColumn) || 1) - 0.5) / columns;
  }

  /* ----------------------------------------------------------- remarks */

  /** A file was saved: with errors in it, with the errors of last time gone, or clean. */
  onSave(doc) {
    if (!EDITABLE_SCHEMES.has(doc.uri.scheme)) return;
    // The tab loses its "unsaved" dot: worth a glance, but not in the middle
    // of typing, which is when files that save themselves get saved.
    if (Date.now() - this.lastCaretAt > 1500) this.attend('editor', { v: 0 });
    else this.activity();
    const key = doc.uri.toString();
    // language servers need a moment to re-check the saved file
    this.later(1500, () => {
      const errors = vscode.languages
        .getDiagnostics(doc.uri)
        .filter((item) => item.severity === vscode.DiagnosticSeverity.Error).length;
      if (errors > 0) {
        this.brokenOnSave.add(key);
        this.brain.count('errorSaves');
        this.attend('editor', { grab: true });
        this.brain.trigger('saveWithErrors', { n: errors });
      } else if (this.brokenOnSave.delete(key)) {
        this.brain.trigger('errorsFixed');
      } else {
        this.brain.trigger('saveClean');
      }
    });
  }

  /** Text changed: a sign of life, and now and then a large deletion, a large paste or a TODO being typed. */
  onEdit(e) {
    if (!e.contentChanges.length || !EDITABLE_SCHEMES.has(e.document.uri.scheme)) return;
    this.activity();
    if (e.reason === vscode.TextDocumentChangeReason.Undo || e.reason === vscode.TextDocumentChangeReason.Redo) return;

    for (const change of e.contentChanges) {
      const added = change.text.split('\n').length - 1;
      const removed = change.range.end.line - change.range.start.line;
      if (removed >= 150 && added < 10) {
        this.brain.trigger('bigDelete', { n: removed });
        return;
      }
      // a large insertion that replaces next to nothing: a paste, not a reformat or a reload
      if (added >= 80 && change.rangeLength < 200) {
        this.brain.trigger('bigPaste', { n: added });
        return;
      }
      if (change.text.length === 1 && removed === 0) {
        const line = e.document.lineAt(change.range.start.line).text;
        const upToCursor = line.slice(0, change.range.start.character + 1);
        if (TODO_TAG.test(upToCursor)) {
          this.brain.count('todos');
          this.brain.trigger('todo');
          return;
        }
      }
    }
  }

  /** How many errors the whole workspace has right now. */
  countErrors() {
    let total = 0;
    for (const [, items] of vscode.languages.getDiagnostics()) {
      for (const item of items) if (item.severity === vscode.DiagnosticSeverity.Error) total++;
    }
    return total;
  }

  /** The list of problems changed. It is looked at a moment later, because it changes in bursts. */
  onDiagnostics() {
    if (this.diagnosticsPending) return;
    this.diagnosticsPending = true;
    this.later(1500, () => {
      this.diagnosticsPending = false;
      const before = this.totalErrors;
      this.totalErrors = this.countErrors();
      // new errors turn up in the status bar; a glance, and not too often
      if (this.totalErrors > before && Date.now() - this.lastErrorGlance > 20000) {
        this.lastErrorGlance = Date.now();
        if (this.watching()) this.send({ type: 'attend', where: 'status' });
      }
      if (this.totalErrors >= MANY_ERRORS && before < MANY_ERRORS) {
        this.attend('panel', { grab: true });
        this.brain.trigger('manyErrors', { n: this.totalErrors });
      }
    });
  }

  /** Another editor came to the front. */
  onEditor(editor) {
    if (!editor || !EDITABLE_SCHEMES.has(editor.document.uri.scheme)) return;
    this.attend('editor', { u: this.columnCentre(editor), v: 0 }); // a tab changed
    this.brain.trigger('language', { lang: editor.document.languageId });
  }

  /** A task or a build finished, well or badly. */
  onTaskEnd(e) {
    if (typeof e.exitCode !== 'number') return;
    this.attend('panel', { grab: true });
    if (e.exitCode !== 0) this.brain.trigger('taskFailed', { code: e.exitCode });
    else this.brain.trigger('taskOk');
  }

  /**
   * Scrolling: look at the editor being scrolled. Typing scrolls too (a new
   * line at the bottom of the page), and then it is still the caret he should
   * be looking at, in its new place.
   */
  onScroll(e) {
    const editor = e.textEditor;
    if (!editor || !EDITABLE_SCHEMES.has(editor.document.uri.scheme)) return;
    this.activity();
    if (!this.settings().followEditor || !this.watching()) return;
    const typing = Date.now() - this.lastCaretAt < 1000 && editor === vscode.window.activeTextEditor;
    if (typing && editor.selection && editor.selection.active) {
      this.hint(editor, editor.selection.active);
      return;
    }
    const rows = this.rowsOf(editor);
    this.place(editor, Math.max(0, (rows - 1) / 2), 40, rows);
  }

  /**
   * The window lost or regained the focus; or, with the focus, VS Code
   * changed its mind about whether it is in use. Coming back after a while
   * away gets a remark.
   * @param {boolean} focused
   * @param {boolean} [active] keys are being pressed or the mouse clicked somewhere in the window
   */
  onWindowState(focused, active) {
    const was = { focused: this.focused, active: this.active };
    this.focused = focused;
    this.active = typeof active === 'boolean' ? active : undefined;
    if (!focused) {
      if (was.focused) this.blurredAt = Date.now();
      return;
    }
    if (!was.focused) {
      const away = this.blurredAt ? (Date.now() - this.blurredAt) / 60000 : 0;
      this.blurredAt = 0;
      if (away >= AWAY_MINUTES) {
        this.activeSince = Date.now();
        this.brain.trigger('welcomeBack', { min: Math.round(away) });
      }
      this.activity();
    } else if (active === true && was.active === false) {
      this.activity(); // the first key or click after a while without any
    }
  }

  /** Every half minute, while the user is at work: the small hours, a long session, or a thought nobody asked for. */
  tick() {
    // Typing in the terminal, clicking about in the Explorer: none of it is
    // an event an extension gets, but VS Code knows the window is in use.
    const state = vscode.window.state;
    if (this.focused && state && state.active === true) this.activity();
    const now = Date.now();
    const active = now - this.lastActivity < 120000;
    if (!active || !this.watching()) return;
    const hour = new Date(now).getHours();
    if (hour < 5 && this.brain.trigger('lateNight')) return;
    const hours = (now - this.activeSince) / 3600000;
    if (hours >= 2 && this.brain.trigger('longSession', { h: Math.floor(hours) })) return;
    // every so often, a thought nobody asked for
    if (Math.random() < 0.05) this.brain.trigger('musing');
  }

  /* -------------------------------------------------------- gaze hints */

  /** The text cursor moved: tell the eye where it is. */
  onSelection(e) {
    this.activity();
    if (!this.settings().followEditor || !this.watching()) return;
    if (!EDITABLE_SCHEMES.has(e.textEditor.document.uri.scheme)) return;
    const active = e.selections[0] && e.selections[0].active;
    if (!active) return;
    this.lastCaretAt = Date.now();
    this.hint(e.textEditor, active);
  }

  /** The mouse rests on a word in an editor: tell the eye where. */
  onHover(document, position) {
    this.activity();
    if (!this.settings().followEditor || !this.watching()) return;
    const editor = vscode.window.visibleTextEditors.find((item) => item.document === document);
    if (editor) this.hint(editor, position);
  }

  /** How many lines of an editor are on screen. Folded lines are not. */
  rowsOf(editor) {
    let rows = 0;
    for (const range of editor.visibleRanges || []) rows += range.end.line - range.start.line + 1;
    return rows;
  }

  /**
   * How big a line and a character are in an editor and how wide the margin
   * on its left is, in CSS pixels, worked out from the editor.* settings the
   * way VS Code does.
   */
  metrics(editor) {
    const doc = editor.document || {};
    const key = doc.languageId || '';
    let m = this.metricsCache.get(key);
    if (!m) {
      const conf = vscode.workspace.getConfiguration('editor', doc.uri ? doc : undefined);
      const number = (name, fallback) => {
        const value = Number(conf.get(name, fallback));
        return Number.isFinite(value) ? value : fallback;
      };
      const fontSize = Math.min(100, Math.max(6, number('fontSize', 14) || 14));
      let lineH = number('lineHeight', 0);
      if (lineH <= 0) lineH = LINE_HEIGHT_RATIO * fontSize;
      else if (lineH < 8) lineH *= fontSize; // small values are multiples of the font size
      lineH = Math.max(8, Math.round(lineH));
      m = {
        lineH,
        charW: fontSize * CHAR_WIDTH_RATIO + number('letterSpacing', 0),
        glyphs: conf.get('glyphMargin', true) !== false,
        numbers: conf.get('lineNumbers', 'on') !== 'off',
        folding: conf.get('folding', true) !== false,
      };
      this.metricsCache.set(key, m);
    }
    // glyph margin, then line numbers (room for three digits at least), then
    // a strip for decorations that is wider when lines can be folded
    const digits = Math.max(3, String(doc.lineCount || 1).length);
    const gutter = (m.glyphs ? m.lineH : 0) + (m.numbers ? digits * m.charW : 0) + 10 + (m.folding ? 16 : 0);
    return { lineH: m.lineH, charW: +m.charW.toFixed(2), gutter: Math.round(gutter) };
  }

  /**
   * Tell the eye where a position in an editor is: which row of the visible
   * page it is on and how far along the line, with the size of a row and of
   * a character, so that the webview (which alone knows where it sits in the
   * window) can work out the spot on screen. u and v say the same more
   * crudely, as fractions of the editor area.
   */
  hint(editor, position) {
    const ranges = editor.visibleRanges || [];
    if (!ranges.length) return;
    // rows on screen above the position
    let row = 0;
    let rows = 0;
    let placed = false;
    for (const range of ranges) {
      if (!placed && position.line <= range.end.line) {
        row = rows + Math.max(0, position.line - range.start.line);
        placed = true;
      }
      rows += range.end.line - range.start.line + 1;
    }
    if (!placed) row = rows; // just below the last visible line
    // a tab moves the caret to the next tab stop, not one column
    let col = position.character;
    try {
      const text = editor.document.lineAt(position.line).text;
      if (text.includes('\t')) {
        const tabSize = Math.max(1, Number(editor.options && editor.options.tabSize) || 4);
        col = 0;
        for (let i = 0; i < position.character && i < text.length; i++) {
          col = text.charCodeAt(i) === 9 ? col + tabSize - (col % tabSize) : col + 1;
        }
      }
    } catch {
      // no such line (the document changed meanwhile): the character count will do
    }
    this.place(editor, row, col, rows);
  }

  /** Send the eye a spot in an editor, given as a row and a column of what is on screen. */
  place(editor, row, col, rows) {
    let groups = 1;
    for (const item of vscode.window.visibleTextEditors) groups = Math.max(groups, item.viewColumn || 1);
    const group = Math.max(1, editor.viewColumn || 1) - 1;
    const u = (group + 0.08 + Math.min(1, col / 100) * 0.8) / groups;
    const v = rows > 1 ? row / (rows - 1) : 0.5;
    this.queueHint(u, v, Object.assign({ row, col, rows, group, groups }, this.metrics(editor)));
  }

  /** Hand a hint to the eye, no more often than it can use them. */
  queueHint(u, v, more) {
    this.pendingHint = Object.assign({ type: 'hint', u: clamp01(u), v: clamp01(v) }, more);

    // at most ~15 hints a second, always delivering the latest
    const wait = 66 - (Date.now() - this.lastHintAt);
    if (wait <= 0) this.flushHint();
    else if (!this.hintTimer) this.hintTimer = setTimeout(() => this.flushHint(), wait);
  }

  /** Send the hint that is waiting. */
  flushHint() {
    if (this.hintTimer) {
      clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
    if (!this.pendingHint) return;
    this.lastHintAt = Date.now();
    this.send(this.pendingHint);
    this.pendingHint = null;
  }
}

module.exports = { Observer };

'use strict';

/*
 * A stand-in for the `vscode` module: just enough of the API surface for the
 * extension to run under plain Node. Requiring this file installs it, so
 * require it before anything from src/.
 */

const Module = require('module');

function emitter() {
  const listeners = new Set();
  const event = (fn) => {
    listeners.add(fn);
    return { dispose: () => listeners.delete(fn) };
  };
  event.fire = (value) => {
    for (const fn of Array.from(listeners)) fn(value);
  };
  return event;
}

function makeVscode() {
  const settings = {};
  const diagnostics = new Map();
  const commands = new Map();
  const vscode = {
    __settings: settings,
    __diagnostics: diagnostics,
    __commands: commands,
    __messages: [],
    __statusItems: [],
    __context: {},
    __answer: null,
    __pick: null,
    __input: null,
    env: { language: 'en' },
    Uri: {
      joinPath: (base, ...parts) => {
        const joined = [base.path].concat(parts).join('/');
        return { scheme: base.scheme, path: joined, fsPath: joined, toString: () => joined };
      },
    },
    ViewColumn: { Beside: -2 },
    ExtensionMode: { Production: 1, Development: 2, Test: 3 },
    ConfigurationTarget: { Global: 1 },
    DiagnosticSeverity: { Error: 0, Warning: 1 },
    StatusBarAlignment: { Left: 1, Right: 2 },
    TextDocumentChangeReason: { Undo: 1, Redo: 2 },
    window: {
      // a test that moves the window to the background puts another one here, and fires onDidChangeWindowState with it
      state: { focused: true },
      visibleTextEditors: [],
      createOutputChannel: () => {
        const lines = [];
        const add = (level) => (text) => lines.push(level + ' ' + text);
        return { lines, info: add('info'), warn: add('warn'), error: add('error'), dispose() {} };
      },
      createStatusBarItem: () => {
        const item = { text: '', shown: false, show: () => (item.shown = true), dispose() {} };
        vscode.__statusItems.push(item);
        return item;
      },
      registerWebviewViewProvider: () => ({ dispose() {} }),
      createWebviewPanel: () => {
        const panel = makeWebviewHost();
        panel.onDidChangeViewState = emitter();
        return panel;
      },
      showInformationMessage: async (text, ...buttons) => {
        vscode.__messages.push(text);
        // a test can decide which button gets pressed
        return vscode.__answer ? vscode.__answer(text, buttons) : undefined;
      },
      showWarningMessage: async (text, ...rest) => {
        vscode.__messages.push(text);
        // a modal one comes with its options first, then the buttons
        const buttons = rest.filter((item) => typeof item === 'string');
        return buttons.length && vscode.__answer ? vscode.__answer(text, buttons) : undefined;
      },
      // a test decides what gets picked from a list, and what gets typed into a box
      showQuickPick: async (items, options) => (vscode.__pick ? vscode.__pick(items, options) : undefined),
      showInputBox: async (options) => (vscode.__input ? vscode.__input(options) : undefined),
      onDidChangeTextEditorSelection: emitter(),
      onDidChangeTextEditorVisibleRanges: emitter(),
      onDidChangeActiveTextEditor: emitter(),
      onDidChangeWindowState: emitter(),
      onDidOpenTerminal: emitter(),
      onDidChangeActiveTerminal: emitter(),
      // onDidStartTerminalShellExecution is deliberately missing, as in older versions of VS Code
    },
    workspace: {
      getConfiguration: () => ({
        get: (key, fallback) => (settings[key] !== undefined ? settings[key] : fallback),
        update: async (key, value) => {
          settings[key] = value;
          vscode.workspace.onDidChangeConfiguration.fire({ affectsConfiguration: (section) => section === 'milton' });
        },
      }),
      onDidChangeConfiguration: emitter(),
      onDidSaveTextDocument: emitter(),
      onDidChangeTextDocument: emitter(),
      onDidCreateFiles: emitter(),
      onDidDeleteFiles: emitter(),
      onDidRenameFiles: emitter(),
    },
    languages: {
      onDidChangeDiagnostics: emitter(),
      getDiagnostics: (uri) => (uri ? diagnostics.get(uri.toString()) || [] : Array.from(diagnostics.entries())),
      registerHoverProvider: (selector, provider) => {
        vscode.__hover = provider;
        return { dispose() {} };
      },
    },
    commands: {
      registerCommand: (id, fn) => {
        commands.set(id, fn);
        return { dispose: () => commands.delete(id) };
      },
      executeCommand: async (id, ...args) => {
        if (id === 'setContext') {
          vscode.__context[args[0]] = args[1];
          return undefined;
        }
        return commands.has(id) ? commands.get(id)(...args) : undefined;
      },
    },
    debug: { onDidStartDebugSession: emitter(), onDidTerminateDebugSession: emitter() },
    tasks: { onDidStartTask: emitter(), onDidEndTaskProcess: emitter() },
  };
  return vscode;
}

/** Something with a `.webview`, like a WebviewView or a WebviewPanel. */
function makeWebviewHost() {
  const received = emitter();
  const host = {
    visible: true,
    posted: [],
    webview: {
      cspSource: 'vscode-resource:',
      options: {},
      html: '',
      asWebviewUri: (uri) => 'vscode-resource:' + uri.path,
      postMessage: (message) => {
        host.posted.push(message);
        return Promise.resolve(true);
      },
      onDidReceiveMessage: received,
    },
    /** pretend the page inside the webview sent this */
    fromPage: (message) => received.fire(message),
    onDidChangeVisibility: emitter(),
    onDidDispose: emitter(),
  };
  return host;
}

function makeContext() {
  const store = new Map();
  // the real folder, so that the files the extension ships (its sounds) are there
  const root = require('path').resolve(__dirname, '..', '..').replace(/\\/g, '/');
  return {
    extensionUri: { scheme: 'file', path: root, fsPath: root },
    globalStorageUri: { scheme: 'file', fsPath: require('path').join(require('os').tmpdir(), 'milton-unit-storage') },
    subscriptions: [],
    extensionMode: 3, // ExtensionMode.Test
    globalState: {
      synced: [],
      setKeysForSync(keys) {
        this.synced = keys.slice();
      },
      get: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
      update: async (key, value) => {
        store.set(key, value);
      },
    },
  };
}

const vscode = makeVscode();
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'vscode') return vscode;
  return originalLoad.call(this, request, ...rest);
};

module.exports = { vscode, makeWebviewHost, makeContext, emitter };

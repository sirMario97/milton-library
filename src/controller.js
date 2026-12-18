'use strict';

/*
 * The side of Milton that VS Code can see. The controller owns the panels he
 * is shown in, his commands and his settings, and passes messages between
 * his page (media/milton.js) and the parts that decide things:
 *
 *   brain.js          whether he speaks, and what he says
 *   observer.js       what is going on in the editor
 *   standing.js       who the user is to him: the rank
 *   certification.js  the questions that change it
 *   pointer.js        the helper process that reads the mouse pointer
 *   sound.js          the helper processes that play his sounds
 */

const os = require('os');
const path = require('path');
const vscode = require('vscode');
const { Brain } = require('./brain');
const { Observer } = require('./observer');
const { PointerTracker } = require('./pointer');
const { SoundPlayer } = require('./sound');
const { fragments } = require('./hidden');
const { Standing, CASE_RANK, KEY: STANDING_KEY } = require('./standing');
const { Certification } = require('./certification');
const { format } = require('./lines');
const { renderHtml } = require('./html');
const { t, uiLanguage } = require('./i18n');

const VIEW_ID = 'milton.terminal';
const DAY_CHECK_MS = 20 * 60 * 1000; // how often to look whether the date has changed
/**
 * How long things are left as they are, in milliseconds, in case the user is
 * back in a moment. (The tests shorten them.)
 *   rest    – from the window going to the background to his eye closing
 *   pointer – from nobody being there to watch (hidden, asleep, the window
 *             in the background) to the helper that reads the pointer being stopped
 */
const GRACE = { rest: 5000, pointer: 20000 };

/**
 * Owns every Milton on screen (the sidebar view and any editor-area panels)
 * and connects them to the Brain, the Observer and the pointer helper.
 */
class MiltonController {
  /** @param {vscode.ExtensionContext} context */
  constructor(context) {
    this.context = context;
    /** @type {Set<{webview: vscode.Webview, visible: () => boolean, ready: boolean, lit: boolean, asleep: boolean}>} */
    this.surfaces = new Set();
    this.bootedThisSession = false;
    this.pointerStopTimer = null;
    /** something to do once he is on screen and has started: a function, or null */
    this.pendingSpeak = null;
    /** the case he last refused, so as to say so once */
    this.refusedCase = '';
    /** switched off by the user; remembered between sessions */
    this.poweredOff = !!context.globalState.get('milton.poweredOff', false);
    /** the window is in the background: from that moment no sound, no remark, no pointer */
    this.away = false;
    /** ... and, a few seconds later, every Milton is told to shut his eye */
    this.resting = false;
    this.restTimer = null;
    /**
     * Whether the window has the focus, when it is not the window that says
     * so. The integration tests run in a window nobody is at, and he would
     * sleep through them; they also put false here to send it to the background.
     * @type {boolean | undefined}
     */
    this.focusOverride = context.extensionMode === vscode.ExtensionMode.Test ? true : undefined;
    this.trackingAskedFor = false;
    /** the last line sent to the screen, and a few counters; read by the tests */
    this.lastSaid = null;
    this.stats = { ready: 0, booted: 0, pointerSamples: 0, calibrated: 0 };
    this.disposables = [];
    // Output panel > Milton: what the extension is doing, for when something looks wrong
    this.log = vscode.window.createOutputChannel('Milton', { log: true });
    this.log.info('activated');

    this.sounds = new SoundPlayer({
      mediaDir: vscode.Uri.joinPath(context.extensionUri, 'media').fsPath,
      cacheDir: path.join(context.globalStorageUri.fsPath, 'sounds'),
      log: this.log,
    });

    // Who the user is to him. Of all he keeps, this alone may follow them to another machine (Settings Sync).
    // To try the ranks out while developing: "milton.testRank" and "milton.testNoWait" in the settings.
    // Neither is declared, and an installed extension ignores both.
    const trying = (key) => (context.extensionMode === vscode.ExtensionMode.Production ? undefined : vscode.workspace.getConfiguration('milton').get(key));
    this.standing = new Standing(context.globalState, {
      override: () => trying('testRank'),
      noWait: () => trying('testNoWait') === true,
    });
    if (context.globalState.setKeysForSync) context.globalState.setKeysForSync([STANDING_KEY]);
    this.standing.visit();
    // VS Code may stay open for days: look now and then whether a new one has begun
    this.dayTimer = setInterval(() => this.dayCheck(), DAY_CHECK_MS);
    if (this.dayTimer.unref) this.dayTimer.unref();

    this.brain = new Brain({
      memory: context.globalState,
      say: (line) => this.speak(line),
      rank: () => this.certification.rankName(),
      login: () => this.standing.rank,
      busy: () => this.certification.active || this.away,
    });
    this.brain.count('sessions');

    this.certification = new Certification({
      standing: this.standing,
      language: () => this.brain.language,
      ask: (step) => this.ask(step),
      say: (line) => this.speak(line),
      close: () => this.broadcast({ type: 'menu', close: true }, true),
      onRank: (rank) => this.onRank(rank),
    });

    this.pointer = new PointerTracker(
      (x, y) => {
        this.stats.pointerSamples++;
        // (the helper outlives the focus by a few seconds; what it says meanwhile is not passed on)
        if (!this.away) this.broadcast({ type: 'pointer', x, y });
      },
      (state, detail) => this.onPointerState(state, detail)
    );

    this.observer = new Observer({
      brain: this.brain,
      send: (message) => this.broadcast(message),
      watching: () => this.watching(),
      settings: () => this.settings(),
    });

    // An always-visible way to find him: the view sits in the Explorer, which
    // may be hidden, collapsed or scrolled out of sight.
    this.status = vscode.window.createStatusBarItem('milton.status', vscode.StatusBarAlignment.Right, 0);
    this.status.name = 'Milton';
    this.status.tooltip = t('status.tooltip');
    this.status.command = 'milton.show';
    this.status.show();

    this.applySettings();
    this.observer.start();

    this.disposables.push(
      this.log,
      this.status,
      vscode.window.registerWebviewViewProvider(VIEW_ID, this),
      vscode.commands.registerCommand('milton.show', () => this.show()),
      vscode.commands.registerCommand('milton.speak', () => this.commandSpeak()),
      vscode.commands.registerCommand('milton.openPanel', () => this.openPanel()),
      vscode.commands.registerCommand('milton.toggleGlobalTracking', () => this.setTracking(!this.settings().globalMouseTracking)),
      vscode.commands.registerCommand('milton.stopGlobalTracking', () => this.setTracking(false)),
      vscode.commands.registerCommand('milton.startGlobalTracking', () => this.setTracking(true)),
      vscode.commands.registerCommand('milton.reboot', () => this.reboot()),
      vscode.commands.registerCommand('milton.power', () => this.setPower(this.poweredOff)),
      vscode.commands.registerCommand('milton.powerOff', () => this.setPower(false)),
      vscode.commands.registerCommand('milton.powerOn', () => this.setPower(true)),
      vscode.commands.registerCommand('milton.certify', () => this.whenSeen(() => this.certification.start())),
      vscode.commands.registerCommand('milton.profile', () => this.whenSeen(() => this.sayProfile())),
      vscode.commands.registerCommand('milton.pickCase', () => this.pickCase()),
      vscode.commands.registerCommand('milton.founderKey', () => this.founderKey()),
      vscode.commands.registerCommand('milton.resetProfile', () => this.resetProfile()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('milton')) this.applySettings();
      }),
      vscode.window.onDidChangeWindowState((state) => this.onWindowState(state))
    );
  }

  /** Stop everything he started: timers, helper processes, listeners. */
  dispose() {
    this.disposed = true; // VS Code is closing, or the extension is being stopped: no parting sounds
    if (this.pointerStopTimer) clearTimeout(this.pointerStopTimer);
    if (this.restTimer) clearTimeout(this.restTimer);
    clearInterval(this.dayTimer);
    this.pointer.dispose();
    this.sounds.dispose();
    this.certification.dispose();
    this.observer.dispose();
    for (const item of this.disposables.splice(0)) item.dispose();
    this.surfaces.clear();
  }

  /* ------------------------------------------------------------ settings */

  settings() {
    const c = vscode.workspace.getConfiguration('milton');
    const language = c.get('language', 'auto');
    const minutes = (key, fallback) => Math.max(0, Number(c.get(key, fallback)) || 0);
    return {
      language: language === 'auto' ? uiLanguage() : language,
      chattiness: c.get('chattiness', 'normal'),
      gameQuotes: c.get('gameQuotes', true),
      phosphor: c.get('phosphor', 'cream'),
      caseColor: c.get('caseColor', 'classic'),
      eyeStyle: c.get('eyeStyle', 'ascii'),
      crtEffects: c.get('crtEffects', true),
      showCaption: c.get('showCaption', false),
      followEditor: c.get('followEditor', true),
      globalMouseTracking: c.get('globalMouseTracking', true),
      restInBackground: c.get('restInBackground', true),
      sleepAfterMinutes: minutes('sleepAfterMinutes', 5),
      sleepForMinutes: minutes('sleepForMinutes', 5),
      sound: c.get('sound', true),
      soundVolume: Math.min(100, minutes('soundVolume', 9)),
      typingVolume: Math.min(200, minutes('typingVolume', 100)),
      movementVolume: Math.min(200, minutes('movementVolume', 100)),
      gameSounds: c.get('gameSounds', true),
      soundFiles: c.get('soundFiles', {}) || {},
    };
  }

  /** The part of the settings the webview cares about. */
  webviewConfig() {
    const s = this.settings();
    return {
      phosphor: s.phosphor,
      // a case his rank does not have is not shown: he keeps the plain one
      caseColor: this.standing.caseFor(s.caseColor),
      // what the Archive may let slip during a glitch, in his language
      fragments: fragments(s.language, s.gameQuotes),
      eyeStyle: s.eyeStyle,
      crtEffects: s.crtEffects,
      showCaption: s.showCaption,
      sleepAfter: s.sleepAfterMinutes * 60,
      sleepFor: s.sleepForMinutes * 60,
      // the eye divides its attention differently when it can see the whole screen
      tracking: this.pointer.running,
      pointerUnits: PointerTracker.units,
    };
  }

  /** Read the settings again and act on them. Called at the start and whenever one of his settings changes. */
  applySettings() {
    const s = this.settings();
    this.brain.configure({ language: s.language, chattiness: s.chattiness, gameQuotes: s.gameQuotes });
    this.syncPresence(); // the setting that lets him rest in the background may be the one that changed
    this.syncPointer();
    this.pushConfig();
    if (this.surfaces.size) this.checkCase(s.caseColor);
  }

  /**
   * A case his rank does not have was asked for: he says so, once for each
   * attempt. Says whether he refused.
   */
  checkCase(wanted) {
    if (this.standing.allows(wanted) || !CASE_RANK[wanted]) {
      this.refusedCase = '';
      return false;
    }
    // (not while the window is in the background either: he says it when somebody is there to read it)
    if (this.refusedCase === wanted || this.certification.active || this.away) return true;
    this.refusedCase = wanted;
    const c = this.certification;
    this.speak({ event: 'locked', text: format(c.text().locked, { need: c.rankName(CASE_RANK[wanted]), rank: c.rankName() }), mood: 'stern' });
    return true;
  }

  /** With nothing else going on: a case he has to refuse, or the certification if its time has come. */
  offerWhatIsDue() {
    if (!this.watching() || this.certification.active) return;
    this.standing.visit();
    if (!this.checkCase(this.settings().caseColor)) this.certification.offer();
  }

  /**
   * Called now and then. A day on which he is on screen in a window that is
   * being used is a day he was in use, even if VS Code was never closed; and
   * it may be the day a part of the certification opens.
   */
  dayCheck() {
    if (!this.watching() || !this.focused()) return;
    if (this.standing.visit()) this.offerWhatIsDue();
  }

  /** His rank has changed: what it unlocks may be showing already. */
  onRank(rank) {
    this.log.info('rank: ' + rank);
    this.refusedCase = '';
    this.pushConfig();
  }

  /** Send the settings to every Milton, and keep the buttons in step with them. */
  pushConfig() {
    this.broadcast({ type: 'config', config: this.webviewConfig() }, true);
    const tracking = this.settings().globalMouseTracking && PointerTracker.supported;
    vscode.commands.executeCommand('setContext', 'milton.tracking', tracking);
    vscode.commands.executeCommand('setContext', 'milton.poweredOff', this.poweredOff);
    if (this.status) this.status.text = (this.poweredOff ? '$(eye-closed)' : '$(eye)') + ' Milton';
  }

  /**
   * How to play one of the sounds, or null if the user does not want it:
   * how loud, from which of the two sets, and whether from a file of their
   * own (milton.soundFiles).
   * @param {'powerOn' | 'powerOff' | 'move' | 'key' | 'prompt' | 'select' | 'reply'} name
   */
  soundOptions(name) {
    const s = this.settings();
    const share = name === 'key' || name === 'reply' ? s.typingVolume : name === 'move' ? s.movementVolume : 100;
    if (!s.sound || !(s.soundVolume > 0) || !(share > 0)) return null;
    let file = typeof s.soundFiles[name] === 'string' ? s.soundFiles[name].trim() : '';
    if (file.startsWith('~')) file = path.join(os.homedir(), file.slice(1));
    return { volume: (s.soundVolume / 100) * (share / 100), file, set: s.gameSounds ? 'game' : 'synth' };
  }

  /**
   * Play the switch-on or switch-off sound, the beep of the eye moving, or
   * one of the two sounds of an answer being asked for and given.
   * @param {'powerOn' | 'powerOff' | 'move' | 'prompt' | 'select'} name
   */
  playSound(name) {
    const options = this.away ? null : this.soundOptions(name); // nothing of his is heard from a window nobody is at
    return options ? this.sounds.play(name, options) : Promise.resolve(null);
  }

  /**
   * Make a stretch of writing heard: a blip at each of these moments.
   * @param {number[]} at milliseconds from now, one for each letter
   * @param {number} sent when the page counted them from
   * @param {'key' | 'reply'} [sound] his own letters, or the keys of an answer being typed in
   */
  typeSound(at, sent, sound = 'key') {
    const options = this.away ? null : this.soundOptions(sound);
    if (!options || !Array.isArray(at)) return Promise.resolve(null);
    // the moments are counted from when the page sent them; the message took a while to get here
    const elapsed = Date.now() - Number(sent);
    if (elapsed > 0) options.elapsed = elapsed;
    options.sound = sound;
    return this.sounds.type(at.slice(0, 2000).map(Number), options);
  }

  /**
   * Called as the extension starts, and when his view comes back into sight:
   * with sounds wanted and Milton switched on, the next one is a moment away. On Windows the program that plays
   * them takes a few tenths of a second to start; start it now.
   */
  warmUp() {
    if (!this.poweredOff && this.soundOptions('powerOn')) this.sounds.warm();
  }

  /**
   * With several Miltons on screen each blinks and writes for itself, and
   * all of them at once would be a din: only the first one in sight is heard.
   */
  heard(surface) {
    if (this.poweredOff || this.away) return false;
    for (const other of this.surfaces) {
      if (other.ready && other.visible()) return other === surface;
    }
    return false;
  }

  /**
   * A Milton came into sight or went out of it.
   * @param {object} [surface] the one it happened to
   */
  onVisibility(surface) {
    if (surface) this.wentDark(surface);
    if (!this.anyVisible()) {
      this.sounds.stopTyping(); // nobody is left to see what is being written
      this.certification.cancel(); // nor to answer
    }
    this.syncPointer();
  }

  /**
   * Out of sight (its section collapsed, the sidebar hidden, another tab in
   * front), a Milton's page is thrown away by VS Code: his screen has gone
   * off, with nobody to see the picture collapse. It is heard all the same,
   * as coming back on will be. Not when he was switched off already.
   * @param {boolean} [gone] it was closed, not just hidden
   */
  wentDark(surface, gone) {
    if (!surface.lit || (!gone && surface.visible())) return;
    surface.lit = false;
    if (!this.poweredOff && !this.disposed) this.playSound('powerOff');
  }

  /* ------------------------------------------------------------ presence */

  /*
   * Milton is for whoever is at the window. With the window in the
   * background (behind another program, minimised, on a screen nobody is
   * looking at) he rests: at once he makes no sound, says nothing and is no
   * longer told where the pointer is; a few seconds later his eye shuts,
   * and after a few more the helper that reads the pointer is stopped. He
   * is back the moment the window is. milton.restInBackground turns it off.
   *
   * He also dozes off by himself when nothing has happened for a while (the
   * page decides that, and says so: 'dozed', 'woke'); the helper is stopped
   * for that too.
   */

  /**
   * Does the window have the focus?
   * @param {{focused?: boolean}} [state] as VS Code reports it
   */
  focused(state = vscode.window.state) {
    if (this.focusOverride !== undefined) return this.focusOverride;
    return !state || state.focused !== false;
  }

  /** The window came to the front, went to the background, or VS Code changed its mind about whether it is in use. */
  onWindowState(state) {
    const focused = this.focused(state);
    this.syncPresence(focused);
    // (after the above, so that a remark on coming back finds him awake)
    this.observer.onWindowState(focused, state ? state.active : undefined);
  }

  /**
   * Act on whether anybody is at the window.
   * @param {boolean} [focused]
   */
  syncPresence(focused = this.focused()) {
    const away = !focused && this.settings().restInBackground;
    if (away === this.away) return;
    this.away = away;
    this.log.info(away ? 'the window is in the background' : 'the window is back');
    if (this.restTimer) clearTimeout(this.restTimer);
    this.restTimer = null;
    if (away) {
      this.sounds.stopTyping();
      this.restTimer = setTimeout(() => {
        this.restTimer = null;
        this.setResting(true);
      }, GRACE.rest);
      if (this.restTimer.unref) this.restTimer.unref();
    } else {
      const rested = this.resting;
      this.setResting(false);
      this.warmUp(); // his eye opening is heard, and the program that plays it may have gone
      if (rested) {
        // a new day may have begun meanwhile; whatever he says on seeing the user back goes first
        const timer = setTimeout(() => this.dayCheck(), 9000);
        if (timer.unref) timer.unref();
      }
    }
    this.syncPointer();
  }

  /** Tell every Milton to shut his eye until further notice, or that the wait is over. */
  setResting(on) {
    if (on === this.resting) return;
    this.resting = on;
    this.broadcast({ type: 'rest', on }, true);
  }

  /**
   * The user did something to him. That proves somebody is there, whatever
   * the window says about its focus (the click that brings a window to the
   * front may get here before the news that it did).
   */
  arrive() {
    if (this.away) this.syncPresence(true);
  }

  /* ------------------------------------------------------------ surfaces */

  /** Bring the sidebar view on screen. */
  show() {
    return vscode.commands.executeCommand(VIEW_ID + '.focus');
  }

  /**
   * The very first time the extension runs, open the view: nothing else on
   * screen says that Milton exists. After that VS Code remembers where the
   * user left it.
   */
  async introduce() {
    if (this.context.globalState.get('milton.introduced')) return;
    await this.context.globalState.update('milton.introduced', true);
    try {
      await this.show();
      this.log.info('first run: view revealed');
    } catch (err) {
      this.log.warn('could not reveal the view: ' + String((err && err.message) || err));
    }
  }

  /** Called by VS Code when the sidebar view needs its contents. */
  resolveWebviewView(view) {
    this.log.info('sidebar view requested');
    const surface = this.attach(view.webview, () => view.visible, 'view');
    view.onDidChangeVisibility(() => {
      // Back in sight, his page is loaded afresh and he switches on again, with the sound of it.
      // On Windows the program that plays it takes a moment to start: start it now.
      if (view.visible) this.warmUp();
      this.onVisibility(surface);
    });
    view.onDidDispose(() => this.detach(surface));
  }

  /** Show another Milton in a tab of the editor area. */
  openPanel() {
    const panel = vscode.window.createWebviewPanel('milton.panel', t('panel.title'), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
    const surface = this.attach(panel.webview, () => panel.visible, 'panel');
    panel.onDidChangeViewState(() => this.onVisibility(surface));
    panel.onDidDispose(() => this.detach(surface, true));
    return panel;
  }

  /**
   * Give a webview his page and start listening to it.
   * @param {vscode.Webview} webview
   * @param {() => boolean} visible is it on screen right now?
   * @param {'view' | 'panel'} kind where it lives: the sidebar view, or a tab in the editor area
   */
  attach(webview, visible, kind) {
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    // ready – its page has loaded; lit – his screen is on there (which a page that has gone out of sight no longer is);
    // asleep – he dozed off there for want of anything happening, and nobody has been by since
    const surface = { webview, visible, ready: false, lit: false, asleep: false };
    this.surfaces.add(surface);
    webview.onDidReceiveMessage((message) => this.onMessage(surface, message));
    webview.html = renderHtml(webview, this.context.extensionUri, kind);
    return surface;
  }

  /** @param {boolean} [closed] by the user (a tab closed), as opposed to VS Code shutting down */
  detach(surface, closed) {
    this.surfaces.delete(surface);
    if (closed) this.wentDark(surface, true);
    this.onVisibility();
  }

  /** Is at least one Milton loaded and on screen? */
  anyVisible() {
    for (const surface of this.surfaces) {
      if (surface.ready && surface.visible()) return true;
    }
    return false;
  }

  /** Is there a Milton on screen, switched on, in a window that somebody is at? */
  watching() {
    return !this.poweredOff && !this.away && this.anyVisible();
  }

  /** ... and awake? Only then is the pointer worth reading. */
  attended() {
    if (this.poweredOff || this.away) return false;
    for (const surface of this.surfaces) {
      if (surface.ready && surface.visible() && !surface.asleep) return true;
    }
    return false;
  }

  /**
   * @param {object} message
   * @param {boolean} [evenHidden] also post to surfaces that are not on screen
   */
  broadcast(message, evenHidden) {
    for (const surface of this.surfaces) {
      if (!surface.ready) continue;
      if (!evenHidden && !surface.visible()) continue;
      surface.webview.postMessage(message);
    }
  }

  /* ------------------------------------------------------------- talking */

  speak(line) {
    if (this.poweredOff || this.away) return;
    this.lastSaid = line;
    this.log.info('says (' + line.event + '): ' + line.text);
    if (line.glitch) this.broadcast({ type: 'glitch', seconds: 0.35 });
    this.broadcast({ type: 'say', text: line.text, mood: line.mood });
  }

  commandSpeak() {
    this.whenSeen(() => this.brain.trigger('speak'));
  }

  /**
   * Do something that needs him on screen and started. If he is not, bring
   * him there (and switch him on) first; it follows once he has booted.
   * @param {() => void} action
   */
  whenSeen(action) {
    this.arrive(); // asked for by the user: they are here
    if (this.poweredOff || !this.anyVisible()) {
      this.pendingSpeak = action;
      vscode.commands.executeCommand(VIEW_ID + '.focus');
      this.setPower(true);
      return;
    }
    action();
  }

  /** Put a question on his screen: he says it, then shows the answers to pick from. */
  ask(step) {
    if (this.poweredOff) return;
    this.lastSaid = { event: 'ask', text: step.text, mood: step.mood, id: step.id, options: step.options };
    this.log.info('asks (' + step.id + '): ' + step.text + ' [' + step.options.join(' | ') + ']');
    this.broadcast({ type: 'menu', id: step.id, say: step.text, mood: step.mood, question: step.question, options: step.options });
  }

  /** What he has on file about the user, in his own words. */
  sayProfile() {
    const c = this.certification;
    const t = c.text();
    const st = this.standing;
    const next = !st.next ? '' : st.open ? t.profileOpen : format(t.profileWait, { n: st.daysLeft });
    const text = format(t.profile, Object.assign({}, this.brain.profile, { rank: c.rankName() }));
    this.speak({ event: 'profile', text: next ? text + ' ' + next : text, mood: 'neutral' });
  }

  /** Choose the colour of the case from a list that shows which ones his rank has. */
  async pickCase() {
    const c = this.certification;
    const current = this.settings().caseColor;
    const items = Object.keys(CASE_RANK).map((value) => ({
      value,
      label: (this.standing.allows(value) ? '' : '$(lock) ') + t('case.' + value),
      description: this.standing.allows(value) ? (value === current ? t('case.current') : '') : t('case.needs', c.rankName(CASE_RANK[value])),
    }));
    const picked = await vscode.window.showQuickPick(items, { placeHolder: t('case.pick') });
    if (!picked) return;
    if (!this.standing.allows(picked.value)) {
      this.refusedCase = '';
      this.checkCase(picked.value);
      return;
    }
    await vscode.workspace.getConfiguration('milton').update('caseColor', picked.value, vscode.ConfigurationTarget.Global);
  }

  /** Type in a founder's key. */
  async founderKey() {
    const key = await vscode.window.showInputBox({ prompt: t('founder.prompt'), password: true, ignoreFocusOut: true });
    if (!key) return;
    const ok = this.standing.redeem(key);
    this.log.info(ok ? 'founder key accepted' : 'founder key refused');
    if (ok) this.onRank(this.standing.rank);
    const text = this.certification.text();
    this.whenSeen(() => this.speak({ event: 'founder', text: ok ? text.founder : text.badKey, mood: ok ? 'curious' : 'skeptical', glitch: ok }));
  }

  /** Erase what he has on file: counters, answers, rank. */
  async resetProfile() {
    const yes = t('reset.yes');
    if ((await vscode.window.showWarningMessage(t('reset.confirm'), { modal: true }, yes)) !== yes) return;
    this.certification.cancel();
    this.standing.reset();
    this.standing.visit();
    this.brain.resetProfile();
    this.onRank(this.standing.rank);
    this.whenSeen(() => this.speak({ event: 'profile', text: this.certification.text().erased, mood: 'neutral' }));
  }

  /** Start him again from the top, switching him on if he was off. */
  reboot() {
    if (this.poweredOff) return this.setPower(true);
    this.bootAll();
  }

  /** A real start for every Milton there is, with the sound that goes with it. */
  bootAll() {
    let any = false;
    for (const surface of this.surfaces) {
      if (!surface.ready) continue;
      this.boot(surface, true);
      any = true;
    }
    if (any) this.playSound('powerOn');
  }

  /**
   * Tell one Milton to switch its screen on.
   * @param {object} surface
   * @param {boolean} full with the start-up text and a greeting, as at the start of a session; otherwise just the picture coming on
   */
  boot(surface, full) {
    const greeting = full ? this.brain.greeting() : this.brain.consider('resume');
    surface.webview.postMessage({
      type: 'boot',
      quick: !full,
      lines: full ? this.brain.bootLines() : [],
      greeting: greeting ? greeting.text : '',
      greetingMood: greeting ? greeting.mood : '',
    });
    surface.lit = true;
    surface.asleep = false;
    if (greeting) this.lastSaid = greeting;
  }

  /**
   * Switch every Milton on or off. Off means off: a dark screen, no remarks,
   * no helper process, until he is switched on again.
   * @param {boolean} on
   */
  setPower(on) {
    this.arrive(); // a switch is thrown by somebody
    if (on === !this.poweredOff) return;
    this.poweredOff = !on;
    this.context.globalState.update('milton.poweredOff', this.poweredOff);
    this.log.info(on ? 'switched on' : 'switched off');
    if (on) {
      this.bootedThisSession = true;
      this.bootAll();
    } else {
      this.certification.cancel();
      if (this.anyVisible()) this.playSound('powerOff');
      else this.sounds.stop();
      this.broadcast({ type: 'power', on: false }, true);
      for (const surface of this.surfaces) surface.lit = false;
      // off means no process of his left running: once the sound has died away, the one that plays them goes too
      const timer = setTimeout(() => {
        if (this.poweredOff) this.sounds.rest();
      }, 3000);
      if (timer.unref) timer.unref();
    }
    this.syncPointer();
    this.pushConfig();
  }

  /** Something the page of one Milton has to say: it has loaded, it was clicked, an answer was picked, its eye moved... */
  onMessage(surface, message) {
    if (!message || typeof message.type !== 'string') return;
    switch (message.type) {
      case 'ready': {
        surface.ready = true;
        this.stats.ready++;
        surface.webview.postMessage({ type: 'config', config: this.webviewConfig() });
        if (this.poweredOff) {
          this.log.info('webview ready; staying switched off');
          surface.webview.postMessage({ type: 'power', on: false, instant: true });
          break;
        }
        this.log.info('webview ready; starting ' + (this.bootedThisSession ? 'quickly' : 'with the full boot sequence'));
        // The full start-up sequence, text and all, plays once per VS Code
        // session; a view that is merely shown again just switches back on.
        // Either way his screen comes on, and that is always heard.
        this.boot(surface, !this.bootedThisSession);
        this.playSound('powerOn');
        this.bootedThisSession = true;
        // a page that loads in a window nobody is at starts, and then waits with its eye shut like the others
        if (this.resting) surface.webview.postMessage({ type: 'rest', on: true });
        this.syncPointer();
        break;
      }
      case 'booted':
        this.stats.booted++;
        this.log.info('terminal booted');
        if (this.pendingSpeak) {
          // what he was brought on screen for, once the greeting is out of the way
          const action = this.pendingSpeak;
          this.pendingSpeak = null;
          setTimeout(action, 4500);
        } else {
          // left to himself, once the greeting is out of the way
          const timer = setTimeout(() => this.offerWhatIsDue(), 9000);
          if (timer.unref) timer.unref();
        }
        this.announceTracking();
        break;
      case 'poke':
        this.arrive();
        this.brain.count('pokes');
        this.brain.trigger(message.target === 'eye' ? 'pokeEye' : 'poke');
        break;
      case 'power':
        // the light on the case was clicked
        this.arrive();
        this.setPower(!!message.on);
        break;
      case 'typing':
        // he is about to write something (or was cut short): the letters are heard
        if (!this.heard(surface)) break;
        if (message.stop) this.sounds.stopTyping();
        else this.typeSound(message.at, message.sent);
        break;
      case 'menuShown':
        // the answers to pick from are up: the two notes with which he waits
        if (this.heard(surface)) this.playSound('prompt');
        break;
      case 'picked':
        // An answer was picked: the click, and then, as in the game, it is typed in key by key.
        if (String(message.id) !== this.certification.pending) break; // to a question no longer being asked
        this.arrive();
        this.playSound('select');
        this.typeSound(message.at, message.sent, 'reply');
        // any other Milton takes the lines down
        for (const other of this.surfaces) if (other !== surface && other.ready) other.webview.postMessage({ type: 'menu', close: true });
        break;
      case 'answer':
        // ... and, typed in, it is sent
        if (String(message.id) !== this.certification.pending) break;
        this.log.info('answered (' + message.id + '): ' + message.choice);
        this.certification.answer(String(message.id), Number(message.choice));
        break;
      case 'gesture':
        // his eye blinked, woke, dozed off or changed its look
        if (this.heard(surface)) this.playSound('move');
        break;
      case 'dozed':
        // nothing had happened for a while (or the window went to the background), and his eye is shut
        surface.asleep = true;
        this.syncPointer();
        break;
      case 'woke':
        // when he stirs by himself nobody is there: no remark, and the pointer is still not worth reading
        if (message.self) break;
        surface.asleep = false;
        this.syncPointer();
        if (Number(message.napped) > 60) this.brain.trigger('woke');
        break;
      case 'error':
        // something threw inside the webview
        this.log.error('webview: ' + String(message.message || 'unknown error'));
        break;
      case 'calibrated':
        this.stats.calibrated++;
        this.log.info('whole-screen tracking calibrated');
        this.brain.trigger('calibrated');
        break;
      default:
        break;
    }
  }

  /* ----------------------------------------------- whole-screen tracking */

  /**
   * Start or stop the helper that reads the pointer, to match the setting,
   * the power switch and whether there is anybody for him to follow it for:
   * a Milton in sight and awake, in a window that is not in the background.
   */
  syncPointer() {
    const wanted = this.settings().globalMouseTracking && PointerTracker.supported && !this.poweredOff;
    if (wanted && this.attended()) {
      if (this.pointerStopTimer) {
        clearTimeout(this.pointerStopTimer);
        this.pointerStopTimer = null;
      }
      this.pointer.start();
    } else if (!wanted) {
      this.stopPointer();
    } else if (this.pointer.running && !this.pointerStopTimer) {
      // nobody is watching; let the helper go unless somebody is back soon
      this.pointerStopTimer = setTimeout(() => {
        this.pointerStopTimer = null;
        if (!this.attended()) this.stopPointer();
      }, GRACE.pointer);
      if (this.pointerStopTimer.unref) this.pointerStopTimer.unref();
    }
  }

  /** Stop the helper that reads the pointer, and tell every Milton that it is gone. */
  stopPointer() {
    if (this.pointerStopTimer) {
      clearTimeout(this.pointerStopTimer);
      this.pointerStopTimer = null;
    }
    if (this.pointer.running || this.pointer.wanted) {
      this.pointer.stop();
      this.broadcast({ type: 'pointerOff' }, true);
    }
  }

  /** The pointer helper started, stopped or failed. A failure is reported to the user, once. */
  onPointerState(state, detail) {
    this.log.info('pointer helper ' + state + (detail ? ': ' + detail : ''));
    this.pushConfig(); // the eye needs to know whether it can see the whole screen
    if (state !== 'failed') return;
    this.broadcast({ type: 'pointerOff' }, true);
    // Tracking is on unless switched off, so a machine where the helper cannot
    // run would complain at every start. Say it once, or when asked for it.
    if (this.trackingAskedFor || !this.context.globalState.get('milton.trackingFailureShown')) {
      this.context.globalState.update('milton.trackingFailureShown', true);
      vscode.window.showWarningMessage(t('tracking.failed', detail || ''));
    }
    this.trackingAskedFor = false;
  }

  /** @param {boolean} on */
  async setTracking(on) {
    if (on && !PointerTracker.supported) {
      vscode.window.showInformationMessage(t('tracking.unsupported'));
      return;
    }
    this.trackingAskedFor = on;
    await vscode.workspace.getConfiguration('milton').update('globalMouseTracking', on, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage(t(on ? 'tracking.on' : 'tracking.off'));
  }

  /**
   * Once, the first time the helper runs: say that a process is reading the
   * pointer position, and how to stop it.
   */
  async announceTracking() {
    if (!this.pointer.running || this.context.globalState.get('milton.trackingAnnounced')) return;
    await this.context.globalState.update('milton.trackingAnnounced', true);
    const off = t('tracking.turnOff');
    const choice = await vscode.window.showInformationMessage(t('tracking.notice'), off);
    if (choice === off) await this.setTracking(false);
  }
}

module.exports = { MiltonController, VIEW_ID, GRACE };

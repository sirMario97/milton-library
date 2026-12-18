'use strict';

/*
 * Integration tests. They run inside a real VS Code window (the Extension
 * Development Host) with the extension loaded: use the "Integration tests"
 * launch configuration, or start VS Code with
 *   --extensionDevelopmentPath=<repo> --extensionTestsPath=<this file>
 *
 * No test framework: each check either passes or records why it failed, and
 * the results are printed (and written to MILTON_TEST_OUT if that is set).
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vscode = require('vscode');
const devtools = require('./devtools');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(what, predicate, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await predicate();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('timed out waiting for ' + what);
    await sleep(100);
  }
}

async function run() {
  const results = [];
  const check = async (name, fn) => {
    try {
      const note = await fn();
      results.push({ name, ok: true, note: note || '' });
    } catch (err) {
      results.push({ name, ok: false, error: String((err && err.stack) || err) });
    }
  };

  const extension = vscode.extensions.all.find((item) => item.packageJSON && item.packageJSON.name === 'milton-library');
  let controller;

  await check('the extension is installed and activates', async () => {
    assert.ok(extension, 'extension not found');
    const api = await extension.activate();
    controller = api.controller;
    assert.ok(controller, 'activate() returned no controller');
  });
  if (!controller) return finish(results);

  // Make the Brain predictable: always willing to speak, never rate-limited.
  const freeBrain = () => {
    controller.brain.random = () => 0;
    controller.brain.lastUnprompted = -Infinity;
    controller.brain.last = {};
  };

  await check('all commands are registered', async () => {
    const commands = await vscode.commands.getCommands(true);
    const expected = ['show', 'speak', 'openPanel', 'toggleGlobalTracking', 'stopGlobalTracking', 'startGlobalTracking', 'reboot', 'power', 'powerOff', 'powerOn', 'certify', 'pickCase', 'profile', 'founderKey', 'resetProfile', 'terminal.focus'];
    for (const id of expected) {
      assert.ok(commands.includes('milton.' + id), 'missing command milton.' + id);
    }
  });

  /** Run `fn` and return every message the controller sent to the webviews meanwhile. */
  const recording = async (fn) => {
    const sent = [];
    const original = controller.broadcast.bind(controller);
    controller.broadcast = (message, evenHidden) => {
      sent.push(message);
      return original(message, evenHidden);
    };
    try {
      await fn(sent);
    } finally {
      controller.broadcast = original;
    }
    return sent;
  };

  await check('the sidebar view loads, boots and greets', async () => {
    await vscode.commands.executeCommand('milton.terminal.focus');
    await waitFor('the webview to report ready', () => controller.stats.ready >= 1);
    assert.ok(controller.lastSaid, 'no greeting was chosen');
    const greeting = controller.lastSaid.text;
    // the boot sequence takes a few seconds on screen
    await waitFor('the webview to finish booting', () => controller.stats.booted >= 1, 20000);
    assert.ok(controller.anyVisible(), 'view is not visible');
    return 'greeting: ' + greeting;
  });

  /** Wait until nothing is sounding, and a little longer: two eye sounds close together count as one. */
  const quiet = async () => {
    await waitFor('the sounds to end', () => !controller.sounds.outranked(1), 12000);
    await sleep(900);
  };

  await check('starting up was heard: the switch-on sound, the text, the eye opening, the greeting', async () => {
    const sounds = controller.sounds;
    assert.strictEqual(sounds.counts.powerOn, 1, 'the switch-on sound, once');
    // the page announces the start-up text and then the greeting; each becomes one file of blips
    await waitFor('the greeting to be written', () => sounds.counts.key >= 2, 8000);
    assert.ok(sounds.counts.move + sounds.counts.skipped >= 1, 'his eye opening should have asked for its beep');
    const greeting = sounds.lasts.key;
    assert.ok(greeting.letters >= 5, 'the greeting has letters: ' + JSON.stringify(greeting));
    await quiet();
    // On Windows the kept helpers answer for every file they were given to play: his voice and his eye.
    const answered = sounds.helpers ? [sounds.helpers.voice.played, sounds.helpers.eye.played] : null;
    if (answered) assert.deepStrictEqual(answered, [sounds.counts.powerOn + sounds.counts.key, sounds.counts.move], 'the helpers did not play everything they were sent');
    return 'switch-on 1, eye ' + sounds.counts.move + ' (+' + sounds.counts.skipped + ' that gave way), writing ' + sounds.counts.key + '; greeting of ' + greeting.letters + ' letters in ' + greeting.seconds.toFixed(2) + ' s' + (answered ? '; helpers answered ' + answered.join(' + ') : '');
  });

  await check('the system can play each sound, and a kept helper answers at once', async () => {
    const sounds = controller.sounds;
    // play them for real: 0 means the system's player took the file
    const timed = async (name) => {
      const started = Date.now();
      assert.strictEqual(await controller.playSound(name), 0, 'the player failed on ' + name);
      return Date.now() - started;
    };
    const off = await timed('powerOff');
    await quiet();
    const on = await timed('powerOn');
    assert.ok(/[\\/]sounds[\\/]powerOn-90-/.test(sounds.last.file), 'expected the copy at 9% volume: ' + sounds.last.file);
    await quiet();
    const eye = await timed('move');
    assert.ok(/[\\/]sounds[\\/]move-14-/.test(sounds.last.file), 'the eye at 9% of its 15%: ' + sounds.last.file);
    if (sounds.helpers) assert.ok(Math.max(off, on, eye) < 250, 'the helpers took ' + [off, on, eye].join('/') + ' ms to answer');
    await quiet();
    return 'asked to answered: switch-off ' + off + ' ms, switch-on ' + on + ' ms, eye ' + eye + ' ms';
  });

  await check('whole-screen tracking is on from the start; the setting stops and restarts it', async () => {
    const config = vscode.workspace.getConfiguration('milton');
    if (!['win32', 'darwin', 'linux'].includes(process.platform)) return 'skipped: no helper for ' + process.platform;
    await waitFor('the helper to start by itself', () => controller.pointer.running, 8000);
    await waitFor('a pointer sample', () => controller.stats.pointerSamples > 0, 10000);
    assert.strictEqual(controller.webviewConfig().tracking, true, 'the eye should know it can see the whole screen');
    await config.update('globalMouseTracking', false, vscode.ConfigurationTarget.Global);
    await waitFor('the helper to stop', () => !controller.pointer.running, 5000);
    assert.strictEqual(controller.webviewConfig().tracking, false);
    await config.update('globalMouseTracking', undefined, vscode.ConfigurationTarget.Global);
    await waitFor('the helper to start again', () => controller.pointer.running, 8000);
    return controller.stats.pointerSamples + ' sample(s)';
  });

  await check('"Say Something" produces a line', async () => {
    await quiet();
    const written = controller.sounds.counts.key;
    await vscode.commands.executeCommand('milton.speak');
    assert.strictEqual(controller.lastSaid.event, 'speak');
    assert.ok(controller.lastSaid.text.length > 5);
    // he finishes the sentence he is on first, if there is one
    await waitFor('him to get to it', () => controller.sounds.counts.key > written, 20000);
    return controller.lastSaid.text;
  });

  await check('what he writes is heard a letter at a time, and a blink in the middle of it too', async () => {
    const sounds = controller.sounds;
    await quiet();
    // a line of his own: the page says when each letter will appear, the host makes one file of blips
    // (short enough to be written under his eye, which has to be there to blink)
    const before = Object.assign({}, sounds.counts);
    const text = 'Counting letters. One by one.';
    const asked = Date.now();
    controller.speak({ event: 'test', text, mood: '' });
    await waitFor('the page to announce its writing', () => sounds.counts.key > before.key, 5000);
    const announced = Date.now() - asked;
    const letters = text.replace(/\s/g, '').length;
    const last = Object.assign({}, sounds.lasts.key);
    assert.strictEqual(last.name, 'key');
    assert.ok(last.letters >= 4 && last.letters <= letters, 'letters written: ' + last.letters + ' of ' + letters);
    // the page starts writing 90 ms after it announces; the first letter is due 67 ms after that
    assert.ok(last.late < 150, 'the file was ready ' + last.late + ' ms after the page announced it');
    // 15 letters a second: the file is about as long as its letters and spaces need
    assert.ok(last.seconds > last.letters / 15 && last.seconds < text.length / 15 + 0.4, 'a file of ' + last.seconds.toFixed(2) + ' s for ' + last.letters + ' letters');
    // a blink while he writes: the page reports the gesture, and the host beeps on the eye's own voice
    const moves = sounds.counts.move;
    const answered = sounds.helpers ? [sounds.helpers.voice.played, sounds.helpers.eye.played] : null;
    const blinked = Date.now();
    controller.broadcast({ type: 'blink' });
    await waitFor('the blink to be heard', () => sounds.counts.move > moves, 4000);
    const round = Date.now() - blinked;
    assert.strictEqual(sounds.last.name, 'move');
    assert.ok(sounds.outranked(2), 'the blink came ' + round + ' ms in; his writing (' + last.seconds.toFixed(2) + ' s) should still be sounding');
    assert.strictEqual(sounds.lasts.key.file, last.file, 'and it is the same file: nothing was started afresh');
    await waitFor('the eye helper to answer', () => !answered || sounds.helpers.eye.played > answered[1], 2000);
    if (answered) assert.strictEqual(sounds.helpers.voice.played, answered[0], 'the blink must not go through the voice that is writing');
    await quiet();
    return last.letters + ' letters in a file of ' + last.seconds.toFixed(2) + ' s, announced ' + announced + ' ms after he was told to speak; the announcement took ' + last.late + ' ms to become a file being played (the page waits 90 before the first letter); a blink ' + round + ' ms into it was heard over it';
  });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'milton-test-'));
  const file = path.join(dir, 'broken.txt');
  fs.writeFileSync(file, 'first line\n');
  const uri = vscode.Uri.file(file);
  const diagnostics = vscode.languages.createDiagnosticCollection('milton-test');

  await check('saving a file with errors gets a remark', async () => {
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);
    diagnostics.set(uri, [
      new vscode.Diagnostic(new vscode.Range(0, 0, 0, 5), 'made-up error', vscode.DiagnosticSeverity.Error),
      new vscode.Diagnostic(new vscode.Range(0, 6, 0, 10), 'another one', vscode.DiagnosticSeverity.Error),
    ]);
    await editor.edit((edit) => edit.insert(new vscode.Position(1, 0), 'second line\n'));
    // Changing a setting saves settings.json, and a save is judged 1.5 s
    // later; let that pass, or its remark would use up this one's turn.
    await sleep(1800);
    freeBrain();
    const heard = [];
    const original = controller.speak.bind(controller);
    controller.speak = (line) => {
      heard.push(line.event);
      return original(line);
    };
    try {
      await doc.save();
      await waitFor('the remark about errors', () => heard.includes('saveWithErrors'), 6000);
    } catch (err) {
      throw new Error(err.message + '; heard instead: [' + heard.join(', ') + ']; gap since last unprompted remark: ' + (Date.now() - controller.brain.lastUnprompted) + ' ms');
    } finally {
      controller.speak = original;
    }
    return controller.lastSaid.text;
  });

  await check('fixing them gets another', async () => {
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);
    diagnostics.set(uri, []);
    await editor.edit((edit) => edit.insert(new vscode.Position(2, 0), 'third line\n'));
    freeBrain();
    await doc.save();
    await waitFor('the remark about the fix', () => controller.lastSaid && controller.lastSaid.event === 'errorsFixed', 6000);
    return controller.lastSaid.text;
  });

  await check('typing TODO is noticed', async () => {
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);
    freeBrain();
    const before = controller.brain.profile.todos || 0;
    for (const ch of '// TODO') {
      await editor.edit((edit) => edit.insert(new vscode.Position(3, doc.lineAt(3).text.length), ch));
    }
    await waitFor('the TODO remark', () => controller.lastSaid && controller.lastSaid.event === 'todo', 3000);
    assert.strictEqual(controller.brain.profile.todos, before + 1);
    return controller.lastSaid.text;
  });

  await check('the caret position reaches the eye as a gaze hint', async () => {
    // (the real mouse may be over this window, and what it hovers is reported too: wait for the caret's own)
    const mine = (m) => m.type === 'hint' && m.row === 0 && m.col === 3;
    const sent = await recording(async (seen) => {
      const editor = vscode.window.activeTextEditor;
      editor.selection = new vscode.Selection(0, 3, 0, 3);
      await waitFor('a hint for line 0, column 3', () => seen.find(mine), 3000);
    });
    const hint = sent.find(mine);
    assert.ok(hint.u >= 0 && hint.u <= 1 && hint.v >= 0 && hint.v <= 1, 'hint out of range');
    assert.ok(hint.lineH > 8 && hint.charW > 3 && hint.gutter > 0, 'no sizes: ' + JSON.stringify(hint));
    return 'row ' + hint.row + ', column ' + hint.col + ', a line is ' + hint.lineH + ' px and a character ' + hint.charW + ' px';
  });

  await check('the eye places the caret where it really is on screen', async () => {
    // VS Code does not say where the caret is; the truth is read from its DOM.
    if (!devtools.port) return 'skipped: needs --remote-debugging-port and MILTON_CDP_PORT';
    const tools = await devtools.connect();
    const sample = path.join(dir, 'sample.js');
    const lines = [];
    for (let i = 0; i < 400; i++) {
      const indent = i % 7 === 3 ? '\t\t' : ' '.repeat((i % 5) * 2);
      lines.push(indent + 'const value' + i + ' = ' + JSON.stringify('x'.repeat((i * 13) % 90)) + ';');
    }
    fs.writeFileSync(sample, lines.join('\n') + '\n');
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(sample));
    const editor = await vscode.window.showTextDocument(doc);
    // the real mouse may be resting on this window; what it hovers is not the caret
    const hover = controller.observer.onHover;
    controller.observer.onHover = () => {};
    const report = [];
    let worst = 0;
    try {
      await sleep(800);
      // a mouse crossing the panel teaches it where it sits in the window
      const frame = (await tools.workbench()).frames[0];
      assert.ok(frame, "Milton's frame is not on screen");
      for (let i = 0; i < 6; i++) {
        await tools.mouse(frame.x + 20 + i * 10, frame.y + 20 + i * 6);
        await sleep(50);
      }
      await tools.mouse(20, frame.y + 20);
      const measure = async (label, action) => {
        await action();
        await sleep(600);
        const truth = await tools.workbench();
        const seen = await tools.milton();
        assert.ok(truth.caret, label + ': no caret on screen');
        assert.ok(seen.geo.valid, label + ': the panel did not learn where it is');
        const dx = seen.point.x + truth.frames[0].x - (truth.caret.x + truth.caret.w / 2);
        const dy = seen.point.y + truth.frames[0].y - (truth.caret.y + truth.caret.h / 2);
        worst = Math.max(worst, Math.hypot(dx, dy));
        report.push(label + ' ' + Math.round(dx) + ',' + Math.round(dy));
      };
      const caret = (line, character) => async () => {
        editor.selection = new vscode.Selection(line, character, line, character);
        editor.revealRange(new vscode.Range(line, 0, line, 0));
      };
      const typeAtEnd = (text) => async () => {
        await caret(doc.lineCount - 1, 0)();
        await sleep(300);
        for (const ch of text) {
          await vscode.commands.executeCommand('type', { text: ch });
          await sleep(40);
        }
      };
      await measure('near the top', caret(12, 30));
      await measure('a line indented with tabs', caret(3, 10));
      await measure('far down the file', caret(200, 60));
      await measure('typing at the end', typeAtEnd('abc\nde\n\nxyz'));
      // the bottom panel takes half the height away: the caret is not where a share of the window would put it
      await vscode.commands.executeCommand('workbench.action.terminal.toggleTerminal');
      await sleep(2500);
      await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
      await measure('panel open', caret(150, 40));
      await measure('panel open, typing at the end', typeAtEnd('k\nlm\n\nnop'));
      // Worth knowing when this fails: the sizes Milton assumes, next to the real ones.
      const truth = await tools.workbench();
      const sizes = 'title bar ' + truth.title.h + ', text starts at ' + truth.editor.y + ', margin ' + truth.margin.w + ', line ' + truth.line.h + ', status bar ' + truth.status.h;
      assert.ok(worst <= 30, 'off by up to ' + worst.toFixed(0) + ' px (dx,dy: ' + report.join('; ') + '); real sizes: ' + sizes);
      return 'within ' + worst.toFixed(0) + ' px of the real caret (dx,dy: ' + report.join('; ') + '); ' + sizes;
    } finally {
      controller.observer.onHover = hover;
      tools.close();
      await vscode.commands.executeCommand('workbench.action.closePanel');
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }
  });

  await check('dragging the edge of the sidebar stretches the picture; he is drawn afresh only once it stops', async () => {
    if (!devtools.port) return 'skipped: needs --remote-debugging-port and MILTON_CDP_PORT';
    const tools = await devtools.connect();
    try {
      const { sidebar } = await tools.workbench();
      const x = sidebar.x + sidebar.w + 1; // the sash between the sidebar and the editor
      const y = sidebar.y + 200;
      const drag = async (from, to, steps) => {
        const seen = [];
        await tools.mouse(from, y);
        await sleep(80);
        await tools.mouse(from, y, 'press');
        for (let i = 1; i <= steps; i++) {
          await tools.mouse(from + ((to - from) * i) / steps, y, 'drag');
          await sleep(25);
          seen.push(await tools.milton());
        }
        await tools.mouse(to, y, 'release');
        await sleep(500);
        return seen;
      };
      const before = await tools.milton();
      assert.strictEqual(before.fit, 1, 'he should start out drawn for the size he has');
      const during = await drag(x, x - 100, 20);
      const after = await tools.milton();
      await drag(x - 100, x, 10); // put the sidebar back
      const sizes = new Set(during.map((s) => s.size));
      const drawings = new Set(during.map((s) => s.drawing));
      assert.ok(sizes.size >= 10, 'the panel did not change size: ' + [...sizes].join(' '));
      assert.deepStrictEqual([...drawings], [before.drawing], 'he was drawn afresh in the middle of the drag');
      assert.ok(during.every((s) => s.drawnFor === before.size), 'the drawing on screen is not the one from before the drag');
      assert.strictEqual(after.fit, 1, 'still stretched half a second after the drag ended');
      assert.strictEqual(after.drawnFor, after.size, 'not drawn for the size he ended up with');
      assert.notStrictEqual(after.drawing, before.drawing, 'the new size should have a drawing of its own');
      return sizes.size + ' sizes on the way from ' + before.size + ' to ' + after.size + ', one drawing until the end';
    } finally {
      tools.close();
    }
  });

  await check('dragging the corner of his pane does not make him flick between two sizes', async () => {
    // VS Code gives the page the old height and the new one in turn, at every
    // move of the mouse; see the note above steadySize() in media/milton.js.
    if (!devtools.port) return 'skipped: needs --remote-debugging-port and MILTON_CDP_PORT';
    const tools = await devtools.connect();
    try {
      const drag = async (dx, dy, steps) => {
        const from = await tools.corner();
        assert.ok(from, 'no corner to drag: is there a pane above his?');
        await tools.mouse(from.x, from.y);
        await sleep(150);
        await tools.mouse(from.x, from.y, 'press');
        await tools.recorded();
        for (let i = 1; i <= steps; i++) {
          await tools.mouse(from.x + (dx * i) / steps, from.y + (dy * i) / steps, 'drag');
          await sleep(25);
        }
        const frames = await tools.recorded();
        await tools.mouse(from.x + dx, from.y + dy, 'release');
        await sleep(1300);
        return frames;
      };
      /** How often a number in a list turns round: goes up after going down, or down after going up. */
      const turns = (values) => {
        let count = 0;
        let way = 0;
        for (let i = 1; i < values.length; i++) {
          const step = Math.sign(values[i] - values[i - 1]);
          if (!step) continue;
          if (way && step !== way) count++;
          way = step;
        }
        return count;
      };
      await tools.record();
      const before = await tools.milton();
      const growing = await drag(90, -130, 30);
      const grown = await tools.milton();
      const shrinking = await drag(-90, 130, 30);
      const back = await tools.milton();
      const heightTurns = turns(growing.map((f) => f[1]));
      const widthTurns = turns(growing.map((f) => f[2]));
      const drawings = new Set(growing.concat(shrinking).map((f) => f[3]));
      assert.ok(new Set(growing.map((f) => f[0] + 'x' + f[1])).size >= 20, 'the pane did not change size');
      // one small step out and back at the very start, before the pattern shows, is all he is allowed
      assert.ok(widthTurns <= 1, 'the monitor changed direction ' + widthTurns + ' times while the corner was dragged outwards: ' + growing.map((f) => f[2]).join(' ').slice(0, 300));
      assert.strictEqual(turns(shrinking.map((f) => f[2])), 0, 'the monitor bounced while the corner was dragged inwards');
      assert.ok(drawings.size <= 2, 'he was drawn afresh in the middle of a drag: ' + [...drawings].join(' '));
      assert.ok(grown.fit === 1 && grown.drawnFor === grown.size && grown.size !== before.size, 'not drawn for the size the corner was left at: ' + JSON.stringify([grown.size, grown.drawnFor, grown.fit]));
      assert.ok(back.fit === 1 && back.drawnFor === back.size, 'not drawn afresh after the second drag');
      return 'from ' + before.size + ' to ' + grown.size + ' and back to ' + back.size + '; the height VS Code reported turned round ' + heightTurns + ' times, the monitor ' + widthTurns;
    } finally {
      tools.close();
    }
  });

  await check('running a task draws the eye to the panel', async () => {
    const task = new vscode.Task({ type: 'shell' }, vscode.TaskScope.Global, 'milton-test', 'milton', new vscode.ShellExecution('echo milton'));
    const sent = await recording(async (seen) => {
      await vscode.tasks.executeTask(task);
      await waitFor('the eye to be told', () => seen.find((m) => m.type === 'attend' && m.where === 'panel'), 15000);
    });
    const first = sent.find((m) => m.type === 'attend' && m.where === 'panel');
    assert.strictEqual(first.grab, true, 'a build starting should be hard to ignore');
    return 'attend ' + first.where;
  });

  await check('the case takes the colour asked for, and a block of the Archive shows through a glitch', async () => {
    if (!devtools.port) return 'skipped: needs --remote-debugging-port and MILTON_CDP_PORT';
    const tools = await devtools.connect();
    const config = vscode.workspace.getConfiguration('milton');
    const { fragments } = require('../../src/hidden');
    try {
      // the lit top edge of the case, read off the canvas
      const painted = (rgb) => async () => {
        const now = await tools.look();
        return now && now.pixel.join() === rgb.join() && now;
      };
      const before = await tools.look();
      assert.strictEqual(before.caseColor, 'classic');
      assert.deepStrictEqual(before.pixel, [238, 231, 210], 'the beige of the game');
      // a colour belongs to a rank: a guest who asks for gold keeps the beige and is told why
      await waitFor('him to finish what he was saying', async () => !(await tools.look()).speaking, 40000);
      await config.update('caseColor', 'gold', vscode.ConfigurationTarget.Global);
      await waitFor('his refusal', () => controller.lastSaid && /requires admin status/.test(controller.lastSaid.text), 5000);
      assert.deepStrictEqual((await tools.look()).pixel, [238, 231, 210], 'a guest does not get the gold case');
      // the rest of this check is done as a founder, who has them all
      controller.standing.override = () => 'founder';
      controller.onRank('founder');
      await waitFor('the gold case, now that his rank has it', painted([255, 243, 186]), 5000);
      const colours = [];
      for (const [name, rgb] of [['blue', [118, 150, 202]], ['black', [100, 102, 110]], ['gold', [255, 243, 186]]]) {
        await config.update('caseColor', name, vscode.ConfigurationTarget.Global);
        await waitFor('the case to be painted ' + name, painted(rgb), 5000);
        colours.push(name);
      }
      await config.update('caseColor', undefined, vscode.ConfigurationTarget.Global);
      const back = await waitFor('the case to be beige again', painted([238, 231, 210]), 5000);

      // the sentences came with the settings, the one that is not ours among them
      assert.deepStrictEqual(back.fragments, fragments('en', true).map((f) => f.text));
      await waitFor('him to finish what he was saying', async () => !(await tools.look()).speaking, 40000);
      const sealed = back.fragments.length - 1;
      const decoded = [];
      for (const which of [3, sealed]) {
        const asked = await tools.look(which);
        assert.strictEqual(asked.shown, true, 'nothing was let through on a screen of ' + asked.screen);
        const up = await waitFor('the block to be on the glass', async () => {
          const now = await tools.look();
          return now.leaking && now;
        }, 3000);
        // what a reader gets by decoding the bytes and keeping the rest
        const parts = [];
        let bytes = [];
        const flush = () => {
          if (bytes.length) parts.push(Buffer.from(bytes).toString('utf8'));
          bytes = [];
        };
        for (const [s, hex] of [].concat(...up.lines)) {
          if (hex) bytes.push(parseInt(s, 16));
          else {
            flush();
            parts.push(s);
          }
        }
        flush();
        assert.strictEqual(parts.join(' '), back.fragments[which]);
        const allBytes = [].concat(...up.lines).every(([, hex]) => hex);
        assert.strictEqual(allBytes, which === sealed, 'the one from Serious Sam is all bytes, an ordinary one is not');
        decoded.push(up.lines.map((line) => line.map(([s]) => s).join(' ')).join(' / '));
        await waitFor('his eye to be back', async () => !(await tools.look()).leaking, 6000);
        await sleep(600);
      }
      return 'cases ' + colours.join(', ') + '; on a screen of ' + back.screen + ': ' + decoded.join('  |  ');
    } finally {
      await config.update('caseColor', undefined, vscode.ConfigurationTarget.Global);
      controller.standing.override = () => undefined;
      controller.onRank(controller.standing.rank);
      tools.close();
    }
  });

  await check('a question of the certification is asked on his screen and answered there with a click', async () => {
    if (!devtools.port) return 'skipped: needs --remote-debugging-port and MILTON_CDP_PORT';
    const tools = await devtools.connect();
    const sounds = controller.sounds;
    const standing = controller.standing;
    const cert = controller.certification;
    try {
      await waitFor('him to finish what he was saying', async () => !(await tools.look()).speaking, 40000);
      await quiet();
      const before = Object.assign({}, sounds.counts);
      standing.state.since = '2026-01-01'; // its time has come
      assert.strictEqual(cert.start(), true);
      const first = cert.pending;
      const up = await waitFor('the answers to go up', async () => {
        const now = await tools.menu();
        return now && now.open && now;
      }, 40000);
      assert.strictEqual(up.id, first);
      await waitFor('the two notes he waits with', () => sounds.counts.prompt > before.prompt, 3000);
      const frame = (await tools.workbench()).frames[0];
      await tools.mouse(frame.x + up.x, frame.y + up.y);
      await sleep(150);
      await tools.mouse(frame.x + up.x, frame.y + up.y, 'press');
      await tools.mouse(frame.x + up.x, frame.y + up.y, 'release');
      await waitFor('the answer to be typed in and the next question asked', () => cert.pending && cert.pending !== first, 8000);
      assert.strictEqual(sounds.counts.select, before.select + 1, 'the click of the answer');
      assert.strictEqual(sounds.counts.reply, before.reply + 1, 'the keys of the answer being typed in');
      const answers = up.lines.filter((line) => /^\d /.test(line)).join(' / ');
      return 'asked ' + first + ' with ' + answers + '; a click on the first, typed in with ' + sounds.lasts.reply.letters + ' keys; then ' + cert.pending;
    } finally {
      cert.cancel();
      standing.reset();
      standing.visit();
      tools.close();
      await quiet();
    }
  });

  await check('a click is sometimes answered with a line from the game', async () => {
    freeBrain(); // random() = 0 picks a quotation
    const line = controller.brain.trigger('poke');
    assert.ok(line && line.quote, 'expected a quotation, got: ' + (line && line.text));
    return line.text;
  });

  await check('with the window in the background he rests: silent, his eye shut, the pointer unread; back in front, so is he', async () => {
    // (the tests' own window may never have had the focus; the controller is told where it is)
    const { GRACE } = require('../../src/controller');
    const sounds = controller.sounds;
    const tools = devtools.port ? await devtools.connect() : null;
    const tracked = ['win32', 'darwin', 'linux'].includes(process.platform);
    const grace = Object.assign({}, GRACE);
    Object.assign(GRACE, { rest: 600, pointer: 1500 });
    const real = vscode.window.state;
    try {
      if (tools) await waitFor('him to finish what he was saying', async () => !(await tools.rest()).speaking, 40000);
      await quiet();
      if (tracked) await waitFor('the helper to be running', () => controller.pointer.running, 8000);
      const awake = tools ? await tools.rest(1000) : null;
      const before = JSON.stringify(sounds.counts);

      controller.focusOverride = false;
      controller.onWindowState(real);
      assert.strictEqual(controller.away, true);
      assert.strictEqual(controller.watching(), false);
      assert.strictEqual(await controller.playSound('move'), null, 'a sound from a window nobody is at');
      freeBrain();
      controller.lastSaid = null;
      controller.brain.trigger('taskFailed', { code: 1 });
      assert.strictEqual(controller.lastSaid, null, 'a remark to a window nobody is at');
      await waitFor('his eye to be told to shut', () => controller.resting, 3000);
      if (tools) await waitFor('his eye to shut', async () => (await tools.rest()).dozing, 6000);
      await waitFor('the helper to be let go', () => !controller.pointer.running, 8000);
      const samples = controller.stats.pointerSamples;
      const asleep = tools ? await tools.rest(2000) : null;
      assert.strictEqual(controller.stats.pointerSamples, samples, 'the pointer was read while he rested');
      assert.strictEqual(JSON.stringify(sounds.counts), before, 'something was heard while he rested');
      // awake his clock moves at every frame; asleep, four times a second
      if (tools) assert.ok(awake.steps >= 20 && asleep.steps >= 4 && asleep.steps <= 12, 'steps of his clock: ' + awake.steps + ' in a second awake, ' + asleep.steps + ' in two asleep');

      controller.focusOverride = true;
      controller.onWindowState(real);
      assert.strictEqual(controller.away, false);
      if (tools) await waitFor('his eye to open', async () => ((r) => !r.asleep && !r.resting && r.open > 0.8)(await tools.rest()), 4000);
      if (tracked) await waitFor('the helper to come back', () => controller.pointer.running, 8000);
      const back = tools ? await tools.rest(1000) : null;
      if (tools) assert.ok(back.steps >= 20, 'back in front his clock moved ' + back.steps + ' times in a second');
      return (tools ? 'his clock: ' + awake.steps + ' steps a second awake, ' + asleep.steps / 2 + ' resting, ' + back.steps + ' back in front; ' : '') + 'VS Code says of this window: focused ' + real.focused + ', active ' + real.active;
    } finally {
      Object.assign(GRACE, grace);
      controller.focusOverride = true;
      controller.onWindowState(real);
      if (tools) tools.close();
      await quiet();
    }
  });

  await check('switching off silences him and stops the helper; switching on boots him again', async () => {
    const booted = controller.stats.booted;
    await vscode.commands.executeCommand('milton.powerOff');
    assert.strictEqual(controller.poweredOff, true);
    await waitFor('the helper to stop', () => !controller.pointer.running, 5000);
    freeBrain();
    controller.lastSaid = null;
    controller.brain.trigger('taskFailed', { code: 1 });
    assert.strictEqual(controller.lastSaid, null, 'he spoke while switched off');
    await sleep(700); // let the picture collapse
    await vscode.commands.executeCommand('milton.powerOn');
    assert.strictEqual(controller.poweredOff, false);
    await waitFor('him to boot again', () => controller.stats.booted > booted, 20000);
    if (['win32', 'darwin', 'linux'].includes(process.platform)) {
      await waitFor('the helper to come back', () => controller.pointer.running, 8000);
    }
  });

  await check('hidden, his screen is heard going off; shown again, coming on', async () => {
    const sounds = controller.sounds;
    await quiet();
    const off = sounds.counts.powerOff;
    await vscode.commands.executeCommand('workbench.action.closeSidebar');
    await waitFor('him to be out of sight', () => !controller.anyVisible(), 5000);
    await waitFor('the switch-off sound', () => sounds.counts.powerOff === off + 1, 3000);
    await quiet();
    assert.strictEqual(sounds.counts.powerOff, off + 1, 'the switch-off sound, once');
    // the worst case for what follows: nothing has sounded for a while, and the program that plays the sounds has gone
    sounds.rest();
    const before = { ready: controller.stats.ready, booted: controller.stats.booted, on: sounds.counts.powerOn };
    const play = controller.playSound;
    let asked = 0;
    let playing = 0;
    controller.playSound = function (name) {
      const done = play.call(this, name);
      if (name === 'powerOn') {
        asked = Date.now();
        done.then(() => (playing = Date.now()));
      }
      return done;
    };
    try {
      await vscode.commands.executeCommand('milton.terminal.focus');
      await waitFor('his page to be loaded afresh', () => controller.stats.ready > before.ready, 10000);
      await waitFor('the switch-on sound to be playing', () => playing > 0, 5000);
      assert.strictEqual(sounds.counts.powerOn, before.on + 1, 'the switch-on sound, once');
      await waitFor('him to be back', () => controller.stats.booted > before.booted, 10000);
    } finally {
      controller.playSound = play;
    }
    await quiet();
    return 'switched off with the sidebar; shown again, the sound was playing ' + (playing - asked) + ' ms after his screen was told to come on';
  });

  await check('the editor-area panel opens and boots', async () => {
    const before = controller.stats.ready;
    await vscode.commands.executeCommand('milton.openPanel');
    await waitFor('the panel webview to report ready', () => controller.stats.ready > before);
    assert.ok(controller.surfaces.size >= 2, 'expected two surfaces');
  });

  await check('muting silences unprompted remarks but not the command', async () => {
    const config = vscode.workspace.getConfiguration('milton');
    await config.update('chattiness', 'mute', vscode.ConfigurationTarget.Global);
    await waitFor('the setting to apply', () => controller.brain.chattiness === 'mute', 3000);
    freeBrain();
    assert.strictEqual(controller.brain.trigger('poke'), null);
    assert.strictEqual(controller.brain.trigger('musing'), null);
    assert.ok(controller.brain.trigger('speak'), 'the explicit command should still speak');
    await config.update('chattiness', undefined, vscode.ConfigurationTarget.Global);
  });

  await check('Spanish lines are used when asked for', async () => {
    const config = vscode.workspace.getConfiguration('milton');
    await config.update('language', 'es', vscode.ConfigurationTarget.Global);
    await waitFor('the setting to apply', () => controller.brain.language === 'es', 3000);
    freeBrain();
    const line = controller.brain.trigger('taskFailed', { code: 2 });
    await config.update('language', undefined, vscode.ConfigurationTarget.Global);
    assert.ok(line && /Código de salida 2|Falló/.test(line.text), 'unexpected line: ' + (line && line.text));
    return line.text;
  });

  diagnostics.dispose();
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // the editor may still hold the file; it is in the temp folder anyway
  }
  return finish(results);
}

function finish(results) {
  const failed = results.filter((r) => !r.ok);
  const lines = results.map((r) => (r.ok ? '  ok   ' : '  FAIL ') + r.name + (r.note ? '  [' + r.note + ']' : '') + (r.ok ? '' : '\n       ' + r.error));
  const summary = `Milton integration: ${results.length - failed.length}/${results.length} passed`;
  console.log([summary].concat(lines).join('\n'));
  if (process.env.MILTON_TEST_OUT) {
    fs.writeFileSync(process.env.MILTON_TEST_OUT, JSON.stringify({ summary, results }, null, 2));
  }
  if (failed.length) throw new Error(summary);
}

module.exports = { run };

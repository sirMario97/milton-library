'use strict';

/*
 * Fast checks of the extension's logic with a stand-in for the `vscode`
 * module, so they run anywhere Node does. The project has no dependencies
 * and no build step; if Node is not installed, VS Code's own runtime works:
 *
 *   ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/unit/run.js
 *
 * What only a real VS Code can show (the webview loading, the view appearing
 * in the sidebar) is covered by test/integration.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');

// `--as=darwin` (or linux, win32) makes process.platform report another system, which is what
// the code under test goes by. It catches an expectation that only holds on the system a test
// was written on, before a run on the real thing does. The machine stays what it is: paths and
// programs are still this system's.
const pretend = process.argv.find((arg) => arg.startsWith('--as='));
if (pretend) Object.defineProperty(process, 'platform', { value: pretend.slice(5) });

const { vscode, makeWebviewHost, makeContext } = require('./fake-vscode');
// Whole-screen tracking and sounds are on by default, and both start real
// processes. Only the tests about them want that, and they stub the process.
vscode.__settings.globalMouseTracking = false;
vscode.__settings.sound = false;

/* ------------------------------------------------------------------ tests */

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

require(path.join(root, 'media', 'font.js'));
const Font = globalThis.MiltonFont;
const { LINES, format } = require(path.join(root, 'src', 'lines.js'));
const { Brain, EVENTS, CHATTINESS } = require(path.join(root, 'src', 'brain.js'));
const { MiltonController, GRACE } = require(path.join(root, 'src', 'controller.js'));
const { PointerTracker, helperCommand, windowsScript, macScript, linuxScript } = require(path.join(root, 'src', 'pointer.js'));
const { QUOTES } = require(path.join(root, 'src', 'quotes.js'));
const { HIDDEN, SEALED, GIFT, fragments } = require(path.join(root, 'src', 'hidden.js'));
const { Standing, RANKS, CASE_RANK, PACE, FOUNDER_KEYS, KEY: STANDING_KEY, fingerprint } = require(path.join(root, 'src', 'standing.js'));
const { Certification, QUESTIONS, TEXT, ASKED } = require(path.join(root, 'src', 'certification.js'));
const { SoundPlayer, scaleWav, wavInfo, wavSamples, renderTyping, playCommands, helperScript, BUILT_IN, SETS, MIX, CHANNEL } = require(path.join(root, 'src', 'sound.js'));

function memory() {
  const store = new Map();
  return { get: (k, d) => (store.has(k) ? store.get(k) : d), update: (k, v) => store.set(k, v), store };
}

test('font: wraps words and splits ones that cannot fit', () => {
  assert.deepStrictEqual(Font.wrap('An error. How very human of you.', 21), ['An error. How very', 'human of you.']);
  assert.deepStrictEqual(Font.wrap('abcdefghijkl', 5), ['abcde', 'fghij', 'kl']);
  assert.deepStrictEqual(Font.wrap('a\nb', 5), ['a', 'b']);
  for (const line of Font.wrap('¿Otra vez tú? Qué sorpresa tan pequeña.', 15)) assert.ok(Font.length(line) <= 15);
});

test('font: every glyph is 9 rows of 5 cells', () => {
  for (const ch of Font.characters()) {
    const glyph = Font.glyphFor(ch);
    assert.strictEqual(glyph.length, Font.GLYPH_H, ch);
    for (const row of glyph) assert.ok(row >= 0 && row < 32, ch);
  }
});

test('lines: both languages cover every event, and the font can draw all of it', () => {
  const pools = Object.keys(EVENTS).filter((e) => e !== 'speak' && e !== 'language');
  for (const lang of Object.keys(LINES)) {
    const table = LINES[lang];
    for (const event of pools.concat('boot')) {
      assert.ok(Array.isArray(table[event]) && table[event].length, `${lang}.${event} has no lines`);
    }
    assert.deepStrictEqual(Object.keys(table.language).sort(), Object.keys(LINES.en.language).sort(), `${lang}: language remarks differ`);
    const all = [].concat(...pools.concat('boot').map((e) => table[e]), Object.values(table.language));
    for (const line of all) {
      const text = format(line, { n: 12, code: 1, min: 15, h: 2, sessions: 3, todos: 4, pokes: 5, rank: 'candidate', login: 'guest' });
      assert.ok(!/[{}]/.test(text), `${lang}: unfilled placeholder in "${line}"`);
      for (const ch of text) assert.ok(Font.has(ch), `${lang}: no glyph for "${ch}" in "${line}"`);
      assert.ok(Font.length(text) <= 110, `${lang}: too long (${Font.length(text)}): "${line}"`);
    }
  }
});

test('lines: plurals follow the number', () => {
  assert.strictEqual(format('{n} error{s}', { n: 1 }), '1 error');
  assert.strictEqual(format('{n} error{s}', { n: 3 }), '3 errors');
  assert.strictEqual(format('{n} error{es} incluido{s}', { n: 1 }), '1 error incluido');
  assert.strictEqual(format('{n} error{es} incluido{s}', { n: 2 }), '2 errores incluidos');
});

test('brain: respects cooldowns and the gap between unprompted remarks', () => {
  let now = 1000000;
  const said = [];
  const brain = new Brain({ memory: memory(), say: (line) => said.push(line), now: () => now, random: () => 0 });
  assert.ok(brain.trigger('saveWithErrors', { n: 2 }));
  assert.strictEqual(brain.trigger('saveWithErrors', { n: 2 }), null, 'same event inside its cooldown');
  assert.strictEqual(brain.trigger('todo'), null, 'another unprompted remark inside the gap');
  assert.ok(brain.trigger('poke'), 'a direct reply ignores the gap');
  const gap = CHATTINESS.normal.gap * 1000;
  now += gap - 1000;
  assert.strictEqual(brain.trigger('todo'), null, 'still inside the gap');
  now += 2000;
  assert.ok(brain.trigger('todo'), 'gap elapsed');
  now += EVENTS.saveWithErrors.cooldown * 1000;
  assert.ok(brain.trigger('saveWithErrors', { n: 1 }), 'cooldown elapsed');
  assert.strictEqual(said.length, 4);
  assert.ok(/\b1 error\b/.test(said[3].text) || !/error/.test(said[3].text), said[3].text);
});

test('brain: unprompted remarks are minutes apart, and a nagging subject comes back no sooner than five', () => {
  assert.ok(CHATTINESS.normal.gap >= 180, 'normal: ' + CHATTINESS.normal.gap);
  assert.ok(CHATTINESS.quiet.gap > CHATTINESS.normal.gap && CHATTINESS.normal.gap > CHATTINESS.chatty.gap);
  for (const event of ['saveWithErrors', 'errorsFixed', 'taskFailed']) {
    assert.ok(EVENTS[event].cooldown >= 300, event + ': ' + EVENTS[event].cooldown);
  }
  // an hour of saving a broken file every ten seconds, always willing to speak
  let now = 5e6;
  const said = [];
  const brain = new Brain({ memory: memory(), say: (line) => said.push(now), now: () => now, random: () => 0 });
  for (let t = 0; t < 3600; t += 10) {
    now += 10000;
    brain.trigger('saveWithErrors', { n: 1 });
    brain.trigger('todo');
  }
  assert.ok(said.length <= 3600 / CHATTINESS.normal.gap + 1, said.length + ' remarks in an hour');
  for (let i = 1; i < said.length; i++) assert.ok(said[i] - said[i - 1] >= CHATTINESS.normal.gap * 1000);
  // a click is still answered every time
  assert.ok(brain.trigger('poke'));
  now += 2000;
  assert.ok(brain.trigger('poke'));
});

test('brain: chance decides, mute silences everything but the explicit command', () => {
  const brain = new Brain({ memory: memory(), say: () => {}, now: () => 5e6, random: () => 0.99 });
  assert.strictEqual(brain.trigger('saveWithErrors', { n: 1 }), null, 'unlucky roll');
  assert.ok(brain.trigger('lateNight'), 'certain events always fire');
  brain.configure({ chattiness: 'mute' });
  brain.random = () => 0;
  assert.strictEqual(brain.trigger('poke'), null);
  assert.strictEqual(brain.trigger('musing'), null);
  assert.ok(brain.trigger('speak'));
});

test('brain: does not repeat a line until the pool is used up', () => {
  let now = 0;
  const brain = new Brain({ memory: memory(), say: () => {}, now: () => (now += 10000) });
  brain.configure({ gameQuotes: false });
  const seen = new Set();
  const size = LINES.en.poke.length;
  for (let i = 0; i < size; i++) seen.add(brain.trigger('poke').text);
  assert.strictEqual(seen.size, size);
});

test('quotes: a click is sometimes answered with a line from the game, unless turned off', () => {
  assert.strictEqual(QUOTES.es.length, QUOTES.en.length, 'every quotation has a translation');
  for (const lang of Object.keys(QUOTES)) {
    for (const line of QUOTES[lang]) {
      for (const ch of line) assert.ok(Font.has(ch), `${lang}: no glyph for "${ch}" in "${line}"`);
      assert.ok(Font.length(line) <= 110, `${lang}: too long: "${line}"`);
      assert.ok(!LINES[lang].poke.includes(line), 'quotations and original lines are kept apart: ' + line);
    }
  }
  let now = 0;
  let roll = 0;
  const brain = new Brain({ memory: memory(), say: () => {}, now: () => (now += 10000), random: () => roll });
  const quoted = brain.trigger('poke');
  assert.ok(quoted.quote && QUOTES.en.includes(quoted.text), quoted.text);
  roll = 0.99;
  const original = brain.trigger('poke');
  assert.ok(!original.quote && !QUOTES.en.includes(original.text), original.text);
  // the eye is his own; poking it never quotes
  roll = 0;
  assert.ok(!brain.trigger('pokeEye').quote);
  brain.configure({ language: 'es' });
  assert.ok(QUOTES.es.includes(brain.trigger('poke').text));
  brain.configure({ gameQuotes: false });
  for (let i = 0; i < 12; i++) assert.ok(!brain.trigger('poke').quote);
});

test('hidden: what the Archive lets slip is short, drawable, ours, and the same in both languages', () => {
  assert.strictEqual(HIDDEN.es.length, HIDDEN.en.length, 'every sentence has a translation');
  for (const lang of Object.keys(HIDDEN)) {
    assert.strictEqual(new Set(HIDDEN[lang]).size, HIDDEN[lang].length, lang + ': a sentence is there twice');
    for (const line of HIDDEN[lang]) {
      for (const ch of line) assert.ok(Font.has(ch), `${lang}: no glyph for "${ch}" in "${line}"`);
      // a sidebar screen is 14 characters by 6 rows, and a byte takes three of them
      assert.ok(Font.length(line) <= 44, `${lang}: too long (${Font.length(line)}): "${line}"`);
      assert.ok(line === line.trim() && !/\s\s/.test(line) && line.split(' ').length >= 3, `${lang}: "${line}"`);
      assert.ok(!QUOTES[lang].includes(line) && !SEALED.includes(line), 'quotations are kept apart: ' + line);
    }
  }
  // two are shown as bytes only: a present, and one that is not ours and goes when the game's lines go
  for (const line of SEALED.concat(GIFT)) assert.ok(/^[\x20-\x7e]+$/.test(line) && line.length <= 30, line);
  const all = fragments('es', true);
  assert.deepStrictEqual(all.map((f) => f.text), HIDDEN.es.concat(GIFT, SEALED));
  assert.deepStrictEqual(all.filter((f) => f.sealed).map((f) => f.text), GIFT.concat(SEALED));
  assert.deepStrictEqual(fragments('es', false).map((f) => f.text), HIDDEN.es.concat(GIFT));
  // the present is a founder's key that really is one
  const given = /MLA(-[A-Z0-9]{4}){3}/.exec(GIFT[0]);
  assert.ok(given && FOUNDER_KEYS.includes(fingerprint(given[0])), 'the key given away must be among the founder keys');
  const lucky = new Standing(memory());
  assert.ok(lucky.redeem(given[0]) && lucky.rank === 'founder');
  assert.strictEqual(fragments('tlh', false)[0].text, HIDDEN.en[0], 'an unknown language gets the English ones');
});

test('controller: the colour of the case and the hidden sentences reach the screen, in his language', async () => {
  const config = vscode.workspace.getConfiguration('milton');
  const controller = new MiltonController(makeContext());
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  const first = view.posted[0].config;
  assert.strictEqual(first.caseColor, 'classic', 'the beige of the game unless asked otherwise');
  assert.deepStrictEqual(first.fragments.map((f) => f.text), HIDDEN.en.concat(GIFT, SEALED));

  const latest = () => view.posted.filter((m) => m.type === 'config').pop().config;
  // a colour belongs to a rank: a guest who asks for gold keeps the beige, and is told why, once
  view.posted.length = 0;
  await config.update('caseColor', 'gold');
  assert.strictEqual(latest().caseColor, 'classic');
  const refusal = view.posted.filter((m) => m.type === 'say');
  assert.deepStrictEqual(refusal.map((m) => m.text), ['That case requires admin status. Yours is guest.']);
  await config.update('chattiness', 'normal');
  assert.strictEqual(view.posted.filter((m) => m.type === 'say').length, 1, 'not said again for the same attempt');
  // (while developing, a rank can be tried out from the settings)
  await config.update('testRank', 'admin');
  assert.strictEqual(latest().caseColor, 'gold');
  await config.update('language', 'es');
  assert.deepStrictEqual(latest().fragments.map((f) => f.text), HIDDEN.es.concat(GIFT, SEALED));
  await config.update('gameQuotes', false);
  assert.deepStrictEqual(latest().fragments.map((f) => f.text), HIDDEN.es.concat(GIFT), 'no line of Croteam is left');

  await config.update('caseColor', undefined);
  await config.update('language', undefined);
  await config.update('gameQuotes', undefined);
  await config.update('testRank', undefined);
  controller.dispose();
});

test('standing: guest, candidate, admin, days on the calendar apart; each rank has its case; a key makes a founder', () => {
  const mem = memory();
  let now = new Date(2026, 10, 25, 10).getTime();
  const day = 24 * 3600 * 1000;
  const st = new Standing(mem, { now: () => now });
  const days = (n) => {
    for (let i = 0; i < n; i++) {
      now += day;
      st.visit();
    }
  };
  const cases = () => Object.keys(CASE_RANK).filter((c) => st.allows(c));
  assert.deepStrictEqual(Object.keys(CASE_RANK), ['classic', 'blue', 'gold', 'black']);
  assert.deepStrictEqual(Object.values(CASE_RANK), RANKS, 'one case for each rank, in order');

  assert.deepStrictEqual([st.rank, st.next, st.open, st.daysLeft], ['guest', 'first', false, PACE.guest]);
  assert.ok(st.visit() && !st.visit(), 'however often he is started, a day is a day');
  for (let i = 0; i < 20; i++) st.visit();
  assert.strictEqual(st.daysLeft, PACE.guest, 'opening and closing VS Code does not bring it nearer');
  days(PACE.guest - 1);
  assert.deepStrictEqual([st.open, st.daysLeft], [false, 1]);
  days(1);
  assert.ok(st.open, 'the first part opens ' + PACE.guest + ' days after the first');
  // days he was not used count too: they are days on the calendar
  const away = new Standing(memory(), { now: () => now });
  away.visit();
  now += 30 * day;
  assert.deepStrictEqual([away.open, away.elapsed], [true, 30]);
  now -= 30 * day;
  assert.deepStrictEqual(cases(), ['classic']);
  assert.strictEqual(st.caseFor('gold'), 'classic');

  assert.strictEqual(st.promote({ tests: 1 }), 'candidate');
  assert.deepStrictEqual([st.rank, st.next, st.open, st.daysLeft], ['candidate', 'second', false, PACE.candidate]);
  assert.deepStrictEqual(cases(), ['classic', 'blue']);
  assert.deepStrictEqual(st.answers, { tests: 1 });
  assert.strictEqual(new Standing(mem).rank, 'candidate', 'it is remembered');
  days(PACE.candidate);
  assert.ok(st.open);
  assert.strictEqual(st.promote(), 'admin');
  assert.deepStrictEqual([st.next, st.open, st.daysLeft], [null, false, 0]);
  assert.deepStrictEqual(cases(), ['classic', 'blue', 'gold']);
  assert.strictEqual(st.promote(), 'admin', 'there is nothing above it to be certified for');

  // turned down today: asked again tomorrow
  st.decline();
  assert.ok(st.declinedToday);
  now += day;
  assert.ok(!st.declinedToday);

  // a founder is made with a key; the source holds only the fingerprints of the keys
  for (const print of FOUNDER_KEYS) assert.ok(/^[0-9a-f]{64}$/.test(print));
  assert.strictEqual(st.redeem('MLA-0000-0000-0000'), false);
  FOUNDER_KEYS.push(fingerprint('MLA-TEST-TEST-TEST'));
  try {
    assert.strictEqual(st.redeem(' mla-test-test-test '), true, 'typed carelessly, it is still the key');
  } finally {
    FOUNDER_KEYS.pop();
  }
  assert.deepStrictEqual([st.rank, st.earned], ['founder', 'admin']);
  assert.deepStrictEqual(cases(), ['classic', 'blue', 'gold', 'black']);
  assert.strictEqual(new Standing(mem).rank, 'founder');

  // a rank can be pretended, for trying things out; nothing is stored
  const pretend = new Standing(memory(), { override: () => 'admin' });
  assert.deepStrictEqual([pretend.rank, pretend.earned, pretend.allows('gold'), pretend.allows('black')], ['admin', 'guest', true, false]);
  assert.strictEqual(new Standing(memory(), { override: () => 'emperor' }).rank, 'guest');
  // ... and so can the days be skipped
  const impatient = new Standing(memory(), { noWait: () => true });
  assert.deepStrictEqual([impatient.open, impatient.daysLeft, new Standing(memory()).open], [true, 0, false]);
  // a count kept by an earlier version, in days of use, starts again from the day it is read
  const earlier = memory();
  earlier.update(STANDING_KEY, { rank: 'candidate', days: 4, lastDay: '2026-11-25' });
  const moved = new Standing(earlier, { now: () => now });
  moved.visit();
  assert.deepStrictEqual([moved.rank, moved.daysLeft, 'days' in moved.state], ['candidate', PACE.candidate, false]);

  st.reset();
  assert.deepStrictEqual([st.rank, st.next, new Standing(mem).rank], ['guest', 'first', 'guest']);
});

test('certification: its questions fit his screen, in both languages', () => {
  assert.ok(QUESTIONS.length >= ASKED);
  assert.strictEqual(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
  for (const q of QUESTIONS) {
    for (const part of ['first', 'second']) {
      assert.deepStrictEqual(Object.keys(q[part]).sort(), ['en', 'es'], q.id);
      assert.strictEqual(q[part].es.options.length, q[part].en.options.length, q.id + ': the same answers in both languages');
      assert.strictEqual(q.second.en.options.length, q.first.en.options.length, q.id + ': the same answers both times');
      for (const lang of ['en', 'es']) {
        const { ask, options } = q[part][lang];
        assert.ok(options.length >= 2 && options.length <= 3, q.id);
        for (const ch of ask + options.join('')) assert.ok(Font.has(ch), `${lang}: no glyph for "${ch}" in ${q.id}`);
        assert.ok(Font.length(ask) <= 70, `${lang}: too long: "${ask}"`);
        // the screen of a sidebar holds 14 characters, two of them the number in front
        for (const option of options) assert.ok(Font.length(option) <= 12, `${lang}: too long an answer: "${option}"`);
      }
    }
  }
  assert.deepStrictEqual(Object.keys(TEXT.es).sort(), Object.keys(TEXT.en).sort(), 'everything he says around them is in both languages');
  for (const lang of Object.keys(TEXT)) {
    assert.deepStrictEqual(Object.keys(TEXT[lang].ranks), RANKS);
    for (const value of Object.values(TEXT[lang])) {
      for (const text of typeof value === 'string' ? [value] : Object.values(value)) {
        for (const ch of text.replace(/\{\w+\}/g, '')) assert.ok(Font.has(ch), `${lang}: no glyph for "${ch}" in "${text}"`);
      }
    }
  }
});

test('certification: asked twice, days apart; refused the first time, granted the second whatever the answers', () => {
  const mem = memory();
  let now = new Date(2026, 10, 25, 10).getTime();
  const day = 24 * 3600 * 1000;
  const st = new Standing(mem, { now: () => now });
  const days = (n) => {
    for (let i = 0; i < n; i++) {
      now += day;
      st.visit();
    }
  };
  const asked = [];
  const said = [];
  const ranks = [];
  let closed = 0;
  let lang = 'en';
  // random() = 0: the first five questions, the first remark of each kind
  const cert = new Certification({ standing: st, language: () => lang, ask: (step) => asked.push(step), say: (line) => said.push(line), close: () => closed++, onRank: (r) => ranks.push(r), random: () => 0, waitMs: 0 });
  const last = (list) => list[list.length - 1];

  // too soon: he neither offers nor lets himself be asked
  st.visit();
  assert.strictEqual(cert.offer(), false);
  assert.strictEqual(cert.start(), false);
  assert.ok(/opens in 3 days\./.test(last(said).text), last(said).text);
  days(2);
  assert.strictEqual(cert.start(), false);
  assert.ok(/opens in 1 day\./.test(last(said).text), last(said).text);

  // its time has come: he offers, and takes "later" for an answer until tomorrow
  days(1);
  assert.strictEqual(cert.offer(), true);
  assert.deepStrictEqual([last(asked).id, last(asked).options], ['offer', ['Yes', 'Later']]);
  assert.ok(cert.active, 'waiting for an answer');
  assert.strictEqual(cert.offer(), false, 'one question at a time');
  assert.strictEqual(cert.answer('first:tests', 0), false, 'an answer to something else is ignored');
  assert.strictEqual(cert.answer('offer', 1), true);
  assert.ok(!cert.active && st.declinedToday && /The form will keep/.test(last(said).text));
  assert.strictEqual(cert.offer(), false);
  days(1);
  assert.strictEqual(cert.offer(), true);
  cert.answer('offer', 0);

  // part one: five questions, each after his remark on the last answer
  const first = [];
  for (let i = 0; i < ASKED; i++) {
    const step = last(asked);
    first.push(step.id);
    assert.ok(/^first:/.test(step.id) && step.text.endsWith(step.question) && step.question.endsWith('?'), step.text);
    assert.ok(i > 0 || /^Certification, part one\./.test(step.text));
    cert.answer(step.id, i === 0 ? 2 : 0); // "It depends" to the first, "Yes" to the rest
    if (i === 0) assert.ok(/^'It depends' is not an answer/.test(last(asked).text));
  }
  assert.deepStrictEqual(first, ['first:tests', 'first:comments', 'first:person', 'first:works', 'first:rules']);
  assert.ok(/denied\. You are now a candidate/.test(last(said).text), last(said).text);
  assert.deepStrictEqual([st.rank, ranks, cert.active], ['candidate', ['candidate'], false]);
  assert.deepStrictEqual(st.answers, { tests: 2, comments: 0, person: 0, works: 0, rules: 0 });

  // part two waits for its days, then asks about the same five things from the other side
  assert.strictEqual(cert.start(), false);
  assert.ok(/Part two opens in 5 days\./.test(last(said).text));
  days(PACE.candidate);
  assert.strictEqual(cert.start(), true);
  assert.ok(/^Certification, part two\./.test(last(asked).text));
  const remarks = [];
  for (let i = 0; i < ASKED; i++) {
    const step = last(asked);
    assert.strictEqual(step.id, first[i].replace('first', 'second'));
    cert.answer(step.id, 0); // "Yes" to everything
    remarks.push((i < ASKED - 1 ? last(asked) : last(said)).text.split('. ')[0]);
  }
  // "Yes" both times is the same opinion, except where the question was turned round (comments, rules) and where it was "It depends" before (tests)
  assert.deepStrictEqual(remarks, ['Last time you said the opposite', 'Last time you said the opposite', 'The same as last time', 'The same as last time', 'Last time you said the opposite']);
  assert.ok(/3 contradictions in 5 answers\. Only a person manages that\. Administrator status granted\./.test(last(said).text), last(said).text);
  assert.deepStrictEqual([st.rank, ranks], ['admin', ['candidate', 'admin']]);
  assert.strictEqual(cert.start(), false);
  assert.ok(/already an administrator/.test(last(said).text));

  // nobody answers: the lines come down, and he says so; switched off, he says nothing
  st.reset();
  lang = 'es';
  days(PACE.guest);
  assert.strictEqual(cert.start(), true);
  assert.ok(/^Certificación, primera parte\./.test(last(asked).text) && last(asked).options[0] === 'Sí');
  closed = 0;
  cert.expire();
  assert.deepStrictEqual([closed, cert.active, last(said).text.slice(0, 14)], [1, false, 'Sin respuesta.']);
  cert.start();
  const before = said.length;
  cert.cancel();
  assert.deepStrictEqual([closed, cert.active, said.length], [2, false, before]);
  assert.strictEqual(st.rank, 'guest', 'an application left half-way changes nothing');
  assert.strictEqual(cert.rankName(), 'invitado');
});

test('controller: the certification is asked and answered on his screen, with its sounds, and the rank it gives opens a case', async () => {
  const config = vscode.workspace.getConfiguration('milton');
  await config.update('sound', true);
  const context = makeContext();
  const today = new Date();
  const lastDay = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  await context.globalState.update(STANDING_KEY, { rank: 'guest', since: '2026-01-01', lastDay });
  const controller = new MiltonController(context);
  controller.brain.random = () => 0;
  controller.certification.random = () => 0;
  assert.deepStrictEqual(context.globalState.synced, [STANDING_KEY], 'his rank, and only that, may follow the user to another machine');
  const heard = [];
  controller.sounds.play = (name) => {
    heard.push(name);
    return Promise.resolve(0);
  };
  controller.sounds.type = (at, opts) => {
    heard.push((opts.sound || 'key') + at.length);
    return Promise.resolve(0);
  };
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  view.fromPage({ type: 'booted' });
  const menus = () => view.posted.filter((m) => m.type === 'menu' && !m.close);
  const latest = () => view.posted.filter((m) => m.type === 'config').pop().config;

  // (nine seconds after he has started, left to himself, he would offer it; here it is asked for)
  heard.length = 0;
  view.posted.length = 0;
  assert.strictEqual(controller.certification.offer(), true);
  assert.deepStrictEqual([menus()[0].id, menus()[0].options, menus()[0].say], ['offer', ['Yes', 'Later'], TEXT.en.offer]);
  // waiting for an answer, he keeps everything else to himself
  assert.strictEqual(controller.brain.trigger('taskFailed', { code: 1 }), null);
  assert.strictEqual(controller.brain.trigger('poke'), null);

  // the page says when the answers are up, when one is picked, and when it has been typed in
  const answer = (choice) => {
    const id = menus().pop().id;
    view.fromPage({ type: 'menuShown', id });
    view.fromPage({ type: 'picked', id, choice, at: [120, 200, 310, 450], sent: Date.now() });
    view.fromPage({ type: 'answer', id, choice });
  };
  answer(0);
  assert.deepStrictEqual(heard, ['prompt', 'select', 'reply4'], 'the two notes, the click, and a tap for each key of the answer');
  assert.strictEqual(menus().pop().id, 'first:tests');
  view.fromPage({ type: 'answer', id: 'offer', choice: 0 });
  assert.strictEqual(menus().pop().id, 'first:tests', 'an answer to an earlier question changes nothing');
  for (let i = 0; i < ASKED; i++) answer(0);
  assert.strictEqual(controller.standing.rank, 'candidate');
  assert.ok(/You are now a candidate/.test(controller.lastSaid.text));
  assert.ok(controller.brain.trigger('poke'), 'and he has his tongue back');

  // a candidate may have the blue case, and nothing above it
  await config.update('caseColor', 'blue');
  assert.strictEqual(latest().caseColor, 'blue');
  let offered = null;
  vscode.__pick = (items) => {
    offered = items.map((item) => item.label + (item.description ? ' (' + item.description + ')' : ''));
    return items.find((item) => item.value === 'gold');
  };
  await vscode.commands.executeCommand('milton.pickCase');
  assert.deepStrictEqual(offered, ['Beige', 'Dark blue (current)', '$(lock) Gold (needs admin status)', '$(lock) Black (needs founder status)']);
  assert.strictEqual(vscode.__settings.caseColor, 'blue', 'a locked colour is not chosen');
  assert.strictEqual(controller.lastSaid.text, 'That case requires admin status. Yours is candidate.');
  vscode.__pick = (items) => items.find((item) => item.value === 'classic');
  await vscode.commands.executeCommand('milton.pickCase');
  assert.strictEqual(latest().caseColor, 'classic');

  // what he has on file, in his words; and the command, when its time has not come
  await vscode.commands.executeCommand('milton.profile');
  assert.ok(/^user\.prof\. Status: candidate\. Sessions: 1\..*Certification: in 5 days\.$/.test(controller.lastSaid.text), controller.lastSaid.text);
  await vscode.commands.executeCommand('milton.certify');
  assert.ok(/Part two opens in 5 days\./.test(controller.lastSaid.text));

  // a founder's key opens everything; a wrong one nothing
  vscode.__input = () => 'MLA-0000-0000-0000';
  await vscode.commands.executeCommand('milton.founderKey');
  assert.deepStrictEqual([controller.standing.rank, controller.lastSaid.text], ['candidate', 'That key opens nothing.']);
  FOUNDER_KEYS.push(fingerprint('MLA-TEST-TEST-TEST'));
  vscode.__input = () => 'MLA-TEST-TEST-TEST';
  await vscode.commands.executeCommand('milton.founderKey');
  FOUNDER_KEYS.pop();
  assert.strictEqual(controller.standing.rank, 'founder');
  await config.update('caseColor', 'black');
  assert.strictEqual(latest().caseColor, 'black');

  // erasing asks first
  vscode.__answer = () => undefined;
  await vscode.commands.executeCommand('milton.resetProfile');
  assert.strictEqual(controller.standing.rank, 'founder', 'not without a yes');
  vscode.__answer = (text, buttons) => buttons[0];
  await vscode.commands.executeCommand('milton.resetProfile');
  assert.deepStrictEqual([controller.standing.rank, controller.lastSaid.text, latest().caseColor], ['guest', 'user.prof erased. Hello, guest.', 'classic']);

  // switched off in the middle of a question, the lines come down and nothing is left pending
  controller.standing.state.since = '2026-01-01';
  await vscode.commands.executeCommand('milton.certify');
  assert.ok(controller.certification.active);
  view.posted.length = 0;
  await vscode.commands.executeCommand('milton.powerOff');
  assert.ok(!controller.certification.active && view.posted.some((m) => m.type === 'menu' && m.close));

  // an installed extension ignores what is set for trying things out: a rank, and not waiting for the days
  context.extensionMode = vscode.ExtensionMode.Production;
  await config.update('testRank', 'founder');
  await config.update('testNoWait', true);
  controller.standing.state.since = controller.standing.today();
  assert.deepStrictEqual([controller.standing.rank, controller.standing.open], ['guest', false]);
  context.extensionMode = vscode.ExtensionMode.Test;
  assert.deepStrictEqual([controller.standing.rank, controller.standing.open], ['founder', true]);
  await config.update('testNoWait', undefined);

  vscode.__answer = null;
  vscode.__pick = null;
  vscode.__input = null;
  await config.update('testRank', undefined);
  await config.update('caseColor', undefined);
  await config.update('sound', false);
  controller.dispose();
});

test('brain: speaks Spanish when configured, and remembers its counters', () => {
  const mem = memory();
  const brain = new Brain({ memory: mem, say: () => {}, random: () => 0 });
  brain.configure({ language: 'es', gameQuotes: false });
  assert.ok(LINES.es.poke.map((l) => format(l, { pokes: 0 })).includes(brain.trigger('poke').text));
  brain.count('todos');
  brain.count('todos');
  assert.strictEqual(new Brain({ memory: mem, say: () => {} }).profile.todos, 2);
  assert.strictEqual(brain.greeting(new Date(2026, 0, 1, 14)).event, 'greetFirst', 'first session greets a new guest');
  brain.count('sessions', 2);
  assert.strictEqual(brain.greeting(new Date(2026, 0, 1, 14)).event, 'greet');
});

test('brain: one language remark per language per session', () => {
  let now = 0;
  const brain = new Brain({ memory: memory(), say: () => {}, random: () => 0, now: () => (now += 400000) });
  assert.ok(brain.trigger('language', { lang: 'python' }));
  assert.strictEqual(brain.trigger('language', { lang: 'python' }), null);
  assert.strictEqual(brain.trigger('language', { lang: 'klingon' }), null, 'no line, no remark');
  assert.ok(brain.trigger('language', { lang: 'rust' }));
});

test('pointer helper script: no double quotes, carries the parent pid', () => {
  const script = windowsScript(4242);
  assert.ok(!script.includes('"'), 'double quotes would need escaping on the command line');
  assert.ok(script.includes('$parent = 4242'));
  assert.ok(script.includes('[System.Windows.Forms.Cursor]::Position'));
});

test('pointer helper: one for each of Windows, macOS and Linux, none elsewhere', () => {
  const win = helperCommand('win32', 7);
  assert.ok(/powershell\.exe$/i.test(win.exe) && win.args.includes('-NoProfile') && win.units === 'px');
  assert.strictEqual(win.args[win.args.length - 1], windowsScript(7));

  const mac = helperCommand('darwin');
  assert.strictEqual(mac.exe, '/usr/bin/osascript');
  assert.deepStrictEqual(mac.args.slice(0, 3), ['-l', 'JavaScript', '-e']);
  assert.strictEqual(mac.units, 'pt', 'macOS reports points, not pixels');
  assert.ok(mac.args[3].includes('$.NSEvent.mouseLocation'));
  new Function('ObjC', '$', 'delay', 'return function () {' + macScript() + '}'); // parses as JavaScript

  const linux = helperCommand('linux');
  assert.strictEqual(linux.exe, 'python3');
  assert.strictEqual(linux.args[0], '-c');
  assert.ok(linux.args[1].includes('XQueryPointer') && linux.units === 'px');
  for (const line of linuxScript().split('\n')) {
    assert.ok(!/\t/.test(line) && /^( {4})*\S/.test(line), 'indented with four spaces: ' + line);
  }
  assert.strictEqual(helperCommand('aix'), null);
  assert.strictEqual(PointerTracker.supported, ['win32', 'darwin', 'linux'].includes(process.platform));
});

test('controller: first view boots fully, later ones resume; pokes are answered', async () => {
  const context = makeContext();
  const controller = new MiltonController(context);
  controller.brain.random = () => 0;

  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  assert.ok(/<canvas id="crt"/.test(view.webview.html));
  const nonce = /script-src 'nonce-([^']+)'/.exec(view.webview.html);
  assert.ok(nonce, 'CSP has a script nonce');
  assert.strictEqual(view.webview.html.split(`nonce="${nonce[1]}"`).length - 1, 2, 'both scripts carry the nonce');
  assert.ok(!/unsafe-inline|unsafe-eval|https?:/.test(view.webview.html), 'nothing loose in the page');
  assert.strictEqual(view.posted.length, 0, 'nothing is posted before the page is ready');

  view.fromPage({ type: 'ready' });
  assert.deepStrictEqual(view.posted.map((m) => m.type), ['config', 'boot']);
  assert.strictEqual(view.posted[0].config.eyeStyle, 'ascii');
  assert.strictEqual(view.posted[0].config.sleepAfter, 300);
  assert.strictEqual(view.posted[0].config.sleepFor, 300, 'naps last five minutes');
  assert.strictEqual(view.posted[0].config.tracking, false, 'no helper running in this test');
  const boot = view.posted[1];
  assert.strictEqual(boot.quick, false);
  assert.ok(boot.lines.length >= 4);
  assert.strictEqual(boot.greeting, 'Hello, guest. How can I help you today?', 'a first-time guest gets the first greeting');
  assert.ok(boot.lines.includes('Support session open: guest@local.'), boot.lines.join(' / '));
  view.fromPage({ type: 'booted' });

  view.posted.length = 0;
  view.fromPage({ type: 'poke', target: 'eye' });
  assert.deepStrictEqual(view.posted.map((m) => m.type), ['say']);
  assert.strictEqual(view.posted[0].mood, 'stern');
  assert.strictEqual(controller.brain.profile.pokes, 1);

  const panel = controller.openPanel();
  panel.fromPage({ type: 'ready' });
  assert.strictEqual(panel.posted[1].type, 'boot');
  assert.strictEqual(panel.posted[1].quick, true, 'a second surface just switches on');

  // waking by himself is not worth a remark; being woken is
  view.posted.length = 0;
  panel.posted.length = 0;
  controller.brain.last = {};
  controller.brain.lastUnprompted = -Infinity;
  view.fromPage({ type: 'woke', napped: 300, self: true });
  assert.strictEqual(view.posted.length, 0);
  view.fromPage({ type: 'woke', napped: 300, self: false });
  assert.deepStrictEqual(view.posted.map((m) => m.type), ['say']);
  assert.strictEqual(controller.lastSaid.event, 'woke');

  // hidden surfaces are not sent chatter
  view.visible = false;
  view.posted.length = 0;
  panel.posted.length = 0;
  await vscode.commands.executeCommand('milton.speak');
  assert.strictEqual(view.posted.length, 0);
  assert.deepStrictEqual(panel.posted.map((m) => m.type), ['say']);

  // closing the panel forgets it
  panel.onDidDispose.fire();
  assert.strictEqual(controller.surfaces.size, 1);
  controller.dispose();
});

test('controller: shows himself once on first run and keeps a status bar entry', async () => {
  let focused = 0;
  const fake = vscode.commands.registerCommand('milton.terminal.focus', () => focused++);
  const context = makeContext();
  const controller = new MiltonController(context);
  const item = vscode.__statusItems[vscode.__statusItems.length - 1];
  assert.ok(item.shown && /Milton/.test(item.text), 'status bar entry is visible');
  assert.strictEqual(item.command, 'milton.show');
  await controller.introduce();
  assert.strictEqual(focused, 1, 'the view is revealed the first time');
  await controller.introduce();
  assert.strictEqual(focused, 1, 'and never again on its own');
  await vscode.commands.executeCommand('milton.show');
  assert.strictEqual(focused, 2, 'the command and the status bar entry reveal it on demand');
  controller.dispose();
  fake.dispose();
});

test('controller: a save with errors, then the fix, are both noticed', async () => {
  const controller = new MiltonController(makeContext());
  const brain = controller.brain;
  const free = () => {
    brain.random = () => 0;
    brain.lastUnprompted = -Infinity;
    brain.last = {};
  };
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  view.fromPage({ type: 'booted' });

  const uri = { scheme: 'file', toString: () => 'file:///a.js' };
  const doc = { uri, languageId: 'javascript' };
  vscode.__diagnostics.set(uri.toString(), [{ severity: 0 }, { severity: 1 }, { severity: 0 }]);
  free();
  vscode.workspace.onDidSaveTextDocument.fire(doc);
  await sleep(1700);
  assert.strictEqual(controller.lastSaid.event, 'saveWithErrors');
  assert.ok(/\b2\b/.test(controller.lastSaid.text) || !/\d/.test(controller.lastSaid.text), 'counts errors, not warnings: ' + controller.lastSaid.text);

  vscode.__diagnostics.set(uri.toString(), [{ severity: 1 }]);
  free();
  vscode.workspace.onDidSaveTextDocument.fire(doc);
  await sleep(1700);
  assert.strictEqual(controller.lastSaid.event, 'errorsFixed');
  controller.dispose();
});

test('observer: edits become events, positions become gaze hints', async () => {
  const controller = new MiltonController(makeContext());
  const brain = controller.brain;
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  const free = () => {
    brain.random = () => 0;
    brain.lastUnprompted = -Infinity;
    brain.last = {};
  };
  const uri = { scheme: 'file', toString: () => 'file:///b.py' };
  const document = { uri, lineAt: () => ({ text: '    # TODO' }) };
  const range = (l0, c0, l1, c1) => ({ start: { line: l0, character: c0 }, end: { line: l1, character: c1 } });

  free();
  vscode.workspace.onDidChangeTextDocument.fire({ document, contentChanges: [{ text: 'O', range: range(0, 9, 0, 9), rangeLength: 0 }] });
  assert.strictEqual(controller.lastSaid.event, 'todo');

  free();
  vscode.workspace.onDidChangeTextDocument.fire({ document, contentChanges: [{ text: '', range: range(10, 0, 210, 0), rangeLength: 5000 }] });
  assert.strictEqual(controller.lastSaid.event, 'bigDelete');
  assert.ok(controller.lastSaid.text.includes('200'));

  free();
  vscode.workspace.onDidChangeTextDocument.fire({ document, contentChanges: [{ text: 'x\n'.repeat(120), range: range(3, 0, 3, 0), rangeLength: 0 }] });
  assert.strictEqual(controller.lastSaid.event, 'bigPaste');

  // a reformat replaces a lot with a lot: not a paste
  free();
  controller.lastSaid = null;
  vscode.workspace.onDidChangeTextDocument.fire({ document, contentChanges: [{ text: 'x\n'.repeat(120), range: range(0, 0, 120, 0), rangeLength: 4000 }] });
  assert.strictEqual(controller.lastSaid, null);

  // output panels and the like are ignored
  vscode.workspace.onDidChangeTextDocument.fire({ document: { uri: { scheme: 'output' } }, contentChanges: [{ text: 'TODO', range: range(0, 0, 0, 0), rangeLength: 0 }] });
  assert.strictEqual(controller.lastSaid, null);

  free();
  vscode.tasks.onDidEndTaskProcess.fire({ exitCode: 3 });
  assert.strictEqual(controller.lastSaid.event, 'taskFailed');

  // caret half-way down a 40-line viewport, in the second of two columns
  const editor = { document, viewColumn: 2, visibleRanges: [range(100, 0, 140, 0)] };
  vscode.window.visibleTextEditors = [{ viewColumn: 1 }, editor];
  view.posted.length = 0;
  vscode.window.onDidChangeTextEditorSelection.fire({ textEditor: editor, selections: [{ active: { line: 120, character: 50 } }] });
  const hint = view.posted.find((m) => m.type === 'hint');
  assert.ok(hint, 'a hint is posted');
  assert.ok(Math.abs(hint.v - 0.5) < 1e-9, 'v ' + hint.v);
  assert.ok(hint.u > 0.5 && hint.u < 1, 'u ' + hint.u);
  // and, more usefully, as a row and a column with the sizes to turn them into pixels
  assert.strictEqual(hint.row, 20);
  assert.strictEqual(hint.col, 50);
  assert.strictEqual(hint.rows, 41);
  assert.deepStrictEqual([hint.group, hint.groups], [1, 2]);
  // (VS Code's default line height is 1.5 times the font size on macOS and 1.35 elsewhere)
  const lineH = process.platform === 'darwin' ? 21 : 19;
  assert.strictEqual(hint.lineH, lineH, 'a line of 14 px text is ' + lineH + ' px tall here');
  assert.ok(Math.abs(hint.charW - 14 * (process.platform === 'win32' ? 0.55 : 0.6)) < 0.01, 'charW ' + hint.charW);
  assert.ok(hint.gutter > hint.lineH && hint.gutter < 120, 'gutter ' + hint.gutter);

  // hovering reports a position too, without contributing a hover
  await sleep(80);
  view.posted.length = 0;
  assert.strictEqual(vscode.__hover.provideHover(document, { line: 100, character: 0 }), undefined);
  assert.ok(Math.abs(view.posted.find((m) => m.type === 'hint').v) < 1e-9);

  // tabs take the caret to the next tab stop; folded lines are not on screen
  const caretAt = async (ed, line, character) => {
    await sleep(80);
    view.posted.length = 0;
    vscode.window.onDidChangeTextEditorSelection.fire({ textEditor: ed, selections: [{ active: { line, character } }] });
    return view.posted.find((m) => m.type === 'hint');
  };
  const tabbed = { uri, lineCount: 2500, lineAt: () => ({ text: '\t\tx = 1' }) };
  const folded = { document: tabbed, viewColumn: 1, options: { tabSize: 4 }, visibleRanges: [range(10, 0, 19, 0), range(60, 0, 79, 0)] };
  vscode.window.visibleTextEditors = [folded];
  let placed = await caretAt(folded, 62, 3);
  assert.strictEqual(placed.col, 9, 'two tabs of four, then one character');
  assert.strictEqual(placed.row, 12, 'ten rows before the fold, then two');
  assert.strictEqual(placed.rows, 30);
  // (the margin is one line height for the glyphs, the digits, and 26 px of padding and folding arrows)
  assert.strictEqual(placed.gutter, Math.round(placed.lineH + 4 * placed.charW + 26), 'four digits of line numbers');
  placed = await caretAt(folded, 300, 0);
  assert.strictEqual(placed.row, 30, 'below the last visible line');

  // the sizes follow the editor's settings
  vscode.__settings.fontSize = 20;
  vscode.__settings.lineHeight = 1.5;
  vscode.workspace.onDidChangeConfiguration.fire({ affectsConfiguration: (section) => section === 'editor' });
  placed = await caretAt(folded, 62, 3);
  assert.strictEqual(placed.lineH, 30);
  vscode.__settings.lineHeight = 26;
  vscode.workspace.onDidChangeConfiguration.fire({ affectsConfiguration: (section) => section === 'editor' });
  placed = await caretAt(folded, 62, 3);
  assert.strictEqual(placed.lineH, 26);
  delete vscode.__settings.fontSize;
  delete vscode.__settings.lineHeight;
  vscode.workspace.onDidChangeConfiguration.fire({ affectsConfiguration: (section) => section === 'editor' });

  // Typing a new line at the bottom of the page scrolls it. He must keep
  // looking at the caret, in its new place, and not at the middle of the page.
  const typing = { document, viewColumn: 1, visibleRanges: [range(100, 0, 140, 0)], selection: { active: { line: 141, character: 2 } } };
  vscode.window.visibleTextEditors = [typing];
  vscode.window.activeTextEditor = typing;
  placed = await caretAt(typing, 141, 2);
  assert.strictEqual(placed.row, 41, 'for a moment the caret is below the page');
  await sleep(80);
  view.posted.length = 0;
  typing.visibleRanges = [range(101, 0, 141, 0)];
  vscode.window.onDidChangeTextEditorVisibleRanges.fire({ textEditor: typing });
  placed = view.posted.find((m) => m.type === 'hint');
  assert.ok(placed && placed.row === 40 && placed.col === 2, 'after the scroll: ' + JSON.stringify(placed));
  // a save in the middle of typing (auto save) does not make him look away at the tab
  view.posted.length = 0;
  vscode.workspace.onDidSaveTextDocument.fire(document);
  assert.ok(!view.posted.some((m) => m.type === 'attend'), 'looked away from the caret');
  vscode.window.activeTextEditor = undefined;

  // and not at all when the user turns it off
  await vscode.workspace.getConfiguration('milton').update('followEditor', false);
  await sleep(80);
  view.posted.length = 0;
  vscode.window.onDidChangeTextEditorSelection.fire({ textEditor: editor, selections: [{ active: { line: 130, character: 1 } }] });
  assert.ok(!view.posted.some((m) => m.type === 'hint'));
  await vscode.workspace.getConfiguration('milton').update('followEditor', undefined);
  controller.dispose();
});

/** Replace the real helper process with a recording of what was asked of it. */
function stubHelper(controller) {
  const calls = [];
  controller.pointer.spawn = function () {
    calls.push('spawn');
    this.child = { removeAllListeners() {}, stdout: { removeAllListeners() {} }, kill: () => calls.push('kill') };
    this.onState('running');
  };
  return calls;
}

test('controller: whole-screen tracking is on from the start, and the button stops it', async () => {
  delete vscode.__settings.globalMouseTracking; // the shipped default
  const controller = new MiltonController(makeContext());
  const calls = stubHelper(controller);
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  assert.deepStrictEqual(calls, [], 'no process while there is no Milton on screen');
  view.fromPage({ type: 'ready' });
  assert.deepStrictEqual(calls, ['spawn'], 'on by default');
  const configs = () => view.posted.filter((m) => m.type === 'config');
  assert.strictEqual(configs().pop().config.tracking, true, 'the eye is told it can see the whole screen');
  assert.strictEqual(vscode.__context['milton.tracking'], true);

  // the first time, he says what he is doing; pressing the button stops it
  vscode.__messages.length = 0;
  vscode.__answer = (text, buttons) => buttons[0];
  view.fromPage({ type: 'booted' });
  await sleep(20);
  vscode.__answer = null;
  assert.ok(vscode.__messages.length >= 1, 'the helper is announced');
  assert.deepStrictEqual(calls, ['spawn', 'kill']);
  assert.strictEqual(vscode.__settings.globalMouseTracking, false);
  assert.ok(view.posted.some((m) => m.type === 'pointerOff'), 'the eye is told the helper is gone');
  assert.strictEqual(configs().pop().config.tracking, false, 'and that it is back to seeing only the window');
  assert.strictEqual(vscode.__context['milton.tracking'], false);

  // and it is only announced once
  const before = vscode.__messages.length;
  await vscode.commands.executeCommand('milton.startGlobalTracking');
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn']);
  view.fromPage({ type: 'booted' });
  await sleep(20);
  assert.strictEqual(vscode.__messages.length, before + 1, 'only the confirmation of the command itself');

  // hiding every Milton lets the helper go; switching him off does so at once
  await vscode.commands.executeCommand('milton.powerOff');
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn', 'kill']);
  controller.dispose();
  vscode.__settings.globalMouseTracking = false;
});

/** Put the window in the background or bring it back, as VS Code would say it. */
function windowState(focused, active) {
  vscode.window.state = active === undefined ? { focused } : { focused, active };
  vscode.window.onDidChangeWindowState.fire(vscode.window.state);
}

test('controller: in a window that is in the background he rests: no sound, no remark, nobody reading the pointer', async () => {
  const config = vscode.workspace.getConfiguration('milton');
  await config.update('sound', true);
  delete vscode.__settings.globalMouseTracking;
  const grace = Object.assign({}, GRACE);
  Object.assign(GRACE, { rest: 40, pointer: 400 }); // (far enough apart for a timer that is late on a busy machine)
  const controller = new MiltonController(makeContext());
  controller.focusOverride = undefined; // in this test the window itself says where it is
  const brain = controller.brain;
  brain.random = () => 0;
  const free = () => {
    brain.lastUnprompted = -Infinity;
    brain.last = {};
  };
  const calls = stubHelper(controller);
  const heard = [];
  controller.sounds.play = (name) => {
    heard.push(name);
    return Promise.resolve(0);
  };
  controller.sounds.type = (at) => {
    heard.push('type' + at.length);
    return Promise.resolve(0);
  };
  controller.sounds.stopTyping = () => heard.push('hush');
  let warmed = 0;
  controller.sounds.warm = () => warmed++; // (on Windows it would start the programs that play his sounds)
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  assert.deepStrictEqual(calls, ['spawn']);
  const types = (host) => host.posted.map((m) => m.type + (m.type === 'rest' ? ':' + m.on : ''));

  // The window goes to the background. At once: what he was writing falls
  // silent, nothing more is heard or said, and the pointer is not passed on.
  heard.length = 0;
  view.posted.length = 0;
  windowState(false);
  assert.deepStrictEqual(heard, ['hush']);
  view.fromPage({ type: 'gesture', kind: 'blink' });
  view.fromPage({ type: 'typing', at: [90, 157] });
  view.fromPage({ type: 'menuShown', id: 'x' });
  controller.pointer.onSample(10, 20);
  free();
  controller.lastSaid = null;
  vscode.tasks.onDidEndTaskProcess.fire({ exitCode: 3 });
  vscode.window.onDidChangeTextEditorSelection.fire({ textEditor: { document: { uri: { scheme: 'file' } }, visibleRanges: [] }, selections: [{ active: { line: 1, character: 1 } }] });
  assert.deepStrictEqual(heard, ['hush']);
  assert.strictEqual(controller.lastSaid, null, 'he said something to a window nobody is at');
  assert.strictEqual(brain.last.taskFailed, undefined, 'and the remark has not been used up');
  assert.deepStrictEqual(types(view), [], 'his eye stays open for a moment: the user may be back at once');
  assert.strictEqual(controller.watching(), false);
  // a few seconds later his eye is told to shut; the helper outlives that by a little
  await sleep(60);
  assert.deepStrictEqual(types(view), ['rest:true']);
  assert.deepStrictEqual(calls, ['spawn']);
  view.fromPage({ type: 'dozed' });
  await sleep(450);
  assert.deepStrictEqual(calls, ['spawn', 'kill'], 'nobody to follow the pointer for');
  assert.strictEqual(view.posted.filter((m) => m.type === 'config').pop().config.tracking, false);

  // a page that loads meanwhile starts in silence, and is told to rest like the others
  heard.length = 0;
  const panel = controller.openPanel();
  panel.fromPage({ type: 'ready' });
  assert.deepStrictEqual(types(panel), ['config', 'boot', 'rest:true']);
  panel.onDidDispose.fire();
  assert.deepStrictEqual(heard, []);

  // The window is back: his eye opens, and the page says so; only then is the pointer read again.
  view.posted.length = 0;
  free();
  windowState(true);
  assert.deepStrictEqual(types(view).filter((t) => /^rest/.test(t)), ['rest:false']);
  assert.deepStrictEqual(calls, ['spawn', 'kill']);
  view.fromPage({ type: 'gesture', kind: 'wake' });
  view.fromPage({ type: 'woke', napped: 200, self: false });
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn']);
  assert.deepStrictEqual(heard, ['move'], 'his eye opening is heard again');
  assert.ok(warmed >= 1, 'and whatever plays it was started in time');
  assert.strictEqual(controller.lastSaid.event, 'woke');
  assert.strictEqual(controller.watching(), true);

  // away for a moment and back: his eye never shut
  view.posted.length = 0;
  windowState(false);
  windowState(true);
  await sleep(60);
  assert.ok(!types(view).some((t) => /^rest/.test(t)), types(view).join(' '));
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn']);

  // A click on him is somebody being there, whatever the window says: he wakes and answers.
  windowState(false);
  await sleep(60);
  view.posted.length = 0;
  free();
  view.fromPage({ type: 'poke', target: 'case' });
  assert.deepStrictEqual(types(view).filter((t) => t !== 'config'), ['rest:false', 'say']);
  assert.strictEqual(controller.away, false);
  windowState(true);

  // with the setting off he carries on as if the window were in front
  await config.update('restInBackground', false);
  view.posted.length = 0;
  heard.length = 0;
  windowState(false);
  await sleep(60);
  view.fromPage({ type: 'gesture', kind: 'blink' });
  assert.ok(!types(view).some((t) => /^rest/.test(t)));
  assert.deepStrictEqual(heard, ['move']);
  // ... and turning it back on with the window still there sends him to rest
  await config.update('restInBackground', undefined);
  await sleep(60);
  assert.deepStrictEqual(types(view).filter((t) => /^rest/.test(t)), ['rest:true']);

  windowState(true);
  controller.dispose();
  Object.assign(GRACE, grace);
  await config.update('sound', false);
  vscode.__settings.globalMouseTracking = false;
});

test('controller: when he dozes off the helper is let go; somebody turning up brings it back, a look around does not', async () => {
  delete vscode.__settings.globalMouseTracking;
  const grace = Object.assign({}, GRACE);
  GRACE.pointer = 50;
  const controller = new MiltonController(makeContext());
  controller.brain.random = () => 0;
  const calls = stubHelper(controller);
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  assert.deepStrictEqual(calls, ['spawn']);

  // a nap that ends at once leaves the helper alone
  view.fromPage({ type: 'dozed' });
  view.fromPage({ type: 'woke', napped: 3, self: false });
  await sleep(90);
  assert.deepStrictEqual(calls, ['spawn']);
  // one that lasts stops it
  view.fromPage({ type: 'dozed' });
  assert.deepStrictEqual(calls, ['spawn'], 'not at once');
  await sleep(90);
  assert.deepStrictEqual(calls, ['spawn', 'kill']);
  // he opens his eye by himself: nobody is there, so nothing to follow and nothing to say
  view.posted.length = 0;
  view.fromPage({ type: 'woke', napped: 300, self: true });
  assert.deepStrictEqual(calls, ['spawn', 'kill']);
  assert.deepStrictEqual(view.posted, []);
  // somebody turns up
  view.fromPage({ type: 'woke', napped: 400, self: false });
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn']);
  assert.strictEqual(controller.lastSaid.event, 'woke');

  // with two of him on screen, the helper stays for as long as one is awake
  const panel = controller.openPanel();
  panel.fromPage({ type: 'ready' });
  view.fromPage({ type: 'dozed' });
  await sleep(90);
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn']);
  panel.fromPage({ type: 'dozed' });
  await sleep(90);
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn', 'kill']);
  // a page loaded afresh starts awake
  view.fromPage({ type: 'ready' });
  assert.deepStrictEqual(calls, ['spawn', 'kill', 'spawn', 'kill', 'spawn']);

  controller.dispose();
  Object.assign(GRACE, grace);
  vscode.__settings.globalMouseTracking = false;
});

test('observer: what the user does reaches the eye as a sign of life, once a second at most', async () => {
  // (muted in the settings: a setting that changes below would bring his voice back, and with it a thought now and then)
  const config = vscode.workspace.getConfiguration('milton');
  await config.update('chattiness', 'mute');
  const controller = new MiltonController(makeContext());
  const observer = controller.observer;
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  const uri = { scheme: 'file', toString: () => 'file:///d.js' };
  const document = { uri, lineAt: () => ({ text: 'let x = 1;' }) };
  const range = (l0, c0, l1, c1) => ({ start: { line: l0, character: c0 }, end: { line: l1, character: c1 } });
  const edit = () => vscode.workspace.onDidChangeTextDocument.fire({ document, contentChanges: [{ text: 'x', range: range(0, 4, 0, 4), rangeLength: 0 }] });
  /** What reaches the page when this happens, a second after the last sign of life. */
  const pings = (fire) => {
    observer.lastPing = 0;
    view.posted.length = 0;
    fire();
    return view.posted.map((m) => m.type);
  };

  assert.deepStrictEqual(pings(() => (edit(), edit(), edit())), ['activity'], 'three keys in a row are one sign of life');
  // moving the caret counts even when his eye is not to follow it, and so do scrolling and pointing at a word
  await config.update('followEditor', false);
  const editor = { document, viewColumn: 1, visibleRanges: [range(0, 0, 40, 0)] };
  assert.deepStrictEqual(pings(() => vscode.window.onDidChangeTextEditorSelection.fire({ textEditor: editor, selections: [{ active: { line: 3, character: 2 } }] })), ['activity']);
  assert.deepStrictEqual(pings(() => vscode.window.onDidChangeTextEditorVisibleRanges.fire({ textEditor: editor })), ['activity']);
  assert.deepStrictEqual(pings(() => vscode.__hover.provideHover(document, { line: 1, character: 1 })), ['activity']);
  await config.update('followEditor', undefined);
  // something for him to look at says it by itself
  assert.deepStrictEqual(pings(() => vscode.tasks.onDidStartTask.fire({})), ['attend']);

  // VS Code's own word that the window is in use (1.89 and later): the first key or click after a while without any...
  assert.deepStrictEqual(pings(() => windowState(true, false)), [], 'going quiet is not a sign of life');
  assert.deepStrictEqual(pings(() => windowState(true, true)), ['activity']);
  assert.deepStrictEqual(pings(() => windowState(true, true)), [], 'nothing new');
  // ... and, every half minute, that it still is (somebody typing in the terminal, say)
  assert.deepStrictEqual(pings(() => observer.tick()), ['activity']);
  windowState(true, false);
  assert.deepStrictEqual(pings(() => observer.tick()), []);
  // an older VS Code says nothing of the kind
  windowState(true);
  assert.deepStrictEqual(pings(() => observer.tick()), []);

  // coming back after ten minutes away gets its remark; a change of mind about activity does not count as coming back
  await config.update('chattiness', undefined);
  controller.brain.random = () => 0;
  controller.focusOverride = undefined;
  windowState(false);
  observer.blurredAt -= 11 * 60000;
  windowState(false, false);
  controller.lastSaid = null;
  windowState(true, true);
  assert.strictEqual(controller.lastSaid && controller.lastSaid.event, 'welcomeBack');
  assert.ok(/11/.test(controller.lastSaid.text) || !/\d/.test(controller.lastSaid.text), controller.lastSaid.text);

  // nobody watching: nothing is sent
  view.visible = false;
  assert.deepStrictEqual(pings(edit), []);
  windowState(true);
  controller.dispose();
});

test('controller: the light switches him off and on, with a sound each way, and off is remembered', async () => {
  vscode.__settings.sound = true;
  const context = makeContext();
  const controller = new MiltonController(context);
  controller.brain.random = () => 0;
  const played = [];
  controller.sounds.play = (name, opts) => {
    played.push(name + '@' + opts.volume);
    return Promise.resolve(0);
  };
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  view.fromPage({ type: 'booted' });
  assert.strictEqual(controller.watching(), true);
  assert.deepStrictEqual(played, ['powerOn@0.09'], 'starting up makes the switch-on sound, at the default volume');

  // Collapsed or hidden, his page is thrown away: his screen has gone off, and that is heard.
  // Shown again, the page is loaded afresh: he switches back on, without the start-up text this
  // time, and with the same sound. Whenever a screen goes off or comes on, it is heard.
  view.visible = false;
  view.onDidChangeVisibility.fire();
  view.onDidChangeVisibility.fire();
  assert.deepStrictEqual(played, ['powerOn@0.09', 'powerOff@0.09'], 'once, however often VS Code says so');
  let warmed = 0;
  controller.sounds.warm = () => warmed++;
  view.visible = true;
  view.onDidChangeVisibility.fire();
  assert.strictEqual(warmed, 1, 'the player is started as he comes back into sight, ahead of the sound');
  view.posted.length = 0;
  view.fromPage({ type: 'ready' });
  assert.strictEqual(view.posted.find((m) => m.type === 'boot').quick, true);
  assert.deepStrictEqual(played, ['powerOn@0.09', 'powerOff@0.09', 'powerOn@0.09']);
  // ... a second Milton's too, and its going off when its tab is closed
  const another = controller.openPanel();
  another.fromPage({ type: 'ready' });
  another.onDidDispose.fire();
  assert.deepStrictEqual(played.slice(3), ['powerOn@0.09', 'powerOff@0.09']);
  // one that never came on makes no sound going
  const unseen = controller.openPanel();
  unseen.onDidDispose.fire();
  assert.strictEqual(played.length, 5);
  played.length = 1;

  view.posted.length = 0;
  view.fromPage({ type: 'power', on: false });
  assert.deepStrictEqual(played, ['powerOn@0.09', 'powerOff@0.09']);
  assert.ok(view.posted.some((m) => m.type === 'power' && m.on === false), 'the screen is told to go dark');
  assert.strictEqual(controller.poweredOff, true);
  assert.strictEqual(context.globalState.get('milton.poweredOff'), true);
  assert.strictEqual(vscode.__context['milton.poweredOff'], true);
  assert.strictEqual(controller.watching(), false);

  // off means off: no remarks, no gaze hints
  view.posted.length = 0;
  controller.lastSaid = null;
  controller.brain.trigger('taskFailed', { code: 1 });
  vscode.tasks.onDidStartTask.fire({});
  assert.strictEqual(controller.lastSaid, null);
  assert.strictEqual(view.posted.length, 0);

  // clicking the dark terminal brings him back with the whole start-up
  view.posted.length = 0;
  view.fromPage({ type: 'power', on: true });
  const boot = view.posted.find((m) => m.type === 'boot');
  assert.ok(boot && boot.quick === false);
  assert.strictEqual(played.length, 3);
  assert.strictEqual(controller.poweredOff, false);
  assert.strictEqual(context.globalState.get('milton.poweredOff'), false);

  // rebooting is a start like any other; the settings decide how loud, and whether at all
  await vscode.workspace.getConfiguration('milton').update('soundVolume', 25);
  await vscode.commands.executeCommand('milton.reboot');
  assert.strictEqual(played[3], 'powerOn@0.25');
  await vscode.workspace.getConfiguration('milton').update('sound', false);
  await vscode.commands.executeCommand('milton.reboot');
  assert.strictEqual(played.length, 4, 'silent when sounds are turned off');
  await vscode.workspace.getConfiguration('milton').update('soundVolume', undefined);

  // the command toggles
  await vscode.commands.executeCommand('milton.power');
  assert.strictEqual(controller.poweredOff, true);
  await vscode.commands.executeCommand('milton.power');
  assert.strictEqual(controller.poweredOff, false);
  await vscode.commands.executeCommand('milton.powerOff');
  controller.dispose();

  // a new window finds him still off
  const second = new MiltonController(context);
  const other = makeWebviewHost();
  second.resolveWebviewView(other);
  other.fromPage({ type: 'ready' });
  assert.deepStrictEqual(other.posted.map((m) => m.type), ['config', 'power']);
  assert.strictEqual(other.posted[1].instant, true, 'no shutdown animation for a screen that was never on');
  // asking him to speak switches him on first
  await vscode.commands.executeCommand('milton.speak');
  assert.strictEqual(second.poweredOff, false);
  assert.ok(other.posted.some((m) => m.type === 'boot'));
  second.dispose();
});

test('observer: builds, terminals, debugging and files draw the eye', async () => {
  const controller = new MiltonController(makeContext());
  controller.brain.configure({ chattiness: 'mute' });
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  const attended = (fire) => {
    view.posted.length = 0;
    fire();
    return view.posted.filter((m) => m.type === 'attend');
  };

  let seen = attended(() => vscode.tasks.onDidStartTask.fire({}));
  assert.deepStrictEqual(seen, [{ type: 'attend', where: 'panel', grab: true }], 'a build starting');
  seen = attended(() => vscode.tasks.onDidEndTaskProcess.fire({ exitCode: 0 }));
  assert.ok(seen.length === 1 && seen[0].where === 'panel' && seen[0].grab);
  seen = attended(() => vscode.debug.onDidStartDebugSession.fire({}));
  assert.ok(seen.length === 1 && seen[0].where === 'top' && seen[0].grab);
  seen = attended(() => vscode.window.onDidOpenTerminal.fire({}));
  assert.ok(seen.length === 1 && seen[0].where === 'panel');
  seen = attended(() => vscode.workspace.onDidCreateFiles.fire({}));
  assert.ok(seen.length === 1 && seen[0].where === 'sidebar' && !seen[0].grab);

  const uri = { scheme: 'file', toString: () => 'file:///c.js' };
  seen = attended(() => vscode.workspace.onDidSaveTextDocument.fire({ uri }));
  assert.ok(seen.length === 1 && seen[0].where === 'editor');
  vscode.window.visibleTextEditors = [{ viewColumn: 1 }, { viewColumn: 2 }];
  seen = attended(() => vscode.window.onDidChangeActiveTextEditor.fire({ viewColumn: 2, document: { uri, languageId: 'javascript' } }));
  assert.ok(seen.length === 1 && Math.abs(seen[0].u - 0.75) < 1e-9, 'the second of two columns');

  // scrolling counts as something happening in that editor
  await sleep(80);
  view.posted.length = 0;
  const range = (l0, l1) => ({ start: { line: l0, character: 0 }, end: { line: l1, character: 0 } });
  vscode.window.onDidChangeTextEditorVisibleRanges.fire({ textEditor: { viewColumn: 1, document: { uri }, visibleRanges: [range(200, 240)] } });
  const hint = view.posted.find((m) => m.type === 'hint');
  assert.ok(hint && hint.row === 20 && hint.rows === 41 && hint.group === 0 && hint.groups === 2, 'the middle of the page that moved: ' + JSON.stringify(hint));
  assert.ok(hint.u > 0 && hint.u < 0.5 && hint.v === 0.5);

  // nobody watching: nothing is sent
  view.visible = false;
  assert.deepStrictEqual(attended(() => vscode.tasks.onDidStartTask.fire({})), []);
  controller.dispose();
});

/** Largest sample of a 16-bit mono WAV with the plain 44-byte header. */
function wavPeak(bytes) {
  let peak = 0;
  for (let i = 44; i + 1 < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
  return peak;
}

const soundFile = (name, set) => path.join(root, 'media', 'sounds', set || 'game', BUILT_IN[name]);

test('sound: both sets hold the same seven sane WAV files', () => {
  const lasts = { powerOn: [0.3, 1.6], powerOff: [0.3, 1.6], move: [0.05, 0.3], key: [0.015, 0.06], prompt: [0.1, 0.5], select: [0.02, 0.2], reply: [0.01, 0.08] };
  assert.deepStrictEqual(Object.keys(BUILT_IN).sort(), Object.keys(lasts).sort());
  assert.deepStrictEqual(Object.keys(MIX).sort(), Object.keys(lasts).sort(), 'every sound has its place in the mix');
  for (const set of SETS) {
    for (const name of Object.keys(BUILT_IN)) {
      const label = set + '/' + name;
      const bytes = fs.readFileSync(soundFile(name, set));
      const info = wavInfo(bytes);
      assert.ok(info, label + ' is 16-bit PCM');
      assert.strictEqual(info.channels, 1, label + ': one channel');
      assert.strictEqual(info.start, 44, label + ': the plain header');
      assert.ok(info.seconds > lasts[name][0] && info.seconds < lasts[name][1], label + ' lasts ' + info.seconds.toFixed(3) + ' s');
      const peak = wavPeak(bytes) / 32767;
      assert.ok(peak > 0.3 && peak < 0.98, label + ' peaks at ' + peak.toFixed(2) + ': audible, not clipping');
      assert.ok(bytes.length < 200 * 1024, label + ' is small');
    }
  }
  assert.ok(MIX.key < MIX.move && MIX.move < MIX.powerOn, 'the more often a sound is heard, the quieter it is');
});

test('sound: volume is applied to the samples; other formats are left to the player', () => {
  const bytes = fs.readFileSync(soundFile('powerOn'));
  const half = scaleWav(bytes, 0.5);
  assert.strictEqual(half.length, bytes.length);
  assert.deepStrictEqual(half.subarray(0, 44), bytes.subarray(0, 44), 'the header is untouched');
  assert.ok(Math.abs(wavPeak(half) - wavPeak(bytes) / 2) <= 1);
  assert.ok(wavPeak(scaleWav(bytes, 3)) >= 32767, 'turned up, it stops at full scale');
  assert.strictEqual(scaleWav(Buffer.from('ID3 this is an mp3, honest, and long enough to look at'), 0.5), null);
  // 8-bit PCM: a valid WAV, but not something to rewrite blindly
  const eightBit = Buffer.from(bytes.subarray(0, 60));
  eightBit.writeUInt16LE(8, 34);
  assert.strictEqual(scaleWav(eightBit, 0.5), null);
  assert.strictEqual(wavInfo(eightBit), null);
});

test('sound: every system has a way to play a file', () => {
  const awkward = "C:\\sounds\\it's on.wav";
  const win = playCommands('win32', awkward, 0.5);
  assert.strictEqual(win.length, 1);
  assert.ok(/powershell\.exe$/i.test(win[0].exe) && win[0].args.includes('-NoProfile'));
  assert.ok(win[0].args[win[0].args.length - 1].includes('System.Media.SoundPlayer'));
  assert.ok(!win[0].args.join(' ').includes('on.wav'), 'the path is not spliced into the script');
  assert.strictEqual(win[0].env.MILTON_SOUND, awkward);
  assert.ok(playCommands('win32', 'C:\\a.mp3', 0.5)[0].args.join(' ').includes('MediaPlayer'), 'mp3 needs the other player');

  assert.deepStrictEqual(playCommands('darwin', '/tmp/a.wav', 0.5), [{ exe: '/usr/bin/afplay', args: ['-v', '0.5', '/tmp/a.wav'] }]);
  const linux = playCommands('linux', '/tmp/a.wav', 0.5);
  assert.deepStrictEqual(linux.map((c) => c.exe), ['paplay', 'pw-play', 'aplay'], 'tried in this order');
  assert.ok(linux[0].args.includes('--volume=32768'));
  assert.deepStrictEqual(playCommands('aix', '/tmp/a.wav', 1), []);

  // the PowerShell that is kept on Windows: paths never reach it as text
  const script = helperScript();
  assert.ok(!script.includes('"'), 'no double quotes: it travels as one argument');
  assert.ok(script.includes('System.Media.SoundPlayer') && script.includes('FromBase64String') && script.includes('ReadLine'));
  assert.deepStrictEqual(Object.keys(new SoundPlayer({ mediaDir: '', cacheDir: '', platform: 'win32' }).helpers), ['voice', 'eye'], 'Windows keeps a helper for each voice');
  assert.strictEqual(new SoundPlayer({ mediaDir: '', cacheDir: '', platform: 'darwin' }).helpers, null, 'the others start a player per sound');
  assert.deepStrictEqual(
    CHANNEL,
    { powerOn: 'voice', powerOff: 'voice', key: 'voice', reply: 'voice', move: 'eye', prompt: 'eye', select: 'eye' },
    'his eye has a voice of its own, which the sounds of an answer share'
  );
});

test('sound: a stretch of writing becomes one file with a blip at each letter', () => {
  const key = wavSamples(fs.readFileSync(soundFile('key')));
  assert.ok(key && key.rate === 44100 && key.samples.length > 600);
  const blip = key.samples.length;
  const track = renderTyping([0, 200, 1000], key, 0.5);
  const info = wavInfo(track.bytes);
  assert.ok(info && info.rate === key.rate && info.channels === 1);
  assert.ok(Math.abs(info.seconds - (1 + blip / key.rate)) < 0.02, 'as long as the last letter needs: ' + info.seconds.toFixed(3));
  assert.strictEqual(track.seconds, info.seconds);
  const loudest = (fromMs, toMs) => {
    let peak = 0;
    const a = 44 + Math.round((fromMs / 1000) * key.rate) * 2;
    const b = Math.min(track.bytes.length - 1, 44 + Math.round((toMs / 1000) * key.rate) * 2);
    for (let i = a; i + 1 <= b; i += 2) peak = Math.max(peak, Math.abs(track.bytes.readInt16LE(i)));
    return peak;
  };
  const full = Math.max.apply(null, Array.from(key.samples).map(Math.abs));
  for (const ms of [0, 200, 1000]) assert.ok(Math.abs(loudest(ms, ms + 31) - full * 0.5) <= 2, 'a blip at half level at ' + ms + ' ms');
  assert.strictEqual(loudest(40, 195), 0, 'silence between letters');
  assert.strictEqual(loudest(240, 995), 0, 'and in the gap a space leaves');
  // two letters at the same moment do not overflow
  assert.ok(wavPeak(renderTyping([0, 0, 0, 0], key, 1).bytes) >= 32767);
  assert.strictEqual(renderTyping([], key, 1), null);
  assert.strictEqual(renderTyping([NaN, -5], key, 1), null, 'nothing left to play');
  // a stereo file of the user's own is folded to one channel
  const stereo = Buffer.alloc(44 + 8);
  fs.readFileSync(soundFile('key')).copy(stereo, 0, 0, 44);
  stereo.writeUInt16LE(2, 22);
  stereo.writeUInt32LE(8, 40);
  stereo.writeInt16LE(1000, 44);
  stereo.writeInt16LE(3000, 46);
  stereo.writeInt16LE(-500, 48);
  stereo.writeInt16LE(-1500, 50);
  assert.deepStrictEqual(Array.from(wavSamples(stereo).samples), [2000, -1000]);
});

test('sound: the player turns the file down once, reuses the copy, and survives a missing player', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milton-cache-'));
  const warnings = [];
  const log = { info() {}, warn: (m) => warnings.push(m) };
  const player = new SoundPlayer({ mediaDir: path.join(root, 'media'), cacheDir, log, platform: 'linux' });
  const ran = [];
  player.run = (file, volume) => {
    ran.push({ file, volume });
    return Promise.resolve(0);
  };
  const builtIn = soundFile('powerOff');

  assert.strictEqual(await player.play('powerOff', { volume: 0.5 }), 0);
  const copy = player.last.file;
  assert.ok(copy.startsWith(cacheDir) && copy !== builtIn, 'a turned-down copy is played');
  assert.ok(Math.abs(wavPeak(fs.readFileSync(copy)) - wavPeak(fs.readFileSync(builtIn)) / 2) <= 1);
  assert.deepStrictEqual(ran[0], { file: copy, volume: 1 }, 'the player is not asked to turn it down again');
  const madeAt = fs.statSync(copy).mtimeMs;
  await player.play('powerOff', { volume: 0.5 });
  assert.strictEqual(fs.statSync(copy).mtimeMs, madeAt, 'the copy is made once');
  await player.play('powerOff', { volume: 0.3 });
  assert.strictEqual(fs.readdirSync(cacheDir).length, 1, 'older copies are cleared out');

  await player.play('powerOff', { volume: 1 });
  assert.strictEqual(player.last.file, builtIn, 'at full volume the file is played as it is');
  await player.play('powerOff', { volume: 1, set: 'synth' });
  assert.strictEqual(player.last.file, soundFile('powerOff', 'synth'), 'the other set');
  await player.play('powerOff', { volume: 1, set: 'no-such-set' });
  assert.strictEqual(player.last.file, builtIn, 'an unknown set is the first one');
  assert.strictEqual(await player.play('powerOff', { volume: 0 }), null, 'volume 0 plays nothing');
  assert.strictEqual(await player.play('nonsense', { volume: 1 }), null);
  assert.strictEqual(await player.play('key', { volume: 1 }), null, 'letters are not played one by one');

  // the eye's beep is far quieter than a switch, at the same volume setting
  await player.play('move', { volume: 1 });
  const beep = wavPeak(fs.readFileSync(player.last.file)) / wavPeak(fs.readFileSync(soundFile('move')));
  assert.ok(Math.abs(beep - MIX.move) < 0.01, 'the mix is applied: ' + beep.toFixed(3));

  // a file of the user's own; one that is not there falls back to the built-in sound
  const mine = path.join(cacheDir, 'mine.mp3');
  fs.writeFileSync(mine, 'ID3 not really');
  await player.play('powerOn', { volume: 0.4, file: mine });
  assert.strictEqual(player.last.file, mine, 'other formats are handed to the player untouched');
  assert.deepStrictEqual(ran[ran.length - 1], { file: mine, volume: 0.4 }, 'with the volume for the player to apply');
  await player.play('powerOn', { volume: 1, file: path.join(cacheDir, 'gone.wav') });
  assert.strictEqual(player.last.file, soundFile('powerOn'));
  assert.ok(warnings.some((m) => /gone\.wav/.test(m)), 'and the log says so');

  // a copy of the extension without the sounds from the game plays the synthesised ones
  const bare = path.join(cacheDir, 'media');
  fs.mkdirSync(path.join(bare, 'sounds', 'synth'), { recursive: true });
  fs.copyFileSync(soundFile('powerOn', 'synth'), path.join(bare, 'sounds', 'synth', BUILT_IN.powerOn));
  const without = new SoundPlayer({ mediaDir: bare, cacheDir, log, platform: 'linux' });
  without.run = () => Promise.resolve(0);
  assert.strictEqual(await without.play('powerOn', { volume: 1, set: 'game' }), 0);
  assert.strictEqual(without.last.file, path.join(bare, 'sounds', 'synth', BUILT_IN.powerOn));

  // no program to play with: nothing breaks
  const real = new SoundPlayer({ mediaDir: path.join(root, 'media'), cacheDir, log, platform: 'linux' });
  const code = await real.spawn([
    { exe: 'milton-no-such-player', args: [] },
    { exe: 'milton-nor-this-one', args: [] },
  ]);
  assert.strictEqual(code, null);
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

test('sound: two voices: his eye is heard over his writing, and his writing waits for the switch', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milton-cache-'));
  const player = new SoundPlayer({ mediaDir: path.join(root, 'media'), cacheDir, platform: 'win32' });
  const ran = [];
  // stands in for the kept helpers: they answer at once, and the sound then lasts as long as the file says
  player.run = (file, volume, channel) => {
    ran.push(channel + ':' + path.basename(file).replace(/-\d+-\d+-\d+\.wav$/, ''));
    return Promise.resolve(0);
  };
  const stopped = [];
  player.helpers.voice.silence = () => stopped.push('voice');
  player.helpers.eye.silence = () => stopped.push('eye');

  // two gestures at once are one beep
  assert.strictEqual(await player.play('move', { volume: 1 }), 0);
  assert.strictEqual(await player.play('move', { volume: 1 }), null);
  assert.strictEqual(player.counts.skipped, 1);

  // a sentence is one file on his voice; a blink in the middle of it is heard on the other, and cuts nothing short
  player.lastMoveAt = -Infinity;
  const letters = [100, 167, 233, 300, 433, 500];
  assert.strictEqual(await player.type(letters, { volume: 1 }), 0);
  const typing = player.lasts.key;
  assert.strictEqual(player.last, typing);
  assert.strictEqual(typing.letters, 6);
  assert.ok(/typing-\d\.wav$/.test(typing.file) && fs.existsSync(typing.file));
  assert.ok(Math.abs(wavInfo(fs.readFileSync(typing.file)).seconds - typing.seconds) < 1e-6);
  assert.ok(Math.abs(wavPeak(fs.readFileSync(typing.file)) / wavPeak(fs.readFileSync(soundFile('key'))) - MIX.key) < 0.01, 'letters at their place in the mix');
  assert.strictEqual(await player.play('move', { volume: 1 }), 0, 'his eye is heard while he writes');
  assert.deepStrictEqual(ran, ['eye:move', 'voice:typing-0.wav', 'eye:move']);
  assert.ok(player.outranked(2), 'and his writing goes on');
  assert.strictEqual(player.lasts.key, typing);
  assert.deepStrictEqual(stopped, [], 'nothing was cut short');

  // cut short: his voice stops, his eye does not
  player.stopTyping();
  assert.deepStrictEqual(stopped, ['voice']);
  assert.ok(!player.outranked(1));

  // switching on comes first: the writing that follows waits for it and loses the letters it missed
  player.lastMoveAt = -Infinity;
  await player.play('powerOn', { volume: 1 });
  const seconds = wavInfo(fs.readFileSync(soundFile('powerOn'))).seconds;
  const started = Date.now();
  const typed = player.type([100, 300, seconds * 1000 + 200, seconds * 1000 + 400], { volume: 1 });
  assert.strictEqual(await player.play('move', { volume: 1 }), null, 'his eye keeps out of the switch-on sound');
  assert.strictEqual(await typed, 0);
  const waited = Date.now() - started;
  assert.ok(waited >= seconds * 1000 - 60 && waited < seconds * 1000 + 400, 'waited ' + waited + ' ms for a sound of ' + Math.round(seconds * 1000));
  assert.strictEqual(player.last.letters, 2, 'the two letters that were still to come');
  assert.ok(Math.abs(player.last.late - waited) < 60);

  // a switch does not wait for anything, and what he was writing is dropped
  const overtaken = player.type([50, 100], { volume: 1 });
  await player.play('powerOff', { volume: 1 });
  assert.strictEqual(await overtaken, null);
  assert.strictEqual(ran[ran.length - 1], 'voice:power-off.wav', 'at full volume, the file as it is');

  // stopping everything stops both voices
  stopped.length = 0;
  player.stop();
  assert.deepStrictEqual(stopped, ['voice', 'eye']);

  // the moments may be counted from a little while ago (the message took time to arrive)
  assert.strictEqual(await player.type([30, 100, 200], { volume: 1, elapsed: 60 }), 0);
  assert.strictEqual(player.last.letters, 2, 'the first letter was already due');
  assert.ok(player.last.late >= 60 && player.last.late < 120);

  // a letter sound that is no WAV: the built-in one is used
  player.stop();
  const mine = path.join(cacheDir, 'key.mp3');
  fs.writeFileSync(mine, 'ID3 not really');
  assert.strictEqual(await player.type([0, 100], { volume: 1, file: mine }), 0);
  assert.strictEqual(player.last.source, soundFile('key'));
  assert.strictEqual(await player.type([], { volume: 1 }), null);
  assert.strictEqual(await player.type([0], { volume: 0 }), null);
  player.dispose();

  // where each sound starts a player of its own, the two voices are two processes that do not stop each other
  const other = new SoundPlayer({ mediaDir: path.join(root, 'media'), cacheDir, platform: 'linux' });
  const killed = [];
  other.children.voice = { kill: () => killed.push('voice') };
  other.children.eye = { kill: () => killed.push('eye') };
  other.stopChild('eye');
  assert.deepStrictEqual(killed, ['eye']);
  assert.ok(other.children.voice && !other.children.eye);
  other.children.voice = null;
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

test('controller: his writing and his eye are heard, from one Milton at a time', async () => {
  const config = vscode.workspace.getConfiguration('milton');
  await config.update('sound', true);
  const controller = new MiltonController(makeContext());
  const heard = [];
  controller.sounds.play = (name, opts) => {
    heard.push(name + '@' + opts.volume + '/' + opts.set);
    return Promise.resolve(0);
  };
  controller.sounds.type = (at, opts) => {
    heard.push('type' + at.length + '@' + opts.volume + '/' + opts.set);
    return Promise.resolve(0);
  };
  controller.sounds.stopTyping = () => heard.push('hush');
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  heard.length = 0;

  view.fromPage({ type: 'gesture', kind: 'blink' });
  view.fromPage({ type: 'typing', at: [90, 157, 223] });
  view.fromPage({ type: 'typing', stop: true });
  assert.deepStrictEqual(heard, ['move@0.09/game', 'type3@0.09/game', 'hush']);

  // a second Milton blinks and writes for itself; once its screen has come on, only the first one in sight is heard
  heard.length = 0;
  const panel = controller.openPanel();
  panel.fromPage({ type: 'ready' });
  assert.deepStrictEqual(heard, ['powerOn@0.09/game']);
  heard.length = 0;
  panel.fromPage({ type: 'gesture', kind: 'blink' });
  panel.fromPage({ type: 'typing', at: [90] });
  assert.deepStrictEqual(heard, []);
  view.visible = false;
  view.onDidChangeVisibility.fire();
  panel.fromPage({ type: 'gesture', kind: 'mood' });
  assert.deepStrictEqual(heard, ['powerOff@0.09/game', 'move@0.09/game'], 'the first is heard going off, and the one left in sight takes over');
  view.visible = true;

  // each kind has its own volume, and its own way of being silent
  heard.length = 0;
  await config.update('movementVolume', 50);
  await config.update('typingVolume', 0);
  await config.update('gameSounds', false);
  view.fromPage({ type: 'gesture', kind: 'blink' });
  view.fromPage({ type: 'typing', at: [90, 157] });
  assert.deepStrictEqual(heard, ['move@0.045/synth']);
  await config.update('typingVolume', 200);
  view.fromPage({ type: 'typing', at: [90, 157] });
  assert.strictEqual(heard[1], 'type2@0.18/synth');
  view.fromPage({ type: 'typing', at: 'nonsense' });
  assert.strictEqual(heard.length, 2);
  // the page says when it sent the moments; the time the message took is taken off them
  let took = null;
  const type = controller.sounds.type;
  controller.sounds.type = (at, opts) => {
    took = opts.elapsed;
    return Promise.resolve(0);
  };
  view.fromPage({ type: 'typing', at: [90, 157], sent: Date.now() - 40 });
  assert.ok(took >= 40 && took < 200, 'elapsed: ' + took);
  controller.sounds.type = type;

  // with nobody in sight, what he was writing falls silent (the panel, closed, is heard going off)
  heard.length = 0;
  panel.onDidDispose.fire();
  view.visible = false;
  view.onDidChangeVisibility.fire();
  assert.deepStrictEqual(heard, ['powerOff@0.09/synth', 'hush']);
  view.fromPage({ type: 'gesture', kind: 'blink' });
  assert.deepStrictEqual(heard, ['powerOff@0.09/synth', 'hush'], 'and a hidden Milton makes no sound');
  view.visible = true;

  // switched off, or with sounds turned off, nothing
  heard.length = 0;
  await config.update('sound', false);
  view.fromPage({ type: 'gesture', kind: 'blink' });
  view.fromPage({ type: 'typing', at: [90] });
  assert.deepStrictEqual(heard, []);
  await config.update('sound', true);
  await vscode.commands.executeCommand('milton.powerOff');
  heard.length = 0;
  view.fromPage({ type: 'gesture', kind: 'blink' });
  assert.deepStrictEqual(heard, []);

  for (const key of ['movementVolume', 'typingVolume', 'gameSounds']) await config.update(key, undefined);
  await config.update('sound', false);
  controller.dispose();
});

test('controller: a sound file of the user replaces the built-in one', async () => {
  const config = vscode.workspace.getConfiguration('milton');
  await config.update('sound', true);
  await config.update('soundFiles', { powerOn: '~/milton/on.wav' });
  const controller = new MiltonController(makeContext());
  const asked = [];
  controller.sounds.play = (name, opts) => {
    asked.push(Object.assign({ name }, opts));
    return Promise.resolve(0);
  };
  const view = makeWebviewHost();
  controller.resolveWebviewView(view);
  view.fromPage({ type: 'ready' });
  assert.strictEqual(asked.length, 1);
  assert.strictEqual(asked[0].file, path.join(os.homedir(), 'milton', 'on.wav'), 'a leading ~ is the home folder');
  view.fromPage({ type: 'power', on: false });
  assert.strictEqual(asked[1].name, 'powerOff');
  assert.strictEqual(asked[1].file, '', 'no file given for this one: the built-in sound');
  // hidden, there is nothing to hear switching off
  view.fromPage({ type: 'power', on: true });
  view.visible = false;
  view.fromPage({ type: 'power', on: false });
  assert.strictEqual(asked.length, 3);
  await config.update('soundFiles', undefined);
  await config.update('sound', false);
  controller.dispose();
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log('  ok   ' + name);
    } catch (err) {
      failed++;
      console.log('  FAIL ' + name + '\n       ' + String((err && err.stack) || err).split('\n').join('\n       '));
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed` + (pretend ? ' (as ' + process.platform + ')' : ''));
  process.exit(failed ? 1 : 0);
})();

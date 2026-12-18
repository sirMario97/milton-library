/*
 * Measures how Milton behaves over time, which a still photograph cannot
 * show: how long a blink takes, how his attention is shared out, when he
 * sleeps and wakes, what the power switch does.
 *
 * Open behaviour.html in a browser, or let a headless one print the result:
 *   chrome --headless=new --virtual-time-budget=20000 --dump-dom behaviour.html
 * The simulation clock is driven by hand, so half an hour takes a second.
 * Not shipped with the extension (see .vscodeignore).
 */
(function () {
  'use strict';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main);
  else main();

  function main() {
    const D = globalThis.MiltonDebug;
    const posted = window.__posted;
    const out = document.getElementById('out');
    const results = {};
    const checks = [];
    const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) });
    const near = (value, target, tolerance) => Math.abs(value - target) <= tolerance;
    const DT = 1 / 30;

    D.freeze();
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    const moveMouse = (x, y) =>
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, screenX: 300 + x, screenY: 200 + y }));
    const leave = () => document.documentElement.dispatchEvent(new MouseEvent('mouseleave', { clientX: w + 2, clientY: h / 2 }));

    function restart(config, seed) {
      posted.length = 0;
      D.seed(seed || 11);
      D.message({ type: 'rest', on: false });
      D.message({ type: 'pointerOff' });
      leave();
      D.message({ type: 'config', config: Object.assign({ eyeStyle: 'ascii', sleepAfter: 300, sleepFor: 300, tracking: false }, config) });
      D.startBoot({ quick: true });
      D.advance(2);
    }

    /* ---------------------------------------------------------- blinking */
    {
      restart({ sleepAfter: 0 }, 5);
      // one blink, timed finely
      D.blink.next = 1e9;
      D.advance(0.5);
      D.blinkNow();
      let shut = 0;
      let total = 0;
      const fine = 1 / 1000;
      for (let i = 0; i < 2000 && D.blink.phase !== 'idle'; i++) {
        D.step(fine);
        total += fine;
        if (D.eye.k < 0.02) shut += fine;
      }
      const expected = D.BLINK.close + D.BLINK.shut + D.BLINK.open;
      // many blinks: none may follow another at once
      D.blink.next = 0;
      const starts = [];
      let was = 'idle';
      for (let t = 0; t < 600; t += DT) {
        D.step(DT);
        if (was === 'idle' && D.blink.phase !== 'idle') starts.push(D.time);
        was = D.blink.phase;
      }
      let gap = Infinity;
      for (let i = 1; i < starts.length; i++) gap = Math.min(gap, starts[i] - starts[i - 1]);
      const perMinute = starts.length / 10;
      results.blink = { seconds: +total.toFixed(3), before: 0.23, slower: +(1 - 0.23 / total).toFixed(2), perMinute, perMinuteAtFirst: 15.9, perMinuteThen: 7.8, shortestGap: +gap.toFixed(2) };
      check('a blink takes about 0.33 s, 30% slower than the 0.23 s it used to', near(total, expected, 0.01) && near(0.23 / total, 0.7, 0.02), total.toFixed(3));
      check('at rest he blinks three or four times a minute (it was 16 at first, then 8)', perMinute >= 2.8 && perMinute <= 4.2, perMinute);
      check('never two blinks close together: at least 10 s from one to the next', gap >= 10, gap.toFixed(2));
    }

    /* --------------------------------------------------------- attention */
    function attentionRun(tracking, seconds, seed) {
      restart({ tracking, sleepAfter: 0 }, seed);
      const scale = 2;
      const ox = 640;
      const oy = 300;
      if (tracking) {
        // teach the mapping, as a pointer crossing the panel would
        for (let i = 0; i <= 12; i++) {
          const x = w * (0.1 + (0.8 * i) / 12);
          const y = h * (0.2 + (0.5 * i) / 12);
          moveMouse(x, y);
          D.message({ type: 'pointer', x: ox + x * scale, y: oy + y * scale });
          D.advance(0.03);
        }
        leave();
      }
      let follow = 0;
      let onTarget = 0;
      let steps = 0;
      let next = 0;
      let blinks = 0;
      let lids = 'idle';
      let target = { x: 0, y: 0 };
      for (let t = 0; t < seconds; t += DT) {
        if (t >= next) {
          // something happens five times a second, somewhere off to the right
          next = t + 0.2;
          const a = t * 0.7;
          if (tracking) {
            target = { x: w + 500 + 300 * Math.cos(a), y: h / 2 + 400 * Math.sin(a * 1.3) };
            D.message({ type: 'pointer', x: ox + target.x * scale, y: oy + target.y * scale });
          } else {
            D.message({ type: 'hint', u: 0.5 + 0.4 * Math.cos(a), v: 0.5 + 0.45 * Math.sin(a * 1.3) });
          }
        }
        D.step(DT);
        steps++;
        if (lids === 'idle' && D.blink.phase !== 'idle') blinks++;
        lids = D.blink.phase;
        if (D.following) follow++;
        if (tracking) {
          const g = D.gazeAt(target.x, target.y);
          if (Math.hypot(D.eye.gx - g.x, D.eye.gy - g.y) < 0.02) onTarget++;
        }
      }
      return {
        blinksPerMinute: +((blinks * 60) / seconds).toFixed(1),
        follow: +(follow / steps).toFixed(3),
        onPointer: tracking ? +(onTarget / steps).toFixed(3) : undefined,
        mapping: tracking ? { a: +D.far.a.toFixed(3), bx: Math.round(D.far.bx), by: Math.round(D.far.by), ready: D.far.ready, rough: D.far.rough } : undefined,
      };
    }
    {
      const on = attentionRun(true, 3600, 21);
      const off = attentionRun(false, 3600, 22);
      results.attention = { trackingOn: on, trackingOff: off };
      check('whole-screen tracking on: follows about 80% of the time', near(on.follow, 0.8, 0.06), on.follow);
      check('and for that 80% his gaze is on the pointer', near(on.onPointer, on.follow, 0.03), on.onPointer);
      check('tracking off: follows about 20% of the time, wanders the rest', near(off.follow, 0.2, 0.06), off.follow);
      check('with things going on he still blinks under 5 times a minute (it was about 10)', on.blinksPerMinute < 5 && off.blinksPerMinute < 5, on.blinksPerMinute + ' / ' + off.blinksPerMinute);
    }

    /* ----------------------------------- before anything was calibrated */
    {
      window.__state = undefined; // forget the mapping the previous run measured
      restart({ tracking: true, sleepAfter: 0 }, 3);
      D.attention.mode = 'follow';
      D.attention.until = D.time + 60;
      // screenX/screenY of this window are known; a pointer far to its right must turn the eye right
      D.message({ type: 'pointer', x: (window.screenX + 3000) * devicePixelRatio, y: (window.screenY + 300) * devicePixelRatio });
      D.advance(0.5);
      const right = D.eye.gx;
      D.message({ type: 'pointer', x: (window.screenX - 3000) * devicePixelRatio, y: (window.screenY + 300) * devicePixelRatio });
      D.advance(0.5);
      results.uncalibrated = { right: +right.toFixed(2), left: +D.eye.gx.toFixed(2), rough: D.far.rough, ready: D.far.ready };
      check('before calibration he still turns towards the pointer', right > 0.6 && D.eye.gx < -0.6 && D.far.rough && !D.far.ready, right.toFixed(2) + ' / ' + D.eye.gx.toFixed(2));
    }

    /* ------------------------------------------------- events in the window */
    {
      restart({ sleepAfter: 0 }, 9);
      D.attention.mode = 'wander';
      D.attention.until = D.time + 60;
      D.message({ type: 'attend', where: 'panel', grab: true }); // a build started
      D.advance(0.6);
      const grabbed = D.following;
      const down = D.eye.gy;
      D.message({ type: 'attend', where: 'top', grab: true }); // a debug session
      D.advance(0.6);
      const up = D.eye.gy;
      D.advance(6);
      results.events = { panel: +down.toFixed(2), top: +up.toFixed(2), afterwards: D.following ? 'following' : 'wandering' };
      check('a build starting pulls his gaze down to the panel even while wandering', grabbed && down > 0.3, down.toFixed(2));
      check('a debug session pulls it up to the toolbar', up < -0.3, up.toFixed(2));
      check('and then he goes back to what he was doing', !D.following);
    }

    /* -------------------------------------------------------------- sleep */
    {
      restart({ sleepAfter: 300, sleepFor: 300 }, 4);
      posted.length = 0;
      const t0 = D.time;
      const log = [];
      let was = D.asleep;
      const run = (seconds) => {
        for (let t = 0; t < seconds; t += DT) {
          D.step(DT);
          if (D.asleep !== was) {
            was = D.asleep;
            log.push((was ? 'asleep' : 'awake') + '@' + Math.round(D.time - t0));
          }
        }
      };
      run(1700); // nobody there for 28 minutes
      const alone = log.slice();
      const selfWakes = posted.filter((m) => m.type === 'woke' && m.self).length;
      // from the moment he dozes off the host hears of one nap, and of nothing to make heard
      const sinceDozing = posted.slice(posted.findIndex((m) => m.type === 'dozed'));
      const naps = sinceDozing.filter((m) => m.type === 'dozed').length;
      const heardAlone = sinceDozing.filter((m) => m.type === 'gesture').length;
      const closing = posted[posted.findIndex((m) => m.type === 'dozed') - 1];
      const slowClock = D.dozing;
      D.message({ type: 'hint', u: 0.5, v: 0.5 }); // someone types
      run(1);
      const wakings = posted.filter((m) => m.type === 'woke' && !m.self);
      const woken = wakings.length;
      const frames = !D.dozing;
      run(330); // and goes away again
      const after = log.slice(alone.length);
      // each entry must be the expected state within a few seconds of the expected time
      const matches = (entries, expected) =>
        entries.length === expected.length &&
        entries.every((entry, i) => {
          const [state, at] = entry.split('@');
          return state === expected[i][0] && Math.abs(Number(at) - expected[i][1]) <= 3;
        });
      // somebody turns up while he is having a look around: he stays up, and the host is told
      restart({ sleepAfter: 300, sleepFor: 300 }, 4);
      D.advance(604);
      const looking = D.stirring && !D.asleep && D.eye.awake > 0.5;
      posted.length = 0;
      D.message({ type: 'activity' });
      D.advance(30);
      const stayedUp = !D.asleep && !D.stirring && posted.filter((m) => m.type === 'woke' && !m.self).length === 1;

      // A build ends with nobody there. It is not a sign of life: he opens his
      // eye, looks at it, says what he has to say without a sound, and shuts it again.
      D.advance(300);
      const downAgain = D.asleep;
      posted.length = 0;
      D.message({ type: 'attend', where: 'panel', grab: true });
      D.advance(1.5);
      const p = D.focusPoint();
      const g = D.gazeAt(p.x, p.y);
      const looks = !D.asleep && D.stirring && Math.hypot(D.eye.ox - g.x, D.eye.oy - g.y) < 0.2;
      D.message({ type: 'say', text: 'Exit code 1.', mood: 'amused' });
      D.advance(1.5);
      const saying = !D.asleep && D.speech.phase === 'hold';
      let said = 0;
      for (; said < 40 && !D.asleep; said += DT) D.step(DT);
      const quiet = !posted.some((m) => m.type === 'typing' || m.type === 'gesture' || m.type === 'dozed' || (m.type === 'woke' && !m.self));
      const backToSleep = D.asleep && quiet;
      // and awake, such things do not keep him from dozing off
      D.message({ type: 'activity' });
      D.advance(1);
      const from = D.time;
      let dozedAfter = 0;
      for (let t = 0; t < 400 && !D.asleep; t += DT) {
        if (Math.floor(t / 20) !== Math.floor((t - DT) / 20)) D.message({ type: 'attend', where: 'panel' });
        D.step(DT);
        dozedAfter = D.time - from;
      }

      results.sleep = { alone, then: after, selfWakes, woken, napped: wakings.map((m) => Math.round(m.napped)), saidInHisSleepFor: +said.toFixed(1) };
      check(
        'with nobody there: asleep after 5 min; every 5 min he opens his eye for 10 s, and shuts it again',
        matches(alone, [['asleep', 300], ['awake', 600], ['asleep', 610], ['awake', 910], ['asleep', 920], ['awake', 1220], ['asleep', 1230], ['awake', 1530], ['asleep', 1540]]),
        alone.join(' ')
      );
      check('all of it is one nap to the host, and silent once his eye has closed', naps === 1 && heardAlone === 0 && closing && closing.kind === 'sleep' && selfWakes === 4, [naps, heardAlone, closing && closing.kind, selfWakes].join(' / '));
      check('asleep, he looks at the clock four times a second and not at every frame', slowClock && frames && D.DOZE_TICK === 250);
      check('activity wakes him at once and is reported with the length of the whole nap; five idle minutes later he sleeps again', matches(after, [['awake', 1700], ['asleep', 2000]]) && woken === 1 && near(wakings[0].napped, 1400, 3), after.join(' ') + ' / ' + wakings.map((m) => Math.round(m.napped)));
      check('somebody turning up while he has a look around keeps him up', looking && stayedUp, looking + ' ' + stayedUp);
      check('a build ending in his sleep: he looks, says his piece without a sound, and sleeps on', downAgain && looks && saying && backToSleep && said > 3, [downAgain, looks, saying, backToSleep, said.toFixed(1)].join(' '));
      check('things that happen by themselves do not keep him awake: five minutes after the last sign of life he dozes off', D.asleep && near(dozedAfter, 300, 3), dozedAfter.toFixed(0));
    }

    /* ------------------------------------------- a window nobody is at */
    {
      // The host says when the window goes to the background and when it
      // comes back. In between he rests: his eye shut, and not a sound.
      const gestures = () => posted.filter((m) => m.type === 'gesture').map((m) => m.kind).join(',');
      const of = (type) => posted.filter((m) => m.type === type);
      restart({ sleepAfter: 300, sleepFor: 300, tracking: true }, 21);
      D.advance(3);
      posted.length = 0;
      D.message({ type: 'rest', on: true });
      D.advance(3);
      const shut = D.asleep && D.resting && D.eye.awake < 0.05 && D.dozing;
      const silently = gestures() === '' && of('dozed').length === 1;

      // nothing that moves wakes him, and he does not stir by himself
      moveMouse(w / 2, h / 2);
      D.message({ type: 'pointer', x: 500, y: 400 });
      D.message({ type: 'pointer', x: 900, y: 650 });
      D.message({ type: 'hint', u: 0.5, v: 0.5 });
      D.message({ type: 'activity' });
      D.advance(2);
      const deaf = D.asleep;
      leave();
      let stirred = false;
      for (let t = 0; t < 1300; t += DT) {
        D.step(DT);
        if (!D.asleep) stirred = true;
      }
      const still = !stirred && of('woke').length === 0 && gestures() === '';

      // the window is back
      D.message({ type: 'rest', on: false });
      D.advance(1);
      const back = !D.asleep && !D.resting && D.eye.awake > 0.9;
      const woke = of('woke');
      const told = woke.length === 1 && !woke[0].self && near(woke[0].napped, 1304, 4);
      const heardBack = gestures();

      // away for a moment only: shut and open again, and nothing to hear
      D.advance(5);
      D.blink.next = 1e9;
      posted.length = 0;
      D.message({ type: 'rest', on: true });
      D.advance(20);
      const shutAgain = D.asleep;
      D.message({ type: 'rest', on: false });
      D.advance(1);
      const moment = shutAgain && !D.asleep && gestures() === '' && of('woke').length === 1;

      // in mid-sentence: the rest of it is there at once, its sound stops, and it has its time before his eye shuts
      D.advance(5);
      D.blink.next = 1e9;
      D.say('Short enough.');
      for (let t = 0; t < 3 && D.speech.phase !== 'typing'; t += DT) D.step(DT);
      D.advance(0.3);
      const midway = D.speech.phase === 'typing' && D.speech.typed < 8;
      posted.length = 0;
      D.message({ type: 'rest', on: true });
      D.step(DT);
      const whole = D.speech.phase === 'hold' && of('typing').length === 1 && of('typing')[0].stop === true && !D.asleep;
      let read = 0;
      for (; read < 30 && !D.asleep; read += DT) D.step(DT);
      const thenShut = D.asleep && read > 2.5;

      // what he is given to say meanwhile is not written a letter at a time, nor heard
      posted.length = 0;
      D.say('Nobody is reading this.', { mood: 'skeptical' });
      for (let t = 0; t < 3 && D.speech.phase === 'wait'; t += DT) D.step(DT);
      D.step(DT);
      const unwritten = D.speech.phase === 'hold' && of('typing').length === 0 && of('gesture').length === 0;
      D.advance(20);
      const restsAgain = D.asleep;

      // a question is not taken down: it waits on the glass, and he rests once it is gone
      D.message({ type: 'menu', id: 'q1', say: 'Is it correct?', question: 'Is it correct?', options: ['Yes', 'No'] });
      for (let t = 0; t < 20 && !D.menu.open; t += DT) D.step(DT);
      D.advance(30);
      const waits = D.menu.open && !D.asleep && !D.dozing;
      D.message({ type: 'menu', close: true });
      D.advance(3);
      const gone = !D.menu.open && D.asleep;

      // starting up in such a window: the start-up runs, and then he waits with his eye shut like any other
      posted.length = 0;
      D.startBoot({ quick: true, greeting: 'Hello.' });
      D.advance(1.5);
      const started = D.boot.phase === 'done' && D.resting;
      D.advance(12);
      const startsShut = D.asleep && of('gesture').length === 0 && !of('typing').some((m) => m.at);
      D.message({ type: 'rest', on: false });
      D.advance(1);

      results.rest = { shut, silently, deaf, still, back, napped: woke.map((m) => Math.round(m.napped)), heardBack, readFor: +read.toFixed(1) };
      check('window in the background: his eye shuts without a sound, the host is told, and his clock slows down', shut && silently, shut + ' ' + silently);
      check('there nothing wakes him (the pointer, the caret, activity), and he does not stir by himself', deaf && still, deaf + ' ' + still);
      check('window back: awake at once; after a long rest his eye opening is heard, and reported with how long it was', back && told && heardBack === 'wake', [back, told, heardBack].join(' '));
      check('gone for a moment only: shut, and open again without a sound', moment);
      check('in mid-sentence: the rest of it appears at once, its sound stops, and it has its time before his eye shuts', midway && whole && thenShut, [midway, whole, thenShut, read.toFixed(1)].join(' '));
      check('what he says meanwhile is neither written letter by letter nor heard; then he rests again', unwritten && restsAgain, unwritten + ' ' + restsAgain);
      check('a question waits on the glass; he rests once it is gone', waits && gone, waits + ' ' + gone);
      check('started in a window nobody is at, he starts up in silence and then shuts his eye', started && startsShut, started + ' ' + startsShut);
    }

    /* -------------------------------------------------------------- power */
    {
      restart({ sleepAfter: 0 }, 6);
      const L = D.layout;
      const sc = L.P / L.dpr;
      const click = (lx, ly) => {
        const ev = { clientX: L.cssLeft + lx * sc, clientY: L.cssTop + ly * sc, bubbles: true };
        document.getElementById('crt').dispatchEvent(new MouseEvent('click', ev));
      };
      const ledX = L.led.x + 1;
      const ledY = L.led.y + 1;
      posted.length = 0;
      click(ledX, ledY);
      const askedOff = posted.some((m) => m.type === 'power' && m.on === false);
      const stillOn = D.boot.phase === 'done';
      D.message({ type: 'power', on: false }); // the host agrees
      D.advance(0.2);
      const collapsing = D.boot.phase === 'shutdown' && D.power < 1 && D.power > 0;
      D.advance(0.6);
      const dark = D.boot.phase === 'off' && D.power === 0;
      posted.length = 0;
      click(L.sx + L.sw / 2, L.sy + L.sh / 2); // anywhere on the dark terminal
      const askedOn = posted.length === 1 && posted[0].type === 'power' && posted[0].on === true;
      D.message({ type: 'say', text: 'ignored while off' });
      D.advance(1);
      const silent = D.speech.phase === 'none' && D.boot.phase === 'off';
      D.startBoot({ quick: true });
      D.advance(2);
      posted.length = 0;
      click(L.sx + 6, L.sy + 6);
      results.power = { askedOff, collapsing, dark, askedOn, silent, back: D.boot.phase, pokeAfter: posted.map((m) => m.type + ':' + (m.target || '')).join(',') };
      check('clicking the light asks the host to switch off (and does nothing by itself)', askedOff && stillOn);
      check('switched off: the picture collapses, then the glass is dark', collapsing && dark);
      check('off, he says nothing; a click anywhere asks to switch back on', silent && askedOn);
      check('switched on again, a click on the case is a poke as before', D.boot.phase === 'done' && posted.some((m) => m.type === 'poke' && m.target === 'case'));
    }

    /* ------------------------------------------------------ what is heard */
    {
      // The page makes no sound itself: it tells the host what his eye does and
      // when each letter will appear, and the host plays the sounds.
      restart({ sleepAfter: 0 }, 12);
      D.blink.next = 1e9;
      const fine = 1 / 240;
      const gestures = () => posted.filter((m) => m.type === 'gesture').map((m) => m.kind).join(',');
      const typings = () => posted.filter((m) => m.type === 'typing');
      const untilTyping = () => {
        for (let t = 0; t < 3 && !typings().some((m) => m.at); t += fine) D.step(fine);
        return typings().find((m) => m.at);
      };

      posted.length = 0;
      D.blinkNow();
      D.advance(1);
      const blink = gestures();
      posted.length = 0;
      D.setMood('skeptical', 3);
      D.setMood('skeptical', 3); // the same look, held a little longer
      D.advance(0.2);
      const mood = gestures();
      D.advance(4);

      // one sentence: a blip for every letter, none for a space, each on the frame its letter appears
      posted.length = 0;
      D.say('Hello there. I am here.');
      const first = untilTyping();
      const t0 = D.time;
      const at = first ? first.at : [];
      const chars = Array.from(D.speech.lines.join(''));
      let worst = 0;
      let k = 0;
      for (let i = 0; i < chars.length; i++) {
        if (!chars[i].trim()) continue;
        const due = (at[k++] || 0) / 1000;
        while (D.time - t0 < due) D.step(fine);
        // (once the last letter is out the count is no longer kept)
        worst = Math.max(worst, Math.abs(Math.min(D.speech.typed, chars.length) - (i + 1)));
      }
      const steps = at.slice(1).map((v, i) => v - at[i]);
      const letters = chars.filter((ch) => ch.trim()).length;
      const spaces = chars.length - letters;
      D.advance(1);
      const endedQuietly = !typings().some((m) => m.stop) && D.speech.phase === 'hold';

      // cut short by another remark: the sound is cut short too, and the new one announced
      D.advance(12);
      posted.length = 0;
      D.say('One thing.');
      untilTyping();
      D.advance(0.2);
      posted.length = 0;
      D.say('Another thing.');
      const cut = posted.length && posted[0].type === 'typing' && posted[0].stop === true;
      const again = !!untilTyping();
      // switched off in mid-sentence
      posted.length = 0;
      D.message({ type: 'power', on: false });
      const offCut = typings().some((m) => m.stop);
      D.advance(1);

      // a full start: the text blips at the same pace however fast it scrolls, then the eye opens
      posted.length = 0;
      D.startBoot({ lines: ['MILTON LIBRARY ASSISTANT', 'Loading archive index... done', 'Ready.'], greeting: '' });
      D.advance(9);
      const bootTyping = typings().find((m) => m.at);
      const bootAt = bootTyping ? bootTyping.at : [];
      const expected = D.boot.lines.reduce((n, line) => n + Math.ceil(Array.from(line).length / 8), 0);
      const bootSteps = bootAt.slice(1).map((v, i) => v - bootAt[i]);
      // (up to the moment he is ready: what his eye does afterwards is another matter)
      const order = posted
        .slice(0, posted.findIndex((m) => m.type === 'booted') + 1)
        .filter((m) => m.type === 'typing' || m.type === 'gesture' || m.type === 'booted')
        .map((m) => (m.type === 'gesture' ? m.kind : m.type))
        .join(',');

      // asleep he makes no sound; dozing off and waking are gestures, unless he had hardly dozed off
      D.blink.next = 1e9;
      posted.length = 0;
      D.message({ type: 'sleep' });
      D.advance(40);
      const asleep = gestures();
      D.message({ type: 'activity' });
      D.advance(0.5);
      const shortNap = gestures();
      D.blink.next = 1e9;
      D.message({ type: 'sleep' });
      D.advance(90);
      D.message({ type: 'activity' });
      D.advance(0.5);
      const awake = gestures();

      results.heard = {
        blink,
        mood,
        letters: at.length + ' blips for ' + letters + ' letters and ' + spaces + ' spaces',
        firstAfterMs: at[0],
        stepsMs: [Math.min.apply(null, steps), Math.max.apply(null, steps)],
        worstOffsetInLetters: +worst.toFixed(3),
        boot: bootAt.length + ' blips, ' + Math.min.apply(null, bootSteps) + '-' + Math.max.apply(null, bootSteps) + ' ms apart',
        order,
      };
      check('a blink is one gesture for the host to make heard; so is a new look, once', blink === 'blink' && mood === 'mood', blink + ' / ' + mood);
      check('writing: one blip for every letter and none for a space', at.length === letters && spaces > 0, results.heard.letters);
      check('at the pace of the game: 67 ms from letter to letter, twice that across a space', near(Math.min.apply(null, steps), 67, 1) && near(Math.max.apply(null, steps), 133, 2), results.heard.stepsMs.join(' / '));
      check('each blip is due on the frame its letter appears', worst < 0.1 && near(at[0], (D.TYPE_LEAD + 1 / D.TYPE_CPS) * 1000, 1), worst.toFixed(3));
      check('a sentence that runs its course needs no stopping; one cut short stops its sound', endedQuietly && cut && again && offCut, [endedQuietly, cut, again, offCut].join(' '));
      check('the start-up text blips at that same pace, with a pause at each line end', bootAt.length === expected && Math.min.apply(null, bootSteps) >= 60, results.heard.boot + ' (expected ' + expected + ')');
      check('then the eye opens, which is a gesture, and only then is he ready', order === 'typing,wake,booted', order);
      check('asleep he is silent: dozing off and waking are the only gestures, and a nap of under a minute ends without one', asleep === 'sleep' && shortNap === 'sleep' && awake === 'sleep,sleep,wake', [asleep, shortNap, awake].join(' / '));
    }

    /* ------------------------------------------------ what he says, whole */
    {
      // A sentence is never cut into pieces: under his eye if it fits there,
      // on the whole glass if it does not, and scrolling if it fits nowhere.
      const fine = 1 / 60;
      const crt = document.getElementById('crt');
      const of = (type) => posted.filter((m) => m.type === type);
      const SHORT = 'Your query?';
      const LONG = 'You call it a draft. The parser calls it something else.';
      const LONGEST = 'Ninguna contradicción. Ninguna persona es tan coherente. Aun así, no puedo probarlo. Rango de administrador concedido.';
      const until = (done, seconds) => {
        for (let t = 0; t < seconds && !done(); t += fine) D.step(fine);
        return done();
      };
      const quiet = () => D.speech.phase === 'none';
      /** The glass as it should look with just these lines on it, against what is on it. Returns how many pixels are missing. */
      const missing = (lines, y0) => {
        const L = D.layout;
        const want = new Uint8Array(L.sw * L.sh);
        lines.forEach((line, i) => globalThis.MiltonFont.draw(want, L.sw, L.sh, 3, y0 + i * 10, line, 4));
        let n = 0;
        for (let i = 0; i < want.length; i++) if (want[i] && !L.lv[i]) n++;
        // and a letter that would fall off the right or the bottom edge is missing too
        for (const line of lines) if (3 + Array.from(line).length * globalThis.MiltonFont.ADVANCE > L.sw + 1) n += 1000;
        if (y0 + lines.length * 10 > L.sh + 1) n += 1000;
        return n;
      };
      restart({ sleepAfter: 0 }, 51);
      D.resizeTo({ w: 337, h: 199, dpr: 1 }); // a sidebar like the user's
      D.advance(0.5);
      D.blink.next = 1e9;

      // a short remark keeps his eye
      D.say(SHORT);
      until(() => D.speech.phase === 'hold', 10);
      const shortStays = !D.speech.full && !D.eyeAway && missing(D.speech.lines, D.layout.sh - D.layout.textH + 3) === 0;
      until(quiet, 20);

      // a long one takes the glass, all of it at once, with the eye gone before the first letter
      posted.length = 0;
      D.blink.next = 0;
      D.say(LONG, { mood: 'amused' });
      const started = until(() => D.speech.phase === 'typing', 3) && D.eyeAway;
      const L = D.layout;
      D.step(0.01);
      const clean = !L.lv.some((v, i) => v && Math.floor(i / L.sw) < 3); // nothing left of him at the top
      until(() => D.speech.phase === 'hold', 20);
      D.step(0.01);
      const top = Math.max(3, (L.sh - D.speech.lines.length * 10) >> 1);
      const whole = D.speech.full && D.speech.lines.join(' ') === LONG && D.speechWindow().first === 0 && missing(D.speech.lines, top) === 0;
      const lines = D.speech.lines.length;
      D.advance(3);
      const unseenSilent = of('gesture').length === 1 && of('gesture')[0].kind === 'mood' && D.blink.phase === 'idle'; // the look, as he began
      until(quiet, 20);
      D.step(0.01);
      const back = !D.eyeAway && D.eye.moodName === 'amused' && L.lv.some((v, i) => v && Math.abs(Math.floor(i / L.sw) - L.sh / 2) < 4);

      // at every size a panel can have: nothing cut, nothing gone before it could be read, and every letter heard on time
      let sizes = 0;
      let scrolled = 0;
      let cutOff = 0;
      let shortestStay = Infinity;
      let worst = 0;
      let longest = 0;
      for (const dpr of [1, 1.25, 1.5, 2]) {
        for (const [pw, ph] of [[170, 120], [200, 160], [250, 130], [300, 110], [300, 150], [337, 199], [300, 300], [600, 500]]) {
          D.resizeTo({ w: pw, h: ph, dpr });
          D.advance(0.4);
          for (const text of [SHORT, LONG, LONGEST]) {
            sizes++;
            posted.length = 0;
            D.say(text);
            until(() => D.speech.phase === 'typing', 3);
            const t0 = D.time;
            const at = of('typing')[0].at;
            const s = D.speech;
            if (s.lines.join('').replace(/ /g, '') !== text.replace(/ /g, '')) cutOff++;
            const finished = []; // when the last letter of each line was written
            const ends = s.lines.map((line, i) => s.lines.slice(0, i + 1).join('').length);
            let gone = 0; // lines pushed off the top so far
            let heard = 0;
            let letters = 0; // seen so far, leaving out the spaces
            const solid = s.lines.join('');
            let counted = 0;
            while (s.phase === 'typing' && D.time - t0 < 60) {
              D.step(fine);
              const v = D.speechWindow();
              ends.forEach((end, i) => {
                if (finished[i] === undefined && s.typed >= end - 1e-6) finished[i] = D.time;
              });
              for (; gone < v.first; gone++) shortestStay = Math.min(shortestStay, D.time - finished[gone]);
              const shown = Math.min(solid.length, Math.floor(s.typed === Infinity ? solid.length : s.typed + 1e-6));
              while (counted < shown) if (solid[counted++].trim()) letters++;
              while (heard < at.length && at[heard] / 1000 <= D.time - t0 + 1e-6) heard++;
              worst = Math.max(worst, Math.abs(heard - letters));
            }
            if (gone) scrolled++;
            longest = Math.max(longest, D.time - t0);
            const v = D.speechWindow();
            const rows = s.full ? D.layout.bootRows : D.layout.rows;
            D.step(0.01);
            const y0 = s.full ? Math.max(3, (D.layout.sh - Math.min(s.lines.length, rows) * 10) >> 1) : D.layout.sh - D.layout.textH + 3;
            if (v.cur !== s.lines.length - 1 || missing(s.lines.slice(v.first), y0)) cutOff++;
            until(quiet, 20);
          }
        }
      }

      // he finishes his sentence: a click hurries it, another remark waits for it
      D.resizeTo({ w: 337, h: 199, dpr: 1 });
      D.advance(0.5);
      const onCase = () => {
        const G = D.layout;
        const sc = G.P / G.dpr;
        crt.dispatchEvent(new MouseEvent('click', { clientX: G.cssLeft + (G.mx + 2) * sc, clientY: G.cssTop + (G.my + 2) * sc, bubbles: true }));
      };
      D.message({ type: 'say', text: LONG });
      until(() => D.speech.typed > 10, 5);
      posted.length = 0;
      onCase();
      const hurried = D.speech.phase === 'hold' && D.speech.text === LONG && of('poke').length === 0 && of('typing').some((m) => m.stop);
      onCase();
      const thenAnswers = of('poke').length === 1;
      until(quiet, 20);
      D.message({ type: 'say', text: LONG });
      until(() => D.speech.typed > 10, 5);
      D.message({ type: 'say', text: SHORT });
      const goesOn = D.speech.text === LONG && until(() => D.speech.phase === 'hold', 20) && D.speech.text === LONG;
      const held = D.time;
      const waited = until(() => D.speech.text === SHORT, 10) && D.time - held > 2;
      until(quiet, 20);

      // the panel changes size in mid-sentence
      D.message({ type: 'say', text: LONG });
      until(() => D.speech.typed > 10, 5);
      D.resizeTo({ w: 300, h: 300, dpr: 1 });
      D.advance(0.5);
      const relaid = D.speech.phase === 'hold' && D.speech.lines.join(' ') === LONG;
      until(quiet, 20);

      // a question there is no room for above its answers can be asked for again
      D.resizeTo({ w: 300, h: 150, dpr: 1 });
      D.advance(0.5);
      const question = 'The tests passed and it failed anyway. Were the tests wrong?';
      let peeked = false;
      D.message({ type: 'menu', id: 'again', say: question, question, options: ['Yes', 'No', 'It depends'] });
      until(() => D.speech.phase === 'typing', 5);
      until(() => {
        peeked = peeked || !(D.eyeAway || D.menu.open);
        return D.menu.open;
      }, 40);
      const outOfSight = D.menu.unseen && D.menu.rows.every((row) => row.option >= 0);
      onCase();
      const asksAgain = !D.menu.open && D.speech.text === question && until(() => D.menu.open, 40) && D.menu.id === 'again' && D.menu.options.length === 3;
      D.message({ type: 'menu', close: true });
      // (and one that is in sight is not)
      D.resizeTo({ w: 337, h: 199, dpr: 1 });
      D.advance(0.5);
      D.message({ type: 'menu', id: 'seen', question: 'Do you write comments?', options: ['Yes', 'No'] });
      D.advance(0.1);
      const inSight = D.menu.open && !D.menu.unseen && D.menu.rows[0].dim;
      onCase();
      const stays = D.menu.open;
      D.message({ type: 'menu', close: true });
      D.resizeTo(null);
      D.advance(1);

      results.whole = { screen: L.bootCols + ' x ' + L.bootRows, lines, sizes, scrolled, shortestStay: +shortestStay.toFixed(2), worst, longestSeconds: +longest.toFixed(1) };
      check('a short remark is written under his eye', shortStays);
      check('one that does not fit there has the whole glass, all of it at once, and his eye is gone before the first letter', started && clean && whole, [started, clean, whole].join(' ') + ', ' + lines + ' lines on ' + results.whole.screen);
      check('an eye that is not on the glass neither blinks nor is heard, and comes back with the look he said it with', unseenSilent && back, [unseenSilent, back].join(' '));
      check('at every size of panel every letter is written and none is cut off', cutOff === 0, cutOff + ' of ' + sizes);
      check('when it has to scroll, a finished line stays for 4 s or more', scrolled > 10 && shortestStay >= D.LINE_STAY - 0.05, shortestStay.toFixed(2) + ' s at the least, in ' + scrolled + ' that scrolled');
      check('and the blips keep step with the letters all the same', worst <= 1, worst);
      check('clicked in mid-sentence he finishes it at once; clicked again he answers', hurried && thenAnswers, [hurried, thenAnswers].join(' '));
      check('another remark waits until he has finished this one and it could be read', goesOn && waited, [goesOn, waited].join(' '));
      check('a panel that changes size in mid-sentence loses none of it', relaid);
      check('the answers follow the question without his eye coming in between', !peeked);
      check('a question out of sight is asked again with a click that is no answer; one in sight is not', outOfSight && asksAgain && inSight && stays, [outOfSight, asksAgain, inSight, stays].join(' '));
    }

    /* ------------------------------------------------------ being answered */
    {
      // The host can put a question: he says it, and then lines to pick an
      // answer from take the glass. The one picked is typed in key by key, as
      // if by hand, and sent.
      const panel = (pw, ph) => ({ w: pw, h: ph, dpr: 1 });
      const fine = 1 / 60;
      const crt = document.getElementById('crt');
      const key = (name) => window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
      const of = (type) => posted.filter((m) => m.type === type);
      restart({ sleepAfter: 20, sleepFor: 0 }, 41);
      D.resizeTo(panel(337, 199)); // a sidebar like the user's
      D.advance(0.5);
      D.blink.next = 1e9;

      posted.length = 0;
      D.message({ type: 'menu', id: 'q1', say: 'Is it correct?', question: 'Is it correct?', mood: 'skeptical', options: ['Yes', 'No', 'It depends'] });
      D.step(fine);
      const saysFirst = D.speech.phase !== 'none' && !D.menu.open && of('menuShown').length === 0;
      for (let t = 0; t < 20 && !D.menu.open; t += fine) D.step(fine);
      const up = D.menu.open && D.speech.phase === 'none' && of('menuShown').length === 1 && of('menuShown')[0].id === 'q1';
      const L = D.layout;
      const fits = D.menu.rows.length <= L.bootRows && D.menu.rows.every((row) => Array.from(row.text).length <= L.bootCols);
      const numbered = D.menu.rows.filter((row) => row.option >= 0).map((row) => row.text).join('|');

      // while they are up he neither blinks nor dozes, nothing leaks, and nothing else is said
      D.blink.next = 0;
      D.advance(25);
      D.message({ type: 'say', text: 'Not now.' });
      D.step(fine);
      const patient = D.menu.open && !D.asleep && D.blink.phase === 'idle' && D.showFragment(0) === false && D.speech.phase === 'none';

      // pointing at an answer lights it; a click picks it
      const sc = L.P / L.dpr;
      const top = Math.max(3, (L.sh - D.menu.rows.length * 10) >> 1);
      const over = (option) => {
        const row = D.menu.rows.findIndex((r) => r.option === option);
        return { clientX: L.cssLeft + (L.sx + 20) * sc, clientY: L.cssTop + (L.sy + top + row * 10 + 4) * sc, screenX: 500, screenY: 500, bubbles: true };
      };
      window.dispatchEvent(new MouseEvent('mousemove', over(1)));
      const lit = D.menu.hover === 1;
      posted.length = 0;
      crt.dispatchEvent(new MouseEvent('click', over(2)));
      const picked = of('picked')[0] || { at: [] };
      const letters = 'It depends'.length;
      const pickedOk = picked.id === 'q1' && picked.choice === 2 && picked.at.length === letters + 1 && of('answer').length === 0 && of('poke').length === 0;
      // ... and is typed in: a key at a time, unevenly, then the key that sends it
      const gaps = picked.at.slice(1).map((v, i) => v - picked.at[i]);
      const typing = gaps.slice(0, -1);
      const t0 = D.time;
      let half = -1;
      for (let t = 0; t < 5 && of('answer').length === 0; t += fine) {
        D.step(fine);
        if (half < 0 && (D.time - t0) * 1000 >= picked.at[4] + 5) half = D.menu.echo ? D.menu.echo.at.filter((ms, k) => k < letters && ms / 1000 <= D.menu.echo.t).length : -2;
      }
      const took = D.time - t0;
      const answer = of('answer')[0] || {};
      const sent = answer.id === 'q1' && answer.choice === 2 && !D.menu.open && near(took, picked.at[letters] / 1000 + D.ECHO.hold, 0.04);

      // by its number; with the arrows and Enter; and the host can take the lines down
      D.message({ type: 'menu', id: 'q2', options: ['Yes', 'No'] });
      D.step(fine);
      const atOnce = D.menu.open && D.menu.rows.length === 2; // nothing to say first, and no question to show above
      posted.length = 0;
      key('2');
      const byNumber = of('picked').length === 1 && of('picked')[0].choice === 1;
      key('1');
      const once = of('picked').length === 1; // while it is being typed in, nothing else can be picked
      D.advance(3);
      D.message({ type: 'menu', id: 'q3', options: ['Yes', 'No'] });
      D.step(fine);
      key('ArrowUp');
      const fromBelow = D.menu.hover === 1;
      key('ArrowDown');
      posted.length = 0;
      key('Enter');
      const byEnter = of('picked').length === 1 && of('picked')[0].choice === 0;
      D.advance(3);
      D.message({ type: 'menu', id: 'q4', options: ['Yes', 'No'] });
      D.step(fine);
      posted.length = 0;
      D.message({ type: 'menu', close: true });
      key('1');
      const takenDown = !D.menu.open && posted.length === 0;
      // switched off with the lines up, they are gone
      D.message({ type: 'menu', id: 'q5', options: ['Yes', 'No'] });
      D.step(fine);
      D.message({ type: 'power', on: false });
      const offClears = !D.menu.open;
      D.advance(1);
      D.resizeTo(null);
      D.startBoot({ quick: true });
      D.advance(2);

      results.answered = {
        screen: L.bootCols + ' x ' + L.bootRows,
        lines: numbered,
        keysMs: picked.at.join(' '),
        gapsMs: [Math.min.apply(null, typing), Math.max.apply(null, typing)],
        typedInSeconds: +took.toFixed(2),
      };
      check('a question is said first; the answers go up when he has finished, and the host is told', saysFirst && up, [saysFirst, up].join(' '));
      check('the answers are numbered and fit the screen of a sidebar', fits && numbered === '1 Yes|2 No|3 It depends', numbered + ' on ' + results.answered.screen);
      check('while they are up he does not blink, doze, leak or say anything else', patient);
      check('pointing at an answer lights it, and a click picks it and nothing else', lit && pickedOk, [lit, pickedOk].join(' '));
      check('the answer picked is typed in key by key, unevenly like a hand, then sent', sent && half === 5 && Math.min.apply(null, typing) >= 50 && Math.max.apply(null, typing) <= 130 && Math.max.apply(null, typing) - Math.min.apply(null, typing) > 15, results.answered.gapsMs.join('-') + ' ms between keys, ' + took.toFixed(2) + ' s in all');
      check('an answer can be picked by its number, or with the arrows and Enter, and only once', atOnce && byNumber && once && fromBelow && byEnter, [atOnce, byNumber, once, fromBelow, byEnter].join(' '));
      check('the host can take the answers down, and switching off does too', takenDown && offClears, [takenDown, offClears].join(' '));
    }

    /* ------------------------------------------------- what shows through */
    {
      // Once in a long while a glitch lets a block of the Archive onto the
      // glass, some of its words readable, the rest as bytes (src/hidden.js).
      const H = window.__hidden;
      const panel = (pw, ph) => ({ w: pw, h: ph, dpr: 1 });
      /** What a reader gets by decoding the bytes and keeping the rest. */
      const decode = (lines) => {
        const parts = [];
        let bytes = [];
        const flush = () => {
          if (bytes.length) parts.push(new TextDecoder().decode(new Uint8Array(bytes)));
          bytes = [];
        };
        for (const part of [].concat(...lines)) {
          if (part.hex) bytes.push(parseInt(part.s, 16));
          else {
            flush();
            parts.push(part.s);
          }
        }
        flush();
        return parts.join(' ');
      };
      const width = (line) => line.reduce((n, part) => n + Array.from(part.s).length, 0) + line.length - 1;

      restart({ sleepAfter: 0 }, 31);
      D.resizeTo(panel(337, 199)); // a sidebar like the user's
      D.advance(0.5);
      const cols = D.layout.bootCols;
      const rows = D.layout.bootRows;

      // every sentence, in both languages, many times over: it must fit, decode to itself, and keep something to read
      let tried = 0;
      let wrong = '';
      let rotMin = 1;
      let rotMax = 0;
      let seed = 1;
      const random = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
      for (const lang of Object.keys(H.HIDDEN)) {
        for (const fragment of H.fragments(lang, true)) {
          for (let k = 0; k < 40; k++) {
            tried++;
            const lines = D.layFragment(fragment.text, !!fragment.sealed, cols, rows, random);
            const flat = lines ? [].concat(...lines) : [];
            const hex = flat.filter((part) => part.hex).length;
            const letters = Array.from(fragment.text.replace(/ /g, '')).length;
            const plain = flat.filter((part) => !part.hex).reduce((n, part) => n + Array.from(part.s).length, 0);
            if (!lines) wrong = wrong || 'does not fit: ' + fragment.text;
            else if (decode(lines) !== fragment.text) wrong = wrong || 'decodes to "' + decode(lines) + '": ' + fragment.text;
            else if (lines.length > rows || lines.some((line) => width(line) > cols)) wrong = wrong || 'overflows: ' + fragment.text;
            else if (fragment.sealed ? hex !== flat.length : !hex || hex === flat.length) wrong = wrong || 'wrong mix of bytes and words: ' + fragment.text;
            if (lines && !fragment.sealed) {
              rotMin = Math.min(rotMin, 1 - plain / letters);
              rotMax = Math.max(rotMax, 1 - plain / letters);
            }
          }
        }
      }
      const tooSmall = D.layFragment(H.HIDDEN.en[3], false, 9, 2, random);

      // on the glass: the picture tears, the block stands still in place of the eye, the picture tears, the eye is back
      D.message({ type: 'config', config: { fragments: H.fragments('es', true) } });
      D.blink.next = D.time + 1;
      const shown = D.showFragment(3);
      const tornFirst = !D.leaking && D.glitch.until > D.time;
      D.advance(D.LEAK.tear + 0.1);
      const up = D.leaking && D.leak.text === H.HIDDEN.es[3] && decode(D.leak.lines) === H.HIDDEN.es[3];
      const stillAt = D.time;
      posted.length = 0;
      D.advance(D.LEAK.hold - 0.3);
      const held = D.leaking && D.glitch.until <= stillAt && !posted.some((m) => m.type === 'gesture');
      D.advance(0.4);
      const tornLast = !D.leaking && D.glitch.until > D.time;
      D.advance(1);
      const gone = !D.leaking && !D.leak.closing && D.glitch.until <= D.time;

      // what he has to say comes first; and nothing shows while he speaks, sleeps or is off
      D.showFragment(0);
      D.advance(D.LEAK.tear + 0.1);
      D.say('Excuse me.');
      const cutShort = !D.leaking && !D.leak.closing;
      const whileSpeaking = D.showFragment(0);
      D.advance(12);
      D.message({ type: 'sleep' });
      D.advance(1);
      const whileAsleep = D.showFragment(0);
      D.message({ type: 'activity' });
      D.advance(1);
      D.message({ type: 'config', config: { crtEffects: false } });
      const withoutEffects = D.showFragment(0);
      D.message({ type: 'config', config: { crtEffects: true, fragments: [] } });
      const nothingToShow = D.showFragment();

      // left to himself for a long time: about one glitch in twenty, each sentence once before any comes again
      restart({ sleepAfter: 0 }, 32);
      D.resizeTo(panel(337, 199));
      D.advance(0.5);
      D.message({ type: 'config', config: { fragments: H.fragments('en', true) } });
      // (his glitches come 50 to 190 s apart; here each is made due as soon as the last is over)
      const ROLLS = 2000;
      const order = [];
      let blinksDuring = 0;
      let lids = 'idle';
      for (let k = 0; k < ROLLS; k++) {
        const before = D.leak.shown;
        D.glitch.nextRandom = D.time;
        for (let t = 0; t < 4; t += 0.1) {
          D.step(0.1);
          if (D.leaking && lids === 'idle' && D.blink.phase !== 'idle') blinksDuring++;
          lids = D.blink.phase;
        }
        if (D.leak.shown !== before) order.push(D.leak.text);
      }
      const leaks = order.length;
      const share = leaks / ROLLS;
      const round = H.fragments('en', true).length;
      const firstRound = new Set(order.slice(0, round)).size;
      D.resizeTo(null);
      D.advance(0.5);

      results.shows = {
        screen: cols + ' x ' + rows,
        tried,
        lettersAsBytes: [+rotMin.toFixed(2), +rotMax.toFixed(2)],
        blocks: leaks + ' in ' + ROLLS + ' glitches',
        share: +share.toFixed(3),
        // his glitches are two minutes apart on average
        aboutMinutesBetween: Math.round(2 / share),
        sealedSeen: order.filter((text) => text === H.SEALED[0]).length,
      };
      check('every hidden sentence fits a sidebar screen, in both languages, and its bytes decode back to it', !wrong && tried >= 1000, wrong || tried + ' layouts on ' + cols + ' x ' + rows);
      check('part of it can be read and part must be decoded; the two sealed ones are all bytes', !wrong && rotMin > 0.15 && rotMax < 1, rotMin.toFixed(2) + ' to ' + rotMax.toFixed(2) + ' of the letters');
      check('a screen too small for one shows none', tooSmall === null);
      check('the picture tears, the block stands still in place of his eye, the picture tears, and he is back', shown && tornFirst && up && held && tornLast && gone, [shown, tornFirst, up, held, tornLast, gone].join(' '));
      check('what he has to say comes first, and nothing shows while he speaks, sleeps or has effects off', cutShort && !whileSpeaking && !whileAsleep && !withoutEffects && !nothingToShow, [cutShort, whileSpeaking, whileAsleep, withoutEffects, nothingToShow].join(' '));
      check('about one of his glitches in twenty lets one through', near(share, D.LEAK_CHANCE, 0.015), results.shows.blocks + ', ' + (share * 100).toFixed(1) + '%');
      check('each sentence comes up once before any comes again, and he does not blink behind one', firstRound === round && blinksDuring === 0, firstRound + ' of ' + round + ' / ' + blinksDuring);
    }

    /* ------------------------------------------------ the caret on screen */
    {
      // A window like the user's: 1920 x 1032, this panel low in the left sidebar.
      window.__state = undefined;
      restart({ tracking: false, sleepAfter: 0 }, 8);
      const WIN = { w: 1920, h: 1032 };
      const at = { left: 48, top: WIN.h - h - 60 };
      D.pretend(WIN, 'view');
      const C = D.CHROME;
      const LINE = 19;
      const CHAR = 7.7;
      const GUTTER = 68;
      const follow = () => {
        D.attention.mode = 'follow';
        D.attention.until = D.time + 1e6;
      };
      const caret = (row, col, rows) =>
        D.message({ type: 'hint', u: 0.3, v: rows > 1 ? row / (rows - 1) : 0.5, row, col, rows, lineH: LINE, charW: CHAR, gutter: GUTTER, group: 0, groups: 1 });
      // where that row and column really are, in this page's coordinates
      const truth = (row, col) => ({ x: w + C.gap + GUTTER + (col + 0.5) * CHAR, y: C.title + C.tabs + C.crumbs + (row + 0.5) * LINE - at.top });
      const off = (row, col) => {
        const p = D.hintPoint();
        const t = truth(row, col);
        return Math.hypot(p.x - t.x, p.y - t.y);
      };
      const cross = () => {
        for (let i = 0; i < 5; i++) {
          const x = 40 + i * 20;
          const y = 50 + i * 10;
          window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, screenX: window.screenX + at.left + x, screenY: window.screenY + at.top + y }));
          D.advance(0.03);
        }
        leave();
      };
      follow();

      // before the mouse has ever come by, he assumes the usual place
      caret(10, 20, 48);
      const guess = off(10, 20);

      // once it has, he knows
      cross();
      const learned = D.geo.valid && near(D.geo.left, at.left, 0.5) && near(D.geo.top, at.top, 0.5);
      let worst = 0;
      for (const [row, col, rows] of [[0, 0, 48], [10, 20, 48], [47, 80, 48], [19, 3, 20], [5, 40, 25]]) {
        caret(row, col, rows);
        worst = Math.max(worst, off(row, col));
      }

      // The bottom panel is open and leaves the editor 20 rows. Typing on the
      // last of them is typing half-way up the window: above the eye, not at
      // the bottom of the window, which is where "the last row" used to send it.
      caret(19, 3, 20);
      D.advance(1.5);
      const above = truth(19, 3).y < D.eyeCentre().y;
      const looksUp = D.eye.gy;

      // after a reload he remembers where he sits
      D.advance(2.5);
      cross();
      D.pretend(WIN, 'view');
      const recalled = D.placeInWindow();
      const remembers = !!recalled && near(recalled.left, at.left, 0.5) && near(recalled.top, at.top, 0.5) && D.geo.valid;

      // A mouse left alone on the desk trembles by a pixel while one types.
      D.message({ type: 'config', config: { tracking: true } });
      follow();
      D.message({ type: 'pointer', x: 2600, y: 900 });
      D.advance(0.3);
      let strayed = 0;
      let steps = 0;
      for (let k = 0; k < 150; k++) {
        if (k % 9 === 0) caret(12, 10 + (k / 9), 48); // a key every 0.3 s
        if (k % 3 === 0) D.message({ type: 'pointer', x: 2600 + (k % 2), y: 900 + ((k >> 1) % 2) });
        D.step(DT);
        steps++;
        const p = D.hintPoint();
        const g = D.gazeAt(p.x, p.y);
        if (Math.hypot(D.eye.gx - g.x, D.eye.gy - g.y) > 0.02) strayed++;
      }
      // ... and a mouse that is really moved takes his eye, as before
      D.message({ type: 'pointer', x: 2300, y: 1400 });
      D.advance(0.2);
      const pointerAt = D.gazeAt(D.far.a * 2300 + D.far.bx, D.far.a * 1400 + D.far.by);
      const taken = Math.hypot(D.eye.gx - pointerAt.x, D.eye.gy - pointerAt.y) < 0.02;

      // and the trembling does not keep him awake
      restart({ tracking: true, sleepAfter: 300, sleepFor: 0 }, 12);
      D.message({ type: 'pointer', x: 900, y: 500 });
      for (let second = 0; second < 320; second++) {
        D.message({ type: 'pointer', x: 900 + (second % 2), y: 500 });
        D.advance(1, DT);
      }
      const dozed = D.asleep;
      D.pretend(null, '');
      window.__state = undefined;

      results.caret = { guessOffPx: Math.round(guess), learned, worstOffPx: +worst.toFixed(1), panelOpenGazeY: +looksUp.toFixed(2), remembers, strayedSteps: strayed + '/' + steps, taken, dozed };
      check('the caret is placed by row and column: within 2 px of where the editor draws it', learned && worst <= 2, worst.toFixed(1));
      check('before the mouse has come by, assuming the usual place is off by under 40 px', guess < 40, Math.round(guess));
      check('bottom panel open: the last row of the editor is above him, and he looks up', above && looksUp < -0.2, looksUp.toFixed(2));
      check('after a reload he remembers where he sits in the window', remembers);
      check('a mouse trembling by a pixel does not pull his eye off the caret', strayed === 0, strayed + '/' + steps);
      check('a mouse that really moves does', taken);
      check('and the trembling does not keep him from falling asleep', dozed);
    }

    /* ----------------------------------------------------------- resizing */
    {
      restart({ sleepAfter: 0 }, 13);
      const panel = (pw, ph) => ({ w: pw, h: ph, dpr: 1 });
      // where a layout puts the monitor on the page, in CSS px
      const wanted = (pw, ph) => {
        const g = D.chooseLayout(pw, ph, 1);
        const left = Math.floor((pw - g.W * g.P) / 2);
        return { x: left + g.mx * g.P, y: g.my * g.P, w: g.mw * g.P, kb: g.hasKb, rows: g.rows };
      };
      D.resizeTo(panel(337, 199));
      D.advance(0.5);
      const drawn = D.layout;
      const crt = document.getElementById('crt');

      // The panel is dragged smaller, a pixel a frame, through the sizes where
      // the keyboard goes and the text loses a row.
      let redrawn = 0;
      let astray = 0;
      let kinds = new Set();
      let eyeHit = true;
      for (let ph = 198; ph >= 150; ph--) {
        D.resizeTo(panel(337, ph));
        D.step(DT);
        if (D.layout !== drawn) redrawn++;
        const want = wanted(337, ph);
        kinds.add((want.kb ? 'keyboard' : 'no keyboard') + ', ' + want.rows + ' rows');
        const now = D.monitorBox();
        astray = Math.max(astray, Math.abs(now.x - want.x), Math.abs(now.y - want.y), Math.abs(now.w - want.w));
        const c = D.eyeCentre();
        if (D.hitTest({ clientX: c.x, clientY: c.y }) !== 'eye') eyeHit = false;
      }
      const styled = near(parseFloat(crt.style.left), D.layout.cssLeft, 0.01) && near(parseFloat(crt.style.width), D.monitorBox().w * (drawn.W / drawn.mw), 0.01);
      const before = D.monitorBox();
      D.advance(D.SETTLE + 0.1); // the mouse button is let go
      const after = D.monitorBox();
      const settled = D.layout !== drawn && D.layout.fit === 1;
      const hop = Math.max(Math.abs(after.x - before.x), Math.abs(after.y - before.y), Math.abs(after.w - before.w));

      // As a panel grows the monitor must never get smaller (it used to, by
      // 12 px, the moment the keyboard appeared).
      let shrinks = 0;
      let biggest = 0;
      const sweep = (sizes) => {
        let last = null;
        for (const [pw, ph] of sizes) {
          const g = D.chooseLayout(pw, ph, 1);
          if (!g) continue;
          const mon = g.mw * g.P;
          if (last !== null) {
            if (mon < last) shrinks++;
            biggest = Math.max(biggest, Math.abs(mon - last));
          }
          last = mon;
        }
      };
      sweep(Array.from({ length: 371 }, (_, i) => [150 + i, 199]));
      sweep(Array.from({ length: 341 }, (_, i) => [337, 80 + i]));
      sweep(Array.from({ length: 371 }, (_, i) => [150 + i, 330]));

      D.resizeTo(null);
      D.advance(0.5);
      results.resize = { layoutsCrossed: [...kinds], redrawnWhileDragging: redrawn, astrayPx: +astray.toFixed(2), hopOnSettlePx: +hop.toFixed(2), shrinks, biggestStepPx: biggest };
      check('while the panel is being dragged he is not drawn afresh: the picture is stretched', redrawn === 0 && kinds.size >= 3 && styled, redrawn + ' redraws across ' + kinds.size + ' layouts');
      check('stretched, the monitor is exactly where the new layout will put it', astray < 0.01, astray.toFixed(3));
      check('and a click still lands on the eye', eyeHit);
      check('once the size holds still he is drawn afresh, and the monitor does not move when he is', settled && hop < 0.01, hop.toFixed(3));
      check('as a panel grows the monitor never shrinks, and grows by 4 px at most at a time', shrinks === 0 && biggest <= 4, shrinks + ' / ' + biggest);
    }

    /* ------------------------------------------------- dragging a corner */
    {
      // What VS Code does when the corner of a pane is dragged: for every move
      // of the mouse the page is given the new width with the height from
      // before the drag, and a frame later the new height. (Measured in a real
      // window: 300x120, 300x124, 303x120, 303x128, 306x120, 306x132...)
      restart({ sleepAfter: 0 }, 14);
      const panel = (pw, ph) => ({ w: pw, h: ph, dpr: 1 });
      const same = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h));
      const wantedWidth = (pw, ph) => {
        const g = D.chooseLayout(pw, ph, 1);
        return g.mw * g.P;
      };
      /** One move of the mouse, as the page sees it. Returns how far the picture jumped between its two frames. */
      const move = (pw, ph, before) => {
        D.resizeTo(panel(pw, before));
        D.step(DT);
        const stale = D.monitorBox();
        D.resizeTo(panel(pw, ph));
        D.step(DT);
        return { flick: same(stale, D.monitorBox()), box: D.monitorBox(), stale };
      };

      // growing: 337x199 to 437x329
      D.resizeTo(panel(337, 199));
      D.advance(1.5);
      let drawn = D.layout;
      let redrawn = 0;
      let flick = 0;
      let firstFlick = 0;
      let below = 0;
      let wouldFlick = 0;
      for (let k = 1; k <= 50; k++) {
        const m = move(337 + k * 2, 199 + k * 2.6, 199);
        if (k <= 2) firstFlick = Math.max(firstFlick, m.flick);
        else flick = Math.max(flick, m.flick);
        if (D.layout !== drawn) redrawn++;
        // in the frames with the old height, anything under 199 px is not shown
        below = Math.max(below, m.box.y + m.box.h - 199);
        wouldFlick = Math.max(wouldFlick, Math.abs(wantedWidth(337 + k * 2, 199 + k * 2.6) - wantedWidth(337 + k * 2, 199)));
      }
      const held = D.layout === drawn;
      D.advance(D.FLICK_HOLD + D.SETTLE + 0.1); // the button is let go
      const grown = D.layout !== drawn && D.layout.fit === 1 && D.layout.forW === 437 && D.layout.forH === 329;

      // shrinking again, back to 337x199: now the old height is the bigger one
      drawn = D.layout;
      // (here the frame with the old height shows him as the last move left him:
      // one step behind, never back up to a bigger size)
      let bounces = 0;
      let lastWidth = D.monitorBox().w;
      let astray = 0;
      for (let k = 1; k <= 50; k++) {
        const pw = 437 - k * 2;
        const ph = 329 - k * 2.6;
        const m = move(pw, ph, 329);
        if (k > 2) {
          if (m.stale.w > lastWidth + 0.01 || m.box.w > m.stale.w + 0.01) bounces++;
          astray = Math.max(astray, Math.abs(m.box.w - wantedWidth(pw, ph)));
        }
        lastWidth = m.box.w;
        if (D.layout !== drawn) redrawn++;
      }
      D.advance(D.FLICK_HOLD + D.SETTLE + 0.1);
      const shrunk = D.layout.fit === 1 && D.layout.forW === 337 && D.layout.forH === 199;

      // An ordinary drag of one edge by an unsteady hand goes back and forth
      // by a pixel. That must not be mistaken for the above.
      D.advance(1);
      let lag = 0;
      for (const ph of [200, 201, 200, 201, 202, 201, 202, 203, 204, 206, 208, 210, 214, 218]) {
        D.resizeTo(panel(337, ph));
        D.step(DT);
        lag = Math.max(lag, Math.abs(D.monitorBox().w - wantedWidth(337, ph)));
      }
      const unsuspected = !(D.axes.h.until > D.time) && !(D.axes.w.until > D.time);

      D.resizeTo(null);
      D.advance(D.FLICK_HOLD + 0.5);
      results.corner = { flickAtFirstPx: +firstFlick.toFixed(1), flickPx: +flick.toFixed(2), wouldHaveFlickedPx: wouldFlick, pxBelowTheOldHeight: +Math.max(0, below).toFixed(1), redrawnWhileDragging: redrawn, shrinkBounces: bounces, shrinkAstrayPx: +astray.toFixed(2), waveringLagPx: +lag.toFixed(2) };
      check('corner dragged outwards: the picture is the same in the frames with the old height and the ones with the new', flick < 0.01 && wouldFlick > 60, flick.toFixed(2) + ' px (it would have jumped ' + wouldFlick + ')');
      check('and all of it fits in the old height, the only part of the page shown in every frame', below <= 0 && held, Math.max(0, below).toFixed(1));
      check('when the corner is let go he is drawn afresh for the size it was left at', grown && redrawn === 0);
      check('corner dragged inwards: he shrinks with the pane and never bounces back up', bounces === 0 && astray < 0.01 && shrunk, bounces + ' / ' + astray.toFixed(2));
      check('an unsteady hand on one edge is not taken for a corner drag', unsuspected && lag < 0.01, lag.toFixed(2));
    }

    /* -------------------------------------------------- always characters */
    {
      const sizes = [[60, 50], [80, 60], [100, 80], [120, 100], [150, 125], [180, 150], [206, 176], [220, 190], [250, 215], [300, 250], [420, 350], [600, 150], [160, 400]];
      const table = {};
      let worst = Infinity;
      for (const dpr of [1, 1.25, 1.5, 2]) {
        for (const [cw, ch] of sizes) {
          D.cfg.eyeStyle = 'ascii';
          const g = D.chooseLayout(cw, ch, dpr);
          if (!g) continue;
          const columns = Math.floor((g.hw * 2.28) / 4);
          if (dpr === 1 || dpr === 1.5) table[cw + 'x' + ch + '@' + dpr] = 'P' + g.P + ' hw' + g.hw + ' cols' + columns;
          // the smallest panels have too few device pixels for any layout to help
          if (Math.min(cw, ch * 1.2) * dpr >= 110) worst = Math.min(worst, g.hw);
        }
      }
      results.asciiEye = table;
      check('from about 110 device pixels across, the character eye gets at least 22 px of half-width (12 columns)', worst >= 22, worst);
    }

    const failed = checks.filter((c) => !c.ok).length;
    const lines = checks.map((c) => (c.ok ? '  ok   ' : '  FAIL ') + c.name + (c.detail ? '  [' + c.detail + ']' : ''));
    out.textContent = [`BEHAVIOUR ${checks.length - failed}/${checks.length} passed`].concat(lines, '', JSON.stringify(results, null, 1)).join('\n');
    document.title = failed ? 'FAILED' : 'PASSED';
  }
})();

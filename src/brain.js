'use strict';

const { LINES, format } = require('./lines');
const { QUOTES, QUOTE_SHARE } = require('./quotes');

/*
 * Decides whether Milton has something to say about an event, and what.
 *
 * A companion that comments on everything gets muted within the hour, so
 * every kind of remark has its own cooldown and odds, and there is a minimum
 * gap between unprompted remarks. Things the user does to Milton directly
 * (clicking him, running the "say something" command) always get an answer.
 */

/**
 * cooldown – seconds before the same kind of remark may come again
 * chance   – odds of speaking at "normal" chattiness
 * mood     – expression to wear while saying it
 * direct   – a reply to the user, exempt from the gap between remarks
 * glitch   – shake the picture as the line starts
 */
const EVENTS = {
  greetFirst: { cooldown: 0, chance: 1, mood: 'neutral', direct: true },
  greet: { cooldown: 0, chance: 1, mood: 'neutral', direct: true },
  greetMorning: { cooldown: 0, chance: 1, mood: 'amused', direct: true },
  greetNight: { cooldown: 0, chance: 1, mood: 'bored', direct: true },
  resume: { cooldown: 900, chance: 0.3, mood: 'bored' },
  poke: { cooldown: 1.2, chance: 1, mood: 'skeptical', direct: true },
  pokeEye: { cooldown: 1.2, chance: 1, mood: 'stern', direct: true },
  speak: { cooldown: 0, chance: 1, mood: 'neutral', direct: true, forced: true },
  saveWithErrors: { cooldown: 300, chance: 0.55, mood: 'skeptical' },
  errorsFixed: { cooldown: 300, chance: 0.6, mood: 'amused' },
  saveClean: { cooldown: 1200, chance: 0.04, mood: 'neutral' },
  manyErrors: { cooldown: 900, chance: 0.9, mood: 'alarmed', glitch: true },
  debugStart: { cooldown: 600, chance: 0.5, mood: 'curious' },
  debugEnd: { cooldown: 600, chance: 0.3, mood: 'skeptical' },
  taskFailed: { cooldown: 300, chance: 0.55, mood: 'amused' },
  taskOk: { cooldown: 900, chance: 0.12, mood: 'skeptical' },
  todo: { cooldown: 900, chance: 0.7, mood: 'skeptical' },
  bigDelete: { cooldown: 900, chance: 0.6, mood: 'amused' },
  bigPaste: { cooldown: 900, chance: 0.6, mood: 'skeptical' },
  welcomeBack: { cooldown: 900, chance: 0.9, mood: 'bored' },
  woke: { cooldown: 900, chance: 0.5, mood: 'bored' },
  lateNight: { cooldown: 6 * 3600, chance: 1, mood: 'stern' },
  longSession: { cooldown: 2 * 3600, chance: 1, mood: 'bored' },
  calibrated: { cooldown: 3600, chance: 1, mood: 'curious' },
  musing: { cooldown: 1200, chance: 1, mood: 'neutral' },
  language: { cooldown: 300, chance: 0.5, mood: 'skeptical' },
};

/**
 * odds – multiplies every chance above
 * gap  – seconds that must pass between one unprompted remark and the next,
 *        whatever they are about. Replies to a click are exempt.
 */
const CHATTINESS = {
  mute: { odds: 0, gap: Infinity },
  quiet: { odds: 0.45, gap: 600 },
  normal: { odds: 1, gap: 180 },
  chatty: { odds: 1.8, gap: 45 },
};

/**
 * Decides whether something that happened is worth a remark, picks the line,
 * and keeps the counters he quotes back at the user ("Checking user.prof...").
 */
class Brain {
  /**
   * @param {object} opts
   * @param {(line: {text: string, mood: string, glitch: boolean, event: string}) => void} opts.say
   * @param {{get: (key: string, fallback?: any) => any, update: (key: string, value: any) => any}} opts.memory
   *        persistent storage (the extension's globalState); Milton's "user.prof"
   * @param {() => string} [opts.rank] what to call the user: "guest" unless told otherwise
   * @param {() => string} [opts.login] the same as an account name, in no particular language
   * @param {() => boolean} [opts.busy] he is waiting for an answer to a question: nothing else gets said
   * @param {() => number} [opts.now] milliseconds; injectable for tests
   * @param {() => number} [opts.random]
   */
  constructor(opts) {
    this.say = opts.say;
    this.memory = opts.memory;
    this.rank = opts.rank || (() => (this.language === 'es' ? 'invitado' : 'guest'));
    this.login = opts.login || (() => 'guest');
    this.busy = opts.busy || (() => false);
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    this.language = 'en';
    this.chattiness = 'normal';
    /** answer some clicks with lines quoted from the game (see quotes.js) */
    this.gameQuotes = true;
    /** @type {Record<string, number>} last time each kind of remark was made */
    this.last = {};
    this.lastUnprompted = -Infinity;
    /** @type {Record<string, number[]>} shuffled indices still to use, per kind */
    this.bags = {};
    this.languagesSeen = new Set();
    this.profile = Object.assign({ sessions: 0, pokes: 0, todos: 0, errorSaves: 0 }, this.memory.get('milton.profile', {}));
  }

  /** Apply the settings that concern what he says: the language, how often, and whether lines from the game may come up. */
  configure({ language, chattiness, gameQuotes }) {
    if (language && LINES[language] && language !== this.language) {
      this.language = language;
      this.bags = {};
    }
    if (chattiness && CHATTINESS[chattiness]) this.chattiness = chattiness;
    if (gameQuotes !== undefined) this.gameQuotes = !!gameQuotes;
  }

  /** Add to one of the counters Milton keeps about the user. */
  count(key, by = 1) {
    this.profile[key] = (this.profile[key] || 0) + by;
    this.memory.update('milton.profile', this.profile);
    return this.profile[key];
  }

  bootLines() {
    return LINES[this.language].boot.map((line) => format(line, { login: this.login() }));
  }

  /** Forget everything counted about the user. */
  resetProfile() {
    this.profile = { sessions: 1, pokes: 0, todos: 0, errorSaves: 0 };
    this.memory.update('milton.profile', this.profile);
  }

  /** The greeting for a freshly started terminal. */
  greeting(date = new Date(this.now())) {
    const first = this.profile.sessions <= 1;
    const hour = date.getHours();
    let event = 'greet';
    if (first) event = 'greetFirst';
    else if (hour >= 5 && hour < 9 && this.random() < 0.5) event = 'greetMorning';
    else if ((hour >= 23 || hour < 5) && this.random() < 0.6) event = 'greetNight';
    return this.compose(event, {});
  }

  /**
   * Something happened. Returns the line Milton says about it, or null when
   * he keeps it to himself.
   * @param {string} event
   * @param {Record<string, string | number>} [vars]
   */
  trigger(event, vars) {
    const line = this.consider(event, vars);
    if (line) this.say(line);
    return line;
  }

  /**
   * Like trigger(), but only returns the line; the caller delivers it. The
   * cooldowns are charged either way.
   */
  consider(event, vars) {
    const spec = EVENTS[event];
    if (!spec || this.busy()) return null;
    const level = CHATTINESS[this.chattiness] || CHATTINESS.normal;
    const now = this.now();

    if (!spec.forced) {
      if (level.odds === 0) return null;
      if (now - (this.last[event] ?? -Infinity) < spec.cooldown * 1000) return null;
      if (!spec.direct) {
        if (now - this.lastUnprompted < level.gap * 1000) return null;
        if (this.random() >= spec.chance * level.odds) return null;
      }
    }
    if (event === 'language') {
      // one remark per language per session
      const id = String((vars && vars.lang) || '');
      if (this.languagesSeen.has(id)) return null;
      if (!LINES[this.language].language[id]) return null;
      this.languagesSeen.add(id);
    }

    const line = this.compose(event, vars || {});
    if (!line) return null;
    this.last[event] = now;
    if (!spec.direct) this.lastUnprompted = now;
    return line;
  }

  /** Pick and fill a line without any of the "should he speak" checks. */
  compose(event, vars) {
    const spec = EVENTS[event] || {};
    const table = LINES[this.language];
    let text;
    let quote = false;
    const quotes = QUOTES[this.language] || [];
    if (event === 'poke' && this.gameQuotes && quotes.length && this.random() < QUOTE_SHARE) {
      // a click on the terminal sometimes gets one of his lines from the game
      text = quotes[this.draw('quote', quotes.length)];
      quote = true;
    } else if (event === 'language') {
      text = table.language[String(vars.lang || '')];
    } else {
      const pool = table[event === 'speak' ? 'musing' : event];
      if (!pool || !pool.length) return null;
      text = pool[this.draw(event, pool.length)];
    }
    if (!text) return null;
    return {
      event,
      text: quote ? text : format(text, Object.assign({ rank: this.rank() }, this.profile, vars)),
      mood: spec.mood || 'neutral',
      glitch: !!spec.glitch,
      quote,
    };
  }

  /** Draw without replacement, so lines do not repeat until all were used. */
  draw(event, size) {
    let bag = this.bags[event];
    if (!bag || !bag.length) {
      bag = Array.from({ length: size }, (_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      this.bags[event] = bag;
    }
    return bag.pop();
  }
}

module.exports = { Brain, EVENTS, CHATTINESS };

'use strict';

const crypto = require('crypto');

/*
 * Who the user is to Milton.
 *
 * Everybody starts as a guest. The certification (certification.js) makes a
 * candidate of a guest and an administrator of a candidate, each part
 * opening only some days after the rank before it was reached. A founder is
 * not certified: that rank is given, with a key, and has everything.
 *
 * What a rank is good for, apart from how he addresses you, is the colour
 * of the case: each rank may choose its own and those of the ranks below.
 */

/** In the order they are reached. */
const RANKS = ['guest', 'candidate', 'admin', 'founder'];

/** The rank from which each case may be chosen. */
const CASE_RANK = { classic: 'guest', blue: 'candidate', gold: 'admin', black: 'founder' };

/**
 * Days at a rank before the next part of the certification opens. They are
 * days on the calendar, counted from the day the rank began: how often VS
 * Code was opened in between makes no difference.
 */
const PACE = { guest: 3, candidate: 5 };

/**
 * SHA-256 of the keys that make a founder, so that a key handed to somebody
 * is not in the source. (The first one is, on purpose: hidden.js gives it
 * away to whoever decodes it.) To make another: docs/DEVELOPMENT.md,
 * "Founder keys".
 */
const FOUNDER_KEYS = ['438c25404ee6ead1852317ae4501f01cba29447cbe24abeacbd88daffaddc58f'];

/** Where it is kept in the extension's global state. Kept apart from the counters so that it alone can follow the user to another machine. */
const KEY = 'milton.standing';

/** since – the day the rank began; lastDay – the last day he was in use */
const fresh = () => ({ rank: 'guest', since: '', lastDay: '', founder: false, answers: {}, declinedOn: '' });

/** A day as the user's clock has it: 2026-11-25. */
const dayOf = (date) => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');

/** Days on the calendar from one such day to another. */
function daysBetween(from, to) {
  const noon = (day) => {
    const [y, m, d] = String(day).split('-').map(Number);
    return new Date(y, m - 1, d, 12).getTime(); // noon, so that a change of the clocks does not lose a day
  };
  const n = Math.round((noon(to) - noon(from)) / 86400000);
  return Number.isFinite(n) ? n : 0;
}

const fingerprint = (key) => crypto.createHash('sha256').update(String(key).replace(/\s+/g, '').toUpperCase()).digest('hex');

/** The user's rank and what goes with it, kept in the extension's global state. */
class Standing {
  /**
   * @param {{get: (key: string, fallback?: any) => any, update: (key: string, value: any) => any}} memory the extension's globalState
   * @param {object} [opts]
   * @param {() => number} [opts.now] milliseconds; injectable for tests
   * @param {() => string | undefined} [opts.override] a rank to pretend to have, for trying things out (never in an installed extension)
   * @param {() => boolean} [opts.noWait] likewise: do not wait any days for the next part of the certification
   */
  constructor(memory, opts) {
    this.memory = memory;
    this.now = (opts && opts.now) || (() => Date.now());
    this.override = (opts && opts.override) || (() => undefined);
    this.noWait = (opts && opts.noWait) || (() => false);
    this.state = Object.assign(fresh(), memory.get(KEY, {}));
    if (!RANKS.includes(this.state.rank) || this.state.rank === 'founder') this.state.rank = 'guest';
    delete this.state.days; // (an earlier version counted days of use)
  }

  today() {
    return dayOf(new Date(this.now()));
  }

  /** Write it down. */
  save() {
    return this.memory.update(KEY, this.state);
  }

  /** The rank the certification has got him to. */
  get earned() {
    return this.state.rank;
  }

  /** The rank he is treated as. */
  get rank() {
    const pretend = this.override();
    if (RANKS.includes(pretend)) return pretend;
    return this.state.founder ? 'founder' : this.state.rank;
  }

  /** Is `rank` reached? */
  atLeast(rank) {
    return RANKS.indexOf(this.rank) >= RANKS.indexOf(rank);
  }

  /**
   * He is in use. Says whether this is the first time today, which is when
   * the day is noted (and, the very first time, when the count begins).
   */
  visit() {
    const today = this.today();
    if (this.state.lastDay === today) return false;
    this.state.lastDay = today;
    if (!this.state.since) this.state.since = today;
    this.save();
    return true;
  }

  /** Days on the calendar since the rank began. */
  get elapsed() {
    return this.state.since ? Math.max(0, daysBetween(this.state.since, this.today())) : 0;
  }

  /** The part of the certification that comes next, or null when there is none left. */
  get next() {
    return this.state.rank === 'guest' ? 'first' : this.state.rank === 'candidate' ? 'second' : null;
  }

  /** Days still to go before that part opens. */
  get daysLeft() {
    return this.next && !this.noWait() ? Math.max(0, PACE[this.state.rank] - this.elapsed) : 0;
  }

  /** May the next part be taken now? */
  get open() {
    return !!this.next && this.daysLeft === 0;
  }

  /** Was the offer turned down today? Then it is not made again until tomorrow. */
  get declinedToday() {
    return this.state.declinedOn === this.today();
  }

  /** The offer was turned down: it is not made again today. */
  decline() {
    this.state.declinedOn = this.today();
    this.save();
  }

  /**
   * A part of the certification was completed: up one rank, and the days are
   * counted afresh from today.
   * @param {Record<string, number>} [answers] what was answered, kept for the next part
   */
  promote(answers) {
    const at = RANKS.indexOf(this.state.rank);
    if (at >= RANKS.indexOf('admin')) return this.state.rank;
    this.state.rank = RANKS[at + 1];
    this.state.since = this.today();
    if (answers) this.state.answers = Object.assign({}, answers);
    this.save();
    return this.state.rank;
  }

  /** What was answered in the first part. */
  get answers() {
    return this.state.answers || {};
  }

  /** May this case be chosen? */
  allows(caseColor) {
    return !!CASE_RANK[caseColor] && this.atLeast(CASE_RANK[caseColor]);
  }

  /** The case to show for the one asked for: itself if his rank has it, the plain one if not. */
  caseFor(caseColor) {
    return this.allows(caseColor) ? caseColor : 'classic';
  }

  /** A founder's key was typed in. Says whether it was one. */
  redeem(key) {
    if (!FOUNDER_KEYS.includes(fingerprint(key))) return false;
    this.state.founder = true;
    this.save();
    return true;
  }

  /** Back to a guest nobody has heard of, as from today. */
  reset() {
    this.state = fresh();
    this.state.since = this.today();
    this.save();
  }
}

module.exports = { Standing, RANKS, CASE_RANK, PACE, FOUNDER_KEYS, KEY, fingerprint };

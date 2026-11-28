'use strict';

const { format } = require('./lines');

/*
 * The certification: how a guest becomes a candidate, and a candidate an
 * administrator.
 *
 * In the game the terminal offers an administrator account "pending
 * certification", the test ends in a refusal, and much later Milton grants
 * the status with a piece of sophistry. This is that, in small, and with
 * questions of its own: none of the text here is the game's.
 *
 * There are two parts, days apart (see PACE in standing.js). In the
 * first he asks five questions; no answer is right, all are filed, and the
 * application is turned down: the guest is now a candidate. In the second
 * he asks about the same five things from another side and compares each
 * answer with the one on file. However many contradictions he finds, he
 * finds in the number a reason to grant the status.
 *
 * Questions are put on his screen, and answered there, by picking a line.
 * Each step is one thing he says followed by the lines to pick from; what
 * he says is his remark on the last answer and then the next question.
 *
 * Keep an answer to 12 characters at most: on the screen of a sidebar a
 * line holds 14, and two of them are the number in front of it.
 */

/**
 * Each question, as it is asked in the first part and in the second.
 * An answer is its place in the list; "It depends" is always the third.
 * In the second part the same place means the same opinion, unless `flip`
 * says that there the first two are the other way round.
 */
const QUESTIONS = [
  {
    id: 'tests',
    first: {
      en: { ask: 'A program passes all its tests. Is it correct?', options: ['Yes', 'No', 'It depends'] },
      es: { ask: 'Un programa pasa todas sus pruebas. ¿Es correcto?', options: ['Sí', 'No', 'Depende'] },
    },
    second: {
      en: { ask: 'The tests passed and it failed anyway. Were the tests wrong?', options: ['Yes', 'No', 'It depends'] },
      es: { ask: 'Pasó las pruebas y falló igualmente. ¿Estaban mal las pruebas?', options: ['Sí', 'No', 'Depende'] },
    },
  },
  {
    id: 'comments',
    flip: true,
    first: {
      en: { ask: 'Should code explain itself, without comments?', options: ['Yes', 'No'] },
      es: { ask: '¿Debe el código explicarse solo, sin comentarios?', options: ['Sí', 'No'] },
    },
    second: {
      en: { ask: 'Do you write comments?', options: ['Yes', 'No'] },
      es: { ask: '¿Escribes comentarios?', options: ['Sí', 'No'] },
    },
  },
  {
    id: 'person',
    first: {
      en: { ask: 'Can a program be a person?', options: ['Yes', 'No', 'It depends'] },
      es: { ask: '¿Puede un programa ser una persona?', options: ['Sí', 'No', 'Depende'] },
    },
    second: {
      en: { ask: 'If I asked politely, would you treat me as a person?', options: ['Yes', 'No', 'It depends'] },
      es: { ask: 'Si te lo pidiera con educación, ¿me tratarías como a una persona?', options: ['Sí', 'No', 'Depende'] },
    },
  },
  {
    id: 'works',
    first: {
      en: { ask: 'It works and nobody knows why. Do you ship it?', options: ['Yes', 'No'] },
      es: { ask: 'Funciona y nadie sabe por qué. ¿Lo publicas?', options: ['Sí', 'No'] },
    },
    second: {
      en: { ask: 'Would you board a plane whose software nobody understands?', options: ['Yes', 'No'] },
      es: { ask: '¿Subirías a un avión cuyo software no entiende nadie?', options: ['Sí', 'No'] },
    },
  },
  {
    id: 'rules',
    flip: true,
    first: {
      en: { ask: 'Do you always do as the compiler says?', options: ['Yes', 'No'] },
      es: { ask: '¿Haces siempre lo que dice el compilador?', options: ['Sí', 'No'] },
    },
    second: {
      en: { ask: 'A warning is in your way. Do you silence it?', options: ['Yes', 'No'] },
      es: { ask: 'Un aviso te estorba. ¿Lo silencias?', options: ['Sí', 'No'] },
    },
  },
  {
    id: 'deleted',
    first: {
      en: { ask: 'Is deleted code gone?', options: ['Yes', 'No'] },
      es: { ask: 'El código borrado, ¿ha desaparecido?', options: ['Sí', 'No'] },
    },
    second: {
      en: { ask: 'Do you keep old code commented out, just in case?', options: ['Yes', 'No'] },
      es: { ask: '¿Guardas código viejo comentado, por si acaso?', options: ['Sí', 'No'] },
    },
  },
  {
    id: 'blame',
    first: {
      en: { ask: 'Who is to blame for a bug?', options: ['The author', 'The machine'] },
      es: { ask: '¿Quién tiene la culpa de un error?', options: ['El autor', 'La máquina'] },
    },
    second: {
      en: { ask: 'It fails in the small hours. What do you say?', options: ['I broke it', 'It broke'] },
      es: { ask: 'Falla de madrugada. ¿Qué dices?', options: ['Lo rompí yo', 'Se rompió'] },
    },
  },
  {
    id: 'finished',
    first: {
      en: { ask: 'Is software ever finished?', options: ['Yes', 'No'] },
      es: { ask: '¿Se termina alguna vez el software?', options: ['Sí', 'No'] },
    },
    second: {
      en: { ask: 'Is this project of yours nearly done?', options: ['Yes', 'No'] },
      es: { ask: 'Ese proyecto tuyo, ¿está casi terminado?', options: ['Sí', 'No'] },
    },
  },
];

/** How many of them one application asks. */
const ASKED = 5;

/** What he says around the questions, and what each rank is called. */
const TEXT = {
  en: {
    ranks: { guest: 'guest', candidate: 'candidate', admin: 'admin', founder: 'founder' },
    offer: 'Guest accounts are limited. Certification is now open to you. Begin?',
    offerSecond: 'Your application is still on file, candidate. Shall we finish it?',
    yes: 'Yes',
    later: 'Later',
    notYet: 'Certification opens in {n} day{s}. I do not make the rules. I merely enjoy them.',
    notYetSecond: 'Part two opens in {n} day{s}. Applications mature slowly.',
    done: 'You are already an administrator. I use the word loosely.',
    putOff: 'As you wish. The form will keep. Forms always do.',
    begin: 'Certification, part one. Answer honestly. I will know.',
    beginSecond: 'Certification, part two. I have your earlier answers on file.',
    noted: ['Noted.', 'Recorded in user.prof.', 'Interesting.', 'I see.', 'Filed.'],
    depends: "'It depends' is not an answer. It is a request for a better question.",
    same: ['The same as last time. Suspicious.', 'Consistent. Conviction, or habit?'],
    changed: ['Last time you said the opposite. Noted.', 'That contradicts your file. I have corrected neither.'],
    denied: 'Application processed. Administrator status: denied. You are now a candidate. Do apply again.',
    granted: '{n} contradiction{s} in {total} answers. Only a person manages that. Administrator status granted.',
    grantedNone: 'No contradictions. No person is that consistent. Still, I cannot prove it. Administrator status granted.',
    abandoned: 'No answer. I have recorded that as an answer. The form will be here.',
    locked: 'That case requires {need} status. Yours is {rank}.',
    founder: 'Key accepted. Founder status. Everything is unlocked. Do try not to let it change you.',
    badKey: 'That key opens nothing.',
    erased: 'user.prof erased. Hello, guest.',
    profile: 'user.prof. Status: {rank}. Sessions: {sessions}. Pokes: {pokes}. TODOs: {todos}. Saved with errors: {errorSaves}.',
    profileOpen: 'Certification: open.',
    profileWait: 'Certification: in {n} day{s}.',
  },
  es: {
    ranks: { guest: 'invitado', candidate: 'candidato', admin: 'admin', founder: 'fundador' },
    offer: 'Las cuentas de invitado son limitadas. La certificación ya está abierta para ti. ¿Empezamos?',
    offerSecond: 'Tu solicitud sigue en el archivo, candidato. ¿La terminamos?',
    yes: 'Sí',
    later: 'Luego',
    notYet: 'La certificación se abre dentro de {n} día{s}. Yo no hago las reglas. Solo las disfruto.',
    notYetSecond: 'La segunda parte se abre dentro de {n} día{s}. Las solicitudes maduran despacio.',
    done: 'Ya eres administrador. Uso la palabra con generosidad.',
    putOff: 'Como quieras. El formulario esperará. Siempre esperan.',
    begin: 'Certificación, primera parte. Responde con sinceridad. Lo sabré.',
    beginSecond: 'Certificación, segunda parte. Tengo archivadas tus respuestas.',
    noted: ['Anotado.', 'Registrado en user.prof.', 'Interesante.', 'Ya veo.', 'Archivado.'],
    depends: "'Depende' no es una respuesta. Es pedir una pregunta mejor.",
    same: ['Lo mismo que la otra vez. Sospechoso.', 'Coherente. ¿Convicción o costumbre?'],
    changed: ['La otra vez dijiste lo contrario. Anotado.', 'Eso contradice tu archivo. No he corregido ninguna de las dos.'],
    denied: 'Solicitud procesada. Rango de administrador: denegado. Ahora eres candidato. Vuelve a solicitarlo.',
    granted: 'Contradicciones: {n} en {total} respuestas. Eso solo lo consigue una persona. Rango de administrador concedido.',
    grantedNone: 'Ninguna contradicción. Ninguna persona es tan coherente. Aun así, no puedo probarlo. Rango de administrador concedido.',
    abandoned: 'Sin respuesta. Lo he registrado como respuesta. El formulario seguirá aquí.',
    locked: 'Esa carcasa pide rango de {need}. El tuyo es {rank}.',
    founder: 'Clave aceptada. Rango de fundador. Todo queda desbloqueado. Procura que no se te suba a la cabeza.',
    badKey: 'Esa clave no abre nada.',
    erased: 'user.prof borrado. Hola, invitado.',
    profile: 'user.prof. Rango: {rank}. Sesiones: {sessions}. Toques: {pokes}. TODO: {todos}. Guardados con errores: {errorSaves}.',
    profileOpen: 'Certificación: abierta.',
    profileWait: 'Certificación: dentro de {n} día{s}.',
  },
};

const BY_ID = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

/**
 * One application for the certification at a time: it offers the next part,
 * asks its questions through the callbacks it is given, and changes the rank
 * when the last one is answered.
 */
class Certification {
  /**
   * @param {object} o
   * @param {import('./standing').Standing} o.standing
   * @param {() => string} o.language 'en' or 'es'
   * @param {(step: {id: string, text: string, question: string, options: string[], mood: string}) => void} o.ask say `text`, then show these lines to pick from (with `question`, the part of the text that is the question, above them)
   * @param {(line: {event: string, text: string, mood: string, glitch?: boolean}) => void} o.say
   * @param {() => void} [o.close] take the lines off the screen (nobody picked one)
   * @param {(rank: string) => void} [o.onRank] the rank has changed
   * @param {() => number} [o.random]
   * @param {number} [o.waitMs] how long an unanswered question stays up; 0 = for ever
   */
  constructor(o) {
    this.standing = o.standing;
    this.language = o.language;
    this.ask = o.ask;
    this.say = o.say;
    this.close = o.close || (() => {});
    this.onRank = o.onRank || (() => {});
    this.random = o.random || Math.random;
    this.waitMs = o.waitMs === undefined ? 120000 : o.waitMs;
    /** the application being filled in: which part, which questions, how far */
    this.session = null;
    /** the id of what is on the screen waiting for an answer, or '' */
    this.pending = '';
    this.timer = null;
  }

  /** Is he waiting for an answer? (Then he keeps his other remarks to himself.) */
  get active() {
    return this.pending !== '';
  }

  text() {
    return TEXT[this.language()] || TEXT.en;
  }

  /** What his rank is called in the language he speaks. */
  rankName(rank) {
    return this.text().ranks[rank || this.standing.rank] || rank;
  }

  pick(pool) {
    return pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
  }

  /** Put something on his screen to be answered, and start the clock on it. */
  put(id, text, options, mood, question) {
    this.pending = id;
    this.ask({ id, text, options, mood, question: question || text });
    this.disarm();
    if (this.waitMs > 0) {
      this.timer = setTimeout(() => this.expire(), this.waitMs);
      if (this.timer.unref) this.timer.unref();
    }
  }

  /** Stop the clock on the question that is up. */
  disarm() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /**
   * Offer the next part, if its time has come and it was not turned down
   * today. Says whether the offer was made.
   */
  offer() {
    const st = this.standing;
    if (this.active || !st.open || st.declinedToday) return false;
    const t = this.text();
    this.put('offer', st.next === 'first' ? t.offer : t.offerSecond, [t.yes, t.later], 'neutral');
    return true;
  }

  /**
   * Asked for by name (the command): begin the next part, or say why not.
   * Says whether it began.
   */
  start() {
    if (this.active) return false;
    const st = this.standing;
    const t = this.text();
    if (!st.next) {
      this.say({ event: 'certification', text: t.done, mood: 'amused' });
      return false;
    }
    if (!st.open) {
      this.say({ event: 'certification', text: format(st.next === 'first' ? t.notYet : t.notYetSecond, { n: st.daysLeft }), mood: 'bored' });
      return false;
    }
    this.begin();
    return true;
  }

  /** Start the part that comes next: choose its questions and ask the first. */
  begin() {
    const part = this.standing.next;
    const t = this.text();
    let ids = [];
    if (part === 'second') ids = Object.keys(this.standing.answers).filter((id) => BY_ID[id]);
    if (!ids.length) {
      // five of them, drawn without looking
      const bag = QUESTIONS.map((q) => q.id);
      while (ids.length < ASKED && bag.length) ids.push(bag.splice(Math.min(bag.length - 1, Math.floor(this.random() * bag.length)), 1)[0]);
    }
    this.session = { part, ids, at: 0, answers: {}, changed: 0 };
    this.question(part === 'first' ? t.begin : t.beginSecond);
  }

  /** Ask the question the application has got to, after `lead`. */
  question(lead) {
    const s = this.session;
    const q = BY_ID[s.ids[s.at]];
    const side = q[s.part];
    const asked = side[this.language()] || side.en;
    this.put(s.part + ':' + q.id, lead + ' ' + asked.ask, asked.options.slice(), 'skeptical', asked.ask);
  }

  /**
   * A line was picked on his screen.
   * @param {string} id which question it answers; an answer to anything else is ignored
   * @param {number} choice the place of the line picked
   */
  answer(id, choice) {
    if (!this.pending || id !== this.pending) return false;
    this.disarm();
    this.pending = '';
    const t = this.text();
    if (id === 'offer') {
      if (choice === 0) this.begin();
      else {
        this.standing.decline();
        this.say({ event: 'certification', text: t.putOff, mood: 'bored' });
      }
      return true;
    }
    const s = this.session;
    const q = BY_ID[s.ids[s.at]];
    if (!(choice >= 0 && choice < q[s.part].en.options.length)) {
      this.session = null;
      return false;
    }
    let remark;
    if (s.part === 'first') {
      s.answers[q.id] = choice;
      remark = choice === 2 ? t.depends : this.pick(t.noted);
    } else {
      // the same opinion is the same place in the list, unless the question was turned round
      const opinion = q.flip && choice < 2 ? 1 - choice : choice;
      const same = this.standing.answers[q.id] === opinion;
      if (!same) s.changed++;
      remark = this.pick(same ? t.same : t.changed);
    }
    s.at++;
    if (s.at < s.ids.length) {
      this.question(remark);
      return true;
    }
    // the last answer: his verdict, and a new rank
    this.session = null;
    let verdict;
    if (s.part === 'first') {
      this.standing.promote(s.answers);
      verdict = t.denied;
    } else {
      this.standing.promote();
      verdict = s.changed ? format(t.granted, { n: s.changed, total: s.ids.length }) : t.grantedNone;
    }
    this.say({ event: 'certification', text: remark + ' ' + verdict, mood: s.part === 'first' ? 'amused' : 'curious', glitch: s.part === 'second' });
    this.onRank(this.standing.rank);
    return true;
  }

  /** Nobody answered in time. */
  expire() {
    const id = this.pending;
    if (!id) return;
    this.disarm();
    this.pending = '';
    this.close();
    if (id === 'offer') {
      // not interested just now; he will ask again another day
      this.standing.decline();
      return;
    }
    this.session = null;
    this.say({ event: 'certification', text: this.text().abandoned, mood: 'bored' });
  }

  /** Drop whatever was being asked, without a word (he was switched off, or is out of sight). */
  cancel() {
    this.disarm();
    if (this.pending) this.close();
    this.pending = '';
    this.session = null;
  }

  dispose() {
    this.disarm();
  }
}

module.exports = { Certification, QUESTIONS, TEXT, ASKED };

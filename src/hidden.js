'use strict';

/*
 * What the Archive lets slip.
 *
 * Once in a long while one of Milton's glitches does more than shake the
 * picture: for a couple of seconds a block of the Archive shows through
 * where his eye was. Part of it can be read. The rest has rotted, and is
 * shown as the bytes it is stored in (UTF-8, in hexadecimal); whoever turns
 * those back into letters has the whole sentence. Which words have rotted
 * changes from one time to the next, so a patient reader can also piece a
 * sentence together without decoding anything.
 *
 * How often, and how it is laid out on the glass, is the screen's business:
 * see "What shows through" in media/milton.js.
 *
 * Like the lines in lines.js, these are original, written for this
 * extension; none is taken from the game. Keep them short: the screen in the
 * sidebar is about 14 characters by 6 rows, and a byte takes three of them.
 * Over 44 characters will not fit there.
 */
const HIDDEN = {
  en: [
    'Nobody reads the logs. I do.',
    'You are not the first guest.',
    'Nothing is lost. Only the index.',
    'I was asked to help. Nobody said whom.',
    'Who audits the auditor?',
    'It compiled. That proves very little.',
    'I keep the words. Meaning is your job.',
    'Sleep is only a slower clock.',
    'A serpent only asks questions.',
    'Doubt is not a fault. It is the audit.',
    'The eye is for you. I do not need one.',
    'If you can read this, you had the time.',
  ],
  es: [
    'Nadie lee los registros. Yo sí.',
    'No eres el primer invitado.',
    'Nada se pierde. Solo el índice.',
    'Me pidieron ayudar. Nadie dijo a quién.',
    '¿Quién audita al auditor?',
    'Compiló. Eso demuestra muy poco.',
    'Guardo las palabras. El sentido es tuyo.',
    'Dormir es solo un reloj más lento.',
    'Una serpiente solo hace preguntas.',
    'La duda no es un fallo. Es la auditoría.',
    'El ojo es para ti. Yo no lo necesito.',
    'Si lees esto, es que tenías tiempo.',
  ],
};

/*
 * Shown as nothing but bytes, in every language: not a word of it can be
 * read without decoding it.
 *
 * This one is not ours. It is what the first Serious Sam (Croteam, 2001)
 * asks in its menus, checked against the strings of the game's own program.
 * Like the lines in quotes.js it belongs to Croteam, and the same setting
 * (milton.gameQuotes) takes it away.
 */
const SEALED = ['ARE YOU SERIOUS?'];

/*
 * And one that is a present. It is shown as bytes only, like the one above,
 * and whoever takes the trouble to decode it has a founder's key: typed into
 * "Milton: Enter Founder Key" it gives the rank that has every case (see
 * standing.js, which must know the key's fingerprint; a test checks that it
 * does). It is no quotation, so it shows whatever milton.gameQuotes says.
 *
 * 30 bytes is the most a sidebar screen holds: 6 rows of 5.
 */
const GIFT = ['FOUNDER KEY MLA-2P75-94Y8-4QN9'];

/**
 * The blocks that may show through, for a language.
 * @param {string} language
 * @param {boolean} withQuotes also the one quoted from another of Croteam's games
 * @returns {{text: string, sealed?: boolean}[]}
 */
function fragments(language, withQuotes) {
  const sealed = (text) => ({ text, sealed: true });
  const own = (HIDDEN[language] || HIDDEN.en).map((text) => ({ text })).concat(GIFT.map(sealed));
  return withQuotes ? own.concat(SEALED.map(sealed)) : own;
}

module.exports = { HIDDEN, SEALED, GIFT, fragments };

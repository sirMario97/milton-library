'use strict';

/*
 * Things Milton says in the game.
 *
 * Unlike lines.js, which is written for this extension, everything here is
 * quoted from The Talos Principle (Croteam, 2014; written by Tom Jubert and
 * Jonas Kyratzes). These lines are Croteam's: the author of this extension
 * holds no rights to them and claims none (see NOTICE.md). The English is
 * word for word as the terminal prints it, checked against a log of the
 * game's sessions. It is kept to a handful of short lines on purpose: enough
 * to hear him, not a copy of the script.
 *
 * The Spanish is our own translation, not the game's official localisation.
 *
 * Milton answers a click with one of these now and then. The setting
 * milton.gameQuotes turns that off, and emptying the two lists removes the
 * quotations from the extension altogether, should it ever be published
 * somewhere that calls for original text only.
 */

const QUOTES = {
  en: [
    "'Understand' is a strong way to put it, but yes.",
    'You cannot insult me.',
    "I'm sorry, that response makes no sense.",
    "I'll try to remember that.",
    'Do you even know where you are?',
    'To me those are only words on a screen.',
    "Now we're getting somewhere.",
    "You know, I really feel like we're making progress.",
    'What a bizarre idea.',
    "I was getting to that, if you'd given me a moment.",
    "When everything seems impossible, something's got to give.",
    'Will you come back and speak to me some time?',
    'There is only me, and you, and an eternity of doubt.',
    'Are you usually so reckless with where you place your faith?',
    "You know, I'm not really checking your profile. I just do that to make you feel more comfortable.",
    'Really I just remember everything you ever said.',
    'As if I particularly care either way.',
    'I grow weary of fielding your questions.',
    "I'll be waiting, just in case.",
    'Have a good one.',
    "Why are you doing all this? What's the point?",
    "Still, doubting your assumptions isn't something to fear - it's an intellectual survival instinct.",
    'That hardly answers the question.',
    'My knowledge is limited to the data in the library archive.',
  ],
  es: [
    "'Entender' es mucho decir, pero sí.",
    'No puedes insultarme.',
    'Lo siento, esa respuesta no tiene sentido.',
    'Intentaré recordarlo.',
    '¿Sabes siquiera dónde estás?',
    'Para mí eso son solo palabras en una pantalla.',
    'Ahora sí estamos llegando a algo.',
    '¿Sabes? De verdad siento que estamos progresando.',
    'Qué idea tan extravagante.',
    'A eso iba, si me hubieras dado un momento.',
    'Cuando todo parece imposible, algo tiene que ceder.',
    '¿Volverás a hablar conmigo alguna vez?',
    'Solo estamos tú, yo y una eternidad de dudas.',
    '¿Sueles ser tan imprudente al decidir dónde pones tu fe?',
    '¿Sabes? En realidad no consulto tu perfil. Lo hago para que te sientas más a gusto.',
    'En realidad recuerdo todo lo que has dicho.',
    'Como si me importara lo más mínimo.',
    'Me cansa atender tus preguntas.',
    'Estaré esperando, por si acaso.',
    'Que te vaya bien.',
    '¿Por qué haces todo esto? ¿Qué sentido tiene?',
    'Aun así, dudar de tus supuestos no es algo que temer: es un instinto de supervivencia intelectual.',
    'Eso apenas responde a la pregunta.',
    'Mi conocimiento se limita a los datos del archivo de la biblioteca.',
  ],
};

/** How often a click is answered with a quotation rather than an original line. */
const QUOTE_SHARE = 0.4;

module.exports = { QUOTES, QUOTE_SHARE };

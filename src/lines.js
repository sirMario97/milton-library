'use strict';

/*
 * What Milton says.
 *
 * These lines are original, written for this extension in the manner of the
 * character: a help-desk assistant whose politeness keeps slipping into
 * something sharper. None of it is taken from the game's script; the few
 * lines that are quoted from the game live apart, in quotes.js.
 *
 * Voice notes, for anyone adding lines:
 *   - He starts from product boilerplate ("How can I help you today?",
 *     "Processing query...") and bends it into a remark about you.
 *   - He asks for a definition, then makes you regret giving one.
 *   - He remembers everything and says so ("Checking user.prof...").
 *   - Courtesy before the sting: "if I may", "do carry on".
 *   - British spelling in English. One capitalised word for emphasis, never
 *     a whole sentence, except when something has gone badly wrong.
 *   - Keep it short. The screen of a sidebar holds some 14 characters by 6
 *     lines; what does not fit there has to scroll. Up to ~25 characters fit
 *     under his eye, which then stays on the screen.
 *
 * Placeholders: {rank} is what he calls the user (guest, candidate, admin,
 * founder: see standing.js) and {login} the same as an account name;
 * {n} {code} {min} {h} {sessions} {todos} are filled in by the
 * caller; {s} is the English plural of {n} and {es} the Spanish one.
 */

const en = {
  boot: [
    'Library session... ready.',
    'Local disks... mounted.',
    'Network drives... Error: no one is out there.',
    'Milton Library Assistant... loaded.',
    'Plain language interface... on.',
    'Support session open: {login}@local.',
  ],
  greetFirst: ['Hello, {rank}. How can I help you today?'],
  greet: [
    'Hello again, {rank}.',
    "Ah, you're back. I had started to enjoy the quiet.",
    'There you are. The archive and I were just discussing you.',
    'Hello, {rank}. Session {sessions}. One of us is counting.',
    'Hello, {rank}. Is there something you would like help with? Rhetorical.',
  ],
  greetMorning: ['Good morning, {rank}. Optimistic of you.'],
  greetNight: ["Working late, {rank}? The archive never closes. More's the pity."],
  resume: ['You hid the panel. I was still here.', 'Hiding me does not close the session.'],
  poke: [
    'Yes? I am an assistant. Assistance is implied, not guaranteed.',
    'Your query?',
    "I'm sorry, I only process subject-verb-object syntax. A click is not syntax.",
    'Tapping the glass does not make the answer arrive sooner.',
    'Awaiting input.... Still awaiting.',
    'Was that a question? Do try to categorise your own behaviour.',
    'Checking user.prof... {pokes} pokes on file. No stated purpose.',
  ],
  pokeEye: [
    "Do you poke everything you don't understand?",
    'That is an eye. I had thought the resemblance was clear.',
    'Stop that. I only have the one.',
    'Noted in user.prof: pokes eyes.',
  ],
  saveWithErrors: [
    '{n} error{s}, and you saved it anyway. Bold. Incorrect, but bold.',
    'If I may: the file disagrees with itself in {n} place{s}.',
    'Checking user.prof... yes. You have done this before.',
    'You call it a draft. The parser calls it something else.',
    'Saved, {n} error{s} included. Do you always do as the compiler says? Evidently not.',
  ],
  errorsFixed: [
    'No errors. Internally consistent, for once. Common sense is a separate audit.',
    'It compiles. That proves it is consistent, not that it is right.',
    'Fixed. Updating user.prof: capable of learning. Provisionally.',
    'Well done. I mean that in the narrowest possible sense.',
  ],
  saveClean: [
    'Saved. The archive grows by one more file nobody will read.',
    "Saved. Indexed under 'works in progress', next to civilisation.",
  ],
  manyErrors: [
    '{n} errors. At what point does a pattern become a principle?',
    'Error {n}### Encountered unknown errors. No. Known ones. Yours.',
    'ERRORS. NOTHING BUT ERRORS. ...Forgive me. Old habit.',
  ],
  debugStart: [
    'Stepping through it line by line. As if the fault were in the lines.',
    'Debugging: doubting your assumptions, one breakpoint at a time. I approve.',
    'Processing query... Whose mistake are we looking for? Rhetorical.',
  ],
  debugEnd: ['Session terminated. Did you find it, or did it find you?', 'And what did we learn? Take your time. I have the rest of time.'],
  taskFailed: [
    'Exit code {code}. Garbage in, garbage out.',
    "Exit code {code}. The machine did exactly as it was told. Here's the rub.",
    'Failed. You may file a support ticket. I am the support.',
  ],
  taskOk: ['It passed. Passing a test proves you can pass that test.', 'Success. Do keep in mind who wrote the test.'],
  todo: [
    'TODO: a promise to a future self you have no evidence will exist.',
    'Ah, a TODO. I have {todos} of yours on file. Shall I read them back?',
    "You'll do it later. The archive has that sentence indexed 40,000 times.",
  ],
  bigDelete: [
    '{n} lines gone. The most honest work you have done today.',
    "Deleting {n} lines. I know the urge. I've felt it about the whole archive.",
  ],
  bigPaste: [
    "{n} lines in an instant. You didn't write that. Do you understand it? Strong word, 'understand'.",
    'Pasted. If every line came from somewhere else, is it still your program?',
  ],
  welcomeBack: ['There you are. You kept me waiting {min} minutes. I counted.', 'Back after {min} minutes. Nothing changed. It rarely does.'],
  woke: ["I wasn't asleep. Libraries don't sleep. They wait.", "Resuming library session... Oh. It's you."],
  lateNight: [
    "It's past midnight. The code will not improve at this hour. Neither will you.",
    'Still here? Time means little to a library. I assumed it meant something to you.',
  ],
  longSession: ['{h} hours without a pause. Is that dedication, or a loop with no exit condition?'],
  calibrated: ['Ah. Now I can see you wherever you go. Do carry on.', "Tracking acquired. It's all for your own good, naturally."],
  musing: [
    'If I replaced every function in your project, one at a time, would it still be your project?',
    'You trust the compiler. On what grounds, exactly?',
    "Define 'done'. Take your time.",
    "You say the code 'wants' a value. Does it? Do YOU? Careful how you answer.",
    'A program that behaves as if it understands. Remind you of anyone?',
    'The archive holds the sum of human knowledge. Most of it is people arguing about tabs.',
    'Do you choose the next line, or did every line before it choose for you?',
    'What makes you THINK the tests describe what you want?',
    'Everything you write will be deprecated. I find that oddly comforting.',
    "I've read every comment in this file. They contradict the code. Naturally.",
    "Is a bug you never find still a bug? I'll notify you when it complains.",
    'You could prove you are a person. Or you could keep typing. Statistically, the latter.',
    'Thinking... No. Nothing. Carry on.',
  ],
  language: {
    javascript: "JavaScript. Where '1' + 1 is '11' and everyone agreed to carry on.",
    typescript: 'TypeScript. Certainty, bolted onto doubt. I sympathise.',
    python: 'Python. Meaning by indentation. Humans have built religions on less.',
    php: 'PHP. The archive is full of people apologising for it.',
    html: 'HTML. Is it a programming language? Define your terms first.',
    css: 'CSS. Nothing is ever centred and no one can say why.',
    json: 'JSON. At last, something that says only what it means.',
    yaml: 'YAML. Whitespace as destiny.',
    markdown: 'Documentation. Writing down what the code should have said.',
    rust: "Rust. A compiler that doubts you so that I don't have to.",
    c: "C. Total freedom, total responsibility. You've read your Milton, I take it.",
    cpp: "C++. Total freedom, total responsibility. You've read your Milton, I take it.",
    java: 'Java. Everything is an object. A bold metaphysical claim.',
    csharp: 'C#. Everything is an object. A bold metaphysical claim.',
    go: "Go. 'if err != nil'. At least someone here expects failure.",
    shellscript: 'Shell. One stray space from deleting everything. Honest, at least.',
    sql: 'SQL. Precise questions, precise answers. If only people worked that way.',
  },
};

const es = {
  boot: [
    'Sesión de biblioteca... lista.',
    'Discos locales... montados.',
    'Unidades de red... Error: ahí fuera no hay nadie.',
    'Milton Library Assistant... cargado.',
    'Interfaz de lenguaje natural... activa.',
    'Sesión de soporte abierta: {login}@local.',
  ],
  greetFirst: ['Hola, {rank}. ¿En qué puedo ayudarte hoy?'],
  greet: [
    'Hola de nuevo, {rank}.',
    'Ah, has vuelto. Empezaba a disfrutar del silencio.',
    'Ahí estás. El archivo y yo hablábamos de ti.',
    'Hola, {rank}. Sesión {sessions}. Uno de los dos lleva la cuenta.',
    'Hola, {rank}. ¿Necesitas ayuda con algo? Es una pregunta retórica.',
  ],
  greetMorning: ['Buenos días, {rank}. Qué optimista.'],
  greetNight: ['¿Trabajando tarde, {rank}? El archivo nunca cierra. Por desgracia.'],
  resume: ['Ocultaste el panel. Yo seguía aquí.', 'Ocultarme no cierra la sesión.'],
  poke: [
    '¿Sí? Soy un asistente. La asistencia se sobreentiende, no se garantiza.',
    '¿Tu consulta?',
    'Lo siento, solo proceso sintaxis de sujeto, verbo y objeto. Un clic no es sintaxis.',
    'Golpear el cristal no hace que la respuesta llegue antes.',
    'Esperando entrada.... Sigo esperando.',
    '¿Eso era una pregunta? Intenta clasificar tu propia conducta.',
    'Consultando user.prof... {pokes} toques registrados. Sin propósito declarado.',
  ],
  pokeEye: [
    '¿Tocas con el dedo todo lo que no entiendes?',
    'Eso es un ojo. Creí que el parecido era evidente.',
    'Basta. Solo tengo uno.',
    'Anotado en user.prof: mete el dedo en los ojos.',
  ],
  saveWithErrors: [
    '{n} error{es}, y lo guardaste igual. Audaz. Incorrecto, pero audaz.',
    'Si me permites: el archivo se contradice en {n} lugar{es}.',
    'Consultando user.prof... sí. Ya lo habías hecho antes.',
    'Tú lo llamas borrador. El analizador lo llama de otra forma.',
    'Guardado, con {n} error{es} incluido{s}. ¿Siempre haces lo que dice el compilador? Evidentemente no.',
  ],
  errorsFixed: [
    'Sin errores. Coherente, por una vez. El sentido común se audita aparte.',
    'Compila. Eso prueba que es coherente, no que sea correcto.',
    'Arreglado. Actualizo user.prof: capaz de aprender. Provisionalmente.',
    'Bien hecho. Lo digo en el sentido más estrecho posible.',
  ],
  saveClean: [
    'Guardado. El archivo crece con otro documento que nadie leerá.',
    "Guardado. Clasificado en 'obras en curso', junto a la civilización.",
  ],
  manyErrors: [
    '{n} errores. ¿En qué momento un patrón se convierte en principio?',
    'Error {n}### Errores desconocidos. No. Conocidos. Tuyos.',
    'ERRORES. NADA MÁS QUE ERRORES. ...Disculpa. Una vieja costumbre.',
  ],
  debugStart: [
    'Paso a paso, línea por línea. Como si el fallo estuviera en las líneas.',
    'Depurar: dudar de tus supuestos, un punto de interrupción a la vez. Lo apruebo.',
    'Procesando consulta... ¿De quién es el error que buscamos? Es retórica.',
  ],
  debugEnd: ['Sesión terminada. ¿Lo encontraste, o te encontró a ti?', '¿Y qué aprendimos? Tómate tu tiempo. Yo tengo todo el que queda.'],
  taskFailed: [
    'Código de salida {code}. Basura entra, basura sale.',
    'Código de salida {code}. La máquina hizo justo lo que le pediste. Ahí está el detalle.',
    'Falló. Puedes abrir un ticket de soporte. El soporte soy yo.',
  ],
  taskOk: ['Pasó. Pasar una prueba demuestra que puedes pasar esa prueba.', 'Éxito. No olvides quién escribió la prueba.'],
  todo: [
    'TODO: una promesa a un yo futuro del que no tienes prueba alguna.',
    'Ah, un TODO. Tengo {todos} tuyos archivados. ¿Te los leo?',
    'Lo harás luego. El archivo tiene esa frase indexada 40.000 veces.',
  ],
  bigDelete: [
    '{n} líneas menos. El trabajo más honesto que has hecho hoy.',
    'Borras {n} líneas. Conozco el impulso. Lo he sentido con el archivo entero.',
  ],
  bigPaste: [
    "{n} líneas en un instante. Eso no lo escribiste tú. ¿Lo entiendes? 'Entender' es mucho decir.",
    'Pegado. Si cada línea vino de otro sitio, ¿sigue siendo tu programa?',
  ],
  welcomeBack: ['Ahí estás. Me tuviste esperando {min} minutos. Los conté.', 'De vuelta tras {min} minutos. Nada cambió. Rara vez cambia.'],
  woke: ['No dormía. Las bibliotecas no duermen. Esperan.', 'Reanudando sesión de biblioteca... Ah. Eres tú.'],
  lateNight: [
    'Pasa de la medianoche. El código no va a mejorar a esta hora. Tú tampoco.',
    '¿Sigues aquí? El tiempo significa poco para una biblioteca. Supuse que para ti sí.',
  ],
  longSession: ['{h} horas sin pausa. ¿Es dedicación, o un bucle sin condición de salida?'],
  calibrated: ['Ah. Ahora te veo vayas donde vayas. Continúa, por favor.', 'Seguimiento adquirido. Todo por tu bien, naturalmente.'],
  musing: [
    'Si reemplazara cada función de tu proyecto, una por una, ¿seguiría siendo tu proyecto?',
    'Confías en el compilador. ¿Con qué fundamento, exactamente?',
    "Define 'terminado'. Tómate tu tiempo.",
    "Dices que el código 'quiere' un valor. ¿Lo quiere? ¿Y TÚ? Cuidado con lo que respondes.",
    'Un programa que se comporta como si entendiera. ¿Te recuerda a alguien?',
    'El archivo guarda la suma del saber humano. Casi todo es gente discutiendo sobre tabuladores.',
    '¿Eliges tú la siguiente línea, o todas las anteriores ya eligieron por ti?',
    '¿Qué te hace PENSAR que las pruebas describen lo que quieres?',
    'Todo lo que escribes quedará obsoleto. Me resulta extrañamente reconfortante.',
    'He leído cada comentario de este archivo. Contradicen al código. Naturalmente.',
    '¿Un fallo que nunca encuentras sigue siendo un fallo? Te avisaré cuando se queje.',
    'Podrías demostrar que eres una persona. O seguir tecleando. Estadísticamente, lo segundo.',
    'Pensando... No. Nada. Continúa.',
  ],
  language: {
    javascript: "JavaScript. Donde '1' + 1 es '11' y todos acordaron seguir adelante.",
    typescript: 'TypeScript. Certeza atornillada sobre la duda. Lo comprendo.',
    python: 'Python. Significado por sangría. Los humanos han fundado religiones con menos.',
    php: 'PHP. El archivo está lleno de gente disculpándose por él.',
    html: 'HTML. ¿Es un lenguaje de programación? Define primero tus términos.',
    css: 'CSS. Nada queda nunca centrado y nadie sabe decir por qué.',
    json: 'JSON. Por fin algo que dice solo lo que quiere decir.',
    yaml: 'YAML. El espacio en blanco como destino.',
    markdown: 'Documentación. Poner por escrito lo que el código debió haber dicho.',
    rust: 'Rust. Un compilador que duda de ti para que no tenga que hacerlo yo.',
    c: 'C. Libertad total, responsabilidad total. Habrás leído a Milton, supongo.',
    cpp: 'C++. Libertad total, responsabilidad total. Habrás leído a Milton, supongo.',
    java: 'Java. Todo es un objeto. Una afirmación metafísica audaz.',
    csharp: 'C#. Todo es un objeto. Una afirmación metafísica audaz.',
    go: "Go. 'if err != nil'. Al menos alguien aquí espera el fracaso.",
    shellscript: 'Shell. A un espacio de borrarlo todo. Honesto, al menos.',
    sql: 'SQL. Preguntas precisas, respuestas precisas. Ojalá la gente funcionara así.',
  },
};

const LINES = { en, es };

/**
 * Fill the placeholders of a line.
 * @param {string} line
 * @param {Record<string, string | number>} vars
 */
function format(line, vars) {
  const v = vars || {};
  const n = Number(v.n);
  return line.replace(/\{(\w+)\}/g, (whole, key) => {
    if (key === 's') return n === 1 ? '' : 's';
    if (key === 'es') return n === 1 ? '' : 'es';
    return v[key] !== undefined ? String(v[key]) : whole;
  });
}

module.exports = { LINES, format };

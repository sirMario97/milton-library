'use strict';

const vscode = require('vscode');

/*
 * The few strings VS Code itself shows on Milton's behalf (notifications).
 * They follow the display language of VS Code; what Milton says on his own
 * screen is a separate matter, see lines.js and the milton.language setting.
 */
const STRINGS = {
  en: {
    'tracking.notice':
      'Milton follows your mouse across the whole screen. To do that he runs a small helper process that reads the pointer position and nothing else. The eye button above his panel stops it.',
    'tracking.turnOff': 'Stop following',
    'tracking.on': 'Milton is following the mouse across the whole screen. Move it over his panel once so he can get his bearings.',
    'tracking.off': 'Milton no longer follows the mouse across the screen. He still notices what happens inside this window, now and then.',
    'tracking.unsupported':
      'Whole-screen mouse tracking has no helper for this system. Milton will keep following the text cursor and the mouse over his panel.',
    'tracking.failed':
      'Milton could not start the helper that reads the mouse position, so he only sees what happens inside this window. ({0})',
    'panel.title': 'Milton',
    'status.tooltip': "Show Milton's terminal",
    'case.pick': 'Colour of the case',
    'case.classic': 'Beige',
    'case.blue': 'Dark blue',
    'case.gold': 'Gold',
    'case.black': 'Black',
    'case.current': 'current',
    'case.needs': 'needs {0} status',
    'founder.prompt': "Founder's key",
    'reset.confirm': 'Erase everything Milton has on file about you? Your status goes back to guest.',
    'reset.yes': 'Erase',
  },
  es: {
    'tracking.notice':
      'Milton sigue tu ratón por toda la pantalla. Para eso ejecuta un pequeño proceso auxiliar que lee la posición del puntero y nada más. El botón del ojo, sobre su panel, lo detiene.',
    'tracking.turnOff': 'Dejar de seguir',
    'tracking.on': 'Milton sigue el ratón por toda la pantalla. Pásalo una vez sobre su panel para que se oriente.',
    'tracking.off': 'Milton ya no sigue el ratón por la pantalla. De vez en cuando sigue fijándose en lo que pasa dentro de esta ventana.',
    'tracking.unsupported':
      'No hay proceso auxiliar para seguir el ratón por toda la pantalla en este sistema. Milton seguirá el cursor de texto y el ratón cuando pase sobre su panel.',
    'tracking.failed':
      'Milton no pudo iniciar el proceso auxiliar que lee la posición del ratón, así que solo ve lo que pasa dentro de esta ventana. ({0})',
    'panel.title': 'Milton',
    'status.tooltip': 'Mostrar el terminal de Milton',
    'case.pick': 'Color de la carcasa',
    'case.classic': 'Beis',
    'case.blue': 'Azul oscuro',
    'case.gold': 'Dorado',
    'case.black': 'Negro',
    'case.current': 'actual',
    'case.needs': 'pide rango de {0}',
    'founder.prompt': 'Clave de fundador',
    'reset.confirm': '¿Borrar todo lo que Milton tiene archivado sobre ti? Tu rango vuelve a invitado.',
    'reset.yes': 'Borrar',
  },
};

function uiLanguage() {
  return String(vscode.env.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** @param {string} key @param {...string} args */
function t(key, ...args) {
  const table = STRINGS[uiLanguage()];
  const text = table[key] || STRINGS.en[key] || key;
  return text.replace(/\{(\d+)\}/g, (_, i) => (args[Number(i)] !== undefined ? String(args[Number(i)]) : ''));
}

module.exports = { t, uiLanguage };

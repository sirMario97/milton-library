'use strict';

/*
 * Entry point: VS Code calls activate() once the window has finished
 * starting (see "activationEvents" in package.json).
 */

const { MiltonController } = require('./controller');

/** @type {MiltonController | undefined} */
let controller;

/** @param {import('vscode').ExtensionContext} context */
function activate(context) {
  controller = new MiltonController(context);
  context.subscriptions.push(controller);
  controller.introduce();
  controller.warmUp();
  // Returned so the integration tests can look inside; not a public API.
  return { controller };
}

function deactivate() {
  controller = undefined;
}

module.exports = { activate, deactivate };

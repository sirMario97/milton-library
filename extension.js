'use strict';

const { MiltonController } = require('./src/controller');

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

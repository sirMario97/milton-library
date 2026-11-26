'use strict';

const crypto = require('crypto');
const vscode = require('vscode');

/**
 * The page shown in Milton's webview. Markup is kept in step with
 * test/harness/frame.html, which loads the same scripts outside VS Code.
 *
 * @param {vscode.Webview} webview
 * @param {vscode.Uri} extensionUri
 * @param {'view' | 'panel'} kind  where the page lives: the sidebar view, or a tab in the editor area
 */
function renderHtml(webview, extensionUri, kind) {
  const media = (name) => webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', name));
  const nonce = crypto.randomBytes(16).toString('base64');
  // Nothing is loaded from the network; scripts run only with this nonce.
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${webview.cspSource} data:`,
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${media('milton.css')}">
<title>Milton</title>
</head>
<body data-surface="${kind === 'panel' ? 'panel' : 'view'}">
<div id="stage">
<canvas id="crt" tabindex="0" role="img" aria-label="Milton"></canvas>
<canvas id="glow" aria-hidden="true"></canvas>
</div>
<div id="caption" role="status" aria-live="polite"></div>
<script nonce="${nonce}" src="${media('font.js')}"></script>
<script nonce="${nonce}" src="${media('milton.js')}"></script>
</body>
</html>`;
}

module.exports = { renderHtml };

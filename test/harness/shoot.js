'use strict';

/*
 * Photographs a page of the harness with a headless Chrome. This is how the
 * icon and the pictures in the README are made, and how to look at a contact
 * sheet without opening a browser.
 *
 *   node test/harness/shoot.js <page> <picture.png> [width height [scale]]
 *
 *   page    a page in this folder, with its query: "sheet.html?set=moods"
 *   width,  the part of the page to photograph, in CSS px (default: all of
 *   height  it, in a window 1300 px wide)
 *   scale   device pixels per CSS px (default 1). Milton draws himself for
 *           the pixels he is given, so 2 is a sharper picture, not a blown-up one.
 *
 *   node test/harness/shoot.js icon.html media/icon.png 256 256
 *
 * (Without Node: ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/harness/shoot.js ...)
 */

const path = require('path');
const { pathToFileURL } = require('url');
const { launch, sleep } = require('./chrome');

const [page, picture, w, h, s] = process.argv.slice(2);
if (!page || !picture) {
  console.error('usage: shoot.js <page[?query]> <picture.png> [width height [scale]]');
  process.exit(1);
}
const PORT = Number(process.env.MILTON_SHOOT_PORT) || 0; // 0: one picked at random
const scale = Number(s) || 1;

(async () => {
  let chrome = null;
  let failed = false;
  try {
    const [file, query] = page.split(/\?(.*)/s);
    const url = pathToFileURL(path.join(__dirname, file)).href + (query ? '?' + query : '');
    const width = Number(w) || 1300;
    const height = Number(h) || 900;
    chrome = await launch({ port: PORT, width, height });
    const { session } = chrome;
    await session.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    await session.send('Page.navigate', { url });
    for (let i = 0; i < 80 && (await session.evaluate('document.readyState')) !== 'complete'; i++) await sleep(100);
    await sleep(700); // the frames of a sheet draw themselves after it has loaded
    const whole = await session.evaluate('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })');
    const clip = w && h ? { w: width, h: height } : whole;
    await session.capture(picture, clip.w, clip.h, 1);
    console.log(page + ' -> ' + picture + ' (' + clip.w * scale + ' x ' + clip.h * scale + ' px)');
  } catch (err) {
    failed = true;
    console.error(String((err && err.stack) || err));
  } finally {
    if (chrome) await chrome.close();
    process.exit(failed ? 1 : 0);
  }
})();

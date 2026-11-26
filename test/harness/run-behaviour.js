'use strict';

/*
 * Runs the behaviour bench (behaviour.html) in a headless Chrome and prints
 * what it measured. Exits with 1 if a check failed.
 *
 *   node test/harness/run-behaviour.js [--json]
 *
 *   --json  also print the measurements behind the checks
 *
 * (Without Node: ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/harness/run-behaviour.js)
 * The bench drives the clock by hand, so its hours of simulated use take
 * some ten seconds.
 */

const path = require('path');
const { pathToFileURL } = require('url');
const { launch, sleep } = require('./chrome');

const PORT = Number(process.env.MILTON_BENCH_PORT) || 0; // 0: one picked at random
const full = process.argv.includes('--json');

(async () => {
  let chrome = null;
  let failed = false;
  try {
    chrome = await launch({ port: PORT, width: 520, height: 420 });
    const { session } = chrome;
    await session.send('Page.navigate', { url: pathToFileURL(path.join(__dirname, 'behaviour.html')).href });
    // the page sets its title when it is done
    let title = '';
    for (let i = 0; i < 600 && !/^(PASSED|FAILED)$/.test(title); i++) {
      await sleep(200);
      title = await session.evaluate('document.title').catch(() => '');
    }
    if (!/^(PASSED|FAILED)$/.test(title)) throw new Error('the bench did not finish');
    const report = await session.evaluate("document.getElementById('out').textContent");
    console.log(full ? report : report.split('\n\n')[0]);
    failed = title !== 'PASSED';
  } catch (err) {
    failed = true;
    console.error(String((err && err.stack) || err));
  } finally {
    if (chrome) await chrome.close();
    process.exit(failed ? 1 : 0);
  }
})();

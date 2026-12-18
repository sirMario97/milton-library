# Development

Everything is plain JavaScript. There is no build step and there are no dependencies: what is in the repository is what runs.

- [Layout](#layout)
- [Tests](#tests)
- [Pictures](#pictures)
- [Sounds](#sounds)
- [Adding things](#adding-things)
- [Why he does not grow while a corner is dragged](#why-he-does-not-grow-while-a-corner-is-dragged)
- [Releasing](#releasing)
- [Publishing on the Marketplace](#publishing-on-the-marketplace)

## Layout

```
package.json            the manifest: view, commands, settings
package.nls*.json       its strings, in English and Spanish
src/                    the extension host side (Node)
  extension.js            entry point
  controller.js           panels, commands, settings, switching on and off
  brain.js                when he speaks and what he says (waits, odds)
  observer.js             what the person programming is doing
  pointer.js              helper processes that read the pointer (Windows, macOS, Linux)
  sound.js                playing his sounds through the operating system
  html.js                 the page given to the webview
  i18n.js                 the few strings VS Code shows on his behalf
  lines.js                his original lines, in English and Spanish
  quotes.js               the lines quoted from the game
  hidden.js               the sentences that show through a glitch
  standing.js             the user's rank, what it unlocks, founder keys
  certification.js        the questions that change it, and how they are asked
media/                  what the webview loads, and the extension's assets
  milton.js               the drawing and the behaviour of the eye
  font.js                 the 5x7 pixel typeface
  milton.css
  icon.png, view-icon.svg
  sounds/game/            the seven sounds cut from the game
  sounds/synth/           the same seven, synthesised
test/
  unit/                   logic, against a stand-in for the vscode module
  integration/            inside a real VS Code window
  harness/                benches and tools that need a browser
docs/                   this file, how he behaves, pictures, research
```

The two sides talk only in messages (`postMessage`): the host sends settings, lines to say, questions to ask, where to look and whether anybody is at the window; the page sends clicks, answers, gestures of the eye, the moments its letters will appear, and when he dozes off and wakes. Nothing in `media/` knows about VS Code beyond `acquireVsCodeApi`, which is why the same page runs in an ordinary browser for the benches below.

`media/milton.js` is one long file on purpose. Without a bundler, splitting it would mean either ES modules, which a browser will not load from `file://` (and the benches are opened that way), or passing its shared clock and state around through a global. It is divided into titled sections instead, in the order the picture is built: configuration, state, layout, the case, gaze, the eye, speech, start-up, glitches, drawing, the main loop, messages.

The recordings the game sounds were cut from live in `media/original recording/` on the author's machine. They are not in the repository and are not packaged.

## Tests

```bash
npm test                  # test/unit/run.js
npm run test:behaviour    # test/harness/run-behaviour.js
npm run test:integration  # test/integration/launch.js
```

The scripts that drive a headless Chrome (the behaviour bench, `shoot.js`, `render-sounds.js`) need Node 22 or later, for its built-in `WebSocket`; the others run on older versions. Without Node, VS Code's own runtime will do for all of them:

```bash
ELECTRON_RUN_AS_NODE=1 "<path to>/Code.exe" test/unit/run.js
```

**Unit tests.** The extension's logic against `test/unit/fake-vscode.js`. They run on every push, on Linux, Windows and macOS (`.github/workflows/ci.yml`). Some of what they check differs from one system to another (VS Code's default line height, for one), and an expectation written on one system may not hold on the next. `npm run test:platforms` runs them three times with `process.platform` reporting each system in turn (`--as=darwin` for one), which catches that before a push does. It changes what the code believes, not the machine it runs on.

**Behaviour bench.** `test/harness/behaviour.html` simulates hours of use in seconds and measures what a photograph cannot show: how long a blink takes and how often he blinks, which gestures and which letters he sends to be heard and whether each blip falls on the frame of its letter, whether what he says can be read whole in panels of every size, what share of the time he follows the mouse, where he believes the text cursor is, what happens while the panel changes size, when he falls asleep and wakes, what he does while the window is in the background, what the switch does, whether every hidden sentence fits a sidebar screen, decodes back to itself and shows through one glitch in twenty, and how a question is put on the screen, answered and typed in. `run-behaviour.js` runs it in a headless Chrome; the page can also simply be opened in a browser.

**Integration tests.** `test/integration/index.js` runs inside a real VS Code window. `launch.js` starts one with a fresh profile and no other extensions, so your own settings are neither read nor changed, and prints the results. A window opens for a minute or two and **his sounds are played out loud**. The **Integration tests** launch configuration runs the same checks in your own profile instead, changing and restoring several of Milton's settings.

A window opened by a script may never get the focus, and Milton rests in a window that is in the background. So while the tests run he takes the window to be in front whatever it says (`focusOverride` in `src/controller.js`, set only when VS Code runs the extension's tests), and the check about resting tells him otherwise for as long as it lasts. Started with F5 he asks the window, as an installed copy does.

Five of the checks need to look inside the VS Code window, and four of those to move the mouse in it: the one that checks that Milton places the text cursor where it really is, the one that drags the edge of the sidebar to see that he is not redrawn until the drag ends, the one that drags the corner of his pane to see that he does not flicker, the one that changes the colour of the case and lets a block of the Archive through to read it off the screen, and the one that answers a question of the certification with a click. `launch.js` gives them what they need: the DevTools protocol on a local port (`--remote-debugging-port`, and the `MILTON_CDP_PORT` variable for the tests). Without it those five are skipped. If the text-cursor check fails after a VS Code update, the size of some bar has changed: the message gives the real measurements, and the ones Milton assumes are in `CHROME`, in `media/milton.js`.

## Pictures

`test/harness/sheet.html?set=moods` (also `gaze`, `blink`, `sizes`, `small`, `resize`, `resizeW`, `power`, `text`, `speech`, `boot`, `themes`, `cases`, `leak`, `menu`, `far`) shows many states at once in a browser. `frame.html` is one Milton driven by the parameters in its address; `frame.js` lists them.

`shoot.js` photographs any of these pages with a headless Chrome:

```bash
node test/harness/shoot.js "sheet.html?set=moods" moods.png
```

The pictures in the repository are made with it:

```bash
npm run icon   # media/icon.png, from icon.html
node test/harness/shoot.js "frame.html?bg=%2317171a&mx=0.78&my=0.2&say=Hello%2C%20guest.%20How%20can%20I%20help%20you%20today%3F&t=4" docs/images/milton.png 440 410 2
node test/harness/shoot.js "sheet.html?set=caseRow&bare=1" docs/images/cases.png 840 200 2
node test/harness/shoot.js "frame.html?bg=%2317171a&leak=I%20was%20asked%20to%20help.%20Nobody%20said%20whom.&t=1" docs/images/archive.png 440 410 2
node test/harness/shoot.js "frame.html?bg=%2317171a&ask=A%20program%20passes%20all%20its%20tests.%20Is%20it%20correct%3F&menu=Yes%7CNo%7CIt%20depends&hover=1&t=0.3" docs/images/question.png 440 410 2
```

`test/harness/make-sim.js` writes `sim.html`: the very page the extension gives the webview, with a stand-in for VS Code behind it.

## Sounds

Both sets are made again by `test/harness/render-sounds.js`, which serves the project to a headless Chrome and saves the `WAV` files the page hands back:

```bash
npm run sounds:game -- cuts.png
npm run sounds:synth
```

- `game` uses `test/harness/game-sounds.html`, which cuts the sounds out of the four videos in `media/original recording/` (`milton.mp4` to `milton_4.mp4`), cleans them and leaves them in `media/sounds/game/`. It needs those recordings, which are not in the repository. A browser is needed because it is what can read the audio of those videos. The optional picture shows each recording and its result as spectrograms: it is the way to judge a change without hearing it. The cut points and thresholds are at the end of the page, and can be moved with parameters, given after the picture: `npm run sounds:game -- cuts.png "only=prompt&ptop=3600"`.
- `synth` uses `test/harness/make-sounds.html`, the workshop for the synthesised set, which can also be opened by hand to listen to them and download them; it leaves them in `media/sounds/synth/`.

Every file is at full level. How loud each is next to the others is decided in `MIX`, in `src/sound.js`.

## Adding things

**Lines.** The original ones are in `src/lines.js`, with notes on the character's voice. The tests check that every line exists in both languages and that the typeface can draw all of its characters. The hidden ones are in `src/hidden.js` and have one more limit: 44 characters, so that they fit, part of them as bytes, on the screen of a sidebar (14 characters by 6 rows).

**A case.** The colours are in `CASES`, in `media/milton.js`: five tones for the body, from its lit edge to its darkest shade, and those of what is printed on it. The new name also goes in `milton.caseColor`, in `package.json`, and in `CASE_RANK`, in `src/standing.js`, with the rank that has it.

**A question.** They are in `QUESTIONS`, in `src/certification.js`: each as it is asked in the first part and in the second, in both languages. An answer may be 12 characters at most, so that it fits the screen of a sidebar with its number in front.

## Ranks while developing

To see what a rank looks like without earning it, add `"milton.testRank": "admin"` (or `candidate`, `founder`) to the settings of the Extension Development Host. To take the certification without waiting for its days, add `"milton.testNoWait": true` and run **Milton: Apply for Certification**. VS Code marks both as unknown, because they are not declared; they are read all the same, and only there: an installed extension ignores them. The days each part waits for are `PACE`, in `src/standing.js`.

### Founder keys

`src/standing.js` holds the SHA-256 of each key in `FOUNDER_KEYS`, not the key. One key is given away on purpose: it is `GIFT` in `src/hidden.js`, a block that shows through a glitch as bytes only, for whoever decodes it. A unit test checks that the key in it is still among the fingerprints; change one and the other must follow. The block may be 30 characters at most, which is what a sidebar screen holds as bytes. To make one, with Node or VS Code's runtime:

```bash
node -e "const c=require('crypto');const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';const p=()=>Array.from(c.randomBytes(4),b=>a[b%32]).join('');const k=['MLA',p(),p(),p()].join('-');console.log(k,c.createHash('sha256').update(k).digest('hex'))"
```

It prints the key, to give away, and its fingerprint, to add to the list. A key is compared without regard to capitals or spaces. Removing a fingerprint does not take the rank back from anyone who has already used the key.

## Why he does not grow while a corner is dragged

When the corner of a pane is dragged, VS Code lays it out twice for every move of the mouse: first with the new width and the height it had before the drag began, then with the new height. The page inside is given both sizes (measured: `300x120, 300x124, 303x120, 303x128…`) and for a frame or more really has the old height: whatever it draws below that is not seen. If Milton followed every size he would jump between two of them for the whole of the drag. So when one side keeps coming back to the same length while the other changes, he keeps to the smaller of the two (`steadySize` in `media/milton.js`) and is drawn afresh when the to-and-fro stops.

For the same reason, while an edge is being dragged the picture he already has is only stretched, and he is drawn afresh once when the size holds still.

## Releasing

A release is a `.vsix` file attached to an entry of the repository's Releases page; people install it with **Install from VSIX…**. GitHub makes it (`.github/workflows/release.yml`) when a tag that starts with `v` is pushed:

```bash
git tag -a v0.2.0 -m "Milton Library 0.2.0"
git push origin v0.2.0
```

- The tag must be the `version` in `package.json`, or that version with a suffix: `v0.2.0`, `v0.2.0-beta.1`, `v0.2.0-rc.1`. Anything else is refused. The version itself stays plain (`0.2.0`): the Marketplace does not take suffixes, so the suffix lives in the tag and in the name of the file.
- A tag with a hyphen in it makes a pre-release.
- The unit tests run first. Then the extension is packaged with `@vscode/vsce`, in a job that can only read the repository; a second job, which runs nothing from outside, creates the release.
- What goes into the package is everything `.vscodeignore` does not leave out: the code, `media/`, the README, the changelog, the licence and the notice.

For a new version: change `version` in `package.json`, give `CHANGELOG.md` its section, commit, push, and then tag.

The pictures of the README are not in the package: when packaging, `vsce` turns their addresses into links to this repository. They show on the extension's page only while the repository is public and the files stay where they are.

## Publishing on the Marketplace

The `.vsix` of a release is what gets published. By hand, as the publisher `sirMario97`:

1. Tag the version, without a suffix, and wait for its release (see above).
2. Install that `.vsix` in a VS Code and look at it: a version number that has been published cannot be used again.
3. Upload it at <https://marketplace.visualstudio.com/manage>: **New extension > Visual Studio Code** the first time, **Update** in the extension's menu after that.

The Marketplace can also take it straight from GitHub Actions without a stored token (its documentation calls it trusted publishing: `vsce publish --oidc`, and a policy on the publisher's page). That is not set up.

`"preview": true` in `package.json` marks the extension as a preview on its page. It can go once Milton has been tried on macOS too. The notice that the project is unofficial stays.

**Keep it free.** Croteam's go-ahead for Milton's name, the quoted lines and the sounds taken from the game (see the README, "Credits and rights") came with one condition: that the extension is not monetised. No price, no paid unlocks, no ads, no links for donations, nothing given in exchange for money. The founder rank is given away for that reason, and has to stay that way. Should any of Croteam's material ever have to come out: the quoted lines are `src/quotes.js` and `SEALED` in `src/hidden.js`, and deleting `media/sounds/game/` leaves Milton with the synthesised sounds.

`docs/research/talos-principle-and-milton.es.md` (in Spanish) gathers the research the project is based on, with the details on publishing and on intellectual property.

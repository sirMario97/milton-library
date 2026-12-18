# Milton Library

<p align="center">
  <img src="docs/images/milton.png" width="440" alt="Milton's terminal: an eye made of characters above the words 'Hello, guest. How can I help you today?'">
</p>

A small pixel-art terminal that lives in the VS Code sidebar. On its screen is an eye that blinks, follows what you do and, now and then, has an opinion about your code.

It is a fan project inspired by the **Milton Library Assistant** from *The Talos Principle*: the library assistant that starts by offering help and ends up questioning whether you are a person.

> **Unofficial.** Not affiliated with, endorsed by or sponsored by Croteam or Devolver Digital. *The Talos Principle*, the character of Milton and the game's text are the work of **Croteam** and belong to their owners; the author of this extension holds no rights to them. The artwork and nearly all of the text here are original. There are two exceptions, and both can be switched off: a few short quoted lines (24 from the game and one from another Croteam game) and seven short sounds cut from recordings of the game. See [Credits and rights](#credits-and-rights).

**Status:** beta. Developed on Windows and tried on Linux; on macOS it has not been tried yet (see [Known limitations](#known-limitations)). If you are trying it out, [what you notice](#feedback) is welcome.

- [What it does](#what-it-does)
- [Installing it](#installing-it)
- [The first minutes](#the-first-minutes)
- [Commands](#commands) and [Settings](#settings)
- [Known limitations](#known-limitations)
- [Feedback](#feedback)
- [Privacy](#privacy)
- [Development](#development)
- [Credits and rights](#credits-and-rights) and [License](#license)

## What it does

- **A terminal drawn by hand, pixel by pixel.** Beige case, built-in keyboard, a blue light and a black screen with cream text, like the terminals in the game. The case also comes in dark blue, gold and black, each of which goes with a rank. It fits itself to the size of its panel and works on light and dark themes.
- **Milton's eye.** It is built out of tiny characters, like the ASCII-art eye of the original, at any size. It blinks three or four times a minute, narrows when he is bored and opens wide when something goes wrong.
- **He pays attention.** He follows the mouse across the whole screen and the text cursor while you type, and turns towards the panel when a build or a task starts, upwards when a debug session begins, towards the Explorer when you create or delete a file. He does not hang on your every move, though: part of the time he looks wherever he likes.
- **He rests when nobody is there.** With the VS Code window in the background or minimised his eye shuts: no sounds, no remarks, and nothing reading the mouse. He is back the moment the window is. With the window in front but nothing happening for five minutes he dozes off too; every five minutes he opens his eye for a few seconds, in silence, and shuts it again. Anything you do wakes him at once.
- **He speaks.** He writes his remarks on the screen, a letter at a time, with a blip for each letter, and a long one takes the whole screen so that you can read all of it: when you save a file with errors, when you finally fix them, when you write a `TODO`, when a task fails, when you start debugging, when you are still there in the small hours. In English or Spanish, and not too often: at least three minutes pass between one unprompted remark and the next.
- **He remembers.** He keeps count of your sessions, your `TODO`s and the times you saved with errors, and says so (`Checking user.prof...`).
- **He answers.** Click the terminal and he says something; sometimes it is a line from the game. Click his eye if you want to annoy him.
- **He certifies you.** Everybody starts as a `guest`. A few days later he offers his certification: questions put on his screen and answered there, by picking a line. It makes a `candidate` of a guest and, days later, an `admin` of a candidate. He addresses you by your rank, and each rank has its own colour of case.
- **His Archive is old.** Now and then the picture glitches. Very rarely, one of those glitches lets a block of the Archive show for a couple of seconds where his eye was: some of its words can be read, and the rest appear as the bytes they are stored in.
- **He switches on and off, with a sound.** Click the blue light on the case to switch him off: the picture collapses into a line and the screen goes dark. A click anywhere on the terminal switches him back on.

<p align="center">
  <img src="docs/images/cases.png" width="840" alt="The four cases: beige, dark blue, gold and black">
</p>

How he divides his attention, how he finds the text cursor, what each sound is, how often he speaks and how the ranks work are described in [docs/BEHAVIOUR.md](docs/BEHAVIOUR.md).

## Installing it

It needs VS Code 1.85 or later and nothing else.

1. In VS Code open the **Extensions** view (`Ctrl+Shift+X`) and search for **Milton Library**, by sirMario97.
2. Press **Install**.
3. Milton's panel opens by itself in the Explorer. If you do not see it, click **👁 Milton** in the status bar (bottom right).

From a terminal it is one line:

```bash
code --install-extension sirMario97.milton-library
```

Each version is also a `.vsix` file on the [Releases](https://github.com/sirMario97/milton-library/releases) page, for **Install from VSIX…** in the **…** menu of the Extensions view. To remove him, find **Milton Library** there and choose **Uninstall**.

To run it from the source instead, see [Development](#development).

## The first minutes

- **Where he is.** In a panel called **Milton**, at the bottom of the Explorer. It can be made taller or shorter by dragging its top edge, and dragged to the secondary sidebar or to the bottom panel. **Milton: Open in Editor Area** shows a large one in a tab.
- **He starts up, greets you and looks around.** His eye follows the mouse and, while you type, the text cursor.
- **A notification about the mouse.** To follow the mouse outside his own panel he runs a small helper that reads the position of the pointer and nothing else. The first time, a notification says so and offers **Stop following**. The eye button in the header of his panel does the same at any time.
- **Click him** and he says something. If he is in the middle of a sentence, the click finishes it. Click the blue light on his case to switch him off, and anywhere on him to switch him back on.
- **Too loud, or too talkative?** `milton.soundVolume` (or `milton.sound` to silence him) and `milton.chattiness`, in the [settings](#settings).
- **Hiding his panel switches his screen off**, and showing it again switches it on, each with its sound.
- **If something looks wrong**, **View > Output** and the **Milton** channel show what the extension is doing, including what he says and why.

## Commands

- **Milton: Show Terminal** (`milton.show`); also the **👁 Milton** button in the status bar
- **Milton: Say Something** (`milton.speak`)
- **Milton: Switch Terminal On or Off** (`milton.power`); also the blue light on the case and the button in the panel's header
- **Milton: Reboot Terminal** (`milton.reboot`)
- **Milton: Open in Editor Area** (`milton.openPanel`)
- **Milton: Toggle Whole-Screen Mouse Tracking** (`milton.toggleGlobalTracking`); also the eye button in the panel's header
- **Milton: Apply for Certification** (`milton.certify`): the next part of it, or how many days are still to go
- **Milton: Change Case Colour** (`milton.pickCase`): a list that shows which colours your rank has
- **Milton: Show user.prof** (`milton.profile`): he says what he has on file about you
- **Milton: Enter Founder Key** (`milton.founderKey`)
- **Milton: Erase user.prof** (`milton.resetProfile`): back to a guest he has never met

The certification, the case colours and `user.prof` are also in the **…** menu of his panel.

## Settings

| Setting | Values | Default |
|---|---|---|
| `milton.language` | `auto`, `en`, `es` | `auto` (the language VS Code is in) |
| `milton.chattiness` | `mute`, `quiet`, `normal`, `chatty` | `normal` |
| `milton.gameQuotes` | answer some clicks with lines from the game (and let the hidden quotation show) | on |
| `milton.eyeStyle` | `ascii`, `human`, `serpent` | `ascii` |
| `milton.phosphor` | colour of the text: `cream`, `green`, `amber`, `blue` | `cream` |
| `milton.caseColor` | colour of the case, once your rank has it: `classic` (beige, everybody), `blue` (candidate), `gold` (admin), `black` (founder) | `classic` |
| `milton.crtEffects` | scanlines, glow and the occasional glitch | on |
| `milton.showCaption` | repeat what he says in plain text under the terminal | off |
| `milton.followEditor` | follow the text cursor and what you hover or scroll | on |
| `milton.globalMouseTracking` | follow the mouse anywhere on screen | on |
| `milton.restInBackground` | rest while the VS Code window is in the background or minimised: eye shut, no sounds, no remarks, the mouse not read | on |
| `milton.sleepAfterMinutes` | idle minutes before he dozes off; `0` = never | `5` |
| `milton.sleepForMinutes` | minutes from one look around to the next while he sleeps; `0` = he sleeps until you do something | `5` |
| `milton.sound` | all of his sounds | on |
| `milton.soundVolume` | overall volume, `0` to `100` | `9` |
| `milton.typingVolume` | the blip of each letter and the tap of each key of an answer, `0` (silent) to `200` | `100` |
| `milton.movementVolume` | the beep of his eye blinking or changing its look, `0` to `200` | `100` |
| `milton.gameSounds` | use the sounds cut from the game; off, the synthesised ones | on |
| `milton.soundFiles` | sound files of your own (`powerOn`, `powerOff`, `move`, `key`, `prompt`, `select`, `reply`) | none |

When VS Code is set to reduce motion, Milton does not glitch and does not animate his text.

## Known limitations

- **macOS is untried.** The helper that reads the mouse pointer and the program that plays his sounds are written for it (`osascript` and `afplay`), but so far they have only been read, never run. If one of them cannot start, Milton says so once and carries on without it.
- **Linux has been tried on one machine.** What he needs there is `python3` with X11 for the pointer, and `paplay`, `pw-play` or `aplay` for the sounds.
- **Linux under Wayland.** The pointer can only be followed while it is over VS Code or another X11 window.
- **Where the text cursor is.** VS Code does not tell extensions, so Milton works it out, to within about 20 pixels. With word wrap on, with very long lines or with several columns of editors he does less well ([details](docs/BEHAVIOUR.md#how-he-knows-where-the-text-cursor-is)).
- **Every way of hiding his panel sounds the same.** VS Code only says that the panel is no longer visible, not why, so he is heard switching off whether its section is collapsed, the sidebar hidden or another view brought to the front.
- **English and Spanish only.**

## Feedback

This is a beta: what does not work, what looks or sounds wrong, and what gets on your nerves are all worth knowing. Open an [issue](https://github.com/sirMario97/milton-library/issues) and say:

- your system and your version of VS Code (**Help > About**);
- what you did, what you expected and what happened;
- what the **Milton** channel of **View > Output** says, if it says anything about it.

## Privacy

The extension sends nothing anywhere. It watches editor events (saves, error counts, the cursor position, tasks, the terminal, debugging) only to decide what to say and where to look, and keeps a few counters, your rank and your answers to the certification in VS Code's local storage. If you use Settings Sync, the rank and the answers travel with your other settings to your other machines; the counters do not.

It runs two kinds of system process, all of them local:

- one that reads the position of the mouse pointer, and nothing else, while whole-screen tracking is on and a Milton is in sight and awake, in a window that is not in the background;
- the ones that play his sounds: on Windows two, which stay open while he is making sounds and close after two minutes of silence; on macOS and Linux one for each sound, which lasts as long as the sound does.

Switched off, Milton runs none of them. Asleep, or in a window that is in the background, he stops the first within 20 seconds and makes no sound, so the others close as well ([details](docs/BEHAVIOUR.md#when-he-rests)). The first time the pointer helper starts, a notification explains it and offers a button to stop it.

## Development

Plain JavaScript, no build step, no dependencies. To run it from the source, open this folder in VS Code and press `F5`: a second window opens, titled `[Extension Development Host]`, and Milton lives in that one. After a change to the code, `Ctrl+R` in that window reloads it.

```bash
npm test                  # logic, with a stand-in for VS Code
npm run test:behaviour    # hours of simulated use, in a headless Chrome
npm run test:integration  # in a real VS Code window with a profile of its own
```

Node 22 is enough; without Node, VS Code's own runtime will do. The layout of the code, the test benches and how the pictures and sounds are made are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Credits and rights

*The Talos Principle* is a work by **Croteam**, published by Devolver Digital and written by Tom Jubert and Jonas Kyratzes. The game, the character of Milton (the Milton Library Assistant), his name and all of the game's text belong to their owners. The author of this extension holds no rights to any of them and claims none.

- The lines in [src/quotes.js](src/quotes.js) are quoted word for word from the game: their authorship and rights are Croteam's. So is one of the hidden sentences (`SEALED` in [src/hidden.js](src/hidden.js)), quoted from *Serious Sam: The First Encounter* (Croteam, 2001). `milton.gameQuotes` switches all of them off.
- The seven sounds in `media/sounds/game/` are cut from recordings of the game: their rights are Croteam's. `milton.gameSounds` switches them off.
- Everything else (code, artwork, typeface, the sounds in `media/sounds/synth/` and the rest of the text) is original to this project.
- It is a free fan project, with no commercial relationship with Croteam or Devolver Digital and without their endorsement.

**Croteam's go-ahead.** Asked about this project, with its use of Milton's name, of those lines and of those sounds, Croteam's community manager answered on 4 December 2026, in a message on the studio's official Discord server: "its okay, as long as its not monetized". That is a studio being kind to a fan project, not a licence: everything of Croteam's stays Croteam's, the extension stays free, with nothing in it for sale, and whatever Croteam asks to have changed or removed will be.

The same notice travels with the extension in [NOTICE.md](NOTICE.md). The [research](docs/research/talos-principle-and-milton.es.md) the project is based on is in Spanish.

## License

The original parts of this project (its code, artwork, typeface and text) are released under the [MIT License](LICENSE), © 2026 Mario Muro (sirMario97).

That licence does not cover, and cannot grant any right to, what belongs to Croteam: the lines quoted in `src/quotes.js` and `SEALED` in `src/hidden.js`, the sounds in `media/sounds/game/`, and the character of Milton and the world he comes from.

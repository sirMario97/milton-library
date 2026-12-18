# Changelog

## Unreleased

### Added

- **He rests when nobody is at the window.** With the VS Code window in the background or minimised he makes no sound and no remark; after 5 seconds his eye shuts, and after 20 the process that reads the mouse pointer is stopped. He is back as soon as the window is. New setting `milton.restInBackground`, on by default.

### Changed

- **Asleep, he costs next to nothing.** The process that reads the mouse pointer is stopped while he sleeps as well, and his page looks at the clock 4 times a second and no longer at every frame. Once it has stopped, the mouse moving outside his panel does not wake him; anything you do in VS Code does.
- **Waking by himself is now a look around.** Every `milton.sleepForMinutes` he opens his eye for 10 seconds, in silence, and shuts it again. He used to stay up for five minutes out of every ten with nobody there, blinking and beeping.
- **What happens by itself is not somebody being there.** A build ending or a command running in the terminal no longer wakes him or keeps him awake. Asleep, he opens his eye to look, says what he has to say without a sound, and shuts it again.
- A nap of less than a minute ends without the beep of his eye opening.
- Keys and clicks anywhere in the window count as activity (VS Code 1.89 and later): he no longer dozes off while you work in the terminal.

- **What he says can be read whole.** A sentence that did not fit under his eye used to be shown in pieces of one to three lines, up to a dozen of them in a small panel. Now his eye leaves the screen to the sentence and comes back when it has been read. In the smallest panels, where a long one does not fit even so, it scrolls, and each line stays up for at least 4 seconds. Short remarks are still written under his eye.
- **He finishes his sentences.** A click or another remark used to cut off the one he was writing. Now a click makes the rest of it appear at once, and another remark waits for its turn.
- **The question stays in sight** above its answers in more sizes of panel, and where there is no room for both, a click outside the answers has him ask it again.
- **The sounds are half as loud** by default: `milton.soundVolume` is now 9 (it was 18). If you had set it yourself, it stays as you left it.
- Linux is no longer untested: he has been tried there and works.

### Fixed

- With `milton.followEditor` off, moving the text cursor or scrolling did not keep him awake.

## 0.2.0

The first version on the Marketplace, marked there as a preview: it has not been tried on macOS or Linux yet.

### Added

- **Whole-screen mouse tracking, on by default**, with helper processes for Windows, macOS and Linux (the last two untested). The eye button stops it.
- **Divided attention.** With tracking on, Milton follows what is going on 80% of the time and looks around on his own for 20%; with it off, the other way round, and he only notices what happens inside the window.
- **More things that catch his eye.** Tasks and builds, the terminal, debugging, files created or deleted, tab changes, scrolling in the editor.
- **Sleep in cycles.** He dozes off after 5 minutes without activity, sleeps for 5 minutes, wakes by himself and dozes off again if nothing has changed. New setting `milton.sleepForMinutes`.
- **Switching on and off.** The blue light on the case switches the terminal off; a click switches it on. There is also a command and a button in the header. Switched off, he neither speaks nor runs any process.
- **Sounds.** Seven of them: the switch-on, the switch-off, a low beep when his eye blinks or changes its look, a high blip for every letter he writes, and three for being answered (two notes when he waits for an answer, a click when one is picked, a tap for each key as it is typed in). They come in two sets: cut and cleaned from recordings of the game (the default) and synthesised for the extension (`milton.gameSounds`). His eye is heard while he writes too, and the switch-on and the switch-off every time his screen comes on or goes off, also when his panel is collapsed or hidden and shown again. Settings for the overall volume (`18` by default), the eye's and the letters', and for files of your own (`milton.sound`, `milton.soundVolume`, `milton.movementVolume`, `milton.typingVolume`, `milton.soundFiles`).
- **Lines from the game.** When clicked, Milton sometimes answers with one of 24 short lines quoted from *The Talos Principle*. Setting `milton.gameQuotes`.
- **Ranks and the certification.** Everybody starts as a guest. Three days later Milton offers his certification: five questions put on his screen and answered there by picking a line, which is then typed in as in the game. It ends in a refusal that makes a candidate of the guest; five days later a second part makes an administrator. The days are days on the calendar. He addresses you by your rank. Commands to apply, to see and to erase what he has on file.
- **Cases.** The terminal also comes in dark blue, gold and black, besides the beige of the game. Each belongs to a rank: blue to candidates, gold to administrators, black to founders, a rank that is given with a key. Setting `milton.caseColor`, and a command that lists the colours your rank has.
- **What shows through.** One glitch in twenty (on average one every 40 minutes) lets a block of the Archive show for a couple of seconds where his eye was: a sentence with some of its words readable and the rest in hexadecimal. Twelve sentences of the extension's own, in both languages, and two that are all bytes: a hidden quotation from another Croteam game, which `milton.gameQuotes` takes away, and a present for whoever decodes it.
- The **Milton** output channel now records what he says and why.
- **Credits and rights.** The README, the new `NOTICE.md` and the extension's description say that *The Talos Principle*, Milton and the quoted lines are Croteam's, and that the author of the extension holds no rights to them. The same goes for the sounds taken from the game.
- **Licence.** The project's own code, artwork, typeface and text are released under the MIT License.

### Changed

- **Blinking.** Each blink lasts 30% longer (0.33 s instead of 0.23 s) and he blinks far less: 3 or 4 times a minute instead of 16, also when things are moving on screen. At least 10 s pass between one blink and the next.
- **He speaks less often.** Between one unprompted remark and the next at least 3 minutes pass with `normal` (it was 45 s), 10 minutes with `quiet` (it was 2.5) and 45 s with `chatty` (it was 15). Saving with errors, fixing them or a failed task are not remarked on more than once every 5 minutes (it was 2 or 3). A click is still always answered.
- **The eye is always made of characters.** In small panels it used to stop being drawn with characters and turn into lines. Now it is characters at any size, in the extension's icon too.
- **He writes at the pace of the game:** 15 letters a second instead of 30, which is the rhythm of the terminal's blips, so that each letter has its own.
- **Resizing the panel no longer takes him apart.** He used to be drawn afresh for every pixel of the drag: the keyboard came and went, the monitor shrank by 12 pixels and grew back, and every character of the eye changed at once. Now, while you drag, the picture he already has is only stretched, without delay, and he is drawn afresh once when the size holds still. And as the panel grows the monitor never shrinks.
- On Windows the sounds no longer arrive late: the processes that play them (one for his voice and one for his eye) stay open while they are needed, and each sound starts within about 10 ms instead of 300.

### Fixed

- **He really looks at the text cursor.** Its position used to be worked out as a fraction of the window, and with the bottom panel open the eye looked up to 400 pixels below where the typing was. It is now worked out by row and column, with the editor's font size, and is within 20 pixels. Typing a new line at the bottom of the page no longer makes him look at the centre when the editor scrolls.
- **Dragging the corner of the panel no longer makes him flicker.** When width and height change together, VS Code gives the panel, for every move of the mouse, first the height from before the drag and then the new one; Milton jumped between his large size and a miniature. He now recognises that to-and-fro and, while it lasts, uses only the room that is there in every frame: he does not grow until the corner is let go (about 0.6 s later) and, when the panel is made smaller, shrinks with it.
- With a zoom or display scale other than the assumed one, a quick sweep of the mouse kept whole-screen tracking from calibrating.
- The one-pixel tremble of a mouse at rest counted as movement; it pulled his eye off the text cursor and kept him from falling asleep.
- An autosave in the middle of typing made him look at the tab.

## 0.1.0

First version.

- A pixel-art terminal in the Explorer, with an eye in ASCII, human or serpent style.
- The eye blinks, changes expression, falls asleep and follows the mouse over the panel, the text cursor in the editor and, on Windows and as an option, the mouse anywhere on screen.
- Remarks on screen, in English and Spanish, about saves with errors, fixes, `TODO`s, tasks, debugging, large pastes and deletions, the hour and absences.
- Four screen colours, and settings for how often he speaks, the caption and the effects.
- The panel opens by itself the first time; after that, the **Milton** button in the status bar brings it into view.

# How Milton behaves

What he looks at, what he sounds like and how often he speaks, with the numbers behind each. The settings named here are listed in the [README](../README.md#settings).

- [How he divides his attention](#how-he-divides-his-attention)
- [When he rests](#when-he-rests)
- [Ranks and the certification](#ranks-and-the-certification)
- [Sounds](#sounds)
- [How he writes](#how-he-writes)
- [How often he speaks](#how-often-he-speaks)
- [Lines from the game](#lines-from-the-game)
- [What shows through](#what-shows-through)

## How he divides his attention

Milton does not stare at the mouse all day. His time is cut into stretches of a few seconds, and in each he either **follows what is going on** or **looks around on his own**:

| Whole-screen tracking | Follows what is going on | Looks around | What counts as "what is going on" |
|---|---|---|---|
| On (the default) | 80% | 20% | The mouse anywhere on screen, and everything in the next row |
| Off | 20% | 80% | Only what happens inside the VS Code window: the mouse over his panel, the text cursor, what you hover or scroll in the editor, tasks, the terminal, debugging, files |

Some things get his attention even when his mind is elsewhere: a click on him, a task starting or ending, a debug session beginning, a save with errors.

The eye button in the header of his panel stops whole-screen tracking; while it is stopped the button shows a closed eye, and starts it again.

### How he knows where the text cursor is

VS Code does not tell extensions where on screen the text cursor is, only on which line and at which character. Milton works it out: he counts the visible rows above the cursor and the columns up to it (a tab jumps to the next tab stop), multiplies them by the line height and character width that follow from your `editor.fontSize` and `editor.lineHeight`, and adds the room taken by the title bar, the tabs and the line-number margin. To know where he himself is inside the window, the mouse only has to cross his panel once; he remembers it between sessions and, until then, assumes he is where he starts out, low in the left sidebar.

Measured in a real VS Code window, the point he works out is within 20 pixels of the real cursor, with the bottom panel open or closed. There are cases where he does less well:

- **Word wrap** (`editor.wordWrap`, on by default in Markdown). Each wrapped line takes more than one row and VS Code does not say how many, so the point ends up too high.
- **Very long lines** with the editor scrolled to the right: the point stays at the edge of the editor.
- **Two or more columns of editors.** He assumes they are all the same width and that the editor reaches the right edge of the window; with the secondary sidebar open, the second column is off.

A mouse lying on the desk trembles by a pixel now and then while you type. That does not count as movement: it neither pulls his eye off the text cursor nor keeps him from falling asleep.

### The mouse anywhere on screen

VS Code does not tell any extension where the pointer is: a panel only receives the mouse while it is over it. To follow it across the whole screen, Milton runs a small helper process that reads the pointer position some 30 times a second, and nothing else. It uses what each system already has:

| System | Helper process | Status |
|---|---|---|
| Windows | Windows PowerShell | Tested |
| macOS | `osascript` (JavaScript for Automation) | Written, **not tried on a Mac** |
| Linux | `python3` with X11 | Tried on one machine |

On Linux under Wayland the helper talks to XWayland, which only knows the pointer position while it is over an X11 window. That covers the VS Code window itself unless it was started as a native Wayland client. If the helper cannot start (no `python3`, no X11 display), Milton notes it in his log, says so once and behaves as he does with tracking off.

The helper reports the position in the system's units, which are not the panel's. Milton learns how the two relate when the mouse crosses him once, and uses it again next time if the window is still in the same place and the same size. Until then he uses an estimate that is good enough to turn his eye the right way.

The first time the helper starts, Milton shows a notification that explains it, with a button to stop it.

The helper runs only while there is somebody for him to follow the mouse for: a Milton in sight and awake, in a window that is not in the background (see the next section).

## When he rests

Milton is for whoever is at the window. When nobody is, he rests: his eye shut, a few z's drifting off it, the light on his case pulsing slowly.

| | What sends him to rest | Meanwhile | What brings him back |
|---|---|---|---|
| **The window is in the background** | the VS Code window loses the focus: another program in front of it, or the window minimised | nothing at all | the window getting the focus back, or a click on him |
| **Nothing is happening** | `milton.sleepAfterMinutes` (5) without a sign of life | every `milton.sleepForMinutes` (5) he opens his eye for 10 seconds, in silence, and shuts it again | any sign of life |

**With the window in the background** it goes in three steps, so that a glance at another program costs nothing:

| When | What happens |
|---|---|
| at once | His sounds stop, the one of his writing included. He makes no remark, and none is used up: what he would have said is simply not said. He is no longer told where the mouse or the text cursor is. |
| after 5 seconds | His eye shuts, without its beep. A sentence he was writing appears whole at once and has its usual time on the screen first; a question of the certification stays up, and he rests when it is gone. |
| after 20 seconds | The helper process that reads the mouse is stopped. On Windows the two programs that play his sounds close by themselves after two minutes without one. |

When the window is back his eye opens at once, with its beep only if the rest lasted more than a minute. `milton.restInBackground` turns all of this off: he then carries on in the background as he does in front.

**A sign of life** is any of these:

- the mouse moving: over his panel always, and anywhere on screen while the helper is running;
- the text cursor moving, an edit, a scroll or the mouse resting on a word in an editor;
- a click or a key on him;
- from VS Code 1.89 on, a key or a click anywhere in the window (typing in the terminal, say): VS Code itself says whether the window is in use, and Milton asks every half minute.

What happens by itself is not one: a task or a debug session starting or ending, a terminal opening or a command running in it, a file being created, deleted or renamed. Awake, he looks at it, and it does not keep him from dozing off. Asleep, he opens his eye, looks, says what he has to say about it without a sound (the sentence appears whole), and shuts his eye again.

**Asleep**, for either reason:

- He makes no sound. Waking is heard only after a nap of a minute or more.
- The helper that reads the mouse is stopped, 20 seconds after his eye shuts. From then on the mouse moving outside his panel does not wake him; anything VS Code notices does.
- His page looks at the clock 4 times a second and not at every frame. Measured in a real window: 4 steps a second asleep, 42 awake.

## Ranks and the certification

In the game the terminal offers an administrator account "pending certification", the test ends in a refusal, and much later Milton grants the status with a piece of sophistry. Here it is the same in small, with questions of this project's own.

| Rank | How it is reached | Its case |
|---|---|---|
| `guest` | everybody starts here | beige |
| `candidate` | the first part of the certification, which opens 3 days after his first day with you | dark blue |
| `admin` | the second part, which opens 5 days after the first | gold |
| `founder` | not certified: given, with a key | black |

The days are days on the calendar: opening and closing VS Code any number of times in a day brings nothing nearer, and neither does leaving it open. A rank may choose its own case and those of the ranks below it; asked for one it does not have, Milton keeps the beige case and says why. He addresses you by your rank, and his start-up text shows it (`admin@local`).

**How it goes.** Once a part is open, Milton offers it the next time he is in use: a few seconds after he has started or, in a VS Code that was never closed, within some twenty minutes of the day beginning. "Begin?", "Yes" or "Later". "Later" is taken for an answer until the next day. **Milton: Apply for Certification** asks for it by name, and says how many days are left if it is too soon.

<p align="center">
  <img src="images/question.png" width="440" alt="A question on Milton's screen with three numbered answers, the second one lit">
</p>

- He says each question, and then the answers to pick from take his screen, numbered. Pick one with a click, with its number, or with the arrow keys and Enter (click his panel first so that it has the keyboard).
- The question stays above the answers where there is room for both. Where there is not, click him anywhere that is not an answer and he asks it again.
- As in the game, the answer picked is then typed in as if by hand, key by key, before it is sent.
- **Part one** is five questions out of eight. No answer is right; all are filed. It ends with the application turned down, and you are a candidate.
- **Part two** asks about the same five things from another side and compares each answer with the one on file. However many contradictions he finds, he finds in the number a reason to grant the status.
- A question left unanswered for two minutes is taken down, and the application with it; nothing is lost but the answers so far. While he waits for an answer he makes no other remarks.

**Founder.** A founder has every case from the start, and can still take the certification. The rank is given with a key, typed into **Milton: Enter Founder Key**; the same key works on any machine. The extension only knows the fingerprints of its keys, with one exception: a key is hidden in the extension itself, for whoever looks closely at what his Archive lets slip. The lock is an honest one, not a strong one: the code is open, and anyone who wants the black case badly enough can have it.

**What is kept.** The rank, the day it began and the answers of part one, in VS Code's local storage; with Settings Sync on they follow you to your other machines. **Milton: Show user.prof** has him say what he has on file, and **Milton: Erase user.prof** erases it, founder status included.

## Sounds

Milton has seven sounds:

| Sound | When it is heard |
|---|---|
| Switch-on | whenever his screen comes on: when his panel appears (at the start of a session, and each time it is shown again after being hidden or collapsed), on a reboot and when he is switched on |
| Switch-off | whenever his screen goes off: when he is switched off, and when his panel is collapsed, hidden or closed |
| Eye movement | when he blinks, when his look changes, when his eye opens, when he dozes off, and when he wakes from a nap of a minute or more |
| Letter | a blip for every letter he writes; spaces are silent |
| Prompt | two notes when he has asked something and the answers go up |
| Pick | a click when an answer is picked |
| Answer key | a tap for each key as that answer is typed in, and one more for the key that sends it |

He has two voices. One is for the switch-on, the switch-off, the letters and the keys of an answer, and it says one thing at a time: a switch cuts off whatever he was writing. The other is his eye's, which is heard while he writes too; the prompt and the pick use it as well. Two gestures in a row (a blink and a frown at once) sound as one, and his eye keeps quiet while a switch sound is playing. Asleep he makes no sound, and neither does he in a window that is in the background ([When he rests](#when-he-rests)). With several Miltons in sight only one is heard, though each is heard coming on and going off.

**Where they come from.** There are two sets of the same seven sounds, and `milton.gameSounds` chooses between them:

- **From the game** (the default). They are cut from recordings of *The Talos Principle* made by the author of this project: the terminal as it is used, the low beep it gives when its eye moves, the high blip that sounds while it prints text, the terminal as it is left, and a conversation with it: the two notes with which it waits for an answer, the click of one being picked, and the taps of that answer being typed in. The recordings also carry the game's music, wind and footsteps. To take those out, only the frequencies that stand out above the background are kept for each sound, the background being measured in the moments before and after it; below 1 kHz, where the music is, the switch-off sound is left with nothing. The letter blip is the average of the fourteen that sound in the recording, which turned out to be identical. They belong to Croteam: see [Credits and rights](../README.md#credits-and-rights).
- **Synthesised** for this extension, in the manner of a tube monitor: the click of the relay, the thump and hum of the tube charging, the rising whine, a beep; a short buzz for the eye and a blip for the letters; two notes, a tick and a tap for the answers. They are recordings of nothing.

**He writes at the pace of the game.** In the game the terminal blips every 67 ms while it prints. Milton writes at that pace, 15 letters a second, so that each letter has its own. The start-up text goes by much faster and blips at that same pace, with a pause at the end of each line, as it sounds in the game.

**Volume.** `milton.soundVolume` is the overall volume. The eye's beep and the letters' blip are a good deal quieter than a switch, because they are heard all day; `milton.movementVolume` and `milton.typingVolume` (which also governs the keys of an answer) turn each up or down: `100` is as they come, `0` silences them and the most is `200`.

**Sounds of your own.** Name the files in the `milton.soundFiles` setting:

```json
"milton.soundFiles": {
  "powerOn": "C:\\Users\\you\\Sounds\\on.wav",
  "powerOff": "C:\\Users\\you\\Sounds\\off.wav",
  "move": "C:\\Users\\you\\Sounds\\eye.wav",
  "key": "C:\\Users\\you\\Sounds\\letter.wav",
  "prompt": "C:\\Users\\you\\Sounds\\prompt.wav",
  "select": "C:\\Users\\you\\Sounds\\pick.wav",
  "reply": "C:\\Users\\you\\Sounds\\answer-key.wav"
}
```

The files stay on your machine; the extension does not distribute them. `WAV` (16-bit PCM) is the one to use: it works on every system and respects the volume, and for `key` and `reply` it is required. Other formats depend on each system's player (`MP3` on Windows and macOS, `OGG` on Linux) and are untested.

**Who plays them.** The operating system (PowerShell on Windows, `afplay` on macOS, `paplay`, `pw-play` or `aplay` on Linux), not the panel: VS Code does not let a panel make a sound until it has been clicked, and the start-up would be mute. On Windows, PowerShell takes some three tenths of a second to start, too long for a blip that goes with a letter; so it is started at the beginning and kept open, and each sound after that starts within about 10 ms. There are two such processes, one for each voice, because a Windows program plays one sound at a time and it is the system that mixes what different programs play; that is how the eye's beep is heard over the letters without cutting them off. They close after two minutes without a sound and when Milton is switched off. On macOS and Linux the player is started for each sound, and that is **untested**.

The blips of a sentence are not sent one by one. The panel says at which moment each letter will appear, and from that a single file is made with a blip at each of those moments and played once: the rhythm comes out exact even if the system is slow.

## How he writes

A sentence is never cut into pieces. Where it goes depends on the size of his screen and the length of what he has to say:

1. **Under his eye**, if all of it fits there.
2. **On the whole screen**, if it does not. His eye goes off the top, the sentence is written, and when it has been up long enough to be read his eye comes back, with the look he said it with.
3. **Scrolling**, if it does not fit even there, which happens in the smallest panels. Each finished line stays up for at least 4 seconds before another pushes it off the top; if that means waiting, he waits.

In a sidebar of ordinary size (337 × 199 pixels, with the display at 100%) about one line in sixteen fits under his eye, and five in six fit on the whole screen. Make his panel bigger and more of them leave his eye where it is.

**How long it stays.** Between 3 and 8 seconds once it is written, depending on its length.

**He finishes his sentences.** A click while he is writing does not cut him short: the rest of the sentence appears at once (one that scrolls goes on at its own pace), and the next click gets an answer. If something happens that deserves a remark while he is writing another, it waits until this one has been written and has been up for 2.5 seconds.

With `milton.showCaption` on, what he says is also repeated in plain text under the terminal.

## How often he speaks

There are two kinds of line:

- **Answers to a click.** Click the terminal and he always answers. About four times in ten it is with a line from the game (see the next section).
- **Unprompted remarks**, about what you are doing. These are spaced out, and how far depends on `milton.chattiness`:

| `milton.chattiness` | Between one unprompted remark and the next, at least |
|---|---|
| `quiet` | 10 minutes |
| `normal` (the default) | 3 minutes |
| `chatty` | 45 seconds |
| `mute` | he never speaks on his own |

Besides that, each subject has a wait of its own and does not always get a remark. With `normal`:

| Reason | Comes up again no sooner than | Odds each time |
|---|---|---|
| Saving with errors | 5 minutes | 55% |
| Fixing the errors | 5 minutes | 60% |
| A task that fails | 5 minutes | 55% |
| Starting to debug | 10 minutes | 50% |
| Writing a `TODO`, pasting or deleting a large block | 15 minutes | 60–70% |
| Coming back after a while away, waking him | 15 minutes | 50–90% |
| A stray thought, for no reason | 20 minutes | on average, one every half hour |

`quiet` brings those odds down to less than half and `chatty` nearly doubles them. The greeting when he is switched on does not count as an unprompted remark. The **Milton** output channel records every line and its reason, in case you want to know why he said something.

## Lines from the game

Nearly everything Milton says was written for this extension, in imitation of his voice. In addition, when the terminal is clicked, about four times in ten he answers with one of 24 short lines the character really says in *The Talos Principle* (2014), such as "There is only me, and you, and an eternity of doubt."

- They are in [src/quotes.js](../src/quotes.js), apart from the rest.
- The English is word for word, checked against a log of the game's terminal sessions.
- The Spanish is **this project's translation**, not the game's official localisation.
- They belong to Croteam and are quoted with attribution, with its go-ahead for as long as the extension is not monetised (see [Credits and rights](../README.md#credits-and-rights)). Emptying the two lists in that file takes them out.
- The `milton.gameQuotes` setting switches them off.

## What shows through

Milton's picture glitches now and then: on average, every two minutes. One in twenty of those glitches (5%; on average one every 40 minutes while he is awake) lets something more through: for about two and a half seconds a block of the Archive shows where his eye was.

<p align="center">
  <img src="images/archive.png" width="440" alt="A block of the Archive on Milton's screen: a few readable words among rows of hexadecimal bytes">
</p>

- It is a sentence. Some of its words can be read; the others have rotted and appear as the bytes they are stored in, in hexadecimal (UTF-8). Whoever turns those bytes back into letters has the whole sentence.
- Which words rot changes every time, so with patience a sentence can also be pieced together without decoding anything. On a small screen fewer of them rot, because a byte takes three times the room of a letter.
- There are twelve sentences, written for this extension, in English and in Spanish. None comes up again until all of them have. They are not listed here, so as not to spoil them: they are in [src/hidden.js](../src/hidden.js).
- Two more always appear as bytes only, with not a word to read. One is not this project's: a quotation from another Croteam game, which like the lines from the game belongs to Croteam; `milton.gameQuotes` takes it away. The other is worth the trouble of decoding.
- Nothing shows while Milton is speaking or asleep, nor with `milton.crtEffects` off, nor when VS Code is set to reduce motion. If Milton has something to say, the block goes and he says it.
- How often is `LEAK_CHANCE` and the timings are in `LEAK`, in `media/milton.js`.

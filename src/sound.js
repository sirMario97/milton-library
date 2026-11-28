'use strict';

const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/*
 * Milton's sounds: switching on, switching off, the beep his eye makes when
 * it moves, the blip of each letter he writes, the two notes with which he
 * waits for an answer, the click of one being picked, and the tap of each
 * key as that answer is typed in.
 *
 * They are played by the operating system, from the extension host, and not
 * by the webview: a page inside VS Code may not make a sound until it has
 * been clicked, which would silence exactly the moment that matters, the
 * start-up. Each system already ships a program that plays a file:
 *
 *   Windows  Windows PowerShell (System.Media.SoundPlayer)
 *   macOS    afplay
 *   Linux    paplay, pw-play or aplay, whichever is there
 *
 * Starting PowerShell takes a few tenths of a second, too long for a blip
 * that belongs to one letter. So on Windows PowerShell is started the first
 * time a sound is wanted and kept: it reads the files to play from its
 * standard input, one line each, and ends with the extension host.
 *
 * He has two voices. One is for the switch and for his writing; the other
 * is his eye's, so that a blink is heard while he writes. A program plays
 * one sound at a time, and the system mixes what different programs play:
 * hence a player process for each voice (on Windows, a kept PowerShell for
 * each).
 *
 * A letter's blip is not sent on its own: for each stretch of writing the
 * webview says when its letters will appear, and one file with a blip at
 * each of those moments is made here and played once (see renderTyping).
 * That keeps the rhythm exact whatever the delays.
 *
 * There are two sets of the same seven sounds in media/sounds/: "game", cut
 * out of recordings of The Talos Principle, and "synth", synthesised for
 * this project (see test/harness/render-sounds.js). milton.soundFiles
 * replaces any of them with a file of the user's own.
 */

const BUILT_IN = { powerOn: 'power-on.wav', powerOff: 'power-off.wav', move: 'move.wav', key: 'key.wav', prompt: 'prompt.wav', select: 'select.wav', reply: 'reply.wav' };
const SETS = ['game', 'synth'];

/**
 * How loud each sound is against the others. The files are all at full
 * level; a sound heard with every blink and every letter has to sit well
 * below one heard twice a day.
 */
// (in the game the prompt is some 2.4 times as loud as the eye's beep and the click 1.7 times; here a little less)
const MIX = { powerOn: 1, powerOff: 1, move: 0.15, key: 0.08, prompt: 0.3, select: 0.22, reply: 0.07 };

/**
 * Which voice each sound is played on.
 * @type {Record<string, 'voice' | 'eye'>}
 */
const CHANNEL = { powerOn: 'voice', powerOff: 'voice', key: 'voice', reply: 'voice', move: 'eye', prompt: 'eye', select: 'eye' };

/** On the first voice a switch outranks his writing: it cuts it short and is never cut short by it. */
const RANK = { key: 2, powerOn: 3, powerOff: 3 };

const MOVE_GAP_MS = 700; // two eye sounds closer than this are one gesture (a blink and a frown, his eye opening and the look that follows)
const HELPER_IDLE_MS = 2 * 60 * 1000; // the helpers are let go after this long without a sound
const TYPING_MAX_S = 30;

/**
 * What a WAV file holds, or null for anything that is not 16-bit PCM.
 * @param {Buffer} bytes
 * @returns {{rate: number, channels: number, start: number, length: number, seconds: number} | null}
 */
function wavInfo(bytes) {
  if (bytes.length < 44 || bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WAVE') return null;
  let format = null;
  let at = 12;
  while (at + 8 <= bytes.length) {
    const id = bytes.toString('latin1', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ' && body + 16 <= bytes.length) {
      format = { pcm16: bytes.readUInt16LE(body) === 1 && bytes.readUInt16LE(body + 14) === 16, channels: bytes.readUInt16LE(body + 2), rate: bytes.readUInt32LE(body + 4) };
    } else if (id === 'data') {
      if (!format || !format.pcm16 || !format.channels || !format.rate) return null;
      const length = Math.min(bytes.length - body, size);
      return { rate: format.rate, channels: format.channels, start: body, length, seconds: length / (2 * format.channels * format.rate) };
    }
    at = body + size + (size & 1);
  }
  return null;
}

/**
 * Turn a 16-bit PCM WAV file down (or up). Doing it here means the volume
 * setting works the same with every player, including those that have no
 * volume option. Returns null for anything that is not 16-bit PCM.
 * @param {Buffer} bytes
 * @param {number} volume 1 = as it is
 */
function scaleWav(bytes, volume) {
  const info = wavInfo(bytes);
  if (!info) return null;
  const out = Buffer.from(bytes);
  const end = info.start + info.length;
  for (let i = info.start; i + 1 < end; i += 2) {
    const v = Math.round(bytes.readInt16LE(i) * volume);
    out.writeInt16LE(v > 32767 ? 32767 : v < -32768 ? -32768 : v, i);
  }
  return out;
}

/** The samples of a 16-bit PCM WAV as one channel, or null. */
function wavSamples(bytes) {
  const info = wavInfo(bytes);
  if (!info) return null;
  const frames = Math.floor(info.length / (2 * info.channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < info.channels; c++) sum += bytes.readInt16LE(info.start + (i * info.channels + c) * 2);
    samples[i] = sum / info.channels;
  }
  return { rate: info.rate, samples };
}

/**
 * One WAV file with the letter's blip at each of the given moments.
 * @param {number[]} onsetsMs when each letter appears, from the start of the file
 * @param {{rate: number, samples: Float32Array}} key the blip
 * @param {number} gain
 * @returns {{bytes: Buffer, seconds: number} | null}
 */
function renderTyping(onsetsMs, key, gain) {
  const onsets = onsetsMs.filter((ms) => Number.isFinite(ms) && ms >= 0 && ms <= TYPING_MAX_S * 1000);
  if (!onsets.length || !key || !key.samples.length) return null;
  const last = Math.max.apply(null, onsets);
  const total = Math.ceil((last / 1000) * key.rate) + key.samples.length + Math.ceil(key.rate * 0.01);
  const mix = new Float32Array(total);
  for (const ms of onsets) {
    const at = Math.round((ms / 1000) * key.rate);
    for (let i = 0; i < key.samples.length; i++) mix[at + i] += key.samples[i] * gain;
  }
  const bytes = Buffer.alloc(44 + total * 2);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(36 + total * 2, 4);
  bytes.write('WAVEfmt ', 8, 'latin1');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); // PCM
  bytes.writeUInt16LE(1, 22); // one channel
  bytes.writeUInt32LE(key.rate, 24);
  bytes.writeUInt32LE(key.rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'latin1');
  bytes.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i++) {
    const v = Math.round(mix[i]);
    bytes.writeInt16LE(v > 32767 ? 32767 : v < -32768 ? -32768 : v, 44 + i * 2);
  }
  return { bytes, seconds: total / key.rate };
}

const powershell = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/**
 * The programs that can play `file` on a platform, best first, each started
 * for that one file. `volume` is for the players that take one; the file's
 * path travels in the environment on Windows so that no quoting can go wrong.
 * @returns {{exe: string, args: string[], env?: Record<string, string>}[]}
 */
function playCommands(platform, file, volume) {
  if (platform === 'win32') {
    const script = /\.wav$/i.test(file)
      ? '(New-Object System.Media.SoundPlayer $env:MILTON_SOUND).PlaySync()'
      : [
          // anything else (mp3, wma...) goes through Windows Media Foundation
          'Add-Type -AssemblyName PresentationCore',
          '$p = New-Object System.Windows.Media.MediaPlayer',
          '$p.Open([uri]$env:MILTON_SOUND)',
          '$p.Volume = [double]$env:MILTON_VOLUME',
          '$n = 0',
          'while (-not $p.NaturalDuration.HasTimeSpan -and $n -lt 100) { Start-Sleep -Milliseconds 20; $n++ }',
          '$p.Play()',
          'if ($p.NaturalDuration.HasTimeSpan) { Start-Sleep -Milliseconds ([int]$p.NaturalDuration.TimeSpan.TotalMilliseconds + 150) } else { Start-Sleep -Seconds 3 }',
        ].join('\n');
    return [
      {
        exe: powershell(),
        args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
        env: { MILTON_SOUND: file, MILTON_VOLUME: String(Math.min(1, volume)) },
      },
    ];
  }
  if (platform === 'darwin') return [{ exe: '/usr/bin/afplay', args: ['-v', String(volume), file] }];
  if (platform === 'linux') {
    return [
      { exe: 'paplay', args: ['--volume=' + Math.round(volume * 65536), file] },
      { exe: 'pw-play', args: ['--volume=' + volume, file] },
      { exe: 'aplay', args: ['-q', file] },
    ];
  }
  return [];
}

/**
 * The PowerShell that stays: a line "P<path>" plays that WAV file, cutting
 * short whatever was playing, and "S" stops it. Paths come in base64 (UTF-8)
 * because PowerShell reads its input in the console's code page. Every line
 * is answered with "ok" or "error ...". Written without double quotes so it
 * survives argument quoting.
 */
function helperScript() {
  return [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    '$quiet = New-Object System.Media.SoundPlayer',
    "[Console]::Out.WriteLine('ready')",
    'while ($true) {',
    '  $line = [Console]::In.ReadLine()',
    '  if ($line -eq $null) { break }', // the extension host is gone
    '  if ($line.Length -lt 1) { continue }',
    '  try {',
    "    if ($line.Substring(0, 1) -eq 'S') {",
    '      $quiet.Stop()',
    '    } else {',
    '      $file = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Substring(1)))',
    '      (New-Object System.Media.SoundPlayer $file).Play()',
    '    }',
    "    [Console]::Out.WriteLine('ok')",
    '  } catch {',
    "    [Console]::Out.WriteLine('error ' + $_.Exception.Message)",
    '  }',
    '}',
  ].join('\n');
}

/** A kept PowerShell process and the conversation with it. */
class Helper {
  /**
   * @param {{warn: Function, info: Function}} log
   * @param {string} [name] which voice it is, for the log
   */
  constructor(log, name) {
    this.log = log;
    this.name = name || 'voice';
    this.child = null;
    this.waiting = [];
    this.buffer = '';
    this.failures = 0;
    this.idleTimer = null;
    /** how many lines it has answered "ok" to; read by the tests */
    this.played = 0;
  }

  /** False once it has failed to start too often: the caller falls back to one process per sound. */
  get usable() {
    return this.failures < 3;
  }

  /** Start the process if it is not running. Says whether it is there to be used. */
  start() {
    if (this.child) return true;
    let child;
    try {
      child = cp.spawn(powershell(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', helperScript()], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (err) {
      this.failures = Infinity;
      this.log.warn('could not start the sound helper: ' + String((err && err.message) || err));
      return false;
    }
    this.child = child;
    this.buffer = '';
    const startedAt = Date.now();
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let nl;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        if (line === 'ready') {
          this.log.info('sound helper (' + this.name + ') ready after ' + (Date.now() - startedAt) + ' ms');
          continue;
        }
        const next = this.waiting.shift();
        if (!next) continue;
        if (line === 'ok') {
          this.failures = 0;
          this.played++;
          next(0);
        } else {
          this.log.warn('the sound helper says: ' + line);
          next(1);
        }
      }
    });
    child.stdin.on('error', () => {}); // a write to a helper that has just died
    const gone = (why) => {
      if (this.child !== child) return;
      this.child = null;
      // not installed, or dying as soon as it starts: it will not do better next time
      if (Date.now() - startedAt < 5000) this.failures++;
      if (why) this.log.warn('the sound helper stopped: ' + why);
      for (const next of this.waiting.splice(0)) next(null);
    };
    child.on('error', (err) => {
      if (err && err.code === 'ENOENT') this.failures = Infinity;
      gone(String((err && err.message) || err));
    });
    child.on('exit', (code) => gone(code ? 'exit code ' + code : ''));
    return true;
  }

  /**
   * @param {string} line
   * @returns {Promise<number | null>} 0 = done, 1 = the helper could not, null = no helper
   */
  send(line) {
    if (!this.start()) return Promise.resolve(null);
    this.keepAlive();
    return new Promise((resolve) => {
      this.waiting.push(resolve);
      try {
        this.child.stdin.write(line + '\n');
      } catch {
        // the exit handler settles everything that is waiting
      }
    });
  }

  /** It is still wanted: put off the moment it is let go. */
  keepAlive() {
    if (!this.child) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), HELPER_IDLE_MS);
    if (this.idleTimer.unref) this.idleTimer.unref();
  }

  play(file) {
    return this.send('P' + Buffer.from(file, 'utf8').toString('base64'));
  }

  /** Cut short what it is playing. */
  silence() {
    if (this.child) this.send('S');
  }

  /** Let the process go. Whoever was waiting for an answer from it gets none. */
  stop() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    const child = this.child;
    this.child = null;
    for (const next of this.waiting.splice(0)) next(null);
    if (!child) return;
    try {
      child.stdin.end(); // it leaves by itself when its input closes
      child.kill();
    } catch {
      // already gone
    }
  }
}

/**
 * Plays his sounds through the operating system: which file, how loud, on
 * which of his two voices, and what gives way to what.
 */
class SoundPlayer {
  /**
   * @param {object} opts
   * @param {string} opts.mediaDir  the extension's media folder
   * @param {string} opts.cacheDir  somewhere to keep turned-down copies and the typing tracks
   * @param {{info: Function, warn: Function}} [opts.log]
   * @param {string} [opts.platform]
   */
  constructor(opts) {
    this.mediaDir = opts.mediaDir;
    this.cacheDir = opts.cacheDir;
    this.log = opts.log || { info() {}, warn() {} };
    this.platform = opts.platform || process.platform;
    /** the player process of each voice, where every sound starts one of its own */
    this.children = { voice: null, eye: null };
    /** on Windows, the PowerShell kept for each voice */
    this.helpers = this.platform === 'win32' ? { voice: new Helper(this.log, 'voice'), eye: new Helper(this.log, 'eye') } : null;
    /** what his voice is busy with: its rank, and when it ends (Infinity until it has really started) */
    this.busy = { rank: 0, until: 0 };
    this.lastMoveAt = -Infinity;
    this.typingTurn = 0;
    this.typingAsk = 0;
    this.keys = new Map();
    /** what was played last (of all, and of each kind), and how many of each; for the tests */
    this.last = null;
    this.lasts = {};
    this.counts = { powerOn: 0, powerOff: 0, move: 0, key: 0, reply: 0, prompt: 0, select: 0, skipped: 0 };
  }

  static get names() {
    return Object.keys(BUILT_IN);
  }

  /** The built-in file for a sound in a set. */
  builtIn(name, set) {
    return path.join(this.mediaDir, 'sounds', SETS.includes(set) ? set : SETS[0], BUILT_IN[name]);
  }

  /** Is his voice still busy with something of this rank or above? */
  outranked(rank) {
    return this.busy.rank >= rank && Date.now() < this.busy.until;
  }

  /** Keep a record of what was just played. */
  note(entry) {
    this.last = entry;
    this.lasts[entry.name] = entry;
    this.counts[entry.name]++;
  }

  /**
   * Play one of the sounds. Resolves with 0 once it is playing (on systems
   * with one process per sound: once it has ended), with another number if
   * the player failed, or with null when nothing was started.
   * @param {'powerOn' | 'powerOff' | 'move' | 'prompt' | 'select'} name
   * @param {{volume?: number, file?: string, set?: string}} [opts] volume 1 = full; file = the user's own sound
   * @returns {Promise<number | null>}
   */
  async play(name, opts) {
    opts = opts || {};
    const volume = Math.max(0, (opts.volume !== undefined ? Number(opts.volume) : 1) * (MIX[name] || 0));
    // (the letters have their own way in, type(): a caller that asks for one here gets nothing)
    if (!BUILT_IN[name] || ['key', 'reply'].includes(name) || !(volume > 0)) return null;
    const now = Date.now();
    if (CHANNEL[name] === 'eye') {
      // His eye has a voice of its own and is heard over his writing; the
      // sounds of an answer being asked for and given use it too. It keeps
      // out of a switch being thrown, and his eye does not beep twice in a
      // row, nor on top of one of those.
      if (this.outranked(RANK.powerOn) || (name === 'move' && now - this.lastMoveAt < MOVE_GAP_MS)) {
        this.counts.skipped++;
        return null;
      }
      this.lastMoveAt = now;
      const prepared = await this.prepare(name, await this.source(name, opts), volume);
      this.note({ name, source: prepared.source, file: prepared.file, volume });
      return this.run(prepared.file, prepared.volume, CHANNEL[name]);
    }
    this.typingAsk++; // a typing track still being made is too late now
    const mine = (this.busy = { rank: RANK[name], until: Infinity });
    const prepared = await this.prepare(name, await this.source(name, opts), volume);
    this.note({ name, source: prepared.source, file: prepared.file, volume });
    const code = await this.run(prepared.file, prepared.volume, CHANNEL[name]);
    if (this.busy === mine) mine.until = code === 0 && this.viaHelper(prepared.file, CHANNEL[name]) ? Date.now() + prepared.seconds * 1000 : 0;
    return code;
  }

  /**
   * Play the letters of a stretch of writing: a blip at each of the moments
   * given. Waits for a switch-on sound to end first, and then plays only
   * what is left. With `sound: 'reply'` the stretch is an answer being typed
   * in, and each moment a tap of a key.
   * @param {number[]} onsetsMs counted from `elapsed` milliseconds ago
   * @param {{volume?: number, file?: string, set?: string, elapsed?: number, sound?: 'key' | 'reply'}} [opts]
   * @returns {Promise<number | null>}
   */
  async type(onsetsMs, opts) {
    opts = opts || {};
    const sound = opts.sound === 'reply' ? 'reply' : 'key';
    const gain = Math.max(0, (opts.volume !== undefined ? Number(opts.volume) : 1) * MIX[sound]);
    if (!Array.isArray(onsetsMs) || !onsetsMs.length || !(gain > 0)) return null;
    const asked = Date.now() - Math.max(0, Math.min(1000, Number(opts.elapsed) || 0));
    const turn = ++this.typingAsk;
    const key = await this.keySample(await this.source(sound, opts), opts, sound);
    if (!key) return null;
    // a switch is sounding: wait for it, within reason
    while (this.outranked(RANK.powerOn) && Date.now() - asked < 3000) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(50, Math.max(5, this.busy.until - Date.now()))));
    }
    if (turn !== this.typingAsk || this.outranked(RANK.powerOn)) return null; // overtaken, or still not free
    const late = Date.now() - asked;
    const left = onsetsMs.map((ms) => ms - late).filter((ms) => ms >= 0);
    const track = renderTyping(left, key, gain);
    if (!track) return null;
    const file = path.join(this.cacheDir, 'typing-' + (this.typingTurn++ % 3) + '.wav');
    try {
      await fs.promises.mkdir(this.cacheDir, { recursive: true });
      await fs.promises.writeFile(file, track.bytes);
    } catch (err) {
      this.log.warn('could not write the typing sound: ' + String((err && err.message) || err));
      return null;
    }
    if (turn !== this.typingAsk) return null;
    const mine = (this.busy = { rank: RANK.key, until: Infinity });
    this.note({ name: sound, source: key.file, file, volume: gain, letters: left.length, late, seconds: track.seconds });
    const code = await this.run(file, 1, CHANNEL.key);
    if (this.busy === mine) mine.until = code === 0 && this.viaHelper(file, CHANNEL.key) ? Date.now() + track.seconds * 1000 : 0;
    return code;
  }

  /** Stop the writing sound (he was interrupted); his eye plays on. */
  stopTyping() {
    this.typingAsk++;
    if (this.busy.rank === RANK.key && Date.now() < this.busy.until) this.hush('voice');
  }

  /** The file to play for a sound: the user's own if there is one, else the built-in one. */
  async source(name, opts) {
    const custom = opts && opts.file;
    if (custom) {
      if (await exists(custom)) return custom;
      this.log.warn('sound file for ' + name + ' not found, using the built-in one: ' + custom);
    }
    const file = this.builtIn(name, opts && opts.set);
    // a copy of the extension may come without the sounds from the game; the synthesised ones are always there
    return (await exists(file)) ? file : this.builtIn(name, 'synth');
  }

  /** The blip of one letter, read once per file. Falls back to the built-in one if the user's cannot be read. */
  async keySample(file, opts, sound = 'key') {
    let key = this.keys.get(file);
    if (key === undefined) {
      try {
        const decoded = wavSamples(await fs.promises.readFile(file));
        key = decoded ? Object.assign(decoded, { file }) : null;
      } catch {
        key = null;
      }
      if (!key) this.log.warn('the letter sound must be a 16-bit WAV file: ' + file);
      this.keys.set(file, key);
    }
    const builtIn = this.builtIn(sound, opts && opts.set);
    return key || (file === builtIn ? null : this.keySample(builtIn, opts, sound));
  }

  /**
   * A copy of the file at the wanted volume, where that can be made; else
   * the file itself, and the volume left to the player.
   */
  async prepare(name, source, volume) {
    if (!/\.wav$/i.test(source)) return { source, file: source, volume, seconds: 0 };
    try {
      const info = await fs.promises.stat(source);
      // the name records what the copy was made from, so a changed file or volume makes a new one
      const stamp = [name, Math.round(volume * 1000), info.size, Math.round(info.mtimeMs)].join('-');
      const known = this.prepared && this.prepared[name];
      if (known && known.stamp === stamp && known.source === source) return known;
      const bytes = await fs.promises.readFile(source);
      const wav = wavInfo(bytes);
      let result;
      if (!wav) result = { stamp, source, file: source, volume, seconds: 0 };
      else if (Math.abs(volume - 1) < 0.005) result = { stamp, source, file: source, volume: 1, seconds: wav.seconds };
      else {
        const target = path.join(this.cacheDir, stamp + '.wav');
        if (!(await exists(target))) {
          await fs.promises.mkdir(this.cacheDir, { recursive: true });
          for (const old of await fs.promises.readdir(this.cacheDir)) {
            if (old.startsWith(name + '-') && old.endsWith('.wav')) await fs.promises.unlink(path.join(this.cacheDir, old)).catch(() => {});
          }
          await fs.promises.writeFile(target, scaleWav(bytes, volume));
        }
        result = { stamp, source, file: target, volume: 1, seconds: wav.seconds };
      }
      this.prepared = Object.assign(this.prepared || {}, { [name]: result });
      return result;
    } catch (err) {
      this.log.warn('could not prepare the sound: ' + String((err && err.message) || err));
      return { source, file: source, volume, seconds: 0 };
    }
  }

  /** Does this file go to a kept helper (which answers as soon as it starts playing)? */
  viaHelper(file, channel) {
    return !!this.helpers && this.helpers[channel].usable && /\.wav$/i.test(file);
  }

  /**
   * Play a file on one of the two voices, cutting short whatever that voice
   * was playing. The other voice is not touched: the system mixes the two.
   * @param {'voice' | 'eye'} channel
   */
  async run(file, volume, channel) {
    if (this.viaHelper(file, channel)) {
      this.stopChild(channel);
      this.warm(); // both helpers live and die together: neither is cold when its turn comes
      const code = await this.helpers[channel].play(file);
      if (code !== null) return code;
      // no helper after all: the slow way
    }
    return this.spawn(playCommands(this.platform, file, volume), channel);
  }

  /** Start a player for one file; try each command in turn until one of them exists. */
  spawn(commands, channel) {
    channel = channel || 'voice';
    this.stopChild(channel);
    return new Promise((resolve) => {
      const attempt = (index) => {
        const command = commands[index];
        if (!command) {
          if (commands.length) this.log.warn('no program found to play sounds with');
          resolve(null);
          return;
        }
        let child;
        try {
          child = cp.spawn(command.exe, command.args, {
            windowsHide: true,
            stdio: 'ignore',
            env: Object.assign({}, process.env, command.env),
          });
        } catch {
          attempt(index + 1);
          return;
        }
        this.children[channel] = child;
        let settled = false;
        child.on('error', () => {
          if (settled) return;
          settled = true;
          if (this.children[channel] === child) this.children[channel] = null;
          attempt(index + 1); // not installed: try the next player
        });
        child.on('exit', (code) => {
          if (settled) return;
          settled = true;
          if (this.children[channel] === child) this.children[channel] = null;
          if (code) this.log.warn('the sound player ended with code ' + code);
          resolve(code);
        });
      };
      attempt(0);
    });
  }

  /** Kill the player process of one voice, on the systems where each sound starts its own. */
  stopChild(channel) {
    const child = this.children[channel];
    this.children[channel] = null;
    if (!child) return;
    try {
      child.kill();
    } catch {
      // already gone
    }
  }

  /** Cut short what one voice is playing. */
  hush(channel) {
    if (channel === 'voice') this.busy = { rank: 0, until: 0 };
    this.stopChild(channel);
    if (this.helpers) this.helpers[channel].silence();
  }

  /** Cut short whatever is playing. */
  stop() {
    this.hush('voice');
    this.hush('eye');
  }

  /** A sound is likely soon: have the helpers running by then. */
  warm() {
    if (!this.helpers) return;
    for (const helper of Object.values(this.helpers)) {
      if (helper.usable) helper.start();
      helper.keepAlive();
    }
  }

  /** No sound for a while (he was switched off): let the helpers go. */
  rest() {
    if (!this.helpers) return;
    for (const helper of Object.values(this.helpers)) helper.stop();
  }

  /** The extension is stopping: silence, and no process left behind. */
  dispose() {
    this.typingAsk++;
    this.stopChild('voice');
    this.stopChild('eye');
    this.rest();
  }
}

/** Is there a file at this path? */
function exists(file) {
  return fs.promises.access(file).then(
    () => true,
    () => false
  );
}

module.exports = { SoundPlayer, Helper, scaleWav, wavInfo, wavSamples, renderTyping, playCommands, helperScript, BUILT_IN, SETS, MIX, RANK, CHANNEL };

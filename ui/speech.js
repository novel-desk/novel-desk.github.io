// 読み上げ (DESK-EDIT-01, docs/server-differences.md B10): the button at the foot of the preview says the episode from
// its top with the browser's speechSynthesis, the line said marked in the preview and kept in sight, and at its end
// goes on to the next episode as the preview's way on does. What is said, the voice and the scroll are decided in
// lib/speech.js; reading.js gives the preview's text and the move to the next episode.
// An episode with its sound in the work (DESK-EDIT-02. audio/: lib/audio.js, ui/audio.js) is played from that file by an <audio>
// element instead, which goes on with the screen off on the iPhone (the browser's voice stops then): the paragraph
// heard marked by the times of its JSON, the speed and the place of the same buttons, the lock screen's controls
import { paragraphAt, paragraphFrom, paragraphStep, loadingSaid, staleSaid } from '../lib/audio.js';
import { scrollToSaid, speakFace, spokenParts, voiceOf } from '../lib/speech.js';
import {
  endSession,
  isStale,
  keepSounds,
  knownSound,
  player,
  readSound,
  sessionPosition,
  sessionState,
  showSession,
  soundHere,
  soundOf,
  unlock,
} from './audio.js';
import { $, toast } from './dom.js';

/**
 * What the preview gives: the text shown (of the episode open), its title, the path of the episode after it ('' none),
 * and the move on to the next episode in the preview (false when there is none, or it could not be opened)
 * @typedef {{ text: () => string, title: () => string, nextPath: () => string, next: () => Promise<boolean> }} Preview
 */
/** @type {Preview} */
let preview;
const ICONS = {
  speak:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  stop: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
};
const synth = () => window.speechSynthesis;
// the reading going on (0: none): each start counts one more, so what an utterance of a reading stopped says when it
// ends (or is cut off by cancel) is not heard
let run = 0,
  runs = 0;
/** @type {{ line: number, text: string }[]} */
let parts = [];
// the part said (the browser's voice), or the paragraph heard (the sound, once its times are read)
let at = 0;
// the utterance said, kept: Chrome forgets one no longer kept, and its end is never heard
/** @type {SpeechSynthesisUtterance | null} */
let saying = null;
// how the episode is read: by the browser's voice, or from its sound ('file'); the times of the sound heard (null
// while they are read), and whether it is being read from GitHub
/** @type {'voice' | 'file'} */
let mode = 'voice';
/** @type {import('../lib/audio.js').Times | null} */
let times = null;
let loading = false;
export const speaking = () => run !== 0;
// the sound being heard (its times read)
const onFile = () => mode === 'file' && times !== null;

// 読み上げの速さ: 押すたびに次の速さへ。この端末に覚える。読んでいる途中で変えると、次の段落から効く（音声ファイルは、すぐに効く）
const RATES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 0.75];
let rate = 1;
try {
  const kept = Number(localStorage.getItem('speechRate'));
  if (RATES.includes(kept)) rate = kept;
} catch {
  // (no storage: the usual speed)
}
function showRate() {
  $('speak-rate').textContent = `${rate}倍`;
}
// the speed on the sound: its pitch kept (as the browser's voice keeps it)
function rateOnSound() {
  const a = player();
  a.defaultPlaybackRate = rate;
  a.playbackRate = rate;
  a.preservesPitch = true;
}
function nextRate() {
  rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
  try {
    localStorage.setItem('speechRate', String(rate));
  } catch {
    // (no storage: kept until the page is closed)
  }
  showRate();
  if (mode === 'file') rateOnSound();
}

function showButton() {
  const b = $('speak'),
    face = speakFace(speaking(), loading);
  b.innerHTML = ICONS[face.icon];
  b.title = face.title;
  b.setAttribute('aria-label', face.label);
  b.classList.toggle('on', speaking());
  b.classList.toggle('loading', speaking() && loading);
}
// the line said (or heard), marked in the preview and scrolled into sight (none: the marks taken off)
function mark() {
  const p = $('preview');
  for (const el of p.querySelectorAll('.speaking')) el.classList.remove('speaking');
  // (none while not speaking, or between the end of an episode and the next; none either when the preview was drawn
  // again from another text: the work read again)
  const line = !speaking() ? undefined : onFile() ? times?.paragraphs[at]?.line : parts[at]?.line;
  const el = line !== undefined && p.querySelector(`[data-l="${line}"]`);
  if (!(el instanceof HTMLElement)) return;
  el.classList.add('speaking');
  p.scrollTop += scrollToSaid(el.getBoundingClientRect(), p.getBoundingClientRect());
}
// 読み上げの位置のつまみ: 読んでいる段落の位置を示し、動かすとその段落から読む（読んでいないときは、そこから読み始める）。
// 音声ファイルでは、その段落の時刻に移る
function showSeek() {
  const s = /** @type {HTMLInputElement} */ ($('speak-seek'));
  const n = !speaking() ? spokenParts(preview.text()).length : onFile() ? /** @type {NonNullable<typeof times>} */ (times).paragraphs.length : parts.length;
  s.max = String(Math.max(n - 1, 0));
  s.value = String(speaking() ? Math.min(at, Math.max(n - 1, 0)) : 0);
}
// the preview drawn again (the work read again, the episode moved to): the line said marked there
export const markAgain = () => {
  mark();
  if (!$('speak-seek').hidden) showSeek();
};

// the wait between one part ended and the next (ms): Safari leaves out a part started at once after one ended
// (PhET's utterance-queue waits 125 ms, found too short below that)
const GAP = 125;
/** @param {number} r the reading */
function sayNext(r) {
  // (stopped, or started again, meanwhile)
  if (r !== run) return;
  if (at >= parts.length) return void goOn(r);
  mark();
  showSeek();
  const u = new SpeechSynthesisUtterance(parts[at].text);
  u.lang = 'ja-JP';
  u.rate = rate;
  const voice = voiceOf(synth().getVoices());
  if (voice) u.voice = voice;
  u.onend = () => {
    if (r !== run || u !== saying) return;
    at++;
    setTimeout(() => sayNext(r), GAP);
  };
  u.onerror = e => {
    // (cut off by a stop or a new start: nothing to say)
    if (r !== run || e.error === 'interrupted' || e.error === 'canceled') return;
    stopSpeaking();
    toast(`「${preview.title()}」の読み上げを止めました（ブラウザーが読み上げられませんでした: ${e.error}）`);
  };
  saying = u;
  synth().speak(u);
}
// the end of the episode: on to the next in the preview, said from its top (from its sound, when it has one); the last
// one says so
/** @param {number} r */
async function goOn(r) {
  const title = preview.title();
  const moved = await preview.next();
  if (r !== run) return;
  if (!moved) {
    stopSpeaking();
    return toast(`「${title}」の終わりまで読み上げました（最後の話か、次の話を開けませんでした）`);
  }
  parts = spokenParts(preview.text());
  at = 0;
  const s = soundHere();
  if (s) return void playSound(r, s, -1);
  sayNext(r);
}

// --- the episode's sound (ui/audio.js)

// the sound started at a second (the element's src changed: its speed set again, as a new src takes the default)
/** @param {string} url @param {number} time @returns {Promise<void>} */
function playUrl(url, time) {
  const a = player();
  a.src = url;
  rateOnSound();
  // (only on this sound: another src put in meanwhile is not moved)
  const src = a.src;
  if (time > 0) a.addEventListener('loadedmetadata', () => void (a.src === src && (a.currentTime = time)), { once: true });
  return a.play();
}
// the sound of the episode open read (from the device, else from GitHub), then heard from the paragraph at `line`
// (-1: from its very start)
/** @param {number} r @param {import('./audio.js').Sound} s @param {number} line */
async function playSound(r, s, line) {
  mode = 'file';
  times = null;
  const title = preview.title();
  const known = knownSound(s);
  loading = !known;
  showButton();
  showSeek();
  try {
    if (!known) toast(`「${title}」の音声を読み込んでいます`);
    const got = known ?? (await readSound(s, (n, total) => r === run && toast(loadingSaid(title, n, total))));
    if (r !== run) return;
    const from = line < 0 ? 0 : paragraphFrom(got.times.paragraphs, line);
    await playUrl(got.url, line < 0 ? 0 : got.times.paragraphs[from].start);
    if (r !== run) return;
    heard(r, s, got.times, from);
  } catch (err) {
    if (r !== run) return;
    stopSpeaking();
    toast(`「${title}」の音声を再生できませんでした（${err.message || err.name}）`);
  }
}
// the sound heard: its paragraphs marked, the lock screen told, a sound of an earlier version said, the next read
/** @param {number} r @param {import('./audio.js').Sound} s @param {import('../lib/audio.js').Times} t @param {number} from */
function heard(r, s, t, from) {
  loading = false;
  times = t;
  at = from;
  showButton();
  mark();
  showSeek();
  showSession(
    { title: preview.title(), work: /** @type {HTMLInputElement} */ ($('work-title')).value },
    {
      play: () =>
        void player()
          .play()
          .catch(() => {}),
      pause: () => player().pause(),
      stop: () => stopSpeaking(),
      previoustrack: () => toParagraph(paragraphStep(at, -1, t.paragraphs.length)),
      nexttrack: () => toParagraph(paragraphStep(at, 1, t.paragraphs.length)),
      seekto: d => {
        if (d.seekTime != null) player().currentTime = d.seekTime;
      },
    },
  );
  sessionPosition();
  void sayStale(r, s, t.source);
  void readNext(r, s);
}
// said once for each episode and sound: the sound was made from an earlier version of the text
/** @type {Set<string>} */
const saidStale = new Set();
/** @param {number} r @param {import('./audio.js').Sound} s @param {string} source */
async function sayStale(r, s, source) {
  const key = `${s.path}\n${s.mp3}`;
  if (saidStale.has(key)) return;
  const title = preview.title();
  if (!(await isStale(s.path, preview.text(), source)) || r !== run) return;
  saidStale.add(key);
  toast(staleSaid(title, source));
}
// the next episode's sound read while this one is heard, so that it starts at once at the end (with the screen off,
// the page may not be let read it then); only the two kept in memory
/** @param {number} r @param {import('./audio.js').Sound} s */
async function readNext(r, s) {
  const next = soundOf(preview.nextPath());
  keepSounds(next ? [s.mp3, next.mp3] : [s.mp3]);
  if (!next || knownSound(next)) return;
  try {
    await readSound(next);
  } catch {
    // (read again when it is reached)
  }
}
// the sound at the start of a paragraph (the place's knob, the lock screen's buttons); played if it was paused
/** @param {number} i */
function toParagraph(i) {
  if (!onFile()) return;
  const a = player();
  at = i;
  a.currentTime = /** @type {NonNullable<typeof times>} */ (times).paragraphs[i].start;
  if (a.paused) void a.play().catch(() => {});
  mark();
  showSeek();
  sessionPosition();
}
// the sound at its end: on to the next episode, its sound started at once when it is read already (before the preview
// moves, so that it goes on with the screen off), else read then; an episode without one said by the browser's voice
/** @param {number} r */
async function soundEnded(r) {
  const title = preview.title();
  const next = soundOf(preview.nextPath());
  const known = next && knownSound(next);
  // (nothing marked while the preview moves on: the times are this episode's)
  times = null;
  parts = [];
  const started = known ? playUrl(known.url, 0) : null;
  // (a play refused is said below, once the preview moved)
  started?.catch(() => {});
  const moved = await preview.next();
  if (r !== run) return;
  if (!moved) {
    stopSpeaking();
    return toast(`「${title}」の終わりまで読み上げました（最後の話か、次の話を開けませんでした）`);
  }
  parts = spokenParts(preview.text());
  at = 0;
  const s = soundHere();
  if (known && next && s && s.mp3 === next.mp3) {
    mode = 'file';
    try {
      await started;
    } catch (err) {
      if (r !== run) return;
      stopSpeaking();
      return toast(`「${preview.title()}」の音声を再生できませんでした（${err.message || err.name}）`);
    }
    if (r === run) heard(r, s, known.times, 0);
    return;
  }
  if (s) return void playSound(r, s, -1);
  // (no sound for this one: the browser's voice, from its top)
  quiet();
  mode = 'voice';
  sayNext(r);
}
// the element stopped and emptied, the lock screen cleared
function quiet() {
  const a = player();
  a.pause();
  a.removeAttribute('src');
  a.load();
  endSession();
  times = null;
  loading = false;
}

// said from the top of the episode open (or from a part of it: the place's knob). Called in the press of the button:
// Safari on the iPhone says only what is started in a press (the next ones then follow on); its sound, when it has one,
// is let play in the press too, and started in it when it is read already
export function startSpeaking(from = 0) {
  stopSpeaking();
  run = ++runs;
  parts = spokenParts(preview.text());
  at = Math.max(0, Math.min(from, parts.length - 1));
  unlock();
  const s = soundHere();
  showButton();
  if (s) return void playSound(run, s, from > 0 ? (parts[at]?.line ?? -1) : -1);
  mode = 'voice';
  sayNext(run);
}
// stopped (the button, the preview closed, another episode opened by hand); nothing when not speaking
export function stopSpeaking() {
  if (!speaking()) return;
  run = 0;
  saying = null;
  if (mode === 'file') quiet();
  else synth().cancel();
  mode = 'voice';
  showButton();
  mark();
  // (the knob back to the parts of the text: it went by the sound's paragraphs)
  if (!$('speak-seek').hidden) showSeek();
}
// the button shown with the preview only, where the browser can speak
/** @param {boolean} on */
export const showSpeak = on => {
  $('speak').hidden = !on || !synth();
  $('speak-rate').hidden = $('speak').hidden;
  $('speak-seek').hidden = $('speak').hidden;
  if (!$('speak').hidden) showSeek();
};

/** @param {Preview} p */
export function wireSpeech(p) {
  preview = p;
  showButton();
  showRate();
  $('speak-rate').addEventListener('click', nextRate);
  $('speak-seek').addEventListener('change', e => {
    const i = Number(/** @type {HTMLInputElement} */ (e.target).value);
    if (speaking() && onFile()) toParagraph(i);
    else startSpeaking(i);
  });
  $('speak').addEventListener('click', () => (speaking() ? stopSpeaking() : startSpeaking()));
  const a = player();
  // the paragraph heard, followed (about 4 times a second)
  a.addEventListener('timeupdate', () => {
    if (!speaking() || !onFile()) return;
    const i = paragraphAt(/** @type {NonNullable<typeof times>} */ (times).paragraphs, a.currentTime);
    if (i === at) return;
    at = i;
    mark();
    showSeek();
  });
  a.addEventListener('ended', () => {
    if (speaking() && onFile()) void soundEnded(run);
  });
  a.addEventListener('play', () => sessionState('playing'));
  a.addEventListener('pause', () => {
    if (speaking() && mode === 'file') sessionState('paused');
  });
  for (const e of ['loadedmetadata', 'ratechange', 'seeked']) a.addEventListener(e, sessionPosition);
  // (a sound that cannot be played once it was heard: started, the failure is said by playSound)
  a.addEventListener('error', () => {
    if (!speaking() || !onFile() || !a.getAttribute('src')) return;
    const title = preview.title();
    stopSpeaking();
    toast(`「${title}」の音声を再生できませんでした（ブラウザーが音声ファイルを読めませんでした）`);
  });
}

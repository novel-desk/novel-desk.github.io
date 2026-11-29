// 読み上げ (DESK-EDIT-01, docs/server-differences.md B10): the button at the foot of the preview says the episode from
// its top with the browser's speechSynthesis, the line said marked in the preview and kept in sight, and at its end
// goes on to the next episode as the preview's way on does. What is said, the voice and the scroll are decided in
// lib/speech.js; reading.js gives the preview's text and the move to the next episode
import { scrollToSaid, speakFace, spokenParts, voiceOf } from '../lib/speech.js';
import { $, toast } from './dom.js';

/**
 * What the preview gives: the text shown (of the episode open), its title, and the move on to the next episode in the
 * preview (false when there is none, or it could not be opened)
 * @typedef {{ text: () => string, title: () => string, next: () => Promise<boolean> }} Preview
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
let at = 0;
// the utterance said, kept: Chrome forgets one no longer kept, and its end is never heard
/** @type {SpeechSynthesisUtterance | null} */
let saying = null;
export const speaking = () => run !== 0;

// 読み上げの速さ: 押すたびに次の速さへ。この端末に覚える。読んでいる途中で変えると、次の段落から効く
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
function nextRate() {
  rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
  try {
    localStorage.setItem('speechRate', String(rate));
  } catch {
    // (no storage: kept until the page is closed)
  }
  showRate();
}

function showButton() {
  const b = $('speak'),
    face = speakFace(speaking());
  b.innerHTML = ICONS[face.icon];
  b.title = face.title;
  b.setAttribute('aria-label', face.label);
  b.classList.toggle('on', speaking());
}
// the line said, marked in the preview and scrolled into sight (none: the marks taken off)
function mark() {
  const p = $('preview');
  for (const el of p.querySelectorAll('.speaking')) el.classList.remove('speaking');
  // (none while not speaking, or between the end of an episode and the next; none either when the preview was drawn
  // again from another text: the work read again)
  const part = speaking() && parts[at];
  const el = part && p.querySelector(`[data-l="${part.line}"]`);
  if (!(el instanceof HTMLElement)) return;
  el.classList.add('speaking');
  p.scrollTop += scrollToSaid(el.getBoundingClientRect(), p.getBoundingClientRect());
}
// 読み上げの位置のつまみ: 読んでいる段落の位置を示し、動かすとその段落から読む（読んでいないときは、そこから読み始める）
function showSeek() {
  const s = /** @type {HTMLInputElement} */ ($('speak-seek'));
  const n = speaking() ? parts.length : spokenParts(preview.text()).length;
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
// the end of the episode: on to the next in the preview, said from its top; the last one says so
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
  sayNext(r);
}
// said from the top of the episode open. Called in the press of the button: Safari on the iPhone says only what is
// started in a press (the next ones then follow on)
export function startSpeaking(from = 0) {
  stopSpeaking();
  run = ++runs;
  parts = spokenParts(preview.text());
  at = Math.max(0, Math.min(from, parts.length - 1));
  showButton();
  sayNext(run);
}
// stopped (the button, the preview closed, another episode opened by hand); nothing when not speaking
export function stopSpeaking() {
  if (!speaking()) return;
  run = 0;
  saying = null;
  synth().cancel();
  showButton();
  mark();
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
  $('speak-seek').addEventListener('change', e =>
    startSpeaking(Number(/** @type {HTMLInputElement} */ (e.target).value)),
  );
  $('speak').addEventListener('click', () => (speaking() ? stopSpeaking() : startSpeaking()));
}

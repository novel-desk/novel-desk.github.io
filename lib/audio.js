// 音声ファイルの読み上げ (DESK-EDIT-02), decided (no screen, no state of the app; ui/speech.js plays it with an <audio>
// element, ui/audio.js reads it): where the sound of an episode is in the work (audio/, by the episode's file name), the
// times of its paragraphs read from its JSON, the paragraph heard at a time, and the paragraph to start from at a line
// of the text

// the folder of the sounds, at the top of the work's repository
export const AUDIO_DIR = 'audio';

// The sound of an episode and its times: audio/<the episode's file name>.mp3 and .json, without the folders of the
// episode (a chapter's folder) and its .md, plus audio/<chapter>_<episode>.mp3 and .json when placed in a numbered
// chapter folder (e.g. 「01_第一章/01.md」 -> 「audio/01_01.mp3」)
/**
 * @param {string} path the episode's path in the work
 * @returns {{ mp3: string, json: string, chapMp3: string | null, chapJson: string | null }}
 */
export function audioPaths(path) {
  const parts = path.split('/');
  const file = /** @type {string} */ (parts.pop());
  const name = file.replace(/\.md$/i, '');
  const parent = parts.pop() ?? '';
  const ch = /^(\d+)(?:_|$)/.exec(parent);
  const ep = /^(\d+)(?:_|$)/.exec(name);
  let chapMp3 = null,
    chapJson = null;
  if (ch && ep) {
    const chapName = `${ch[1].padStart(2, '0')}_${ep[1].padStart(2, '0')}`;
    if (chapName !== name) {
      chapMp3 = `${AUDIO_DIR}/${chapName}.mp3`;
      chapJson = `${AUDIO_DIR}/${chapName}.json`;
    }
  }
  return { mp3: `${AUDIO_DIR}/${name}.mp3`, json: `${AUDIO_DIR}/${name}.json`, chapMp3, chapJson };
}

/**
 * The times of a sound: the commit of the text it was made from, and its paragraphs, each with its line (from 0, as
 * data-l in the preview) and the second it starts at, in order of time
 * @typedef {{ source: string, duration: number, paragraphs: { line: number, start: number }[] }} Times
 */
// The times read from the JSON written beside the sound ({"source", "file", "duration", "paragraphs": [{"line": from 1,
// "start": seconds}]}); null when it is not of that form (no paragraph with a line and a time)
/** @param {string} text @returns {Times | null} */
export function audioTimes(text) {
  /** @type {any} */
  let got;
  try {
    got = JSON.parse(text);
  } catch {
    return null;
  }
  if (!got || typeof got !== 'object' || !Array.isArray(got.paragraphs)) return null;
  const paragraphs = got.paragraphs
    .filter((/** @type {any} */ p) => p && Number.isInteger(p.line) && p.line >= 1 && Number.isFinite(p.start) && p.start >= 0)
    .map((/** @type {{ line: number, start: number }} */ p) => ({ line: p.line - 1, start: p.start }))
    .sort((/** @type {{ start: number }} */ a, /** @type {{ start: number }} */ b) => a.start - b.start);
  if (!paragraphs.length) return null;
  return {
    source: typeof got.source === 'string' ? got.source : '',
    duration: Number.isFinite(got.duration) && got.duration > 0 ? got.duration : 0,
    paragraphs,
  };
}

// the paragraph heard at a second of the sound: the last one started by then (the first before it starts)
/** @param {{ start: number }[]} paragraphs @param {number} time */
export function paragraphAt(paragraphs, time) {
  let at = 0;
  for (let i = 0; i < paragraphs.length; i++) if (paragraphs[i].start <= time) at = i;
  return at;
}
// the paragraph to start from at a line of the text (from 0): the last one on or before it (the first, when none is)
/** @param {{ line: number }[]} paragraphs @param {number} line */
export function paragraphFrom(paragraphs, line) {
  let at = 0;
  for (let i = 0; i < paragraphs.length; i++) if (paragraphs[i].line <= line) at = i;
  return at;
}
// a paragraph moved on or back by `d`, kept in the sound
/** @param {number} at @param {number} d @param {number} count */
export const paragraphStep = (at, d, count) => Math.max(0, Math.min(at + d, count - 1));

// what is said once when the sound was made from an earlier version of the episode than the one open
/** @param {string} title @param {string} source the commit the sound was made from */
export const staleSaid = (title, source) =>
  `「${title}」の音声は前の版（${source.slice(0, 7) || '不明'}）のものです（本文を音声のあとに直しています。再生は続けます）`;
// what is said while the sound is read from GitHub: how much of it has come (MB)
/** @param {string} title @param {number} got bytes @param {number} total bytes (0: not known) */
export function loadingSaid(title, got, total) {
  const mb = (/** @type {number} */ n) => (n / 1024 / 1024).toFixed(1);
  return total ? `「${title}」の音声を読み込んでいます（${mb(got)} / ${mb(total)} MB）` : `「${title}」の音声を読み込んでいます（${mb(got)} MB）`;
}
// The place of the sound for the lock screen (Media Session setPositionState): its length, the speed, and where it is,
// kept within its length; null while its length is not known
/** @param {number} duration @param {number} rate @param {number} time */
export function positionOf(duration, rate, time) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return { duration, playbackRate: rate, position: Math.max(0, Math.min(time, duration)) };
}

// 読み上げ (DESK-EDIT-01), decided (no screen, no state of the app: tested by itself in tests/unit; ui/speech.js speaks
// it with the browser's speechSynthesis): the text of an episode as the parts said one after another, each with the
// line of the preview it is on (data-l of lib/markdown.js renderMd), the voice chosen, the button's face, and how far
// the preview is scrolled to show the line said
import { splitImages } from './markdown.js';

// the longest part said at once (characters): a long paragraph is said a few sentences at a time, as Novel Speech (the
// Firefox add-on reading novels of なろう・カクヨム aloud) cuts at 100 characters by default. Chrome's voices read over the
// network stop at about 15 seconds of speech; 100 characters of Japanese take less than that. The sentences are found
// as Read Aloud (Read-Aloud/read-aloud, js/speech.js EastAsianPunctuator) finds them: at 。！？ and the brackets closed
// after them
export const PART = 100;

const PICTURE = /^!\[[^\]]*\]\([^)\s]+\)$/;
// what is not said: the marks and lines drawn between scenes, the ends of a line of dashes or dots (said as a pause),
// the bars left of a ruby
const PAUSE = /[―─—]+|[…‥]+/g;
const MARKS = /[|｜◇◆□■○●◎△▲▽▼☆★※＊*♪♡♥→←↑↓]/g;
// something to say in a part: a letter or a number (not only brackets, commas, spaces)
const SAID = /[\p{L}\p{N}]/u;

// a line of the text as it is said: a heading or an item without its 「#」「-」, the pictures left out, a ruby by its
// reading (｜漢字《かな》, 漢字《かんじ》: as lib/markdown.js renderMd shows them), the marks left out
/** @param {string} line @returns {string} */
export function spokenLine(line) {
  const body = line.replace(/^#{1,4}\s+/, '').replace(/^\s*[-*]\s+/, '');
  return splitImages(body)
    .filter(part => !PICTURE.test(part))
    .join('')
    .replace(/[|｜]([^|｜《》\n]+)《([^《》\n]+)》/g, '$2')
    .replace(/(?<![一-鿿々〆ヵヶ])([一-鿿々〆ヵヶ]+)《([^《》\n]+)》/g, '$2')
    .replace(PAUSE, '、')
    .replace(MARKS, '')
    .trim();
}

// a line said cut into parts of PART characters at most: at the ends of its sentences (。！？ and the brackets closed
// after them), else (one sentence longer than that) at its commas, else every PART characters
/** @param {string} said @returns {string[]} */
export function cutLine(said) {
  if (said.length <= PART) return [said];
  // (the pattern matches an empty end too: there is a match)
  const sentences = /** @type {string[]} */ (said.match(/[^。！？!?]*(?:[。！？!?]+[」』）)]*|$)/g));
  /** @type {string[]} */
  const parts = [];
  let part = '';
  for (const s of sentences.flatMap(s => (s.length > PART ? cutLong(s) : [s]))) {
    if (part.length + s.length > PART) {
      parts.push(part);
      part = '';
    }
    part += s;
  }
  return [...parts, part].filter(p => SAID.test(p));
}
// one sentence longer than PART: at its commas (、), and a piece still longer every PART characters
/** @param {string} s @returns {string[]} */
const cutLong = s =>
  /** @type {string[]} */ (s.match(/[^、，,]*(?:[、，,]+|$)/g)).flatMap(piece => {
    /** @type {string[]} */
    const pieces = [];
    for (let i = 0; i < piece.length; i += PART) pieces.push(piece.slice(i, i + PART));
    return pieces;
  });

// the parts of a text said one after another, each with its line (from 0, as data-l in the preview); the lines with
// nothing to say (empty, only marks or pictures) left out
/** @param {string} text @returns {{ line: number, text: string }[]} */
export const spokenParts = text =>
  text.split('\n').flatMap((line, n) => {
    const said = spokenLine(line);
    return SAID.test(said) ? cutLine(said).map(part => ({ line: n, text: part })) : [];
  });

// the voice to say Japanese with: one of ja (ja-JP, ja_JP on Android) said on the device (no stop at 15 seconds, and it
// says offline: as PhET's utterance-queue puts them first), else one read over the network; the browser's default first.
// None: the browser chooses by the lang ja-JP
/** @template {{ lang: string, localService: boolean, default: boolean }} V @param {V[]} voices @returns {V | undefined} */
export function voiceOf(voices) {
  const ja = voices.filter(v => /^ja(?:[-_]|$)/i.test(v.lang));
  return ja.sort((a, b) => Number(b.localService) - Number(a.localService) || Number(b.default) - Number(a.default))[0];
}

// the button: a speaker while not speaking, a square to stop while speaking (and while the episode's sound is read:
// `loading`)
/** @param {boolean} on @param {boolean} [loading] @returns {{ icon: 'speak' | 'stop', title: string, label: string }} */
export const speakFace = (on, loading = false) =>
  on
    ? loading
      ? { icon: 'stop', title: 'この話の音声を読み込んでいます（押すと停止）', label: '音声の読み込みを停止' }
      : { icon: 'stop', title: '読み上げを停止', label: '読み上げを停止' }
    : { icon: 'speak', title: 'この話を読み上げ（頭から読み、終わると次の話へ続ける）', label: 'この話を読み上げ' };

// how far to scroll the preview so the line said is seen (its top and bottom, and the preview's, on the screen): none
// while it is all in sight; else it is put a third of the way down
/** @param {{ top: number, bottom: number }} line @param {{ top: number, bottom: number }} view @returns {number} */
export function scrollToSaid(line, view) {
  if (line.top >= view.top && line.bottom <= view.bottom) return 0;
  return Math.round(line.top - view.top - (view.bottom - view.top) / 3);
}

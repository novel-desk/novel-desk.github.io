// 音声ファイルの読み上げ (DESK-EDIT-02): the sound of an episode put in the work (audio/<the episode's file name>.mp3,
// with its times in .json: lib/audio.js) read from GitHub, kept on the device, and given to the <audio> element by an
// object URL; the lock screen's controls (Media Session). ui/speech.js plays it in place of the browser's voice, so that
// it goes on with the screen off on the iPhone
//
// As in Audiobookshelf (advplyr/audiobookshelf, client/players/LocalAudioPlayer.js): one <audio> element, kept in the
// page, its src changed to the next sound when one ends. As in howler.js (goldfire/howler.js, _unlockAudio): the element
// is let play by its load() in the author's press, as the sound is read after it. As in Jellyfin (jellyfin/jellyfin-web,
// mediaSessionSubscriber.ts): only previoustrack and nexttrack, not seekbackward and seekforward, as the iPhone shows
// one pair of them
import { audioPaths, audioTimes, positionOf } from '../lib/audio.js';
import { $ } from './dom.js';
import * as store from './db.js';
import * as gh from './github.js';
import { api } from './shared.js';
import { textAt } from './work.js';

/** @typedef {{ path: string, mp3: string, json: string }} Sound an episode's sound: the blobs of its .mp3 and .json */
/** @typedef {import('../lib/audio.js').Times} Times */

export const player = () => /** @type {HTMLAudioElement} */ (/** @type {unknown} */ ($('speak-audio')));

// the sound of an episode, when the work has both its files (null: none, said by the browser's voice)
/** @param {string} path @returns {Sound | null} */
export function soundOf(path) {
  if (!path) return null;
  const files = api.view().files;
  const p = audioPaths(path);
  const directMp3 = files[p.mp3]?.sha,
    directJson = files[p.json]?.sha;
  if (directMp3 && directJson) return { path, mp3: directMp3, json: directJson };
  if (p.chapMp3 && p.chapJson) {
    const chapMp3 = files[p.chapMp3]?.sha,
      chapJson = files[p.chapJson]?.sha;
    if (chapMp3 && chapJson) return { path, mp3: chapMp3, json: chapJson };
  }
  return null;
}
// the sound of the episode open
export const soundHere = () => soundOf(api.current());

// the element let play in the author's press: on the iPhone, one started after the sound is read (not in the press)
// plays only so (howler.js calls load() on its <audio> elements in the first touch). Nothing while it has a sound
export function unlock() {
  const a = player();
  if (!a.getAttribute('src')) a.load();
}

// the object URLs of the sounds read (by the blob of the .mp3), and those made already (to start one in the press
// itself); the times read (by the blob of the .json)
/** @type {Map<string, Promise<string>>} */
const urls = new Map();
/** @type {Map<string, string>} */
const made = new Map();
/** @type {Map<string, Times>} */
const timesKept = new Map();

// a sound and its times, when both are read already (so it can start at once)
/** @param {Sound} s @returns {{ url: string, times: Times } | null} */
export function knownSound(s) {
  const url = made.get(s.mp3),
    times = timesKept.get(s.json);
  return url && times ? { url, times } : null;
}
// a sound and its times read (from the device, else from GitHub), `told` how much of the sound has come
/** @param {Sound} s @param {(got: number, total: number) => void} [told] @returns {Promise<{ url: string, times: Times }>} */
export async function readSound(s, told = () => {}) {
  const [times, url] = await Promise.all([timesOf(s), urlOf(s.mp3, told)]);
  return { url, times };
}
/** @param {Sound} s @returns {Promise<Times>} */
async function timesOf(s) {
  const kept = timesKept.get(s.json);
  if (kept) return kept;
  const w = api.work();
  const text = await textAt(w.repo, s.json, w.offline);
  const times = text === null ? null : audioTimes(text);
  if (!times) throw new Error(w.offline && text === null ? 'この話の音声の時刻がまだこの端末にありません' : '音声の時刻のファイル（.json）を読めませんでした');
  timesKept.set(s.json, times);
  return times;
}
/** @param {string} sha @param {(got: number, total: number) => void} told @returns {Promise<string>} */
function urlOf(sha, told) {
  let url = urls.get(sha);
  if (!url) {
    const reading = bytesOf(sha, told).then(b => URL.createObjectURL(new Blob([/** @type {BlobPart} */ (/** @type {unknown} */ (b))], { type: 'audio/mpeg' })));
    urls.set(sha, reading);
    // (made, while it is still kept: keepSounds may have let it go meanwhile. One that could not be read is read again
    // next time)
    reading.then(
      u => {
        if (urls.get(sha) === reading) made.set(sha, u);
      },
      () => {
        if (urls.get(sha) === reading) urls.delete(sha);
      },
    );
    url = reading;
  }
  return url;
}
// the bytes of a sound: from the device, else from GitHub, then kept on the device so that it is not read again (when
// the device has no room for it, played without being kept)
/** @param {string} sha @param {(got: number, total: number) => void} told @returns {Promise<Uint8Array>} */
async function bytesOf(sha, told) {
  const kept = await store.get('blobs', sha).catch(() => null);
  if (kept) return kept;
  const w = api.work();
  if (w.offline) throw new Error('この話の音声はまだこの端末に読み込まれていません（つながってから再生してください）');
  const got = await gh.rawBlob(w.repo, sha, told);
  await store.put('blobs', sha, got).catch(() => {});
  return got;
}
// only these sounds kept in memory (the one heard and the next): the others' object URLs let go (each is 5 to 15 MB)
/** @param {string[]} shas */
export function keepSounds(shas) {
  for (const [sha, url] of urls) {
    if (shas.includes(sha)) continue;
    urls.delete(sha);
    made.delete(sha);
    url.then(
      u => URL.revokeObjectURL(u),
      () => {},
    );
  }
}

// the sound made from another version of the episode than the one open: the text in the box is not the one read from
// GitHub (changed, not sent), or the file at the sound's commit is not the file now. Not known (offline, no commit
// named, not reached): false
/** @param {string} path @param {string} text the text open @param {string} source the commit the sound was made from */
export async function isStale(path, text, source) {
  const w = api.work();
  if (w.texts[path] != null && w.texts[path] !== text) return true;
  if (!source || w.commit.startsWith(source)) return false;
  if (w.offline) return false;
  try {
    return (await gh.shaAt(w.repo, path, source)) !== w.blobs[path]?.sha;
  } catch (err) {
    // (the file was not there at that commit: another version)
    return err instanceof gh.GitHubError && err.status === 404;
  }
}

// --- the lock screen (Media Session)

const session = () => ('mediaSession' in navigator ? navigator.mediaSession : null);
/** @type {MediaSessionAction[]} */
const ACTIONS = ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekto'];
// the episode's title and the work's on the lock screen, and what its buttons do
/** @param {{ title: string, work: string }} what @param {Partial<Record<MediaSessionAction, MediaSessionActionHandler>>} on */
export function showSession(what, on) {
  const m = session();
  if (!m) return;
  m.metadata = new MediaMetadata({
    title: what.title,
    artist: what.work,
    album: what.work,
    artwork: [{ src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }],
  });
  for (const action of ACTIONS) {
    try {
      m.setActionHandler(action, on[action] ?? null);
    } catch {
      // (an action the browser does not know)
    }
  }
}
/** @param {MediaSessionPlaybackState} state */
export function sessionState(state) {
  const m = session();
  if (m) m.playbackState = state;
}
// where the sound is, for the lock screen's bar
export function sessionPosition() {
  const m = session(),
    a = player();
  const p = positionOf(a.duration, a.playbackRate, a.currentTime);
  if (!m || !p || !m.setPositionState) return;
  try {
    m.setPositionState(p);
  } catch {
    // (a place the browser does not take)
  }
}
// nothing on the lock screen any more
export function endSession() {
  const m = session();
  if (!m) return;
  m.metadata = null;
  m.playbackState = 'none';
  for (const action of ACTIONS) {
    try {
      m.setActionHandler(action, null);
    } catch {}
  }
}

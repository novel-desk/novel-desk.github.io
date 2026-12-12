// What the desk decides of the work open (ui/desk.js): how many changes are not sent, what its buttons and states say,
// which episode is opened after the work changed, the texts shown and when an episode was last changed. No screen, no
// state of the app: tested by itself in tests/unit
import { n } from './format.js';
import { sideBySide } from './merge.js';
import { noteHeading } from './notes.js';
import { saveState } from './sync.js';

/** @typedef {import('./changes.js').Changes} Changes */
/** @typedef {import('./changes.js').Change} Change */
/** @typedef {import('./changes.js').Blobs} Blobs */
/** @typedef {import('./sync.js').SyncMode} SyncMode */

// how many files the changes not sent change (novel.toml counts once: its keys set by operations, or its text written)
/** @param {Changes} drafts @param {unknown[]} edits */
export const unsentCount = (drafts, edits) => drafts.size + (edits.length && !drafts.has('novel.toml') ? 1 : 0);

// the state in a word on the folded line (as the server version's 「・push 済み」): none without a work, or 同期しない
/** @param {{ read: boolean, mode: SyncMode, bad: boolean, unsent: number }} s */
export const briefOf = s => (!s.read || s.mode === 'off' ? '' : s.bad ? '・送信失敗' : s.unsent ? '・未送信' : '・送信済み');

// 送る: not pressed with nothing to send, while it sends, or while another repository is under the work's name (FR-GH-12);
// 「…」 while it sends, the number of files to send otherwise. 「GitHub に送信」 under the text (B6): shown only when there
// is something to send and it can go (not 同期しない, nor stopped)
/** @param {{ busy: boolean, unsent: number, stopped: boolean, mode: SyncMode }} s @returns {{ disabled: boolean, text: string, foot: boolean }} */
export const sendButton = s => ({
  disabled: s.busy || s.unsent === 0 || s.stopped,
  text: s.busy ? '…' : s.unsent ? `送る（${s.unsent}）` : '送る',
  foot: s.mode !== 'off' && s.unsent > 0 && !s.stopped,
});

// What is said once the changes are sent (`message`: the commit's, '' when nothing went; the names of the texts written
// elsewhere too: `merged`, put together with what was written there and sent; `placed`, written in the same lines
// there, the two versions of those lines put side by side and kept on the device; `left`, places side by side left in
// them, kept on the device too: lib/send.js sentText): in the state above 送る, and in a toast (said when 送る or
// 「GitHub に送信」 was pressed, and always for a text written elsewhere too, sent or not). The toast says what went, as
// the state does: under the text, the state above 送る is not in sight. A text kept on the device is said with how it
// goes (FR-SAVE-05)
/** @param {{ message: string, merged: string[], placed: string[], left: string[] }} s @returns {{ text: string, kind: 'ok' | 'err', toast: string }} */
export const sentSaid = s => {
  const held = s.placed.length + s.left.length > 0;
  const names = (/** @type {string[]} */ n) => `「${n.join('」「')}」`;
  const more = [
    s.merged.length ? `${names(s.merged)}は、ほかの端末での変更を取り込みました` : '',
    s.placed.length
      ? `${names(s.placed)}は、ほかの端末での変更と同じ所を書き換えていたため、その所に両方の版を並べて、この端末に残しました（GitHub には送っていません）`
      : '',
    s.left.length ? `${names(s.left)}は、両方の版を並べた所が残っているため、GitHub に送っていません` : '',
    held ? '「――― ここから」の行を探して整理すると、次の送信で GitHub に送ります' : '',
  ];
  const none = held ? '' : '送る変更はありませんでした（GitHub にもう同じ内容があります）';
  /** @param {string} went */
  const said = went => [s.message ? went : none, ...more].filter(Boolean).join('。');
  return { text: said(`送りました（${s.message}）`), kind: held ? 'err' : 'ok', toast: said(`GitHub に送りました（${s.message}）`) };
};

// The episodes a read from GitHub changed (`paths`: the episodes now): those whose file is not the blob it was
/** @param {Blobs} before @param {Blobs} after @param {string[]} paths */
export const changedEpisodes = (before, after, paths) => paths.filter(p => before[p]?.sha !== after[p]?.sha);
// What is said once what was written elsewhere is read in: the titles of the episodes it changed (three at most, then
// 「ほか n 話」), or that no episode's text changed
/** @param {string[]} titles */
export const readInSaid = titles =>
  `ほかの端末の更新を読み込みました（${
    titles.length === 0 ? '話の本文は変わっていません' : titles.length > 3 ? `${titles.slice(0, 2).join('、')} ほか ${titles.length - 2} 話` : titles.join('、')
  }）`;

// both versions side by side in a text (lib/merge.js mergeLines, sideBySide)
/** @param {string} text */
export const hasConflict = text => sideBySide(text);
// What a file is called where the screen names it (a text sent or held back: lib/desk.js sentSaid): an episode by its
// title (`title`, undefined for a file that is no episode), else by the heading of its text, else by its path
/** @param {string | undefined} title @param {string} path @param {string} text */
export const fileName = (title, path, text) => title ?? noteHeading(text) ?? path;
// How many of the changes not sent are held back, places side by side in their texts: not sent by themselves (自動),
// only when 送る is pressed, which says why (lib/send.js sentText)
/** @param {Changes} drafts */
export const heldCount = drafts => [...drafts.values()].filter(d => typeof d.text === 'string' && sideBySide(d.text)).length;

// What the foot says of the episode open: both versions side by side (said there instead, as the server version's), else
// where it is kept (lib/sync.js saveState); nothing with no episode open. `short`: a phone's width with 「GitHub に送信」
// shown beside it (B6), the change not sent said in a word (the icon says it goes to GitHub)
/** @param {{ text: string, open: boolean, draft: boolean, failed: boolean, onGitHub: boolean, short?: boolean }} s */
export const footState = s =>
  hasConflict(s.text)
    ? '両方の版が並んでいます。「――― ここから」の行を探して整理してください'
    : !s.open
      ? ''
      : s.short && s.draft
        ? s.failed
          ? '送信失敗'
          : '未送信'
        : saveState({ draft: s.draft, failed: s.failed, onGitHub: s.onGitHub });

// what the state above 送る says once the work is read (`when`: the time it was read)
/** @param {{ mode: SyncMode, offline: boolean, when: string }} s @returns {{ text: string, kind: '' | 'ok' | 'err' }} */
export const readSaid = s =>
  s.mode === 'off'
    ? { text: '同期しない設定です。GitHub へ送ることも、GitHub から取り込むこともしません（この端末で前に読んだ版に書きます）', kind: '' }
    : s.offline
      ? { text: 'オフラインです。前に読んだ版を出しています（送るのはつながってから）', kind: 'err' }
      : { text: `GitHub から読みました（${s.when}）`, kind: 'ok' };

// --- 書きかけを捨てて読み込み直す (DESK-SAVE-03)

// What the episode open has on this device for 「書きかけを捨てて読み込み直す」 to give up (`draft`: its change not
// sent; `onGitHub`: the branch read has its file): 'none', no text written here (the button is not pressed); 'op', a
// text in an episode added, renamed or moved on this device and not sent, or in one GitHub does not have: there is no
// version of it on GitHub to go back to (given up in 未送信の一覧 instead); 'text', a text written over GitHub's
// version, places side by side in it or not (a text held back by a send: the author gives up tidying it)
/** @param {Change | undefined} draft @param {boolean} onGitHub @returns {'none' | 'op' | 'text'} */
export const discardOf = (draft, onGitHub) => (draft?.text === undefined ? 'none' : draft.op || !onGitHub ? 'op' : 'text');
// The button of 「書きかけを捨てて読み込み直す」: not pressed while the work is sent or read, nor with nothing to give up
// (drawn faint: the episode open has no text written here)
/** @param {{ busy: boolean, draft: Change | undefined, onGitHub: boolean }} s */
export const discardOff = s => s.busy || discardOf(s.draft, s.onGitHub) === 'none';
// What 「書きかけを捨てて読み込み直す」 says of the episode open (`title`): a text to give up is asked once in a dialog
// (`ask`: its title and help; `changed`: said when the text changed while it was asked, sent or read again, and was not
// given up); else why nothing is given up (`say`)
/**
 * @param {Change | undefined} draft @param {boolean} onGitHub @param {string} title
 * @returns {{ say: string, ask: { title: string, help: string }, changed: string }}
 */
export const discardStep = (draft, onGitHub, title) => {
  const kind = discardOf(draft, onGitHub);
  return {
    say:
      kind === 'none'
        ? `「${title}」には、この端末の書きかけがありません`
        : kind === 'op'
          ? `「${title}」は、この端末で追加したか、名前の変更・並べ替えをしてまだ送っていない話のため、GitHub の版に戻せません。戻すときは「未送信の一覧」で取り消してください`
          : '',
    ask: {
      title: `「${title}」の書きかけを捨てます`,
      help: 'この端末で書いて、まだ GitHub に送っていない文章を、送らずに捨てて、GitHub の版を読み込み直します。捨てた文章は、この話の履歴（この端末）から復元できます。',
    },
    changed: `「${title}」の書きかけは、確かめている間に送信か GitHub からの読み込みで変わったため、捨てませんでした`,
  };
};
// What is said where 「書きかけを捨てて読み込み直す」 was pressed, once the text is given up and the work read again:
// which episode, and which version is shown now. `read`: the work was read again (not: GitHub refused or failed, the
// version read before shown); `offline`: read from this device; 同期しない reads only this device's
/** @param {{ title: string, branch: string, mode: SyncMode, read: boolean, offline: boolean }} s */
export const discardSaid = s => {
  const kept = '（捨てた文章は、この話の履歴に残ります）';
  if (s.mode === 'off')
    return `「${s.title}」の書きかけを捨てて、この端末で前に読んだ版を出しました。同期しない設定のため、GitHub からは読み込んでいません${kept}`;
  if (!s.read || s.offline) return `「${s.title}」の書きかけを捨てました。GitHub から読み込めなかったため、この端末で前に読んだ版を出しています${kept}`;
  return `「${s.title}」の書きかけを捨てて、GitHub のブランチ ${s.branch} の版を読み込みました${kept}`;
};

// --- copying the open episode (DESK-EDIT-03)

// The text 「この話をコピー」 puts on the clipboard: the episode's text without its heading (the first line that is not
// blank, when it starts with 「#」) and the blank lines just after it, as カクヨム takes the title in a field of its
// own. Headings further down, and an episode with no heading, are left as they are
/** @param {string} text */
export const copiedText = text => {
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (!lines[i]?.startsWith('#')) return text;
  i++;
  while (i < lines.length && !lines[i].trim()) i++;
  return lines.slice(i).join('\n');
};
// What is said where 「この話をコピー」 was pressed, once the clipboard has the text: which episode (its place in the
// table of contents, from 1, and its title), and how long what went is (counted as the count under the title is)
/** @param {{ number: number, title: string, chars: number }} s */
export const copiedSaid = s => `第${s.number}話「${s.title}」をコピーしました（${n(s.chars)}字）`;
// What is said when the clipboard did not take it: which episode, and why (the browser refused it, or has no clipboard
// to write to: `error` is the error's name)
/** @param {{ number: number, title: string, error: string }} s */
export const copyFailedSaid = s =>
  `第${s.number}話「${s.title}」をコピーできませんでした（${
    s.error === 'NotAllowedError' ? 'ブラウザーがクリップボードへの書き込みを許可しませんでした' : 'このブラウザーではクリップボードに書き込めません'
  }）`;

// --- the episode to open

// the episode before or after the one open (`d`: -1 or 1) in the table of contents' order ('' when there is none)
/** @param {string[]} paths @param {string} current @param {number} d */
export const neighborOf = (paths, current, d) => {
  const i = paths.indexOf(current);
  return i < 0 ? '' : (paths[i + d] ?? '');
};
// The episode opened when the work is read (again): the one open, else the one last opened on the device, else the
// first ('' when the work has none)
/** @param {string[]} paths @param {string} current @param {unknown} [last] */
export const episodeToOpen = (paths, current, last) =>
  paths.includes(current) ? current : typeof last === 'string' && paths.includes(last) ? last : (paths[0] ?? '');
// The episode opened after an operation: the one it asks for (`open`), else where the open one moved, else the open one
// if it is still there ('' when none)
/** @param {{ paths: string[], current: string, open?: string, moved?: string }} s */
export const episodeAfter = s => s.open ?? (s.moved && s.paths.includes(s.moved) ? s.moved : s.paths.includes(s.current) ? s.current : '');
// the episode opened after the open one is put in the trash: the one before it, else the first left ('' when none)
/** @param {string[]} paths @param {string} trashed */
export const afterTrash = (paths, trashed) => {
  const i = paths.indexOf(trashed);
  return paths.filter(p => p !== trashed)[Math.max(0, i - 1)] ?? '';
};

// --- the texts

/** @typedef {{ blobs: Blobs, texts: Record<string, string | null>, shaTexts: Record<string, string | null> }} Read the work as read from GitHub */

// the text of a file as read from GitHub ('' when it is not there, or not read)
/** @param {Read} read @param {string} path */
export const readText = (read, path) => read.texts[path] ?? read.shaTexts[read.blobs[path]?.sha ?? ''] ?? '';
// The text of a file of the work as shown (null: not there, not UTF-8, or not on the device): its change not sent (its
// text, or the blob it moved), else the branch's
/** @param {Read} read @param {Blobs} files the files as shown @param {Changes} drafts @param {string} path */
export const shownText = (read, files, drafts, path) => {
  const c = drafts.get(path);
  if (!files[path]) return null;
  if (c) return c.text ?? read.shaTexts[/** @type {string} */ (c.sha)] ?? null;
  return read.texts[path] ?? read.shaTexts[files[path].sha] ?? null;
};

// --- 最終更新 (FR-EDIT-02)

// the key an episode's last commit is kept by: its path and its blob (asked once for each version of it)
/** @param {string} path @param {string} sha */
export const changedKey = (path, sha) => `${path}\n${sha}`;
// When an episode was last changed: when this device wrote it (not sent), else its last commit on GitHub (0: not known
// yet)
/** @param {Changes} drafts @param {Blobs} blobs @param {Map<string, number>} changed @param {string} path */
export const updatedOf = (drafts, blobs, changed, path) => {
  const d = drafts.get(path);
  if (d) return d.at;
  const b = blobs[path];
  return b ? (changed.get(changedKey(path, b.sha)) ?? 0) : 0;
};

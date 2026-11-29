// 読み上げ (DESK-EDIT-01): the button at the foot of the preview says the episode from its top, the line said marked,
// and goes on to the next episode at its end; stopped by its button, by closing the preview, by moving by hand. The
// browser's speechSynthesis is put in place by a stand-in that keeps what it is given and ends an utterance when the
// test says so (the voice itself cannot be heard here)
import { test, expect, openWork } from './lib/test.mjs';

test.use({ reducedMotion: 'reduce' });

/**
 * The stand-in: `said` what was given to say (text, lang, voice), `end()` the utterance said ends, `fail(error)` it
 * fails (kept, as the browser may go on with it); `cancel` cuts off the one said, as the browser's does
 * @param {import('@playwright/test').Page} page @param {{ voices?: boolean, none?: boolean }} [o]
 */
async function standIn(page, o = {}) {
  await page.addInitScript(o => {
    const w = /** @type {any} */ (window);
    if (o.none) return Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    /** @type {any[]} */
    const queue = [];
    w.said = [];
    w.SpeechSynthesisUtterance = class {
      /** @param {string} text */
      constructor(text) {
        Object.assign(this, { text, lang: '', voice: null, onend: null, onerror: null });
      }
    };
    const synth = {
      getVoices: () => (o.voices === false ? [] : [{ name: 'Kyoko', lang: 'ja-JP', localService: true, default: true }]),
      /** @param {any} u */
      speak(u) {
        queue.push(u);
        w.said.push({ text: u.text, lang: u.lang, voice: u.voice?.name ?? null });
      },
      // (an error 'interrupted', and then the end too: what a browser tells of an utterance cut off differs, and neither goes on)
      cancel() {
        queue.splice(0).forEach(u => {
          u.onerror?.({ error: 'interrupted' });
          u.onend?.();
        });
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    w.end = () => queue.shift()?.onend?.();
    w.fail = (/** @type {string} */ error) => queue[0]?.onerror?.({ error });
  }, o);
}
/** @param {import('@playwright/test').Page} page @returns {Promise<string[]>} */
const said = page => page.evaluate(() => /** @type {any} */ (window).said.map((/** @type {any} */ s) => s.text));
/** @param {import('@playwright/test').Page} page */
const end = page => page.evaluate(() => /** @type {any} */ (window).end());

test('DESK-EDIT-01: the button at the foot of the preview says the episode from its top, the ruby by its reading, the line said marked; on to the next episode at its end, and the last one says so', async ({
  page,
  gh,
}) => {
  await standIn(page);
  await openWork(page);
  const speak = page.locator('#speak');
  // (writing: no button)
  await expect(speak).toBeHidden();
  await page.locator('#body').fill('# 第1話 はじまり\n\n｜十年《じゅうねん》ぶりに会う――。\n◇\n朝が来た。\n');
  await page.getByRole('button', { name: 'プレビュー' }).click();
  await expect(speak).toBeVisible();
  await expect(speak).toHaveAttribute('title', 'この話を読み上げ（頭から読み、終わると次の話へ続ける）');
  await page.getByRole('button', { name: 'この話を読み上げ' }).click();
  await expect(page.getByRole('button', { name: '読み上げを停止' })).toBeVisible();
  await expect(speak).toHaveClass(/on/);
  expect(await page.evaluate(() => /** @type {any} */ (window).said)).toEqual([{ text: '第1話 はじまり', lang: 'ja-JP', voice: 'Kyoko' }]);
  await expect(page.locator('#preview .speaking')).toHaveText('第1話 はじまり');
  await end(page);
  await expect(page.locator('#preview .speaking')).toHaveText('十年じゅうねんぶりに会う――。');
  await expect(page.locator('#preview .speaking')).toHaveAttribute('data-l', '2');
  await end(page);
  await expect(page.locator('#preview .speaking')).toHaveText('朝が来た。');
  expect(await said(page)).toEqual(['第1話 はじまり', 'じゅうねんぶりに会う、。', '朝が来た。']);
  // the end of the episode: the next, in the preview, said from its top
  await end(page);
  await expect(page.locator('#episode-title')).toHaveValue('駅で');
  await expect(page.locator('#preview .speaking')).toHaveText('第2話 駅で');
  await end(page);
  await expect(page.locator('#preview .speaking')).toHaveText('電車を待つ。');
  await end(page);
  await expect(page.locator('#episode-title')).toHaveValue('坂の上');
  await expect(page.locator('#preview .speaking')).toHaveText('第3話 坂の上');
  await end(page);
  await expect(page.locator('#preview .speaking')).toHaveText('坂を上る。');
  await end(page);
  // the last: said in a toast seen where it was pressed, the button back to start
  await expect(page.locator('#toast')).toHaveText('「坂の上」の終わりまで読み上げました（最後の話か、次の話を開けませんでした）');
  await expect(page.getByRole('button', { name: 'この話を読み上げ' })).toBeVisible();
  await expect(page.locator('#preview .speaking')).toHaveCount(0);
  expect((await said(page)).slice(3)).toEqual(['第2話 駅で', '電車を待つ。', '第3話 坂の上', '坂を上る。']);
});

test('DESK-EDIT-01: stopped by its button, by moving to another episode by hand, by going back to writing; stopped as the next is opened, it does not go on', async ({
  page,
  gh,
}) => {
  await standIn(page, { voices: false });
  await openWork(page);
  await page.getByRole('button', { name: 'プレビュー' }).click();
  const start = page.getByRole('button', { name: 'この話を読み上げ' });
  await start.click();
  // (no Japanese voice known yet: the browser chooses by the lang)
  expect(await page.evaluate(() => /** @type {any} */ (window).said)).toEqual([{ text: '第1話 はじまり', lang: 'ja-JP', voice: null }]);
  await page.getByRole('button', { name: '読み上げを停止' }).click();
  await expect(start).toBeVisible();
  await expect(page.locator('#preview .speaking')).toHaveCount(0);
  // (cut off: what it was saying does not go on)
  await end(page);
  expect(await said(page)).toEqual(['第1話 はじまり']);
  // another episode by hand: stopped, the preview stays
  await start.click();
  await page.getByRole('button', { name: '次の話 ›' }).first().click();
  await expect(page.locator('#episode-title')).toHaveValue('駅で');
  await expect(start).toBeVisible();
  await expect(page.locator('#preview .speaking')).toHaveCount(0);
  // back to writing: stopped, and no button
  await start.click();
  await page.getByRole('button', { name: '編集に戻る' }).click();
  await expect(page.locator('#speak')).toBeHidden();
  await page.getByRole('button', { name: 'プレビュー' }).click();
  await expect(start).toBeVisible();
  // stopped just as a part ended, before the next is started: the next is not said
  await start.click();
  await page.evaluate(() => {
    /** @type {any} */ (window).end();
    document.getElementById('speak')?.click();
  });
  await page.waitForTimeout(300);
  expect((await said(page)).slice(-1)).toEqual(['第2話 駅で']);
  // stopped while the next episode is being opened (once it is drawn in the preview): it is shown, not said
  await start.click();
  await end(page);
  await expect(page.locator('#preview .speaking')).toHaveText('電車を待つ。');
  await page.evaluate(
    () =>
      new Promise(done => {
        const o = new MutationObserver(() => {
          o.disconnect();
          document.getElementById('speak')?.click();
          done(null);
        });
        o.observe(/** @type {HTMLElement} */ (document.getElementById('preview')), { childList: true });
        /** @type {any} */ (window).end();
      }),
  );
  await expect(page.locator('#episode-title')).toHaveValue('坂の上');
  await expect(start).toBeVisible();
  await page.waitForTimeout(300);
  expect((await said(page)).slice(-2)).toEqual(['第2話 駅で', '電車を待つ。']);
  await expect(page.locator('#preview .speaking')).toHaveCount(0);
});

test('DESK-EDIT-01: the browser failing to say it: stopped, and why said in a toast; cut off by the browser itself, it waits', async ({ page, gh }) => {
  await standIn(page);
  await openWork(page);
  await page.getByRole('button', { name: 'プレビュー' }).click();
  await page.getByRole('button', { name: 'この話を読み上げ' }).click();
  await page.evaluate(() => /** @type {any} */ (window).fail('interrupted'));
  await page.evaluate(() => /** @type {any} */ (window).fail('canceled'));
  await expect(page.getByRole('button', { name: '読み上げを停止' })).toBeVisible();
  await page.evaluate(() => /** @type {any} */ (window).fail('synthesis-failed'));
  await expect(page.locator('#toast')).toHaveText('「はじまり」の読み上げを止めました（ブラウザーが読み上げられませんでした: synthesis-failed）');
  await expect(page.getByRole('button', { name: 'この話を読み上げ' })).toBeVisible();
});

test('DESK-EDIT-01: a browser that cannot speak: no button in the preview', async ({ page, gh }) => {
  await standIn(page, { none: true });
  await openWork(page);
  await page.getByRole('button', { name: 'プレビュー' }).click();
  await expect(page.locator('#preview h1')).toHaveText('第1話 はじまり');
  // (the button is there, kept hidden)
  await expect(page.locator('#speak')).toHaveCount(1);
  await expect(page.locator('#speak')).toBeHidden();
});

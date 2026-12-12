// 「この話をコピー」 (DESK-EDIT-03): over the text, beside the trash, in writing and in the preview: the open episode's
// text as written (the text not sent yet, ruby and all), without its heading at the top, put on the clipboard; said in
// the toast where it was pressed.
// The browser's clipboard is put in place by a stand-in that keeps what it is given (or refuses it, or is not there), as
// the real one asks the person in some browsers
import { test, expect, openWork } from './lib/test.mjs';

/**
 * The stand-in: `copied` what was written to the clipboard; `refuse`: refused as a browser does without the person's
 * leave (NotAllowedError); `none`: no clipboard (a page not served over https)
 * @param {import('@playwright/test').Page} page @param {{ refuse?: boolean, none?: boolean }} [o]
 */
async function standIn(page, o = {}) {
  await page.addInitScript(o => {
    const w = /** @type {any} */ (window);
    w.copied = [];
    const clipboard = o.none
      ? undefined
      : {
          /** @param {string} text */
          writeText: async text => {
            if (o.refuse) throw new DOMException('not allowed', 'NotAllowedError');
            w.copied.push(text);
          },
        };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  }, o);
}
/** @param {import('@playwright/test').Page} page @returns {Promise<string[]>} */
const copied = page => page.evaluate(() => /** @type {any} */ (window).copied);

test.describe('on an iPhone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  // DESK-EDIT-03: the text written and not sent is what goes, ruby marks as they are; the heading at the top and the
  // blank line after it left out (カクヨム takes the title in a field of its own), a heading further down kept; the
  // count of what went, counted as the count under the title; in the preview too; the number is the place in the table
  // of contents (an episode whose first line is not a heading goes as it is: tests/unit/desk.test.mjs copiedText)
  test('DESK-EDIT-03: the episode’s text as written put on the clipboard without its heading, in writing and in the preview; said in the toast', async ({
    page,
    gh,
  }) => {
    await standIn(page);
    await openWork(page);
    const copy = page.getByRole('button', { name: 'この話をコピー' });
    // (over the text, in one row with the title and the other buttons, on the narrowest iPhone's width)
    await expect(copy).toBeInViewport();
    const trash = await page.locator('#trash-episode').boundingBox();
    const head = await page.locator('.paper-head').boundingBox();
    expect((await copy.boundingBox())?.y).toBe(trash?.y);
    expect(head && trash && head.height < trash.height * 1.8).toBe(true);
    expect(((await page.locator('#episode-title').boundingBox())?.width ?? 0) >= 120).toBe(true);

    const mine = '# 第1話 はじまり\n\n|朝《あさ》が来た。\n\n## 夜\n\n窓《まど》を開ける。\n';
    const went = '|朝《あさ》が来た。\n\n## 夜\n\n窓《まど》を開ける。\n';
    await page.locator('#body').fill(mine);
    await copy.click();
    await expect(page.locator('#toast')).toHaveText('第1話「はじまり」をコピーしました（23字）');
    await expect(page.locator('#toast')).toBeInViewport();
    expect(await copied(page)).toEqual([went]);
    // (the count under the title counts the heading too)
    await expect(page.locator('#episode-chars')).toHaveText('31');

    // (in the preview: the same button, the same text)
    await page.locator('#toggle-preview').click();
    await expect(page.locator('#preview')).toBeVisible();
    await expect(copy).toBeInViewport();
    await copy.click();
    await expect(page.locator('#toast')).toHaveText('第1話「はじまり」をコピーしました（23字）');
    expect(await copied(page)).toEqual([went, went]);

    // (an episode in a chapter: its place in the whole table of contents; the text from GitHub)
    await page.locator('#toggle-preview').click();
    await page.locator('#open-toc').click();
    await page.locator('#tree .node', { hasText: '坂の上' }).click();
    await expect(page.locator('#episode-title')).toHaveValue('坂の上');
    await copy.click();
    await expect(page.locator('#toast')).toHaveText('第3話「坂の上」をコピーしました（5字）');
    expect((await copied(page))[2]).toBe('坂を上る。\n');
  });
});

// DESK-EDIT-03: the clipboard not written to: said so, and why
test('DESK-EDIT-03: the browser refusing the clipboard: said that the text did not go, and why', async ({ page, gh }) => {
  await standIn(page, { refuse: true });
  await openWork(page);
  await page.getByRole('button', { name: 'この話をコピー' }).click();
  await expect(page.locator('#toast')).toHaveText('第1話「はじまり」をコピーできませんでした（ブラウザーがクリップボードへの書き込みを許可しませんでした）');
  expect(await copied(page)).toEqual([]);
});
test('DESK-EDIT-03: no clipboard in the browser: said that the text did not go, and why', async ({ page, gh }) => {
  await standIn(page, { none: true });
  await openWork(page);
  await page.getByRole('button', { name: 'この話をコピー' }).click();
  await expect(page.locator('#toast')).toHaveText('第1話「はじまり」をコピーできませんでした（このブラウザーではクリップボードに書き込めません）');
});

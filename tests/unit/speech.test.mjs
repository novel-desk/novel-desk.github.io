// 読み上げ, decided (lib/speech.js): what is said of a text and in which parts, the voice, the button, the scroll
import { describe, test, expect } from 'vitest';
import * as sp from '../../lib/speech.js';

describe('読み上げ (DESK-EDIT-01)', () => {
  test('spokenLine: a ruby by its reading, both ways of writing it; the kanji before a ruby with a bar said as they are', () => {
    expect(sp.spokenLine('｜十年《じゅうねん》ぶりに会う')).toBe('じゅうねんぶりに会う');
    expect(sp.spokenLine('|湊《みなと》が笑う')).toBe('みなとが笑う');
    expect(sp.spokenLine('東京駅で湊《みなと》が笑う')).toBe('東京駅でみなとが笑う');
    // (a ruby on kana with no bar: not a ruby, as the preview shows it; the brackets are not said by the voice)
    expect(sp.spokenLine('ひらがな《かな》')).toBe('ひらがな《かな》');
  });
  test('spokenLine: no 「#」 of a heading nor 「-」 of an item, no pictures, no marks; dashes and dots a pause', () => {
    expect(sp.spokenLine('# 第1話 はじまり')).toBe('第1話 はじまり');
    expect(sp.spokenLine('#### 小見出し')).toBe('小見出し');
    expect(sp.spokenLine('  - 項目')).toBe('項目');
    expect(sp.spokenLine('前![空](../notes/images/sky.png)後')).toBe('前後');
    expect(sp.spokenLine('「……ねえ」――と言った')).toBe('「、ねえ」、と言った');
    expect(sp.spokenLine('◇')).toBe('');
    expect(sp.spokenLine('＊　＊　＊')).toBe('');
    expect(sp.spokenLine('　朝が来た。※注')).toBe('朝が来た。注');
  });
  test('cutLine: a line up to PART said at once; a longer one at the ends of its sentences, the brackets closed kept with them', () => {
    expect(sp.PART).toBe(100);
    expect(sp.cutLine('短い。')).toEqual(['短い。']);
    const a = 'あ'.repeat(60) + '。',
      b = '「' + 'い'.repeat(50) + '！」',
      c = 'う'.repeat(20) + '？';
    expect(sp.cutLine(a + b + c)).toEqual([a, b + c]);
    for (const part of sp.cutLine(a + b + c + a + b)) expect(part.length).toBeLessThanOrEqual(sp.PART);
  });
  test('cutLine: one sentence longer than PART at its commas, a piece still longer every PART characters; nothing said left out', () => {
    const a = 'あ'.repeat(70) + '、',
      b = 'い'.repeat(70) + '。';
    expect(sp.cutLine(a + b)).toEqual([a, b]);
    const long = 'え'.repeat(sp.PART * 2 + 10);
    expect(sp.cutLine(long)).toEqual(['え'.repeat(sp.PART), 'え'.repeat(sp.PART), 'え'.repeat(10)]);
    expect(sp.cutLine(long + '。、、')).toEqual(['え'.repeat(sp.PART), 'え'.repeat(sp.PART), 'え'.repeat(10) + '。、、']);
  });
  test('spokenParts: each part with its line from 0 (data-l of the preview); lines with nothing to say left out', () => {
    expect(sp.spokenParts('# 第1話 はじまり\n\n朝が来た。\n◇\n![空](a.png)\n「……」\n- 湊《みなと》')).toEqual([
      { line: 0, text: '第1話 はじまり' },
      { line: 2, text: '朝が来た。' },
      { line: 6, text: 'みなと' },
    ]);
    const long = ('あ'.repeat(60) + '。').repeat(3);
    expect(sp.spokenParts(`一\n${long}`).map(p => p.line)).toEqual([0, 1, 1, 1]);
    expect(sp.spokenParts('')).toEqual([]);
  });
  test('voiceOf: ja-JP (ja_JP too) on the device first, then the default; none of Japanese, none', () => {
    const v = (/** @type {string} */ lang, localService = false, isDefault = false) => ({ lang, localService, default: isDefault, name: lang });
    const net = v('ja-JP', false, true),
      here = v('ja_JP', true),
      bare = v('ja'),
      jav = v('jav-ID', true),
      en = v('en-US', true, true);
    expect(sp.voiceOf([en, net, here])).toBe(here);
    const other = v('ja-JP');
    expect(sp.voiceOf([en, other, net])).toBe(net);
    expect(sp.voiceOf([en, jav, bare])).toBe(bare);
    expect(sp.voiceOf([en, jav])).toBeUndefined();
    expect(sp.voiceOf([])).toBeUndefined();
  });
  test('speakFace: a speaker to start, a square to stop', () => {
    expect(sp.speakFace(false)).toEqual({ icon: 'speak', title: 'この話を読み上げ（頭から読み、終わると次の話へ続ける）', label: 'この話を読み上げ' });
    expect(sp.speakFace(true)).toEqual({ icon: 'stop', title: '読み上げを停止', label: '読み上げを停止' });
  });
  test('scrollToSaid: none while the line is all in sight; else it is put a third of the way down', () => {
    const view = { top: 100, bottom: 700 };
    expect(sp.scrollToSaid({ top: 100, bottom: 700 }, view)).toBe(0);
    expect(sp.scrollToSaid({ top: 650, bottom: 750 }, view)).toBe(350);
    expect(sp.scrollToSaid({ top: 20, bottom: 80 }, view)).toBe(-280);
    expect(sp.scrollToSaid({ top: 50, bottom: 300 }, view)).toBe(-250);
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { echoLikelihood, shouldInterrupt, isTrivialUtterance, normalizeSpeechText, isExplicitInterrupt, stripInterruptLead } from '../src/echo.mjs';
import { explicitLanguageRequest, detectReplyLanguage } from '../src/language.mjs';

test('echo detection separates own playback from new user speech', () => {
  const spoken = '先别急着优化流程，先把现状流程原样画出来，看清每个环节谁在做、卡在哪。';
  assert.ok(echoLikelihood('先把现状流程原样画出来', spoken) > 0.9);
  assert.ok(echoLikelihood('卡在哪', spoken) > 0.8);
  assert.equal(echoLikelihood('帮我用英语再说一遍', spoken) < 0.35, true);
  assert.equal(shouldInterrupt('先把现状流程原样画出来', spoken, { final: true }), false);
  assert.equal(shouldInterrupt('帮我用英语再说一遍', spoken, { final: true }), true);
  assert.equal(shouldInterrupt('嗯', spoken, { final: true }), false);
  assert.equal(normalizeSpeechText('你好，世界！'), '你好世界');
});

test('trivial utterances are ignored', () => {
  for (const value of ['', '嗯', '啊', '好的', 'ok', '...']) assert.equal(isTrivialUtterance(value), true);
  assert.equal(isTrivialUtterance('你好，帮我看看流程'), false);
});

test('explicit language switching is recognized', async () => {
  assert.equal(explicitLanguageRequest('接下来用英语跟我聊'), 'en');
  assert.equal(explicitLanguageRequest('用粤语跟我说一句'), 'yue');
  assert.equal(explicitLanguageRequest('请用英语回答'), 'en');
  assert.equal(explicitLanguageRequest('switch to English please'), 'en');
  assert.equal(explicitLanguageRequest('用普通话讲'), 'zh');
  assert.equal(explicitLanguageRequest('英语的特点是什么'), null);
  assert.equal(explicitLanguageRequest('Please speak Cantonese'), 'yue');
});

test('language detection follows script, cantonese particles and explicit switch', async () => {
  assert.equal((await detectReplyLanguage('你好，请问你是谁？', {})).lang, 'zh');
  assert.equal((await detectReplyLanguage('你系边个啊，唔该讲多次', {})).lang, 'yue');
  assert.equal((await detectReplyLanguage('用英语介绍一下你自己', {})).lang, 'en');
  assert.equal((await detectReplyLanguage('Hello, how are you today?', { allowModel: false })).lang, 'en');
  assert.equal((await detectReplyLanguage('こんにちは、元気ですか', {})).lang, 'ja');
  assert.equal((await detectReplyLanguage('안녕하세요', {})).lang, 'ko');
});


test('short explicit stop commands interrupt immediately and strip cleanly', () => {
  const spoken = '这一段话里有暂停两个字，但不是在说要停下来。';
  assert.equal(isExplicitInterrupt('停'), true);
  assert.equal(isExplicitInterrupt('打断'), true);
  assert.equal(isExplicitInterrupt('打断一下'), true);
  assert.equal(isExplicitInterrupt('你先停一下'), true);
  assert.equal(shouldInterrupt('停', spoken, { final: false }), true);
  assert.equal(shouldInterrupt('打断', spoken, { final: false }), true);
  assert.equal(shouldInterrupt('停', spoken, { final: true }), true);
  assert.equal(stripInterruptLead('停'), '');
  assert.equal(stripInterruptLead('打断一下'), '');
  assert.equal(stripInterruptLead('等一下，我想问RAG是什么'), '我想问RAG是什么');
  assert.equal(stripInterruptLead('打断一下，换个问题，我想听英文'), '我想听英文');
  assert.equal(shouldInterrupt('等一下', '你先等一下，我把流程讲完。', { final: false }), false);
});


test('long unrelated Chinese speech is not misclassified as echo and loudness gates it', () => {
  const spoken = '你可以先把现状流程画出来，再看每个环节谁在做、卡在哪里，最后一起决定优化顺序。';
  const candidate = '我想问一下这个问题应该怎么处理比较好呢';
  assert.ok(echoLikelihood(candidate, spoken) < 0.5);
  assert.equal(shouldInterrupt(candidate, spoken, { final: true, loud: false }), false);
  assert.equal(shouldInterrupt(candidate, spoken, { final: true, loud: true }), true);
  assert.equal(shouldInterrupt('停一下', spoken, { final: true, loud: false }), true);
});

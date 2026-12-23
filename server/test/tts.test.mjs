import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeForSpeech, splitForSpeech, speechRequest, languages, TTS_MODEL, applyDesignVoice, humanizeSpeechText } from '../src/voice-profile.mjs';
import { createSseJsonParser, streamTts } from '../src/tts.mjs';

test('speech text sanitizer strips markdown, urls, emoji and code fences', () => {
  const raw = '**结论**：先画现状流程 👉 打开 https://example.com/a?b=1 看资料\n- 第一点\n```js\nconsole.log(1)\n```\n[链接文字](https://x.test)';
  const clean = sanitizeForSpeech(raw);
  assert.equal(/https?:\/\//.test(clean), false);
  assert.equal(/[*#`<>]/.test(clean), false);
  assert.equal(/[\p{Extended_Pictographic}]/u.test(clean), false);
  assert.match(clean, /结论/);
  assert.match(clean, /第一点/);
});

test('speech splitting keeps complete chunks within limit', () => {
  const text = '第一句话讲清楚目标。第二句话解释原因，并给出一个可以直接执行的做法！第三句话提醒风险和边界。';
  const chunks = splitForSpeech(text, { maxChars: 25 });
  assert.ok(chunks.length >= 2);
  assert.equal(chunks.join(''), text.replace(/。/g, '。'));
  for (const chunk of chunks) assert.ok([...chunk].length <= 30);
});

test('cloned-voice request matches production voice model and language hints', () => {
  const zh = speechRequest('你好，我是小詹。', 'zh', 'voice_clone_123');
  assert.equal(zh.model, TTS_MODEL);
  assert.equal(zh.input.voice, 'voice_clone_123');
  assert.equal(zh.input.format, 'pcm');
  assert.equal(zh.input.sample_rate, 24000);
  assert.equal(zh.input.rate, 1.3);
  assert.deepEqual(zh.input.language_hints, ['zh']);
  const yue = speechRequest('你好，我係小詹。', 'yue', 'voice_clone_123');
  assert.equal(yue.input.language_hints, undefined);
  assert.match(yue.input.instruction, /广东话/);
  const en = speechRequest('Hello, this is Xiao Zhan.', 'en', 'voice_clone_123');
  assert.deepEqual(en.input.language_hints, ['en']);
  assert.equal(Object.hasOwn(languages, 'yue'), true);
  assert.throws(() => speechRequest('Hello there', 'zh', 'voice_clone_123'), /voice_script_language/);
  assert.throws(() => speechRequest('visit https://x.test', 'zh', 'voice_clone_123'), /voice_script_invalid/);
});

test('SSE parser handles split lines and multiple events', () => {
  const seen = [];
  const parser = createSseJsonParser(obj => seen.push(obj));
  parser.push(Buffer.from('data: {"a":'));
  parser.push(Buffer.from('1}\n\ndata: {"b":2}\n'));
  parser.end();
  assert.deepEqual(seen, [{ a: 1 }, { b: 2 }]);
});

test('streamTts forwards PCM chunks in order and verifies stop', async () => {
  const audio = [];
  const events = [
    'data: {"output":{"audio":{"data":"' + Buffer.alloc(4800, 1).toString('base64') + '"}}}\n\n',
    'data: {"output":{"audio":{"data":"' + Buffer.alloc(4800, 2).toString('base64') + '"}}}\n\n',
    'data: {"output":{"finish_reason":"stop"}}\n\n'
  ];
  const fakeFetch = async () => new Response(new ReadableStream({
    start(controller) {
      const joined = events.join('');
      controller.enqueue(new TextEncoder().encode(joined.slice(0, 100)));
      controller.enqueue(new TextEncoder().encode(joined.slice(100)));
      controller.close();
    }
  }), { status: 200 });
  const result = await streamTts({
    endpoint: 'https://example.invalid/tts', apiKey: 'k', text: '你好。', language: 'zh',
    ownerVoice: 'voice_clone_123', speechRequest, fetchImpl: fakeFetch,
    onAudio: pcm => audio.push(pcm)
  });
  assert.equal(result.bytes, 9600);
  assert.equal(audio.length, 2);
  assert.equal(audio[0][0], 1);
  assert.equal(audio[1][0], 2);
});

test('streamTts rejects incomplete stream and handles 429', async () => {
  const incompleteFetch = async () => new Response('data: {"output":{"finish_reason":"stop"}}\n\n', { status: 200 });
  await assert.rejects(streamTts({
    endpoint: 'https://example.invalid/tts', apiKey: 'k', text: '你好。', language: 'zh',
    ownerVoice: 'voice_clone_123', speechRequest, fetchImpl: incompleteFetch, onAudio: () => {}
  }), /voice_tts_incomplete/);
  const busyFetch = async () => new Response('{}', { status: 429 });
  await assert.rejects(streamTts({
    endpoint: 'https://example.invalid/tts', apiKey: 'k', text: '你好。', language: 'zh',
    ownerVoice: 'voice_clone_123', speechRequest, fetchImpl: busyFetch, onAudio: () => {}
  }), /voice_tts_busy/);
});


test('design voice override uses CosyVoice model, B voice id, 1.3 rate and natural pitch', () => {
  const base = speechRequest('你好，我是小詹。', 'zh', 'voice_clone_123');
  const request = applyDesignVoice(base, {
    language: 'zh',
    model: 'cosyvoice-v3.5-plus',
    voiceId: 'cosyvoice-v3.5-plus-vd-gdboy01-32d37ea63aa648bc890b7ad86190d738',
    rate: 1.3,
    pitch: 1
  });
  assert.equal(request.model, 'cosyvoice-v3.5-plus');
  assert.equal(request.input.voice, 'cosyvoice-v3.5-plus-vd-gdboy01-32d37ea63aa648bc890b7ad86190d738');
  assert.equal(request.input.rate, 1.3);
  assert.equal(request.input.pitch, 1);
  assert.deepEqual(request.input.language_hints, ['zh']);
  assert.match(request.input.instruction, /自然口语/);
  const yue = applyDesignVoice(speechRequest('你好，我係小詹。', 'yue', 'voice_clone_123'), { language: 'yue', voiceId: 'test' });
  assert.match(yue.input.instruction, /广东话/);
});

test('cosyvoice design owner voice uses X4 humanized profile and falls back for dialects and other languages', () => {
  const voice = 'cosyvoice-v3.5-plus-vd-gdboy01-32d37ea63aa648bc890b7ad86190d738';
  const cost = s => [...s].reduce((n, c) => n + (/\p{Script=Han}/u.test(c) ? 2 : 1), 0);
  const sample = '你问的那个流程问题，我刚想了一下。其实不用急着上工具，先把最卡的那一步画出来，反而更快。要不要我陪你理一遍？';
  const zh = speechRequest(sample, 'zh', voice);
  assert.equal(zh.model, 'cosyvoice-v3.5-plus');
  assert.equal(zh.input.voice, voice);
  assert.equal(zh.input.rate, 1.15);
  assert.equal(zh.input.pitch, 0.98);
  assert.deepEqual(zh.input.language_hints, ['zh']);
  assert.ok(cost(zh.input.instruction) <= 100);
  assert.match(zh.input.instruction, /发语音/);
  assert.match(zh.input.instruction, /口头语/);
  assert.notEqual(zh.input.text, sample);
  assert.match(zh.input.text, /……/);
  assert.equal(zh.input.text.includes('你问的那个流程问题'), true);
  const yue = speechRequest('你好呀，我係小詹。', 'yue', voice);
  assert.equal(yue.model, 'cosyvoice-v3.5-plus');
  assert.equal(yue.input.language_hints, undefined);
  assert.equal(yue.input.rate, 1.15);
  assert.match(yue.input.instruction, /广东话/);
  const sc = speechRequest('要得，我是小詹。', 'sc', voice);
  assert.equal(sc.model, TTS_MODEL);
  assert.equal(sc.input.voice, 'xunanchuan_v3.1');
  const es = speechRequest('Hola, soy Xiao Zhan.', 'es', voice);
  assert.equal(es.model, TTS_MODEL);
  assert.deepEqual(es.input.language_hints, ['es']);
});

test('speech humanizer adds fillers and pauses without changing short or apology replies', () => {
  const sample = '你问的那个流程问题，我刚想了一下。其实不用急着上工具，先把最卡的那一步画出来，反而更快。要不要我陪你理一遍？';
  const out = humanizeSpeechText(sample);
  assert.equal(humanizeSpeechText(sample), out);
  assert.match(out, /……/);
  assert.match(out, /先把、先把/);
  assert.match(out, /要不要，我陪你理一遍/);
  assert.equal(humanizeSpeechText('喂，我是小詹，你说。'), '喂，我是小詹，你说。');
  assert.equal(humanizeSpeechText('不好意思，刚才卡了一下，请再说一次。'), '不好意思，刚才卡了一下，请再说一次。');
});

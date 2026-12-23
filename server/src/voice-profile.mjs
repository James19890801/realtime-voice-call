// Mirrors the production WeChat cloned-voice language profile.
// Source of truth at runtime is the production voice-reply/speech.mjs;
// this module is the self-contained fallback and test fixture.

export const TTS_MODEL = 'qwen-audio-3.1-tts-flash';
export const TTS_ENDPOINT = '/api/v1/services/audio/tts/SpeechSynthesizer';

export const dialects = Object.freeze({
  sd: '山东话', sc: '四川话', db: '东北话', sh: '上海话', cq: '重庆话',
  gs: '甘肃话', gz: '贵州话', zj: '浙江话', heb: '河北话', hen: '河南话', hub: '湖北话', hun: '湖南话',
  jx: '江西话', nb: '宁波话', nx: '宁夏话', qd: '青岛话', sn: '陕西话', sx: '山西话', yn: '云南话',
  tj: '天津话', ts: '唐山话', hain: '海南话', teo: '潮汕话', nan: '闽南话', bj: '北京话', nj: '南京话', ah: '安徽话'
});

export const directLanguages = Object.freeze({
  en: '英语', fr: '法语', de: '德语', ja: '日语', ko: '韩语', pt: '葡萄牙语', th: '泰语', id: '印尼语', vi: '越南语',
  es: '西班牙语', it: '意大利语', ms: '马来语', fil: '菲律宾语', ar: '阿拉伯语'
});

export const otherLanguages = Object.freeze({
  bg: '保加利亚语', nl: '荷兰语', hu: '匈牙利语', ro: '罗马尼亚语', da: '丹麦语', hr: '克罗地亚语', el: '希腊语',
  cs: '捷克语', no: '挪威语', sv: '瑞典语', hi: '印地语', sk: '斯洛伐克语', fi: '芬兰语', ur: '乌尔都语',
  sr: '塞尔维亚语', esMX: '墨西哥西班牙语', lt: '立陶宛语', lv: '拉脱维亚语', tr: '土耳其语', fa: '波斯语',
  he: '希伯来语', mn: '蒙古语', sl: '斯洛文尼亚语', az: '阿塞拜疆语', pl: '波兰语', ca: '加泰罗尼亚语',
  km: '高棉语', ptBR: '巴西葡萄牙语', lo: '老挝语', ka: '格鲁吉亚语', af: '南非荷兰语', ne: '尼泊尔语',
  be: '白俄罗斯语', ml: '马拉雅拉姆语', lb: '卢森堡语', sq: '阿尔巴尼亚语', ta: '泰米尔语', si: '僧伽罗语',
  te: '泰卢固语', et: '爱沙尼亚语', ceb: '宿务语', bs: '波斯尼亚语', my: '缅甸语', hy: '亚美尼亚语',
  la: '拉丁语', is: '冰岛语', mt: '马耳他语', sw: '斯瓦希里语', kk: '哈萨克语', crs: '塞舌尔克里奥尔语', uk: '乌克兰语'
});

export const languages = Object.freeze({ ...dialects, zh: '普通话', yue: '粤语', ...directLanguages, ...otherLanguages });

const voices = {
  zh: ['xunanchuan_v3.1'], yue: ['xunanchuan_v3.1', 'zh-yue'],
  en: ['xunanchuan_v3.1'], fr: ['xunanchuan_v3.1', 'fr'],
  th: ['qwen-audio-3.1-tts-flash-sailom_th', 'th'], id: ['xunanchuan_v3.1', 'id']
};
// 设计音色绑定 cosyvoice-v3.5-plus；该模型不支持的语种和方言回退到 Qwen 系统音色。
export const DESIGN_MODEL = 'cosyvoice-v3.5-plus';
const designVoice = /^cosyvoice-v3\.5-plus-/;
const designLanguages = new Set(['zh', 'yue', 'en', 'fr', 'de', 'ja', 'ko', 'ru', 'pt', 'th', 'id', 'vi']);
const designInstructions = {
  zh: '像发语音那样随口说：语气柔和，有快有慢，会停下来想，带嗯、那个这类口头语，偶尔重复半句，有呼吸感，别念稿。',
  yue: '请讲地道广东话，像发语音那样随口说，语气柔和，有快有慢，会停下来想，带点语气词，有呼吸感，别念稿。',
  en: 'Speak casually like a voice message: soft, uneven pace, natural pauses and breaths, not scripted.'
};
function speechOpener(text) {
  if (/^(嗯|啊|呃|那个|唉|哎)/.test(text)) return '';
  if (/^(好的|可以|行|没问题|对的|是的|当然|好呀)/.test(text)) return '嗯……';
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return ['嗯……', '嗯，那个……', '啊，那个……'][hash % 3];
}
// 只在 TTS 朗读文本里加少量停顿、口头语和重复；字幕和台账仍用原文。
export function humanizeSpeechText(raw) {
  const text = String(raw || '').trim();
  if ((text.match(/\p{Script=Han}/gu) || []).length < 12) return text;
  if (/^(不好意思|抱歉|对不起|请)/.test(text)) return text;
  const sentences = text.match(/[^。！？!?]+[。！？!?]?/gu) || [text];
  const first = [...sentences[0]];
  let comma = -1;
  for (let i = 3; i < first.length - 1; i++) if (first[i] === '，') { comma = i; break; }
  if (comma >= 0) sentences[0] = first.slice(0, comma).join('') + '……' + first.slice(comma + 1).join('');
  if (sentences.length > 1 && !/^(嗯|啊|呃|那个)/.test(sentences[1])) {
    sentences[1] = sentences[1].replace(/^(其实|所以|不过|但是|然后|而且)(?![吧啊])/, '$1吧，');
    sentences[1] = '嗯……' + sentences[1];
  }
  let out = speechOpener(text) + sentences.join('');
  const repeat = out.match(/(^|[，。！？!?…])(先要把|先把|先看|先查|先试|先问|再看|再找|再说|再想|就是|比如|或者|要不|建议)(?=[^，。！？!?、])/);
  if (repeat) out = out.replace(repeat[0], repeat[1] + repeat[2] + '、' + repeat[2]);
  out = out.replace(/(^|[。！？!?])(要不要|是不是|能不能|有没有|可不可以)(?!，)/g, '$1$2，');
  return [...out].length > 498 ? text : out;
}

const scripts = {
  th: 'Thai', ar: 'Arabic', ur: 'Arabic', fa: 'Arabic', km: 'Khmer', lo: 'Lao', my: 'Myanmar', ta: 'Tamil',
  ko: 'Hangul', hi: 'Devanagari', ne: 'Devanagari', el: 'Greek', he: 'Hebrew', ka: 'Georgian', te: 'Telugu',
  ml: 'Malayalam', si: 'Sinhala', hy: 'Armenian', bg: 'Cyrillic', mn: 'Cyrillic', kk: 'Cyrillic',
  uk: 'Cyrillic', be: 'Cyrillic'
};

function scriptMatches(text, lang, chinese) {
  if (chinese) return /\p{Script=Han}/u.test(text);
  if (lang === 'ja') return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
  if (/\p{Script=Han}/u.test(text)) return false;
  if (lang === 'sr') return /[\p{Script=Latin}\p{Script=Cyrillic}]/u.test(text);
  return new RegExp('\\p{Script=' + (scripts[lang] || 'Latin') + '}', 'u').test(text);
}

export function speechRequest(text, language, ownerVoice) {
  if (!Object.hasOwn(languages, language)) throw Error('voice_script_invalid');
  const dialect = Object.hasOwn(dialects, language) ? dialects[language] : null;
  const chinese = !!dialect || ['zh', 'yue'].includes(language);
  if (!ownerVoice && (dialect || !Object.hasOwn(voices, language))) throw Error('voice_profile_missing');
  const [voice, hint] = voices[language] || [];
  if (!text?.trim() || [...text].length > 500 || /https?:\/\/|[<>]/iu.test(text) ||
      (/\p{Script=Cyrillic}/u.test(text) && scripts[language] !== 'Cyrillic' && language !== 'sr'))
    throw Error('voice_script_invalid');
  if (!scriptMatches(text, language, chinese)) throw Error('voice_script_language');
  if (ownerVoice) {
    if (designVoice.test(ownerVoice)) {
      if (designLanguages.has(language)) {
        const spoken = language === 'zh' ? humanizeSpeechText(text) : text;
        const rate = language === 'zh' || language === 'yue' ? 1.15 : (language === 'en' ? 1.12 : 1.04);
        return {model: DESIGN_MODEL, input: {
          text: spoken, voice: ownerVoice, rate, pitch: 0.98, format: 'pcm', sample_rate: 24000,
          instruction: designInstructions[language] || ('请用' + languages[language] + '自然连贯地说。'),
          ...(language === 'yue' ? {} : { language_hints: [language] })
        }};
      }
      const dialectLine = dialect ? '请讲' + dialect + '，用当地自然口音和语调，像平时跟老乡说话。' +
        ({ teo: '潮州、汕头本地潮语。', nan: '用泉厦闽南语。', hain: '用海南琼语。', ts: '用河北唐山口音。' }[language] || '') : '';
      return {model: TTS_MODEL, input: {
        text, voice: voice || voices.zh[0], rate: 1.04, pitch: 1.12, format: 'pcm', sample_rate: 24000,
        instruction: dialect ? dialectLine + '声音清亮、有朝气，像跟熟人聊天。' :
          '请用' + languages[language] + '自然连贯地说，像跟熟人聊天，声音清亮有朝气，不要播音腔。',
        ...(dialect ? {} : { language_hints: [Object.hasOwn(otherLanguages, language) ? 'other' : (hint || language)] })
      }};
    }
    const accent = dialect ? '请讲' + dialect + '，用当地自然口音和语调，像平时跟老乡说话。' +
      ({ teo: '潮州、汕头本地潮语。', nan: '用泉厦闽南语。', hain: '用海南琼语。', ts: '用河北唐山口音。' }[language] || '') : {
      zh: '讲清楚自然的普通话，保留本人轻微的乡音。',
      yue: '请讲广东话，地道广府粤语，像香港朋友面对面倾偈，语流轻快顺畅，一口气讲完整个短句，只在句末换气。',
      en: 'Use contemporary standard British English with a light London accent and connected speech.'
    }[language] || (Object.hasOwn(otherLanguages, language) ? '请用' + languages[language] + '自然连贯地说。' : '');
    const instruction = language === 'yue'
      ? accent + '保留原声的音色，年轻有活力，咬字清楚，语调有起伏。'
      : accent + '保留原声的质感和说话习惯。像跟熟人当面聊天，声音清亮、有朝气。吐字清晰，重点词稍加重，意群之间短暂停一下，句尾自然放松。不要压低嗓子，不要播音腔，不加笑声或额外语气词。';
    return {
      model: TTS_MODEL,
      input: {
        text, voice: ownerVoice, rate: 1.3, pitch: 1.045,
        format: 'pcm', sample_rate: 24000, instruction,
        ...(dialect || language === 'yue' ? {} : { language_hints: [Object.hasOwn(otherLanguages, language) ? 'other' : language] })
      }
    };
  }
  return {
    model: TTS_MODEL,
    input: {
      text, voice, format: 'pcm', sample_rate: 24000,
      instruction: '年轻男生，清亮有少年感，放松地跟一个熟悉的朋友说话。语流轻快连贯，停顿短而自然。',
      pitch: language === 'th' ? 1 : 1.12, ...(hint ? { language_hints: [hint] } : {})
    }
  };
}

export function applyDesignVoice(request, { language = 'zh', model, voiceId, rate = 1.3, pitch = 1, instruction = '' } = {}) {
  if (!request || !request.input || !voiceId) return request;
  request.model = model || 'cosyvoice-v3.5-plus';
  request.input.voice = voiceId;
  request.input.rate = Number(rate || 1.3);
  request.input.pitch = Number(pitch || 1);
  if (instruction) {
    request.input.instruction = instruction;
  } else if (language === 'zh') {
    request.input.instruction = '年轻男生，清爽随和，像跟熟悉的朋友打电话一样自然口语，吐字清楚，重点词稍加重，不要播音腔。';
  } else if (language === 'yue') {
    request.input.instruction = '请讲地道广东话，像香港朋友面对面倾偈，语流轻快顺畅，咬字清楚，年轻有活力，不要播音腔。';
  } else if (language === 'en') {
    request.input.instruction = 'Use contemporary standard British English with a light London accent and connected speech. Young, friendly, conversational, clear and natural.';
  } else if (request.input.instruction) {
    request.input.instruction = request.input.instruction
      .replace(/保留原声的音色[，,]?/g, '')
      .replace(/保留原声的质感和说话习惯[。，,]?/g, '');
  }
  return request;
}

const EMOJI = /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu;

export function sanitizeForSpeech(raw) {
  let text = String(raw || '');
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/`([^`]*)`/g, '$1');
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/https?:\/\/\S+/giu, '');
  text = text.replace(/www\.\S+/giu, '');
  text = text.replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+[.、)])\s*/gm, '');
  text = text.replace(/[*_~#>|]/g, '');
  text = text.replace(EMOJI, '');
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  text = text.replace(/[<>]/g, '');
  text = text.replace(/\r?\n+/g, '。');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/([。！？!?，,；;、])\1+/g, '$1');
  text = text.replace(/^[。！？!?，,；;、\s]+/, '').trim();
  if (text && !/[。！？!?，,.;；:：]$/.test(text)) text += '。';
  return text;
}

export function splitForSpeech(text, { maxChars = 240 } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if ([...clean].length <= maxChars) return [clean];
  const sentences = [];
  for (const { segment } of new Intl.Segmenter('und', { granularity: 'sentence' }).segment(clean)) {
    const s = segment.trim();
    if (s) sentences.push(s);
  }
  const pieces = [];
  for (const sentence of sentences) {
    if ([...sentence].length <= maxChars) { pieces.push(sentence); continue; }
    let current = '';
    for (const { segment } of new Intl.Segmenter('und', { granularity: 'word' }).segment(sentence)) {
      if ([...current, ...segment].length > maxChars && current) {
        pieces.push(current.trim());
        current = '';
      }
      current += segment;
    }
    if (current.trim()) pieces.push(current.trim());
  }
  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    if ([...current, ...piece].length > maxChars && current) { chunks.push(current.trim()); current = ''; }
    current += current && !/[。！？!?，,.;；:：]$/.test(current) ? '。' + piece : piece;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.slice(0, 6);
}

export function detectScriptLanguage(text) {
  const value = String(text || '');
  if (/[\p{Script=Hangul}]/u.test(value)) return 'ko';
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value)) return 'ja';
  if (/[\p{Script=Thai}]/u.test(value)) return 'th';
  if (/[\p{Script=Arabic}]/u.test(value)) return 'ar';
  if (/[\p{Script=Devanagari}]/u.test(value)) return 'hi';
  if (/[\p{Script=Han}]/u.test(value)) {
    return /[嘅咗唔喺咁佢哋啲冇嚟睇㗎咩嗰嘢傾偈]|廣東話|粵語|粤语|白話|白话/.test(value) ? 'yue' : 'zh';
  }
  return undefined;
}

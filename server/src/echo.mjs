// Compare a final/partial user transcript with what the assistant is currently
// saying. A high overlap means the microphone is picking up our own playback
// (speakerphone echo) rather than the user interrupting.

export function normalizeSpeechText(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, '');
}

function grams(text) {
  const set = new Set();
  for (let i = 0; i < text.length - 1; i++) set.add(text.slice(i, i + 2));
  if (!set.size && text.length) set.add(text);
  return set;
}

export function echoLikelihood(candidate, spoken) {
  const c = normalizeSpeechText(candidate);
  const s = normalizeSpeechText(spoken);
  if (!c) return 1;
  if (!s) return 0;
  if (s.includes(c)) return 1;
  if (c.includes(s) && c.length <= s.length * 2) return 0.85;
  const cg = grams(c);
  const sg = grams(s);
  let hit = 0;
  for (const g of cg) if (sg.has(g)) hit++;
  const bigramScore = cg.size ? hit / cg.size : 0;
  const cChars = new Set(c);
  const sChars = new Set(s);
  let charHits = 0;
  for (const ch of cChars) if (sChars.has(ch)) charHits++;
  const charScore = cChars.size ? charHits / cChars.size : 0;
  // Long Chinese sentences naturally share many common characters; use bigrams
  // for long candidates so a normal interjection is not mistaken for echo.
  let score = c.length >= 6
    ? Math.max(bigramScore, charScore * 0.42)
    : Math.max(bigramScore, charScore * 0.8);
  // Short ASR fragments of our own playback are often homophone-misrecognized
  // (e.g. 小詹 -> 小寨). If half the characters still match, treat as echo.
  if (c.length <= 4 && charScore >= 0.5) score = Math.max(score, 0.6);
  return score;
}

const FILLERS = new Set([
  '嗯', '啊', '哦', '唔', '呃', '呀', '哈', '嗯嗯', '哦哦', '啊啊', '好', '好的', '对', '对的', '是', '是的',
  '行', '可以', 'ok', 'okay', 'uh', 'um', 'hmm', 'yes', 'yeah'
]);

export function isTrivialUtterance(text) {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return true;
  if (normalized.length <= 1) return true;
  return FILLERS.has(normalized);
}

const ZH_EXPLICIT_PREFIX = /^(?:停|停下|停一下|停一停|停下来|停住|先停|暂停|打住|别说了|不要说了|不用说了|先别说了|别讲了|不要讲了|等一下|等一等|等等|先等等|稍等|听我说|换一个|换个问题|不是这个|不对|错了|先等一下|先停一下|打断一下|打断|让我说|我有问题|我要插话)/;
const ZH_EXPLICIT_INLINE = /(?:停一下|停一停|停下来|停住|先停|暂停|打住|别说了|不要说了|不用说了|先别说了|别讲了|不要讲了|等一下|等一等|先等等|稍等|听我说|换一个|换个问题|不是这个|先等一下|先停一下|打断一下|打断|让我说|你先听我说|你先停|我要插话|我有问题)/;
const EN_EXPLICIT_PREFIX = /^(?:stop|wait|hold\s*on|cancel|pause|no\s*no|listen\s+to\s+me|one\s+moment|let\s+me\s+(?:speak|talk)|interrupt|excuse\s+me|enough)\b/i;
const EN_EXPLICIT_INLINE = /\b(?:stop|wait|hold\s*on|cancel|pause|listen\s+to\s+me|let\s+me\s+(?:speak|talk)|interrupt|be\s+quiet|enough)\b/i;

export function isExplicitInterrupt(text) {
  const raw = String(text || '').trim();
  const c = normalizeSpeechText(raw);
  if (!c) return false;
  if (ZH_EXPLICIT_PREFIX.test(c)) return true;
  if (c.length <= 24 && ZH_EXPLICIT_INLINE.test(c)) return true;
  if (EN_EXPLICIT_PREFIX.test(raw)) return true;
  if (raw.length <= 48 && EN_EXPLICIT_INLINE.test(raw)) return true;
  return false;
}

const ZH_LEAD = /^(?:小詹[，,\s]*)?(?:请|你先|你|先)?(?:停一下|停一停|停下来|停住|先停|停|暂停|打住|别说了|不要说了|不用说了|先别说了|别讲了|不要讲了|等一下|等一等|等等|先等等|稍等|听我说|换一个|换个问题|不是这个|不对|错了|先等一下|先停一下|打断一下|打断|让我说|我有问题|我要插话)[，,。.!！?？、\s]*/;
const EN_LEAD = /^(?:stop|wait|hold\s*on|cancel|pause|no\s+no|listen\s+to\s+me|one\s+moment|let\s+me\s+(?:speak|talk)|interrupt|excuse\s+me|enough)[,.!?\s]*/i;

export function stripInterruptLead(text) {
  let value = String(text || '').trim();
  if (!value) return '';
  for (let i = 0; i < 4; i++) {
    const before = value;
    value = value.replace(ZH_LEAD, '').replace(EN_LEAD, '').trim();
    if (value === before) break;
  }
  const c = normalizeSpeechText(value);
  if (!c || c.length < 2) return '';
  if (isExplicitInterrupt(value)) return '';
  return value;
}

export function isNoiseLikeUtterance(text) {
  const c = normalizeSpeechText(text);
  if (!c) return true;
  if (!/[\p{L}\p{N}]/u.test(c)) return true;
  const chars = [...c];
  if (chars.length >= 2) {
    const counts = new Map();
    for (const ch of chars) counts.set(ch, (counts.get(ch) || 0) + 1);
    const max = Math.max(...counts.values());
    if (counts.size === 1 && chars.length <= 5) return true;
    if (counts.size <= 2 && chars.length >= 3 && chars.length <= 8 && max / chars.length >= 0.6) return true;
    if (chars.length >= 4 && chars.length <= 12 && max / chars.length >= 0.65) return true;
  }
  if (/^(?:叮|铃|嘀|嘟|咚|嗡|哗|啪|咔|滋|呲|呼|噗|叮铃铃|铃铃铃|叮叮叮|嘀嘀嘀|咚咚咚|嗡嗡嗡|闹钟|铃声|震动声)+$/u.test(c)) return true;
  if (/(?:叮铃铃|铃铃铃|叮叮叮|嘀嘀嘀|咚咚咚|嗡嗡嗡)/u.test(c)) return true;
  return false;
}

// During playback a short transcript can be either echo or a tiny backchannel.
// Only explicit stop commands or long stable non-echo speech may interrupt.
export function shouldInterrupt(candidate, spoken, { final = false, loud = true } = {}) {
  const c = normalizeSpeechText(candidate);
  if (!c) return false;
  if (isExplicitInterrupt(candidate)) {
    // Explicit stop commands are allowed even if one character happens to
    // overlap the assistant's current sentence. Only ignore a longer exact
    // echo of the same phrase (for example the assistant itself saying “停下来”).
    if (c.length >= 3 && echoLikelihood(candidate, spoken) >= 0.9) return false;
    return true;
  }
  if (echoLikelihood(candidate, spoken) >= 0.5) return false;
  if (isTrivialUtterance(candidate)) return false;
  if (isNoiseLikeUtterance(candidate)) return false;
  if (c.length < 4) return false;
  // Non-explicit interjection needs a clearly raised voice; ambient chatter
  // and normal-volume background conversation should not steal the turn.
  return loud !== false;
}

const SENSITIVE_RE = /(密码|验证码|校验码|口令|password|passcode|otp|token|密钥|secret|cookie|身份证号|证件号码)/i;

function clean(value, limit = 400) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function normalize(value) {
  return String(value || '').toLowerCase().replace(/[\s，。；;：:、,.!?！？"'“”‘’（）()【】\[\]<>《》·—\-_/\\|]+/g, '');
}

function listOf(value, limit = 5, maxLen = 80) {
  return (Array.isArray(value) ? value : []).map(item => clean(item, maxLen)).filter(Boolean).slice(0, limit);
}

function localMinutes(segments, startedAt, endedAt) {
  const quotes = segments.slice(0, 5).map(s => clean(s.text, 120)).filter(Boolean);
  return {
    topic: quotes[0] ? quotes[0].slice(0, 18) : '旁听记录',
    conclusions: [],
    todos: [],
    risks: [],
    metrics: [],
    quotes,
    range: { startedAt, endedAt, segments: segments.length },
    degraded: true
  };
}

export function minutesToMarkdown(minutes = {}) {
  const lines = [];
  lines.push('# ' + (clean(minutes.topic, 40) || '会议纪要'));
  lines.push('');
  const range = minutes.range || {};
  if (range.startedAt && range.endedAt) {
    const fmt = ts => new Date(ts).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });
    lines.push('- 时间：' + fmt(range.startedAt) + ' — ' + fmt(range.endedAt));
  }
  if (range.segments) lines.push('- 发言段：' + range.segments + ' 段');
  lines.push('- 说明：AI 生成，关键结论请人工确认。');
  const section = (title, items) => {
    if (!items || !items.length) return;
    lines.push('', '## ' + title);
    for (const item of items) lines.push('- ' + item);
  };
  section('核心结论', minutes.conclusions);
  if (minutes.todos?.length) {
    lines.push('', '## 待办事项');
    for (const t of minutes.todos) {
      const meta = [t.owner, t.due].filter(Boolean).join(' · ');
      lines.push('- ' + t.item + (meta ? '（' + meta + '）' : ''));
    }
  }
  section('风险与卡点', minutes.risks);
  if (minutes.metrics?.length) {
    lines.push('', '## 关键数字');
    for (const m of minutes.metrics) lines.push('- ' + (m.label || '指标') + '：' + m.value);
  }
  section('原话摘录', minutes.quotes);
  return lines.join('\n');
}

export function createMeetingSummarizer({ config = {}, logger = () => {}, fetchImpl = fetch } = {}) {
  const chat = config.chat || {};
  const meeting = config.meeting || {};
  const endpoint = meeting.endpoint || chat.endpoint;
  const apiKey = meeting.apiKey || chat.apiKey;
  const model = meeting.model || chat.model || 'qwen-flash';
  const timeoutMs = Number(meeting.timeoutMs || 12000);

  return async function summarizeMeeting({ segments = [], startedAt = 0, endedAt = 0, signal = null } = {}) {
    const source = (Array.isArray(segments) ? segments : [])
      .map((s, i) => ({ seq: Number(s?.seq) || i + 1, at: Number(s?.at) || 0, text: clean(s?.text, 600) }))
      .filter(s => s.text.length >= 2)
      .slice(0, 300);
    const range = { startedAt: Number(startedAt) || 0, endedAt: Number(endedAt) || 0, segments: source.length };
    if (!source.length) {
      const minutes = localMinutes(source, range.startedAt, range.endedAt);
      return { minutes, markdown: minutesToMarkdown(minutes), empty: true };
    }
    if (!endpoint || !apiKey) {
      const minutes = localMinutes(source, range.startedAt, range.endedAt);
      return { minutes, markdown: minutesToMarkdown(minutes), degraded: true };
    }
    const transcript = source.map(s => `#${s.seq} ${s.text}`).join('\n').slice(0, 12000);
    const system = [
      '你是“会议纪要整理器”。根据旁听转写整理客观、克制的会议纪要，只输出严格 JSON。',
      '只允许使用转写中明确出现的事实、数字、人名和待办；转写没提到就留空数组，严禁编造负责人、日期、数字或结论；不确定的不要写。',
      '输出 JSON：{"topic":"主题≤24字","conclusions":["结论≤60字"],"todos":[{"item":"事项≤50字","owner":"仅原文出现时填写","due":"仅原文出现时填写"}],"risks":["风险≤50字"],"metrics":[{"label":"指标≤12字","value":"原文原样数字/数值"}],"quotes":["原文摘录≤80字"]}。',
      '要求：conclusions 最多 5 条，todos 最多 6 条，risks 最多 4 条，metrics 最多 5 条，quotes 最多 4 条；没有就空数组。'
    ].join('\n');
    const startedAtMs = Date.now();
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({
          model, temperature: 0.1, max_tokens: 900,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: '旁听转写：\n' + transcript }
          ]
        }),
        signal: signal || AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) throw Object.assign(new Error('http_' + response.status), { code: 'http_' + response.status });
      const payload = await response.json();
      const content = payload?.choices?.[0]?.message?.content || '';
      let parsed = null;
      try { parsed = JSON.parse(typeof content === 'string' ? content : JSON.stringify(content)); } catch {}
      if (!parsed || typeof parsed !== 'object') throw Object.assign(new Error('invalid_json'), { code: 'invalid_json' });
      const allText = source.map(s => s.text).join('\n');
      const hay = normalize(allText);
      const rawTodos = Array.isArray(parsed.todos) ? parsed.todos : [];
      const todos = rawTodos.slice(0, 6).map(raw => {
        if (typeof raw === 'string') return { item: clean(raw, 50), owner: '', due: '' };
        const item = clean(raw?.item || raw?.task || raw?.text, 50);
        let owner = clean(raw?.owner, 20);
        let due = clean(raw?.due, 20);
        if (owner && !hay.includes(normalize(owner))) owner = '';
        if (due && !hay.includes(normalize(due))) due = '';
        return { item, owner, due };
      }).filter(t => t.item);
      const metrics = (Array.isArray(parsed.metrics) ? parsed.metrics : []).slice(0, 5).map(raw => {
        const obj = raw && typeof raw === 'object' ? raw : {};
        const label = clean(obj.label || obj.name, 12);
        const value = clean(obj.value ?? obj.text, 20);
        if (!label || !value) return null;
        const nums = value.match(/\d+(?:\.\d+)?/g) || [];
        if (nums.some(num => !hay.includes(normalize(num)))) return null;
        if (!hay.includes(normalize(value)) && !nums.length) return null;
        return { label, value };
      }).filter(Boolean);
      const quotes = listOf(parsed.quotes, 4, 80).filter(q => {
        const n = normalize(q);
        return n.length >= 4 && hay.includes(n);
      });
      const minutes = {
        topic: clean(parsed.topic, 24) || clean(source[0].text, 24),
        conclusions: listOf(parsed.conclusions, 5, 60),
        todos,
        risks: listOf(parsed.risks, 4, 50),
        metrics,
        quotes,
        range,
        degraded: false
      };
      logger(JSON.stringify({ event: 'meeting_summarized', segments: source.length, ms: Date.now() - startedAtMs, degraded: false }));
      return { minutes, markdown: minutesToMarkdown(minutes), degraded: false };
    } catch (error) {
      logger(JSON.stringify({ event: 'meeting_summary_failed', code: String(error?.code || error?.message || 'error').slice(0, 60), ms: Date.now() - startedAtMs }));
      const minutes = localMinutes(source, range.startedAt, range.endedAt);
      return { minutes, markdown: minutesToMarkdown(minutes), degraded: true };
    }
  };
}

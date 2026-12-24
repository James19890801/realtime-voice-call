// Optional standalone fallback for sharing/demo deployments without the external QCA runtime.
// It keeps the same minimal brain interface as createQcaBrain: answer(...) + closeSession().
export function createChatBrain(config, { fetchImpl = fetch, logger = () => {} } = {}) {
  const chat = config?.chat || {};
  if (!chat.apiKey || !chat.endpoint || !chat.model) {
    throw Object.assign(new Error('chat_brain_not_configured'), { code: 'chat_brain_not_configured' });
  }
  async function answer({ message = '', context = {}, signal, onText } = {}) {
    const system = [
      context.persona || '',
      context.rules || '',
      context.profile ? '[用户背景]\n' + context.profile : '',
      context.thread ? '[最近对话]\n' + context.thread : ''
    ].filter(Boolean).join('\n\n').slice(0, 16000);
    const user = String(message || context.question || '').trim().slice(0, 6000);
    if (!user) return { text: '' };
    const response = await fetchImpl(chat.endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + chat.apiKey },
      body: JSON.stringify({
        model: chat.model,
        messages: [
          { role: 'system', content: system || '你是一个简洁、自然、口语化的实时语音助手。' },
          { role: 'user', content: user }
        ],
        temperature: 0.4,
        max_tokens: 420,
        stream: false
      }),
      signal: signal || AbortSignal.timeout(Number(chat.timeoutMs || 20000))
    });
    if (!response.ok) {
      const err = new Error('chat_http_' + response.status);
      err.code = 'chat_http_' + response.status;
      err.status = response.status;
      throw err;
    }
    const data = await response.json().catch(() => null);
    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw Object.assign(new Error('empty_answer'), { code: 'empty_answer' });
    if (typeof onText === 'function') onText(text);
    logger(JSON.stringify({ event: 'chat_brain_answer', chars: text.length }));
    return { text };
  }
  return { answer, closeSession() {}, source: 'chat_fallback' };
}

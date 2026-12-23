import { readFileSync, statSync } from 'node:fs';

const MAX_CHARS = 2000;

function cleanText(value, limit = MAX_CHARS) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, limit);
}

function redactPhone(text) {
  return String(text || '').replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '[手机号已隐藏]');
}

export function createIdentityContext({ storePath, logger = () => {}, now = Date.now } = {}) {
  let cached = null;
  let cachedMtime = 0;
  let lastLoadErrorLog = 0;

  function loadStore() {
    if (!storePath) return null;
    try {
      const stat = statSync(storePath);
      if (cached && stat.mtimeMs === cachedMtime) return cached;
      const parsed = JSON.parse(readFileSync(storePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || !parsed.profiles || typeof parsed.profiles !== 'object') return null;
      cached = parsed;
      cachedMtime = stat.mtimeMs;
      return cached;
    } catch (error) {
      if (now() - lastLoadErrorLog > 60_000) {
        lastLoadErrorLog = now();
        logger(JSON.stringify({ event: 'identity_context_store_unavailable', code: String(error?.code || 'error').slice(0, 40) }));
      }
      return null;
    }
  }

  function load(profile) {
    const id = String(profile?.id || '').trim().slice(0, 100);
    const name = cleanText(profile?.name, 60);
    if (!id && !name) return '';
    const store = loadStore();
    const entry = id && store ? store.profiles[id] : null;
    const lines = [];
    if (name) lines.push('[已验证本人] 姓名：' + name + '。');
    else if (entry?.name) lines.push('[已验证本人] 姓名：' + cleanText(entry.name, 60) + '。');
    const identityLabel = entry?.identityLabel || (entry?.principalRole === 'superadmin' ? '管理员' : entry?.principalRole === 'reader' ? '读者' : '付费学员');
    if (entry) lines.push('身份：' + cleanText(identityLabel, 60) + '。');
    lines.push('以下本人资料只用于自然称呼、衔接前文、调整语气和个性化回答；不要主动念出、不要透露来源，也不要猜测手机号或他人信息。若与本轮用户说法冲突，以本轮为准。');
    if (entry?.context) lines.push(cleanText(entry.context, MAX_CHARS - 160));
    return redactPhone(lines.join('\n')).slice(0, MAX_CHARS);
  }

  function resolve(profile) {
    const id = String(profile?.id || '').trim().slice(0, 100);
    const store = loadStore();
    const entry = id && store ? store.profiles[id] : null;
    if (!entry) return { name: String(profile?.name || ''), wechatSenderId: '', principalRole: 'member', identityLabel: '' };
    return {
      name: String(entry.name || profile?.name || ''),
      wechatSenderId: String(entry.wechatSenderId || ''),
      principalRole: entry.principalRole || 'member',
      identityLabel: entry.identityLabel || ''
    };
  }

  return { load, loadStore, resolve };
}

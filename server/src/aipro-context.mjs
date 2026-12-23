import { readFileSync } from 'node:fs';
import { createHmac, randomUUID } from 'node:crypto';

export function createAiproContext(profile, config, identityContext, { now = () => Math.floor(Date.now() / 1000) } = {}) {
  if (!config?.aiproAuth?.enabled) return null;
  const meta = identityContext?.resolve ? identityContext.resolve(profile) : null;
  const senderId = String(meta?.wechatSenderId || '').trim();
  if (!/^[A-Za-z0-9_.@-]{1,128}$/.test(senderId) || senderId === 'xianrenerye' || senderId.endsWith('@chatroom')) return null;
  let signingKey = '';
  try {
    signingKey = readFileSync(config.aiproAuth.keyFile, 'utf8').trim();
  } catch {
    return null;
  }
  if (signingKey.length < 32) return null;
  const audience = String(config.aiproAuth.baseUrl || 'https://your-domain.example').replace(/\/$/, '');
  const superadminIds = Array.isArray(config.aiproAuth?.superadminIds) ? config.aiproAuth.superadminIds.map(String) : [];
  const readerIds = Array.isArray(config.aiproAuth?.readerIds) ? config.aiproAuth.readerIds.map(String) : [];
  const role = superadminIds.includes(senderId) ? 'superadmin' : readerIds.includes(senderId) ? 'reader' : 'member';
  const issuedAt = now();
  const messageId = 'voice:' + randomUUID();
  const claims = {
    iss: 'aipro-wechat-relay',
    aud: audience,
    sub: senderId,
    recipient: 'xianrenerye',
    channel: 'wechat',
    chat_id: 'wechat:user:' + senderId,
    role,
    iat: issuedAt,
    exp: issuedAt + 900,
    jti: randomUUID(),
    message_id: messageId
  };
  const payload = 'aipro1.' + Buffer.from(JSON.stringify(claims)).toString('base64url');
  const token = payload + '.' + createHmac('sha256', signingKey).update(payload).digest('base64url');
  return {
    environmentVariables: {
      AIPRO_BASE_URL: audience,
      AIPRO_CAPABILITY: token,
      AIPRO_MESSAGE_ID: messageId
    },
    principal: { channel: 'wechat', senderId, role }
  };
}

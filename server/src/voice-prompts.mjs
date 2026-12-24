const REDIRECT_RE = /(画不了.{0,4}图|无法.{0,3}画图|不能.{0,3}画图|没法.{0,3}画图|没办法.{0,3}画图|画不出.{0,3}图|生成不了.{0,3}图|做不了.{0,3}图|不支持.{0,3}画图|刚才没画图|我没画图|还没有画图|去微信|微信私聊|在微信上找|微信里找我|微信找我|微信里找小詹|联系本人|找本人|打开微信|添加微信)/;

export const VOICE_VISUAL_DIRECTIVE = [
  '本通电话默认持续开启全息画布：系统会随对话实时自动绘制并演进流程图、架构图、思维导图、战略屋/精益屋、矩阵、金字塔等思考图谱，你绝不能说自己画不了图，也绝不能说“我刚才没画图呢”。',
  '用户要求画图、画流程、画架构、画精益屋或把图画复杂/丰满时：直接在本通话里按清晰层次和具体细节讲出来（可以自然说“我边说边给你画出来/展开画全”）；当用户评论“你这个图”时，直接围绕正在讲的模块自然回应和调整，禁止说“画不了图/我没画图”，禁止让用户去微信、公众号、其他渠道或联系本人。',
  '如果你是后台知识 Agent：你只负责给出准确结构化、有干货细节的口语回答，前端会自动映射预制模板出图；不要输出“去微信看/找小詹/联系本人/我不能画图/我没画图”等推脱表达。'
].join('\n');

export function sanitizePersonaForVoice(raw) {
  const text = String(raw || '');
  const out = [];
  let skippingWechatSection = false;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^##\s+/.test(line);
    if (heading) {
      skippingWechatSection = /微信互动与回复约定|微信.*约定/.test(line);
      if (skippingWechatSection) continue;
    }
    if (skippingWechatSection) continue;
    let next = line
      .replace(/微信渠道中你叫/g, '你叫')
      .replace(/遇到需要本人判断或确认的问题，引导对方联系本人[^。]*。/g, '遇到需要本人判断或确认的问题，如实说明需要本人确认，不代替本人承诺。')
      .replace(/引导对方联系本人[^。]*。?/g, '如实说明需要本人确认。')
      .replace(/引导对方(去|联系|打开)?微信[^。]*。?/g, '')
      .replace(/在微信里找小詹/g, '在本通话继续问')
      .replace(/去微信找小詹/g, '在本通话继续问');
    if (!next.trim()) continue;
    out.push(next);
  }
  return out.join('\n').trim();
}

export function buildVoiceVisualRules(extra = '') {
  return [VOICE_VISUAL_DIRECTIVE, extra].filter(Boolean).join('\n');
}

export function detectRedirectOrRefusal(text) {
  const value = String(text || '');
  if (!value) return '';
  const match = REDIRECT_RE.exec(value);
  return match ? match[1] : '';
}

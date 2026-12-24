// Turns a completed query / registration / submission answer into a grounded result card for the canvas.
// It never invents success states, receipts, numbers or sensitive data.

const CUE_RE = /(报名|查询|查一下|查下|查查|帮我查|我的.{0,10}(记录|信息|资料|进度|状态|订单|课程|报名|学习|档案|成绩|证书)|办理|提交|申请|预约|登记|回执|成功了吗|是否成功|进度怎么样|结果|发票|支付|付款|名额|班次|确认一下)/;
const ADVICE_ONLY_RE = /(怎么报名|如何报名|报名流程|流程怎么|方案怎么|如何设计|设计一个|咨询|建议|一般怎么|通常怎么)/;
const SUCCESS_RE = /(已成功|已完成|已提交|已报名|已预约|已受理|报名成功|提交成功|预约成功|办理成功|操作成功|支付成功|付款成功|已确认|成功登记|成功提交)/;
const FAIL_RE = /(失败|未成功|无法办理|未能提交|被拒绝|不通过|未通过|未找到|查不到|没有查到|不存在|已取消|已关闭)/;
const PENDING_RE = /(需要.{0,8}(确认|补充|核实|授权)|待确认|待补充|请先.{0,10}(确认|补充|授权|登录)|暂未|还未|尚未|无法直接|不能代办|需要人工|请人工|权限不足|没有权限)/;
const SENSITIVE_LABEL_RE = /(密码|验证码|校验码|口令|password|passcode|otp|token|密钥|secret|cookie|身份证号|证件号码)/i;

function clean(value, limit = 120) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit);
}
function normalize(value) {
  return String(value || '').toLowerCase().replace(/[\s，。；;：:、,.!?！？"'“”‘’（）()【】\[\]<>《》·—\-_/\\|]+/g, '');
}
function grounded(value, source) {
  const need = normalize(value);
  if (need.length < 2) return false;
  const hay = normalize(source);
  if (hay.includes(need)) return true;
  if (need.length >= 4) {
    let hit = 0;
    let total = 0;
    for (let i = 0; i + 1 < need.length; i++) {
      total++;
      if (hay.includes(need.slice(i, i + 2))) hit++;
    }
    if (total >= 2 && hit / total >= 0.75) return true;
  }
  return false;
}
function maskSensitive(value) {
  let text = clean(value, 120);
  text = text.replace(/(^|\D)(1[3-9]\d)\d{4}(\d{4})(\D|$)/g, '$1$2****$3$4');
  text = text.replace(/(^|\D)(\d{6})\d{8}(\d{4})(\D|$)/g, '$1$2********$3$4');
  return text;
}
function numbersGrounded(value, source) {
  const nums = String(value || '').match(/\d{3,}/g) || [];
  if (!nums.length) return true;
  const hay = normalize(source);
  return nums.every(num => hay.includes(num));
}

function normalizeCard(parsed, { question, answer, knowledge = '', toolUsed = false, now = Date.now }) {
  if (!parsed || typeof parsed !== 'object' || parsed.show === false) return null;
  const source = [question, answer, knowledge].filter(Boolean).join('\n');
  const title = clean(parsed.title, 20);
  const headline = clean(parsed.headline || parsed.summary || parsed.result, 60);
  if (!title && !headline) return null;
  const typeRaw = clean(parsed.type, 16).toLowerCase();
  const type = ['query', 'registration', 'submission', 'action', 'receipt'].includes(typeRaw) ? typeRaw : 'query';
  let status = clean(parsed.status, 16).toLowerCase();
  if (!['success', 'submitted', 'query_result', 'pending', 'failed'].includes(status)) {
    status = type === 'query' ? 'query_result' : 'pending';
  }
  if (['success', 'submitted'].includes(status) && !SUCCESS_RE.test(source)) {
    status = type === 'query' ? 'query_result' : 'pending';
  }
  if (status === 'query_result' && FAIL_RE.test(answer || '') && !SUCCESS_RE.test(answer || '')) status = 'failed';
  if (status === 'failed' && !FAIL_RE.test(source)) status = 'pending';
  if (status !== 'failed' && PENDING_RE.test(answer || '') && !SUCCESS_RE.test(answer || '')) {
    if (!['query_result'].includes(status)) status = 'pending';
  }
  const fields = [];
  for (const raw of Array.isArray(parsed.fields) ? parsed.fields.slice(0, 8) : []) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const label = clean(obj.label || obj.name || obj.key, 12);
    const valueRaw = maskSensitive(obj.value != null ? obj.value : obj.text);
    const value = clean(valueRaw, 48);
    if (!label || !value) continue;
    if (SENSITIVE_LABEL_RE.test(label)) continue;
    if (!numbersGrounded(value, source)) continue;
    fields.push({ label, value });
    if (fields.length >= 6) break;
  }
  const materials = (Array.isArray(parsed.materials) ? parsed.materials : [])
    .map(item => clean(maskSensitive(typeof item === 'string' ? item : (item && (item.text || item.label))), 48))
    .filter(item => item && grounded(item, source))
    .slice(0, 5);
  const nextSteps = (Array.isArray(parsed.nextSteps) ? parsed.nextSteps : (Array.isArray(parsed.actions) ? parsed.actions : []))
    .map(item => clean(maskSensitive(item), 40)).filter(Boolean).slice(0, 3);
  let receiptId = maskSensitive(clean(parsed.receiptId || parsed.receipt || parsed.orderId || '', 40));
  if (receiptId && !normalize(source).includes(normalize(receiptId))) receiptId = '';
  if (!fields.length && !materials.length && !headline) return null;
  return {
    id: 'card_' + Math.random().toString(36).slice(2, 10),
    type,
    status,
    title: title || (type === 'query' ? '查询结果' : '办理结果'),
    headline: headline || title,
    fields,
    materials,
    receiptId,
    nextSteps,
    source: (() => {
      const raw = clean(parsed.source || '', 24);
      if (raw && grounded(raw, source)) return raw;
      return toolUsed ? '本次查询结果' : '本次对话与办理记录';
    })(),
    note: clean(parsed.note || parsed.boundary || '', 60),
    createdAt: now()
  };
}

export function createTaskCardPlanner({ config = {}, logger = () => {}, fetchImpl = fetch } = {}) {
  const chat = config.chat || {};
  const endpoint = config.taskCard?.endpoint || chat.endpoint;
  const apiKey = config.taskCard?.apiKey || chat.apiKey;
  const model = config.taskCard?.model || config.visual?.model || 'qwen-flash';
  const timeoutMs = Number(config.taskCard?.timeoutMs || 12000);
  return async function planTaskCard({ question = '', answer = '', knowledge = '', toolUsed = false, signal = null } = {}) {
    const q = clean(question, 600);
    const a = clean(answer, 3000);
    const k = clean(knowledge, 3000);
    if (!endpoint || !apiKey) return null;
    if (!a) return null;
    const cue = CUE_RE.test(q) || CUE_RE.test(a) || toolUsed;
    if (!cue) return null;
    if (ADVICE_ONLY_RE.test(q) && !SUCCESS_RE.test(a) && !FAIL_RE.test(a) && !/\d{3,}/.test(a)) return null;
    const source = [q, a, k].filter(Boolean).join('\n');
    const system = [
      '你是“事项结果卡规划器”。根据用户请求、助手回答和后台工具结果，判断是否需要生成一张给用户看的办事/查询结果卡片。',
      '只输出严格 JSON：{"show":true,"type":"query|registration|submission|action|receipt","status":"success|submitted|query_result|pending|failed","title":"≤18字","headline":"≤52字结论","fields":[{"label":"≤10字","value":"≤40字"}],"materials":["≤40字"],"receiptId":"仅原文出现的办理编号时填写","nextSteps":["≤36字"],"source":"来源≤20字","note":"≤40字边界说明"}。不需要卡片时只输出 {"show":false}。',
      '规则：',
      '1) 只有用户明确要查询/办理/报名/预约/提交/确认，且回答或后台结果给出了实际结果、字段、状态、办理编号，或明确说明无法直接办理、需要用户补充/确认时才 show:true；只是讲解方法/流程/建议/方案/闲聊时 show:false。',
      '2) 禁止编造：fields/materials/receiptId/数字/状态必须来自回答或后台结果，缺失就省略；没有实际成功证据绝不能写 success/submitted；查不到/失败/需确认按实际状态写。',
      '3) 状态：只有明确出现“已成功/已完成/已提交/已报名/已预约/提交成功/报名成功/办理成功”才用 success 或 submitted；查到实际数据用 query_result；明确失败用 failed；回答表示无法直接办理、需要用户确认/补充资料/尚未执行时用 pending，并把缺少的材料或确认项写进 nextSteps 或 fields。',
      '4) 手机号、证件号、密码、验证码、token 等必须脱敏或省略，绝不能输出完整密码/验证码/密钥。',
      '5) fields 填最关键的 3-6 项（如姓名、课程/班次、状态、时间、金额、订单号）；materials 列出办理涉及的材料/凭证/结果明细；nextSteps 写下一步建议；source 写数据来源；note 写边界/人工确认提示。'
    ].join('\n');
    const startedAt = Date.now();
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({
          model, temperature: 0.1, max_tokens: 700,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: [`用户本轮：${q}`, toolUsed ? '本轮调用了后台工具/业务查询。' : '', k ? `后台结果：${k}` : '', `助手回答：${a}`].filter(Boolean).join('\n') }
          ]
        }),
        signal: signal || AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) {
        logger(JSON.stringify({ event: 'task_card_failed', code: 'http_' + response.status, ms: Date.now() - startedAt }));
        return null;
      }
      const payload = await response.json().catch(() => null);
      const content = payload?.choices?.[0]?.message?.content || '';
      let parsed = null;
      try { parsed = JSON.parse(typeof content === 'string' ? content : JSON.stringify(content)); } catch {}
      const card = normalizeCard(parsed, { question: q, answer: a, knowledge: k, toolUsed, now: () => Date.now() });
      if (card) {
        card.id = 'card_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        logger(JSON.stringify({ event: 'task_card_planned', type: card.type, status: card.status, fields: card.fields.length, ms: Date.now() - startedAt }));
      }
      return card;
    } catch (error) {
      logger(JSON.stringify({ event: 'task_card_failed', code: String(error?.code || error?.message || 'error').slice(0, 60), ms: Date.now() - startedAt }));
      return null;
    }
  };
}

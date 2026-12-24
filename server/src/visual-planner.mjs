import { VISUAL_TEMPLATES } from './visual-templates.mjs';

function clean(value, limit = 200) {
  return String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function normalize(value) {
  return String(value || '').toLowerCase().replace(/[\s，。；;：:、,.!?！？"'“”‘’（）()【】\[\]<>《》·—\-_/\\|]+/g, '');
}

function grounded(label, source) {
  const need = normalize(label);
  if (need.length < 2) return false;
  const hay = normalize(source);
  if (hay.includes(need)) return true;
  if (need.length >= 4) {
    for (let i = 0; i + 3 <= need.length; i++) if (hay.includes(need.slice(i, i + 3))) return true;
  }
  return false;
}

const BY_ID = {};
for (const t of VISUAL_TEMPLATES) BY_ID[t.id] = t;

const EXPLICIT_DRAW_RE = /(画图|绘图|画一[个张幅份套]|画个|画出来|画一下|画一画|重新画|重画|再画|全局图|流程图|架构图|思维导图|脑图|导图|逻辑图|结构图|精益屋|金银屋|金逸屋|战略屋|鱼骨图|关系图|路径图|路线图|甘特图|四象限|矩阵图|金字塔|漏斗图|泳道图|可视化|梳理成图|用图[形表]?|构建.{0,6}图|整[个张]?图|五力|价值链|价值流|APQC|华为流程|流程架构|系统架构|产品架构|数据架构|用户旅程|服务蓝图|商业模式画布|精益画布|价值主张|A3|PDCA|DMAIC|5S|7S|SWOT|PESTEL|安索夫|GE矩阵|九宫格|战略地图|北极星|AARRR|议题树|问题树|RACI)/;
const EXPLICIT_CLEAR_RE = /(关掉图|关闭图|隐藏图|收起图|别画了|不要画图了|清掉图|清空图|把图关掉)/;
const DETAIL_CUES_RE = /(复杂|完整|全局|详细|深度|丰满|全面|多一点|展开|细拆|多几个|彻底|丰富|具体|实体化|四级|多层|最复杂)/;
const GREETING_RE = /^(你好|您好|嗨|哈喽|哈喽哈喽|在吗|在不在|谢谢|好的|收到|可以|嗯+|明白|行|好|喂|听着呢|我听着呢|小伙子还在吗|ok|hi|hello)[。！？!?，,\s]*$/i;

export function isExplicitDrawRequest(text) {
  return EXPLICIT_DRAW_RE.test(String(text || ''));
}

export function isExplicitClearVisualRequest(text) {
  return EXPLICIT_CLEAR_RE.test(String(text || ''));
}

export function isPureSmallTalk(q, answer = '') {
  const cleanQ = String(q || '').trim();
  const cleanA = String(answer || '').trim();
  if (isExplicitDrawRequest(cleanQ)) return false;
  if (cleanQ && GREETING_RE.test(cleanQ) && cleanA.length < 24) return true;
  if (!cleanQ && cleanA.length < 20) return true;
  return false;
}

const SHORTLIST_RULES = [
  [/流程|步骤|落地|管道|协同|反馈|闭环|推进|IPD|研发|立项|需求|开发|测试|发布|阶段门|泳道/, ['flow', 'cycle', 'decision', 'architecture']],
  [/微服务|架构|分层|网关|平台|模块|系统|应用层|数据层|降噪|链路|技术|虚拟世界|空间|产品/, ['architecture', 'hierarchy', 'flow']],
  [/指标|营收|转化率|满意度|下降|提升|百分比|%|评分|仪表|漏斗|进度|产出|成本/, ['metrics', 'decision']],
  [/矩阵|象限|优先级|对比|方案|评估|选择|看板|取舍|优劣|资产配置|策略/, ['matrix', 'compare', 'decision']],
  [/价值链|增值|利润|活动/, ['value_chain']],
  [/鱼骨|为什么|原因|根因|延期|问题|投诉|痛点|卡点|坑/, ['problem', 'hierarchy']],
  [/战略屋|精益屋|金银屋|金逸屋|丰田|自働化|准时化|QCD|冰山|金字塔|漏斗|屋顶|支柱|地基|层级/, ['pyramid']],
  [/路线图|时间|排期|阶段|试点|甘特|里程碑|推进/, ['timeline', 'flow']],
  [/导图|脑图|拆解|分类|分支|组织|知识库|全局|体系|框架|市场洞察|打法/, ['mind_map', 'hierarchy', 'architecture']],
  [/概念|关系|谱系|平衡|输入.*输出|逻辑/, ['concept', 'architecture']],
  [/清单|检查|决策|关口|风控|闸门/, ['decision', 'flow']]
];

const DEFAULT_IDS = [
  'flow_h4', 'flow_snake6', 'flow_snake7', 'flow_swimlane6', 'flow_loop5', 'cycle_ring6', 'cycle_hub6',
  'tree_root4', 'tree_deep7', 'tree_deep9', 'arch_layers4', 'arch_platform7', 'arch_hub7', 'matrix_quad', 'matrix_grid3x3',
  'pyramid_house6', 'pyramid_pyramid4', 'value_porter5', 'mind_right5', 'mind_radial8', 'metrics_bars4', 'metrics_kpi4',
  'time_roadmap4', 'problem_fish6', 'compare_options3', 'decision_gate4', 'concept_map6'
];

export function shortlistTemplates(question, answer, knowledge = '', thread = '') {
  const src = [question, answer, knowledge, thread].filter(Boolean).join('\n');
  const wantDetailed = DETAIL_CUES_RE.test(src);
  const fams = [];
  for (const [re, list] of SHORTLIST_RULES) {
    if (re.test(src)) for (const f of list) if (!fams.includes(f)) fams.push(f);
  }
  const scored = VISUAL_TEMPLATES.map(t => {
    let score = fams.includes(t.family) ? 8 : 0;
    if (t.params && t.params.semantic) {
      const hits = (t.keywords || []).filter(k => src.includes(k)).length;
      if (hits) score += 24 + Math.min(16, hits * 4);
      if (t.id === 'swimlane_agent' && /Agent|智能体|数字员工|人机协同/.test(src)) score += 24;
      if (t.id === 'swimlane_role' && !/Agent|智能体|数字员工/.test(src) && /角色|跨部门|审批|工单|服务流程|泳道|流程/.test(src) && /客服|主管|客户|部门|负责|交接|系统|流程/.test(src)) score += 14;
      if (t.id === 'lean_house_tps' && /精益屋|丰田|TPS|精益生产|自働化|Jidoka|JIT|QCD/.test(src)) score += 50;
      if (t.id === 'strategy_house' && /战略屋|战略大厦/.test(src)) score += 46;
      if (t.id === 'bcg_growth_share' && /BCG|波士顿矩阵|增长份额|明星|现金牛|瘦狗/.test(src)) score += 48;
      if (t.id === 'porter_five_forces' && /波特五力|五力/.test(src)) score += 46;
      if (t.id === 'porter_value_chain_full' && /价值链/.test(src)) score += 34;
      if (t.id === 'value_stream_current' && /价值流/.test(src) && !/未来|目标/.test(src)) score += 42;
      if (t.id === 'value_stream_future' && /价值流/.test(src) && /未来|目标|改善后/.test(src)) score += 46;
      if (t.id === 'apqc_process_architecture' && /APQC|PCF|流程分类/.test(src)) score += 48;
      if (t.id === 'huawei_process_architecture' && /华为|流程架构|IPD|L1.*L4/.test(src)) score += 46;
      if (t.id === 'user_journey_map' && /用户旅程|旅程图|客户旅程/.test(src)) score += 48;
      if (t.id === 'system_architecture' && /系统架构|技术架构|微服务/.test(src)) score += 34;
      if (t.id === 'product_architecture' && /产品架构|产品分层/.test(src)) score += 42;
      if (t.id === 'ai_agent_architecture' && /Agent架构|智能体架构/.test(src)) score += 42;
    }
    if (src.includes(t.name.slice(0, 2))) score += 2;
    if (t.name.includes('路线图') && /路线图|阶段/.test(src)) score += 4;
    if (t.name.includes('战略屋') && /战略屋|精益屋|金银屋|金逸屋|丰田|屋顶|支柱|地基/.test(src)) score += 12;
    if (t.name.includes('冰山') && /冰山/.test(src)) score += 8;
    if (t.name.includes('价值链') && /价值链/.test(src)) score += 6;
    if (t.name.includes('鱼骨') && /鱼骨|延期|原因|根因/.test(src)) score += 5;
    if (t.name.includes('泳道') && /泳道|IPD|研发|协同|跨部门/.test(src)) score += 6;
    if (t.name.includes('KPI') && /指标|满意度|转化率|产出/.test(src)) score += 4;
    if (t.name.includes('四象限') && /四象限|优先级/.test(src)) score += 4;
    if (t.name.includes('闭环') && /闭环|循环/.test(src)) score += 4;
    if (/导图|脑图/.test(src) && t.family === 'mind_map') score += 6;
    if (/全局|完整|复杂|详细|丰满|深度|展开|细拆/.test(src) && t.count >= 5) score += (t.count >= 6 ? 6 : 3);
    if (!wantDetailed && t.count >= 4 && t.count <= 6) score += 1;
    return { t, score };
  }).sort((a, b) => b.score - a.score || b.t.count - a.t.count || a.t.id.localeCompare(b.t.id));
  const picked = scored.filter(x => x.score > 0).slice(0, 20).map(x => x.t);
  for (const id of DEFAULT_IDS) {
    if (picked.length >= 20) break;
    const t = BY_ID[id];
    if (t && !picked.find(p => p.id === id)) picked.push(t);
  }
  return picked.length ? picked.slice(0, 20) : VISUAL_TEMPLATES.slice(0, 20);
}

export function buildPrompt(candidates, { explicitDraw = false, hasCurrentVisual = false, wantDetailed = false } = {}) {
  const lines = candidates.map(t => {
    const countLabel = t.params && t.params.semantic ? '语义模板' : t.count;
    const hint = t.hint ? '|' + t.hint : '';
    return `${t.id}|${t.name}|${countLabel}${hint}`;
  }).join('\n');
  const modeRule = explicitDraw
    ? '【强制画图模式】用户已明确要求画图/重画/可视化：必须从下方候选预制模板中选一个最贴合的模板画出完整新图覆盖旧图，绝对禁止返回 {"template":"none"}！'
    : hasCurrentVisual
      ? '【持续演进模式】当前屏幕已有图谱，画图是固定默认动作：请结合最近对话与当前已有图谱，持续把整个聊天思考脉络更新/丰富到最贴合的预制模板中；不要返回 none 清空画面。'
      : '【默认画图模式】画图是本通话的固定默认动作（不是可选动作）：只要对话有任何实质主题、观点、方法、拆解或思考脉络，必须选一个最贴合的预制模板画出来；仅当整段对话完全是“你好/在吗/嗯/天气不错”等无主题寒暄时才返回 {"template":"none"}。';
  const detailRule = wantDetailed
    ? '用户明确要求复杂/全局/完整/丰满版：优先语义框架或 6-9 节点的丰富模板，把结构撑开写实。'
    : '优先选择 4-6 个节点的清晰模板或对应语义框架，信息量充足、层次分明。';
  return [
    `你是“全息可视化 Agent”，把实时语音对话与思考过程映射为 ${VISUAL_TEMPLATES.length} 套预制图形模板脚手架。`,
    modeRule,
    detailRule,
    '【咨询级内容规范】title 必须是结论式行动标题（一句话，≤26字，不是“流程图/现状分析”）；subtitle 写范围/口径（≤34字）；每个节点要 label（3-8字核心标题）+ detail（6-24字具体解释/动作/做法）；metric 可选（≤10字，出现数字必须来自用户问题/回答/知识结果，无数字依据则留空，绝不编造）；takeaway 写关键结论/卡点/建议（≤40字）；footnote 写来源/口径（≤32字）。',
    '【语义框架路由】优先选择候选里的语义模板（TPS 精益屋、战略屋、波特五力、价值链、VSM、APQC、华为流程架构、系统/产品架构、用户旅程、泳道、BCG 等）。命中语义模板时，固定结构标签由系统按骨架锁定，你只填 detail/metric/业务实例；不能把屋顶/支柱/地基/中心或 BCG 象限乱改。',
    '【流程图画法铁律】涉及角色/部门/系统/AI Agent 的流程：优先 swimlane_role 或 swimlane_agent。①左侧是角色泳道（roles 2-5 个，写责任主体不是动作；Agent/智能体/数字员工必须单独 type=agent 泳道），横向列是阶段 phases（2-4 个），按时间严格自左向右；②同一角色在不同阶段的活必须横向铺开，同一角色同一阶段最多一个活动，只有真正并行才共享同一阶段；③必须包含 kind:start（第一列）与 kind:end（最后一列），禁止孤立节点，所有活动都要有入边/出边；④正向连线必须左进右出（从源活动右边缘出发、进入目标活动左边缘），禁止穿过任何活动框或角色框；⑤驳回/返工必须连到更早步骤，会走全图上/下方通道，标签写“驳回/退回/返工/补材料”等；⑥决策节点必须有带“是/否/通过/驳回”等标签的分支；⑦节点 label 只写 3-8 字活动名，detail 写 6-24 字具体动作，禁止把说明塞进 label。',
    '【高管决策摘要】除图形外，同时输出给高管看的 executive：recommendation 必须是一句可拍板的行动建议（不是标题复述，≤42字）；metrics 最多3个 {label≤8字,value≤10字}，value 里的每个数字必须原样出现在用户问题/助手回答/后台知识中；risks 最多3条前提/风险或边界条件（≤22字）；actions 最多3条下一步动作（≤22字）。没有依据就留空数组，绝不编造数字、风险或动作。',
    '【语义模板输出方式】候选为“语义模板”时，按 hint 输出 blocks（如 roof/pillars/foundation/center、cells、layers、spokes、steps、sections、columns、stages/rows）或 roles/phases/items/edges；block 的 label 可省略（系统锁标准标签），你填 detail/metric/具体业务内容。普通模板 items 数量必须严格等于该模板数量。',
    '严禁输出坐标、不得画图；所有内容必须来自用户问题、助手回答或后台知识结果，不得编造数字、来源、人物或机构。',
    '候选模板（id|名称|数量或语义标记|结构提示）：',
    lines,
    '只输出严格 JSON：{"template":"模板id","title":"≤26字行动标题","kindLabel":"≤8字","subtitle":"≤34字","items":[{"id":"s1","role":"r1","stage":"p1","kind":"process","label":"3-8字","detail":"6-24字","metric":"可选","value":0,"display":"可选"}],"roles":[{"id":"r1","label":"角色","type":"human|agent|system"}],"phases":[{"id":"p1","label":"阶段"}],"edges":[{"from":"s1","to":"s2","label":"可选"}],"blocks":{},"takeaway":"≤40字","footnote":"≤32字","executive":{"recommendation":"≤42字行动建议","metrics":[{"label":"≤8字","value":"≤10字"}],"risks":["≤22字"],"actions":["≤22字"]},"note":"可选"}。'
  ].join('\n');
}

function resolveTemplate(templateId, itemCount, candidates = []) {
  if (templateId && BY_ID[templateId]) return BY_ID[templateId];
  const raw = String(templateId || '').toLowerCase();
  if (!raw || raw === 'none') return null;
  const prefix = raw.split('_')[0];
  const pool = [
    ...candidates.filter(t => t.id.startsWith(prefix + '_') || t.family === prefix),
    ...VISUAL_TEMPLATES.filter(t => t.id.startsWith(prefix + '_') || t.family === prefix)
  ];
  const uniq = [];
  for (const t of pool) if (!uniq.find(x => x.id === t.id)) uniq.push(t);
  const search = uniq.length ? uniq : (candidates.length ? candidates : VISUAL_TEMPLATES);
  if (itemCount >= 2) {
    const exact = search.find(t => t.count === itemCount);
    if (exact) return exact;
    const closest = [...search].sort((a, b) => Math.abs(a.count - itemCount) - Math.abs(b.count - itemCount))[0];
    if (closest) return closest;
  }
  return search[0] || null;
}

function rematchTemplateForCount(template, itemCount, candidates = []) {
  if (!template || (template.params && template.params.semantic)) return template;
  if (itemCount >= Math.min(template.count, Math.max(2, Math.ceil(template.count * 0.7)))) return template;
  if (itemCount < 2) return null;
  const familyPool = [
    ...candidates.filter(t => t.family === template.family),
    ...VISUAL_TEMPLATES.filter(t => t.family === template.family)
  ];
  const exact = familyPool.find(t => t.count === itemCount);
  if (exact) return exact;
  const smaller = familyPool.filter(t => t.count <= itemCount && t.count >= 2).sort((a, b) => b.count - a.count)[0];
  return smaller || null;
}

function metricOf(raw, source) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawMetric = clean(obj.metric ?? obj.evidence ?? obj.display ?? (obj.value != null ? String(obj.value) : ''), 16);
  if (!rawMetric) return '';
  const nums = rawMetric.match(/\d+(?:\.\d+)?/g) || [];
  if (nums.some(num => !normalize(source).includes(normalize(num)))) return '';
  return rawMetric;
}

function mergeBlock(def, raw, source, detailLimit = 38) {
  const item = raw && typeof raw === 'object' ? raw : {};
  const text = clean(
    item.detail ?? item.sub ?? item.text ?? item.content ?? item.note ?? item.desc ?? item.description ??
    (typeof raw === 'string' ? raw : ''), detailLimit);
  const metric = metricOf(item, source);
  const out = { id: def.id, label: def.label, detail: text || def.detail || '' };
  if (metric) out.metric = metric;
  return out;
}

function defList(defs) {
  return (Array.isArray(defs) ? defs : []).map((d, i) => typeof d === 'string' ? { id: 'k' + i, label: d } : (d || { id: 'k' + i, label: '' }));
}

function normalizeSwimlaneSemantic(t, parsed, source) {
  const pb = parsed.blocks && typeof parsed.blocks === 'object' ? parsed.blocks : {};
  const sk = t.skeleton || {};
  const variant = sk.variant || (t.params && t.params.layout) || 'role';
  let rolesRaw = Array.isArray(parsed.roles) ? parsed.roles : (Array.isArray(pb.roles) ? pb.roles : []);
  let roles = [];
  if (Array.isArray(sk.fixedRoles)) {
    roles = sk.fixedRoles.map((label, i) => ({ id: 'r' + (i + 1), label, type: (sk.fixedTypes && sk.fixedTypes[i]) || 'human' }));
  } else {
    for (const r of rolesRaw) {
      const obj = r && typeof r === 'object' ? r : { label: r };
      const label = clean(obj.label || obj.name, 12);
      if (!label) continue;
      const type = /^(agent|ai|bot|system)$/i.test(String(obj.type || '')) ? String(obj.type).toLowerCase() : (variant === 'agent' && /agent|智能体|数字员工|AI/i.test(label) ? 'agent' : (/系统|平台/i.test(label) ? 'system' : 'human'));
      roles.push({ id: clean(obj.id, 24) || ('r' + (roles.length + 1)), label, type: type === 'agent' ? 'agent' : type });
      if (roles.length >= 5) break;
    }
  }
  const itemsRaw = Array.isArray(parsed.items) ? parsed.items : (Array.isArray(pb.items) ? pb.items : []);
  if (roles.length < 2) {
    const labels = [...new Set(itemsRaw.map(it => clean(it && typeof it === 'object' ? (it.roleLabel || it.role) : '', 12)).filter(Boolean))];
    if (labels.length >= 2) roles = labels.slice(0, 5).map((label, i) => ({ id: 'r' + (i + 1), label, type: /agent|智能体|数字员工/i.test(label) ? 'agent' : 'human' }));
    else roles = [{ id: 'r1', label: '发起人', type: 'human' }, { id: 'r2', label: '处理人', type: 'human' }];
  }
  if (variant === 'agent' && !roles.some(r => r.type === 'agent')) {
    if (roles.length >= 5) roles[roles.length - 1] = { id: 'agent', label: 'Agent', type: 'agent' };
    else roles.push({ id: 'agent', label: 'Agent', type: 'agent' });
  }
  const findRole = (key) => {
    const rawKey = clean(key, 24);
    if (!rawKey) return null;
    return roles.find(r => r.id === rawKey || r.label === rawKey) || roles.find(r => rawKey.includes(r.label) || r.label.includes(rawKey)) || null;
  };
  let phasesRaw = Array.isArray(parsed.phases) ? parsed.phases : (Array.isArray(pb.phases) ? pb.phases : []);
  let phases = [];
  for (const p of phasesRaw) {
    const label = clean(p && typeof p === 'object' ? (p.label || p.name) : p, 12);
    if (!label) continue;
    phases.push({ id: clean(p && p.id, 24) || ('p' + (phases.length + 1)), label });
    if (phases.length >= 4) break;
  }
  if (!phases.length) {
    const stageLabels = [...new Set(itemsRaw.map(it => clean(it && typeof it === 'object' ? (it.stageLabel || it.stage) : '', 12)).filter(Boolean))];
    if (stageLabels.length >= 2) phases = stageLabels.slice(0, 4).map((label, i) => ({ id: 'p' + (i + 1), label }));
    else phases = [{ id: 'p1', label: '阶段一' }, { id: 'p2', label: '阶段二' }, { id: 'p3', label: '阶段三' }];
  }
  const findPhase = (key) => {
    const rawKey = clean(key, 24);
    if (!rawKey) return null;
    return phases.find(p => p.id === rawKey || p.label === rawKey) || phases.find(p => rawKey.includes(p.label) || p.label.includes(rawKey)) || null;
  };
  const items = [];
  itemsRaw.slice(0, 8).forEach((raw, i) => {
    const obj = raw && typeof raw === 'object' ? raw : { label: raw };
    const label = clean(obj.label || obj.title || obj.name, 12);
    if (!label) return;
    const role = findRole(obj.role || obj.roleLabel || obj.owner) || roles[Math.min(roles.length - 1, Math.floor(i * roles.length / Math.max(1, itemsRaw.length)))];
    const stage = findPhase(obj.stage || obj.stageLabel || obj.phase) || phases[Math.min(phases.length - 1, Math.floor(i * phases.length / Math.max(1, itemsRaw.length)))];
    const kind = ['start', 'end', 'decision', 'control', 'process'].includes(String(obj.kind || '').toLowerCase()) ? String(obj.kind).toLowerCase() : 'process';
    const detail = clean(obj.detail || obj.sub || obj.desc || obj.note || '', 28);
    const metric = metricOf(obj, source);
    items.push({
      id: clean(obj.id, 16) || ('s' + (i + 1)),
      role: role.id, stage: stage.id, label, detail, kind,
      ...(metric ? { metric } : {}),
      branch: clean(obj.branch || obj.branchLabel, 8)
    });
  });
  if (items.length < 2) return null;
  const edgesRaw = Array.isArray(pb.edges) ? pb.edges : (Array.isArray(parsed.edges) ? parsed.edges : []);
  const idMap = new Map();
  items.forEach((it, i) => { idMap.set(it.id, it.id); idMap.set('s' + (i + 1), it.id); idMap.set(String(i), it.id); });
  const edges = [];
  for (const e of edgesRaw) {
    if (!e || typeof e !== 'object') continue;
    const from = idMap.get(clean(e.from ?? e.source, 24)) || (Number.isInteger(e.from) ? items[e.from]?.id : null);
    const to = idMap.get(clean(e.to ?? e.target, 24)) || (Number.isInteger(e.to) ? items[e.to]?.id : null);
    if (!from || !to || from === to) continue;
    edges.push({ from, to, label: clean(e.label || e.condition || '', 10), kind: clean(e.kind || '', 12) });
    if (edges.length >= 14) break;
  }
  if (!edges.length) for (let i = 0; i < items.length - 1; i++) edges.push({ from: items[i].id, to: items[i + 1].id, label: '' });
  return { roles, phases, items, edges, variant };
}

function normalizeSemanticScene(t, parsed, source) {
  const layout = t.params?.layout || 'grid';
  const pb = parsed.blocks && typeof parsed.blocks === 'object' && !Array.isArray(parsed.blocks) ? parsed.blocks : {};
  const sk = t.skeleton || {};
  const itemsRaw = Array.isArray(parsed.items) ? parsed.items : [];
  const pick = (...keys) => { for (const k of keys) if (pb[k] != null) return pb[k]; return undefined; };
  let blocks = {};
  let roles = [], phases = [], items = [], edges = [];

  if (layout === 'swimlane') {
    const s = normalizeSwimlaneSemantic(t, parsed, source);
    if (!s) return null;
    return { layout, blocks: {}, roles: s.roles, phases: s.phases, items: s.items, edges: s.edges };
  }
  if (layout === 'house') {
    blocks.roof = mergeBlock(sk.roof || { id: 'roof', label: '屋顶' }, pick('roof') || parsed.roof, source, 42);
    const rawP = Array.isArray(pick('pillars')) ? pick('pillars') : (Array.isArray(parsed.pillars) ? parsed.pillars : []);
    blocks.pillars = (sk.pillars || []).map((p, i) => {
      const r = rawP.find(x => x && x.id === p.id) || rawP[i];
      return mergeBlock(p, r, source, 38);
    });
    const rawF = Array.isArray(pick('foundation')) ? pick('foundation') : (Array.isArray(parsed.foundation) ? parsed.foundation : []);
    blocks.foundation = (sk.foundation || []).map((f, i) => {
      const r = rawF.find(x => x && x.id === f.id) || rawF[i];
      return mergeBlock(f, r, source, 32);
    });
    blocks.center = mergeBlock(sk.center || { id: 'center', label: '中心' }, pick('center') || parsed.center, source, 34);
    const rawA = Array.isArray(pick('annotations')) ? pick('annotations') : (Array.isArray(parsed.annotations) ? parsed.annotations : []);
    const anns = rawA.map(a => clean(typeof a === 'string' ? a : (a && a.label), 20)).filter(Boolean).slice(0, 2);
    blocks.annotations = anns.length ? anns : (sk.annotations || []).slice(0, 2);
    return { layout, blocks };
  }
  if (layout === 'forces') {
    for (const key of ['center', 'top', 'bottom', 'left', 'right']) {
      const def = sk[key] || { id: key, label: key };
      blocks[key] = mergeBlock(def, pick(key) || parsed[key], source, 40);
    }
    return { layout, blocks };
  }
  if (layout === 'valuechain') {
    const mergeList = (defs, raws, limit) => defList(defs).map((d, i) => {
      const r = Array.isArray(raws) ? (raws.find(x => x && x.id === d.id) || raws[i]) : null;
      return mergeBlock(d, r, source, limit);
    });
    blocks.support = mergeList(sk.support, pick('support') || parsed.support, 34);
    blocks.primary = mergeList(sk.primary, pick('primary') || parsed.primary, 34);
    blocks.margin = mergeBlock({ id: 'margin', label: sk.margin || '利润' }, pick('margin') || parsed.margin, source, 34);
    return { layout, blocks };
  }
  if (['matrix2', 'matrix3', 'grid', 'canvas'].includes(layout)) {
    const defs = sk.cells || [];
    const raws = Array.isArray(pick('cells')) ? pick('cells') : (Array.isArray(parsed.cells) ? parsed.cells : itemsRaw);
    blocks.cells = defs.map((d, i) => {
      const r = raws.find(x => x && x.id === d.id) || raws[i];
      return mergeBlock(d, r, source, 42);
    });
    blocks.xLabel = clean(pick('xLabel') ?? parsed.xLabel, 28) || sk.xLabel || '';
    blocks.yLabel = clean(pick('yLabel') ?? parsed.yLabel, 28) || sk.yLabel || '';
    blocks.cols = sk.cols || (blocks.cells.length === 9 ? 3 : 2);
    return { layout, blocks };
  }
  if (layout === 'vpc') {
    const mergeSide = (defs, raws) => defList(defs).map((d, i) => {
      const r = Array.isArray(raws) ? (raws.find(x => x && x.id === d.id) || raws[i]) : null;
      return mergeBlock(d, r, source, 36);
    });
    blocks.left = mergeSide(sk.left, pick('left') || parsed.left);
    blocks.right = mergeSide(sk.right, pick('right') || parsed.right);
    return { layout, blocks };
  }
  if (layout === 'network') {
    blocks.center = mergeBlock(sk.center || { id: 'center', label: '中心' }, pick('center') || parsed.center, source, 36);
    const rawS = Array.isArray(pick('spokes')) ? pick('spokes') : (Array.isArray(parsed.spokes) ? parsed.spokes : itemsRaw);
    blocks.spokes = defList(sk.spokes).map((d, i) => {
      const r = rawS.find(x => x && x.id === d.id) || rawS[i];
      return mergeBlock(d, r, source, 34);
    });
    return { layout, blocks };
  }
  if (['cycle', 'funnel', 'pipeline'].includes(layout)) {
    const defKey = layout === 'funnel' ? 'stages' : 'steps';
    const defs = defList(sk[defKey] || sk.steps || []);
    const raws = pick('steps') || pick('stages') || parsed.steps || parsed.stages || itemsRaw;
    blocks[defKey] = defs.map((d, i) => {
      const r = Array.isArray(raws) ? (raws.find(x => x && x.id === d.id) || raws[i]) : null;
      return mergeBlock(d, r, source, 36);
    });
    if (layout === 'cycle') blocks.center = clean(pick('center') ?? parsed.center, 16) || sk.center || '持续改善';
    return { layout, blocks };
  }
  if (layout === 'a3') {
    const secs = sk.sections || [];
    const raw = pick('sections') && !Array.isArray(pb.sections) ? pb.sections : (Array.isArray(pick('sections')) ? pick('sections') : (Array.isArray(parsed.sections) ? parsed.sections : []));
    blocks.sections = secs.map((d, i) => {
      const r = raw && !Array.isArray(raw) ? (raw[d.id] ?? raw[d.label] ?? raw[i]) : raw[i];
      const detail = clean(r && typeof r === 'object' ? (r.detail || r.text || r.content) : (typeof r === 'string' ? r : ''), 90);
      const metric = metricOf(r, source);
      return { id: d.id, label: d.label, detail: detail || '', ...(metric ? { metric } : {}) };
    });
    return { layout, blocks };
  }
  if (layout === 'sipoc') {
    const defs = sk.columns || [];
    const raw = pick('columns') || parsed.columns;
    blocks.columns = defs.map((d, i) => {
      let list = null;
      if (raw && !Array.isArray(raw) && typeof raw === 'object') list = raw[d.id] || raw[d.label] || raw[d.label.slice(0, 1)] || raw[d.label.split(' ')[0]];
      else if (Array.isArray(raw)) list = raw.find(x => x && (x.id === d.id || x.label === d.label))?.items || raw[i]?.items || raw[i];
      if (!Array.isArray(list)) list = Array.isArray(itemsRaw) && i === 2 ? itemsRaw : [];
      const entries = list.slice(0, 4).map(x => {
        if (typeof x === 'string') return { label: clean(x, 12), detail: '', metric: '' };
        const obj = x && typeof x === 'object' ? x : {};
        return { label: clean(obj.label || obj.name || '', 12), detail: clean(obj.detail || obj.sub || '', 24), metric: metricOf(obj, source) };
      }).filter(x => x.label);
      return { id: d.id, label: d.label, items: entries };
    });
    return { layout, blocks };
  }
  if (layout === 'raci') {
    const rRaw = Array.isArray(pick('roles')) ? pick('roles') : (Array.isArray(parsed.roles) ? parsed.roles : []);
    roles = rRaw.slice(0, 4).map((r, i) => {
      const obj = r && typeof r === 'object' ? r : { label: r };
      return { id: clean(obj.id, 20) || ('r' + (i + 1)), label: clean(obj.label || obj.name, 12), type: 'human' };
    }).filter(r => r.label);
    const aRaw = Array.isArray(pick('activities')) ? pick('activities') : (Array.isArray(parsed.activities) ? parsed.activities : itemsRaw);
    const activities = aRaw.slice(0, 7).map((a, i) => {
      const obj = a && typeof a === 'object' ? a : { label: a };
      const marks = Array.isArray(obj.marks) ? obj.marks : (Array.isArray(obj.raci) ? obj.raci : []);
      return { id: 'a' + (i + 1), label: clean(obj.label || obj.name, 14), marks: marks.slice(0, 4).map(m => clean(m, 2).toUpperCase()) };
    }).filter(a => a.label);
    if (roles.length < 2 || activities.length < 1) return null;
    return { layout, blocks: { marks: ['R', 'A', 'C', 'I'] }, roles, phases: [], items: activities, edges: [] };
  }
  if (layout === 'journey') {
    const stagesRaw = Array.isArray(pick('stages')) ? pick('stages') : (Array.isArray(parsed.stages) ? parsed.stages : []);
    const stages = stagesRaw.map(s => clean(s && typeof s === 'object' ? (s.label || s.name) : s, 10)).filter(Boolean).slice(0, 5);
    if (stages.length < 2) return null;
    const rowsObj = pick('rows') && typeof pick('rows') === 'object' && !Array.isArray(pick('rows')) ? pick('rows') : (pick('cells') || {});
    const rows = defList(sk.rows).map(r => {
      const raw = rowsObj[r.id] || rowsObj[r.label] || [];
      const cells = stages.map((_, i) => {
        const v = Array.isArray(raw) ? raw[i] : Array.isArray(raw?.[i]) ? raw[i].join('·') : '';
        if (typeof v === 'string') return clean(v, 18);
        if (v && typeof v === 'object') return clean(v.detail || v.text || v.label || '', 18);
        return '';
      });
      return { id: r.id, label: r.label, cells };
    });
    if (!rows.some(r => r.cells.some(c => c))) return null;
    return { layout, blocks: { stages, rows } };
  }
  if (layout === 'layered' || layout === 'process_map') {
    const defs = sk.rows || sk.levels || [];
    const raws = Array.isArray(pick('layers')) ? pick('layers') : (Array.isArray(parsed.layers) ? parsed.layers : []);
    const layers = defs.map((d, i) => {
      const r = raws.find(x => x && x.id === d.id) || raws[i] || {};
      const list = Array.isArray(r.items) ? r.items : (Array.isArray(r.nodes) ? r.nodes : (r.blocks || []));
      const nodes = (Array.isArray(list) ? list : []).slice(0, 5).map((x, j) => {
        const obj = x && typeof x === 'object' ? x : { label: x };
        const metric = metricOf(obj, source);
        return { id: 'l' + i + 'n' + j, label: clean(obj.label || obj.name || '', 12), detail: clean(obj.detail || obj.sub || obj.desc || '', 26), ...(metric ? { metric } : {}) };
      }).filter(x => x.label);
      return { id: d.id, label: d.label, items: nodes };
    });
    const any = layers.some(l => l.items.length);
    if (!any) return null;
    return { layout, blocks: { layers, orientation: sk.orientation || (layout === 'process_map' ? 'columns' : 'rows'), e2e: clean(sk.e2e || '', 20) } };
  }
  if (layout === 'tree') {
    const rootRaw = pick('root') || parsed.root || itemsRaw[0] || {};
    const rootObj = rootRaw && typeof rootRaw === 'object' ? rootRaw : { label: rootRaw };
    const root = { id: 'root', label: clean(rootObj.label || rootObj.name || sk.root || '核心议题', 14), detail: clean(rootObj.detail || rootObj.sub || '', 34) };
    const branchesRaw = Array.isArray(pick('branches')) ? pick('branches') : (Array.isArray(parsed.branches) ? parsed.branches : itemsRaw.slice(1));
    const branches = branchesRaw.slice(0, 4).map((b, i) => {
      const obj = b && typeof b === 'object' ? b : { label: b };
      const childrenRaw = Array.isArray(obj.children) ? obj.children : (Array.isArray(obj.items) ? obj.items : []);
      return {
        id: 'b' + (i + 1), label: clean(obj.label || obj.name, 14), detail: clean(obj.detail || obj.sub || '', 32),
        children: childrenRaw.slice(0, 3).map((c) => {
          const co = c && typeof c === 'object' ? c : { label: c };
          const metric = metricOf(co, source);
          return { label: clean(co.label || co.name, 14), detail: clean(co.detail || co.sub || '', 26), ...(metric ? { metric } : {}) };
        }).filter(c => c.label)
      };
    }).filter(b => b.label);
    if (!root.label || branches.length < 2) return null;
    return { layout, blocks: { root, branches, roleLabels: sk.roleLabels || [] } };
  }
  if (layout === 'vsm') {
    const raws = Array.isArray(pick('steps')) ? pick('steps') : itemsRaw;
    const steps = raws.slice(0, 5).map((s, i) => {
      const obj = s && typeof s === 'object' ? s : { label: s };
      const metric = metricOf(obj, source);
      return { id: 'v' + (i + 1), label: clean(obj.label || obj.name, 10), detail: clean(obj.detail || obj.sub || obj.metric || obj.data || '', 26), ...(metric ? { metric } : {}) };
    }).filter(s => s.label);
    if (steps.length < 2) return null;
    return { layout, blocks: { steps, summary: clean(pick('summary') || parsed.summary || '', 40) } };
  }
  if (layout === 'roadmap') {
    const raws = Array.isArray(pick('phases')) ? pick('phases') : (Array.isArray(parsed.phases) ? parsed.phases : itemsRaw);
    const list = raws.slice(0, 4).map((s, i) => {
      const obj = s && typeof s === 'object' ? s : { label: s };
      const metric = metricOf(obj, source);
      return { id: 'm' + (i + 1), label: clean(obj.label || obj.name, 12), detail: clean(obj.detail || obj.sub || '', 30), ...(metric ? { metric } : {}) };
    }).filter(s => s.label);
    if (list.length < 2) return null;
    return { layout, blocks: { phases: list } };
  }
  return { layout, blocks: { cells: [] } };
}

function semanticDetailLimit(t) {
  if (!t || !t.params || !t.params.semantic) return 30;
  return 40;
}

function normalizeExecutive(parsed, { title, takeaway, footnote, items, blocks, source }) {
  if (!parsed || typeof parsed !== 'object') return null;
  const ex = parsed.executive && typeof parsed.executive === 'object' && !Array.isArray(parsed.executive) ? parsed.executive : {};
  const firstText = (...vals) => {
    for (const v of vals) {
      const cleaned = clean(v, 80);
      if (cleaned) return cleaned;
    }
    return '';
  };
  const recommendation = clean(firstText(ex.recommendation, parsed.recommendation, parsed.decision, takeaway, title), 60);
  if (!recommendation) return null;
  const sourceNorm = normalize(source || '');
  const metrics = [];
  const seenMetric = new Set();
  const pushMetric = (label, value) => {
    const l = clean(label, 12);
    const v = clean(value, 12);
    if (!l || !v || metrics.length >= 3) return;
    const nums = v.match(/\d+(?:\.\d+)?/g) || [];
    if (!nums.length || nums.some(num => !sourceNorm.includes(normalize(num)))) return;
    const key = l + '|' + v;
    if (seenMetric.has(key)) return;
    seenMetric.add(key);
    metrics.push({ label: l, value: v });
  };
  const rawMetrics = Array.isArray(ex.metrics) ? ex.metrics : (Array.isArray(parsed.metrics) ? parsed.metrics : []);
  for (const m of rawMetrics) {
    if (metrics.length >= 3) break;
    if (typeof m === 'string') {
      const parts = m.split(/[:：\s]+/);
      if (parts.length >= 2) pushMetric(parts[0], parts.slice(1).join(' '));
    } else if (m && typeof m === 'object') {
      pushMetric(m.label || m.name || m.metric || '', m.value || m.display || m.metric || '');
    }
  }
  if (!metrics.length) {
    const flat = [];
    const walk = (value) => {
      if (Array.isArray(value)) { value.forEach(walk); return; }
      if (!value || typeof value !== 'object') return;
      if (value.metric) flat.push({ label: value.label || value.title || '', value: value.metric });
      for (const child of Object.values(value)) walk(child);
    };
    walk(items);
    walk(blocks);
    for (const entry of flat) { pushMetric(entry.label, entry.value); if (metrics.length >= 3) break; }
  }
  const collectList = (...vals) => {
    let arr = [];
    for (const v of vals) if (Array.isArray(v)) { arr = v; break; }
    return arr.map(x => clean(typeof x === 'string' ? x : (x && (x.text || x.label || x.title || x.action)), 28)).filter(Boolean).slice(0, 3);
  };
  const risks = collectList(ex.risks, ex.assumptions, parsed.risks, parsed.assumptions);
  const actions = collectList(ex.actions, ex.nextSteps, parsed.actions, parsed.nextSteps);
  return {
    recommendation,
    metrics,
    risks,
    actions,
    source: footnote || clean(ex.source, 34) || '',
    boundary: '仅基于本轮对话与已授权资料，关键决策请人工确认'
  };
}

export function normalizeTemplateScene(parsed, source, candidates = []) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.template === 'none') return null;
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  let t = resolveTemplate(parsed.template, rawItems.length, candidates);
  if (!t) return null;
  const title = clean(parsed.title, 30);
  const subtitle = clean(parsed.subtitle || parsed.subTitle || parsed.kicker, 36);
  const takeaway = clean(parsed.takeaway || parsed.note || parsed.insight, 42);
  const footnote = clean(parsed.footnote || parsed.sourceNote || parsed.source, 34);
  const kindLabel = clean(parsed.kindLabel, 14) || t.name;

  if (t.params && t.params.semantic) {
    const sem = normalizeSemanticScene(t, parsed, source);
    if (!sem) return null;
    const executive = normalizeExecutive(parsed, {
      title: title || clean(t.name, 30), takeaway, footnote,
      items: sem.items || [], blocks: sem.blocks || {}, source
    });
    const slots = {
      title: title || clean(t.name, 30), subtitle, takeaway, footnote, kindLabel,
      layout: sem.layout, blocks: sem.blocks || {}, roles: sem.roles || [], phases: sem.phases || [],
      items: sem.items || [], edges: sem.edges || [], note: takeaway,
      ...(executive ? { executive } : {})
    };
    return {
      kind: 'semantic', kindLabel, title: slots.title, subtitle, takeaway, footnote, source: 'model', template: t.id, rich: true,
      ...(executive ? { executive } : {}),
      slots, complexity: 'rich', isSmallTalk: false,
      nodes: [], cells: [], bars: [], layers: [], treeNodes: [], house: null, valueChain: null, mindMap: null, cycle: null
    };
  }

  const items = [];
  const detailLimit = (t.count >= 5 && ['flow', 'architecture'].includes(t.family)) ? 18 : 30;
  for (const raw of rawItems) {
    if (items.length >= Math.max(t.count, 9)) break;
    const obj = raw && typeof raw === 'object' ? raw : {};
    const label = clean(typeof raw === 'string' ? raw : (obj.label || obj.title || obj.name), 16);
    if (!label || label.length < 2) continue;
    const detail = clean(typeof raw === 'string' ? '' : (obj.detail || obj.sub || obj.note || obj.desc || obj.description), detailLimit);
    const display = clean(obj.display || (obj.value != null ? String(obj.value) : ''), 18);
    const metric = metricOf(obj, source);
    let value = null;
    if (obj.value != null && Number.isFinite(Number(obj.value))) value = Math.max(0, Math.min(100, Math.round(Number(obj.value))));
    if (t.family === 'metrics' || (t.family === 'decision' && t.params && t.params.layout === 'scorecard')) {
      const nums = String(display || (value != null ? value : '')).match(/\d+(?:\.\d+)?/g) || [];
      if (nums.some(num => !normalize(source).includes(normalize(num)))) continue;
    }
    items.push({
      label,
      ...(detail ? { detail, sub: detail } : {}),
      ...(metric ? { metric } : {}),
      ...(value != null ? { value } : {}),
      ...(display ? { display } : {}),
      derived: !grounded(label, source)
    });
  }
  t = rematchTemplateForCount(t, items.length, candidates);
  if (!t) return null;
  const bounded = items.slice(0, t.count);
  const need = Math.ceil(t.count * 0.7);
  if (bounded.length < Math.min(t.count, Math.max(2, need))) return null;
  const executive = normalizeExecutive(parsed, {
    title: title || clean(t.name, 30), takeaway, footnote, items: bounded, blocks: {}, source
  });
  return {
    kind: t.family,
    kindLabel,
    title: title || clean(t.name, 30),
    subtitle,
    takeaway,
    footnote,
    rich: true,
    source: 'model',
    template: t.id,
    ...(executive ? { executive } : {}),
    slots: { title: title || clean(t.name, 30), subtitle, takeaway, footnote, kindLabel, note: takeaway, items: bounded, ...(executive ? { executive } : {}) },
    complexity: t.count >= 6 ? 'rich' : 'standard',
    isSmallTalk: false,
    nodes: [], cells: [], bars: [], layers: [], treeNodes: [],
    house: null, valueChain: null, mindMap: null, cycle: null
  };
}

function extractClauses(text) {
  const raw = String(text || '').split(/[。！？!?；;\n]+/).map(s => clean(s, 60)).filter(s => s.length >= 4);
  const out = [];
  for (const sentence of raw) {
    const subs = sentence.split(/[，,、：:]+/).map(s => clean(s, 30)).filter(s => s.length >= 2);
    if (subs.length >= 2) {
      out.push({ label: subs[0].slice(0, 10), sub: subs.slice(1).join('·').slice(0, 24) });
    } else if (sentence.length >= 4) {
      out.push({ label: sentence.slice(0, 10), sub: sentence.length > 10 ? sentence.slice(10, 28) : '' });
    }
  }
  const uniq = [];
  const seen = new Set();
  for (const item of out) {
    if (!item.label || item.label.length < 2 || seen.has(item.label)) continue;
    seen.add(item.label);
    uniq.push(item);
  }
  return uniq;
}

function fallbackSemanticParsed(t, q, answer, knowledge, clauses) {
  const layout = t.params?.layout || '';
  const sk = t.skeleton || {};
  const base = { template: t.id, title: clean(q || t.name, 26), kindLabel: t.name, takeaway: '', footnote: '' };
  const detailClauses = clauses.slice(0, 5).map(c => ({ label: c.label, detail: c.sub || '', metric: '' }));
  if (layout === 'swimlane') {
    const sk2 = sk || {};
    const wantAgent = t.id === 'swimlane_agent' || /Agent|智能体|数字员工|人机协同/.test(String(q) + String(answer));
    const roles = Array.isArray(sk2.fixedRoles) ? sk2.fixedRoles.map((label, i) => ({ id: 'r' + (i + 1), label, type: (sk2.fixedTypes && sk2.fixedTypes[i]) || 'human' })) : [{ id: 'r1', label: '发起人', type: 'human' }, { id: 'r2', label: '处理人', type: 'human' }, ...(wantAgent ? [{ id: 'agent', label: 'Agent', type: 'agent' }] : [])];
    const phases = [{ id: 'p1', label: '准备' }, { id: 'p2', label: '执行' }, { id: 'p3', label: '复核' }, { id: 'p4', label: '完成' }];
    const body = clauses.slice(0, 6).map((c, i) => ({ id: 's' + (i + 2), role: roles[i % roles.length].id, stage: phases[Math.min(phases.length - 1, 1 + Math.floor(i * (phases.length - 1) / Math.max(1, Math.min(6, clauses.length))))].id, label: c.label.slice(0, 8), detail: (c.sub || '').slice(0, 24), kind: 'process' }));
    const startItem = { id: 's1', role: roles[0].id, stage: phases[0].id, label: '开始', detail: '触发流程', kind: 'start' };
    const endItem = { id: 's' + (body.length + 2), role: roles[body.length ? (body.length % roles.length) : 0].id, stage: phases[phases.length - 1].id, label: '结束', detail: '完成归档', kind: 'end' };
    const items = [startItem, ...body, endItem];
    const edges = items.slice(0, -1).map((it, i) => ({ from: it.id, to: items[i + 1].id, label: '' }));
    return { ...base, roles, phases, items, edges };
  }
  if (layout === 'layered' || layout === 'process_map') {
    const defs = sk.rows || sk.levels || [];
    const layers = defs.map((d, i) => ({ id: d.id, items: i === 0 ? detailClauses.slice(0, 3) : (i === 1 ? detailClauses.slice(3, 5) : []) }));
    return { ...base, blocks: { layers } };
  }
  if (layout === 'tree') {
    return { ...base, blocks: { root: { label: clean(q || sk.root || '核心议题', 14), detail: '' }, branches: detailClauses.slice(0, 4).map(c => ({ label: c.label.slice(0, 12), detail: c.detail || '', children: [] })) } };
  }
  if (layout === 'journey') {
    const stages = detailClauses.slice(0, 4).map(c => c.label.slice(0, 8));
    const rows = { action: stages.map((_, i) => detailClauses[i]?.detail || detailClauses[i]?.label || ''), pain: stages.map((_, i) => detailClauses[i]?.detail || ''), opportunity: [] };
    return { ...base, blocks: { stages, rows } };
  }
  if (layout === 'vsm') return { ...base, blocks: { steps: detailClauses.slice(0, 5) } };
  if (layout === 'roadmap') return { ...base, blocks: { phases: detailClauses.slice(0, 4) } };
  if (layout === 'raci') return { ...base, roles: ['负责人', '执行人', '协作人'].map((label, i) => ({ id: 'r' + (i + 1), label })), blocks: { activities: detailClauses.slice(0, 5).map((c, i) => ({ label: c.label.slice(0, 10), marks: i === 0 ? ['A', 'R'] : ['R'] })) } };
  if (layout === 'sipoc') return { ...base, blocks: { columns: { s: detailClauses.slice(0, 2).map(c => ({ label: c.label.slice(0, 10), detail: c.detail })), i: [], p: detailClauses.slice(0, 4), o: [], c: [] } } };
  if (['matrix2', 'matrix3', 'grid', 'canvas'].includes(layout)) return { ...base, blocks: { cells: detailClauses.slice(0, 9).map(c => ({ detail: c.detail || c.label })) } };
  if (layout === 'a3') return { ...base, blocks: { sections: { bg: detailClauses[0]?.detail || '', current: detailClauses[1]?.detail || '', target: detailClauses[2]?.detail || '', root: detailClauses[3]?.detail || '', counter: detailClauses[4]?.detail || '' } } };
  if (['cycle', 'funnel', 'pipeline'].includes(layout)) return { ...base, blocks: { steps: detailClauses, stages: detailClauses } };
  if (layout === 'vpc') return { ...base, blocks: { left: detailClauses.slice(0, 3), right: detailClauses.slice(3, 5) } };
  if (layout === 'network') return { ...base, blocks: { spokes: detailClauses } };
  return { ...base, blocks: { roof: { detail: detailClauses[0]?.detail || '' }, center: { detail: detailClauses[1]?.detail || '' }, pillars: detailClauses.slice(0, 2), foundation: detailClauses.slice(2, 6), margin: { detail: detailClauses[0]?.detail || '' }, support: detailClauses.slice(0, 3), primary: detailClauses.slice(0, 4), cells: detailClauses } };
}

function fallbackScene(question, answer, knowledge, thread, source) {
  const body = clean(answer || knowledge || question || thread, 900);
  if (body.length < 4) return null;
  const candidates = shortlistTemplates(question, answer, knowledge, thread);
  let clauses = extractClauses(answer || knowledge);
  if (clauses.length < 2) clauses = extractClauses([question, answer, knowledge, thread].filter(Boolean).join('。'));
  if (clauses.length < 2) {
    const qClean = clean(question, 16);
    if (qClean.length >= 2) {
      clauses = [
        { label: qClean.slice(0, 8), sub: '核心目标与范围' },
        { label: '关键拆解', sub: clean(answer || knowledge || '正在梳理核心结构', 20) },
        { label: '落地要点', sub: '结合场景持续细化' }
      ];
    } else {
      return null;
    }
  }
  if (clauses.length < 3) {
    clauses = clauses.concat([
      { label: '落地要点', sub: clean(answer || knowledge || '结合场景持续细化', 20) }
    ]).slice(0, 3);
  }
  const semCandidate = candidates.find(t => t.params && t.params.semantic);
  if (semCandidate) {
    try {
      const semScene = normalizeTemplateScene(fallbackSemanticParsed(semCandidate, question, answer, knowledge, clauses), source, candidates);
      if (semScene) return semScene;
    } catch {}
  }
  const wantDetailed = DETAIL_CUES_RE.test(source);
  const maxItems = wantDetailed ? 6 : 5;
  const pickedClauses = clauses.slice(0, maxItems);
  const family = candidates[0]?.family || 'flow';
  const nonMetricPool = VISUAL_TEMPLATES.filter(t => t.family === family && t.family !== 'metrics' && t.count >= 2 && t.count <= 6);
  const fallbackPool = nonMetricPool.length ? nonMetricPool : VISUAL_TEMPLATES.filter(t => t.family === 'flow' && t.count >= 2 && t.count <= 6);
  const chosen = fallbackPool.find(t => t.count === pickedClauses.length)
    || fallbackPool.find(t => t.count >= pickedClauses.length)
    || fallbackPool[0]
    || candidates[0];
  if (!chosen) return null;
  const items = pickedClauses.slice(0, chosen.count).map(c => ({
    label: c.label,
    ...(c.sub ? { sub: c.sub } : {}),
    derived: false
  }));
  if (items.length < 2) return null;
  return normalizeTemplateScene({
    template: chosen.id,
    title: clean(question || pickedClauses[0].label, 18),
    kindLabel: chosen.name,
    items
  }, source, candidates);
}

function makeTimeout(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : timeout;
}

export function createVisualPlanner({ config = {}, logger = () => {}, fetchImpl = fetch } = {}) {
  const chat = config.chat || {};
  const timeoutMs = Number(config.visual?.timeoutMs || 11000);
  const model = config.visual?.model || 'qwen-flash';
  return async function planVisual({
    question = '', answer = '', knowledge = '', thread = '', currentVisual = null,
    turnId = '', phase = 'final', explicitDraw = false, signal = null
  } = {}) {
    const text = clean(answer, 3500);
    const knowledgeText = clean(knowledge, 3500);
    const threadText = clean(thread, 1500);
    const q = clean(question, 600);
    if (!chat.apiKey || !chat.endpoint || config.visual?.enabled === false) return null;
    if (isExplicitClearVisualRequest(q)) return { kind: 'none', explicit: true, clear: true, source: 'model' };
    const isDraw = explicitDraw || isExplicitDrawRequest(q);
    const hasCurrent = !!(currentVisual && currentVisual.template && currentVisual.kind && currentVisual.kind !== 'none');
    if (!isDraw && !hasCurrent && isPureSmallTalk(q, text || knowledgeText)) return null;
    if (!isDraw && !q && text.length < 16 && knowledgeText.length < 16) return null;
    const source = [q, text, knowledgeText, threadText].filter(Boolean).join('\n');
    const wantDetailed = DETAIL_CUES_RE.test(source);
    const candidates = shortlistTemplates(q, text, knowledgeText, threadText);
    const prompt = buildPrompt(candidates, { explicitDraw: isDraw, hasCurrentVisual: hasCurrent, wantDetailed });
    const currentSummary = hasCurrent
      ? `\n当前屏幕已有图谱：${currentVisual.template}（${currentVisual.title || currentVisual.kindLabel || ''}：${(currentVisual.items || []).map(x => x.label).join(' / ')}）`
      : '';
    const startedAt = Date.now();
    try {
      const response = await fetchImpl(chat.endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + chat.apiKey, 'Content-Type': 'application/json' },
        signal: makeTimeout(signal, timeoutMs),
        body: JSON.stringify({
          model,
          temperature: 0.15,
          max_tokens: 1320,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: prompt },
            {
              role: 'user',
              content: [
                '阶段：' + phase + (isDraw ? '（用户明确要求画图，覆盖旧图）' : (hasCurrent ? '（持续演进当前对话思考图谱）' : '（默认绘制对话思考图谱）')),
                q ? '用户本轮说话：' + q : '',
                knowledgeText ? '后台知识/结构结果：' + knowledgeText : '',
                text ? '助手回答内容：' + text : '',
                threadText ? '最近对话脉络：\n' + threadText : '',
                currentSummary
              ].filter(Boolean).join('\n')
            }
          ]
        })
      });
      if (!response.ok) {
        logger(JSON.stringify({ event: 'visual_plan_failed', turn: String(turnId || '').slice(0, 12), code: 'http_' + response.status }));
        return isDraw ? fallbackScene(q, text, knowledgeText, threadText, source) : null;
      }
      const payload = await response.json();
      const content = payload?.choices?.[0]?.message?.content || '';
      let parsed = null;
      try { parsed = JSON.parse(typeof content === 'string' ? content : JSON.stringify(content)); } catch {}
      const substantive = isDraw || text.length >= 28 || knowledgeText.length >= 22;
      if (parsed && parsed.template === 'none') {
        if (!isDraw && !hasCurrent && !substantive) {
          return { kind: 'none', explicit: true, clear: false, source: 'model' };
        }
        if (hasCurrent && !isDraw && text.length < 24 && knowledgeText.length < 20) {
          return null; // Keep existing diagram on short continuation turns
        }
      }
      let scene = null;
      if (parsed && parsed.template && parsed.template !== 'none') {
        scene = normalizeTemplateScene(parsed, source, candidates);
      }
      if (!scene && (isDraw || (!isPureSmallTalk(q, text || knowledgeText) && (text.length >= 20 || knowledgeText.length >= 16 || q.length >= 8)))) {
        scene = fallbackScene(q, text, knowledgeText, threadText, source);
      }
      if (scene) {
        logger(JSON.stringify({
          event: 'visual_planned', turn: String(turnId || '').slice(0, 12),
          template: scene.template, kind: scene.kind, items: scene.slots?.items?.length || 0,
          candidates: candidates.length, explicitDraw: isDraw, ms: Date.now() - startedAt
        }));
      } else {
        logger(JSON.stringify({ event: 'visual_plan_empty', turn: String(turnId || '').slice(0, 12), candidates: candidates.length, ms: Date.now() - startedAt }));
      }
      return scene;
    } catch (error) {
      logger(JSON.stringify({ event: 'visual_plan_failed', turn: String(turnId || '').slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60), ms: Date.now() - startedAt }));
      if (isDraw && !signal?.aborted) return fallbackScene(q, text, knowledgeText, threadText, source);
      return null;
    }
  };
}

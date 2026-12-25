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
const EXPLICIT_CLEAR_RE = /(关掉图|关闭图|隐藏图|收起图|别画了|不要画图了|清掉图|清空图|把图关掉|清空.{0,4}(画布|右边|画板)|把右边.{0,4}(清空|变白)|画布清空|换个全新主题)/;
const DETAIL_CUES_RE = /(复杂|完整|全局|详细|深度|丰满|全面|多一点|展开|细拆|多几个|彻底|丰富|具体|实体化|四级|多层|最复杂)/;
const GREETING_RE = /^(你好|您好|嗨|哈喽|哈喽哈喽|在吗|在不在|谢谢|好的|收到|可以|嗯+|明白|行|好|喂|听着呢|我听着呢|小伙子还在吗|ok|hi|hello)[。！？!?，,\s]*$/i;

const BACK_VISUAL_RE = /(回到全局|返回全局|看全貌|看全图|回到上一级|返回上一级|返回上一层|回到整体|看整体|退回去|返回上级|回到总图|恢复全局|回到上一张)/;
const TOPIC_SWITCH_RE = /(换.{0,2}个?.{0,4}话题|换个轻松话题|聊点别的|聊点轻松|聊另一个|说点别的|说另一个|下一个问题|另一件事|重新开始|不聊这个|先不聊这个|换个问题|换主题|聊别的)/;
const VISUAL_CONTINUATION_RE = /(消化|我想想|先这样|继续|接着|然后|下一步|还有|另外|补充|更新|展开|细化|细拆|拆一下|拆开|拆解|深挖|下一层|往下|具体怎么|怎么做|如何做|为什么|风险|注意|这个|那个|该|这一步|这步|环节|部分|模块|刚才|上面|前面|它|其中|举例|例子|对比|区别|重画|重新画|再画|图里|图上|这图|这个图|当前图|保留当前|保持当前|连线|连接线|箭头|重新理|重排|文字太密|精简)/;
const DRILL_CUE_RE = /(拆解|拆一下|拆开|拆成|展开|细化|细拆|深挖|下一层|往下拆|子流程|具体怎么|怎么做|如何做|细节|分几步|展开讲|展开说说|再细一点)/;
const EXPLICIT_TEMPLATE_CHANGE_RE = /(换成|换个图|换一张|换模板|换个模板|换个框架|不要这个图|用.{0,8}(图|模板)|改画|重新画|重画|清空重画)/;
const REFINE_LAYOUT_RE = /(重新理|重新整理|重新排|整理.{0,4}图|重排|梳理.{0,4}图|画清楚|清楚点|线.{0,4}乱|连线.{0,4}乱|图.{0,4}乱|文字.{0,4}(太密|精简|少)|字.{0,4}(精简|太密|优化)|保留当前|保持当前图)/;
const NON_DRAW_CHAT_RE = /(讲个笑话|聊点轻松|换个轻松话题|换个全新主题|周末.{0,12}(电影|剧|书)|推荐.{0,6}(电影|歌|书|剧)|天气|吃什么|旅游.{0,6}推荐|星座|八卦|心情不好)/;
const CASUAL_ACK_RE = /(消化一下|先消化|先这样|回头再说|我想想|我去想想|嗯嗯.*(行|好)|行.*消化|好的.*明白|收到.*谢谢|先不聊了|缓一下)/;
const VAGUE_RE = /(那个事儿?|那个事|这件事|这个事).{0,10}(咋整|怎么办|怎么弄|咋办|怎么搞)|^(嗯+|哦+|啊+)[，,\s]*(咋整|怎么办|怎么弄|咋办)/;
const UPDATE_CUE_RE = /(更新|补充|加上|加个|增加|新增|改成|换成|展开|细化|细拆|重新|整理|精简|调整|补上|补.{0,3}(名|姓)|改名|名字|姓名|叫|挪|删掉|去掉|合并|对比|下钻|展开讲|具体说说|画|拆|画像|成熟度|合作|往.{0,2}挪|换个图|换图|清空)/;

export function isVisualBackRequest(text) {
  return BACK_VISUAL_RE.test(String(text || ''));
}

function visualLabels(currentVisual) {
  const out = [];
  const push = (label, kind, extra = {}) => {
    const value = String(label || '').trim();
    if (value.length >= 2) out.push({ label: value, kind, ...extra });
  };
  for (const item of currentVisual?.items || []) push(item?.label, 'item', { role: item?.role, stage: item?.stage });
  for (const role of currentVisual?.roles || []) push(typeof role === 'string' ? role : role?.label, 'role');
  for (const phase of currentVisual?.phases || []) push(typeof phase === 'string' ? phase : phase?.label, 'phase');
  return out;
}

export function detectVisualFocus(question, answer, currentVisual) {
  if (!currentVisual) return null;
  // Focus only on concrete activity nodes (items), not lane/phase names: mentioning a generic phase word is not a drill-down.
  const items = (currentVisual.items || [])
    .map(item => ({ label: String(item?.label || '').trim(), kind: 'item', role: item?.role, stage: item?.stage }))
    .filter(item => item.label.length >= 2)
    .sort((a, b) => b.label.length - a.label.length);
  for (const source of [String(question || ''), String(answer || '')]) {
    for (const item of items) if (source.includes(item.label)) return item;
  }
  return null;
}

export function isVisualTopicSwitch(text, currentVisual) {
  if (!currentVisual) return false;
  const q = String(text || '').trim();
  if (!q) return false;
  if (TOPIC_SWITCH_RE.test(q)) return true;
  if (VISUAL_CONTINUATION_RE.test(q)) return false;
  const normQ = normalize(q);
  if (normQ.length < 4) return false;
  const labels = visualLabels(currentVisual).map(x => normalize(x.label)).filter(x => x.length >= 2);
  const title = normalize(currentVisual.title || '');
  const root = normalize(currentVisual.rootTitle || '');
  const currentText = [title, root, normalize(currentVisual.kindLabel || ''), ...labels].join('|');
  if (!currentText) return false;
  for (const part of [title, root, ...labels]) {
    if (!part) continue;
    if (normQ.includes(part) || part.includes(normQ)) return false;
  }
  const chunks = [];
  for (let i = 0; i < normQ.length - 1; i++) chunks.push(normQ.slice(i, i + 2));
  const stop = /[的了是啊我你他她它们这那个呢吗吧和与及在要先需要应该可以怎么如何什么为就也还都]/;
  const meaningful = chunks.filter(c => !stop.test(c[0]) && !stop.test(c[1]));
  if (!meaningful.length) return false;
  return !meaningful.some(chunk => currentText.includes(chunk));
}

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

export function shortlistTemplates(question, answer, knowledge = '', thread = '', options = {}) {
  const src = [question, answer, knowledge, thread].filter(Boolean).join('\n');
  const currentTemplate = String(options.currentTemplate || '');
  const intent = options.intent || classifyVisualIntent(question, answer, knowledge);
  const explicitFrameworkSource = [question, knowledge].filter(Boolean).join('\n');
  const allowedByIntent = t => {
    if (t.id === 'bsc_strategy_map' && t.id !== currentTemplate && !/(平衡计分卡|BSC|战略地图)/i.test(explicitFrameworkSource)) return false;
    if (t.id === 'user_journey_map' && t.id !== currentTemplate && !/(用户旅程|客户旅程|体验旅程|体验地图|用户地图|服务旅程|旅程图|触点)/.test(explicitFrameworkSource)) return false;
    return t.id === currentTemplate || intent.allows(t);
  };
  const wantDetailed = DETAIL_CUES_RE.test(src);
  const fams = [];
  for (const [re, list] of SHORTLIST_RULES) {
    if (re.test(src)) for (const f of list) if (!fams.includes(f)) fams.push(f);
  }
  const scored = VISUAL_TEMPLATES.filter(t => !/^flow_swimlane/.test(t.id) && allowedByIntent(t)).map(t => {
    let score = (intent.preferred || []).includes(t.id) ? 62 : (fams.includes(t.family) ? 8 : 0);
    if (t.params?.semantic && t.params?.category && intent.id === t.params.category) score += 18;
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
      if (t.id === 'huawei_process_architecture') score += /华为|IPD|L1.*L4|四级流程架构/.test(src) ? 46 : -40;
      if (intent.id === 'process' && t.id === 'swimlane_role' && /泳道|跨部门|角色|部门|岗位|交接|审批|客服|主管|流程/.test(src)) score += 18;
      if (intent.id === 'persona' && t.id === 'persona_maturity_map') score += 56;
      if (t.id === 'user_journey_map' && /用户旅程|旅程图|客户旅程/.test(src)) score += 48;
      if (t.id === 'system_architecture' && /系统架构|技术架构|微服务/.test(src)) score += 34;
      if (t.id === 'product_architecture' && /产品架构|产品分层/.test(src)) score += 42;
      if (t.id === 'ai_agent_architecture' && /Agent架构|智能体架构/.test(src)) score += 42;
    }
    if (intent.id === 'matrix' && /利[弊弊]|正反|优劣|对比|选哪个|还是|自研|采购/.test(src)) {
      if (t.family === 'compare') score += 64;
      if (['compare_proscons', 'compare_options2', 'compare_options3', 'compare_cols2', 'compare_cols3'].includes(t.id)) score += 24;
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
  if (currentTemplate && BY_ID[currentTemplate] && !picked.find(t => t.id === currentTemplate)) picked.unshift(BY_ID[currentTemplate]);
  if (intent.id === 'process' && /泳道|跨部门|角色|部门|岗位|交接|审批|客服|主管/.test(src)) {
    const prefer = /Agent|智能体|数字员工|人机协同/.test(src) ? 'swimlane_agent' : 'swimlane_role';
    if (BY_ID[prefer] && !picked.find(t => t.id === prefer)) picked.unshift(BY_ID[prefer]);
  }
  if (intent.id === 'persona') {
    if (BY_ID.persona_maturity_map && !picked.find(t => t.id === 'persona_maturity_map')) picked.unshift(BY_ID.persona_maturity_map);
  }
  for (const id of DEFAULT_IDS) {
    if (picked.length >= 20) break;
    const t = BY_ID[id];
    if (t && allowedByIntent(t) && !picked.find(p => p.id === id)) picked.push(t);
  }
  if (!picked.length) {
    for (const id of intent.preferred || []) {
      const t = BY_ID[id];
      if (t && !picked.find(p => p.id === id)) picked.push(t);
    }
    for (const t of VISUAL_TEMPLATES) {
      if (picked.length >= 20) break;
      if (allowedByIntent(t) && !picked.find(p => p.id === t.id)) picked.push(t);
    }
  }
  return picked.length ? picked.slice(0, 20) : VISUAL_TEMPLATES.slice(0, 20);
}

const INTENT_DEFS = [
{
    id: 'persona', label: '人员画像', preferred: ['persona_maturity_map'],
    re: /画像|人员情况|人员背景|人物|团队成员|团队情况|成员背景|人才盘点|干系人|关键人物|关键推手|阻力人物|AI成熟度|AI认知|认知分布|人员成熟度|哪些人|谁比较|谁更|一号位|标杆客户|核心骨干|对接的有|不知道.{0,6}姓名|还没.{0,4}姓名|名片|匿名占位|补.{0,4}(名字|姓名)|名子补|角色.{0,4}(姓名|画像|背景|成熟度|分布)|对接.{0,6}(老板|领导|经理|负责人)|(我的|这些|哪些|各位)?(学员|学生).{0,8}(情况|画像|背景|名单|进展|成熟度|是谁|有哪些|谁)|学员有哪些|成员.{0,4}(画像|情况|名单)/,
    allows: t => t.id === 'persona_maturity_map'
  },
{
    id: 'matrix', label: '矩阵/对比/评估', preferred: ['bcg_growth_share', 'swot_matrix', 'matrix_quad', 'compare_options3'],
    re: /矩阵|对比|比较.{0,4}(方案|优劣|差异|选型)|选型|方案评估|优先级|四象限|SWOT|BCG|波士顿|九宫格|安索夫|PESTEL|4P|3C|VRIO|TOWS|决策门|决策模型|阶段门|筛选把关|利弊|正反|自研.{0,6}采购|采购.{0,6}自研/i,
    allows: t => ['matrix', 'compare', 'decision'].includes(t.family) || ['matrix2', 'matrix3', 'grid', 'vpc', 'canvas', 'forces'].includes(t.params?.layout) || ['bcg_growth_share', 'ge_mckinsey_9box', 'ansoff_matrix', 'swot_matrix', 'tows_matrix', 'pestel', 'mckinsey_7s', 'blue_ocean_errc', 'vrio', 'three_c', 'four_p', 'business_model_canvas', 'lean_canvas', 'value_proposition_canvas', 'porter_five_forces'].includes(t.id),
    forbidFlow: true
  },
{
    id: 'roadmap', label: '路线图/里程碑', preferred: ['product_roadmap', 'time_roadmap4'],
    re: /路线图|里程碑|排期|甘特|时间表|实施计划|行动计划|推进计划|未来.{0,4}(一年|半年|季度)|分.{0,3}阶段|阶段推进|规划.{0,4}(未来|一年|阶段)/,
    allows: t => ['timeline', 'roadmap'].includes(t.family) || t.id === 'product_roadmap'
  },
{
    id: 'strategy', label: '战略/顶层设计/推广', preferred: ['strategy_house', 'bsc_strategy_map', 'cycle_flywheel6', 'product_roadmap'],
    re: /顶层设计|战略|怎么推广|如何推广|推广|变革|转型|商业模式|精益画布|价值主张画布|蓝海|ERRC|波特五力|五力|麦肯锡|7S|增长蓝图|组织变革|落地路径|打法|(?:战略|业务|顶层)蓝图|规模化|推动AI|如何推进|如何推动|经营|滚雪球|飞轮|长效机制|长效运营|保障体系|治理|安全红线|人才梯队|激励机制|老板.{0,10}(怎么|如何)|管理层.{0,8}(怎么|如何)|规划.{0,6}(AI|数字化|转型)|增长.{0,4}飞轮/,
    allows: t => (t.params?.semantic && t.params?.category === 'strategy') || ['cycle', 'timeline', 'roadmap', 'pyramid'].includes(t.family) || ['product_roadmap'].includes(t.id),
    forbidFlow: true
  },
{
    id: 'process', label: '流程/角色协作', preferred: ['swimlane_role', 'swimlane_agent', 'service_blueprint', 'flow_h4'],
    re: /流程|步骤|SOP|审批|工单|交接|泳道|跨部门|角色协同|操作步骤|办理流程|处理流程|投诉处理|订单交付|入职流程|发货流程|谁负责|怎么处理|服务蓝图|服务流程|RACI|职责矩阵|CI\/CD|流水线|发布流水线|环节|流转|串联|合同盖章|用印|报销审批/i,
    allows: t => ['flow', 'cycle', 'decision'].includes(t.family) || ['swimlane_role', 'swimlane_agent', 'service_blueprint', 'sipoc', 'raci_matrix', 'apqc_process_architecture', 'huawei_process_architecture', 'process_mining_flow'].includes(t.id)
  },
{
    id: 'concept', label: '技术概念/细节解析', preferred: ['concept_map6', 'ai_agent_architecture', 'mind_right5', 'arch_layers4'],
    re: /(Agent\s*Harness|Agent\s*Runtime|Harness|智能体运行时|上下文工程|Context\s*Engineering|Agent\s*Loop|Agent\s*框架|智能体框架|工具调用|MCP|RAG|检索增强|LLM|大模型|提示词工程|Prompt\s*Engineering|微调|推理机制|本体论|本体建模|知识本体|ontology|语义网络|知识表示|概念体系|实体关系)/i,
    allows: t => ['concept', 'mind_map', 'tree', 'hierarchy', 'architecture'].includes(t.family) || ['layered', 'tree'].includes(t.params?.layout) || ['concept_map6', 'mind_right5', 'arch_layers4', 'tree_root4', 'ai_agent_architecture', 'rag_pipeline', 'system_architecture', 'product_architecture', 'data_architecture', 'enterprise_architecture_4a'].includes(t.id),
    forbidFlow: true
  },
{
    id: 'journey', label: '用户旅程', preferred: ['user_journey_map'],
    re: /用户旅程|客户旅程|旅程|体验地图|用户地图|触点|服务旅程|体验旅程/,
    allows: t => t.id === 'user_journey_map' || t.params?.layout === 'journey'
  },
{
    id: 'value', label: '价值链/价值流', preferred: ['porter_value_chain_full', 'value_stream_current', 'value_stream_future'],
    re: /价值链|价值流|价值流程|VSM/i,
    allows: t => ['value_chain', 'vsm'].includes(t.family) || ['porter_value_chain_full', 'value_stream_current', 'value_stream_future'].includes(t.id)
  },
{
    id: 'metrics', label: '指标/增长/漏斗', preferred: ['north_star_metrics', 'aarrr_funnel', 'metrics_kpi4'],
    re: /指标|KPI|漏斗|北极星|AARRR|ARR|NRR|周活|留存率|转化率|营收|成本结构|投入产出|ROI|柱状图|折线图|仪表盘/i,
    allows: t => ['metrics', 'funnel'].includes(t.family) || ['north_star_metrics', 'aarrr_funnel'].includes(t.id),
    forbidFlow: true
  },
{
    id: 'architecture', label: '系统/产品/架构', preferred: ['system_architecture', 'product_architecture', 'data_architecture', 'ai_agent_architecture', 'enterprise_architecture_4a'],
    re: /架构|分层|模块|微服务|系统组成|技术体系|平台组成|技术栈|产品体系|数据体系|Agent.*(设计|组成|模块)|4A|产品能力地图|能力地图|能力域|集成层/i,
    allows: t => ['architecture'].includes(t.family) || (t.params?.layout === 'layered') || ['enterprise_architecture_4a', 'system_architecture', 'product_architecture', 'data_architecture', 'ai_agent_architecture', 'rag_pipeline', 'product_capability_map', 'apqc_process_architecture', 'huawei_process_architecture'].includes(t.id),
    forbidFlow: true
  },
{
    id: 'tree', label: '拆解/分类/问题树', preferred: ['issue_tree_mece', 'problem_fish6', 'mind_right5'],
    re: /拆解|问题树|议题树|MECE|原因分析|根因|鱼骨|思维导图|脑图|分类体系|知识图谱|往下拆|再往深拆|三级细项/i,
    allows: t => ['tree', 'problem', 'mind_map', 'hierarchy'].includes(t.family) || ['tree', 'hierarchy'].includes(t.params?.layout) || t.id === 'issue_tree_mece'
  },
{
    id: 'lean', label: '精益/改进框架', preferred: ['lean_house_tps', 'pdca_cycle', 'dmaic_cycle', 'a3_problem_solving'],
    re: /精益|PDCA|DMAIC|A3|5S|八大浪费|TPS|丰田|自働化|JIT|Kaizen|价值流改善/i,
    allows: t => (t.params?.semantic && t.params?.category === 'lean') || ['lean', 'cycle', 'pyramid'].includes(t.family) || ['value_stream_current', 'value_stream_future', 'lean_house_tps', 'pdca_cycle', 'dmaic_cycle', 'a3_problem_solving', 'five_s_workplace', 'eight_wastes'].includes(t.id)
  }
];
const DEFAULT_INTENT = {
  id: 'general', label: '通用概念/结构', preferred: ['concept_map6', 'mind_right5', 'arch_layers4', 'tree_root4'],
  allows: t => !(t.params?.semantic && !['architecture'].includes(t.params?.category)),
  forbidFlow: false
};

export function classifyVisualIntent(question = '', answer = '', knowledge = '') {
  // Intent comes from what the USER asked; answer keywords must not override an explicit user intent.
  const q = String(question || '').trim();
  if (q) {
    const get = id => INTENT_DEFS.find(d => d.id === id);
    const pick = (id) => {
      const def = get(id);
      const preferred = def.preferred || [];
      return { id: def.id, label: def.label, preferred, forbidFlow: !!def.forbidFlow || !['process'].includes(def.id), allows: def.allows };
    };
    // Explicit high-specificity cues beat generic mentions.
    if (INTENT_DEFS[0].re.test(q)) return pick('persona');
    if (/(服务蓝图|RACI|职责矩阵|CI\/CD|发布流水线|流水线|审批流|跨部门审批|采购单|合同盖章|报销审批|报销流程|投诉处理流程|订单交付流程)/i.test(q)) return pick('process');
    if (/(用户旅程|客户旅程|体验旅程|旅程图|完整旅程)/.test(q)) return pick('journey');
    if (/(价值链|价值流|VSM)/i.test(q)) return pick('value');
    if (/(精益屋|丰田|TPS|PDCA|DMAIC|A3|5S|八大浪费|自働化|JIT)/i.test(q)) return pick('lean');
    if (/(4A|企业架构|系统架构|产品架构|数据架构|技术架构|Agent\s*架构|智能体架构|RAG[^。！？!?]{0,12}架构|平台[^。！？!?]{0,8}架构|架构(怎么|如何)?(分层|设计|拆)|怎么分层|系统组成|产品能力地图|能力地图|能力域|集成层)/i.test(q)) return pick('architecture');
    const techConcept = /(Agent\s*Harness|Agent\s*Runtime|Harness|智能体运行时|上下文工程|Context\s*Engineering|Agent\s*Loop|Agent\s*框架|智能体框架|工具调用|\bMCP\b|\bRAG\b|检索增强|\bLLM\b|大模型|提示词工程|Prompt\s*Engineering|微调|推理机制|本体论|本体建模|知识本体|ontology|语义网络|知识表示|概念体系|实体关系)/i.test(q);
    const explicitOtherFramework = /(矩阵|SWOT|BCG|波士顿|PESTEL|TOWS|安索夫|九宫格|四象限|优先级|对比|选型|路线图|里程碑|排期|甘特|画像|人员|旅程|价值链|价值流|VSM|精益|TPS|PDCA|DMAIC|A3|5S|蓝图|商业模式|画布|五力|蓝海|ERRC|组织变革|转型|推广|流程|步骤|SOP|审批|工单|泳道|跨部门|RACI|服务蓝图|CI\/CD|流水线)/i.test(q);
    if (techConcept && !explicitOtherFramework) return pick('concept');
    if (/(MECE|议题树|拆解树|问题树|鱼骨图|因果树)/.test(q)) return pick('tree');
    if (/(路线图|里程碑|排期|甘特|未来.{0,4}(一年|半年|季度)|分.{0,3}阶段|阶段推进)/.test(q)) return pick('roadmap');
    if (/(商业模式画布|精益画布|价值主张画布|蓝海|ERRC|波特五力|五力|麦肯锡|7S|治理|安全红线|人才梯队|保障体系|滚雪球|飞轮)/i.test(q)) return pick('strategy');
    if (/(KPI|ARR|NRR|漏斗|北极星|AARRR|周活率|留存率|柱状图|折线图|指标对比|核心指标|经营指标)/i.test(q)) return pick('metrics');
    if (/(矩阵|BCG|波士顿|SWOT|TOWS|PESTEL|安索夫|九宫格|4P|3C|VRIO|优先级|横向对比|利弊|正反对比|自研.{0,6}采购|决策门|四门决策|阶段门)/i.test(q)) return pick('matrix');
    for (const def of INTENT_DEFS) {
      if (!def.re.test(q)) continue;
      const preferred = def.preferred || [];
      return {
        id: def.id, label: def.label,
        preferred,
        forbidFlow: !!def.forbidFlow || !['process'].includes(def.id),
        allows: def.allows
      };
    }
  }
  return { ...DEFAULT_INTENT, preferred: [...DEFAULT_INTENT.preferred] };
}

export function intentAllowsTemplate(intent, templateId) {
  const t = BY_ID[templateId];
  if (!t || !intent) return false;
  return !!intent.allows(t);
}

export function buildPrompt(candidates, { explicitDraw = false, hasCurrentVisual = false, wantDetailed = false, drilldown = false, focusLabel = '', topicSwitch = false, refineLayout = false, currentVisual = null, intent = null } = {}) {
  const lines = candidates.map(t => {
    const countLabel = t.params && t.params.semantic ? '语义模板' : t.count;
    const hint = t.hint ? '|' + t.hint : '';
    return `${t.id}|${t.name}|${countLabel}${hint}`;
  }).join('\n');
  const cur = currentVisual || {};
  const currentSummary = hasCurrentVisual
    ? `\n【当前画布】主题=${clean(cur.rootTitle || cur.title || '', 40)}；层级=${Array.isArray(cur.path) && cur.path.length ? cur.path.join(' > ') : (cur.title || '')}；模板=${cur.template || ''}；阶段=${(cur.phases || []).map(p => typeof p === 'string' ? p : p.label).filter(Boolean).join('、') || '无'}；角色=${(cur.roles || []).map(r => typeof r === 'string' ? r : r.label).filter(Boolean).join('、') || '无'}；节点=${(cur.items || []).map(i => i && i.label).filter(Boolean).slice(0, 10).join(' / ') || '无'}`
    : '';
  const modeRule = drilldown
    ? `【聚焦拆解模式】用户正在拆解当前画布中的环节「${focusLabel || clean(cur.title || '', 20)}」。必须 action:"drilldown"，focus:"${focusLabel || clean(cur.title || '', 20)}"；template 必须沿用当前模板 ${cur.template || ''}；只展开这个环节的子步骤/细节（3-6 个节点、含开始/结束），泳道图沿用当前角色，不发明新角色；禁止重画全局、禁止换成别的模板/框架。`
    : explicitDraw
      ? '【明确画图模式】用户明确要求画图：必须输出图，action 用 "new_topic"（换话题/重新画）或 "update"（同一话题补充）；只画用户这轮指定的主题/部分，禁止擅自换成别的主题或框架。'
      : topicSwitch
        ? '【新话题模式】用户已切换到新话题：action:"new_topic"，只画新话题的最大概念/一级骨架（3-4 个高层要点，或 2-3 个主阶段）；不要展开细节，等后续追问某个环节再拆。'
        : hasCurrentVisual
          ? (refineLayout
            ? '【整理当前画布】用户要求把当前图重新理顺/精简：action:"update"，保持当前图型与模板（不要切换成流程图或其他模板），按当前画布已有节点/角色/阶段重新清晰排版并精简冗长文字，不引入新业务内容，禁止把用户对画布/连线的吐槽原话写进节点/标题/结论。'
            : '【遵守当前画布】右侧是左侧回答的呈现，必须服从用户本轮意图：只有当用户明确要求展开/细化/补充结构，或本轮回答确实新增了与当前主题直接相关的关键结构时，才输出 action:"update" 或 "drilldown"；如果只是解释、追问、确认、闲聊、评论图表或补充一句背景，必须返回 {"action":"keep","template":"none"} 保留原图，禁止每轮自动重画/换模板。')
          : '【首次出图】画布为空：只画本轮主题的最大概念/一级骨架（3-4 个核心节点或 2-3 个主阶段），细节从简；内容不足就返回 {"action":"keep","template":"none"}，不要编造结构。';
  const detailRule = wantDetailed
    ? '用户明确要求复杂/完整/丰满：展开到 6-9 个核心节点或 3-4 个阶段，每个节点尽量带 detail（10-30字）说明关键动作/事实；只有原文出现数字才写 metric；给出结论式 takeaway 与来源/口径 footnote，仍只能使用回答/知识里明确出现的内容。'
    : '优先 4-6 个核心节点或 2-4 个主阶段，每个节点尽量带 detail（10-26字）说明关键动作/事实；只有原文出现数字才写 metric；给出结论式 takeaway 与来源/口径 footnote；内容确实不足才精简到 2-3 个，不要只给光秃秃的标题。';
  const intentRule = intent
    ? `【意图判型】本轮意图=${intent.label}。必须先按意图选图形类别，优先：${intent.preferred.join('、') || '对应类别模板'}；${intent.forbidFlow ? '禁止画流程图/泳道图（flow_*、flow_swimlane*、swimlane_*）' : '只有明确流程/步骤/SOP/审批/交接才用流程或泳道，不要什么都画流程图'}。${['concept', 'general'].includes(intent.id) ? '本轮是技术概念/细节讨论或一般性话题：用概念图谱/导图/分层结构呈现，禁止画泳道图/流程图，禁止套用平衡计分卡、战略屋、BCG、SWOT、PESTEL、波特五力等专业管理咨询框架，除非用户明确点名。' : ''}`
    : '';
  return [
    `你是“全息可视化 Agent”，把实时语音对话映射为 ${VISUAL_TEMPLATES.length} 套预制图形模板脚手架。`,
    '【总原则：指哪打哪】右侧画布唯一职责是把左侧正在说的内容呈现出来：用户说哪个主题/环节就画哪个，不自由联想、不抢跑、不堆砌未说到的内容；用户没有要求改图时优先保留当前画布。',
    intentRule,
    modeRule,
    detailRule,
    currentSummary.trim(),
    '【咨询级内容规范】title 是结论式行动标题（≤26字）；subtitle 写范围/口径（≤34字）；节点 label（3-8字）+ detail（10-28字，说明关键动作/事实/机制，只能来自回答或知识）；metric 可选（数字必须原样来自原文，绝不编造）；takeaway 写关键结论或卡点（≤40字）；footnote 写来源/口径（≤32字）。让每张图有信息量、经典耐看：不能只放几个空标题；在原文有依据时补足角色、阶段、步骤说明、分支/回路、指标、结论与来源。',
    '【反编造/反占位】只输出回答、知识或用户话语中明确说到的业务步骤、角色、模块、数字和结论；禁止输出“落地要点/核心目标与范围/关键拆解/结合场景持续细化/正在梳理核心结构/待补充/示例内容”等占位或示例词；回答没提到的不补，内容不足就 action:"keep"。禁止把用户对画布、连线、系统或模型的吐槽/提问/命令（如“线乱七八糟”“重新理一下”“不扯虚的”）写进图的标题、节点、takeaway 或 footnote；图里只放业务事实内容。',
    '【人员画像规则】用户问人员情况/背景/团队/AI成熟度/干系人，或回答中出现具体人物及其背景：选 persona_maturity_map。people 只列问题/回答/知识中明确出现且描述了背景的人；name 可以留空（不要编造或根据姓名猜性别/年龄/性格），无姓名时用 role/tag 标识并保留 id；后续对话查到姓名时，把同一个人的 name 补上（沿用同一 id/role），系统会合并保留其他人。每人输出 {id, name, role, tag, avatar, maturity, contact}：maturity 只能取 待评估/探索/实践/引领（没提到填 待评估），contact 只能取 首次接触/接触中/长期合作（没提到填 首次接触），avatar 仅在用户明确说男/女时填 male/female，否则 neutral；role/tag 只写有依据内容。禁止输出关系连线，聚类由系统按坐标象限自动生成；没有具体人物或没有背景信息就 action:"keep" 或改用其他合适模板，不要硬造画像。',
    '【禁止什么都画流程图】只有明确的流程、步骤、SOP、审批流、工单、角色交接才选流程/泳道图；顶层设计、战略推广、组织变革、经营规划优先战略屋/战略地图/飞轮/路线图；人员用画像；系统/产品用架构；对比用矩阵；拆解用树/鱼骨；用户体验用旅程图；指标增长用指标/漏斗/北极星；价值链用价值链/价值流。选错类别视为错误。',
    '【模板选择铁律】只有确实在画流程/角色协作/泳道图时才用流程或泳道：角色/部门/跨部门/审批/工单/服务流程选 swimlane_role，流程中把 Agent/智能体/数字员工作为参与角色时才选 swimlane_agent；讨论 Agent/Harness/大模型/RAG 等概念、细节或架构时禁止画泳道，改用概念图谱/导图/架构。禁止选择 flow_swimlane4/6 通用双泳道。只有用户或回答明确提到华为/IPD/L1-L4 才可用 huawei_process_architecture；明确提到 APQC/PCF/流程分类才可用 apqc_process_architecture；明确提到 BCG/波士顿矩阵/五力/精益屋/战略屋/价值链/价值流/用户旅程等才用对应语义框架，普通流程/架构不要硬套专业框架；未明确点名平衡计分卡/BSC/战略地图时禁止使用 bsc_strategy_map；未明确提到用户旅程/客户旅程/体验地图/服务旅程/触点时禁止使用 user_journey_map。',
    '【流程图画法铁律】泳道图：①左侧角色泳道（2-5 个责任主体，不写动作；Agent 单独 type=agent），横向阶段列（2-4 个）按时间自左向右；②同角色跨阶段横向铺开，同角色同阶段不堆叠；③必须含 kind:start 与 kind:end、无孤立节点；④正向连线左进右出，禁止穿过活动/角色实体；⑤驳回/返工连到更早步骤，走全图上下通道；⑥决策节点分支必须有标签；⑦label 只写活动名（3-8字），detail 写动作与关键信息（10-28字，泳道最多40字），禁止把备注塞进 label；⑧尽量给出 6-10 个关键活动、必要的分支与 1-2 条返工回路，让流程完整好看，但不要堆砌未说到的步骤。',
    '【聚焦拆解规则】drilldown 时只画 focus 指定环节的子流程：保持当前模板与主题，标题包含「<环节> · 环节拆解」，节点只来自本轮回答；泳道图沿用当前图谱的角色，不发明新角色；子图也要有开始/结束。',
    '【高管决策摘要】同时输出 executive：recommendation 一句可拍板建议（≤42字）；metrics 最多 3 个 {label,value}（数字必须原样出现在原文）；risks/actions 最多 3 条（≤22字）；没依据就空数组，绝不编造。',
    '【语义模板输出方式】按 hint 输出 blocks 或 roles/phases/items/edges；固定结构标签由系统锁定；普通模板 items 数量严格等于模板数量。',
    '严禁输出坐标；候选模板（id|名称|数量或语义标记|结构提示）：',
    lines,
    '只输出严格 JSON：{"action":"new_topic|drilldown|update|keep","focus":"drilldown时的环节名","template":"模板id或none","title":"≤26字","kindLabel":"≤8字","subtitle":"≤34字","items":[{"id":"s1","role":"r1","stage":"p1","kind":"process","label":"3-8字","detail":"10-28字","metric":"可选"}],"roles":[{"id":"r1","label":"角色","type":"human|agent|system"}],"phases":[{"id":"p1","label":"阶段"}],"edges":[{"from":"s1","to":"s2","label":"可选"}],"blocks":{},"takeaway":"≤40字","footnote":"≤32字","executive":{"recommendation":"≤42字","metrics":[{"label":"≤8字","value":"≤10字"}],"risks":["≤22字"],"actions":["≤22字"]},"note":"可选"}。保留当前画布时只输出 {"action":"keep","template":"none"}。'
  ].filter(Boolean).join('\n');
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
  itemsRaw.slice(0, 10).forEach((raw, i) => {
    const obj = raw && typeof raw === 'object' ? raw : { label: raw };
    const label = clean(obj.label || obj.title || obj.name, 12);
    if (!label) return;
    const role = findRole(obj.role || obj.roleLabel || obj.owner) || roles[Math.min(roles.length - 1, Math.floor(i * roles.length / Math.max(1, itemsRaw.length)))];
    const stage = findPhase(obj.stage || obj.stageLabel || obj.phase) || phases[Math.min(phases.length - 1, Math.floor(i * phases.length / Math.max(1, itemsRaw.length)))];
    const kind = ['start', 'end', 'decision', 'control', 'process'].includes(String(obj.kind || '').toLowerCase()) ? String(obj.kind).toLowerCase() : 'process';
    const detail = clean(obj.detail || obj.sub || obj.desc || obj.note || '', 40);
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
    if (edges.length >= 16) break;
  }
  if (!edges.length) for (let i = 0; i < items.length - 1; i++) edges.push({ from: items[i].id, to: items[i + 1].id, label: '' });
  return { roles, phases, items, edges, variant };
}

function personaMaturityValue(value) {
  const raw = clean(value, 16);
  if (/引领|标杆|领先|专家|成熟|高阶|深度应用/.test(raw)) return '引领';
  if (/实践|落地|应用|进阶|中高|较好/.test(raw)) return '实践';
  if (/探索|尝试|入门|初期|初步|了解|学习|起步/.test(raw)) return '探索';
  return '待评估';
}

function personaContactValue(value) {
  const raw = clean(value, 16);
  if (/长期|深度|老友|核心|多年|长期合作/.test(raw)) return '长期合作';
  if (/接触中|沟通|跟进|合作中|熟悉|多次|互动/.test(raw)) return '接触中';
  return '首次接触';
}

function normalizePersonaScene(t, parsed, source) {
  const pb = parsed.blocks && typeof parsed.blocks === 'object' && !Array.isArray(parsed.blocks) ? parsed.blocks : {};
  const rawPeople = Array.isArray(parsed.people) ? parsed.people : (Array.isArray(pb.people) ? pb.people : []);
  const hay = normalize(source);
  const sentences = String(source || '').split(/[。；;\n]+/).filter(Boolean);
  const people = [];
  const seen = new Set();
  for (let index = 0; index < rawPeople.length; index++) {
    const raw = rawPeople[index];
    const obj = raw && typeof raw === 'object' ? raw : { name: raw };
    const rawName = clean(obj.name || obj.label || obj.person, 14);
    const rawRole = clean(obj.role || obj.title || obj.identity || '', 18);
    const rawTag = clean(obj.tag || obj.note || obj.detail || obj.background || '', 24);
    const rawId = clean(obj.id, 20);
    const name = rawName && hay.includes(normalize(rawName)) ? rawName : '';
    const localKey = name || rawRole || rawTag;
    const local = localKey
      ? (sentences.filter(line => line.includes(localKey)).join('；') || source)
      : source;
    const role = rawRole && grounded(rawRole, local) ? rawRole : '';
    const tag = rawTag && grounded(rawTag, local) ? rawTag : '';
    // An unnamed placeholder is allowed only when it carries a grounded role or tag from the answer.
    if (!name && !role && !tag) continue;
    const id = rawId || (name ? 'n:' + normalize(name) : 'r:' + normalize(role || tag || ('anon' + index)));
    if (seen.has(id)) continue;
    seen.add(id);
    const avatarRaw = String(obj.avatar || obj.gender || '').toLowerCase();
    const wantsFemale = /female|woman/.test(avatarRaw) || /女|女士|她/.test(local);
    const wantsMale = /male|\bman\b/.test(avatarRaw) || /男|先生|他/.test(local);
    const avatar = wantsFemale ? 'female' : (wantsMale ? 'male' : 'neutral');
    let maturity = personaMaturityValue(obj.maturity || obj.level || obj.aiMaturity);
    if (maturity === '引领' && !/引领|标杆|领先|专家|成熟|高阶/.test(local)) maturity = '待评估';
    if (maturity === '实践' && !/实践|落地|应用|进阶|中高|较好/.test(local)) maturity = '待评估';
    if (maturity === '探索' && !/探索|尝试|入门|初期|初步|了解|学习|起步/.test(local)) maturity = '待评估';
    let contact = personaContactValue(obj.contact || obj.stage || obj.relation || obj.familiarity);
    if (contact === '长期合作' && !/长期|深度|老友|核心|多年/.test(local)) contact = '首次接触';
    if (contact === '接触中' && !/接触中|沟通|跟进|合作中|熟悉|多次|互动/.test(local)) contact = '首次接触';
    people.push({
      id,
      name,
      ...(role ? { role } : {}),
      ...(tag ? { tag } : {}),
      avatar,
      maturity,
      contact
    });
    if (people.length >= 10) break;
  }
  if (!people.length) return null;
  return { layout: 'persona', blocks: { people, xAxis: '首次接触 → 长期合作', yAxis: 'AI 成熟度' } };
}

function mergePersonaBlocks(currentVisual, scene) {
  const oldPeople = Array.isArray(currentVisual?.people) ? currentVisual.people : [];
  const nextPeople = Array.isArray(scene?.slots?.blocks?.people) ? scene.slots.blocks.people : [];
  if (!oldPeople.length) return scene;
  const merged = oldPeople.map(old => ({ ...old }));
  const match = (old, incoming) => {
    if (incoming.id && old.id && incoming.id === old.id) return true;
    if (incoming.name && old.name && incoming.name === old.name) return true;
    if (incoming.role && old.role && incoming.role === old.role && (!old.name || !incoming.name)) return true;
    if (!old.name && old.role && incoming.role && old.role === incoming.role) return true;
    return false;
  };
  const consumed = new Set();
  for (const incoming of nextPeople) {
    let idx = merged.findIndex(old => match(old, incoming));
    if (idx >= 0) {
      const old = merged[idx];
      merged[idx] = {
        ...old,
        ...incoming,
        id: old.id || incoming.id,
        name: incoming.name || old.name || '',
        role: incoming.role || old.role || '',
        tag: incoming.tag || old.tag || '',
        avatar: incoming.avatar && incoming.avatar !== 'neutral' ? incoming.avatar : (old.avatar || incoming.avatar || 'neutral'),
        maturity: incoming.maturity && incoming.maturity !== '待评估' ? incoming.maturity : (old.maturity || incoming.maturity),
        contact: incoming.contact && incoming.contact !== '首次接触' ? incoming.contact : (old.contact || incoming.contact)
      };
      consumed.add(incoming);
    }
  }
  for (const incoming of nextPeople) if (!consumed.has(incoming)) merged.push({ ...incoming });
  scene.slots.blocks.people = merged.slice(0, 10);
  return scene;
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
  if (layout === 'persona') {
    const p = normalizePersonaScene(t, parsed, source);
    if (!p) return null;
    return { layout, blocks: p.blocks };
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
    const provided = Array.isArray(pick('layers')) ? pick('layers') : (Array.isArray(parsed.layers) ? parsed.layers : []);
    const raws = provided.length ? provided : itemsRaw;
    const layers = defs.map((d, i) => {
      const r = raws.find(x => x && x.id === d.id) || raws[i] || {};
      let list = Array.isArray(r.items) ? r.items : (Array.isArray(r.nodes) ? r.nodes : (r.blocks || []));
      if ((!Array.isArray(list) || !list.length) && (r.label || r.detail || r.sub)) list = [{ label: r.label || d.label, detail: r.detail || r.sub || '' }];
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
  const conceptualTemplate = ['concept', 'mind_map'].includes(t.family);
  const groundedItems = conceptualTemplate ? items : items.filter(item => !item.derived);
  if (groundedItems.length < 2) return null;
  t = rematchTemplateForCount(t, groundedItems.length, candidates);
  if (!t) return null;
  const bounded = groundedItems.slice(0, t.count);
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
  const raw = String(text || '').split(/[。！？!?；;\n]+/).map(s => clean(s, 80)).filter(s => s.length >= 4);
  const out = [];
  for (const sentence of raw) {
    const parts = sentence.split(/[，,、：:]+/).map(s => clean(s, 30)).filter(s => s.length >= 2);
    const shortParts = parts.map(part => part.replace(/^(包括|包含|分为|主要有|主要含|第一步是?|一是|二是|三是|首先|其次|然后|接着|先|再|最后)/, '').trim()).filter(part => part.length >= 2);
    if (shortParts.length >= 3 && shortParts.every(part => part.length <= 18)) {
      for (const part of shortParts) out.push(part.length > 10 ? { label: part.slice(0, 8), sub: part.slice(8, 26) } : { label: part.slice(0, 10), sub: '' });
      continue;
    }
    if (parts.length >= 2) {
      out.push({ label: parts[0].slice(0, 10), sub: parts.slice(1).join('·').slice(0, 24) });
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

function extractRolesFromText(text) {
  const source = String(text || '');
  const found = [];
  const re = /(?:^|[，,。；;、\s])([\u4e00-\u9fa5A-Za-z]{2,6})(?:提交|录入|登记|受理|审核|复核|处理|分级|确认|打包|拣货|发货|签收|归档|回访|负责|审批|发起|跟进|执行)/g;
  let m;
  while ((m = re.exec(source))) {
    const label = clean(m[1], 12);
    if (!label || /^(开始|结束|然后|最后|首先|包括|包含|流程)$/.test(label)) continue;
    if (!found.includes(label)) found.push(label);
  }
  return found.slice(0, 5);
}

function fallbackSemanticParsed(t, q, answer, knowledge, clauses) {
  const layout = t.params?.layout || '';
  const sk = t.skeleton || {};
  const topicTitle = clean(String(q || '').replace(/^(请|帮我|帮忙|麻烦)?\s*(画|绘制|生成|做|整理|梳理|拆解|展开)(一下|一个|一张|个|张)?/, ''), 26) || clean(q || t.name, 26);
  const base = { template: t.id, title: topicTitle, kindLabel: t.name, takeaway: '', footnote: '' };
  const detailClauses = clauses.slice(0, 5).map(c => ({ label: c.label, detail: c.sub || '', metric: '' }));
  if (layout === 'persona') return null;
  if (layout === 'swimlane') {
    const sk2 = sk || {};
    const combined = String(q || '') + ' ' + String(answer || '') + ' ' + String(knowledge || '');
    const wantAgent = t.id === 'swimlane_agent' || /Agent|智能体|数字员工|人机协同/.test(combined);
    let roles;
    if (Array.isArray(sk2.fixedRoles)) {
      roles = sk2.fixedRoles.map((label, i) => ({ id: 'r' + (i + 1), label, type: (sk2.fixedTypes && sk2.fixedTypes[i]) || 'human' }));
    } else {
      const found = extractRolesFromText(combined);
      if (found.length < 2) return null;
      roles = found.map((label, i) => ({ id: 'r' + (i + 1), label, type: /agent|智能体|数字员工/i.test(label) ? 'agent' : 'human' }));
      if (wantAgent && !roles.some(r => r.type === 'agent')) {
        if (roles.length >= 5) roles[roles.length - 1] = { id: 'agent', label: 'Agent', type: 'agent' };
        else roles.push({ id: 'agent', label: 'Agent', type: 'agent' });
      }
    }
    const phases = [{ id: 'p1', label: '受理' }, { id: 'p2', label: '处理' }, { id: 'p3', label: '确认' }];
    const roleFor = (clause, index, total) => {
      const text = (clause.label || '') + ' ' + (clause.sub || '');
      const match = roles.find(role => text.includes(role.label));
      if (match) return match.id;
      return roles[Math.min(roles.length - 1, Math.floor(index * roles.length / Math.max(1, total)))].id;
    };
    const chosen = clauses.slice(0, 6);
    const body = chosen.map((c, i) => ({
      id: 's' + (i + 2),
      role: roleFor(c, i, chosen.length),
      stage: phases[Math.min(phases.length - 1, Math.floor(i * phases.length / Math.max(1, chosen.length)))].id,
      label: c.label.slice(0, 8),
      detail: (c.sub || '').slice(0, 24),
      kind: 'process'
    }));
    const startItem = { id: 's1', role: roles[0].id, stage: phases[0].id, label: '开始', detail: '', kind: 'start' };
    const endItem = { id: 's' + (body.length + 2), role: body.length ? body[body.length - 1].role : roles[0].id, stage: phases[phases.length - 1].id, label: '结束', detail: '', kind: 'end' };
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
  if (layout === 'layered' || layout === 'process_map') {
    const defs = sk.rows || sk.levels || [];
    return { ...base, blocks: { layers: defs.map((d, i) => ({ id: d.id, label: d.label, items: detailClauses[i] ? [{ label: detailClauses[i].label, detail: detailClauses[i].detail }] : [] })) } };
  }
  if (layout === 'vpc') return { ...base, blocks: { left: detailClauses.slice(0, 3), right: detailClauses.slice(3, 5) } };
  if (layout === 'network') return { ...base, blocks: { spokes: detailClauses } };
  return { ...base, blocks: { roof: { detail: detailClauses[0]?.detail || '' }, center: { detail: detailClauses[1]?.detail || '' }, pillars: detailClauses.slice(0, 2), foundation: detailClauses.slice(2, 6), margin: { detail: detailClauses[0]?.detail || '' }, support: detailClauses.slice(0, 3), primary: detailClauses.slice(0, 4), cells: detailClauses } };
}

function fallbackScene(question, answer, knowledge, thread, source) {
  const body = clean(answer || knowledge || question || thread, 900);
  if (body.length < 4) return null;
  const candidates = shortlistTemplates(question, answer, knowledge, thread);
  let clauses = extractClauses(answer || knowledge);
  if (clauses.length < 2) return null;
  const FALLBACK_LAYOUTS = new Set(['house', 'forces', 'valuechain', 'matrix2', 'matrix3', 'grid', 'canvas', 'vpc', 'network', 'tree', 'vsm', 'layered', 'process_map', 'journey', 'sipoc', 'raci', 'roadmap', 'swimlane']);
  const intent = classifyVisualIntent(question, answer, knowledge);
  const semCandidate = candidates.find(t => t.params && t.params.semantic && FALLBACK_LAYOUTS.has(t.params.layout));
  if (semCandidate) {
    try {
      const semScene = normalizeTemplateScene(fallbackSemanticParsed(semCandidate, question, answer, knowledge, clauses), source, candidates);
      if (semScene) return semScene;
    } catch {}
  }
  const wantDetailed = DETAIL_CUES_RE.test(source);
  const maxItems = wantDetailed ? 6 : 5;
  const pickedClauses = clauses.slice(0, maxItems);
  const family = candidates[0]?.family || (intent.id === 'process' ? 'flow' : 'pyramid');
  const allowedPool = VISUAL_TEMPLATES.filter(t => (candidates.some(c => c.id === t.id) || intent.allows(t)) && t.params?.semantic !== true && t.family !== 'metrics' && t.count >= 2 && t.count <= 6 && !(intent.forbidFlow && ['flow'].includes(t.family)));
  const nonMetricPool = allowedPool.filter(t => t.family === family);
  const fallbackPool = nonMetricPool.length ? nonMetricPool : allowedPool;
  const chosen = fallbackPool.find(t => t.count === pickedClauses.length)
    || fallbackPool.find(t => t.count >= pickedClauses.length)
    || fallbackPool[0];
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

function parentRolesOf(currentVisual) {
  const roles = Array.isArray(currentVisual?.roles) ? currentVisual.roles : [];
  return roles.map((role, index) => {
    if (typeof role === 'string') return { id: 'pr' + (index + 1), label: role, type: 'human' };
    const label = clean(role?.label || role?.name, 16);
    if (!label) return null;
    return { id: clean(role?.id, 24) || ('pr' + (index + 1)), label, type: role?.type === 'agent' ? 'agent' : (role?.type === 'system' ? 'system' : 'human') };
  }).filter(Boolean);
}

function ensureSwimlaneScene(scene, ctx = {}) {
  if (!scene || scene.kind !== 'semantic' || !scene.slots || scene.slots.layout !== 'swimlane') return scene;
  const s = scene.slots;
  let roles = Array.isArray(s.roles) ? s.roles.map(r => ({ ...r })).filter(r => r && r.id && r.label) : [];
  let phases = Array.isArray(s.phases) ? s.phases.map(p => ({ ...p })).filter(p => p && p.id && p.label) : [];
  let items = Array.isArray(s.items) ? s.items.map(i => ({ ...i })).filter(i => i && i.label) : [];
  if (!items.length) return scene;
  if (!roles.length) roles = [{ id: 'r1', label: '处理方', type: 'human' }];
  if (!phases.length) phases = [{ id: 'p1', label: '执行' }];
  phases = phases.slice(0, 4);
  const parent = ctx.drilldown ? (ctx.parentRoles || []) : [];
  if (parent.length) {
    const sourceText = [ctx.question, ctx.answer].filter(Boolean).join(' ');
    const relevant = parent.filter(role => sourceText.includes(role.label));
    const chosen = (relevant.length ? relevant : parent.slice(0, Math.min(3, parent.length))).map(role => ({ ...role }));
    roles = chosen;
    const byLabel = new Map(roles.map(role => [normalize(role.label), role]));
    const groundedRole = (value) => {
      const text = String(value || '');
      for (const role of roles) if (text.includes(role.label)) return role.id;
      return '';
    };
    const fallbackId = (ctx.ownerRoleId && roles.some(role => role.id === ctx.ownerRoleId)) ? ctx.ownerRoleId : roles[0].id;
    items = items.map((item, index) => {
      const direct = byLabel.get(normalize(item.role));
      let roleId = direct ? direct.id : '';
      if (!roleId) roleId = groundedRole(item.label + ' ' + (item.detail || ''));
      if (!roleId) roleId = groundedRole(ctx.answer);
      if (!roleId) roleId = index === 0 ? roles[0].id : fallbackId;
      return { ...item, role: roleId };
    });
  }
  const phaseIds = new Set(phases.map(p => p.id));
  items = items.map((item, index) => phaseIds.has(item.stage) ? item : { ...item, stage: phases[Math.min(phases.length - 1, index % phases.length)].id });
  const roleIds = new Set(roles.map(r => r.id));
  items = items.map((item, index) => roleIds.has(item.role) ? item : { ...item, role: roles[Math.min(roles.length - 1, index % roles.length)].id });
  const startItem = items.find(item => item.kind === 'start');
  const endItem = [...items].reverse().find(item => item.kind === 'end');
  const core = items.filter(item => item !== startItem && item !== endItem).slice(0, 6);
  const ordered = [];
  if (startItem) ordered.push(startItem);
  ordered.push(...core);
  if (endItem) ordered.push(endItem);
  items = ordered;
  if (!items.some(item => item.kind === 'start')) {
    items.unshift({ id: '__start', role: items[0].role, stage: phases[0].id, label: '开始', detail: '', kind: 'start' });
  }
  if (!items.some(item => item.kind === 'end')) {
    const last = items[items.length - 1];
    items.push({ id: '__end', role: last.role, stage: phases[phases.length - 1].id, label: '结束', detail: '', kind: 'end' });
  }
  const ids = new Set(items.map(item => item.id));
  let edges = (Array.isArray(s.edges) ? s.edges : []).filter(e => e && ids.has(e.from) && ids.has(e.to) && e.from !== e.to).slice(0, 14);
  if (!edges.length) for (let i = 0; i < items.length - 1; i++) edges.push({ from: items[i].id, to: items[i + 1].id, label: '' });
  const start = items.find(item => item.kind === 'start');
  const end = [...items].reverse().find(item => item.kind === 'end');
  if (start && !edges.some(e => e.from === start.id)) {
    const next = items.find(item => item.id !== start.id);
    if (next) edges.unshift({ from: start.id, to: next.id, label: '' });
  }
  if (end && !edges.some(e => e.to === end.id)) {
    const prev = [...items].reverse().find(item => item.id !== end.id);
    if (prev) edges.push({ from: prev.id, to: end.id, label: '' });
  }
  s.roles = roles; s.phases = phases; s.items = items; s.edges = edges;
  return scene;
}

function fallbackSwimlaneDrilldown(question, answer, focusLabel, parentRoles, ownerRoleId) {
  const clauses = extractClauses(answer || question).slice(0, 5);
  if (clauses.length < 2) return null;
  const roles = parentRoles && parentRoles.length
    ? parentRoles.map(role => ({ ...role }))
    : [{ id: 'r1', label: '处理方', type: 'human' }];
  const owner = roles.find(role => role.id === ownerRoleId) || roles[0];
  const phases = [{ id: 'p1', label: '输入' }, { id: 'p2', label: '执行' }, { id: 'p3', label: '确认' }];
  const body = clauses.map((clause, index) => ({
    id: 'd' + (index + 1),
    role: owner.id,
    stage: phases[Math.min(2, 1 + Math.floor(index * 2 / Math.max(1, clauses.length)))].id,
    label: clean(clause.label, 12),
    detail: clean(clause.sub || '', 28),
    kind: 'process'
  }));
  const items = [
    { id: '__start', role: owner.id, stage: phases[0].id, label: '开始', detail: '', kind: 'start' },
    ...body,
    { id: '__end', role: owner.id, stage: phases[2].id, label: '结束', detail: '', kind: 'end' }
  ];
  const edges = items.slice(0, -1).map((item, index) => ({ from: item.id, to: items[index + 1].id, label: '' }));
  return normalizeTemplateScene({
    template: 'swimlane_role', action: 'drilldown', focus: focusLabel,
    title: clean((focusLabel || '当前环节') + ' · 环节拆解', 28), kindLabel: '环节拆解',
    roles, phases, items, edges
  }, [question, answer].filter(Boolean).join('\n'), []);
}

function applyVisualContext(scene, ctx = {}) {
  if (!scene) return scene;
  const { currentVisual, drilldown, focusLabel, action, topicSwitch, hasCurrent } = ctx;
  if (drilldown && currentVisual) {
    const label = clean(focusLabel || clean(currentVisual?.focus, 16) || currentVisual.title || '当前环节', 18);
    const parentTitle = clean(currentVisual.rootTitle || currentVisual.title || '', 30);
    const parentPath = Array.isArray(currentVisual.path) && currentVisual.path.length
      ? currentVisual.path.slice(-3)
      : (currentVisual.title ? [currentVisual.title] : []);
    const path = [...parentPath.filter(item => item !== label), label].filter(Boolean).slice(-4);
    scene.action = 'drilldown';
    scene.focus = { mode: 'drilldown', label, parentTitle, parentTemplate: currentVisual.template || '', path };
    scene.path = path;
    scene.rootTitle = parentTitle || label;
    if (label && !String(scene.title || '').includes(label)) scene.title = clean(label + ' · 环节拆解', 30);
    if (scene.slots) {
      scene.slots.action = 'drilldown';
      scene.slots.focus = scene.focus;
      scene.slots.path = path;
      scene.slots.rootTitle = scene.rootTitle;
      scene.slots.title = scene.title;
    }
    return scene;
  }
  const rootAction = action || (topicSwitch || !hasCurrent ? 'new_topic' : 'update');
  const isRoot = rootAction === 'new_topic' || topicSwitch || !hasCurrent;
  const parentPath = Array.isArray(currentVisual?.path) && currentVisual.path.length ? currentVisual.path : [];
  const rootTitle = isRoot ? (scene.title || currentVisual?.rootTitle || '') : (currentVisual?.rootTitle || currentVisual?.title || scene.title || '');
  const path = isRoot ? [rootTitle || scene.title] : (parentPath.length ? parentPath : [rootTitle || scene.title]);
  scene.action = rootAction;
  scene.path = path;
  scene.rootTitle = rootTitle;
  if (scene.slots) {
    scene.slots.action = rootAction;
    scene.slots.path = path;
    scene.slots.rootTitle = rootTitle;
  }
  return scene;
}

function rebuildFlowFromCurrent(currentVisual, source) {
  const items = (currentVisual?.items || []).filter(item => item && item.label).slice(0, 7).map(item => ({
    label: item.label,
    ...(item.detail ? { detail: item.detail } : {}),
    ...(item.metric ? { metric: item.metric } : {})
  }));
  if (items.length < 2) return null;
  const count = items.length;
  const candidates = VISUAL_TEMPLATES.filter(t => t.family === 'flow' && !/^flow_swimlane/.test(t.id));
  let template = /^flow_/.test(String(currentVisual.template || '')) ? BY_ID[currentVisual.template] : null;
  if (!template || template.count !== count) {
    template = BY_ID['flow_h' + count] || BY_ID['flow_snake' + count] || candidates.find(t => t.count === count) || BY_ID.flow_h4;
  }
  if (!template) return null;
  const textSource = [currentVisual.title || '', ...items.map(item => item.label + ' ' + (item.detail || ''))].join('\n');
  const scene = normalizeTemplateScene({
    action: 'update', template: template.id, title: currentVisual.title || template.name,
    kindLabel: currentVisual.kindLabel || template.name, items
  }, textSource, candidates);
  if (!scene) return null;
  return applyVisualContext(scene, { currentVisual, action: 'update', hasCurrent: true });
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
    const startedAt = Date.now();
    const keep = (reason) => {
      logger(JSON.stringify({ event: 'visual_plan_keep', turn: String(turnId || '').slice(0, 12), reason, ms: Date.now() - startedAt }));
      return { kind: 'none', keep: true, source: 'model' };
    };
    if (isExplicitClearVisualRequest(q)) return { kind: 'none', explicit: true, clear: true, source: 'model' };
    const hasCurrent = !!(currentVisual && currentVisual.template && currentVisual.kind && currentVisual.kind !== 'none');
    if (hasCurrent && isVisualBackRequest(q)) return { kind: 'none', keep: true, back: true, source: 'model' };
    const preserveCurrent = !!hasCurrent && /(别|不要|不用).{0,16}(换|切换|流程|模板)|保留当前|保持当前|乱切换|文字.{0,6}(太密|精简|少)|字.{0,6}(精简|太密)/.test(q);
    const isDraw = !preserveCurrent && (explicitDraw || isExplicitDrawRequest(q));
    const focusInfo = detectVisualFocus(q, text || knowledgeText, currentVisual);
    const explicitTemplateChange = !preserveCurrent && EXPLICIT_TEMPLATE_CHANGE_RE.test(q);
    const refineLayout = hasCurrent && (preserveCurrent || REFINE_LAYOUT_RE.test(q));
    const drilldownCue = DRILL_CUE_RE.test(q) && /(这个|该|这一步|这步|环节|部分|模块|它|其中|往里|继续|再细|具体)/.test(q);
    const focusLabel = focusInfo?.label || '';
    const drilldown = !!(hasCurrent && !preserveCurrent && !explicitTemplateChange && (focusLabel || drilldownCue));
    const topicSwitch = hasCurrent && !preserveCurrent && !CASUAL_ACK_RE.test(q) ? isVisualTopicSwitch(q, currentVisual) : false;
    if (!isDraw && !hasCurrent && isPureSmallTalk(q, text || knowledgeText)) return null;
    if (!isDraw && !drilldown && NON_DRAW_CHAT_RE.test(q)) {
      if (hasCurrent) return keep('off_topic_chat');
      return { kind: 'none', explicit: true, clear: false, source: 'model' };
    }
    if (!isDraw && !hasCurrent && VAGUE_RE.test(q)) return { kind: 'none', explicit: true, clear: false, source: 'model' };
    if (hasCurrent && !isDraw && !drilldown && !preserveCurrent && !refineLayout && !isVisualTopicSwitch(q, currentVisual) && (CASUAL_ACK_RE.test(q) || !UPDATE_CUE_RE.test(q))) {
      return keep('no_change_cue');
    }
    if (!isDraw && !drilldown && !q && text.length < 16 && knowledgeText.length < 16) return null;
    const source = [q, text, knowledgeText, threadText].filter(Boolean).join('\n');
    const wantDetailed = DETAIL_CUES_RE.test(source);
    const intent = classifyVisualIntent(q, text, knowledgeText);
    const candidates = shortlistTemplates(q, text, knowledgeText, threadText, { currentTemplate: currentVisual?.template || '', intent });
    const prompt = buildPrompt(candidates, {
      explicitDraw: isDraw, hasCurrentVisual: hasCurrent, wantDetailed,
      drilldown, focusLabel, topicSwitch, refineLayout, currentVisual, intent
    });
    const currentSummary = hasCurrent
      ? `\n当前画布：主题=${currentVisual.rootTitle || currentVisual.title || ''}；层级=${(Array.isArray(currentVisual.path) && currentVisual.path.length ? currentVisual.path : [currentVisual.title || '']).join(' > ')}；模板=${currentVisual.template || ''}；角色=${(currentVisual.roles || []).map(r => typeof r === 'string' ? r : r.label).filter(Boolean).join('、') || '无'}；阶段=${(currentVisual.phases || []).map(p => typeof p === 'string' ? p : p.label).filter(Boolean).join('、') || '无'}；节点=${(currentVisual.items || []).map(x => x.label).join(' / ')}；人物=${(currentVisual.people || []).map(p => (p.name || '(待补姓名)') + (p.role ? '[' + p.role + ']' : '') + (p.id ? '#' + p.id : '')).join(' / ')}`
      : '';
    const parentRoles = parentRolesOf(currentVisual);
    const ownerRoleId = (() => {
      if (!currentVisual || !focusLabel) return '';
      const item = (currentVisual.items || []).find(entry => entry && entry.label === focusLabel);
      return item?.role || '';
    })();
    const buildDrilldownFallback = () => {
      if (!currentVisual) return null;
      if (String(currentVisual.template || '').startsWith('swimlane')) {
        const focused = fallbackSwimlaneDrilldown(q, text || knowledgeText, focusLabel || currentVisual.title, parentRoles, ownerRoleId);
        if (focused) {
          ensureSwimlaneScene(focused, { drilldown: true, parentRoles, ownerRoleId, question: q, answer: text || knowledgeText });
          return applyVisualContext(focused, { currentVisual, drilldown: true, focusLabel: focusLabel || currentVisual.title });
        }
        return null;
      }
      return null;
    };
    if (drilldown && !text && !knowledgeText) return keep('drilldown_without_content');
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
                '阶段：' + phase + (drilldown ? '（聚焦拆解当前画布中的环节）' : (isDraw ? '（用户明确要求画图）' : (topicSwitch ? '（用户已切换话题）' : (hasCurrent ? '（当前已有画布，按用户意图决定保留/更新）' : '（首次出图）')))),
                q ? '用户本轮说话：' + q : '',
                focusLabel ? '用户聚焦环节：' + focusLabel : '',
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
        if (drilldown) {
          const fb = buildDrilldownFallback();
          if (fb) return fb;
          return keep('http_failed_keep_current');
        }
        if (isDraw || topicSwitch) return fallbackScene(q, text, knowledgeText, threadText, source);
        return hasCurrent ? keep('http_failed_keep_current') : null;
      }
      const payload = await response.json();
      const content = payload?.choices?.[0]?.message?.content || '';
      let parsed = null;
      try { parsed = JSON.parse(typeof content === 'string' ? content : JSON.stringify(content)); } catch {}
      const parsedAction = String(parsed?.action || '').toLowerCase();
      if (parsed?.template === 'none' || parsedAction === 'keep') {
        if (drilldown) {
          const fb = buildDrilldownFallback();
          if (fb) return fb;
          return keep('drilldown_keep');
        }
        if (refineLayout && currentVisual && /^flow_/.test(String(currentVisual.template || ''))) {
          const rebuilt = rebuildFlowFromCurrent(currentVisual, source);
          if (rebuilt) return rebuilt;
        }
        if (!isDraw && !topicSwitch) return keep('model_keep');
      }
      if (hasCurrent && !drilldown && !isDraw && !topicSwitch && !explicitTemplateChange && !['update', 'new_topic'].includes(parsedAction)) {
        return keep('model_no_explicit_change');
      }
      let scene = null;
      if (parsed && parsed.template && parsed.template !== 'none') {
        scene = normalizeTemplateScene(parsed, source, candidates);
      }
      if (preserveCurrent && hasCurrent && scene && scene.template !== currentVisual?.template) {
        if (/^flow_/.test(String(currentVisual?.template || ''))) {
          scene = rebuildFlowFromCurrent(currentVisual, source);
        } else {
          scene = null;
        }
      }
      const swimlaneIntent = /(泳道|跨部门|角色|部门|岗位|交接|审批|工单|客服|主管)/.test([q, text, knowledgeText].join('\n'));
      if (scene && /^flow_swimlane/.test(scene.template || '') && swimlaneIntent) scene = null;
      if (scene && scene.template === 'bsc_strategy_map' && !/(平衡计分卡|BSC|战略地图)/i.test([q, knowledgeText].join('\n'))) {
        logger(JSON.stringify({ event: 'visual_template_guard', turn: String(turnId || '').slice(0, 12), template: scene.template, reason: 'framework_not_named' }));
        scene = null;
      }
      if (scene && scene.template === 'user_journey_map' && !/(用户旅程|客户旅程|体验旅程|体验地图|用户地图|服务旅程|旅程图|触点)/.test([q, knowledgeText].join('\n'))) {
        logger(JSON.stringify({ event: 'visual_template_guard', turn: String(turnId || '').slice(0, 12), template: scene.template, reason: 'journey_not_named' }));
        scene = null;
      }
      if (scene && !drilldown && !refineLayout && !(hasCurrent && scene.template === currentVisual?.template) && !intentAllowsTemplate(intent, scene.template)) {
        logger(JSON.stringify({ event: 'visual_intent_mismatch', turn: String(turnId || '').slice(0, 12), intent: intent.id, template: scene.template }));
        scene = null;
      }
      if (drilldown && currentVisual) {
        const currentTemplate = String(currentVisual.template || '');
        if (currentTemplate.startsWith('swimlane')) {
          if (!scene || scene.kind !== 'semantic' || scene.slots?.layout !== 'swimlane' || !String(scene.template || '').startsWith('swimlane')) {
            scene = buildDrilldownFallback();
          }
          if (scene) {
            ensureSwimlaneScene(scene, { drilldown: true, parentRoles, ownerRoleId, question: q, answer: text || knowledgeText });
          }
        } else if (scene && scene.template !== currentTemplate) {
          scene = null;
        }
        if (!scene) return keep('drilldown_keep_current');
        const declaredFocus = clean(parsed?.focus, 16);
        scene = applyVisualContext(scene, {
          currentVisual, drilldown: true, focusLabel: declaredFocus || focusLabel || currentVisual.title
        });
      } else {
        if (!scene && (isDraw || topicSwitch || (!hasCurrent && !isPureSmallTalk(q, text || knowledgeText) && (text.length >= 20 || knowledgeText.length >= 16 || q.length >= 8)))) {
          scene = fallbackScene(q, text, knowledgeText, threadText, source);
        }
        if (!scene && refineLayout && currentVisual && /^flow_/.test(String(currentVisual.template || ''))) {
          const rebuilt = rebuildFlowFromCurrent(currentVisual, source);
          if (rebuilt) return rebuilt;
        }
        if (!scene) {
          logger(JSON.stringify({ event: 'visual_plan_empty', turn: String(turnId || '').slice(0, 12), candidates: candidates.length, intent: intent.id, phase, ms: Date.now() - startedAt }));
          return hasCurrent ? keep('no_scene_keep_current') : null;
        }
        const action = topicSwitch || !hasCurrent || explicitTemplateChange
          ? 'new_topic'
          : (['update', 'new_topic'].includes(parsedAction) ? parsedAction : (isDraw ? 'update' : 'update'));
        if (scene.template === 'persona_maturity_map' && hasCurrent && currentVisual.template === 'persona_maturity_map' && action !== 'new_topic') {
          mergePersonaBlocks(currentVisual, scene);
        }
        ensureSwimlaneScene(scene, { drilldown: false, parentRoles: [], question: q, answer: text || knowledgeText });
        applyVisualContext(scene, { currentVisual, drilldown: false, action, topicSwitch, hasCurrent });
      }
      if (scene) {
        logger(JSON.stringify({
          event: 'visual_planned', turn: String(turnId || '').slice(0, 12),
          template: scene.template, kind: scene.kind, items: scene.slots?.items?.length || 0,
          candidates: candidates.length, explicitDraw: isDraw, drilldown, topicSwitch, action: scene.action || '', intent: intent.id,
          ms: Date.now() - startedAt
        }));
      } else {
        logger(JSON.stringify({ event: 'visual_plan_empty', turn: String(turnId || '').slice(0, 12), candidates: candidates.length, ms: Date.now() - startedAt }));
      }
      return scene;
    } catch (error) {
      logger(JSON.stringify({ event: 'visual_plan_failed', turn: String(turnId || '').slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60), ms: Date.now() - startedAt }));
      if (drilldown) {
        const fb = buildDrilldownFallback();
        if (fb) return fb;
        return keep('error_keep_current');
      }
      if (isDraw && !signal?.aborted) return fallbackScene(q, text, knowledgeText, threadText, source);
      return hasCurrent ? keep('error_keep_current') : null;
    }
  };
}

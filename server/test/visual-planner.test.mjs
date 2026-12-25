import test from 'node:test';
import assert from 'node:assert/strict';
import { createVisualPlanner, shortlistTemplates, buildPrompt, classifyVisualIntent } from '../src/visual-planner.mjs';

function mockFetch(content) {
  return async () => ({
    ok: true,
    async json() { return { choices: [{ message: { content: JSON.stringify(content) } }] }; }
  });
}

const baseConfig = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' }, visual: { model: 'qwen-flash', timeoutMs: 4500 } };

test('shortlist keeps candidate templates bounded and includes specialist families', () => {
  const strat = shortlistTemplates('战略屋怎么搭？', '屋顶是目标，支柱是产品、渠道和组织，地基是数据底座。');
  assert.ok(strat.length <= 24 && strat.length >= 12);
  assert.ok(strat.some(t => t.family === 'pyramid'));
  const prompt = buildPrompt(strat);
  assert.ok(prompt.includes('pyramid_house5') || prompt.includes('pyramid_house4'));
  assert.ok(prompt.length < 5200);
});

test('builds a template scene and marks invented labels derived', async () => {
  const content = {
    template: 'flow_h4', title: '客服AI落地', kindLabel: '实施流程',
    items: [{ label: '问题清洗' }, { label: '知识库' }, { label: '灰度上线' }, { label: '编造的步骤' }]
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({ question: '客服AI怎么落地？', answer: '先做问题清洗和分类，再构建知识库，然后灰度上线并持续复盘。' });
  assert.equal(scene.template, 'flow_h4');
  assert.equal(scene.kind, 'flow');
  assert.equal(scene.source, 'model');
  assert.deepEqual(scene.slots.items.map(n => n.label), ['问题清洗', '知识库', '灰度上线']);
  assert.ok(!scene.slots.items.some(n => n.label === '编造的步骤'));
  assert.equal(scene.slots.items[0].derived, false);
  assert.equal(scene.title, '客服AI落地');
});

test('filters ungrounded metric numbers and returns null for greeting or none', async () => {
  const badMetric = { template: 'metrics_bars3', title: '虚构指标', items: [{ label: '虚构指标', display: '99%', value: 99 }, { label: '虚构指标2', display: '88%', value: 88 }, { label: '虚构指标3', display: '77%', value: 77 }] };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(badMetric) });
  assert.equal(await planner({ question: '你好', answer: '这是一个真实的回答，包含流程梳理和实施方案。' }), null);
  const none = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({ template: 'none' }) });
  const noneScene = await none({ question: '今天天气不错', answer: '是呀，阳光很好，适合出去走走。' });
  assert.equal(noneScene && noneScene.kind, 'none');
  const short = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({ template: 'flow_h3' }) });
  assert.equal(await short({ question: '你好', answer: '嗯，在的。' }), null);
});

test('supports pyramid and problem tree templates', async () => {
  const pyramidPlanner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({
    template: 'pyramid_pyramid3', title: '流程成熟度', kindLabel: '金字塔',
    items: [{ label: '目标层' }, { label: '流程层' }, { label: '工具层' }]
  }) });
  const pyramid = await pyramidPlanner({ question: '怎么改进客服？', answer: '目标层、流程层和工具层要一起升级。' });
  assert.equal(pyramid.kind, 'pyramid');
  assert.equal(pyramid.template, 'pyramid_pyramid3');
  assert.deepEqual(pyramid.slots.items.map(l => l.label), ['目标层', '流程层', '工具层']);

  const treePlanner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({
    template: 'tree_root4', title: '客服响应慢', kindLabel: '问题树',
    items: [{ label: '客服响应慢' }, { label: '知识检索慢' }, { label: '人工转接多' }, { label: '排班不足' }]
  }) });
  const tree = await treePlanner({ question: '客服为什么响应慢？', answer: '客服响应慢可以拆解成知识检索慢、人工转接多和排班不足。' });
  assert.equal(tree.kind, 'hierarchy');
  assert.equal(tree.template, 'tree_root4');
  assert.equal(tree.slots.items.length, 4);
});

test('supports house, value chain and mind map templates', async () => {
  const cases = [
    { template: 'pyramid_house5', kind: 'pyramid', answer: '客服AI要有目标、核心、流程、组织和数据底座。', items: ['目标', '核心', '流程', '组织', '数据底座'] },
    { template: 'value_porter4', kind: 'value_chain', answer: '价值链包括研发、交付、销售和服务，最终形成利润。', items: ['研发', '交付', '销售', '服务'] },
    { template: 'mind_right4', kind: 'mind_map', answer: '客服AI导图包括知识库、清洗、编排和评测。', items: ['知识库', '清洗', '编排', '评测'] }
  ];
  for (const c of cases) {
    const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({ template: c.template, title: '测试', items: c.items.map(label => ({ label })) }) });
    const scene = await planner({ question: '怎么搭建客服AI？', answer: c.answer });
    assert.equal(scene.kind, c.kind);
    assert.equal(scene.template, c.template);
    assert.deepEqual(scene.slots.items.map(i => i.label), c.items);
  }
});

test('recovers from non-exact template IDs and preserves rich sub details', async () => {
  const planner = createVisualPlanner({
    config: baseConfig,
    fetchImpl: mockFetch({
      template: 'flow_ipd_custom_6',
      title: 'IPD研发全流程',
      kindLabel: '研发流程',
      items: [
        { label: '概念立项', sub: '明确市场机会与商业目标' },
        { label: '计划评审', sub: '拉齐架构规格与资源排期' },
        { label: '开发验证', sub: '跨部门并行研发与集成测试' },
        { label: '发布上市', sub: '渠道宣发与试点客户交付' },
        { label: '生命周期', sub: '持续运维迭代与版本退市' },
        { label: '阶段门控', sub: 'DCP决策评审与风险兜底' }
      ]
    })
  });
  const scene = await planner({
    question: '帮我画一个复杂的IPD研发全局流程图',
    answer: 'IPD研发全流程包含概念立项、计划评审、开发验证、发布上市、生命周期和阶段门控六个核心环节。',
    explicitDraw: true
  });
  assert.ok(scene && scene.template && scene.kind !== 'none');
  assert.ok(scene.slots.items.length >= 5);
  assert.equal(scene.slots.items[0].sub, '明确市场机会与商业目标');
});

test('explicit draw never returns none and detailed cue boosts rich templates', async () => {
  const richList = shortlistTemplates('把丰田精益屋画得最复杂丰满一点', '屋顶是QCD目标，两大支柱是准时化和自働化，核心是标准化、均衡化与持续改善，地基是人才与文化。');
  assert.ok(richList.some(t => t.id === 'pyramid_house6' || (t.family === 'pyramid' && t.count >= 5)));

  const plannerNone = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({ template: 'none' }) });
  const scene = await plannerNone({
    question: '帮我画个脑图',
    answer: '核心包括市场洞察、需求拆解、方案设计和复盘闭环。',
    explicitDraw: true
  });
  assert.ok(scene && scene.kind !== 'none' && scene.template);
  const contentCount = (scene.slots.items && scene.slots.items.length) || (scene.slots.blocks && Object.keys(scene.slots.blocks).length) || 0;
  assert.ok(contentCount >= 2);

  const plannerErr = createVisualPlanner({
    config: baseConfig,
    fetchImpl: async () => ({ ok: false, status: 500 })
  });
  const errScene = await plannerErr({
    question: '画一下IPD全局架构图',
    answer: '包括需求管理、概念立项、计划开发、验证发布四个阶段。',
    explicitDraw: true
  });
  assert.ok(errScene && errScene.kind !== 'none' && errScene.template);
  assert.ok((errScene.slots.items && errScene.slots.items.length) || (errScene.slots.blocks && Object.keys(errScene.slots.blocks).length));
});

test('preserves active diagram on short continuation and clears only on explicit clear request', async () => {
  const currentVisual = {
    template: 'pyramid_house6', kind: 'pyramid', title: '丰田精益屋',
    items: [{ label: 'QCD目标' }, { label: '准时化' }]
  };
  const plannerNone = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({ template: 'none' }) });
  const keep = await plannerNone({
    question: '嗯嗯继续',
    answer: '好的我们接着聊。',
    currentVisual
  });
  assert.equal(keep.kind, 'none');
  assert.equal(keep.keep, true);

  const cleared = await plannerNone({
    question: '把图关掉吧',
    answer: '好的，已经收起。',
    currentVisual
  });
  assert.equal(cleared.kind, 'none');
  assert.equal(cleared.clear, true);
});


test('routes and locks TPS lean house semantic schema', async () => {
  const cands = shortlistTemplates('画一个丰田精益屋，说明 JIT 和自働化', '屋顶是质量成本交期安全士气，两大支柱是准时化和自働化，地基是5S、标准作业、均衡化和持续改善，中心是人。', '', '');
  assert.equal(cands[0].id, 'lean_house_tps');
  const content = {
    template: 'lean_house_tps', title: 'JIT 与自働化双支柱支撑 QCDSM 目标', kindLabel: '精益屋',
    subtitle: '丰田生产方式 TPS 整体结构', takeaway: '地基不牢则支柱不稳，标准作业与均衡化先落地', footnote: '来源：本次通话与 TPS 精益屋',
    blocks: {
      roof: { detail: '质量·成本·交期·安全·士气' },
      pillars: [{ id: 'jit', detail: '节拍·连续流·拉动看板' }, { id: 'jidoka', detail: '异常停机·安灯·人机分离' }],
      foundation: [{ id: 'f1', detail: '5S 与目视化' }, { id: 'f2', detail: '标准作业' }, { id: 'f3', detail: '均衡化' }, { id: 'f4', detail: '持续改善' }],
      center: { detail: '尊重人、全员参与改善' }, annotations: ['消除七大浪费', 'PDCA 循环']
    }
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({ question: '画一个丰田精益屋', answer: '屋顶是质量成本交期安全士气，两大支柱是准时化和自働化，地基是5S、标准作业、均衡化和持续改善，中心是人。' });
  assert.equal(scene.template, 'lean_house_tps');
  assert.equal(scene.kind, 'semantic');
  assert.equal(scene.rich, true);
  assert.equal(scene.slots.blocks.roof.label, 'QCDSM 客户价值');
  assert.equal(scene.slots.blocks.pillars[0].label, '准时化 JIT');
  assert.equal(scene.slots.blocks.pillars[1].label, '自働化 Jidoka');
  assert.equal(scene.slots.blocks.foundation.length, 4);
  assert.equal(scene.slots.blocks.center.label, '人·团队');
  assert.equal(scene.slots.takeaway, '地基不牢则支柱不稳，标准作业与均衡化先落地');
  assert.equal(scene.slots.footnote, '来源：本次通话与 TPS 精益屋');
});

test('normalizes role swimlane with separate Agent lane and explicit edges', async () => {
  const cands = shortlistTemplates('画一个投诉处理角色泳道流程，客服 Agent 自动分级', '客户提交投诉，一线客服登记，客服 Agent 自动分级，人工复核后回访归档。', '', '');
  assert.ok(cands.some(t => t.id === 'swimlane_agent'));
  const content = {
    template: 'swimlane_agent', title: '投诉处理四角色闭环，Agent 负责自动分级', subtitle: '客户、一线客服、客服 Agent、质量主管协同', kindLabel: '投诉流程',
    takeaway: '超时自动升级并回访确认', footnote: '来源：投诉处理制度',
    roles: [{ id: 'customer', label: '客户', type: 'human' }, { id: 'frontline', label: '一线客服', type: 'human' }, { id: 'agent', label: '客服 Agent', type: 'agent' }, { id: 'quality', label: '质量主管', type: 'human' }],
    phases: [{ id: 'p1', label: '受理' }, { id: 'p2', label: '分级' }, { id: 'p3', label: '处理' }, { id: 'p4', label: '回访' }],
    items: [
      { id: 's1', role: 'customer', stage: 'p1', label: '提交投诉', detail: '电话或在线提交诉求', kind: 'start' },
      { id: 's2', role: 'frontline', stage: 'p1', label: '登记受理', detail: '记录证据与客户信息', kind: 'process' },
      { id: 's3', role: 'agent', stage: 'p2', label: '自动分级', detail: '识别类型与紧急程度', metric: '30秒', kind: 'process' },
      { id: 's4', role: 'frontline', stage: 'p3', label: '人工复核', detail: '确认高风险与特殊案件', kind: 'decision' },
      { id: 's5', role: 'quality', stage: 'p4', label: '回访归档', detail: '确认满意度并沉淀根因', kind: 'end' }
    ],
    edges: [{ from: 's1', to: 's2' }, { from: 's2', to: 's3' }, { from: 's3', to: 's4' }, { from: 's4', to: 's5' }, { from: 's4', to: 's3', label: '退回' }]
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({ question: '画一个投诉处理角色泳道流程', answer: '客户提交投诉，一线客服登记，客服 Agent 30秒内自动分级，人工复核后回访归档。' });
  assert.equal(scene.template, 'swimlane_agent');
  assert.equal(scene.slots.roles.length, 4);
  assert.equal(scene.slots.roles.find(r => r.id === 'agent').type, 'agent');
  assert.equal(scene.slots.phases.length, 4);
  assert.equal(scene.slots.items.length, 5);
  assert.ok(scene.slots.edges.some(e => e.from === 's4' && e.to === 's3' && e.label === '退回'));
  assert.equal(scene.slots.items[2].metric, '30秒');
});

test('BCG matrix locks axes and quadrant labels', async () => {
  const cands = shortlistTemplates('画一个 BCG 波士顿矩阵', '用市场增长率和相对市场份额分析明星、问号、现金牛和瘦狗业务。', '', '');
  assert.equal(cands[0].id, 'bcg_growth_share');
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch({
    template: 'bcg_growth_share', title: 'BCG 矩阵：重点投入明星业务并收割现金牛', kindLabel: 'BCG 矩阵',
    blocks: { cells: [{ detail: '高增长高份额，继续投入' }, { detail: '高增长低份额，选择性投入' }, { detail: '低增长高份额，现金牛' }, { detail: '低增长低份额，退出' }] }
  }) });
  const scene = await planner({ question: '画一个 BCG 波士顿矩阵', answer: '用市场增长率和相对市场份额分析明星、问号、现金牛和瘦狗业务。' });
  assert.equal(scene.template, 'bcg_growth_share');
  assert.deepEqual(scene.slots.blocks.cells.map(c => c.label), ['明星', '问号', '现金牛', '瘦狗']);
  assert.match(scene.slots.blocks.xLabel, /相对市场份额/);
  assert.match(scene.slots.blocks.yLabel, /市场增长率/);
});

test('prompt includes swimlane flowchart drawing rules', () => {
  const cands = shortlistTemplates('画一个跨部门泳道流程', '客户提交订单，销售录入，财务审核，仓库发货。');
  const prompt = buildPrompt(cands);
  assert.match(prompt, /流程图画法铁律/);
  assert.match(prompt, /左进右出/);
  assert.match(prompt, /禁止穿过/);
  assert.match(prompt, /kind:start/);
  assert.match(prompt, /高管决策摘要/);
  assert.match(prompt, /绝不编造/);
});

test('swimlane fallback always includes start and end nodes', async () => {
  const planner = createVisualPlanner({
    config: baseConfig,
    fetchImpl: async () => ({ ok: false, status: 503, async json() { return {}; } })
  });
  const scene = await planner({
    question: '画一个跨部门订单交付角色泳道流程',
    answer: '客户提交订单，销售录入订单，财务信用审核，仓库拣货打包，物流发货交接，客户签收归档。',
    explicitDraw: true
  });
  assert.ok(scene);
  assert.equal(scene.slots.layout, 'swimlane');
  assert.equal(scene.slots.items[0].kind, 'start');
  assert.equal(scene.slots.items.at(-1).kind, 'end');
  assert.ok(scene.slots.edges.length >= 2);
});

test('executive brief keeps grounded metrics and drops invented numbers', async () => {
  const content = {
    template: 'flow_h4', title: '客服AI试点：先跑通一个高频场景再扩渠道', kindLabel: '实施路径',
    items: [{ label: '问题清洗' }, { label: '知识库' }, { label: '灰度上线' }, { label: '复盘扩量' }],
    takeaway: '先试点再扩量',
    footnote: '来源：本轮讨论',
    executive: {
      recommendation: '先用 1 个高频场景试点 30 天，再决定是否扩到全渠道。',
      metrics: [{ label: '试点周期', value: '30天' }, { label: '节省比例', value: '40%' }],
      risks: ['需确认客户数据授权范围'],
      actions: ['先选 1 个高频场景', '第 30 天复盘转化率']
    }
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({
    question: '客服 AI 怎么落地？',
    answer: '建议先用 1 个高频场景试点 30 天，再决定是否扩量；落地分问题清洗、知识库、灰度上线、复盘扩量四步；需确认客户数据授权范围，第 30 天复盘转化率。'
  });
  assert.ok(scene.executive);
  assert.equal(scene.slots.executive.recommendation, content.executive.recommendation);
  assert.deepEqual(scene.executive.metrics.map(m => m.value), ['30天']);
  assert.deepEqual(scene.executive.risks, ['需确认客户数据授权范围']);
  assert.equal(scene.executive.actions.length, 2);
  assert.match(scene.executive.boundary, /人工确认/);
  assert.equal(scene.executive.source, '来源：本轮讨论');
});


test('topic switch clears, while drilldown keeps parent template and roles', async () => {
  const { isVisualTopicSwitch, buildPrompt } = await import('../src/visual-planner.mjs');
  const currentVisual = {
    template: 'swimlane_role', kind: 'semantic', kindLabel: '投诉流程', title: '客户投诉处理流程',
    roles: [{ id: 'front', label: '一线客服', type: 'human' }, { id: 'qa', label: '质量主管', type: 'human' }],
    phases: [{ id: 'p1', label: '受理' }, { id: 'p2', label: '复核' }],
    items: [{ label: '登记受理', role: 'front', stage: 'p1', kind: 'start' }, { label: '人工复核', role: 'qa', stage: 'p2', kind: 'process' }],
    path: ['客户投诉处理流程'], rootTitle: '客户投诉处理流程'
  };
  assert.equal(isVisualTopicSwitch('我们换个话题，聊聊组织变革', currentVisual), true);
  assert.equal(isVisualTopicSwitch('拆一下人工复核这个环节', currentVisual), false);
  assert.equal(isVisualTopicSwitch('它的风险是什么', currentVisual), false);

  const content = {
    action: 'drilldown', focus: '人工复核', template: 'swimlane_role', title: '人工复核细节',
    roles: [{ id: 'x', label: '发起人', type: 'human' }, { id: 'y', label: '处理人', type: 'human' }],
    phases: [{ id: 'p1', label: '核对' }, { id: 'p2', label: '研判' }, { id: 'p3', label: '确认' }],
    items: [
      { id: 's1', role: 'x', stage: 'p1', label: '证据核对', kind: 'process' },
      { id: 's2', role: 'y', stage: 'p2', label: '风险判断', kind: 'process' },
      { id: 's3', role: 'y', stage: 'p3', label: '方案确认', kind: 'process' }
    ],
    edges: [{ from: 's1', to: 's2' }, { from: 's2', to: 's3' }]
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({
    question: '先拆一下人工复核这个环节',
    answer: '人工复核先核对证据，再判断风险，最后确认处理方案。',
    currentVisual
  });
  assert.equal(scene.template, 'swimlane_role');
  assert.equal(scene.action, 'drilldown');
  assert.equal(scene.focus.label, '人工复核');
  assert.ok(scene.title.includes('人工复核'));
  assert.ok(scene.slots.roles.some(r => r.label === '一线客服' || r.label === '质量主管'));
  assert.ok(!scene.slots.roles.some(r => r.label === '发起人'));
  assert.equal(scene.slots.items[0].kind, 'start');
  assert.equal(scene.slots.items.at(-1).kind, 'end');
  assert.ok(scene.path.includes('人工复核'));

  const prompt = buildPrompt(shortlistTemplates('拆人工复核', '', '', '', { currentTemplate: 'swimlane_role' }), {
    hasCurrentVisual: true, drilldown: true, focusLabel: '人工复核', currentVisual
  });
  assert.match(prompt, /聚焦拆解模式/);
  assert.match(prompt, /人工复核/);
  assert.ok(!shortlistTemplates('画一个跨部门泳道流程', '客户提交订单，销售录入订单。').some(t => /^flow_swimlane/.test(t.id)));
});

test('plain follow-up keeps current diagram instead of redrawing', async () => {
  const currentVisual = { template: 'flow_h4', kind: 'flow', title: '客服 AI 试点', items: [{ label: '问题清洗' }, { label: '知识库' }], path: ['客服 AI 试点'] };
  const content = { template: 'flow_h3', title: '重画一张', items: [{ label: '问题清洗' }, { label: '知识库' }, { label: '灰度上线' }] };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({
    question: '这个方案的风险是什么？',
    answer: '主要风险是数据授权和知识库准确率，建议先小范围灰度。',
    currentVisual
  });
  assert.equal(scene.kind, 'none');
  assert.equal(scene.keep, true);
});

test('fallback never fabricates placeholder content', async () => {
  const planner = createVisualPlanner({
    config: baseConfig,
    fetchImpl: async () => ({ ok: false, status: 503, async json() { return {}; } })
  });
  const scene = await planner({ question: '帮我画个流程图', answer: '嗯嗯好的。', explicitDraw: true });
  assert.equal(scene, null);
});

test('intent classification picks the right chart family and forbids flow for strategy', async () => {
  const { classifyVisualIntent, intentAllowsTemplate } = await import('../src/visual-planner.mjs');
  const cases = [
    { q: '老板怎么推广AI？我想听听顶层设计', id: 'strategy', expect: ['strategy_house', 'bsc_strategy_map', 'cycle_flywheel6', 'product_roadmap'], forbid: ['flow_h4', 'flow_snake6', 'flow_swimlane6', 'swimlane_role'] },
    { q: '帮我画一个客户投诉处理流程，客服和主管要交接', id: 'process', expect: ['swimlane_role', 'swimlane_agent', 'service_blueprint', 'flow_h4'], forbid: [] },
    { q: '团队里张三和李四的画像、AI成熟度怎么样', id: 'persona', expect: ['persona_maturity_map'], forbid: ['flow_h4'] },
    { q: '画一个系统架构图，分接入层、服务层和数据层', id: 'architecture', expect: ['system_architecture'], forbid: ['flow_h4'] },
    { q: '用BCG矩阵对比一下这几个业务', id: 'matrix', expect: ['bcg_growth_share'], forbid: ['flow_h4'] },
    { q: '画一下客户从了解到复购的用户旅程图', id: 'journey', expect: ['user_journey_map'], forbid: ['flow_h4'] }
  ];
  for (const c of cases) {
    const intent = classifyVisualIntent(c.q, '');
    assert.equal(intent.id, c.id, c.q);
    const cands = shortlistTemplates(c.q, '一些背景说明内容，用于候选排序。', '', '', { intent });
    assert.ok(cands.length > 0, c.q);
    assert.ok(c.expect.some(id => cands.some(t => t.id === id)), `expected candidate for ${c.q}: ${c.expect}`);
    for (const id of c.forbid) assert.ok(!cands.some(t => t.id === id), `forbidden candidate ${id} for ${c.q}`);
    assert.equal(intentAllowsTemplate(intent, c.expect[0]), true, `${c.expect[0]} should be allowed`);
    if (c.forbid.length) assert.equal(intentAllowsTemplate(intent, c.forbid[0]), false, `${c.forbid[0]} should be rejected`);
    const prompt = buildPrompt(cands, { intent });
    assert.match(prompt, /意图判型/);
  }
});

test('strategy question is rejected if model mistakenly returns a flow chart', async () => {
  const wrongFlow = {
    action: 'new_topic', template: 'flow_h4', title: '老板推广AI的四步流程', kindLabel: '流程图',
    items: [{ label: '战略共识' }, { label: '场景试点' }, { label: '标杆复制' }, { label: '机制保障' }]
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(wrongFlow) });
  const scene = await planner({
    question: '老板怎么推广AI？这是一个顶层设计问题。',
    answer: '先统一战略共识，再选高频场景试点，做出标杆复制，最后用组织机制和培训保障规模化推广。'
  });
  assert.ok(scene);
  assert.notEqual(scene.kind, 'flow');
  assert.ok(!/^flow_/.test(scene.template || ''));
});

test('real process question can still use flow or swimlane', async () => {
  const content = {
    action: 'new_topic', template: 'flow_h4', title: '投诉处理流程', kindLabel: '流程步骤',
    items: [{ label: '登记受理' }, { label: '分级处理' }, { label: '人工复核' }, { label: '回访归档' }]
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(content) });
  const scene = await planner({
    question: '帮我画一个客户投诉处理流程的步骤图。',
    answer: '客户投诉处理步骤是登记受理、分级处理、人工复核和回访归档。',
    explicitDraw: true
  });
  assert.equal(scene.kind, 'flow');
  assert.equal(scene.template, 'flow_h4');
});


test('technical detail questions such as Agent Harness never become Balanced Scorecard', async () => {
  const questions = [
    '我们讨论一下 Agent Harness 的治理框架',
    '帮我讲讲 Agent Harness 的细节',
    'Agent Harness 有哪些核心机制',
    '什么是上下文工程和工具调用'
  ];
  for (const q of questions) {
    const intent = classifyVisualIntent(q);
    assert.equal(intent.id, 'concept');
    const ids = shortlistTemplates(q, 'Agent Harness 包含循环调度、工具执行、上下文管理、权限沙箱和评测观测。').map(t => t.id);
    assert.ok(ids.some(id => ['ai_agent_architecture', 'concept_map6', 'mind_right5'].includes(id)));
    assert.ok(!ids.includes('bsc_strategy_map'));
    assert.ok(!ids.includes('strategy_house'));
  }

  const wrongBsc = {
    template: 'bsc_strategy_map', title: '平衡计分卡战略地图',
    blocks: { rows: [{ label: '财务', detail: '增长' }, { label: '客户', detail: '满意' }, { label: '内部流程', detail: '效率' }, { label: '学习与成长', detail: '能力' }] }
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(wrongBsc) });
  const rejected = await planner({
    question: '我们讨论一下 Agent Harness 的治理框架',
    answer: 'Agent Harness 的治理涉及循环调度、工具权限、上下文管理和评测观测。'
  });
  assert.ok(!rejected || rejected.template !== 'bsc_strategy_map');
  const strategyRejected = await createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(wrongBsc) })({
    question: '老板想推广AI，治理框架怎么搭',
    answer: '用战略屋把愿景、支柱和数据底座搭起来。'
  });
  assert.ok(!strategyRejected || strategyRejected.template !== 'bsc_strategy_map');

  const archPlanner = createVisualPlanner({
    config: baseConfig,
    fetchImpl: mockFetch({
      action: 'new_topic', template: 'ai_agent_architecture', title: 'Agent Harness 运行闭环', kindLabel: '架构',
      items: [{ label: '模型调用', detail: '请求与响应处理' }, { label: '工具执行', detail: '外部工具调用' }, { label: '上下文管理', detail: '状态与记忆' }, { label: '权限控制', detail: '访问策略与鉴权' }, { label: '评测', detail: '运行质量评估' }]
    })
  });
  const archScene = await archPlanner({ question: '帮我讲讲 Agent Harness 的细节', answer: 'Agent Harness 把模型调用、工具执行、上下文管理、权限控制和评测串成可观测的运行闭环。' });
  assert.ok(archScene);
  assert.equal(archScene.template, 'ai_agent_architecture');
  assert.ok(archScene.slots.blocks.layers.length >= 5);

  const explicit = createVisualPlanner({
    config: baseConfig,
    fetchImpl: mockFetch({
      template: 'bsc_strategy_map', title: '年度战略地图',
      blocks: { rows: [{ label: '财务', detail: '营收增长' }, { label: '客户', detail: '满意度' }, { label: '内部流程', detail: '交付效率' }, { label: '学习与成长', detail: 'AI能力' }] }
    })
  });
  const named = await explicit({ question: '帮我用平衡计分卡画年度战略地图', answer: '财务、客户、内部流程、学习与成长四个层面。', explicitDraw: true });
  assert.ok(named && named.template === 'bsc_strategy_map');
});


test('ontology questions use concept maps and never user journey map', async () => {
  for (const q of ['什么是本体论', '帮我讲讲本体论和知识图谱的区别', '本体论在AI里怎么用']) {
    const intent = classifyVisualIntent(q);
    assert.equal(intent.id, 'concept');
    const ids = shortlistTemplates(q, '本体论研究概念、实体、属性与关系，是知识表示和语义网络的基础。').map(t => t.id);
    assert.ok(ids.some(id => ['concept_map6', 'mind_right5', 'tree_root4', 'arch_layers4'].includes(id)));
    assert.ok(!ids.includes('user_journey_map'));
  }
  const wrongJourney = {
    template: 'user_journey_map', title: '用户旅程', kindLabel: '旅程图',
    blocks: { stages: ['认知', '探索', '使用'], rows: { r0: ['了解', '尝试', '习惯'] } }
  };
  const planner = createVisualPlanner({ config: baseConfig, fetchImpl: mockFetch(wrongJourney) });
  const scene = await planner({ question: '什么是本体论', answer: '本体论研究概念、实体、属性与关系，是知识表示的基础。' });
  assert.ok(!scene || scene.template !== 'user_journey_map');

  const earlyConcept = createVisualPlanner({
    config: baseConfig,
    fetchImpl: mockFetch({
      action: 'new_topic', template: 'concept_map6', title: '本体论：世界构成研究', kindLabel: '概念',
      items: [{ label: '存在' }, { label: '实体' }, { label: '属性' }, { label: '关系' }, { label: '知识表示' }, { label: '语义网络' }]
    })
  });
  const early = await earlyConcept({ question: '什么是本体论', answer: '本体论是研究世界由什么构成' });
  assert.ok(early);
  assert.equal(early.template, 'concept_map6');
});

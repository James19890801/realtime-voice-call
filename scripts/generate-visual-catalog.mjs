import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const templates = [];

function add(id, family, name, desc, count, params = {}, hint = '') {
  templates.push({ id, family, name, desc, count, params, hint });
}

// flow: 24
for (const n of [2, 3, 4, 5]) add(`flow_h${n}`, 'flow', `横向${n}步流程`, '从左到右线性推进', n, { layout: 'h', n });
for (const n of [2, 3, 4, 5]) add(`flow_v${n}`, 'flow', `纵向${n}步流程`, '从上到下线性推进', n, { layout: 'v', n });
for (const n of [4, 5, 6, 7]) add(`flow_snake${n}`, 'flow', `折返${n}步流程`, '蛇形折返流程', n, { layout: 'snake', n });
for (const n of [3, 4, 5]) add(`flow_branch${n}`, 'flow', `分支${n}节点`, '一个起点分出多条路径', n, { layout: 'branch', n });
for (const n of [3, 4]) add(`flow_merge${n}`, 'flow', `汇聚${n}节点`, '多条路径汇合到结果', n, { layout: 'merge', n });
for (const n of [3, 4, 5]) add(`flow_loop${n}`, 'flow', `反馈闭环${n}步`, '带回流箭头的流程', n, { layout: 'loop', n });
for (const n of [3, 4]) add(`flow_pipeline${n}`, 'flow', `管道流水线${n}段`, '箭头管道连续推进', n, { layout: 'pipeline', n });
for (const n of [4, 6]) add(`flow_swimlane${n}`, 'flow', `泳道协同${n}节点`, '双泳道交错协同', n, { layout: 'swimlane', n, lanes: 2 });

// cycle: 12
for (const n of [3, 4, 5, 6, 7, 8]) add(`cycle_ring${n}`, 'cycle', `环形${n}要素`, '首尾相接的循环闭环', n, { layout: 'ring', n });
for (const n of [4, 6]) add(`cycle_hub${n}`, 'cycle', `中心飞轮${n}要素`, '中心驱动外围循环', n, { layout: 'hub', n });
for (const n of [4, 6]) add(`cycle_double${n}`, 'cycle', `双环联动${n}节点`, '两个闭环相互驱动', n, { layout: 'double', n });
for (const n of [5, 6]) add(`cycle_flywheel${n}`, 'cycle', `飞轮加速${n}步`, '连续增强的飞轮', n, { layout: 'flywheel', n });

// hierarchy: 16
for (const n of [3, 4, 5]) add(`tree_root${n}`, 'hierarchy', `主题树${n}节点`, '一个主题向下展开', n, { layout: 'tree2', n });
for (const n of [5, 7, 9]) add(`tree_deep${n}`, 'hierarchy', `三层拆解${n}节点`, '主题→分支→要点三层结构', n, { layout: 'tree3', n, levels: n === 5 ? [1, 2, 2] : n === 7 ? [1, 2, 4] : [1, 3, 5] });
for (const n of [5, 7]) add(`tree_org${n}`, 'hierarchy', `组织架构${n}节点`, '上下级汇报结构', n, { layout: 'org', n, levels: n === 5 ? [1, 2, 2] : [1, 2, 4] });
for (const n of [4, 5, 6]) add(`tree_issue${n}`, 'hierarchy', `议题树${n}节点`, '左侧议题向右拆解', n, { layout: 'issue', n });
for (const n of [3, 4, 5]) add(`tree_bracket${n}`, 'hierarchy', `括号分组${n}节点`, '左侧总纲由括号归类', n, { layout: 'bracket', n });
for (const n of [4, 6]) add(`tree_fishbone${n}`, 'hierarchy', `鱼骨归因${n}因素`, '结果在右，因素在骨', n, { layout: 'fishbone', n });

// architecture: 16
for (const n of [2, 3, 4, 5]) add(`arch_layers${n}`, 'architecture', `分层架构${n}层`, '从上到下分层架构', n, { layout: 'layers', n });
for (const n of [5, 7]) add(`arch_hub${n}`, 'architecture', `中心平台${n}模块`, '中心平台连接周边模块', n, { layout: 'hub', n });
for (const n of [4, 5]) add(`arch_pipeline${n}`, 'architecture', `数据管道${n}段`, '数据从采集到应用', n, { layout: 'pipeline', n });
for (const n of [5, 7]) add(`arch_platform${n}`, 'architecture', `平台架构${n}模块`, '入口层、能力层、数据层', n, { layout: 'platform', n, levels: n === 5 ? [1, 3, 1] : [1, 3, 3] });
for (const n of [5, 7]) add(`arch_micro${n}`, 'architecture', `微服务矩阵${n}模块`, '网关加服务模块网格', n, { layout: 'micro', n, levels: n === 5 ? [1, 4] : [1, 6] });
for (const n of [4, 5]) add(`arch_mesh${n}`, 'architecture', `服务网格${n}节点`, '节点之间互联互通', n, { layout: 'mesh', n });
for (const n of [4]) add(`arch_gateway${n}`, 'architecture', `网关链路${n}节点`, '入口→服务→数据', n, { layout: 'gateway', n, levels: [1, 2, 1] });
for (const n of [4]) add(`arch_sidecar${n}`, 'architecture', `主控加挂件${n}节点`, '主服务连接三个挂件', n, { layout: 'sidecar', n });

// matrix: 14
add('matrix_quad', 'matrix', '四象限', '四格矩阵', 4, { layout: 'quad', n: 4 });
add('matrix_quad_axes', 'matrix', '坐标四象限', '带横纵坐标的象限', 4, { layout: 'quad', n: 4, axes: true });
add('matrix_swot', 'matrix', 'SWOT 矩阵', '优势劣势机会威胁', 4, { layout: 'quad', n: 4, fixed: ['S', 'W', 'O', 'T'], tone: 'swot' });
add('matrix_eisenhower', 'matrix', '重要紧急矩阵', '按重要与紧急分级', 4, { layout: 'quad', n: 4, fixed: ['重要且紧急', '重要不紧急', '紧急不重要', '不紧急不重要'], axes: true, axisText: ['紧急', '重要'] });
add('matrix_impact', 'matrix', '影响工作量矩阵', '按影响与成本取舍', 4, { layout: 'quad', n: 4, axes: true, axisText: ['投入', '影响'] });
for (const [id, rows, cols] of [['matrix_grid2x3', 2, 3], ['matrix_grid3x2', 3, 2], ['matrix_grid2x4', 2, 4], ['matrix_grid3x3', 3, 3]]) {
  add(id, 'matrix', `评估网格${rows * cols}格`, `${rows}行${cols}列评估`, rows * cols, { layout: 'grid', n: rows * cols, rows, cols });
}
for (const n of [2, 3, 4]) add(`compare_cols${n}`, 'matrix', `方案并列${n}项`, `${n}个选项并列比较`, n, { layout: 'compare', n, cols: n });
for (const n of [3, 4]) add(`matrix_kanban${n}`, 'matrix', `看板${n}列`, '阶段列与卡片', n, { layout: 'kanban', n, cols: n });

// pyramid: 10
for (const n of [2, 3, 4, 5]) add(`pyramid_pyramid${n}`, 'pyramid', `${n}层金字塔`, '自上而下的层级结构', n, { layout: 'pyramid', n });
for (const n of [3, 4, 5]) add(`pyramid_funnel${n}`, 'pyramid', `${n}层漏斗`, '逐层筛选收敛', n, { layout: 'funnel', n });
add('pyramid_iceberg', 'pyramid', '冰山模型', '表象与水下深层原因', 4, { layout: 'iceberg', n: 4 });
for (const n of [5, 6]) add(`pyramid_house${n}`, 'pyramid', `战略屋${n}构件`, '屋顶、核心、支柱、地基', n, { layout: 'house', n });

// value_chain: 8
for (const n of [3, 4, 5]) add(`value_porter${n}`, 'value_chain', `价值链${n}环节`, '主活动逐环增值', n, { layout: 'porter', n });
for (const n of [4, 6]) add(`value_flywheel${n}`, 'value_chain', `价值飞轮${n}环`, '环节相互增强', n, { layout: 'flywheel', n });
for (const n of [3, 4, 5]) add(`value_stairs${n}`, 'value_chain', `价值阶梯${n}级`, '拾级而上的价值进阶', n, { layout: 'stairs', n });

// mind_map: 10
for (const n of [3, 4, 5, 6]) add(`mind_right${n}`, 'mind_map', `向右导图${n}支`, '中心主题向右展开', n, { layout: 'right', n });
for (const n of [3, 4]) add(`mind_left${n}`, 'mind_map', `向左导图${n}支`, '中心主题向左展开', n, { layout: 'left', n });
for (const n of [4, 6, 8]) add(`mind_radial${n}`, 'mind_map', `放射导图${n}支`, '围绕中心放射展开', n, { layout: 'radial', n });
add('mind_bubble', 'mind_map', '气泡导图', '四个气泡围绕中心', 4, { layout: 'bubble', n: 4 });

// metrics: 14
for (const n of [3, 4, 5]) add(`metrics_bars${n}`, 'metrics', `横向指标${n}项`, '进度条对比数据', n, { layout: 'bars', n }, 'items[].value=0-100, display=显示文本');
for (const n of [3, 4]) add(`metrics_progress${n}`, 'metrics', `进度清单${n}项`, '带百分比的进度清单', n, { layout: 'progress', n }, 'items[].value=0-100, display=显示文本');
for (const n of [2, 3, 4]) add(`metrics_kpi${n}`, 'metrics', `KPI 卡片${n}项`, '关键数字卡片', n, { layout: 'kpi', n }, 'items[].value=0-100, display=显示文本');
for (const n of [3, 4]) add(`metrics_donut${n}`, 'metrics', `占比环图${n}项`, '环形占比与图例', n, { layout: 'donut', n }, 'items[].value=0-100, display=显示文本');
add('metrics_score', 'metrics', '评分卡', '三项评分', 3, { layout: 'score', n: 3 }, 'items[].value=0-100, display=显示文本');
add('metrics_waterfall', 'metrics', '变化瀑布', '三项变化拆解', 3, { layout: 'waterfall', n: 3 }, 'items[].value=0-100, display=显示文本');
add('metrics_gauge', 'metrics', '双仪表盘', '两项核心读数', 2, { layout: 'gauge', n: 2 }, 'items[].value=0-100, display=显示文本');
add('metrics_funnel', 'metrics', '转化漏斗', '四层转化率', 4, { layout: 'funnel', n: 4 }, 'items[].value=0-100, display=显示文本');

// timeline: 10
for (const n of [3, 4, 5]) add(`time_h${n}`, 'timeline', `时间轴${n}节点`, '横向里程碑时间线', n, { layout: 'h', n });
for (const n of [3, 4]) add(`time_v${n}`, 'timeline', `纵向时间轴${n}节点`, '自上而下的阶段', n, { layout: 'v', n });
for (const n of [3, 4]) add(`time_roadmap${n}`, 'timeline', `路线图${n}阶段`, '阶段路线推进', n, { layout: 'roadmap', n });
for (const n of [3, 4, 5]) add(`time_gantt${n}`, 'timeline', `甘特排期${n}项`, '任务排期条', n, { layout: 'gantt', n });

// problem: 10
for (const n of [3, 4, 5]) add(`problem_whys${n}`, 'problem', `${n}个为什么`, '纵向追问根因', n, { layout: 'whys', n });
for (const n of [4, 6]) add(`problem_cause${n}`, 'problem', `原因归类${n}项`, '原因卡片归类', n, { layout: 'cause', n });
for (const n of [3, 4]) add(`problem_root${n}`, 'problem', `根因树${n}节点`, '现象到根因拆解', n, { layout: 'root', n });
for (const n of [4, 6]) add(`problem_fish${n}`, 'problem', `鱼骨图${n}骨`, '要因鱼骨分析', n, { layout: 'fishbone', n });
add('problem_solution', 'problem', '问题到方案', '问题→方案→结果', 3, { layout: 'solution', n: 3 });

// compare: 8
add('compare_proscons', 'compare', '优劣对照', '正反两面并列', 2, { layout: 'proscons', n: 2 });
for (const n of [3, 4, 5]) add(`compare_table${n}`, 'compare', `${n}列对照表`, '多列对照', n, { layout: 'table', n, cols: n });
for (const n of [2, 3]) add(`compare_beforeafter${n}`, 'compare', `前后对比${n}阶段`, '变化前后对照', n, { layout: 'beforeafter', n });
for (const n of [2, 3]) add(`compare_options${n}`, 'compare', `方案卡${n}项`, '候选方案卡片', n, { layout: 'options', n });

// decision: 8
for (const n of [3, 4]) add(`decision_tree${n}`, 'decision', `决策分支${n}项`, '判断问题与方案分支', n, { layout: 'tree', n });
for (const n of [3, 4, 5]) add(`decision_check${n}`, 'decision', `检查清单${n}项`, '带勾选标记的执行清单', n, { layout: 'checklist', n });
for (const n of [3, 4]) add(`decision_gate${n}`, 'decision', `阶段关口${n}阶段`, '阶段与评审门', n, { layout: 'stagegate', n });
add('decision_score', 'decision', '方案评分', '三项候选评分', 3, { layout: 'scorecard', n: 3 }, 'items[].value=0-100, display=显示文本');

// concept: 12
for (const n of [3, 4, 5, 6]) add(`concept_map${n}`, 'concept', `概念图谱${n}节点`, '概念之间相互关联', n, { layout: 'map', n });
for (const n of [4, 6]) add(`concept_ring${n}`, 'concept', `概念环${n}节点`, '围绕主题的关联环', n, { layout: 'ring', n });
for (const n of [3, 4, 5]) add(`concept_spectrum${n}`, 'concept', `光谱轴${n}点`, '从一端到另一端的谱系', n, { layout: 'spectrum', n });
add('concept_balance', 'concept', '平衡对照', '两侧力量或因素平衡', 2, { layout: 'balance', n: 2 });
for (const n of [3, 4]) add(`concept_ipo${n}`, 'concept', `输入处理输出${n}段`, '输入→处理→输出', n, { layout: 'ipo', n });

// semantic consulting / domain frameworks (fixed scaffolds, model fills details)
function sem(id, name, category, layout, hint, skeleton, keywords, extra = {}) {
  templates.push({ id, family: 'semantic', name, desc: hint, count: 0, params: { semantic: true, layout, category, ...extra }, hint, skeleton, keywords });
}
const cells = (...labels) => labels.map((label, i) => ({ id: 'c' + i, label }));
const levels = (...labels) => labels.map((label, i) => ({ id: 'l' + i, label }));

sem('lean_house_tps', '丰田精益屋 TPS', 'strategy', 'house',
  'blocks:roof,pillars[2],foundation[4],center,annotations[2]',
  { roof:{id:'roof',label:'QCDSM 客户价值',detail:'质量·成本·交期·安全·士气'}, pillars:[{id:'jit',label:'准时化 JIT',detail:'节拍·连续流·拉动看板'},{id:'jidoka',label:'自働化 Jidoka',detail:'异常停机·安灯·人机分离'}], center:{id:'people',label:'人·团队',detail:'尊重与全员参与'}, foundation:[{id:'f1',label:'5S/目视化',detail:'现场基础'},{id:'f2',label:'标准作业',detail:'可复现基准'},{id:'f3',label:'均衡化',detail:'平抑波动'},{id:'f4',label:'持续改善',detail:'Kaizen/PDCA'}], annotations:['消除七大浪费','PDCA 循环'] },
  ['精益屋','丰田','TPS','精益生产','自働化','JIT','Jidoka','Kaizen']);
sem('strategy_house', '战略屋', 'strategy', 'house',
  'blocks:roof,pillars[2-4],foundation[1-3],center',
  { roof:{id:'roof',label:'客户价值目标',detail:'客户价值与增长目标'}, pillars:[{id:'p1',label:'产品能力'},{id:'p2',label:'渠道能力'},{id:'p3',label:'组织能力'},{id:'p4',label:'交付能力'}], center:{id:'core',label:'差异化核心'}, foundation:[{id:'f1',label:'数据底座'},{id:'f2',label:'流程机制'}], annotations:[] }, ['战略屋','战略大厦','房屋模型']);
sem('bsc_strategy_map', '平衡计分卡战略地图', 'strategy', 'layered',
  'blocks:layers[财务,客户,内部流程,学习成长]',
  { orientation:'rows', rows:levels('财务','客户','内部流程','学习与成长') }, ['平衡计分卡','BSC','战略地图']);
sem('porter_five_forces', '波特五力', 'strategy', 'forces',
  'blocks:center,top,bottom,left,right',
  { center:{id:'center',label:'现有竞争'}, top:{id:'top',label:'新进入者'}, bottom:{id:'bottom',label:'替代品'}, left:{id:'left',label:'供应商'}, right:{id:'right',label:'购买方'} }, ['波特五力','五力模型','五力分析']);
sem('porter_value_chain_full', '波特价值链', 'strategy', 'valuechain',
  'blocks:support[1-4],primary[2-5],margin',
  { support:['人力','财务','IT','组织'], primary:['研发','生产','销售','服务'], margin:'利润' }, ['价值链','波特价值链']);
sem('bcg_growth_share', 'BCG 波士顿矩阵', 'strategy', 'matrix2',
  'blocks:cells[明星,问号,现金牛,瘦狗]',
  { xLabel:'相对市场份额（高 ← → 低）', yLabel:'市场增长率（低 ↑ 高）', cells:[{id:'star',label:'明星'},{id:'question',label:'问号'},{id:'cash',label:'现金牛'},{id:'dog',label:'瘦狗'}] }, ['BCG','波士顿矩阵','增长份额','明星','现金牛','瘦狗']);
sem('ge_mckinsey_9box', 'GE 麦肯锡九宫格', 'strategy', 'matrix3',
  'blocks:cells[9]',
  { xLabel:'竞争实力', yLabel:'行业吸引力', cols:3, rows:3, cells:[{id:'g0',label:'投资/增长'},{id:'g1',label:'选择性投资'},{id:'g2',label:'选择性收获'},{id:'g3',label:'选择性增长'},{id:'g4',label:'维持/选择性'},{id:'g5',label:'收获/退出'},{id:'g6',label:'维持/退出'},{id:'g7',label:'收获/退出'},{id:'g8',label:'退出'}] }, ['GE矩阵','九宫格','麦肯锡矩阵']);
sem('ansoff_matrix', '安索夫矩阵', 'strategy', 'matrix2',
  'blocks:cells[4]',
  { xLabel:'产品（现有 → 新）', yLabel:'市场（现有 → 新）', cells:[{id:'a0',label:'市场开发'},{id:'a1',label:'多元化'},{id:'a2',label:'市场渗透'},{id:'a3',label:'产品开发'}] }, ['安索夫','市场渗透','多元化']);
sem('swot_matrix', 'SWOT 矩阵', 'strategy', 'matrix2',
  'blocks:cells[优势,劣势,机会,威胁]',
  { cells:[{id:'s',label:'优势 S'},{id:'w',label:'劣势 W'},{id:'o',label:'机会 O'},{id:'t',label:'威胁 T'}] }, ['SWOT','优势','劣势','机会','威胁']);
sem('tows_matrix', 'TOWS 交叉策略', 'strategy', 'matrix2',
  'blocks:cells[SO,WO,ST,WT]',
  { cells:[{id:'so',label:'SO 增长型'},{id:'wo',label:'WO 扭转型'},{id:'st',label:'ST 多元化'},{id:'wt',label:'WT 防御型'}] }, ['TOWS','交叉策略']);
sem('pestel', 'PESTEL 分析', 'strategy', 'grid',
  'blocks:cells[6]',
  { cols:2, cells:cells('政治','经济','社会','技术','环境','法律') }, ['PEST','PESTEL','宏观环境']);
sem('mckinsey_7s', '麦肯锡 7S', 'strategy', 'network',
  'blocks:center,spokes[6]',
  { center:{id:'center',label:'共享价值观'}, spokes:[{id:'strategy',label:'战略'},{id:'structure',label:'结构'},{id:'systems',label:'制度'},{id:'style',label:'风格'},{id:'staff',label:'员工'},{id:'skills',label:'技能'}] }, ['7S','麦肯锡7S']);
sem('blue_ocean_errc', '蓝海 ERRC 四动作', 'strategy', 'grid',
  'blocks:cells[剔除,减少,增加,创造]',
  { cols:2, cells:cells('剔除','减少','增加','创造') }, ['蓝海','ERRC','四动作']);
sem('vrio', 'VRIO 资源评估', 'strategy', 'grid',
  'blocks:cells[价值,稀缺,难以模仿,组织]',
  { cols:2, cells:cells('价值','稀缺','难以模仿','组织') }, ['VRIO']);
sem('three_c', '3C 分析', 'strategy', 'grid',
  'blocks:cells[顾客,竞争者,企业]',
  { cols:3, cells:cells('顾客','竞争者','企业') }, ['3C']);
sem('four_p', '4P 营销组合', 'strategy', 'grid',
  'blocks:cells[产品,价格,渠道,促销]',
  { cols:2, cells:cells('产品','价格','渠道','促销') }, ['4P','营销组合']);
sem('business_model_canvas', '商业模式画布', 'strategy', 'canvas',
  'blocks:cells[9]',
  { cols:3, cells:cells('客户细分','价值主张','渠道通路','客户关系','收入来源','核心资源','关键业务','重要伙伴','成本结构') }, ['商业模式画布','BMC','商业画布']);
sem('lean_canvas', '精益画布', 'strategy', 'canvas',
  'blocks:cells[9]',
  { cols:3, cells:cells('问题','解决方案','关键指标','独特价值','门槛优势','渠道','客户细分','成本结构','收入来源') }, ['精益画布','Lean Canvas']);
sem('value_proposition_canvas', '价值主张画布', 'strategy', 'vpc',
  'blocks:left[任务,痛点,收益],right[产品,止痛,增益]',
  { left:[{id:'jobs',label:'客户任务'},{id:'pains',label:'客户痛点'},{id:'gains',label:'客户收益'}], right:[{id:'products',label:'产品服务'},{id:'painRelievers',label:'止痛方案'},{id:'gainCreators',label:'增益方案'}] }, ['价值主张画布','VPC']);
sem('value_stream_current', '价值流现状图', 'lean', 'vsm',
  'blocks:steps[2-5],summary',
  { kind:'current' }, ['价值流','VSM','现状图','当前状态']);
sem('value_stream_future', '价值流未来图', 'lean', 'vsm',
  'blocks:steps[2-5],summary',
  { kind:'future' }, ['价值流未来','未来状态图','VSM未来']);
sem('a3_problem_solving', 'A3 问题解决', 'lean', 'a3',
  'blocks:sections[背景,现状,目标,根因,对策,计划,跟踪]',
  { sections:[{id:'bg',label:'背景'},{id:'current',label:'现状'},{id:'target',label:'目标'},{id:'root',label:'根因'},{id:'counter',label:'对策'},{id:'plan',label:'计划'},{id:'follow',label:'跟踪'}] }, ['A3','A3报告','问题解决']);
sem('pdca_cycle', 'PDCA 循环', 'lean', 'cycle',
  'blocks:steps[计划P,执行D,检查C,处理A],center',
  { steps:[{id:'p',label:'计划 P'},{id:'d',label:'执行 D'},{id:'c',label:'检查 C'},{id:'a',label:'处理 A'}], center:'持续改善' }, ['PDCA','戴明环']);
sem('dmaic_cycle', 'DMAIC 改进', 'lean', 'cycle',
  'blocks:steps[5],center',
  { steps:[{id:'d',label:'定义 D'},{id:'m',label:'测量 M'},{id:'a',label:'分析 A'},{id:'i',label:'改进 I'},{id:'c',label:'控制 C'}], center:'六西格玛改进' }, ['DMAIC','六西格玛']);
sem('eight_wastes', '八大浪费', 'lean', 'grid',
  'blocks:cells[8]',
  { cols:2, cells:cells('过量生产','等待','搬运','过度加工','库存','动作','不良','未被利用的才能') }, ['八大浪费','七大浪费','浪费']);
sem('five_s_workplace', '5S 现场管理', 'lean', 'cycle',
  'blocks:steps[整理,整顿,清扫,清洁,素养],center',
  { steps:[{id:'s1',label:'整理'},{id:'s2',label:'整顿'},{id:'s3',label:'清扫'},{id:'s4',label:'清洁'},{id:'s5',label:'素养'}], center:'5S 现场基础' }, ['5S','整理','整顿','清扫','清洁','素养']);
sem('swimlane_role', '角色泳道流程', 'process', 'swimlane',
  'roles[2-5],phases[2-4],items[3-8],edges',
  { variant:'role', maxRoles:5, maxSteps:8 }, ['泳道','角色流程','跨部门流程','审批流','工单流程','服务流程','协作流程']);
sem('swimlane_agent', 'Agent 协同泳道', 'process', 'swimlane',
  'roles[2-5 含 agent],phases[2-4],items[3-8],edges',
  { variant:'agent', maxRoles:5, maxSteps:8 }, ['Agent','智能体','数字员工','AI流程','人机协同']);
sem('persona_maturity_map', '人员画像分布图', 'people', 'persona',
  'blocks:people[name,role,avatar,maturity,contact,tag]',
  { yAxis:'AI 成熟度', xAxis:'首次接触 → 长期合作', quadrants:['高潜新锐','标杆引领','待评估 · 探索','深耕同行'] },
  ['人员画像','人物画像','人员情况','人员背景','团队画像','AI成熟度','成员画像','人才盘点','干系人','合作方画像','团队分布']);
sem('service_blueprint', '服务蓝图', 'process', 'swimlane',
  'roles[客户,前台,后台,支持],phases[2-4],items,edges',
  { variant:'blueprint', maxRoles:4, maxSteps:7, fixedRoles:['客户','前台','后台','支持'], fixedTypes:['human','human','human','system'] }, ['服务蓝图','蓝图']);
sem('apqc_process_architecture', 'APQC 流程分类框架', 'process', 'process_map',
  'blocks:layers[L1,L2,L3,L4]',
  { levels:levels('L1 流程类别','L2 流程组','L3 流程','L4 活动') }, ['APQC','PCF','流程分类框架']);
sem('huawei_process_architecture', '华为流程架构', 'process', 'process_map',
  'blocks:layers[L1,L2,L3,L4]',
  { levels:levels('L1 流程分类','L2 流程组','L3 流程','L4 子流程/活动'), e2e:'端到端主干流程' }, ['华为流程','流程架构','L1流程','L2流程','L3流程','L4流程','IPD']);
sem('sipoc', 'SIPOC 流程地图', 'process', 'sipoc',
  'blocks:columns[供应商S,输入I,流程P,输出O,客户C]',
  { columns:[{id:'s',label:'供应商 S'},{id:'i',label:'输入 I'},{id:'p',label:'流程 P'},{id:'o',label:'输出 O'},{id:'c',label:'客户 C'}] }, ['SIPOC','流程地图']);
sem('raci_matrix', 'RACI 责任矩阵', 'process', 'raci',
  'blocks:roles,activities',
  { marks:['R','A','C','I'] }, ['RACI','责任矩阵','职责矩阵']);
sem('process_mining_flow', '流程挖掘闭环', 'process', 'pipeline',
  'blocks:steps[事件日志,流程模型,瓶颈识别,改进方案,持续监控]',
  { steps:['事件日志','流程模型','瓶颈识别','改进方案','持续监控'] }, ['流程挖掘','事件日志','流程模型']);
sem('issue_tree_mece', 'MECE 议题树', 'process', 'tree',
  'blocks:root,branches[2-4],children',
  { root:'核心议题', roleLabels:['根问题','一级议题','证据/动作'] }, ['议题树','问题树','MECE','麦肯锡','金字塔']);
sem('enterprise_architecture_4a', '企业架构 4A', 'architecture', 'layered',
  'blocks:layers[业务,应用,数据,技术]',
  { orientation:'rows', rows:levels('业务架构','应用架构','数据架构','技术架构') }, ['4A','企业架构','TOGAF','业务架构']);
sem('system_architecture', '系统架构', 'architecture', 'layered',
  'blocks:layers[接入,应用,领域服务,数据与基础设施]',
  { orientation:'rows', rows:levels('接入层','应用层','领域服务层','数据与基础设施层') }, ['系统架构','技术架构','分层架构','微服务架构']);
sem('product_architecture', '产品架构', 'architecture', 'layered',
  'blocks:layers[用户,场景,功能,能力,数据与平台]',
  { orientation:'rows', rows:levels('用户层','场景层','功能层','能力层','数据与平台层') }, ['产品架构','产品分层','产品蓝图']);
sem('data_architecture', '数据架构', 'architecture', 'layered',
  'blocks:layers[数据源,采集,存储,治理,服务]',
  { orientation:'rows', rows:levels('数据源','采集与集成','存储与计算','治理与安全','数据服务') }, ['数据架构','数据平台']);
sem('ai_agent_architecture', 'Agent 架构', 'architecture', 'layered',
  'blocks:layers[入口,编排,Agent执行单元,工具知识,模型数据]',
  { orientation:'rows', rows:levels('交互入口','编排与规划','Agent 执行单元','工具与知识','模型与数据') }, ['Agent架构','智能体架构','AI架构']);
sem('rag_pipeline', 'RAG 流程', 'architecture', 'pipeline',
  'blocks:steps[6-8]',
  { steps:['文档','清洗','切分','向量化','索引','检索','生成','评测'] }, ['RAG','检索增强','知识库流程']);
sem('product_capability_map', '产品能力地图', 'architecture', 'layered',
  'blocks:layers[产品,能力域,功能,数据集成]',
  { orientation:'rows', rows:levels('产品','能力域','功能/能力','数据与集成') }, ['能力地图','产品能力','功能地图']);
sem('user_journey_map', '用户旅程图', 'user', 'journey',
  'blocks:stages[3-5],rows[行为,触点,情绪,痛点,机会]',
  { rows:[{id:'action',label:'用户行为'},{id:'touch',label:'触点'},{id:'emotion',label:'情绪'},{id:'pain',label:'痛点'},{id:'opportunity',label:'机会'}] }, ['用户旅程','旅程图','客户旅程','用户地图']);
sem('product_roadmap', '产品路线图', 'user', 'roadmap',
  'blocks:phases[2-4]',
  {}, ['产品路线图','路线图','产品规划','里程碑']);
sem('north_star_metrics', '北极星指标树', 'user', 'tree',
  'blocks:root,branches,children',
  { root:'北极星指标', roleLabels:['北极星','一级驱动','二级指标'] }, ['北极星指标','指标树','增长模型']);
sem('aarrr_funnel', 'AARRR 漏斗', 'user', 'funnel',
  'blocks:stages[获客,激活,留存,收入,推荐]',
  { stages:['获客','激活','留存','收入','推荐'] }, ['AARRR','海盗指标','增长漏斗']);

if (templates.length < 100) throw new Error('catalog too small: ' + templates.length);
const ids = new Set();
for (const t of templates) {
  if (ids.has(t.id)) throw new Error('duplicate template id ' + t.id);
  ids.add(t.id);
}
const catalog = { version: 2, count: templates.length, families: [...new Set(templates.map(t => t.family))], templates };

const serverPath = resolve(root, 'server/src/visual-templates.mjs');
const miniPath = resolve(root, 'miniprogram/utils/visual-templates.js');
mkdirSync(dirname(serverPath), { recursive: true });
mkdirSync(dirname(miniPath), { recursive: true });
writeFileSync(serverPath, `// Generated by scripts/generate-visual-catalog.mjs; do not edit by hand.\nexport const VISUAL_TEMPLATES = ${JSON.stringify(catalog.templates, null, 2)};\nexport const VISUAL_CATALOG = ${JSON.stringify({ version: catalog.version, count: catalog.count, families: catalog.families }, null, 2)};\n`);
writeFileSync(miniPath, `// Generated by scripts/generate-visual-catalog.mjs; do not edit by hand.\nmodule.exports = ${JSON.stringify(catalog.templates)};\n`);
mkdirSync(resolve(root, 'shared'), { recursive: true });
writeFileSync(resolve(root, 'shared/visual-templates.json'), JSON.stringify(catalog, null, 2));
console.log('templates=' + templates.length, 'families=' + catalog.families.length);

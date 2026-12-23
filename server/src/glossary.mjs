const RAW_CONCEPTS = [
  {
    id: 'ai-agent',
    term: 'AI Agent',
    aliases: ['AI Agent', 'AI智能体', 'AI 智能体', '智能体', 'Agent'],
    category: 'AI 基础',
    definition: '能围绕目标自主规划步骤、调用工具并持续执行的 AI 系统。',
    analogy: '像一位会自己拆任务、找工具、交结果的数字同事。'
  },
  {
    id: 'llm',
    term: '大模型',
    aliases: ['大语言模型', '大模型', 'LLM'],
    category: 'AI 基础',
    definition: '在海量文本上训练、能理解并生成语言的模型，是多数 AI 应用的底座。',
    analogy: '像读过海量资料的通用大脑，需要业务知识和工作流程来约束。'
  },
  {
    id: 'prompt',
    term: '提示词',
    aliases: ['Prompt', '提示词'],
    category: 'AI 基础',
    definition: '给模型的任务说明与约束，决定它看什么、怎么做、按什么标准输出。',
    analogy: '像给同事下工作指令：目标、边界和样例越清楚，结果越稳定。'
  },
  {
    id: 'token',
    term: 'Token',
    aliases: ['Token', '词元'],
    category: 'AI 基础',
    definition: '模型处理文本的最小计量单位，影响上下文长度、响应速度和调用成本。',
    analogy: '像按颗粒计费的信息单位，中文通常一个字约对应 1 到 2 个 token。'
  },
  {
    id: 'context-window',
    term: '上下文窗口',
    aliases: ['上下文窗口', 'Context Window'],
    category: 'AI 基础',
    definition: '模型单次能同时读取的 token 总量，包括指令、历史和资料。',
    analogy: '像模型的工作台面，台面越大，能同时摊开的资料越多。'
  },
  {
    id: 'rag',
    term: 'RAG',
    aliases: ['检索增强生成', 'RAG'],
    category: 'AI 技术',
    definition: '先检索外部知识，再把相关片段交给模型生成答案，降低幻觉并让答案可溯源。',
    analogy: '像开卷考试：先翻到对的资料页，再组织答案。'
  },
  {
    id: 'embedding',
    term: 'Embedding',
    aliases: ['Embedding', '向量化', '语义向量'],
    category: 'AI 技术',
    definition: '把文本映射为向量，用语义相似度做检索、聚类和推荐。',
    analogy: '像把每句话放进语义地图的坐标里，意思越近距离越近。'
  },
  {
    id: 'fine-tuning',
    term: '微调',
    aliases: ['Fine-tuning', '微调'],
    category: 'AI 技术',
    definition: '用特定领域数据继续训练模型，让它更贴合业务语气、格式或判断标准。',
    analogy: '像在通识教育之后做岗位实训。'
  },
  {
    id: 'lora',
    term: 'LoRA',
    aliases: ['LoRA'],
    category: 'AI 技术',
    definition: '一种低秩适配微调方法，只训练少量参数，成本低、易切换。',
    analogy: '像给通用模型加一块可插拔的专业技能模块。'
  },
  {
    id: 'sft',
    term: 'SFT',
    aliases: ['SFT', '监督微调'],
    category: 'AI 技术',
    definition: '用人工标注的输入输出样例训练模型，让它学会按示范完成任务。',
    analogy: '像给模型看大量标准答案范例，再让它照着练。'
  },
  {
    id: 'rlhf',
    term: 'RLHF',
    aliases: ['RLHF', '人类反馈强化学习'],
    category: 'AI 技术',
    definition: '用人类偏好反馈训练奖励模型，再优化模型输出更符合人的偏好。',
    analogy: '像请人给多个回答打分，让模型逐渐学会什么更有用、更合适。'
  },
  {
    id: 'dpo',
    term: 'DPO',
    aliases: ['DPO', '直接偏好优化'],
    category: 'AI 技术',
    definition: '直接用较好与较差的回答对训练模型，省去单独训练奖励模型的步骤。',
    analogy: '像直接拿成对的好坏案例做纠偏，流程比 RLHF 更短。'
  },
  {
    id: 'cot',
    term: '思维链',
    aliases: ['Chain of Thought', '思维链', 'CoT'],
    category: 'AI 技术',
    definition: '让模型分步推理再给结论的方法，可提升复杂问题表现，但会增加耗时。',
    analogy: '像要求先把解题步骤写出来，再报最终答案。'
  },
  {
    id: 'react',
    term: 'ReAct',
    aliases: ['ReAct'],
    category: 'AI 技术',
    definition: '让模型交替进行推理、行动与观察的 Agent 范式，边想边调用工具。',
    analogy: '像边查资料边调整方案的做事方式。'
  },
  {
    id: 'function-calling',
    term: '工具调用',
    aliases: ['Function Calling', '工具调用', '函数调用'],
    category: 'AI 技术',
    definition: '模型按结构化参数调用外部 API、数据库或业务系统的能力。',
    analogy: '像给模型配了一双手，能真正查数据、建任务、发指令。'
  },
  {
    id: 'mcp',
    term: 'MCP',
    aliases: ['Model Context Protocol', '模型上下文协议', 'MCP'],
    category: 'AI 技术',
    definition: '让 AI 应用以统一协议连接工具、数据源和服务的开放标准。',
    analogy: '像 AI 世界的 USB-C 接口，减少每个工具单独适配的成本。'
  },
  {
    id: 'multi-agent',
    term: '多智能体',
    aliases: ['Multi-Agent', '多智能体', '多 Agent'],
    category: 'AI 技术',
    definition: '多个各有分工的 Agent 协作完成复杂任务，可并行、可互相校验。',
    analogy: '像一支数字团队，有人规划、有人执行、有人复核。'
  },
  {
    id: 'memory',
    term: '长期记忆',
    aliases: ['长期记忆', 'Memory'],
    category: 'AI 能力',
    definition: '让 AI 跨会话保留用户偏好、事实和决策背景的机制。',
    analogy: '像一位记得你上一次聊到哪、在意什么的长期搭档。'
  },
  {
    id: 'hallucination',
    term: '幻觉',
    aliases: ['Hallucination', '幻觉'],
    category: 'AI 风险',
    definition: '模型生成看似合理但事实错误或无依据的内容。',
    analogy: '像过度自信地编了一个顺口的答案，关键事实要可溯源、可核验。'
  },
  {
    id: 'knowledge-graph',
    term: '知识图谱',
    aliases: ['Knowledge Graph', '知识图谱'],
    category: 'AI 技术',
    definition: '用实体和关系组织知识的结构化网络，支持关联查询与推理。',
    analogy: '像把知识点连成一张关系地图，而不只是堆一摞文档。'
  },
  {
    id: 'digital-employee',
    term: '数字员工',
    aliases: ['Digital Employee', '数字员工'],
    category: 'AI 应用',
    definition: '在真实业务流程中承担岗位职责、可被管理和验收的 AI 助手。',
    analogy: '不是聊天机器人，而是有岗位、边界、工具和交付结果的数字同事。'
  },
  {
    id: 'vad',
    term: 'VAD',
    aliases: ['VAD', '语音活动检测'],
    category: '语音技术',
    definition: '判断一段音频里是否有人声、何时开始与结束的技术。',
    analogy: '像通话里的听觉门卫，决定什么时候开始听、何时判定说完。'
  },
  {
    id: 'asr',
    term: 'ASR',
    aliases: ['ASR', '语音识别'],
    category: '语音技术',
    definition: '把语音转成文字的技术。',
    analogy: '像实时速记员，把你说的话变成可处理的文本。'
  },
  {
    id: 'tts',
    term: 'TTS',
    aliases: ['TTS', '语音合成'],
    category: '语音技术',
    definition: '把文字转成自然语音的技术，可复刻音色与语气。',
    analogy: '像给文字配上一副稳定、可定制的嗓子。'
  },
  {
    id: 'ocr',
    term: 'OCR',
    aliases: ['OCR', '光学字符识别'],
    category: 'AI 技术',
    definition: '从图片或扫描件中识别文字的技术。',
    analogy: '像把照片里的字逐行读出来，变成可搜索、可编辑的文本。'
  },
  {
    id: 'workflow',
    term: '工作流',
    aliases: ['Workflow', '工作流'],
    category: '流程管理',
    definition: '把任务按触发条件、步骤和责任人编排成可重复执行的流程。',
    analogy: '像把一件事的标准做法画成轨道，让每一步自动流转。'
  },
  {
    id: 'api',
    term: 'API',
    aliases: ['应用程序接口', 'API'],
    category: '技术基础',
    definition: '系统之间按约定格式交换数据和调用能力的接口。',
    analogy: '像不同软件之间约定好的窗口和表单，按规则递资料、下指令。'
  },
  {
    id: 'benchmark',
    term: '评测集',
    aliases: ['Benchmark', '基准测试', '评测集'],
    category: 'AI 工程',
    definition: '用一组固定样例和指标衡量模型或 Agent 表现的测试集合。',
    analogy: '像给 AI 安排的统一考试，用来比较版本、发现退化。'
  },
  {
    id: 'prompt-injection',
    term: '提示词注入',
    aliases: ['Prompt Injection', '提示词注入'],
    category: 'AI 安全',
    definition: '攻击者在输入或外部内容中夹带指令，诱导模型偏离原任务或泄露信息。',
    analogy: '像有人在给同事的文件里塞了假指令条，必须把资料和指令分开。'
  },
  {
    id: 'guardrails',
    term: '安全护栏',
    aliases: ['Guardrails', '安全护栏', '护栏'],
    category: 'AI 安全',
    definition: '对模型输入、输出和工具调用设置的限制、校验与拦截机制。',
    analogy: '像给高速路加护栏，让 AI 在可控边界内发挥。'
  },
  {
    id: 'human-in-the-loop',
    term: '人在回路',
    aliases: ['Human-in-the-Loop', '人在回路', '人工复核'],
    category: 'AI 应用',
    definition: '在关键节点保留人工确认或复核，平衡自动化效率与风险控制。',
    analogy: '像自动流水线加一道质检岗，重要决定仍由人把关。'
  },
  {
    id: 'aigc',
    term: 'AIGC',
    aliases: ['生成式 AI', '生成式AI', 'AIGC'],
    category: 'AI 应用',
    definition: '由 AI 生成文字、图片、音频、视频等内容的技术与应用。',
    analogy: '像让模型不只理解内容，还能直接产出可用的新内容。'
  },
  {
    id: 'multimodal',
    term: '多模态',
    aliases: ['Multimodal', '多模态'],
    category: 'AI 基础',
    definition: '模型同时理解和生成文本、语音、图像、视频等多种信息形态。',
    analogy: '像既能看图、又能听声、还能读字的人，信息入口更多。'
  },
  {
    id: 'sop',
    term: 'SOP',
    aliases: ['SOP', '标准作业程序'],
    category: '流程管理',
    definition: '把一项工作的标准步骤、标准和负责人固化下来的操作规范。',
    analogy: '像让任何人都能按同一质量完成工作的说明书。'
  },
  {
    id: 'okr',
    term: 'OKR',
    aliases: ['OKR'],
    category: '管理方法',
    definition: '用目标和可衡量关键结果对齐团队方向的工具。',
    analogy: '像先说清要去哪，再用几个可验证的刻度判断走到了没有。'
  },
  {
    id: 'kpi',
    term: 'KPI',
    aliases: ['关键绩效指标', 'KPI'],
    category: '管理方法',
    definition: '用来衡量业务或岗位结果的核心量化指标。',
    analogy: '像仪表盘上的关键读数，提醒团队是否朝着结果前进。'
  },
  {
    id: 'first-principles',
    term: '第一性原理',
    aliases: ['First Principles', '第一性原理'],
    category: '思维方法',
    definition: '回到事情最基本的事实和约束，再从头推导方案。',
    analogy: '像不照着旧答案抄，而是先问这件事本质上必须满足什么。'
  },
  {
    id: 'data-flywheel',
    term: '数据飞轮',
    aliases: ['Data Flywheel', '数据飞轮'],
    category: '增长方法',
    definition: '业务使用产生数据，数据反哺模型和流程，带来更好体验与更多使用。',
    analogy: '像越用越准、越准越多人用的正向循环。'
  },
  {
    id: 'north-star',
    term: '北极星指标',
    aliases: ['North Star Metric', '北极星指标'],
    category: '增长方法',
    definition: '最能代表产品为用户创造核心价值的单一关键指标。',
    analogy: '像黑夜里的北极星，帮团队在众多数字里保持同一方向。'
  },
  {
    id: 'end-to-end',
    term: '端到端',
    aliases: ['End-to-End', '端到端'],
    category: '流程管理',
    definition: '从需求发起到结果交付的完整链路，而不是只看单个环节。',
    analogy: '像不只优化一个工位，而是让整条流水线顺畅交付。'
  },
  {
    id: 'closed-loop',
    term: '闭环',
    aliases: ['业务闭环', '闭环'],
    category: '流程管理',
    definition: '从触发、执行、反馈到复盘的完整回路，确保结果可验证、问题能回流。',
    analogy: '像不只是把球踢出去，还要知道有没有进门、下一步怎么改。'
  },
  {
    id: 'customer-journey',
    term: '客户旅程',
    aliases: ['Customer Journey', '客户旅程'],
    category: '增长方法',
    definition: '客户从认知、考虑、购买到复购的全过程体验路径。',
    analogy: '像从客户视角画出的一整条路，标出每个关键时刻。'
  },
  {
    id: 'change-management',
    term: '组织变革',
    aliases: ['Change Management', '组织变革'],
    category: '管理方法',
    definition: '调整组织结构、流程、角色与能力，让新工作方式真正落地。',
    analogy: '像不只换工具，还要让分工、激励和习惯一起升级。'
  },
  {
    id: 'roi',
    term: 'ROI',
    aliases: ['投资回报率', 'ROI'],
    category: '商业指标',
    definition: '衡量投入产出比的指标，即收益相对投入的比例。',
    analogy: '像算清这笔钱和时间投进去，最后拿回了什么。'
  },
  {
    id: 'process-mining',
    term: '流程挖掘',
    aliases: ['Process Mining', '流程挖掘'],
    category: '流程管理',
    definition: '从业务系统日志还原真实流程、发现瓶颈与偏差的方法。',
    analogy: '像给流程拍 X 光，看到实际怎么跑，而不只是制度上怎么写。'
  }
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function aliasPattern(alias) {
  const escaped = escapeRegExp(alias).replace(/\\?\s+/g, '\\s*');
  const isAsciiStart = /^[A-Za-z0-9]/.test(alias);
  const isAsciiEnd = /[A-Za-z0-9]$/.test(alias);
  return new RegExp(`${isAsciiStart ? '(?<![A-Za-z0-9])' : ''}${escaped}${isAsciiEnd ? '(?![A-Za-z0-9])' : ''}`, 'gi');
}

const CONCEPTS = RAW_CONCEPTS.map((concept) => ({
  ...concept,
  patterns: concept.aliases.map((alias) => ({ alias, regex: aliasPattern(alias) }))
}));
const CONCEPT_BY_ID = new Map(CONCEPTS.map((concept) => [concept.id, concept]));

function findMatches(text, concept) {
  const found = [];
  for (const { regex } of concept.patterns) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(text))) {
      if (!match[0]) { regex.lastIndex += 1; continue; }
      found.push({ start: match.index, end: match.index + match[0].length, text: match[0], id: concept.id });
      if (match.index === regex.lastIndex) regex.lastIndex += 1;
    }
  }
  return found;
}

export function extractConcepts(text, { maxConcepts = 4 } = {}) {
  const source = typeof text === 'string' ? text : '';
  if (!source) return { segments: [], concepts: [] };
  const firstByConcept = new Map();
  for (const concept of CONCEPTS) {
    const matches = findMatches(source, concept);
    if (!matches.length) continue;
    matches.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    firstByConcept.set(concept.id, matches[0]);
  }
  if (!firstByConcept.size) return { segments: [], concepts: [] };
  const picked = [...firstByConcept.values()]
    .sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
    .slice(0, maxConcepts);
  const selected = [];
  for (const candidate of picked) {
    if (selected.some((item) => candidate.start < item.end && item.start < candidate.end)) continue;
    selected.push(candidate);
  }
  if (!selected.length) return { segments: [], concepts: [] };
  selected.sort((a, b) => a.start - b.start);
  const segments = [];
  let cursor = 0;
  for (const match of selected) {
    if (match.start > cursor) segments.push({ type: 'text', text: source.slice(cursor, match.start) });
    segments.push({ type: 'concept', id: match.id, text: source.slice(match.start, match.end) });
    cursor = match.end;
  }
  if (cursor < source.length) segments.push({ type: 'text', text: source.slice(cursor) });
  const concepts = selected.map((match) => {
    const concept = CONCEPT_BY_ID.get(match.id);
    return {
      id: concept.id,
      term: concept.term,
      matched: match.text,
      category: concept.category,
      definition: concept.definition,
      analogy: concept.analogy,
      sourceType: 'curated_course',
      sourceLabel: 'AI 私塾标准术语库 · 已校对'
    };
  });
  return { segments, concepts };
}

export function withConceptMetadata(payload) {
  if (!payload || typeof payload.text !== 'string') return payload;
  const length = [...payload.text].length;
  const maxConcepts = length <= 60 ? 2 : length <= 100 ? 3 : 4;
  const { segments, concepts } = extractConcepts(payload.text, { maxConcepts });
  if (!concepts.length) return payload;
  return { ...payload, conceptSchemaVersion: 1, segments, concepts };
}

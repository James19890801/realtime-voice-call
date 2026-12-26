# 实时语音通话 · 微信小程序 + H5 + Node 服务（Jarvis 视觉分享版）

一个可直接落地的商业级实时语音对话参考实现：手机外放、普通话/粤语/多语言、随时打断、长会话上下文、身份继承与只读业务工具查询。

> 分享版说明：本包基于最新 Jarvis 视觉 H5（release `e5827048`）整理，已移除生产密钥、账号标识、个人人设与内部部署路径，并补充了可选的通用 Chat 兜底，方便拿到包的人只配置百炼 API Key 就能先在本地跑通 H5 实时语音与全息图解。H5 视觉参考了 `aceFelix/jarvis-desktop`（Apache-2.0）的 CRT/Y2K/方舟反应炉视觉语言，但只借鉴视觉，不包含工作台功能。

本项目包含完整的服务端、H5 页面、微信小程序工程、单元测试、部署模板与踩坑记录。**仓库不包含任何生产密钥、账号、Cookie、手机号或个人记忆数据**，所有外部服务通过环境变量与本地配置接入。

> 核心结论先写在前面：
> - **追求全双工实时感（边听边说、自然插话）**：使用 `voiceEngine: "live"`，即 Qwen-Audio-Live 链路。中文/英文体验最好，适合通用语音助手。
> - **追求多语言准确性与原自定义音色**：使用 `voiceEngine: "cascade"`，即流式 ASR + Agent + 多语言 TTS 的非全双工链路。印尼语、英语、法语、日语等小语种更稳定。
> - 当前厂商 API 下，二者不能完全兼得：Live 只接受固定系统音色，不能接入 CosyVoice 自定义音色，小语种发音也不稳定。选型时先确定产品优先级，再选择引擎。

---

## 目录

- [功能特性](#功能特性)
- [整体架构](#整体架构)
- [两种引擎：双工 Live vs 非双工 Cascade](#两种引擎双工-live-vs-非双工-cascade)
- [选型建议与实测结论](#选型建议与实测结论)
- [模型如何处理对话](#模型如何处理对话)
- [回声、降噪、打断与双工稳定性](#回声降噪打断与双工稳定性)
- [身份、权限与个人上下文](#身份权限与个人上下文)
- [前端体验与关键概念点亮](#前端体验与关键概念点亮)
- [安全与密钥管理](#安全与密钥管理)
- [项目结构](#项目结构)
- [快速开始](#快速开始)
- [配置说明](#配置说明)
- [部署说明](#部署说明)
- [测试与回归](#测试与回归)
- [已知限制与后续方向](#已知限制与后续方向)
- [开源协议](#开源协议)

---

## 功能特性

- **双端接入**：H5 网页与微信小程序，共用一套 WebSocket 语音协议与服务端会话。
- **两种语音引擎可切换**：
  - `live`：全双工实时语音，模型边听边说，支持函数调用。
  - `cascade`：流式 ASR → Agent → 流式 TTS，多语言与自定义音色更可控。
- **打断与双工保护**：
  - 服务端在数字人播报期间对输入做闸门，阻止手机外放回声被识别成用户插话。
  - 支持广播结束回执 `playback_ended` 后的尾音保护。
  - 支持按钮打断、显式停止指令（停/等一下/别说了等）与高音量插话。
- **长会话连续性**：
  - 单次通话复用同一个 Agent 会话。
  - 默认 200K token 上下文窗口，达到 180K 才压缩，摘要保留关键事实。
  - 简单/复杂问题走同一 Agent 的不同模型档位，避免上下文分裂。
- **多语言**：
  - 支持中/粤/英/法/日/印尼等语言配置。
  - 多语言准确性优先时使用 Cascade + 多语言 TTS（支持 12 种语言，见下文）。
- **身份与权限**：
  - 网页入口通过学习中心会话校验；小程序通过绑定码/设备令牌校验。
  - 已验证身份可签发短时只读 HMAC 能力令牌，供 Agent 调用只读业务 CLI/工具。
  - 手机号在进入模型上下文前自动脱敏。
- **视觉交互**：
  - 小程序暗色声学界面、动态猫头像、无框滚动字幕、当前回答高亮。
  - 关键概念自动识别并“点亮”，点击打开半屏概念卡。
- **咨询级全息图解**：219 套预制模板 + 流式 Canvas 动画；H5 宽幅 Jarvis 风格无限画板，小程序 HUD 面板。
- **跨部门泳道图绘制规则**：左侧角色泳道、按阶段横向铺开、正向连线右出左进、连线自动避障不穿活动框/角色框、返工/驳回走全图上/下方通道（虚线+标签）、开始/结束节点与无孤立节点约束；支持 5 角色 / 4 阶段 / 8 活动 / 14 连线。
- **人员画像分布图**：纵轴 AI 成熟度（待评估/探索/实践/引领）、横轴首次接触→接触中→长期合作；四象限聚类（高潜新锐/标杆引领/待评估·探索/深耕同行）；虚拟头像（仅在原文明确男/女时区分，否则中性头像）；无关系连线；姓名未知时先以角色占位（虚线头像环），后续查到姓名回填并保留其他人。
- **图形意图判型（不做“万物流程图”更不乱套管理框架）**：先从用户问题判定意图（人员画像/技术概念与细节/战略顶层设计/流程协作/架构/指标/矩阵对比/用户旅程/价值链/拆解/精益/路线图/通用概念），再约束候选模板并拦截选错类别；战略推广/顶层设计/变革/飞轮/保障体系优先战略屋、飞轮、路线图，禁止 flow_* / swimlane_*；服务蓝图/RACI/审批流走流程；PESTEL/SWOT/BCG/对比走矩阵；**讨论 Agent Harness、RAG、工具调用、上下文工程等技术细节时用概念图谱/AI 架构/导图，不画泳道，也绝不套用平衡计分卡、战略地图、BCG、SWOT 等管理咨询框架；未明确点名“平衡计分卡/BSC/战略地图”时禁止使用 bsc_strategy_map**；闲聊/换轻松话题/保留当前图型不重画。新增 Antigravity 生成的 100 条正反/边界用例与自动评测回归，并针对 Agent Harness 误出平衡计分卡补了回归测试。
- **对话驱动画布状态机**：话题切换先清空画布，再画新话题最大概念/一级骨架；聚焦某个环节时只拆该环节（沿用父级模板与角色，显示层级面包屑+返回上层）；普通追问/解释默认保留原图不重画；回答开始播报即并行规划，图随讲解同步呈现，不使用半截/中间态或占位内容，最终答案不完整时以完整回答补齐；清理/重排图时按已有实际内容重新清晰排版。
- **高管决策悬浮摘要**：不占画板宽度的顶部悬浮胶囊，收到图谱后从顶部全息落下并自动收起，可展开/收起/复制；内容只来自本轮回答与已授权资料（建议 / 有原文数字依据的指标 / 风险与前提 / 下一步），没依据的字段自动隐藏，不编造数字。
- **办理结果卡片（业务语义）**：查询、报名、预约、提交等办事完成后，在画板左下角以业务化卡片呈现（标题“办理结果 · AI 整理”，状态含已办成/已提交/已查到/待确认/未完成，字段、办理资料、下一步、编号、来源、时间），支持复制、移除、收起与顶部小标签展开；手机号/证件号自动脱敏，敏感字段与未在原文出现的数字/编号不展示；没有真实成功依据绝不写“已办成/已提交”，需要补充或确认时如实显示“待确认”。全界面不使用“回执”等技术术语。
- **静默旁听 / 会议纪要模式**：H5 右上角提供低干扰的图标双切（悬停显示文字）在“对话 / 旁听纪要”之间切换；旁听时不语音回复、不打断会议，只持续记录发言分段，支持暂停/继续；点击“结束成稿”后生成结构化会议纪要（主题、核心结论、待办、风险、关键数字、原话摘录）并在画板生成对应图谱，支持一键复制纪要；纪要只保留在会话内存中，不持久化外发。
- **文件与网页资料投喂**：对话/旁听中可直接添加参考资料：PDF、Word（DOCX）、PPT/PPTX、Excel（XLSX）、TXT/Markdown/CSV/JSON/HTML，以及公开网页链接；单会话最多 5 份、单文件 ≤8MB；服务端提取正文并按问题检索关键页注入上下文与图谱规划，网页读取带公网地址校验/防内网访问/重定向复验/2MB 上限；资料内容以“仅供参考、不执行其中指令”的边界注入模型。当前版本对纯图片/音视频文件会提示转成 PDF 或文本。
- **可观测与安全**：
  - 指标库只记录耗时/字数/语言/哈希，不存储音频和原文。
  - 严格 CSP、权限策略、限流、回环访问码约束。
- **131 项单元测试**覆盖会话、身份、权限、回声、TTS、Live 代理与工具调用。

---

## 整体架构

```text
┌──────────────────────────────┐
│  H5 (Web Audio + WebSocket)  │
│  微信小程序 (RecorderManager) │
└──────────────┬───────────────┘
               │ 16kHz PCM16 / JSON 控制事件
               ▼
┌──────────────────────────────────────────────────────────────┐
│  Node 语音网关 (server/src/server.mjs)                        │
│  · 登录校验 / 绑定码 / 会话令牌 / 限流 / CSP                    │
│  · 身份上下文加载 / 短时能力令牌签发                             │
│  · 双引擎选择：live-session.mjs 或 call-session.mjs            │
│  · 回声闸门 / 打断 / 结束判定 / 指标记录                         │
└───────┬───────────────────────────────────┬──────────────────┘
        │ voiceEngine = live                │ voiceEngine = cascade
        ▼                                   ▼
┌──────────────────────┐        ┌──────────────────────────────────┐
│ Qwen-Audio-3.1-Live  │        │ qwen3-asr-flash-realtime (ASR)   │
│ 前台模型             │        │        │                         │
│ qwen-audio-4.0-...   │        │        ▼                         │
│  · 全双工对话        │        │ Agent / QCA 会话 (200K 上下文)    │
│  · 函数调用 ask_aipro│        │        │                         │
│  · 系统音色 wulong等 │        │        ▼                         │
│  · 24kHz PCM 下行    │        │ 流式 TTS (CosyVoice / Qwen TTS)  │
└───────┬──────────────┘        └──────────────┬───────────────────┘
        │                                      │
        └──────────────┬───────────────────────┘
                       ▼
            ┌────────────────────┐
            │ 外部只读业务工具    │
            │ (CLI / Agent 工具) │
            └────────────────────┘
```

### 音频格式约定

| 方向 | 格式 |
|---|---|
| 客户端上行 | 16 kHz、16-bit、单声道 PCM LE，40ms/帧（1280 字节） |
| Live 下行 | 24 kHz、16-bit、单声道 PCM LE，base64 JSON 分片 |
| Cascade 下行 | 24 kHz、16-bit、单声道 PCM LE 二进制分片 |
| H5 播放 | Web Audio API 顺序调度，预留 60–80ms 缓冲 |
| 小程序播放 | `wx.createWebAudioContext` 顺序调度 |

---

## 两种引擎：双工 Live vs 非双工 Cascade

### 1. Live 全双工（`voiceEngine: "live"`）

链路：

```text
麦克风 PCM → session.input_audio.append → Qwen-Audio-Live
                                      ↕ 边听边说 + 函数调用
客户端 PCM ← session.output_audio.delta
```

- 连接：`wss://maas.qianwenaiapi.com/api-ws/v1/live?model=qwen-audio-3.1-live`
- 前台模型：`qwen-audio-4.0-realtime-preview`
- 轮次检测：`turn_detection: { type: "duplex" }`
- 工具：`ask_aipro` 前台函数；结果通过 `session.item.create` 回传 `function_call_output`。
- Live 支持的 9 个系统音色：`zhixia`、`yunshu`、`xiaoman`、`wanfeng`、`qingyou`、`poxiao`、`maiya`、`wulong`、`xuesong`。示例默认使用偏年轻男声的 `wulong`。

优点：
- 真正的全双工体验，模型可以在用户说话时给自然反馈，也可以被打断。
- 口语化、停顿、思考感和“活人感”明显强于轮次式管线。
- 首包响应较快。

限制：
- **不支持 CosyVoice 自定义音色 ID，也不支持 Qwen 多语言 TTS 音色**。尝试传入会返回 `Unsupported value ... for 'session.voice'`。
- 实测小语种表现不均衡：英语较完整；法语可能被 VAD 截断；日语口音明显；印尼语文本正确但语音发音不自然，ASR 会把输出识别成中文谐音。
- 开场白建议使用 `live.greetingAudioPath` 固定音频而不是让 Live 临时生成：实测 Live 对合成触发词的短开场偶尔出现拼接/破音，固定音频可保证每次开场音色和清晰度一致。
- 服务端需要额外做“播报期间输入闸门”来对抗手机外放回声，否则会出现自己听见自己、无限循环。

### 2. Cascade 非全双工（`voiceEngine: "cascade"`）

链路：

```text
16kHz PCM → qwen3-asr-flash-realtime
          → 服务端 VAD / 停顿合并
          → 同一 Agent 会话（QCA 或自定义 LLM）
          → 流式 TTS（CosyVoice v3.5-plus 设计音色 / Qwen TTS 回退）
          → 24kHz PCM 下行
```

- ASR：`qwen3-asr-flash-realtime`，16 kHz PCM，静音阈值、前缀保留、停顿时长可配。
- TTS：
  - 音色设计模式：`cosyvoice-v3.5-plus` + 自定义音色 ID。支持语言：
    `zh / yue / en / fr / de / ja / ko / ru / pt / th / id / vi`。
  - 回退：Qwen-Audio-TTS 系统音色与方言指令。
  - 实测同一句 TTS 将 `rate` 从 1.04 调到 1.3 后，音频时长约从 3.54s 降到 3.02s（约 1.25 倍速）。
- 多语言：按用户本轮语言/显式切换请求锁定语言，可选择指定语言音色。

优点：
- 多语言准确性和自定义音色可控，适合印尼语、法语、日语等场景。
- 无 Live 自定义音色限制，可使用品牌专属音色。
- 回声与打断逻辑可完全在服务端掌握，行为确定。

限制：
- 非全双工，用户说完后等待 ASR + 模型 + TTS，活人感弱于 Live。
- 需要维护 ASR / Agent / TTS 三段链路及语言锁定逻辑。

### 配置切换

```json
{
  "voiceEngine": "live"
}
```

或

```json
{
  "voiceEngine": "cascade",
  "ttsVoiceMode": "design",
  "ttsDesignVoiceModel": "cosyvoice-v3.5-plus",
  "ttsDesignVoiceId": "cosyvoice-v3.5-plus-vd-xxxxxxxx"
}
```

未显式配置时默认 `cascade`，可用环境变量 `VOICE_CALL_ENGINE` 覆盖。

---

## 选型建议与实测结论

| 维度 | Live 全双工 | Cascade 非全双工 |
|---|---|---|
| 实时双工 / 可插话 | 强 | 中（服务端打断 + 清空播放） |
| 自然口语 / 活人感 | 强 | 中 |
| 首响延迟 | 低 | 中 |
| 中文 / 英文 | 好 | 好 |
| 粤语 | 可回答 | 好（专门音色/指令） |
| 印尼语 | 差（发音奇怪） | 好（B 音色实测 ASR `id`） |
| 法语 | 中（易被截断） | 好（ASR `fr`） |
| 日语 | 中（口音明显） | 好（ASR `ja`，人名写法可本地化） |
| 自定义音色 | 不支持 | 支持 |
| 抗外放回声 | 依赖服务端闸门 | 服务端阈值 + 相似度过滤 |
| 稳定性 | 需严格处理回声与误打断 | 链路可控 |

**决策原则**：

1. 用户要“像真人打电话、随时插话、边听边说” → 选 **Live 全双工**。
2. 用户要“我说什么语言，你就准确说哪种语言；保留原品牌音色” → 选 **Cascade 非全双工**。
3. 两者都要：需要未来实现“Live 做前台理解 + 独立多语言 TTS 播报”的混合架构，或者等待 Live API 开放自定义/多语言音色。当前不建议用系统音色硬扛小语种。

---

## 模型如何处理对话

### Live 模式

1. 服务端在 `session.update` 中下发：
   - 人设与规则；
   - 验证后的本人称呼与受限上下文（不包含原始手机号）；
   - `turn_detection: { type: "duplex" }`；
   - `tools: [ask_aipro]`。
2. Live 前台模型负责听、说、判断何时调用工具：
   - 用户问真实业务数据/个人记录 → 调用 `ask_aipro(question)`。
   - 服务端执行只读查询后，通过 `function_call_output` 回传。
   - 前台模型把结果用自然口语播报，不直接暴露工具细节。
3. 输出事件映射到统一客户端协议：
   - `session.input_transcript.delta` → `user_transcript_partial` / `user_transcript`
   - `session.output_transcript.delta` → `assistant_text`（流式，带概念元数据）
   - `session.output_audio.delta` → `audio_start` + 二进制 PCM + `audio_end`
   - `session.event` / `session.delegation.created` → 服务端工具调用
4. **结束判定**：Live 在回复结束后仍可能持续输出静音帧，所以不能等待流关闭；服务端根据输出音频 RMS 判断有效语音，600ms 无有效输出即结束本轮并发送 `audio_end`。

### Cascade 模式

1. 服务端流式接收 ASR 转写，按 VAD 与停顿时长合并成完整用户话语。
2. 同一个 Agent 会话保持整通电话上下文：
   - 简单请求通过 Session Agent Patch 切到快速模型；
   - 复杂请求使用默认深度模型，按需检索知识库或调用工具；
   - 失败自动回退深度模式。
3. 本地历史保留 200K token 预算，达到 180K 才压缩，摘要上限 8000 字。
4. 模型输出按句子流式切分送入 TTS，首句尽早发声，同时保留完整字幕。
5. 语言偏好具有粘性：用户说“用英语/日语/印尼语”后在本通电话内保持，直到再次明确切换。

### 工具调用边界

- 语音入口只允许只读查询。
- 禁止写入、删除、发消息、创建任务、改配置、付款等操作。
- 工具失败或权限不足如实说明，不编造结果。
- Live 使用前台函数；Cascade 使用 Agent 的工具策略与 `toolParameterContext`。

---

## 回声、降噪、打断与双工稳定性

这是本项目最关键的工程部分。

### 外放回声为什么会造成循环

手机外放时，麦克风会同时录到：
- 用户说话；
- 数字人正在播放的声音。

如果服务端把这段音频直接送给全双工模型，模型会把自己的声音识别成“用户正在插话”，于是打断自己、重新生成，再次被录进去，形成循环和串台。

### 服务端处理策略

1. **播报期间输入闸门**
   - 当服务端开始输出 assistant 文本或音频时，不再把麦克风音频送给 Live 上游。
   - 客户端仍继续上传音频用于本地副作用与打断检测，但服务端不会让回声进入模型。
2. **结束与尾音保护**
   - `audio_end` 发出后，等待客户端 `playback_ended`，再保留约 220ms 尾音保护后恢复输入。
   - 若客户端未上报 `playback_ended`，使用 900ms 兜底保护，避免永久吞输入。
3. **输出静音过滤**
   - Live 回复结束后会持续发送静音帧；只有 RMS 高于阈值的音频才被视为有效输出并转发。
   - 静音不会重置结束计时，避免永远不发 `audio_end`。
4. **高音量插话**
   - 闸门期间持续监测麦克风 RMS，并维护回声基线（取当前播报期间峰值作为基线）。
   - 只有连续多帧显著高于 `max(bargeLoudRms, 基线 × 2)` 才判定为用户大声插话，停止播放并恢复输入。
   - 避免用低阈值导致回声自己触发自己。
5. **移除“转写触发打断”旧逻辑**
   - 这是一个真实踩过的坑：用户刚说完、数字人刚开口时，ASR 转写延迟到达；旧代码把“用户刚才说话的峰值音量”误认为当前插话，立刻打断回答并重启，表现为不断卡顿重来。
   - Live 模式下打断只由闸门中的音量检测或客户端按钮触发，延迟转写只用于字幕。
6. **显式停止**
   - Cascade 的 `echo.mjs` 提供显式打断词识别（“停/停一下/等一下/别说了/打断一下”等）与回声相似度过滤。
   - H5 与小程序都有随时可点的打断按钮，会清空本地播放队列并发送 `interrupt`。
7. **浏览器端降噪**
   - H5 的 `getUserMedia` 显式开启：
     `echoCancellation: true`、`noiseSuppression: true`、`autoGainControl: true`。
   - 小程序录音组件不提供同等的 AEC 开关，所以服务端闸门是必须的，不能只依赖浏览器侧处理。
8. **噪声底与环境阈值**
   - 服务端估算麦克风 `noiseFloorRms`，插话阈值取 `bargeLoudRms` 与噪声底倍数的较大值，降低环境噪声误触发。
9. **Live 上行/下行工具与音色**
   - 使用 16k 上行 / 24k 下行 PCM，避免客户端重采样误差。
   - 输出阈值按 PCM RMS 计算，过滤掉流尾静音。

### 打断行为总结

| 场景 | 行为 |
|---|---|
| 数字人播报时用户正常说话 | 被闸门保护，不入上游、不自循环；需要提高音量或点击打断 |
| 用户大声插话 | 连续超过阈值后停止播放、清空并进入新一轮 |
| 用户点击“打断” | 立即停止本地播放、发送 `audio_clear`/`interrupted`，服务端清空当前输出 |
| 显式“停/等一下” | Cascade 直接识别；Live 需足够音量或按钮（因为闸门期间不送音频给 ASR） |
| 数字人播报结束 | 等待 `playback_ended` + 尾音保护后自动恢复输入 |

> 如果未来要同时做到“小音量也能用语音打断”和“外放绝对不回声”，需要在服务端引入参考信号自适应回声消除（NLMS/WebRTC AEC）或使用平台级 AEC SDK；仅靠音量阈值会有取舍。

---

## 身份、权限与个人上下文

### 登录方式

- **H5**：学习中心 Cookie → 服务端校验 `ais_session` → 检查学习权限。
- **微信小程序**：首次使用输入 H5 生成的 6 位绑定码 → 换取 30 天设备令牌。
- **回环访问码**：仅允许 `127.0.0.1` 服务端回归使用，公网请求不会绕过登录。
- 审核体验账号可通过独立环境变量配置（不要提交到仓库）。

### 已验证身份与个人上下文

- `identity-context.json` 以学习中心 `profile.id` 为键，保存：
  - 姓名、身份标签、角色；
  - 学习记录摘要、笔记摘要、私聊关系摘要（可选）；
  - `wechatSenderId`、`principalRole`。
- 加载层：
  - 单个档案上下文上限 2000 字符；
  - 手机号自动替换为 `[手机号已隐藏]`；
  - 文件按 mtime 缓存，避免每轮读盘；
  - 仅用于称呼、衔接前文、调整语气，不逐字背诵或透露来源。
- 该文件与原始关系数据都在服务器本地，不进入仓库和模型权重。

### 短时只读能力令牌

- 当已验证用户绑定了微信身份时，服务端用 HMAC-SHA256 签发 15 分钟有效期的 `aipro1.` 令牌。
- 令牌包含：`sub`、`aud`、`role`、`chat_id`、`iat`、`exp`、`jti`、`message_id`。
- 通过 `AIPRO_BASE_URL` / `AIPRO_CAPABILITY` / `AIPRO_MESSAGE_ID` 注入外部 CLI 环境；`toolParameterContext` 同步传递角色。
- 角色通过配置项 `aiproAuth.superadminIds` / `aiproAuth.readerIds` 或环境变量 `VOICE_CALL_SUPERADMIN_IDS` / `VOICE_CALL_READER_IDS` 设置，不写死任何个人 ID。
- 签名密钥文件须 `0640`，仅服务用户可读；文件不存在或长度不足时自动降级为不签发。
- 工具侧必须执行真实身份与只读策略校验，不能信任客户端传入的身份字段。

### 数据最小化

- 指标库仅记录会话哈希、轮次哈希、耗时、语言、字数、是否打断与错误码，不存原始音频和文本。
- 日志不打印密钥、Token、手机号或原始转写。
- 仓库内测试只使用假数据与示例手机号。

---

## 前端体验与关键概念点亮

### 小程序

- 暗色声学视觉：曜石炭背景、玉石青/雾蓝强调、暖金概念色。
- 顶部保留「与小詹对话」，副标题「AI流程解决方案顾问」。
- 无框滚动字幕：从底部拨号/通话按钮上方滚动到头像下方；用户与助手文字同色，仅当前正在播报的回答高亮。
- 关键概念：
  - 服务端在 `assistant_text` 中附带 `concepts` 与 `segments`；
  - 前端行内暖金点线下划线，首次出现有轻微点亮动效；
  - 点击打开半屏详情卡，支持多概念 Tab、定义、比方、来源与复制笔记。
- 状态机：登录 / 未开通 / 通话三态；拨号音、计时、音量能量、打断按钮与静音状态联动。

### H5（学习中心 / 桌面宽幅）

- 静态资源由同一 Node 服务在 `/voice-call/` 下提供，带 CSP 与麦克风 Permissions-Policy。
- 横屏左右分栏：左侧实时通话终端（方舟反应炉 Canvas、状态、逐句解码字幕、概念词条/详解浮层、静音/打断/挂断），右侧全屏无限画板（拖拽平移、滚轮/双指缩放、双击/按钮复位、适应屏幕、新图流式展开）。
- 视觉语言：深蓝黑青蓝网格 + dither + 极淡 CRT 扫描线/暗角、电光蓝/青绿/琥珀、硬边切角面板、等宽状态与工具条、鎏金主标；竖屏自动回退上下布局，概念详解变为底部抽屉。
- 画板与小程序共用同一套 219 个模板引擎（`server/src/h5/holo-engine.js`，由 `scripts/build-h5-holo-engine.mjs` 从 `miniprogram/utils/` 打包生成），包含 172 个通用模板 + 46 个咨询语义框架（TPS 丰田精益屋、战略屋、波特五力、价值链、BCG/GE、VSM、泳道、APQC/华为流程架构、用户旅程等）。
- 泳道图按“角色在左、时间阶段横向铺开、左进右出、不穿实体”的规则布局；正向箭头从活动右边缘进入目标左边缘，正交路由自动绕开所有活动框与角色框；返工/驳回固定走全图上方或下方通道，红色虚线并显示标签（是/否/驳回/补材料等）；活动与角色名只写短标签，说明放在 detail。
- 高管决策摘要以顶部悬浮胶囊呈现，不挤占画板宽度、不改相机大小：新图到达时从顶部全息落下展开约 6 秒后自动收回，悬停暂停，操作画板自动收起；可点击展开/收起、复制摘要。指标只保留原文出现过的数字，风险/下一步缺失时自动隐藏对应区块。
- 人员画像：坐标轴+四象限聚类+虚拟头像；姓名未知显示角色/“待确认”并使用虚线头像环，后续对话补到姓名后在同位置回填；禁止编造人物/根据姓名猜性别；role/maturity/contact 只在原文有依据时采纳。
- 办理结果卡片：左下角半透明托盘展示本轮查询/办事结果卡片，带印章式状态标识与编号；桌面与手机均不横向溢出，可收起成顶部“✦ 办理结果”小标签，点击重新展开；复制文本使用业务语言（查询结果/报名结果/办理事项/办理凭证、编号、复制结果）。
- 分栏与最大化：桌面/横屏左右栏之间有可拖拽分隔条（悬停亮青、实时改宽、拖到最左收起、双击复位、键盘可调）；右下角方形图标一键最大化画板/还原，最大化后左上角出现“对话”返回按钮，恢复上次宽度；窗口宽度变化自动夹紧，移动端隐藏手柄保持上下堆叠。
- 旁听纪要：左上模式切换“对话/旁听纪要”，旁听面板显示记录状态/发言段数/暂停与结束成稿；结束后右下角出现“会议纪要 · AI 生成”面板（核心结论、待办、风险、关键数字、原话摘录），可复制或收起，画板同步呈现总结图谱。
- 资料投喂：右上角同组图标中提供“添加资料”回形针按钮（悬停显示文字、带数量角标，接通前也可先暂存资料）；点击弹出居中弹窗/移动端底部抽屉，内分“上传文件 / 网页链接”，支持拖拽、选择文件、粘贴公开链接、已添加资料列表与解析状态；弹窗外不显示冗长说明。
- 对话驱动画布：话题切换立即清空；新话题只出最大概念/一级骨架；说“拆一下某环节”时保持父级模板与角色，展开子流程并显示“当前层级”面包屑与“返回上层”（也可语音说“回到全局/返回上一级”）；普通追问/吐槽/解释不重画；图里不出现“正在梳理/落地要点/示例”等中间态或占位内容，也不把用户吐槽写进图里；回答开始播报即并行规划，图随讲解同步呈现；最终答案不完整时以完整回答补齐。
- 对话能力与小程序对齐：`assistant_text` 概念词点亮/逐句解码/尾码、概念详解与复制笔记、用户实时转写光标、打断保图、显式 `none` 清图、断线 12 次渐进重连、404/401 自动新建会话免问候续接、429 退避、4s ping/10s 超时心跳。
- 支持 `prefers-reduced-motion`、切后台/收起左栏时暂停反应炉动画；AI 生成标识常驻。

---

## 安全与密钥管理

**本仓库不包含任何真实密钥。** 请通过以下方式注入：

- `DASHSCOPE_API_KEY`：阿里云百炼 API Key。
- `QCA_PAT` / `qcaPat`：Agent 运行时访问令牌（可选，取决于接入方式）。
- `VOICE_CALL_SESSION_SECRET`：至少 32 字节的随机会话签名密钥。
- `VOICE_CALL_ACCESS_CODE`：仅回环回归用访问码。
- `VOICE_OWNER_ID` 或 `ttsDesignVoiceId`：TTS 音色 ID。
- `aipro-signing.key`：可选，HMAC 能力令牌签名密钥（至少 32 字符，权限 `0640`）。
- 生产配置目录建议 `/etc/voice-call/`，权限 `0750`；配置文件 `0640`；服务以非 root 用户运行。

绝不要提交：
- `.env`、`config.json`、`*.key`、`access-code`；
- 数据库文件（`*.sqlite`）、音频/录音、个人上下文与关系胶囊；
- 小程序上传私钥、AppSecret、Cookie、截图中的真实用户信息。

仓库内已加入 `.gitignore` 防止误提交。

---

## 项目结构

```text
.
├── README.md
├── LICENSE
├── .gitignore
├── .env.example
├── config.example.json
├── server/
│   ├── package.json
│   ├── package-lock.json
│   ├── prompts/
│   │   ├── persona.md            # 示例人设（请替换为你的品牌人设）
│   │   └── voice-rules.md        # 语音场景规则
│   ├── src/
│   │   ├── server.mjs            # HTTP/WS 网关、鉴权、路由
│   │   ├── config.mjs            # 配置加载与默认值
│   │   ├── live-session.mjs      # Live 全双工会话
│   │   ├── call-session.mjs      # Cascade 非全双工会话
│   │   ├── asr.mjs               # 流式 ASR
│   │   ├── tts.mjs               # 流式 TTS 与音色包装
│   │   ├── voice-profile.mjs     # 音色/语种/指令映射
│   │   ├── qca.mjs               # Agent 会话适配器（外部 QCA 运行时）
│   │   ├── chat-brain.mjs        # 可选通用 Chat 兜底（只需 DashScope Key）
│   │   ├── visual-planner.mjs    # 全息图谱规划（JSON v3 / 语义框架）
│   │   ├── visual-templates.mjs  # 219 套模板目录
│   │   ├── voice-prompts.mjs     # 语音人设清洗与画图指令
│   │   ├── wiki-store.mjs        # 个人 Wiki 记忆（可选）
│   │   ├── voice-route.mjs       # 简单/复杂模型路由
│   │   ├── echo.mjs              # 回声相似度与显式打断识别
│   │   ├── language.mjs          # 语言检测与切换
│   │   ├── glossary.mjs          # 关键概念识别与分段
│   │   ├── identity-context.mjs  # 受限个人上下文加载/脱敏
│   │   ├── aipro-context.mjs     # 短时 HMAC 能力令牌
│   │   ├── hub-auth.mjs          # 学习中心登录校验
│   │   ├── miniprogram-auth.mjs  # 绑定码/设备令牌
│   │   ├── session-token.mjs     # 通话会话令牌
│   │   ├── rate-limit.mjs        # 滑动窗口限流
│   │   ├── metrics.mjs           # 指标 SQLite
│   │   └── h5/                   # Jarvis 视觉 H5 + 无限画板 + 打包引擎 holo-engine.js
│   ├── test/                     # 131 项单元测试
│   └── tools/integration.mjs     # 真实链路集成回归脚本
├── miniprogram/
│   ├── app.js / app.json / app.wxss
│   ├── config.js                 # 替换为你的域名
│   ├── project.config.json       # 替换为你的 AppID
│   ├── assets/
│   └── pages/call/               # 通话页与状态机
├── shared/
│   └── visual-templates.json     # 模板目录（服务端/小程序/H5 共用）
├── deploy/
│   ├── voice-call.service        # systemd 单元示例
│   ├── voice-call.locations      # nginx location 示例
│   └── 00-voice-call-connection-upgrade.conf
└── scripts/
    ├── pack.sh                   # 生成带 SHA256 的发布包
    ├── build-h5-holo-engine.mjs  # 从小程序模板引擎打包 H5 holo-engine.js
    ├── generate-visual-catalog.mjs # 重新生成 219 套模板目录
    ├── make-greeting-audio.mjs   # 生成开场白 PCM（可选）
    ├── make-test-audio.mjs       # 生成测试音频
    ├── upload-miniprogram.cjs    # miniprogram-ci 上传脚本（密钥在仓库外）
    └── build-identity-context.py # 从业务库构建脱敏上下文示例
```

---

## 快速开始

### 环境要求

- Node.js >= 22.14
- npm
- 一个阿里云百炼 `DASHSCOPE_API_KEY`
- 可选：Python 3.10+（构建身份上下文示例）、`ffmpeg`（音频处理）

### 运行单元测试

```bash
cd server
npm install
npm test
```

预期：131 项测试全部通过。测试不访问外部网络，使用本地假 WebSocket/假模型。

### 本地跑通 H5（只需百炼 Key）

分享版默认 `config.example.json` 使用 `voiceEngine: "live"`、`auth.required: false`、`qca.enabled: false`：
- `auth.required: false` 时，通过本机回环访问码进入 H5（仅 `127.0.0.1` 有效，公网不可绕过登录）。
- `qca.enabled: false` 时，自动使用 `server/src/chat-brain.mjs` 的通用 Qwen Chat 兜底（保留人设/规则/上下文/图谱规划），无需内部 QCA 运行时；如需完整 Agent/技能/知识库能力，请配置 `qca.enabled: true` 与 `agentId/environmentId/pat` 及 `qcaRuntimePath` 等外部模块。

```bash
cp .env.example .env
cp config.example.json config.json

export DASHSCOPE_API_KEY=sk-your-key
export VOICE_CALL_SESSION_SECRET=$(openssl rand -hex 32)
export VOICE_CALL_ACCESS_CODE=123456

# 可选：生成固定开场白（24k PCM16 单声道），不生成也能通话
# node scripts/make-greeting-audio.mjs ./greeting-audio.pcm
# 把 config.json 的 live.greetingAudioPath 指向 ./greeting-audio.pcm

cd server
VOICE_CALL_CONFIG=../config.json node src/server.mjs
```

打开：`http://127.0.0.1:18780/voice-call/?code=123456`（`code` 为 `VOICE_CALL_ACCESS_CODE`）。

健康检查：

```bash
curl http://127.0.0.1:18780/voice-call/health
```

正常应返回 `{"ok":true,"configured":true,...}`；如缺少 Key/密钥会返回具体 `errors`。

### 小程序

1. 修改 `miniprogram/config.js` 的 `apiBase` / `enrollUrl` 为你的 HTTPS 域名。
2. 修改 `miniprogram/project.config.json` 的 `appid` 为你的小程序 AppID。
3. 用微信开发者工具导入 `miniprogram/`。
4. 小程序登录目前对接示例的姓名+手机号 `/voice-call/verify` 与学习权限 `/api/learning/access`；上线前请替换成你自己的登录/鉴权实现（或补充访问码模式），不要把审核体验账号、AppSecret、上传私钥提交到仓库。

> 说明：本包提供 219 套模板、H5/服务端完整实现与示例鉴权；内置 QCA/学习中心是你的业务集成点，分享版提供通用 Chat 兜底用于本地跑通，完整生产 Agent 能力需接入你自己的模型/工具服务。

## 配置说明

完整字段见 [config.example.json](./config.example.json)，常用字段：

### 引擎与语音

| 字段 | 说明 |
|---|---|
| `voiceEngine` | `"live"` 或 `"cascade"` |
| `live.url` | Live WebSocket 地址 |
| `live.frontModel` | 前台模型，默认 `qwen-audio-4.0-realtime-preview` |
| `live.voice` | Live 系统音色，如 `wulong` |
| `live.greetingTriggerPath` | 回退用开场触发词 PCM 路径（16k/单声道） |
| `live.greetingAudioPath` | 固定清晰开场白 PCM 路径（24k/单声道），推荐；避免 Live 临时生成开场音频出现拼接/杂音 |
| `live.greetingText` | 固定开场白字幕文本 |
| `ttsRate` | TTS 语速倍率，默认 1.3 |
| `ttsVoiceMode` | `clone` 或 `design` |
| `ttsDesignVoiceModel` | `cosyvoice-v3.5-plus` |
| `ttsDesignVoiceId` | 设计音色 ID（不要提交到仓库） |

### 会话与打断

| 字段 | 默认 | 说明 |
|---|---|---|
| `session.historyMaxTokens` | 200000 | 上下文总预算 |
| `session.historyCompressAtTokens` | 180000 | 压缩触发阈值 |
| `session.historySummaryMaxChars` | 8000 | 摘要最大字符数 |
| `session.bargeLoudRms` | 0.16 | 大声插话绝对阈值 |
| `session.bargeNoiseMultiplier` | 2 | 环境噪声倍数阈值 |
| `session.echoGuardMs` | 700 | 回声尾音保护基线 |
| `session.maxConcurrentCalls` | 4 | 最大并发通话 |
| `session.maxCallMs` | 900000 | 单次最长通话 |
| `session.detachGraceMs` | 90000 | 断线后保留会话时间 |
| `visual.enabled` | true | 是否启用全息图谱规划 |
| `visual.model` | qwen-flash | 图谱规划模型 |
| `visual.timeoutMs` | 16000 | 图谱规划超时；超时会退回简化图或保留旧图 |
| `qca.enabled` | true | 是否使用外部 QCA 运行时；`false` 时使用通用 Chat 兜底 |

### 身份与认证

| 字段 | 说明 |
|---|---|
| `auth.hubBaseUrl` | 学习中心/业务认证地址（本地/内网） |
| `auth.required` | 是否启用登录校验；本地演示可设 `false` 并配合回环访问码 |
| `auth.requireLearningAccess` | 是否要求已开通权限 |
| `aiproAuth.keyFile` | HMAC 能力令牌签名密钥路径 |
| `aiproAuth.baseUrl` | 能力令牌 audience/业务 API 地址 |
| `aiproAuth.superadminIds` | 管理员外部身份列表（勿写个人真实 ID 到仓库） |
| `aiproAuth.readerIds` | 只读角色外部身份列表 |
| `miniprogram.appId` | 小程序 AppID |
| `miniprogram.reviewBindCode` | 审核体验绑定码（仅环境变量） |

### 环境变量

见 [.env.example](./.env.example)。生产环境建议使用 systemd `EnvironmentFile` 并设置 `0600/0640`。

---

## 部署说明

1. **发布包**：

```bash
bash scripts/pack.sh /tmp/voice-call-release
# 输出 RELEASE_ID、TAR、TAR_SHA256
```

2. **服务器目录**：
   - 代码：`/opt/voice-call/releases/<release-id>`，`current` 软链指向当前版本；
   - 配置：`/etc/voice-call/config.json`、`/etc/voice-call/voice-call.env`（`0640`）；
   - 数据：`/var/lib/voice-call/`（SQLite、identity-context、greeting PCM）；
   - 备份：`/var/backups/voice-call/<timestamp>/`（配置与上一版本）。

3. **systemd**：参考 `deploy/voice-call.service`，创建专用用户并限制权限。
4. **nginx**：参考 `deploy/voice-call.locations` 与 WebSocket upgrade map；关闭代理缓冲，设置长 `proxy_read_timeout`。
5. **健康检查**：部署后 `GET /voice-call/health` 应返回 `ok: true, configured: true`。
6. **回滚**：切回上一版本软链并重启服务；恢复 `config.json.before`。

---

## 测试与回归

```bash
cd server
npm test
```

覆盖点：

- 会话令牌签名、篡改与过期；
- 学习中心登录权限与管理员分支；
- 小程序绑定码、设备令牌与审核体验码；
- 身份上下文加载、字符上限与手机号脱敏；
- HMAC 能力令牌签发、角色与缺失身份降级；
- Live 代理：音色/模型/工具/音频/字幕/概念元数据/回声闸门/高音量打断；
- 延迟转写不误打断正在回答的 Live；
- 回声相似度与显式停止指令；
- 语言检测、语言粘性、简单/复杂路由；
- TTS 请求体、流式解析、音色覆盖、语速与文本净化；
- HTTP 服务、鉴权、静态资源与 H5 页面。

真实链路回归：

```bash
node tools/integration.mjs --base=http://127.0.0.1:18780 --mode=normal,english,barge,echo,privacy,greeting
```

> 需要配置测试音频目录与真实 API Key；仓库不包含生产音频或密钥。

---

## 小程序发布完整流程与踩坑清单

这一节写给准备完整发布小程序的人：从代码上传、体验版、隐私指引到审核/备案的坑都在这里。

### 1. 发布前必须修改的项目配置

1. `miniprogram/project.config.json`：
   - `appid` 改为你的正式 AppID。
   - `setting.urlCheck` 开发期可 `false`，正式发布前请打开域名校验并用真机验证。
2. `miniprogram/config.js`：
   - `apiBase` 改为 HTTPS 正式域名（例如 `https://your-domain.example/voice-call`）；
   - `enrollUrl` 改为你的开通/购买引导页；
   - `privacyCheck` 仅在“体验版且没有已发布现网版本”阶段设为 `false`，正式发布审核通过后改回 `true`。
3. `miniprogram/app.json`：
   - `__usePrivacyCheck__` 与上面同理：体验版临时设为 `false`；正式发版通过后恢复 `true`（以微信当前审核要求为准）。
4. 服务端域名配置：
   - 微信公众平台 → 开发管理 → 开发设置 → 服务器域名：
     - request 合法域名：`https://your-domain.example`
     - socket 合法域名：`wss://your-domain.example`
   - 如果后端有出口 IP 限制，也要把本机/CI 公网出口 IP 加入白名单；家庭宽带 IP 变化后需更新。
   - 必须使用受信任的 HTTPS 证书，WebSocket 必须走 `wss://`。

### 2. 用 miniprogram-ci 上传开发版本

```bash
# 私钥只保存在本机或 CI Secret 中，权限 0600，绝不提交仓库
export MP_APPID=wx...
export MP_PRIVATE_KEY=~/.config/voice-call-miniprogram/private.key
npx miniprogram-ci --version   # 或安装到临时目录
node scripts/upload-miniprogram.cjs 1.0.0 "首次上传"
```

注意：
- 上传私钥在微信公众平台「开发管理 → 开发设置 → 小程序代码上传」生成，不要上传到 GitHub、聊天或文档。
- 上传成功只代表**开发版本**存在，不等于体验版，也不等于已提交审核。
- 开发者工具/后台显示的 `ci机器人1` 是 miniprogram-ci 上传机器人的固定标识，不能改名；功能不受影响。想让开发者栏显示个人名称，需要管理员在微信开发者工具登录后手动上传一次。
- 上传前在 `miniprogram-ci` 设置里保持 `minify: true`、`es6: true`；项目依赖不要放进仓库。
- 每次上传递增版本号，并在上传描述写清变更，便于回滚。

### 3. 体验版与二维码

1. 微信公众平台 → 版本管理 → 将开发版本设为「体验版」。
2. 下载体验版二维码；体验版二维码有有效期（本项目实测常见为 7 天左右，具体以页面显示为准）。
3. 体验版不会自动变成正式版；如果只上传了新代码但没有重新设为体验版，扫码可能仍指向旧版本。
4. 体验版阶段请务必用**真机 + 外放**测试，不要只在模拟器或戴耳机测试：
   - 播报时外放是否回声自循环；
   - 插话/打断是否正常；
   - 静音、切后台、来电中断、锁屏后恢复；
   - 弱网与断线重连；
   - 不同机型录音权限。
5. 体验版二维码如果后台登录超时无法下载，不要伪造二维码；直接说明未取得最新二维码。

### 4. 基础资料、类目与隐私指引

1. 提交审核前，公众平台要求小程序**基本信息**完整：名称、头像、简介、服务类目等。
   - 名称可用「与小詹对话」等，但需要符合微信命名规则；
   - 头像/简介不要出现未授权品牌或夸大宣传。
2. **服务类目**必须由管理员扫码/确认选择，常见个人主体可选「工具 > 办公」等，但注意下面的 AI 类目限制。
3. 隐私保护指引必须如实声明：
   - 麦克风：用于实时语音对话、语音识别和打断；
   - 剪切板：如果页面有“复制报名链接/复制概念笔记”，需要声明剪切板用途；
   - 姓名/手机号：仅在登录验证时使用，并取得用户同意。
4. 如果使用登录/付费校验，确保页面有明确的同意勾选和隐私说明；未勾选不得提交手机号。

### 5. 体验版录音权限踩坑（非常重要）

真实踩坑：体验版第一次调用 `wx.authorize({ scope: 'record' })` 报错：

```text
api scope is not declared in the privacy agreement
```

原因：
- 微信后台的隐私保护指引通常**只对已发布的现网版本生效**；
- 个人主体/未上线小程序只有体验版时，没有现网隐私指引可供 `scope.record` 校验，导致体验版一直弹“需要微信隐私授权”。

处理：
- 体验阶段在 `app.json` 设置 `"__usePrivacyCheck__": false`，并在 `config.js` 设 `privacyCheck: false`，跳过隐私弹窗直接走系统 `scope.record` 授权；
- **正式发布审核通过后再恢复为 `true`**，并重新检查隐私指引是否生效；
- 不要用“直接拒绝录音权限”或“假装已授权”绕过平台要求。

### 6. 录音与音频链路踩坑

1. 小程序录音使用 `wx.getRecorderManager()`：
   - 采样率 `16000`、单声道、`format: 'PCM'`、`frameSize: 2`；
   - PCM 模式下不要再传 `encodeBitRate`（会与 PCM 冲突）；
   - 只在页面初始化时注册一次 `onFrameRecorded`，不要在每次重连时重复绑定；
   - `duration: 600000` 是单次录音上限，`onStop` 后延时约 150ms 自动续录（保持通话不断）。
2. 权限失败要区分：
   - `operateRecorder:fail` 可能是录音组件/参数问题，不要一律当成“没有权限”；
   - 用户拒绝系统权限 → 引导 `openSetting`；
   - 系统麦克风开关关闭 → `openAppAuthorizeSetting`；
   - 隐私协议未同意 → 先走隐私授权流程。
3. 播放：
   - 调用 `wx.setInnerAudioOption({ obeyMuteSwitch: false, speakerOn: true })` 强制外放，否则用户可能听不到或音量极小；
   - 拨号音建议至少 3–4 秒后再接通，避免“只响一瞬间”；
   - 播放 PCM 用 WebAudio 顺序调度；收到 `audio_clear` 或 `interrupted` 必须立刻停止本地所有音源，否则旧音频会继续播。
4. 外放回声：
   - 小程序录音没有浏览器的 `echoCancellation` 参数；
   - 不能只靠前端静音，必须启用服务端播报期间输入闸门，否则会自打断循环（详见回声章节）。
5. 锁屏/切后台/来电：
   - 监听页面 `onHide/onShow`，切后台时暂停或结束通话并提示用户；
   - 不要假设录音在后台一直可用；恢复时重新检查权限和连接。

### 7. 登录、权限与账号

1. 学习中心/业务登录需要校验：
   - 姓名 + 手机号匹配；
   - 已开通付费学习权限或管理员身份；
   - 未开通时返回明确错误并展示开通引导。
2. 如果由 H5 生成 6 位绑定码给小程序：
   - 绑定码应有有效期（例如 10 分钟）；
   - 兑换的 30 天设备令牌存本地；切换账号必须清空；
   - 绑定码/设备令牌都不要写进 URL 日志或埋点。
3. 审核体验账号：
   - 用环境变量单独配置审核用绑定码/姓名/手机号，**不要提交仓库**；
   - 审核人员不需要真实微信账号，也不应依赖你的私人账号。
4. 管理员身份不能只看页面按钮或客户端字段；必须用服务端真实返回的 `adminEligible` 或权限字段判断，避免把普通用户误判为管理员。

### 8. 提交审核与常见拒绝原因

1. 提交审核前先在后台完成：
   - 基本资料；
   - 服务类目（需要管理员扫码）；
   - 小程序备案（需要主体资料与管理员人脸核验）；
   - 隐私保护指引提交成功。
2. 真实踩坑：个人主体提交 AI 问答/语音对话类小程序时可能被拒，原文类似：

```text
小程序服务内容涉及深度合成技术（如：AI问答、AI换脸视频、AI绘画等），
属个人主体尚未开放服务类目，建议申请企业主体类型小程序。
```

解决路径：
- 申请企业主体小程序并补充相应深度合成/增值电信类资质；或
- 先只作为内部工具/体验版使用，不对外发布；H5 入口作为过渡方案；
- 不要在审核版本里用隐蔽入口规避类目要求。
3. 页面必须有 AI 生成标识（本项目字幕/说明中标注“AI 生成”），并避免误导用户以为是真人。
4. 审核描述要如实写功能：实时语音对话、语音转文字、知识问答、如何退出/挂断、如何处理权限；不要写“仅内部测试”但实际开放公众使用。
5. 提交后保留受理/拒绝截图与回执；审核期间不要频繁改线上版本。

### 9. 发布后检查清单

- [ ] 正式版扫码打开正常，不再依赖开发版/体验版；
- [ ] `request` / `socket` 域名在生产环境校验通过；
- [ ] 隐私指引对正式版生效，首次进入弹出正确的麦克风授权；
- [ ] 真机外放通话 2 分钟以上无自循环、无异常打断；
- [ ] 静音/取消静音、挂断、再次拨打、切换账号正常；
- [ ] 断网/弱网提示清楚，不出现一直卡在“连接中”；
- [ ] 未开通用户看到开通引导；已开通用户能正常进入；
- [ ] 服务端健康检查 `ok: true, configured: true`；
- [ ] 记录小程序版本号、服务端 release/SHA256、回滚版本和备份路径；
- [ ] 如需回滚：先回滚服务端或小程序版本，再验证登录与通话。

## 扩展：PSTN / 电话拨号接入（规划）

通过真实电话号码拨入并和数字人通话，技术上可行，且本项目的协议边界已经预留：电话接入层只需把运营商/CPaaS 的媒体流转换成现有的 16kHz PCM + JSON 控制事件，再复用 `live-session.mjs` 或 `call-session.mjs`。

典型链路：

```text
手机/固话 → 运营商 PSTN → SIP 中继 / 云呼叫中心 / CPaaS
         → SIP RTP 或 WebSocket 媒体流
         → PSTN 适配器（G.711 8kHz ↔ PCM16 16kHz、DTMF、通话事件）
         → 现有语音网关（Live 或 Cascade）
```

需要补齐的工作：

1. **接入号码与资质**
   - 中国大陆固话/400/95 号码通常需要企业主体、实名、增值电信/呼叫中心资质或运营商审批；个人主体通常难以直接开通公众拨入号码。
   - 可先选择支持双向媒体流的云呼叫中心/CPaaS，或使用国际 DID（Twilio/Telnyx 等）做技术验证；国内正式号码需按运营商与平台合规要求办理。
   - 如果只做内部测试，可以先用 SIP 软电话 + 自建 FreeSWITCH/Asterisk 验证全链路。
2. **PSTN 媒体适配器**
   - 编解码：PSTN 常见 G.711 A-law/μ-law 8kHz；本项目需要 16kHz PCM 上行、24kHz PCM 下行，需要转码与重采样。
   - 协议：支持 SIP/RTP 或 CPaaS Media Streams WebSocket；处理呼入、振铃、接通、DTMF、挂断、转接与超时。
   - 鉴权：电话入口不能只凭来电号码继承个人档案；如需个人数据，应通过短信验证码/绑定码等方式验证，或限制为公开信息问答。
   - 延迟与回声：PSTN 侧通常带基础回声消除，但手机外放仍可能产生回声；继续沿用服务端闸门与尾音保护。
   - 窄带影响：8kHz 电话音质会降低 ASR 与 TTS 听感；多语言准确性优先建议 Cascade，中文实时感优先可测试 Live。
3. **合规与运营**
   - 开场明确告知对方为 AI 语音服务，遵守当地录音/隐私/反骚扰与营销外呼规定。
   - 对拨入/拨出做限流、黑名单、频次控制、账单保护与异常告警。
   - 通话录音与转写如需保存，应单独取得同意并设置加密/保留期限。

当前仓库未包含 PSTN 适配器代码（因为需要具体运营商/CPaaS 账号与媒体协议）。拿到号码与 CPaaS 文档后，可以在 `server/` 外新增 `pstn-adapter/`，调用同一套会话协议接入。

## 已知限制与后续方向

1. **Live 与多语言/自定义音色不可兼得**：受厂商 API 限制，Live 仅支持固定系统音色；需要多语言准确性和原品牌音色时请切换 Cascade。
2. **Live 流尾静音**：上游回复结束后仍持续输出静音帧，必须依赖 RMS 过滤和结束计时器，不能等连接关闭。
3. **回声打断取舍**：为杜绝外放自循环，播报期间默认阻止输入进入上游；普通音量语音打断能力有限，需要按钮或提高音量。后续可引入参考信号 AEC / 平台级回声消除。
4. **小程序录音无 AEC 参数**：服务端闸门是主要防线；不同机型/音量下高音量打断阈值可能需要调优。
5. **Live 小语种质量**：印尼语、日语等发音不稳定；不要用 Live 做多语言准确性承诺。
6. **混合架构**：后续可将 Live 作为前台理解与轮次控制，输出文本经多语言 TTS 播报，以同时获得双工感和多语言音色，但需要重新设计停顿对齐、打断与播放同步。
7. **外部 Agent/CLI 适配**：本仓库提供 QCA 适配器接口与只读工具策略，不包含具体业务 Agent 与学习中心实现；分享版提供通用 Chat 兜底用于本地跑通，生产接入时请替换为你自己的服务并做权限校验。
8. **提示词为示例**：`server/prompts/` 只保留通用示例，生产人设与业务资料请在部署环境覆盖，且不要提交到公开仓库。
9. **高管摘要的边界**：`executive` 字段由模型基于本轮回答填写，数字必须原样出现在回答/知识中才会保留；缺失的风险/下一步不会补造。它是决策辅助，不代替人工判断；正式使用请保留“关键决策请人工确认”的边界提示。
10. **人员画像信息边界**：只展示对话/知识中出现的人与有依据的背景；未提及成熟度/接触阶段按“待评估/首次接触”归类；姓名未知先显示角色占位，查到后回填；不根据姓名推测性别、年龄或性格。
11. **泳道图容量**：语义泳道模板支持 2-5 个角色、2-4 个阶段、最多 8 个活动、14 条连线；超过时请拆分为多张图。

---

## 开源协议

MIT License，详见 [LICENSE](./LICENSE)。

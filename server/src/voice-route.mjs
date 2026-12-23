const COMPLEX_PATTERNS = [
  /(帮我|请你|请帮我|替我)(查|找|做|写|分析|规划|设计|对比|总结|生成|安排|处理|排查|看看|评估|整理|制作)/,
  /(查一下|查查|搜索|联网|知识库|资料库|文档里|课程里|内部资料|报名底表|成绩|名单|联系方式|管理会话|后台|配置|工具|工作流|技能|skill|agent)/i,
  /(详细|深入|展开|完整|具体步骤|一步步|分步骤|方案|规划|对比分析|研究报告|长文|清单|表格|代码|程序|bug|报错|排查|架构)/i,
  /(流程设计|流程管理|AI\s*转型|组织变革|落地路径|实施路径)/i
];

export function needsQcaAgent(text, { maxChars = 80 } = {}) {
  const value = String(text || '').trim();
  if (!value) return false;
  if ([...value].length > maxChars) return true;
  return COMPLEX_PATTERNS.some(pattern => pattern.test(value));
}

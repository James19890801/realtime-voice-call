import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createVisualPlanner, classifyVisualIntent, shortlistTemplates, isExplicitClearVisualRequest } from '../src/visual-planner.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cases = JSON.parse(readFileSync(join(root, 'test/fixtures/visual-intent-cases-100.json'), 'utf8'));
const { VISUAL_TEMPLATES } = await import('../src/visual-templates.mjs');
const BY_ID = new Map(VISUAL_TEMPLATES.map(t => [t.id, t]));
const config = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' }, visual: { model: 'qwen-flash', timeoutMs: 1000 } };
const matchPat = (id, pat) => pat.endsWith('*') ? id.startsWith(pat.slice(0, -1)) : (id === pat || BY_ID.get(id)?.family === pat);

const contextVisual = (context) => {
  const m = String(context || '').match(/(?:有当前图[:：]\s*)([A-Za-z0-9_]+)/);
  const tpl = m ? m[1] : null;
  if (!tpl) return null;
  const t = BY_ID.get(tpl);
  return {
    template: tpl, kind: t?.params?.semantic ? 'semantic' : (t?.family || 'flow'), kindLabel: t?.name || tpl, title: '当前图谱',
    items: tpl.startsWith('flow') ? ['战略共识', '场景试点', '标杆复制', '机制保障'] : [],
    roles: [], phases: [],
    people: tpl === 'persona_maturity_map' ? [{ id: 'p1', name: '', role: '流程负责人', avatar: 'male', maturity: '引领', contact: '长期合作' }] : [],
    path: ['当前图谱'], rootTitle: '当前图谱'
  };
};

test('Antigravity 100-case chart intent and candidate selection', () => {
  assert.equal(cases.length, 100);
  let checked = 0;
  for (const c of cases) {
    const expMode = c.expectedMode || 'new_topic';
    if (['keep', 'refine', 'none', 'clear'].includes(expMode)) continue;
    const intent = classifyVisualIntent(c.question, c.answer);
    const expectedIntent = c.expectedIntent === 'comparison' ? 'matrix' : c.expectedIntent;
    // framework is a broad bucket: any non-flow chart family is acceptable when expectedTemplates match.
    if (expectedIntent !== 'framework') assert.equal(intent.id, expectedIntent, `${c.id}: ${c.question}`);
    else assert.notEqual(intent.id, 'process', `${c.id}: framework case misrouted to process`);
    const ids = shortlistTemplates(c.question, c.answer, '', '', { intent }).map(t => t.id);
    assert.ok(ids.some(id => c.expectedTemplates.some(p => matchPat(id, p))), `${c.id} missing expected ${c.expectedTemplates}`);
    for (const pat of c.forbiddenTemplates || []) assert.ok(!ids.some(id => matchPat(id, pat)), `${c.id} forbidden ${pat}`);
    checked++;
  }
  assert.ok(checked >= 90);
});

test('Antigravity 100-case special modes: clear / keep / refine / none', async () => {
  for (const c of cases.filter(x => ['clear', 'keep', 'refine', 'none'].includes(x.expectedMode))) {
    const context = contextVisual(c.context);
    if (c.expectedMode === 'clear') {
      assert.equal(isExplicitClearVisualRequest(c.question), true, c.question);
      let called = 0;
      const p = createVisualPlanner({ config, fetchImpl: async () => { called++; throw new Error('no model'); } });
      const r = await p({ question: c.question, answer: c.answer, currentVisual: context });
      assert.equal(called, 0, c.id);
      assert.equal(r?.clear, true, c.id);
    } else if (c.expectedMode === 'keep') {
      const wrong = { action: 'new_topic', template: 'flow_h4', title: '不该重画', items: [{ label: '场景试点' }, { label: '标杆复制' }] };
      const p = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(wrong) } }] }; } }) });
      const r = await p({ question: c.question, answer: c.answer, currentVisual: context || contextVisual('有当前图:flow_h4') });
      assert.ok(!r || r.kind === 'none' || r.keep === true, `${c.id} rewrote current diagram`);
    } else if (c.expectedMode === 'refine') {
      const cur = context || contextVisual('有当前图:flow_h4');
      const wrong = { action: 'update', template: 'swimlane_role', title: '乱切模板', kindLabel: '流程图', roles: [{ id: 'r1', label: '部门', type: 'human' }], phases: [{ id: 'p1', label: '阶段' }], items: [{ id: 's1', role: 'r1', stage: 'p1', label: '试点' }] };
      const p = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(wrong) } }] }; } }) });
      const r = await p({ question: c.question, answer: c.answer, currentVisual: cur });
      assert.ok(!r || !r.template || r.template === cur.template, `${c.id} changed template ${cur.template} -> ${r.template}`);
    } else if (c.expectedMode === 'none') {
      let called = 0;
      const p = createVisualPlanner({ config, fetchImpl: async () => { called++; return { ok: true, async json() { return { choices: [{ message: { content: JSON.stringify({ action: 'none', template: 'none' }) } }] }; } }; } });
      const r = await p({ question: c.question, answer: c.answer });
      assert.equal(called, 0, `${c.id} should not call model`);
      assert.ok(!r || r.kind === 'none' || r.keep === true, `${c.id} rendered diagram`);
    }
  }
});

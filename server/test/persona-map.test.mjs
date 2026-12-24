import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(root, 'src/h5/holo-engine.js'), 'utf8'), sandbox);
const { buildTemplatePlan } = sandbox.window.HoloEngine;

const slots = {
  kindLabel: '团队画像', title: '团队 AI 成熟度分布', subtitle: '纵轴 AI 成熟度 · 横轴首次接触→长期合作',
  blocks: {
    people: [
      { name: '张三', role: '流程负责人', avatar: 'male', maturity: '引领', contact: '长期合作' },
      { name: '李四', role: '产品经理', avatar: 'female', maturity: '探索', contact: '首次接触' },
      { name: '王五', role: '运营主管', avatar: 'female', maturity: '实践', contact: '接触中' },
      { name: '赵六', role: 'IT 负责人', avatar: 'neutral', maturity: '待评估', contact: '首次接触' }
    ]
  }
};

for (const width of [420, 339]) {
  test(`persona map renders clustered avatars without spaghetti connectors at width ${width}`, () => {
    const plan = buildTemplatePlan('persona_maturity_map', slots, width);
    const avatars = plan.parts.filter(p => p.type === 'avatar');
    const panels = plan.decor.filter(d => d.type === 'panel');
    const paths = plan.parts.filter(p => p.type === 'path' || (p.type === 'line' && p.y1 > 80));
    assert.equal(avatars.length, 4);
    assert.equal(panels.length, 4);
    assert.equal(paths.length, 0);
    assert.ok(plan.height >= 300);
    // avatars are separated and inside the plot area
    for (let i = 0; i < avatars.length; i++) {
      const a = avatars[i];
      assert.ok(a.cx > 50 && a.cx < width - 8);
      for (let j = i + 1; j < avatars.length; j++) {
        const b = avatars[j];
        assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= 18);
      }
    }
    assert.ok(plan.parts.some(p => p.type === 'text' && /AI 成熟度/.test(p.text)));
    assert.ok(plan.parts.some(p => p.type === 'text' && /首次接触 → 长期合作/.test(p.text)));
  });
}

test('persona map keeps only grounded people and explicit avatar info', async () => {
  const { createVisualPlanner } = await import('../src/visual-planner.mjs');
  const config = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' }, visual: { model: 'qwen-flash', timeoutMs: 4500 } };
  const content = {
    action: 'new_topic', template: 'persona_maturity_map', title: '团队 AI 成熟度画像', kindLabel: '人员画像',
    blocks: { people: [
      { name: '张三', role: '流程负责人', avatar: 'male', maturity: '引领', contact: '长期合作' },
      { name: '李四', role: '产品经理', avatar: 'female', maturity: '探索', contact: '首次接触' },
      { name: '编造的人', role: '不存在', avatar: 'female', maturity: '实践', contact: '接触中' }
    ] }
  };
  const planner = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(content) } }] }; } }) });
  const scene = await planner({
    question: '帮我看看团队里张三和李四的情况，画个画像。',
    answer: '张三是男同事，一直在长期合作，AI 应用已经引领团队；李四是女同事，刚接触，还在探索阶段。',
    explicitDraw: true
  });
  assert.equal(scene.template, 'persona_maturity_map');
  assert.equal(scene.slots.layout, 'persona');
  assert.deepEqual(scene.slots.blocks.people.map(p => p.name), ['张三', '李四']);
  assert.equal(scene.slots.blocks.people[0].avatar, 'male');
  assert.equal(scene.slots.blocks.people[1].avatar, 'female');
  assert.equal(scene.slots.blocks.people[0].maturity, '引领');
  assert.equal(scene.slots.blocks.people[1].contact, '首次接触');
});

test('unnamed persona placeholders keep position and get name filled in on a later turn', async () => {
  const { createVisualPlanner } = await import('../src/visual-planner.mjs');
  const config = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' }, visual: { model: 'qwen-flash', timeoutMs: 4500 } };
  const first = {
    action: 'new_topic', template: 'persona_maturity_map', title: '团队 AI 成熟度画像', kindLabel: '人员画像',
    blocks: { people: [
      { id: 'flow-owner', name: '', role: '流程负责人', avatar: 'male', maturity: '引领', contact: '长期合作' },
      { id: 'pm', name: '', role: '产品经理', avatar: 'female', maturity: '探索', contact: '首次接触' }
    ] }
  };
  const p1 = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(first) } }] }; } }) });
  const scene1 = await p1({
    question: '团队里一位流程负责人和一位产品经理的情况怎么样？画个画像。',
    answer: '有一位男同事是流程负责人，长期合作，AI 应用已经引领；还有一位女同事做产品经理，刚接触，还在探索阶段。',
    explicitDraw: true
  });
  assert.equal(scene1.template, 'persona_maturity_map');
  assert.deepEqual(scene1.slots.blocks.people.map(p => p.name), ['', '']);
  assert.deepEqual(scene1.slots.blocks.people.map(p => p.role), ['流程负责人', '产品经理']);
  assert.equal(scene1.slots.blocks.people[0].avatar, 'male');
  assert.equal(scene1.slots.blocks.people[1].avatar, 'female');

  const currentVisual = {
    template: scene1.template, kind: scene1.kind, kindLabel: scene1.kindLabel, title: scene1.title,
    items: [], roles: [], phases: [], path: scene1.path || [], rootTitle: scene1.rootTitle || scene1.title,
    people: scene1.slots.blocks.people
  };
  const second = {
    action: 'update', template: 'persona_maturity_map', title: '团队 AI 成熟度画像', kindLabel: '人员画像',
    blocks: { people: [
      { id: 'flow-owner', name: '张三', role: '流程负责人', avatar: 'male', maturity: '引领', contact: '长期合作' },
      { id: 'pm', name: '李四', role: '产品经理', avatar: 'female', maturity: '探索', contact: '首次接触' }
    ] }
  };
  const p2 = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(second) } }] }; } }) });
  const scene2 = await p2({
    question: '刚才那位流程负责人叫张三，产品经理叫李四。',
    answer: '刚才那位流程负责人叫张三，他是男同事，长期合作，AI 应用已经引领；产品经理叫李四，女同事，刚接触还在探索。',
    thread: '用户：团队里一位流程负责人和一位产品经理的情况怎么样？\n小詹：有一位男同事是流程负责人……',
    currentVisual,
    explicitDraw: false
  });
  assert.equal(scene2.template, 'persona_maturity_map');
  assert.deepEqual(scene2.slots.blocks.people.map(p => p.name), ['张三', '李四']);
  assert.deepEqual(scene2.slots.blocks.people.map(p => p.role), ['流程负责人', '产品经理']);
  assert.equal(scene2.slots.blocks.people[0].avatar, 'male');
  assert.equal(scene2.slots.blocks.people[1].avatar, 'female');
  assert.equal(scene2.slots.blocks.people[0].maturity, '引领');
  assert.equal(scene2.slots.blocks.people[1].contact, '首次接触');
});

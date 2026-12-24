import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = readFileSync(join(root, 'src/h5/holo-engine.js'), 'utf8');
const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(bundle, sandbox);
const { buildTemplatePlan } = sandbox.window.HoloEngine;

const slots = {
  kindLabel: '订单交付',
  title: '订单到交付跨部门泳道',
  roles: [
    { id: 'customer', label: '客户', type: 'human' },
    { id: 'sales', label: '销售', type: 'human' },
    { id: 'finance', label: '财务', type: 'human' },
    { id: 'warehouse', label: '仓库', type: 'human' },
    { id: 'logistics', label: '物流', type: 'human' }
  ],
  phases: [{ id: 'p1', label: '受理' }, { id: 'p2', label: '审核' }, { id: 'p3', label: '执行' }, { id: 'p4', label: '归档' }],
  items: [
    { id: 's1', role: 'customer', stage: 'p1', label: '提交订单', detail: '线上提交采购订单', kind: 'start' },
    { id: 's2', role: 'sales', stage: 'p1', label: '录入订单', detail: '核对产品与交期', kind: 'process' },
    { id: 's3', role: 'finance', stage: 'p2', label: '信用审核', detail: '额度与账期校验', kind: 'decision' },
    { id: 's4', role: 'sales', stage: 'p2', label: '补充资料', detail: '补交授信材料', kind: 'process' },
    { id: 's5', role: 'finance', stage: 'p3', label: '确认收款', detail: '到账核销', kind: 'process' },
    { id: 's6', role: 'warehouse', stage: 'p3', label: '拣货打包', detail: '复核与出库交接', kind: 'process' },
    { id: 's7', role: 'logistics', stage: 'p3', label: '发货交接', detail: '预约承运并回传单号', kind: 'process' },
    { id: 's8', role: 'customer', stage: 'p4', label: '签收归档', detail: '确认收货并归档', kind: 'end' }
  ],
  edges: [
    { from: 's1', to: 's2' }, { from: 's2', to: 's3' }, { from: 's3', to: 's5', label: '是' }, { from: 's3', to: 's4', label: '否' },
    { from: 's4', to: 's3', label: '补材料' }, { from: 's5', to: 's6' }, { from: 's6', to: 's7' }, { from: 's7', to: 's8' }
  ]
};

function segmentCrosses(a, b, rect) {
  const x0 = rect.x + 1.2, x1 = rect.x + rect.w - 1.2, y0 = rect.y + 1.2, y1 = rect.y + rect.h - 1.2;
  if (Math.abs(a[0] - b[0]) < 0.2) {
    const x = a[0], ya = Math.min(a[1], b[1]), yb = Math.max(a[1], b[1]);
    return x > x0 && x < x1 && yb > y0 && ya < y1;
  }
  if (Math.abs(a[1] - b[1]) < 0.2) {
    const y = a[1], xa = Math.min(a[0], b[0]), xb = Math.max(a[0], b[0]);
    return y > y0 && y < y1 && xb > x0 && xa < x1;
  }
  return false;
}

for (const width of [420, 339, 280]) {
  test(`swimlane routes avoid entities and respect left-to-right at width ${width}`, () => {
    const plan = buildTemplatePlan('swimlane_role', slots, width);
    const ids = new Set(slots.items.map(i => i.label));
    const labels = new Set(slots.roles.map(r => r.label));
    const rects = [];
    for (const part of plan.parts) {
      if (part.type === 'card' && (ids.has(part.label) || labels.has(part.label))) rects.push({ label: part.label, x: part.x, y: part.y, w: part.w, h: part.h });
      if (part.type === 'decision') rects.push({ label: part.label, x: part.cx - part.w / 2, y: part.cy - part.h / 2, w: part.w, h: part.h });
    }
    assert.equal(rects.filter(r => ids.has(r.label)).length, 8);
    const paths = plan.parts.filter(p => p.type === 'path');
    assert.equal(paths.length, 8);
    let hits = 0;
    for (const path of paths) {
      for (let i = 0; i < path.points.length - 1; i++) {
        for (const rect of rects) if (segmentCrosses(path.points[i], path.points[i + 1], rect)) hits++;
      }
      // every segment is strictly orthogonal
      for (let i = 0; i < path.points.length - 1; i++) {
        const a = path.points[i], b = path.points[i + 1];
        assert.ok(Math.abs(a[0] - b[0]) < 0.2 || Math.abs(a[1] - b[1]) < 0.2);
      }
    }
    assert.equal(hits, 0);
    // rework edge exits and enters through the top channel, never left/right
    const rework = paths[4].points;
    assert.ok(rework[1][1] < rework[0][1], 'rework exits upward');
    assert.ok(rework[rework.length - 1][1] > rework[rework.length - 2][1], 'rework enters downward from top');
    assert.ok(plan.parts.some(p => p.type === 'tag' && p.label === '否'));
    assert.ok(plan.parts.some(p => p.type === 'tag' && p.label === '补材料'));
  });
}

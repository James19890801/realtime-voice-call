function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function short(v, n = 8) { return String(v || '').trim().slice(0, n); }

function label(id, text, x, y, w, h, opts = {}) {
  return Object.assign({
    id, text: short(text, 14), x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h),
    fontPx: 11, derived: false, align: 'center'
  }, opts);
}

function box(p, x, y, w, h, opts = {}) {
  p.push({ type: 'rect', x, y, w, h, r: opts.r ?? 7, fill: opts.fill || 'rgba(12,28,44,0.86)', stroke: opts.stroke || 'rgba(125,168,247,0.42)', lineWidth: opts.lineWidth || 1.2, dash: !!opts.dash });
}
function line(p, x1, y1, x2, y2, opts = {}) {
  p.push({ type: 'line', x1, y1, x2, y2, stroke: opts.stroke || 'rgba(125,168,247,0.5)', lineWidth: opts.lineWidth || 1.2, dash: !!opts.dash });
}
function arrow(p, x1, y1, x2, y2, opts = {}) {
  line(p, x1, y1, x2, y2, opts);
  const a = Math.atan2(y2 - y1, x2 - x1);
  const len = opts.head || 6;
  const col = opts.stroke || 'rgba(79,209,184,0.72)';
  p.push({ type: 'poly', points: [[x2, y2], [x2 - len * Math.cos(a - 0.45), y2 - len * Math.sin(a - 0.45)], [x2 - len * Math.cos(a + 0.45), y2 - len * Math.sin(a + 0.45)]], fill: col, stroke: col, lineWidth: 0.6 });
}
function poly(p, points, opts = {}) {
  p.push({ type: 'poly', points, fill: opts.fill || 'rgba(12,28,44,0.82)', stroke: opts.stroke || 'rgba(125,168,247,0.42)', lineWidth: opts.lineWidth || 1.2, dash: !!opts.dash });
}
function curve(p, pts, opts = {}) {
  p.push({ type: 'curve', pts, stroke: opts.stroke || 'rgba(125,168,247,0.5)', lineWidth: opts.lineWidth || 1.2, dash: !!opts.dash });
}

function layoutFlow(scene, W) {
  const nodes = scene.nodes || [];
  const p = [], labels = [];
  const isSnake = nodes.length >= 4;
  const rows = isSnake ? [nodes.slice(0, 3), nodes.slice(3)] : [nodes];
  const H = isSnake ? 156 : 118;
  const positions = [];
  rows.forEach((row, r) => {
    const n = Math.max(1, row.length);
    const gap = 14;
    const bw = clamp((W - 16 - gap * (n - 1)) / n, 52, 130);
    const total = bw * n + gap * (n - 1);
    const startX = (W - total) / 2;
    const y = isSnake ? (r === 0 ? 8 : 90) : 30;
    positions[r] = [];
    row.forEach((node, i) => {
      const x = startX + i * (bw + gap);
      positions[r].push({ x, y, w: bw, h: 44, cx: x + bw / 2 });
      box(p, x, y, bw, 44, { dash: node.derived, stroke: node.derived ? 'rgba(243,202,122,0.55)' : undefined });
      labels.push(label('n' + r + i, node.label, x + 4, y + 4, bw - 8, 36, { derived: node.derived }));
      if (i < row.length - 1) arrow(p, x + bw + 2, y + 22, x + bw + gap - 2, y + 22);
    });
  });
  if (isSnake && positions[0]?.length && positions[1]?.length) {
    const a = positions[0][positions[0].length - 1];
    const b = positions[1][0];
    curve(p, [[a.cx, a.y + a.h], [a.cx, 76], [b.cx, 76], [b.cx, b.y]], { stroke: 'rgba(79,209,184,0.6)' });
    arrow(p, b.cx, b.y - 8, b.cx, b.y, { stroke: 'rgba(79,209,184,0.72)' });
  }
  return { width: W, height: H, primitives: p, labels };
}

function layoutTree(scene, W) {
  const nodes = (scene.treeNodes && scene.treeNodes.length ? scene.treeNodes : (scene.nodes || []).map((n, i) => ({ label: n.label, parent: i ? 0 : null, derived: n.derived })));
  const p = [], labels = [];
  const rows = [];
  nodes.forEach((n, i) => {
    const parent = n.parent !== undefined ? n.parent : (i ? 0 : null);
    const level = parent === null || parent < 0 ? 0 : Math.min(2, (rows[parent]?.level ?? 0) + 1);
    if (!rows[i]) rows[i] = { level };
    if (!rows.filter((r, j) => j < i && r.level === level).length) { /* keep */ }
    const same = rows.map((r, j) => ({ r, j })).filter(x => x.j < i && x.r.level === level);
    // assign level based on parent chain
    let depth = 0, cur = i;
    const seen = new Set([i]);
    while (nodes[cur] && nodes[cur].parent !== null && nodes[cur].parent !== undefined && !seen.has(nodes[cur].parent)) {
      seen.add(nodes[cur].parent); cur = nodes[cur].parent; depth++;
    }
    rows[i] = { level: Math.min(2, depth), node: n, parent: n.parent ?? (i ? 0 : null) };
  });
  const levels = [0, 1, 2].map(l => nodes.map((n, i) => ({ n, i })).filter(x => rows[x.i].level === l));
  const activeLevels = levels.filter(l => l.length);
  const H = activeLevels.length >= 3 ? 214 : activeLevels.length === 2 ? 164 : 120;
  const rowYs = activeLevels.length >= 3 ? [6, 78, 150] : activeLevels.length === 2 ? [20, 96] : [32];
  const pos = {};
  activeLevels.forEach((items, ri) => {
    const n = items.length;
    const gap = n > 4 ? 6 : 10;
    const bw = clamp((W - 16 - gap * (n - 1)) / n, 30, 120);
    const total = bw * n + gap * (n - 1);
    const startX = (W - total) / 2;
    items.forEach((item, i) => {
      const x = startX + i * (bw + gap), y = rowYs[ri];
      pos[item.i] = { x, y, w: bw, h: 40, cx: x + bw / 2, cy: y + 20 };
    });
  });
  nodes.forEach((n, i) => {
    const parent = n.parent !== null && n.parent !== undefined ? n.parent : null;
    if (parent !== null && pos[parent] && pos[i]) {
      const a = pos[parent], b = pos[i];
      const midY = (a.y + a.h + b.y) / 2;
      line(p, a.cx, a.y + a.h, a.cx, midY, { stroke: 'rgba(125,168,247,0.45)' });
      line(p, a.cx, midY, b.cx, midY, { stroke: 'rgba(125,168,247,0.45)' });
      line(p, b.cx, midY, b.cx, b.y, { stroke: 'rgba(125,168,247,0.45)' });
    }
  });
  nodes.forEach((n, i) => {
    const q = pos[i]; if (!q) return;
    box(p, q.x, q.y, q.w, q.h, { dash: n.derived, stroke: n.derived ? 'rgba(243,202,122,0.55)' : undefined });
    labels.push(label('t' + i, n.label, q.x + 4, q.y + 4, q.w - 8, q.h - 8, { derived: n.derived }));
  });
  return { width: W, height: H, primitives: p, labels };
}

function layoutPyramid(scene, W) {
  const layers = (scene.layers || []).slice(0, 4);
  const p = [], labels = [];
  const H = 154;
  const cx = W / 2, topY = 8, baseY = H - 8, half = Math.min(W / 2 - 8, 152);
  const n = Math.max(1, layers.length);
  const gap = 3;
  const lh = (baseY - topY - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const y0 = topY + i * (lh + gap), y1 = y0 + lh;
    const f0 = (y0 - topY) / (baseY - topY), f1 = (y1 - topY) / (baseY - topY);
    const hw0 = half * f0, hw1 = half * f1;
    const layer = layers[i];
    if (i === 0) poly(p, [[cx, y0], [cx + hw1, y1], [cx - hw1, y1]], { fill: 'rgba(79,209,184,0.22)', stroke: layer.derived ? 'rgba(243,202,122,0.55)' : 'rgba(159,232,218,0.5)', dash: layer.derived });
    else poly(p, [[cx - hw0, y0], [cx + hw0, y0], [cx + hw1, y1], [cx - hw1, y1]], { fill: 'rgba(125,168,247,0.16)', stroke: layer.derived ? 'rgba(243,202,122,0.55)' : 'rgba(159,232,218,0.46)', dash: layer.derived });
    labels.push(label('py' + i, layer.label, cx - hw1 * 0.72, y0 + 3, hw1 * 1.44, lh - 4, { derived: layer.derived }));
  }
  return { width: W, height: H, primitives: p, labels };
}

function layoutArchitecture(scene, W) {
  const layers = (scene.layers || []).slice(0, 4);
  const p = [], labels = [];
  const H = clamp(44 * layers.length + 12 * Math.max(0, layers.length - 1) + 12, 110, 210);
  const gap = 10, lh = (H - 12 - gap * (layers.length - 1)) / Math.max(1, layers.length);
  layers.forEach((layer, i) => {
    const y = 6 + i * (lh + gap);
    box(p, 6, y, W - 12, lh, { r: 6, fill: 'rgba(11,25,40,0.86)', stroke: layer.derived ? 'rgba(243,202,122,0.5)' : 'rgba(125,168,247,0.38)', dash: layer.derived });
    labels.push(label('al' + i, layer.label, 10, y + 4, 58, lh - 8, { align: 'center', fontPx: 10, derived: layer.derived }));
    const items = layer.items || [];
    const avail = W - 86;
    const n = Math.max(1, items.length);
    const bw = clamp((avail - 6 * (n - 1)) / n, 40, 110);
    const start = 72;
    items.forEach((item, j) => {
      const x = start + j * (bw + 6);
      box(p, x, y + 7, bw, lh - 14, { r: 4, fill: 'rgba(79,209,184,0.10)', stroke: 'rgba(79,209,184,0.34)' });
      labels.push(label('ai' + i + '_' + j, item.label, x + 2, y + 9, bw - 4, lh - 18, { fontPx: 10, derived: item.derived }));
    });
    if (i < layers.length - 1) {
      const ax = W - 34;
      arrow(p, ax, y + lh + 1, ax, y + lh + gap - 1, { stroke: 'rgba(79,209,184,0.7)' });
    }
  });
  return { width: W, height: H, primitives: p, labels };
}

function layoutHouse(scene, W) {
  const h = scene.house || {};
  const p = [], labels = [];
  const H = 214;
  const roofY = 6, roofH = 58, wallY = 72, wallH = 86, baseY = 166;
  poly(p, [[W / 2, roofY], [W - 12, roofY + roofH], [12, roofY + roofH]], { fill: 'rgba(243,202,122,0.18)', stroke: 'rgba(243,202,122,0.55)' });
  labels.push(label('hroof', h.roof || h.beam || '目标', W * 0.24, roofY + 24, W * 0.52, 28, { fontPx: 12 }));
  const hasCore = !!h.core;
  if (hasCore) {
    box(p, 14, wallY, W - 28, 30, { r: 5, fill: 'rgba(243,202,122,0.14)', stroke: 'rgba(243,202,122,0.45)', dash: true });
    labels.push(label('hcore', h.core, 18, wallY + 4, W - 36, 22, { fontPx: 11 }));
  }
  const pillars = (h.pillars || []).slice(0, 4);
  const n = Math.max(1, pillars.length);
  const pY = hasCore ? wallY + 36 : wallY;
  const pH = hasCore ? wallH - 36 : wallH;
  const gap = 8, pw = (W - 24 - gap * (n - 1)) / n;
  pillars.forEach((pLabel, i) => {
    const x = 12 + i * (pw + gap);
    box(p, x, pY, pw, pH, { r: 4, fill: 'rgba(79,209,184,0.14)', stroke: 'rgba(159,232,218,0.45)' });
    labels.push(label('hp' + i, pLabel, x + 3, pY + 5, pw - 6, pH - 10, { fontPx: 11 }));
  });
  const foundations = (h.foundation || []).slice(0, 2);
  const fn = Math.max(1, foundations.length);
  const fw = (W - 24 - 8 * (fn - 1)) / fn;
  foundations.forEach((fLabel, i) => {
    const x = 12 + i * (fw + 8);
    box(p, x, baseY, fw, 38, { r: 4, fill: 'rgba(125,168,247,0.14)', stroke: 'rgba(125,168,247,0.4)' });
    labels.push(label('hf' + i, fLabel, x + 3, baseY + 5, fw - 6, 28, { fontPx: 11, derived: /基础|底座|平台|数据/.test(fLabel) }));
  });
  line(p, 12, baseY - 2, W - 12, baseY - 2, { stroke: 'rgba(243,202,122,0.45)' });
  return { width: W, height: H, primitives: p, labels };
}

function layoutValueChain(scene, W) {
  const v = scene.valueChain || {};
  const p = [], labels = [];
  const H = 208;
  const leftW = Math.round(W * 0.82);
  const rightX = leftW + 4;
  const support = (v.support || []).slice(0, 3);
  const primary = (v.primary || []).slice(0, 5);
  const topY = 8, topH = 74;
  const supN = Math.max(1, support.length);
  const sh = (topH - 4 * (supN - 1)) / supN;
  support.forEach((s, i) => {
    const y = topY + i * (sh + 4);
    box(p, 6, y, leftW - 4, sh, { r: 4, fill: 'rgba(125,168,247,0.12)', stroke: 'rgba(125,168,247,0.38)' });
    labels.push(label('vs' + i, s, 10, y + 4, leftW - 16, sh - 8, { fontPx: 11 }));
  });
  const lowY = topY + topH + 10, lowH = H - lowY - 8;
  const n = Math.max(1, primary.length);
  const cw = (leftW - 8) / n;
  primary.forEach((s, i) => {
    const x = 6 + i * cw;
    const notch = 12;
    const pts = i === 0
      ? [[x, lowY], [x + cw - 2, lowY], [x + cw + notch - 2, lowY + lowH / 2], [x + cw - 2, lowY + lowH], [x, lowY + lowH]]
      : [[x, lowY], [x + cw - 2, lowY], [x + cw + notch - 2, lowY + lowH / 2], [x + cw - 2, lowY + lowH], [x, lowY + lowH], [x + notch, lowY + lowH / 2]];
    poly(p, pts, { fill: 'rgba(79,209,184,0.18)', stroke: 'rgba(159,232,218,0.5)' });
    labels.push(label('vp' + i, s, x + (i ? 10 : 4), lowY + 6, cw - 16, lowH - 12, { fontPx: 10 }));
  });
  poly(p, [[rightX, topY], [W - 6, topY], [W - 6, H - 8], [rightX, H - 8], [rightX + 14, H / 2]], { fill: 'rgba(243,202,122,0.18)', stroke: 'rgba(243,202,122,0.55)' });
  labels.push(label('vm', v.margin || '价值', rightX + 12, H / 2 - 18, W - rightX - 18, 36, { fontPx: 11 }));
  return { width: W, height: H, primitives: p, labels };
}

function layoutMindMap(scene, W) {
  const m = scene.mindMap || {};
  const branches = (m.branches || []).slice(0, 5);
  const p = [], labels = [];
  const H = clamp(44 + branches.length * 34, 132, 214);
  const rootW = 68, rootH = 40;
  const rootX = 8, rootY = (H - rootH) / 2;
  box(p, rootX, rootY, rootW, rootH, { r: 10, fill: 'rgba(243,202,122,0.16)', stroke: 'rgba(243,202,122,0.55)' });
  labels.push(label('mr', m.root || '主题', rootX + 4, rootY + 5, rootW - 8, rootH - 10, { fontPx: 11 }));
  const bx = 126, bw = W - bx - 8;
  branches.forEach((b, i) => {
    const y = 8 + i * ((H - 16) / Math.max(1, branches.length));
    const combined = [b.label, ...(b.children || []).slice(0, 1)].filter(Boolean).join(' · ');
    box(p, bx, y, bw, 28, { r: 6, fill: 'rgba(10,26,42,0.82)', stroke: 'rgba(125,168,247,0.36)' });
    labels.push(label('mb' + i, combined, bx + 4, y + 4, bw - 8, 20, { fontPx: 10 }));
    const y2 = y + 14;
    curve(p, [[rootX + rootW, rootY + rootH / 2], [rootX + rootW + 22, rootY + rootH / 2], [bx - 22, y2], [bx - 2, y2]], { stroke: 'rgba(79,209,184,0.55)' });
  });
  return { width: W, height: H, primitives: p, labels };
}

function layoutCycle(scene, W) {
  const c = scene.cycle || {};
  const nodes = (c.nodes || []).slice(0, 6);
  const p = [], labels = [];
  const H = 170;
  const cx = W / 2, cy = H / 2, rx = Math.min(W / 2 - 42, 128), ry = 58;
  p.push({ type: 'ellipse', cx, cy, rx, ry, stroke: 'rgba(125,168,247,0.35)', lineWidth: 1.4, dash: true });
  nodes.forEach((s, i) => {
    const a = (-Math.PI / 2) + i * (Math.PI * 2 / Math.max(1, nodes.length));
    const x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a);
    box(p, x - 34, y - 15, 68, 28, { r: 8, fill: 'rgba(12,28,44,0.9)', stroke: 'rgba(79,209,184,0.48)' });
    labels.push(label('cy' + i, s, x - 31, y - 11, 62, 20, { fontPx: 10 }));
    const step = (Math.PI * 2 / Math.max(1, nodes.length));
    const aStart = a + step * 0.32, aEnd = a + step * 0.68;
    const sx = cx + rx * Math.cos(aStart), sy = cy + ry * Math.sin(aStart);
    const ex = cx + rx * Math.cos(aEnd), ey = cy + ry * Math.sin(aEnd);
    arrow(p, sx, sy, ex, ey, { stroke: 'rgba(79,209,184,0.58)', lineWidth: 1.1 });
  });
  if (c.center) labels.push(label('cc', c.center, cx - 46, cy - 12, 92, 24, { fontPx: 11, derived: true }));
  return { width: W, height: H, primitives: p, labels };
}

function layoutMatrix(scene, W) {
  const cells = (scene.cells || []).slice(0, 4);
  const p = [], labels = [];
  const H = 176;
  const x0 = 24, y0 = 16, gw = W - 34, gh = H - 34;
  const cols = 2, rows = Math.max(1, Math.ceil(cells.length / cols));
  const cw = gw / cols, ch = gh / rows;
  line(p, x0, y0, x0, y0 + gh, { stroke: 'rgba(243,202,122,0.45)' });
  line(p, x0, y0 + gh, x0 + gw, y0 + gh, { stroke: 'rgba(243,202,122,0.45)' });
  cells.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = x0 + col * cw, y = y0 + row * ch;
    box(p, x, y, cw - 4, ch - 4, { r: 5, fill: c.hot ? 'rgba(79,209,184,0.18)' : 'rgba(12,28,44,0.78)', stroke: c.derived ? 'rgba(243,202,122,0.5)' : 'rgba(125,168,247,0.36)', dash: c.derived });
    labels.push(label('mx' + i, c.label, x + 4, y + 4, cw - 12, ch - 12, { derived: c.derived }));
  });
  return { width: W, height: H, primitives: p, labels };
}

function layoutMetrics(scene, W) {
  const bars = (scene.bars || []).slice(0, 4);
  const p = [], labels = [];
  const H = clamp(40 + bars.length * 36, 100, 190);
  bars.forEach((b, i) => {
    const y = 14 + i * 36;
    labels.push(label('ml' + i, b.label, 8, y, 82, 22, { align: 'left', fontPx: 10 }));
    p.push({ type: 'rect', x: 94, y: y + 7, w: W - 160, h: 8, r: 4, fill: 'rgba(125,168,247,0.14)', stroke: 'transparent', lineWidth: 0 });
    p.push({ type: 'rect', x: 94, y: y + 7, w: Math.max(8, (W - 160) * clamp(b.value, 0, 100) / 100), h: 8, r: 4, fill: 'rgba(79,209,184,0.68)', stroke: 'rgba(79,209,184,0.5)', lineWidth: 0.5 });
    labels.push(label('mv' + i, b.display, W - 62, y, 56, 22, { align: 'right', fontPx: 10 }));
  });
  return { width: W, height: H, primitives: p, labels };
}

function layoutConcept(scene, W) {
  const nodes = (scene.nodes || []).slice(0, 5);
  const p = [], labels = [];
  const H = 160;
  nodes.forEach((n, i) => {
    const angle = (-Math.PI / 2) + i * (Math.PI * 2 / Math.max(1, nodes.length));
    const cx = W / 2 + Math.cos(angle) * Math.min(W / 2 - 62, 118);
    const cy = H / 2 + Math.sin(angle) * 48;
    box(p, cx - 36, cy - 16, 72, 32, { r: 9, fill: n.active ? 'rgba(79,209,184,0.18)' : 'rgba(12,28,44,0.86)', stroke: n.derived ? 'rgba(243,202,122,0.5)' : 'rgba(125,168,247,0.4)', dash: n.derived });
    labels.push(label('cg' + i, n.label, cx - 32, cy - 12, 64, 24, { fontPx: 10, derived: n.derived }));
    if (i > 0) {
      const prev = nodes[i - 1];
      const pa = (-Math.PI / 2) + (i - 1) * (Math.PI * 2 / Math.max(1, nodes.length));
      const px = W / 2 + Math.cos(pa) * Math.min(W / 2 - 62, 118);
      const py = H / 2 + Math.sin(pa) * 48;
      line(p, px, py, cx, cy, { stroke: 'rgba(125,168,247,0.35)', dash: true });
    }
  });
  return { width: W, height: H, primitives: p, labels };
}

function layoutDiagram(scene, stageW = 339) {
  const W = clamp(Number(stageW) || 339, 280, 420);
  const kind = scene && scene.kind || 'none';
  if (!scene || kind === 'none') return { width: W, height: 0, primitives: [], labels: [] };
  if (kind === 'house') return layoutHouse(scene, W);
  if (kind === 'value_chain') return layoutValueChain(scene, W);
  if (kind === 'problem_tree' || kind === 'tree') return layoutTree(scene, W);
  if (kind === 'mind_map') return layoutMindMap(scene, W);
  if (kind === 'pyramid') return layoutPyramid(scene, W);
  if (kind === 'architecture') return layoutArchitecture(scene, W);
  if (kind === 'flow' || kind === 'plan_cards') return layoutFlow(scene, W);
  if (kind === 'cycle') return layoutCycle(scene, W);
  if (kind === 'matrix') return layoutMatrix(scene, W);
  if (kind === 'metrics') return layoutMetrics(scene, W);
  if (kind === 'concept_graph') return layoutConcept(scene, W);
  return { width: W, height: 0, primitives: [], labels: [] };
}

module.exports = { layoutDiagram };

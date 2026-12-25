const { C, clamp } = require('./template-engine.js');
const { card, text, link, pathPart, circleNode } = require('./template-layouts.js');

const M = 10, TOP = 12, GAP = 8;

function tone(i) { return ['blue', 'teal', 'gold', 'violet'][i % 4]; }
function withDef(raw, def) { const r = raw || {}; return Object.assign({}, r, { label: r.label || (def && def.label) || '', detail: r.detail || (def && def.detail) || '' }); }

function box(p, x, y, w, h, item, opts = {}) {
  const it = item || {};
  let sub = it.detail || it.sub || '';
  const metric = it.metric || '';
  if (metric && w < 88) sub = sub ? `${sub} · ${metric}` : metric;
  return card(p, x, y, w, h, { label: it.label || '', sub, metric: w >= 88 ? metric : '' }, {
    index: opts.index, tone: opts.tone || 'blue', r: opts.r, labelSize: opts.labelSize, subSize: opts.subSize,
    badge: opts.badge, align: opts.align, dash: opts.dash
  });
}

function polyBlock(p, pts, block, opts = {}) {
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const b = block || {};
  const label = b.label || '';
  const detail = [b.detail, b.metric].filter(Boolean).join(' · ');
  return p.add({
    type: 'poly', points: pts, label, sub: detail,
    tone: opts.tone || 'blue', textX: minX, textY: minY, textW: maxX - minX, textH: maxY - minY,
    labelSize: opts.labelSize || 10, index: opts.index
  }, { dur: 440, gap: 90 });
}

function renderHouse(p, t, slots) {
  const sk = t.skeleton || {};
  const b = slots.blocks || {};
  const W = p.width;
  const roof = withDef(b.roof || sk.roof, sk.roof || { label: '屋顶', detail: '' });
  const pillars = (b.pillars || sk.pillars || []).slice(0, 4).map((p, i) => withDef(p, sk.pillars && sk.pillars[i]));
  const foundation = (b.foundation || sk.foundation || []).slice(0, 4).map((f, i) => withDef(f, sk.foundation && sk.foundation[i]));
  const center = withDef(b.center || sk.center, sk.center || { label: '中心', detail: '' });
  const annotations = (b.annotations || sk.annotations || []).slice(0, 2);
  const roofY = TOP + 4, roofH = 48;
  const roofPts = [[W / 2, roofY], [W - M - 2, roofY + roofH], [M + 2, roofY + roofH]];
  polyBlock(p, roofPts, { label: roof.label, detail: roof.detail, metric: roof.metric }, { tone: 'gold', labelSize: 11 });
  let y = roofY + roofH + 9;
  const rowH = 84;
  if (pillars.length === 2) {
    const gap = 8, sideW = (W - M * 2 - gap * 2 - 78) / 2;
    box(p, M + 2, y, sideW, rowH, pillars[0], { index: 1, tone: 'teal' });
    box(p, M + 2 + sideW + gap, y + 12, 78, rowH - 24, center, { index: 2, tone: 'gold', r: 10 });
    box(p, M + 2 + sideW + gap + 78 + gap, y, sideW, rowH, pillars[1], { index: 3, tone: 'blue' });
  } else {
    box(p, M + 2, y, W - M * 2 - 4, 34, center, { tone: 'gold', r: 9 });
    y += 40;
    const n = Math.max(1, pillars.length), gap = 7;
    const pw = (W - M * 2 - gap * (n - 1)) / n;
    pillars.forEach((pl, i) => box(p, M + i * (pw + gap), y, pw, 60, pl, { index: i + 1, tone: tone(i + 1) }));
    y += 60 + 8;
  }
  if (pillars.length === 2) y += rowH + 8;
  const fn = Math.max(1, foundation.length), fgap = 7;
  const fw = (W - M * 2 - fgap * (fn - 1)) / fn;
  const fh = foundation.length > 3 ? 42 : 44;
  foundation.forEach((f, i) => box(p, M + i * (fw + fgap), y, fw, fh, f, { tone: ['violet', 'blue', 'teal', 'gold'][i % 4], r: 7 }));
  y += fh + 8;
  annotations.forEach((a, i) => { const aw = (W - M * 2) / Math.max(1, annotations.length); text(p, M + 2 + i * aw, y, aw - 6, 18, a, { size: 8.2, color: C.gold, align: 'left', gap: 30, advance: false }); });
}

function renderForces(p, t, slots) {
  const sk = t.skeleton || {};
  const b = slots.blocks || {};
  const W = p.width, cx = W / 2, cy = 102;
  const center = { x: cx - 56, y: cy - 24, w: 112, h: 48 };
  const top = { x: cx - 58, y: TOP + 2, w: 116, h: 38 };
  const bottom = { x: cx - 58, y: cy + 66, w: 116, h: 38 };
  const left = { x: M + 2, y: cy - 38, w: 86, h: 50 };
  const right = { x: W - M - 2 - 86, y: cy - 38, w: 86, h: 50 };
  box(p, center.x, center.y, center.w, center.h, withDef(b.center, sk.center), { tone: 'gold', index: null });
  box(p, top.x, top.y, top.w, top.h, withDef(b.top, sk.top), { tone: 'blue' });
  box(p, bottom.x, bottom.y, bottom.w, bottom.h, withDef(b.bottom, sk.bottom), { tone: 'blue' });
  box(p, left.x, left.y, left.w, left.h, withDef(b.left, sk.left), { tone: 'teal' });
  box(p, right.x, right.y, right.w, right.h, withDef(b.right, sk.right), { tone: 'teal' });
  link(p, top, center, { arrow: true, gap: 20 });
  link(p, bottom, center, { arrow: true, gap: 20 });
  link(p, left, center, { arrow: true, gap: 20 });
  link(p, right, center, { arrow: true, gap: 20 });
}

function renderValueChain(p, t, slots) {
  const W = p.width, b = slots.blocks || {}, sk = t.skeleton || {};
  const skSup = (sk.support || []).map(x => ({ label: x }));
  const skPri = (sk.primary || []).map(x => ({ label: x }));
  const support = (b.support || skSup).slice(0, 4).map((x, i) => withDef(x, skSup[i]));
  const primary = (b.primary || skPri).slice(0, 5).map((x, i) => withDef(x, skPri[i]));
  const margin = withDef(b.margin, { label: sk.margin || '利润', detail: '' });
  const marginW = 30, marginX = W - M - marginW;
  let y = TOP + 14;
  text(p, M, TOP, 140, 12, '支持活动', { size: 8, color: C.sub, align: 'left', gap: 20, advance: false });
  const sw = (marginX - 8 - M) / Math.max(1, support.length);
  support.forEach((s, i) => box(p, M + i * sw, y, sw - 5, 38, s, { tone: 'blue', r: 6, subSize: 7.2 }));
  y += 46;
  const ph = 58, pw = (marginX - 8 - M) / Math.max(1, primary.length);
  primary.forEach((s, i) => box(p, M + i * pw, y, pw - 5, ph, s, { index: i + 1, tone: i === primary.length - 1 ? 'teal' : 'gold', r: 7, subSize: 7.5 }));
  const mb = { label: margin.label || '利润', detail: margin.detail || '', metric: margin.metric || '' };
  polyBlock(p, [[marginX, y], [W - M, y], [W - M, y + ph], [marginX, y + ph], [marginX + 10, y + ph / 2]], mb, { tone: 'gold', labelSize: 9 });
  text(p, M, y + ph + 6, 140, 12, '主活动', { size: 8, color: C.sub, align: 'left', gap: 20, advance: false });
}

function renderMatrix(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const cells = (b.cells && b.cells.length ? b.cells : sk.cells || []).slice(0, 9).map((c, i) => withDef(c, sk.cells && sk.cells[i]));
  const cols = b.cols || sk.cols || (cells.length === 9 ? 3 : 2);
  const rows = Math.max(1, Math.ceil(cells.length / cols));
  const xLabel = b.xLabel || sk.xLabel || '', yLabel = b.yLabel || sk.yLabel || '';
  const topH = (xLabel || yLabel) ? 18 : 0;
  if (yLabel) text(p, M, TOP, W - M * 2, 13, yLabel, { size: 8, color: C.gold, align: 'left', gap: 20, advance: false });
  const gridY = TOP + topH;
  const gap = 7;
  const cw = (W - M * 2 - gap * (cols - 1)) / cols;
  const cellH = cells.length <= 4 ? 76 : (cells.length <= 6 ? 60 : 52);
  cells.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    box(p, M + col * (cw + gap), gridY + row * (cellH + gap), cw, cellH, c, { tone: i === 0 ? 'teal' : (i === cells.length - 1 ? 'gold' : tone(i)), r: 8, subSize: cw < 90 ? 7.2 : 8.4 });
  });
  const bottom = gridY + rows * (cellH + gap) + 2;
  if (xLabel) text(p, M, bottom, W - M * 2, 14, xLabel, { size: 8, color: C.gold, align: 'right', gap: 20, advance: false });
}

function renderNetwork(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const center = withDef(b.center, sk.center || { label: '中心', detail: '' });
  const spokes = (b.spokes && b.spokes.length ? b.spokes : sk.spokes || []).slice(0, 6).map((sp, i) => withDef(sp, sk.spokes && sk.spokes[i]));
  const cx = W / 2, cy = 116;
  const rx = Math.min(118, W / 2 - 42), ry = 76;
  const cw = 86, ch = 44;
  const nodes = spokes.map((s, i) => {
    const a = (-Math.PI / 2) + i * Math.PI * 2 / Math.max(1, spokes.length);
    return { cx: cx + Math.cos(a) * rx, cy: cy + Math.sin(a) * ry, w: cw, h: ch };
  });
  nodes.forEach(n => {
    n.x = clamp(n.cx - cw / 2, M, W - M - cw); n.y = n.cy - ch / 2;
  });
  const centerNode = { x: cx - 48, y: cy - 22, w: 96, h: 44 };
  spokes.forEach((s, i) => {
    const n = nodes[i];
    const midX = (centerNode.x + centerNode.w - (centerNode.x + centerNode.w - n.x)) / 2;
    p.add({ type: 'line', x1: n.x + n.w / 2, y1: n.y + n.h / 2, x2: centerNode.x + centerNode.w / 2, y2: centerNode.y + centerNode.h / 2, arrow: false, color: C.strokeSoft, width: 1.1 }, { dur: 300, gap: 24 });
    void midX;
  });
  spokes.forEach((s, i) => box(p, nodes[i].x, nodes[i].y, cw, ch, s, { tone: tone(i + 1), r: 9, subSize: 7.4 }));
  box(p, centerNode.x, centerNode.y, centerNode.w, centerNode.h, center, { tone: 'gold', r: 12 });
}

function renderTree(p, t, slots) {
  const W = p.width, b = slots.blocks || {}, sk = t.skeleton || {};
  const root = b.root || { label: sk.root || '核心议题', detail: '' };
  const branches = (b.branches || []).slice(0, 4);
  const rootW = Math.min(150, W - M * 2 - 40), rootH = 44;
  const rootNode = { x: (W - rootW) / 2, y: TOP + 4, w: rootW, h: rootH };
  box(p, rootNode.x, rootNode.y, rootNode.w, rootNode.h, root, { tone: 'gold', r: 10 });
  if (!branches.length) return;
  const n = branches.length, gap = 8, cw = (W - M * 2 - gap * (n - 1)) / n;
  const branchY = rootNode.y + rootH + 28;
  const midY = rootNode.y + rootH + 14;
  branches.forEach((br, i) => {
    const x = M + i * (cw + gap);
    const node = { x, y: branchY, w: cw, h: 46 };
    pathPart(p, [[rootNode.x + rootW / 2, rootNode.y + rootH], [rootNode.x + rootW / 2, midY], [x + cw / 2, midY], [x + cw / 2, branchY]], { gap: 22 });
    box(p, x, branchY, cw, 46, br, { tone: tone(i + 1), r: 8, subSize: 7.2 });
    const children = (br.children || []).slice(0, 3);
    let cy = branchY + 54;
    children.forEach((c, j) => {
      const child = { x: x + 4, y: cy, w: cw - 8, h: 36 };
      p.add({ type: 'line', x1: x + cw / 2, y1: node.y + 46, x2: x + cw / 2, y2: child.y, arrow: false, color: C.strokeSoft, width: 1 }, { dur: 220, gap: 16 });
      box(p, child.x, child.y, child.w, child.h, c, { tone: 'violet', r: 6, subSize: 6.8 });
      cy += 42;
    });
  });
}

function renderVsm(p, t, slots) {
  const W = p.width, b = slots.blocks || {};
  const steps = (b.steps || []).slice(0, 5);
  if (steps.length < 2) return;
  const n = steps.length, gap = 12, cw = (W - M * 2 - gap * (n - 1)) / n;
  const y = TOP + 18;
  for (let i = 0; i < n; i++) {
    const x = M + i * (cw + gap);
    box(p, x, y, cw, 54, steps[i], { index: i + 1, tone: i === 0 ? 'gold' : (i === n - 1 ? 'teal' : 'blue'), r: 7, subSize: 7 });
    const dataY = y + 62;
    const d = steps[i];
    p.add({ type: 'card', x, y: dataY, w: cw, h: 42, r: 5, label: d.detail || '', sub: '', tone: 'blue', labelSize: 6.8, align: 'center' }, { dur: 360, gap: 44 });
    if (i < n - 1) {
      pathPart(p, [[x + cw, y + 27], [x + cw + gap - 2, y + 27]], { arrow: true, color: C.teal, gap: 18 });
      p.add({ type: 'poly', points: [[x + cw + 1, dataY + 4], [x + cw + gap - 3, dataY + 4], [x + cw + gap / 2, dataY + 15]], tone: 'gold', textX: 0, textY: 0, textW: 0, textH: 0 }, { dur: 260, gap: 18 });
    }
  }
  const leadY = y + 112;
  p.bg({ type: 'line', x1: M, y1: leadY, x2: W - M, y2: leadY, color: C.strokeSoft, width: 1, dash: true });
  text(p, M, leadY + 4, W - M * 2, 16, b.summary || '生产周期 / 增值时间 / 信息流', { size: 7.6, color: C.sub, align: 'left', gap: 40, advance: false });
}

function renderLayered(p, t, slots, layout) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const rawLayers = (b.layers || []).slice(0, 7);
  const defsL = sk.rows || sk.levels || [];
  const layers = rawLayers.map((l, i) => Object.assign({}, l, { label: l.label || (defsL[i] && defsL[i].label) || '' }));
  if (!layers.length) return;
  const orientation = b.orientation || sk.orientation || (layout === 'process_map' ? 'columns' : 'rows');
  if (orientation === 'columns') {
    const y0 = TOP + (b.e2e ? 24 : 0);
    if (b.e2e) text(p, M, TOP + 2, W - M * 2, 14, b.e2e, { size: 8.6, color: C.gold, align: 'center', gap: 20, advance: false });
    const cols = layers.length, gap = 7;
    const cw = (W - M * 2 - gap * (cols - 1)) / cols;
    let maxBottom = y0 + 24;
    layers.forEach((layer, ci) => {
      const x = M + ci * (cw + gap);
      p.add({ type: 'card', x, y: y0, w: cw, h: 24, r: 5, label: layer.label, sub: '', tone: ci === 0 ? 'gold' : (ci === cols - 1 ? 'teal' : 'blue'), labelSize: 7.4, align: 'center', index: null }, { dur: 320, gap: 60 });
      if (ci < cols - 1) pathPart(p, [[x + cw, y0 + 12], [x + cw + gap - 1, y0 + 12]], { arrow: true, gap: 18 });
      const items = (layer.items || []).slice(0, 4);
      const ih = items.length > 3 ? 42 : 46;
      items.forEach((it, ii) => {
        const ny = y0 + 30 + ii * (ih + 6);
        box(p, x, ny, cw, ih, it, { tone: tone(ci), r: 6, labelSize: 7.6, subSize: 6.6 });
        maxBottom = Math.max(maxBottom, ny + ih);
      });
    });
    void maxBottom;
    return;
  }
  const labelW = 74, gap = 6;
  let y = TOP + 2;
  layers.forEach((layer, li) => {
    const items = (layer.items || []).slice(0, 5);
    const n = Math.max(1, items.length), gapI = 5;
    const areaW = W - M * 2 - labelW - gap;
    const cw = (areaW - gapI * (n - 1)) / n;
    const h = 42;
    box(p, M, y, labelW, h, { label: layer.label, detail: '' }, { tone: li === 0 ? 'gold' : (li === layers.length - 1 ? 'teal' : 'blue'), r: 7, labelSize: 8.2 });
    items.forEach((it, i) => box(p, M + labelW + gap + i * (cw + gapI), y, cw, h, it, { tone: tone(li + i), r: 6, labelSize: 7.8, subSize: 6.6 }));
    if (li < layers.length - 1) pathPart(p, [[M + labelW / 2, y + h], [M + labelW / 2, y + h + 5]], { arrow: true, color: C.teal, gap: 16 });
    y += h + 13;
  });
}

function renderJourney(p, t, slots) {
  const W = p.width, b = slots.blocks || {}, sk = t.skeleton || {};
  const stages = (b.stages || []).slice(0, 5);
  let rows = [];
  if (Array.isArray(b.rows)) rows = b.rows.slice(0, 5);
  else if (b.rows && typeof b.rows === 'object') {
    rows = (sk.rows || []).map(r => ({ id: r.id, label: r.label, cells: stages.map((_, i) => { const v = b.rows[r.id]?.[i]; return typeof v === 'string' ? v : (v && (v.detail || v.label)) || ''; }) })).slice(0, 5);
  }
  if (stages.length < 2 || !rows.length) return;
  const labelW = 48, gap = 4, y0 = TOP + 2;
  const cw = (W - M * 2 - labelW - gap * (stages.length - 1)) / stages.length;
  stages.forEach((s, i) => {
    text(p, M + labelW + i * (cw + gap), y0, cw, 18, s, { size: 8, color: C.gold, weight: 600, gap: 24, advance: false });
  });
  let y = y0 + 22;
  rows.forEach((row, ri) => {
    const h = 40;
    box(p, M, y, labelW - 2, h, { label: row.label, detail: '' }, { tone: ri === 2 ? 'gold' : 'blue', r: 5, labelSize: 7.2 });
    (row.cells || []).slice(0, stages.length).forEach((cell, ci) => {
      const x = M + labelW + ci * (cw + gap);
      if (row.id === 'emotion') {
        const emo = cell || '—';
        box(p, x, y, cw, h, { label: emo, detail: '' }, { tone: /[低差负难差评]/.test(emo) ? 'violet' : 'teal', r: 6, labelSize: 7.4 });
      } else {
        box(p, x, y, cw, h, { label: cell || '', detail: '' }, { tone: ri === 3 ? 'violet' : (ri === 4 ? 'teal' : tone(ri)), r: 6, labelSize: 7, align: 'center' });
      }
    });
    y += h + 6;
  });
}

function renderSipoc(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  let cols = [];
  if (Array.isArray(b.columns)) cols = b.columns.slice(0, 5);
  else if (b.columns && typeof b.columns === 'object') {
    cols = (sk.columns || []).map(c => ({ id: c.id, label: c.label, items: (b.columns[c.id] || []).map(it => typeof it === 'string' ? { label: it.slice(0, 10), detail: '' } : it) }));
  } else cols = (sk.columns || []).slice(0, 5);
  cols = cols.map((c, i) => Object.assign({}, c, { label: c.label || (sk.columns && sk.columns[i] && sk.columns[i].label) || '' }));
  const gap = 5, cw = (W - M * 2 - gap * (cols.length - 1)) / cols.length;
  let maxBottom = TOP;
  cols.forEach((col, ci) => {
    const x = M + ci * (cw + gap);
    p.add({ type: 'card', x, y: TOP + 2, w: cw, h: 24, r: 5, label: col.label, sub: '', tone: ci === 2 ? 'gold' : tone(ci), labelSize: 7.4, align: 'center' }, { dur: 320, gap: 50 });
    const items = (col.items || []).slice(0, 4);
    items.forEach((it, ii) => {
      const y = TOP + 32 + ii * 42;
      box(p, x, y, cw, 36, it, { tone: 'blue', r: 5, labelSize: 7.2, subSize: 6.4 });
      maxBottom = Math.max(maxBottom, y + 36);
    });
  });
  void maxBottom;
}

function renderRaci(p, t, slots) {
  const W = p.width, roles = (slots.roles || []).slice(0, 4);
  const activities = (slots.items || []).slice(0, 6);
  if (!roles.length || !activities.length) return;
  const actW = Math.min(118, W * 0.36);
  const colW = (W - M * 2 - actW - 6) / roles.length;
  text(p, M + 4, TOP + 2, actW - 8, 16, '活动', { size: 8, color: C.sub, align: 'left', gap: 20, advance: false });
  roles.forEach((r, i) => text(p, M + actW + 6 + i * colW, TOP + 2, colW, 16, r.label, { size: 7.4, color: C.gold, weight: 600, gap: 24, advance: false }));
  let y = TOP + 22;
  activities.forEach((a, ri) => {
    p.add({ type: 'card', x: M, y, w: actW, h: 30, r: 5, label: a.label, sub: '', tone: tone(ri), labelSize: 7.6, align: 'left' }, { dur: 300, gap: 50 });
    roles.forEach((r, ci) => {
      const mark = (a.marks && a.marks[ci]) || '';
      const mx = M + actW + 6 + ci * colW + colW / 2;
      const color = mark === 'A' ? C.gold : (mark === 'R' ? C.teal : (mark === 'C' ? C.blue : C.dim));
      p.add({ type: 'circle', cx: mx, cy: y + 15, r: 10, label: mark || '·', sub: '', tone: mark === 'A' ? 'gold' : (mark === 'R' ? 'teal' : 'blue'), labelSize: 7.6 }, { dur: 260, gap: 22, delay: ci * 30 });
      void color;
    });
    y += 36;
  });
}

function renderA3(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const sections = (b.sections || sk.sections || []).slice(0, 8);
  const cols = 2, gap = 7;
  const cw = (W - M * 2 - gap * (cols - 1)) / cols;
  let y = TOP + 2;
  sections.forEach((s, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const h = 52;
    box(p, M + col * (cw + gap), y + row * (h + gap), cw, h, s, { tone: tone(i), r: 6, labelSize: 8.4, subSize: 7.2 });
  });
  y += Math.ceil(sections.length / cols) * 59;
  void y;
}

function renderCycle(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const skSteps = (sk.steps || []).map((x, i) => (typeof x === 'string' ? { id: 'c' + i, label: x } : x));
  const steps = (b.steps || skSteps).slice(0, 5).map((x, i) => withDef(x, skSteps[i]));
  if (!steps.length) return;
  const cx = W / 2, cy = 112;
  const rx = Math.min(122, W / 2 - 46), ry = 70;
  const cw = steps.length >= 5 ? 82 : 94, ch = 44;
  const nodes = steps.map((s, i) => {
    const a = (-Math.PI / 2) + i * Math.PI * 2 / steps.length;
    const x = clamp(cx + Math.cos(a) * rx - cw / 2, M, W - M - cw);
    const y = clamp(cy + Math.sin(a) * ry - ch / 2, TOP, 220);
    return { x, y, w: cw, h: ch };
  });
  p.bg({ type: 'ring', cx, cy, rx: Math.max(48, rx - 20), ry: Math.max(36, ry - 6), color: C.strokeSoft, dash: true });
  steps.forEach((s, i) => {
    const a = nodes[i], next = nodes[(i + 1) % nodes.length];
    if (i < steps.length - 1 || steps.length > 2) {
      const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = next.x + next.w / 2, by = next.y + next.h / 2;
      p.add({ type: 'curve', x1: ax, y1: ay, x2: bx, y2: by, cx, cy, arrow: true, color: C.teal, width: 1.2 }, { dur: 320, gap: 26 });
    }
    box(p, a.x, a.y, cw, ch, s, { index: i + 1, tone: i === 0 ? 'gold' : tone(i + 1), r: 8, labelSize: 8.2, subSize: 6.8 });
  });
  text(p, cx - 45, cy - 9, 90, 18, b.center || sk.center || '持续改善', { size: 8.6, color: C.gold, weight: 600, gap: 20, advance: false });
}

function renderCanvas(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const cells = (b.cells && b.cells.length ? b.cells : sk.cells || []).slice(0, 9).map((c, i) => withDef(c, sk.cells && sk.cells[i]));
  const cols = b.cols || sk.cols || 3;
  const rows = Math.ceil(cells.length / cols);
  const gap = 6, cw = (W - M * 2 - gap * (cols - 1)) / cols;
  const ch = cells.length > 6 ? 54 : 58;
  cells.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    box(p, M + col * (cw + gap), TOP + 2 + row * (ch + gap), cw, ch, c, { tone: tone(i), r: 6, labelSize: 7.4, subSize: 6.6 });
  });
  void rows;
}

function renderVpc(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const left = (b.left || sk.left || []).slice(0, 3).map((x, i) => withDef(x, sk.left && sk.left[i]));
  const right = (b.right || sk.right || []).slice(0, 3).map((x, i) => withDef(x, sk.right && sk.right[i]));
  const gap = 8, cw = (W - M * 2 - gap) / 2;
  const h = 48;
  const leftX = M, rightX = M + cw + gap;
  p.bg({ type: 'lane', x: leftX, y: TOP + 2, w: cw, h: left.length * (h + 6) + 22, label: '客户画像' });
  p.bg({ type: 'lane', x: rightX, y: TOP + 2, w: cw, h: right.length * (h + 6) + 22, label: '价值地图' });
  left.forEach((it, i) => box(p, leftX + 4, TOP + 20 + i * (h + 6), cw - 8, h, it, { tone: 'blue', r: 6, labelSize: 7.8, subSize: 6.8 }));
  right.forEach((it, i) => box(p, rightX + 4, TOP + 20 + i * (h + 6), cw - 8, h, it, { tone: i === 0 ? 'gold' : 'teal', r: 6, labelSize: 7.8, subSize: 6.8 }));
}

function renderFunnel(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const skStages = (sk.stages || []).map((x, i) => ({ label: x }));
  const stages = (b.stages || skStages).slice(0, 5).map((x, i) => withDef(x, skStages[i]));
  if (!stages.length) return;
  const n = stages.length, cx = W / 2, topY = TOP + 4, layerH = 38, gap = 5;
  const maxHalf = Math.min((W - M * 2) / 2, 150), minHalf = 26;
  stages.forEach((s, i) => {
    const y0 = topY + i * (layerH + gap), y1 = y0 + layerH;
    const h0 = maxHalf - (maxHalf - minHalf) * (i / n);
    const h1 = maxHalf - (maxHalf - minHalf) * ((i + 1) / n);
    polyBlock(p, [[cx - h0, y0], [cx + h0, y0], [cx + h1, y1], [cx - h1, y1]], s, { tone: i === 0 ? 'gold' : (i === n - 1 ? 'teal' : tone(i)), labelSize: 8.6 });
  });
}

function renderPipeline(p, t, slots) {
  const W = p.width, sk = t.skeleton || {}, b = slots.blocks || {};
  const skSteps = (sk.steps || []).map((x, i) => ({ label: x }));
  const steps = (b.steps || skSteps).slice(0, 8).map((x, i) => withDef(x, skSteps[i]));
  if (!steps.length) return;
  const cols = steps.length > 4 ? 4 : steps.length;
  const rows = Math.ceil(steps.length / cols);
  const gap = 10, cw = (W - M * 2 - gap * (cols - 1)) / cols;
  const ch = 46;
  const pos = steps.map((s, i) => {
    const r = Math.floor(i / cols), c = r % 2 === 0 ? i % cols : cols - 1 - (i % cols);
    return { x: M + c * (cw + gap), y: TOP + r * (ch + 22), w: cw, h: ch };
  });
  steps.forEach((s, i) => {
    if (i > 0) {
      const a = pos[i - 1], n = pos[i];
      if (a.y === n.y) pathPart(p, [[a.x + a.w, a.y + ch / 2], [n.x - 2, n.y + ch / 2]], { arrow: true, color: C.teal, gap: 18 });
      else pathPart(p, [[a.x + a.w / 2, a.y + ch], [a.x + a.w / 2, a.y + ch + 10], [n.x + n.w / 2, a.y + ch + 10], [n.x + n.w / 2, n.y]], { arrow: true, color: C.teal, gap: 18 });
    }
    box(p, pos[i].x, pos[i].y, cw, ch, s, { index: i + 1, tone: i === 0 ? 'gold' : (i === steps.length - 1 ? 'teal' : 'blue'), r: 7, labelSize: 7.8, subSize: 6.6 });
  });
  void rows;
}

function renderRoadmap(p, t, slots) {
  const W = p.width, b = slots.blocks || {};
  const phases = (b.phases || []).slice(0, 4);
  if (!phases.length) return;
  const n = phases.length, gap = 8, cw = (W - M * 2 - gap * (n - 1)) / n;
  phases.forEach((ph, i) => {
    const x = M + i * (cw + gap);
    const pts = [[x, TOP + 2], [x + cw - 8, TOP + 2], [x + cw, TOP + 20], [x + cw - 8, TOP + 38], [x, TOP + 38], [x + 8, TOP + 20]];
    polyBlock(p, pts, { label: `0${i + 1}`, detail: '', metric: '' }, { tone: i === n - 1 ? 'teal' : 'blue', labelSize: 8.4 });
    box(p, x, TOP + 48, cw, 62, ph, { tone: i === n - 1 ? 'teal' : 'blue', r: 7, labelSize: 8, subSize: 6.8 });
  });
}

function simplifyOrthoPoints(points) {
  const out = [];
  for (const pt of points || []) {
    if (!pt) continue;
    const x = Math.round(pt[0] * 10) / 10, y = Math.round(pt[1] * 10) / 10;
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - x) < 0.2 && Math.abs(last[1] - y) < 0.2) continue;
    out.push([x, y]);
  }
  let changed = true;
  while (changed && out.length > 2) {
    changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1], b = out[i], c = out[i + 1];
      const sameX = Math.abs(a[0] - b[0]) < 0.2 && Math.abs(b[0] - c[0]) < 0.2;
      const sameY = Math.abs(a[1] - b[1]) < 0.2 && Math.abs(b[1] - c[1]) < 0.2;
      if (sameX || sameY) { out.splice(i, 1); changed = true; break; }
    }
  }
  return out;
}

function routeForwardOrtho(src, dst, obstacles, bounds, occupied, stageGap) {
  const step = 4;
  const x0 = bounds.x0, y0 = bounds.y0, x1 = bounds.x1, y1 = bounds.y1;
  const cols = Math.floor((x1 - x0) / step) + 1;
  const rows = Math.floor((y1 - y0) / step) + 1;
  const cellX = gx => x0 + gx * step;
  const cellY = gy => y0 + gy * step;
  const total = cols * rows;
  const blocked = new Uint8Array(total);
  const pad = 2;
  for (const r of obstacles) {
    const rx0 = r.x - pad, ry0 = r.y - pad, rx1 = r.x + r.w + pad, ry1 = r.y + r.h + pad;
    const gx0 = Math.max(0, Math.floor((rx0 - x0) / step)), gx1 = Math.min(cols - 1, Math.ceil((rx1 - x0) / step));
    const gy0 = Math.max(0, Math.floor((ry0 - y0) / step)), gy1 = Math.min(rows - 1, Math.ceil((ry1 - y0) / step));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = cellX(gx), py = cellY(gy);
        if (px >= rx0 && px <= rx1 && py >= ry0 && py <= ry1) blocked[gy * cols + gx] = 1;
      }
    }
  }
  const clampG = (gx, gy) => ({ gx: Math.max(0, Math.min(cols - 1, gx)), gy: Math.max(0, Math.min(rows - 1, gy)) });
  const freeNear = (x, y, maxR = 8) => {
    const gxBase = Math.max(0, Math.min(cols - 1, Math.round((x - x0) / step)));
    const gyBase = Math.max(0, Math.min(rows - 1, Math.round((y - y0) / step)));
    let best = null, bestD = Infinity;
    for (let ry = 0; ry <= maxR; ry++) {
      for (let rx = -ry; rx <= ry; rx++) {
        for (const sy of (ry === 0 ? [0] : [-ry, ry])) {
          const gx = gxBase + rx, gy = gyBase + sy;
          if (gx < 0 || gy < 0 || gx >= cols || gy >= rows || blocked[gy * cols + gx]) continue;
          const d = Math.abs(cellX(gx) - x) + Math.abs(cellY(gy) - y);
          if (d < bestD) { bestD = d; best = { gx, gy }; }
        }
      }
      if (best) break;
    }
    return best || clampG(gxBase, gyBase);
  };
  const corr = Math.max(3, Math.min(stageGap / 2, 6));
  const srcCorrX = Math.min(x1, src.x + src.w + corr);
  const dstCorrX = Math.max(x0, dst.x - corr);
  const start = freeNear(srcCorrX, src.y + src.h / 2);
  const goal = freeNear(dstCorrX, dst.y + dst.h / 2);
  const startIdx = start.gy * cols + start.gx;
  const goalIdx = goal.gy * cols + goal.gx;
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const N = total * 4;
  const dist = new Float32Array(N);
  dist.fill(Infinity);
  const parent = new Int32Array(N);
  parent.fill(-2);
  const heap = [];
  const push = (f, state) => {
    heap.push([f, state]);
    let i = heap.length - 1;
    while (i > 0) {
      const pi = (i - 1) >> 1;
      if (heap[pi][0] <= heap[i][0]) break;
      [heap[pi], heap[i]] = [heap[i], heap[pi]];
      i = pi;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      while (true) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const heuristic = (gx, gy) => Math.abs(gx - goal.gx) + Math.abs(gy - goal.gy);
  if (startIdx === goalIdx) {
    return { points: simplifyOrthoPoints([[src.x + src.w, src.y + src.h / 2], [dst.x, dst.y + dst.h / 2]]), cells: [startIdx] };
  }
  for (let d = 0; d < 4; d++) {
    const ngx = start.gx + dirs[d][0], ngy = start.gy + dirs[d][1];
    if (ngx < 0 || ngy < 0 || ngx >= cols || ngy >= rows) continue;
    const ni = ngy * cols + ngx;
    if (blocked[ni] || ni === startIdx) continue;
    const st = ni * 4 + d;
    const cost = 1 + (occupied[ni] ? 0.85 : 0);
    if (cost < dist[st]) {
      dist[st] = cost;
      parent[st] = -1;
      push(cost + heuristic(ngx, ngy), st);
    }
  }
  let bestState = -1;
  while (heap.length) {
    const [f, st] = pop();
    const cell = st >> 2, dir = st & 3;
    const gx = cell % cols, gy = Math.floor(cell / cols);
    if (f > dist[st] + heuristic(gx, gy) + 0.001) continue;
    if (cell === goalIdx) { bestState = st; break; }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (dir ^ 2)) continue;
      const ngx = gx + dirs[nd][0], ngy = gy + dirs[nd][1];
      if (ngx < 0 || ngy < 0 || ngx >= cols || ngy >= rows) continue;
      const ni = ngy * cols + ngx;
      if (blocked[ni]) continue;
      const nst = ni * 4 + nd;
      const cost = dist[st] + 1 + (nd !== dir ? 1.25 : 0) + (occupied[ni] ? 0.85 : 0);
      if (cost < dist[nst]) {
        dist[nst] = cost;
        parent[nst] = st;
        push(cost + heuristic(ngx, ngy), nst);
      }
    }
  }
  if (bestState < 0) return null;
  const states = [];
  let cur = bestState;
  while (cur >= 0) {
    states.push(cur);
    cur = parent[cur];
  }
  states.reverse();
  const cells = [startIdx, ...states.map(st => st >> 2)];
  const gridPts = cells.map(cell => [cellX(cell % cols), cellY(Math.floor(cell / cols))]);
  const raw = [];
  raw.push([src.x + src.w, src.y + src.h / 2]);
  raw.push([gridPts[0][0], src.y + src.h / 2]);
  for (const pt of gridPts) raw.push(pt);
  raw.push([gridPts[gridPts.length - 1][0], dst.y + dst.h / 2]);
  raw.push([dst.x, dst.y + dst.h / 2]);
  for (const cell of cells) occupied[cell] = (occupied[cell] || 0) + 1;
  return { points: simplifyOrthoPoints(raw), cells };
}

function routeBackwardOrtho(src, dst, geom, slot = 0) {
  const srcLane = geom.laneYs[src.ri], dstLane = geom.laneYs[dst.ri];
  const srcTopOk = src.sub === 0, dstTopOk = dst.sub === 0;
  const srcBotOk = src.sub === src.laneRows - 1, dstBotOk = dst.sub === dst.laneRows - 1;
  let side = 'top';
  if (srcTopOk && dstTopOk && srcBotOk && dstBotOk) {
    const nodeMid = (src.y + src.h / 2 + dst.y + dst.h / 2) / 2;
    const laneMid = (geom.contentTop + geom.lanesBottom) / 2;
    side = nodeMid <= laneMid ? 'top' : 'bottom';
  } else if (srcTopOk && dstTopOk) side = 'top';
  else if (srcBotOk && dstBotOk) side = 'bottom';
  else if (srcTopOk) side = 'top';
  else if (srcBotOk) side = 'bottom';
  const srcPadY = side === 'top' ? srcLane.y + 3 : srcLane.y + srcLane.h - 3;
  const dstPadY = side === 'top' ? dstLane.y + 3 : dstLane.y + dstLane.h - 3;
  const topMin = Math.max(TOP + 22, (geom.contentTop || TOP + 34) - 11);
  const topMax = (geom.contentTop || TOP + 34) - 3;
  const channelY = side === 'top'
    ? Math.min(topMax, topMin + Math.min(3, slot) * 4)
    : geom.bottomChannelY + slot * 5;
  const gapRight = node => Math.min(geom.W - 2, node.x + node.w + geom.stageGap / 2);
  const gapLeft = node => Math.max(M + 1, node.x - geom.stageGap / 2);
  const srcGapX = gapRight(src);
  const dstGapX = dst.ci === src.ci ? srcGapX : gapLeft(dst);
  const sx = src.x + src.w / 2, sy = side === 'top' ? src.y : src.y + src.h;
  const dx = dst.x + dst.w / 2, dy = side === 'top' ? dst.y : dst.y + dst.h;
  const pts = [
    [sx, sy], [sx, srcPadY], [srcGapX, srcPadY], [srcGapX, channelY],
    [dstGapX, channelY], [dstGapX, dstPadY], [dx, dstPadY], [dx, dy]
  ];
  return simplifyOrthoPoints(pts);
}

function swimlaneEdgeTone(edge, backward) {
  const label = String(edge && edge.label || '');
  const negative = /否|不通过|驳回|退回|返工|异常|失败|拒绝|补/.test(label) || /reject|rework|fail|no/i.test(String(edge && edge.kind || ''));
  const positive = !negative && /是|通过|同意|完成|正常|确认/.test(label);
  if (negative) return { color: 'rgba(255,107,107,0.92)', dash: true };
  if (backward) return { color: 'rgba(255,148,110,0.9)', dash: true };
  if (positive) return { color: C.teal, dash: false };
  return { color: 'rgba(105,215,205,0.82)', dash: false };
}

function addSwimlaneEdgeLabel(p, points, label, color, nodeRects = [], placedTags = []) {
  if (!label) return;
  let bi = 0, best = -1, bestH = -1, biH = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = Math.abs(points[i + 1][0] - points[i][0]);
    const dy = Math.abs(points[i + 1][1] - points[i][1]);
    const len = dx + dy;
    if (len > best) { best = len; bi = i; }
    if (dy < 0.5 && dx > bestH) { bestH = dx; biH = i; }
  }
  if (bestH >= 16 && biH >= 0) bi = biH;
  const a = points[bi], b = points[bi + 1];
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const w = Math.min(72, Math.max(22, [...label].length * 8 + 12));
  const h = 14;
  const clampX = x => Math.max(M + 1, Math.min(p.width - M - w - 1, x));
  const clampY = y => Math.max(TOP + 26, y);
  const candidates = [
    { x: clampX(mx - w / 2), y: clampY(my - h - 3) },
    { x: clampX(mx - w / 2), y: clampY(my + 3) },
    { x: clampX(mx + 5), y: clampY(my - h / 2) },
    { x: clampX(mx - w - 5), y: clampY(my - h / 2) },
    { x: clampX(mx - w / 2), y: clampY(my - h - 16) },
    { x: clampX(mx - w / 2), y: clampY(my + 17) }
  ];
  const overlaps = (r, box) => r.x < box.x + box.w + 2 && r.x + r.w + 2 > box.x && r.y < box.y + box.h + 2 && r.y + r.h + 2 > box.y;
  let chosen = candidates.find(c => !nodeRects.some(r => overlaps({ ...c, w, h }, r)) && !placedTags.some(t => overlaps({ ...c, w, h }, t)))
    || candidates.find(c => !nodeRects.some(r => overlaps({ ...c, w, h }, r)))
    || candidates[0];
  const { x, y } = chosen;
  placedTags.push({ x, y, w, h });
  p.add({ type: 'tag', x, y, w, h, label, color, fill: 'rgba(4,15,28,0.94)', size: 7.0 }, { dur: 260, gap: 10 });
}

function renderSwimlane(p, t, slots) {
  const W = p.width;
  const roles = (slots.roles || []).slice(0, 5);
  const phases = (slots.phases || []).slice(0, 4);
  const items = (slots.items || []).slice(0, 10);
  const edges = (slots.edges || []).slice(0, 16);
  if (!roles.length || !phases.length || !items.length) return;

  const roleW = 56;
  const stageGap = 10;
  const laneGap = 6;
  const headerY = TOP, headerH = 20;
  const contentTop = headerY + headerH + 14;
  const stageX = M + roleW + 8;
  const stageW = (W - stageX - M - stageGap * (phases.length - 1)) / phases.length;
  const compact = stageW < 62;
  const nodeH = compact ? 44 : 48;
  const nodeGapV = 7;
  const lanePadY = 7;
  const roleIndex = new Map(roles.map((r, i) => [r.id, i]));
  const phaseIndex = new Map(phases.map((ph, i) => [ph.id, i]));

  const placed = items.map((it, idx) => {
    let ri = roleIndex.has(it.role) ? roleIndex.get(it.role) : -1;
    if (ri < 0) ri = Math.min(roles.length - 1, Math.floor(idx * roles.length / Math.max(1, items.length)));
    let ci = phaseIndex.has(it.stage) ? phaseIndex.get(it.stage) : -1;
    if (ci < 0) ci = Math.min(phases.length - 1, Math.floor(idx * phases.length / Math.max(1, items.length)));
    return { it, idx, ri, ci, sub: 0 };
  });
  const rowMap = roles.map(() => new Map());
  for (const rec of placed) {
    const used = rowMap[rec.ri].get(rec.ci) || 0;
    rec.sub = used;
    rowMap[rec.ri].set(rec.ci, used + 1);
  }
  const rowCounts = roles.map((r, ri) => {
    let max = 1;
    for (const n of rowMap[ri].values()) max = Math.max(max, n);
    return max;
  });

  phases.forEach((ph, ci) => {
    const x = stageX + ci * (stageW + stageGap);
    p.add({ type: 'card', x, y: headerY, w: stageW, h: headerH, r: 4, label: ph.label, sub: '', tone: 'blue', labelSize: compact ? 6.8 : 7.4, align: 'center' }, { dur: 260, gap: 34 });
  });

  const laneYs = [];
  let laneCursor = contentTop;
  roles.forEach((r, ri) => {
    const rows = rowCounts[ri];
    const laneH = lanePadY * 2 + rows * nodeH + (rows - 1) * nodeGapV;
    laneYs.push({ y: laneCursor, h: laneH, rows });
    laneCursor += laneH + laneGap;
  });
  const lanesBottom = laneCursor - laneGap;
  const topChannelY = contentTop - 11;
  const bottomChannelY = lanesBottom + 9;
  const geom = { W, laneYs, stageGap, topChannelY, bottomChannelY, contentTop, lanesBottom };
  const nodeRects = [];

  roles.forEach((r, ri) => {
    const lane = laneYs[ri];
    const isAgent = r.type === 'agent';
    p.bg({ type: 'lane', x: M, y: lane.y, w: W - M * 2, h: lane.h, label: '' });
    nodeRects.push({ id: 'role_' + ri, x: M + 2, y: lane.y + 4, w: roleW - 4, h: lane.h - 8 });
    if (isAgent) p.bg({ type: 'line', x1: M, y1: lane.y + lane.h, x2: W - M, y2: lane.y + lane.h, color: C.teal, width: 1, dash: true });
    p.add({
      type: 'card', x: M + 2, y: lane.y + 4, w: roleW - 4, h: lane.h - 8, r: 6,
      label: r.label, sub: isAgent ? 'AI 执行单元' : (r.type === 'system' ? '系统' : ''),
      tone: isAgent ? 'teal' : (r.type === 'system' ? 'violet' : tone(ri)),
      labelSize: compact ? 7.0 : 7.6, subSize: 6.1, align: 'center', dash: isAgent, index: null
    }, { dur: 300, gap: 46 });
  });

  const positions = {};
  const edgeGapBase = 84;
  placed.forEach((rec) => {
    const it = rec.it, lane = laneYs[rec.ri];
    const x = stageX + rec.ci * (stageW + stageGap);
    const y = lane.y + lanePadY + rec.sub * (nodeH + nodeGapV);
    const node = { x, y, w: stageW, h: nodeH, cx: x + stageW / 2, cy: y + nodeH / 2, ri: rec.ri, ci: rec.ci, sub: rec.sub, laneRows: rowCounts[rec.ri], idx: rec.idx };
    rec.node = node;
    if (it.id) positions[it.id] = node;
    nodeRects.push({ id: it.id || ('n' + rec.idx), x, y, w: stageW, h: nodeH });
  });

  placed.forEach((rec) => {
    const it = rec.it, node = rec.node;
    const role = roles[rec.ri];
    const isAgent = role && role.type === 'agent';
    if (it.kind === 'decision') {
      p.add({ type: 'decision', cx: node.cx, cy: node.cy, w: node.w, h: node.h, label: it.label, sub: '', tone: 'gold', labelSize: compact ? 7.0 : 7.6 }, { dur: 420, gap: 70 });
    } else {
      const startEnd = it.kind === 'start' || it.kind === 'end';
      box(p, node.x, node.y, node.w, node.h, { label: it.label, detail: it.detail, metric: it.metric }, {
        index: null,
        tone: startEnd ? (it.kind === 'start' ? 'teal' : 'gold') : (isAgent ? 'teal' : tone(rec.ri)),
        r: startEnd ? nodeH / 2 : 7,
        labelSize: compact ? 7.1 : 7.8,
        subSize: compact ? 5.9 : 6.5,
        dash: false
      });
    }
  });

  const bounds = { x0: M + 1, y0: TOP + 22, x1: W - 2, y1: bottomChannelY + 26 };
  const occupied = new Uint16Array(Math.ceil((bounds.x1 - bounds.x0) / 4 + 2) * Math.ceil((bounds.y1 - bounds.y0) / 4 + 2));
  const visitedIds = new Set();
  let backwardSlot = 0;
  const placedTags = [];

  edges.forEach((e) => {
    const a = positions[e.from], b = positions[e.to];
    if (!a || !b || a === b || !e.from || !e.to) return;
    visitedIds.add(e.from); visitedIds.add(e.to);
    const backward = b.ci < a.ci || (b.ci === a.ci && b.idx < a.idx);
    let pts = null;
    if (backward) {
      pts = routeBackwardOrtho(a, b, geom, backwardSlot++);
    } else {
      const routed = routeForwardOrtho(a, b, nodeRects, bounds, occupied, stageGap);
      if (routed && routed.points && routed.points.length >= 2) pts = routed.points;
    }
    if (!pts || pts.length < 2) {
      // Deterministic fallback: route via the top channel using stage-gap corridors.
      const srcGapX = a.x + a.w + stageGap / 2;
      const dstGapX = b.x - stageGap / 2;
      pts = simplifyOrthoPoints([
        [a.x + a.w, a.cy], [srcGapX, a.cy], [srcGapX, topChannelY],
        [dstGapX, topChannelY], [dstGapX, b.cy], [b.x, b.cy]
      ]);
    }
    const style = swimlaneEdgeTone(e, backward);
    pathPart(p, pts, { arrow: true, color: style.color, dash: style.dash, gap: 26 });
    if (e.label) addSwimlaneEdgeLabel(p, pts, String(e.label).slice(0, 10), style.color, nodeRects, placedTags);
  });

  // Guarantee every node belongs to the flow: connect any isolated node to the nearest next node.
  if (edges.length === 0) {
    for (let i = 0; i < placed.length - 1; i++) {
      const a = placed[i].node, b = placed[i + 1].node;
      if (!a || !b) continue;
      const routed = routeForwardOrtho(a, b, nodeRects, bounds, occupied, stageGap);
      const pts = routed && routed.points ? routed.points : [[a.x + a.w, a.cy], [b.x, b.cy]];
      pathPart(p, pts, { arrow: true, color: 'rgba(105,215,205,0.82)', gap: 22 });
    }
  }
}

function personaHash(value) {
  let h = 2166136261;
  const str = String(value || '');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function personaLevel(value, kind) {
  const raw = String(value || '').trim();
  if (kind === 'maturity') {
    if (/引领|标杆|领先|专家|成熟|高阶|深度应用/.test(raw)) return 3;
    if (/实践|落地|应用|进阶|中高|较好/.test(raw)) return 2;
    if (/探索|尝试|入门|初期|初步|了解|学习中|起步/.test(raw)) return 1;
    return 0;
  }
  if (/长期|深度|老友|核心|持续合作|多年|深度合作/.test(raw)) return 2;
  if (/接触中|沟通中|跟进中|合作中|熟悉|多次|互动/.test(raw)) return 1;
  return 0;
}

function renderPersonaMap(p, t, slots) {
  const W = p.width;
  const people = ((slots.blocks && Array.isArray(slots.blocks.people)) ? slots.blocks.people : (Array.isArray(slots.people) ? slots.people : [])).slice(0, 10);
  if (!people.length) return;
  const rows = ['待评估', '探索', '实践', '引领'];
  const cols = ['首次接触', '接触中', '长期合作'];
  const plotLeft = 58;
  const plotRight = W - M - 2;
  const plotTop = TOP + 18;
  const plotBottom = plotTop + 232;
  const rowH = (plotBottom - plotTop) / 4;
  const colW = (plotRight - plotLeft) / 3;
  const splitX = plotLeft + colW;
  const splitY = plotTop + rowH * 2;
  const clusters = {
    tl: { x: plotLeft, y: plotTop, w: colW, h: rowH * 2, label: '高潜新锐', color: 'rgba(112,170,255,0.92)', fill: 'rgba(63,116,190,0.10)', stroke: 'rgba(112,170,255,0.36)' },
    tr: { x: splitX, y: plotTop, w: plotRight - splitX, h: rowH * 2, label: '标杆引领', color: 'rgba(89,227,193,0.95)', fill: 'rgba(47,201,164,0.10)', stroke: 'rgba(89,227,193,0.42)' },
    bl: { x: plotLeft, y: splitY, w: colW, h: rowH * 2, label: '待评估 · 探索', color: 'rgba(170,150,255,0.9)', fill: 'rgba(120,100,200,0.09)', stroke: 'rgba(170,150,255,0.3)' },
    br: { x: splitX, y: splitY, w: plotRight - splitX, h: rowH * 2, label: '深耕同行', color: 'rgba(243,202,122,0.92)', fill: 'rgba(243,202,122,0.08)', stroke: 'rgba(243,202,122,0.34)' }
  };
  const clusterOf = (m, c) => (m >= 2 ? (c === 0 ? 'tl' : 'tr') : (c === 0 ? 'bl' : 'br'));
  const groups = new Map();
  const items = people.map((person, index) => {
    const name = String(person && person.name || '').trim().slice(0, 10);
    const role = String(person && person.role || '').trim().slice(0, 14);
    const tag = String(person && person.tag || '').trim().slice(0, 18);
    const displayName = name || role || '待确认';
    const subLabel = name ? role : tag;
    const m = personaLevel(person && person.maturity, 'maturity');
    const c = personaLevel(person && person.contact, 'contact');
    const key = m + '-' + c;
    if (!groups.has(key)) groups.set(key, []);
    const rec = { person, name, role, tag, displayName, subLabel, m, c, key, index, cluster: clusterOf(m, c) };
    groups.get(key).push(rec);
    return rec;
  });
  const counts = { tl: 0, tr: 0, bl: 0, br: 0 };
  for (const it of items) counts[it.cluster]++;
  // soft cluster backgrounds
  for (const key of ['tl', 'tr', 'bl', 'br']) {
    const q = clusters[key];
    p.bg({ type: 'panel', x: q.x + 2, y: q.y + 2, w: q.w - 4, h: q.h - 4, r: 8, fill: q.fill, stroke: q.stroke, width: 0.9, dash: true });
    p.add({ type: 'text', x: q.x + 7, y: q.y + 5, w: Math.max(36, q.w - 12), h: 10, text: q.label + ' · ' + counts[key], size: 6.5, color: q.color, align: 'left', weight: 600 }, { dur: 220, gap: 12 });
  }
  // axes and grid
  p.bg({ type: 'line', x1: plotLeft, y1: plotTop, x2: plotLeft, y2: plotBottom, color: 'rgba(125,190,235,0.45)', width: 1.1 });
  p.bg({ type: 'line', x1: plotLeft, y1: plotBottom, x2: plotRight, y2: plotBottom, color: 'rgba(125,190,235,0.45)', width: 1.1 });
  for (let r = 1; r < 4; r++) {
    const yy = plotBottom - r * rowH;
    p.bg({ type: 'line', x1: plotLeft, y1: yy, x2: plotRight, y2: yy, color: 'rgba(125,168,247,0.12)', width: 0.7, dash: true });
  }
  for (let c = 1; c < 3; c++) {
    const xx = plotLeft + c * colW;
    p.bg({ type: 'line', x1: xx, y1: plotTop, x2: xx, y2: plotBottom, color: 'rgba(125,168,247,0.12)', width: 0.7, dash: true });
  }
  p.add({ type: 'text', x: 6, y: plotTop - 13, w: Math.min(230, W - 20), h: 10, text: '纵轴 · AI 成熟度 ↑', size: 6.8, color: C.gold, align: 'left', weight: 600 }, { dur: 220, gap: 14 });
  for (let r = 0; r < 4; r++) {
    const label = rows[r];
    const yy = plotBottom - (r + 0.5) * rowH;
    p.add({ type: 'text', x: 4, y: yy - 5, w: plotLeft - 9, h: 10, text: label, size: 6.4, color: r >= 2 ? C.teal : C.sub, align: 'right', weight: r >= 2 ? 600 : 500 }, { dur: 180, gap: 8 });
  }
  for (let c = 0; c < 3; c++) {
    const xx = plotLeft + (c + 0.5) * colW;
    p.add({ type: 'text', x: xx - 34, y: plotBottom + 4, w: 68, h: 10, text: cols[c], size: 6.3, color: c === 2 ? C.teal : C.sub, align: 'center', weight: c === 2 ? 600 : 500 }, { dur: 180, gap: 8 });
  }
  p.add({ type: 'text', x: 6, y: plotBottom + 16, w: Math.min(240, W - 20), h: 10, text: '横轴 · 首次接触 → 长期合作', size: 6.3, color: C.dim, align: 'left' }, { dur: 180, gap: 10 });
  // avatars clustered in coordinate cells
  for (const rec of items) {
    const cell = groups.get(rec.key);
    const pos = cell.indexOf(rec);
    const count = cell.length;
    const cx = plotLeft + (rec.c + 0.5) * colW;
    const cy = plotBottom - (rec.m + 0.5) * rowH - 2;
    const step = Math.min(38, Math.max(22, (colW - 10) / Math.max(1, count)));
    const offset = (pos - (count - 1) / 2) * step;
    const r = count <= 2 ? 11.5 : (count === 3 ? 9.8 : 8.8);
    const x = cx + offset;
    const q = clusters[rec.cluster];
    const pal = personaHash(rec.name) % 6;
    p.add({ type: 'avatar', cx: x, cy, r, avatar: rec.person && rec.person.avatar || 'neutral', palette: pal, color: q.color, glow: q.fill.replace(/0\.\d+\)/, '0.26)'), unnamed: !rec.name }, { dur: 420, gap: 72 });
    const labelW = Math.max(26, Math.min(54, step - 3));
    p.add({ type: 'text', x: x - labelW / 2, y: cy + r + 2, w: labelW, h: 10, text: rec.displayName, size: count >= 3 ? 5.8 : 6.7, color: rec.name ? C.text : 'rgba(190,210,238,0.86)', align: 'center', weight: 600 }, { dur: 220, gap: 6 });
    if (rec.subLabel && count <= 2) {
      p.add({ type: 'text', x: x - labelW / 2 - 3, y: cy + r + 11.5, w: labelW + 6, h: 9, text: rec.subLabel.slice(0, 12), size: 5.8, color: C.sub, align: 'center' }, { dur: 200, gap: 8 });
    }
  }
}

function render(t, slots, W, p) {
  const layout = t.params?.layout || 'grid';
  if (layout === 'house') return renderHouse(p, t, slots);
  if (layout === 'forces') return renderForces(p, t, slots);
  if (layout === 'valuechain') return renderValueChain(p, t, slots);
  if (layout === 'matrix2' || layout === 'matrix3' || layout === 'grid') return renderMatrix(p, t, slots);
  if (layout === 'network') return renderNetwork(p, t, slots);
  if (layout === 'tree') return renderTree(p, t, slots);
  if (layout === 'vsm') return renderVsm(p, t, slots);
  if (layout === 'layered' || layout === 'process_map') return renderLayered(p, t, slots, layout);
  if (layout === 'journey') return renderJourney(p, t, slots);
  if (layout === 'sipoc') return renderSipoc(p, t, slots);
  if (layout === 'raci') return renderRaci(p, t, slots);
  if (layout === 'a3') return renderA3(p, t, slots);
  if (layout === 'cycle') return renderCycle(p, t, slots);
  if (layout === 'canvas') return renderCanvas(p, t, slots);
  if (layout === 'vpc') return renderVpc(p, t, slots);
  if (layout === 'funnel') return renderFunnel(p, t, slots);
  if (layout === 'pipeline') return renderPipeline(p, t, slots);
  if (layout === 'roadmap') return renderRoadmap(p, t, slots);
  if (layout === 'swimlane') return renderSwimlane(p, t, slots);
  if (layout === 'persona') return renderPersonaMap(p, t, slots);
  return renderMatrix(p, t, Object.assign({}, slots, { blocks: { cells: slots.blocks?.cells || [] } }));
}

module.exports = { render };

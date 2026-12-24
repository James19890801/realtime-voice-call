const { BY_ID, C, clamp, Plan, itemsOf, titleOf, noteOf } = require('./template-engine.js');
const L = require('./template-layouts.js');
const { card, text, link, pathPart, circleNode, flowRender, cycleRender, hierarchyRender, architectureRender } = L;
const { render: renderSemantic } = require('./template-semantic.js');

const M = 10, TOP = 12;

function group(p, fn) {
  const base = p.cursor;
  p.cursor = base;
  const res = fn();
  p.cursor = base + 110;
  return res;
}

// ---------- matrix ----------
function matrixRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'quad';
  if (layout === 'quad') {
    const ax = !!(t.params && t.params.axes);
    const fixed = t.params && t.params.fixed;
    const axText = t.params && t.params.axisText;
    const shiftX = ax ? 16 : 0, shiftY = ax ? 18 : 0;
    const gap = 8;
    const cw = (p.width - M * 2 - shiftX - gap) / 2, ch = 54;
    const x0 = M + shiftX, y0 = TOP + shiftY;
    if (ax) {
      p.bg({ type: 'axis', x1: M + 10, y1: y0, x2: M + 10, y2: y0 + ch * 2 + gap, color: C.strokeSoft });
      p.bg({ type: 'axis', x1: M + 10, y1: y0 + ch * 2 + gap, x2: p.width - M, y2: y0 + ch * 2 + gap, color: C.strokeSoft });
      if (axText) {
        p.bg({ type: 'text', x: M - 4, y: y0 + (ch * 2 + gap) / 2 - 8, w: 62, h: 16, text: axText[0] || '', size: 8, color: C.dim, align: 'left', weight: 500 });
        p.bg({ type: 'text', x: p.width - 62, y: y0 + ch * 2 + gap + 3, w: 58, h: 14, text: axText[1] || '', size: 8, color: C.dim, align: 'right', weight: 500 });
      }
    }
    for (let i = 0; i < Math.min(4, n); i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const x = x0 + col * (cw + gap), y = y0 + row * (ch + gap);
      card(p, x, y, cw, ch, items[i], { index: i + 1, badge: fixed ? fixed[i] : '', tone: i === 0 ? 'teal' : (i === 3 ? 'gold' : 'blue'), r: 9 });
    }
    return;
  }
  if (layout === 'grid') {
    const rows = (t.params && t.params.rows) || Math.ceil(n / 2), cols = (t.params && t.params.cols) || 2;
    const gap = 7, cw = (p.width - M * 2 - gap * (cols - 1)) / cols, ch = 42;
    for (let i = 0; i < n; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      card(p, M + col * (cw + gap), TOP + row * (ch + gap), cw, ch, items[i], { index: i + 1, tone: i === 0 ? 'teal' : 'blue' });
    }
    return;
  }
  if (layout === 'compare') {
    const gap = 8, cw = (p.width - M * 2 - gap * (n - 1)) / n, ch = 110;
    for (let i = 0; i < n; i++) {
      card(p, M + i * (cw + gap), TOP + 4, cw, ch, items[i], { index: i + 1, badge: String.fromCharCode(65 + i), tone: i === 0 ? 'teal' : 'blue' });
      p.bg({ type: 'line', x1: M + i * (cw + gap) + 8, y1: TOP + 34, x2: M + i * (cw + gap) + cw - 8, y2: TOP + 34, color: C.strokeSoft, width: 1 });
    }
    return;
  }
  if (layout === 'kanban') {
    const gap = 8, cw = (p.width - M * 2 - gap * (n - 1)) / n, ch = 116;
    for (let i = 0; i < n; i++) {
      const x = M + i * (cw + gap);
      p.bg({ type: 'lane', x, y: TOP + 2, w: cw, h: ch, label: '' });
      card(p, x + 5, TOP + 28, cw - 10, 46, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue', r: 6 });
      p.bg({ type: 'text', x: x + 4, y: TOP + 8, w: cw - 8, h: 16, text: `阶段 ${i + 1}`, size: 9, color: C.dim, align: 'center', weight: 500 });
    }
    return;
  }
  matrixRender(p, Object.assign({}, t, { params: { layout: 'quad' } }), items);
}

// ---------- pyramid ----------
function polyLayer(p, pts, item, opts = {}) {
  const xs = pts.map(pt => pt[0]), ys = pts.map(pt => pt[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return p.add({
    type: 'poly', points: pts,
    label: item.label || '', sub: item.sub || item.display || '', index: opts.index,
    tone: opts.tone || 'blue', textX: minX, textY: minY, textW: maxX - minX, textH: maxY - minY,
    labelSize: opts.labelSize || 10
  }, { dur: opts.dur || 440, gap: opts.gap == null ? 100 : opts.gap });
}

function pyramidRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'pyramid';
  const cx = p.width / 2;
  if (layout === 'pyramid' || layout === 'funnel') {
    const topY = TOP + 4, layerH = 34, gap = 6, totalH = n * layerH + (n - 1) * gap;
    const maxHalf = Math.min((p.width - M * 2) / 2, 146);
    const minHalf = layout === 'pyramid' ? 18 : 22;
    for (let i = 0; i < n; i++) {
      const y0 = topY + i * (layerH + gap), y1 = y0 + layerH;
      const f0 = i / Math.max(1, n), f1 = (i + 1) / Math.max(1, n);
      let h0, h1;
      if (layout === 'pyramid') {
        h0 = minHalf + (maxHalf - minHalf) * f0;
        h1 = minHalf + (maxHalf - minHalf) * f1;
      } else {
        h0 = maxHalf - (maxHalf - minHalf) * f0;
        h1 = maxHalf - (maxHalf - minHalf) * f1;
      }
      const pts = [[cx - h0, y0], [cx + h0, y0], [cx + h1, y1], [cx - h1, y1]];
      polyLayer(p, pts, items[i], { index: i + 1, tone: i === 0 ? 'gold' : (i === n - 1 ? 'teal' : 'blue') });
    }
    void totalH;
    return;
  }
  if (layout === 'iceberg') {
    const waterY = 98;
    const topW = Math.min(170, p.width * 0.56), topH = 44;
    const top = { x: (p.width - topW) / 2, y: waterY - topH - 8, w: topW, h: topH };
    p.bg({ type: 'waterline', x: M, y: waterY, w: p.width - M * 2 });
    p.bg({ type: 'text', x: p.width - 58, y: waterY + 3, w: 52, h: 14, text: '水面', size: 8, color: C.dim, align: 'right', weight: 500 });
    card(p, top.x, top.y, top.w, top.h, items[0], { index: 1, tone: 'gold' });
    const hidden = items.slice(1);
    const gap = 7, bw = (p.width - M * 2 - gap * (hidden.length - 1)) / Math.max(1, hidden.length), bh = 46;
    hidden.forEach((item, i) => {
      const x = M + i * (bw + gap);
      p.bg({ type: 'line', x1: x + bw / 2, y1: waterY, x2: x + bw / 2, y2: waterY + 10 + i * 2, color: C.strokeSoft, width: 1, dash: true });
      card(p, x, waterY + 12 + i * 3, bw, bh, item, { index: i + 2, tone: i === hidden.length - 1 ? 'violet' : 'blue' });
    });
    return;
  }
  if (layout === 'house') {
    const roofH = 46, coreH = 30, pillarH = 56, baseH = 34;
    const roofPts = [[cx, TOP + 2], [p.width - M - 2, TOP + 2 + roofH], [M + 2, TOP + 2 + roofH]];
    polyLayer(p, roofPts, items[0], { index: 1, tone: 'gold', gap: 90 });
    const coreY = TOP + 2 + roofH + 8;
    if (items[1]) card(p, M + 8, coreY, p.width - (M + 8) * 2, coreH, items[1], { index: 2, tone: 'teal' });
    const pillarY = coreY + (items[1] ? coreH + 8 : 0);
    const foundation = items[n - 1];
    const pillars = items.slice(2, n - 1);
    const gap = 8, pw = (p.width - (M + 8) * 2 - gap * (Math.max(1, pillars.length) - 1)) / Math.max(1, pillars.length);
    pillars.forEach((item, i) => {
      card(p, M + 8 + i * (pw + gap), pillarY, pw, pillarH, item, { index: i + 3, tone: 'blue' });
    });
    const baseY = pillarY + pillarH + 8;
    if (foundation) card(p, M + 2, baseY, p.width - M * 2 - 4, baseH, foundation, { index: n, tone: 'violet' });
    return;
  }
  pyramidRender(p, Object.assign({}, t, { params: { layout: 'pyramid', n } }), items);
}

// ---------- value chain ----------
function valueRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'porter';
  if (layout === 'porter') {
    const y = TOP + 20, h = 58, marginW = 30, notch = 10;
    const marginX = p.width - M - marginW;
    const usable = marginX - 8 - M;
    const cw = usable / Math.max(1, n);
    p.bg({ type: 'line', x1: M, y1: y - 8, x2: p.width - M, y2: y - 8, color: C.strokeSoft, width: 1, dash: true });
    for (let i = 0; i < n; i++) {
      const x = M + i * cw;
      const right = Math.min(marginX - 4, x + cw - 2);
      const pts = [[x, y], [right, y], [Math.min(marginX - 2, right + notch), y + h / 2], [right, y + h], [x, y + h], [x + notch, y + h / 2]];
      polyLayer(p, pts, items[i], { index: i + 1, tone: i === 0 ? 'gold' : (i === n - 1 ? 'teal' : 'blue'), gap: 70 });
    }
    p.add({ type: 'poly', points: [[marginX, y], [p.width - M, y], [p.width - M, y + h], [marginX, y + h], [marginX + 8, y + h / 2]], label: noteOf(p) || '价值', tone: 'gold', textX: marginX + 1, textY: y, textW: marginW - 2, textH: h, labelSize: 8 }, { dur: 360, gap: 60 });
    return;
  }
  if (layout === 'flywheel') {
    cycleRender(p, { params: { layout: 'flywheel', n } }, items);
    return;
  }
  if (layout === 'stairs') {
    const stepW = clamp((p.width - M * 2 - 4) / Math.max(1, n) - 2, 36, 96);
    const stepH = 36, rise = 20, x0 = M + 4, baseY = TOP + 38 + (n - 1) * rise;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (stepW + 2);
      const y = baseY - i * rise;
      if (i > 0) pathPart(p, [[x - 2, y + stepH], [x - 2, y - 6]], { arrow: true, color: C.teal, gap: 24 });
      card(p, x, y, stepW, stepH, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    return;
  }
  valueRender(p, Object.assign({}, t, { params: { layout: 'porter', n } }), items);
}

// ---------- mind map ----------
function mindRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'right';
  if (layout === 'right' || layout === 'left') {
    const rootW = 74, rootH = 44, bx = layout === 'right' ? 104 : p.width - 104 - (p.width - 104 - M - 2);
    const root = layout === 'right' ? { x: M + 2, y: 74, w: rootW, h: rootH } : { x: p.width - M - rootW - 2, y: 74, w: rootW, h: rootH };
    const branches = items;
    const branchX = layout === 'right' ? 112 : M + 2, branchW = p.width - 112 - M - 2;
    const gap = 9, bh = clamp((160 - gap * (n - 1)) / Math.max(1, n), 28, 38);
    const total = n * bh + (n - 1) * gap;
    const startY = Math.max(TOP, 74 + rootH / 2 - total / 2);
    card(p, root.x, root.y, root.w, root.h, { label: titleOf(p) || '主题', sub: '' }, { r: 12, tone: 'gold', align: 'center' });
    for (let i = 0; i < n; i++) {
      const node = { x: branchX, y: startY + i * (bh + gap), w: branchW, h: bh };
      const cy = node.y + node.h / 2;
      const cxp = layout === 'right' ? (root.x + root.w + branchX) / 2 : (branchX + node.w + root.x) / 2;
      p.add({ type: 'curve', x1: layout === 'right' ? root.x + root.w : root.x, y1: root.y + root.h / 2, x2: layout === 'right' ? node.x : node.x + node.w, y2: cy, cx: cxp, cy, arrow: true, color: C.line, width: 1.3 }, { dur: 350, gap: 26 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    void bx;
    return;
  }
  // radial / bubble
  const cy = 114, r = Math.min(80, Math.max(54, 34 + n * 7));
  const cx = p.width / 2;
  const nodes = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n;
    nodes.push({ cx: cx + Math.cos(a) * r, cy: cy + Math.sin(a) * r, r: layout === 'bubble' ? 25 : 22 });
  }
  p.bg({ type: 'circle', cx, cy, r: 27, label: titleOf(p) || '主题', tone: 'gold', labelSize: 9 });
  for (let i = 0; i < n; i++) {
    const dx = nodes[i].cx - cx, dy = nodes[i].cy - cy, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    p.add({ type: 'line', x1: cx + ux * 27, y1: cy + uy * 27, x2: nodes[i].cx - ux * nodes[i].r, y2: nodes[i].cy - uy * nodes[i].r, arrow: false, dash: true, color: C.strokeSoft, width: 1 }, { dur: 260, gap: 22 });
    circleNode(p, nodes[i].cx, nodes[i].cy, items[i], { r: nodes[i].r, index: i + 1 });
  }
}

// ---------- metrics ----------
function metricRow(p, items, layout) {
  const n = items.length;
  if (layout === 'bars' || layout === 'progress') {
    const rowH = layout === 'bars' ? 34 : 42;
    for (let i = 0; i < n; i++) {
      const y = TOP + 6 + i * rowH;
      const value = items[i].value == null ? 50 : items[i].value;
      const display = items[i].display || (items[i].value != null ? items[i].value + '%' : '');
      group(p, () => {
        text(p, M, y, 78, 18, items[i].label, { size: 10, align: 'left', reveal: false, advance: false, gap: 0 });
        if (layout === 'bars') {
          p.add({ type: 'bar', x: 94, y: y + 5, w: p.width - 160, h: 9, pct: value / 100, color: C.teal }, { dur: 520, gap: 0, delay: 40 });
          text(p, p.width - 60, y, 50, 18, display, { size: 10, align: 'right', color: C.gold, reveal: false, advance: false, gap: 0, delay: 60 });
        } else {
          p.add({ type: 'progress', x: 94, y: y + 5, w: p.width - 150, h: 12, pct: value / 100, color: i === n - 1 ? C.gold : C.teal }, { dur: 520, gap: 0, delay: 40 });
          text(p, p.width - 54, y + 2, 46, 18, display, { size: 10, align: 'right', color: C.gold, reveal: false, advance: false, gap: 0, delay: 60 });
        }
      });
    }
    if (layout === 'progress' && n) p.cursor += 10;
    return;
  }
  if (layout === 'kpi' || layout === 'score') {
    const cols = n <= 2 ? 2 : (n === 3 ? 3 : 2);
    const rows = Math.ceil(n / cols), gap = 8;
    const cw = (p.width - M * 2 - gap * (cols - 1)) / cols, ch = n <= 3 ? 78 : 66;
    for (let i = 0; i < n; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const x = M + col * (cw + gap), y = TOP + 4 + row * (ch + gap);
      const value = items[i].value == null ? 60 : items[i].value;
      p.add({ type: 'kpi', x, y, w: cw, h: ch, label: items[i].label, display: items[i].display || (items[i].value != null ? items[i].value + '%' : '—'), value: value / 100, tone: i === 0 ? 'teal' : 'blue', index: i + 1 }, { dur: 500, gap: 110 });
    }
    return;
  }
  if (layout === 'donut') {
    const cx = p.width / 2, cy = TOP + 58, r = 44, inner = 28;
    p.bg({ type: 'ring', cx, cy, rx: r, ry: r, color: 'rgba(125,168,247,0.18)' });
    const total = items.reduce((s, it) => s + (it.value == null ? 1 : it.value), 0) || 1;
    let angle = -Math.PI / 2;
    const colors = [C.teal, C.blue, C.gold, C.violet];
    items.forEach((it, i) => {
      const frac = (it.value == null ? 1 : it.value) / total;
      const end = angle + frac * Math.PI * 2;
      p.add({ type: 'arc', cx, cy, r, inner, start: angle, end, color: colors[i % colors.length], label: it.label, display: it.display || (it.value != null ? it.value + '%' : '') }, { dur: 520, gap: 90 });
      angle = end;
    });
    text(p, cx - 42, cy - 10, 84, 20, titleOf(p) || '占比', { size: 9, color: C.sub, gap: 20, advance: false });
    const legendX = M + 2, legendY = cy + r + 22;
    const cols = 2, lw = (p.width - M * 2) / cols;
    items.forEach((it, i) => {
      const lx = legendX + (i % cols) * lw, ly = legendY + Math.floor(i / cols) * 18;
      p.bg({ type: 'dot', cx: lx + 5, cy: ly + 8, r: 3, color: colors[i % colors.length] });
      p.bg({ type: 'text', x: lx + 13, y: ly, w: lw - 16, h: 16, text: `${it.label} ${it.display || ''}`.trim(), size: 9, color: C.sub, align: 'left', weight: 500 });
    });
    return;
  }
  if (layout === 'gauge') {
    const gap = 14, cw = (p.width - M * 2 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const cx = M + i * (cw + gap) + cw / 2, cy = TOP + 76, r = Math.min(48, cw * 0.42);
      p.bg({ type: 'gaugeTrack', cx, cy, r });
      p.add({ type: 'gauge', cx, cy, r, pct: (items[i].value == null ? 50 : items[i].value) / 100, color: i === 0 ? C.teal : C.gold, display: items[i].display || (items[i].value != null ? items[i].value + '%' : ''), label: items[i].label }, { dur: 700, gap: 130 });
    }
    return;
  }
  if (layout === 'waterfall') {
    const baseline = TOP + 104, maxH = 66, gap = 14;
    const cw = (p.width - M * 2 - gap * (n - 1)) / n;
    p.bg({ type: 'axis', x1: M, y1: baseline, x2: p.width - M, y2: baseline, color: C.strokeSoft });
    for (let i = 0; i < n; i++) {
      const x = M + i * (cw + gap) + 8, h = Math.max(10, maxH * ((items[i].value == null ? 50 : items[i].value) / 100));
      p.add({ type: 'waterfall', x, y: baseline - h, w: cw - 16, h, base: baseline, label: items[i].label, display: items[i].display || '', color: i === n - 1 ? C.gold : C.teal }, { dur: 480, gap: 110 });
      if (i < n - 1) p.bg({ type: 'line', x1: x + cw - 16, y1: baseline - h, x2: x + cw + gap + 8, y2: baseline - h, color: C.strokeSoft, width: 1, dash: true });
    }
    return;
  }
  if (layout === 'funnel') {
    pyramidRender(p, { params: { layout: 'funnel', n } }, items);
    return;
  }
  metricRow(p, items, 'bars');
}

// ---------- timeline ----------
function timelineRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'h';
  if (layout === 'h') {
    const lineY = 88;
    p.add({ type: 'line', x1: M + 10, y1: lineY, x2: p.width - M - 10, y2: lineY, arrow: true, color: C.line, width: 1.6 }, { dur: 520, gap: 60 });
    const step = (p.width - 2 * M - 30) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const cx = n === 1 ? p.width / 2 : M + 15 + i * step;
      const top = i % 2 === 0;
      const cw = clamp(step - 8, 56, 96), ch = 40;
      const x = clamp(cx - cw / 2, M, p.width - M - cw);
      const y = top ? lineY - 62 : lineY + 22;
      p.add({ type: 'line', x1: cx, y1: lineY, x2: cx, y2: top ? y + ch : y, color: C.teal, width: 1.2 }, { dur: 220, gap: 24 });
      p.add({ type: 'dot', cx, cy: lineY, r: 4.5, color: C.teal, pulse: true }, { dur: 260, gap: 24 });
      card(p, x, y, cw, ch, items[i], { index: i + 1, tone: top ? 'blue' : 'teal', r: 7 });
    }
    return;
  }
  if (layout === 'v') {
    const x = 28;
    p.bg({ type: 'line', x1: x, y1: TOP + 8, x2: x, y2: TOP + 8 + (n - 1) * 50 + 14, arrow: false, color: C.strokeSoft, width: 1.2 });
    for (let i = 0; i < n; i++) {
      const y = TOP + 8 + i * 50;
      p.add({ type: 'dot', cx: x, cy: y + 18, r: 4.5, color: C.teal, pulse: true }, { dur: 260, gap: 26 });
      card(p, x + 18, y, p.width - x - 18 - M - 2, 38, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    return;
  }
  if (layout === 'roadmap') {
    const gap = 8, cw = (p.width - M * 2 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = M + i * (cw + gap);
      const pts = [[x, TOP + 4], [x + cw - 8, TOP + 4], [x + cw, TOP + 22], [x + cw - 8, TOP + 40], [x, TOP + 40], [x + 8, TOP + 22]];
      polyLayer(p, pts, { label: `0${i + 1}`, sub: '' }, { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue', gap: 80 });
      card(p, x, TOP + 54, cw, 58, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue', r: 7 });
    }
    return;
  }
  if (layout === 'gantt') {
    const rowH = 32;
    const labelW = 78;
    p.bg({ type: 'axis', x1: M + labelW, y1: TOP + 8, x2: M + labelW, y2: TOP + 8 + n * rowH, color: C.strokeSoft });
    for (let i = 0; i < n; i++) {
      const y = TOP + 8 + i * rowH;
      const widthFrac = Math.min(0.62, 0.42 + (i % 3) * 0.12);
      const start = Math.min(1 - widthFrac, (i * 0.12) % 0.5);
      group(p, () => {
        text(p, M, y + 7, labelW - 8, 18, items[i].label, { size: 9.5, align: 'left', reveal: false, advance: false, gap: 0 });
        p.add({ type: 'gantt', x: M + labelW + 6, y: y + 8, w: p.width - M - labelW - 12, h: 13, startFrac: start, widthFrac: Math.min(0.9, widthFrac), color: i === n - 1 ? C.gold : C.teal, label: items[i].sub || '' }, { dur: 520, gap: 0, delay: 40 });
      });
    }
    return;
  }
  timelineRender(p, Object.assign({}, t, { params: { layout: 'h', n } }), items);
}

// ---------- problem ----------
function problemRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'whys';
  if (layout === 'whys') {
    const cw = Math.min(p.width - M * 2 - 24, 292), x = (p.width - cw) / 2;
    for (let i = 0; i < n; i++) {
      const y = TOP + i * 55;
      if (i > 0) pathPart(p, [[p.width / 2, y - 14], [p.width / 2, y - 2]], { arrow: true, color: C.teal, gap: 20 });
      card(p, x, y, cw, 41, items[i], { index: i + 1, tone: i === n - 1 ? 'gold' : 'blue' });
    }
    return;
  }
  if (layout === 'cause') {
    const titleW = Math.min(180, p.width - M * 2 - 40);
    card(p, (p.width - titleW) / 2, TOP, titleW, 36, { label: titleOf(p) || '问题', sub: '' }, { tone: 'gold', r: 18 });
    const cols = 2, gap = 8, cw = (p.width - M * 2 - gap) / Math.max(1, cols), rows = Math.ceil(n / cols), ch = 40;
    const gridY = TOP + 54;
    for (let i = 0; i < n; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const x = M + col * (cw + gap), y = gridY + row * (ch + gap);
      p.bg({ type: 'line', x1: p.width / 2, y1: TOP + 36, x2: x + cw / 2, y2: y, color: C.strokeSoft, width: 1, dash: true });
      card(p, x, y, cw, ch, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    return;
  }
  if (layout === 'root') {
    hierarchyRender(p, { params: { layout: 'tree2', n } }, items);
    return;
  }
  if (layout === 'fishbone') {
    hierarchyRender(p, { params: { layout: 'fishbone', n } }, items);
    return;
  }
  if (layout === 'solution') {
    const gap = 16, cw = (p.width - M * 2 - gap * 2) / 3, ch = 54;
    let prev = null;
    for (let i = 0; i < Math.min(3, n); i++) {
      const node = { x: M + i * (cw + gap), y: 34, w: cw, h: ch };
      if (prev) link(p, prev, node, { arrow: true, gap: 30 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === 0 ? 'gold' : (i === 2 ? 'teal' : 'blue') });
      prev = node;
    }
    return;
  }
  problemRender(p, Object.assign({}, t, { params: { layout: 'whys', n } }), items);
}

// ---------- compare ----------
function compareRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'table';
  if (layout === 'proscons') {
    const gap = 12, cw = (p.width - M * 2 - gap) / 2, ch = 92;
    for (let i = 0; i < Math.min(2, n); i++) {
      card(p, M + i * (cw + gap), TOP + 4, cw, ch, Object.assign({}, items[i], { sub: items[i].sub || '' }), { tone: i === 0 ? 'teal' : 'gold', badge: i === 0 ? '+' : '−', labelSize: 11 });
      p.bg({ type: 'line', x1: M + i * (cw + gap) + 10, y1: TOP + 36, x2: M + i * (cw + gap) + cw - 10, y2: TOP + 36, color: C.strokeSoft, width: 1 });
    }
    return;
  }
  if (layout === 'table') {
    const gap = 8, cw = (p.width - M * 2 - gap * (n - 1)) / n, ch = 104;
    for (let i = 0; i < n; i++) {
      const x = M + i * (cw + gap);
      card(p, x, TOP + 4, cw, ch, items[i], { tone: i === 0 ? 'teal' : 'blue', badge: String.fromCharCode(65 + i), labelSize: 10.5 });
      for (let k = 0; k < 2; k++) p.bg({ type: 'line', x1: x + 8, y1: TOP + 38 + k * 24, x2: x + cw - 8, y2: TOP + 38 + k * 24, color: C.strokeSoft, width: 1 });
    }
    return;
  }
  if (layout === 'beforeafter') {
    const gap = n === 2 ? 26 : 14, cw = (p.width - M * 2 - gap * (n - 1)) / n, ch = 64;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const node = { x: M + i * (cw + gap), y: 42, w: cw, h: ch };
      if (prev) link(p, prev, node, { arrow: true, color: C.gold, gap: 30 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
      prev = node;
    }
    return;
  }
  if (layout === 'options') {
    const gap = 9, cw = (p.width - M * 2 - gap * (n - 1)) / n, ch = 98;
    for (let i = 0; i < n; i++) card(p, M + i * (cw + gap), TOP + 4, cw, ch, items[i], { index: i + 1, badge: String.fromCharCode(65 + i), tone: i === 0 ? 'gold' : 'blue' });
    return;
  }
  compareRender(p, Object.assign({}, t, { params: { layout: 'options', n } }), items);
}

// ---------- decision ----------
function decisionRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'tree';
  if (layout === 'tree') {
    const root = { x: (p.width - 132) / 2, y: TOP + 4, w: 132, h: 40 };
    card(p, root.x, root.y, root.w, root.h, items[0], { index: 1, tone: 'gold' });
    const opts = items.slice(1);
    const gap = 12, cw = (p.width - M * 2 - gap * (opts.length - 1)) / Math.max(1, opts.length);
    opts.forEach((item, i) => {
      const node = { x: M + i * (cw + gap), y: root.y + root.h + 38, w: cw, h: 48 };
      link(p, root, node, { arrow: true, gap: 24 });
      card(p, node.x, node.y, node.w, node.h, item, { index: i + 2, tone: i === opts.length - 1 ? 'teal' : 'blue' });
    });
    return;
  }
  if (layout === 'checklist') {
    const cw = Math.min(p.width - M * 2 - 8, 310), x = (p.width - cw) / 2, ch = 38, gap = 9;
    for (let i = 0; i < n; i++) card(p, x, TOP + 4 + i * (ch + gap), cw, ch, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue', badge: '✓', align: 'left' });
    return;
  }
  if (layout === 'stagegate') {
    const gap = 22, cw = (p.width - M * 2 - gap * (n - 1)) / n, ch = 56;
    for (let i = 0; i < n; i++) {
      const x = M + i * (cw + gap), y = TOP + 22;
      if (i > 0) {
        p.bg({ type: 'diamond', cx: x - gap / 2, cy: y + ch / 2, w: 12, h: 12, color: C.gold });
      }
      card(p, x, y, cw, ch, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
      if (i < n - 1) link(p, { x, y, w: cw, h: ch }, { x: x + cw + gap, y, w: 0, h: ch }, { arrow: true, gap: 22 });
    }
    return;
  }
  if (layout === 'scorecard') {
    metricRow(p, items, 'kpi');
    return;
  }
  decisionRender(p, Object.assign({}, t, { params: { layout: 'checklist', n } }), items);
}

// ---------- concept ----------
function conceptRender(p, t, items) {
  const n = items.length;
  const layout = (t.params && t.params.layout) || 'map';
  const cx = p.width / 2, cy = 112;
  if (layout === 'map' || layout === 'ring') {
    const r = Math.min(76, Math.max(56, 34 + n * 7));
    const nodes = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / n;
      nodes.push({ cx: cx + Math.cos(a) * r, cy: cy + Math.sin(a) * r, r: 21 });
    }
    p.bg({ type: 'ring', cx, cy, rx: r, ry: r, color: 'rgba(125,168,247,0.16)', dash: true });
    text(p, cx - 48, cy - 10, 96, 20, titleOf(p) || '概念', { size: 10, color: C.gold, gap: 20, advance: false });
    for (let i = 0; i < n; i++) {
      const dx = nodes[i].cx - cx, dy = nodes[i].cy - cy, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      p.add({ type: 'line', x1: cx + ux * 27, y1: cy + uy * 27, x2: nodes[i].cx - ux * 21, y2: nodes[i].cy - uy * 21, arrow: false, dash: true, color: C.strokeSoft, width: 1 }, { dur: 240, gap: 18 });
      circleNode(p, nodes[i].cx, nodes[i].cy, items[i], { r: 21, index: i + 1, tone: i === 0 ? 'teal' : 'blue' });
      if (layout === 'ring') link(p, nodes[i], nodes[(i + 1) % n], { arrow: true, color: C.lineStrong, gap: 20 });
    }
    return;
  }
  if (layout === 'spectrum') {
    const axisY = 76;
    p.add({ type: 'line', x1: M + 14, y1: axisY, x2: p.width - M - 14, y2: axisY, arrow: true, color: C.lineStrong, width: 1.8 }, { dur: 480, gap: 50 });
    const step = (p.width - 2 * M - 36) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const x = M + 18 + i * step;
      const top = i % 2 === 0;
      const cw = clamp(step - 10, 48, 84);
      const boxX = clamp(x - cw / 2, M, p.width - M - cw);
      const boxY = top ? axisY - 52 : axisY + 22;
      p.bg({ type: 'line', x1: x, y1: axisY, x2: x, y2: top ? boxY + 34 : boxY, color: C.strokeSoft, width: 1 });
      p.add({ type: 'dot', cx: x, cy: axisY, r: 5, color: i === 0 ? C.blue : (i === n - 1 ? C.gold : C.teal), pulse: true }, { dur: 240, gap: 24 });
      card(p, boxX, boxY, cw, 34, items[i], { index: i + 1, tone: i === n - 1 ? 'gold' : 'blue' });
    }
    return;
  }
  if (layout === 'balance') {
    const barY = 82;
    p.bg({ type: 'line', x1: 56, y1: barY, x2: p.width - 56, y2: barY, color: C.gold, width: 1.6 });
    p.bg({ type: 'poly', points: [[cx, barY + 4], [cx + 10, barY + 28], [cx - 10, barY + 28]], color: C.goldSoft, stroke: C.gold });
    const gap = 18, cw = (p.width - M * 2 - gap) / 2, ch = 48;
    for (let i = 0; i < 2 && i < n; i++) {
      const x = M + i * (cw + gap), y = barY - 68;
      p.bg({ type: 'line', x1: x + cw / 2, y1: barY, x2: x + cw / 2, y2: y + ch, color: C.strokeSoft, width: 1 });
      card(p, x, y, cw, ch, items[i], { index: i + 1, tone: i === 0 ? 'teal' : 'gold' });
    }
    return;
  }
  if (layout === 'ipo') {
    const gap = 14, cw = (p.width - M * 2 - gap * (n - 1)) / Math.max(1, n), ch = 54;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const node = { x: M + i * (cw + gap), y: 30, w: cw, h: ch };
      if (prev) link(p, prev, node, { arrow: true, gap: 28 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === 0 ? 'blue' : (i === n - 1 ? 'gold' : 'teal') });
      prev = node;
    }
    return;
  }
  conceptRender(p, Object.assign({}, t, { params: { layout: 'map', n } }), items);
}

function shiftPartY(part, dy) {
  if (part.y != null) part.y += dy;
  if (part.y1 != null) part.y1 += dy;
  if (part.y2 != null) part.y2 += dy;
  if (part.cy != null) part.cy += dy;
  if (part.base != null) part.base += dy;
  if (part.textY != null) part.textY += dy;
  if (Array.isArray(part.points)) part.points = part.points.map(([x, y]) => [x, y + dy]);
}

function wrapRich(p, slots) {
  const semantic = !!(p.template && p.template.params && p.template.params.semantic);
  const rich = semantic || slots.rich === true || !!(slots.subtitle || slots.takeaway || slots.footnote);
  if (!rich) return;
  const kindLabel = String(slots.kindLabel || '').trim().slice(0, 14);
  const title = String(slots.title || '').trim().slice(0, 32);
  const subtitle = String(slots.subtitle || '').trim().slice(0, 40);
  const takeaway = String(slots.takeaway || slots.note || '').trim().slice(0, 46);
  const footnote = String(slots.footnote || '').trim().slice(0, 36);
  if (!kindLabel && !title && !subtitle && !takeaway && !footnote) return;
  const W = p.width;
  const charsPerTitleLine = Math.max(9, Math.floor((W - M * 2) / 13.4));
  const titleLines = title ? Math.min(2, Math.max(1, Math.ceil(title.length / charsPerTitleLine))) : 0;
  const titleH = titleLines * 17;
  const subtitleH = subtitle ? 14 : 0;
  const headerH = (kindLabel || title || subtitle) ? (10 + titleH + (subtitle ? 4 + subtitleH : 0) + 8) : 0;
  const contentBottom = p.maxBottom;
  const contentEnd = p.parts.length ? Math.max(...p.parts.map(x => x.t + x.dur)) : 300;
  if (headerH) {
    for (const part of [...p.parts, ...p.decor]) shiftPartY(part, headerH);
    for (const part of p.parts) part.t += 540;
    if (kindLabel) p.parts.push({ type: 'text', x: M, y: 3, w: W - M * 2, h: 10, text: kindLabel, size: 7.8, weight: 600, color: C.gold, align: 'left', reveal: true, maxLines: 1, t: 0, dur: 360 });
    if (title) p.parts.push({ type: 'text', x: M, y: 14, w: W - M * 2, h: titleH, text: title, size: 13.2, weight: 700, color: C.text, align: 'left', reveal: true, maxLines: 2, t: 60, dur: 520 });
    if (subtitle) p.parts.push({ type: 'text', x: M, y: 14 + titleH + 3, w: W - M * 2, h: subtitleH, text: subtitle, size: 8.4, weight: 500, color: C.sub, align: 'left', reveal: true, maxLines: 1, t: 170, dur: 440 });
    p.parts.push({ type: 'line', x1: M, y1: headerH - 3, x2: W - M, y2: headerH - 3, arrow: false, color: 'rgba(125,168,247,0.16)', width: 1, t: 0, dur: 500 });
  }
  let fy = contentBottom + headerH + 9;
  let footT = contentEnd + 540 + 110;
  let maxBottom = contentBottom + headerH;
  if (takeaway) {
    const lines = Math.min(2, Math.max(1, Math.ceil(takeaway.length / Math.max(12, Math.floor((W - M * 2 - 16) / 9.2)))));
    const th = Math.max(26, lines * 11.5 + 10);
    p.parts.push({ type: 'takeaway', x: M, y: fy, w: W - M * 2, h: th, text: takeaway, t: footT, dur: 460 });
    maxBottom = Math.max(maxBottom, fy + th);
    fy += th + 3;
    footT += 150;
  }
  if (footnote) {
    p.parts.push({ type: 'text', x: M, y: fy, w: W - M * 2, h: 13, text: footnote, size: 7.2, weight: 400, color: C.dim, align: 'left', reveal: true, maxLines: 1, t: footT, dur: 340 });
    maxBottom = Math.max(maxBottom, fy + 13);
  }
  p.maxBottom = maxBottom + 1;
}

function buildTemplatePlan(templateId, slots, stageW) {
  const t = BY_ID[templateId];
  if (!t) return null;
  const rawSlots = slots || {};
  const W = clamp(Number(stageW) || 339, 280, 420);
  const title = String(rawSlots.title || '').trim().slice(0, 32) || titleOf({ slots: rawSlots }) || '';
  const richSlots = Object.assign({}, rawSlots, {
    title,
    kindLabel: String(rawSlots.kindLabel || '').trim().slice(0, 14),
    rich: rawSlots.rich === true || !!(t.params && t.params.semantic) || !!(rawSlots.subtitle || rawSlots.takeaway || rawSlots.footnote)
  });
  if (t.params && t.params.semantic) {
    const p = new Plan(W, t, richSlots);
    renderSemantic(t, richSlots, W, p);
    if (!p.parts.length) return null;
    wrapRich(p, richSlots);
    return p.finish(96);
  }
  const normalized = { title: title || '', note: noteOf({ slots: rawSlots }) || '', items: itemsOf(rawSlots, t.count) };
  if (!normalized.items.length) return null;
  const p = new Plan(W, t, Object.assign({}, richSlots, normalized));
  switch (t.family) {
    case 'flow': flowRender(p, t, normalized.items); break;
    case 'cycle': cycleRender(p, t, normalized.items); break;
    case 'hierarchy': hierarchyRender(p, t, normalized.items); break;
    case 'architecture': architectureRender(p, t, normalized.items); break;
    case 'matrix': matrixRender(p, t, normalized.items); break;
    case 'pyramid': pyramidRender(p, t, normalized.items); break;
    case 'value_chain': valueRender(p, t, normalized.items); break;
    case 'mind_map': mindRender(p, t, normalized.items); break;
    case 'metrics': metricRow(p, normalized.items, (t.params && t.params.layout) || 'bars'); break;
    case 'timeline': timelineRender(p, t, normalized.items); break;
    case 'problem': problemRender(p, t, normalized.items); break;
    case 'compare': compareRender(p, t, normalized.items); break;
    case 'decision': decisionRender(p, t, normalized.items); break;
    case 'concept': conceptRender(p, t, normalized.items); break;
    default: flowRender(p, { params: { layout: 'h', n: normalized.items.length } }, normalized.items);
  }
  if (!normalized.items.length) return null;
  wrapRich(p, richSlots);
  return p.finish(96);
}

module.exports = { buildTemplatePlan };

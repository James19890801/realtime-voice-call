const {
  BY_ID, C, clamp, Plan, itemsOf, titleOf, noteOf
} = require('./template-engine.js');

const M = 10;
const TOP = 12;

function card(p, x, y, w, h, item, opts = {}) {
  return p.add({
    type: 'card', x, y, w, h, r: opts.r == null ? 8 : opts.r,
    label: item.label || '', sub: item.sub || item.detail || '', metric: item.metric || '', index: opts.index,
    tone: opts.tone || 'blue', dash: !!opts.dash, badge: opts.badge || '',
    labelSize: opts.labelSize || (w < 56 ? 8.5 : w < 72 ? 9.5 : 11),
    subSize: opts.subSize || 9, align: opts.align || 'center',
    plain: !!opts.plain
  }, { dur: opts.dur || 440, gap: opts.gap == null ? 110 : opts.gap });
}

function text(p, x, y, w, h, value, opts = {}) {
  return p.add({
    type: 'text', x, y, w, h, text: value || '',
    size: opts.size || 10, color: opts.color || C.text,
    align: opts.align || 'center', weight: opts.weight || 500,
    reveal: opts.reveal !== false
  }, { dur: opts.dur || 360, gap: opts.gap == null ? 80 : opts.gap, advance: opts.advance });
}

function connectPoints(a, b) {
  if (!a || !b) return null;
  const acx = a.cx != null ? a.cx : a.x + a.w / 2;
  const acy = a.cy != null ? a.cy : a.y + a.h / 2;
  const bcx = b.cx != null ? b.cx : b.x + b.w / 2;
  const bcy = b.cy != null ? b.cy : b.y + b.h / 2;
  const dx = bcx - acx, dy = bcy - acy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  let ax, ay, bx, by;
  if (a.r != null) { ax = acx + ux * a.r; ay = acy + uy * a.r; }
  else {
    const tx = Math.abs(ux) > 1e-6 ? (a.w / 2) / Math.abs(ux) : Infinity;
    const ty = Math.abs(uy) > 1e-6 ? (a.h / 2) / Math.abs(uy) : Infinity;
    const t = Math.min(tx, ty);
    ax = acx + ux * t; ay = acy + uy * t;
  }
  if (b.r != null) { bx = bcx - ux * b.r; by = bcy - uy * b.r; }
  else {
    const tx = Math.abs(ux) > 1e-6 ? (b.w / 2) / Math.abs(ux) : Infinity;
    const ty = Math.abs(uy) > 1e-6 ? (b.h / 2) / Math.abs(uy) : Infinity;
    const t = Math.min(tx, ty);
    bx = bcx - ux * t; by = bcy - uy * t;
  }
  if (len < 4) return null;
  return { x1: ax, y1: ay, x2: bx, y2: by };
}

function link(p, a, b, opts = {}) {
  const seg = connectPoints(a, b);
  if (!seg) return null;
  return p.add({
    type: opts.curve ? 'curve' : 'line',
    x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2,
    cx: opts.cx, cy: opts.cy,
    arrow: opts.arrow !== false, dash: !!opts.dash,
    arrowSize: opts.arrowSize || 0,
    color: opts.color || C.line, width: opts.width || 1.4,
    both: !!opts.both
  }, { dur: opts.dur || 360, gap: opts.gap == null ? 70 : opts.gap });
}

// Clear, orthogonal connectors for flow diagrams: exit right -> enter left, or bottom -> top.
function flowEdge(p, a, b, opts = {}) {
  const color = opts.color || 'rgba(89,227,193,0.82)';
  const width = opts.width || 1.8;
  const arrowSize = opts.arrowSize || 6.8;
  const gap = opts.gap == null ? 28 : opts.gap;
  const dash = !!opts.dash;
  const ay = a.y + a.h / 2, by = b.y + b.h / 2;
  if (Math.abs(ay - by) < 2) {
    if (b.x >= a.x + a.w - 1) {
      return pathPart(p, [[a.x + a.w, ay], [b.x - 1, by]], { arrow: true, dash, color, width, arrowSize, gap });
    }
    if (a.x >= b.x + b.w - 1) {
      return pathPart(p, [[a.x, ay], [b.x + b.w + 1, by]], { arrow: true, dash, color, width, arrowSize, gap });
    }
  }
  const down = b.y >= a.y + a.h - 1;
  const up = a.y >= b.y + b.h - 1;
  if (down || up) {
    const ax = a.x + a.w / 2, bx = b.x + b.w / 2;
    const startY = down ? a.y + a.h : a.y;
    const endY = down ? b.y - 1 : b.y + b.h + 1;
    if (Math.abs(ax - bx) < 2) return pathPart(p, [[ax, startY], [bx, endY]], { arrow: true, dash, color, width, arrowSize, gap });
    const midY = (startY + endY) / 2;
    return pathPart(p, [[ax, startY], [ax, midY], [bx, midY], [bx, endY]], { arrow: true, dash, color, width, arrowSize, gap });
  }
  // Diagonal fallback: orthogonal route around the gap between nodes.
  const fromRight = (a.x + a.w / 2) <= (b.x + b.w / 2);
  const sx = fromRight ? a.x + a.w : a.x;
  const ex = fromRight ? b.x - 1 : b.x + b.w + 1;
  const midX = (sx + ex) / 2;
  return pathPart(p, [[sx, ay], [midX, ay], [midX, by], [ex, by]], { arrow: true, dash, color, width, arrowSize, gap });
}

function pathPart(p, pts, opts = {}) {
  return p.add({
    type: 'path', points: pts, arrow: !!opts.arrow, dash: !!opts.dash,
    arrowSize: opts.arrowSize || 0,
    color: opts.color || C.line, width: opts.width || 1.4
  }, { dur: opts.dur || 380, gap: opts.gap == null ? 70 : opts.gap });
}

function circleNode(p, x, y, item, opts = {}) {
  const r = opts.r || 23;
  return p.add({
    type: 'circle', cx: x, cy: y, r, label: item.label || '', sub: item.sub || '',
    index: opts.index, tone: opts.tone || 'blue', labelSize: opts.labelSize || 9.5
  }, { dur: opts.dur || 440, gap: opts.gap == null ? 110 : opts.gap });
}

function ringLayout(p, items, opts = {}) {
  const n = items.length;
  const cy = opts.cy || 114;
  const r = opts.r || Math.min(72, Math.max(52, 34 + n * 7));
  const cx = p.width / 2;
  const nodes = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n;
    nodes.push({ cx: cx + Math.cos(a) * r, cy: cy + Math.sin(a) * r, r: opts.nodeR || 23, a });
  }
  p.bg({ type: 'ring', cx, cy, rx: r, ry: r, color: 'rgba(125,168,247,0.16)', dash: true });
  if (opts.center) p.bg({ type: 'circleGlow', cx, cy, r: 27 });
  for (let i = 0; i < n; i++) {
    circleNode(p, nodes[i].cx, nodes[i].cy, items[i], { r: nodes[i].r, index: i + 1, tone: opts.tone });
    const j = (i + 1) % n;
    link(p, nodes[i], nodes[j], { arrow: true, color: opts.arrowColor || C.lineStrong, gap: 36 });
  }
  if (opts.center) text(p, cx - 52, cy - 11, 104, 22, opts.center, { size: 10, color: C.gold, gap: 20, advance: false });
  return nodes;
}

// ---------- flow ----------
function flowRender(p, t, items) {
  const n = items.length;
  const L = (t.params && t.params.layout) || 'h';
  if (L === 'h' || L === 'pipeline') {
    const gap = n >= 5 ? 14 : 22;
    const cw = clamp((p.width - M * 2 - gap * (n - 1)) / n, 34, 108);
    const total = cw * n + gap * (n - 1);
    const x0 = (p.width - total) / 2, y = 26, ch = 52;
    if (L === 'pipeline') p.bg({ type: 'rail', x: M, y: y + ch / 2 - 1, w: p.width - M * 2, h: 2, color: C.strokeSoft });
    let prev = null;
    for (let i = 0; i < n; i++) {
      const node = { x: x0 + i * (cw + gap), y, w: cw, h: ch };
      if (prev) flowEdge(p, prev, node, { dash: L === 'pipeline', gap: 30 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
      prev = node;
    }
    return;
  }
  if (L === 'v') {
    const cw = Math.min(p.width - M * 2 - 16, 224);
    const x = (p.width - cw) / 2, ch = 42, gap = 26;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const node = { x, y: TOP + i * (ch + gap), w: cw, h: ch };
      if (prev) flowEdge(p, prev, node, { gap: 30 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
      prev = node;
    }
    return;
  }
  if (L === 'snake') {
    const cols = n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    const gapX = 24, gapY = 36, ch = 46;
    const cw = clamp((p.width - M * 2 - gapX * (cols - 1)) / cols, 64, 120);
    const total = cw * cols + gapX * (cols - 1);
    const x0 = (p.width - total) / 2;
    const pos = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const colPos = r % 2 === 0 ? (i % cols) : (cols - 1 - (i % cols));
      pos.push({ x: x0 + colPos * (cw + gapX), y: TOP + r * (ch + gapY), w: cw, h: ch });
    }
    for (let i = 0; i < n; i++) {
      if (i > 0) flowEdge(p, pos[i - 1], pos[i], { gap: 34 });
      card(p, pos[i].x, pos[i].y, pos[i].w, pos[i].h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    return;
  }
  if (L === 'branch') {
    const rootW = Math.min(96, p.width * 0.32), rootH = 52;
    const root = { x: M + 2, y: 70, w: rootW, h: rootH };
    const bx = root.x + root.w + 42, bw = p.width - bx - M;
    const count = n - 1;
    const gap = 12, bh = clamp((150 - gap * (count - 1)) / Math.max(1, count), 30, 40);
    const startY = 70 + rootH / 2 - (count * bh + gap * (count - 1)) / 2;
    card(p, root.x, root.y, root.w, root.h, items[0], { index: 1, tone: 'gold' });
    for (let i = 1; i < n; i++) {
      const node = { x: bx, y: startY + (i - 1) * (bh + gap), w: bw, h: bh };
      flowEdge(p, root, node, { gap: 28 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    return;
  }
  if (L === 'merge') {
    const count = n - 1;
    const bw = Math.min(96, p.width * 0.32), bh = 34, gap = 12;
    const bx = M + 2, tx = p.width - bw - M - 2;
    const total = count * bh + gap * (count - 1);
    const startY = 88 - total / 2;
    const target = { x: tx, y: 60, w: bw, h: 56 };
    for (let i = 0; i < count; i++) {
      const node = { x: bx, y: startY + i * (bh + gap), w: bw, h: bh };
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1 });
      flowEdge(p, node, target, { gap: 28 });
    }
    card(p, target.x, target.y, target.w, target.h, items[n - 1], { index: n, tone: 'teal' });
    return;
  }
  if (L === 'loop') {
    ringLayout(p, items, { cy: 112, r: Math.min(74, Math.max(52, 32 + n * 8)), center: titleOf(p) || '闭环', arrowColor: C.teal });
    return;
  }
  if (L === 'swimlane') {
    const lanes = 2;
    const laneH = 70;
    for (let l = 0; l < lanes; l++) p.bg({ type: 'lane', x: M, y: TOP + l * (laneH + 10), w: p.width - M * 2, h: laneH, label: l === 0 ? '主流程' : '协同流' });
    const topCount = Math.ceil(n / 2);
    const rows = [items.slice(0, topCount), items.slice(topCount)];
    let prev = null;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]; const m = row.length;
      if (!m) continue;
      const gap = 12, cw = clamp((p.width - M * 2 - 8 - gap * (m - 1)) / m, 44, 110), ch = 38;
      const total = cw * m + gap * (m - 1), x0 = (p.width - total) / 2, y = TOP + r * (laneH + 10) + (laneH - ch) / 2;
      for (let i = 0; i < m; i++) {
        const node = { x: x0 + i * (cw + gap), y, w: cw, h: ch };
        if (prev) flowEdge(p, prev, node, { gap: 28 });
        card(p, node.x, node.y, node.w, node.h, row[i], { index: r * topCount + i + 1, tone: r === 0 ? 'blue' : 'teal' });
        prev = node;
      }
    }
    return;
  }
  // fallback horizontal
  flowRender(p, Object.assign({}, t, { params: { layout: 'h', n } }), items);
}

// ---------- cycle ----------
function cycleRender(p, t, items) {
  const n = items.length;
  const L = (t.params && t.params.layout) || 'ring';
  const cx = p.width / 2, cy = 114;
  if (L === 'hub') {
    const hubR = 37, orbitR = Math.min(78, Math.max(70, 46 + n * 4));
    const hub = { x: cx - hubR, y: cy - 18, w: hubR * 2, h: 36 };
    p.bg({ type: 'ring', cx, cy, rx: orbitR, ry: orbitR, color: C.strokeSoft, dash: true });
    card(p, hub.x, hub.y, hub.w, hub.h, items[0], { r: 18, tone: 'gold', index: 1 });
    const spokes = items.slice(1);
    for (let i = 0; i < spokes.length; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / Math.max(1, spokes.length);
      const pos = { cx: cx + Math.cos(a) * orbitR, cy: cy + Math.sin(a) * orbitR, r: 22 };
      link(p, hub, pos, { arrow: true, dash: true, gap: 30 });
      circleNode(p, pos.cx, pos.cy, spokes[i], { r: 22, index: i + 2, tone: 'blue' });
    }
    return;
  }
  if (L === 'double') {
    const rx = Math.min(46, p.width * 0.16), loopR = 46;
    const centers = [{ cx: p.width * 0.3, cy }, { cx: p.width * 0.7, cy }];
    p.bg({ type: 'ring', cx: centers[0].cx, cy, rx: loopR, ry: loopR, color: C.strokeSoft, dash: true });
    p.bg({ type: 'ring', cx: centers[1].cx, cy, rx: loopR, ry: loopR, color: C.strokeSoft, dash: true });
    const half = Math.ceil(n / 2);
    const groups = [items.slice(0, half), items.slice(half)];
    for (let g = 0; g < 2; g++) {
      const nodes = [];
      const m = groups[g].length;
      for (let i = 0; i < m; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / Math.max(1, m);
        nodes.push({ cx: centers[g].cx + Math.cos(a) * loopR, cy: cy + Math.sin(a) * loopR, r: 23 });
      }
      for (let i = 0; i < m; i++) {
        circleNode(p, nodes[i].cx, nodes[i].cy, groups[g][i], { r: 23, index: g * half + i + 1 });
        link(p, nodes[i], nodes[(i + 1) % m], { arrow: true, color: C.lineStrong, gap: 24 });
      }
    }
    void rx;
    return;
  }
  if (L === 'flywheel') {
    const nodes = ringLayout(p, items, { cy, r: Math.min(78, Math.max(58, 36 + n * 8)), center: titleOf(p) || '飞轮', arrowColor: C.gold });
    if (nodes.length) p.bg({ type: 'ring', cx, cy, rx: 28, ry: 28, color: C.goldSoft, dash: true });
    return;
  }
  ringLayout(p, items, { cy, r: Math.min(80, Math.max(54, 32 + n * 8)), center: titleOf(p) || '循环', arrowColor: C.teal });
}

// ---------- hierarchy ----------
function treeRows(p, items, levels, opts = {}) {
  const totalW = p.width - M * 2;
  let idx = 0;
  const rowNodes = [];
  const rowH = opts.h || 38;
  const gapY = 26;
  for (let li = 0; li < levels.length; li++) {
    const cnt = levels[li];
    const gap = cnt > 3 ? 6 : 10;
    const bw = clamp((totalW - gap * (cnt - 1)) / cnt, 34, 128);
    const total = bw * cnt + gap * (cnt - 1);
    const x0 = (p.width - total) / 2;
    const y = TOP + li * (rowH + gapY);
    const row = [];
    for (let i = 0; i < cnt && idx < items.length; i++, idx++) {
      row.push({ x: x0 + i * (bw + gap), y, w: bw, h: rowH, cx: x0 + i * (bw + gap) + bw / 2 });
    }
    rowNodes.push(row);
  }
  return rowNodes;
}

function hierarchyRender(p, t, items) {
  const n = items.length;
  const L = (t.params && t.params.layout) || 'tree2';
  if (L === 'tree2') return treeRowsSimple(p, items);
  if (L === 'tree3' || L === 'org') {
    let levels = t.params.levels || [1, 2, Math.max(1, n - 3)];
    if (levels.reduce((a, b) => a + b, 0) !== n) {
      if (n === 5) levels = [1, 2, 2];
      else if (n === 7) levels = [1, 2, 4];
      else if (n === 9) levels = [1, 3, 5];
      else levels = [1, 2, Math.max(1, n - 3)];
    }
    const rows = treeRows(p, items, levels, { h: L === 'org' ? 34 : 36 });
    let idx = 0;
    for (let li = 0; li < rows.length; li++) {
      const row = rows[li];
      for (let j = 0; j < row.length; j++) {
        const node = row[j];
        let parent = null;
        if (li === 1) parent = rows[0][0];
        else if (li === 2) {
          const pIdx = Math.floor(j * rows[1].length / Math.max(1, row.length));
          parent = rows[1][Math.min(rows[1].length - 1, pIdx)];
        }
        if (parent) {
          const midY = (parent.y + parent.h + node.y) / 2;
          pathPart(p, [[parent.cx, parent.y + parent.h], [parent.cx, midY], [node.cx, midY], [node.cx, node.y]], { gap: 24 });
        }
        card(p, node.x, node.y, node.w, node.h, items[idx], { index: idx + 1, tone: li === 0 ? 'gold' : (li === rows.length - 1 ? 'teal' : 'blue') });
        idx++;
      }
    }
    return;
  }
  if (L === 'issue') {
    const rootW = Math.min(92, p.width * 0.3), rootH = 48, root = { x: M + 2, y: 70, w: rootW, h: rootH };
    const bx = root.x + root.w + 40, bw = p.width - bx - M;
    const count = n - 1, gap = 10, bh = clamp((150 - gap * (count - 1)) / Math.max(1, count), 28, 38);
    const total = count * bh + gap * (count - 1), startY = 70 + rootH / 2 - total / 2;
    card(p, root.x, root.y, root.w, root.h, items[0], { index: 1, tone: 'gold' });
    for (let i = 1; i < n; i++) {
      const node = { x: bx, y: startY + (i - 1) * (bh + gap), w: bw, h: bh };
      const cy1 = root.y + root.h / 2, cy2 = node.y + node.h / 2;
      p.add({ type: 'curve', x1: root.x + root.w, y1: cy1, x2: node.x, y2: cy2, cx: (root.x + root.w + node.x) / 2, cy: cy2, arrow: true, color: C.line, width: 1.3 }, { dur: 340, gap: 26 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
    }
    return;
  }
  if (L === 'bracket') {
    const rx = p.width - M - 76, rw = 76, rh = 48;
    const root = { x: rx, y: 66, w: rw, h: rh };
    const bracketX = rx - 26;
    const lw = clamp((bracketX - 16 - (M + 2)), 50, 130);
    const gap = 8, total = (n - 1) * 34 + (n - 2) * gap;
    const startY = Math.max(TOP, 66 + rh / 2 - total / 2);
    const leaves = [];
    for (let i = 1; i < n; i++) {
      const node = { x: M + 2, y: startY + (i - 1) * (34 + gap), w: lw, h: 34 };
      leaves.push(node);
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1 });
    }
    const ys = leaves.flatMap(nd => [nd.y, nd.y + nd.h]);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    pathPart(p, [[rx, root.y + root.h / 2], [bracketX, root.y + root.h / 2], [bracketX, minY], [M + 2 + lw, minY]], { gap: 30 });
    pathPart(p, [[bracketX, minY], [bracketX, maxY]], { gap: 24 });
    if (leaves.length > 1) pathPart(p, [[bracketX, maxY], [M + 2 + lw, maxY]], { gap: 24 });
    card(p, root.x, root.y, root.w, root.h, items[0], { index: 1, tone: 'gold' });
    return;
  }
  if (L === 'fishbone') {
    const spineY = 102;
    const outW = Math.min(94, p.width * 0.3), outH = 50;
    const out = { x: p.width - outW - M - 2, y: spineY - outH / 2, w: outW, h: outH };
    const ribs = items.slice(1);
    const startX = M + 8, endX = out.x - 14;
    p.bg({ type: 'line', x1: startX, y1: spineY, x2: out.x, y2: spineY, arrow: true, color: C.lineStrong, width: 1.8 });
    const ribCount = Math.max(1, ribs.length);
    for (let i = 0; i < ribs.length; i++) {
      const top = i % 2 === 0;
      const x = startX + 34 + i * ((endX - startX - 44) / Math.max(1, ribCount));
      const cy = top ? 42 : 162;
      const cardW = clamp((endX - startX) / Math.max(2, ribCount) - 6, 52, 84), cardH = 38;
      const node = { x: clamp(x - cardW / 2, M, p.width - M - cardW), y: cy - cardH / 2, w: cardW, h: cardH };
      const boneEndX = x + (top ? -16 : 16);
      pathPart(p, [[node.x + node.w / 2, node.y + (top ? node.h : 0)], [x, spineY]], { color: 'rgba(125,168,247,0.42)', width: 1.2, gap: 26 });
      card(p, node.x, node.y, node.w, node.h, ribs[i], { index: i + 2, tone: top ? 'blue' : 'violet' });
      void boneEndX;
    }
    card(p, out.x, out.y, out.w, out.h, items[0], { index: 1, tone: 'gold' });
    return;
  }
  treeRowsSimple(p, items);
}

function treeRowsSimple(p, items) {
  const n = items.length;
  const cw = clamp((p.width - M * 2 - 8 * (n - 2)) / Math.max(1, n - 1), 36, 100);
  const leavesH = 40, gap = 10, total = (n - 1) * cw + (n - 2) * gap;
  const x0 = (p.width - total) / 2;
  const rootW = Math.min(112, cw * 1.8), rootH = 42;
  const root = { x: (p.width - rootW) / 2, y: TOP + 4, w: rootW, h: rootH };
  card(p, root.x, root.y, root.w, root.h, items[0], { index: 1, tone: 'gold' });
  const leafY = root.y + root.h + 30;
  const midY = root.y + root.h + 15;
  for (let i = 1; i < n; i++) {
    const node = { x: x0 + (i - 1) * (cw + gap), y: leafY, w: cw, h: leavesH };
    pathPart(p, [[root.x + root.w / 2, root.y + root.h], [root.x + root.w / 2, midY], [node.x + node.w / 2, midY], [node.x + node.w / 2, node.y]], { gap: 24 });
    card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === n - 1 ? 'teal' : 'blue' });
  }
}

// ---------- architecture ----------
function architectureRender(p, t, items) {
  const n = items.length;
  const L = (t.params && t.params.layout) || 'layers';
  if (L === 'layers') {
    const w = p.width - M * 2, h = 38, gap = 13, x = M;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const node = { x, y: TOP + i * (h + gap), w, h };
      if (prev) link(p, prev, node, { arrow: true, gap: 30 });
      card(p, node.x, node.y, node.w, node.h, items[i], { index: i + 1, tone: i === 0 ? 'gold' : (i === n - 1 ? 'teal' : 'blue'), align: 'left' });
      prev = node;
    }
    return;
  }
  if (L === 'hub') {
    const hubR = 38, orbitR = Math.min(82, Math.max(70, 46 + n * 4));
    const hub = { x: p.width / 2 - hubR, y: 112 - 18, w: hubR * 2, h: 36 };
    p.bg({ type: 'ring', cx: p.width / 2, cy: 112, rx: orbitR, ry: orbitR, color: C.strokeSoft, dash: true });
    card(p, hub.x, hub.y, hub.w, hub.h, items[0], { r: 18, tone: 'gold', index: 1 });
    const spokes = items.slice(1);
    for (let i = 0; i < spokes.length; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / Math.max(1, spokes.length);
      const pos = { cx: p.width / 2 + Math.cos(a) * orbitR, cy: 112 + Math.sin(a) * orbitR, r: 21 };
      link(p, hub, pos, { arrow: true, dash: true, gap: 26 });
      circleNode(p, pos.cx, pos.cy, spokes[i], { r: 21, index: i + 2 });
    }
    return;
  }
  if (L === 'pipeline') {
    flowRender(p, { params: { layout: 'pipeline', n } }, items);
    return;
  }
  if (L === 'platform') {
    let levels = Array.isArray(t.params.levels) ? t.params.levels.filter(x => x > 0) : [];
    if (levels.reduce((a, b) => a + b, 0) !== n) {
      if (n >= 5) levels = [1, Math.max(1, Math.min(3, n - 2)), Math.max(1, n - 1 - Math.min(3, n - 2))];
      else if (n >= 3) levels = [1, n - 2, 1];
      else levels = [1, Math.max(1, n - 1)];
      if (levels.reduce((a, b) => a + b, 0) !== n) levels = [1, Math.max(1, Math.min(3, n - 1))].filter(x => x > 0);
    }
    const rows = treeRows(p, items, levels, { h: 36 }).filter(row => row && row.length);
    let idx = 0, prevRowCenter = null;
    for (let li = 0; li < rows.length; li++) {
      const row = rows[li];
      if (prevRowCenter) row.forEach(node => {
        pathPart(p, [[prevRowCenter.x, prevRowCenter.y + prevRowCenter.h], [prevRowCenter.x, (prevRowCenter.y + prevRowCenter.h + node.y) / 2], [node.cx, (prevRowCenter.y + prevRowCenter.h + node.y) / 2], [node.cx, node.y]], { gap: 22 });
      });
      row.forEach(node => {
        if (idx >= items.length) return;
        card(p, node.x, node.y, node.w, node.h, items[idx], { index: idx + 1, tone: li === 0 ? 'gold' : (li === rows.length - 1 ? 'teal' : 'blue') });
        idx++;
      });
      prevRowCenter = { x: p.width / 2, y: row[0].y, w: 0, h: row[0].h };
    }
    if (idx < items.length) {
      const rest = items.slice(idx);
      const gap = 8, cw = (p.width - M * 2 - gap * (rest.length - 1)) / Math.max(1, rest.length);
      const y = TOP + rows.length * 62;
      rest.forEach((item, i) => card(p, M + i * (cw + gap), y, cw, 36, item, { index: idx + i + 1, tone: 'blue' }));
    }
    return;
  }
  if (L === 'micro') {
    const levels = t.params.levels || [1, n - 1];
    const top = { x: M + 24, y: TOP + 2, w: p.width - M * 2 - 48, h: 38 };
    card(p, top.x, top.y, top.w, top.h, items[0], { index: 1, tone: 'gold' });
    const mods = items.slice(1);
    const cols = mods.length <= 4 ? 2 : 3;
    const gap = 9, mw = (p.width - M * 2 - gap * (cols - 1)) / cols, mh = 42;
    const startY = top.y + top.h + 34;
    const busY = top.y + top.h + 15;
    pathPart(p, [[top.x + top.w / 2, top.y + top.h], [top.x + top.w / 2, busY], [M + 8, busY]], { color: C.line, gap: 20 });
    pathPart(p, [[M + 8, busY], [p.width - M - 8, busY]], { color: C.line, gap: 20 });
    mods.forEach((item, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const node = { x: M + col * (mw + gap), y: startY + row * (mh + gap), w: mw, h: mh };
      pathPart(p, [[node.x + node.w / 2, busY], [node.x + node.w / 2, node.y]], { gap: 18 });
      card(p, node.x, node.y, node.w, node.h, item, { index: i + 2, tone: 'teal' });
    });
    void levels;
    return;
  }
  if (L === 'mesh') {
    const cx = p.width / 2, cy = 110, r = Math.min(70, Math.max(52, 30 + n * 7));
    const nodes = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / n;
      nodes.push({ cx: cx + Math.cos(a) * r, cy: cy + Math.sin(a) * r, r: 21 });
    }
    // Draw mesh edges first (animate quickly), then nodes.
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (j === i + 1 || (n <= 5 && j === i + 2)) {
          const a = nodes[i], b = nodes[j];
          const dx = b.cx - a.cx, dy = b.cy - a.cy, len = Math.hypot(dx, dy) || 1;
          const ux = dx / len, uy = dy / len;
          p.add({ type: 'line', x1: a.cx + ux * a.r, y1: a.cy + uy * a.r, x2: b.cx - ux * b.r, y2: b.cy - uy * b.r, arrow: false, dash: j !== i + 1, color: C.strokeSoft, width: 1 }, { dur: 280, gap: 20 });
        }
      }
    }
    for (let i = 0; i < n; i++) circleNode(p, nodes[i].cx, nodes[i].cy, items[i], { r: 21, index: i + 1, tone: i === 0 ? 'gold' : 'blue' });
    return;
  }
  if (L === 'gateway') {
    const top = { x: (p.width - 110) / 2, y: TOP + 2, w: 110, h: 38 };
    card(p, top.x, top.y, top.w, top.h, items[0], { index: 1, tone: 'gold' });
    const midW = (p.width - M * 2 - 14) / 2, midY = top.y + top.h + 30;
    const mids = [items[1], items[2]].filter(Boolean).map((item, i) => ({ x: M + i * (midW + 14), y: midY, w: midW, h: 40 }));
    mids.forEach((node, i) => { link(p, top, node, { arrow: true, gap: 24 }); card(p, node.x, node.y, node.w, node.h, items[i + 1], { index: i + 2 }); });
    const bottom = { x: (p.width - 140) / 2, y: midY + 40 + 30, w: 140, h: 42 };
    mids.forEach(node => link(p, node, bottom, { arrow: true, gap: 24 }));
    if (items[3]) card(p, bottom.x, bottom.y, bottom.w, bottom.h, items[3], { index: 4, tone: 'teal' });
    return;
  }
  if (L === 'sidecar') {
    const mainW = Math.min(150, p.width * 0.45), mainH = 100;
    const main = { x: M + 2, y: 48, w: mainW, h: mainH };
    card(p, main.x, main.y, main.w, main.h, items[0], { index: 1, tone: 'gold' });
    const sides = items.slice(1);
    const sh = 32, gap = 12, startY = main.y + main.h / 2 - (sides.length * sh + (sides.length - 1) * gap) / 2;
    const sx = main.x + main.w + 40, sw = p.width - sx - M - 2;
    sides.forEach((item, i) => {
      const node = { x: sx, y: startY + i * (sh + gap), w: sw, h: sh };
      p.add({ type: 'curve', x1: main.x + main.w, y1: main.y + main.h / 2, x2: node.x, y2: node.y + node.h / 2, cx: (main.x + main.w + node.x) / 2, cy: node.y + node.h / 2, arrow: true, color: C.line, width: 1.3 }, { dur: 320, gap: 26 });
      card(p, node.x, node.y, node.w, node.h, item, { index: i + 2, tone: 'teal' });
    });
    return;
  }
  architectureRender(p, Object.assign({}, t, { params: { layout: 'layers', n } }), items);
}

module.exports = { card, text, link, pathPart, circleNode, connectPoints, flowRender, cycleRender, hierarchyRender, architectureRender };

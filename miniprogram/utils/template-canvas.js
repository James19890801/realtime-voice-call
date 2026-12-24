const { C, clamp, easeOut, easeInOut, easeBack } = require('./template-engine.js');

const TONES = {
  blue: { fill: 'rgba(14,34,55,0.9)', stroke: 'rgba(125,168,247,0.55)', accent: C.blue },
  teal: { fill: 'rgba(9,38,42,0.9)', stroke: 'rgba(79,209,184,0.68)', accent: C.teal },
  gold: { fill: 'rgba(38,32,16,0.9)', stroke: 'rgba(243,202,122,0.72)', accent: C.gold },
  violet: { fill: 'rgba(26,22,48,0.9)', stroke: 'rgba(170,150,255,0.62)', accent: C.violet }
};

function toneOf(tone) { return TONES[tone] || TONES.blue; }

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r || 0, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function font(size, weight) { return `${weight || 500} ${Math.max(7, size)}px sans-serif`; }

const WRAP_CACHE = new Map();

function wrapLines(ctx, text, maxWidth, size, weight) {
  const value = String(text || '');
  if (!value) return [];
  const key = `${weight || 500}|${Math.max(7, size)}|${Math.round(maxWidth)}|${value}`;
  const cached = WRAP_CACHE.get(key);
  if (cached) return cached;
  ctx.font = font(size, weight);
  const lines = [];
  let line = '';
  for (const ch of value) {
    if (ch === '\n') { if (line) lines.push(line); line = ''; continue; }
    const test = line + ch;
    if (line && ctx.measureText(test).width > maxWidth) { lines.push(line); line = ch; }
    else line = test;
  }
  if (line) lines.push(line);
  let result = lines;
  if (lines.length === 2 && value.length <= 6 && !/[，。、；：,.!?;:\s]/.test(value) && lines[0].length > lines[1].length + 1) {
    const half = Math.ceil(value.length / 2);
    result = [value.slice(0, half), value.slice(half)];
  }
  if (WRAP_CACHE.size >= 256) WRAP_CACHE.clear();
  WRAP_CACHE.set(key, result);
  return result;
}

function drawTextLines(ctx, x, y, w, h, value, size, weight, color, align, revealFrac, maxLines) {
  let allLines = wrapLines(ctx, value, w, size, weight);
  const limit = maxLines || 3;
  if (allLines.length > limit) {
    allLines = allLines.slice(0, limit);
    let last = allLines[limit - 1] || '';
    ctx.font = font(size, weight);
    while (last.length > 1 && ctx.measureText(last + '…').width > w) last = last.slice(0, -1);
    allLines[limit - 1] = last + '…';
  }
  const lines = allLines;
  if (!lines.length) return;
  const lineH = size * 1.28;
  const totalH = lines.length * lineH;
  const startY = y + Math.max(0, (h - totalH) / 2);
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  const totalChars = lines.reduce((s, l) => s + l.length, 0) || 1;
  let budget = revealFrac == null ? totalChars : Math.floor(totalChars * clamp(revealFrac, 0, 1));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const show = budget <= 0 ? '' : line.slice(0, budget);
    budget -= line.length;
    if (!show) break;
    const tx = align === 'left' ? x : (align === 'right' ? x + w : x + w / 2);
    ctx.fillText(show, tx, startY + i * lineH + lineH / 2);
  }
}

function drawCard(ctx, part, p, now) {
  const a = easeOut(clamp(p * 1.6, 0, 1));
  const scale = 0.94 + 0.06 * easeBack(clamp(p * 1.4, 0, 1));
  const cx = part.x + part.w / 2, cy = part.y + part.h / 2;
  const tone = toneOf(part.tone);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  const x = part.x, y = part.y, w = part.w, h = part.h;
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, tone.fill);
  g.addColorStop(1, 'rgba(8,20,34,0.9)');
  if (p < 1) { ctx.shadowColor = tone.accent; ctx.shadowBlur = 12 * (1 - p); }
  roundRect(ctx, x, y, w, h, part.r == null ? 8 : part.r);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = tone.stroke;
  ctx.lineWidth = 1.15;
  if (part.dash) ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 1);
  ctx.lineTo(x + w - 8, y + 1);
  ctx.stroke();
  const reveal = clamp((p - 0.22) / 0.68, 0, 1);
  const hasSub = !!(part.sub && h >= 34 && w >= 50);
  if (part.index != null && part.index <= 9 && !part.badge) {
    ctx.beginPath();
    ctx.arc(x + 10, y + 10, 6.2, 0, Math.PI * 2);
    ctx.fillStyle = tone.accent;
    ctx.globalAlpha = a * 0.2;
    ctx.fill();
    ctx.globalAlpha = a;
    ctx.fillStyle = tone.accent;
    ctx.font = font(7.6, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(part.index), x + 10, y + 10.2);
  }
  if (part.badge) {
    const bw = Math.min(part.w - 12, Math.max(16, String(part.badge).length * 7 + 8));
    roundRect(ctx, x + 5, y + 4, bw, 13, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = tone.stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = tone.accent;
    ctx.font = font(7.5, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(part.badge).slice(0, 4), x + 5 + bw / 2, y + 11);
  }
  if (part.metric && w >= 80) {
    const mw = Math.min(w - 16, Math.max(22, String(part.metric).length * 5.2 + 9));
    roundRect(ctx, x + w - mw - 5, y + 4, mw, 12, 4);
    ctx.fillStyle = 'rgba(243,202,122,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,202,122,0.55)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = C.gold;
    ctx.font = font(6.8, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(part.metric).slice(0, 8), x + w - mw / 2 - 5, y + 10.2);
  }
  const padX = part.align === 'left' ? 10 : (w < 56 ? 3 : (w < 72 ? 5 : 7));
  const compact = h < 50;
  const labelY = y + (part.badge || part.index != null ? 8 : 4);
  const labelH = hasSub ? (h - labelY + y) * (compact ? 0.52 : 0.56) : (h - labelY + y - 4);
  const labelSize = w < 56 ? Math.min(part.labelSize || 8.5, 8.5) : (w < 72 ? Math.min(part.labelSize || 9.5, 9.5) : (part.labelSize || 11));
  const align = part.align || 'center';
  const tx = x + (align === 'left' ? 18 : 0);
  const tw = align === 'left' ? w - 24 : w - padX * 2;
  ctx.save();
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, Math.min((part.r == null ? 8 : part.r), 7));
  ctx.clip();
  drawTextLines(ctx, tx + (align === 'left' ? 0 : padX), labelY, tw, labelH, part.label, labelSize, 600, C.text, align, reveal, compact ? 1 : 2);
  if (hasSub) {
    const subLines = h >= 46 ? 2 : 1;
    const subSize = part.subSize || (w < 68 ? 7.6 : 8.5);
    drawTextLines(ctx, x + padX, y + h * 0.54, w - padX * 2, h * 0.42, part.sub, subSize, 400, C.sub, align, clamp((p - 0.45) / 0.55, 0, 1), subLines);
  }
  ctx.restore();
  if (now != null && p >= 1 && part.tone === 'teal') {
    const pulse = 0.35 + 0.25 * Math.sin(now / 900);
    ctx.globalAlpha = a * pulse;
    ctx.strokeStyle = C.teal;
    ctx.lineWidth = 0.8;
    roundRect(ctx, x, y, w, h, part.r == null ? 8 : part.r);
    ctx.stroke();
  }
  ctx.restore();
}

const AVATAR_PALETTES = [
  { skin: '#f2d7bd', hair: '#2c2a33', cloth: '#3d8f9b' },
  { skin: '#e8c4a2', hair: '#5a3a2a', cloth: '#4d7bd6' },
  { skin: '#f6dfc9', hair: '#3a3340', cloth: '#8a6fd1' },
  { skin: '#d9ad86', hair: '#241f26', cloth: '#c89c4c' },
  { skin: '#f0d0b4', hair: '#6b4b3a', cloth: '#5fae86' },
  { skin: '#e4b791', hair: '#2e2a35', cloth: '#c77d9b' }
];

function drawAvatar(ctx, part, p) {
  const a = easeOut(clamp(p * 1.6, 0, 1));
  const scale = 0.78 + 0.22 * easeBack(clamp(p * 1.35, 0, 1));
  const r = part.r || 12;
  const cx = part.cx, cy = part.cy;
  const pal = AVATAR_PALETTES[(part.palette || 0) % AVATAR_PALETTES.length];
  const style = part.avatar === 'female' ? 'female' : (part.avatar === 'male' ? 'male' : 'neutral');
  ctx.save();
  ctx.globalAlpha = a;
  const glow = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 1.9);
  glow.addColorStop(0, part.glow || 'rgba(89,227,193,0.22)');
  glow.addColorStop(1, 'rgba(89,227,193,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  // circular backdrop
  const bg = ctx.createLinearGradient(-r, -r, r, r);
  bg.addColorStop(0, 'rgba(14,40,58,0.96)');
  bg.addColorStop(1, 'rgba(6,18,32,0.96)');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
  ctx.clip();
  // shoulders
  ctx.fillStyle = pal.cloth;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.86, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // neck
  ctx.fillStyle = pal.skin;
  ctx.fillRect(-r * 0.16, r * 0.12, r * 0.32, r * 0.38);
  // hair back for long styles
  ctx.fillStyle = pal.hair;
  if (style === 'female') {
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.05, r * 0.5, r * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // head
  ctx.fillStyle = pal.skin;
  ctx.beginPath();
  ctx.arc(0, -r * 0.14, r * 0.37, 0, Math.PI * 2);
  ctx.fill();
  // hair top
  ctx.fillStyle = pal.hair;
  ctx.beginPath();
  if (style === 'female') {
    ctx.arc(0, -r * 0.24, r * 0.4, Math.PI * 0.98, Math.PI * 2.02);
    ctx.quadraticCurveTo(r * 0.36, -r * 0.04, r * 0.22, -r * 0.4);
    ctx.lineTo(-r * 0.22, -r * 0.4);
    ctx.quadraticCurveTo(-r * 0.36, -r * 0.04, -r * 0.4, -r * 0.24);
  } else if (style === 'male') {
    ctx.arc(0, -r * 0.21, r * 0.385, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(0, -r * 0.34, -r * 0.38, -r * 0.22);
  } else {
    ctx.arc(0, -r * 0.23, r * 0.39, Math.PI * 0.98, Math.PI * 2.02);
    ctx.quadraticCurveTo(r * 0.2, -r * 0.36, -r * 0.2, -r * 0.36);
  }
  ctx.fill();
  // simple eyes
  ctx.fillStyle = 'rgba(32,28,32,0.78)';
  ctx.beginPath();
  ctx.arc(-r * 0.13, -r * 0.13, Math.max(0.7, r * 0.045), 0, Math.PI * 2);
  ctx.arc(r * 0.13, -r * 0.13, Math.max(0.7, r * 0.045), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // ring (dashed while identity is not yet known)
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = part.color || C.teal;
  ctx.lineWidth = 1.5;
  if (part.unnamed) { ctx.setLineDash([3, 2.5]); ctx.globalAlpha = a * 0.78; }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawTag(ctx, part, p) {
  const e = easeOut(clamp(p, 0, 1));
  if (e <= 0) return;
  ctx.save();
  ctx.globalAlpha = e;
  roundRect(ctx, part.x, part.y, part.w, part.h, 4);
  ctx.fillStyle = part.fill || 'rgba(4,15,28,0.94)';
  ctx.fill();
  ctx.strokeStyle = part.color || C.teal;
  ctx.lineWidth = 1;
  ctx.stroke();
  drawTextLines(ctx, part.x + 3, part.y + 1, part.w - 6, part.h - 2, part.label || '', part.size || 6.4, 600, part.color || C.text, 'center', 1, 1);
  ctx.restore();
}

function drawText(ctx, part, p) {
  const reveal = part.reveal === false ? 1 : clamp((p - 0.05) / 0.9, 0, 1);
  ctx.save();
  ctx.globalAlpha = easeOut(clamp(p * 1.4, 0, 1));
  drawTextLines(ctx, part.x, part.y, part.w, part.h, part.text, part.size || 10, part.weight || 500, part.color || C.text, part.align || 'center', reveal, part.maxLines || 3);
  ctx.restore();
}

function drawCircle(ctx, part, p) {
  const a = easeOut(clamp(p * 1.5, 0, 1));
  const tone = toneOf(part.tone);
  const scale = 0.86 + 0.14 * easeBack(clamp(p * 1.4, 0, 1));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(part.cx, part.cy);
  ctx.scale(scale, scale);
  if (p < 1) { ctx.shadowColor = tone.accent; ctx.shadowBlur = 12 * (1 - p); }
  ctx.beginPath();
  ctx.arc(0, 0, part.r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-part.r * 0.3, -part.r * 0.4, 2, 0, 0, part.r);
  g.addColorStop(0, tone.fill);
  g.addColorStop(1, 'rgba(7,18,30,0.94)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = tone.stroke;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  const reveal = clamp((p - 0.25) / 0.65, 0, 1);
  if (part.sub && part.r >= 24) {
    drawTextLines(ctx, -part.r + 4, -part.r + 5, part.r * 2 - 8, part.r * 1.25, part.label, part.labelSize || 9.5, 600, C.text, 'center', reveal, 2);
    drawTextLines(ctx, -part.r + 4, 2, part.r * 2 - 8, part.r - 5, part.sub, 7.2, 400, C.sub, 'center', reveal, 1);
  } else {
    drawTextLines(ctx, -part.r + 4, -part.r + 3, part.r * 2 - 8, part.r * 2 - 6, part.label, part.labelSize || 9.5, 600, C.text, 'center', reveal, 3);
  }
  if (part.index != null && part.index <= 9) {
    ctx.beginPath();
    ctx.arc(part.r * 0.62, -part.r * 0.62, 5.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7,18,30,0.92)';
    ctx.fill();
    ctx.strokeStyle = tone.accent;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = tone.accent;
    ctx.font = font(6.8, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(part.index), part.r * 0.62, -part.r * 0.62 + 0.2);
  }
  ctx.restore();
}

function drawPoly(ctx, part, p) {
  const a = easeOut(clamp(p * 1.5, 0, 1));
  const tone = toneOf(part.tone);
  const pts = part.points || [];
  if (pts.length < 3) return;
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  ctx.save();
  ctx.globalAlpha = a;
  const scale = 0.94 + 0.06 * easeOut(p);
  ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (p < 1) { ctx.shadowColor = tone.accent; ctx.shadowBlur = 10 * (1 - p); }
  const stroke = part.stroke || tone.stroke;
  ctx.fillStyle = part.fill || tone.fill;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  if (part.label) {
    const reveal = clamp((p - 0.3) / 0.65, 0, 1);
    const tx = part.textX != null ? part.textX : Math.min(...xs);
    const ty = part.textY != null ? part.textY : Math.min(...ys);
    const tw = part.textW != null ? part.textW : Math.max(...xs) - Math.min(...xs);
    const th = part.textH != null ? part.textH : Math.max(...ys) - Math.min(...ys);
    if (part.sub && tw >= 54) {
      drawTextLines(ctx, tx + 3, ty + 2, tw - 6, th * 0.58, part.label, part.labelSize || 10, 600, C.text, 'center', reveal, 2);
      drawTextLines(ctx, tx + 3, ty + th * 0.56, tw - 6, th * 0.42, part.sub, 7.6, 400, C.sub, 'center', reveal, 1);
    } else {
      drawTextLines(ctx, tx + 3, ty + 2, tw - 6, th - 4, part.label, part.labelSize || 10, 600, C.text, 'center', reveal, 2);
    }
  }
  ctx.restore();
}

function sampleCurve(part) {
  const { x1, y1, x2, y2, cx, cy } = part;
  if (cx == null || cy == null) return [[x1, y1], [x2, y2]];
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, u = 1 - t;
    pts.push([u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]);
  }
  return pts;
}

function trimmedPoints(pts, frac) {
  const f = clamp(frac, 0, 1);
  if (f >= 1) return pts;
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lens.push(l); total += l;
  }
  let remain = total * f;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const l = lens[i - 1];
    if (remain >= l) { out.push(pts[i]); remain -= l; }
    else {
      const t = l ? remain / l : 0;
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
      break;
    }
  }
  return out;
}

function drawPathShape(ctx, part, p) {
  const pts = part.type === 'curve' ? sampleCurve(part) : (part.points || [[part.x1, part.y1], [part.x2, part.y2]]);
  const f = easeOut(clamp(p, 0, 1));
  const draw = trimmedPoints(pts, f);
  if (draw.length < 2) return;
  const color = part.color || C.line;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = part.width || 1.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (part.dash) ctx.setLineDash([4, 4]);
  if (p < 1) { ctx.shadowColor = color; ctx.shadowBlur = 5; }
  ctx.beginPath();
  ctx.moveTo(draw[0][0], draw[0][1]);
  for (let i = 1; i < draw.length; i++) ctx.lineTo(draw[i][0], draw[i][1]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  if (part.both) {
    const a = Math.atan2(draw[0][1] - draw[1][1], draw[0][0] - draw[1][0]);
    drawArrowHead(ctx, draw[0][0], draw[0][1], a, color, part.arrowSize);
  }
  if (part.arrow && f > 0.55) {
    const n = draw.length;
    const a = Math.atan2(draw[n - 1][1] - draw[n - 2][1], draw[n - 1][0] - draw[n - 2][0]);
    drawArrowHead(ctx, draw[n - 1][0], draw[n - 1][1], a, color, part.arrowSize);
  }
  ctx.restore();
}

function drawArrowHead(ctx, x, y, angle, color, size) {
  const len = size || 5.2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - len * Math.cos(angle - 0.48), y - len * Math.sin(angle - 0.48));
  ctx.lineTo(x - len * Math.cos(angle + 0.48), y - len * Math.sin(angle + 0.48));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBar(ctx, part, p) {
  const e = easeOut(clamp(p, 0, 1));
  const r = part.h / 2;
  ctx.save();
  roundRect(ctx, part.x, part.y, part.w, part.h, r);
  ctx.fillStyle = 'rgba(125,168,247,0.13)';
  ctx.fill();
  const fillW = Math.max(part.h, part.w * clamp(part.pct, 0, 1) * e);
  const g = ctx.createLinearGradient(part.x, part.y, part.x + fillW, part.y);
  g.addColorStop(0, 'rgba(79,209,184,0.45)');
  g.addColorStop(1, part.color || C.teal);
  roundRect(ctx, part.x, part.y, fillW, part.h, r);
  ctx.fillStyle = g;
  if (p < 1) { ctx.shadowColor = C.teal; ctx.shadowBlur = 8; }
  ctx.fill();
  ctx.restore();
}

function drawProgress(ctx, part, p) {
  drawBar(ctx, part, p);
  if (part.h >= 10) {
    const e = easeOut(clamp(p, 0, 1));
    const x = part.x + Math.max(part.h / 2, part.w * clamp(part.pct, 0, 1) * e);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, part.y + part.h / 2, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#f4fbff';
    if (p < 1) { ctx.shadowColor = C.teal; ctx.shadowBlur = 7; }
    ctx.fill();
    ctx.restore();
  }
}

function drawKpi(ctx, part, p) {
  const a = easeOut(clamp(p * 1.5, 0, 1));
  const tone = toneOf(part.tone);
  ctx.save();
  ctx.globalAlpha = a;
  const scale = 0.93 + 0.07 * easeBack(clamp(p * 1.4, 0, 1));
  const cx = part.x + part.w / 2, cy = part.y + part.h / 2;
  ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
  roundRect(ctx, part.x, part.y, part.w, part.h, 9);
  ctx.fillStyle = tone.fill;
  if (p < 1) { ctx.shadowColor = tone.accent; ctx.shadowBlur = 12 * (1 - p); }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = tone.stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  const reveal = clamp((p - 0.2) / 0.7, 0, 1);
  drawTextLines(ctx, part.x + 4, part.y + 6, part.w - 8, 26, part.display, Math.min(20, part.w / 4.6), 700, tone.accent, 'center', reveal, 1);
  drawTextLines(ctx, part.x + 5, part.y + 32, part.w - 10, part.h - 38, part.label, 9, 500, C.sub, 'center', reveal, 2);
  const barW = part.w - 18, barX = part.x + 9, barY = part.y + part.h - 9;
  roundRect(ctx, barX, barY, barW, 3, 1.5);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  roundRect(ctx, barX, barY, Math.max(3, barW * clamp(part.value, 0, 1) * easeOut(p)), 3, 1.5);
  ctx.fillStyle = tone.accent;
  ctx.fill();
  ctx.restore();
}

function drawArc(ctx, part, p) {
  const e = easeInOut(clamp(p, 0, 1));
  const end = part.start + (part.end - part.start) * e;
  ctx.save();
  ctx.strokeStyle = part.color || C.teal;
  ctx.lineWidth = part.r - part.inner;
  ctx.lineCap = 'butt';
  if (p < 1) { ctx.shadowColor = part.color || C.teal; ctx.shadowBlur = 8; }
  ctx.beginPath();
  ctx.arc(part.cx, part.cy, (part.r + part.inner) / 2, part.start, end);
  ctx.stroke();
  ctx.restore();
}

function drawGauge(ctx, part, p, trackOnly) {
  const start = Math.PI * 0.85, end = Math.PI * 2.15;
  const e = easeOut(clamp(p, 0, 1));
  ctx.save();
  ctx.strokeStyle = 'rgba(125,168,247,0.16)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(part.cx, part.cy, part.r, start, end);
  ctx.stroke();
  if (!trackOnly) {
    const aEnd = start + (end - start) * clamp(part.pct, 0, 1) * e;
    ctx.strokeStyle = part.color || C.teal;
    ctx.lineWidth = 7;
    if (p < 1) { ctx.shadowColor = part.color || C.teal; ctx.shadowBlur = 8; }
    ctx.beginPath();
    ctx.arc(part.cx, part.cy, part.r, start, aEnd);
    ctx.stroke();
    ctx.shadowBlur = 0;
    drawTextLines(ctx, part.cx - part.r + 4, part.cy - 20, part.r * 2 - 8, 26, part.display || '', part.r * 0.44, 700, C.text, 'center', e, 1);
    drawTextLines(ctx, part.cx - part.r, part.cy + 8, part.r * 2, 22, part.label || '', 8.5, 500, C.sub, 'center', e, 1);
  }
  ctx.restore();
}

function drawWaterfall(ctx, part, p) {
  const e = easeOut(clamp(p, 0, 1));
  const h = part.h * e;
  const tone = part.color || C.teal;
  ctx.save();
  roundRect(ctx, part.x, part.base - h, part.w, h, 5);
  const g = ctx.createLinearGradient(part.x, part.base - h, part.x, part.base);
  g.addColorStop(0, tone);
  g.addColorStop(1, 'rgba(79,209,184,0.15)');
  ctx.fillStyle = g;
  if (p < 1) { ctx.shadowColor = tone; ctx.shadowBlur = 8; }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
  if (part.display) drawTextLines(ctx, part.x - 4, part.base - h - 19, part.w + 8, 16, part.display, 9.5, 700, C.gold, 'center', e, 1);
  drawTextLines(ctx, part.x - 4, part.base + 4, part.w + 8, 18, part.label, 8.5, 500, C.sub, 'center', e, 1);
}

function drawGantt(ctx, part, p) {
  const e = easeOut(clamp(p, 0, 1));
  ctx.save();
  roundRect(ctx, part.x, part.y, part.w, part.h, part.h / 2);
  ctx.fillStyle = 'rgba(125,168,247,0.11)';
  ctx.fill();
  const bx = part.x + part.w * part.startFrac;
  const bw = Math.max(part.h, part.w * part.widthFrac * e);
  roundRect(ctx, bx, part.y, bw, part.h, part.h / 2);
  const g = ctx.createLinearGradient(bx, part.y, bx + bw, part.y);
  g.addColorStop(0, 'rgba(79,209,184,0.38)');
  g.addColorStop(1, part.color || C.teal);
  ctx.fillStyle = g;
  if (p < 1) { ctx.shadowColor = part.color || C.teal; ctx.shadowBlur = 7; }
  ctx.fill();
  ctx.restore();
  if (part.label) drawTextLines(ctx, bx + 4, part.y - 1, Math.max(20, bw - 8), part.h + 2, part.label, 7.6, 500, '#06131f', 'left', e, 1);
}

function drawDecision(ctx, part, p) {
  const a = easeOut(clamp(p * 1.6, 0, 1));
  const tone = toneOf(part.tone || 'gold');
  const scale = 0.88 + 0.12 * easeBack(clamp(p * 1.4, 0, 1));
  const cx = part.cx, cy = part.cy, w = part.w, h = part.h;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2); ctx.lineTo(cx + w / 2, cy); ctx.lineTo(cx, cy + h / 2); ctx.lineTo(cx - w / 2, cy); ctx.closePath();
  const g = ctx.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
  g.addColorStop(0, tone.fill); g.addColorStop(1, 'rgba(8,20,34,0.92)');
  ctx.fillStyle = g;
  if (p < 1) { ctx.shadowColor = tone.accent; ctx.shadowBlur = 11 * (1 - p); }
  ctx.fill(); ctx.shadowBlur = 0;
  ctx.strokeStyle = tone.stroke; ctx.lineWidth = 1.2; ctx.stroke();
  const reveal = clamp((p - 0.25) / 0.65, 0, 1);
  drawTextLines(ctx, cx - w * 0.29, cy - (part.sub ? 10 : 7), w * 0.58, part.sub ? 16 : 14, part.label, part.labelSize || 7.6, 600, C.text, 'center', reveal, 2);
  if (part.sub) drawTextLines(ctx, cx - w * 0.3, cy + 5, w * 0.6, 11, part.sub, 6.0, 400, C.sub, 'center', reveal, 1);
  ctx.restore();
}

function drawTakeaway(ctx, part, p) {
  const a = easeOut(clamp(p * 1.6, 0, 1));
  ctx.save();
  ctx.globalAlpha = a;
  const x = part.x, y = part.y, w = part.w, h = part.h;
  roundRect(ctx, x, y, w, h, 7);
  ctx.fillStyle = 'rgba(243,202,122,0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,202,122,0.3)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  roundRect(ctx, x + 1, y + 5, 3, h - 10, 1.5);
  ctx.fillStyle = C.gold;
  ctx.fill();
  drawTextLines(ctx, x + 11, y + 3, w - 20, h - 6, part.text || '', 9.2, 600, '#f8e7bd', 'left', clamp((p - 0.15) / 0.75, 0, 1), 2);
  ctx.restore();
}

function drawDecor(ctx, part) {
  const type = part.type;
  ctx.save();
  if (type === 'ring') {
    ctx.strokeStyle = part.color || C.strokeSoft;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.ellipse(part.cx, part.cy, part.rx, part.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (type === 'circleGlow') {
    const g = ctx.createRadialGradient(part.cx, part.cy, 2, part.cx, part.cy, part.r);
    g.addColorStop(0, 'rgba(79,209,184,0.18)');
    g.addColorStop(1, 'rgba(79,209,184,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(part.cx, part.cy, part.r, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'line' || type === 'axis') {
    ctx.strokeStyle = part.color || C.strokeSoft;
    ctx.lineWidth = part.width || 1;
    if (part.dash) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(part.x1, part.y1);
    ctx.lineTo(part.x2, part.y2);
    ctx.stroke();
    if (part.arrow) {
      const a = Math.atan2(part.y2 - part.y1, part.x2 - part.x1);
      drawArrowHead(ctx, part.x2, part.y2, a, part.color || C.strokeSoft);
    }
  } else if (type === 'lane') {
    roundRect(ctx, part.x, part.y, part.w, part.h, 8);
    ctx.fillStyle = 'rgba(10,24,40,0.45)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(125,168,247,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (part.label) drawTextLines(ctx, part.x + 6, part.y + 3, part.w - 12, 14, part.label, 8.5, 500, C.dim, 'left', 1, 1);
  } else if (type === 'panel') {
    roundRect(ctx, part.x, part.y, part.w, part.h, part.r == null ? 10 : part.r);
    ctx.fillStyle = part.fill || 'rgba(10,24,40,0.38)';
    ctx.fill();
    if (part.stroke) {
      ctx.strokeStyle = part.stroke;
      ctx.lineWidth = part.width || 1;
      if (part.dash) ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (type === 'rail') {
    ctx.strokeStyle = part.color || C.strokeSoft;
    ctx.lineWidth = part.h || 1.4;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(part.x, part.y);
    ctx.lineTo(part.x + part.w, part.y);
    ctx.stroke();
  } else if (type === 'waterline') {
    ctx.strokeStyle = 'rgba(120,190,255,0.5)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let x = part.x; x <= part.x + part.w; x += 4) {
      const y = part.y + Math.sin((x - part.x) / 14) * 1.8;
      if (x === part.x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (type === 'dot') {
    ctx.fillStyle = part.color || C.teal;
    ctx.beginPath();
    ctx.arc(part.cx, part.cy, part.r || 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'poly') {
    const pts = part.points || [];
    if (pts.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = part.fill || 'rgba(243,202,122,0.18)';
      ctx.fill();
      ctx.strokeStyle = part.stroke || C.gold;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (part.label) drawTextLines(ctx, part.textX, part.textY, part.textW, part.textH, part.label, part.labelSize || 9, 600, C.gold, 'center', 1, 1);
    }
  } else if (type === 'diamond') {
    ctx.fillStyle = part.color || C.gold;
    ctx.beginPath();
    ctx.moveTo(part.cx, part.cy - part.h / 2);
    ctx.lineTo(part.cx + part.w / 2, part.cy);
    ctx.lineTo(part.cx, part.cy + part.h / 2);
    ctx.lineTo(part.cx - part.w / 2, part.cy);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'gaugeTrack') {
    const start = Math.PI * 0.85, end = Math.PI * 2.15;
    ctx.strokeStyle = 'rgba(125,168,247,0.16)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(part.cx, part.cy, part.r, start, end);
    ctx.stroke();
  } else if (type === 'circle') {
    ctx.beginPath();
    ctx.arc(part.cx, part.cy, part.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(38,32,16,0.9)';
    ctx.fill();
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    drawTextLines(ctx, part.cx - part.r + 4, part.cy - part.r + 4, part.r * 2 - 8, part.r * 2 - 8, part.label, part.labelSize || 9, 600, C.text, 'center', 1, 2);
  } else if (type === 'text') {
    drawTextLines(ctx, part.x, part.y, part.w, part.h, part.text, part.size || 9, part.weight || 500, part.color || C.sub, part.align || 'center', 1, 3);
  }
  ctx.restore();
}

function drawPart(ctx, part, p, elapsed) {
  const type = part.type;
  if (type === 'card') drawCard(ctx, part, p, elapsed);
  else if (type === 'text') drawText(ctx, part, p);
  else if (type === 'tag') drawTag(ctx, part, p);
  else if (type === 'avatar') drawAvatar(ctx, part, p);
  else if (type === 'circle') drawCircle(ctx, part, p);
  else if (type === 'poly') drawPoly(ctx, part, p);
  else if (type === 'line' || type === 'curve' || type === 'path') drawPathShape(ctx, part, p);
  else if (type === 'bar') drawBar(ctx, part, p);
  else if (type === 'progress') drawProgress(ctx, part, p);
  else if (type === 'kpi') drawKpi(ctx, part, p);
  else if (type === 'arc') drawArc(ctx, part, p);
  else if (type === 'gauge') drawGauge(ctx, part, p, false);
  else if (type === 'gaugeTrack') drawGauge(ctx, part, p, true);
  else if (type === 'waterfall') drawWaterfall(ctx, part, p);
  else if (type === 'gantt') drawGantt(ctx, part, p);
  else if (type === 'decision') drawDecision(ctx, part, p);
  else if (type === 'takeaway') drawTakeaway(ctx, part, p);
  else if (type === 'dot') {
    const a = easeOut(clamp(p * 1.5, 0, 1));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = part.color || C.teal;
    if (p < 1) { ctx.shadowColor = part.color || C.teal; ctx.shadowBlur = 10; }
    ctx.beginPath();
    ctx.arc(part.cx, part.cy, (part.r || 4) * (0.6 + 0.6 * a), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function setupCanvas(canvas, plan, dpr) {
  const ratio = Math.max(1, Math.min(2.5, Number(dpr) || 2));
  const width = Math.max(1, Math.round(plan.width));
  const height = Math.max(1, Math.round(plan.height));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

function drawPlan(ctx, plan, elapsed, options) {
  ctx.save();
  if (!options || options.clear !== false) ctx.clearRect(0, 0, plan.width, plan.height);
  for (const d of plan.decor || []) drawDecor(ctx, d);
  const sorted = plan.parts || [];
  for (const part of sorted) {
    const p = clamp((elapsed - part.t) / Math.max(1, part.dur), 0, 1);
    if (elapsed < part.t) continue;
    drawPart(ctx, part, p, elapsed);
  }
  // soft top sheen sweep while streaming
  if (elapsed < plan.duration) {
    const f = clamp(elapsed / plan.duration, 0, 1);
    const gx = plan.width * (0.15 + 0.7 * f);
    const g = ctx.createLinearGradient(gx - 28, 0, gx + 28, 0);
    g.addColorStop(0, 'rgba(79,209,184,0)');
    g.addColorStop(0.5, 'rgba(79,209,184,0.06)');
    g.addColorStop(1, 'rgba(79,209,184,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, plan.width, plan.height);
  }
  ctx.restore();
}

module.exports = { setupCanvas, drawPlan };

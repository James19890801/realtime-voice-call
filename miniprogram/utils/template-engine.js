const TEMPLATES = require('./visual-templates.js');

const BY_ID = {};
for (const t of TEMPLATES) BY_ID[t.id] = t;

const C = {
  card: 'rgba(10,25,40,0.86)',
  card2: 'rgba(15,34,54,0.9)',
  stroke: 'rgba(125,168,247,0.44)',
  strokeSoft: 'rgba(125,168,247,0.24)',
  teal: 'rgba(79,209,184,0.92)',
  tealSoft: 'rgba(79,209,184,0.28)',
  gold: 'rgba(243,202,122,0.92)',
  goldSoft: 'rgba(243,202,122,0.22)',
  blue: 'rgba(112,170,255,0.9)',
  violet: 'rgba(170,150,255,0.82)',
  text: '#eef5ff',
  sub: 'rgba(190,210,238,0.8)',
  dim: 'rgba(150,180,220,0.5)',
  line: 'rgba(120,170,235,0.48)',
  lineStrong: 'rgba(79,209,184,0.72)',
  glow: 'rgba(79,209,184,0.35)'
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function easeOut(p) { return 1 - Math.pow(1 - clamp(p, 0, 1), 3); }
function easeInOut(p) { p = clamp(p, 0, 1); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
function easeBack(p) { p = clamp(p, 0, 1); const c1 = 1.2, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); }
function shortText(v, n = 16) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }

class Plan {
  constructor(width, template, slots) {
    this.width = width;
    this.template = template;
    this.slots = slots;
    this.parts = [];
    this.cursor = 0;
    this.maxBottom = 0;
    this.maxRight = 0;
    this.decor = [];
  }
  add(part, opts = {}) {
    const dur = opts.dur == null ? 480 : opts.dur;
    const gap = opts.gap == null ? 150 : opts.gap;
    part.t = this.cursor + (opts.delay || 0);
    part.dur = dur;
    this.parts.push(part);
    if (part.type !== 'text' || opts.advance !== false) this.cursor += gap;
    const bottom = this.bottomOf(part);
    if (bottom > this.maxBottom) this.maxBottom = bottom;
    const right = this.rightOf(part);
    if (right > this.maxRight) this.maxRight = right;
    return part;
  }
  bg(part) {
    this.decor.push(part);
    const bottom = this.bottomOf(part);
    if (bottom > this.maxBottom) this.maxBottom = bottom;
    const right = this.rightOf(part);
    if (right > this.maxRight) this.maxRight = right;
    return part;
  }
  bottomOf(part) {
    if (part.base != null) return part.base + 28;
    if (part.y != null && part.h != null) return part.y + part.h;
    if (part.y2 != null) return part.y2;
    if (part.cy != null && part.r != null) return part.cy + part.r;
    if (part.cy != null && part.ry != null) return part.cy + part.ry;
    if (part.points) return Math.max(...part.points.map(p => p[1]));
    if (part.y != null) return part.y + (part.size || 12);
    return 0;
  }
  rightOf(part) {
    if (part.x != null && part.w != null) return part.x + part.w;
    if (part.x2 != null) return part.x2;
    if (part.cx != null && part.r != null) return part.cx + part.r;
    if (part.points) return Math.max(...part.points.map(p => p[0]));
    return 0;
  }
  finish(minH) {
    const height = Math.ceil(Math.max(minH || 0, this.maxBottom + 12, 96));
    const last = this.parts.length ? Math.max(...this.parts.map(p => p.t + p.dur)) : 300;
    return { templateId: this.template.id, family: this.template.family, width: this.width, height, duration: last + 260, parts: this.parts, decor: this.decor, slots: this.slots };
  }
}

function itemsOf(slots, count) {
  const raw = Array.isArray(slots && slots.items) ? slots.items : [];
  const limit = count > 0 ? count : 99;
  const out = [];
  for (let i = 0; i < limit && i < raw.length; i++) {
    const item = raw[i];
    if (item == null) continue;
    if (typeof item === 'string') out.push({ label: shortText(item, 14), sub: '', detail: '', metric: '', value: null, display: '' });
    else out.push({
      label: shortText(item.label || item.title || item.name || '', 14),
      sub: shortText(item.detail || item.sub || item.note || item.desc || item.description || '', 30),
      detail: shortText(item.detail || item.sub || item.note || item.desc || item.description || '', 30),
      metric: shortText(item.metric || '', 12),
      id: item.id || '',
      role: item.role || '',
      stage: item.stage || '',
      kind: item.kind || '',
      value: Number.isFinite(Number(item.value)) ? clamp(Number(item.value), 0, 100) : null,
      display: shortText(item.display || (item.value != null ? String(item.value) : ''), 12)
    });
  }
  return out;
}

function titleOf(plan) { return shortText(plan.slots && plan.slots.title, 18); }
function noteOf(plan) { return shortText(plan.slots && plan.slots.note, 22); }

module.exports = { BY_ID, TEMPLATES, C, clamp, easeOut, easeInOut, easeBack, Plan, itemsOf, titleOf, noteOf };

export class SlidingWindowLimiter {
  constructor({ limit, windowMs, now = Date.now } = {}) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.buckets = new Map();
  }

  acquire(key) {
    const at = this.now();
    const cutoff = at - this.windowMs;
    const rows = (this.buckets.get(key) || []).filter(t => t > cutoff);
    if (rows.length >= this.limit) {
      this.buckets.set(key, rows);
      return false;
    }
    rows.push(at);
    this.buckets.set(key, rows);
    if (this.buckets.size > 5000) {
      for (const [k, list] of this.buckets) {
        if (!list.some(t => t > cutoff)) this.buckets.delete(k);
      }
    }
    return true;
  }
}

export function clientIp(req, { trustProxy = true } = {}) {
  if (trustProxy) {
    const real = String(req.headers['x-real-ip'] || '').trim();
    if (real && /^[0-9a-fA-F:.]{2,45}$/.test(real)) return real;
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop();
    if (forwarded && /^[0-9a-fA-F:.]{2,45}$/.test(forwarded)) return forwarded;
  }
  return req.socket?.remoteAddress || 'unknown';
}

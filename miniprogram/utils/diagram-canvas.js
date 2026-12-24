function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r || 0, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawDiagram(canvas, layout, pixelRatio = 2) {
  if (!canvas || !layout || !canvas.getContext) return false;
  try {
    const dpr = Math.max(1, Math.min(2, Number(pixelRatio) || 2));
    const width = Math.max(1, Math.round(layout.width || 0));
    const height = Math.max(1, Math.round(layout.height || 0));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const item of layout.primitives || []) {
      if (!item) continue;
      ctx.save();
      ctx.lineWidth = item.lineWidth || 1;
      ctx.strokeStyle = item.stroke || 'rgba(125,168,247,0.42)';
      ctx.fillStyle = item.fill || 'rgba(12,28,44,0.82)';
      if (item.dash) ctx.setLineDash([4, 4]);
      if (item.type === 'rect') {
        roundRectPath(ctx, item.x, item.y, Math.max(1, item.w), Math.max(1, item.h), item.r || 0);
        if (item.fill) ctx.fill();
        if (item.stroke && item.stroke !== 'transparent' && item.lineWidth !== 0) ctx.stroke();
      } else if (item.type === 'line') {
        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(item.x2, item.y2);
        ctx.stroke();
      } else if (item.type === 'poly') {
        const pts = item.points || [];
        if (pts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.closePath();
          if (item.fill) ctx.fill();
          if (item.stroke) ctx.stroke();
        }
      } else if (item.type === 'curve') {
        const pts = item.pts || [];
        if (pts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          if (pts.length === 4) ctx.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
          else if (pts.length === 3) ctx.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
          else for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.stroke();
        }
      } else if (item.type === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(item.cx, item.cy, item.rx, item.ry, 0, 0, Math.PI * 2);
        if (item.fill) ctx.fill();
        if (item.stroke) ctx.stroke();
      }
      ctx.restore();
    }
    return true;
  } catch (error) {
    return false;
  }
}

module.exports = { drawDiagram };

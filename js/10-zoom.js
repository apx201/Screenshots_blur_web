"use strict";

/* ============================================================
 * 10-zoom.js · 区域放大与整图渲染
 * 区域放大条（原始分辨率渲染 + 拖动微调）与 renderFull 全尺寸打码画布。
 * 依赖：02、03、09
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* 区域放大条：用原始分辨率渲染选中区域，可直接在上面拖动微调位置 */
let zoomXf = null;
let zoomDrag = null;

function renderZoom() {
  const item = current();
  const z = els.zoom;
  const w = z.clientWidth, h = z.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(2.5, window.devicePixelRatio || 1);
  const bw = Math.round(w * scale), bh = Math.round(h * scale);
  if (z.width !== bw || z.height !== bh) { z.width = bw; z.height = bh; }
  const zc = z.getContext("2d");
  zc.setTransform(scale, 0, 0, scale, 0, 0);
  zc.fillStyle = ORE.field;
  zc.fillRect(0, 0, w, h);
  zoomXf = null;

  if (!item) { els.zoomlab.textContent = "区域放大"; return; }

  const r = state.rects[state.sel] || DEFAULT_RECT;
  const W = item.w, H = item.h;
  const x0 = Math.round(r[0] * W), y0 = Math.round(r[1] * H);
  const x1 = Math.round(r[2] * W), y1 = Math.round(r[3] * H);
  const radius = Math.max(1, Math.round(state.strength / 1000 * W));
  const padX = Math.max(12, Math.round((x1 - x0) * 0.08));
  const padY = Math.max(6, Math.round(radius / 4));
  const cx0 = clamp(x0 - padX, 0, W - 1), cy0 = clamp(y0 - padY, 0, H - 1);
  const cx1 = clamp(x1 + padX, cx0 + 2, W), cy1 = clamp(y1 + padY, cy0 + 2, H);

  const crop = document.createElement("canvas");
  crop.width = cx1 - cx0; crop.height = cy1 - cy0;
  const cc = crop.getContext("2d");
  cc.drawImage(item.img, cx0, cy0, crop.width, crop.height, 0, 0, crop.width, crop.height);
  applyMaskPx(crop, x0 - cx0, y0 - cy0, x1 - cx0, y1 - cy0, radius);

  const s = Math.min(w / crop.width, h / crop.height);
  const dw = crop.width * s, dh = crop.height * s;
  const ox = (w - dw) / 2, oy = (h - dh) / 2;
  zc.imageSmoothingEnabled = s < 1;
  zc.drawImage(crop, ox, oy, dw, dh);
  zc.strokeStyle = "#ffffff";
  zc.lineWidth = 1;
  zc.setLineDash([4, 3]);
  zc.strokeRect(ox + (x0 - cx0) * s, oy + (y0 - cy0) * s,
                Math.max(1, (x1 - x0) * s), Math.max(1, (y1 - y0) * s));
  zc.setLineDash([]);
  zoomXf = { s, ox, oy, cx0, cy0 };
  els.zoomlab.textContent = `×${s.toFixed(1)}`;
}

els.zoom.addEventListener("pointerdown", e => {
  if (!zoomXf || !current()) return;
  try { els.zoom.setPointerCapture(e.pointerId); } catch (err) {}
  const r = els.zoom.getBoundingClientRect();
  zoomDrag = { px: e.clientX - r.left, py: e.clientY - r.top,
               rect: state.rects[state.sel].slice() };
});

els.zoom.addEventListener("pointermove", e => {
  if (!zoomDrag || !zoomXf) return;
  const item = current();
  const r = els.zoom.getBoundingClientRect();
  const dx = ((e.clientX - r.left) - zoomDrag.px) / zoomXf.s / item.w;
  const dy = ((e.clientY - r.top) - zoomDrag.py) / zoomXf.s / item.h;
  const [x0, y0, x1, y1] = zoomDrag.rect;
  const ndx = clamp(dx, 0 - x0, 1 - x1);
  const ndy = clamp(dy, 0 - y0, 1 - y1);
  state.rects[state.sel] = [x0 + ndx, y0 + ndy, x1 + ndx, y1 + ndy];
  render();
});

function endZoomDrag() {
  if (!zoomDrag) return;
  zoomDrag = null;
  schedulePrepare();
}
els.zoom.addEventListener("pointerup", endZoomDrag);
els.zoom.addEventListener("pointercancel", endZoomDrag);

function renderFull(item) {
  const c = document.createElement("canvas");
  c.width = item.w; c.height = item.h;
  const cctx = c.getContext("2d");
  cctx.drawImage(item.img, 0, 0, item.w, item.h);
  for (const r of state.rects) applyMaskFull(c, item, r);
  return c;
}

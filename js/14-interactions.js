"use strict";

/* ============================================================
 * 14-interactions.js · 画布交互
 * 打码框拖动 / 缩放、裁剪框拖动、指针事件入口。
 * 依赖：02、03、05、09
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 交互：拖动方框 ---------------- */
function toRel(x, y) {
  const { ox, oy, dw, dh } = matrix;
  return [clamp((x - ox) / dw, -0.2, 1.2), clamp((y - oy) / dh, -0.2, 1.2)];
}

function hitTest(px, py) {
  const [x0, y0, x1, y1] = rectToView(state.rects[state.sel] || [0, 0, 0, 0]);
  // 小方框时缩小角点热区，否则整块区域都会被“角点”吃掉，无法拖动
  const near = clamp(Math.min(x1 - x0, y1 - y0) * 0.4, 7, 18);
  const hs = [
    ["nw", x0, y0], ["ne", x1, y0], ["sw", x0, y1], ["se", x1, y1]
  ];
  for (const [name, hx, hy] of hs) {
    if (Math.abs(px - hx) <= near && Math.abs(py - hy) <= near) return { kind: "resize", handle: name };
  }
  if (px >= x0 - 4 && px <= x1 + 4 && py >= y0 - 4 && py <= y1 + 4) return { kind: "move", idx: state.sel };
  for (let i = state.rects.length - 1; i >= 0; i--) {
    const [a, b, c, d] = rectToView(state.rects[i]);
    if (px >= a - 4 && px <= c + 4 && py >= b - 4 && py <= d + 4) return { kind: "move", idx: i, select: true };
  }
  return { kind: "new" };
}

let cropDrag = null;

view.addEventListener("pointerdown", e => {
  if (!current()) return;
  if (state.tab === "trim") return;          // 裁边模式只看预览，不画框
  if (state.tab === "key") {                 // 抠色模式：点哪取哪的颜色
    const it = current();
    const ix = ((e.offsetX - matrix.ox) / Math.max(1, matrix.dw)) * it.w;
    const iy = ((e.offsetY - matrix.oy) / Math.max(1, matrix.dh)) * it.h;
    if (ix >= 0 && iy >= 0 && ix < it.w && iy < it.h) {
      const c = pickImageColor(it, ix, iy);
      if (c.a < 8) { toast("这里是全透明像素，换一处取色"); return; }
      const hex = rgbToHex(c);
      setKeyColor(hex);
      toast(`已取色 ${hex}（alpha ${c.a}）`);
    }
    return;
  }
  try { view.setPointerCapture(e.pointerId); } catch (err) {}
  if (state.tab === "crop") {
    const item = current();
    const hit = cropHitTest(e.offsetX, e.offsetY);
    if (!hit) { cropDrag = null; return; }
    cropDrag = {
      mode: hit === "inside" ? "move" : "resize",
      handle: hit,
      px: e.offsetX, py: e.offsetY,
      offset: { x: state.cropOffset.x, y: state.cropOffset.y },
      rect: cropRectFor(item)
    };
    return;
  }
  const px = e.offsetX, py = e.offsetY;
  const hit = hitTest(px, py);
  if (hit.kind === "resize") {
    drag = { kind: "resize", handle: hit.handle, rect: state.rects[state.sel].slice() };
  } else if (hit.kind === "move") {
    if (hit.select) { state.sel = hit.idx; updateRectInfo(); refreshRectList(); }
    const start = toRel(px, py);
    drag = { kind: "move", start, rect: state.rects[hit.idx].slice() };
    render();
  } else {
    const start = toRel(px, py);
    state.rects.push([start[0], start[1], start[0], start[1]]);
    state.sel = state.rects.length - 1;
    drag = { kind: "new" };
    updateRectInfo();
    refreshRectList();
    render();
  }
});

view.addEventListener("pointermove", e => {
  if (state.tab === "crop" && cropDrag) {
    const item = current();
    if (!item) return;
    if (cropDrag.mode === "resize") {
      const dx = ((e.offsetX - cropDrag.px) / Math.max(1, matrix.dw)) * item.w;
      const dy = ((e.offsetY - cropDrag.py) / Math.max(1, matrix.dh)) * item.h;
      applyCropRect(item, resizeCropRect(item, cropDrag.handle, cropDrag.rect, dx, dy));
    } else {
      const dx = (e.offsetX - cropDrag.px) / Math.max(1, matrix.dw);
      const dy = (e.offsetY - cropDrag.py) / Math.max(1, matrix.dh);
      const rx = cropDrag.rect.w / item.w / 2;
      const ry = cropDrag.rect.h / item.h / 2;
      state.cropOffset.x = Math.min(1 - rx, Math.max(rx, cropDrag.offset.x + dx));
      state.cropOffset.y = Math.min(1 - ry, Math.max(ry, cropDrag.offset.y + dy));
    }
    updateCropInfo();
    render();
    return;
  }
  if (!drag) return;
  const px = e.offsetX, py = e.offsetY;
  const rel = toRel(px, py);
  if (drag.kind === "move") {
    const dx = rel[0] - drag.start[0], dy = rel[1] - drag.start[1];
    const [x0, y0, x1, y1] = drag.rect;
    const ndx = clamp(dx, -x0, 1 - x1), ndy = clamp(dy, -y0, 1 - y1);
    state.rects[state.sel] = [x0 + ndx, y0 + ndy, x1 + ndx, y1 + ndy];
  } else if (drag.kind === "resize") {
    const r = drag.rect.slice();
    const h = drag.handle;
    if (h.includes("w")) r[0] = Math.min(rel[0], r[2] - 0.004);
    if (h.includes("e")) r[2] = Math.max(rel[0], r[0] + 0.004);
    if (h.includes("n")) r[1] = Math.min(rel[1], r[3] - 0.004);
    if (h.includes("s")) r[3] = Math.max(rel[1], r[1] + 0.004);
    state.rects[state.sel] = r;
  } else {
    const r = state.rects[state.sel];
    state.rects[state.sel] = [Math.min(r[0], rel[0]), Math.min(r[1], rel[1]),
                              Math.max(r[0], rel[0]), Math.max(r[1], rel[1])];
  }
  updateRectInfo();
  render();
});

function endDrag() {
  if (cropDrag) {
    cropDrag = null;
    invalidateExports();
    schedulePrepare();
    return;
  }
  if (!drag) return;
  const r = state.rects[state.sel];
  if (drag.kind === "new" && (!r || r[2] - r[0] < 0.006 || r[3] - r[1] < 0.006)) {
    state.rects.splice(state.sel, 1);
    state.sel = Math.max(0, state.rects.length - 1);
  }
  drag = null;
  state.rects = state.rects.map(r => r.map(v => clamp(v, 0, 1)));
  if (!state.rects.length) state.rects = [DEFAULT_RECT.slice()];
  state.sel = clamp(state.sel, 0, state.rects.length - 1);
  updateRectInfo();
  refreshRectList();
  render();
  schedulePrepare();
}
view.addEventListener("pointerup", endDrag);
view.addEventListener("pointercancel", endDrag);

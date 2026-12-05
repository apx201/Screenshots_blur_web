"use strict";

/* ============================================================
 * 05-crop.js · 裁剪模式
 * 比例 / 自定义尺寸、裁剪框计算、拖动与缩放手柄、裁剪叠层。
 * 依赖：02、03、04
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 裁剪 ---------------- */
const CROP_RATIOS = { "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "9:16": 9 / 16, "3:4": 3 / 4 };

function cropMax(item) {
  const w = item.w, h = item.h;
  if (state.cropMode === "custom") return { w, h };
  const r = CROP_RATIOS[state.cropRatio] || 16 / 9;
  let cw = w, ch = Math.round(w / r);
  if (ch > h) { ch = h; cw = Math.round(h * r); }
  return { w: Math.max(1, Math.min(cw, w)), h: Math.max(1, Math.min(ch, h)) };
}

function cropRectFor(item) {
  const w = item.w, h = item.h;
  let cw, ch;
  if (state.cropMode === "custom") {
    cw = Math.max(1, Math.min(Math.round(state.cropW), w));
    ch = Math.max(1, Math.min(Math.round(state.cropH), h));
  } else {
    const m = cropMax(item);
    const s = Math.min(1, Math.max(0.1, state.cropScale || 1));
    cw = Math.max(8, Math.round(m.w * s));
    ch = Math.max(8, Math.round(m.h * s));
  }
  let x = Math.round(state.cropOffset.x * w - cw / 2);
  let y = Math.round(state.cropOffset.y * h - ch / 2);
  x = Math.max(0, Math.min(w - cw, x));
  y = Math.max(0, Math.min(h - ch, y));
  return { x, y, w: cw, h: ch };
}

function cropOutSize(item) {
  if (state.cropMode === "custom") {
    return { w: Math.max(1, Math.round(state.cropW)), h: Math.max(1, Math.round(state.cropH)) };
  }
  const r = cropRectFor(item);
  return { w: r.w, h: r.h };
}

function renderCropCanvas(item) {
  const r = cropRectFor(item);
  const out = cropOutSize(item);
  const c = document.createElement("canvas");
  c.width = out.w;
  c.height = out.h;
  const cctx = c.getContext("2d");
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = "high";
  cctx.drawImage(item.img, r.x, r.y, r.w, r.h, 0, 0, out.w, out.h);
  return c;
}

function cropHandles(r, item) {
  const { ox, oy, dw, dh } = matrix;
  const x = ox + (r.x / item.w) * dw;
  const y = oy + (r.y / item.h) * dh;
  const w = (r.w / item.w) * dw;
  const h = (r.h / item.h) * dh;
  return {
    x, y, w, h,
    nw: [x, y], n: [x + w / 2, y], ne: [x + w, y],
    w: [x, y + h / 2], e: [x + w, y + h / 2],
    sw: [x, y + h], s: [x + w / 2, y + h], se: [x + w, y + h]
  };
}

function cropHitTest(px, py) {
  const item = current();
  if (!item) return null;
  const hs = cropHandles(cropRectFor(item), item);
  for (const k of ["nw", "n", "ne", "w", "e", "sw", "s", "se"]) {
    const [hx, hy] = hs[k];
    if (Math.abs(px - hx) <= 12 && Math.abs(py - hy) <= 12) return k;
  }
  if (px >= hs.x && px <= hs.x + hs.w && py >= hs.y && py <= hs.y + hs.h) return "inside";
  return null;
}

function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }

function resizeCropRect(item, handle, start, dx, dy) {
  const W = item.w, H = item.h;
  const ratioMode = state.cropMode !== "custom";
  const r = CROP_RATIOS[state.cropRatio] || 16 / 9;
  const minSize = 24;

  if (!ratioMode) {
    let { x, y, w, h } = start;
    if (handle.includes("w")) {
      const nx = clampNum(x + dx, 0, x + w - minSize);
      w = x + w - nx; x = nx;
    }
    if (handle.includes("e")) w = clampNum(w + dx, minSize, W - x);
    if (handle.includes("n")) {
      const ny = clampNum(y + dy, 0, y + h - minSize);
      h = y + h - ny; y = ny;
    }
    if (handle.includes("s")) h = clampNum(h + dy, minSize, H - y);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  }

  // 比例锁定：拖哪条边就锚住对面
  const anchorRight = handle.includes("w");
  const anchorBottom = handle.includes("n");
  const bx = anchorRight ? start.x + start.w : start.x;
  const by = anchorBottom ? start.y + start.h : start.y;

  let w = start.w + (handle.includes("e") ? dx : handle.includes("w") ? -dx : 0);
  let h = start.h + (handle.includes("s") ? dy : handle.includes("n") ? -dy : 0);
  if (!handle.includes("e") && !handle.includes("w")) w = h * r;        // 只拖上下
  if (!handle.includes("n") && !handle.includes("s")) h = w / r;        // 只拖左右
  if (handle.length === 2) {                                            // 角落：跟随更大的方向
    w = Math.max(w, h * r);
    h = w / r;
  }
  const maxW = anchorRight ? bx : W - bx;
  const maxH = anchorBottom ? by : H - by;
  const limit = Math.min(maxW, maxH * r);
  w = clampNum(w, Math.min(minSize, limit), limit);
  h = w / r;
  const x = anchorRight ? bx - w : bx;
  const y = anchorBottom ? by - h : by;
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function applyCropRect(item, nr) {
  if (state.cropMode === "custom") {
    state.cropW = Math.max(8, Math.round(nr.w));
    state.cropH = Math.max(8, Math.round(nr.h));
    els.cropW.value = state.cropW;
    els.cropH.value = state.cropH;
  } else {
    const m = cropMax(item);
    state.cropScale = Math.min(1, Math.max(0.1, nr.w / m.w));
  }
  state.cropOffset.x = Math.min(1, Math.max(0, (nr.x + nr.w / 2) / item.w));
  state.cropOffset.y = Math.min(1, Math.max(0, (nr.y + nr.h / 2) / item.h));
}

function drawCropOverlay() {
  const item = current();
  if (!item) return;
  const { ox, oy, dw, dh } = matrix;
  const r = cropRectFor(item);
  const x = ox + (r.x / item.w) * dw;
  const y = oy + (r.y / item.h) * dh;
  const w = (r.w / item.w) * dw;
  const h = (r.h / item.h) * dh;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.55)";
  ctx.fillRect(ox, oy, dw, Math.max(0, y - oy));
  ctx.fillRect(ox, y + h, dw, Math.max(0, oy + dh - (y + h)));
  ctx.fillRect(ox, y, Math.max(0, x - ox), h);
  ctx.fillRect(x + w, y, Math.max(0, ox + dw - (x + w)), h);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
  ctx.strokeStyle = "rgba(255,255,255,.32)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(x + (w * i) / 3, y); ctx.lineTo(x + (w * i) / 3, y + h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + (h * i) / 3); ctx.lineTo(x + w, y + (h * i) / 3); ctx.stroke();
  }
  // 8 个缩放手柄
  const hs = cropHandles(r, item);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#101110";
  ctx.lineWidth = 1;
  for (const k of ["nw", "n", "ne", "w", "e", "sw", "s", "se"]) {
    const [hx, hy] = hs[k];
    ctx.fillRect(hx - 4, hy - 4, 8, 8);
    ctx.strokeRect(hx - 4, hy - 4, 8, 8);
  }
  ctx.restore();
}

function updateCropInfo() {
  if (!els.cropInfo) return;
  const item = current();
  if (!item) { els.cropInfo.textContent = "居中裁剪"; return; }
  const out = cropOutSize(item);
  const ratio = state.cropMode === "custom" ? "自定义" : state.cropRatio;
  els.cropInfo.textContent = `${ratio} · 输出 ${out.w}×${out.h}`;
}

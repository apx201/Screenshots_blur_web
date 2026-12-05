"use strict";

/* ============================================================
 * 09-masking.js · 打码算法
 * 像素化、三次盒式模糊，以及在任意画布矩形上应用打码。
 * 依赖：02-state.js
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 处理算法 ---------------- */
function pixelate(t, w, h, block) {
  block = Math.max(2, Math.round(block));
  const sw = Math.max(1, Math.floor(w / block));
  const sh = Math.max(1, Math.floor(h / block));
  const small = document.createElement("canvas");
  small.width = sw; small.height = sh;
  const sc = small.getContext("2d");
  sc.imageSmoothingEnabled = true;
  sc.drawImage(t.canvas, 0, 0, w, h, 0, 0, sw, sh);
  t.imageSmoothingEnabled = false;
  t.clearRect(0, 0, w, h);
  t.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
  t.imageSmoothingEnabled = true;
}

function boxPass(src, w, h, r) {
  const tmp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);
  const d = r * 2 + 1;
  // 横向
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let sr = 0, sg = 0, sb = 0;
    for (let i = -r; i <= r; i++) {
      const x = i < 0 ? 0 : (i >= w ? w - 1 : i);
      const p = row + x * 4;
      sr += src[p]; sg += src[p + 1]; sb += src[p + 2];
    }
    for (let x = 0; x < w; x++) {
      const p = row + x * 4;
      tmp[p] = sr / d; tmp[p + 1] = sg / d; tmp[p + 2] = sb / d; tmp[p + 3] = src[p + 3];
      const xa = Math.min(w - 1, x + r + 1);
      const xr = Math.max(0, x - r);
      const pa = row + xa * 4, pr = row + xr * 4;
      sr += src[pa] - src[pr];
      sg += src[pa + 1] - src[pr + 1];
      sb += src[pa + 2] - src[pr + 2];
    }
  }
  // 纵向
  for (let x = 0; x < w; x++) {
    const col = x * 4;
    let sr = 0, sg = 0, sb = 0;
    for (let i = -r; i <= r; i++) {
      const y = i < 0 ? 0 : (i >= h ? h - 1 : i);
      const p = y * w * 4 + col;
      sr += tmp[p]; sg += tmp[p + 1]; sb += tmp[p + 2];
    }
    for (let y = 0; y < h; y++) {
      const p = y * w * 4 + col;
      out[p] = sr / d; out[p + 1] = sg / d; out[p + 2] = sb / d; out[p + 3] = tmp[p + 3];
      const ya = Math.min(h - 1, y + r + 1);
      const yr = Math.max(0, y - r);
      const pa = ya * w * 4 + col, pr = yr * w * 4 + col;
      sr += tmp[pa] - tmp[pr];
      sg += tmp[pa + 1] - tmp[pr + 1];
      sb += tmp[pa + 2] - tmp[pr + 2];
    }
  }
  return out;
}

/* 三次盒式模糊 ≈ 高斯模糊；radius 与桌面版（Pillow 的 sigma）对齐 */
function blurCanvas(t, w, h, radius) {
  const r = Math.max(1, Math.round(radius * 1.0));
  const img = t.getImageData(0, 0, w, h);
  let buf = img.data;
  for (let i = 0; i < 3; i++) buf = boxPass(buf, w, h, r);
  img.data.set(buf);
  t.putImageData(img, 0, 0);
}

/* ---------------- 全尺寸导出 ---------------- */
/* 在 canvas c 的矩形区域上打码（坐标为 c 的像素坐标） */
function applyMaskPx(c, x0, y0, x1, y1, radius) {
  const W = c.width, H = c.height;
  const cctx = c.getContext("2d");
  x0 = clamp(Math.round(x0), 0, W - 1); y0 = clamp(Math.round(y0), 0, H - 1);
  x1 = clamp(Math.round(x1), x0 + 1, W); y1 = clamp(Math.round(y1), y0 + 1, H);
  radius = Math.max(1, Math.round(radius));

  const pad = Math.min(Math.max(6, radius * 2 + 2), Math.max(W, H));
  const cx0 = Math.max(0, x0 - pad), cy0 = Math.max(0, y0 - pad);
  const cx1 = Math.min(W, x1 + pad), cy1 = Math.min(H, y1 + pad);
  const cw = Math.max(1, cx1 - cx0), chh = Math.max(1, cy1 - cy0);

  const tmp = document.createElement("canvas");
  tmp.width = cw; tmp.height = chh;
  const t = tmp.getContext("2d");
  t.drawImage(c, cx0, cy0, cw, chh, 0, 0, cw, chh);

  if (state.mode === "mosaic") {
    pixelate(t, cw, chh, Math.max(2, radius));
  } else if (state.mode === "solid") {
    t.fillStyle = state.fill;
    t.fillRect(0, 0, cw, chh);
  } else {
    blurCanvas(t, cw, chh, radius);
  }

  cctx.save();
  cctx.beginPath();
  cctx.rect(x0, y0, x1 - x0, y1 - y0);
  cctx.clip();
  cctx.drawImage(tmp, cx0, cy0);
  cctx.restore();
}
function applyMaskFull(c, item, rect) {
  const W = item.w, H = item.h;
  const radius = Math.max(1, Math.round(state.strength / 1000 * W));
  applyMaskPx(c, rect[0] * W, rect[1] * H, rect[2] * W, rect[3] * H, radius);
}

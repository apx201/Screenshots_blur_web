"use strict";

/* ============================================================
 * 06-trim.js · 透明边裁剪（检测）
 * 分带扫描 alpha 求包围盒、裁边叠层与信息、预热检测。
 * 依赖：02、03、04
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 透明边裁剪 ---------------- */
/* 找出四周多余透明像素的包围盒，按整数像素 1:1 裁切，输出固定为 PNG：
 *   1) 源文件是 8 位、非隔行 PNG 时走字节级裁切：解压 IDAT → 反过滤 → 裁行 → 重新 DEFLATE，
 *      半透明像素的 RGB 值逐字节保留（不经过 Canvas 的预乘 alpha 往返）；
 *   2) 其他情况回退到 Canvas 1:1 像素复制（不缩放、不重采样）后再编码 PNG；
 *   3) 完全没有透明边时直接复用原文件字节，零重编码。 */
const TRIM_TH_MIN = 1, TRIM_TH_MAX = 254, TRIM_PAD_MAX = 2000;

function trimKey() {
  return state.trimThreshold + "|" + state.trimPad;
}

function trimRectFor(item) {
  const t = item.trim;
  if (t && t.key === trimKey() && t.box) return t.box;
  return { x: 0, y: 0, w: item.w, h: item.h };
}

function trimIsFull(item) {
  const r = trimRectFor(item);
  return r.x === 0 && r.y === 0 && r.w === item.w && r.h === item.h;
}

/* 分带扫描 alpha 通道，避免一次性 getImageData 整张大图 */
let LE = (() => {
  const b = new ArrayBuffer(4);
  new Uint32Array(b)[0] = 1;
  return new Uint8Array(b)[0] === 1;
})();
function alphaOf(u32, i) { return LE ? (u32[i] >>> 24) : (u32[i] & 0xff); }

async function detectTrimBox(item) {
  const W = Math.max(1, item.w | 0), H = Math.max(1, item.h | 0);
  const th = clamp(Math.round(state.trimThreshold), TRIM_TH_MIN, 255);
  const pad = clamp(Math.round(state.trimPad), 0, TRIM_PAD_MAX);

  let minX = W, minY = -1, maxX = -1, maxY = -1;
  const bandRows = Math.max(1, Math.min(H, Math.floor(4194304 / W)));
  const band = document.createElement("canvas");
  band.width = W;
  band.height = Math.min(bandRows, H);
  const g = band.getContext("2d", { willReadFrequently: true });

  for (let y0 = 0; y0 < H; y0 += bandRows) {
    const bh = Math.min(bandRows, H - y0);
    if (band.height !== bh) band.height = bh;   // 改高度会重置画布状态
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, bh);
    g.drawImage(item.img, 0, y0, W, bh, 0, 0, W, bh);
    const data = g.getImageData(0, 0, W, bh).data;
    const u32 = new Uint32Array(data.buffer, data.byteOffset, W * bh);
    for (let ry = 0; ry < bh; ry++) {
      const off = ry * W;
      let first = -1, last = -1;
      for (let x = 0; x < W; x++) {
        if (alphaOf(u32, off + x) >= th) { first = x; break; }
      }
      if (first < 0) continue;
      for (let x = W - 1; x > first; x--) {
        if (alphaOf(u32, off + x) >= th) { last = x; break; }
      }
      if (last < 0) last = first;
      const ay = y0 + ry;
      if (minY < 0) minY = ay;
      maxY = ay;
      if (first < minX) minX = first;
      if (last > maxX) maxX = last;
    }
    // 让出主线程，长图不至于卡死界面
    if (y0 + bandRows < H) await new Promise(r => setTimeout(r, 0));
  }

  if (minY < 0) return { x: 0, y: 0, w: W, h: H };   // 整张全透明
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(W, maxX + 1 + pad);
  const y1 = Math.min(H, maxY + 1 + pad);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

function ensureTrimBox(item) {
  const key = trimKey();
  if (item.trim && item.trim.key === key) return Promise.resolve(item.trim.box);
  if (item.trimBusy && item.trimBusy.key === key) return item.trimBusy.p;
  const p = detectTrimBox(item).then(box => {
    item.trim = { key, box };
    return box;
  }).catch(err => {
    console.warn("透明边检测失败", err);
    const full = { x: 0, y: 0, w: item.w, h: item.h };
    item.trim = { key, box: full };
    return full;
  });
  item.trimBusy = { key, p };
  const clear = () => { if (item.trimBusy && item.trimBusy.key === key) item.trimBusy = null; };
  p.then(clear, clear);
  return p;
}

function drawTrimOverlay(item) {
  const r = trimRectFor(item);
  const { ox, oy, dw, dh } = matrix;
  const x = ox + (r.x / item.w) * dw;
  const y = oy + (r.y / item.h) * dh;
  const w = Math.max(1, (r.w / item.w) * dw);
  const h = Math.max(1, (r.h / item.h) * dh);
  const full = r.x === 0 && r.y === 0 && r.w === item.w && r.h === item.h;
  ctx.save();
  if (!full) {
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.fillRect(ox, oy, dw, Math.max(0, y - oy));
    ctx.fillRect(ox, y + h, dw, Math.max(0, oy + dh - (y + h)));
    ctx.fillRect(ox, y, Math.max(0, x - ox), h);
    ctx.fillRect(x + w, y, Math.max(0, ox + dw - (x + w)), h);
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
  ctx.setLineDash([]);
  // 四角小标记
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#101110";
  ctx.lineWidth = 1;
  for (const [hx, hy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    ctx.fillRect(hx - 4, hy - 4, 8, 8);
    ctx.strokeRect(hx - 4, hy - 4, 8, 8);
  }
  ctx.restore();
}

function updateTrimInfo(item) {
  if (!els.trimInfo) return;
  const it = item || current();
  if (!it) { els.trimInfo.textContent = "自动检测透明边"; return; }
  if (!(it.trim && it.trim.key === trimKey())) {
    els.trimInfo.textContent = "检测中…";
    return;
  }
  const b = it.trim.box;
  if (b.x === 0 && b.y === 0 && b.w === it.w && b.h === it.h) {
    els.trimInfo.textContent = `无透明边 · ${it.w}×${it.h}`;
  } else {
    const cut = Math.round((1 - (b.w * b.h) / (it.w * it.h)) * 100);
    els.trimInfo.textContent = `${it.w}×${it.h} → ${b.w}×${b.h} · 裁掉 ${cut}% 面积`;
  }
}

/* 切到裁边模式时把预览里的每张图都算一遍（顺带预热导出） */
async function prewarmTrim() {
  if (state.tab !== "trim") return;
  for (const it of state.items) {
    try { await ensureTrimBox(it); } catch (e) { console.warn(e); }
  }
  if (state.tab !== "trim") return;
  render();
  updateTrimInfo();
  schedulePrepare();
}

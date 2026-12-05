"use strict";

/* ============================================================
 * 07-keying.js · 抠色（色键 / 去底色）
 * 色键参数、四角取色、渐变 / 硬切、扩张与去溢色、棋盘格预览，以及抠色滑块与控件的绑定。
 * 依赖：02、03、04；运行时还会调用 12-export.js 的 schedulePrepare
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 抠色（色键 / 去底色） ---------------- */
/* 把「指定颜色」变成纯透明：硬切（直接全透明）或绿幕式渐变（按颜色距离羽化）。
 * 点预览任意位置即可取色；也可以每张图自动取四角颜色。 */
const KEY = {
  color: "#ffffff",   // 手动指定的键色
  tol: 12,            // 容差 0..100
  soft: 30,           // 羽化 0..100（仅渐变模式）
  grow: 0,            // 扩张距离（px）：把透明区向外扩大
  mode: "soft",       // soft | hard
  despill: true,      // 边缘去溢色
  auto: true          // 每张图自动取四角颜色
};
const KEY_SCALE = 2.2;   // 0..100 → RGB 欧氏距离单位（满量程约 441）
const KEY_GROW_MAX = 20; // 扩张距离上限（px）
let keySliderTol = null, keySliderSoft = null, keySliderGrow = null;
let keyPrevCanvas = null, keyPrevSig = "";
let checkerPat = null;
let keyRAF = 0;

const keyEls = {
  info: document.getElementById("keyInfo"),
  color: document.getElementById("keyColor"),
  text: document.getElementById("keyText"),
  auto: document.getElementById("keyAutoChk"),
  corner: document.getElementById("keyCorner"),
  modeTabs: document.getElementById("keyModeTabs"),
  tolVal: document.getElementById("keyTolVal"),
  tolSlider: document.getElementById("keyTolSlider"),
  tolFill: document.getElementById("keyTolFill"),
  tolThumb: document.getElementById("keyTolThumb"),
  softWrap: document.getElementById("keySoftWrap"),
  softVal: document.getElementById("keySoftVal"),
  softSlider: document.getElementById("keySoftSlider"),
  softFill: document.getElementById("keySoftFill"),
  softThumb: document.getElementById("keySoftThumb"),
  growVal: document.getElementById("keyGrowVal"),
  growSlider: document.getElementById("keyGrowSlider"),
  growFill: document.getElementById("keyGrowFill"),
  growThumb: document.getElementById("keyGrowThumb"),
  despill: document.getElementById("keyDespill")
};

function hexToRgb(hex) {
  const h = parseColor(hex) || "#ffffff";
  return {
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16)
  };
}
function rgbToHex(c) {
  const p = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return "#" + p(c.r) + p(c.g) + p(c.b);
}

/* 取四角颜色：四个角接近就取平均，否则用左上角 */
function sampleCornerColor(item) {
  const s = 3;
  const c = document.createElement("canvas");
  c.width = s; c.height = s;
  const g = c.getContext("2d", { willReadFrequently: true });
  const cols = [];
  for (const [rx, ry] of [[0, 0], [item.w - s, 0], [0, item.h - s], [item.w - s, item.h - s]]) {
    const x = Math.max(0, Math.min(item.w - s, rx));
    const y = Math.max(0, Math.min(item.h - s, ry));
    g.clearRect(0, 0, s, s);
    g.drawImage(item.img, x, y, s, s, 0, 0, s, s);
    const d = g.getImageData(0, 0, s, s).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    cols.push({ r: r / n, g: gg / n, b: b / n });
  }
  let maxD = 0;
  for (let i = 0; i < cols.length; i++) {
    for (let j = i + 1; j < cols.length; j++) {
      const dr = cols[i].r - cols[j].r, dg = cols[i].g - cols[j].g, db = cols[i].b - cols[j].b;
      maxD = Math.max(maxD, dr * dr + dg * dg + db * db);
    }
  }
  if (maxD <= 256) {
    const sum = cols.reduce((a, v) => ({ r: a.r + v.r, g: a.g + v.g, b: a.b + v.b }), { r: 0, g: 0, b: 0 });
    return { r: sum.r / cols.length, g: sum.g / cols.length, b: sum.b / cols.length };
  }
  return cols[0];
}

/* 从原图取一个像素颜色 */
function pickImageColor(item, x, y) {
  const c = document.createElement("canvas");
  c.width = 1; c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(item.img, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  return { r: d[0], g: d[1], b: d[2], a: d[3] };
}

function itemKeyRgb(item) {
  if (KEY.auto) {
    if (!item.keyAutoRgb) item.keyAutoRgb = sampleCornerColor(item);
    return item.keyAutoRgb;
  }
  return hexToRgb(KEY.color);
}

function keyParamsFor(item) {
  const c = itemKeyRgb(item);
  return {
    r: c.r, g: c.g, b: c.b,
    tol: KEY.tol * KEY_SCALE,
    soft: (KEY.mode === "soft" ? KEY.soft : 0) * KEY_SCALE,
    softMode: KEY.mode === "soft",
    despill: KEY.despill,
    grow: Math.max(0, Math.min(KEY_GROW_MAX, Number(KEY.grow) || 0))
  };
}

/* 逐像素抠色：alpha 按颜色距离衰减；可选去溢色 */
function applyKeyToData(data, k) {
  const kr = k.r, kg = k.g, kb = k.b;
  const t = Math.max(0, k.tol);
  const t2 = t * t;
  const f = k.softMode ? Math.max(0, k.soft) : 0;
  const softOn = k.softMode && f > 0.5;
  const total = t + f;
  const total2 = total * total;

  // 键色的主通道（去溢色只对彩色键色有意义）
  const spread = Math.max(kr, kg, kb) - Math.min(kr, kg, kb);
  const despill = k.despill && spread >= 24;
  let dom = 1;
  if (kg >= kr && kg >= kb) dom = 1;
  else if (kr >= kg && kr >= kb) dom = 0;
  else dom = 2;
  const dsLimit2 = (total + 40) * (total + 40);

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;
    const r = data[i], g2 = data[i + 1], b = data[i + 2];
    const dr = r - kr, dg = g2 - kg, db = b - kb;
    const d2 = dr * dr + dg * dg + db * db;
    if (d2 <= t2) { data[i + 3] = 0; continue; }
    if (softOn && d2 < total2) {
      const d = Math.sqrt(d2);
      data[i + 3] = (a * (d - t)) / f | 0;
    }
    if (despill && d2 < dsLimit2) {
      if (dom === 1) { const m = r > b ? r : b; if (g2 > m) data[i + 1] = m; }
      else if (dom === 0) { const m = g2 > b ? g2 : b; if (r > m) data[i] = m; }
      else { const m = r > g2 ? r : g2; if (b > m) data[i + 2] = m; }
    }
  }
}

function keySigFor(item) {
  return [item.url || item.name, item.w, item.h, preview.width, preview.height,
    KEY.color, KEY.tol, KEY.soft, KEY.grow, KEY.mode, KEY.despill ? 1 : 0, KEY.auto ? 1 : 0,
    rgbToHex(itemKeyRgb(item))].join("|");
}

/* 数值显示：最多一位小数，整数不补 .0 */
function fmt1(v) {
  const s = (Math.round(v * 10) / 10).toFixed(1);
  return s.endsWith(".0") ? s.slice(0, -2) : s;
}

/* 对 alpha 平面做最小值滤波（方形邻域，半径 r 像素），先横后纵 */
function minFilterPlane(src, W, H, r) {
  const n = W * H;
  const tmp = new Uint8Array(n);
  const out = new Uint8Array(n);
  const ri = Math.max(0, Math.round(r));
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const x0 = x - ri < 0 ? 0 : x - ri;
      const x1 = x + ri > W - 1 ? W - 1 : x + ri;
      let m = 255;
      for (let k = x0; k <= x1; k++) {
        const a = src[row + k];
        if (a < m) { m = a; if (m === 0) break; }
      }
      tmp[row + x] = m;
    }
  }
  for (let y = 0; y < H; y++) {
    const y0 = y - ri < 0 ? 0 : y - ri;
    const y1 = y + ri > H - 1 ? H - 1 : y + ri;
    for (let x = 0; x < W; x++) {
      let m = 255;
      for (let k = y0; k <= y1; k++) {
        const a = tmp[k * W + x];
        if (a < m) { m = a; if (m === 0) break; }
      }
      out[y * W + x] = m;
    }
  }
  return out;
}

/* 扩张：把「透明」向外扩 r 像素（r 可为小数）。
 * r 的小数部分在「整数半径」和「整数半径+1」两份结果之间线性插值，做到无级变化。 */
function growTransparent(data, W, H, r) {
  r = Math.max(0, Math.min(64, Number(r) || 0));
  if (r <= 0.001) return;
  const n = W * H;
  const src = new Uint8Array(n);
  for (let i = 0, p = 3; i < n; i++, p += 4) src[i] = data[p];

  const lo = Math.floor(r);
  const f = r - lo;
  const planeA = minFilterPlane(src, W, H, lo);
  let plane = planeA;
  if (f > 0.02) {
    const planeB = minFilterPlane(src, W, H, lo + 1);
    for (let i = 0; i < n; i++) {
      planeA[i] = (planeA[i] * (1 - f) + planeB[i] * f) | 0;
    }
    plane = planeA;
  }
  for (let i = 0, p = 3; i < n; i++, p += 4) data[p] = plane[i];
}

/* 显示尺寸的抠色预览（带透明棋盘格） */
function buildKeyPreview(item) {
  const s = keySigFor(item);
  if (keyPrevCanvas && keyPrevSig === s) return keyPrevCanvas;
  const c = document.createElement("canvas");
  c.width = Math.max(1, preview.width);
  c.height = Math.max(1, preview.height);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(preview, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const k = keyParamsFor(item);
  applyKeyToData(img.data, k);
  if (k.grow > 0) {
    // 预览是缩放图，扩张半径按缩放比换算，保证看着和导出接近
    const pg = k.grow * (c.width / Math.max(1, item.w));
    if (pg > 0.02) growTransparent(img.data, c.width, c.height, pg);
  }
  g.putImageData(img, 0, 0);
  keyPrevCanvas = c;
  keyPrevSig = s;
  return c;
}

/* 全分辨率抠色导出画布（分带处理，控制内存峰值） */
function renderKeyCanvas(item) {
  const W = item.w, H = item.h;
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  const og = out.getContext("2d");
  const k = keyParamsFor(item);
  const grow = k.grow;
  const bandRows = Math.max(1, Math.min(H, Math.floor(4194304 / Math.max(1, W))));

  if (grow <= 0) {
    og.drawImage(item.img, 0, 0);
    for (let y0 = 0; y0 < H; y0 += bandRows) {
      const bh = Math.min(bandRows, H - y0);
      const img = og.getImageData(0, y0, W, bh);
      applyKeyToData(img.data, k);
      og.putImageData(img, 0, y0);
    }
    return out;
  }

  // 有扩张：每带上下各多取 gp 行做邻域，只写回中间行，避免接缝
  const gp = Math.ceil(grow);
  const band = document.createElement("canvas");
  const bg = band.getContext("2d", { willReadFrequently: true });
  for (let y0 = 0; y0 < H; y0 += bandRows) {
    const bh = Math.min(bandRows, H - y0);
    const py0 = Math.max(0, y0 - gp);
    const py1 = Math.min(H, y0 + bh + gp);
    const ph = py1 - py0;
    band.width = W;
    band.height = ph;
    bg.drawImage(item.img, 0, py0, W, ph, 0, 0, W, ph);
    const img = bg.getImageData(0, 0, W, ph);
    applyKeyToData(img.data, k);
    growTransparent(img.data, W, ph, grow);
    const skip = (y0 - py0) * W * 4;
    const mid = new ImageData(
      new Uint8ClampedArray(img.data.buffer, img.data.byteOffset + skip, bh * W * 4), W, bh);
    og.putImageData(mid, 0, y0);
  }
  return out;
}

function checkerPattern() {
  if (checkerPat) return checkerPat;
  const c = document.createElement("canvas");
  c.width = 16; c.height = 16;
  const g = c.getContext("2d");
  g.fillStyle = "#22241f";
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = "#181a17";
  g.fillRect(0, 0, 8, 8);
  g.fillRect(8, 8, 8, 8);
  checkerPat = ctx.createPattern(c, "repeat");
  return checkerPat;
}

function scheduleKeyRender() {
  if (keyRAF) return;
  keyRAF = requestAnimationFrame(() => {
    keyRAF = 0;
    if (state.tab === "key") render();
  });
}

function afterKeyChange() {
  invalidateExports();
  scheduleKeyRender();
  schedulePrepare();
}

function setKeyColor(hex, opts) {
  opts = opts || {};
  KEY.color = hex;
  if (!opts.keepAuto) {
    KEY.auto = false;
    if (keyEls.auto) keyEls.auto.checked = false;
  }
  if (keyEls.color && keyEls.color.value !== hex) keyEls.color.value = hex;
  if (keyEls.text && document.activeElement !== keyEls.text && keyEls.text.value !== hex) {
    keyEls.text.value = hex;
  }
  updateKeyInfo();
  afterKeyChange();
}

function updateKeyInfo(item) {
  if (!keyEls.info) return;
  const it = item || current();
  if (!it) { keyEls.info.textContent = "点预览取色"; return; }
  keyEls.info.textContent = `${rgbToHex(itemKeyRgb(it))} · ${KEY.auto ? "每张自动取角" : "固定"}`;
}

function syncKeyUI(item) {
  const it = item || current();
  const hex = it ? rgbToHex(itemKeyRgb(it)) : KEY.color;
  if (keyEls.color && keyEls.color.value !== hex) keyEls.color.value = hex;
  if (keyEls.text && document.activeElement !== keyEls.text && keyEls.text.value !== hex) {
    keyEls.text.value = hex;
  }
  if (keyEls.auto) keyEls.auto.checked = !!KEY.auto;
  if (keyEls.despill) keyEls.despill.checked = !!KEY.despill;
  if (keyEls.tolVal) keyEls.tolVal.textContent = fmt1(KEY.tol);
  if (keyEls.softVal) keyEls.softVal.textContent = fmt1(KEY.soft);
  if (keyEls.growVal) keyEls.growVal.textContent = fmt1(KEY.grow) + " px";
  if (keyEls.softWrap) keyEls.softWrap.style.display = KEY.mode === "soft" ? "" : "none";
  if (keyEls.modeTabs) {
    [...keyEls.modeTabs.children].forEach(b =>
      b.classList.toggle("on", b.dataset.keymode === KEY.mode));
  }
  updateKeyInfo(it);
  if (keySliderTol) keySliderTol.paint();
  if (keySliderSoft) keySliderSoft.paint();
  if (keySliderGrow) keySliderGrow.paint();
}

/* 通用滑块：0..1 归一化，get/set 由调用方决定 */
function bindSlider(rootEl, fillEl, thumbEl, get, set) {
  if (!rootEl) return null;
  const paint = () => {
    const v = clamp(get(), 0, 1);
    if (fillEl) fillEl.style.width = (v * 100) + "%";
    if (thumbEl) thumbEl.style.left = (11 + Math.max(0, v * (rootEl.clientWidth - 22))) + "px";
  };
  const fromEvent = e => {
    const r = rootEl.getBoundingClientRect();
    set(clamp((e.clientX - r.left - 11) / Math.max(1, r.width - 22), 0, 1));
    paint();
  };
  rootEl.addEventListener("pointerdown", e => {
    try { rootEl.setPointerCapture(e.pointerId); } catch (err) {}
    rootEl._drag = true;
    fromEvent(e);
  });
  rootEl.addEventListener("pointermove", e => { if (rootEl._drag) fromEvent(e); });
  const up = () => { if (!rootEl._drag) return; rootEl._drag = false; schedulePrepare(); };
  rootEl.addEventListener("pointerup", up);
  rootEl.addEventListener("pointercancel", up);
  paint();
  return { paint };
}

keySliderTol = bindSlider(keyEls.tolSlider, keyEls.tolFill, keyEls.tolThumb,
  () => KEY.tol / 100,
  v => {
    KEY.tol = Math.round(clamp(v, 0, 1) * 1000) / 10;
    if (keyEls.tolVal) keyEls.tolVal.textContent = fmt1(KEY.tol);
    afterKeyChange();
  });
keySliderSoft = bindSlider(keyEls.softSlider, keyEls.softFill, keyEls.softThumb,
  () => KEY.soft / 100,
  v => {
    KEY.soft = Math.round(clamp(v, 0, 1) * 1000) / 10;
    if (keyEls.softVal) keyEls.softVal.textContent = fmt1(KEY.soft);
    afterKeyChange();
  });
keySliderGrow = bindSlider(keyEls.growSlider, keyEls.growFill, keyEls.growThumb,
  () => KEY.grow / KEY_GROW_MAX,
  v => {
    KEY.grow = Math.round(clamp(v, 0, 1) * KEY_GROW_MAX * 10) / 10;
    if (keyEls.growVal) keyEls.growVal.textContent = fmt1(KEY.grow) + " px";
    afterKeyChange();
  });

if (keyEls.color) {
  keyEls.color.addEventListener("input", () => setKeyColor(keyEls.color.value));
}
if (keyEls.text) {
  keyEls.text.addEventListener("input", () => {
    const hex = parseColor(keyEls.text.value);
    if (hex) setKeyColor(hex);
  });
  keyEls.text.addEventListener("change", () => {
    const hex = parseColor(keyEls.text.value);
    if (hex) setKeyColor(hex);
    else if (current()) keyEls.text.value = rgbToHex(itemKeyRgb(current()));
  });
}
if (keyEls.modeTabs) {
  keyEls.modeTabs.addEventListener("click", e => {
    const b = e.target.closest(".tab");
    if (!b) return;
    KEY.mode = b.dataset.keymode;
    syncKeyUI();
    afterKeyChange();
  });
}
if (keyEls.despill) {
  keyEls.despill.addEventListener("change", () => {
    KEY.despill = keyEls.despill.checked;
    afterKeyChange();
  });
}
if (keyEls.auto) {
  keyEls.auto.addEventListener("change", () => {
    const it = current();
    const shown = it ? rgbToHex(itemKeyRgb(it)) : KEY.color;
    KEY.auto = keyEls.auto.checked;
    if (!KEY.auto) KEY.color = shown;      // 关掉自动后固定成当前这张的颜色
    state.items.forEach(x => { x.keyAutoRgb = null; });
    syncKeyUI();
    afterKeyChange();
  });
}
if (keyEls.corner) {
  keyEls.corner.addEventListener("click", () => {
    const it = current();
    if (!it) { toast("先选择图片"); return; }
    const hex = rgbToHex(sampleCornerColor(it));
    setKeyColor(hex);
    toast(`已取四角颜色 ${hex}`);
  });
}

"use strict";

/* ============================================================
 * 08-preview.js · 预览与模式切换
 * MODE_SUFFIX、setTab、render、打码区域叠层与矩形绘制。
 * 依赖：02、03、05、06、07
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

const MODE_SUFFIX = { blur: "_已打码", crop: "_裁剪", trim: "_裁边", key: "_抠色" };

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".modetab").forEach(b =>
    b.classList.toggle("on", b.dataset.tab === tab));
  document.querySelectorAll(".only-blur, .only-crop, .only-trim, .only-key").forEach(el =>
    el.style.display = el.classList.contains("only-" + tab) ? "" : "none");
  if (!suffixCustom) els.suffix.value = MODE_SUFFIX[tab] || "_已打码";
  // 裁边 / 抠色都固定输出 PNG，这里临时锁住「无损 PNG」勾选
  const forcePng = tab === "trim" || tab === "key";
  if (forcePng) {
    if (!els.lossless.disabled) state.losslessUser = els.lossless.checked;
    els.lossless.checked = true;
    els.lossless.disabled = true;
    state.lossless = true;
    if (els.losslessNote) {
      els.losslessNote.textContent = tab === "key" ? "抠色固定输出 PNG" : "透明裁边固定输出 PNG";
    }
  } else if (els.lossless.disabled) {
    els.lossless.disabled = false;
    els.lossless.checked = state.losslessUser !== false;
    state.lossless = els.lossless.checked;
    if (els.losslessNote) els.losslessNote.textContent = "不压缩、画质无损（文件会更大）";
  }
  updateNamePreview();
  updateCropInfo();
  updateTrimInfo();
  if (tab === "key") {
    keyPrevSig = "";              // 换模式后重算预览
    syncKeyUI();
  }
  invalidateExports();
  render();
  schedulePrepare();
  if (tab === "trim") prewarmTrim();
}

function render() {
  const item = current();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, view.width, view.height);
  if (!item) {
    els.empty.style.display = "flex";
    els.badge.style.display = "none";
    renderZoom();
    return;
  }
  els.empty.style.display = "none";

  const W = view.width / dpr, H = view.height / dpr;
  const s = Math.min((W - 10) / item.w, (H - 10) / item.h);
  const dw = item.w * s, dh = item.h * s;
  matrix = { s, ox: (W - dw) / 2, oy: (H - dh) / 2, dw, dh };

  const pw = Math.max(1, Math.round(dw)), ph = Math.max(1, Math.round(dh));
  if (preview._item !== item || preview.width !== pw || preview.height !== ph) {
    buildPreview(item, dw, dh);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(preview, matrix.ox, matrix.oy, dw, dh);

  if (state.tab === "crop") {
    drawCropOverlay();
    els.badge.style.display = "block";
    const out = cropOutSize(item);
    els.badge.textContent = `${item.w}×${item.h} → ${out.w}×${out.h}`;
    updateCropInfo();
    return;
  }

  if (state.tab === "trim") {
    drawTrimOverlay(item);
    els.badge.style.display = "block";
    const b = trimRectFor(item);
    const known = !!(item.trim && item.trim.key === trimKey());
    els.badge.textContent = known
      ? `${item.w}×${item.h} → ${b.w}×${b.h}`
      : `${item.w}×${item.h} · 检测中…`;
    updateTrimInfo(item);
    if (!known) {
      ensureTrimBox(item).then(() => {
        if (current() === item && state.tab === "trim") render();
      });
    }
    return;
  }

  if (state.tab === "key") {
    const kc = buildKeyPreview(item);
    ctx.save();
    ctx.beginPath();
    ctx.rect(matrix.ox, matrix.oy, dw, dh);
    ctx.clip();
    ctx.fillStyle = checkerPattern();
    ctx.fillRect(matrix.ox, matrix.oy, dw, dh);
    ctx.restore();
    const wasSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(kc, matrix.ox, matrix.oy, dw, dh);
    ctx.imageSmoothingEnabled = wasSmooth;
    els.badge.style.display = "block";
    const hex = rgbToHex(itemKeyRgb(item));
    els.badge.textContent = `${item.w}×${item.h} · 抠色 ${hex}`;
    if (keyEls.color && keyEls.color.value !== hex) keyEls.color.value = hex;
    if (keyEls.text && document.activeElement !== keyEls.text && keyEls.text.value !== hex) {
      keyEls.text.value = hex;
    }
    updateKeyInfo(item);
    return;
  }

  for (const r of state.rects) drawMaskPreview(r);
  drawRects();

  els.badge.style.display = "block";
  els.badge.textContent = `${item.w}×${item.h}  ·  ${modeName(state.mode)}`;
  renderZoom();
}

function modeName(m) {
  return { gaussian: "高斯模糊", mosaic: "马赛克", solid: "纯色" }[m] || m;
}

/* 把矩形映射到画布坐标 */
function rectToView(r) {
  const { ox, oy, dw, dh } = matrix;
  return [ox + r[0] * dw, oy + r[1] * dh, ox + r[2] * dw, oy + r[3] * dh];
}

/* 预览时的打码：在显示分辨率上做 */
function drawMaskPreview(rect) {
  const item = current();
  if (!item) return;
  const [x0, y0, x1, y1] = rectToView(rect);
  const radius = Math.max(1, state.strength / 1000 * item.w * matrix.s);
  const pad = radius * 2 + 2;

  const cx0 = clamp(Math.floor(x0 - pad), 0, matrix.dw);
  const cy0 = clamp(Math.floor(y0 - pad), 0, matrix.dh);
  const cx1 = clamp(Math.ceil(x1 + pad), 0, matrix.dw);
  const cy1 = clamp(Math.ceil(y1 + pad), 0, matrix.dh);
  const cw = Math.max(1, cx1 - cx0), chh = Math.max(1, cy1 - cy0);

  const tmp = document.createElement("canvas");
  tmp.width = cw; tmp.height = chh;
  const t = tmp.getContext("2d");
  t.drawImage(preview, cx0, cy0, cw, chh, 0, 0, cw, chh);

  if (state.mode === "mosaic") {
    pixelate(t, cw, chh, Math.max(2, Math.round(radius)));
  } else if (state.mode === "solid") {
    t.fillStyle = state.fill;
    t.fillRect(0, 0, cw, chh);
  } else {
    blurCanvas(t, cw, chh, radius);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  ctx.clip();
  ctx.drawImage(tmp, matrix.ox + cx0, matrix.oy + cy0);
  ctx.restore();
}

function drawRects() {
  state.rects.forEach((r, i) => {
    const [x0, y0, x1, y1] = rectToView(r);
    const active = i === state.sel;
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = active ? "#ffffff" : "rgba(255,255,255,.55)";
    if (!active) ctx.setLineDash([5, 4]);
    ctx.strokeRect(x0 + 1, y0 + 1, Math.max(1, x1 - x0 - 2), Math.max(1, y1 - y0 - 2));
    ctx.setLineDash([]);
    if (active) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = ORE.border;
      for (const [hx, hy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
        ctx.fillRect(hx - 6, hy - 6, 12, 12);
        ctx.strokeRect(hx - 6, hy - 6, 12, 12);
      }
    }
    ctx.restore();
  });
}

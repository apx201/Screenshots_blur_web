"use strict";

/* ============================================================
 * 15-ui.js · 控件绑定
 * 缩略图、区域按钮、强度滑块、颜色、裁剪 / 裁边参数、命名、下载按钮。
 * 依赖：02、03、05、06、07、12、14
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- UI 绑定 ---------------- */
els.pick.addEventListener("click", () => els.file.click());
els.file.addEventListener("change", async e => {
  await addFiles(e.target.files);
  e.target.value = "";
  schedulePrepare();
});

function refreshThumbs() {
  els.thumbs.innerHTML = "";
  state.items.forEach((item, i) => {
    const b = document.createElement("button");
    b.className = "thumb-item" + (i === state.index ? " on" : "");
    b.innerHTML = `<img src="${item.url}" alt="">`;
    b.addEventListener("click", () => {
      state.index = i;
      refreshThumbs();
      resize();
      updateRectInfo();
      updateNamePreview();
      schedulePrepare();
    });
    const x = document.createElement("span");
    x.className = "x";
    x.textContent = "×";
    x.addEventListener("click", ev => {
      ev.stopPropagation();
      removeItem(i);
    });
    b.appendChild(x);
    els.thumbs.appendChild(b);
  });
  const add = document.createElement("button");
  add.className = "thumb-add";
  add.textContent = "+";
  add.addEventListener("click", () => els.file.click());
  els.thumbs.appendChild(add);
  els.count.textContent = `共 ${state.items.length} 张`;
  els.saveAll.disabled = state.items.length === 0;
  els.saveOne.disabled = state.items.length === 0;
  refreshRectList();
}

function removeItem(i) {
  const it = state.items[i];
  if (it) URL.revokeObjectURL(it.url);
  state.items.splice(i, 1);
  if (state.index >= state.items.length) state.index = state.items.length - 1;
  invalidateExports();
  refreshThumbs();
  resize();
  updateRectInfo();
  updateNamePreview();
  log(`移除 ${it ? it.name : "图片"}`);
}

/* 区域数量变化时，只更新「删除选中」按钮的可用状态 */
function updateRectInfo() {
  els.delRect.disabled = state.rects.length <= 1;
}

/* 区域列表：多区域时用「编号 + 尺寸」快速切换 */
function refreshRectList() {
  const n = state.rects.length;
  if (els.rectCount) els.rectCount.textContent = `${n} 个区域`;
  if (!els.rectList) return;
  els.rectList.hidden = n <= 1;
  els.rectList.innerHTML = "";
  if (n <= 1) return;
  const item = current();
  state.rects.forEach((r, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rect-item" + (i === state.sel ? " on" : "");
    b.title = `选择区域 ${i + 1}`;
    const idx = document.createElement("span");
    idx.className = "idx";
    idx.textContent = String(i + 1).padStart(2, "0");
    b.appendChild(idx);
    if (item) {
      const w = Math.max(1, Math.round((r[2] - r[0]) * item.w));
      const h = Math.max(1, Math.round((r[3] - r[1]) * item.h));
      const dim = document.createElement("span");
      dim.className = "dim";
      dim.textContent = `${w}×${h}`;
      b.appendChild(dim);
    }
    b.addEventListener("click", () => selectRect(i));
    els.rectList.appendChild(b);
  });
}

function selectRect(i) {
  if (i < 0 || i >= state.rects.length) return;
  state.sel = i;
  updateRectInfo();
  refreshRectList();
  render();
  schedulePrepare();
}

els.resetRect.addEventListener("click", () => {
  state.rects = [DEFAULT_RECT.slice()];
  state.sel = 0;
  updateRectInfo();
  refreshRectList();
  render();
  schedulePrepare();
});

els.delRect.addEventListener("click", () => {
  if (state.rects.length <= 1) return;
  state.rects.splice(state.sel, 1);
  state.sel = Math.max(0, state.rects.length - 1);
  updateRectInfo();
  refreshRectList();
  render();
  schedulePrepare();
});

els.addRect.addEventListener("click", () => {
  const base = state.rects[state.rects.length - 1] || DEFAULT_RECT;
  const w = Math.max(0.06, base[2] - base[0]);
  const h = Math.max(0.02, base[3] - base[1]);
  const cx = (base[0] + base[2]) / 2;
  const cy = clamp((base[1] + base[3]) / 2 - 0.15, 0, 1 - h);
  state.rects.push([cx - w / 2, cy, cx + w / 2, cy + h]);
  state.sel = state.rects.length - 1;
  updateRectInfo();
  refreshRectList();
  render();
  schedulePrepare();
});

els.tabs.addEventListener("click", e => {
  const b = e.target.closest(".tab");
  if (!b) return;
  state.mode = b.dataset.mode;
  [...els.tabs.children].forEach(t => t.classList.toggle("on", t === b));
  syncColorRow();
  render();
  els.badge.textContent = `${current() ? current().w + "×" + current().h : ""}  ·  ${modeName(state.mode)}`;
  schedulePrepare();
});

/* 滑块 */
const S_MIN = 1, S_MAX = 40;
function sliderValue() { return state.strength; }
function setSlider(v) {
  state.strength = clamp(v, S_MIN, S_MAX);
  els.strengthVal.textContent = state.strength.toFixed(1);
  const t = (state.strength - S_MIN) / (S_MAX - S_MIN);
  els.fill.style.width = (t * 100) + "%";
  const w = els.slider.clientWidth - 22;
  els.thumb.style.left = (11 + t * w) + "px";
}
function sliderFromEvent(e) {
  const r = els.slider.getBoundingClientRect();
  const t = clamp((e.clientX - r.left - 11) / Math.max(1, r.width - 22), 0, 1);
  setSlider(S_MIN + t * (S_MAX - S_MIN));
  render();
}
els.slider.addEventListener("pointerdown", e => {
  try { els.slider.setPointerCapture(e.pointerId); } catch (err) {}
  els.slider._drag = true;
  sliderFromEvent(e);
});
els.slider.addEventListener("pointermove", e => {
  if (els.slider._drag) sliderFromEvent(e);
});
els.slider.addEventListener("pointerup", () => {
  els.slider._drag = false;
  schedulePrepare();
});

els.lossless.addEventListener("change", () => {
  state.lossless = els.lossless.checked;
  invalidateExports();
  updateNamePreview();
  schedulePrepare();
});

els.fillColor.addEventListener("input", () => {
  setFill(els.fillColor.value, true);
});
els.fillText.addEventListener("input", () => {
  const hex = parseColor(els.fillText.value);
  if (hex) setFill(hex, false);
});
els.fillText.addEventListener("change", () => {
  const hex = parseColor(els.fillText.value);
  if (hex) setFill(hex, true);
  else els.fillText.value = state.fill;
});

let suffixCustom = false;
els.suffix.addEventListener("input", () => { suffixCustom = true; });

document.querySelectorAll(".modetab").forEach(b => {
  b.addEventListener("click", () => setTab(b.dataset.tab));
});

els.ratioTabs.addEventListener("click", e => {
  const b = e.target.closest(".rtab");
  if (!b) return;
  [...els.ratioTabs.children].forEach(t => t.classList.toggle("on", t === b));
  const v = b.dataset.ratio;
  if (v === "custom") {
    state.cropMode = "custom";
    els.customSize.style.display = "flex";
  } else {
    state.cropMode = "ratio";
    state.cropRatio = v;
    els.customSize.style.display = "none";
  }
  updateCropInfo();
  invalidateExports();
  render();
  schedulePrepare();
});

function readCropSize() {
  const w = parseInt(els.cropW.value, 10);
  const h = parseInt(els.cropH.value, 10);
  state.cropW = Math.max(1, Math.min(20000, isNaN(w) ? 1920 : w));
  state.cropH = Math.max(1, Math.min(20000, isNaN(h) ? 1080 : h));
}
[els.cropW, els.cropH].forEach(el => {
  el.addEventListener("input", () => {
    readCropSize(); updateCropInfo(); render();
  });
  el.addEventListener("change", () => {
    readCropSize(); invalidateExports(); updateCropInfo(); render(); schedulePrepare();
  });
});

/* 透明边裁剪：阈值 / 留白 / 一键 */
function readTrimParams() {
  const th = parseInt(els.trimThreshold.value, 10);
  const pad = parseInt(els.trimPad.value, 10);
  state.trimThreshold = clamp(isNaN(th) ? 1 : th, TRIM_TH_MIN, TRIM_TH_MAX);
  state.trimPad = clamp(isNaN(pad) ? 0 : pad, 0, TRIM_PAD_MAX);
}

function resetTrimCache() {
  state.items.forEach(it => { it.trim = null; it.trimBusy = null; });
  invalidateExports();
}

[els.trimThreshold, els.trimPad].forEach(el => {
  el.addEventListener("input", () => { readTrimParams(); updateTrimInfo(); render(); });
  el.addEventListener("change", () => {
    readTrimParams();
    els.trimThreshold.value = state.trimThreshold;
    els.trimPad.value = state.trimPad;
    resetTrimCache();
    render();
    updateTrimInfo();
    schedulePrepare();
    prewarmTrim();
  });
});

els.trimRun.addEventListener("click", async () => {
  if (!state.items.length) { toast("先选择图片"); return; }
  setBusy(true, 0);
  let cutCount = 0, cutPx = 0, plainCount = 0;
  try {
    for (let i = 0; i < state.items.length; i++) {
      const it = state.items[i];
      const box = await ensureTrimBox(it);
      const cut = it.w * it.h - box.w * box.h;
      if (cut > 0) { cutCount++; cutPx += cut; } else plainCount++;
      setBusy(true, (i + 1) / state.items.length);
    }
  } catch (e) {
    console.warn(e);
  } finally {
    setBusy(false);
  }
  render();
  updateTrimInfo();
  invalidateExports();
  log(`透明边：${cutCount} 张可裁切（省 ${cutPx} 像素）` +
      (plainCount ? `，${plainCount} 张无透明边` : ""));
  toast(`裁边完成：${cutCount} 张` + (plainCount ? ` · ${plainCount} 张无透明边` : ""));
  await saveAll();
});

els.trimAll.addEventListener("click", async () => {
  const item = current();
  if (!item) { toast("先选择图片"); return; }
  setBusy(true);
  try { await ensureTrimBox(item); } finally { setBusy(false); }
  invalidateExports();
  render();
  updateTrimInfo();
  await saveOne();
});

els.trimReset.addEventListener("click", () => {
  state.trimThreshold = 1;
  state.trimPad = 0;
  els.trimThreshold.value = 1;
  els.trimPad.value = 0;
  resetTrimCache();
  render();
  updateTrimInfo();
  schedulePrepare();
  toast("已恢复默认：阈值 1，留白 0");
});

[els.prefix, els.suffix, els.numbering, els.startNum, els.padZero].forEach(el => {
  el.addEventListener("input", updateNamePreview);
  el.addEventListener("change", () => { invalidateExports(); updateNamePreview(); schedulePrepare(); });
});
updateNamePreview();
syncColorRow();

els.saveOne.addEventListener("click", saveOne);
els.saveAll.addEventListener("click", saveAll);

window.addEventListener("resize", () => {
  dpr = Math.min(2.5, window.devicePixelRatio || 1);
  resize();
  if (keySliderTol) keySliderTol.paint();
  if (keySliderSoft) keySliderSoft.paint();
  if (keySliderGrow) keySliderGrow.paint();
});
window.addEventListener("orientationchange", () => setTimeout(resize, 260));

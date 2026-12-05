"use strict";

/* ============================================================
 * 03-utils.js · 通用工具
 * 颜色解析、数值夹取、toast、日志、加载遮罩。
 * 依赖：02-state.js
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 颜色 ---------------- */
function parseColor(v) {
  const t = String(v || "").trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) { const h = m[1]; return "#" + h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return "#" + m[1];
  m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,[^)]*)?\)$/.exec(t);
  if (m) {
    return "#" + m.slice(1, 4).map(n => {
      const v = Math.max(0, Math.min(255, parseInt(n, 10)));
      return v.toString(16).padStart(2, "0");
    }).join("");
  }
  m = /^(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})$/.exec(t);
  if (m) {
    return "#" + m.slice(1, 4).map(n => {
      const v = Math.max(0, Math.min(255, parseInt(n, 10)));
      return v.toString(16).padStart(2, "0");
    }).join("");
  }
  return null;
}

function setFill(hex, syncText) {
  state.fill = hex;
  els.fillColor.value = hex;
  if (syncText) els.fillText.value = hex;
  invalidateExports();
  render();
  schedulePrepare();
}

function syncColorRow() {
  const solid = state.mode === "solid";
  els.colorRow.style.display = solid ? "flex" : "none";
  els.strengthRow.style.display = solid ? "none" : "flex";
  els.slider.style.display = solid ? "none" : "block";
}

/* ---------------- 小工具 ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toast(msg, ms = 2200) {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.remove("show"), ms);
}

function current() {
  return state.index >= 0 ? state.items[state.index] : null;
}

function sig() {
  return JSON.stringify({
    t: state.tab, r: state.rects, s: state.strength, m: state.mode, f: state.fill,
    l: state.lossless, cm: state.cropMode, cr: state.cropRatio,
    kc: KEY.color, kt: KEY.tol, ks: KEY.soft, km: KEY.mode,
    kg: KEY.grow, kd: KEY.despill, ka: KEY.auto,
    cw: state.cropW, ch: state.cropH, cs: state.cropScale,
    cx: state.cropOffset.x, cy: state.cropOffset.y,
    tt: state.trimThreshold, tp: state.trimPad,
    sfx: els.suffix.value
  });
}

const logLines = [];
function log(msg) {
  const t = new Date();
  const hh = String(t.getHours()).padStart(2, "0");
  const mm = String(t.getMinutes()).padStart(2, "0");
  logLines.push(`[${hh}:${mm}] ${msg}`);
  if (logLines.length > 60) logLines.shift();
  if (els.loglist) {
    els.loglist.textContent = logLines.join("\n");
    els.loglist.scrollTop = els.loglist.scrollHeight;
    if (els.logCount) els.logCount.textContent = `最近 ${logLines.length} 条`;
  }
}

function setBusy(on, ratio = 0) {
  els.busy.classList.toggle("show", !!on);
  els.busyBar.style.width = Math.round(clamp(ratio, 0, 1) * 100) + "%";
}

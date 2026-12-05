"use strict";

/* ============================================================
 * 16-init.js · 启动与 PC 交互
 * 初始化首屏，快捷键、拖拽文件与粘贴截图。
 * 依赖：以上全部
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 初始化 ---------------- */
setSlider(state.strength);
setTab("blur");
updateRectInfo();
refreshThumbs();
resize();
setTimeout(() => els.stage.getBoundingClientRect(), 0);

/* ---------------- PC 快捷键 ---------------- */
window.addEventListener("keydown", e => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "o") {
    e.preventDefault();
    els.file.click();
  } else if (mod && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveOne();
  } else if (e.key === "Delete" && state.tab === "blur" && state.rects.length > 1) {
    state.rects.splice(state.sel, 1);
    state.sel = Math.max(0, state.rects.length - 1);
    updateRectInfo();
    render();
    schedulePrepare();
  }
});

/* ---------------- PC：拖拽文件 / Ctrl+V 粘贴 ---------------- */
window.addEventListener("dragover", e => {
  if (!e.dataTransfer) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  document.body.classList.add("dragging");
});
window.addEventListener("dragleave", e => {
  if (e.relatedTarget === null) document.body.classList.remove("dragging");
});
window.addEventListener("drop", async e => {
  if (!e.dataTransfer) return;
  e.preventDefault();
  document.body.classList.remove("dragging");
  if (e.dataTransfer.files && e.dataTransfer.files.length) {
    await addFiles(e.dataTransfer.files);
    schedulePrepare();
  }
});
window.addEventListener("paste", async e => {
  if (!e.clipboardData) return;
  const items = [...e.clipboardData.items].filter(it => it.type && it.type.startsWith("image/"));
  if (!items.length) return;
  const files = items.map(it => it.getAsFile()).filter(Boolean);
  if (files.length) {
    e.preventDefault();
    await addFiles(files);
    schedulePrepare();
  }
});

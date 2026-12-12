"use strict";

/* ============================================================
 * 04-images.js · 图片载入
 * 读取文件、批量添加、画布尺寸与预览底图。
 * 依赖：02-state.js、03-utils.js
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 图片载入 ---------------- */
async function loadImageFile(file) {
  const url = URL.createObjectURL(file);
  // 用浏览器色彩管理把图片统一转成 sRGB（和屏幕上看到的一致）；
  // 若关闭色彩转换，Display P3 截图导出后会因为没有色彩配置而显得偏淡。
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, {
        imageOrientation: "from-image",
        colorSpaceConversion: "default"
      });
      return { img: bmp, url, w: bmp.width, h: bmp.height };
    } catch (e) {
      console.warn("createImageBitmap 失败，回退 <img>", e);
    }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ img, url, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("无法读取：" + file.name)); };
    img.src = url;
  });
}

async function addFiles(fileList) {
  const stamp = Date.now();
  const files = Array.from(fileList)
    .filter(f => f.type.startsWith("image/") || /\.(jpe?g|png|webp|bmp|gif)$/i.test(f.name || ""))
    .map((f, i) => f.name ? f :
      new File([f], `截图_${stamp}_${i + 1}.png`, { type: f.type || "image/png" }));
  if (!files.length) { toast("没有可用的图片"); return; }
  setBusy(true, 0);
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    try {
      const { img, url, w, h } = await loadImageFile(f);
      state.items.push({
        file: f, name: f.name, url,
        img, w, h,
        exportBlob: null, sig: "", trim: null
      });
    } catch (e) {
      console.warn(e);
    }
    setBusy(true, (i + 1) / files.length);
  }
  setBusy(false);
  if (state.index < 0 && state.items.length) state.index = 0;
  invalidateExports();
  refreshThumbs();
  resize();
  updateNamePreview();
  log(`添加 ${files.length} 张图片`);
  toast(`已添加 ${files.length} 张`);
}

/* ---------------- 画布尺寸 ---------------- */
function resize() {
  const r = els.stage.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width));
  const h = Math.max(1, Math.round(r.height));
  view.width = Math.round(w * dpr);
  view.height = Math.round(h * dpr);
  view.style.width = w + "px";
  view.style.height = h + "px";
  render();
}

function buildPreview(item, dw, dh) {
  preview = document.createElement("canvas");
  preview.width = Math.max(1, Math.round(dw));
  preview.height = Math.max(1, Math.round(dh));
  preview._item = item;   // 记录底图来自哪张图：同尺寸的两张图切换时也要重建
  const p = preview.getContext("2d");
  p.imageSmoothingQuality = "high";
  p.drawImage(item.img, 0, 0, preview.width, preview.height);
}

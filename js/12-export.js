"use strict";

/* ============================================================
 * 12-export.js · 命名与导出
 * 输出文件名、结果预生成、下载、单张 / 全部导出。
 * 依赖：02、03、05、07、09、11
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* 输出文件名：前缀（留空=原文件名）+ 编号 / 后缀 */
function buildName(item, idx, extOverride) {
  const ext = extOverride ||
    ((state.tab === "trim" || state.tab === "key") ? "png"
      : (state.lossless ? "png" : exportExt(item.name)));
  const stem = (item.name || "image").replace(/\.[^.]+$/, "");
  const base = (els.prefix.value || "").trim() || stem;
  if (els.numbering.checked) {
    const start = Math.max(0, parseInt(els.startNum.value, 10) || 0);
    const total = Math.max(1, state.items.length);
    const width = els.padZero.checked
      ? Math.max(2, String(start + total - 1).length) : 0;
    const n = start + Math.max(0, idx);
    return `${base} ${width ? String(n).padStart(width, "0") : n}.${ext}`;
  }
  return `${base}${els.suffix.value || ""}.${ext}`;
}

function updateNamePreview() {
  const it = current();
  if (!it) { els.namePreview.textContent = "示例：Image 1.jpg"; return; }
  const many = state.items.length > 1 && (els.prefix.value || "").trim() &&
    !els.numbering.checked;
  els.namePreview.textContent =
    `示例：${buildName(it, state.index)}${many ? "（多张会重名）" : ""}`;
}

function invalidateExports() {
  state.items.forEach(it => { it.exportBlob = null; it.sig = ""; });
}

function exportExt(name) {
  const m = /\.(jpe?g|png|webp)$/i.exec(name || "");
  if (!m) return "jpg";
  const e = m[1].toLowerCase();
  return e === "jpeg" ? "jpg" : e;
}

function canvasToBlob(c, type) {
  return new Promise(res => c.toBlob(b => res(b), type, 0.95));
}

async function makeFile(item) {
  if (state.tab === "trim") {
    await ensureTrimBox(item);      // 导出前确保透明边已经算完
    return makeTrimFile(item);
  }
  if (state.tab === "key") {
    await new Promise(r => setTimeout(r, 0));   // 先让「正在处理」画出来
    const kc = renderKeyCanvas(item);
    const kblob = await canvasToBlob(kc, "image/png");
    if (!kblob) throw new Error("PNG 编码失败");
    return new File([kblob], buildName(item, state.items.indexOf(item), "png"),
      { type: "image/png" });
  }
  const c = state.tab === "crop" ? renderCropCanvas(item) : renderFull(item);
  let ext = state.lossless ? "png" : exportExt(item.name);
  let type = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }[ext] || "image/jpeg";
  let blob = await canvasToBlob(c, type);
  if (!blob) { type = "image/jpeg"; ext = "jpg"; blob = await canvasToBlob(c, type); }
  const name = buildName(item, state.items.indexOf(item));
  return new File([blob], name, { type });
}

/* 预生成当前图片的结果，确保 iOS 上点击时仍保有手势 */
let prepTimer = null;
function schedulePrepare() {
  clearTimeout(prepTimer);
  prepTimer = setTimeout(async () => {
    const item = current();
    if (!item) return;
    try {
      item.exportBlob = await makeFile(item);
      item.sig = sig();
    } catch (e) { console.warn(e); }
  }, 400);
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 8000);
}

/* ---------------- 导出动作 ---------------- */
async function saveOne() {
  const item = current();
  if (!item) { toast("先选择图片"); return; }
  if (item.exportBlob && item.sig === sig()) {
    download(item.exportBlob);
    toast(`已下载 ${item.exportBlob.name}`);
    log(`下载 ${item.exportBlob.name}`);
    return;
  }
  setBusy(true);
  try {
    const file = await makeFile(item);
    download(file);
    toast(`已下载 ${file.name}`);
    log(`下载 ${file.name}`);
  } catch (e) {
    toast("导出失败：" + e.message);
    log("导出失败：" + e.message);
  } finally {
    setBusy(false);
  }
}

async function saveAll() {
  if (!state.items.length) { toast("还没有图片"); return; }
  setBusy(true, 0);
  try {
    const files = [];
    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      if (item.exportBlob && item.sig === sig()) files.push(item.exportBlob);
      else {
        const f = await makeFile(item);
        item.exportBlob = f;
        item.sig = sig();
        files.push(f);
      }
      setBusy(true, (i + 1) / state.items.length);
    }
    setBusy(false);

    if (files.length === 1) {
      download(files[0]);
      log(`下载 ${files[0].name}`);
      toast(`已下载 ${files[0].name}`);
      return;
    }
    log(`打包导出 ${files.length} 张`);
    const zip = await makeZip(files.map(f => ({ name: f.name, blob: f })));
    const zipStem = state.tab === "trim" ? "裁边结果"
      : state.tab === "key" ? "抠色结果"
      : state.tab === "crop" ? "裁剪结果" : "打码结果";
    download(new File([zip], zipStem + ".zip", { type: "application/zip" }));
    toast(`已打包下载 ${files.length} 张（ZIP）`);
  } catch (e) {
    toast("导出失败：" + e.message);
    console.error(e);
  } finally {
    setBusy(false);
  }
}

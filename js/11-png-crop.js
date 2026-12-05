"use strict";

/* ============================================================
 * 11-png-crop.js · PNG 字节级无损裁切
 * 解析 PNG 块、反过滤、裁行、重新压缩，以及透明边裁切导出。
 * 依赖：02、03
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- PNG 字节级无损裁切 ---------------- */
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };
const PNG_KEEP_META = new Set([
  "iCCP", "sRGB", "gAMA", "cHRM", "pHYs", "sBIT", "tRNS",
  "eXIf", "tIME", "tEXt", "zTXt", "iTXt", "bKGD"
]);
const PNG_RAW_LIMIT = 96 * 1024 * 1024;   // 解压后像素数据上限，超了就走 Canvas

function readBE32(b, o) {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}
function writeBE32(b, o, v) {
  b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255;
  b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255;
}
function concatBytes(list) {
  let n = 0;
  for (const c of list) n += c.length;
  const out = new Uint8Array(n);
  let p = 0;
  for (const c of list) { out.set(c, p); p += c.length; }
  return out;
}
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  writeBE32(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 255;
  out.set(data, 8);
  writeBE32(out, 8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
async function inflateBytes(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function deflateBytes(data) {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* 反过滤：把 PNG 扫描线还原成原始取样值（仅 8 位非隔行） */
function pngUnfilter(raw, out, stride, h, bpp) {
  let prev = new Uint8Array(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    if (p + 1 + stride > raw.length) return false;
    const ft = raw[p++];
    const row = out.subarray(y * stride, (y + 1) * stride);
    row.set(raw.subarray(p, p + stride));
    p += stride;
    if (ft === 1) {
      for (let i = bpp; i < stride; i++) row[i] = (row[i] + row[i - bpp]) & 255;
    } else if (ft === 2) {
      for (let i = 0; i < stride; i++) row[i] = (row[i] + prev[i]) & 255;
    } else if (ft === 3) {
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        row[i] = (row[i] + ((a + prev[i]) >> 1)) & 255;
      }
    } else if (ft === 4) {
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
        row[i] = (row[i] + pr) & 255;
      }
    } else if (ft !== 0) {
      return false;
    }
    prev = row;
  }
  return true;
}

/* 返回裁切后的 PNG Blob；不支持的情况返回 null（调用方回退 Canvas） */
async function pngByteCrop(item, rect) {
  if (typeof DecompressionStream !== "function" || typeof CompressionStream !== "function") return null;
  if (!/\.png$/i.test(item.name || "") && !/^image\/png$/i.test(item.file.type || "")) return null;

  const bytes = new Uint8Array(await item.file.arrayBuffer());
  if (bytes.length < 8) return null;
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) return null;

  let p = 8, ihdr = null;
  const idat = [], meta = [];
  while (p + 12 <= bytes.length) {
    const len = readBE32(bytes, p);
    const type = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
    const d0 = p + 8, d1 = d0 + len;
    if (d1 + 4 > bytes.length) return null;
    const data = bytes.subarray(d0, d1);
    if (type === "IHDR") {
      ihdr = {
        w: readBE32(data, 0), h: readBE32(data, 4),
        bitDepth: data[8], colorType: data[9],
        comp: data[10], filter: data[11], interlace: data[12]
      };
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    } else if (PNG_KEEP_META.has(type)) {
      meta.push({ type, data: data.slice() });
    }
    p = d1 + 4;
  }
  if (!ihdr || !idat.length) return null;
  // 带 EXIF 的 PNG 可能被浏览器旋转显示，字节裁切会对不上，交给 Canvas
  if (meta.some(m => m.type === "eXIf")) return null;

  const ch = PNG_CHANNELS[ihdr.colorType];
  if (!ch) return null;                                     // 调色板等类型交给 Canvas
  if (ihdr.comp !== 0 || ihdr.filter !== 0) return null;
  if (ihdr.interlace !== 0 || ihdr.bitDepth !== 8) return null;

  const W = ihdr.w, H = ihdr.h;
  if (!W || !H) return null;
  if (W * H * ch > PNG_RAW_LIMIT) return null;

  const stride = W * ch;
  const raw = await inflateBytes(concatBytes(idat));
  if (raw.length < (stride + 1) * H) return null;

  const img = new Uint8Array(stride * H);
  if (!pngUnfilter(raw, img, stride, H, ch)) return null;

  const x0 = Math.max(0, Math.min(W - 1, rect.x | 0));
  const y0 = Math.max(0, Math.min(H - 1, rect.y | 0));
  const w0 = Math.max(1, Math.min(W - x0, rect.w | 0));
  const h0 = Math.max(1, Math.min(H - y0, rect.h | 0));
  const cs = w0 * ch;

  const outRaw = new Uint8Array((cs + 1) * h0);
  for (let y = 0; y < h0; y++) {
    const o = y * (cs + 1);
    outRaw[o] = 0;                                          // 每行过滤器 = None
    const src = (y0 + y) * stride + x0 * ch;
    outRaw.set(img.subarray(src, src + cs), o + 1);
  }

  const z = await deflateBytes(outRaw);
  if (!z.length) return null;

  const ih = new Uint8Array(13);
  writeBE32(ih, 0, w0); writeBE32(ih, 4, h0);
  ih[8] = 8; ih[9] = ihdr.colorType; ih[10] = 0; ih[11] = 0; ih[12] = 0;

  const parts = [new Uint8Array(PNG_SIG), pngChunk("IHDR", ih)];
  for (const m of meta) {
    // tRNS 只对不带 alpha 通道的类型有意义
    if (m.type === "tRNS" && (ihdr.colorType === 4 || ihdr.colorType === 6)) continue;
    parts.push(pngChunk(m.type, m.data));
  }
  parts.push(pngChunk("IDAT", z), pngChunk("IEND", new Uint8Array(0)));
  return new Blob(parts, { type: "image/png" });
}

/* 透明边裁切导出：固定 PNG */
async function makeTrimFile(item) {
  const r = trimRectFor(item);
  const idx = state.items.indexOf(item);
  const isPngSrc = /\.png$/i.test(item.name || "") || /^image\/png$/i.test(item.file.type || "");
  const full = r.x === 0 && r.y === 0 && r.w === item.w && r.h === item.h;

  // 没有可裁的透明边：直接复用原文件字节，零重编码
  if (full && isPngSrc) {
    return new File([item.file], buildName(item, idx, "png"), { type: "image/png" });
  }
  if (isPngSrc) {
    try {
      const blob = await pngByteCrop(item, r);
      if (blob) return new File([blob], buildName(item, idx, "png"), { type: "image/png" });
      log(`「${item.name}」不是 8 位非隔行 PNG，改用像素级复制`);
    } catch (e) {
      console.warn("字节级裁切失败，回退 Canvas", e);
    }
  }
  const c = document.createElement("canvas");
  c.width = r.w; c.height = r.h;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, r.w, r.h);
  g.drawImage(item.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const blob = await canvasToBlob(c, "image/png");
  if (!blob) throw new Error("PNG 编码失败");
  return new File([blob], buildName(item, idx, "png"), { type: "image/png" });
}

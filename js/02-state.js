"use strict";

/* ============================================================
 * 02-state.js · 共享状态与 DOM 引用
 * state / els 以及主画布、坐标变换等共享变量。
 * 依赖：无（只读 DOM）
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

const state = {
  items: [],          // {file, name, url, img, w, h, exportBlob, sig, trim}
  index: -1,
  rects: [DEFAULT_RECT.slice()],
  sel: 0,
  strength: 7,
  mode: "gaussian",
  fill: "#12141a",
  lossless: true,
  losslessUser: true,
  busy: false,
  tab: "blur",                 // blur | crop | trim
  cropMode: "ratio",           // ratio | custom
  cropRatio: "16:9",
  cropScale: 1,
  cropW: 1920,
  cropH: 1080,
  cropOffset: { x: 0.5, y: 0.5 },
  trimThreshold: 1,            // alpha ≥ 该值才算「内容」
  trimPad: 0                   // 裁切后四周多留的像素
};
const els = {
  stage: document.getElementById("stage"),
  view: document.getElementById("view"),
  empty: document.getElementById("empty"),
  pick: document.getElementById("pickBtn"),
  file: document.getElementById("fileInput"),
  thumbs: document.getElementById("thumbs"),
  count: document.getElementById("count"),
  badge: document.getElementById("badge"),
  rectCount: document.getElementById("rectCount"),
  rectList: document.getElementById("rectList"),
  zoom: document.getElementById("zoom"),
  zoomlab: document.getElementById("zoomlab"),
  resetRect: document.getElementById("resetRect"),
  delRect: document.getElementById("delRect"),
  addRect: document.getElementById("addRect"),
  tabs: document.getElementById("tabs"),
  colorRow: document.getElementById("colorRow"),
  strengthRow: document.getElementById("strengthRow"),
  fillColor: document.getElementById("fillColor"),
  fillText: document.getElementById("fillText"),
  strengthVal: document.getElementById("strengthVal"),
  slider: document.getElementById("strengthSlider"),
  fill: document.getElementById("fill"),
  thumb: document.getElementById("thumb"),
  saveOne: document.getElementById("saveOne"),
  saveAll: document.getElementById("saveAll"),
  toast: document.getElementById("toast"),
  busy: document.getElementById("busy"),
  busyBar: document.getElementById("busyBar"),
  out: document.getElementById("out"),
  prefix: document.getElementById("prefixInput"),
  suffix: document.getElementById("suffixInput"),
  numbering: document.getElementById("numbering"),
  lossless: document.getElementById("lossless"),
  losslessNote: document.getElementById("losslessNote"),
  startNum: document.getElementById("startNum"),
  padZero: document.getElementById("padZero"),
  namePreview: document.getElementById("namePreview"),
  modebar: document.querySelector(".modetabs"),
  cropInfo: document.getElementById("cropInfo"),
  ratioTabs: document.getElementById("ratioTabs"),
  customSize: document.getElementById("customSize"),
  cropW: document.getElementById("cropW"),
  cropH: document.getElementById("cropH"),
  trimInfo: document.getElementById("trimInfo"),
  trimThreshold: document.getElementById("trimThreshold"),
  trimPad: document.getElementById("trimPad"),
  trimRun: document.getElementById("trimRun"),
  trimReset: document.getElementById("trimReset"),
  trimAll: document.getElementById("trimAll"),
  loglist: document.getElementById("loglist"),
  logCount: document.getElementById("logCount")
};

const view = els.view;
const ctx = view.getContext("2d");
let dpr = Math.min(2.5, window.devicePixelRatio || 1);
let preview = document.createElement("canvas");   // 显示尺寸的底图
let matrix = { s: 1, ox: 0, oy: 0, dw: 0, dh: 0 };
let drag = null;

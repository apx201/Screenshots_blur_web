"use strict";

/* ============================================================
 * 17-selftest.js · 演示与自检
 * ?demo=1 / ?selftest=1 / ?trimtest=1 / ?keytest=1。
 * 依赖：以上全部
 * 说明：classic script，按 index.html 中的顺序加载，与其他脚本共享全局作用域。
 * ============================================================ */

/* ---------------- 演示 / 自检（?demo=1 / ?selftest=1） ---------------- */
const params = new URLSearchParams(location.search);
if (params.has("demo") || params.has("selftest")) {
  (async () => {
    try {
      const resp = await fetch("sample.jpg");
      const blob = await resp.blob();
      const file = new File([blob], "sample.jpg", { type: "image/jpeg" });
      await addFiles([file]);
      if (params.has("selftest")) {
        const item = current();
        const t0 = performance.now();
        const out = renderFull(item);
        const t1 = performance.now();
        // 检查打码区域内的亮度方差（越低越“糊”）
        const r = state.rects[0];
        const x = Math.round(r[0] * item.w), y = Math.round(r[1] * item.h);
        const w = Math.round((r[2] - r[0]) * item.w), h = Math.round((r[3] - r[1]) * item.h);
        const data = out.getContext("2d").getImageData(x, y, w, h).data;
        let sum = 0, sum2 = 0, n = 0;
        for (let i = 0; i < data.length; i += 4) {
          const v = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
          sum += v; sum2 += v * v; n++;
        }
        const mean = sum / n, varz = sum2 / n - mean * mean;
        const file1 = await makeFile(item);
        const zip = await makeZip([{ name: file1.name, blob: file1 }, { name: "a.txt", blob: new Blob(["hi"]) }]);
        const summary = {
          image: [item.w, item.h],
          rectPx: [x, y, w, h],
          radius: Math.round(state.strength / 1000 * item.w),
          varianceAfter: Math.round(varz * 10) / 10,
          ms: Math.round(t1 - t0),
          outFile: file1.name,
          outBytes: file1.size,
          zipBytes: zip.size
        };
        els.out.textContent = "SELFTEST " + JSON.stringify(summary);
        document.title = "SELFTEST " + JSON.stringify(summary);
      }
    } catch (e) {
      els.out.textContent = "SELFTEST ERROR " + e.message;
      document.title = "SELFTEST ERROR " + e.message;
    }
  })();
}

/* ---------------- 透明裁边自检（?trimtest=1） ---------------- */
if (params.has("trimtest")) {
  (async () => {
    const report = s => {
      els.out.textContent = s;
      document.title = s;
      els.out.classList.remove("sr");
      els.out.style.cssText = "position:fixed;left:8px;right:8px;top:64px;z-index:99;" +
        "background:#000;color:#fff;padding:8px;font-size:12px;white-space:pre-wrap";
    };
    try {
      // 200×120 画布，中间 60×30 不透明色块，四周全透明
      const src = document.createElement("canvas");
      src.width = 200; src.height = 120;
      const sg = src.getContext("2d");
      sg.fillStyle = "rgb(200,10,20)";
      sg.fillRect(70, 45, 60, 30);
      const blob = await canvasToBlob(src, "image/png");
      const file = new File([blob], "trimtest.png", { type: "image/png" });
      await addFiles([file]);
      setTab("trim");
      const item = current();
      const box = await ensureTrimBox(item);
      const outFile = await makeFile(item);
      const bmp = await createImageBitmap(outFile);
      const chk = document.createElement("canvas");
      chk.width = bmp.width; chk.height = bmp.height;
      const cg = chk.getContext("2d");
      cg.drawImage(bmp, 0, 0);
      const px = Array.from(cg.getImageData(0, 0, 1, 1).data);
      const ok = box.x === 70 && box.y === 45 && box.w === 60 && box.h === 30 &&
        bmp.width === 60 && bmp.height === 30 &&
        px[0] === 200 && px[1] === 10 && px[2] === 20 && px[3] === 255;
      report("TRIMTEST " + (ok ? "OK" : "FAIL") + " " + JSON.stringify({
        box, out: [bmp.width, bmp.height], corner: px, name: outFile.name, bytes: outFile.size
      }));
    } catch (e) {
      report("TRIMTEST ERROR " + e.message);
    }
  })();
}

/* ---------------- 抠色自检（?keytest=1） ---------------- */
if (params.has("keytest")) {
  (async () => {
    const report = s => {
      els.out.textContent = s;
      document.title = s;
      els.out.classList.remove("sr");
      els.out.style.cssText = "position:fixed;left:8px;right:8px;top:64px;z-index:99;" +
        "background:#000;color:#fff;padding:8px;font-size:12px;white-space:pre-wrap";
    };
    try {
      // 40×30：绿底 + 中间红块 + 左上一条「绿到红」的过渡色
      const src = document.createElement("canvas");
      src.width = 40; src.height = 30;
      const sg = src.getContext("2d");
      sg.fillStyle = "rgb(0,255,0)"; sg.fillRect(0, 0, 40, 30);
      sg.fillStyle = "rgb(255,0,0)"; sg.fillRect(10, 10, 20, 10);
      sg.fillStyle = "rgb(60,255,60)"; sg.fillRect(2, 2, 6, 4);
      const blob = await canvasToBlob(src, "image/png");
      await addFiles([new File([blob], "keytest.png", { type: "image/png" })]);
      setTab("key");
      const it = current();
      KEY.auto = false;
      KEY.despill = false;
      KEY.color = "#00ff00";
      const inspect = async () => {
        const f = await makeFile(it);
        const bmp = await createImageBitmap(f);
        const chk = document.createElement("canvas");
        chk.width = bmp.width; chk.height = bmp.height;
        const cg = chk.getContext("2d");
        cg.drawImage(bmp, 0, 0);
        const px = (x, y) => Array.from(cg.getImageData(x, y, 1, 1).data);
        return {
          size: [bmp.width, bmp.height],
          corner: px(0, 0), edge: px(3, 3),
          blockEdge: px(10, 15), center: px(20, 15)
        };
      };

      KEY.mode = "hard"; KEY.tol = 10; KEY.grow = 0;
      const H = await inspect();
      KEY.mode = "soft"; KEY.tol = 5; KEY.soft = 60;
      const S = await inspect();
      KEY.mode = "hard"; KEY.tol = 10; KEY.soft = 0; KEY.grow = 2;
      const G = await inspect();

      const okHard = H.corner[3] === 0 && H.center[3] === 255 &&
        H.center[0] === 255 && H.center[1] === 0 && H.center[2] === 0;
      const okSoft = S.corner[3] === 0 && S.center[3] === 255 &&
        S.edge[3] > 20 && S.edge[3] < 235;
      const okGrow = H.blockEdge[3] === 255 && G.blockEdge[3] === 0 &&
        G.center[3] === 255 && G.corner[3] === 0;
      report("KEYTEST " + (okHard && okSoft && okGrow ? "OK" : "FAIL") + " " + JSON.stringify({
        hard: H, soft: S, grow: G
      }));
    } catch (e) {
      report("KEYTEST ERROR " + e.message);
    }
  })();
}

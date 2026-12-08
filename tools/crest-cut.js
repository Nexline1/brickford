// crest-cut.js — cuts the owner's crest (T-087, 7 Dec 2026) out of its painted background.
//
//   node tools/crest-cut.js [debug dir]
//
// The source, platform/icons/crest-source.webp (1536x1024), is fully opaque: the grey
// checkerboard behind the emblem is PAINTED IN, not transparency. This removes it, in
// Chromium's canvas (no image library: Brickford has no dependencies), and writes:
//   app/assets/brand/crest.webp           the emblem at its native size (the phone app's boot
//                                         screen and Flutter splash, and every Flutter crest)
//   platform/icons/crest-sidebar.webp     600px wide: the website's sidebar crest, 150 CSS px at 4x
// How the cut works:
//   1. the checker's two tones are read from the image's own border (the two luminance peaks);
//   2. flood-fill from the border over low-saturation mid-grey (luminance 118-228): background;
//   3. ENCLOSED pockets the flood cannot reach (between the laurel tips and the ribbon, under the
//      ribbon's band) are removed too, but only a region that is checker-like on every count:
//      at least 6x6 px and 20 px, at least half its pixels within 15 of one of the two tones, and
//      under 30% of its rim cream (a grey patch on a book page or the ribbon is rimmed by cream).
//      Cream is WARM (R at least 12 over B: the pages and ribbon are ~#FEF5E6); the checker's own
//      bright pixels are cool (B >= R), so a sliver of checker between two leaves is not cream-rimmed;
//   4. the 1-2px fringe left against the background is un-blended to the navy outline, and
//      islands of under 30 px left standing alone (checker corners, fringe crumbs) are dropped;
//   5. trimmed to the artwork's box with 4px of padding.
// It then checks that no pixel more than 2px inside the remaining artwork lost any alpha (the
// cut only ever eats background, specks and the edge), and exits 1 if one did. With a debug dir it also
// writes the source with every removed pocket in magenta, and the emblem on black, midnight and
// white (the white one is where a checker pocket left behind would show).
"use strict";
const fs = require("fs"), path = require("path");
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const ROOT = path.join(__dirname, "..");
const P = (...a) => path.join(ROOT, ...a);
const SRC = P("platform/icons/crest-source.webp");
const SIDEBAR_W = 600;

(async () => {
  const debug = process.argv[2] ? path.resolve(process.argv[2]) : null;
  const b = await chromium.launch();
  const page = await b.newPage();
  const res = await page.evaluate(async ({ src, sidebarW }) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const W = img.width, H = img.height;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const im = x.getImageData(0, 0, W, H), D = im.data, S = new Uint8ClampedArray(D);
    const lum = k => .299 * D[k] + .587 * D[k + 1] + .114 * D[k + 2];
    const sat = k => Math.max(D[k], D[k + 1], D[k + 2]) - Math.min(D[k], D[k + 1], D[k + 2]);
    const isBg = n => { const k = n * 4, l = lum(k); return sat(k) < 16 && l > 118 && l < 228; };
    const nbrs = n => { const X = n % W, Y = (n / W) | 0; return [X > 0 ? n - 1 : -1, X < W - 1 ? n + 1 : -1, Y > 0 ? n - W : -1, Y < H - 1 ? n + W : -1]; };

    // 2. The border flood.
    const bg = new Uint8Array(W * H), q = [];
    for (let X = 0; X < W; X++) q.push(X, (H - 1) * W + X);
    for (let Y = 0; Y < H; Y++) q.push(Y * W, Y * W + W - 1);
    while (q.length) {
      const n = q.pop();
      if (bg[n] || !isBg(n)) continue;
      bg[n] = 1;
      for (const m of nbrs(n)) if (m >= 0) q.push(m);
    }
    // 1. The checker's two tones: the two luminance peaks of what the flood took.
    const hist = new Array(256).fill(0);
    for (let n = 0; n < W * H; n++) if (bg[n]) hist[Math.round(lum(n * 4))]++;
    const t1 = hist.indexOf(Math.max(...hist));
    const t2 = hist.map((v, i) => Math.abs(i - t1) > 20 ? v : -1).reduce((best, v, i, a) => v > a[best] ? i : best, 0);
    const tone = l => Math.abs(l - t1) <= 15 || Math.abs(l - t2) <= 15;
    // 3. Enclosed pockets.
    const seen = new Uint8Array(W * H), pockets = [];
    let rejected = 0;
    for (let s = 0; s < W * H; s++) {
      if (bg[s] || seen[s] || !isBg(s)) continue;
      const px = [], st = [s];
      seen[s] = 1;
      let rim = 0, cream = 0;
      while (st.length) {
        const n = st.pop();
        px.push(n);
        for (const m of nbrs(n)) {
          if (m < 0) continue;
          if (isBg(m)) { if (!seen[m] && !bg[m]) { seen[m] = 1; st.push(m); } }
          else { rim++; if (lum(m * 4) >= 228 && D[m * 4] - D[m * 4 + 2] >= 12) cream++; }
        }
      }
      let mx = W, my = H, Mx = 0, My = 0, tn = 0;
      for (const n of px) { const X = n % W, Y = (n / W) | 0; mx = Math.min(mx, X); Mx = Math.max(Mx, X); my = Math.min(my, Y); My = Math.max(My, Y); if (tone(lum(n * 4))) tn++; }
      const bw = Mx - mx + 1, bh = My - my + 1;
      if (bw < 6 || bh < 6 || px.length < 20) continue;
      if (tn / px.length < 0.5 || cream / rim >= 0.3) { rejected++; continue; }
      for (const n of px) bg[n] = 2;
      pockets.push({ x: mx, y: my, w: bw, h: bh, n: px.length, tone: +(tn / px.length).toFixed(2), cream: +(cream / rim).toFixed(2) });
    }
    // The debug view: the source with every pocket in magenta.
    let pocketsPng = null;
    {
      const dc = document.createElement("canvas"); dc.width = W; dc.height = H;
      const dx = dc.getContext("2d"), di = new ImageData(new Uint8ClampedArray(S), W, H);
      for (let n = 0; n < W * H; n++) if (bg[n] === 2) { di.data[n * 4] = 255; di.data[n * 4 + 1] = 0; di.data[n * 4 + 2] = 255; }
      dx.putImageData(di, 0, 0);
      pocketsPng = dc.toDataURL("image/png");
    }
    // 4. Clear the background, un-blend the fringe.
    let minX = W, minY = H, maxX = 0, maxY = 0, specks = 0;
    const NAVY = [16, 26, 46];
    for (let n = 0; n < W * H; n++) {
      const k = n * 4;
      if (bg[n]) { D[k + 3] = 0; continue; }
      const X = n % W, Y = (n / W) | 0;
      const nb = nbrs(n).some(m => m >= 0 && bg[m]);
      if (nb && sat(k) < 24) {
        const a = Math.max(0, Math.min(1, (175 - lum(k)) / (175 - 28)));
        D[k + 3] = Math.round(a * 255); D[k] = NAVY[0]; D[k + 1] = NAVY[1]; D[k + 2] = NAVY[2];
      }
      if (D[k + 3] > 0) { minX = Math.min(minX, X); maxX = Math.max(maxX, X); minY = Math.min(minY, Y); maxY = Math.max(maxY, Y); }
    }
    // 4b. Specks: islands of under 30 px left standing alone (8-connected) once the background
    // is gone — checker corners and fringe crumbs, not artwork.
    {
      const lab = new Uint8Array(W * H);
      for (let s0 = 0; s0 < W * H; s0++) {
        if (lab[s0] || D[s0 * 4 + 3] === 0) continue;
        const px = [], st = [s0];
        lab[s0] = 1;
        while (st.length) {
          const n = st.pop();
          px.push(n);
          const X = n % W, Y = (n / W) | 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const xx = X + dx, yy = Y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const m = yy * W + xx;
            if (!lab[m] && D[m * 4 + 3] > 0) { lab[m] = 1; st.push(m); }
          }
        }
        if (px.length < 30) { specks += px.length; for (const n of px) { D[n * 4 + 3] = 0; bg[n] = 3; } }
      }
      minX = W; minY = H; maxX = 0; maxY = 0;
      for (let n = 0; n < W * H; n++) if (D[n * 4 + 3] > 0) { const X = n % W, Y = (n / W) | 0; minX = Math.min(minX, X); maxX = Math.max(maxX, X); minY = Math.min(minY, Y); maxY = Math.max(maxY, Y); }
    }
    // The check: every pixel the cut kept, more than 2px from anything it removed, keeps its alpha.
    const gone = new Uint8Array(W * H);
    for (let n = 0; n < W * H; n++) if (D[n * 4 + 3] < S[n * 4 + 3]) gone[n] = 1;
    let inner = 0, innerLost = 0;
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
      const n = Y * W + X;
      if (bg[n]) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
        const yy = Y + dy, xx = X + dx;
        if (yy < 0 || yy >= H || xx < 0 || xx >= W || bg[yy * W + xx]) { near = true; break; }
      }
      if (near) continue;
      inner++;
      if (gone[n]) innerLost++;
    }
    x.putImageData(im, 0, 0);
    // 5. Trim, with 4px of padding.
    const pad = 4, cw = maxX - minX + 1 + 2 * pad, ch = maxY - minY + 1 + 2 * pad;
    const o = document.createElement("canvas");
    o.width = cw; o.height = ch;
    o.getContext("2d").drawImage(c, minX - pad, minY - pad, cw, ch, 0, 0, cw, ch);
    const sh = Math.round(ch * sidebarW / cw);
    const s = document.createElement("canvas");
    s.width = sidebarW; s.height = sh;
    const sx = s.getContext("2d");
    sx.imageSmoothingEnabled = true; sx.imageSmoothingQuality = "high";
    sx.drawImage(o, 0, 0, sidebarW, sh);
    return {
      W, H, tones: [t1, t2], pockets, specks, rejected, inner, innerLost, box: [minX, minY, maxX, maxY], cw, ch, sw: sidebarW, sh,
      full: o.toDataURL("image/webp", 0.92), png: o.toDataURL("image/png"), sidebar: s.toDataURL("image/webp", 0.92), pocketsPng,
    };
  }, { src: "data:image/webp;base64," + fs.readFileSync(SRC).toString("base64"), sidebarW: SIDEBAR_W });

  const write = (f, url, type) => {
    if (!url.startsWith("data:" + type + ";")) throw new Error("crest-cut: the canvas did not encode " + type + " for " + f);
    fs.mkdirSync(path.dirname(P(f)), { recursive: true });
    fs.writeFileSync(P(f), Buffer.from(url.split(",")[1], "base64"));
  };
  write("app/assets/brand/crest.webp", res.full, "image/webp");
  write("platform/icons/crest-sidebar.webp", res.sidebar, "image/webp");
  console.log("crest-cut: source " + res.W + "x" + res.H + ", checker tones " + res.tones.join(" / "));
  console.log("crest-cut: " + res.pockets.length + " enclosed pocket(s) removed, " + res.rejected + " grey region(s) kept (not checker-like):");
  for (const p of res.pockets) console.log("    " + p.x + "," + p.y + " " + p.w + "x" + p.h + "  " + p.n + " px, tone " + p.tone + ", rim cream " + p.cream);
  console.log("crest-cut: " + res.specks + " px of isolated specks removed");
  console.log("crest-cut: emblem " + res.cw + "x" + res.ch + " (app/assets/brand/crest.webp), sidebar " + res.sw + "x" + res.sh + " (platform/icons/crest-sidebar.webp)");
  console.log("crest-cut: " + res.inner + " pixels inside the artwork, " + res.innerLost + " lost alpha");

  if (debug) {
    fs.mkdirSync(debug, { recursive: true });
    fs.writeFileSync(path.join(debug, "crest-pockets.png"), Buffer.from(res.pocketsPng.split(",")[1], "base64"));
    await page.setViewportSize({ width: 1500, height: 440 });
    await page.setContent('<body style="margin:0;display:flex">' + ["#000", "#12141c", "#fff"].map(col =>
      '<div style="background:' + col + ';width:500px;height:440px;display:grid;place-items:center"><img src="' + res.png + '" style="width:480px"></div>').join("") + "</body>");
    await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
    await page.screenshot({ path: path.join(debug, "crest-on-three.png") });
    await page.setViewportSize({ width: res.cw, height: res.ch });
    await page.setContent('<body style="margin:0;background:#fff"><img src="' + res.png + '" style="display:block"></body>');
    await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
    await page.screenshot({ path: path.join(debug, "crest-on-white-1x.png") });
  }
  await b.close();
  if (res.innerLost) { console.error("crest-cut: FAIL — " + res.innerLost + " pixels inside the artwork lost alpha"); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });

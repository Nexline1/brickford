// verify-boot.js — how the Flutter app (app-web/) starts, in Chromium, served as GitHub Pages serves it (T-064 boot).
//
//   node tools/verify-boot.js [shots dir]     run tools/build-app.sh first
//
// The owner's iPhone showed a blank #12141C page at /brickford/app/: no frame,
// no error. So this asserts, under a /brickford/ prefix with Pages' directory
// redirect (/brickford/app -> /brickford/app/):
//   1. /brickford/app/, /brickford/app and /brickford/app-web/ each end on
//      /brickford/app-web/ and render the app: Flutter's first frame fires,
//      the boot screen is gone, the Home tab is in the semantics tree.
//   2. the boot screen is there from the first paint (before any script ran
//      past the inline one) and its byte count is real: it rises, and ends
//      at or under the build's total, and within 25% of what was transferred.
//   3. with main.dart.js blocked, the failure screen appears, with the error,
//      the URL, the user agent, the WebGL / WebGL2 / WebAssembly line and the
//      Reset and reload button; with canvaskit.wasm hanging, the same screen
//      appears after 25 s with no error ("No first frame").
//   4. the root sw.js: /brickford/platform/ first, until sw.js controls it,
//      then /brickford/app-web/ in the same context renders, and sw.js answers
//      none of its requests. Then, with main.dart.js blocked in that context,
//      Reset and reload unregisters every worker, empties every cache, and
//      reloads.
//   5. startup does not read summaries.json, nothing comes from a CDN or any
//      host but this one, and the data JSON is served minified.
//   6. one lockup (T-072), at 390x844 x2: the HTML boot and the Flutter splash
//      put the crest and SELF-BUILT UNIVERSITY in the same boxes (within 1px,
//      measured from the pixels), and the first Flutter frame already has the
//      final crest and glyphs: with every font held back 3 s, its crest is in
//      the same box and its subtitle as wide as after the fonts settle.
//      T-087 (owner, 7 Dec 2026): the crest is the owner's artwork, an image whose
//      ribbon reads BRICKFORD, so the wordmark and the rule (two of T-072's four
//      bands) and the HTML Playfair check went with them; the image is decoded
//      before the splash's first frame (main.dart crestReady), which the
//      first-frame check holds.
//      T-086: both stages paint the navy-to-gold field, so "off the
//      background" can no longer mean "off #12141C": the HTML boot is shot a
//      second time with its lockup visibility:hidden, and that PLATE is the
//      background — a pixel is ink when it is more than 40 off the plate's own
//      pixel. And the field itself is compared: at a grid of points outside
//      the lockup's box the settled Flutter splash is within 6 per channel of
//      the plate, and the plate carries the glow (its bottom-left corner is the
//      warm gold, its top centre midnight).
//   7. back navigation (T-076), at the iPhone 13 size: every page has its own
//      browser history entry (the engine's multi-entry history, the entry's
//      state its depth), so an iPhone's back swipe — Safari's history gesture,
//      which slides in a snapshot of the entry it goes back to — lands on the
//      page before, not on the one entry every page used to share (whose
//      snapshot was the boot splash). Back closes one page at a time, two
//      deep; history.go(-2) closes both; the in-app back button rewinds the
//      browser by one; Forward onto a closed page goes back to where the app
//      is; Back from the shell leaves, as before; and a page closed by Back
//      leaves at once (T-077), because the swipe has already animated it; and
//      a drag from the left edge does nothing in the app (T-078): the swipe
//      is the browser's, and two answering it showed the page twice.
// Exits 1 on any failed assertion.
"use strict";
const fs = require("fs"), http = require("http"), path = require("path");
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const { BOOT_FILES } = require("./boot-files.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "loop/specs/T-064-flutter-app/shots"));
// T-087: .webp, the crest (app/assets/brand/crest.webp), which the boot screen and the splash load.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf", ".otf": "font/otf", ".woff2": "font/woff2", ".bin": "application/octet-stream",
  ".frag": "text/plain", ".txt": "text/plain", ".md": "text/markdown", ".pdf": "application/pdf" };

let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? "  ok    " : "  FAIL  ") + name + (detail ? " — " + detail : "")); };

function serve() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (!u.pathname.startsWith("/brickford/")) { res.writeHead(404); return res.end(); }
    let p = path.join(ROOT, decodeURIComponent(u.pathname.slice("/brickford/".length)));
    if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
      if (!u.pathname.endsWith("/")) { res.writeHead(301, { Location: u.pathname + "/" + u.search }); return res.end(); }  // Pages does this
      p = path.join(p, "index.html");
    }
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-cache" });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r(server)));
}

// Recorded from the first script on every page: whether #boot is on screen at
// DOMContentLoaded, the boot line every 200 ms, and when the first frame came.
const PROBE = () => {
  window.__probe = { boot0: null, lines: [], firstFrame: null, crestAt: null, t0: performance.now() };
  // T-087: the boot screen's crest is an <img> (it was an inline SVG): when it has decoded.
  document.addEventListener("DOMContentLoaded", () => {
    const b = document.getElementById("boot"), i = document.querySelector("#boot .crest-img");
    window.__probe.boot0 = b ? { display: getComputedStyle(b).display, text: b.innerText.slice(0, 80),
      crest: i ? { alt: i.getAttribute("alt"), src: i.getAttribute("src") } : null } : null;
    if (i) i.decode().then(() => { window.__probe.crestAt = { t: performance.now() - window.__probe.t0, nw: i.naturalWidth, complete: i.complete }; }, () => {});
  });
  window.addEventListener("flutter-first-frame", () => { window.__probe.firstFrame = performance.now() - window.__probe.t0; });
  const iv = setInterval(() => {
    const c = document.querySelector("#boot .crest-img"), b = document.getElementById("boot");
    if (c && b) window.__probe.lines.push({ x: Math.round(c.getBoundingClientRect().x), anim: document.getAnimations().filter(a => a instanceof CSSAnimation).length, text: b.innerText.replace(/\s+/g, " ").slice(0, 80) });
    else clearInterval(iv);
  }, 200);
};
// What the loading screen shows: no count, no progress text, and a crest that stays still (no animation, no 3D).
const shineOf = lines => ({ xs: new Set(lines.map(l => l.x)).size, anim: Math.max(0, ...lines.map(l => l.anim || 0)), text: lines.map(l => l.text).join(" | ") });
const hasNumbers = text => /\d+(\.\d+)?\s*(MB|KB|%)|of\s*~|\bLoading/i.test(text);

// ---- 6: one lockup ----
// The ink bands of a screenshot of the lockup: rows with any pixel well off the background,
// grouped into runs (crest, subtitle, top to bottom; T-087: the wordmark and rule are gone), each
// with its box in CSS px.
// T-086: the background is the PLATE — the HTML boot shot with its lockup hidden — pixel for pixel,
// because the field behind the lockup is a gradient now (it was the one colour #12141C).
// Measured in a blank page's canvas, so no PNG decoder is needed here.
async function bandsOf(browser, png, dpr, plate) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async ({ b64, dpr, plate64 }) => {
      const load = async b => {
        const img = new Image();
        img.src = "data:image/png;base64," + b;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        return { c, d: g.getImageData(0, 0, c.width, c.height).data };
      };
      const { c, d } = await load(b64), P = (await load(plate64)).d;
      if (P.length !== d.length) throw new Error("the plate is not the shot's size");
      const ink = i => Math.max(Math.abs(d[i] - P[i]), Math.abs(d[i + 1] - P[i + 1]), Math.abs(d[i + 2] - P[i + 2])) > 40;
      const bands = [];
      let cur = null;
      for (let y = 0; y < c.height; y++) {
        let x0 = -1, x1 = -1;
        for (let x = 0; x < c.width; x++) if (ink((y * c.width + x) * 4)) { if (x0 < 0) x0 = x; x1 = x; }
        if (x0 >= 0) {
          if (!cur) bands.push(cur = { x0, x1, y0: y, y1: y });
          else { cur.x0 = Math.min(cur.x0, x0); cur.x1 = Math.max(cur.x1, x1); cur.y1 = y; }
        } else cur = null;
      }
      const r = v => Math.round(v / dpr * 10) / 10;
      return bands.map(b => ({ x: r(b.x0), y: r(b.y0), w: r(b.x1 + 1 - b.x0), h: r(b.y1 + 1 - b.y0) }));
    }, { b64: png.toString("base64"), dpr, plate64: plate.toString("base64") });
  } finally { await page.close(); }
}
// T-086: the field. A grid of points (CSS px) outside `box` (the lockup, inflated 12px), and each
// point's pixel in `png` against the plate's: the worst channel difference, and the plate's own
// colour at its bottom-left and top-centre corners (so a plate with no glow is caught too).
async function fieldOf(browser, png, plate, dpr, box) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async ({ b64, plate64, dpr, box }) => {
      const load = async b => {
        const img = new Image();
        img.src = "data:image/png;base64," + b;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
      };
      const A = await load(b64), P = await load(plate64);
      const W = A.w / dpr, H = A.h / dpr;
      const at = (im, x, y) => { const i = (Math.min(im.h - 1, Math.round(y * dpr)) * im.w + Math.min(im.w - 1, Math.round(x * dpr))) * 4; return [im.d[i], im.d[i + 1], im.d[i + 2]]; };
      const pts = [];
      for (let gy = 0; gy < 10; gy++) for (let gx = 0; gx < 6; gx++) {
        const x = 4 + gx * (W - 8) / 5, y = 4 + gy * (H - 8) / 9;
        if (x > box.x - 12 && x < box.x + box.w + 12 && y > box.y - 12 && y < box.y + box.h + 12) continue;
        const a = at(A, x, y), p = at(P, x, y);
        pts.push({ x: Math.round(x), y: Math.round(y), a, p, diff: Math.max(...[0, 1, 2].map(k => Math.abs(a[k] - p[k]))) });
      }
      return { pts, corner: at(P, 2, H - 2), top: at(P, W / 2, 1) };
    }, { b64: png.toString("base64"), plate64: plate.toString("base64"), dpr, box });
  } finally { await page.close(); }
}
// T-087: two bands, the crest (whose ribbon reads BRICKFORD) and the subtitle; T-072 had four.
// T-092: and a gold rule between them again.
const PARTS = ["crest", "rule", "subtitle"];
const fmt = bs => bs.map((b, i) => (PARTS[i] || "extra") + " " + b.x + "," + b.y + " " + b.w + "x" + b.h).join("; ");
// Two lockups agree when they have the same two bands and every edge is within 1 CSS px.
const sameBoxes = (a, b) => a.length === PARTS.length && b.length === PARTS.length &&
  a.every((p, i) => ["x", "y", "w", "h"].every(k => Math.abs(p[k] - b[i][k]) <= 1));

async function backNavigation(browser, BASE) {
  const { devices } = require("playwright");
  const ctx = await browser.newContext(Object.assign({}, devices["iPhone 13"], { serviceWorkers: "block" }));
  await ctx.route(/youtube\.com|ytimg\.com/, r => r.abort());
  // Chromium still says "Linux" here, and Flutter reads navigator.platform to
  // decide it is on iOS (and so whether its routes slide and swipe like iOS).
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "platform", { get: () => "iPhone" }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  // On "iOS" Flutter turns its semantics on from a touch on the placeholder, not a click.
  const sem = async () => { const p = page.locator("flt-semantics-placeholder"); if (await p.count()) await p.first().tap({ force: true }).catch(() => {}); };
  const ids = () => page.evaluate(() => [...document.querySelectorAll("[flt-semantics-identifier]")].map(e => e.getAttribute("flt-semantics-identifier")));
  // Which screen is up, from what only that screen carries.
  const where = async () => {
    const s = await ids();
    return s.includes("week-dsa") ? "week" : s.includes("lib-guide") ? "library" : s.includes("chip-library") ? "profile" : s.includes("chip-week") ? "home" : "other";
  };
  const depth = () => page.evaluate(() => { const h = history.state; return h && typeof h.state === "number" ? h.state : (h ? JSON.stringify(h) : null); });
  const act = async (fn) => { await fn(); await page.waitForTimeout(1200); await sem(); return { on: await where(), depth: await depth() }; };
  const tap = id => () => page.locator('[flt-semantics-identifier="' + id + '"]').first().click();
  try {
    await page.goto(BASE + "app-web/", { waitUntil: "commit" });
    await page.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 60000 });
    await sem();
    await page.waitForSelector('[flt-semantics-identifier="tab-Home"]', { timeout: 15000 });
    await page.waitForTimeout(1200);
    const home = { on: await where(), depth: await depth() };
    check("7: once the app is up the browser's entry is the shell's (depth 0), not Flutter's single shared entry", home.on === "home" && home.depth === 0, JSON.stringify(home));
    const len0 = await page.evaluate(() => history.length);
    const w = await act(tap("chip-week"));
    const len1 = await page.evaluate(() => history.length);
    // (history.length need not grow: the new entry replaces the forward entry the engine's old single history left.)
    check("7: opening Week pushes an entry of its own (depth 1)", w.on === "week" && w.depth === 1 && len1 >= len0, JSON.stringify(w) + " length " + len0 + " -> " + len1);
    // T-077: how long Week stays on screen after Back. An iPhone's swipe has
    // already slid it away, so Flutter must not slide it out again (300 ms).
    await page.evaluate(() => {
      window.__gone = null;
      const t0 = performance.now();
      addEventListener("popstate", () => {
        const t1 = performance.now();
        const iv = setInterval(() => {
          if (!document.querySelector('[flt-semantics-identifier="week-dsa"]')) { window.__gone = Math.round(performance.now() - t1); clearInterval(iv); }
        }, 5);
      }, { once: true });
    });
    const b = await act(() => page.goBack({ waitUntil: "commit" }));
    const goneMs = await page.evaluate(() => window.__gone);
    check("7: Back (an iPhone's back swipe) closes Week and lands on Home, depth 0", b.on === "home" && b.depth === 0, JSON.stringify(b));
    // Measured in headless Chromium: 428 ms with Flutter's own slide (T-076's build), 194 ms
    // without it (the rest is the engine's popstate -> frame -> semantics round trip). The slide
    // alone is 300 ms, so under 300 means it did not run.
    check("7: Week is off the screen within 300 ms of Back: no second, Flutter-drawn slide after the swipe (T-077)", goneMs !== null && goneMs < 300, goneMs + " ms");
    const f = await act(() => page.goForward({ waitUntil: "commit" }));
    check("7: Forward onto the closed Week goes back to Home (no dead page)", f.on === "home" && f.depth === 0, JSON.stringify(f));
    // T-078: a drag from the left edge is the browser's (Safari's) to answer; the
    // app's own iOS swipe-back would move the page as well, a second copy of the
    // page before showing through. In this harness nothing answers for Safari,
    // so the page must simply stay where it is.
    await act(tap("chip-week"));
    const sw = await act(async () => {
      // A finger, not a mouse: touch events through the DevTools protocol.
      const cdp = await page.context().newCDPSession(page);
      const pt = x => [{ x, y: 400, id: 1 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(2) });
      for (let i = 1; i <= 15; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(2 + i * 18) }); await page.waitForTimeout(16); }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
    });
    check("7: a drag from the left edge leaves Week where it is: the app has no swipe-back of its own on the web, so only the browser's moves (T-078)",
      sw.on === "week" && sw.depth === 1, JSON.stringify(sw));
    const ib = await act(tap("back"));
    check("7: the in-app back button closes Week and rewinds the browser to depth 0", ib.on === "home" && ib.depth === 0, JSON.stringify(ib));
    await act(tap("tab-Profile"));
    await act(tap("chip-library"));
    const g = await act(tap("lib-guide"));
    check("7: Profile > Library > Guide is depth 2", g.depth === 2, JSON.stringify(g));
    const b1 = await act(() => page.goBack({ waitUntil: "commit" }));
    const b2 = await act(() => page.goBack({ waitUntil: "commit" }));
    check("7: Back from Guide lands on Library (depth 1), Back again on Profile (depth 0): one page at a time",
      b1.on === "library" && b1.depth === 1 && b2.on === "profile" && b2.depth === 0, JSON.stringify([b1, b2]));
    await act(tap("chip-library"));
    await act(tap("lib-guide"));
    const j = await act(() => page.evaluate(() => history.go(-2)));
    check("7: history.go(-2) from Guide closes both pages and lands on Profile", j.on === "profile" && j.depth === 0, JSON.stringify(j));
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(1200);
    const out = await page.evaluate(() => location.href).catch(() => "?");
    check("7: Back from the shell leaves the app, as it always did", !out.startsWith(BASE + "app-web/"), out);
  } catch (e) {
    check("7: back navigation ran to its end without a harness error", false, e.message.split("\n")[0]);
  }
  check("7: no page errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

async function oneLockup(browser, BASE) {
  const DPR = 2, VIEW = { width: 390, height: 844 };
  const ctxOf = () => browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, serviceWorkers: "block" });

  // The HTML boot on its own: flutter_bootstrap.js never answers, so nothing replaces it.
  const hctx = await ctxOf();
  await hctx.route(/flutter_bootstrap\.js/, () => {});
  const hpage = await hctx.newPage();
  await hpage.goto(BASE + "app-web/", { waitUntil: "domcontentloaded" });
  await hpage.evaluate(() => document.fonts.ready);
  await hpage.evaluate(() => document.querySelector("#boot .crest-img").decode().catch(() => {}));   // T-087: the crest is an image
  await hpage.waitForTimeout(300);
  const hShot = await hpage.screenshot({ path: path.join(OUT, "boot-lockup-html.png") });
  // T-086: the plate — the same stage with the lockup hidden (its boxes kept), two frames later.
  await hpage.evaluate(() => new Promise(r => {
    for (const el of document.querySelectorAll("#boot .crest-img, #boot .rule, #boot .est")) el.style.visibility = "hidden";   // T-087: the two parts
    requestAnimationFrame(() => requestAnimationFrame(r));
  }));
  const plate = await hpage.screenshot({ path: path.join(OUT, "boot-field-plate.png") });
  const html = await bandsOf(browser, hShot, DPR, plate);
  await hctx.close();
  // T-087: "HTML boot: BRICKFORD is set in the bundled Playfair Display Bold" is deleted on purpose:
  // the boot screen has no BRICKFORD text left to set (the crest's ribbon carries the name).

  // The Flutter splash on its own: the boot screen hidden, the data held (so the splash stays),
  // every font held back 3 s (so a frame painted before they arrive is a fallback frame).
  // T-087: and the crest (.webp) held back 3 s too, so a splash that drew its first frame before
  // the crest had decoded would be photographed with an empty box where the crest goes.
  const fctx = await ctxOf();
  await fctx.addInitScript(() => {
    window.__ff = null;
    window.addEventListener("flutter-first-frame", () => { window.__ff = performance.now(); });
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style"); s.textContent = "#boot{display:none!important}"; document.head.appendChild(s);
    });
  });
  await fctx.route(/assets\/assets\/data\//, () => {});
  await fctx.route(/\.(ttf|otf|webp)(\?|$)/, async r => { await new Promise(res => setTimeout(res, 3000)); await r.continue().catch(() => {}); });
  const fpage = await fctx.newPage();
  await fpage.goto(BASE + "app-web/", { waitUntil: "commit" });
  let firstShot = null;
  try {
    await fpage.waitForFunction(() => window.__ff != null, null, { timeout: 60000, polling: 16 });
    firstShot = await fpage.screenshot({ path: path.join(OUT, "boot-lockup-flutter-first.png") });
  } catch (e) {}
  await fpage.waitForTimeout(6000);   // every held font has arrived (3 s) and been laid out
  const settledShot = await fpage.screenshot({ path: path.join(OUT, "boot-lockup-flutter-settled.png") });
  await fctx.close();
  const settled = await bandsOf(browser, settledShot, DPR, plate);
  const firstB = firstShot ? await bandsOf(browser, firstShot, DPR, plate) : [];

  // T-086: one field. The lockup's box is the HTML bands' union: found against the HTML stage's
  // own plate, so it is right whatever that field is, and both bands are required (T-087: two, not four).
  const box = html.length ? { x: Math.min(...html.map(b => b.x)), y: Math.min(...html.map(b => b.y)),
    w: Math.max(...html.map(b => b.x + b.w)) - Math.min(...html.map(b => b.x)), h: Math.max(...html.map(b => b.y + b.h)) - Math.min(...html.map(b => b.y)) } : null;
  const field = box ? await fieldOf(browser, settledShot, plate, DPR, box) : null;
  const hx = p => "#" + p.map(v => v.toString(16).padStart(2, "0")).join("");
  const worst = field ? field.pts.slice().sort((a, b) => b.diff - a.diff)[0] : null;
  // T-092 (owner, 1 Jan 2027): T-086's glow is gone; the field is the flat navy leather, #0D1C36, corner to corner.
  check("HTML boot: the plate is the plain leather #0D1C36, at the bottom-left corner and the top (T-092)",
    !!field && [field.corner, field.top].every(c => c.every((v, i) => Math.abs(v - [0x0d, 0x1c, 0x36][i]) <= 2)),
    field ? "corner " + hx(field.corner) + ", top " + hx(field.top) : "no lockup box (" + html.length + " bands)");
  check("HTML boot and Flutter splash: one field — at " + (field ? field.pts.length : 0) + " points outside the lockup the settled splash is within 6 per channel of the HTML plate (T-086)",
    html.length === PARTS.length && !!field && field.pts.length >= 40 && worst.diff <= 6,
    field ? "worst " + worst.diff + " at " + worst.x + "," + worst.y + " (Flutter " + hx(worst.a) + ", HTML " + hx(worst.p) + ")" : "no lockup box (" + html.length + " bands)");

  check("HTML boot and Flutter splash: the crest, the rule and the subtitle in the same boxes (within 1px; T-087, the crest's ribbon is the wordmark now)", sameBoxes(html, settled),
    "HTML " + fmt(html) + " | Flutter " + fmt(settled));
  // T-087: and the crest is in it already, in its final box (main.dart decodes it before the first
  // frame), not an empty box that fills a frame later.
  check("the first Flutter frame has the final crest and glyphs: the crest in the same box (within 1px) and SELF-BUILT UNIVERSITY as wide as after the fonts settle (fonts and crest held 3 s)",
    firstB.length === PARTS.length && settled.length === PARTS.length &&
      ["x", "y", "w", "h"].every(k => Math.abs(firstB[0][k] - settled[0][k]) <= 1) && Math.abs(firstB[2].w - settled[2].w) <= 1 && Math.abs(firstB[2].x - settled[2].x) <= 1,
    firstShot ? "first " + fmt(firstB) + " | settled " + fmt(settled) : "no first frame");
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const BASE = "http://localhost:" + server.address().port + "/brickford/";
  const browser = await chromium.launch();
  const W = 375, H = 812;
  const fresh = async (opts = {}) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: W, height: H }, deviceScaleFactor: 2 }, opts));
    await ctx.addInitScript(PROBE);
    await ctx.route(/youtube\.com|ytimg\.com/, r => r.abort());   // a lecture card's thumbnail: third-party by design, not the app's own files
    return ctx;
  };
  const booted = async (page, ms = 60000) => {
    await page.waitForFunction(() => window.__probe && window.__probe.firstFrame != null && !document.getElementById("boot"), null, { timeout: ms });
    await page.evaluate(() => { const p = document.querySelector("flt-semantics-placeholder"); if (p) p.click(); });
    await page.waitForSelector('[flt-semantics-identifier="tab-Home"]', { timeout: 15000 });
  };
  try {
    // VERIFY_BOOT_ONLY=6 (or 7) runs that section alone (a quick loop while working on the lockup; CHECK runs everything).
    if (!process.env.VERIFY_BOOT_ONLY) {
      // ---- 1, 2, 5: the three ways in ----
      for (const [entry, shot] of [["app/", "boot-app-slash"], ["app", "boot-app-noslash"], ["app-web/", "boot-app-web"]]) {
        const ctx = await fresh({ serviceWorkers: "block" });
        const page = await ctx.newPage();
        const reqs = [], foreign = new Set(), errors = [];
        let lastBoot = null;
        page.on("pageerror", e => errors.push(e.message));
        page.on("request", r => { const u = new URL(r.url()); if (u.host !== new URL(BASE).host && !/(^|\.)youtube\.com$|ytimg\.com$/.test(u.host)) foreign.add(u.host); });
        page.on("requestfinished", async r => {
          const u = r.url();
          if (!u.startsWith(BASE)) return;
          try { const s = await r.sizes(); reqs.push({ u: u.slice((BASE + "app-web/").length), bytes: s.responseBodySize, at: Date.now() }); } catch (e) {}
        });
        await page.goto(BASE + entry, { waitUntil: "commit" });
        await page.waitForURL(BASE + "app-web/", { timeout: 15000 }).catch(() => {});
        check("/brickford/" + entry + " ends on /brickford/app-web/", page.url() === BASE + "app-web/", page.url());
        await page.waitForFunction(() => !!document.getElementById("boot") || (window.__probe && window.__probe.firstFrame != null), null, { timeout: 15000 });
        try { await booted(page); } catch (e) { lastBoot = await page.evaluate(() => { const b = document.getElementById("boot"); return b ? b.innerText : null; }); }
        const probe = await page.evaluate(() => window.__probe);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(OUT, shot + ".png") });
        const home = await page.locator('[flt-semantics-identifier="tab-Home"]').count();
        check("  it renders the app: first frame, boot screen gone, Home on screen", probe.firstFrame != null && home > 0 && !lastBoot,
          probe.firstFrame != null ? "first frame at " + Math.round(probe.firstFrame) + " ms" : "boot screen still says: " + (lastBoot || "").slice(0, 160));
        if (entry === "app-web/") {
          // T-087: the wordmark is the crest's ribbon now, so "with the wordmark" (/BRICKFORD/ in the
          // text) became: the crest <img>, alt "Brickford", decoded before Flutter's first frame.
          check("the boot screen is on screen at the first paint (DOMContentLoaded), with the crest (alt \"Brickford\", decoded before the first frame) and SELF-BUILT UNIVERSITY",
            probe.boot0 && probe.boot0.display !== "none" && /SELF-BUILT UNIVERSITY/.test(probe.boot0.text) && !!probe.boot0.crest && probe.boot0.crest.alt === "Brickford" &&
              !!probe.crestAt && probe.crestAt.complete && probe.crestAt.nw > 0 && probe.firstFrame != null && probe.crestAt.t <= probe.firstFrame,
            JSON.stringify({ boot0: probe.boot0, crestAt: probe.crestAt, firstFrame: probe.firstFrame }));
          const sh = shineOf(probe.lines);
          check("the loading screen shows no size, progress or 'Loading' text, and the crest is a still logo (no animation, no 3D)", !hasNumbers(sh.text) && sh.anim === 0 && sh.xs <= 1,
            probe.lines.length + " samples, " + sh.xs + " distinct crest positions, " + sh.anim + " running animations; text: " + (sh.text.slice(0, 120) || "(none)"));
          const got = new Set(reqs.map(r => r.u.split("?")[0]));
          check("startup does not read summaries.json (it loads when a lecture opens)", !got.has("assets/assets/data/summaries.json"), [...got].filter(u => /data\//.test(u)).join(", "));
          const boot = BOOT_FILES.filter(f => !/canvaskit\//.test(f));
          const missing = boot.filter(f => !got.has(f));
          check("the boot total's file list matches what a start reads (CanvasKit aside: Chromium takes canvaskit/chromium/)", missing.length === 0,
            missing.length ? "listed but not read: " + missing.join(", ") : boot.length + " files; read too: " +
            [...got].filter(u => !BOOT_FILES.includes(u)).join(", "));
          const json = await page.evaluate(async b => (await (await fetch(b + "app-web/assets/assets/data/courses.json")).text()).slice(0, 200), BASE);
          check("the data JSON is served minified", !/\n/.test(json), json.slice(0, 40));
        }
        check("  no host but this one (no CDN fonts or CanvasKit)", foreign.size === 0, [...foreign].join(", "));
        check("  no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
        await ctx.close();
      }

      // ---- 2b: a slow line (about 2 bars of LTE): the still crest waits, with no numbers ----
      {
        const ctx = await fresh({ serviceWorkers: "block" });
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.2 * 1048576, uploadThroughput: 256 * 1024 });
        await page.goto(BASE + "app-web/", { waitUntil: "commit" });
        await page.waitForTimeout(4000);
        await page.screenshot({ path: path.join(OUT, "boot-loading.png") });
        let ok = true;
        try { await booted(page, 90000); } catch (e) { ok = false; }
        const probe = await page.evaluate(() => window.__probe);
        const sh = shineOf(probe.lines);
        check("on a 1.2 MB/s line the boot screen stays up with no numbers, and only the still crest, until the first frame",
          ok && probe.lines.length > 10 && sh.anim === 0 && !hasNumbers(sh.text),
          probe.lines.length + " samples, " + sh.anim + " running animations; first frame at " +
          (probe.firstFrame != null ? (probe.firstFrame / 1000).toFixed(1) + " s" : "never"));
        await ctx.close();
      }

      // ---- 3a: main.dart.js blocked ----
      {
        const ctx = await fresh({ serviceWorkers: "block" });
        await ctx.route(/main\.dart\.js/, r => r.abort());
        const page = await ctx.newPage();
        await page.goto(BASE + "app-web/", { waitUntil: "load" });
        await page.waitForSelector("#boot.failed", { timeout: 20000 }).catch(() => {});
        const f = await page.evaluate(() => { const b = document.getElementById("boot"); return b && { failed: b.className, text: b.innerText,
          btn: !!document.getElementById("bootReset") && getComputedStyle(document.getElementById("bootReset")).display !== "none" }; });
        await page.screenshot({ path: path.join(OUT, "boot-failed-blocked.png") });
        check("main.dart.js blocked: the failure screen, with the error, URL, user agent, WebGL/WebGL2/WebAssembly and Reset and reload",
          f && /failed/.test(f.failed) && /main\.dart\.js/.test(f.text) && f.text.includes(BASE + "app-web/") && f.text.includes("Chrome") &&
          /WebGL (yes|NO) · WebGL2 (yes|NO) · WebAssembly (yes|NO)/.test(f.text) && f.btn,
          f ? f.text.replace(/\s+/g, " ").slice(0, 300) : "no boot screen");
        await ctx.close();
      }

      // ---- 3b: canvaskit.wasm never arrives: the 25 s watchdog ----
      {
        const ctx = await fresh({ serviceWorkers: "block" });
        await ctx.route(/canvaskit\.wasm/, () => {});            // never answered
        const page = await ctx.newPage();
        const t = Date.now();
        await page.goto(BASE + "app-web/", { waitUntil: "load" });
        await page.waitForSelector("#boot.failed", { timeout: 40000 }).catch(() => {});
        const s = (Date.now() - t) / 1000;
        const text = await page.evaluate(() => { const b = document.getElementById("boot"); return b ? b.innerText : ""; });
        await page.screenshot({ path: path.join(OUT, "boot-failed-timeout.png") });
        check("canvaskit.wasm hanging: the failure screen at 25 s, saying no first frame came", /No first frame after 25 s/.test(text) && s >= 24 && s < 35,
          Math.round(s) + " s; " + text.replace(/\s+/g, " ").slice(0, 200));
        await ctx.close();
      }

      // ---- 4: under the root sw.js, then Reset and reload ----
      {
        const ctx = await fresh();
        const page = await ctx.newPage();
        await page.goto(BASE + "platform/", { waitUntil: "load" });
        await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 })
          .catch(async () => { await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 }); });
        const before = await page.evaluate(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).length }));
        const fromSW = [], appReqs = [];
        page.on("response", r => { if (r.url().startsWith(BASE + "app-web/")) { appReqs.push(r.url()); if (r.fromServiceWorker()) fromSW.push(r.url()); } });
        await page.goto(BASE + "app-web/", { waitUntil: "commit" });
        let ok = true;
        try { await booted(page); } catch (e) { ok = false; }
        check("after /brickford/platform/ registered sw.js (" + before.regs + " worker, " + before.caches + " caches), /brickford/app-web/ in the same context renders",
          ok && before.regs >= 1);
        check("sw.js answers none of /app-web/'s requests", appReqs.length > 0 && fromSW.length === 0, appReqs.length + " requests, " + fromSW.length + " from the worker");
        // Now break it, and press Reset and reload.
        await ctx.route(/main\.dart\.js/, r => r.abort());
        await page.reload({ waitUntil: "load" });
        await page.waitForSelector("#boot.failed", { timeout: 20000 });
        const nav = page.waitForEvent("framenavigated", { timeout: 15000 });
        await page.click("#bootReset");
        await nav;
        await page.waitForLoadState("load");
        const after = await page.evaluate(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).length }));
        check("Reset and reload, with the app broken: every worker unregistered, every cache deleted, the page reloaded", after.regs === 0 && after.caches === 0 && before.caches > 0,
          "before " + JSON.stringify(before) + ", after " + JSON.stringify(after));
        await ctx.close();
      }

    }

    // ---- 6: one lockup (T-072) ----
    if (!process.env.VERIFY_BOOT_ONLY || process.env.VERIFY_BOOT_ONLY === "6") await oneLockup(browser, BASE);

    // ---- 7: back navigation (T-076) ----
    if (!process.env.VERIFY_BOOT_ONLY || process.env.VERIFY_BOOT_ONLY === "7") await backNavigation(browser, BASE);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fails ? "\n" + fails + " check(s) FAILED" : "\nall checks passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

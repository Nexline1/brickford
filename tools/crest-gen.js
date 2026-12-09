// crest-gen.js — places the Brickford crest everywhere it appears (T-087, 7 Dec 2026).
//
// The crest is the owner's own artwork: the navy shield with the temple and the three books
// (GL · ŌR · IA), the laurel wreath and the BRICKFORD ribbon. It is never redrawn; it is cut
// out of platform/icons/crest-source.webp by tools/crest-cut.js, which writes
//   app/assets/brand/crest.webp          the emblem at its native size
//   platform/icons/crest-sidebar.webp    the emblem 600px wide (the sidebar's 150 CSS px at 4x)
// and this script then writes, from those two files:
//   platform/index.html    the sidebar/drawer crest: <img class="crest-img">, 150px wide
//   app/web/index.html     the phone app's HTML boot crest: the very file Flutter loads
//                          (assets/assets/brand/crest.webp), 240px wide, preloaded
//   app/lib/widgets/crest.dart   Crest.pixels, the asset's size, so a Crest is laid out at the
//                          artwork's own ratio before it has decoded
//   platform/icons/*.png, app/web/icons/*.png, app/web/favicon.png
//                          every icon: the browser tab (16/32/48), the iPhone home screen
//                          (apple-touch-icon, 180, opaque), Android/Chrome (192, 512, maskable 512),
//                          the full emblem on opaque black (owner, 8 Dec 2026: the full crest
//                          everywhere, no shield-only crop)
// Usage: node tools/crest-cut.js && node tools/crest-gen.js
//        (then bump both ?v= tokens so phones fetch the new icons, and rebuild the app)
"use strict";
const fs = require("fs"), path = require("path");
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const ROOT = path.join(__dirname, "..");
const P = (...a) => path.join(ROOT, ...a);
const GROUND = "#000000";   // the icon tile: opaque black, as before

// A WebP's canvas size, from its VP8X / VP8 / VP8L header.
function webpSize(f) {
  const b = fs.readFileSync(f);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") throw new Error(f + ": not a WebP");
  const kind = b.toString("ascii", 12, 16);
  if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === "VP8L") { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(f + ": unknown WebP chunk " + kind);
}
const FULL = webpSize(P("app/assets/brand/crest.webp")), SIDE = webpSize(P("platform/icons/crest-sidebar.webp"));

// Replaces the one element that starts with `start` and ends with the first `end` after it.
function swap(file, start, end, html) {
  const s = fs.readFileSync(file, "utf8");
  const i = s.indexOf(start);
  if (i < 0) throw new Error(file + ": no " + start);
  const j = s.indexOf(end, i);
  if (j < 0) throw new Error(file + ": no " + end + " after " + start);
  fs.writeFileSync(file, s.slice(0, i) + html + s.slice(j + end.length));
}
const tokenOf = (file, re) => { const m = re.exec(fs.readFileSync(file, "utf8")); if (!m) throw new Error(file + ": no ?v= token"); return m[1]; };

// The <img> width and height are the file's own pixels: CSS sets the width (150px, 240px) and
// height:auto, so the box has the artwork's exact ratio before the image has decoded.
// 1. The website's sidebar and drawer: the emblem 150px wide, under its own ?v= (sw.js caches
//    every src in index.html, so a srcset would be a file it never saw).
const v = tokenOf(P("platform/index.html"), /css\/style\.css\?v=([^"]+)"/);
swap(P("platform/index.html"), '<img class="crest-img"', ">",
  '<img class="crest-img" src="icons/crest-sidebar.webp?v=' + v + '" width="' + SIDE[0] + '" height="' + SIDE[1] + '" alt="Brickford">');
// 2. The phone app's boot screen: the file Flutter's splash loads, so it is one download.
swap(P("app/web/index.html"), '<img class="crest-img"', ">",
  '<img class="crest-img" src="assets/assets/brand/crest.webp" width="' + FULL[0] + '" height="' + FULL[1] + '" alt="Brickford" decoding="sync">');
// 3. Flutter: the asset's size, for the layout box.
swap(P("app/lib/widgets/crest.dart"), "static const pixels = Size(", ";", "static const pixels = Size(" + FULL[0] + ", " + FULL[1] + ");");

// 4. Every icon, rendered by Chromium from the emblem.
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const src = "data:image/webp;base64," + fs.readFileSync(P("app/assets/brand/crest.webp")).toString("base64");
  // share: the emblem's longer side (its width: it is 1110x992) as a share of the square.
  const render = async (out, size, share, clear) => {
    const w = size * share, h = w * FULL[1] / FULL[0];
    await page.setViewportSize({ width: size, height: size });
    await page.setContent('<html><body style="margin:0;width:' + size + 'px;height:' + size + 'px;background:' + (clear ? 'transparent' : GROUND) + ';overflow:hidden">' +
      '<img src="' + src + '" style="position:absolute;left:' + (size - w) / 2 + 'px;top:' + (size - h) / 2 + 'px;width:' + w + 'px;height:' + h + 'px"></body></html>');
    await page.waitForFunction(() => { const i = document.images[0]; return i.complete && i.naturalWidth > 0; });
    for (const o of [].concat(out)) await page.screenshot({ path: P(o), omitBackground: !!clear });
  };
  // Home screens and installs: the emblem at 80% on black (opaque: iOS composites any
  // transparency onto black, and an emblem with room around it reads as an icon).
  await render(["platform/icons/apple-touch-icon.png", "app/web/icons/apple-touch-icon.png"], 180, 0.80);
  await render(["platform/icons/icon-192.png", "app/web/icons/icon-192.png"], 192, 0.80);
  await render(["platform/icons/icon-512.png", "app/web/icons/icon-512.png"], 512, 0.80);
  // Android's adaptive mask may crop to a circle: keep the emblem inside the middle ~62%.
  await render(["platform/icons/icon-maskable-512.png", "app/web/icons/icon-maskable-512.png"], 512, 0.62);
  // The browser tab: the emblem alone, as wide as the square, on a TRANSPARENT ground (T-088,
  // owner, 9 Dec 2026: the black tile "looks really awful" in his browser's tab bar). The crest's
  // own navy outline carries its edge on a light tab bar. Home-screen icons above stay opaque.
  await render(["platform/icons/favicon-48.png", "app/web/icons/favicon-48.png"], 48, 1, true);
  await render(["platform/icons/favicon-32.png", "app/web/favicon.png"], 32, 1, true);
  await render(["platform/icons/favicon-16.png", "app/web/icons/favicon-16.png"], 16, 1, true);
  await b.close();
  console.log("crest-gen: 3 places and 13 icons written from app/assets/brand/crest.webp (" + FULL.join("x") + ") and platform/icons/crest-sidebar.webp (" + SIDE.join("x") + ")");
})().catch(e => { console.error(e); process.exit(1); });

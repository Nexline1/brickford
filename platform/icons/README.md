# App icons — how to replace them with your own logo

These PNGs are what iOS and Android use when Brickford is added to a home
screen, and what browsers show in the tab. Since 7 Dec 2026 (T-087) they are the
**owner's new crest**, exactly as he drew it: a navy shield with a gold keyline,
a temple and three open books reading GL · ŌR · IA, a gold laurel wreath, and a
cream ribbon reading BRICKFORD. It is cut out, never redrawn (the motto stays as
drawn). The owner chose the **full emblem everywhere** (8 Dec 2026): the icons
included, with no shield-only crop, on an opaque black tile.

**One source, everything generated.** `crest-source.webp` here is the owner's
original (1536x1024). It is fully opaque: the grey checkerboard behind the
emblem is *painted in*, so it has to be cut out.

1. `node tools/crest-cut.js [debug dir]` cuts it out in Chromium's canvas (no
   image library): a flood fill from the border over the checker's mid-grey,
   then the checker pockets the flood cannot reach (between the laurel tips and
   the ribbon), then the fringe un-blended to the navy outline and stray specks
   dropped. It writes `app/assets/brand/crest.webp` (native, 1110x992) and
   `crest-sidebar.webp` here (600px wide: the sidebar's 150 CSS px at 4x), and
   fails if any pixel inside the artwork lost alpha. With a debug dir it also
   writes the removed pockets in magenta and the emblem on black, midnight and
   white — white is where a leftover checker pocket would show.
2. `node tools/crest-gen.js` places them: the website's sidebar and drawer
   (`platform/index.html`, an `<img>` 150px wide), the phone app's boot screen
   (`app/web/index.html`, the same file Flutter loads, 240px wide, preloaded),
   the asset size in `app/lib/widgets/crest.dart`, and every PNG below, in both
   `platform/icons/` and `app/web/icons/`.

To change the logo: replace `crest-source.webp`, run both scripts, bump both
`?v=` tokens (`platform/index.html` and `app.js`'s, `platform/manifest.json`'s
icons, and `app/web`'s), rebuild the app (`tools/build-app.sh`).

The crest is in its own colours, so it no longer follows a theme's `--crest`
(the token stays for the gold hairlines and badges). On black the navy outline
nearly vanishes; the gold edge carries the silhouette.

## Drop your files here, with these exact names

| file | size | used by | notes |
|---|---|---|---|
| `apple-touch-icon.png` | **180×180** | iOS "Add to Home Screen" | **Must be PNG and fully opaque.** Safari ignores SVG here, and it composites transparency onto black. |
| `icon-192.png` | **192×192** | Android / Chrome install | |
| `icon-512.png` | **512×512** | Android / Chrome, splash screen | |
| `icon-maskable-512.png` | **512×512** | Android adaptive icons | Keep the logo inside the middle **~66%**. Android may crop this to a circle, and anything near the edge gets cut. |

Same names, same sizes, and nothing else needs editing — `manifest.json` and the
`<head>` of `index.html` already point at these paths.

## Two things that will bite

**Square, and no transparency.** A non-square image gets stretched. A transparent
background turns black on iOS rather than white.

**Bump the cache token or your phone keeps the old icon.** iOS caches home-screen
icons aggressively — more so than any other asset. In `platform/index.html`, the
icon links and the manifest carry `?v=…`; change that value (it is the same token
used for the CSS and JS), then remove the app from your home screen and re-add it.
Without both steps you will keep seeing the previous icon and conclude nothing
happened.

## Regenerating from the crest

`node tools/crest-gen.js` renders each icon in Chromium from
`app/assets/brand/crest.webp`: the emblem's width at 80% of the square on
opaque black for the home-screen and install icons, 62% for the maskable one,
and 94% for the tab icons (16/32/48). The emblem is wider than tall
(1110x992), so it is centred, never stretched. At 16px it is a gold badge
rather than a readable drawing; the owner accepted that for one crest
everywhere.

## What this install does and does not do

It gives you a real app icon, no Safari chrome, and its own window — `display:
standalone`. It does **not** work offline: there is no service worker, on purpose.
One would fight the `?v=` cache-busting the project relies on, and could serve a
stale build for days; the lectures are YouTube videos that need the network
anyway. If offline access ever matters, that is a deliberate follow-up, not
something to bolt on.

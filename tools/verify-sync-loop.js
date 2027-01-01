// verify-sync-loop.js — a re-render must never restart the video.
//
// Why this exists: on 2026-09-17 the lesson page reloaded itself every four
// seconds and the video could not be watched. V.lesson wrote settings.lastLesson
// during its own render, save() armed a push 4s out, the push failed on a
// read-only token, and the failure handler re-rendered "so the banner reaches
// whatever page is open" — which ran V.lesson, which saved, which armed another
// push. An infinite loop that rebuilt the <iframe> on every pass.
//
// The test stubs GitHub the way the broken token behaved: GET succeeds, PUT is
// rejected. Then it watches the lesson page for fifteen seconds and asserts the
// iframe is the SAME NODE throughout.
//
// T-039 (loop/specs/T-039-reload-storage-flake/spec.md): the two reloads in
// the theme-and-pull checks go through tools/lib-reload.js. In verify-design's
// "switch (c)" a reload of this file:// page in an ephemeral context was seen
// to start, before any app script ran, without storage the old page had. So
// just before each reload a stamp is written beside the state in localStorage
// — a stamp, not the state key, because the seeds below rewrite a missing
// state before any later init script could look — and two things are read:
// whether the old page still held it when it unloaded (a report through a
// binding only the harness owns; if not, the app took it: measured, never
// retried) and whether it arrived at document start. Only a stamp the old page
// is reported to have held and the new one did not find discards the attempt
// — every reading of it, failing checks included — and that half is
// re-measured from a fresh context, up to 5 attempts; if all 5 lose it the
// gate fails with that reason. With no unload report the attempt is measured
// as it is, never retried (fail-closed). Whether the state arrived is what the
// checks measure; their predicates are as they were.
//
// T-053 (loop/specs/T-053-private-sync/spec.md): progress lives in the PRIVATE
// repo Nexline1/brickford-private. The last section stubs it the way GitHub
// answers (a 404 for a token with no access AND for a file not written yet) and
// asserts the app tells the two apart, never touches the public repo, restores
// a new device from the file, and merges before it writes.
const { plainText } = require("./plain-text.js");   // T-092: numbers drawn in Roman are read plain
const path = require("path");
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const { acrossReload } = require("./lib-reload");
const URL = "file://" + path.join(path.resolve(__dirname, ".."), "platform/index.html") + "#";

const WATCH_MS = 15000;          // long enough for three 4s push cycles
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "  ok    " : "  FAIL  ") + msg); if (!ok) fails++; };

// GitHub's own wording for a fine-grained token that can read but not write.
const REJECT = { message: "Resource not accessible by personal access token" };

async function session(browser, { putOk }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
    // Count every rebuild of the view, and tag each iframe with an identity so
    // "same node" is checkable from the page.
    window.__renders = 0;
    window.__iframeSerial = 0;
  });
  const page = await ctx.newPage();

  // Stand in for api.github.com entirely — nothing leaves the machine.
  await page.route("https://api.github.com/**", route => {
    const method = route.request().method();
    if (method === "GET") {
      return route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ sha: "stubsha", content: Buffer.from("{}").toString("base64") }),
      });
    }
    if (putOk) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    }
    return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify(REJECT) });
  });

  await page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
  await page.waitForTimeout(600);

  // Identity for the live iframe: stamp it once, and see whether the stamp
  // survives. A rebuilt element arrives unstamped. Count view rebuilds too, so
  // a failure reads as "it re-rendered three times" rather than only as a
  // missing stamp.
  await page.evaluate(() => {
    const f = document.querySelector(".video-frame iframe");
    if (f) f.dataset.stamp = "original";
    window.__renders = 0;
    new MutationObserver(ms => {
      for (const m of ms) if (m.type === "childList" && m.addedNodes.length) window.__renders++;
    }).observe(document.querySelector("#view"), { childList: true });
  });
  const before = await page.evaluate(() => {
    const f = document.querySelector(".video-frame iframe");
    return f ? { src: f.src, stamp: f.dataset.stamp || "" } : null;
  });

  await page.waitForTimeout(WATCH_MS);

  const after = await page.evaluate(() => {
    const f = document.querySelector(".video-frame iframe");
    return {
      renders: window.__renders,
      frame: f ? { src: f.src, stamp: f.dataset.stamp || "(rebuilt)" } : null,
    };
  });
  await ctx.close();
  return { before, after: after.frame, renders: after.renders };
}

(async () => {
  const browser = plainText(await chromium.launch());

  console.log("A failing token — the state the bug needed:");
  const bad = await session(browser, { putOk: false });
  check(!!bad.before && !!bad.before.src, "lesson page renders a video frame");
  check(!!bad.after, "video frame still present after " + WATCH_MS / 1000 + "s");
  check(bad.after && bad.after.stamp === "original",
    "iframe is the same element after " + WATCH_MS / 1000 + "s (was: " + (bad.after && bad.after.stamp) + ")");
  check(bad.before && bad.after && bad.before.src === bad.after.src, "iframe src unchanged");
  // Nothing the reader did should repaint the page they are sitting still on.
  check(bad.renders === 0, "the view was not rebuilt while sitting on the page (rebuilds: " + bad.renders + ")");

  console.log("A working token — the normal path must still work:");
  const good = await session(browser, { putOk: true });
  check(!!good.after, "video frame present");
  check(good.after && good.after.stamp === "original", "iframe survives a successful push too");
  check(good.renders === 0, "a successful push does not repaint either (rebuilds: " + good.renders + ")");

  // Deferring a background repaint must not make the page inert. Acting on it —
  // marking the lecture watched — is a foreground render and has to repaint.
  console.log("The page still responds to being used:");
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.route("https://api.github.com/**", r => r.abort());
    await page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
    await page.waitForTimeout(600);
    const btn = await page.$("[data-act='toggleDone']");
    const label = btn ? (await btn.textContent()).trim() : "";
    check(!!btn && /Mark watched/.test(label), "the watched control is on the lesson page (" + label + ")");
    if (btn) {
      await btn.click();
      await page.waitForTimeout(800);
      const after = await page.evaluate(() => {
        const b = document.querySelector("[data-act='toggleDone']");
        return {
          label: b ? b.textContent.trim() : "(gone)",
          stored: (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").lessons || {})["math110.0.0"],
        };
      });
      check(!!after.stored && after.stored.done === true, "marking watched is recorded");
      check(/Unmark watched/.test(after.label),
        "and the page repaints to show it — foreground render still runs (" + after.label + ")");
    }
    await ctx.close();
  }

  // The rejection latch must stop the doomed automatic push and nothing else.
  // Getting this wrong in the other direction — latching a device off sync
  // permanently — would be worse than the loop it prevents.
  // T-074: opening the app freezes each due lecture's scheduledFor during the first render. A render
  // is a read: with activity to freeze and a token, sitting on the page arms no push.
  console.log("The schedule freeze at boot arms no push (T-074):");
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await ctx.clock.setFixedTime(new Date("2026-11-01T12:00:00Z"));
    await ctx.addInitScript(() => {
      localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
      if (!localStorage.getItem("darhikmah_v1"))
        localStorage.setItem("darhikmah_v1", JSON.stringify({ lessons: { "math110.0.0": { done: true, doneAt: "2026-10-16", notes: "", checks: [] } }, studyDays: ["2026-10-16"] }));
    });
    const page = await ctx.newPage();
    let puts = 0;
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from("{}").toString("base64") }) });
      }
      puts++;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    await page.goto(URL + "/__test", { waitUntil: "load" });
    await page.waitForTimeout(6000);
    const frozen = await page.evaluate(() => Object.values(window.__brickfordTest.syncPayload().state.lessons).filter(l => l && l.scheduledFor).length);
    check(frozen > 0, "the freeze ran (" + frozen + " lectures with scheduledFor in what a push would carry)");
    check(puts === 0, "and it armed no push: nothing was PUT in 6s on a page nobody touched (" + puts + ")");
    await ctx.close();
  }

  // T-079: Today with the owed banner on screen, a token, and three forced renders: a render is a read, so
  // nothing is written to storage and nothing is PUT.
  console.log("The owed banner on Today writes nothing and arms no push (T-079):");
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await ctx.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
    await ctx.addInitScript(() => {
      localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
      // T-084: 5-29 Nov owe no maths now, so a first activity on 25 Nov left four owed rows; 22 Nov owes seven.
      if (!localStorage.getItem("darhikmah_v1")) localStorage.setItem("darhikmah_v1", JSON.stringify({ studyDays: ["2026-11-22"] }));
      window.__stateWrites = 0;
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === "darhikmah_v1") window.__stateWrites++; return set.call(this, k, v); };
    });
    const page = await ctx.newPage();
    let puts = 0;
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ sha: "stubsha", content: Buffer.from("{}").toString("base64") }) });
      puts++;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    await page.goto(URL + "/__test", { waitUntil: "load" });
    await page.evaluate(() => { location.hash = "#/"; });
    // T-083 #2: the owed rows sit in Today's one closed "N owed" row now, so they are in the page, not on screen.
    await page.waitForSelector("#view [data-owed]", { state: "attached" });
    const w0 = await page.evaluate(() => window.__stateWrites);
    for (let i = 0; i < 3; i++) await page.evaluate(() => window.__brickfordTest.render());
    await page.waitForTimeout(6000);
    const r = await page.evaluate(() => ({ rows: document.querySelectorAll("#view [data-owed]").length, w: window.__stateWrites }));
    check(r.rows > 5, "the banner is on Today (" + r.rows + " owed rows)");
    check(r.w - w0 === 0 && puts === 0, "and drawing it (boot and three forced renders) wrote nothing and PUT nothing in 6s (" + (r.w - w0) + " writes, " + puts + " PUTs)");
    await ctx.close();
  }

  console.log("A rejected token latches the automatic push, and only that:");
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness"));
    const page = await ctx.newPage();
    let puts = 0, putOk = false;
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from("{}").toString("base64") }) });
      }
      puts++;
      return putOk
        ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) })
        : route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify(REJECT) });
    });
    const storedError = () => page.evaluate(() =>
      (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").settings || {}).syncError);

    await page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
    await page.waitForTimeout(500);
    await page.click("[data-act='toggleDone']");
    await page.waitForTimeout(6000);
    const e1 = await storedError();
    check(!!e1 && e1.fatal === true, "a rejected token is recorded as fatal");
    const first = puts;
    check(first >= 1, "the first automatic push was attempted (" + first + ")");

    await page.click("[data-act='toggleDone']"); await page.waitForTimeout(6000);
    await page.click("[data-act='toggleDone']"); await page.waitForTimeout(6000);
    check(puts === first, "latched — further saves armed no push (still " + puts + ")");

    putOk = true;
    await page.goto(URL + "/sync", { waitUntil: "load" });
    await page.waitForTimeout(400);
    await page.click("[data-act='syncPush']");
    await page.waitForTimeout(1500);
    check(puts > first, "a manual push still runs while latched — it is not a lockout");
    check(!(await storedError()), "a success clears the error, lifting the latch");

    const before = puts;
    // T-043: lecture 2 is locked behind lecture 1's quiz now (no Mark watched
    // on a locked page), so the save that proves the push resumed is made on
    // lecture 1 — any save arms the push; which lecture it is was never the point.
    await page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
    await page.waitForTimeout(400);
    await page.click("[data-act='toggleDone']");
    await page.waitForTimeout(6000);
    check(puts > before, "automatic push resumes once sync works again");
    await ctx.close();
  }

  // The navy switch (T-024) is per device. A pull must never import another
  // device's theme or its themeNavyOnce marker: if it did, a stored "light"
  // left by the old default would become a kept "pick" here and the one-time
  // switch would be lost for good. The remote below carries both.
  console.log("A pull never carries the theme or the navy-switch marker between devices:");
  await acrossReload({ label: "a pull, a save, a reload: still navy", check, fail: why => check(false, why) }, async (check, reload) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", colorScheme: "light" });
    await ctx.addInitScript(() => {
      localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
      if (!localStorage.getItem("darhikmah_v1"))
        localStorage.setItem("darhikmah_v1", JSON.stringify({ settings: { theme: "light" } }));
    });
    const page = await ctx.newPage();
    const remote = { v: 1, device: "other-device", state: { settings: { theme: "parchment", themeNavyOnce: true } }, ledgers: {} };
    let pushed = null;
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from(JSON.stringify(remote)).toString("base64") }) });
      }
      try { pushed = JSON.parse(Buffer.from(JSON.parse(route.request().postData()).content, "base64").toString()); } catch (e) {}
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    const stored = () => page.evaluate(() => (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").settings) || {});

    await page.goto(URL + "/sync", { waitUntil: "load" });
    await page.waitForTimeout(400);
    await page.click("[data-act='syncPull']");
    await page.waitForTimeout(1200);
    await page.click("[data-act='syncPush']");
    await page.waitForTimeout(1500);
    // An ordinary save, so whatever the pull left in memory reaches storage.
    await page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
    await page.waitForTimeout(400);
    await page.click("[data-act='toggleDone']");
    await page.waitForTimeout(400);
    const s = await stored();
    check(s.theme === undefined && s.themeNavyOnce === true,
      "after a pull and a save, this device's theme is its own navy switch, not the remote's (" + JSON.stringify({ theme: s.theme, mark: s.themeNavyOnce }) + ")");
    const st = pushed && pushed.state && pushed.state.settings;
    check(!!st, "the push was captured");
    check(!!st && !("themeNavyOnce" in st) && st.theme === undefined,
      "the pushed settings carry no marker and no theme (" + JSON.stringify(st) + ")");
    await reload(page, { waitUntil: "load" });
    await page.waitForTimeout(400);
    const dt = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    check(dt === "light", "after a reload the device still has no pick of its own and opens on paper (T-092; data-theme " + dt + ")");
    await ctx.close();
  });
  await acrossReload({ label: "a pull, a save, a reload: a picked Light kept", check, fail: why => check(false, why) }, async (check, reload) => {

    // And the other way round: an explicit pick (Light, with the marker) must
    // survive a pull from a real remote, whose settings carry a theme and NO
    // marker (syncPayload never sends it). A pull that copied the remote's
    // marker would clear it here, and the next load would switch Light to navy.
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", colorScheme: "light" });
    await ctx2.addInitScript(() => {
      localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
      if (!localStorage.getItem("darhikmah_v1"))
        localStorage.setItem("darhikmah_v1", JSON.stringify({ settings: { theme: "light", themeNavyOnce: true } }));
    });
    const page2 = await ctx2.newPage();
    const real = { v: 1, device: "other-device", state: { settings: { theme: "parchment", dailyStart: "08:00", streakFrom: null } }, ledgers: {} };
    await page2.route("https://api.github.com/**", route => route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from(JSON.stringify(real)).toString("base64") }) })
      : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) }));
    await page2.goto(URL + "/sync", { waitUntil: "load" });
    await page2.waitForTimeout(400);
    await page2.click("[data-act='syncPull']");
    await page2.waitForTimeout(1200);
    await page2.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
    await page2.waitForTimeout(400);
    await page2.click("[data-act='toggleDone']");
    await page2.waitForTimeout(400);
    await reload(page2, { waitUntil: "load" });
    await page2.waitForTimeout(400);
    const s2 = await page2.evaluate(() => (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").settings) || {});
    const dt2 = await page2.evaluate(() => document.documentElement.getAttribute("data-theme"));
    check(s2.theme === "light" && s2.themeNavyOnce === true && dt2 === "light",
      "a picked Light survives a pull from a real remote, a save and a reload (" +
      JSON.stringify({ theme: s2.theme, mark: s2.themeNavyOnce, dataTheme: dt2 }) + ")");
    await ctx2.close();
  });

  // T-028: a recording stays on the device that made it. A Chromium with a
  // fake microphone (--use-fake-ui-for-media-stream grants the prompt,
  // --use-fake-device-for-media-stream supplies the device; on this file://
  // page getUserMedia, MediaRecorder and IndexedDB all work, so no server)
  // records a story on /practice. The clip must be in IndexedDB — so its
  // absence from the push means something — and every push captured (the
  // manual one, and the automatic one the rep arms if it fires first) must carry the rep exactly as
  // the hand form logs it and no audio: no data: URL, no base64, no object URL,
  // nothing of brickford_audio, no Blob field, and no state key syncPayload
  // does not already send. The clock is pinned to a study day (Tue 20 Oct
  // 2026), so the rep is owed and logged whatever day this runs.
  console.log("A recording stays on the device — the push carries the rep, never the audio:");
  {
    const mic = plainText(await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }));
    const ctx = await mic.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
    await ctx.clock.setFixedTime(new Date("2026-10-20T12:00:00Z"));
    await ctx.addInitScript(() => localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness"));
    const page = await ctx.newPage();
    const pushes = [], uploads = [];
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET")
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from("{}").toString("base64") }) });
      // T-046 v2: since the owner's 15 Nov decision the clip itself is uploaded to the private
      // repo's audio/ folder (a file of its own, never the state). Those PUTs are counted apart
      // and checked below; every PUT of anything else is a push and is read as before.
      if (/\/contents\/audio\//.test(route.request().url())) {
        uploads.push(route.request().url());
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ content: { sha: "audiosha" } }) });
      }
      try { pushes.push(Buffer.from(JSON.parse(route.request().postData()).content, "base64").toString()); } catch (e) { pushes.push("(unreadable push)"); }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    const SENT = ["anchors", "concepts", "diag", "electives", "gates", "labs", "lessons", "problems", "psets", "quizAttempts", "quizMisses",
      "reps", "review", "settings", "studyDays", "treasury", "weeks"].join(",");
    const AUDIO = /data:audio|;base64,|blob:|brickford_audio|"(audio|blob|clip|chunks?)"\s*:/i;
    try {
      await page.goto(URL + "/practice", { waitUntil: "load" });
      await page.waitForSelector("#view [data-ptab=story]");
      await page.click("#view [data-ptab=story]");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => /^0:0[1-9]/.test(((document.querySelector("#view .pr-time") || {}).textContent || "").trim()), null, { timeout: 8000 });
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 1, null, { timeout: 8000 });
      const clip = await page.evaluate(() => new Promise(res => {
        const q = indexedDB.open("brickford_audio");
        q.onerror = () => res(null);
        q.onsuccess = () => { const g = q.result.transaction("clips").objectStore("clips").getAll();
          g.onsuccess = () => { q.result.close(); res(g.result.map(v => ({ size: v.blob ? v.blob.size : 0, seconds: v.seconds }))); }; };
      }));
      check(!!clip && clip.length === 1 && clip[0].size > 0, "the clip is in IndexedDB brickford_audio (" + JSON.stringify(clip) + ")");
      await page.goto(URL + "/sync", { waitUntil: "load" });
      await page.waitForSelector("[data-act='syncPush']");
      const n0 = pushes.length;
      await page.click("[data-act='syncPush']");
      for (const t0 = Date.now(); pushes.length === n0 && Date.now() - t0 < 8000;) await page.waitForTimeout(100);
      const parsed = pushes.map(p => { try { return JSON.parse(p); } catch (e) { return null; } });
      const withRep = parsed.filter(p => p && p.state && ((p.state.reps || {}).story || []).length === 1);
      check(pushes.length > n0 && withRep.length >= 1, "a push carried the recorded rep (" + pushes.length + " push(es), " + withRep.length + " with the rep)");
      const rep = withRep.length ? withRep[withRep.length - 1].state.reps.story[0] : null;
      check(!!rep && Object.keys(rep).join(",") === "date,seconds,takes,from" && rep.date === "2026-10-20" && !!clip && rep.seconds === clip[0].seconds,
        "the pushed rep is the hand form's shape, { date, seconds, takes, from }, with the clip's seconds (" + JSON.stringify(rep) + ")");
      const audio = pushes.map((p, i) => { const m = AUDIO.exec(p); return m ? "push " + (i + 1) + ": \"" + p.slice(Math.max(0, m.index - 30), m.index + 40) + "\"" : null; }).filter(Boolean);
      check(audio.length === 0, "no push carries audio or brickford_audio data" + (audio.length ? " — " + audio.join(" | ") : " (" + pushes.length + " push(es) read)"));
      const keys = parsed.map(p => p && p.state ? Object.keys(p.state).sort().join(",") : "(none)").filter(k => k !== SENT);
      check(parsed.length > 0 && keys.length === 0, "every push's state has exactly the keys syncPayload sends" + (keys.length ? " — got " + keys[0] : ""));
      check(uploads.length === 1 && /^https:\/\/api\.github\.com\/repos\/Nexline1\/brickford-private\/contents\/audio\/2026-10-20-1\.webm$/.test(uploads[0]),
        "the audio itself went once to the private repo's audio/ as a file of its own (T-046 v2): " + JSON.stringify(uploads));
    } catch (e) { check(false, "the recording half ran to its end without a harness error — " + e.message.split("\n")[0]); }
    await ctx.close();
    await mic.close();
  }

  // T-046: a transcript stays on the device too. The same recording on the
  // laptop (1280, a fine pointer), then Download, with the pinned library URL
  // answered by a stub module whose pipeline() returns a canned transcript (no
  // network: the harness serves it, and --allow-file-access-from-files lets
  // this file:// page make the module Worker). The transcript must be on the
  // clip's IndexedDB record — so its absence from every PUT means something —
  // and no PUT (the state pushes and the audio upload alike) may carry any of
  // its text, a "transcript" or "chunks" field, or the device's transcription
  // answer (settings in a push are theme, dailyStart and streakFrom only).
  console.log("A transcript stays on the device — no push carries its text (T-046):");
  {
    const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0";
    const CHUNKS = [{ text: " I drew arrows on a napkin, king minus man plus woman.", timestamp: [0, 3.1] },
                    { text: " She said it back better than I had.", timestamp: [3.1, 5.6] }];
    const TEXT = CHUNKS.map(c => c.text).join("");
    const STUB = "export async function pipeline() { return async function () { return " + JSON.stringify({ text: TEXT, chunks: CHUNKS }) + "; }; }";
    const mic = plainText(await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--allow-file-access-from-files"] }));
    const ctx = await mic.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
    await ctx.clock.setFixedTime(new Date("2026-10-20T12:00:00Z"));
    await ctx.addInitScript(() => localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness"));
    const pushes = [], puts = [];
    await ctx.route(/^https?:/, r => r.abort());
    await ctx.route(u => u.href === LIB, r => r.fulfill({ status: 200, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: STUB }));
    await ctx.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET")
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from("{}").toString("base64") }) });
      let body = "(unreadable put)";
      try { body = Buffer.from(JSON.parse(route.request().postData()).content, "base64").toString("latin1"); } catch (e) { /* kept as unreadable */ }
      puts.push({ url: route.request().url(), body });
      if (!/\/contents\/audio\//.test(route.request().url())) pushes.push(body);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    const page = await ctx.newPage();
    try {
      await page.goto(URL + "/practice", { waitUntil: "load" });
      await page.waitForSelector("#view [data-ptab=story]");
      await page.click("#view [data-ptab=story]");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => /^0:0[1-9]/.test(((document.querySelector("#view .pr-time") || {}).textContent || "").trim()), null, { timeout: 8000 });
      await page.click("#view .pr-rec");
      await page.waitForSelector("#view .pr-ask [data-tx=yes]", { timeout: 8000 });
      await page.click("#view .pr-ask [data-tx=yes]");
      await page.waitForFunction(() => !!document.querySelector("#view .pr-clip details.pr-tx"), null, { timeout: 15000 });
      const stored = await page.evaluate(() => new Promise(res => {
        const q = indexedDB.open("brickford_audio");
        q.onerror = () => res(null);
        q.onsuccess = () => { const g = q.result.transaction("clips").objectStore("clips").getAll();
          g.onsuccess = () => { q.result.close(); res(g.result.map(v => (v.transcript || {}).text || null)); }; };
      }));
      check(!!stored && stored.length === 1 && stored[0] === TEXT, "the transcript is on the clip's IndexedDB record (" + JSON.stringify(stored) + ")");
      await page.goto(URL + "/sync", { waitUntil: "load" });
      await page.waitForSelector("[data-act='syncPush']");
      const n0 = pushes.length;
      await page.click("[data-act='syncPush']");
      for (const t0 = Date.now(); pushes.length === n0 && Date.now() - t0 < 8000;) await page.waitForTimeout(100);
      const parsed = pushes.map(p => { try { return JSON.parse(p); } catch (e) { return null; } });
      check(pushes.length > n0 && parsed.some(p => p && p.state && ((p.state.reps || {}).story || []).length === 1),
        "a push carried the recorded rep (" + pushes.length + " push(es))");
      const words = ["king minus man plus woman", "arrows on a napkin", "better than I had"];
      const leaks = puts.map((p, i) => { const w = words.find(x => p.body.includes(x)) || (/"(transcript|chunks|transcribe)"\s*:/.exec(p.body) || [])[0];
        return w ? "PUT " + (i + 1) + " " + p.url.split("/contents/")[1] + ": " + w : null; }).filter(Boolean);
      check(leaks.length === 0 && puts.some(p => /\/contents\/audio\//.test(p.url)), "no PUT — " + pushes.length + " push(es) and the audio upload — carries the transcript's text, a transcript or chunks field, or the transcription setting" +
        (leaks.length ? " — " + leaks.join(" | ") : " (" + puts.length + " PUT(s) read)"));
      check(puts.every(p => p.url.startsWith("https://api.github.com/repos/Nexline1/brickford-private/contents/")), "every PUT went to the private repo (" + puts.map(p => p.url.split("/contents/")[1]).join(", ") + ")");
      const extra = parsed.filter(p => p && p.state && Object.keys(p.state.settings || {}).some(k => !["theme", "dailyStart", "streakFrom"].includes(k)));
      check(parsed.length > 0 && extra.length === 0, "every push's settings are theme, dailyStart and streakFrom only" +
        (extra.length ? " — got " + Object.keys(extra[0].state.settings).join(",") : ""));
    } catch (e) { check(false, "the transcript half ran to its end without a harness error — " + e.message.split("\n")[0]); }
    await ctx.close();
    await mic.close();
  }

  // T-028 review 1: a repaint nobody asked for must not destroy the Practice
  // page's media either. The remote here has something new on every GET (a
  // bank entry "from the laptop"), so every push merges and then calls
  // render({ background: true }) — the toast "Pushed — N changes merged in"
  // is raised in the same task, so it is the proof the repaint was asked for.
  // (1) One of your recordings playing when it lands: the <audio> must be the
  // same element, still attached, still playing. (2) A recording in progress
  // when it lands: the record button must be the same element, still
  // recording, still holding the focus — and the recording then finishes.
  console.log("A background repaint leaves a playing recording and a recording in progress alone:");
  {
    const mic = plainText(await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }));
    const busyCtx = async init => {
      const ctx = await mic.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
      await ctx.clock.setFixedTime(new Date("2026-10-20T12:00:00Z"));
      await ctx.addInitScript(() => localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness"));
      if (init) await ctx.addInitScript(init);
      const page = await ctx.newPage();
      let gets = 0;
      await page.route("https://api.github.com/**", route => {
        if (route.request().method() === "GET") {
          gets++;
          const remote = { v: 1, device: "laptop", state: { reps: { bank: [{ date: "2026-10-1" + (gets % 10), what: "from the laptop " + gets, why: "" }] } }, ledgers: {} };
          return route.fulfill({ status: 200, contentType: "application/json",
            body: JSON.stringify({ sha: "s" + gets, content: Buffer.from(JSON.stringify(remote)).toString("base64") }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "n" + gets } }) });
      });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(URL + "/practice", { waitUntil: "load" });
      await page.waitForSelector("#view [data-ptab=story]");
      await page.click("#view [data-ptab=story]");
      return { ctx, page, errors };
    };
    const timer = (page, re, ms) => page.waitForFunction(re => new RegExp(re).test(((document.querySelector("#view .pr-time") || {}).textContent || "").trim()), re, { timeout: ms || 12000 });
    // Proof a background repaint was asked for: the push's merge toast, raised
    // in the same task as render({ background: true }), after `n` was seen.
    const mergedPush = async page => {
      await page.evaluate(() => { const t = document.querySelector("#toast"); window.__toastSeen = []; new MutationObserver(() => window.__toastSeen.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
      return page.waitForFunction(() => window.__toastSeen.some(x => /merged in/.test(x)), null, { timeout: 12000 }).then(() => true, () => false);
    };
    try {
      const { ctx, page, errors } = await busyCtx();
      await page.click("#view .pr-rec");
      await timer(page, "^0:08 ");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 1, null, { timeout: 8000 });
      // The save armed a push about 4s out; play the recording before it lands.
      await page.click("#view .pr-clip .pr-play");
      await page.waitForFunction(() => { const a = document.querySelector("#view .pr-clip audio"); return a && !a.paused; }, null, { timeout: 4000 });
      await page.evaluate(() => { window.__a = document.querySelector("#view .pr-clip audio"); });
      const asked = await mergedPush(page);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const a = await page.evaluate(() => ({ attached: window.__a.isConnected, same: document.querySelector("#view .pr-clip audio") === window.__a,
        playing: !window.__a.paused && !window.__a.ended, t: +window.__a.currentTime.toFixed(2) }));
      check(asked, "(1) a push merged in the laptop's entry and asked for a background repaint while the recording played");
      check(asked && a.attached && a.same && a.playing, "(1) the playing <audio> is the same element, attached and still playing after it (" + JSON.stringify(a) + ")");
      check(errors.length === 0, "(1) no page errors" + (errors.length ? " — " + errors.join(" | ") : ""));
      await ctx.close();
    } catch (e) { check(false, "(1) ran to its end without a harness error — " + e.message.split("\n")[0]); }
    try {
      const { ctx, page, errors } = await busyCtx();
      await page.click("#view .pr-rec");
      await timer(page, "^0:01 ");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 1, null, { timeout: 8000 });
      // The save armed a push about 4s out; start the next recording, from
      // the keyboard, before it lands.
      await page.focus("#view .pr-rec");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelector("#view .pr-rec").getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
      await page.evaluate(() => { window.__b = document.querySelector("#view .pr-rec"); });
      const asked = await mergedPush(page);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const b = await page.evaluate(() => ({ attached: window.__b.isConnected, same: document.querySelector("#view .pr-rec") === window.__b,
        recording: window.__b.getAttribute("aria-pressed") === "true", focus: document.activeElement === window.__b,
        time: document.querySelector("#view .pr-time").textContent }));
      check(asked, "(2) a push merged in the laptop's entry and asked for a background repaint while recording");
      check(asked && b.attached && b.same && b.recording && b.focus, "(2) the record button is the same element, still recording and still focused after it (" + JSON.stringify(b) + ")");
      await page.keyboard.press("Enter");
      const two = await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 2, null, { timeout: 8000 }).then(() => true, () => false);
      check(two, "(2) Enter then stops it and the second recording is kept (2 in the list)");
      check(errors.length === 0, "(2) no page errors" + (errors.length ? " — " + errors.join(" | ") : ""));
      await ctx.close();
    } catch (e) { check(false, "(2) ran to its end without a harness error — " + e.message.split("\n")[0]); }

    // Review 2: deferred, not lost. What the view says against what is stored:
    // the "N logged" pill under the list, and the reps in localStorage.
    const shown = page => page.evaluate(() => {
      const r = JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").reps || {};
      const m = /(\d+) logged/.exec(((document.querySelector("#view .pr-log .pill") || {}).textContent || ""));
      return { view: m ? +m[1] : null, stored: ["bank", "story", "humor", "review"].reduce((n, k) => n + (r[k] || []).length, 0) };
    });
    const caughtUp = page => page.waitForFunction(() => {
      const r = JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").reps || {};
      const m = /(\d+) logged/.exec(((document.querySelector("#view .pr-log .pill") || {}).textContent || ""));
      return !!m && +m[1] === ["bank", "story", "humor", "review"].reduce((n, k) => n + (r[k] || []).length, 0);
    }, null, { timeout: 6000 }).then(() => true, () => false);
    // (3) A clip paused part-way when the repaint is asked for: the <audio> is
    // the same element at the same place. (4) Played on to its end: the
    // repaint that was skipped runs, and the view shows the merged count.
    try {
      const { ctx, page, errors } = await busyCtx();
      await page.click("#view .pr-rec");
      await timer(page, "^0:08 ");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 1, null, { timeout: 8000 });
      await page.click("#view .pr-clip .pr-play");
      await page.waitForFunction(() => { const a = document.querySelector("#view .pr-clip audio"); return a && a.currentTime > 1.5; }, null, { timeout: 6000 });
      await page.click("#view .pr-clip .pr-play");                 // the same button pauses
      await page.waitForFunction(() => document.querySelector("#view .pr-clip audio").paused, null, { timeout: 4000 });
      const t0 = await page.evaluate(() => { window.__a = document.querySelector("#view .pr-clip audio"); return window.__a.currentTime; });
      const asked = await mergedPush(page);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const a = await page.evaluate(() => ({ attached: window.__a.isConnected, same: document.querySelector("#view .pr-clip audio") === window.__a,
        paused: window.__a.paused, t: window.__a.currentTime }));
      const gap = await shown(page);
      check(asked, "(3) a push merged in the laptop's entry and asked for a background repaint while the clip was paused part-way");
      check(asked && a.attached && a.same && a.paused && Math.abs(a.t - t0) < 0.01,
        "(3) the paused <audio> is the same element, attached, at the same place (" + JSON.stringify(Object.assign({ t0: +t0.toFixed(3) }, a, { t: +a.t.toFixed(3) })) + "; the view says " + gap.view + " logged, storage holds " + gap.stored + ")");
      await page.click("#view .pr-clip .pr-play");                 // play on
      const ended = await page.waitForFunction(() => window.__a.ended, null, { timeout: 15000 }).then(() => true, () => false);
      const up = await caughtUp(page), now = await shown(page);
      check(ended && up, "(4) played to its end, the skipped repaint runs: the view says " + now.view + " logged, storage holds " + now.stored);
      check(errors.length === 0, "(3)(4) no page errors" + (errors.length ? " — " + errors.join(" | ") : ""));
      await ctx.close();
    } catch (e) { check(false, "(3)(4) ran to its end without a harness error — " + e.message.split("\n")[0]); }
    // (5) The microphone prompt open (held a minute) when the repaint is asked
    // for, and then cancelled: the view catches up.
    try {
      const { ctx, page, errors } = await busyCtx(() => {
        if (window.top !== window || !navigator.mediaDevices) return;
        const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async c => { if (window.__gumDelay) await new Promise(r => setTimeout(r, window.__gumDelay)); return g(c); };
      });
      await page.click("#view .pr-rec");
      await timer(page, "^0:01 ");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 1, null, { timeout: 8000 });
      await page.evaluate(() => { window.__gumDelay = 60000; });
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelector("#view .pr-rec").getAttribute("aria-busy") === "true", null, { timeout: 4000 });
      const asked = await mergedPush(page);
      const gap = await shown(page);
      check(asked && gap.view !== null && gap.view < gap.stored,
        "(5) a push merged in the laptop's entry while the prompt was open, and the repaint waited (the view says " + gap.view + " logged, storage holds " + gap.stored + ")");
      await page.click("#view .pr-rec");                          // cancel the start
      const up = await caughtUp(page), now = await shown(page);
      check(up, "(5) the prompt cancelled, the view catches up: " + now.view + " logged, storage holds " + now.stored);
      check(errors.length === 0, "(5) no page errors" + (errors.length ? " — " + errors.join(" | ") : ""));
      await ctx.close();
    } catch (e) { check(false, "(5) ran to its end without a harness error — " + e.message.split("\n")[0]); }
    // (6) Review 3, under reduced motion (every context here asks for it, so
    // a render replaces #view synchronously): the prompt open, a repaint
    // skipped, then the reader picks Humour — exactly one tab is pressed, and
    // it is Humour, with Humour's recorder on screen, once the view has caught
    // up. (7) The same state, then the reader leaves /practice: the view is
    // swapped exactly once (the router's render), not twice.
    const gumDelay = () => {
      if (window.top !== window || !navigator.mediaDevices) return;
      const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async c => { if (window.__gumDelay) await new Promise(r => setTimeout(r, window.__gumDelay)); return g(c); };
    };
    const promptSkipped = async page => {
      await page.click("#view .pr-rec");
      await timer(page, "^0:01 ");
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelectorAll("#view .pr-clip").length === 1, null, { timeout: 8000 });
      await page.evaluate(() => { window.__gumDelay = 60000; });
      await page.click("#view .pr-rec");
      await page.waitForFunction(() => document.querySelector("#view .pr-rec").getAttribute("aria-busy") === "true", null, { timeout: 4000 });
      const asked = await mergedPush(page), gap = await shown(page);
      return asked && gap.view !== null && gap.view < gap.stored;
    };
    // A queued task and two frames: whatever the app queued before this ran.
    const drained = page => page.evaluate(() => new Promise(r => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 0)));
    try {
      const { ctx, page, errors } = await busyCtx(gumDelay);
      const skipped = await promptSkipped(page);
      await page.click("#view [data-ptab=humor]");
      const up = await caughtUp(page);
      await drained(page);
      const t = await page.evaluate(() => ({ pressed: [...document.querySelectorAll("#view [data-ptab]")].filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.dataset.ptab),
        recorder: (document.querySelector("#view .pr-rec") || { dataset: {} }).dataset.kind || null, reduce: matchMedia("(prefers-reduced-motion: reduce)").matches }));
      check(skipped, "(6) reduced motion: the prompt open, a merged push, and the repaint waited");
      check(skipped && up && t.reduce && t.pressed.length === 1 && t.pressed[0] === "humor" && t.recorder === "humor",
        "(6) reduced motion: picking Humour then leaves exactly one tab pressed, Humour, with Humour's recorder on screen and the view caught up (" + JSON.stringify(Object.assign({ caughtUp: up }, t)) + ")");
      check(errors.length === 0, "(6) no page errors" + (errors.length ? " — " + errors.join(" | ") : ""));
      await ctx.close();
    } catch (e) { check(false, "(6) ran to its end without a harness error — " + e.message.split("\n")[0]); }
    try {
      const { ctx, page, errors } = await busyCtx(gumDelay);
      const skipped = await promptSkipped(page);
      await page.evaluate(() => { const v = document.querySelector("#view"); window.__swaps = 0;
        new MutationObserver(ms => { window.__swaps += ms.filter(m => m.target === v && m.addedNodes.length).length; }).observe(v, { childList: true }); });
      await page.evaluate(() => { location.hash = "#/"; });
      await page.waitForFunction(() => location.hash === "#/" && !document.querySelector("#view .pr-seg") && !!document.querySelector("#view > *"), null, { timeout: 6000 });
      await drained(page);
      const swaps = await page.evaluate(() => window.__swaps);
      check(skipped && swaps === 1, "(7) reduced motion: leaving /practice with the prompt open and a repaint waiting swaps the view once (" + swaps + " swap(s))");
      check(errors.length === 0, "(7) no page errors" + (errors.length ? " — " + errors.join(" | ") : ""));
      await ctx.close();
    } catch (e) { check(false, "(7) ran to its end without a harness error — " + e.message.split("\n")[0]); }
    await mic.close();
  }

  // T-043 (loop/specs/T-043-lecture-quiz-gate/spec.md): the lecture quiz
  // pass is carried apart from the "further along" rule. Device A here; the
  // remote is device B. Every date comes from the app's QUIZ_GATE_FROM
  // (review r1): G-1 is before the gate, G+n after it, the clock at G+5.
  //  (k0) A passed, B's copy is further along (verified) with no quiz: the
  //       pass survives B winning.
  //  (k1) both passed: passedAt/at from the earlier pass; firstTry, total
  //       and attempts together from the better sitting — never mixed.
  //  (k2) only B passed: after the pull the lock on the next lecture lifts
  //       and the dashboard's next action moves on with it.
  //  (k3) both watched: the earliest doneAt and firstDoneAt stand, so a
  //       lecture first watched before the gate stays grandfathered.
  console.log("A quiz pass survives the merge, and the lock and the dashboard follow it (T-043):");
  {
    const probe = await browser.newContext();
    const pp = await probe.newPage();
    await pp.goto(URL + "/__test", { waitUntil: "load" });
    await pp.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
    const G = await pp.evaluate(() => window.__brickfordTest.QUIZ_GATE_FROM);
    await probe.close();
    // The plan's own dates, walked with an empty state and the clock the day
    // before the start (nothing re-anchored): only a lecture planned on or
    // after the gate can lock the next one (owner, 2026-10-15). So the
    // lecture whose pass unlocks its successor (K2), and the SPCH one whose
    // merged date grandfathers it (K4), are each the first in their course
    // planned on or after the gate.
    const pc = await browser.newContext({ timezoneId: "UTC" });
    const ppc = await pc.newPage();
    await pc.clock.setFixedTime(new Date("2026-10-04T12:00:00Z"));
    await ppc.goto(URL + "/__test", { waitUntil: "load" });
    await ppc.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
    const firstAfter = await ppc.evaluate(G => {
      const T = window.__brickfordTest, D = window.DAR, dates = {};
      const d = new Date(D.START_DATE + "T00:00:00Z");
      for (let i = 0; i < 500; i++, d.setUTCDate(d.getUTCDate() + 1)) {
        const iso = d.toISOString().slice(0, 10);
        T.scheduledFor(iso).forEach(it => { if (!it.pseudo) { const k = it.cid + "." + it.ui + "." + it.li; if (!dates[k]) dates[k] = iso; } });
      }
      const pick = cid => { const f = []; D.COURSES.find(c => c.id === cid).units.forEach((u, ui) => u.lessons.forEach((_, li) => f.push(cid + "." + ui + "." + li)));
        const j = f.findIndex(k => (dates[k] || "9999") >= G); return { k: f[j], next: f[j + 1] }; };
      return { m: pick("math120"), s: pick("spch100"), dates };
    }, G);
    await pc.close();
    const route = k => "/lesson/" + k.split(".").join("/");
    const day = n => { const d = new Date(G + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
    await ctx.clock.setFixedTime(new Date(day(5) + "T12:00:00Z"));
    const Q = (passedAt, firstTry, total, attempts) => ({ passedAt, at: passedAt + "T10:00:00.000Z", firstTry, total, attempts: attempts == null ? total + 1 : attempts });
    const K0 = "math120.0.0", K1 = "math120.0.1", K1B = "math110.0.1", K2 = firstAfter.m.k, K3 = "math130.0.0", K4 = firstAfter.s.k;
    const W = (doneAt, more) => Object.assign({ done: true, doneAt, notes: "", checks: [] }, more || {});
    const local = { lessons: {
      [K0]: W(day(1), { quiz: Q(day(3), 1, 2) }),
      [K1]: W(day(1), { quiz: Q(day(1), 3, 3, 3) }),
      [K1B]: W(day(1), { quiz: Q(day(3), 2, 2, 2) }),
      [K2]: W(day(4)),
      [K3]: W(day(1), { firstDoneAt: day(-1) }),
      [K4]: W(day(2)) } };
    const remote = { v: 1, device: "device-b", ledgers: {}, state: { lessons: {
      [K0]: W(day(1), { verified: true, verifiedAt: day(4), notes: "x".repeat(90), recall: "y".repeat(130), solved: 3, checks: [true, true, true] }),
      [K1]: W(day(1), { quiz: Q(day(3), 5, 8, 9) }),
      [K1B]: W(day(1), { quiz: Q(day(1), 1, 2, 3) }),
      [K2]: W(day(4), { quiz: Q(day(4), 2, 2) }),
      [K3]: W(day(2), { verified: true, verifiedAt: day(2), notes: "x".repeat(90), recall: "y".repeat(130), solved: 3, checks: [true, true, true] }),
      [K4]: W(day(-1)) } } };
    await ctx.addInitScript(s => {
      if (window.top !== window) return;
      localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
      if (!localStorage.getItem("darhikmah_v1")) localStorage.setItem("darhikmah_v1", s);
    }, JSON.stringify(local));
    const page = await ctx.newPage();
    let serve = false;
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET")
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from(JSON.stringify(serve ? remote : {})).toString("base64") }) });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    const stored = () => page.evaluate(() => (JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").lessons) || {});
    const view = async route => {
      await page.goto(URL + route, { waitUntil: "load" });
      await page.waitForSelector("#view > *");
      return page.evaluate(() => ({
        lock: !!document.querySelector("#view .lq-lock"), mark: !!document.querySelector("#view [data-act=toggleDone]"),
        next: (document.querySelector(".card.one.lead a.one-go") || {}).getAttribute ? document.querySelector(".card.one.lead a.one-go").getAttribute("href") : "",
        kind: ((document.querySelector(".card.one.lead .one-kind") || {}).textContent || "").trim() }));
    };
    // Where the dashboard should point, walked here from storage and the
    // summaries' checks (not from the app's lock code): today's first lecture
    // not cleared, then back through the chain of locks in front of it.
    const expectNext = async () => {
      await page.goto(URL + "/__test", { waitUntil: "load" });
      await page.waitForFunction(() => !!window.__brickfordTest, null, { timeout: 10000 });
      await page.evaluate(d => { window.__planDates = d; }, firstAfter.dates);
      return page.evaluate(() => {
      const T = window.__brickfordTest, D = window.DAR, gate = T.QUIZ_GATE_FROM;
      const L = JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").lessons || {};
      const d0 = new Date(), iso = d0.getFullYear() + "-" + String(d0.getMonth() + 1).padStart(2, "0") + "-" + String(d0.getDate()).padStart(2, "0");
      const quiz = k => !!(((D.SUMMARIES || {})[k] || {}).checks || []).length;
      const gf = s0 => !!s0.done && [s0.doneAt, s0.firstDoneAt].filter(Boolean).sort()[0] < gate;
      const passed = s0 => !!(s0.quiz && s0.quiz.passedAt);
      const cleared = k => { const s0 = L[k] || {}; return !!s0.done && (passed(s0) || !quiz(k) || gf(s0)); };
      const blocks = k => { const s0 = L[k] || {}; return (window.__planDates[k] || "9999") >= gate && quiz(k) && !passed(s0) && !gf(s0); };
      const it = T.scheduledFor(iso).filter(x => !x.pseudo).find(x => !cleared(x.cid + "." + x.ui + "." + x.li));
      if (!it) return null;
      const flat = []; D.COURSES.find(c => c.id === it.cid).units.forEach((u, ui) => u.lessons.forEach((_, li) => flat.push(it.cid + "." + ui + "." + li)));
      let i = flat.indexOf(it.cid + "." + it.ui + "." + it.li);
      while (i > 0 && !(L[flat[i]] || {}).done && blocks(flat[i - 1])) i--;
      return "#/lesson/" + flat[i].split(".").join("/");
    }); };
    try {
      const wantBefore = await expectNext();
      const dashBefore = await view("/");
      const lockBefore = await view(route(firstAfter.m.next));
      const k4Before = await view(route(firstAfter.s.next));
      serve = true;
      await page.goto(URL + "/sync", { waitUntil: "load" });
      await page.waitForSelector("[data-act='syncPull']");
      await page.click("[data-act='syncPull']");
      await page.waitForFunction(k => !!(((JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").lessons || {})[k] || {}).quiz), K2, { timeout: 8000 }).catch(() => {});
      const L = await stored();
      const q = k => JSON.stringify((L[k] || {}).quiz || null);
      const sameQ = (k, want) => JSON.stringify((L[k] || {}).quiz || null) === JSON.stringify(want);
      check(!!L[K0] && L[K0].verified === true && sameQ(K0, Q(day(3), 1, 2)),
        "(k0) the pass on this device survives the remote's further-along copy winning (verified " + (L[K0] || {}).verified + ", quiz " + q(K0) + ")");
      check(sameQ(K1, Q(day(1), 3, 3, 3)),
        "(k1) an earlier 3 of 3 here against a later 5 of 8 there: this sitting, whole — no 5 of 3 (" + q(K1) + ")");
      check(sameQ(K1B, { passedAt: day(1), at: day(1) + "T10:00:00.000Z", firstTry: 2, total: 2, attempts: 2 }),
        "(k1) a later 2 of 2 here against an earlier 1 of 2 there: the remote's passedAt and at, this sitting's firstTry, total and attempts (" + q(K1B) + ")");
      check(sameQ(K2, Q(day(4), 2, 2)), "(k2) a pass only the remote had arrives (" + q(K2) + ")");
      check(!!L[K3] && L[K3].verified === true && L[K3].doneAt === day(1) && L[K3].firstDoneAt === day(-1),
        "(k3) the remote's copy wins, and the earliest doneAt and the first-watched date before the gate stand (" + JSON.stringify(L[K3] && { doneAt: L[K3].doneAt, firstDoneAt: L[K3].firstDoneAt, verified: L[K3].verified }) + ")");
      check(!!L[K4] && L[K4].doneAt === day(-1), "(k3) both watched: the earlier doneAt (before the gate) stands (" + (L[K4] || {}).doneAt + ")");
      const lockAfter = await view(route(firstAfter.m.next));
      const k4After = await view(route(firstAfter.s.next));
      const k3Next = await view("/lesson/math130/0/1");
      const dashAfter = await view("/");
      const wantAfter = await expectNext();
      check(lockBefore.lock && !lockBefore.mark && !lockAfter.lock && lockAfter.mark,
        "(k2) " + firstAfter.m.next + " (after " + K2 + ", the first MATH 120 lecture planned from the gate on) is locked before the pull and open after it (before: lock " + lockBefore.lock + ", after: lock " + lockAfter.lock + ", Mark watched " + lockAfter.mark + ")");
      check(k4Before.lock && !k4After.lock && !k3Next.lock,
        "(k3) " + firstAfter.s.next + " (after " + K4 + ") is locked before the pull and open after it (grandfathered by the merged date); MATH 130 lecture 2 stays open (" +
          JSON.stringify({ k4Before: k4Before.lock, k4After: k4After.lock, k3Next: k3Next.lock }) + ")");
      check(!!wantBefore && dashBefore.next === wantBefore && dashAfter.next === wantAfter && (wantBefore !== wantAfter || wantBefore.indexOf("math120") < 0),
        "(k2) the dashboard's next action follows the merged state: " + dashBefore.next + " (" + dashBefore.kind + ") -> " + dashAfter.next + " (" + dashAfter.kind + "); walked here: " +
          wantBefore + " -> " + wantAfter);
    } catch (e) { check(false, "the quiz merge half ran to its end without a harness error — " + e.message.split("\n")[0]); }
    await ctx.close();
  }

  // ---- T-054: Monk Mode stays on the device until T-053 ----
  // loop/specs/T-054-monk-page/spec.md, "Data, and privacy". With MONK_SYNCS
  // false (as shipped): a monk write arms no push (its commit time alone would
  // say when a prayer was ticked); a push carries no `monk` key and none of
  // its text; a pull — even of a remote that has a `monk` — leaves the local
  // monk data exactly as it was. Then the same app with the constant flipped
  // on (a temporary copy of platform/ whose app.js says true, everything else
  // linked to the real files): a pull merges every day, plan and loop by the
  // newer `at`, deletes nothing, and the push carries the result.
  console.log("\nMonk Mode stays on the device (T-054):");
  // This file's check() is (ok, msg); these read (msg, ok, detail) like the other gates.
  const c54 = (msg, ok, detail) => check(ok, msg + (detail ? " — " + detail : ""));
  {
    const MARK = "MONK-PRIVATE-7f3a";
    // T-061: every monk date in this block and the next moved +2 days with day 1 (28 -> 30 Oct), so
    // today is day 1 again and each other date keeps its place around it. The seed stamp and the remote study day stay.
    const at = h => "2026-11-01T" + String(h).padStart(2, "0") + ":00:00.000Z";
    const localMonk = {
      days: { "2026-10-31": { prayers: { fajr: true }, german: true, at: at(5) }, "2026-10-30": { work: 4, at: at(3) } },
      plans: { "2026-11-01": { business: "Ship " + MARK, content: "c", education: "e", at: at(4) } },
      loops: { s1: { text: "seed one", done: false, at: "2026-10-22T00:00:00.000Z" }, mine: { text: "loop " + MARK, done: false, at: at(2) } },
    };
    const remoteMonk = {
      days: { "2026-10-31": { prayers: {}, german: false, at: at(9) }, "2026-10-24": { work: 9, at: at(1) } },
      plans: {}, loops: { theirs: { text: "remote loop", done: false, at: at(1) } },
    };
    const remote = { v: 1, device: "device-b", ledgers: {}, state: { studyDays: ["2026-10-19"], monk: remoteMonk } };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
    await ctx.clock.setFixedTime(new Date("2026-11-01T12:00:00Z"));
    await ctx.addInitScript(m => {
      if (window.top !== window) return;
      localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
      if (!sessionStorage.getItem("seeded")) { localStorage.setItem("darhikmah_v1", JSON.stringify({ studyDays: [], monkStart: "2026-11-01", monk: m })); sessionStorage.setItem("seeded", "1"); }   // T-065: Monk is drawn only once started
    }, localMonk);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const puts = [];
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET")
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "stubsha", content: Buffer.from(JSON.stringify(remote)).toString("base64") }) });
      try { puts.push(Buffer.from(JSON.parse(route.request().postData()).content, "base64").toString()); } catch (e) { puts.push("(unreadable push)"); }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    const st = () => page.evaluate(() => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}"));
    try {
      await page.goto(URL + "/monk", { waitUntil: "load" });
      await page.waitForFunction(() => !!(JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").settings || {}).lastSyncAt, null, { timeout: 8000 });
      const a = await st();
      c54("(m1) the boot pull ran and merged the remote's study day (the pull is real)", (a.studyDays || []).includes("2026-10-19"), JSON.stringify(a.studyDays));
      c54("(m1) a pull of a remote that HAS a monk key leaves local monk data exactly as it was",
        JSON.stringify(a.monk) === JSON.stringify(localMonk), JSON.stringify(a.monk).slice(0, 200));
      await page.waitForSelector("#view [data-mk-pray]");
      const p0 = puts.length;
      await page.click("#view [data-mk-pray]");
      await page.waitForFunction(() => !!((((JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").monk || {}).days || {})["2026-11-01"] || {}).prayers), null, { timeout: 5000 });
      // The automatic push is 4s after a save; 6s is past it. The manual push
      // below is the proof this stub sees a PUT when one is made.
      await page.waitForTimeout(6000);
      c54("(m2) a monk write arms no automatic push (" + (puts.length - p0) + " PUT(s) in 6s after a prayer tick)", puts.length === p0);
      await page.goto(URL + "/sync", { waitUntil: "load" });
      await page.waitForSelector("[data-act='syncPush']");
      const p1 = puts.length;
      await page.click("[data-act='syncPush']");
      for (const t0 = Date.now(); puts.length === p1 && Date.now() - t0 < 8000;) await page.waitForTimeout(100);
      const body = puts[puts.length - 1] || "";
      let parsed = null; try { parsed = JSON.parse(body); } catch (e) {}
      c54("(m3) a manual push was made and read", puts.length > p1 && !!parsed && !!parsed.state, puts.length - p1 + " PUT(s)");
      c54("(m3) the push's state has no monk key", !!parsed && !!parsed.state && !("monk" in parsed.state), parsed && parsed.state ? Object.keys(parsed.state).join(",") : "");
      c54("(m3) and none of the monk text anywhere in it (\"" + MARK + "\", \"remote loop\")", body.length > 0 && !body.includes(MARK) && !body.includes("remote loop"), "");
      // T-065: the one thing of Monk that leaves is its start date. Exactly that key, and a date.
      const monkKeys = parsed && parsed.state ? Object.keys(parsed.state).filter(k => /monk/i.test(k)) : null;
      c54("(m3) only monkStart leaves: of every Monk key in the push's state, exactly monkStart, holding the date 2026-11-01",
        !!monkKeys && monkKeys.join() === "monkStart" && parsed.state.monkStart === "2026-11-01", JSON.stringify(monkKeys));
      const b = await st();
      c54("(m3) after the push merged the remote, local monk still has only its own data (+ today's tick)",
        !!b.monk && JSON.stringify(b.monk.days["2026-10-31"]) === JSON.stringify(localMonk.days["2026-10-31"]) && !b.monk.days["2026-10-24"] && !b.monk.loops.theirs && !!b.monk.loops.mine,
        JSON.stringify(b.monk && Object.keys(b.monk.days)));
      c54("(m) no page errors", errors.length === 0, errors.join(" | "));
    } catch (e) { check(false, "(m) the privacy half ran to its end without a harness error — " + e.message.split("\n")[0]); }
    await ctx.close();
  }
  {
    // The same app with MONK_SYNCS flipped on, in a temporary copy.
    const fs = require("fs"), os = require("os");
    const SRC = path.join(path.resolve(__dirname, ".."), "platform");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bf-monk-syncs-"));
    try {
      for (const e of fs.readdirSync(SRC)) if (e !== "js") fs.symlinkSync(path.join(SRC, e), path.join(dir, e));
      fs.mkdirSync(path.join(dir, "js"));
      for (const e of fs.readdirSync(path.join(SRC, "js"))) if (e !== "app.js") fs.symlinkSync(path.join(SRC, "js", e), path.join(dir, "js", e));
      const app = fs.readFileSync(path.join(SRC, "js/app.js"), "utf8"), FLIP = "const MONK_SYNCS = false;";
      const found = app.split(FLIP).length - 1;
      c54("(f) app.js declares `" + FLIP + "` exactly once, so the flip is real", found === 1, found + " found");
      fs.writeFileSync(path.join(dir, "js/app.js"), app.replace(FLIP, "const MONK_SYNCS = true;"));
      const at = (d, h) => d + "T" + String(h).padStart(2, "0") + ":00:00.000Z";
      const T = "2026-11-01";
      const local = { studyDays: [], monkStart: T, monk: {   // T-065: Monk is drawn only once started
        days: { "2026-10-30": { work: 6, at: at(T, 9) }, "2026-10-31": { work: 2, at: at(T, 1) }, "2026-10-29": { gym: 1, at: at(T, 2) } },
        plans: { "2026-11-02": { business: "mine newer", at: at(T, 8) }, "2026-11-03": { business: "mine older", at: at(T, 1) } },
        loops: { s1: { text: "seed", done: false, at: "2026-10-22T00:00:00.000Z" }, keep: { text: "local done", done: true, at: at(T, 7) }, solo: { text: "local only", done: false, at: at(T, 3) } } } };
      const remoteMonk = {
        days: { "2026-10-30": { work: 1, at: at(T, 3) }, "2026-10-31": { work: 10, at: at(T, 4) }, "2026-10-28": { book: 1, at: at(T, 5) } },
        plans: { "2026-11-02": { business: "theirs older", at: at(T, 2) }, "2026-11-03": { business: "theirs newer", at: at(T, 6) } },
        loops: { s1: { text: "seed", done: true, at: at(T, 6) }, keep: { text: "local done", done: false, at: at(T, 2) }, far: { text: "remote only", done: false, at: at(T, 1) } } };
      const want = {
        days: { "2026-10-30": local.monk.days["2026-10-30"], "2026-10-31": remoteMonk.days["2026-10-31"], "2026-10-29": local.monk.days["2026-10-29"], "2026-10-28": remoteMonk.days["2026-10-28"] },
        plans: { "2026-11-02": local.monk.plans["2026-11-02"], "2026-11-03": remoteMonk.plans["2026-11-03"] },
        loops: { s1: remoteMonk.loops.s1, keep: local.monk.loops.keep, solo: local.monk.loops.solo, far: remoteMonk.loops.far } };
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
      await ctx.clock.setFixedTime(new Date(T + "T12:00:00Z"));
      await ctx.addInitScript(s => {
        if (window.top !== window) return;
        localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness");
        if (!localStorage.getItem("darhikmah_v1")) localStorage.setItem("darhikmah_v1", s);
      }, JSON.stringify(local));
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      const puts = [];
      await page.route("https://api.github.com/**", route => {
        if (route.request().method() === "GET")
          return route.fulfill({ status: 200, contentType: "application/json",
            body: JSON.stringify({ sha: "stubsha", content: Buffer.from(JSON.stringify({ v: 1, device: "device-b", ledgers: {}, state: { monk: remoteMonk } })).toString("base64") }) });
        try { puts.push(JSON.parse(Buffer.from(JSON.parse(route.request().postData()).content, "base64").toString())); } catch (e) { puts.push(null); }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
      });
      try {
        await page.goto("file://" + path.join(dir, "index.html") + "#/monk", { waitUntil: "load" });
        await page.waitForFunction(() => !!(JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").settings || {}).lastSyncAt, null, { timeout: 8000 });
        const m = await page.evaluate(() => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").monk || null);
        const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        for (const part of ["days", "plans", "loops"])
          for (const k of Object.keys(want[part]))
            c54("(f) flipped on, a pull keeps the newer `at`: " + part + "." + k + " = " + (want[part][k] === (remoteMonk[part] || {})[k] ? "the remote's" : "this device's"),
              !!m && eq(m[part][k], want[part][k]), JSON.stringify(m && m[part][k]));
        c54("(f) and deletes nothing: exactly the union of keys", !!m && ["days", "plans", "loops"].every(p => eq(Object.keys(m[p]).sort(), Object.keys(want[p]).sort())),
          JSON.stringify(m && { d: Object.keys(m.days), p: Object.keys(m.plans), l: Object.keys(m.loops) }));
        await page.click("#view [data-mk-habit=nosin]");   // T-057: was the Brickford toggle, now the bfh stepper
        for (const t0 = Date.now(); !puts.length && Date.now() - t0 < 9000;) await page.waitForTimeout(100);
        const last = puts[puts.length - 1];
        c54("(f) flipped on, a monk write arms the push, and it carries the merged monk with today's write",
          !!last && !!last.state && !!last.state.monk && eq(last.state.monk.loops, want.loops) && (last.state.monk.days[T] || {}).nosin === true, last && last.state ? Object.keys(last.state).join(",") : "no push");
        c54("(f) no page errors", errors.length === 0, errors.join(" | "));
      } catch (e) { check(false, "(f) the flipped half ran to its end without a harness error — " + e.message.split("\n")[0]); }
      await ctx.close();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }

  // ---- T-065: the Monk start date is the one thing of Monk that syncs ----
  // (s1) a pull of a remote that has a start: this device (none yet) takes it through mergeState, and
  // the Monk page, drawn as Start a moment before, repaints to the day it makes today. (s2) pressing and
  // holding Start pushes at once - inside the 4 s the debounce would take - with the date and no
  // other Monk key in the state.
  console.log("\nThe Monk start date syncs (T-065):");
  for (const half of ["pull", "push"]) {
    const NOW = "2026-11-05", REMOTE_START = "2026-11-02";
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
    await ctx.clock.setFixedTime(new Date(NOW + "T12:00:00Z"));
    await ctx.addInitScript(() => { if (window.top === window) localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness"); });
    const page = await ctx.newPage();
    const errors = [], puts = [];
    page.on("pageerror", e => errors.push(e.message));
    const remote = { v: 1, device: "device-b", ledgers: {}, state: half === "pull" ? { studyDays: [], monkStart: REMOTE_START } : { studyDays: [] } };
    await page.route("https://api.github.com/**", route => {
      if (route.request().method() === "GET")
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sha: "stubsha", content: Buffer.from(JSON.stringify(remote)).toString("base64") }) });
      try { puts.push({ t: Date.now(), state: JSON.parse(Buffer.from(JSON.parse(route.request().postData()).content, "base64").toString()).state }); } catch (e) { puts.push({ t: Date.now(), state: null }); }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content: { sha: "newsha" } }) });
    });
    try {
      await page.goto(URL + "/monk", { waitUntil: "load" });
      if (half === "pull") {
        await page.waitForFunction(() => { const h = document.querySelector("#view .mk-head .one-kind"); return !!h && /^Day \d+ of 21$/.test(__plain(h).trim()); }, null, { timeout: 8000 });
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}"));
        const head = await page.evaluate(() => __plain(document.querySelector("#view .mk-head .one-kind")).trim());
        c54("(s1) a pull of a remote with a start gives this device that start (" + REMOTE_START + "), stored, and the page repaints to Day 4 of 21",
          st.monkStart === REMOTE_START && head === "Day 4 of 21", JSON.stringify({ stored: st.monkStart, head }));
      } else {
        await page.waitForFunction(() => !!(JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").settings || {}).lastSyncAt, null, { timeout: 8000 });
        await page.waitForSelector("#view [data-monk-start]");
        await page.click("#view [data-monk-start]");
        await page.waitForSelector("dialog.sheet[open] [data-monk-ack]");
        await page.click("dialog.sheet .check-row");
        const box = await page.locator("[data-monk-hold]").boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        const p0 = puts.length;
        await page.mouse.down();
        await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("darhikmah_v1") || "{}").monkStart, null, { timeout: 5000 });
        const started = Date.now();
        await page.mouse.up();
        for (; puts.length === p0 && Date.now() - started < 3500;) await page.waitForTimeout(50);
        const last = puts[puts.length - 1], lag = last ? last.t - started : null;
        c54("(s2) holding Start pushes at once (" + (puts.length - p0) + " PUT, " + lag + " ms after the write, inside the debounce's 4 s) with monkStart " + NOW,
          puts.length > p0 && !!last.state && last.state.monkStart === NOW && lag < 3500, JSON.stringify(last && last.state ? Object.keys(last.state).filter(k => /monk/i.test(k)) : "no push"));
      }
      c54("(s) no page errors (" + half + ")", errors.length === 0, errors.join(" | "));
    } catch (e) { check(false, "(s) the " + half + " half ran to its end without a harness error — " + e.message.split("\n")[0]); }
    await ctx.close();
  }

  // ---- T-053: progress sync lives in the PRIVATE repo ----
  // GitHub answers 404 (not 403) to a fine-grained token with no access to a
  // private repo, and 404 as well for a file that is not there yet. So a 404 from
  // the file alone says nothing: the app must ask the repo (GET /repos/<repo>).
  // The stub below is that GitHub. It records EVERY api.github.com request from
  // every scenario in `seen`, so a single stray request to the public repo
  // (a pull, a push, a repo probe) fails (a).
  console.log("\nSync lives in the private repo (T-053):");
  {
    const PRIV = "/repos/Nexline1/brickford-private";
    const FILE = PRIV + "/contents/progress/brickford-state.json";
    const NOFIX = "Sync can't reach brickford-private: give your token access to it.";
    const NOW = "2026-11-05";
    const seen = [];
    const t53 = (ok, msg) => check(ok, msg);
    // A device that has worked: what the new-device checks restore from.
    const REMOTE = { v: 1, updatedAt: "2026-11-05T09:00:00Z", device: "device-b", ledgers: { "device-b": [{ date: "2026-11-02", kind: "lesson", ref: "math110.0.0", hash: "h1" }] },
      state: { lessons: { "math110.0.0": { done: true, doneAt: "2026-11-02", firstDoneAt: "2026-11-02", verified: true, notes: "from the laptop" } },
        studyDays: ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"], settings: { streakFrom: "2026-11-04" }, monkStart: "2026-11-02" } };
    const handler = st => route => {
      const rq = route.request(), u = new (require("url").URL)(rq.url()), m = rq.method();   // this file's own URL is the page address
      seen.push(m + " " + u.pathname);
      const json = (status, o) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(o) });
      if (u.pathname === PRIV) { st.log.push(m + " repo"); return st.repo === 200 ? json(200, { full_name: "Nexline1/brickford-private", private: true }) : json(404, { message: "Not Found" }); }
      if (u.pathname === FILE) {
        st.log.push(m + " file");
        if (st.repo !== 200) return json(404, { message: "Not Found" });
        if (m === "GET") return st.file ? json(200, { sha: st.file.sha, content: Buffer.from(st.file.text).toString("base64") }) : json(404, { message: "Not Found" });
        const body = JSON.parse(rq.postData());
        if (st.file ? body.sha !== st.file.sha : "sha" in body) return json(st.file ? 409 : 422, { message: "sha does not match" });
        const text = Buffer.from(body.content, "base64").toString();
        st.puts.push({ sha: body.sha, state: JSON.parse(text).state, ledgers: JSON.parse(text).ledgers });
        st.file = { sha: "sha-" + st.puts.length, text };
        return json(200, { content: { sha: st.file.sha } });
      }
      return json(404, { message: "Not Found" });   // anywhere else: recorded in `seen`, fails (a)
    };
    const device = async st => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", timezoneId: "UTC" });
      await ctx.clock.setFixedTime(new Date(NOW + "T12:00:00Z"));
      await ctx.addInitScript(() => { if (window.top === window) localStorage.setItem("brickford_gh_token", "ghp_stub_token_for_the_harness"); });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("https://api.github.com/**", handler(st));
      return { ctx, page, errors, stored: () => page.evaluate(() => JSON.parse(localStorage.getItem("darhikmah_v1") || "{}")) };
    };
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); Date.now() - t0 < (ms || 8000);) { if (await fn()) return true; await page.waitForTimeout(100); } return false; };
    // A Pull pressed while a sync is out is dropped (runSync is busy), so press again until the proof shows.
    const pressUntil = async (page, sel, proof) => { for (const t0 = Date.now(); Date.now() - t0 < 8000;) { await page.click(sel); if (await until(page, proof, 700)) return true; } return false; };
    const msgIs = (page, re) => () => page.evaluate(r => new RegExp(r).test((document.querySelector("#syncMsg") || {}).textContent || ""), re.source);
    const err = async d => ((await d.stored()).settings || {}).syncError || null;
    const scenario = async (name, st, fn) => {
      const d = await device(st);
      try { await fn(d); t53(d.errors.length === 0, name + " no page errors" + (d.errors.length ? " — " + d.errors.join(" | ") : "")); }
      catch (e) { check(false, name + " ran to its end without a harness error — " + e.message.split("\n")[0]); }
      await d.ctx.close();
    };
    const newStub = (repo, file) => ({ repo, file, log: [], puts: [] });

    // (b) no access: the file is 404 and so is the repo.
    {
      const st = newStub(404, null);
      await scenario("(b)", st, async d => {
        await d.page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
        await until(d.page, async () => !!(await err(d)));
        const e = (await err(d)) || {};
        t53(e.msg === NOFIX && e.fatal === true, "(b) file 404 and repo 404: the error is \"" + NOFIX + "\" and it is fatal (" + JSON.stringify(e.msg) + ")");
        t53(st.log.slice(0, 2).join(",") === "GET file,GET repo", "(b) the repo was asked after the file's 404 (" + st.log.join(",") + ")");
        const n0 = st.log.length;
        await d.page.click("[data-act='toggleDone']");
        await d.page.waitForTimeout(5500);   // past the 4 s an armed automatic push would take
        t53(st.log.length === n0, "(b) latched: a save arms no automatic push (" + (st.log.length - n0) + " requests after it)");
        await d.page.goto(URL + "/sync", { waitUntil: "load" });
        await d.page.waitForSelector("[data-act='syncPush']");
        t53(await d.page.evaluate(w => [...document.querySelectorAll("#view .note")].some(n => n.textContent.indexOf(w) >= 0), NOFIX), "(b) the existing error row on /sync shows the line");
        await d.page.click("[data-act='syncPush']");
        const said = await until(d.page, msgIs(d.page, /^Sync can't reach brickford-private: give your token access to it\.$/));
        t53(said && st.log.length > n0 && st.puts.length === 0, "(b) a manual Push still runs while latched, says why, and wrote nothing (" + (st.log.length - n0) + " requests)");
        const n1 = st.log.length;
        await d.page.click("[data-act='syncPull']");
        t53(await until(d.page, () => st.log.length >= n1 + 2) && await until(d.page, msgIs(d.page, /^Sync can't reach/)), "(b) a manual Pull still runs while latched (" + (st.log.length - n1) + " requests)");
        st.repo = 200;   // the owner gives the token access; the repo is empty of our file
        await d.page.click("[data-act='syncPush']");
        const wrote = await until(d.page, () => st.puts.length === 1);
        t53(wrote && !(await err(d)), "(b) a later success clears the error (" + JSON.stringify(await err(d)) + ")");
        await d.page.goto(URL + "/lesson/math110/0/0", { waitUntil: "load" });
        await d.page.click("[data-act='toggleDone']");
        t53(await until(d.page, () => st.puts.length >= 2, 8000), "(b) and the latch is lifted: a save arms an automatic push again");
      });
    }

    // (c) the repo is there, the file is not: not an error.
    {
      const st = newStub(200, null);
      await scenario("(c)", st, async d => {
        await d.page.goto(URL + "/sync", { waitUntil: "load" });
        await d.page.waitForSelector("[data-act='syncPull']");
        const said = await pressUntil(d.page, "[data-act='syncPull']", msgIs(d.page, /Nothing stored yet/));
        t53(said && !(await err(d)) && st.log.indexOf("GET repo") >= 0, "(c) file 404 and repo 200: Pull says \"Nothing stored yet\", records no error, and the repo was asked");
        await d.page.click("[data-act='syncPush']");
        const wrote = await until(d.page, () => st.puts.length >= 1);
        t53(wrote && st.puts[0].sha === undefined && !!st.puts[0].state && !(await err(d)), "(c) Push creates the file: the PUT carries no sha, and no error is recorded");
      });
    }

    // (d) a new device restores from the file. The first sync at launch finds the remote empty; then the remote
    // holds the work, and Pull has to bring all of it in and show it.
    {
      const st = newStub(200, null);
      await scenario("(d)", st, async d => {
        await d.page.goto(URL + "/sync", { waitUntil: "load" });
        await until(d.page, () => st.log.indexOf("GET repo") >= 0);
        t53(Object.keys((await d.stored()).lessons || {}).length === 0, "(d) the device starts empty");
        st.file = { sha: "sha-remote", text: JSON.stringify(REMOTE) };
        const pulled = await pressUntil(d.page, "[data-act='syncPull']", async () => Object.keys((await d.stored()).lessons || {}).length > 0);
        const s = await d.stored();
        t53(pulled && (s.lessons["math110.0.0"] || {}).verified === true && JSON.stringify(s.studyDays) === JSON.stringify(REMOTE.state.studyDays) &&
          (s.settings || {}).streakFrom === "2026-11-04" && s.monkStart === "2026-11-02",
          "(d) Pull stores the lessons, studyDays, settings.streakFrom and monkStart (" + JSON.stringify({ l: Object.keys(s.lessons || {}), d: (s.studyDays || []).length, f: (s.settings || {}).streakFrom, m: s.monkStart }) + ")");
        await d.page.evaluate(() => { location.hash = "#/record"; });
        await d.page.waitForSelector("#view .pf-tile");
        const tiles = await d.page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#view .pf-tile")].map(t => [t.querySelector(".at-days > span").textContent, t.querySelector("b").textContent])));
        t53(tiles["day streak"] === "2" && tiles["longest streak"] === "4" && tiles["lectures proven"] === "1",
          "(d) the Record page shows them: streak 2 since the reset, longest 4, 1 proven (" + JSON.stringify(tiles) + ")");
        await d.page.evaluate(() => { location.hash = "#/monk"; });
        await d.page.waitForFunction(() => { const h = document.querySelector("#view .mk-head .one-kind"); return !!h && /^Day \d+ of 21$/.test(__plain(h).trim()); }, null, { timeout: 8000 });
        const head = await d.page.evaluate(() => __plain(document.querySelector("#view .mk-head .one-kind")).trim());
        t53(head === "Day 4 of 21", "(d) and Monk Mode counts from the pulled start: " + head);
      });
    }

    // (e) a push from a new device cannot remove anything the remote holds: it merges before it writes. The device
    // launches against an empty remote (so no pull has brought anything in), the remote then gains the work, and
    // the first thing this device does is Push.
    {
      const st = newStub(200, null);
      await scenario("(e)", st, async d => {
        await d.page.goto(URL + "/sync", { waitUntil: "load" });
        await until(d.page, () => st.log.indexOf("GET repo") >= 0);
        st.file = { sha: "sha-remote", text: JSON.stringify(REMOTE) };
        await d.page.click("[data-act='syncPush']");
        const wrote = await until(d.page, () => st.puts.length >= 1);
        const p = st.puts[0] || { state: {}, ledgers: {} }, r = REMOTE.state;
        t53(wrote && p.sha === "sha-remote", "(e) a push from an empty device writes over the remote's sha, not blind (" + p.sha + ")");
        t53(wrote && !!(p.state.lessons || {})["math110.0.0"] && r.studyDays.every(x => (p.state.studyDays || []).indexOf(x) >= 0) &&
          (p.state.settings || {}).streakFrom === r.settings.streakFrom && p.state.monkStart === r.monkStart && !!(p.ledgers || {})["device-b"],
          "(e) the pushed file still holds every lesson, study day, streakFrom, monkStart and the other device's ledger the remote held");
      });
    }

    // (pr) T-067 step 3: practice answers. A pull merges them per item by `at`, both ways
    // (the newer local answer stays, the newer remote one comes in, a remote-only one is
    // added); a push carries them; the Anthropic key, set on the device, is in no PUT;
    // and sitting on the lecture's Practice block, re-rendered by route changes, arms no
    // push and asks Claude nothing.
    {
      const KEY = "sk-ant-test-stub-sync-0123456789", K = "math110.1.8";
      const local = { studyDays: ["2026-11-05"], lessons: { [K]: { done: true, doneAt: "2026-11-05", notes: "", checks: [], quiz: { passedAt: "2026-11-05", total: 2, firstTry: 2 } } },
        practice: { [K]: { p1: { answer: "3", mark: "ok", at: "2026-11-05T10:00:00.000Z" }, p2: { answer: "5", mark: "missed", at: "2026-11-05T08:00:00.000Z" } } } };
      const RF = JSON.parse(JSON.stringify(REMOTE));
      RF.state.practice = { [K]: { p1: { answer: "4", mark: "missed", at: "2026-11-05T07:00:00.000Z" }, p2: { answer: "2", mark: "ok", at: "2026-11-05T09:00:00.000Z" },
        p3: { answer: "dependent", mark: "partly", at: "2026-11-05T09:30:00.000Z", grade: { points: [{ point: "x", verdict: "met" }], correction: "y", at: "2026-11-05T09:31:00.000Z" } } } };
      const st = newStub(200, { sha: "sha-remote", text: JSON.stringify(RF) });
      let claude = 0;
      await scenario("(pr)", st, async d => {
        await d.ctx.addInitScript(([s, k]) => { if (window.top === window && !sessionStorage.getItem("seeded")) {
          localStorage.setItem("darhikmah_v1", s); localStorage.setItem("brickford_anthropic_key", k); sessionStorage.setItem("seeded", "1"); } }, [JSON.stringify(local), KEY]);
        await d.page.route("https://api.anthropic.com/**", r => { claude++; return r.abort(); });
        await d.page.goto(URL + "/sync", { waitUntil: "load" });
        const merged = await until(d.page, async () => !!(((await d.stored()).practice || {})[K] || {}).p3);
        const p = ((await d.stored()).practice || {})[K] || {};
        t53(merged && p.p1.answer === "3" && p.p2.answer === "2" && p.p3.answer === "dependent" && (p.p3.grade || {}).correction === "y",
          "(pr) a pull merges practice per item by at: the newer local p1 stays, the newer remote p2 comes in, the remote-only p3 is added (" +
          [p.p1, p.p2, p.p3].map(x => x ? x.answer : "-").join(", ") + ")");
        const n0 = st.puts.length;
        await d.page.click("[data-act='syncPush']");
        const pushed = await until(d.page, () => st.puts.length > n0);
        const put = st.puts[st.puts.length - 1] || { state: {} }, pp = ((put.state || {}).practice || {})[K] || {};
        t53(pushed && pp.p1.answer === "3" && pp.p2.answer === "2" && pp.p3.answer === "dependent",
          "(pr) a push carries the merged practice to the private repo (" + Object.keys(pp).join(", ") + ")");
        const file = st.file ? st.file.text : "";
        t53(pushed && file.indexOf(KEY) < 0 && file.indexOf("brickford_anthropic_key") < 0 && file.indexOf("sk-ant") < 0,
          "(pr) the Anthropic key is in no PUT: not the key, not its storage name (" + file.length + " bytes pushed)");
        // Sit on the Practice block: four renders by route change, then past the 4 s an armed push would take.
        await until(d.page, () => true, 600);
        const before = st.log.length;
        for (const r of ["/lesson/math110/1/8", "/", "/lesson/math110/1/8", "/recall", "/lesson/math110/1/8"]) {
          await d.page.evaluate(h => { location.hash = h; }, "#" + r);
          await d.page.waitForTimeout(250);
        }
        const drawn = await d.page.evaluate(() => document.querySelectorAll("#view .pr-item").length);
        await d.page.waitForTimeout(5500);
        t53(drawn === 3 && st.log.length === before && claude === 0,
          "(pr) rendering the Practice block (" + drawn + " items, a stored grading among them) arms no push and asks Claude nothing (" +
          (st.log.length - before) + " GitHub request(s), " + claude + " to Claude)");
      });
    }

    // (a) everything above, in one list.
    {
      const allowed = ["GET " + PRIV, "GET " + FILE, "PUT " + FILE];
      const stray = [...new Set(seen)].filter(x => allowed.indexOf(x) < 0);
      t53(seen.indexOf("GET " + FILE) >= 0 && seen.indexOf("PUT " + FILE) >= 0, "(a) pulls and pushes went to repos/Nexline1/brickford-private/contents/progress/brickford-state.json");
      t53(stray.length === 0, "(a) nothing else was requested: no public repo path, no other URL" + (stray.length ? " — " + stray.join(", ") : " (" + seen.length + " requests)"));
    }
  }

  await browser.close();
  console.log(fails
    ? "\nFAIL — " + fails + " assertion" + (fails === 1 ? "" : "s") + " broken"
    : "\nPASS — sync never restarts the video, and a rejected token latches only the automatic push, and a pull never carries the theme, and a recording never leaves the device but as a file of its own in the private repo, nor its transcript (T-046), and a background repaint leaves a playing or paused recording and a recording in progress alone, and runs once they are done (T-028), and a quiz pass survives every merge (T-043), and Monk Mode never leaves the device but its start date while MONK_SYNCS is false and merges by the newer `at` when it is on (T-054), and the start date syncs both ways and is pushed at once when pressed (T-065), and sync lives in the private repo only, tells a missing file from no access, restores a new device and merges before it writes (T-053), and practice answers merge both ways by at, the Anthropic key is in no PUT, and a render of the Practice block arms no push (T-067 step 3)");
  process.exit(fails ? 1 : 0);
})();

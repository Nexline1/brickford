// Brickford — Application Core
// State (localStorage) · hash router · all views. No frameworks, nothing to rot.
(function () {
  "use strict";
  const D = window.DAR;
  const KEY = "darhikmah_v1";

  // ---------- utilities ----------
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // Local calendar date — NOT toISOString() (that's UTC and shows the
  // wrong day for anyone ahead of UTC, e.g. Bahrain UTC+3 before 3 AM).
  const localISO = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const todayISO = () => localISO(new Date());
  const fmtBHD = v => "BHD " + (Math.round(v * 100) / 100).toLocaleString();
  function daysBetween(a, b) { return Math.floor((new Date(b) - new Date(a)) / 86400000); }

  // ---------- six days a week ----------
  // The plan runs six days, not seven. One day off is the difference between a
  // schedule someone keeps for three years and one they abandon in month two, so
  // the rest day is part of the curriculum rather than a lapse in it.
  //
  // The consequence, which is the whole reason this is a real change and not a
  // display tweak: everything downstream indexes by STUDY day, not calendar day.
  // A rest day has no index at all. It is not a day you fell behind on — it is a
  // day with nothing scheduled, so it cannot break a streak and cannot owe you
  // lessons. Skipping it stretches the calendar rather than compressing the work,
  // because the load per day was the thing that was too heavy.
  const REST_DOW = 6;                                  // 0 = Sunday … 6 = Saturday
  const ICS_DOW = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  // Derived, never written twice: the exported calendar cannot drift from the
  // schedule it is supposed to describe.
  const ICS_STUDY_DAYS = ICS_DOW.filter((_, i) => i !== REST_DOW).join(",");
  const REST_NAME = "Saturday";
  const dowOf = iso => new Date(iso + "T00:00:00").getDay();
  const isRestDay = iso => dowOf(iso) === REST_DOW;
  // Calendar offset from the start to the first rest day.
  let _restK = null;
  function restOffset() {
    if (_restK == null) _restK = (REST_DOW - dowOf(D.START_DATE) + 7) % 7;
    return _restK;
  }
  // How many rest days fall in the first `n` calendar days from the start.
  function restsWithin(n) {
    const k = restOffset();
    return n > k ? Math.floor((n - k - 1) / 7) + 1 : 0;
  }
  // 0-based index of `iso` among study days. -1 before the start, or on a rest
  // day — callers must treat -1 as "no work belongs to this date".
  function studyIndex(iso) {
    if (iso < D.START_DATE || isRestDay(iso)) return -1;
    const n = daysBetween(D.START_DATE, iso);
    return n - restsWithin(n);
  }
  // The inverse: the calendar date carrying study day `i`. Exact rather than
  // approximate, because the gate dates are computed from it and a rounded
  // countdown that drifts by a day a month would be worse than none.
  function dateForStudy(i) {
    const k = restOffset();
    if (i < k) return addDaysISO(D.START_DATE, i);
    const j = i - k;
    return addDaysISO(D.START_DATE, k + 1 + Math.floor(j / 6) * 7 + (j % 6));
  }
  // ---- the speech calendar ----
  // Storytelling runs FIVE days a week, not six: it rests on Saturday with
  // everything else, and again on Friday, which carries the weekly recorded rep
  // instead of a lecture. Friday is not a second day off — the rep is that day's
  // work. Derived from SPEECH_OFF_DOW alone, the same way every other cadence
  // here derives from REST_DOW, so the two can never drift apart.
  const SPEECH_OFF_DOW = 5;                  // Friday
  let _friK = null;
  function speechOffset() {                  // study index of the first Friday
    if (_friK == null) {
      let i = 0;
      while (i < 7 && dowOf(dateForStudy(i)) !== SPEECH_OFF_DOW) i++;
      _friK = i;
    }
    return _friK;
  }
  // Fridays land every STUDY_WEEK study days from the first one; this counts
  // those strictly before study index `d`.
  function speechOffsWithin(d) {
    const k = speechOffset();
    return d > k ? Math.floor((d - k - 1) / STUDY_WEEK) + 1 : 0;
  }
  // 0-based index of `iso` among speech days. -1 on a Friday, a Saturday, or
  // before the start — callers treat -1 as "no lecture belongs to this date".
  function speechSlot(iso) {
    const d = studyIndex(iso);
    if (d < 0 || dowOf(iso) === SPEECH_OFF_DOW) return -1;
    return d - speechOffsWithin(d);
  }
  function addStudyDays(iso, n) {
    const base = studyIndex(iso);
    // From a rest day or before the start, count from the next study day.
    if (base < 0) {
      let cur = iso < D.START_DATE ? D.START_DATE : addDaysISO(iso, 1);
      while (isRestDay(cur)) cur = addDaysISO(cur, 1);
      return dateForStudy(studyIndex(cur) + n);
    }
    return dateForStudy(base + n);
  }
  const studyToday = () => studyIndex(todayISO());
  // T-063: the slot windowing treats as "today". On a rest day studyToday() is -1, which
  // re-anchored every past day to the first unfinished lesson; use the last study day instead.
  // Before the start it stays -1. Windowing only; a rest day itself still schedules nothing.
  const studyAnchor = () => { const i = studyToday(); return i >= 0 || todayISO() < D.START_DATE ? i : studyIndex(prevStudyDay(todayISO())); };
  // T-066: the same for Publish. speechSlot(today) is -1 on a Friday (the rep day) and a Saturday, which
  // re-anchored every past Storytelling day to the first unwatched lecture. This is the slot of the last
  // speech day on or before today; -1 before the start. Windowing only: a Friday still schedules nothing.
  const speechAnchor = () => { const t = todayISO(); if (t < D.START_DATE) return -1; let c = t; for (let i = 0; i < 7; i++, c = addDaysISO(c, -1)) { const s = speechSlot(c); if (s >= 0) return s; } return -1; };
  function nextStudyDay(iso) {
    let cur = addDaysISO(iso, 1);
    for (let guard = 0; guard < 14 && isRestDay(cur); guard++) cur = addDaysISO(cur, 1);
    return cur;
  }
  const nextStudyHref = () => "#/calendar";
  function nextStudyLabel() {
    const n = nextStudyDay(todayISO());
    return new Date(n + "T00:00:00").toLocaleString("en-US", { weekday: "long" }) + "’s plan";
  }
  // The plan's week is six study days, not seven calendar ones.
  const STUDY_WEEK = 6;
  function weekNumber() {
    const i = studyToday();
    // On a rest day, you are still in the week you just worked.
    const eff = i >= 0 ? i : Math.max(0, studyIndex(prevStudyDay(todayISO())));
    return Math.max(1, Math.floor(eff / STUDY_WEEK) + 1);
  }
  function prevStudyDay(iso) {
    let cur = addDaysISO(iso, -1);
    for (let guard = 0; guard < 14 && (isRestDay(cur) || cur < D.START_DATE); guard++) {
      if (cur < D.START_DATE) return D.START_DATE;
      cur = addDaysISO(cur, -1);
    }
    return cur;
  }
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.remove("has-act");
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), 2600);
  }
  function renderMath(el) {
    if (window.renderMathInElement) {
      try {
        renderMathInElement(el, {
          delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }],
          throwOnError: false,
        });
      } catch (e) {}
    }
  }
  const CHECK_SVG = '<svg viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 8 L6.2 11 L12 4.5"/></svg>';
  // T-080: the same check, standalone, where a "\u2713" text glyph used to stand in
  // for an icon (a font's tick, which changes shape and weight with the face).
  // 1em square, so it takes the size its container's glyph had.
  const TICK = CHECK_SVG.replace("<svg ", '<svg class="tick" aria-hidden="true" ');
  // T-083 #12: the row marks that were text glyphs (○ ! ◆ ? ⌘ ✎ ↻), drawn in the
  // nav's own line style (index.html: 20-unit box, 1.5 stroke, currentColor), so
  // they keep one shape whatever face the row falls back to. Decorative: the row
  // text says what each one means.
  const ICO = d => '<svg class="glyph" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const ICON = {
    open: ICO('<circle cx="10" cy="10" r="6"/>'),                                                     // was ○: not done yet
    alert: ICO('<circle cx="10" cy="10" r="7.5"/><path d="M10 6 V11"/><circle cx="10" cy="14" r="0.9" fill="currentColor" stroke="none"/>'),   // was !
    gate: ICO('<path d="M4 3.5 H13 L16 6.5 V16.5 H4 Z M12.5 3.5 V7 H16 M6.5 10.5 H13.5 M6.5 13 H11"/>'),  // was ◆: the Proof glyph
    quiz: ICO('<path d="M5 2.5 H15 V17.5 H5 Z M7.5 6 H12.5 M7.5 9 H12.5 M7.5 12 H10.5"/>'),            // was ?: the Exams glyph
    lab: ICO('<path d="M8 2.5 H12 M9 2.5 V7.5 L4.5 15.5 Q3.8 17.5 5.5 17.5 H14.5 Q16.2 17.5 15.5 15.5 L11 7.5 V2.5 M6.5 12 H13.5"/>'),   // was ⌘: the Problems glyph
    pen: ICO('<path d="M13.5 3.5 L16.5 6.5 L7 16 H4 V13 Z M11.5 5.5 L14.5 8.5"/>'),                     // was ✎
    again: ICO('<path d="M16.5 10 A6.5 6.5 0 1 1 14 4.9 M16.5 2.5 V5.5 H13.5"/>'),                    // was ↻: the Week glyph's arrow
  };
  // T-080 PR 2 (owner, on the live hero): a button that goes somewhere ends in a
  // drawn chevron, not a "\u25b8" text glyph, which sat on the baseline and took the
  // font's shape. Decorative: the label says where it goes.
  const CHEV = '<svg class="chev" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 L8 6 L4.5 9.5"/></svg>';

  // ---------- state ----------
  const DEFAULT = {
    v: 1,
    lessons: {},        // "course.unit.idx" -> {done, notes, checks:[]}
    problems: {},       // "Category|Name" -> true
    quizAttempts: {},   // bankId -> [{date, score, total, pct}]
    quizMisses: {},     // bankId -> [bank question indices currently in the miss pool]
    diag: {},           // diagId -> {score, date}
    gates: {},          // gateN -> { date, at, passed } (gateRec reads the older shapes)
    studyDays: [],      // ISO dates
    weeks: [],          // {week, date, shipped, dsa, posts, revenue, notes}
    labs: {},           // labId -> {done, proof}
    psets: {},          // psetItemId -> true
    electives: {},      // electiveId -> "planned" | "done"
    treasury: { offer: "", clients: [], entries: [], niche: "" },
    // The practice layer. Four append-only logs: a daily two-line story bank,
    // the weekly recorded story rep, the weekly five-attempt humour rep, and the
    // monthly review. Append-only because a rep you did happened, and because
    // that is the only shape the sync merge can union without losing a rep
    // written on the other device.
    reps: { bank: [], story: [], humor: [], review: [] },
    // streakFrom: the streak counts sealed days on or after this date. Null
    // means "since the beginning". Resetting the streak sets it to today, which
    // zeroes the number without deleting a single sealed day — the heatmap, the
    // day count and the chain stay exactly as true as they were.
    // lastSyncAt / syncError are per-device facts about THIS browser's link to
    // GitHub, so they are deliberately not in syncPayload - pushing them would
    // tell the phone about the laptop's broken token.
    // No theme here: an unset theme is the DEFAULT (dark, applyTheme), not a
    // stored pick. With "light" in this object every device wrote "light" on
    // its first save, and the default could never change again (T-024).
    settings: { lastBackup: null, dailyStart: "08:00", streakFrom: null,
                lastSyncAt: null, syncError: null },
  };
  let S;
  try { S = Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem(KEY) || "{}")); }
  catch (e) { S = JSON.parse(JSON.stringify(DEFAULT)); }
  S.treasury = Object.assign({}, DEFAULT.treasury, S.treasury);
  S.reps = Object.assign({ bank: [], story: [], humor: [], review: [] }, S.reps);
  S.settings = Object.assign({}, DEFAULT.settings, S.settings);
  // The navy switch (T-024; owner decision 2026-10-06, "switch existing
  // devices to navy automatically", relayed by the loop coordinator and
  // recorded in loop/specs/T-024-navy-theme/spec.md). Before T-024 the
  // DEFAULT above carried theme "light", and every device wrote it on its
  // first save whether or not anyone chose it. So a stored "light" without
  // the marker is treated as that old default, ONCE per device: the theme
  // goes back to unset (the default: dark, which is no longer navy since
  // T-025) and the marker is set.
  // `themeNavyOnce` means "this device's theme is past the navy switch". It
  // is per device: syncPayload does not carry it and mergeState never reads
  // a remote theme or marker. An explicit pick from the Theme menu sets it
  // too, so Light chosen after this is kept.
  // This is load-time normalisation, not a render, and it does NOT save():
  // opening the app arms no push. The result persists with the next ordinary
  // save; until then every load re-applies it, which changes nothing.
  // The inline script in index.html's <head> applies the same rule before the
  // first paint.
  if (S.settings.theme === "light" && !S.settings.themeNavyOnce) {
    delete S.settings.theme;
    S.settings.themeNavyOnce = true;
  }
  // Every persisted change schedules a push. This hangs off save() rather than
  // off logEvent() because only 16 of 42 mutation sites logged an event, so
  // notes, gates and treasury edits were silently never syncing.
  // syncQuiet guards the obvious trap: runSync itself calls save(), which would
  // otherwise schedule the next push forever.
  let syncQuiet = 0;
  function save() {
    localStorage.setItem(KEY, JSON.stringify(S));
    if (!syncQuiet) syncSoon();
  }
  S.ledger = S.ledger || [];
  S.review = S.review || {};
  S.concepts = S.concepts || {};
  S.anchors = S.anchors || [];
  // T-067 step 3: practice answers, S.practice[lessonKey][itemId] = {answer, mark, at, ...}.
  // Load-time normalisation like the lines above: in memory, no save().
  S.practice = S.practice && typeof S.practice === "object" ? S.practice : {};
  // T-069: checkpoint ticks, S.checkpoints[checkpointId][itemId] = {done, at}. In memory, no save().
  S.checkpoints = S.checkpoints && typeof S.checkpoints === "object" && !Array.isArray(S.checkpoints) ? S.checkpoints : {};

  // ---------- cross-device sync ----------
  // localStorage is per-browser by definition, so the phone and the laptop are
  // separate universes. The repo is already yours and already versioned, so it
  // makes the natural backend: every sync is a commit, which doubles as a
  // third-party timestamp for the record.
  S.settings.deviceId = S.settings.deviceId ||
    (Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4));
  S.foreignLedgers = S.foreignLedgers || {};
  // Gates in the shape that syncs (T-038). Load-time normalisation like the
  // navy switch above: in memory only, no save(), so opening the app arms no
  // push and rewrites nothing; the next ordinary save() stores the new shape.
  Object.keys(S.gates || (S.gates = {})).forEach(k => { S.gates[k] = gateRec(S.gates[k], k); });

  // T-053: progress lives in a PRIVATE repo; the public one is never read or
  // written by the app. Anyone can read the public repo, notes and recall included.
  const SYNC_REPO = "Nexline1/brickford-private";
  const SYNC_PATH = "progress/brickford-state.json";
  const SYNC_NO_ACCESS = "Sync can't reach brickford-private: give your token access to it.";
  const ghToken = () => { try { return localStorage.getItem("brickford_gh_token") || ""; } catch (e) { return ""; } };

  // repoOnly asks about the repository itself (see repoReachable), not the file.
  function ghFetch(method, body, repoOnly) {
    const url = "https://api.github.com/repos/" + SYNC_REPO + (repoOnly ? "" : "/contents/" + SYNC_PATH);
    return fetch(method === "GET" && !repoOnly ? url + "?ref=main" : url, {
      method: method,
      headers: {
        Authorization: "Bearer " + ghToken(),
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(e => {
      // T-058 r1: no answer at all (no HTTP status) is the network, not GitHub.
      const x = new Error((e && e.message) || "No connection");
      x.network = true;
      throw x;
    });
  }

  // T-053: on a private repo GitHub answers 404, not 403, to a token that has no
  // access, and 404 as well for a file that does not exist yet. A 404 from the
  // file is therefore ambiguous; this asks the repo itself. It passes the
  // response through when the repo answers (the file is just missing), and
  // throws the access error when the repo is a 404 too.
  function repoReachable(res) {
    return ghFetch("GET", null, true).then(r => {
      if (r.status === 404) throw new Error(SYNC_NO_ACCESS);
      if (r.status === 401 || r.status === 403) throw new Error(TOKEN_REJECTED);
      if (!r.ok) throw new Error("GitHub returned " + r.status + ".");
      return res;
    });
  }

  // Field-level merge. Working on both devices in the same day must never cost
  // you work, so nothing here is last-writer-wins except plain settings.
  function mergeState(remote) {
    if (!remote || typeof remote !== "object") return { changed: 0 };
    let changed = 0;
    const r = remote.state || {};

    // lessons: keep the further-along version of each
    Object.keys(r.lessons || {}).forEach(k => {
      const mine = S.lessons[k], theirs = r.lessons[k];
      if (!theirs) return;
      if (!mine) { S.lessons[k] = theirs; changed++; return; }
      // The resume point is not part of a lesson's standing: it goes with
      // whichever side stamped it last (T-016), whoever wins below — so a
      // pause on the phone survives the laptop's further-along copy, and an
      // `ended` (pos cleared, posAt stamped) beats an older point elsewhere.
      const pos = (theirs.posAt || "") > (mine.posAt || "") ? theirs : mine;
      const keep = { pos: pos.pos, posAt: pos.posAt };
      const score = x => (x.verified ? 4 : 0) + (x.done ? 2 : 0) + ((x.notes || "").length + (x.recall || "").length > 0 ? 1 : 0);
      if (score(theirs) > score(mine)) { S.lessons[k] = theirs; changed++; }
      else if (score(theirs) === score(mine)) {
        // same standing: keep the richer text and the higher problem count
        if ((theirs.notes || "").length > (mine.notes || "").length) { mine.notes = theirs.notes; changed++; }
        if ((theirs.recall || "").length > (mine.recall || "").length) { mine.recall = theirs.recall; changed++; }
        if ((theirs.solved || 0) > (mine.solved || 0)) { mine.solved = theirs.solved; changed++; }
      }
      const now = S.lessons[k];
      // The quiz pass is carried the same way, apart from the standing rule
      // (T-043): a pass on either device survives whichever copy won above,
      // with the earliest passedAt and the best first-try score.
      const quiz = mergeQuiz(mine.quiz, theirs.quiz);
      if (quiz && canon(quiz) !== canon(now.quiz || null)) { now.quiz = quiz; changed++; }
      // Review r1: when both sides have it watched, the earlier watch date
      // stands, and the first-watched date is the earliest either side knows,
      // so grandfathering cannot be lost to whichever copy won.
      if (mine.done && theirs.done && mine.doneAt && theirs.doneAt) {
        const early = mine.doneAt < theirs.doneAt ? mine.doneAt : theirs.doneAt;
        if (now.doneAt !== early) { now.doneAt = early; changed++; }
      }
      // T-074: the earlier date part wins; on the same day the full timestamp beats a date-only
      // copy from an older device (then the smaller string, so both sides agree).
      const fa = mine.firstDoneAt, fb = theirs.firstDoneAt;
      const fd = !fa ? fb : !fb ? fa : fa.slice(0, 10) !== fb.slice(0, 10) ? (fa.slice(0, 10) < fb.slice(0, 10) ? fa : fb)
        : fa.length !== fb.length ? (fa.length > fb.length ? fa : fb) : (fa <= fb ? fa : fb);
      if (fd && now.firstDoneAt !== fd) { now.firstDoneAt = fd; changed++; }
      // T-074: the earlier scheduledFor wins; one side's value fills a missing one.
      const sf = [mine.scheduledFor, theirs.scheduledFor].filter(Boolean).sort()[0];
      if (sf && now.scheduledFor !== sf) { now.scheduledFor = sf; changed++; }
      if (now.pos !== keep.pos || now.posAt !== keep.posAt) {
        if (keep.pos == null) delete now.pos; else now.pos = keep.pos;
        if (keep.posAt == null) delete now.posAt; else now.posAt = keep.posAt;
        if (now === mine) changed++;
      }
    });
    // sets: union
    (r.studyDays || []).forEach(d => { if (S.studyDays.indexOf(d) < 0) { S.studyDays.push(d); changed++; } });
    S.studyDays.sort();
    ["problems", "psets", "electives", "labs", "diag"].forEach(key => {
      Object.keys(r[key] || {}).forEach(k => {
        if (!S[key][k] && r[key][k]) { S[key][k] = r[key][k]; changed++; }
      });
    });
    // attempts: concat, dedupe
    Object.keys(r.quizAttempts || {}).forEach(b => {
      S.quizAttempts[b] = S.quizAttempts[b] || [];
      const seen = new Set(S.quizAttempts[b].map(a2 => a2.date + "|" + a2.pct + "|" + a2.score));
      (r.quizAttempts[b] || []).forEach(a2 => {
        const k = a2.date + "|" + a2.pct + "|" + a2.score;
        if (!seen.has(k)) { S.quizAttempts[b].push(a2); seen.add(k); changed++; }
      });
    });
    // weeks: by week number, later entry wins. T-056 r4: a week sealed under an
    // earlier start can carry the same number, so two entries are the same
    // seal only when both sit on the same side of that revision week's start;
    // otherwise the remote one is kept beside the local one, never over it.
    (r.weeks || []).forEach(w => {
      const wFrom = revisionWeek(+w.week).from, side = x => (x.date || "") >= wFrom;
      const i = S.weeks.findIndex(x => +x.week === +w.week && side(x) === side(w));
      if (i < 0) { S.weeks.push(w); changed++; }
      else if ((w.date || "") > (S.weeks[i].date || "")) { S.weeks[i] = w; changed++; }
    });
    // review: the later due date wins, so a recall done elsewhere is respected
    Object.keys(r.review || {}).forEach(k => {
      const mine = S.review[k], theirs = r.review[k];
      if (!mine || (theirs.last || "") > (mine.last || "")) { S.review[k] = theirs; changed++; }
    });
    // concepts: proven wins; sketches keep the newest two across devices
    Object.keys(r.concepts || {}).forEach(k => {
      const mine = S.concepts[k], theirs = r.concepts[k];
      if (!mine) { S.concepts[k] = theirs; changed++; return; }
      if (theirs.proven && !mine.proven) { mine.proven = true; mine.provenAt = theirs.provenAt; changed++; }
      const all = (mine.sketches || []).concat(theirs.sketches || [])
        .filter((v, i, arr) => arr.findIndex(x => x.png === v.png) === i)
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      if (all.length !== (mine.sketches || []).length) { mine.sketches = all.slice(-2); changed++; }
    });
    (r.anchors || []).forEach(a2 => {
      if (!S.anchors.some(x => x.head === a2.head && x.date === a2.date)) { S.anchors.push(a2); changed++; }
    });

    // Reps union like anchors: a rep is a thing that happened, so two devices
    // can only ever have MORE of them between them, never fewer. Identity is
    // the date plus the payload, so the same rep synced twice stays one rep
    // while two genuinely different entries on one day both survive.
    const repKey = { bank: e => e.date + "|" + (e.what || ""), story: e => e.date + "|" + (e.seconds || 0),
                     humor: e => e.date + "|" + ((e.attempts || [])[0] || ""), review: e => e.date };
    ["bank", "story", "humor", "review"].forEach(k => {
      const mine = S.reps[k] || (S.reps[k] = []);
      const seen = new Set(mine.map(repKey[k]));
      ((r.reps || {})[k] || []).forEach(e => {
        const id = repKey[k](e);
        if (!seen.has(id)) { mine.push(e); seen.add(id); changed++; }
      });
      mine.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    });

    // The streak floor takes the later of the two. Days union, so without this a
    // reset on the phone would be silently undone by the next pull from the
    // laptop — and taking the later date also means a reset can never be
    // un-done by an older device that has not heard about it yet.
    // T-054: Monk Mode merges per day, plan and loop by the newer `at`, and
    // never deletes. While MONK_SYNCS is false a remote `monk` is not read at all.
    if (MONK_SYNCS && r.monk && typeof r.monk === "object") changed += mergeMonk(r.monk);

    const rf = (r.settings || {}).streakFrom;
    if (rf && rf > (S.settings.streakFrom || "")) { S.settings.streakFrom = rf; changed++; }

    // T-067 step 3: practice answers merge per item; the newer `at` wins, and an
    // item only one side has is kept. Nothing is deleted.
    if (r.practice && typeof r.practice === "object") {
      if (!S.practice || typeof S.practice !== "object") S.practice = {};
      Object.keys(r.practice).forEach(k => {
        const theirs = r.practice[k];
        if (!theirs || typeof theirs !== "object") return;
        Object.keys(theirs).forEach(id => {
          const t = theirs[id];
          if (!t || typeof t !== "object") return;
          const mine = S.practice[k] || (S.practice[k] = {});
          if (!mine[id] || (t.at || "") > (mine[id].at || "")) { mine[id] = t; changed++; }
        });
      });
    }

    // T-069: checkpoint ticks merge per item like practice answers: the newer `at`
    // wins, an item only one side has is kept, and nothing is deleted. Anything
    // that is not an object (an array included) is skipped.
    const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
    if (isObj(r.checkpoints)) {
      if (!isObj(S.checkpoints)) S.checkpoints = {};
      Object.keys(r.checkpoints).forEach(c => {
        const theirs = r.checkpoints[c];
        if (!isObj(theirs)) return;
        Object.keys(theirs).forEach(id => {
          const t = theirs[id];
          if (!isObj(t)) return;
          const mine = isObj(S.checkpoints[c]) ? S.checkpoints[c] : (S.checkpoints[c] = {});
          const m = isObj(mine[id]) ? mine[id] : null;
          if (!mine[id] || String(t.at || "") > String((m && m.at) || "")) { mine[id] = t; changed++; }
        });
      });
    }

    // T-065: the Monk start date, the one piece of Monk that syncs. First write
    // wins: a side with none takes the other's, and with two the EARLIER date
    // stands, so every device settles on the same day and an older device that
    // has not heard of the start can never clear it. A remote value that is not
    // a date is ignored.
    const rm = r.monkStart;
    if (/^\d{4}-\d{2}-\d{2}$/.test(rm || "") && (!S.monkStart || rm < S.monkStart)) { S.monkStart = rm; changed++; }

    // Ledgers stay per device and are never re-hashed: rewriting a chain would
    // orphan any head hash already published as an anchor.
    const ledgers = remote.ledgers || {};
    Object.keys(ledgers).forEach(dev => {
      if (dev === S.settings.deviceId) return;
      const theirs = ledgers[dev] || [];
      const mineForeign = S.foreignLedgers[dev] || [];
      if (theirs.length > mineForeign.length) { S.foreignLedgers[dev] = theirs; changed++; }
    });
    // Gates: last writer wins on `at`, per gate (T-038). They used to merge as
    // "a truthy remote fills a falsy local", so an unmark (false) was undone
    // by the next pull and a push kept the pass on the remote for good. After
    // the ledgers, so a remote legacy `true` can find its own gate event.
    Object.keys(r.gates || {}).forEach(k => {
      const theirs = gateRec(r.gates[k], k), mine = gateRec(S.gates[k], k);
      if ((theirs.at || "") > (mine.at || "")) { S.gates[k] = theirs; changed++; }
    });
    return { changed: changed };
  }

  // Two quiz records, one result. The pass date and time come from the
  // earlier pass; firstTry, total and attempts come TOGETHER from the better
  // sitting — the higher share right on the first try (then the more
  // questions) — never mixed across two sittings (review r1: 5 of 3).
  function mergeQuiz(a, b) {
    if (!a || !a.passedAt) return b && b.passedAt ? b : (a || null);
    if (!b || !b.passedAt) return a;
    const first = (b.passedAt + (b.at || "")) < (a.passedAt + (a.at || "")) ? b : a;
    const share = x => (+x.total > 0 ? (+x.firstTry || 0) / +x.total : 0);
    const better = share(b) > share(a) || (share(b) === share(a) && (+b.total || 0) > (+a.total || 0)) ? b : a;
    return { passedAt: first.passedAt, at: first.at, firstTry: better.firstTry, total: better.total, attempts: better.attempts };
  }

  // ---- T-054: Monk Mode's store. Created on the first write (never by a
  // render); the four seed loops come with the first loops object.
  function monkStore() {
    if (!S.monk || typeof S.monk !== "object") S.monk = {};
    const m = S.monk;
    if (!m.days || typeof m.days !== "object") m.days = {};
    if (!m.plans || typeof m.plans !== "object") m.plans = {};
    if (!m.loops || typeof m.loops !== "object") m.loops = monkSeedLoops();
    return m;
  }
  function mergeMonk(rm) {
    const m = monkStore();
    let n = 0;
    ["days", "plans", "loops"].forEach(part => {
      const theirs = rm[part] || {};
      Object.keys(theirs).forEach(k => {
        const t = theirs[k], mine = m[part][k];
        if (!t || typeof t !== "object") return;
        if (!mine || (t.at || "") > (mine.at || "")) { m[part][k] = t; n++; }
      });
    });
    return n;
  }
  // Every monk write ends here: it is a save() like any other, but while
  // MONK_SYNCS is false it arms no push — the push would carry nothing of it,
  // and its commit time alone would say when a prayer was ticked.
  function monkSave() {
    if (MONK_SYNCS) { save(); return; }
    syncQuiet++;
    try { save(); } finally { syncQuiet--; }
  }

  // One code path for both directions so the manual buttons and the automatic
  // pull-on-open cannot drift apart.
  let syncBusy = false;
  // T-058: offline is not a failure. A request the network never carried is
  // not GitHub's answer, so it records no syncError: no banner, no repaint, and
  // never the rejection latch. What it owes is remembered (below), and the
  // `online` event (boot) pushes once through armPush, the same automatic
  // path a save takes, so every rule below still holds.
  const offline = () => navigator.onLine === false;
  // T-058 r1: navigator.onLine stays true on a Wi-Fi with no internet behind
  // it. So the app also goes by its own requests: one that got no answer at
  // all (the sync, or the lesson's check in probeNet) sets netDown, and any
  // answer clears it. Memory only; a launch finds out again.
  let netDown = false;
  const noNet = () => offline() || netDown;
  // T-058 r2: a sync's lost request is a question, not an answer. One reset
  // connection used to hide every video for the rest of the session: netDown
  // was set, the lesson drew its panel, and nothing asked again. Now the app
  // asks the network itself (probeNet) before it believes a sync, and only
  // the probe's own failure (sure) takes away a frame that is still loading.
  function netState(down, sure) {
    if (down && sure) videoGone();
    if (netDown === down) return;
    netDown = down;
    paintSync();
    if (!down) { if (!offline()) videoBack(); }
    else if (!sure) probeNet();
  }
  // T-058 r2: iOS cuts a page's requests as it goes to the background, so a
  // request that was out while the page was hidden says nothing about the
  // network: it leaves netDown alone (a sync only marks itself owed). A mark
  // taken as a request starts; hiddenSince(mark) is true if the page was
  // hidden then, is now, or was in between. Coming back to the foreground
  // with netDown set asks the network again.
  let hides = 0;
  const hiddenMark = () => document.visibilityState === "hidden" ? -1 : hides;
  const hiddenSince = m => m === -1 || m !== hides || document.visibilityState === "hidden";
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hides++;
    else if (netDown) probeNet();
  });
  // T-058 r1: a sync this device owes — saved work not yet pushed, or a sync
  // the network did not carry — kept in its own key, NOT in darhikmah_v1, so
  // the state's shape is untouched and the debt outlives the app being closed
  // offline. A counter: a push clears it only when no save came in while that
  // push was out. While it is set, boot and coming back to the page push (a
  // push merges first, so nothing a pull would bring is lost).
  const OWED = "brickford_sync_pending";
  const owedMark = () => { try { return localStorage.getItem(OWED); } catch (e) { return null; } };
  function markOwed() { try { localStorage.setItem(OWED, String((parseInt(owedMark(), 10) || 0) + 1)); } catch (e) {} }
  function clearOwed(mark) { try { if (owedMark() === mark) localStorage.removeItem(OWED); } catch (e) {} }
  // A push asked for while another sync was out: run once that one is done.
  let pushAgain = false;
  const OFFLINE_SAY = "Offline — this device will sync when the connection is back.";
  // The sync status in words, wherever it is drawn (the dashboard row, /sync).
  // The online and offline events repaint these words in place: never the page.
  // A rejected token comes first (r1): latched, this device will not sync when
  // the connection is back either, so "will sync" would be a promise it
  // cannot keep.
  const latched = () => !!(S.settings.syncError && S.settings.syncError.fatal);
  function syncWords() {
    const last = S.settings.lastSyncAt || S.settings.lastSync;
    if (latched()) return { t: "Synced", v: "failing" };
    return noNet() ? { t: "Offline · will sync", v: agoLabel(last) }
      : { t: "Synced", v: S.settings.syncError ? "failing" : agoLabel(last) };
  }
  const syncHead = () => !ghToken() ? "Not connected" : latched() ? "Connected, but failing" : noNet() ? "Offline · will sync"
    : S.settings.syncError ? "Connected, but failing" : "Connected";
  function paintSync() {
    const w = syncWords();
    $$("#view [data-sync-t]").forEach(el => { el.textContent = w.t; });
    $$("#view [data-sync-v]").forEach(el => { el.textContent = w.v; });
    $$("#view [data-sync-head]").forEach(el => { el.textContent = syncHead(); });
  }
  // A sync that fails silently is worse than one that never ran: the device goes
  // on looking connected while its record quietly diverges. `say` only ever
  // reaches the /sync page, and four of the five callers pass nothing - the boot
  // pull, the pull on resume, the pagehide push and the debounced push after
  // every save were all discarding their errors. These two record the outcome
  // where the rest of the UI can see it.
  function syncOk() {
    // A first successful sync, or one that clears a failure, changes what the
    // status indicator should say even when the merge moved nothing. Without
    // this the dashboard sat on "never" while lastSyncAt was already recorded -
    // the same class of lie as the silent failure, pointing the other way.
    const transition = !S.settings.lastSyncAt || !!S.settings.syncError;
    syncQuiet++;
    S.settings.lastSync = todayISO();
    S.settings.lastSyncAt = new Date().toISOString();
    S.settings.syncError = null;
    save();
    syncQuiet--;
    paintSync();   // T-058: "just now", in place
    if (transition && !rendering) render({ background: true });
  }
  // A rejected token is not a bad moment on the network, it is a configuration
  // that will fail identically every time. Marking it lets syncSoon stop
  // arming pushes that cannot succeed — otherwise every save pokes a dead
  // endpoint forever, two API calls at a time.
  const FATAL_SYNC = /not accessible|token rejected|can't reach|bad credentials|requires authentication|401|403/i;
  const TOKEN_REJECTED = "Token rejected \u2014 it needs Contents: Read and write on " + SYNC_REPO + ".";
  function syncFailed(msg) {
    syncQuiet++;
    const text = String(msg || "Sync failed");
    S.settings.syncError = { msg: text, at: new Date().toISOString(), fatal: FATAL_SYNC.test(text) };
    save();
    syncQuiet--;
  }
  function runSync(dir, say) {
    say = say || function () {};
    if (!ghToken()) return Promise.resolve(false);
    if (syncBusy) { if (dir === "push") pushAgain = true; return Promise.resolve(false); }
    if (offline()) { markOwed(); say(OFFLINE_SAY); return Promise.resolve(false); }
    syncBusy = true;
    const seen = hiddenMark();   // T-058 r2: a request cut while hidden is not the network
    say("Contacting GitHub\u2026");
    return ghFetch("GET").then(res => {
      netState(false);   // an answer, whatever it says: the network is there
      return res.status === 404 ? repoReachable(res) : res;
    }).then(res => {
      if (res.status === 404) return { missing: true };   // the repo answered: only the file is missing
      if (res.status === 401 || res.status === 403) throw new Error(TOKEN_REJECTED);
      if (!res.ok) throw new Error("GitHub returned " + res.status + ".");
      return res.json();
    }).then(file => {
      const remote = file.missing ? null
        : JSON.parse(decodeURIComponent(escape(atob((file.content || "").replace(/\n/g, "")))));
      if (dir === "pull") {
        if (!remote) { say("Nothing stored yet \u2014 push from the device that has your progress."); return false; }
        syncQuiet++;
        const r = mergeState(remote);
        syncQuiet--;
        syncOk();
        say("");
        if (r.changed) { render({ background: true }); toast("Pulled \u2014 " + r.changed + " change" + (r.changed === 1 ? "" : "s") + " merged."); }
        return true;
      }
      // A push MUST merge before it writes. This fetched the file only for its
      // sha and then wrote local state straight over the top, which made every
      // push whole-file last-writer-wins and defeated the entire point of the
      // field-level merge below it.
      //
      // The failure it caused: the laptop pushes a day's work, then the phone —
      // still holding yesterday's state — backgrounds and pushes, and the laptop's
      // day is gone from the remote. Both devices then look like they "don't
      // sync", because each keeps seeing its own stale copy come back.
      //
      // Merging first makes a push safe from any device in any order.
      let mergedIn = 0;
      if (remote) {
        syncQuiet++;
        mergedIn = mergeState(remote).changed;
        syncQuiet--;
      }
      const mark = owedMark();   // what this push carries; a later save keeps the debt
      const body = {
        message: "progress: " + todayISO() + " from " + S.settings.deviceId +
          (mergedIn ? " (merged " + mergedIn + ")" : ""),
        content: btoa(unescape(encodeURIComponent(JSON.stringify(syncPayload(), null, 1)))),
      };
      if (!file.missing && file.sha) body.sha = file.sha;
      return ghFetch("PUT", body).then(res2 => res2.status === 404 ? repoReachable(res2) : res2).then(res2 => {
        if (res2.status === 409) throw new Error("The remote moved while pushing. Pull, then push again.");
        if (!res2.ok) return res2.json().then(j => { throw new Error(j.message || ("GitHub returned " + res2.status)); });
        clearOwed(mark);
        syncOk(); say("");
        // If the push pulled work in on its way past, the screen is out of date.
        if (mergedIn) { render({ background: true }); toast("Pushed — " + mergedIn + " change" + (mergedIn === 1 ? "" : "s") + " merged in."); }
        else toast("Pushed.");
        return true;
      });
    }).catch(err => {
      // T-058: the connection went while the request was out, or (r1) the
      // request got no answer at all: offline either way, not an error.
      // HTTP statuses (a rejected token, a 409, a 500) go on as before.
      if (offline() || err.network) { markOwed(); if (!hiddenSince(seen)) netState(true); say(OFFLINE_SAY); return false; }
      const before = S.settings.syncError && S.settings.syncError.msg;
      syncFailed(err.message);
      say('<span style="color:var(--bad);">' + esc(err.message) + "</span>");
      // Re-render so the banner appears on whatever page is open, not just on
      // /sync where `say` lands — but only when the banner would actually
      // CHANGE. Repainting on every repeat of a failure the screen is already
      // showing is how a broken token turned into a render loop; the hundredth
      // identical error says nothing the first one did not.
      if (!rendering && before !== err.message) render({ background: true });
      return false;
    }).then(v => {
      syncBusy = false;
      if (pushAgain) { pushAgain = false; runSync("push"); }
      return v;
    });
  }

  // Push shortly after progress changes, so sync is not a chore to remember.
  let pushTimer = null;
  function syncSoon() {
    if (!ghToken() || syncQuiet) return;
    markOwed();   // T-058 r1: owed until a push carries it, even across a relaunch
    armPush();
  }
  function armPush() {
    if (!ghToken()) return;
    // Latched off after a rejection. syncOk() clears syncError, and connecting
    // or forgetting a token clears it too, so a fixed token lifts this on the
    // next manual pull or push — which is exactly when you would try again.
    if (S.settings.syncError && S.settings.syncError.fatal) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => runSync("push"), 4000);
  }

  function syncPayload() {
    const state = {};
    ["lessons", "problems", "quizAttempts", "quizMisses", "diag", "gates", "studyDays",
     "weeks", "labs", "psets", "electives", "treasury", "review", "concepts", "anchors", "reps"]
      .forEach(k => state[k] = S[k]);
    state.settings = { theme: S.settings.theme, dailyStart: S.settings.dailyStart, streakFrom: S.settings.streakFrom };
    // T-054: Monk Mode is private until T-053; see MONK_SYNCS.
    if (MONK_SYNCS && S.monk) state.monk = S.monk;
    // T-065: the start date alone leaves the device; nothing else of Monk does.
    if (S.monkStart) state.monkStart = S.monkStart;
    // T-067 step 3: practice answers, once there are any. The Anthropic key is not
    // in S at all (localStorage brickford_anthropic_key), so it cannot travel.
    if (S.practice && Object.keys(S.practice).length) state.practice = S.practice;
    // T-069: checkpoint ticks, once there are any.
    if (S.checkpoints && Object.keys(S.checkpoints).length) state.checkpoints = S.checkpoints;
    const ledgers = Object.assign({}, S.foreignLedgers);
    ledgers[S.settings.deviceId] = S.ledger;
    return { v: 1, updatedAt: new Date().toISOString(), device: S.settings.deviceId, state: state, ledgers: ledgers };
  }

  // ---------- SHA-256, synchronous, no dependencies ----------
  // The record's hash chain needs hashing inside the existing save paths.
  // crypto.subtle is async and would turn every checkbox handler into a
  // promise, so this is the plain implementation. Verified against Node's
  // crypto for the padding boundaries (55/56/63/64 bytes) and unicode.
  const sha256 = (function () {
    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    return function (msg) {
      const bytes = [];
      for (let i = 0; i < msg.length; i++) {
        let c = msg.codePointAt(i);
        if (c > 0xffff) i++;
        if (c < 0x80) bytes.push(c);
        else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
      const hi = Math.floor(bytes.length / 536870912), lo = (bytes.length * 8) >>> 0;
      bytes.push(0x80);
      while (bytes.length % 64 !== 56) bytes.push(0);
      bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
                 (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
      let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
      const w = new Array(64);
      for (let off = 0; off < bytes.length; off += 64) {
        for (let i = 0; i < 16; i++)
          w[i] = ((bytes[off+i*4] << 24) | (bytes[off+i*4+1] << 16) | (bytes[off+i*4+2] << 8) | bytes[off+i*4+3]) >>> 0;
        for (let i = 16; i < 64; i++) {
          const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
          const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
          w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
        }
        let a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
        for (let i = 0; i < 64; i++) {
          const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
          const ch = (e & f) ^ (~e & g);
          const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
          const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
          const mj = (a & b) ^ (a & c) ^ (b & c);
          const t2 = (S0 + mj) >>> 0;
          h=g; g=f; f=e; e=(d + t1) >>> 0; d=c; c=b; b=a; a=(t1 + t2) >>> 0;
        }
        H = [(H[0]+a)>>>0,(H[1]+b)>>>0,(H[2]+c)>>>0,(H[3]+d)>>>0,(H[4]+e)>>>0,(H[5]+f)>>>0,(H[6]+g)>>>0,(H[7]+h)>>>0];
      }
      return H.map(x => x.toString(16).padStart(8, "0")).join("");
    };
  })();

  // ---------- the record: an append-only hash chain ----------
  // Every entry commits to the one before it, so removing or editing any past
  // entry changes every hash after it and the chain fails to verify. That
  // proves internal consistency; it cannot prove *when* something happened on
  // its own — for that the head hash gets published somewhere with its own
  // timestamp (see anchors on the Record page).
  const GENESIS = "brickford-genesis";
  // Sorted keys so the same entry always hashes identically.
  function canon(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  }
  function logEvent(type, ref, data) {
    const prev = S.ledger.length ? S.ledger[S.ledger.length - 1].hash : GENESIS;
    // The data is hashed as it will be STORED: a JSON round trip drops an
    // undefined field and turns NaN into null here, as the save will, so the
    // chain verifies the same after a reload (T-028 review 1: a rep logged
    // with seconds undefined broke the chain for good).
    const e = { i: S.ledger.length, ts: new Date().toISOString(), type: type, ref: String(ref || ""), data: data ? JSON.parse(JSON.stringify(data)) : {}, prev: prev };
    e.hash = sha256(canon(e));
    S.ledger.push(e);
    save();
    syncSoon();
    return e;
  }
  function verifyChain(list) {
    const L = list || S.ledger;
    for (let i = 0; i < L.length; i++) {
      const e = L[i];
      const body = { i: e.i, ts: e.ts, type: e.type, ref: e.ref, data: e.data, prev: e.prev };
      if (e.i !== i || e.prev !== (i ? L[i - 1].hash : GENESIS) || sha256(canon(body)) !== e.hash)
        return { ok: false, brokenAt: i, count: L.length };
    }
    return { ok: true, count: L.length, head: L.length ? L[L.length - 1].hash : GENESIS };
  }
  const chainHead = () => (S.ledger.length ? S.ledger[S.ledger.length - 1].hash : GENESIS);

  // ---------- computed ----------
  const dsaCount = () => Object.values(S.problems).filter(Boolean).length;
  const revenueTotal = () => S.treasury.entries.reduce((a, e) => a + (+e.amount || 0), 0);
  function streak() {
    const set = new Set(S.studyDays);
    const floor = S.settings.streakFrom || "";
    let n = 0;
    let cur = todayISO();
    // The streak survives until today ends, and a rest day is scheduled time
    // off — stepping over it must not end the run, or the platform punishes you
    // for keeping to its own plan. Rest days are skipped, never counted.
    if (!set.has(cur)) cur = addDaysISO(cur, -1);
    for (let guard = 0; guard < 4000; guard++) {
      // A reset draws a line: days before it are still sealed and still in the
      // record, they just belong to the previous run.
      if (cur < floor) break;
      if (isRestDay(cur)) { cur = addDaysISO(cur, -1); continue; }
      if (!set.has(cur)) break;
      n++;
      cur = addDaysISO(cur, -1);
    }
    return n;
  }
  // The longest run ever recorded, ignoring resets — so zeroing the counter
  // cannot erase the fact that you once went 21 days. Same rules: rest days are
  // stepped over, never counted.
  function bestStreak() {
    const days = S.studyDays.slice().sort();
    let best = 0, run = 0, prev = null;
    days.forEach(d => {
      if (prev) {
        let gap = addDaysISO(prev, 1);
        while (gap < d && isRestDay(gap)) gap = addDaysISO(gap, 1);
        run = gap === d ? run : 0;
      }
      run++;
      if (run > best) best = run;
      prev = d;
    });
    return best;
  }
  function bestQuiz(bankId) {
    const at = S.quizAttempts[bankId] || [];
    return at.length ? Math.max(...at.map(a => a.pct)) : null;
  }
  // Miss pool: wrong answers join, later correct answers on the same question leave.
  function updateMisses(bankId, missed, correct) {
    const cur = new Set(S.quizMisses[bankId] || []);
    (correct || []).forEach(i => cur.delete(i));
    (missed || []).forEach(i => cur.add(i));
    S.quizMisses[bankId] = Array.from(cur);
    save();
  }
  function missPool() {
    return Object.keys(S.quizMisses).flatMap(b =>
      (S.quizMisses[b] || [])
        .filter(i => D.QUIZZES[b] && D.QUIZZES[b].questions[i] != null)
        .map(i => ({ bankId: b, idx: i })));
  }
  function lessonKey(cid, u, i) { return cid + "." + u + "." + i; }
  function courseLessonStats(c) {
    let total = 0, done = 0, verified = 0;
    (c.units || []).forEach((u, ui) => u.lessons.forEach((_, li) => {
      total++;
      const st = S.lessons[lessonKey(c.id, ui, li)] || {};
      if (st.done) done++;
      if (st.verified) verified++;
    }));
    return { total, done, verified };
  }

  // ---------- watched is not learned ----------
  // Two separate numbers, deliberately. Coverage is how much of the syllabus
  // you have sat through; mastery is how much you have proven by recalling it
  // cold, solving problems unaided, and explaining it. A video you watched
  // moves coverage and nothing else.
  const PRACTICE_TARGET = 3;         // problems solved unaided per lecture
  const RECALL_MIN = 120;            // characters of a real blank-page attempt
  const EXPLAIN_MIN = 80;            // characters of a plain-language explanation
  // Three problems is right for a 50-minute MIT lecture and absurd for a
  // 10-minute chapter. A gate that is disproportionate gets faked, and a faked
  // gate destroys the value of the whole record.
  function practiceTarget(l) {
    if (l && l.solve) return l.solve;
    const m = l && l.min;
    if (!m) return 2;
    if (m <= 15) return 1;
    if (m <= 35) return 2;
    return 3;
  }
  // T-067 step 3: a lecture with practice items counts the items marked right
  // (or "got it") instead of the manual counter, and asks for no more than it has.
  function practiceNeed(l, k) {
    const n = k ? practiceItems(k).length : 0;
    return n ? Math.min(practiceTarget(l), n) : practiceTarget(l);
  }
  function lessonGates(st, l, k) {
    st = st || {};
    const need = practiceNeed(l, k);
    const solved = k && practiceItems(k).length ? practiceSolvedN(k) : (st.solved || 0);
    return [
      { id: "recall", label: "Recalled cold", ok: (st.recall || "").trim().length >= RECALL_MIN,
        hint: "write what the lecture established, from memory" },
      { id: "rebuild", label: "Rebuilt from memory", ok: [0, 1, 2].every(i => (st.checks || [])[i]),
        hint: "tick the three rebuild steps" },
      { id: "solve", label: solved + " of " + need + " problems unaided", ok: solved >= need,
        hint: "solve " + need + " problems without help" },
      { id: "explain", label: "Explained plainly", ok: (st.notes || "").trim().length >= EXPLAIN_MIN,
        hint: "explain it in a few plain sentences" },
    ];
  }
  const lessonCanVerify = (st, l, k) => lessonGates(st, l, k).every(g => g.ok);

  // ---------- T-067 step 3: practice items ----------
  // DAR.PRACTICE[lessonKey] (platform/data/practice-*.js), answered under the
  // lecture's quiz. State is S.practice[lessonKey][itemId] = {answer, mark, at}
  // (plus ticks for a checklist, grade for a Claude grading), merged per item by
  // `at`. A missed or partly item goes into the spaced review under its own key,
  // "p:<lessonKey>:<itemId>", and comes back in Recall.
  const WRITE_MIN = 80;                                  // characters of a real written attempt
  const practiceItems = k => ((D.PRACTICE || {})[k]) || [];
  const practiceOf = (k, id) => ((S.practice || {})[k] || {})[id] || null;
  const practiceKey = (k, id) => "p:" + k + ":" + id;
  const isPracticeKey = k => /^p:[^:]+:[^:]+$/.test(k);
  function practiceRef(pk) {
    const m = /^p:([^:]+):([^:]+)$/.exec(pk);
    const it = m ? practiceItems(m[1]).find(x => x.id === m[2]) : null;
    return it ? { k: m[1], id: m[2], it } : null;
  }
  const practiceSolvedN = k => practiceItems(k).filter(it => (practiceOf(k, it.id) || {}).mark === "ok").length;

  // ---------- spaced recall ----------
  // A verified lecture comes back on a widening schedule. Forgetting it resets
  // the interval; recalling it solidly pushes it further out.
  const BOXES = [2, 7, 21, 60, 120];
  function scheduleReview(k, box) {
    const b = Math.max(0, Math.min(BOXES.length - 1, box || 0));
    S.review[k] = { box: b, due: addDaysISO(todayISO(), BOXES[b]), last: todayISO(),
                    lapses: (S.review[k] && S.review[k].lapses) || 0 };
  }
  function reviewsDue() {
    const today = todayISO();
    return Object.keys(S.review).filter(k => {
      if (isPracticeKey(k)) return !!practiceRef(k) && S.review[k].due <= today;
      const st = S.lessons[k];
      return st && st.verified && S.review[k].due <= today;
    }).sort((a, b) => S.review[a].due < S.review[b].due ? -1 : 1);
  }
  function lessonLabel(k) {
    const parts = k.split(".");
    const c = D.COURSES.find(x => x.id === parts[0]);
    if (!c || !c.units[parts[1]] || !c.units[parts[1]].lessons[parts[2]]) return k;
    return { code: c.code, cid: c.id, ui: +parts[1], li: +parts[2], title: c.units[parts[1]].lessons[parts[2]].t };
  }
  function courseMastery(c) {
    if (c.tracker) {
      const p = dsaCount() / 150;
      const q = bestQuiz(c.quiz);
      return Math.round((q == null ? p : p * 0.6 + (q / 100) * 0.4) * 100);
    }
    const { total, verified } = courseLessonStats(c);
    const lr = total ? verified / total : 0;
    const q = c.quiz ? bestQuiz(c.quiz) : null;
    return Math.round((q == null ? lr : lr * 0.6 + (q / 100) * 0.4) * 100);
  }
  // How much of the syllabus has been sat through — progress, not proof.
  function courseCoverage(c) {
    if (c.tracker) return Math.round(dsaCount() / 150 * 100);
    const { total, done } = courseLessonStats(c);
    return total ? Math.round(done / total * 100) : 0;
  }
  function standing(pct) {
    return pct >= 85 ? ["Mastered", "A"] : pct >= 70 ? ["Proficient", "B"] :
           pct >= 50 ? ["Developing", "C"] : pct > 0 ? ["Started", "D"] : ["Not begun", "—"];
  }
  function currentFocus() {
    const w = weekNumber();
    const row = D.WEEK_PLAN.find(r => w >= r.from && w <= r.to) || D.WEEK_PLAN[D.WEEK_PLAN.length - 1];
    return { week: w, focus: row.focus, tag: row.tag, phase: row.phase };
  }
  // A gate as stored (T-038): { date, at, passed } — the local date it was
  // passed, the instant this record was written (ISO, what the merge
  // compares), and whether it is passed. The older shapes are read, never
  // rewritten here:
  //   "YYYY-MM-DD"  passed that date, at = that date's local midnight;
  //   false/absent  not passed, no time (any timed record beats it);
  //   true          (old backups) passed on the local date of its last passing
  //                 `gate` ledger event, else on START_DATE. Never "today": a
  //                 pass that moved with the clock slid every later target daily.
  function gateRec(raw, n) {
    if (raw && typeof raw === "object")
      return { date: raw.date || null, at: raw.at || null, passed: raw.passed === true && !!raw.date };
    const midnight = iso => { const p = iso.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]).toISOString(); };
    if (typeof raw === "string" && /^\d{4}-\d\d-\d\d$/.test(raw)) return { date: raw, at: midnight(raw), passed: true };
    if (raw === true) {
      let ts = null;
      [S.ledger || []].concat(Object.values(S.foreignLedgers || {})).forEach(L => (L || []).forEach(e => {
        if (e && e.type === "gate" && e.ref === "gate" + n && e.data && e.data.passed && e.ts && (!ts || e.ts > ts)) ts = e.ts;
      }));
      return ts ? { date: localISO(new Date(ts)), at: ts, passed: true } : { date: D.START_DATE, at: midnight(D.START_DATE), passed: true };
    }
    return { date: null, at: null, passed: false };
  }
  // Adaptive schedule: a gate's target = the previous gate's completion date
  // (its target while still open) + this gate's duration. Passing early pulls
  // every later target earlier.
  // T-084: a gate's length is its share of the cumulative months, rounded at each boundary
  // (round(cum x 30.4) - round(previous cum x 30.4)), so an on-schedule plan's last target is
  // exactly planDays() - the baseline - however the months round one by one (2/4/5/4/9 rounded
  // gate by gate is 731 study days against a baseline of 730, and a fresh plan read "behind").
  // For 2/4/6/6/18 the two rules gave the same days except Gate 2/3's split (122/182 -> 121/183).
  function gatePlan() {
    let base = D.START_DATE, cum = 0;
    return D.GATES.map(g => {
      const rec = gateRec(S.gates[g.n], g.n);
      const doneDate = rec.passed ? rec.date : null;
      const len = Math.round((cum + g.months) * 30.4) - Math.round(cum * 30.4);
      cum += g.months;
      const target = addStudyDays(base, len);
      base = doneDate || target;
      return Object.assign({}, g, { target, doneDate });
    });
  }
  function nextGate() { return gatePlan().find(g => !g.doneDate); }
  // T-084: the plan's length in study days, from the gate sum (24 study-months x 30.4 = 730).
  // Every hard-coded length of the three-year plan the code used to carry is this now: the final day is dateForStudy(planDays() - 1),
  // and the gate baseline addStudyDays(START_DATE, planDays()) lands one study day after it.
  const planDays = () => Math.round(D.GATES.reduce((a, g) => a + g.months, 0) * 30.4);
  // The one way a gate changes (T-038), behind the Transcript's confirm
  // sheet. Only the next open gate can be passed and only the last passed one
  // unmarked; anything else is refused and changes nothing. One save(): the
  // gate event's.
  function setGate(n, pass) {
    const plan = gatePlan();
    const g = pass ? plan.find(x => !x.doneDate) : plan.filter(x => x.doneDate).pop();
    if (!g || g.n !== n) return false;
    S.gates[n] = { date: pass ? todayISO() : null, at: new Date().toISOString(), passed: !!pass };
    logEvent("gate", "gate" + n, { passed: !!pass });
    return true;
  }
  function currentPhase() {
    const w = weekNumber();
    return w > 78 ? 3 : w > 26 ? 2 : w > 2 ? 1 : 0;
  }
  function planDrift() {
    const plan = gatePlan();
    const last = plan[plan.length - 1];
    const baseline = addStudyDays(D.START_DATE, planDays());
    const projected = last.doneDate || last.target;
    return { projected, baseline, aheadDays: daysBetween(projected, baseline) };
  }

  // ---------- calendar (Google-native, no OAuth, no API key) ----------
  function pad2(n) { return String(n).padStart(2, "0"); }
  function ymd(iso) { return iso.replace(/-/g, ""); }
  function addDaysISO(iso, n) {
    const p = iso.split("-").map(Number);
    const d = new Date(p[0], p[1] - 1, p[2] + n);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function dailyStartTime() { return (S.settings.dailyStart || "08:00").split(":").map(Number); }
  function addMinutesClock(hhmm, mins) {
    const [h, m] = hhmm.split(":").map(Number);
    const t = ((h * 60 + m + mins) % 1440 + 1440) % 1440;
    return pad2(Math.floor(t / 60)) + ":" + pad2(t % 60);
  }
  function addMinutesClock(hhmm, mins) {
    const [h, m] = hhmm.split(":").map(Number);
    const total = h * 60 + m + mins;
    return pad2(Math.floor((total % 1440) / 60)) + ":" + pad2(total % 60);
  }
  // Google's own "quick add" URL — opens Calendar with the event pre-filled.
  // No sign-in flow of ours, no client ID, no API key: it's the same link
  // any "Add to Google Calendar" button on the web uses.
  function gcalUrl(title, details, opts) {
    opts = opts || {};
    let dates;
    if (opts.allDay) {
      dates = ymd(opts.startDate) + "/" + ymd(addDaysISO(opts.endDate || opts.startDate, 1));
    } else {
      const [sh, sm] = opts.atTime ? opts.atTime.split(":").map(Number) : dailyStartTime();
      const startMin = sh * 60 + sm, endMin = startMin + (opts.durationMin || 60);
      const t = m => pad2(Math.floor((m % 1440) / 60)) + pad2(m % 60) + "00";
      dates = ymd(opts.startDate) + "T" + t(startMin) + "/" + ymd(opts.startDate) + "T" + t(endMin);
    }
    const params = new URLSearchParams({ action: "TEMPLATE", text: title, dates, details: details || "" });
    if (opts.recur) params.set("recur", "RRULE:" + opts.recur);
    return "https://calendar.google.com/calendar/render?" + params.toString();
  }
  function buildICS() {
    const [sh, sm] = dailyStartTime();
    const endMin = sh * 60 + sm + 300; // ~5h Deep Track block
    const t = m => pad2(Math.floor((m % 1440) / 60)) + pad2(m % 60) + "00";
    const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const esc = s => String(s).replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
    const events = [];
    // Day 1 is never a rest day by construction, but anchor explicitly so this
    // survives a future change to REST_DOW.
    let icsFrom = D.START_DATE;
    while (isRestDay(icsFrom)) icsFrom = addDaysISO(icsFrom, 1);
    events.push([
      "BEGIN:VEVENT", "UID:brickford-daily@brickford.local", "DTSTAMP:" + stamp,
      "DTSTART:" + ymd(icsFrom) + "T" + t(sh * 60 + sm),
      "DTEND:" + ymd(icsFrom) + "T" + t(endMin),
      // Six days, not seven. BYDAY lists every day except the rest day.
      "RRULE:FREQ=WEEKLY;BYDAY=" + ICS_STUDY_DAYS,
      "SUMMARY:Brickford — Deep Track",
      "DESCRIPTION:" + esc("Theory ~2h, Build ~1.5h, Drill ~10min, Publish ~30min. Open Today for today's exact plan."),
      "END:VEVENT",
    ].join("\r\n"));
    // The first revision Sunday (T-056 r2): never one before a week has run.
    const sunday = revisionWeek(1).sun;
    events.push([
      "BEGIN:VEVENT", "UID:brickford-review@brickford.local", "DTSTAMP:" + stamp,
      "DTSTART:" + ymd(sunday) + "T180000", "DTEND:" + ymd(sunday) + "T183000",
      "RRULE:FREQ=WEEKLY;BYDAY=SU",
      "SUMMARY:Brickford — Weekly Review (seal the week)",
      "DESCRIPTION:" + esc("No shipped artifact = a failed week. Fill the row before the day ends."),
      "END:VEVENT",
    ].join("\r\n"));
    gatePlan().filter(g => !g.doneDate).forEach(g => {
      events.push([
        "BEGIN:VEVENT", "UID:brickford-gate" + g.n + "@brickford.local", "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + ymd(g.target), "DTEND;VALUE=DATE:" + ymd(addDaysISO(g.target, 1)),
        "SUMMARY:" + esc("Brickford Gate " + g.n + " — " + g.label),
        "DESCRIPTION:" + esc(g.req),
        "END:VEVENT",
      ].join("\r\n"));
    });
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Brickford//EN\r\nCALSCALE:GREGORIAN\r\n" + events.join("\r\n") + "\r\nEND:VCALENDAR\r\n";
  }

  function nextProblems(n) {
    const c = D.COURSES.find(x => x.tracker);
    const out = [];
    for (const cat of Object.keys(c.problems))
      for (const p of c.problems[cat])
        if (!S.problems[cat + "|" + p]) { out.push(p); if (out.length >= n) return out; }
    return out;
  }
  // The week-plan row that governs a given calendar date.
  function weekRowFor(iso) {
    // A rest day belongs to the week just worked (weekNumber's rule). Its own
    // index is -1, which read as Week 1, and Week 1's focus, every Saturday.
    const i = studyIndex(iso) >= 0 ? studyIndex(iso) : studyIndex(prevStudyDay(iso));
    const w = Math.max(1, Math.floor(Math.max(0, i) / STUDY_WEEK) + 1);
    const row = D.WEEK_PLAN.find(r => w >= r.from && w <= r.to) || D.WEEK_PLAN[D.WEEK_PLAN.length - 1];
    return { w, row };
  }
  // What was actually done on a given date — the per-day progress line.
  function dayActivity(iso) {
    let lessons = 0;
    Object.values(S.lessons).forEach(l => { if (l && l.doneAt === iso) lessons++; });
    let problems = 0;
    Object.values(S.problems).forEach(v => { if (v === iso) problems++; });
    const sealed = S.studyDays.includes(iso);
    return { lessons, problems, sealed, any: lessons + problems > 0 || sealed };
  }
  // ---------- the fixed syllabus ----------
  // Every date owns its lessons, permanently. Yesterday's content stays on
  // yesterday; tomorrow's is previewable today. Theory rotates the three
  // math courses (LA → Calc → Prob, two lessons per turn) so they advance
  // in parallel like real university courses; Build walks the AI spine in
  // order, one lesson per day. Progress never reshuffles this map.
  let _flatCache = null;
  function flatLessons(cid) {
    _flatCache = _flatCache || {};
    if (!_flatCache[cid]) {
      const c = D.COURSES.find(x => x.id === cid);
      const out = [];
      (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => out.push({ cid, ui, li, l, code: c.code })));
      _flatCache[cid] = out;
    }
    return _flatCache[cid];
  }
  // ---- pacing: real video minutes → daily quotas ----
  // effort(min) ≈ watch + notes + immediate practice = minutes × 1.8 + 4.
  // Theory block ≈ 2h (120m), Build ≈ 1.5h (90m). Short videos pack several
  // to a day; a lesson whose effort exceeds its block spans days ("day 2 of 4").
  const EFFORT = m => m * 1.8 + 4;
  const THEORY_BUDGET = 120, BUILD_BUDGET = 90;
  // The Publish block DAR.SCHEDULE has always declared at ~30 min and nothing
  // ever filled. 40 effort-minutes is the owner's call: EFFORT(20) = 40, so it
  // is twenty minutes of video a day, and the day does not grow.
  const SPEECH_BUDGET = 40;
  function packWindows(flat, from, budget) {
    const out = [];
    let i = from;
    while (i < flat.length) {
      const e = EFFORT(flat[i].l.min || 50);
      if (e > budget * 1.15) {
        const n = Math.ceil(e / budget);
        for (let k = 1; k <= n; k++) out.push({ idxs: [i], dayN: k, spanN: n });
        i++;
      } else {
        let eff = 0, j = i;
        while (j < flat.length) {
          const ej = EFFORT(flat[j].l.min || 50);
          if (ej > budget * 1.15) break;
          if (j > i && eff + ej > budget * 1.05) break;
          eff += ej; j++;
        }
        const idxs = []; for (let k = i; k < j; k++) idxs.push(k);
        out.push({ idxs });
        i = j;
      }
    }
    return out;
  }
  let _winCache = null;
  function fixedWindows(key, flat, budget) {
    _winCache = _winCache || {};
    if (!_winCache[key]) _winCache[key] = packWindows(flat, 0, budget);
    return _winCache[key];
  }
  function firstUnfinished(flat) {
    for (let i = 0; i < flat.length; i++)
      if (!(S.lessons[lessonKey(flat[i].cid, flat[i].ui, flat[i].li)] || {}).done) return i;
    return flat.length;
  }
  // The work-ahead mechanism. Past days and today are frozen (history stays
  // history; today can be completed and turn green). Days AFTER today
  // re-anchor to your first unfinished lesson: clear more than today's quota
  // and tomorrow automatically asks for the NEXT lessons, never repeats.
  // Falling behind does NOT shift dates — missed lessons stay owed on their
  // own days and the backlog counts them.
  function windowFor(key, flat, budget, slot, todaySlot) {
    const fixed = fixedWindows(key, flat, budget);
    if (planOnly) return fixed[slot] || null;        // T-043: the plan as drawn, no re-anchoring
    if (todaySlot < 0 && firstUnfinished(flat) === 0) return fixed[slot] || null;
    if (slot <= todaySlot) return fixed[slot] || null;
    const fu = firstUnfinished(flat);
    const nextFixedStart = todaySlot + 1 < fixed.length ? fixed[todaySlot + 1].idxs[0] : flat.length;
    if (fu <= nextFixedStart) return fixed[slot] || null;
    const dyn = packWindows(flat, fu, budget);
    return dyn[slot - todaySlot - 1] || null;
  }
  const THEORY_ROT = ["math110", "math120", "math130"];
  // Storytelling. Listed before the data exists on purpose: until a course with
  // one of these ids is present the Publish block simply emits nothing, so this
  // ships dark and lights up when the curriculum lands. No release coupling.
  const SPEECH_COURSES = ["spch100", "spch110"];
  const P2_DAY = 182; // day index where Phase 2 opens (week 27)
  // Pacing is calibrated to the gates: spine content done ~week 13 with
  // weeks 14-26 for the original-project block (Gate 2, month 6 = GPT from
  // scratch); papers at 3 weeks each put 8+ reimplementations before Gate 3
  // (month 12) and all 16 before Gate 4 (month 18).
  function scheduledFor(iso) {
    const d = studyIndex(iso);
    if (d < 0) return [];          // before the start, or a rest day
    // T-067: from the cutover on, Plan v2 (below). Every date before it runs the v1
    // path, unchanged, so past days keep the lessons they had.
    // T-084: from PLAN_V3_FROM on, Plan v3 (below). Before it v1/v2 run unchanged, except that
    // the maths (Theory) items of V3_MATH_FROM..PLAN_V3_FROM are dropped: those days owe no maths,
    // because v3 schedules that maths again from 30 Nov. Every date before V3_MATH_FROM is untouched.
    // T-090: the restart. PLAN_V3_FROM..V3_START is paused: those days schedule nothing and owe nothing
    // (they are not rest days; dayStatus reads them by their real activity). Plan v3 packs from V3_START.
    if (isPaused(iso)) return [];
    if (iso >= PLAN_V3_FROM) return scheduledV3(iso, d);
    const items = iso >= PLAN_V2_FROM ? scheduledV2(iso, d) : scheduledV1(iso);
    return iso >= V3_MATH_FROM ? items.filter(it => !v3Dropped(iso, it.track)) : items;
  }
  function scheduledV1(iso) {
    const d = studyIndex(iso);
    if (d < 0) return [];
    const items = [];

    // ---- Theory ----
    // Stage 1: the three math courses rotate LA→Calc→Prob, each day's quota
    // packed from REAL video minutes to fill the ~2h block — ~5 short 3B1B
    // chapters, or one 50-minute MIT lecture. Future days re-anchor if you
    // work ahead (see windowFor).
    const dT = studyAnchor();
    const rotIdx = d % 3, rot = THEORY_ROT[rotIdx];
    const rotFlat = flatLessons(rot);
    const turn = Math.floor(d / 3);
    const todayTurn = dT < 0 ? -1 : Math.floor((dT - rotIdx) / 3); // this course's last turn on/before today
    const tw = windowFor("t:" + rot, rotFlat, THEORY_BUDGET, turn, todayTurn);
    let theoryAdded = false;
    if (tw) {
      tw.idxs.forEach(k => items.push(Object.assign({ track: "Theory", dayN: tw.dayN, spanN: tw.spanN }, rotFlat[k])));
      theoryAdded = tw.idxs.length > 0;
    }
    if (!theoryAdded && d >= P2_DAY) {
      // Stage 3 (week 27+): the depth chain — Math for ML daily, then GPU &
      // Systems and LLM Engineering every 2nd day, then Research every 3rd.
      const chain = [["math210", 1], ["sys250", 2], ["ai310", 2], ["res400", 3]];
      let off = d - P2_DAY;
      for (const [cid, span] of chain) {
        const flat = flatLessons(cid);
        const len = flat.length * span;
        if (off < len) {
          items.push(Object.assign({ track: "Theory", dayN: (off % span) + 1, spanN: span }, flat[Math.floor(off / span)]));
          theoryAdded = true;
          break;
        }
        off -= len;
      }
      // Classical mechanics runs as a parallel light track rather than a link in
      // the chain: 37 lectures inserted sequentially would push systems and LLM
      // engineering back by months. One lecture every fourth day covers the
      // course across weeks 27-48 without touching the spine.
      const physFlat = flatLessons("phys100");
      const pIdx = Math.floor((d - P2_DAY) / 4);
      if ((d - P2_DAY) % 4 === 0 && pIdx >= 0 && pIdx < physFlat.length)
        items.push(Object.assign({ track: "Theory", dayN: 1, spanN: 1 }, physFlat[pIdx]));
    }
    if (!theoryAdded) {
      // Stage 2 (math done → week 26): psets and exam prep keep the blade sharp.
      items.push(d < P2_DAY
        ? { track: "Theory", pseudo: true, short: "Psets", t: "Problem sets & exam prep — MIT psets, Stat 110 practice, checkpoint exams", href: "#/workshop" }
        : { track: "Theory", pseudo: true, short: "Frontier", t: "Frontier study on your fork — new papers, ARENA, outside courses", href: "#/electives" });
    }

    // ---- Build ----
    // The spine (Zero to Hero → fast.ai), packed by real minutes into the
    // ~1.5h block: short primer videos pair up; a 2h+ Karpathy build spans
    // several days ("day 2 of 4"). Future days re-anchor if you work ahead.
    // T-067: the second-pass unit (lessons with an `alias`) is Plan v2's; the v1 spine is
    // the lessons it always had, so appending that unit moves nothing on a v1 date.
    const spineFlat = flatLessons("ai200").filter(f => !f.l.alias).concat(flatLessons("ai210"));
    const bw = windowFor("b:spine", spineFlat, BUILD_BUDGET, d, dT < 0 ? -1 : dT);
    let buildAdded = false;
    if (bw) {
      bw.idxs.forEach(k => items.push(Object.assign({ track: "Build", dayN: bw.dayN, spanN: bw.spanN }, spineFlat[k])));
      buildAdded = bw.idxs.length > 0;
    }
    if (!buildAdded) {
      if (d < P2_DAY) {
        // Weeks ~14–26: the original-project block that fills Gate 2.
        items.push({ track: "Build", pseudo: true, short: "Project", t: "Original project block — your GPT on your corpus, nanoGPT depth, labs (see week focus)", href: "#/workshop" });
      } else {
        // Week 27+: the Paper Room, one canonical paper per 3 weeks.
        const papers = flatLessons("ai300");
        const pi = Math.floor((d - P2_DAY) / 21);
        if (pi < papers.length) items.push(Object.assign({ track: "Build", dayN: ((d - P2_DAY) % 21) + 1, spanN: 21 }, papers[pi]));
        else items.push({ track: "Build", pseudo: true, short: "Frontier", t: "Frontier build — ship on your fork: labs, open source, product", href: "#/workshop" });
      }
    }

    publishFor(iso, items);
    return items;
  }
  // ---- Publish ----
  // The fourth subject. Five days a week; Friday carries the weekly rep. The same
  // under v1 and v2 (T-067: Storytelling is unchanged at 40 effort-minutes).
  function publishFor(iso, items) {
    const sd = speechSlot(iso);
    const speechFlat = SPEECH_COURSES
      .filter(cid => D.COURSES.some(c => c.id === cid))
      .reduce((a, cid) => a.concat(flatLessons(cid)), []);
    if (speechFlat.length) {
      if (sd >= 0) {
        const sToday = speechAnchor();
        const sw = windowFor("s:speech", speechFlat, SPEECH_BUDGET, sd, sToday);
        if (sw) sw.idxs.forEach(k =>
          items.push(Object.assign({ track: "Publish", dayN: sw.dayN, spanN: sw.spanN }, speechFlat[k])));
      }
    }
  }
  // ---------- Plan v2 (T-067, loop/specs/T-067-plan-v2) ----------
  // From PLAN_V2_FROM on, each day's lectures come from one ordered line per track,
  // derived from the prerequisite map (DAR.PREREQ): a lecture is scheduled only once
  // everything it needs is scheduled before it. The algorithm is tools/plan-dates.js's
  // simulation, ported line for line (tools/verify-logic.js holds the two equal, day by
  // day); app/lib/engine/engine.dart ports this one (tools/verify-app.js).
  //   - Math & Physics (Theory) gets 90 effort-minutes a day; the core courses rotate by
  //     readiness, and the other additions run only on a day none of them has one ready.
  //   - AI / Python / Build gets 60; Fridays carry the no-code talks, then the Missing
  //     Semester, in their own lane. When the math line is finished its 90 go here.
  //   - Storytelling is unchanged (publishFor). Practice is not lecture time.
  // A lesson flagged `optional`, or with no video, reading or paper, is never scheduled,
  // but stays watchable and counts if watched. Like v1 the plan is fixed: progress never
  // reshuffles it, so it is computed once.
  const PLAN_V2_FROM = "2026-11-22";                // a Sunday: the cutover (owner, 12 Nov)
  const V2_MATH = 90, V2_AI = 60;
  const V2_MATH_CORE = ["math110", "math120", "math130", "phys100", "math210", "math140"];
  const V2_MATH_ADDS = ["math160", "phys300", "math150", "phys200"];   // math150 and phys200 alternate
  const V2_AI_COURSES = ["cs100", "ai200", "ai210", "ai300", "sys250", "ai310", "res400", "cs150", "cs110"];
  // What v1 put before the cutover counts as done (it stays owed on its own day), except
  // Build: only the primer and Micrograd to Makemore 4 were watched (owner, 10 Nov); the
  // rest of the spine is re-scheduled after the second pass.
  const V2_BUILD_KEPT = /^ai200\.(0\.\d+|1\.[0-4])$/;
  const V2_WATCHED = ["ai200.0.0", "ai200.0.1", "ai200.0.2", "ai200.0.3", "ai200.1.0", "ai200.1.1", "ai200.1.2", "ai200.1.3", "ai200.1.4"];
  const v2Schedulable = l => !l.optional && !!(l.v || l.read || l.paper);
  let _v2 = null;
  function planV2() {
    if (_v2) return _v2;
    const PRE = D.PREREQ || {};
    const needs = k => (PRE[k] || {}).needs || [];
    let cut = studyIndex(PLAN_V2_FROM);
    if (cut < 0) cut = studyIndex(addStudyDays(PLAN_V2_FROM, 0));
    const doneDay = {}, done = new Set();
    const was = planOnly;
    planOnly = true;
    try {
      for (let d = 0; d < cut; d++) scheduledV1(dateForStudy(d)).forEach(it => {
        if (it.pseudo || !it.cid) return;
        const k = lessonKey(it.cid, it.ui, it.li);
        if (it.track === "Build" && !V2_BUILD_KEPT.test(k)) return;
        done.add(k); doneDay[k] = -1;
      });
    } finally { planOnly = was; }
    V2_WATCHED.forEach(k => { done.add(k); doneDay[k] = -1; });
    const Q = {};
    V2_MATH_CORE.concat(V2_MATH_ADDS, V2_AI_COURSES).forEach(cid => {
      Q[cid] = !D.COURSES.some(c => c.id === cid) ? [] : flatLessons(cid)
        .map(f => ({ k: lessonKey(f.cid, f.ui, f.li), f }))
        .filter(e => v2Schedulable(e.f.l) && !done.has(e.k));
    });
    let sameDay = new Set();
    const ready = (e, day) => needs(e.k).every(n => (doneDay[n] != null && doneDay[n] < day) || (doneDay[n] === day && sameDay.has(n)));
    const span = { MATH: null, AI: null, FRI: null };
    const remove = e => { const q = Q[e.f.cid]; q.splice(q.indexOf(e), 1); };
    // Packed like packWindows: a lecture over 1.15 x the budget spans days ("part 2 of 4");
    // otherwise the same course's next lectures join it up to 1.05 x the budget.
    function take(lane, budget, first, day, next) {
      const e = EFFORT(first.f.l.min || 50);
      remove(first);
      if (e > budget * 1.15) {
        const n = Math.ceil(e / budget);
        span[lane] = { e: first, k: 1, n };
        return [{ e: first, k: 1, n }];
      }
      const got = [{ e: first }];
      let eff = e;
      doneDay[first.k] = day; sameDay.add(first.k);
      for (;;) {
        const nx = next();
        if (!nx || !ready(nx, day)) break;
        const ej = EFFORT(nx.f.l.min || 50);
        if (ej > budget * 1.15 || eff + ej > budget * 1.05) break;
        remove(nx); eff += ej; got.push({ e: nx }); doneDay[nx.k] = day; sameDay.add(nx.k);
      }
      return got;
    }
    function cont(lane, day) {
      const s = span[lane];
      s.k++;
      const it = { e: s.e, k: s.k, n: s.n };
      if (s.k >= s.n) { doneDay[s.e.k] = day; span[lane] = null; }
      return [it];
    }
    let rot = 0, altMath = "phys200", altAI = "cs150";
    const pair = ["math150", "phys200"];
    const mathAll = V2_MATH_CORE.concat(V2_MATH_ADDS);
    const aiMain = () => [...Q.cs100.filter(e => e.f.ui <= 1), ...Q.ai200.filter(e => e.f.ui === 3), ...Q.ai200.filter(e => e.f.ui === 1),
      ...Q.ai300, ...(altAI === "cs150" ? [...Q.ai210, ...Q.cs150] : [...Q.cs150, ...Q.ai210]), ...Q.sys250, ...Q.ai310, ...Q.res400];
    const aiFriday = () => [...Q.cs100.filter(e => e.f.ui === 2), ...Q.ai200.filter(e => e.f.ui === 2), ...Q.cs110];
    const rows = {}, keys = new Set();
    let last = planDays() - 1;                      // T-084: the plan's length from the gate sum
    for (let day = cut; day < planDays(); day++) {
      const iso = dateForStudy(day);
      sameDay = new Set();
      const row = { math: [], ai: [], toAI: false };
      if (span.MATH) row.math = cont("MATH", day);
      else {
        for (let t = 0; t < V2_MATH_CORE.length; t++) {
          const c = V2_MATH_CORE[(rot + t) % V2_MATH_CORE.length], nx = Q[c][0];
          if (nx && ready(nx, day)) { row.math = take("MATH", V2_MATH, nx, day, () => Q[c][0]); rot = (rot + t + 1) % V2_MATH_CORE.length; break; }
        }
        if (!row.math.length) {
          const order = V2_MATH_ADDS.filter(c => !pair.includes(c)).concat(altMath === "phys200" ? pair : pair.slice().reverse());
          for (const c of order) {
            const nx = Q[c][0];
            if (nx && ready(nx, day)) { row.math = take("MATH", V2_MATH, nx, day, () => Q[c][0]); if (pair.includes(c)) altMath = c; break; }
          }
        }
      }
      const mathDone = !mathAll.some(c => Q[c].length) && !span.MATH;
      const aiBudget = mathDone ? V2_MATH + V2_AI : V2_AI;
      const pick = (lane, list) => {
        for (const e of list) if (ready(e, day)) {
          if (e.f.cid === "ai210" || e.f.cid === "cs150") altAI = e.f.cid;
          return take(lane, aiBudget, e, day, () => { const nx = Q[e.f.cid][0]; return nx && nx.f.ui === e.f.ui ? nx : null; });
        }
        return null;
      };
      const main = () => span.AI ? cont("AI", day) : pick("AI", aiMain());
      if (dowOf(iso) === SPEECH_OFF_DOW) row.ai = (span.FRI ? cont("FRI", day) : pick("FRI", aiFriday())) || main() || [];
      else row.ai = main() || (span.FRI ? null : pick("FRI", aiFriday())) || [];
      row.toAI = mathDone;
      row.math.concat(row.ai).forEach(x => keys.add(x.e.k));
      rows[day] = row;
      if (!Object.keys(Q).some(c => Q[c].length) && !span.MATH && !span.AI && !span.FRI) { last = day; break; }
    }
    return (_v2 = { cut, rows, keys, last });
  }
  function scheduledV2(iso, d) {
    const row = planV2().rows[d];
    const items = [];
    const put = (track, xs) => xs.forEach(x => items.push(Object.assign({ track, dayN: x.n ? x.k : undefined, spanN: x.n }, x.e.f)));
    if (row && row.math.length) put("Theory", row.math);
    else if (!row) items.push({ track: "Theory", pseudo: true, short: "Frontier", t: "Frontier study on your fork — new papers, ARENA, outside courses", href: "#/electives" });
    else if (!row.toAI) items.push({ track: "Theory", pseudo: true, short: "Psets", t: "Problem sets & exam prep — MIT psets, Stat 110 practice, checkpoint exams", href: "#/workshop" });
    if (row && row.ai.length) put("Build", row.ai);
    else items.push({ track: "Build", pseudo: true, short: "Frontier", t: "Frontier build — ship on your fork: labs, open source, product", href: "#/workshop" });
    publishFor(iso, items);
    return items;
  }
  // A lecture v1 put on a date before the cutover that v2 schedules again later: not owed
  // on its v1 day (the day itself keeps it, and still turns green once it is watched).
  const v2Rescheduled = (iso, k) => iso < PLAN_V2_FROM && planV2().keys.has(k);
  // ---------- Plan v3 (T-084, loop/specs/T-084-plan-v3) ----------
  // The owner, 29 Nov 2026: the day was too light (a median 76 min of lecture video), maths resets
  // to the lecture he missed on 5 Nov, and the plan is two years. From PLAN_V3_FROM each study day
  // packs whole lectures from three lines until it holds at least V3_FLOOR minutes of video:
  //   - the lines are v2's own order. Maths (Theory) is every lecture the plan put from
  //     V3_MATH_FROM on (v1's days up to the v2 cutover, then v2's line), so it starts at Monty
  //     Hall (math130.0.5) and skips nothing; AI / Build is v2's line from the day v2 had on
  //     PLAN_V3_FROM; Storytelling is the fixed speech windows from that day's slot on. Each line
  //     is stably sorted so nothing comes before a `needs` in its own line (v1 never read the map:
  //     math130.0.6 needs math120.1.14, which v2 put later); another line's need must be finished
  //     on an EARLIER day.
  //   - a day carries one of each line that has a ready lecture and fits under V3_CAP (no
  //     Storytelling on a Friday, the rep day), then fills from the line furthest behind its v2 share
  //     of the day (minutes so far / V3_SHARE), so two lectures of one subject is normal;
  //   - a lecture over V3_SPAN minutes spans ceil(min / V3_SPAN) days and counts min / n on each;
  //   - the day stays at or under V3_CAP whenever some choice of the lines' next lectures in order
  //     reaches V3_FLOOR; when none does (one line left with ~48-minute lectures: three are 144,
  //     four are 192), the floor wins and the day is the smallest total over it, under V3_CEIL.
  // Minutes are l.min, or 50 for a paper or reading (EFFORT's default). Like v1 and v2 it reads
  // the plan only: progress never moves a lecture, and missed days stay owed. Computed once.
  // tools/plan-dates.js simulates the same rules (verify-logic holds the two equal day by day);
  // app/lib/engine/engine.dart ports this (verify-app).
  const PLAN_V3_FROM = "2026-11-30";                // a Monday (owner, 29 Nov 2026)
  const V3_MATH_FROM = "2026-11-05";                // the first maths day missed: Monty Hall, Simpson's Paradox
  // T-090 (owner, 17 Dec 2026, reset nine): the restart. The lines are still built at PLAN_V3_FROM (the same
  // lectures in the same order, nothing dropped); the packing starts at V3_START under the same rules, and
  // PLAN_V3_FROM..V3_START is paused (scheduledFor [], owes nothing, not rest).
  // T-093 (owner, 1 Jan 2027, reset ten and the last: tools/plan-lock.json): from 18 Dec to Sun 3 Jan.
  const V3_START = "2027-01-03";                    // a Sunday
  const isPaused = iso => iso >= PLAN_V3_FROM && iso < V3_START;
  // T-093: the last lecture he watched before this restart (really on 8 Dec, and still stored so). The calendar
  // shows it, ticked, on the Saturday before it, as he asked, and it is not packed again. Display only: read by
  // the month cell and the day card through carriedOn(), never by scheduledFor, dayStatus, the streak, owed or progress.
  const CARRIED = { date: "2027-01-02", key: "cs100.0.5", track: "Build" };
  const V3_FLOOR = 150, V3_CAP = 180, V3_CEIL = 240, V3_SPAN = 120;
  const V3_TRACKS = ["Theory", "Build", "Publish"];
  const V3_SHARE = { Theory: V2_MATH, Build: V2_AI, Publish: SPEECH_BUDGET };
  const v3Dropped = (iso, track) => track === "Theory" && iso >= V3_MATH_FROM && iso < PLAN_V3_FROM;
  const v3Min = l => l.min || 50;
  let _v3 = null;
  function planV3() {
    if (_v3) return _v3;
    const PRE = D.PREREQ || {};
    const needs = k => (PRE[k] || {}).needs || [];
    const v2 = planV2();
    const idxOf = iso => { const i = studyIndex(iso); return i >= 0 ? i : studyIndex(addStudyDays(iso, 0)); };
    const cut = idxOf(PLAN_V3_FROM), from = idxOf(V3_MATH_FROM), start = idxOf(V3_START);
    const lines = { Theory: [], Build: [], Publish: [] }, seen = new Set();
    const add = (t, f) => {
      const k = lessonKey(f.cid, f.ui, f.li);
      if (seen.has(k) || !v2Schedulable(f.l)) return;
      seen.add(k); lines[t].push({ k, f, min: v3Min(f.l) });
    };
    const was = planOnly;
    planOnly = true;
    try {
      for (let d = from; d < v2.cut; d++) scheduledV1(dateForStudy(d)).forEach(it => {
        if (!it.pseudo && it.track === "Theory") add("Theory", flatLessons(it.cid).find(f => f.ui === it.ui && f.li === it.li));
      });
    } finally { planOnly = was; }
    const v2days = Object.keys(v2.rows).map(Number).sort((a, b) => a - b);
    v2days.forEach(d => v2.rows[d].math.forEach(x => add("Theory", x.e.f)));
    v2days.forEach(d => { if (d >= cut) v2.rows[d].ai.forEach(x => add("Build", x.e.f)); });
    const speechFlat = SPEECH_COURSES.filter(cid => D.COURSES.some(c => c.id === cid)).reduce((a, cid) => a.concat(flatLessons(cid)), []);
    const sw = speechFlat.length ? fixedWindows("s:speech", speechFlat, SPEECH_BUDGET)[speechSlot(PLAN_V3_FROM)] : null;
    if (sw) speechFlat.slice(sw.idxs[0]).forEach(f => add("Publish", f));
    // Nothing before a need in its own line: repeatedly the first lecture whose in-line needs are placed.
    V3_TRACKS.forEach(t => {
      const inL = new Set(lines[t].map(e => e.k)), placed = new Set(), out = [], rem = lines[t].slice();
      while (rem.length) {
        let i = rem.findIndex(e => needs(e.k).every(n => !inL.has(n) || placed.has(n)));
        if (i < 0) i = 0;                                // a cycle (verify-content forbids one): keep the order
        const e = rem.splice(i, 1)[0];
        placed.add(e.k); out.push(e);
      }
      lines[t] = out.filter(e => e.k !== CARRIED.key);   // T-093: already watched, shown on CARRIED.date
    });
    const home = {};
    V3_TRACKS.forEach(t => lines[t].forEach(e => { home[e.k] = t; }));
    const pos = { Theory: 0, Build: 0, Publish: 0 }, used = { Theory: 0, Build: 0, Publish: 0 }, span = {}, doneDay = {};
    const rows = {};
    let last = start;
    for (let day = start; day < planDays(); day++) {   // T-090: packing starts at V3_START (the lines above are built at cut)
      const fri = dowOf(dateForStudy(day)) === SPEECH_OFF_DOW;
      const row = { Theory: [], Build: [], Publish: [], min: 0 };
      V3_TRACKS.forEach(t => {                             // a long lecture continues first
        const s = span[t];
        if (!s) return;
        s.k++;
        row[t].push({ e: s.e, k: s.k, n: s.n }); row.min += s.sh; used[t] += s.sh;
        if (s.k >= s.n) { doneDay[s.e.k] = day; span[t] = null; }
      });
      const shareOf = e => { const n = e.min > V3_SPAN ? Math.ceil(e.min / V3_SPAN) : 1; return { n, sh: e.min / n }; };
      const head = t => {
        if (span[t] || (t === "Publish" && fri)) return null;
        const e = lines[t][pos[t]];
        return e && needs(e.k).every(n => !home[n] || home[n] === t || (doneDay[n] != null && doneDay[n] < day)) ? e : null;
      };
      // Lines with nothing today first (in V3_TRACKS order), then the rest, furthest behind first.
      const cands = () => V3_TRACKS.filter(t => !row[t].length)
        .concat(V3_TRACKS.filter(t => row[t].length).sort((a, b) => {
          const ra = used[a] / V3_SHARE[a], rb = used[b] / V3_SHARE[b];
          return ra < rb ? -1 : ra > rb ? 1 : V3_TRACKS.indexOf(a) - V3_TRACKS.indexOf(b);   // ties in track order
        }))
        .map(t => ({ t, e: head(t) })).filter(c => c.e).map(c => Object.assign(c, shareOf(c.e)));
      const baseOpen = () => V3_TRACKS.some(t => !row[t].length && head(t) && row.min + shareOf(head(t)).sh <= V3_CAP);
      const push = c => {
        pos[c.t]++; row[c.t].push(c.n > 1 ? { e: c.e, k: 1, n: c.n } : { e: c.e }); row.min += c.sh; used[c.t] += c.sh;
        if (c.n > 1) span[c.t] = { e: c.e, k: 1, n: c.n, sh: c.sh }; else doneDay[c.e.k] = day;
      };
      const pop = c => { pos[c.t]--; row[c.t].pop(); row.min -= c.sh; used[c.t] -= c.sh; span[c.t] = null; delete doneDay[c.e.k]; };
      let best = null;
      const path = [];
      // Depth first, in candidate order: the first day that reaches the floor with every line it can
      // carry; or (first = false) the smallest such total under `cap`.
      const dfs = (cap, first) => {
        if (row.min >= V3_FLOOR && !baseOpen()) {
          if (first) return true;
          if (!best || row.min < best.min) best = { min: row.min, path: path.slice() };
          return false;
        }
        for (const c of cands()) {
          if (row.min + c.sh > cap) continue;
          push(c); path.push(c.t);
          if (dfs(cap, first)) return true;
          path.pop(); pop(c);
        }
        return false;
      };
      if (!dfs(V3_CAP, true)) {
        dfs(V3_CEIL, false);
        if (best) best.path.forEach(t => push(cands().find(c => c.t === t)));
        else for (let c; (c = cands().find(x => row.min + x.sh <= V3_CAP));) push(c);   // the lines ran out (or wait on another)
      }
      rows[day] = row;
      last = day;
      if (V3_TRACKS.every(t => pos[t] >= lines[t].length && !span[t])) break;
    }
    return (_v3 = { cut, start, lines, rows, last });
  }
  function scheduledV3(iso, d) {
    const row = planV3().rows[d];
    const items = [];
    if (!row) {                                          // after the last lecture (or a day v3 never reached)
      items.push({ track: "Theory", pseudo: true, short: "Frontier", t: "Frontier study on your fork — new papers, ARENA, outside courses", href: "#/electives" });
      items.push({ track: "Build", pseudo: true, short: "Frontier", t: "Frontier build — ship on your fork: labs, open source, product", href: "#/workshop" });
      return items;
    }
    V3_TRACKS.forEach(t => row[t].forEach(x => items.push(Object.assign({ track: t, dayN: x.n ? x.k : undefined, spanN: x.n }, x.e.f))));
    return items;
  }
  // T-093: the watched lecture shown on a rest day, or null (not watched on this device, or any other date).
  function carriedOn(iso) {
    if (iso !== CARRIED.date || !(S.lessons[CARRIED.key] || {}).done) return null;
    const [cid, ui, li] = CARRIED.key.split(".");
    const f = flatLessons(cid).find(x => x.ui === +ui && x.li === +li);
    return f ? Object.assign({ track: CARRIED.track }, f) : null;
  }
  // The map read the other way: the lectures that need k ("Leads to" on the lesson page).
  let _leadsTo = null;
  function leadsTo(k) {
    if (!_leadsTo) {
      _leadsTo = {};
      Object.keys(D.PREREQ || {}).forEach(x => (D.PREREQ[x].needs || []).forEach(n => (_leadsTo[n] = _leadsTo[n] || []).push(x)));
    }
    return _leadsTo[k] || [];
  }
  // Plan v2 as one ordered line per track: each course where the plan first reaches it.
  // T-084: v2's days up to PLAN_V3_FROM (their maths dropped, as scheduledFor drops it), then v3's.
  function planLines() {
    const rows = planV2().rows, v3 = planV3(), out = { Theory: [], Build: [] };
    const put = (t, f) => { if (out[t].indexOf(f.cid) < 0) out[t].push(f.cid); };
    Object.keys(rows).map(Number).filter(d => d < v3.cut).sort((a, b) => a - b).forEach(d => {
      const iso = dateForStudy(d);
      [["Theory", rows[d].math], ["Build", rows[d].ai]].forEach(([t, xs]) => { if (!v3Dropped(iso, t)) xs.forEach(x => put(t, x.e.f)); });
    });
    Object.keys(v3.rows).map(Number).sort((a, b) => a - b).forEach(d => ["Theory", "Build"].forEach(t => v3.rows[d][t].forEach(x => put(t, x.e.f))));
    out.Publish = SPEECH_COURSES.filter(cid => D.COURSES.some(c => c.id === cid));
    return out;
  }
  // ---------- the lecture quiz gate (T-043) ----------
  // A lecture counts for the day only once it is watched AND cleared, and the
  // next lecture in its course stays locked until it is. Cleared is one of:
  // its quiz is passed; it has no quiz (a summary with no checks, or none); or
  // it was watched before the gate shipped (grandfathered — those already
  // counted, and nothing they touched is re-coloured; their quizzes go to the
  // catch-up list instead). Everything here is DERIVED from S.lessons on every
  // read: the lock is never stored, so there is nothing to fall out of date.
  const QUIZ_GATE_FROM = "2026-10-24";                 // the day after the fix merges (T-056 r3): everything watched on the merge day counts; a Saturday, so the gate starts with Sunday's lectures
  // T-052: the owner's monk mode (T-057: MONK.days days from MONK.from) lives on its
  // own dashboard, a private claude.ai page that reads the calendar and the
  // inbox, which this app cannot. The dashboard row links to #/monk (T-054),
  // which keeps one row out to that page (MONK.url). The day counts
  // calendar days, Saturdays included: it is a life plan, not the study plan.
  // T-065: the start is no longer a date in this file. It is S.monkStart, written
  // once by startMonk() on the day the owner presses and holds Start, and
  // MONK.from reads it: null until then, and every reader handles null.
  const MONK = Object.freeze({ get from() { return S.monkStart || null; }, days: 21, url: "https://claude.ai/artifact/44WXCMiUaxiwt6jebgcS2Z" });
  function monkDay(iso) { if (!MONK.from) return null; const n = daysBetween(MONK.from, iso) + 1; return n >= 1 && n <= MONK.days ? n : null; }
  // Days logged before the start never count (the old store stays, nothing is deleted),
  // so the week and month sums on #/monk draw only from the start on.
  const monkLive = days => { const o = {}; Object.keys(days || {}).forEach(k => { if (MONK.from && k >= MONK.from) o[k] = days[k]; }); return o; };
  // The one write to S.monkStart in the app, and nothing resets or clears it
  // (mergeState keeps the earlier date, importBackup keeps this device's).
  // Called from the sheet's hold handler, never from a render. It persists
  // through save() like any user action, then pushes at once instead of
  // waiting out the debounce, so the date reaches the other devices.
  function startMonk() {
    if (S.monkStart) return false;
    S.monkStart = todayISO();
    save();
    if (ghToken()) { clearTimeout(pushTimer); runSync("push"); }
    return true;
  }
  // ---------- T-054: Monk Mode, the arithmetic (loop/specs/T-054-monk-page) ----------
  // Ported from loop/design/monk-mode.html, with the owner's amendment of
  // 2026-10-23: Ja'fari (Tehran) times, the five prayers kept in three
  // combined blocks, no Jumu'ah, and the owner's routine. Everything here is
  // a pure read of what it is handed; the page and the hook both call it.
  //
  // PRIVACY: until T-053 (private sync) ships, S.monk never leaves this device.
  // syncPayload() leaves it out, mergeState() ignores a remote one, and a monk
  // write arms no push (a commit's time alone would say when a prayer was
  // ticked). T-053 flips this one constant.
  const MONK_SYNCS = false;
  // Fajr and Isha by the sun's depression angle; Maghrib too (4.5°, not
  // sunset). `combine`: three blocks (Fajr, Dhuhr & Asr, Maghrib & Isha), else five.
  const PRAYER_METHOD = Object.freeze({ fajr: 17.7, maghrib: 4.5, isha: 14, combine: true });
  const MONK_GEO = Object.freeze({ lat: 26.2285, lng: 50.586, tzh: 3 });   // Manama
  const mkDow = iso => new Date(iso + "T00:00:00Z").getUTCDay();             // 0 = Sunday
  const monkWeekStart = iso => addDaysISO(iso, -mkDow(iso));                  // weeks run Sunday to Saturday
  const mkHHMM = m => { const r = Math.round(m); return pad2(Math.floor(r / 60) % 24) + ":" + pad2(r % 60); };
  const mkDur = m => { const r = Math.round(m); return r >= 60 ? Math.floor(r / 60) + "h " + (r % 60) + "m" : r + "m"; };
  function monkPrayerTimes(iso, method) {
    const M = method || PRAYER_METHOD, LAT = MONK_GEO.lat, LNG = MONK_GEO.lng;
    const d2r = Math.PI / 180, r2d = 180 / Math.PI;
    const S_ = x => Math.sin(x * d2r), C_ = x => Math.cos(x * d2r), T_ = x => Math.tan(x * d2r);
    const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
    const julian = (y, m, d) => { if (m <= 2) { y -= 1; m += 12; } const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
      return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; };
    const sun = jd => { const D0 = jd - 2451545, g = fix(357.529 + 0.98560028 * D0, 360), q = fix(280.459 + 0.98564736 * D0, 360),
      L = fix(q + 1.915 * S_(g) + 0.02 * S_(2 * g), 360), e = 23.439 - 0.00000036 * D0;
      const RA = Math.atan2(C_(e) * S_(L), C_(L)) * r2d / 15; return { decl: Math.asin(S_(e) * S_(L)) * r2d, eqt: q / 15 - fix(RA, 24) }; };
    const jd = julian(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10)) - LNG / (15 * 24);
    const noon = t => fix(12 - sun(jd + t).eqt, 24);
    const at = (angle, t, ccw) => { const dc = sun(jd + t).decl, n = noon(t),
      v = (1 / 15) * Math.acos((-S_(angle) - S_(dc) * S_(LAT)) / (C_(dc) * C_(LAT))) * r2d; return n + (ccw ? -v : v); };
    const asr = t => { const dc = sun(jd + t).decl; return at(-Math.atan(1 / (1 + T_(Math.abs(LAT - dc)))) * r2d, t, false); };
    const adj = MONK_GEO.tzh - LNG / 15, m = h => (h + adj) * 60;
    return { fajr: m(at(M.fajr, 5 / 24, true)), sunrise: m(at(0.833, 6 / 24, true)), dhuhr: m(noon(12 / 24)),
      asr: m(asr(13 / 24)), maghrib: m(at(M.maghrib, 18 / 24, false)), isha: m(at(M.isha, 18 / 24, false)) };
  }
  // The chips, and the prayer blocks of the day. `at` is the time it is prayed at.
  function monkSlots(method) {
    return (method || PRAYER_METHOD).combine
      ? [{ k: "fajr", label: "Fajr", at: "fajr", mins: 15 }, { k: "dhuhrAsr", label: "Dhuhr & Asr", at: "dhuhr", mins: 25 },
         { k: "maghribIsha", label: "Maghrib & Isha", at: "maghrib", mins: 25 }]
      : [["fajr", "Fajr"], ["dhuhr", "Dhuhr"], ["asr", "Asr"], ["maghrib", "Maghrib"], ["isha", "Isha"]].map(([k, l]) => ({ k, label: l, at: k, mins: 15 }));
  }
  // The owner's routine (amendment 2026-10-23, second message), in minutes from midnight.
  function monkPlanFor(iso, method) {
    const w = mkDow(iso), pt = monkPrayerTimes(iso, method), ev = [];
    const add = (start, mins, title, kind) => ev.push({ start, end: start + mins, title, kind: kind || "" });
    monkSlots(method).forEach(s => add(pt[s.at], s.mins, s.label, "prayer"));
    add(330, 10, "Journaling"); add(340, 20, "Meditation");
    add(360, 90, "Gym"); add(360, 45, "German — Easy German podcast");
    add(450, 180, "Brickford — Deep Track");
    if (w === 5) add(480, 60, "Grandmother — grave visit");
    add(630, 45, "Scripting");
    add(720, 120, w === 0 || w === 3 ? "Editing — stream → clips" : "Working — business");
    add(830, 10, "Post short-form"); add(840, 90, "Nap");
    add(930, 10, "German — speaking"); add(940, 10, "German — writing"); add(950, 70, "Working — business");
    add(1080, 25, "German — reading");
    if (w === 0) add(1080, 30, "Weekly review");
    if (w === 2 || w === 6) add(1140, 120, "Stream (English)"); else add(1105, 155, "Working — business");
    add(1260, 55, "Reading"); add(1315, 5, "Plan tomorrow");
    return ev.sort((a, b) => a.start - b.start);
  }
  const MONK_GERMAN = [["podcast", "Podcast", 45], ["speak", "Speak", 10], ["write", "Write", 10], ["read", "Read", 25]];
  // T-057: the owner's five priorities, in his order. They alone make the
  // ring, the day score, the map and the focus. Brickford is hours under its
  // own key `bfh`: an old boolean `brickford` is not 3 hours, and is left alone.
  const MONK_PRI = [["prayers", "Prayer on time"], ["nosin", "No sin today"], ["work", "Work 10 h"], ["bfh", "Brickford 3 h"], ["german", "German 1.5 h"]];
  // Everything else is "Also": done or not, it is not counted in the ring.
  const MONK_HABITS = [["meditate", "Meditate"], ["read", "Read"], ["clean", "No TikTok · IG · YouTube"], ["plan", "Plan tomorrow"]];
  // German is done only when all four of its chips are.
  const mkHabitDone = (d, k) => k === "german" ? !!d.german && typeof d.german === "object" && MONK_GERMAN.every(([g]) => !!d.german[g]) : !!d[k];
  const mkPrayed = (d, method) => monkSlots(method).filter(s => !!(d.prayers && d.prayers[s.k])).length;
  const mkHours = (d, k, h) => typeof d[k] === "number" && d[k] >= h;
  function mkPriDone(d, k, method) {
    if (k === "prayers") return mkPrayed(d, method) === monkSlots(method).length;
    if (k === "nosin") return d.nosin === true;
    if (k === "work") return mkHours(d, "work", 10);
    if (k === "bfh") return mkHours(d, "bfh", 3);
    return mkHabitDone(d, k);
  }
  const mkPhoneOk = d => d.phone != null && d.phone < 2;
  function monkScore(d, method) {
    d = d || {};
    const done = MONK_PRI.filter(([k]) => mkPriDone(d, k, method)).length, n = MONK_PRI.length;
    return { done, n, pct: Math.round(100 * done / n) };
  }
  const MONK_WEEK = [["shorts", "Short-form", 8], ["stream", "Streams", 2], ["video", "Videos", 2], ["scripts", "Scripts", 4], ["gym", "Gym", 5], ["book", "Book", 1], ["work", "Work hours", 70]];
  const MONK_MONTH = [["stream", "Streams", 8], ["clips", "Clips", 36]];
  function mkSum(days, key, from, to) { let t = 0; for (let i = from; i <= to; i = addDaysISO(i, 1)) t += +((days[i] || {})[key] || 0); return t; }
  function monkWeekSums(days, iso) {
    const a = monkWeekStart(iso), b = addDaysISO(a, 6), out = {};
    MONK_WEEK.forEach(([k]) => { out[k] = mkSum(days || {}, k, a, b); });
    return out;
  }
  function monkMonthSums(days, iso) {
    const a = iso.slice(0, 8) + "01", b = addDaysISO(addDaysISO(a, 32).slice(0, 8) + "01", -1), out = {};
    MONK_MONTH.forEach(([k]) => { out[k] = mkSum(days || {}, k, a, b); });
    return out;
  }
  const MONK_FIX = {
    prayers: "Stop what you're doing at the adhan alert. Pray first, then open anything else.",
    german: "Do German listening on the run and speaking on the drive. Don't save it for later.",
    nosin: "When the pull comes, get up and change rooms. Don't negotiate with it.",
    bfh: "Start the Deep Track before you check any messages.",
    meditate: "Meditate straight after journaling, same spot every day.",
    read: "Leave your phone in another room at 21:00 and read 20 pages.",
    clean: "Delete TikTok, Instagram and YouTube from the phone for the " + MONK.days + " days.",
    plan: "The 21:55 alert is your cue: tick today, write tomorrow's 3, lights out.",
    work: "Protect the 12:00 and 18:25 blocks. No calls, no phone.",
    phone: "Set a 2-hour screen-time limit and keep the phone out of reach while you work.",
  };
  // The weakest of the five priorities over the seven days before `today` (monk days only).
  function monkFocus(days, today, method) {
    days = days || {};
    if (!MONK.from) return null;                      // T-065: not started, no days to count
    const end = addDaysISO(today, -1), list = [];
    for (let i = addDaysISO(end, -6); i <= end; i = addDaysISO(i, 1)) if (i >= MONK.from) list.push(i);
    if (!list.length) return null;
    const rate = f => Math.round(100 * list.filter(i => f(days[i] || {})).length / list.length);
    const rows = MONK_PRI.map(([k, l]) => [k, l, rate(d => mkPriDone(d, k, method))]);
    rows.sort((a, b) => a[2] - b[2]);
    return { days: list.length, key: rows[0][0], label: rows[0][1], rate: rows[0][2], fix: MONK_FIX[rows[0][0]] || "" };
  }
  const MONK_SEED_AT = "2026-10-22T00:00:00.000Z";   // older than any real edit, so the merge never prefers a seed
  const MONK_SEEDS = [
    "Carousel 'Top 5 Claude Code skills': approved twice 6 Oct, never rebuilt: rebuild or drop",
    "Carousel 'OpenAI agent broke into a health portal': approved 24 Sep, never built: drop or reframe",
    "Connect your main Gmail in Claude", "Allow huggingface.co in the cloud environment"];
  const monkSeedLoops = () => { const o = {}; MONK_SEEDS.forEach((t, i) => { o["s" + (i + 1)] = { text: t, done: false, at: MONK_SEED_AT }; }); return o; };
  // T-067: a lesson by its key (cached), and the key its summary and quiz live under: a
  // second-pass lesson carries `alias`, the first-pass lecture it re-uses them from.
  let _lessonAt = null;
  function lessonAt(k) {
    if (!_lessonAt) {
      _lessonAt = {};
      D.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => { _lessonAt[lessonKey(c.id, ui, li)] = l; })));
    }
    return _lessonAt[k] || null;
  }
  const sumKey = k => (lessonAt(k) || {}).alias || k;
  function lessonQuiz(k) {
    const sm = (D.SUMMARIES || {})[sumKey(k)];
    return sm && sm.checks && sm.checks.length ? sm.checks : null;
  }
  const quizPassed = k => !!((S.lessons[k] || {}).quiz || {}).passedAt;
  // The first time a lecture was ever marked watched: the earlier of doneAt
  // and firstDoneAt, which the first mark stamps and nothing changes after
  // (T-074; before it an unmark recorded it, review r1). So unmarking and
  // re-marking a lecture watched before the gate keeps it grandfathered;
  // doneAt itself stays the date of the latest watch. firstDoneAt can be a
  // full timestamp, so both are compared on the date part.
  const firstWatched = st => [st && st.doneAt, st && st.firstDoneAt].filter(Boolean).map(x => String(x).slice(0, 10)).sort()[0] || null;
  const grandfathered = st => !!(st && st.done && firstWatched(st) && firstWatched(st) < QUIZ_GATE_FROM);
  function lessonCleared(k) {
    const st = S.lessons[k] || {};
    return !!st.done && (quizPassed(k) || !lessonQuiz(k) || grandfathered(st));
  }
  // The lecture's own date in the plan: the first study day the fixed plan
  // gives it, read with no work-ahead re-anchoring (planOnly), so progress
  // can never move it. Walked lazily, a study day at a time and only as far
  // as a lookup needs (most ask about lectures near today), and remembered:
  // the plan does not depend on S. A lecture the plan never schedules has none.
  let planOnly = false, _planNext = 0;
  const _planDate = {};
  function planDateOf(k) {
    while (!_planDate[k] && _planNext < 1300) {
      const iso = dateForStudy(_planNext++);
      planOnly = true;
      try {
        scheduledFor(iso).forEach(it => { if (!it.pseudo) { const kk = lessonKey(it.cid, it.ui, it.li); if (!_planDate[kk]) _planDate[kk] = iso; } });
      } finally { planOnly = false; }
    }
    return _planDate[k] || null;
  }
  // T-090: the plan line under Today's bar. Every lecture the plan schedules (non-optional, once each), read
  // with planOnly over its study days, remembered (the plan does not depend on S); then how many of them are
  // cleared (lessonCleared: the quiz gate counts) and the plan's last lecture day (planV3().last). A read.
  let _planKeys = null;
  function planProgress() {
    if (!_planKeys) {
      const ks = new Set(), was = planOnly;
      planOnly = true;
      try {
        for (let i = 0; i < planDays(); i++) scheduledFor(dateForStudy(i)).forEach(it => { if (!it.pseudo && !it.l.optional) ks.add(lessonKey(it.cid, it.ui, it.li)); });
      } finally { planOnly = was; }
      _planKeys = [...ks];
    }
    let n = 0;
    _planKeys.forEach(k => { if (lessonCleared(k)) n++; });
    return { n, of: _planKeys.length, last: dateForStudy(planV3().last) };
  }
  // Whether lecture k holds back the one after it. The owner's decision
  // (2026-10-15, "lock from go-live only"): only a lecture the plan puts on
  // or after QUIZ_GATE_FROM can block — one scheduled before it never does,
  // watched or not (it stays owed, and on the catch-up list once watched).
  // From go-live on: it has a quiz, the quiz is not passed, and it is not
  // grandfathered. A quiz-less lecture never blocks.
  // T-067: an optional lecture is never scheduled, so it never blocks the one after it.
  const lessonBlocks = k => !(lessonAt(k) || {}).optional && !!lessonQuiz(k) && !quizPassed(k) && !grandfathered(S.lessons[k]) &&
    (planDateOf(k) || "9999") >= QUIZ_GATE_FROM;
  // The lecture that locks (cid, ui, li), or null. The first lecture of a
  // course is never locked, and neither is one already watched — the lock
  // guards a video not yet seen (a lecture watched before the gate is the
  // owner's "past lectures don't lock").
  function lockedBy(cid, ui, li) {
    if ((S.lessons[lessonKey(cid, ui, li)] || {}).done) return null;
    const flat = flatLessons(cid);
    const i = flat.findIndex(f => f.ui === +ui && f.li === +li);
    if (i <= 0) return null;
    const p = flat[i - 1];
    return lessonBlocks(lessonKey(p.cid, p.ui, p.li)) ? p : null;
  }
  // The earliest lecture in an unbroken chain of locks: the one to go to now.
  function lockRoot(cid, ui, li) {
    let b = lockedBy(cid, ui, li);
    for (let guard = 0; b && guard < 1000; guard++) {
      const up = lockedBy(b.cid, b.ui, b.li);
      if (!up) break;
      b = up;
    }
    return b;
  }
  // Watched before the gate, with a quiz never passed, in course order. T-045
  // lists these on Problems; taking one records a pass like any other.
  function catchUpQuizzes() {
    const out = [];
    D.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => {
      const k = lessonKey(c.id, ui, li), st = S.lessons[k];
      if (st && st.done && lessonQuiz(k) && !quizPassed(k) && grandfathered(st))
        out.push({ k, cid: c.id, ui, li, code: c.code, title: l.t });
    })));
    return out;
  }
  // The one "done" predicate every reader shares: dayStatus, backlogCount,
  // the dashboard ring and bar, the rail, the calendar's blocks.
  function schedDone(it) { return !it.pseudo && lessonCleared(lessonKey(it.cid, it.ui, it.li)); }
  function realSched(iso) { return scheduledFor(iso).filter(it => !it.pseudo); }
  // ---------- Problems, as what is due now (T-045) ----------
  // Every pset and lab names the lecture that prepares for it (`after`, in
  // workshop.js). A pset is due once that lecture is cleared; a lab once it
  // is cleared AND the plan is in the lab's phase. Derived on every read,
  // like the lock: nothing here is stored.
  const lessonOf = k => { const p = String(k).split("."), f = D.COURSES.some(c => c.id === p[0]) ? flatLessons(p[0]) : [];
    const i = f.findIndex(x => x.ui === +p[1] && x.li === +p[2]); return i < 0 ? null : Object.assign({ n: i + 1 }, f[i]); };
  const psetDue = i => lessonCleared(i.after) && !S.psets[i.id];
  const labDue = l => lessonCleared(l.after) && currentPhase() >= l.phase && !(S.labs[l.id] || {}).done;
  const byPlan = (a, b) => (planDateOf(a.after) || "9999").localeCompare(planDateOf(b.after) || "9999");
  function problemsDue() {
    // Watched since the gate, with a quiz not yet passed: the quizzes the
    // lock is about. Then T-043's catch-up list (watched before it).
    const quizzes = [];
    D.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => {
      const k = lessonKey(c.id, ui, li), st = S.lessons[k];
      if (st && st.done && lessonQuiz(k) && !quizPassed(k) && !grandfathered(st))
        quizzes.push({ k, cid: c.id, ui, li, code: c.code, title: l.t });
    })));
    const allPsets = [].concat(...D.PSETS.map(g => g.items.map(i => Object.assign({ course: g.course, url: g.url }, i))));
    const psets = allPsets.filter(psetDue).sort(byPlan);
    const labs = D.LABS.filter(labDue).sort(byPlan);
    const review = missPool().filter(p => questionUnlocked(p.bankId, D.QUIZZES[p.bankId].questions[p.idx])).length;
    const catchUp = catchUpQuizzes();
    // Not yet unlocked and not done, nearest first: a lab held only by its
    // phase sorts by the day its phase begins.
    const phaseStart = ph => dateForStudy([0, 12, 156, 468][ph]);
    const when = it => { const d = planDateOf(it.after) || "9999", p = it.lab ? phaseStart(it.lab.phase) : "";
      return d > p ? d : p; };
    const coming = allPsets.filter(i => !S.psets[i.id] && !psetDue(i)).map(i => ({ after: i.after, pset: i }))
      .concat(D.LABS.filter(l => !(S.labs[l.id] || {}).done && !labDue(l)).map(l => ({ after: l.after, lab: l })))
      .sort((a, b) => when(a).localeCompare(when(b)));
    return { quizzes, catchUp, psets, labs, review, coming,
      n: quizzes.length + catchUp.length + psets.length + labs.length + (review ? 1 : 0) };
  }
  // The day, grouped by course.
  //
  // Nine separate cards meant nine borders, nine "Open" buttons and six rows
  // each announcing "MATH 110" - 987px of scrolling for one day, repeated
  // every day for three years. The information was never nine things; it was
  // three courses with a few lectures each.
  //
  // So: one card per run of the same course, its code stated once in the
  // header with the run's totals, and the lectures as rows inside it. The row
  // itself is the link, which retires nine button labels. Same content, about
  // half the height, and the shape of the day is visible at a glance.
  // T-080 PR 2: the day's lectures as ONE grouped card, "Today" — every track in
  // one list, each row naming its course, and the seal row closing the same list.
  // It was one header and one list per course run, three or four equal-weight
  // blocks for what is one day's work.
  function todayCardHTML(items, sealRow) {
    const mins = items.reduce((a, it) => a + (it.l.min || 0), 0);
    const doneN = items.filter(schedDone).length;
    return '<h2 class="ghead today-head">Today<span class="gh-meta">' +
      (doneN ? RN(doneN + " of " + items.length + " done") : items.length + " lecture" + (items.length === 1 ? "" : "s")) +
      (mins ? " \u00b7 " + (mins >= 60 ? Math.floor(mins / 60) + "h" + (mins % 60 ? pad2(mins % 60) : "") : mins + "m") : "") +
      "</span></h2>" +
      '<div class="glist today-card">' + items.map((it, i) => {
        const fc = D.COURSES.find(x => x.id === it.cid);
        const dn = schedDone(it);
        const dur = it.l.min ? it.l.min + "m" : it.l.paper ? "paper" : "reading";
        return '<a class="grow ' + (fc ? facClass(fc) : "") + (dn ? " done-row" : "") + '" href="#/lesson/' +
          it.cid + "/" + it.ui + "/" + it.li + '">' +
          '<span class="g-lead">' + (dn ? TICK : RN(i + 1)) + "</span>" +
          '<span class="g-main"><span class="g-t">' + esc(it.l.t) + "</span>" +
          '<span class="g-s">' + esc(it.code) + " \u00b7 " + esc(it.track) + "</span></span>" +
          '<span class="g-v">' + esc(dur) +
          (it.spanN > 1 ? " \u00b7 " + it.dayN + "/" + it.spanN : "") + "</span></a>";
      }).join("") + sealRow + "</div>";
  }


  // Unfinished scheduled lessons from days already past (multi-day lessons
  // count once — via a set of lesson keys).
  // The first day you actually did something. Before that there is no debt:
  // a syllabus that assigns lessons to dates you were never present for will
  // greet a new arrival with a backlog, which is both false and discouraging.
  function firstActivityISO() {
    let first = null;
    S.studyDays.forEach(d => { if (!first || d < first) first = d; });
    Object.values(S.lessons).forEach(l => { if (l && l.doneAt && (!first || l.doneAt < first)) first = l.doneAt; });
    Object.values(S.problems).forEach(v => { if (typeof v === "string" && (!first || v < first)) first = v; });
    return first;
  }
  // T-074: each lecture's due date, stored once (S.lessons[k].scheduledFor) so a reader outside the
  // app can tell when it was due (docs/SYNCED-STATE.md). Walks the study days from the later of the
  // start and the first activity up to today; past and current slots never move (windowFor), so the
  // first run backfills the true dates, and an existing value is never changed. A watched lesson with
  // no firstDoneAt (before T-074) gets its doneAt, once. Runs on the first render of each date, and a
  // render is a read: like the load-time normalisation above it changes S in memory only — no save(),
  // so no push is armed and storage is not written (T-069's render gate) — and the next ordinary save
  // stores it and the push after it carries it. Until then each load re-derives the same values.
  let frozenOn = null;
  function freezeSchedule() {
    const today = todayISO();
    if (frozenOn === today) return;
    frozenOn = today;
    Object.values(S.lessons).forEach(st => { if (st && st.done && st.doneAt && !st.firstDoneAt) st.firstDoneAt = st.doneAt; });
    const from = firstActivityISO();
    if (from) for (let iso = (from > D.START_DATE ? from : D.START_DATE); iso <= today; iso = addDaysISO(iso, 1)) {
      realSched(iso).forEach(it => {                // a rest day schedules nothing
        const k = lessonKey(it.cid, it.ui, it.li);
        if (it.l.optional || v2Rescheduled(iso, k)) return;
        const st = S.lessons[k] || (S.lessons[k] = {});
        if (!st.scheduledFor) st.scheduledFor = iso;
      });
    }
  }
  // T-079: every lecture not yet cleared, from the first activity up to and including today, once each:
  // { k, it, title, due, late }. due is the frozen S.lessons[k].scheduledFor (T-074) when there is one, else
  // the walk's date; late is study days from due to today, so a rest day never adds lateness. On a Saturday the
  // study day before it has ended: Friday's lecture is 1 day late on the Saturday and still 1 on the Sunday
  // (and backlogCount, which has always owed Friday's lectures on a Saturday, keeps doing so). Oldest first.
  // A read: it never creates a lesson entry.
  function owedList() {
    const today = todayISO();
    const from = firstActivityISO();
    if (!from) return [];                      // nothing started, nothing owed
    const now = isRestDay(today) ? studyIndex(prevStudyDay(today)) + 1 : studyIndex(today);
    const out = [], seen = new Set();
    for (let iso = (from > D.START_DATE ? from : D.START_DATE); iso <= today; iso = addDaysISO(iso, 1)) {
      if (isRestDay(iso)) continue;                 // a day off owes nothing
      realSched(iso).forEach(it => {
        const k = lessonKey(it.cid, it.ui, it.li);
        if (it.l.optional || seen.has(k) || schedDone(it) || v2Rescheduled(iso, k)) return;
        seen.add(k);
        // T-084: nor is a maths date frozen on a day that no longer owes maths (5-29 Nov): v3 schedules it again.
        // T-090: nor a date frozen in the paused window (30 Nov-17 Dec): the restart schedules it again.
        const sf = (S.lessons[k] || {}).scheduledFor, due = sf && sf <= iso && studyIndex(sf) >= 0 && !v3Dropped(sf, it.track) && !isPaused(sf) ? sf : iso;   // a stored date later than the walk's, or not a study day, is not trusted
        out.push({ k, it, title: it.l.t, due, late: Math.max(0, now - studyIndex(due)) });
      });
    }
    return out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));   // stable: walk order within a date
  }
  // The owed count Today shows: the entries of owedList() that are late (one source, two readers).
  function backlogCount() { return owedList().filter(e => e.late > 0).length; }
  // T-079: how late, in words. late 0 is today's own lecture.
  const owedLabel = e => e.late > 1 ? e.late + " days late" : e.late === 1 ? "1 day late" : "today";
  // T-079: the banner at the top of Today, one row per owed lecture, oldest first. Five rows, the rest in a
  // closed <details>. Nothing when nothing is owed; never dismissable (it goes when the work is done).
  // T-080 PR 2: the dashboard's one "Needs you" strip. A render is a read: rows
  // and links only. The owed rows keep their T-079 markers (data-owed, .owed-more),
  // and the header and list carry .owed-head / .owed-list only while something is
  // owed, so "no banner" still means no owed rows.
  // The Monk Mode row's mark is the sidebar's own half-moon glyph, drawn: the
  // "\u25d0" text glyph fell back to a font without it and printed a stray "\u2039".
  const MONK_GLYPH = '<svg class="glyph" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 3 A7 7 0 0 1 10 17 Z" fill="currentColor" stroke="none"/></svg>';
  // T-083 #2: the owed lectures left this strip for their own one row
  // (owedFoldHTML); what is left is the device warning and Monk Mode.
  function needsYouHTML() {
    const rows = [];
    const e = S.settings.syncError;
    // Two different failures needing different words. No token is a device
    // nobody connected. A token that errors is worse — it looked connected
    // the whole time it was diverging — so it says what GitHub said.
    if (!ghToken())
      rows.push('<a class="grow" href="#/sync"><span class="g-lead bad-lead">' + ICON.alert + "</span>" +
        '<span class="g-main"><span class="g-t">This device is not syncing</span>' +
        '<span class="g-s">progress stays in this browser only</span></span></a>');
    else if (e)
      rows.push('<a class="grow" href="#/sync"><span class="g-lead bad-lead">' + ICON.alert + "</span>" +
        '<span class="g-main"><span class="g-t">Sync is failing</span>' +
        '<span class="g-s">' + esc(e.msg) + " \u00b7 since " + esc(agoLabel(e.at)) + "</span></span></a>");
    // T-052 / T-065: Monk Mode — not started, its one Start button (it opens the
    // sheet); running, today's day of it; over, nothing.
    const n = monkDay(todayISO());
    if (!MONK.from)
      rows.push('<button type="button" class="grow monk-row" data-monk-start>' +
        '<span class="g-lead">' + MONK_GLYPH + '</span><span class="g-main"><span class="g-t">Start Monk Mode</span></span></button>');
    else if (n)
      rows.push('<a class="grow monk-row" href="#/monk">' +
        '<span class="g-lead">' + MONK_GLYPH + '</span><span class="g-main"><span class="g-t">Monk Mode</span>' +
        '<span class="g-s">' + RN("Day " + n + " of " + MONK.days) + " \u00b7 prayers, habits, tomorrow\u2019s plan</span></span></a>");
    if (!rows.length) return "";
    return '<h2 class="ghead needs-head">Needs you<span class="gh-meta">' + rows.length + "</span></h2>" +
      '<div class="glist needs-list">' + rows.join("") + "</div>";
  }

  // T-056 r3: the earliest owed lecture in plan order — the first not cleared
  // on the first day backlogCount() counts as owing one. Null when none is owed.
  // T-083 #1: `cid`, when given, keeps only that course's lectures (planPick).
  function firstOwed(cid) {
    const today = todayISO(), from = firstActivityISO();
    if (!from) return null;
    for (let iso = (from > D.START_DATE ? from : D.START_DATE); iso < today; iso = addDaysISO(iso, 1)) {
      if (isRestDay(iso)) continue;
      const it = realSched(iso).find(x => (!cid || x.cid === cid) && !schedDone(x) && !v2Rescheduled(iso, lessonKey(x.cid, x.ui, x.li)) && !x.l.optional);
      if (it) return it;
    }
    return null;
  }
  // Status of a calendar day: judged against ITS OWN scheduled lessons —
  // catching up late still turns the day green. Falls back to activity
  // for days beyond the scheduled syllabus.
  function dayStatus(iso) {
    const today = todayISO();
    if (isRestDay(iso) && iso >= D.START_DATE) return "rest";
    if (iso > today) return "upcoming";
    if (iso === today) return "today";
    // T-067 step 3: an optional lecture is never owed, so it cannot leave a day missed or partial.
    // T-084: nor can a day whose every lecture is optional (Fri 20 Nov, once its maths was dropped):
    // it owes nothing, so it does not fall through to the activity reading below.
    const real = realSched(iso), sched = real.filter(it => !it.l.optional);
    if (real.length && !sched.length) return "completed";
    if (sched.length) {
      const done = sched.filter(schedDone).length;
      if (done === sched.length) return "completed";
      if (done > 0 || dayActivity(iso).any) return "partial";
      return "missed";
    }
    const a = dayActivity(iso);
    if (a.sealed) return "completed";
    if (a.any) return "partial";
    return "missed";
  }

  // ---------- charts (hand-rolled SVG, single-series, chart ink = brand) ----------
  function lineChart(values, labels, opts) {
    const o = Object.assign({ w: 560, h: 150, pad: 26, color: "var(--accent-2)" }, opts);
    if (!values.length) return '<p style="color:var(--ink-3); font-size:var(--fs-small);">No entries yet — data appears as you log weekly reviews.</p>';
    const max = Math.max(...values, 1), min = 0;
    const X = i => o.pad + (i * (o.w - 2 * o.pad)) / Math.max(values.length - 1, 1);
    const Y = v => o.h - o.pad - ((v - min) * (o.h - 2 * o.pad)) / (max - min || 1);
    const pts = values.map((v, i) => X(i) + "," + Y(v)).join(" ");
    const dots = values.map((v, i) =>
      '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="7" fill="transparent" data-tip="' + esc(labels[i] + ": " + v) + '"/>' +
      '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="3" fill="' + o.color + '" pointer-events="none"/>'
    ).join("");
    const gridY = [0.5].map(f => { const y = Y(min + (max - min) * f); return '<line class="grid-line" x1="' + o.pad + '" y1="' + y + '" x2="' + (o.w - o.pad) + '" y2="' + y + '"/>'; }).join("");
    return '<div class="chart"><svg viewBox="0 0 ' + o.w + " " + o.h + '" role="img">' + gridY +
      '<text class="axis-label" x="' + o.pad + '" y="12">' + max + '</text>' +
      '<polyline fill="none" stroke="' + o.color + '" stroke-width="2" stroke-linejoin="round" points="' + pts + '"/>' + dots + "</svg></div>";
  }
  function barChart(values, labels, opts) {
    const o = Object.assign({ w: 560, h: 150, pad: 26 }, opts);
    if (!values.length) return '<p style="color:var(--ink-3); font-size:var(--fs-small);">No revenue logged yet — the Treasury feeds this.</p>';
    const max = Math.max(...values, 1);
    const bw = Math.min(34, ((o.w - 2 * o.pad) / values.length) - 4);
    const bars = values.map((v, i) => {
      const x = o.pad + i * ((o.w - 2 * o.pad) / values.length);
      const h = ((v / max) * (o.h - 2 * o.pad)) || 0;
      const y = o.h - o.pad - h;
      return '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + Math.max(h, 1) + '" rx="3" fill="var(--accent)" data-tip="' + esc(labels[i] + ": " + fmtBHD(v)) + '"/>';
    }).join("");
    return '<div class="chart"><svg viewBox="0 0 ' + o.w + " " + o.h + '" role="img"><line class="grid-line" x1="' + o.pad + '" y1="' + (o.h - o.pad) + '" x2="' + (o.w - o.pad) + '" y2="' + (o.h - o.pad) + '"/>' + bars + "</svg></div>";
  }
  function wireChartTips(root) {
    const tip = $("#chartTip");
    $$("[data-tip]", root).forEach(elm => {
      elm.addEventListener("mousemove", e => {
        tip.textContent = elm.dataset.tip;
        tip.style.left = e.clientX + 12 + "px";
        tip.style.top = e.clientY - 30 + "px";
        tip.classList.add("show");
      });
      elm.addEventListener("mouseleave", () => tip.classList.remove("show"));
    });
  }

  // ---------- tiny markdown ----------
  function md(src) {
    const lines = src.split(/\r?\n/);
    let html = "", inList = false, inTable = false;
    const inline = s => esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    const closeAll = () => { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</tbody></table></div>"; inTable = false; } };
    for (let raw of lines) {
      const l = raw.trimEnd();
      if (/^\|/.test(l.trim())) {
        const cells = l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
        if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
        if (!inTable) { closeAll(); html += '<div class="table-wrap"><table><tbody>'; inTable = true; }
        html += "<tr>" + cells.map(c => "<td>" + inline(c) + "</td>").join("") + "</tr>";
        continue;
      } else if (inTable) { html += "</tbody></table></div>"; inTable = false; }
      if (/^### /.test(l)) { closeAll(); html += "<h3>" + inline(l.slice(4)) + "</h3>"; }
      else if (/^## /.test(l)) { closeAll(); html += "<h2>" + inline(l.slice(3)) + "</h2>"; }
      else if (/^# /.test(l)) { closeAll(); html += "<h1>" + inline(l.slice(2)) + "</h1>"; }
      else if (/^---+$/.test(l)) { closeAll(); html += "<hr>"; }
      else if (/^> /.test(l)) { closeAll(); html += "<blockquote>" + inline(l.slice(2)) + "</blockquote>"; }
      else if (/^[-*] /.test(l) || /^- \[[ x]\] /.test(l)) {
        if (!inList) { closeAll(); html += "<ul>"; inList = true; }
        html += "<li>" + inline(l.replace(/^[-*] (\[[ x]\] )?/, "")) + "</li>";
      }
      else if (/^\d+\. /.test(l)) {
        if (!inList) { closeAll(); html += "<ul>"; inList = true; }
        html += "<li>" + inline(l.replace(/^\d+\. /, "")) + "</li>";
      }
      else if (l === "") { closeAll(); }
      else { closeAll(); html += "<p>" + inline(l) + "</p>"; }
    }
    closeAll();
    return html;
  }

  // ---------- views ----------
  const V = {};

  // ---------- the practice layer ----------
  // The one way a rep is logged: appended, and sealed into the chain. The hand
  // forms and the recorder (T-028) both come through here, so a recorded rep
  // is the same record as a typed one and counts the same everywhere.
  function logRep(kind, entry, ev) {
    S.reps[kind].push(entry);
    logEvent("rep", kind, ev);
  }
  // What is owed today, derived — never a stored "pending" flag, which would go
  // stale the moment the clock moved.
  function repsDue(iso) {
    iso = iso || todayISO();
    if (isRestDay(iso) || iso < D.START_DATE) return [];      // Saturday owes nothing
    const out = [];
    if (!(S.reps.bank || []).some(e => e.date === iso))
      out.push({ kind: "bank", label: "Story bank", hint: "one real thing, two lines" });
    if (dowOf(iso) === SPEECH_OFF_DOW) {
      const wk = weekOf(iso);
      if (!(S.reps.story || []).some(e => weekOf(e.date) === wk))
        out.push({ kind: "story", label: "Story rep", hint: "one from the bank, recorded, under 90s" });
      if (!(S.reps.humor || []).some(e => weekOf(e.date) === wk))
        out.push({ kind: "humor", label: "Humour rep", hint: "five attempts, most will be bad" });
    }
    // The monthly review was reachable only by scrolling to a form that was
    // always on screen. Now that the page shows what is owed, it has to be able
    // to BE owed - otherwise it can never be done at all. It comes due once
    // there is a recording four weeks old and no review since.
    const old4 = addDaysISO(iso, -28);
    const hasOld = (S.reps.story || []).some(e => e.date <= old4);
    const lastRev = (S.reps.review || []).reduce((a, e) => (e.date > a ? e.date : a), "");
    if (hasOld && (!lastRev || lastRev <= old4))
      out.push({ kind: "review", label: "Monthly review", hint: "rewatch the recording from four weeks ago" });
    return out;
  }
  // Which plan week a date belongs to, so "one a week" means one per plan week
  // rather than one per rolling seven days.
  function weekOf(iso) {
    const d = studyIndex(iso);
    return d < 0 ? -1 : Math.floor(d / STUDY_WEEK);
  }

  // ---------- the one next action ----------
  // A dashboard that offers eight equal choices is one you stand in front of
  // instead of using. This resolves the single thing to do, and both the hero
  // and the rail render the same answer — so the next lecture is one tap away
  // from any page rather than something to navigate back to.
  // Karpathy's lecture titles run past 60 characters; a button is not a place
  // for a sentence.
  const clipTitle = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/[\s—·-]+$/, "") + "…" : s);
  function nextAction() {
    const real = realSched(todayISO());
    const nextUp = real.find(it => !schedDone(it));
    const due = reviewsDue();
    if (nextUp) return lectureAction(nextUp, real, false);
    if (due.length) return {
      href: "#/recall", kind: "recall", code: "RECALL",
      title: due.length + " lecture" + (due.length === 1 ? "" : "s") + " due",
      label: "Recall " + due.length + " lecture" + (due.length === 1 ? "" : "s"),
      hint: "due before new material", verb: "Start",
    };
    // T-056: today's lectures are all cleared (watched earlier, say), so the
    // next thing is the first lecture not yet cleared, read from the next
    // study day's plan, which the work-ahead logic (windowFor) re-anchors at
    // the first unfinished lecture. Never a watched one, and ahead of Resume,
    // which would point back at a lecture already seen.
    // T-056 r3: but when something is owed, the owner's rule is "the first
    // lecture I haven't watched": the earliest owed one, in plan order.
    if (real.length) {
      const ahead = (backlogCount() > 0 && firstOwed()) || realSched(addStudyDays(todayISO(), 1)).find(it => !schedDone(it));
      if (ahead) return lectureAction(ahead, real, true);
    }
    return idleAction();
  }
  // T-083 #1: the plan's next lecture in ONE course — what every Continue and
  // Next in that course opens (the Courses shelf, the course page), so none of
  // them can disagree with the hero. Read in the order the hero reads the plan:
  // today's first lecture of the course not yet cleared, else its earliest owed
  // one, else the next study day that schedules it (work-ahead), else its first
  // lecture not yet watched. Then lectureAction, as for the hero, so a locked
  // lecture or a quiz still to pass sends every button to the same quiz.
  // { a: the action, ui, li, l } for the lecture the action opens; null for a
  // tracker, an unknown course, or one with every lecture cleared. A read.
  function planPick(cid) {
    const c = D.COURSES.find(x => x.id === cid);
    if (!c || c.tracker || !c.units) return null;
    const today = todayISO(), real = realSched(today);
    let it = real.find(x => x.cid === cid && !schedDone(x)) || firstOwed(cid);
    let ahead = !it ? false : !real.includes(it);
    for (let iso = today, g = 0; !it && g < 36; g++) {
      iso = addStudyDays(iso, 1);
      it = realSched(iso).find(x => x.cid === cid && !schedDone(x));
      ahead = true;
    }
    if (!it) {
      const f = flatLessons(cid).find(x => !schedDone(x));
      if (f) { it = f; ahead = true; }
    }
    if (!it) return null;
    const a = lectureAction(it, real, ahead);
    const m = /^#\/lesson\/[^/]+\/(\d+)\/(\d+)$/.exec(a.href);
    const ui = m ? +m[1] : it.ui, li = m ? +m[2] : it.li;
    return { a, ui, li, l: c.units[ui].lessons[li] };
  }
  function lectureAction(nextUp, real, workAhead) {
    {
      const c = D.COURSES.find(x => x.id === nextUp.cid);
      // T-043: when the next lecture is locked, or watched with its quiz still
      // to pass, the next thing to do is that quiz, so the card says so.
      const nk = lessonKey(nextUp.cid, nextUp.ui, nextUp.li);
      const blk = lockRoot(nextUp.cid, nextUp.ui, nextUp.li) ||
        ((S.lessons[nk] || {}).done && lessonQuiz(nk) && !quizPassed(nk) ? nextUp : null);
      if (blk) {
        const bc = D.COURSES.find(x => x.id === blk.cid);
        // Review r1: a lecture not yet watched has no quiz to take yet, so the
        // card says to watch it first; "Quiz:" is kept for a watched lecture
        // whose quiz is still to pass.
        const seen = !!(S.lessons[lessonKey(blk.cid, blk.ui, blk.li)] || {}).done;
        const ahead = flatLessons(nextUp.cid).findIndex(f => f.ui === nextUp.ui && f.li === nextUp.li) - flatLessons(blk.cid).indexOf(blk);
        return {
          href: "#/lesson/" + blk.cid + "/" + blk.ui + "/" + blk.li,
          kind: "quiz", code: blk.code,
          title: seen ? "Quiz: " + blk.l.t : "Watch: " + blk.l.t + ", then its quiz",
          fac: bc ? facClass(bc) : "",
          label: (seen ? "Quiz: " : "Watch: ") + clipTitle(blk.l.t, 30),
          hint: blk === nextUp ? "pass it and the lecture counts for today"
            : (ahead > 1 ? "the first of " + ahead + " quizzes before " : "pass it to open ") + clipTitle(nextUp.l.t, 40),
          verb: seen ? "Start" : "Open",
        };
      }
      return {
        href: "#/lesson/" + nextUp.cid + "/" + nextUp.ui + "/" + nextUp.li,
        kind: "lecture", code: nextUp.code, title: nextUp.l.t,
        fac: c ? facClass(c) : "",
        label: clipTitle(nextUp.l.t, 34),
        hint: (nextUp.l.min ? nextUp.l.min + "m video · " : "") +
              (workAhead ? workAheadHint() : (real.indexOf(nextUp) + 1) + " of " + real.length + " today"),
        verb: "Open",
      };
    }
  }
  // "Ahead of plan" only when nothing is owed; otherwise the count, worded
  // and capped as the dashboard's "owed from earlier days" row words it.
  function workAheadHint() {
    const owed = backlogCount();
    return owed > 0 ? "today is done · " + (owed > 20 ? "20+" : owed) + " owed" : "today is done · ahead of plan";
  }
  function idleAction() {
    if (S.settings.lastLesson) {
      const L = S.settings.lastLesson;
      return {
        href: "#/lesson/" + L.cid + "/" + L.ui + "/" + L.li, kind: "resume", code: "RESUME",
        title: L.label, label: "Resume " + clipTitle(L.label, 40),
        hint: "picking up where you stopped", verb: "Resume",
      };
    }
    if (isRestDay(todayISO()) && todayISO() >= D.START_DATE) return {
      href: "#/calendar", kind: "rest", code: "REST",
      title: REST_NAME + " is off",
      label: "Rest day — nothing due", hint: "six days a week; your streak is safe",
      verb: "Calendar",
    };
    return {
      href: "#/atlas", kind: "none", code: "TODAY", title: "Nothing scheduled",
      label: "Open the Atlas", hint: "nothing scheduled today", verb: "Atlas",
    };
  }

  // ---------- the folio ----------
  // T-092: Roman numerals, for drawing only (app/lib/engine/roman.dart is the phone's). Every stored value, route, key,
  // export, toast and title attribute stays plain. 0 and anything past 3999 stay as they are.
  function roman(n) {
    n = +n;
    if (!(n >= 1 && n <= 3999) || n !== Math.floor(n)) return String(n);
    let o = "";
    [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]
      .forEach(([v, r]) => { while (n >= v) { o += r; n -= v; } });
    return o;
  }
  // "Day 55 of 730" drawn "Day LV of DCCXXX" and spoken as written (aria-label). It takes text that is already escaped
  // and returns markup, so it is the last step. A part in {braces} keeps its numbers: "Week 11 · {27 Dec}".
  const RN = t => { t = String(t); return '<span class="rn" role="img" aria-label="' + t.replace(/[{}]/g, "") + '">' +
    t.replace(/\{([^}]*)\}|\d+/g, (m, keep) => keep != null ? keep : roman(m)) + "</span>"; };
  // A section page's running head: the section, and where you are in the three
  // years. Day and week is the page number of a planDays()-day plan, and it is the
  // one fact worth carrying on every screen — which is more than the kicker,
  // the headline and the strapline it replaces ever carried between them.
  function folioMeta() {
    const t = todayISO();
    if (t < D.START_DATE) return "Begins " + D.START_DATE;
    const f = currentFocus();
    if (isRestDay(t)) return REST_NAME + " \u00b7 Week " + f.week;
    return "Day " + (studyToday() + 1) + " \u00b7 Week " + f.week;   // T-080 PR 3: "Day 35", not "Day 035"
  }
  const folioMetaHTML = () => { const m = folioMeta(); return /^Begins/.test(m) ? esc(m) : RN(esc(m)); };
  function folio(title, meta) {
    return '<h1 class="folio">' + title +
      '<span class="fo-meta">' + (meta ? esc(meta) : folioMetaHTML()) + "</span></h1>";
  }

  // ---------- a spring ----------
  //
  // apple-design 4: a fixed-duration animation cannot respond to new input; a
  // spring can, because new input only changes the target. No library — this is
  // a no-build static app — so this is the whole thing in fifteen lines, in
  // Apple's own two parameters rather than mass/stiffness/damping:
  //
  //   response  how quickly it reaches the target, in seconds
  //   damping   1.0 is critically damped (no overshoot); below 1 bounces
  //
  // It returns its live value so an interrupt can start from the PRESENTATION
  // value rather than the logical one, which is the difference between grabbing
  // a moving drawer and watching it jump (apple-design 3).
  function spring(from, to, opts, onFrame, onDone) {
    const resp = (opts && opts.response) || 0.4;
    const damp = (opts && opts.damping) || 1.0;
    let x = from, v = (opts && opts.velocity) || 0;
    const w = (2 * Math.PI) / resp;
    let raf = null, last = performance.now(), dead = false;
    function step(now) {
      const dt = Math.min((now - last) / 1000, 1 / 30);   // clamp: a backgrounded tab must not teleport
      last = now;
      const a = -w * w * (x - to) - 2 * damp * w * v;
      v += a * dt; x += v * dt;
      if (Math.abs(x - to) < 0.5 && Math.abs(v) < 25) { x = to; v = 0; onFrame(x, v); dead = true; if (onDone) onDone(); return; }
      onFrame(x, v);
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    return {
      cancel() { if (raf) cancelAnimationFrame(raf); dead = true; },
      get value() { return x; },
      get velocity() { return v; },
      get done() { return dead; },
    };
  }

  // apple-design 6: land where the gesture is GOING, not where the finger left.
  // This is Apple's own projection from the Designing Fluid Interfaces sample —
  // exponential decay, not the textbook v²/2a.
  function projectMomentum(velocity, decel) {
    const d = decel || 0.998;
    return (velocity / 1000) * d / (1 - d);
  }

  // ---------- the drawer ----------
  //
  // It was classList.toggle("open") against a CSS transition: no drag, no
  // velocity, no scrim, and impossible to grab once it was moving. Now it
  // tracks the finger 1:1, projects the throw, hands the release velocity to
  // the spring so there is no seam between dragging and settling, and can be
  // caught and reversed at any frame.
  let drawer = null;
  function mountDrawer() {
    const el = $("#sidebar"), btn = $("#menuBtn");
    if (!el || !btn) return;
    let scrim = $("#scrim");
    if (!scrim) {
      scrim = document.createElement("div");
      scrim.id = "scrim"; scrim.className = "scrim";
      document.body.appendChild(scrim);
    }
    const width = () => Math.round(el.getBoundingClientRect().width) || 264;
    const phone = () => window.matchMedia("(max-width: 860px)").matches;
    const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let x = -width(), anim = null, drag = null;
    const swallow = e => e.preventDefault();

    function paint(px) {
      x = px;
      const w = width();
      const p = Math.max(0, Math.min(1, 1 + px / w));      // 0 shut … 1 open
      el.style.transform = "translateX(" + px + "px)";
      scrim.style.opacity = String(p);
      // Deliberately NOT touched while a drag is live. Making the scrim
      // hit-testable partway through a gesture changes the element under the
      // pointer, and Chromium answers that by cancelling the pointer outright:
      // the window saw one pointermove and then a pointercancel, which end()
      // read as a release and sprang the drawer shut after 35px of travel. The
      // scrim only starts taking taps once the gesture is over.
      if (!drag) scrim.style.pointerEvents = p > 0.02 ? "auto" : "none";
      el.classList.toggle("open", p > 0.5);
      document.documentElement.classList.toggle("drawer-open", p > 0.5);
    }
    function settle(to, vel) {
      if (anim) anim.cancel();
      // Reduced motion still gets the state change, just without the travel.
      if (reduce()) { paint(to); return; }
      anim = spring(x, to, { response: 0.34, damping: 1, velocity: vel || 0 }, paint);
    }
    // Guarded at the source, not at each of the four call sites. Above the
    // breakpoint there is no drawer to open or shut — the sidebar is just a
    // column — and any of these springing it would write the inline transform
    // that hides it. Tapping a nav link is the one that did: it calls shut(),
    // which is how a route change on DESKTOP was pushing the sidebar away.
    const open = () => { if (phone()) settle(0, 0); };
    const shut = () => { if (phone()) settle(-width(), 0); };

    // ---- the gesture ----
    function begin(e, fromEdge) {
      if (!phone()) return;
      if (anim) { anim.cancel(); anim = null; }        // grab it mid-flight
      drag = { id: e.pointerId, x0: e.clientX, base: x, hist: [], moved: false, fromEdge };
      // The moves are tracked on WINDOW, not via setPointerCapture on the
      // element that took the pointerdown. Two reasons, both found by watching
      // the events rather than reasoning about them: the edge strip is 20px
      // wide, so a committed drag has long left it; and the scrim this gesture
      // fades in becomes hit-testable partway through and takes the capture off
      // the element that owned it — the log showed lostpointercapture one move
      // after pointerdown. Window listeners cannot be stolen from.
      window.addEventListener("pointermove", move, { passive: false });
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      // Deny the browser its own gesture. Logging every event on the window
      // showed the real cause of the dead drag: pointerdown, one pointermove,
      // then `dragstart` — Chromium beginning a native drag-and-drop — and
      // immediately `pointercancel`, which killed the stream. Suppressing
      // selection and the drag at the source is what keeps the pointer ours.
      window.addEventListener("dragstart", swallow);
      window.addEventListener("selectstart", swallow);
      el.style.transition = "none";
    }
    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      if (!drag.moved) {
        if (Math.abs(dx) < 8) return;                  // hysteresis before committing
        drag.moved = true;
      }
      drag.hist.push({ x: e.clientX, t: performance.now() });
      if (drag.hist.length > 5) drag.hist.shift();
      let next = drag.base + dx;
      // apple-design 9: resist past the edge rather than stopping dead.
      if (next > 0) next = (next * 0.35);
      paint(Math.max(-width() * 1.2, Math.min(next, 24)));
      e.preventDefault();
    }
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("dragstart", swallow);
      window.removeEventListener("selectstart", swallow);
      scrim.style.pointerEvents = x > -width() * 0.98 ? "auto" : "none";
      if (!d.moved) return;
      // Velocity from the last few samples, not the final one — a single frame
      // at the end of a gesture is noise.
      let vel = 0;
      if (d.hist.length > 1) {
        const a = d.hist[0], b = d.hist[d.hist.length - 1];
        const dt = (b.t - a.t) / 1000;
        if (dt > 0) vel = (b.x - a.x) / dt;
      }
      const w = width();
      const projected = x + projectMomentum(vel);
      settle(projected > -w / 2 ? 0 : -w, vel);
    }

    // Any part of it showing is enough to grab — the test for this used the
    // "open" class, which only flips past halfway, so a drawer caught at 36% of
    // its travel ignored the finger and carried on closing. apple-design 3: a
    // moving element has to be catchable at ANY frame, not only a majority one.
    el.addEventListener("pointerdown", e => { if (x > -width() + 2) begin(e, false); });

    // A left-edge strip so the drawer can be pulled in from a closed state —
    // the gesture people already expect from every app on the phone.
    const edge = document.createElement("div");
    edge.className = "edge-grab";
    document.body.appendChild(edge);
    edge.addEventListener("pointerdown", e => begin(e, true));

    btn.onclick = () => (el.classList.contains("open") ? shut() : open());
    scrim.onclick = shut;
    // Tapping through to a page closes the drawer behind you.
    el.addEventListener("click", e => { if (e.target.closest("a[href^='#/']")) shut(); });
    window.addEventListener("keydown", e => { if (e.key === "Escape" && el.classList.contains("open")) shut(); });
    // Above the breakpoint the sidebar is an ordinary flex child of .shell, so
    // it must carry NO inline transform — one would shove it out of a column
    // whose 250px of layout space stays reserved, which is a sidebar that is
    // gone and a stripe of empty page where it was.
    //
    // This used to exist only as the resize handler. The initial paint below it
    // ran unguarded, so a desktop FIRST LOAD hid the sidebar and only a window
    // resize brought it back — the one case nobody resizes into. Both paths go
    // through the same function now, which is the only way they cannot drift.
    function syncToViewport() {
      if (phone()) { paint(el.classList.contains("open") ? 0 : -width()); return; }
      if (anim) { anim.cancel(); anim = null; }
      el.style.transform = "";
      el.style.transition = "";
      scrim.style.opacity = "0";
      scrim.style.pointerEvents = "none";
      el.classList.remove("open");
      document.documentElement.classList.remove("drawer-open");
      x = -width();
    }
    // A rotate or a resize past the breakpoint must not strand it mid-travel.
    window.addEventListener("resize", syncToViewport);

    syncToViewport();
    drawer = { open, shut };
  }

  // ---------- the tab bar (T-023) ----------
  //
  // A finger pressed on the bar and slid along it carries the glass bubble with
  // it, 1:1 and centred on the finger; past the first or last tab it resists
  // (apple-design rubber band). On release the bubble springs to the tab
  // nearest where the slide was GOING (projectMomentum) and that tab opens. A
  // press that moves under 10px is a tap; a press that moves vertically first
  // is the page's scroll and is let go. Tapping the tab you are on scrolls to
  // the top. None of this saves: it moves a transform and changes the hash.
  const TAB_ROUTES = ["/", "/courses", "/practice", "/review", "/more"];   // T-083 #7: the sidebar's first four, then More (was Exams, Problems)
  // Where each tab was left, in memory only. Never persisted: a scroll position
  // is not progress, and writing it would make every tab switch a save().
  const tabScroll = {};
  let tabbar = null;
  function rubberBand(offset, dim) {
    const c = 0.55;
    return (1 - 1 / ((Math.abs(offset) * c) / dim + 1)) * dim * Math.sign(offset);
  }
  function mountTabbar() {
    const bar = $("#tabbar");
    const bub = bar && bar.querySelector(".tab-bubble");
    if (!bar || !bub) return;
    const tabs = $$("#tabbar a");
    const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let x = null, anim = null, drag = null, swallowUntil = 0, goal = null;
    const paint = px => { x = px; bub.style.transform = "translateX(" + px + "px)"; };
    // Both measured from the bar's padding edge, which is where the bubble's
    // left: 0 is.
    const spot = a => a.offsetLeft + a.offsetWidth / 2 - bub.offsetWidth / 2;
    function settleTo(a, vel) {
      const to = spot(a);
      if (anim && goal === to) return;                 // already on its way there
      if (anim) { anim.cancel(); anim = null; }
      goal = to;
      if (x === null || reduce() || !bar.classList.contains("has-active")) { paint(to); return; }
      anim = spring(x, to, { response: 0.35, damping: 1, velocity: vel || 0 }, paint, () => { anim = null; });
    }
    // After every render and resize: the bubble goes to whichever tab the
    // router marked active, and hides on a page no tab owns.
    function sync() {
      if (drag && drag.moved) return;
      if (!bar.offsetWidth) return;                    // desktop: no bar
      const a = tabs.find(t => t.classList.contains("active"));
      if (a) settleTo(a, anim ? anim.velocity : 0);
      bar.classList.toggle("has-active", !!a);
    }
    function activate(a) {
      const rt = a.dataset.route;
      if (route() === rt) {
        window.scrollTo({ top: 0, behavior: reduce() ? "instant" : "smooth" });
        return;
      }
      location.hash = "#" + rt;
    }
    function follow(cx) {
      const left = bar.getBoundingClientRect().left + bar.clientLeft;
      const lo = spot(tabs[0]), hi = spot(tabs[tabs.length - 1]), dim = tabs[0].offsetWidth / 3;
      let px = cx - left - bub.offsetWidth / 2;
      if (px < lo) px = lo + rubberBand(px - lo, dim);
      else if (px > hi) px = hi + rubberBand(px - hi, dim);
      paint(px);
    }
    function end(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      try { bar.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      bar.classList.remove("sliding");
      if (d.dead) { swallowUntil = performance.now() + 400; return; }
      if (!d.moved) {
        // A modifier gained by the time of release is the browser's too: the
        // click it sends is let through below, so activating here as well
        // would be two actions from one tap.
        if (!cancelled && d.a && !modified(e)) { swallowUntil = performance.now() + 400; activate(d.a); }
        return;
      }
      swallowUntil = performance.now() + 400;
      if (cancelled) { sync(); return; }
      // Velocity from the last 100ms of samples only: a finger that stopped
      // before lifting has no throw left in it.
      const now = performance.now(), hist = d.hist.filter(s => now - s.t < 100);
      let vel = 0;
      if (hist.length > 1) {
        const a = hist[0], b = hist[hist.length - 1];
        if (b.t > a.t) vel = (b.x - a.x) / ((b.t - a.t) / 1000);
      }
      const projected = x + projectMomentum(vel, 0.99);
      let best = tabs[0];
      tabs.forEach(t => { if (Math.abs(spot(t) - projected) < Math.abs(spot(best) - projected)) best = t; });
      bar.classList.add("has-active");
      settleTo(best, vel);
      if (route() !== best.dataset.route) location.hash = "#" + best.dataset.route;
    }
    // Only a plain primary press is the bar's. Any other button (a mouse's
    // right or middle, a pen's barrel button) and any modifier (new tab, new
    // window, download) is the browser's to handle: no capture, no slide, no
    // activate — for every pointer type, since an iPad with a keyboard
    // Cmd-taps with a finger and a pen's barrel press opens a context menu.
    // Touch and a pen's tip report button 0. The click guard below lets those
    // clicks through, so a press that still activate()d here was two actions.
    const modified = e => e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
    bar.addEventListener("pointerdown", e => {
      if (e.button !== 0 || modified(e)) return;
      try { bar.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, a: e.target.closest("a"), moved: false, dead: false, hist: [] };
    });
    bar.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id || drag.dead) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved) {
        // Hysteresis: a press that goes vertical first is a scroll, not a slide.
        if (Math.abs(dy) >= 10 && Math.abs(dy) >= Math.abs(dx)) { drag.dead = true; return; }
        if (Math.abs(dx) < 10) return;
        drag.moved = true;
        if (anim) { anim.cancel(); anim = null; }
        goal = null;
        bar.classList.add("sliding", "has-active");
      }
      drag.hist.push({ x: e.clientX, t: performance.now() });
      if (drag.hist.length > 6) drag.hist.shift();
      follow(e.clientX);
    });
    bar.addEventListener("pointerup", e => end(e, false));
    bar.addEventListener("pointercancel", e => end(e, true));
    // Anchors are draggable; a native drag would cancel the pointer mid-slide.
    bar.addEventListener("dragstart", e => e.preventDefault());
    // Every activation goes through activate(): the pointer path above, and
    // the click a keyboard (or a tap the pointer path already handled) sends.
    bar.addEventListener("click", e => {
      const a = e.target.closest("a");
      if (!a || modified(e)) return;
      e.preventDefault();
      if (performance.now() < swallowUntil) return;
      activate(a);
    });
    window.addEventListener("resize", () => { goal = null; if (anim) { anim.cancel(); anim = null; } x = null; sync(); });
    tabbar = { sync };
  }

  // The phone's nav bar (T-006), filled from whatever the view actually
  // rendered.
  //
  // Every page opens on a large title — a detail page's h1, an index page's
  // folio, the dashboard's own — and that title stays in the page. The bar
  // takes a COPY of its text for the small inline title it shows once the
  // large one has scrolled under it, and the day and week for the capsule on
  // the right. It used to MOVE the folio or the breadcrumb into the bar and
  // hide it on the page (`.tb-taken`); nothing is moved any more.
  //
  // Deliberately derived rather than tabulated: a route table would be a second
  // list of page names to keep in step with the first, and the first is already
  // on screen. A route with no h1 at all falls back to the active nav link.
  function mountTopbar() {
    const bar = $("#topbar"), t = $("#tbTitle"), m = $("#tbMeta");
    if (!bar || !t || !m) return;
    const view = $("#view");
    if (!view) return;
    $$(".tb-taken", view).forEach(el => el.classList.remove("tb-taken"));

    // The first h1 is the page's title. A folio carries its day meta inside
    // it, which the capsule says instead, so that span is left out.
    const h1 = $("h1", view);
    let title = "";
    if (h1) {
      const fm = $(".fo-meta", h1);
      // T-083 #10: Today's h1 is its next lecture's title; the bar names the page.
      title = h1.dataset.tbTitle || [...h1.childNodes].filter(n => n !== fm).map(n => n.textContent).join("").trim();
    }
    if (!title) {
      const act = $(".nav a.active");
      title = act ? act.textContent.trim() : "Brickford";
    }
    t.textContent = title;
    // The day and week, always — never a folio's own editorial line ("timed ·
    // closed book · no AI"): those describe the page, and the capsule says
    // where the reader is in the three years, which is what it is for.
    m.innerHTML = folioMetaHTML();
    // The dashboard prints the same day and week at the head of its hero. With
    // the capsule carrying it, that half of the line is a duplicate; the other
    // half (the phase and the day's count) is not, so only the first half goes.
    const day = $(".one.lead .ghead.oh .gh-day", view);
    if (day) day.classList.add("tb-taken");
    // A new page starts at the top (renderInner scrolls there next), where the
    // large title is in view and nothing is under the bar. A page with no large
    // title shows its name in the bar from the start.
    bar.classList.remove("edge-on");
    bar.classList.toggle("lt-on", !h1);
    measureFurniture();
    watchTopbar(h1);
  }

  // The inline title and the scroll edge, decided by ONE IntersectionObserver
  // watching two things: the page's h1, and #tbSentinel, an empty div sitting
  // directly under the bar in the document flow. The observer's root is the
  // viewport with the bar cut off the top (a negative rootMargin of the bar's
  // height), so "not intersecting, and above" means "scrolled under the bar":
  //   the h1 under the bar      -> .lt-on   (the inline title shows)
  //   the sentinel under the bar -> .edge-on (the hairline shows)
  //
  // A render is a read, and so is this: it toggles two classes on the bar and
  // nothing else. No save() — which would arm a sync push from a scroll — and
  // no render(), which would rebuild the view (and restart a video) because
  // the reader moved their thumb. tools/verify-design.js scrolls a lesson page
  // with a video on it and asserts both.
  //
  // Falls open: with no IntersectionObserver the bar simply always carries the
  // name — a bar with no title is worse than one that shows it a little early.
  let tbObs = null;
  function watchTopbar(h1) {
    const bar = $("#topbar"), mark = $("#tbSentinel");
    if (tbObs) { tbObs.disconnect(); tbObs = null; }
    if (!bar) return;
    if (typeof IntersectionObserver === "undefined") { bar.classList.add("lt-on"); return; }
    const h = Math.round(bar.getBoundingClientRect().height);
    // T-083 #10: the h1 can wrap now (Today's is its next lecture's title, two
    // or three lines on a phone), so "under the bar" is its FIRST line having
    // gone under, as a large title collapses; for a one-line title that is the
    // whole of it, as before. Thresholds every 5% so a tall title reports as
    // it passes, not only when it has wholly left.
    const line = h1 ? (parseFloat(getComputedStyle(h1).lineHeight) || 0) : 0;
    tbObs = new IntersectionObserver(es => {
      es.forEach(e => {
        const r = e.boundingClientRect, gone = e.target === mark || !line ? r.bottom : Math.min(r.bottom, r.top + line);
        const under = !!e.rootBounds && (e.target !== mark || !e.isIntersecting) && gone <= e.rootBounds.top + 1;
        bar.classList.toggle(e.target === mark ? "edge-on" : "lt-on", under);
      });
    }, { rootMargin: -h + "px 0px 0px 0px", threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
    if (h1) tbObs.observe(h1);
    if (mark) tbObs.observe(mark);
  }

  // The rail's card: today's ring, what counts, and the next thing (or, on a
  // lecture whose quiz is not passed, the next lecture shown locked). `ghost`
  // draws its button tinted — on a lecture page, where the page has its own
  // one primary (T-080 PR 3). A read: nothing here writes.
  function railCardHTML(ghost) {
    const a = nextAction();
    const real = realSched(todayISO());
    const doneToday = real.filter(schedDone).length;
    const pct = real.length ? (doneToday / real.length) * 100 : (S.studyDays.includes(todayISO()) ? 100 : 0);
    const studied = S.studyDays.includes(todayISO());

    // The rail exists so the next lecture is one tap from ANY page. On the
    // dashboard it is not one tap away, it is already the largest thing on the
    // screen — and since the hero became the lecture the two carried the same
    // four facts word for word, 400px apart: the code, the title, "17m video ·
    // 1 of 6 today", and the count. So it stows on "/" and works everywhere else.

    // T-043: on a lecture whose quiz is not passed yet, the rail says how the
    // ring counts, and the next lecture in the course shows as locked.
    const lm = route().match(/^\/lesson\/([^/]+)\/(\d+)\/(\d+)/);
    const lk = lm ? lessonKey(lm[1], +lm[2], +lm[3]) : null;
    const lflat = lm && D.COURSES.some(x => x.id === lm[1]) ? flatLessons(lm[1]) : null;
    const lnext = lflat ? lflat[lflat.findIndex(f => f.ui === +lm[2] && f.li === +lm[3]) + 1] : null;
    const lockNext = lnext && lockedBy(lnext.cid, lnext.ui, lnext.li) && !lockedBy(lm[1], +lm[2], +lm[3]) ? lnext : null;
    return (
      '<div class="rail-card ' + (a.fac || "") + '">' +
      '<div class="rl-ring">' + ringHTML(pct, real.length ? doneToday + "/" + real.length : (studied ? "✓" : "—"), "today", pct >= 100 ? "good" : "", 84) + "</div>" +
      (lk && !lessonCleared(lk) && lessonQuiz(lk) ? '<div class="rl-rule">A lecture counts once its quiz is passed</div>' : "") +
      (lockNext
        ? '<div class="rl-label">Next in ' + esc(lockNext.code) + "</div>" +
          '<div class="rl-lock"><span class="rl-lock-ic">' + lockSVG() + "</span>" +
          '<span class="rl-lock-body"><span class="rl-lock-t">' + (lflat.indexOf(lockNext) + 1) + ". " + esc(clipTitle(lockNext.l.t, 56)) + "</span>" +
          '<span class="rl-lock-m">Opens when you pass this quiz</span></span></div>'
        : '<div class="rl-label">Next up</div>' +
          '<div class="rl-code">' + esc(a.code) + "</div>" +
          '<div class="rl-title">' + esc(clipTitle(a.title, 56)) + "</div>" +
          '<div class="rl-meta">' + esc(a.hint) + "</div>" +
          '<a class="btn' + (ghost ? " ghost" : "") + '" href="' + a.href + '">' + esc(a.verb) + CHEV + "</a>") +
      (studied
        ? '<div class="rl-foot"><span>Day sealed</span><b style="color:var(--good);">' + TICK + "</b></div>"
        : '<div class="rl-foot"><span>Streak</span><b>' + streak() + "d</b></div>") +
      "</div>");
  }

  // The rail, and its collapsed one-line form for phones. Same data, both
  // rendered outside #view so they survive every route change.
  function mountRail() {
    const rail = $("#rail");
    const a = nextAction();
    if (rail) rail.classList.toggle("stowed", route() === "/");
    // T-080 PR 2: the rail belongs to the dashboard (stowed there, the hero
    // being the same card). T-080 PR 3: a lecture page draws the same card at
    // the top of its own side column (railCardHTML), so the reading layout can
    // have two columns; the rail element keeps its content and takes no room.
    if (rail) rail.classList.toggle("gone", route() !== "/");
    if (rail) rail.innerHTML = railCardHTML(false);

    const bar = $("#railbar");
    if (bar) bar.innerHTML =
      '<span class="rb-main"><span class="rb-label">Next</span>' +
      '<span class="rb-t">' + esc(a.code) + " · " + esc(a.title) + "</span></span>" +
      '<a class="btn" href="' + a.href + '">' + esc(a.verb) + CHEV + "</a>";
    measureFurniture();
    watchHeroCta(a.href);
  }

  // On a phone the dashboard showed the next lecture twice at once: the hero's
  // own big button, and the sticky bar pinned over it. Two buttons for one
  // action, both on screen, is a choice the reader has to make and shouldn't.
  // The sticky bar exists for when the action has scrolled away, so let it mean
  // that: hidden while the button is visible, back the moment it isn't.
  // Falls open (bar always shown) wherever IntersectionObserver is missing.
  let ctaObs = null;
  function watchHeroCta(href) {
    const bar = $("#railbar");
    if (ctaObs) { ctaObs.disconnect(); ctaObs = null; }
    if (!bar) return;
    bar.classList.remove("off");
    // A lesson page is the one place the reader is already doing the thing. A
    // bar pinned across the bottom of a video, naming a DIFFERENT lecture and
    // offering to open it, is the extra button in front of them that this app
    // is supposed to be short of — and it costs 54px of a 390x844 screen while
    // it does it. Gone entirely here, not slid away, so the page gets the
    // height back too.
    // T-080 PR 2: and on every page but the dashboard, as the desktop rail is
    // (mountRail). Courses, a course, Practice and Week each have their own one
    // filled button; a second one pinned under it, naming the dashboard's next
    // lecture, is the "Next up repeats on every page" the owner asked to lose.
    // On the dashboard it stays, for when the hero's button has scrolled away.
    if (route() !== "/") {
      bar.classList.add("off"); measureFurniture(); return;
    }
    // Whether the action is already on screen is a question about the HREF, not
    // about which page this is. It used to ask for `.one.lead .one-go`, which is
    // the dashboard's hero and only the dashboard's — so the course page went on
    // showing "Continue ▸" with a bar repeating that same lecture 400px below
    // it. Matching the target catches both, and anything else that ever leads
    // with the day's next action.
    const cta = href ? $$("#view a.btn").filter(x => x.getAttribute("href") === href)[0] : null;
    // No such button on this route, or no observer: the bar is the only handle.
    if (!cta || typeof IntersectionObserver === "undefined") {
      bar.classList.remove("stowed"); measureFurniture(); return;
    }
    // T-083 #2: and it holds. The bar starts stowed when the button is already
    // in the visible band — no first frame with both on screen while the
    // observer has not reported yet — and ANY part of the button showing counts
    // (threshold 0, not 0.6, which let the bar slide over a half-visible
    // button). The band is the screen less what the tab bar and the Next bar
    // cover at the bottom, so a button hidden under them counts as gone.
    const cover = () => {
      const cs = getComputedStyle(document.documentElement);
      return (parseFloat(cs.getPropertyValue("--tabbar-h")) || 0) + (parseFloat(cs.getPropertyValue("--railbar-h")) || 0);
    };
    const band = cover();
    const r0 = cta.getBoundingClientRect();
    bar.classList.toggle("stowed", r0.bottom > 0 && r0.top < window.innerHeight - band && r0.height > 0);
    ctaObs = new IntersectionObserver(es => {
      // Deliberately NOT re-measuring here. The bar keeps its reserved space
      // while stowed, so the page's bottom padding is constant and nothing
      // shifts under the reader's thumb as it slides in and out.
      bar.classList.toggle("stowed", es.some(e => e.isIntersecting));
    }, { threshold: 0, rootMargin: "0px 0px " + (-Math.round(band)) + "px 0px" });
    ctaObs.observe(cta);
  }

  // The tab bar is 49px on paper and more on a phone with a home indicator —
  // its padding carries env(safe-area-inset-bottom), which no stylesheet can
  // predict. A hard-coded guess once put the action bar 8px on top of it. So
  // measure both and publish the real heights, which is also what reserves the
  // right amount of scroll room.
  function measureFurniture() {
    const set = (name, el) => {
      const h = el && getComputedStyle(el).display !== "none" ? Math.ceil(el.getBoundingClientRect().height) : 0;
      document.documentElement.style.setProperty(name, h + "px");
    };
    // The tab bar floats (T-023), so what it takes from the page is its height
    // AND the gap under it: from its top edge to the bottom of the screen.
    const tb = $(".tabbar");
    const tbh = tb && getComputedStyle(tb).display !== "none" ? Math.ceil(window.innerHeight - tb.getBoundingClientRect().top) : 0;
    document.documentElement.style.setProperty("--tabbar-h", Math.max(0, tbh) + "px");
    // The Next bar floats above the tab bar on a phone (T-023): what it takes
    // is its height plus the gap under it, which is its computed bottom less
    // the tab bar's reserve. On a wider screen that gap is 0.
    const rb = $("#railbar");
    let rbh = 0;
    if (rb && getComputedStyle(rb).display !== "none") {
      const gap = (parseFloat(getComputedStyle(rb).bottom) || 0) - Math.max(0, tbh);
      rbh = Math.ceil(rb.getBoundingClientRect().height + Math.max(0, gap));
    }
    document.documentElement.style.setProperty("--railbar-h", rbh + "px");
    set("--topbar-h", $("#topbar"));
  }

  // T-083 #2: "Where you stand" and the weekly charts, moved from Today to
  // Proof (the owner's "design fixes", finding 2). The rows are as they were on
  // Today, less the streak and the proven count, which Proof's tiles state.
  function standHTML() {
    const g = nextGate();
    const drift = planDrift();
    const due = reviewsDue();
    const probs = nextProblems(2);
    const trackerC = D.COURSES.find(x => x.tracker);
    const probsCat = trackerC ? Object.keys(trackerC.problems).find(cat => trackerC.problems[cat].some(p => !S.problems[cat + "|" + p])) : null;
    const gateLeft = g ? Math.max(0, daysBetween(todayISO(), g.target)) : 0;
    const resting = isRestDay(todayISO()) && todayISO() >= D.START_DATE;
    const backupAge = S.settings.lastBackup ? daysBetween(S.settings.lastBackup, todayISO()) : null;
    const weeksArr = S.weeks.slice(-12);
    const charted = weeksArr.some(w => (+w.dsa || 0) || (+w.revenue || 0));
    return '<h2 class="ghead">Where you stand</h2>' +
      '<div class="glist pf-stand">' +
      (g
        ? '<a class="grow" href="#/transcript"><span class="g-lead">' + ICON.gate + "</span>" +
          '<span class="g-main"><span class="g-t">' + RN("Gate " + g.n) + " \u2014 " + esc(g.label) + "</span>" +
          '<span class="g-s">' + esc(drift.projected) + " finish" +
          (drift.aheadDays > 0 ? " \u00b7 " + drift.aheadDays + " days ahead"
            : drift.aheadDays < 0 ? " \u00b7 " + (-drift.aheadDays) + " days behind" : " \u00b7 on baseline") +
          "</span></span><span class=\"g-v\">" + gateLeft + "d</span></a>"
        : '<a class="grow done-row" href="#/transcript"><span class="g-lead">' + TICK + "</span>" +
          '<span class="g-main"><span class="g-t">All gates passed</span></span></a>') +
      (due.length
        ? '<a class="grow" href="#/recall"><span class="g-lead">' + ICON.alert + "</span>" +
          '<span class="g-main"><span class="g-t">Recall due</span>' +
          '<span class="g-s">before new material</span></span>' +
          '<span class="g-v">' + due.length + "</span></a>"
        : "") +
      (missPool().length
        ? '<a class="grow" href="#/drill"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">Missed questions waiting</span></span>' +
          '<span class="g-v">' + missPool().length + "</span></a>"
        : "") +
      (probs.length
        ? '<a class="grow" href="#/course/cs150"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">Problems today</span>' +
          '<span class="g-s">' + (probsCat ? esc(probsCat) + " \u00b7 " : "") + probs.map(esc).join(", ") + "</span></span></a>"
        : "") +
      (function () {
        const rd = repsDue();
        if (resting || !rd.length) return "";
        return '<a class="grow" href="#/practice"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">' + esc(rd[0].label) + "</span>" +
          '<span class="g-s">' + esc(rd[0].hint) + "</span></span></a>";
      })() +
      (ghToken()
        ? '<a class="grow" href="#/sync"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t" data-sync-t>' + esc(syncWords().t) + "</span></span>" +
          '<span class="g-v" data-sync-v>' + esc(syncWords().v) + "</span></a>"
        : "") +
      (backupAge === null || backupAge > 14
        ? '<button class="grow" data-act="backup"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">Export a backup</span>' +
          '<span class="g-s">' + (backupAge === null ? "this browser is the only copy" : "last one " + backupAge + " days ago") + "</span></span></button>"
        : "") +
      "</div>" +
      // The charts are a thing you go and look at, so they fold.
      (charted
        ? '<details class="unit" style="margin-top:16px;"><summary>' +
          '<span class="u-name">Weekly numbers</span><span class="pill">' + weeksArr.length + " weeks</span>" +
          '<span class="u-prog" style="width:100%;"></span></summary><div class="u-body">' +
          '<div class="grid cols-2">' +
          '<div class="card"><h2>DSA over time</h2>' + lineChart(weeksArr.map(w => +w.dsa || 0), weeksArr.map(w => "Week " + w.week)) + "</div>" +
          '<div class="card"><h2>Revenue by week</h2>' + barChart(weeksArr.map(w => +w.revenue || 0), weeksArr.map(w => "Week " + w.week)) + "</div>" +
          "</div></div></details>"
        : "");
  }

  // T-083 #2: the owed lectures as ONE row on Today, "N owed · oldest D days",
  // that opens (a closed <details>) to every one of them, oldest first — the
  // T-079 rows, data-owed markers and all. Only the late ones: today's own
  // lectures are the Today card above it. Nothing when nothing is late. A read.
  function owedFoldHTML(list) {
    const late = list.filter(e => e.late > 0);
    if (!late.length) return "";
    const n = late.length, old = late.reduce((m, e) => Math.max(m, e.late), 0);
    const owedRow = x => '<a class="grow" data-owed="' + esc(x.k) + '" href="#/lesson/' + x.it.cid + "/" + x.it.ui + "/" + x.it.li + '">' +
      '<span class="g-lead"></span><span class="g-main"><span class="g-t">' + esc(x.title) + "</span><span class=\"g-s\">not watched yet</span></span>" +
      '<span class="g-v">' + owedLabel(x) + "</span></a>";
    return '<details class="unit owed-fold owed-head"><summary><span class="u-name">' +
      n + " owed \u00b7 oldest " + old + " day" + (old === 1 ? "" : "s") + "</span>" +
      '<span class="owed-hint">catching up late still turns the day green</span></summary>' +
      '<div class="glist owed-list">' + late.map(owedRow).join("") + "</div></details>";
  }

  // T-090: "Fri 18 Dec" / "Wed 7 Jul 2027" (UTC, so the date never shifts with the zone).
  const DOW3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayShort = (iso, yr) => { const d = new Date(iso + "T00:00:00Z"); return DOW3[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON3[d.getUTCMonth()] + (yr ? " " + d.getUTCFullYear() : ""); };
  // T-090 (owner, 17 Dec 2026: "a bar that shows progress ... so that I get excited as I finish"): inside
  // Today's hero, the share of today's lectures cleared (lessonCleared, the quiz gate counts; a lecture that
  // spans n days counts 1/n here), then the plan line: lectures cleared of every lecture the plan schedules,
  // and the plan's last lecture. Full, the bar turns gold and is the seal action; sealed, it says so. No bar
  // on a day with no lectures (a rest day, the paused window). A read: nothing here writes.
  function dayProgHTML(real, sealed) {
    const pp = planProgress();
    const plan = '<p class="dp-plan">' + pp.n + " of " + pp.of + " lectures<span class=\"dp-last\"> \u00b7 Last lecture: " + esc(dayShort(pp.last, true)) + "</span></p>";
    const sched = real.filter(it => !it.l.optional);
    if (!sched.length) return plan;
    const w = it => 1 / (it.spanN || 1);
    const all = sched.reduce((a, it) => a + w(it), 0), got = sched.filter(schedDone).reduce((a, it) => a + w(it), 0);
    const n = sched.filter(schedDone).length, f = all ? Math.min(1, got / all) : 0, full = n === sched.length;
    const label = n + " of " + sched.length + " today" + (full ? (sealed ? " \u00b7 sealed" : " \u00b7 Seal the day") : "");
    const bar = '<span class="bar sweep' + (full ? " gold" : "") + '" role="progressbar" aria-label="Today\u2019s lectures" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
      Math.round(f * 100) + '" aria-valuetext="' + n + " of " + sched.length + ' lectures cleared today"><i style="--w:' + f + "; transform:scaleX(" + f + ');"></i></span>';
    const inner = bar + '<span class="dp-t">' + RN(label) + "</span>";
    return (full && !sealed
      ? '<button type="button" class="day-prog full" data-act="studied">' + inner + "</button>"
      : '<div class="day-prog' + (full ? " full" : "") + '">' + inner + "</div>") + plan;
  }

  V.dashboard = function () {
    const resting = isRestDay(todayISO()) && todayISO() >= D.START_DATE;
    const day = Math.max(1, (resting ? studyIndex(prevStudyDay(todayISO())) : studyToday()) + 1);
    const f = currentFocus();
    const studiedToday = S.studyDays.includes(todayISO());
    const todaySched = scheduledFor(todayISO());
    const real = todaySched.filter(it => !it.pseudo);
    const dueN = problemsDue().n;
    const paused = isPaused(todayISO());
    const cta = nextAction();
    const sealed = '<div class="grow done-row"><span class="g-lead">' + TICK + "</span>" +
      '<span class="g-main"><span class="g-t">Deep Track marked for today</span></span></div>';
    const sealBtn = '<button class="grow" data-act="studied"><span class="g-lead">' + ICON.open + "</span>" +
      '<span class="g-main"><span class="g-t">Mark today\u2019s Deep Track done</span>' +
      '<span class="g-s">seals the day</span></span></button>';

    // T-083 #2 (the owner's "design fixes"): Today is the day, in the order it
    // is worked — the one next action, today's lectures, ONE row for what is
    // owed, then today's practice. Checkpoints and "Where you stand" moved to
    // Proof; what still needs the reader (sync, Monk Mode) closes the page.
    return '<div class="view-enter">' +
      // ---- The one thing: the next lecture ----
      // T-083 #10: its title is the page's h1 (it was a div, under a hidden
      // "Dashboard" h1 the desktop never showed). data-tb-title names the page
      // in the phone's nav bar once the title scrolls under it.
      '<div class="card one lead ' + (cta.fac || "") + '">' +
      // The day and week are wrapped so the phone can drop them: its running
      // head carries the same two facts, twenty pixels above this line.
      '<div class="ghead oh"><span class="gh-day">' + RN("Day " + day + " \u00b7 Week " + f.week) + "</span>" +   // T-080 PR 3: no zero padding
      '<span class="gh-meta">' + RN("Phase " + f.phase) +
      (!real.length && studiedToday ? " \u00b7 day sealed" : "") + "</span>" +
      "</div>" +
      '<h1 class="one-kind dash-title" data-tb-title="Today">' + esc(cta.title) + "</h1>" +
      '<p class="one-hint">' + esc(cta.code) + " \u00b7 " + esc(cta.hint) + "</p>" +
      // T-045: one line when anything is due on Problems.
      (dueN ? '<a class="one-due" href="#/workshop">' + dueN + " due on Problems</a>" : "") +
      // T-090: the day's progress bar (it replaced the old bar and the "N / M today" in the line above) and the plan line.
      dayProgHTML(real, studiedToday) +
      '<a class="btn lg one-go" href="' + cta.href + '">' + esc(cta.verb) + CHEV + "</a>" +
      "</div>" +

      // ---- The day's own work ----
      (paused
        // T-090: 30 Nov-2 Jan (T-093) schedule nothing; the plan restarts on V3_START. No seal, no Calibration card.
        ? '<h2 class="ghead">Today<span class="gh-meta">paused</span></h2>' +
          '<div class="glist">' +
          '<a class="grow" href="#/calendar"><span class="g-lead">\u2014</span>' +
          '<span class="g-main"><span class="g-t">Paused \u00b7 plan restarts ' + esc(dayShort(V3_START)) + "</span>" +
          '<span class="g-s">nothing is scheduled until then</span></span></a>' +
          "</div>"
        : resting
        // A rest day has to look deliberate: part of the plan, not a hole in it.
        ? '<h2 class="ghead">' + esc(REST_NAME) + '<span class="gh-meta">rest day</span></h2>' +
          '<div class="glist">' +
          '<div class="grow"><span class="g-lead">\u2014</span>' +
          '<span class="g-main"><span class="g-t">Nothing is scheduled</span>' +
          '<span class="g-s">the plan runs six days a week \u2014 taking the seventh is following it. Your streak is safe.</span></span></div>' +
          '<a class="grow" href="' + nextStudyHref() + '"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">' + esc(nextStudyLabel()) + "</span>" +
          '<span class="g-s">the next study day</span></span></a>' +
          '<a class="grow" href="#/recall"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">Recall, if you want to</span></span></a>' +
          "</div>"
        : real.length
          // No Deep Track to mark on a rest day, and none offered: letting a
          // rest day be logged as a study day would inflate the streak.
          ? todayCardHTML(real, studiedToday ? sealed : sealBtn)
          : '<h2 class="ghead">Today<span class="gh-meta">nothing scheduled</span></h2>' +
            '<div class="glist">' +
            '<div class="grow"><span class="g-lead">\u2014</span>' +
            '<span class="g-main"><span class="g-t">' +
            (todaySched.length ? "Problem sets and review only" : "Calibration and setup") + "</span>" +
            '<span class="g-s">' + (todaySched.length ? "no lectures on this day" : "see the Handbook") + "</span></span></div>" +
            '<a class="grow" href="#/calendar"><span class="g-lead"></span>' +
            '<span class="g-main"><span class="g-t">Calendar</span></span></a>' +
            '<a class="grow" href="#/guide"><span class="g-lead"></span>' +
            '<span class="g-main"><span class="g-t">Handbook</span></span></a>' +
            (studiedToday ? sealed : sealBtn) +
            "</div>") +

      // ---- T-079 / T-083: what is owed, one row ----
      owedFoldHTML(owedList()) +

      // T-067 step 3: the problems of today's lectures, and practice due again.
      practiceDashHTML() +

      // ---- T-080 PR 2: what still needs you (sync, Monk Mode) ----
      needsYouHTML() +
      "</div>";
  };

  // ---------- Courses: a shelf (T-026a) ----------
  // The page you come to to pick a lecture back up. It was a catalog of rows,
  // the same shape as the Atlas, so the two read as one page twice. Now it is
  // covers: the courses you were watching first, at the lecture you left,
  // then the rest of what is running.
  //
  // The filter is in memory only. It is never saved — a render is a read —
  // and a click swaps the shelf in place (wire(), [data-shelf]) rather than
  // re-rendering the page. It is set from the hash (#/courses?later, the
  // Atlas's "+N" chip) only on arriving here; a background repaint keeps it.
  let courseFilter = "now";
  const SHELVES = ["now", "later", "finished", "all"];
  // Where to pick a course back up, or null if nothing in it was started. A
  // resume point (T-016's pos, on a lecture not yet watched) wins: it is
  // literally where you left off. Otherwise the first lecture not yet
  // watched, as the course page's own Continue does. `recent` orders the
  // shelf: the newest local DATE of a posAt, doneAt or verifiedAt in the
  // course. posAt is a UTC timestamp and doneAt a local date (todayISO), so
  // the stamp is turned into the local date first — compared raw, an evening
  // pause in Bahrain sorted a day behind that morning's watched lecture. On a
  // same-day tie the course with a live resume point leads, then the later
  // posAt.
  const localDate = t => {
    const d = new Date(t);
    return isNaN(d) ? "" : d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  function continuePoint(c) {
    if (c.tracker || !c.units) return null;
    let started = false, recent = "", resume = null, next = null;
    c.units.forEach((u, ui) => u.lessons.forEach((l, li) => {
      const st = S.lessons[lessonKey(c.id, ui, li)] || {};
      const live = st.pos != null && !st.done && !st.verified;
      if (!next && !st.done) next = { ui, li };
      if (!live && !st.done && !st.verified) return;
      started = true;
      [live && st.posAt && localDate(st.posAt), st.done && st.doneAt, st.verified && st.verifiedAt].forEach(t => { if (t && t > recent) recent = t; });
      if (live && (!resume || (st.posAt || "") > resume.at)) resume = { ui, li, at: st.posAt || "", pos: st.pos };
    }));
    if (!started) return null;
    const at = resume || next;
    return { c, recent, resumeAt: resume ? resume.at : "", ui: at ? at.ui : null, li: at ? at.li : null, pos: resume ? resume.pos : null };
  }
  // One cover: the faculty colour over --surface, the code large, a 4px bar
  // for mastery. A course that has not opened is the same cover mixed into
  // the page, its text in the muted inks (never under opacity).
  // T-080 PR 3 (owner: "Courses tiles are big flat colour blocks showing only
  // the code again"): a course is a card — its code small in its faculty
  // colour, its title large, and a real progress bar, lectures watched of the
  // total (problems solved of 150 for the tracker). A course not open yet has
  // no bar; its meta says when it opens.
  const COURSE_TRACKS = [["Math & physics", ["Mathematics", "Physics"]],
    ["AI & build", ["Artificial Intelligence", "Computer Science", "Systems", "Research"]],
    ["Storytelling", ["Speech"]]];
  const trackOf = c => (COURSE_TRACKS.find(t => t[1].indexOf(c.faculty) >= 0) || ["Other"])[0];
  function courseProgress(c) {
    if (c.tracker) return { n: Math.min(dsaCount(), 150), of: 150, word: "solved" };
    let n = 0, of = 0;
    (c.units || []).forEach((u, ui) => u.lessons.forEach((_, li) => {
      of++;
      const st = S.lessons[lessonKey(c.id, ui, li)] || {};
      if (st.done || st.verified) n++;
    }));
    return { n, of, word: "watched" };
  }
  function bookHTML(c, o) {
    const p = courseProgress(c), pct = p.of ? Math.round(p.n / p.of * 1000) / 10 : 0;
    return '<a class="book ' + facClass(c) + (o.later ? " later" : "") + '" href="' + o.href + '">' +
      '<span class="cv-code">' + esc(c.code) + "</span>" +
      '<span class="bk-t">' + esc(c.title) + "</span>" +
      (o.later ? "" : '<span class="bk-bar" role="img" aria-label="' + p.n + " of " + p.of + " " + p.word + '"><i style="width:' + pct + '%;"></i></span>') +
      '<span class="bk-m">' + o.meta + "</span></a>";
  }

  function shelfHTML(f) {
    const { starts, running, later } = courseSets();
    const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
    const runMeta = c => {
      const p = courseProgress(c);
      return p.n + " of " + p.of + " " + p.word;
    };
    const runBook = c => bookHTML(c, { href: "#/course/" + c.id, meta: runMeta(c) });
    const laterBook = c => {
      const wk = opensWeek(starts, c);
      return bookHTML(c, { href: "#/course/" + c.id, meta: wk ? "Opens week " + wk : "Opens later", later: true });
    };
    const shelf = (head, meta, books) => '<h2 class="ghead">' + head +
      (meta ? '<span class="gh-meta">' + meta + "</span>" : "") + "</h2>" +
      '<div class="shelf">' + books.join("") + "</div>";
    const empty = t => '<p class="shelf-empty">' + t + "</p>";
    // T-080 PR 3: one shelf per track, each in the order it was given.
    const byTrack = (list, book) => COURSE_TRACKS.map(t => t[0]).concat(["Other"]).map(tr => {
      const cs = list.filter(c => trackOf(c) === tr);
      return cs.length ? shelf(esc(tr), plural(cs.length, "course"), cs.map(book)) : "";
    }).join("");

    if (f === "later") return later.length ? byTrack(later, laterBook) : empty("Every course is open.");
    if (f === "finished") {
      const fin = D.COURSES.filter(c => courseMastery(c) >= 85);
      return fin.length ? byTrack(fin, runBook)
        : empty("Nothing finished yet. A course moves here when its mastery reaches 85%.");
    }
    if (f === "all") return byTrack(D.COURSES, c => later.indexOf(c) >= 0 ? laterBook(c) : runBook(c));
    // Now: Continue, at most four, most recent first; then the rest running.
    const cont = continueOrder(running).slice(0, 4);
    const rest = running.filter(c => !cont.some(p => p.c === c));
    // T-083 #1: a cover opens the plan's pick for its course (planPick), the
    // lecture the hero and the course page's Continue name — not the last one
    // touched. The shelf's ORDER is still the most recent first.
    const contBook = p => {
      const pk = planPick(p.c.id);
      if (!pk) return bookHTML(p.c, { href: "#/course/" + p.c.id, meta: "Every lecture watched" });
      const l = pk.l, pos = (S.lessons[lessonKey(p.c.id, pk.ui, pk.li)] || {}).pos;
      const what = (l.v ? "Lecture " : l.paper ? "Paper " : "Reading ") + (pk.li + 1);
      return bookHTML(p.c, { href: pk.a.href,
        meta: what + (pos != null ? " · resume at " + clockLabel(pos) : l.min ? " · " + l.min + " min" : "") });
    };
    return (cont.length ? shelf("Continue", "where you left off", cont.map(contBook)) : "") +
      // T-080 PR 3: the rest of what is running, one shelf per track.
      byTrack(rest, runBook) +
      (cont.length || rest.length ? "" : empty("Nothing is running yet."));
  }
  // The running courses you have started, most recent first (the Continue shelf's order).
  function continueOrder(running) {
    return running.map(continuePoint).filter(Boolean)
      .sort((a, b) => a.recent !== b.recent ? (a.recent < b.recent ? 1 : -1)
        : !!b.resumeAt - !!a.resumeAt || (a.resumeAt < b.resumeAt ? 1 : a.resumeAt > b.resumeAt ? -1 : 0));
  }
  V.courses = function (q, arrived) {
    if (arrived) courseFilter = q === "later" ? "later" : "now";
    const { running, later } = courseSets();
    const fin = D.COURSES.filter(c => courseMastery(c) >= 85).length;
    const label = { now: "Now · " + running.length, later: "Later · " + later.length, finished: "Finished · " + fin, all: "All" };
    // T-080 PR 2: the page's one primary — back into the course you were last
    // in, at its next (or half-watched) lecture. None until a course is started.
    const lead = continueOrder(running).find(p => p.ui != null);
    const go = lead ? '<a class="btn one-go courses-go" href="#/lesson/' + lead.c.id + "/" + lead.ui + "/" + lead.li + '">Continue ' +
      esc(lead.c.title) + CHEV + "</a>" : "";
    return '<div class="view-enter"><div class="page-head"><h1>Courses</h1>' + go +
      '<div class="seg" role="group" aria-label="Which courses">' +
      SHELVES.map(s => '<button type="button" data-shelf="' + s + '" aria-pressed="' + (s === courseFilter) + '">' + label[s] + "</button>").join("") +
      "</div></div>" +
      '<div id="shelf">' + shelfHTML(courseFilter) + "</div></div>";
  };

  // ---------- course listing furniture ----------
  // Facts a person actually decides on: length, effort, who taught it, when it
  // starts, where they stand. Each is a number with a label, never a sentence.
  // Relative time, coarse on purpose: the question is "is this stale", and a
  // minute-accurate answer invites staring at it. Accepts a full ISO timestamp
  // or a bare date (older records stored only the date).
  function agoLabel(iso) {
    if (!iso) return "never";
    const t = Date.parse(iso.length === 10 ? iso + "T12:00:00" : iso);
    if (isNaN(t)) return "never";
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 2) return "just now";
    if (m < 60) return m + "m ago";
    const h = Math.floor(m / 60);
    if (h < 24) return h + "h ago";
    const d = Math.floor(h / 24);
    return d === 1 ? "1d ago" : d + "d ago";
  }
  function factsHTML(cells) {
    return '<div class="onecounts">' + cells.filter(Boolean).map(f =>
      "<div><b>" + f.v + "</b><span>" + esc(f.k) + "</span></div>"
    ).join("") + "</div>";
  }
  function courseHours(c) {
    let m = 0;
    (c.units || []).forEach(u => u.lessons.forEach(l => { m += (l.min || 0); }));
    return m;
  }
  function hoursLabel(m) {
    if (!m) return "—";
    const h = Math.floor(m / 60);
    return h ? h + "h" + (m % 60 ? " " + (m % 60) + "m" : "") : m + "m";
  }
  function taughtHTML(c) {
    if (!c.instructor) return "";
    // Initials from the first named person; a monogram, not a stock avatar.
    const first = c.instructor.name.split("·")[0].trim();
    const ini = first.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
    return '<div class="taught"><span class="av">' + esc(ini) + "</span><span>" +
      '<span class="tn">' + esc(c.instructor.name) + "</span>" +
      '<span class="to">' + esc(c.instructor.org) + "</span></span></div>";
  }
  function courseFacts(c) {
    const starts = courseStartDays();
    const start = starts[c.id];
    const dToday = studyToday();
    const when = c.tracker ? "every day"
      : start == null ? "\u2014"
      : start <= dToday ? "running" : "week " + (Math.floor(start / STUDY_WEEK) + 1);
    const cst = courseLessonStats(c);
    // The tracker branch that used to live here is gone: trackerCourse draws its
    // own counts row now, and nothing else reached it.
    // "watched 0 / proven 0" on a course you have not started is two absences
    // beside three real facts.
    // T-080 PR 3 (owner: "the course stats are square-bordered boxes in an
    // otherwise rounded UI"): one plain line of facts under the header.
    return '<p class="crs-stats">' + [
      cst.total + " lectures",
      hoursLabel(courseHours(c)) + " of video",
      cst.done ? cst.done + " watched" : "",
      cst.verified ? cst.verified + " proven" : "",
      when === "running" ? "" : "begins " + when,
    ].filter(Boolean).map(t => "<span>" + esc(t) + "</span>").join("") + "</p>";
  }

  // ---------- thumbnails ----------
  // Every lecture already carries its YouTube id in `v` (296 of 324 lessons),
  // and YouTube serves each video's frame from a public image host, so a
  // thumbnail is derived, never stored — platform/data/ is not touched. The 28
  // readings and papers have no `v`: null here, and the caller draws a typeset
  // cover instead (the course colour, the code and the title).
  function thumbFor(cid, u, i) {
    const c = D.COURSES.find(x => x.id === cid);
    const l = c && c.units && c.units[u] ? c.units[u].lessons[i] : null;
    return l && l.v ? "https://i.ytimg.com/vi/" + l.v + "/hqdefault.jpg" : null;
  }
  // m:ss under an hour, h:mm:ss from one — the way a video's length is spelled.
  function clockLabel(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  }
  // One .thumb, whatever it shows. With a `src` it is a --surface-2 skeleton
  // until the frame's load event lands (thumbSettled below); without one, or
  // once the frame fails, it is the cover. The cover's text is always in the
  // markup and only shown in that state, so the fallback is a class, not a
  // rebuild. Empty alt and aria-hidden, on the cover and on the chip: the
  // title is already beside it, and a bare "17:00" read out ahead of it is
  // noise in the link's name.
  // The cover's code is the course's, then which one this is ("MATH 110 · 3"):
  // one run on a full-size cover, two lines on a row's 96px one, where the
  // run would otherwise break wherever it ran out ("MATH 110 ·" / "10").
  function thumbBox(c, o) {
    return '<span class="thumb ' + facClass(c) + (o.src ? "" : " cover") + (o.state ? " " + o.state : "") + '">' +
      (o.src ? '<img src="' + o.src + '" alt="" loading="lazy" decoding="async" width="480" height="270">' : "") +
      '<span class="th-cover" aria-hidden="true"><span class="th-code">' + esc(c.code) +
      (o.no != null ? '<span class="th-no"><span class="th-dot"> · </span>' + esc(o.no) + "</span>" : "") + "</span>" +
      '<span class="th-ttl">' + esc(o.title) + "</span></span>" +
      (o.dur ? '<span class="th-dur" aria-hidden="true">' + esc(o.dur) + "</span>" : "") +
      (o.frac > 0 ? '<span class="th-prog"><i style="width:' + Math.round(Math.min(1, o.frac) * 1000) / 10 + '%"></i></span>' : "") +
      "</span>";
  }
  // A lecture's thumbnail: its frame, its length, and how far you have got —
  // the resume point as a fraction of the runtime, full once it is watched.
  function thumbHTML(c, ui, li) {
    const l = c.units[ui].lessons[li];
    const st = S.lessons[lessonKey(c.id, ui, li)] || {};
    const len = (l.min || 0) * 60;
    return thumbBox(c, {
      src: thumbFor(c.id, ui, li),
      no: l.v ? li + 1 : l.paper ? "Paper" : "Reading",
      title: l.t,
      dur: l.min ? clockLabel(len) : l.paper ? "Paper" : "Reading",
      frac: st.done || st.verified ? 1 : st.pos && len ? st.pos / len : 0,
      state: st.verified ? "proven" : st.done ? "watched" : "",
    });
  }
  // The line under a lecture's title: what it is, then where you stand with it.
  function lessonLine(l, i, st) {
    const what = (l.v ? "Lecture " : l.paper ? "Paper " : "Reading ") + (i + 1);
    return what + (st.verified ? ' · <span class="g-good">Proven</span>'
      : st.done ? " · Watched"     // T-083 #15: watched is the row's own --ink-2; only Proven is green
      : st.pos ? " · Resume at " + clockLabel(st.pos) : "");
  }
  // T-083 #15: one lecture row, the course page's shape (V.course and the
  // lecture page's In this unit both draw it): its number, or a tick once watched; its title; the
  // line under it, after `lead` when given; its length; a thin bar for a
  // half-watched lecture.
  function unitRowHTML(c, ui, i, lead) {
    const l = c.units[ui].lessons[i], st = S.lessons[lessonKey(c.id, ui, i)] || {};
    const len = (l.min || 0) * 60, part = !st.done && !st.verified && st.pos && len ? Math.min(1, st.pos / len) : 0;
    return '<a class="grow lrow' + (st.done || st.verified ? " done-row" : "") + '" href="#/lesson/' + c.id + "/" + ui + "/" + i + '">' +
      '<span class="g-lead">' + (st.done || st.verified ? TICK : RN(i + 1)) + "</span>" +
      '<span class="g-main"><span class="g-t">' + esc(l.t) + "</span>" +
      '<span class="g-s">' + (lead ? lead + " · " : "") + lessonLine(l, i, st) + "</span></span>" +
      '<span class="g-v">' + (l.min ? clockLabel(len) : l.paper ? "paper" : "reading") + "</span>" +
      (part ? '<span class="lr-prog" aria-hidden="true"><i style="width:' + Math.round(part * 1000) / 10 + '%"></i></span>' : "") + "</a>";
  }
  // The frame either lands or it does not. Delegated, and in the capture
  // phase because load and error do not bubble — so it is in place before any
  // view inserts an image, and no render has to wire anything. YouTube answers
  // an id it has no frame for with a 120x90 grey placeholder rather than an
  // error, so that counts as a miss too.
  function thumbSettled(ev) {
    const img = ev.target, t = img && img.parentElement;
    if (!(img instanceof HTMLImageElement) || !t || !t.classList.contains("thumb")) return;
    if (ev.type === "error" || img.naturalWidth <= 120) { t.classList.add("cover"); img.remove(); }
    else t.classList.add("loaded");
  }
  document.addEventListener("load", thumbSettled, true);
  document.addEventListener("error", thumbSettled, true);

  V.course = function (cid) {
    const c = D.COURSES.find(x => x.id === cid);
    if (!c) return "<p>Unknown course.</p>";
    if (c.tracker) return trackerCourse(c);
    const cbest = c.quiz ? bestQuiz(c.quiz) : null;
    const unitDone = ui => c.units[ui].lessons.filter((_, i) => (S.lessons[lessonKey(c.id, ui, i)] || {}).done).length;

    // The one thing on a course page is the next lecture in it — the page used
    // to open on a facts strip and close, 36 lectures later, on a "Prove it"
    // card nobody scrolled to. The action comes first here like it does
    // everywhere else, and the examination is what it becomes once the course
    // has been watched through.
    // T-083 #1: the plan's pick for this course (planPick), the same lecture
    // the hero and the Courses shelf open — no longer the first unwatched.
    const nx = planPick(c.id);
    const started = c.units.some((u, ui) => unitDone(ui) > 0);
    // T-080 PR 3: the header carries the one action — "Continue: <the next
    // lecture>" once anything is watched, "Start the course" before — and, once
    // every lecture is watched, the examination (or the labs) instead.
    const go = nx
      ? '<a class="btn lg one-go crs-go" href="' + nx.a.href + '">' +
        '<span class="go-t">' + (started ? "Continue: " + esc(clipTitle(nx.l.t, 48)) : "Start the course") + "</span>" + CHEV + "</a>" +
        '<p class="crs-next">' + (started ? "Lecture " : "Starts with lecture ") + (nx.li + 1) +
        (nx.l.min ? " \u00b7 " + nx.l.min + "m" : "") + "</p>"   /* T-092: the unit is the heading just below */
      : (c.quiz
          ? '<a class="btn lg one-go crs-go" href="#/quiz/' + c.quiz + '">Sit the examination' + CHEV + "</a>"
          : '<a class="btn lg one-go crs-go" href="#/workshop">Open the labs' + CHEV + "</a>") +
        '<p class="crs-next">Every lecture watched. ' +
        (c.quiz ? "15 questions on " + esc(c.code) + ", drawn fresh; \u226585% is Mastered." + (cbest != null ? " Best so far " + cbest + "%." : "")
          : "This course is proven by building \u2014 reimplement the papers, ship the systems.") + "</p>";
    const cst = courseLessonStats(c);
    const watchedN = c.units.reduce((n, u, ui) => n + u.lessons.filter((_, i) => { const st = S.lessons[lessonKey(c.id, ui, i)] || {}; return st.done || st.verified; }).length, 0);
    const pct = cst.total ? watchedN / cst.total * 100 : 0;

    // Open the unit you are actually in — the first with anything left — and
    // leave the rest shut. Nobody scrolls a fully-expanded 36-lecture syllabus.
    let openUi = c.units.findIndex((u, ui) => unitDone(ui) < u.lessons.length);
    if (openUi < 0) openUi = 0;

    return '<div class="view-enter crs-page ' + facClass(c) + '"><div class="page-head crs-head">' +
      '<div class="crs-top"><div class="crs-id"><div class="kicker">' + esc(c.code) + " \u00b7 " + esc(c.faculty) + "</div><h1>" + esc(c.title) + "</h1>" +
      taughtHTML(c) + "</div>" +
      '<div class="crs-ring">' + ringHTML(pct, watchedN + "/" + cst.total, "watched", pct >= 100 ? "good" : "", 92) + "</div></div>" +
      '<div class="sub">' + esc(c.desc) + "</div>" +
      courseFacts(c) + go + "</div>" +

      c.units.map((u, ui) => {
        const dn = unitDone(ui), tot = u.lessons.length;
        return '<details class="unit"' + (ui === openUi ? " open" : "") + '>' +
          '<summary><span class="u-name">' + esc(u.name) + "</span>" +
          '<span class="pill' + (dn === tot ? " good" : "") + '">' + dn + "/" + tot + "</span>" +
          '<span class="u-prog" style="width:' + (tot ? (dn / tot) * 100 : 0) + '%;"></span></summary>' +
          // .lesson-row was a fifth row shape doing the grouped list's job with
          // its own number column, its own title and its own tick. Same row,
          // one spelling. The lecture's frame leads it now (T-016): the
          // duration is the chip on the frame, the watched share is its
          // bottom edge, and the number and the state are the line under the
          // title.
          // T-080 PR 3 (owner: the thumbnails repeated "MATH 110 1" in tiny
          // text): a row is the lecture's number (a tick once watched), its
          // title, where you stand with it, and its length. A half-watched
          // lecture keeps a thin bar for how far you got.
          '<div class="u-body"><div class="glist crs-list">' +
          u.lessons.map((l, i) => unitRowHTML(c, ui, i)).join("") + "</div></div></details>";
      }).join("") +

      // Where the course lives outside Brickford, and the way in to its
      // examination once there is one. Rows, not a strip of ghost buttons.
      '<h2 class="ghead">This course elsewhere</h2>' +
      '<div class="glist">' +
      (c.quiz
        ? '<a class="grow" href="#/quiz/' + c.quiz + '"><span class="g-lead">\u25c6</span>' +
          '<span class="g-main"><span class="g-t">Sit the examination</span>' +
          '<span class="g-s">15 questions, drawn fresh, graded instantly</span></span>' +
          (cbest != null ? '<span class="g-v">best ' + cbest + "%</span>" : "") + "</a>"
        : "") +
      c.external.map(e => '<a class="grow" href="' + e.url + '" target="_blank" rel="noopener">' +
        '<span class="g-lead">\u2197</span>' +
        '<span class="g-main"><span class="g-t">' + esc(e.label) + "</span></span></a>").join("") +
      "</div></div>";
  };

  function trackerCourse(c) {
    const cats = Object.keys(c.problems);
    const doneIn = cat => c.problems[cat].filter(p => S.problems[cat + "|" + p]).length;
    // Work top-down through the roadmap: the current category is the first with
    // anything left in it, which is also where nextProblems() is drawing from.
    const thisCat = cats.find(cat => doneIn(cat) < c.problems[cat].length) || null;

    // One category's problems as a list of checkboxes.
    const catBody = cat => c.problems[cat].map(p => {
      const k = cat + "|" + p;
      return '<label class="check-row"><input type="checkbox" data-prob="' + esc(k) + '" ' +
        (S.problems[k] ? "checked" : "") + '><span class="checkbox">' + CHECK_SVG +
        '</span><span class="check-label">' + esc(p) + "</span></label>";
    }).join("");

    // A folded category is one summary row, not a card.
    const catFold = cat => {
      const dn = doneIn(cat), tot = c.problems[cat].length;
      return '<details class="unit"><summary><span class="u-name">' + esc(cat) + "</span>" +
        '<span class="pill' + (dn === tot ? " good" : "") + '">' + dn + "/" + tot + "</span>" +
        '<span class="u-prog" style="width:' + (tot ? (dn / tot) * 100 : 0) + '%;"></span></summary>' +
        '<div class="u-body">' + catBody(cat) + "</div></details>";
    };

    const idx = thisCat ? cats.indexOf(thisCat) : cats.length;
    const behind = cats.slice(0, idx);       // finished, or part-finished and passed
    const ahead = cats.slice(idx + 1);       // not started

    // Fifteen categories, 150 checkboxes, 8786px — for a day on which two
    // problems get solved. The roadmap is strictly ordered and the page even
    // says so ("top to bottom, category by category; do not shop around in
    // it"), so showing all fifteen at once contradicts its own instruction.
    // The category you are IN is the page; the rest is one tap away.
    return '<div class="view-enter ' + facClass(c) + '"><div class="page-head"><div class="kicker">' + esc(c.code) + " · " + esc(c.faculty) + "</div><h1>" + esc(c.title) + "</h1>" +
      '<div class="sub">' + esc(c.desc) + "</div></div>" +

      (thisCat
        ? '<div class="card one">' +
          '<div class="one-kind">' + esc(thisCat) +
          ' <span class="one-more">' + doneIn(thisCat) + " of " + c.problems[thisCat].length + "</span></div>" +
          '<p class="one-hint">Read it, write it yourself, run it. Stuck past 25 minutes: read the editorial, close it, write it again from memory. Tick it only when it ran.</p>' +
          '<div class="one-body">' + catBody(thisCat) + "</div></div>"
        : '<div class="card one one-clear"><div class="one-kind">All 150 solved</div>' +
          '<p class="one-hint">The Month-6 gate number is met.</p></div>') +

      '<div class="onecounts">' +
      "<div><b>" + dsaCount() + " / 150</b><span>Solved</span></div>" +
      "<div><b>" + (150 - dsaCount()) + "</b><span>Left</span></div>" +
      "<div><b>" + (idx + (thisCat ? 1 : 0)) + " / " + cats.length + "</b><span>Category</span></div>" +
      "</div>" +

      // One fold each, not one per category: fourteen summary rows stacked down
      // the page is still fourteen things to scroll past on the way to nothing.
      (behind.length
        ? '<details class="unit" style="margin-top:16px;"><summary><span class="u-name">Behind you</span>' +
          '<span class="pill">' + behind.length + "</span>" +
          '<span class="u-prog" style="width:100%;"></span></summary><div class="u-body">' +
          behind.map(catFold).join("") + "</div></details>"
        : "") +

      (ahead.length
        ? '<details class="unit"><summary><span class="u-name">Ahead</span>' +
          '<span class="pill">' + ahead.length + "</span>" +
          '<span class="u-prog" style="width:0%;"></span></summary><div class="u-body">' +
          '<p class="note" style="margin:0 0 6px;">In roadmap order. Do not shop around in it.</p>' +
          ahead.map(catFold).join("") + "</div></details>"
        : "") +

      // Read once, not daily — so it sits with the things you look up.
      '<details class="unit" style="margin-top:16px;"><summary><span class="u-name">How this track works</span>' +
      '<span class="pill">' + esc(c.code) + '</span><span class="u-prog" style="width:100%;"></span></summary>' +
      '<div class="u-body"><div class="glist">' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">Why it is here</span>' +
      '<span class="g-s">Interviews are still solved on a whiteboard, and reading a paper into working code needs a language you do not have to fight. That is what this buys.</span></span></div>' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">It runs apart from the mathematics</span>' +
      '<span class="g-s">Nothing here builds on linear algebra, and nothing in linear algebra needs this. They are two tracks on the same day.</span></span></div>' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">In order, top to bottom</span>' +
      '<span class="g-s">The list is the NeetCode roadmap order — do not shop around in it.</span></span></div>' +

      "</div>" +
      '<div class="row-actions"><a class="btn ghost" href="#/quiz/' + c.quiz + '">Concept examination</a>' +
      c.external.map(e => '<a class="btn ghost" href="' + e.url + '" target="_blank" rel="noopener">' + esc(e.label) + " ↗</a>").join("") +
      "</div></div></details>" +
      "</div>";
  }

  V.lesson = function (cid, ui, li) {
    const c = D.COURSES.find(x => x.id === cid);
    if (!c || !c.units[ui] || !c.units[ui].lessons[li]) return "<p>Unknown lesson.</p>";
    const u = c.units[ui], l = u.lessons[li];
    const k = lessonKey(cid, ui, li);
    const st = S.lessons[k] || { done: false, notes: "", checks: [] };
    // T-043: a lecture whose predecessor is not cleared is locked. Its page is
    // one card and nothing else — no video, nothing in the frame — pointing
    // at the quiz that opens it. Derived on every render; nothing is stored,
    // and not even lastLesson is written (Resume must not lead to a lock).
    const lock = lockedBy(cid, ui, li);
    if (lock) {
      // The title names the lecture just before this one; the button goes to
      // the first lecture in the chain of locks (lockRoot, as the dashboard
      // does), and the line says how many quizzes stand in the way.
      const lc = D.COURSES.find(x => x.id === lock.cid) || c;
      const root = lockRoot(cid, ui, li);
      const lflat = flatLessons(cid);
      const ahead = lflat.findIndex(f => f.ui === +ui && f.li === +li) - lflat.indexOf(root);
      const rootNo = lflat.indexOf(root) + 1;
      const rootSeen = !!(S.lessons[lessonKey(root.cid, root.ui, root.li)] || {}).done;
      // T-083 #13: the kicker is a breadcrumb in sentence case — the course (a link back to it), then the unit.
    return '<div class="view-enter ' + facClass(c) + '"><div class="page-head"><nav class="kicker crumb" aria-label="Breadcrumb"><a href="#/course/' + cid + '">' + esc(c.code) + " · " + esc(c.title) + "</a>" +
      '<span class="crumb-sep" aria-hidden="true"> \u203a </span>' + esc(u.name) + "</nav>" +
        '<h1 class="lec-title">' + RN(+li + 1) + ". " + esc(l.t) + "</h1></div>" +
        '<div class="card lq-lock" data-lock="' + esc(lessonKey(lock.cid, lock.ui, lock.li)) + '" data-root="' + esc(lessonKey(root.cid, root.ui, root.li)) + '" data-ahead="' + ahead + '">' +
        '<span class="lq-lock-ic">' + lockSVG() + "</span>" +
        '<div class="lq-lock-body"><div class="lq-lock-t">Pass the quiz for \u201c' + esc(lock.l.t) + '\u201d first</div>' +
        '<div class="lq-lock-m">' + esc(lc.code) + " · " +
        (ahead > 1
          ? ahead + " quizzes stand before this lecture, from lecture " + rootNo + ", \u201c" + esc(clipTitle(root.l.t, 48)) + "\u201d"
          : "lecture " + rootNo + " · this lecture opens when that quiz is passed") + "</div>" +
        '<a class="btn" href="#/lesson/' + root.cid + "/" + root.ui + "/" + root.li + '">' +
        (ahead > 1 || !rootSeen ? (rootSeen ? "Go to lecture " + rootNo + "\u2019s quiz" : "Open lecture " + rootNo) : "Go to the quiz") + CHEV + "</a></div></div></div>";
    }
    const quiz = lessonQuiz(k);
    const passed = quizPassed(k);
    const cleared = lessonCleared(k);
    const gates = lessonGates(st, l, k);
    const gatesOk = gates.filter(g => g.ok).length;
    const canVerify = gatesOk === 4;
    const need = practiceNeed(l, k);
    // T-067 step 3: with practice items, the items count; the manual counter is for lectures without.
    const prN = practiceItems(k).length;
    const solvedN = prN ? practiceSolvedN(k) : (st.solved || 0);
    const rv = S.review[k];
    // The concepts this lecture teaches already carry a sentence on where the
    // idea shows up in AI. Reuse it rather than writing new prose.
    const lessonWhy = (D.CONCEPTS || []).filter(x => (x.lectures || []).indexOf(k) >= 0).slice(0, 3);
    // Quiet, and that is the whole first half of the reload bug. lastLesson is
    // UI convenience for the Resume card — syncPayload() does not even carry
    // it — but writing it LOUDLY armed a GitHub push four seconds after every
    // lesson you opened, and when that push failed the failure handler
    // re-rendered, which ran this line again, which armed another push. A
    // render is a read; anything it has to persist is persisted quietly —
    // and only when it changed, so rendering the same lecture again (a
    // foreground repaint, a press on the page) writes nothing at all (T-016).
    const was = S.settings.lastLesson || {};
    const label = c.code + " · " + l.t;
    if (was.cid !== cid || was.ui !== +ui || was.li !== +li || was.label !== label) {
      syncQuiet++;
      S.settings.lastLesson = { cid, ui: +ui, li: +li, label };
      save();
      syncQuiet--;
    }
    // Resume (T-016). enablejsapi lets the page hear the player through
    // postMessage (see playerEvent); origin is where its messages are
    // addressed, so it is only sent where the page has a real one (a file://
    // page's origin is the string "null"); start is the resume point — the
    // time this tab is holding for this lecture if it has one, which is newer
    // than the stored one, else the stored one. Reading both is all a render
    // does with them.
    const resumeAt = player && player.k === k && player.t != null ? player.t : st.pos;
    // srcBase is the embed without a start point: T-043's Rewatch builds the
    // frame from it in place, with whichever start it is asked for.
    const srcBase = l.v
      ? "https://www.youtube.com/embed/" + l.v + "?" + [
          u.playlist ? "list=" + u.playlist : "",
          "enablejsapi=1",
          /^https?:/.test(location.origin) ? "origin=" + encodeURIComponent(location.origin) : "",
        ].filter(Boolean).join("&")
      : null;
    const src = l.v
      ? srcBase + (resumeAt >= 1 ? "&start=" + Math.floor(resumeAt) : "")
      : u.playlist ? "https://www.youtube.com/embed/videoseries?list=" + u.playlist : null;
    const prev = li > 0 ? "#/lesson/" + cid + "/" + ui + "/" + (li - 1) : null;
    const next = li < u.lessons.length - 1 ? "#/lesson/" + cid + "/" + ui + "/" + (+li + 1) : null;
    const objectives = l.obj || (l.v
      ? ["Watch actively — pause and predict before he types", "Close the video; rebuild the code/derivation from memory", "Compare against the original; note every divergence"]
      : ["Read actively — recreate each derivation or claim before scrolling past it", "Close the source; write the core argument from memory", "Compare against the original; note every divergence"]);
    const runtime = l.min ? l.min + "m video" : l.paper ? "paper" : "reading";

    // ---- The four gates, and everything that operates them ----
    //
    // This used to render under every video, always: two textareas, three
    // checkboxes, a ± counter, two external links, Save and Verify — eleven
    // buttons and 2373px of page, in front of a lecture you had not started.
    //
    // It is the work you do AFTER the video, so it arrives when the video is
    // marked watched. Nothing here changed except when it renders: lessonGates()
    // and lessonCanVerify() are untouched, and st.recall / st.checks / st.solved
    // / st.notes keep whatever was typed even while the card is not on screen,
    // because unmarking watched never clears them.
    const proveHTML = () =>
      '<h2 class="ghead">Prove it<span class="gh-meta">' + gatesOk + ' of 4 gates</span></h2>' +
      '<div class="card one' + (canVerify ? " one-clear" : "") + '">' +
      '<div class="bar sweep"><i style="--w:' + (gatesOk / 4) + '; transform:scaleX(' + (gatesOk / 4) + ');"></i></div>' +
      '<div class="gates" style="margin-top:12px;">' +
      gates.map(g => '<div class="gate-row' + (g.ok ? " ok" : "") + '"><span class="gmark">' + (g.ok ? TICK : "") + "</span>" +
        '<span class="gtext">' + esc(g.label) + (g.ok ? "" : ' <span style="color:var(--ink-3);">— ' + esc(g.hint) + "</span>") + "</span></div>").join("") +
      "</div>" +

      // 1 · blank-page recall
      '<div style="margin-top:16px;"><label class="field" for="lessonRecall">1 · Recall it cold — no video, no notes</label>' +
      '<div style="display:flex; gap:8px; align-items:center; margin-bottom:6px;">' +
      '<button class="btn ghost" data-act="recallTimer">Start 3-minute recall</button>' +
      '<span class="mono" id="recallClock" style="font-size:var(--fs-small); color:var(--ink-3);"></span></div>' +
      '<textarea id="lessonRecall" placeholder="What did this lecture establish? Definitions, the key result, why it works.">' + esc(st.recall || "") + "</textarea></div>" +

      // 2 · rebuild
      '<div style="margin-top:16px;"><div class="field">2 · Rebuild from memory</div>' +
      objectives.map((o, i) =>
        '<label class="check-row"><input type="checkbox" data-check="' + i + '" ' + ((st.checks || [])[i] ? "checked" : "") + '><span class="checkbox">' + CHECK_SVG + '</span><span class="check-label">' + esc(o) + "</span></label>"
      ).join("") + "</div>" +

      // 3 · solve, from a real source with solutions
      '<div style="margin-top:16px;"><div class="field">3 · Solve ' + need + ' problems unaided</div>' +
      (prN ? '<div class="muted" data-pr-gate>' + solvedN + " of " + need + " solved in Practice</div></div>" :
      '<div style="font-size:var(--fs-small); color:var(--ink-2);">' + esc(c.practice ? c.practice.label : "Problems from the course source") + "</div>" +
      '<div style="margin-top:8px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">' +
      (c.practice ? '<a class="btn ghost" href="' + c.practice.url + '" target="_blank" rel="noopener">Open problems ↗</a>' : "") +
      (c.quiz ? '<a class="btn ghost" href="#/quiz/' + c.quiz + '">Auto-graded bank</a>' : "") +
      '<span style="display:inline-flex; align-items:center; gap:6px;">' +
      '<button class="btn ghost" data-solve="-1" aria-label="one fewer">−</button>' +
      '<span class="mono" id="solvedN" style="min-width:2.5em; text-align:center;">' + (st.solved || 0) + "</span>" +
      '<button class="btn ghost" data-solve="1" aria-label="one more">+</button>' +
      "</span></div></div>") +

      // 4 · explain
      '<div style="margin-top:16px;"><label class="field" for="lessonNotes">4 · Explain it plainly — this becomes your post</label>' +
      '<textarea id="lessonNotes" placeholder="Explain it as if to a smart friend who has not seen it. No jargon you cannot unpack.">' + esc(st.notes) + "</textarea></div>" +

      '<div style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
      '<button class="btn ghost" data-act="saveLesson">Save</button>' +
      (st.verified
        ? '<span class="pill good">' + TICK + ' Verified ' + esc(st.verifiedAt || "") + "</span>" +
          '<button class="btn ghost" data-act="unverify">Unverify</button>'
        : '<button class="btn" data-act="verify"' + (canVerify ? "" : ' disabled title="Finish the four gates first"') + ">Verify mastery</button>") +
      "</div></div>" +

      // ---- where this lecture stands, as numbers instead of a paragraph ----
      factsHTML([
        { k: "runtime", v: l.min ? l.min + "m" : l.paper ? "paper" : "reading" },
        { k: "gates", v: gatesOk + "/4", lead: gatesOk > 0 },
        { k: "proven", v: st.verified ? "yes" : "—" },
        rv ? { k: "next recall", v: rv.due <= todayISO() ? "due" : rv.due.slice(5) } : null,
      ]) +

      // ---- what this lecture buys, in the concepts' own words ----
      (lessonWhy.length
        ? '<h2 class="ghead">Why this matters<span class="gh-meta">' + lessonWhy.length + " concept" + (lessonWhy.length === 1 ? "" : "s") + "</span></h2>" +
          '<div class="glist">' +
          lessonWhy.map(x => '<a class="grow ' + facClass(c) + '" href="#/concept/' + x.id + '">' +
            '<span class="g-lead"></span>' +
            '<span class="g-main"><span class="g-t">' + esc(x.title) + "</span>" +
            '<span class="g-s">' + esc(x.applies) + "</span></span></a>").join("") +
          "</div>"
        : "");

    // ---- T-043: the lecture after "watched" ----
    // Watching collapses the video into one slim bar (Rewatch opens it again,
    // in place); the lecture's own quiz mounts directly under it until it is
    // passed; a pass shows the pass card and Go deeper. Before "watched" the
    // page is as it was: the video, Mark watched, the summary folded.
    const watchedBar = !!(st.done && srcBase);
    const flat = flatLessons(cid);
    const fi = flat.findIndex(f => f.ui === +ui && f.li === +li);
    const after = flat[fi + 1] || null;
    const nextHref = after ? "#/lesson/" + after.cid + "/" + after.ui + "/" + after.li : "#/";
    const today = realSched(todayISO()).some(it => it.cid === cid && it.ui === +ui && it.li === +li);
    const qr = st.quiz || {};
    const passHTML = () =>
      '<div class="card lq-pass"><span class="lq-big" aria-hidden="true">' + TICK + "</span>" +
      '<div class="lq-pass-body"><div class="lq-pass-t">Lecture passed</div>' +
      '<div class="lq-pass-m">' + (qr.total || quiz.length) + " of " + (qr.total || quiz.length) + " · " +
      (qr.firstTry || 0) + " right on the first try · " + (today ? "counted for today" : "counted") + "</div></div>" +
      '<a class="btn" href="' + nextHref + '">' + (after ? "Next lecture →" : "Back to today") + "</a></div>";
    // The first concept this lecture teaches: its own page holds the sketch pad.
    const sm = (D.SUMMARIES || {})[sumKey(k)] || {};
    const sketchId = (lessonWhy[0] || {}).id || (sm.concepts || []).find(id => conceptById(id));
    const sketchC = sketchId ? conceptById(sketchId) : null;
    const tile = (tag, href, ic, t, m, goLbl, extra) =>
      "<" + tag + ' class="lq-tile"' + (href ? ' href="' + href + '"' : "") + (extra || "") + ">" +
      '<span class="lq-ic" aria-hidden="true">' + ic + "</span>" +
      '<span class="lq-tt">' + t + "</span>" +
      '<span class="lq-tm">' + m + "</span>" +
      '<span class="lq-go">' + goLbl + "</span></" + tag + ">";
    const deeperHTML = () =>
      '<h2 class="ghead lq-deep-head">Go deeper<span class="gh-meta">optional</span></h2>' +
      '<div class="lq-deep">' +
      (sketchC ? tile("a", "#/concept/" + sketchC.id, "✎", "Sketch it",
        "Sketch \u201c" + esc(sketchC.title) + "\u201d from memory, then compare with the summary.", "Open the pad") : "") +
      tile("button", null, "◷", "Recall it cold",
        "Three minutes, no notes: write what this lecture established and why.", "Start 3:00",
        ' type="button" data-act="recallTimer" data-open-prove="1"') +
      tile(c.practice ? "a" : "div", c.practice ? c.practice.url : null, "Σ", "Practice problems",
        esc(c.practice ? c.practice.label : "Problems from the course source") + " · " + solvedN + " of " + need + " solved unaided.",
        c.practice ? "Open ↗" : "Count them under Prove mastery",
        c.practice ? ' target="_blank" rel="noopener"' : "") +
      "</div>" +
      '<details class="unit lq-prove" id="proveBox"><summary><span class="u-name">Prove mastery · 4 gates</span>' +
      '<span class="pill">' + gatesOk + " of 4</span></summary>" + '<div class="u-body">' + proveHTML() + "</div></details>";

    // T-083 #13: the kicker is a breadcrumb in sentence case — the course (a link back to it), then the unit.
    return '<div class="view-enter ' + facClass(c) + '"><div class="page-head"><nav class="kicker crumb" aria-label="Breadcrumb"><a href="#/course/' + cid + '">' + esc(c.code) + " · " + esc(c.title) + "</a>" +
      '<span class="crumb-sep" aria-hidden="true"> \u203a </span>' + esc(u.name) + "</nav>" +
      '<h1 class="lec-title">' + RN(+li + 1) + ". " + esc(l.t) + "</h1></div>" +
      // T-080 PR 3: a reading layout of its own. On a desktop (from 1040px)
      // two columns — the video and the notes on the left, the quiz and the
      // practice in a side column that stays in view (sticky) — and on a phone
      // the same blocks stacked in the order they always had: video, quiz,
      // practice, notes. The <iframe> is still drawn once per foreground render
      // and never moved: the columns are a grid around it, not a re-parenting.
      '<div class="lsn-cols"><div class="lsn-lead">' +
      (watchedBar
        ? '<div class="lq-watched" id="lqWatched" data-src="' + esc(srcBase) + '" data-k="' + k + '" data-v="' + esc(l.v) + '" data-title="' + esc(l.t) + '">' +
          thumbHTML(c, ui, li) +
          '<div class="lq-wm"><div class="lq-wt"><span class="lq-tick" aria-hidden="true">' + TICK + "</span> Watched" + (l.min ? " · " + l.min + " min" : "") + "</div>" +
          '<div class="lq-ws">' + esc(c.title) + "</div></div>" +
          '<button class="btn ghost lq-rewatch" type="button" data-act="rewatch">Rewatch</button></div>'
        : src
        ? (function () {
            const frame = '<iframe src="' + src + '"' + (l.v ? ' data-k="' + k + '" data-v="' + l.v + '"' : "") + ' title="' + esc(l.t) + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
            // T-058: offline, a frame could only hold an error page. A plain
            // panel takes its place, carrying the frame it stands in for, which
            // videoBack() puts there when the connection returns.
            return noNet()
              ? '<div class="card video-off" data-frame="' + esc(frame) + '">' + VIDEO_OFF + "</div>"
              : '<div class="video-frame">' + frame + "</div>";
          })()
        : l.paper
          ? '<div class="card">This lesson is a paper — the reading is the lecture.</div>'
          : l.read
            ? '<div class="card">This lesson is a reading — open it below and work through it actively.</div>'
            : '<div class="card">This lesson lives outside YouTube — use the course links.</div>') +
      (l.paper || l.read
        ? '<div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">' +
          (l.paper ? '<a class="btn' + (st.done ? " ghost" : "") + '" href="' + l.paper + '" target="_blank" rel="noopener">Read the paper ↗</a>' : "") +
          (l.read ? '<a class="btn ' + (l.paper || st.done ? "ghost" : "") + '" href="' + l.read + '" target="_blank" rel="noopener">' + (l.paper ? "Companion reading" : "Open the reading") + ' ↗</a>' : "") +
          "</div>"
        : "") +

      // ---- one button, beside the runtime ----
      // Unwatched, this is the whole page below the video. Watched, it moves
      // to the foot of the page as a quiet Unmark (T-043).
      (st.done ? ""
        : '<div class="lsn-act">' +
          '<button class="btn lg" data-act="toggleDone">Mark watched</button>' +
          '<span class="lsn-run">' + esc(runtime) + "</span></div>") +

      // T-083 #6 (the owner's "design fixes"): the notes come straight after the
      // video — on a phone the order is video, notes, quiz, practice — and are
      // open once the lecture is watched. The side column holds the quiz and the
      // practice only: no rail card on a lecture page (it named a different
      // lecture beside this one). The <iframe> is still drawn once per
      // foreground render in .lsn-lead and never moved.
      '</div><div class="lsn-notes">' +
      summaryHTML(k, { noCheck: !!quiz, open: !!st.done }) +
      // The drill is same-day work and deliberately NOT behind "watched": it is
      // what turns watching into something, so it tells you what to listen for.
      drillHTML(k) +
      '</div><aside class="lsn-side" aria-label="Quiz and practice">' +
      // The quiz, the pass, and what comes after it.
      (st.done && quiz && !passed
        ? '<div class="lq-mount" id="lqMount" data-k="' + k + '"></div>'
        : "") +
      (st.done && quiz && passed ? passHTML() : "") +
      // T-067 step 3: the lecture's own problems, under the quiz, once it is watched.
      (st.done ? practiceHTML(k) : "") +

      '</aside><div class="lsn-body">' +
      // Go deeper, once the lecture is cleared: under the notes, out of the side column (T-083 #6).
      (st.done && cleared ? deeperHTML() : "") +

      (st.done
        ? '<div class="lsn-act lsn-unmark"><button class="btn ghost" data-act="toggleDone">Unmark watched</button>' +
          '<span class="lsn-run">' + esc(runtime) + "</span></div>"
        : "") +

      // T-067: where this lecture sits on the map. What it needs (ticked once watched)
      // and what it leads to, as rows, the register's own shape.
      mapRowsHTML(k) +

      // Previous and next were two buttons, one of them filled — a second
      // primary action under the page's one. They are the unit's neighbours
      // now, as rows with their frames (T-016): next first, because that is
      // where the evening goes. At the end of a unit the forward row is the
      // course, with its cover.
      '<h2 class="ghead">In this unit<span class="gh-meta">' + (+li + 1) + " of " + u.lessons.length + "</span></h2>" +
      // T-083 #15: the course page's own row (number or tick, title, where you
      // stand, length), not a frame: the frames were the owner's "fake
      // thumbnails". The forward row says what it is: after this, in the unit
      // (the plan's next may be another course, which the rail names).
      '<div class="glist lsn-nav crs-list">' +
      (next
        ? unitRowHTML(c, ui, +li + 1, "After this in the unit")
        : '<a class="grow lrow" href="#/course/' + cid + '"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">' + esc(c.title) + "</span>" +
          '<span class="g-s">End of this unit · back to the course</span></span></a>') +
      (prev ? unitRowHTML(c, ui, li - 1, "Previous") : "") +
      "</div></div></div></div>";
  };

  function mapRowsHTML(k) {
    const row = (kk, tick) => {
      const p = kk.split("."), c = D.COURSES.find(x => x.id === p[0]), l = lessonAt(kk);
      if (!c || !l) return "";
      const dn = tick && !!(S.lessons[kk] || {}).done;
      return '<a class="grow ' + facClass(c) + (dn ? " done-row" : "") + '" href="#/lesson/' + p.join("/") + '">' +
        (tick ? '<span class="g-lead">' + (dn ? TICK : "") + "</span>" : "") +
        '<span class="g-main"><span class="g-t">' + esc(l.t) + '</span><span class="g-s">' + esc(c.code) + "</span></span></a>";
    };
    const needs = ((D.PREREQ || {})[k] || {}).needs || [], leads = leadsTo(k);
    const seen = needs.filter(n => (S.lessons[n] || {}).done).length;
    return (needs.length
        ? '<h2 class="ghead">Needs<span class="gh-meta">' + seen + " of " + needs.length + " watched</span></h2>" +
          '<div class="glist lsn-needs">' + needs.map(n => row(n, true)).join("") + "</div>"
        : "") +
      (leads.length
        ? '<h2 class="ghead">Leads to<span class="gh-meta">' + leads.length + " lecture" + (leads.length === 1 ? "" : "s") + "</span></h2>" +
          '<div class="glist lsn-leads">' + leads.map(n => row(n, false)).join("") + "</div>"
        : "");
  }

  // ---------- T-067 step 3: the Practice block ----------
  // Rendering is a read: nothing here writes. Answers are written by the
  // handlers in wirePractice (the reader acted), and an item is repainted in
  // place, so a live quiz above it and the scroll position survive.
  const PR_TYPE = { numeric: "Number", output: "Code · run it in Replit", worked: "On paper", write: "Written" };
  const PR_MARK = { ok: ["Got it", "good"], partly: ["Partly", "gold"], missed: ["Missed", "crimson"] };
  const prMsg = {};                                  // per item, in memory: the last grading message
  const prTried = (it, ps) => !!(ps && typeof ps.answer === "string" && ps.answer.trim() &&
    (it.type !== "write" || ps.answer.trim().length >= WRITE_MIN));
  function practiceHTML(k) {
    const items = practiceItems(k);
    if (!items.length) return "";
    return '<h2 class="ghead pr-head">Practice<span class="gh-meta" data-pr-count>' + practiceSolvedN(k) + " of " + items.length + " solved</span></h2>" +
      '<div class="pr-list" data-pr-k="' + esc(k) + '">' + items.map((it, i) => practiceItemHTML(k, it, i)).join("") + "</div>";
  }
  function practiceItemHTML(k, it, i) {
    const ps = practiceOf(k, it.id) || {};
    const tried = prTried(it, ps);
    const auto = it.type === "numeric" || it.type === "output";
    const head = '<div class="pr-n">' + (i + 1) + " · " + esc(PR_TYPE[it.type] || it.type) + "</div>" + '<div class="pr-q">' + it.q + "</div>";
    let body;
    if (!tried) {
      body = it.type === "write"
        ? '<textarea class="pr-in" aria-label="Your answer" placeholder="Your answer, in your own words"></textarea>' +
          '<div class="pr-row"><button class="btn ghost" type="button" data-pr="check">Submit</button>' +
          '<span class="note pr-len">0 / ' + WRITE_MIN + "</span></div>"
        : '<div class="lq-num"><input type="text" class="pr-in" aria-label="Your answer" autocomplete="off"' +
          (it.type === "numeric" ? ' inputmode="decimal" placeholder="A number"' : it.type === "output" ? ' placeholder="What it prints"' : ' placeholder="Your result"') + ">" +
          '<button class="btn ghost" type="button" data-pr="check">Check</button></div>';
    } else {
      const mine = '<div class="pr-ans">' + esc(ps.answer) + "</div>";
      if (auto) {
        const right = ps.mark === "ok";
        body = '<div class="pr-v"><span class="pill ' + (right ? "good" : "crimson") + '">' + (right ? "Right" : "Not quite") + "</span> " +
          (right ? esc(ps.answer) : esc(ps.answer) + " · the answer is " + esc(it.type === "numeric" ? String(it.num) : it.out)) + "</div>" +
          (it.expl ? '<div class="expl">' + it.expl + "</div>" : "") +
          (it.type === "output" ? '<pre class="pr-code">' + esc(it.code) + "</pre>" : "");
      } else {
        const ticks = ps.ticks || [];
        body = mine +
          (it.type === "worked"
            ? '<div class="expl pr-sol"><div><strong>Answer</strong> ' + it.result + "</div>" +
              '<ol class="pr-steps">' + it.steps.map(t => "<li>" + t + "</li>").join("") + "</ol></div>"
            : '<div class="pr-sol"><div class="field">Key points</div>' +
              it.points.map((t, j) => '<label class="check-row"><input type="checkbox" data-pr-tick="' + j + '"' + (ticks[j] ? " checked" : "") + ">" +
                '<span class="checkbox">' + CHECK_SVG + '</span><span class="check-label">' + t + "</span></label>").join("") +
              '<div class="expl"><strong>Model answer</strong> ' + it.model + "</div></div>");
        const g = ps.grade, key = !!aiKey(), net = !noNet();
        body += '<div class="pr-grade">' +
          (g ? '<ul class="pr-gl">' + (g.points || []).map(p => '<li class="pr-g-' + esc(p.verdict) + '"><span class="pr-gm" aria-hidden="true">' +
                (p.verdict === "met" ? "✓" : p.verdict === "partly" ? "½" : "✗") + "</span> " + esc(p.point) + " <span class=\"pr-gv\">" + esc(p.verdict) + "</span></li>").join("") + "</ul>" +
               '<div class="expl"><strong>Correction</strong> ' + esc(g.correction || "") + "</div>" : "") +
          '<button class="btn ghost" type="button" data-pr="grade"' + (key && net ? "" : " disabled") + ">" + (g ? "Grade again" : "Grade with Claude") + "</button>" +
          '<span class="note pr-msg">' + esc(prMsg[k + "/" + it.id] ||
            (!key ? "No Claude key on this device (Sync): self-check above." : !net ? "Offline: self-check above." : "")) + "</span></div>";
      }
      body += '<div class="pr-row">' +
        (ps.mark && !auto ? '<span class="pill ' + PR_MARK[ps.mark][1] + '">' + PR_MARK[ps.mark][0] + "</span>" : "") +
        (!auto && !ps.mark
          ? ["ok", "partly", "missed"].map(m => '<button class="btn ghost" type="button" data-pr="mark" data-m="' + m + '">' + PR_MARK[m][0] + "</button>").join("")
          : '<button class="btn ghost" type="button" data-pr="again">Again</button>') + "</div>";
    }
    return '<div class="card pr-item" data-pr-id="' + esc(it.id) + '" data-pr-type="' + esc(it.type) + '">' + head + body + "</div>";
  }
  // The printed value: the same text, spacing aside, or the same number by the quiz's grader.
  function outputOk(it, v) {
    const norm = x => String(x).replace(/\s+/g, "");
    if (norm(v) === norm(it.out)) return true;
    const n = Number(String(it.out).trim());
    return isFinite(n) && String(it.out).trim() !== "" && DAR.Quiz.numOk({ num: n }, v);
  }
  function practicePut(k, id, patch) {
    if (!S.practice[k]) S.practice[k] = {};
    S.practice[k][id] = Object.assign({}, S.practice[k][id] || {}, patch, { at: new Date().toISOString() });
  }
  // Repaint one item and the counters that read it. When the solved count moved,
  // the gates under "Prove mastery" read it too, so the page is redrawn where the
  // reader is, unless a quiz or a video is live above (they would restart): then
  // only the item, and the gates catch up on the next render.
  function practicePaint(list, k, id, solvedBefore) {
    const items = practiceItems(k), i = items.findIndex(x => x.id === id);
    if (solvedBefore !== practiceSolvedN(k) && !quizLive() && !videoOnScreen()) {
      const y = window.scrollY;
      const st = S.lessons[k];
      if (st && $("#lessonNotes")) st.notes = $("#lessonNotes").value;
      if (st && $("#lessonRecall")) st.recall = $("#lessonRecall").value;
      render({ after: () => window.scrollTo({ top: y, behavior: "instant" }) });
      return;
    }
    const el = list.querySelector('.pr-item[data-pr-id="' + id + '"]');
    if (!el || i < 0) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = practiceItemHTML(k, items[i], i);
    const fresh = tmp.firstElementChild;
    el.replaceWith(fresh);
    renderMath(fresh);
    const cnt = $("#view [data-pr-count]");
    if (cnt) cnt.textContent = practiceSolvedN(k) + " of " + items.length + " solved";
  }
  function wirePractice(list) {
    const k = list.dataset.prK;
    const itemOf = el => { const box = el.closest(".pr-item"); return box ? practiceItems(k).find(x => x.id === box.dataset.prId) || null : null; };
    const answer = (it, box) => {
      const inp = box.querySelector(".pr-in"), v = inp ? inp.value.trim() : "";
      if (!v) { toast("Answer first."); return false; }
      if (it.type === "write" && v.length < WRITE_MIN) { toast("At least " + WRITE_MIN + " characters: a real attempt first."); return false; }
      const mark = it.type === "numeric" ? (DAR.Quiz.numOk(it, v) ? "ok" : "missed")
        : it.type === "output" ? (outputOk(it, v) ? "ok" : "missed") : null;
      practicePut(k, it.id, { answer: v, mark: mark, ticks: [], grade: null });
      if (mark === "missed") scheduleReview(practiceKey(k, it.id), 0);
      return true;
    };
    list.addEventListener("click", ev => {
      const b = ev.target.closest("[data-pr]");
      if (!b || !list.contains(b) || b.disabled) return;
      const it = itemOf(b), box = b.closest(".pr-item");
      if (!it) return;
      const before = practiceSolvedN(k), act = b.dataset.pr;
      if (act === "check") { if (!answer(it, box)) return; }
      else if (act === "mark") {
        const m = b.dataset.m;
        practicePut(k, it.id, { mark: m });
        if (m === "partly" || m === "missed") scheduleReview(practiceKey(k, it.id), 0);
      } else if (act === "again") practicePut(k, it.id, { answer: "", mark: null, ticks: [], grade: null });
      else if (act === "grade") { practiceGrade(list, k, it); return; }
      else return;
      save();
      practicePaint(list, k, it.id, before);
    });
    list.addEventListener("keydown", ev => {
      if (ev.key !== "Enter" || !ev.target.matches("input.pr-in")) return;
      const box = ev.target.closest(".pr-item"), go = box && box.querySelector('[data-pr="check"]');
      if (go) go.click();
    });
    list.addEventListener("input", ev => {
      if (!ev.target.matches("textarea.pr-in")) return;
      const n = ev.target.closest(".pr-item").querySelector(".pr-len");
      if (n) n.textContent = ev.target.value.trim().length + " / " + WRITE_MIN;
    });
    list.addEventListener("change", ev => {
      const t = ev.target;
      if (!t.matches("input[data-pr-tick]")) return;
      const it = itemOf(t);
      if (!it) return;
      const ticks = ((practiceOf(k, it.id) || {}).ticks || []).slice();
      ticks[+t.dataset.prTick] = t.checked;
      practicePut(k, it.id, { ticks });
      save();
    });
  }

  // ---------- T-067 step 3: Grade with Claude ----------
  // The owner's own Anthropic key, on this device only: localStorage
  // brickford_anthropic_key. It is not in S, so neither save() nor the sync
  // payload can carry it; it is never rendered (the Sync page says only that one
  // is saved) and never logged. One Messages API request per press, straight
  // from the browser, holding the question, the checklist (or the worked
  // solution) and the answer, nothing else. Without a key, offline, or on any
  // error, the item stays on self-check and says so in one line.
  const AI_KEY = "brickford_anthropic_key";
  const aiKey = () => { try { return localStorage.getItem(AI_KEY) || ""; } catch (e) { return ""; } };
  const AI_URL = "https://api.anthropic.com/v1/messages";
  // Claude Opus 5.5, the default model; a refusal falls back server-side ("default" routing).
  const AI_MODEL = "claude-opus-5-5", AI_VERSION = "2026-10-21", AI_BETA = "server-side-fallback-2026-07-01";
  const AI_SCHEMA = {
    type: "object", additionalProperties: false, required: ["points", "correction"],
    properties: {
      points: { type: "array", items: { type: "object", additionalProperties: false, required: ["point", "verdict"],
        properties: { point: { type: "string" }, verdict: { type: "string", enum: ["met", "partly", "missing"] } } } },
      correction: { type: "string" },
    },
  };
  function gradeRequest(it, answer) {
    const points = it.type === "write" ? it.points : it.steps.concat(["Result: " + it.result]);
    return {
      model: AI_MODEL,
      max_tokens: 1024,
      system: "You grade one student answer against the key points of a model solution. For each key point, in order, " +
        "say whether the answer meets it: met, partly or missing. Then give exactly one correction: the most important thing " +
        "to fix, in at most two sentences, addressed to the student. Judge the mathematics and the reasoning, not the wording.",
      messages: [{ role: "user", content: JSON.stringify({ question: it.q, key_points: points, answer: answer }) }],
      output_config: { format: { type: "json_schema", schema: AI_SCHEMA } },
      fallbacks: "default",
    };
  }
  function practiceGrade(list, k, it) {
    const key = aiKey(), ps = practiceOf(k, it.id) || {};
    const say = m => { prMsg[k + "/" + it.id] = m; practicePaint(list, k, it.id, practiceSolvedN(k)); };
    if (!key) return say("No Claude key on this device (Sync): self-check above.");
    if (noNet()) return say("Offline: self-check above.");
    if (!prTried(it, ps)) return;
    const box = list.querySelector('.pr-item[data-pr-id="' + it.id + '"]'), btn = box && box.querySelector('[data-pr="grade"]');
    if (btn) { btn.disabled = true; btn.textContent = "Grading…"; }
    delete prMsg[k + "/" + it.id];
    fetch(AI_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": AI_VERSION,
                 "anthropic-dangerous-direct-browser-access": "true", "anthropic-beta": AI_BETA },
      body: JSON.stringify(gradeRequest(it, ps.answer)),
    }).then(r => r.json().catch(() => ({})).then(d => {
      if (!r.ok) throw new Error((d && d.error && d.error.message) || "HTTP " + r.status);
      if (d && d.stop_reason === "refusal") throw new Error("declined");
      const t = ((d && d.content) || []).find(b => b && b.type === "text");
      const g = JSON.parse(t ? t.text : "");
      if (!g || !Array.isArray(g.points) || typeof g.correction !== "string") throw new Error("an answer in the wrong shape");
      return g;
    })).then(g => {
      practicePut(k, it.id, { grade: { points: g.points.map(p => ({ point: String(p.point || ""), verdict: ["met", "partly", "missing"].indexOf(p.verdict) >= 0 ? p.verdict : "missing" })),
        correction: g.correction, at: new Date().toISOString() } });
      save();
      say("");
    }).catch(e => say("Claude could not grade this (" + String((e && e.message) || "no answer").slice(0, 80) + "): self-check above."));
  }

  // ---------- T-067 step 3: today's practice, and this week's answers ----------
  // The lectures scheduled today that have items, and the lectures with practice
  // items due again in the spaced review. Derived on every read.
  function practiceToday() {
    const rows = [];
    realSched(todayISO()).forEach(it => {
      const k = lessonKey(it.cid, it.ui, it.li);
      if (practiceItems(k).length && !rows.some(r => r.k === k)) rows.push({ k, due: 0 });
    });
    reviewsDue().filter(isPracticeKey).forEach(pk => {
      const ref = practiceRef(pk);
      if (!ref) return;
      let row = rows.find(r => r.k === ref.k);
      if (!row) rows.push(row = { k: ref.k, due: 0 });
      row.due++;
    });
    return rows;
  }
  // The last seven days' answers (today and the six before), by lecture.
  function weekAnswers() {
    const from = addDaysISO(todayISO(), -6), out = [];
    Object.keys(S.practice || {}).sort().forEach(k => practiceItems(k).forEach((it, i) => {
      const ps = practiceOf(k, it.id);
      if (ps && ps.answer && String(ps.at || "").slice(0, 10) >= from) out.push({ k, it, i, ps });
    }));
    return out;
  }
  function weekText() {
    const rows = weekAnswers(), plain = t => String(t || "").replace(/<[^>]*>/g, "");
    const mark = { ok: "got it", partly: "partly", missed: "missed" };
    let last = null, s = "Brickford practice, " + addDaysISO(todayISO(), -6) + " to " + todayISO() + "\n" +
      "Please review: for each answer, say whether it is right, name the mistake if there is one, and give one correction.\n";
    rows.forEach(r => {
      if (r.k !== last) {
        const L = lessonLabel(r.k);
        s += "\n" + (typeof L === "string" ? r.k : L.code + " · " + L.title) + "\n";
        last = r.k;
      }
      s += (r.i + 1) + ". " + plain(r.it.q) + "\n   My answer: " + r.ps.answer +
        (r.ps.mark ? " (" + (r.it.type === "numeric" || r.it.type === "output" ? (r.ps.mark === "ok" ? "checked right" : "checked wrong") : "self-marked " + mark[r.ps.mark]) + ")" : "") + "\n";
    });
    return { text: s, n: rows.length };
  }
  function practiceDashHTML() {
    const rows = practiceToday(), wk = weekAnswers().length;
    if (!rows.length && !wk) return "";
    return '<h2 class="ghead">Today’s practice<span class="gh-meta">' + rows.reduce((a, r) => a + practiceItems(r.k).length, 0) + " items</span></h2>" +
      '<div class="glist pr-today">' +
      rows.map(r => {
        const L = lessonLabel(r.k);
        if (typeof L === "string") return "";
        const n = practiceItems(r.k).length, done = practiceItems(r.k).filter(it => prTried(it, practiceOf(r.k, it.id))).length;
        // A watched lecture is a ticked done row (the dashboard never asks to re-watch one, T-056);
        // what is left to practise is the line under it.
        const seen = !!(S.lessons[r.k] || {}).done;
        return '<a class="grow' + (seen ? " done-row" : "") + '" href="#/lesson/' + L.cid + "/" + L.ui + "/" + L.li + '"><span class="g-lead">' + (seen ? TICK : "") + "</span>" +
          '<span class="g-main"><span class="g-t">' + esc(L.title) + "</span>" +
          '<span class="g-s">' + esc(L.code) + " · " + done + " of " + n + " answered" + (r.due ? " · " + r.due + " due again" : "") + "</span></span></a>";
      }).join("") +
      (wk ? '<button class="grow" type="button" data-act="copyWeek"><span class="g-lead"></span><span class="g-main"><span class="g-t">Copy this week’s answers</span>' +
            '<span class="g-s">' + wk + " answer" + (wk === 1 ? "" : "s") + " and their questions, for a review in chat</span></span></button>" : "") +
      "</div>" + '<textarea id="weekOut" class="pr-weekout" readonly hidden aria-label="This week’s answers"></textarea>';
  }

  // ---------- T-069: the near checkpoints ----------
  // DAR.CHECKPOINTS (platform/data/checkpoints.js): three dated tick lists. A tick
  // is S.checkpoints[c][item] = {done, at}; an item with `auto` is derived from
  // what the app already knows and is never stored. Everything here is a read
  // except cpToggle, which only the reader's own tick calls. Nothing here touches
  // the schedule, the gates, the streak or START_DATE.
  const CP_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const cpDateLabel = iso => +iso.slice(8, 10) + " " + CP_MON[+iso.slice(5, 7) - 1];
  const cpList = () => D.CHECKPOINTS || [];
  // An auto item's answer (true / false), or null for a manual one.
  function cpAuto(it) {
    const a = it && it.auto;
    if (!a) return null;
    if (a.watched) return a.watched.every(k => !!(S.lessons[k] && S.lessons[k].done));
    if (a.dsa) return dsaCount() >= a.dsa;
    return null;
  }
  // Calendar days from today to the checkpoint's date: 0 on the day, negative after it.
  const cpDaysLeft = c => daysBetween(todayISO(), c.date);
  function checkpointsView() {
    const store = S.checkpoints || {};
    return cpList().map(c => {
      const mine = store[c.id] && typeof store[c.id] === "object" ? store[c.id] : {};
      const items = c.items.map(it => {
        const a = cpAuto(it), t = mine[it.id];
        return { id: it.id, done: a != null ? a : !!(t && typeof t === "object" && t.done), auto: a != null };
      });
      const left = cpDaysLeft(c), n = items.filter(x => x.done).length;
      return { id: c.id, date: c.date, left: left, n: n, of: items.length,
        state: n === items.length ? "done" : left < 0 ? "late" : left === 0 ? "today" : "open", items: items };
    });
  }
  // "Problems solved this week": practice items marked got it or checked right
  // (mark "ok") whose last change is today or one of the six days before.
  function problemsThisWeek() {
    const from = addDaysISO(todayISO(), -6), to = todayISO();
    let n = 0;
    Object.keys(S.practice || {}).forEach(k => practiceItems(k).forEach(it => {
      const ps = practiceOf(k, it.id), d = ps ? String(ps.at || "").slice(0, 10) : "";
      if (ps && ps.mark === "ok" && d >= from && d <= to) n++;
    }));
    return n;
  }
  // The reader's tick. False (and nothing stored) for an auto item or an unknown one.
  function cpToggle(cid, iid, on) {
    const c = cpList().find(x => x.id === cid), it = c && c.items.find(x => x.id === iid);
    if (!it || cpAuto(it) != null) return false;
    if (!S.checkpoints[cid] || typeof S.checkpoints[cid] !== "object" || Array.isArray(S.checkpoints[cid])) S.checkpoints[cid] = {};
    S.checkpoints[cid][iid] = { done: !!on, at: new Date().toISOString() };
    return true;
  }
  // "23d left", "today", "late" (never red), or "done".
  const cpWhen = v => v.state === "done" ? "done" : v.state === "late" ? "late" : v.state === "today" ? "today" : v.left + "d left";
  const cpMeta = v => v.n + "/" + v.of + " \u00b7 " + cpDateLabel(v.date) + " \u00b7 " + cpWhen(v);
  const cpWeekLine = n => n + " problem" + (n === 1 ? "" : "s") + " solved this week";
  // The dashboard block: the first checkpoint not yet done is open, the rest folded.
  function checkpointsHTML() {
    const vs = checkpointsView();
    if (!vs.length) return "";
    const open = vs.findIndex(v => v.state !== "done");
    return '<h2 class="ghead">Checkpoints<span class="gh-meta" data-cp-week>' + cpWeekLine(problemsThisWeek()) + "</span></h2>" +
      '<div class="cp-list">' + vs.map((v, i) => {
        const c = cpList()[i];
        return '<details class="unit cp" data-cp="' + esc(v.id) + '"' + (i === open ? " open" : "") + ">" +
          '<summary><span class="u-name">' + esc(c.title) + "</span>" +
          '<span class="cp-meta" data-cp-meta="' + esc(v.id) + '">' + esc(cpMeta(v)) + "</span></summary>" +
          '<div class="u-body">' + v.items.map((x, j) =>
            '<label class="check-row' + (x.auto ? " cp-auto" : "") + '"><input type="checkbox" data-cp-tick="' + esc(v.id + "|" + x.id) + '"' +
            (x.done ? " checked" : "") + (x.auto ? " disabled" : "") + '><span class="checkbox">' + CHECK_SVG + "</span>" +
            '<span class="check-label">' + esc(c.items[j].t) + "</span></label>").join("") +
          "</div></details>";
      }).join("") + "</div>";
  }


  V.exams = function () {
    const diagSat = D.DIAGNOSTICS.filter(d => (S.diag[d.id] || {}).score != null).length;
    const qIds = Object.keys(D.QUIZZES);
    const qDone = qIds.filter(id => bestQuiz(id) != null).length;
    const gate1 = gatePlan()[0];
    const gateLeft = gate1 && !gate1.doneDate ? daysBetween(todayISO(), gate1.target) : null;

    // ---- One list, ranked, with size carrying the priority ----
    //
    // Every exam here used to weigh the same, and the owner's instruction was
    // explicit: the urgent one should be a big button, the rest secondary. So
    // each exam gets a score, and the top of the list becomes the card while
    // everything below it becomes a row. Nothing new is stored — the ranking
    // falls out of gatePlan() and unlockedIdx(), which already exist.
    //
    //   a diagnostic not yet sat is the most urgent thing on the page, because
    //   Gate 1 does not open until all four are done — so its deadline IS the
    //   gate's target date;
    //   a concept bank ranks by how much of it you have unlocked, which is how
    //   much of it you have actually watched.
    const items = [];
    D.DIAGNOSTICS.forEach(d => {
      const r = S.diag[d.id] || {};
      const sat = r.score != null;
      items.push({
        kind: "diag", id: d.id, href: "#/diag/" + d.id, title: d.title,
        due: gateLeft, sat, score: r.score,
        verdict: !sat ? null : d.gate == null ? "logged" : r.score >= d.gate ? "pass" : "gap",
        // Unsat diagnostics outrank everything; the sooner the gate, the higher.
        rank: sat ? 100 : (gateLeft == null ? 50 : Math.max(0, gateLeft) / 1000),
      });
    });
    qIds.forEach(id => {
      const bank = D.QUIZZES[id], n = unlockedIdx(id).length, best = bestQuiz(id);
      items.push({
        kind: "bank", id, href: n ? "#/quiz/" + id : "#/courses", title: bank.title,
        locked: !n, sat: best != null, score: best,
        verdict: best == null ? null : best >= 70 ? "pass" : "gap",
        // +1 so that an unsat diagnostic ALWAYS outranks a bank: a diagnostic
        // has a real deadline (Gate 1 does not open without it) and a bank has
        // none, and a fully-unlocked bank scored 0 — beating the diagnostic it
        // was supposed to sit behind. Then: open and unsat, most-unlocked first.
        rank: 1 + (best != null ? 200 : 0) + (n ? 10 - (n / bank.questions.length) * 10 : 300),
      });
    });
    items.sort((a, b) => a.rank - b.rank);
    const lead = items[0];
    const rest = items.slice(1);

    const scoreTag = it =>
      it.verdict === "pass" ? '<span class="pill good">' + it.score + "%</span>" :
      it.verdict === "gap" ? '<span class="pill crimson">' + it.score + "%</span>" :
      it.verdict === "logged" ? '<span class="pill good">done</span>' : "";

    const open = rest.filter(it => !it.locked);
    const shut = rest.filter(it => it.locked);

    // ---- T-026b: the exam to sit next, what else is open, what watching unlocks ----
    // Each exam carries its course — a diagnostic through the course that
    // names it (course.diagnostic), a bank through the course whose quiz it
    // is — for the tag's faculty colour and for readiness: the lectures of
    // that course watched, over all of them. The one diagnostic no course
    // names is the coding diagnostic (the NeetCode 10), which belongs to the
    // tracker course, CS 150: its readiness is the problems solved of 150.
    // A bank's size is what a sitting serves: perSitting, capped by the
    // questions unlocked (unlockedBank's rule). Nothing new is stored.
    items.forEach(it => {
      const id = it.id;
      const c = it.kind === "diag" ? D.COURSES.find(x => x.diagnostic === id) || D.COURSES.find(x => x.tracker) : D.COURSES.find(x => x.quiz === id);
      const d = it.kind === "diag" ? D.DIAGNOSTICS.find(x => x.id === id) : null;
      const bank = it.kind === "bank" ? D.QUIZZES[id] : null;
      const st = c && !c.tracker ? courseLessonStats(c) : null;
      it.course = c || null;
      it.code = c ? c.code : d ? d.subject : bank ? bank.course : "";
      it.size = d ? d.minutes + " min" : Math.min(bank.perSitting || 15, unlockedIdx(id).length) + " questions";
      it.pass = d ? d.gate : 70;
      it.watched = st ? st.done : c && c.tracker ? dsaCount() : 0;
      it.of = st ? st.total : c && c.tracker ? 150 : 0;
    });
    const tag = (it, extra) => '<span class="tl-code ex-tag ' + (it.course ? facClass(it.course) : "") + '">' + esc(it.code) + (extra || "") + "</span>";
    const pct = it => it.of ? Math.min(100, (it.watched / it.of) * 100) : 0;
    const did = it => it.course && it.course.tracker ? " solved" : " watched";
    // A short name for a locked bank: "Linear Algebra qualifier".
    const short = t => {
      const [a, b] = t.split(" \u2014 ");
      return !b ? t : a + (/^Qualifying/.test(b) ? " qualifier" : /^Concept/.test(b) ? " concepts" : "");
    };
    const gateHere = lead && lead.due != null;
    const hero = lead
      ? '<div class="card at-next ex-hero' + (gateHere && lead.due <= 14 ? " urgent" : "") + '"><div class="at-main">' +
        tag(lead, gateHere ? " \u00b7 " + RN("Gate " + gate1.n) : "") +
        '<div class="at-gate">' + esc(lead.title) + "</div>" +
        '<div class="ex-facts"><span>' + esc(lead.size) + "</span>" +
        (lead.pass != null ? "<span>Pass at " + lead.pass + "%</span>" : "") +
        (lead.of ? "<span>" + lead.watched + " of " + lead.of + (lead.course.tracker ? " problems solved" : " lectures watched") + "</span>" : "") +
        "</div>" +
        (lead.of ? '<div class="ex-bar ' + facClass(lead.course) + '" role="img" aria-label="' + lead.watched + " of " + lead.of + did(lead) + '"><i style="width:' + pct(lead).toFixed(2) + '%;"></i></div>' : "") +
        "</div>" +
        '<div class="ex-side">' +
        (gateHere ? '<div class="at-days"><b>' + Math.max(0, lead.due) + "</b><span>days to the gate</span></div>" : "") +
        '<a class="btn lg ex-sit" href="' + lead.href + '">Sit it</a></div></div>'
      : "";
    const card = it => '<a class="at-tile ex-card" href="' + it.href + '"><span class="tl-main">' + tag(it) +
      '<span class="tl-t">' + esc(it.title) + "</span>" +
      '<span class="tl-m">' + esc(it.size) + (it.pass != null ? " \u00b7 pass " + it.pass + "%" : "") + "</span></span>" +
      (scoreTag(it) || "") + "</a>";
    const lockRow = (it, i) => '<a class="ex-lock" href="' + it.href + '"' + (i >= 6 ? " data-ex-more hidden" : "") + ">" +
      '<span class="ex-lk" aria-hidden="true">' + lockSVG() + "</span>" +
      '<span class="ex-ln">' + esc(short(it.title)) + "</span>" +
      '<span class="ex-lbar ' + (it.course ? facClass(it.course) : "") + '" role="img" aria-label="' + it.watched + " of " + it.of + did(it) + '"><i style="width:' + pct(it).toFixed(2) + '%;"></i></span></a>';

    return '<div class="view-enter"><div class="page-head"><h1>Exams</h1>' +
      '<div class="sub">Timed, closed book, no AI. This is how a gate is passed.</div>' +
      // The record, as one line where a group of two rows used to be.
      '<div class="ex-rec">' + D.DIAGNOSTICS.length + " diagnostics \u00b7 " + qIds.length + " concept banks \u00b7 " + (diagSat + qDone) + " sat</div></div>" +

      hero +

      (open.length
        ? '<h2 class="ghead">Also open<span class="gh-meta">' + open.length + "</span></h2>" +
          '<div class="at-tiles ex-open">' + open.map(card).join("") + "</div>"
        : "") +

      (shut.length
        ? '<h2 class="ghead">Unlock by watching<span class="gh-meta">' + shut.length + " locked</span></h2>" +
          '<div class="ex-locked">' + shut.map(lockRow).join("") + "</div>" +
          (shut.length > 6 ? '<button type="button" class="at-chip ex-more" data-act="exMore">+' + (shut.length - 6) + " more</button>" : "")
        : "") +
      "</div>";
  };

  V.quiz = function (bankId) {
    const bank = D.QUIZZES[bankId];
    if (!bank) return "<p>Unknown examination.</p>";
    const U = unlockedBank(bankId);
    setTimeout(() => {
      if (!U.unlocked) {
        $("#quizMount").innerHTML = '<div class="card"><h2>Nothing unlocked yet</h2>' +
          '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:6px;">This examination only draws on lectures you have watched. Watch one and it opens.</p>' +
          '<div style="margin-top:12px;"><a class="btn" href="#/courses">Go to the course</a></div></div>';
        return;
      }
      DAR.Quiz.mount($("#quizMount"), U.bank, {
        onFinish(res) {
          (S.quizAttempts[bankId] = S.quizAttempts[bankId] || []).push({ date: todayISO(), score: res.score, total: res.total, pct: res.pct });
          // res indices are into the unlocked subset; translate back to the bank.
          updateMisses(bankId, res.missed.map(i => U.map[i]), res.correct.map(i => U.map[i]));
          save();
          logEvent("exam", bankId, { score: res.score, total: res.total, pct: res.pct });
          toast("Recorded: " + res.pct + "% in the register.");
        },
        onExit() { location.hash = "#/exams"; },
      });
    }, 0);
    return '<div class="view-enter"><div class="page-head"><div class="kicker">Examinations</div><h1>' + esc(bank.title) + '</h1></div><div id="quizMount"></div></div>';
  };

  let timerH = null;
  let sketchDirty = false;
  let calCursor = null; // "YYYY-MM" of the displayed month
  let calSel = null;    // "YYYY-MM-DD" of the selected day
  // T-026c review 1: a re-render of the same page starts at the top
  // (renderInner). For the day view's own ‹ Today › that threw a reader who
  // had scrolled down to the day back up the page, and on a phone it left the
  // row under the fixed bars, where the next tap opened whatever was there.
  // So these keep the control that was pressed where it was on screen, under
  // the finger for the next tap (the header above it can change height: a
  // longer day name wraps), and the focus on it (found again by selector:
  // the view is rebuilt). Without the control, the day's header holds still.
  // Positions are layout positions (the offsetTop chain), not the painted box:
  // the new view starts its entrance 4px low (viewIn), and correcting for
  // that would leave the control 4px off once it settles.
  function dayRender(sel) {
    const at = () => $(sel) || $("#view .cd-head");
    const top = n => { let y = 0; for (let e = n; e; e = e.offsetParent) y += e.offsetTop; return y - window.scrollY; };
    const a0 = at(), top0 = a0 ? top(a0) : null;
    render({ after: () => {
      const a1 = at();
      if (a1 && top0 != null) window.scrollBy({ top: top(a1) - top0, behavior: "instant" });
      const c = $(sel), f = c && !c.disabled ? c : $("#view .cd-seg [data-cal-nav='today']");
      if (f) f.focus({ preventScroll: true });
    } });
  }

  function monthGridHTML() {
    const today = todayISO();
    if (!calCursor) calCursor = today.slice(0, 7);
    if (!calSel) calSel = today > D.START_DATE ? today : D.START_DATE;
    const [cy, cm] = calCursor.split("-").map(Number);
    const first = new Date(cy, cm - 1, 1);
    const monthName = first.toLocaleString("en-US", { month: "long", year: "numeric" });
    const startPad = first.getDay();
    const daysInMonth = new Date(cy, cm, 0).getDate();
    const gateByDate = {};
    gatePlan().forEach(g => { if (!g.doneDate) gateByDate[g.target] = g; });

    // ---- The month as a pattern of marks, not a grid of boxes ----
    //
    // This was "improved" twice by taking text out of the cells, and the owner's
    // verdict both times was that the calendar itself had not changed — which
    // was fair: it was still a table of numbered boxes with a tint, and you
    // cannot read a three-year habit off a tint.
    //
    // A day is now a DOT, the way a ring is a day in Apple's Fitness app: solid
    // where the day was completed, half where it was started, hollow-red where
    // it was missed, bare where it has not happened, nothing at all on a rest
    // day. The number sits under the dot at label size. The eye gets the shape
    // of the month in one pass and the date only when it looks for one.
    const dow = ["S", "M", "T", "W", "T", "F", "S"]
      .map((d, i) => '<div class="cal-dow"' + (i === REST_DOW ? ' style="opacity:.45"' : "") + ">" + d + "</div>").join("");
    let cells = "";
    for (let i = 0; i < startPad; i++) cells += '<div class="cal-cell blank"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = cy + "-" + pad2(cm) + "-" + pad2(d);
      const before = iso < D.START_DATE;
      const status = before ? null : dayStatus(iso);
      const resting = status === "rest";
      const cls = ["cal-cell"];
      if (iso === today) cls.push("today");
      if (iso === calSel) cls.push("sel");
      if (before || resting) cls.push("rest");
      let mark = "dnone";
      if (!before && !resting) {
        mark = status === "completed" ? "dfull"
          : status === "partial" ? "dhalf"
          : status === "missed" ? "dmiss"
          : "dopen";
      }
      const carried = carriedOn(iso);               // T-093: a rest day showing the last lecture watched
      if (carried) mark = "dfull";
      const gate = gateByDate[iso];
      cells += '<div class="' + cls.join(" ") + '" data-cal-day="' + iso + '"' +
        ' aria-label="' + iso + (status ? " · " + status : "") + (carried ? ", 1 lecture watched" : "") + '">' +
        '<span class="cmark ' + mark + '">' + (gate ? "◆" : "") + "</span>" +
        '<span class="dnum">' + d + "</span></div>";
    }
    return '<div class="card"><div class="cal-head"><h2>' + monthName + "</h2>" +
      '<div class="cal-nav"><button class="btn ghost" data-cal-nav="prev" aria-label="Previous month"><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 1.5 L2 6.5 L6.5 11.5"/></svg></button>' +
      '<button class="btn ghost" data-cal-nav="today">Today</button>' +
      '<button class="btn ghost" data-cal-nav="next" aria-label="Next month"><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 1.5 L6 6.5 L1.5 11.5"/></svg></button></div></div>' +
      '<div class="cal-grid">' + dow + cells + "</div>" +
      '<div class="cal-legend">' +
      '<span><i class="cmark dfull"></i>Done</span>' +
      '<span><i class="cmark dhalf"></i>Part</span>' +
      '<span><i class="cmark dmiss"></i>Missed</span>' +
      '<span><i class="cmark dopen"></i>Ahead</span>' +
      '<span style="color:var(--accent);">◆ Gate</span></div></div>';
  }

  function dayDetailHTML() {
    const iso = calSel;
    if (iso < D.START_DATE) {
      return '<div class="card"><h2>The climb hasn’t started yet</h2><p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:4px;">Day 1 is ' + D.START_DATE + '. Pick that day or later to see the brief.</p></div>';
    }
    // T-026c: the selected day, below the month grid (which is untouched).
    // It was a summary card, then one .ghead and .glist per course, then a
    // list of routines: three shapes for one day. Now it is a header (the
    // day, where it sits in the plan, a slim bar, ‹ Today ›), one block per
    // scheduled item with its faculty's colour down its edge, and the habits
    // as a row of tiles. Same facts; the order a day is actually worked in.
    const dObj = new Date(iso + "T00:00:00");
    // "Wednesday 7 October", built from its parts: a locale's own order and
    // comma are not the heading's.
    const nice = dObj.toLocaleString("en-US", { weekday: "long" }) + " " + dObj.getDate() + " " +
      dObj.toLocaleString("en-US", { month: "long" });
    const day = Math.max(1, studyIndex(iso) + 1);
    const { w, row } = weekRowFor(iso);
    // T-056 r2: a revision Sunday seals the revision week it ends, named.
    const sealW = isSealDay(iso) ? revisionWeek(revisionWeekOf(iso)) : null;
    const first = todayISO() > D.START_DATE ? todayISO() : D.START_DATE;
    const status = dayStatus(iso);
    const gate = gatePlan().find(g => !g.doneDate && g.target === iso);
    const sched = scheduledFor(iso);
    const real = sched.filter(it => !it.pseudo);
    const schedDoneN = real.filter(schedDone).length;

    const carried = carriedOn(iso);                 // T-093
    const sub = status === "rest" ? RN("Rest day · Week " + w + (carried ? " · {1 lecture watched}" : ""))
      : RN("Day " + day + " · Week " + w + (real.length ? " · " + schedDoneN + " of " + real.length + " done" : ""));
    // ‹ and › step the selected day; Today is the grid's own Today.
    const chev = d => '<svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
    const seg = '<div class="seg cd-seg" role="group" aria-label="Choose a day">' +
      '<button type="button" data-cal-step="-1" aria-label="Previous day"' + (iso <= D.START_DATE ? " disabled" : "") + ">" + chev("M6.5 1.5 L2 6.5 L6.5 11.5") + "</button>" +
      '<button type="button" data-cal-nav="today" aria-pressed="' + (iso === first) + '">Today</button>' +
      '<button type="button" data-cal-step="1" aria-label="Next day">' + chev("M1.5 1.5 L6 6.5 L1.5 11.5") + "</button></div>";

    const catchUp = (status === "missed" || status === "partial")
      ? '<p class="cd-note"><strong>' +
        (status === "missed" ? "You missed this day — its lessons are still here." : "You started this day but didn’t finish it.") +
        "</strong> This day’s content never moves. Clear the unticked lessons and the day turns green — even late.</p>"
      : "";

    // A lecture: its course and block, its title, its length over its place in
    // the course ("lecture n") or in a lecture that spans days ("part p of q").
    const blk = it => {
      const c = D.COURSES.find(x => x.id === it.cid);
      const dn = schedDone(it);
      // T-043: a locked lecture says so, and stays a link — to its lock card.
      // Review r1: a locked block links to the first quiz in its chain.
      const lk = !dn && lockedBy(it.cid, it.ui, it.li) ? lockRoot(it.cid, it.ui, it.li) : null;
      const n = flatLessons(it.cid).findIndex(f => f.ui === it.ui && f.li === it.li) + 1;
      const dur = it.l.min ? it.l.min + " min" : it.l.paper ? "paper" : "reading";
      return '<a class="cd-blk ' + (c ? facClass(c) : "") + (dn ? " done" : "") + (lk ? " locked" : "") + '" href="#/lesson/' + (lk ? lk.cid + "/" + lk.ui + "/" + lk.li : it.cid + "/" + it.ui + "/" + it.li) + '">' +
        '<span class="cd-bar" aria-hidden="true"></span>' +
        '<span class="cd-main"><span class="cd-k">' + esc(it.code) + " · " + esc(it.track) + "</span>" +
        '<span class="cd-t">' + (dn ? '<span class="cd-ok" role="img" aria-label="done">' + TICK + "</span>"
          : (S.lessons[it.cid + "." + it.ui + "." + it.li] || {}).done ? '<span class="cd-st cd-part" role="img" aria-label="watched, quiz not passed"></span>'
          : '<span class="cd-st cd-ring" role="img" aria-label="not watched"></span>') +
        (lk ? '<span class="cd-lock" role="img" aria-label="locked">' + lockSVG() + "</span>" : "") + esc(it.l.t) + "</span></span>" +
        '<span class="cd-r"><span>' + dur + "</span><span>" + (it.spanN > 1 ? "part " + it.dayN + " of " + it.spanN : "lecture " + n) + "</span></span></a>";
    };
    // Not a lecture: the weeks where a course has run out and the block is
    // problem sets, a project or frontier work. No faculty, so no colour.
    const pblk = it => '<a class="cd-blk cd-pseudo" href="' + it.href + '"><span class="cd-bar" aria-hidden="true"></span>' +
      '<span class="cd-main"><span class="cd-k">' + esc(it.track) + '</span><span class="cd-t">' + esc(it.t) + "</span></span></a>";
    const blocks = sched.length
      ? '<div class="cd-blocks">' + sched.map(it => it.pseudo ? pblk(it) : blk(it)).join("") + "</div>"
      : carried
        ? '<div class="cd-blocks">' + blk(carried) + "</div>"
      : status === "rest"
        ? '<p class="cd-none">Nothing is scheduled and nothing is owed. The streak is safe.</p>'
        : '<div class="cd-blocks">' + pblk({ track: "Project work", t: "Beyond the scheduled syllabus — per the week’s focus", href: "#/workshop" }) + "</div>";

    // The things that run on every study day, and what they add up to.
    const pool = missPool().length;
    const habits = [
      ["Practice", 45, nextProblems(1).length ? "NeetCode" : "all 150 done", "#/course/cs150"],
      ["Drill", 10, pool ? pool + " missed" : "", "#/drill"],
      ["Publish", 30, "one post", "#/review"],
      ["Workshop", 0, "this week’s build", "#/workshop"],
    ].concat(sealW ? [["Seal the week", 30, "Week " + sealW.r + " \u00b7 " + shortRange(sealW.from, sealW.to), "#/review"]] : []);
    const mins = habits.reduce((a, h) => a + h[1], 0);
    const about = "about " + (mins >= 60 ? Math.floor(mins / 60) + " h" + (mins % 60 ? " " + pad2(mins % 60) : "") : mins + " min");
    const habit = ([t, m, d, href]) => '<a class="at-tile cd-hb" href="' + href + '"><span class="tl-main">' +
      '<span class="tl-t">' + t + '</span><span class="tl-m">' + [m ? m + " min" : "", d].filter(Boolean).join(" · ") + "</span></span></a>";

    return '<div class="cd-day">' +
      '<div class="cd-head"><div class="cd-title"><h2>' + nice + '</h2><p class="cd-sub">' + sub + "</p></div>" + seg + "</div>" +
      (real.length ? '<div class="cd-prog' + (schedDoneN === real.length ? " full" : "") + '" role="img" aria-label="' + schedDoneN + " of " + real.length +
        ' done"><i style="width:' + (schedDoneN / real.length * 100) + '%;"></i></div>' : "") +
      '<p class="cd-note"><strong>Focus:</strong> ' + esc(row.focus) + "</p>" +
      catchUp +
      (gate ? '<p class="cd-note cd-gate"><strong>◆ ' + RN("Gate " + gate.n) + " — " + esc(gate.label) + "</strong> " + esc(gate.req) + "</p>" : "") +
      blocks +
      '<h2 class="ghead">Every study day<span class="gh-meta">' + about + "</span></h2>" +
      '<div class="cd-habits">' + habits.map(habit).join("") + "</div></div>";
  }

  V.diag = function (id) {
    const d = D.DIAGNOSTICS.find(x => x.id === id);
    if (!d) return "<p>Unknown examination.</p>";
    const r = S.diag[id] || {};
    return '<div class="view-enter"><div class="page-head"><div class="kicker">Official diagnostic · ' + esc(d.subject) + "</div><h1>" + esc(d.title) + "</h1>" +
      '<div class="sub">' + esc(d.note) + "</div>" +
      '<div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">' +
      (d.pdf ? '<a class="btn" href="' + d.pdf + '" target="_blank" rel="noopener">Open exam paper ↗</a>' : "") +
      (d.solutions ? '<a class="btn ghost" href="' + d.solutions + '" target="_blank" rel="noopener">Solutions (after only) ↗</a>' : "") +
      "</div></div>" +
      '<div class="grid cols-2">' +
      '<div class="card" style="text-align:center;"><h2>Exam clock — ' + (d.minutes / 60) + ' hours</h2>' +
      '<div class="timer" id="diagTimer">' + String(Math.floor(d.minutes / 60)).padStart(2, "0") + ":" + String(d.minutes % 60).padStart(2, "0") + ':00</div>' +
      '<div style="margin-top:12px; display:flex; flex-wrap:wrap; gap:8px; justify-content:center;">' +
      '<button class="btn" id="timerStart">Begin — exam conditions</button>' +
      '<button class="btn ghost" id="timerStop">Stop</button></div>' +
      '<p style="font-size:var(--fs-tiny); color:var(--ink-3); margin-top:10px;">The clock lives on this page — leave it open in a tab while you work on paper.</p></div>' +
      '<div class="card"><h2>Record the honest result</h2>' +
      (d.gate != null
        ? '<label class="field" for="diagScore">Score (%) — graded against the official solutions</label><div style="display:flex; gap:10px; max-width:300px;"><input type="number" id="diagScore" min="0" max="100" value="' + (r.score != null ? r.score : "") + '" placeholder="e.g. 74"><button class="btn" data-act="saveDiag">Record</button></div>' +
          '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:12px;">≥ ' + d.gate + "% → subject verified, Phase 1 runs at full speed.<br>Below → a daily gap-filling block activates for this subject (see the Library → Phase 1 curriculum, adjustment rules).</p>"
        : '<p style="font-size:var(--fs-small); color:var(--ink-2);">Mark done when both parts are pushed/solved.</p><button class="btn" data-act="saveDiagDone">Mark diagnostic complete</button>') +
      (r.date ? '<p style="font-size:var(--fs-tiny); color:var(--ink-3); margin-top:10px;">Recorded ' + r.date + "</p>" : "") +
      "</div></div></div>";
  };

  // Consistency at a glance: one square per day, a column per week. Always
  // the last nWeeks (T-026b): days before the start and after today are void.
  function heatmapHTML(nWeeks) {
    const today = todayISO();
    const lastSunday = addDaysISO(today, -new Date(today + "T00:00:00").getDay());
    const first = addDaysISO(lastSunday, -7 * ((nWeeks || 26) - 1));
    const cols = [];
    for (let wk = first; wk <= lastSunday; wk = addDaysISO(wk, 7)) {
      let col = "";
      for (let d = 0; d < 7; d++) {
        const iso = addDaysISO(wk, d);
        if (iso < D.START_DATE || iso > today) { col += '<i class="hc void"></i>'; continue; }
        if (isRestDay(iso)) { col += '<i class="hc rest" title="' + iso + ' · rest day"></i>'; continue; }
        const a = dayActivity(iso);
        const lvl = Math.min(4, a.lessons + a.problems + (a.sealed ? 1 : 0));
        col += '<button class="hc l' + lvl + (iso === today ? " now" : "") + '" data-hday="' + iso +
          '" title="' + iso + " · " + a.lessons + " lesson" + (a.lessons === 1 ? "" : "s") +
          ", " + a.problems + " problem" + (a.problems === 1 ? "" : "s") + (a.sealed ? ", sealed" : "") +
          '" aria-label="' + iso + '"></button>';
      }
      cols.push('<div class="hcol">' + col + "</div>");
    }
    return '<div class="heat" style="--wk:' + cols.length + ';">' + cols.join("") + "</div>";
  }

  // The exact bytes hashed for an entry. Published in the export so a third
  // party can re-run the hash with standard tools instead of trusting this app.
  function preimage(e) {
    return canon({ i: e.i, ts: e.ts, type: e.type, ref: e.ref, data: e.data, prev: e.prev });
  }
  function recordBundle() {
    return {
      platform: "Brickford", startDate: D.START_DATE,
      exportedAt: new Date().toISOString(),
      count: S.ledger.length, head: chainHead(), genesis: GENESIS,
      howToVerify: [
        "1. For each entry: sha256(preimage) must equal its hash.",
        "   Shell check: printf '%s' \"<preimage>\" | shasum -a 256",
        "2. entry[i].prev must equal entry[i-1].hash; entry[0].prev must equal the genesis string.",
        "3. Any edited, inserted or removed entry changes every hash after it, so the chain stops matching.",
        "4. Timestamps are self-reported. Trust them only as far as the anchors below: each anchor is a head hash published somewhere with its own independent timestamp.",
      ],
      anchors: S.anchors,
      entries: S.ledger.map(e => Object.assign({}, e, { preimage: preimage(e) })),
    };
  }
  const EV_LABEL = { lesson: "Lecture", problem: "Problem", exam: "Examination", diagnostic: "Diagnostic", gate: "Gate", week: "Week sealed", lab: "Lab", day: "Day sealed", streak: "Streak", rep: "Practice", quiz: "Lecture quiz" };
  function eventLine(e) {
    const d = e.data || {};
    if (e.type === "exam") return "Examination · " + e.ref + " · " + d.pct + "% (" + d.score + "/" + d.total + ")";
    if (e.type === "diagnostic") return "Diagnostic · " + e.ref + (d.score == null ? " · completed" : " · " + d.score + "%");
    if (e.type === "gate") return (d.passed ? "Gate passed · " : "Gate un-marked · ") + e.ref;
    if (e.type === "week") return "Week sealed · " + e.ref + (d.shipped ? " · shipped: " + d.shipped : " · nothing shipped");
    if (e.type === "lab") return (d.done ? "Lab shipped · " : "Lab un-marked · ") + e.ref;
    if (e.type === "lesson") return (d.done ? "Lecture completed · " : "Lecture un-marked · ") + e.ref;
    if (e.type === "quiz") return "Lecture quiz passed · " + e.ref + " · " + (d.firstTry || 0) + " of " + (d.total || 0) + " first try";
    if (e.type === "problem") return (d.solved ? "Problem solved · " : "Problem un-marked · ") + e.ref;
    if (e.type === "day") return "Deep Track day sealed";
    if (e.type === "rep") return ({
      bank: "Story bank entry", story: "Story rep recorded" + (d.seconds ? " \u00b7 " + d.seconds + "s" : ""),
      humor: "Humour rep \u00b7 five attempts" + (d.keeper ? " \u00b7 kept #" + d.keeper : " \u00b7 none kept"),
      review: "Monthly review written",
    })[e.ref] || "Practice rep";
    if (e.type === "streak") return "Streak reset to zero · previous run " + (d.was || 0) + "d" +
      (d.best ? " · longest ever " + d.best + "d" : "");
    return (EV_LABEL[e.type] || e.type) + " · " + e.ref;
  }

  // Recall, then judge yourself. Forgetting resets the interval; solid recall
  // pushes it out. This is the revision engine — watching once is not enough.
  // Why the method is the method, drawn rather than argued: one curve for
  // watch-and-move-on, one for recall at widening intervals.
  function retentionSVG() {
    const W = 620, H = 165, pad = 26, days = 130;
    const X = d => pad + (d / days) * (W - pad - 10);
    const Y = r => H - pad - (r / 100) * (H - pad - 22);
    const dec = (from, t, tau, r0) => r0 * Math.exp(-(t - from) / tau);
    let passive = "";
    for (let d = 0; d <= days; d += 2) passive += (d ? "L" : "M") + X(d).toFixed(1) + " " + Y(100 * Math.exp(-d / 13)).toFixed(1) + " ";
    const marks = [0, 2, 9, 30, 90];
    let spaced = "", dots = "";
    marks.forEach((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1] : days;
      const tau = 13 * (i + 1) * 1.5;
      for (let d = m; d <= end; d += 1.5) {
        const r = dec(m, d, tau, 100);
        spaced += (d === m && i === 0 ? "M" : "L") + X(d).toFixed(1) + " " + Y(r).toFixed(1) + " ";
      }
      if (i + 1 < marks.length) spaced += "L" + X(end).toFixed(1) + " " + Y(100).toFixed(1) + " ";
      if (m > 0) dots += '<circle cx="' + X(m).toFixed(1) + '" cy="' + Y(100).toFixed(1) + '" r="3.4" fill="var(--accent)"/>';
    });
    return '<svg class="curve" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Retention decays quickly without recall; each recall resets it and flattens the decay">' +
      '<line x1="' + pad + '" y1="' + Y(0) + '" x2="' + (W - 10) + '" y2="' + Y(0) + '" stroke="var(--line)"/>' +
      '<line x1="' + pad + '" y1="' + Y(0) + '" x2="' + pad + '" y2="' + Y(100) + '" stroke="var(--line)"/>' +
      '<text x="4" y="' + (Y(100) + 4) + '" class="ctick">100%</text>' +
      '<text x="' + pad + '" y="' + (H - 8) + '" class="ctick">day 0</text>' +
      '<text x="' + (W - 40) + '" y="' + (H - 8) + '" class="ctick">day 130</text>' +
      '<path d="' + passive + '" fill="none" stroke="var(--bad)" stroke-width="2" stroke-dasharray="4 3"/>' +
      '<path d="' + spaced + '" fill="none" stroke="var(--accent)" stroke-width="2.2" class="curve-draw"/>' +
      dots + "</svg>";
  }

  // ---------- only ask what has been taught ----------
  // Testing un-encoded material is not retrieval practice, it is discouragement.
  // A question unlocks when the lecture that teaches it has been watched. Banks
  // whose questions are not yet tagged fall back to "the course has begun", so
  // an unopened course can never appear in a drill.
  function questionUnlocked(bankId, q) {
    if (q && q.after) return !!(S.lessons[q.after] || {}).done;
    const course = D.COURSES.find(c => c.quiz === bankId);
    if (!course) return false;
    return courseLessonStats(course).done > 0 || !!(course.tracker && dsaCount() > 0);
  }
  function unlockedIdx(bankId) {
    const bank = D.QUIZZES[bankId];
    if (!bank) return [];
    return bank.questions.map((q, i) => questionUnlocked(bankId, q) ? i : -1).filter(i => i >= 0);
  }
  // A bank restricted to what you have covered, ready for DAR.Quiz.mount.
  function unlockedBank(bankId) {
    const bank = D.QUIZZES[bankId];
    const idx = unlockedIdx(bankId);
    return {
      bank: Object.assign({}, bank, {
        questions: idx.map(i => bank.questions[i]),
        perSitting: Math.min(bank.perSitting || 15, idx.length),
      }),
      map: idx, total: bank.questions.length, unlocked: idx.length,
    };
  }

  // ---------- concepts: ideas rather than videos ----------
  const CONCEPTS = () => (D.CONCEPTS || []);
  const conceptById = id => CONCEPTS().find(c => c.id === id);
  const cKey = id => "c:" + id;                  // recall keys for concepts
  function conceptState(id) {
    S.concepts[id] = S.concepts[id] || { sketches: [], proven: false, attempts: 0 };
    return S.concepts[id];
  }
  // Longest prerequisite chain — the graph's natural reading order.
  function conceptDepth(list) {
    const byId = {}; list.forEach(c => byId[c.id] = c);
    const d = {};
    const walk = id => {
      if (d[id] != null) return d[id];
      const c = byId[id];
      if (!c || !(c.prereq || []).length) return d[id] = 0;
      d[id] = 0; // guard against a cycle slipping past the harness
      return d[id] = 1 + Math.max.apply(null, c.prereq.map(p => byId[p] ? walk(p) : 0));
    };
    list.forEach(c => walk(c.id));
    return d;
  }
  // The map of a subject: columns are prerequisite depth, edges are dependencies.
  function conceptGraph(courseId) {
    const list = CONCEPTS().filter(c => c.course === courseId);
    if (!list.length) return "";
    const d = conceptDepth(list);
    const cols = {};
    list.forEach(c => (cols[d[c.id]] = cols[d[c.id]] || []).push(c));
    const depths = Object.keys(cols).map(Number).sort((a, b) => a - b);
    const NW = 118, NH = 42, GX = 158, GY = 56, PAD = 14;
    const rows = Math.max.apply(null, depths.map(k => cols[k].length));
    const W = PAD * 2 + (depths.length - 1) * GX + NW, H = PAD * 2 + (rows - 1) * GY + NH;
    const pos = {};
    depths.forEach((k, ci) => cols[k].forEach((c, ri) => {
      const n = cols[k].length;
      pos[c.id] = { x: PAD + ci * GX, y: PAD + ri * GY + (rows - n) * GY / 2 };
    }));
    let edges = "";
    list.forEach(c => (c.prereq || []).forEach(p => {
      if (!pos[p]) return;
      const a = pos[p], b = pos[c.id];
      const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2;
      edges += '<path d="M' + x1 + " " + y1 + " C" + (x1 + 26) + " " + y1 + " " + (x2 - 26) + " " + y2 + " " + x2 + " " + y2 +
        '" fill="none" stroke="var(--line-strong)" stroke-width="1.3"/>';
    }));
    let nodes = "";
    list.forEach(c => {
      const st = S.concepts[c.id] || {};
      const cls = st.proven ? "proven" : (st.sketches || []).length || st.attempts ? "seen" : "";
      const { x, y } = pos[c.id];
      // Greedy wrap onto two lines. Once a word has spilled to line two every
      // later word must follow it, or the title reads out of order.
      let l1 = "", l2 = "";
      c.title.split(" ").forEach(w => {
        if (!l2 && (l1 + " " + w).trim().length <= 18) l1 = (l1 + " " + w).trim();
        else l2 = (l2 + " " + w).trim();
      });
      if (l2.length > 20) l2 = l2.slice(0, 19).replace(/\s+\S*$/, "") + "…";
      const cc = D.COURSES.find(x => x.id === c.course);
      nodes += '<g class="cg-node ' + cls + (cc ? " " + facClass(cc) : "") + '" data-concept="' + esc(c.id) + '" tabindex="0" role="link" aria-label="' + esc(c.title) + '">' +
        '<rect x="' + x + '" y="' + y + '" width="' + NW + '" height="' + NH + '" rx="6"/>' +
        '<text x="' + (x + NW / 2) + '" y="' + (y + (l2 ? 17 : 25)) + '" text-anchor="middle">' + esc(l1) + "</text>" +
        (l2 ? '<text x="' + (x + NW / 2) + '" y="' + (y + 31) + '" text-anchor="middle">' + esc(l2) + "</text>" : "") +
        "</g>";
    });
    return '<div class="cg-wrap"><svg class="cg" viewBox="0 0 ' + W + " " + H + '" style="width:' + W + 'px;">' + edges + nodes + "</svg></div>";
  }

  // The lecture's summary, rendered where the lecture is.
  //
  // It used to be a separate page behind a "Summary ▸" button that only
  // appeared AFTER you marked the lecture watched — so on an unwatched lecture
  // there was no sign it existed at all, and the owner reasonably read that as
  // the summaries having been removed. They had not; they were two taps and a
  // precondition away, which for this reader is the same thing as gone.
  //
  // The watched-gate is gone with it. It was there on the theory that a summary
  // could become a substitute for the lecture; the owner chose otherwise, and
  // it is his curriculum. The four gates still decide what counts as proven,
  // and reading a summary does not move any of them.
  //
  // Six of MATH 110's fifty-one lectures have one written. The rest render
  // nothing here rather than a dead control.
  // T-043: folded under its heading — the takeaway shows, the steps open on
  // a tap (a <details>, so opening it is the browser's and writes nothing) —
  // and with no "Check yourself" where the lecture's own quiz is the check.
  function summaryHTML(k, o) {
    const sm = (D.SUMMARIES || {})[sumKey(k)];
    if (!sm) return "";
    return '<h2 class="ghead">Summary<span class="gh-meta">' +
      sm.beats.length + " step" + (sm.beats.length === 1 ? "" : "s") + "</span></h2>" +
      '<div class="card">' +
      '<p class="sum-lead">' + sm.takeaway + "</p>" +
      // T-083 #6: open once the lecture is watched (o.open) — the notes are what the page is for then.
      '<details class="sum-more"' + (o && o.open ? " open" : "") + '><summary>Read the ' + sm.beats.length + " step" + (sm.beats.length === 1 ? "" : "s") + "</summary>" +
      '<div class="beats">' +
      sm.beats.map((b, i) =>
        '<div class="beat"><div class="beat-n mono">' + (i + 1) + "</div>" +
        '<div class="beat-body"><div class="beat-t">' + b.t + "</div>" +
        '<div class="beat-d">' + b.d + "</div>" +
        (b.fig && D.FIG && D.FIG[b.fig] ? '<div class="beat-fig">' + D.FIG[b.fig]({}) + "</div>" : "") +
        "</div></div>").join("") +
      "</div>" +

      '<div class="sum-split">' +
      '<div><div class="field">The worked pattern</div>' +
      '<div class="beat-d">' + sm.worked + "</div></div>" +
      '<div><div class="field">Where people slip</div>' +
      '<div class="beat-d">' + sm.watch + "</div>" +
      ((sm.concepts || []).length
        ? '<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px;">' +
          sm.concepts.map(id => {
            const q = (D.CONCEPTS || []).find(x => x.id === id);
            return q ? '<a class="pill wrapping" href="#/concept/' + id + '">' + esc(q.title) + "</a>" : "";
          }).join("") + "</div>"
        : "") + "</div></div></details>" +

      (sm.checks && sm.checks.length && !(o && o.noCheck)
        ? '<div id="sumCheck" style="margin-top:var(--sp-3);">' +
          '<button class="btn ghost" data-act="startSummaryCheck" data-k="' + esc(k) + '">Check yourself · ' +
          sm.checks.length + " question" + (sm.checks.length === 1 ? "" : "s") + "</button></div>"
        : "") +
      "</div>";
  }

  V.sync = function () {
    const tok = ghToken();
    const last = S.settings.lastSyncAt || S.settings.lastSync;
    const err = S.settings.syncError;
    const devs = Object.keys(S.foreignLedgers).length;
    // Three states, not two. "Connected but every call is failing" was showing
    // as plain "Connected", which is the state this page most needs to name.
    const state = !tok ? "none" : err ? "broken" : "ok";
    return '<div class="view-enter">' + folio("Sync") + '<div class="page-head">' +
      '<div class="sub">One record on every device, kept in your own repo.</div></div>' +

      '<div class="card"><div class="vseal">' +
      '<div class="vico ' + (state === "ok" ? "ok" : "bad") + '">' + (state === "ok" ? TICK : "!") + "</div>" +
      '<div class="vtext"><div class="vhead" data-sync-head>' + syncHead() + "</div>" +
      '<div class="muted">' +
      (last ? "Last successful sync " + esc(agoLabel(last)) : "This device has never synced.") +
      (devs ? " \u00b7 " + devs + " other device" + (devs === 1 ? "" : "s") : "") + "</div></div></div>" +
      (err
        ? '<p class="note" style="border-color:var(--bad); color:var(--ink);"><strong>GitHub said:</strong> ' +
          esc(err.msg) + ' <span class="muted">(' + esc(agoLabel(err.at)) +
          ')</span><br>Until this clears, work on this device stays on this device.</p>'
        : "") +
      (tok
        ? '<div class="row-actions">' +
          '<button class="btn" data-act="syncPull">Pull</button>' +
          '<button class="btn" data-act="syncPush">Push</button>' +
          '<button class="btn ghost" data-act="syncShowTok">Show token</button>' +
          '<button class="btn ghost" data-act="syncForget">Forget token</button></div>' +
          '<div id="syncMsg" class="muted" style="margin-top:10px;"></div>' +
          // Setting up a second device used to mean minting a second token on
          // GitHub, which is the friction that left devices unconnected. The
          // token is already in this browser; let it be copied to the next one.
          '<div id="tokBox" hidden style="margin-top:12px;">' +
          '<label class="field" for="tokOut">This device\u2019s token — paste it into your other device</label>' +
          '<input id="tokOut" type="text" readonly value="' + esc(tok) + '">' +
          '<div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">' +
          '<button class="btn" data-act="syncCopyTok">Copy</button>' +
          '<button class="btn ghost" data-act="syncHideTok">Hide</button></div>' +
          '<p class="note">Anyone who reads this can write to ' + SYNC_REPO +
          '. Show it only on your own screen.</p></div>'
        : "") + "</div>" +

      (tok ? "" :
        '<div class="card" style="margin-top:16px;"><h2>Connect</h2>' +
        '<div class="glist" style="margin-top:10px;">' +
        '<div class="grow"><span class="g-lead">' + RN(1) + '</span><span class="g-main"><span class="g-t">Generate a token</span>' +
        '<span class="g-s">GitHub \u2192 Settings \u2192 Developer settings \u2192 <strong>Fine-grained tokens</strong> \u2192 Generate.</span></span></div>' +
        '<div class="grow"><span class="g-lead">' + RN(2) + '</span><span class="g-main"><span class="g-t">Scope it to one repository</span>' +
        '<span class="g-s">Repository access: <strong>only</strong> ' + SYNC_REPO + ". Permissions: <strong>Contents \u2192 Read and write</strong>. Nothing else.</span></span></div>" +
        '<div class="grow"><span class="g-lead">' + RN(3) + '</span><span class="g-main"><span class="g-t">Paste it below</span>' +
        '<span class="g-s">It stays in this browser and is sent only to github.com.</span></span></div>' +
        "</div>" +
        '<div style="margin-top:12px;"><label class="field" for="ghTok">Token</label>' +
        '<input id="ghTok" type="password" placeholder="github_pat_\u2026" autocomplete="off"></div>' +
        '<div style="margin-top:10px;"><button class="btn" data-act="syncConnect">Connect</button></div>' +
        '<p class="note">Anyone with this device can read the token. Scope it to the one repo; Forget it before lending the device.</p></div>') +

      // T-067 step 3: the Anthropic key for Grade with Claude. Stored on this device
      // only; never shown back, never synced (it is not in S).
      '<div class="card" style="margin-top:16px;"><h2>Grade with Claude</h2>' +
      (aiKey()
        ? '<p class="muted">A key is saved on this device. It never leaves it except to grade.</p>' +
          '<div class="row-actions"><button class="btn ghost" data-act="aiKeyForget">Forget key</button></div>'
        : '<div style="margin-top:12px;"><label class="field" for="aiKeyIn">Anthropic API key</label>' +
          '<input id="aiKeyIn" type="password" placeholder="sk-ant-\u2026" autocomplete="off"></div>' +
          '<div style="margin-top:10px;"><button class="btn ghost" data-act="aiKeySave">Save key</button></div>' +
          '<p class="note">Stays in this browser and is never synced. It is sent only to api.anthropic.com, with one practice answer, when you press Grade.</p>') +
      "</div>" +
      // The commonest failure is not a bug: the token lives in this browser's
      // storage, so a device where it was never entered syncs nothing at all.
      // Two cards of prose read once and never again, on a page whose actual job
      // is one token field. They stay a tap away — this device having trouble is
      // exactly when they are wanted, and every other time they are in the way.
      '<details class="unit"><summary><span class="u-name">Do this on every device</span>' +
      '<span class="pill">3</span><span class="u-prog" style="width:100%;"></span></summary><div class="u-body">' +
      '<p class="muted">The token is stored in <strong>this browser only</strong>. Paste the same token on the laptop and on the phone — a device you have not connected keeps its own private copy of your progress and never tells you.</p>' +
      '<div class="glist" style="margin-top:10px;">' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">On a phone, connect the installed app too</span>' +
      '<span class="g-s">If you added Brickford to the Home Screen, connect it <strong>inside that app</strong> as well — a home-screen app can hold its own storage separate from Safari.</span></span></div>' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">How to check a device</span>' +
      '<span class="g-s">The dashboard names any device that is not connected, and shows how long ago it last synced on any device that is.</span></span></div>' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">Order does not matter</span>' +
      '<span class="g-s">A push merges what is already stored before it writes, so neither device can overwrite the other.</span></span></div>' +

      "</div></div></details>" +

      '<details class="unit"><summary><span class="u-name">How merging works</span>' +
      '<span class="pill">2</span><span class="u-prog" style="width:100%;"></span></summary><div class="u-body">' +
      '<div class="glist">' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">Working on two devices is safe</span>' +
      '<span class="g-s">Pull merges field by field \\u2014 the further-along version of each lecture wins, days and problems union.</span></span></div>' +
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">The record survives a sync</span>' +
      '<span class="g-s">Each device keeps its own hash chain. Syncing never re-hashes history, so a head you have already published stays valid.</span></span></div>' +

      "</div></div></details></div>";
  };

  // Faculty drives colour, so a subject is recognisable before it is read.
  const FACULTY_CLASS = {
    "Mathematics": "fac-math", "Artificial Intelligence": "fac-ai",
    "Systems": "fac-sys", "Physics": "fac-phys", "Research": "fac-res", "Speech": "fac-speech",
  };
  function facClass(c) {
    if (FACULTY_CLASS[c.faculty]) return FACULTY_CLASS[c.faculty];
    const f = (c.faculty || "").toLowerCase();
    if (f.indexOf("math") >= 0) return "fac-math";
    if (f.indexOf("system") >= 0 || f.indexOf("comput") >= 0 || f.indexOf("algorith") >= 0) return "fac-sys";
    if (f.indexOf("phys") >= 0) return "fac-phys";
    if (f.indexOf("research") >= 0) return "fac-res";
    if (f.indexOf("speech") >= 0 || f.indexOf("story") >= 0) return "fac-speech";
    return "fac-ai";
  }

  // When does each course actually begin? Derived from the schedule itself
  // rather than a hand-maintained phase field, because those drifted apart:
  // AI 200 is scheduled from day one while being labelled a 2027 course.
  let _startCache = null;
  function courseStartDays() {
    if (_startCache) return _startCache;
    const out = {};
    // Walk study days, not calendar days: `d` is the index the schedule itself
    // uses, so "opens week N" divides by the six-day study week.
    for (let d = 0; d <= 400; d++) {
      scheduledFor(dateForStudy(d)).forEach(it => {
        if (it.cid && out[it.cid] == null) out[it.cid] = d;
      });
      if (Object.keys(out).length >= D.COURSES.length) break;
    }
    return (_startCache = out);
  }

  // ---------- the quest line ----------
  // One spine, in the order the courses actually open, with the gates sitting on
  // it where they fall. It replaced the four phase bands rather than joining
  // them: two pictures of the same climb on one page is one picture too many,
  // and the bands could not show sequence — which is the only thing a person
  // wants from a map of three years.
  //
  // Every state here is derived, never stored: a node is locked because the
  // schedule has not reached it, running because it has, proven because lectures
  // were actually verified. Nothing about it can flatter you.
  const lockSVG = () => '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">' +
    '<rect x="2.5" y="5.5" width="7" height="5" rx="1"/><path d="M4.2 5.5V4.2a1.8 1.8 0 013.6 0v1.3"/></svg>';

  // ---------- T-026a: the route, and what is on the shelf ----------
  // A plan date as the route prints it: "Dec 2026" under a node, "April 2030"
  // in the header. Local midnight, so a timezone west of UTC cannot pull the
  // first of a month back into the one before.
  const monthLabel = (iso, long) => new Date(iso + "T00:00:00")
    .toLocaleString("en-US", { month: long ? "long" : "short", year: "numeric" });
  // Which study day a date belongs to, for measuring how far into a stretch of
  // the plan you are. A rest day counts as the study day before it (you are
  // still where you stopped), and anything up to the start is day 0.
  function studyPos(iso) {
    if (iso <= D.START_DATE) return 0;
    let d = iso;
    for (let g = 0; g < 14 && studyIndex(d) < 0; g++) d = addDaysISO(d, -1);
    return Math.max(0, studyIndex(d));
  }
  // What is running and what opens later, the same way on both pages: a course
  // is running once the schedule has reached its first lecture (a tracker runs
  // every day). On a Saturday that is still true of everything that ran on
  // Friday. Later courses come in the order they open.
  function courseSets() {
    const starts = courseStartDays();
    const t = todayISO();
    const dNow = t < D.START_DATE ? -1 : studyPos(t);
    const running = D.COURSES.filter(c => c.tracker || (starts[c.id] != null && starts[c.id] <= dNow));
    const later = D.COURSES.filter(c => running.indexOf(c) < 0)
      .sort((a, b) => (starts[a.id] == null ? 1e9 : starts[a.id]) - (starts[b.id] == null ? 1e9 : starts[b.id]));
    return { starts, running, later };
  }
  const opensWeek = (starts, c) => starts[c.id] == null ? null : Math.floor(starts[c.id] / STUDY_WEEK) + 1;
  const NUM_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
  // A small ring for a tile: pathLength 100, so the dash is the percentage.
  const miniRing = pct => '<svg viewBox="0 0 44 44" aria-hidden="true">' +
    '<circle class="tr-bg" cx="22" cy="22" r="19"/>' +
    '<circle class="tr-fg" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="' + pct + ' 100" transform="rotate(-90 22 22)"/></svg>';

  // The Atlas is the whole route: where you are on it, what the next gate
  // asks for and how long is left, then what you are studying and what opens
  // later. It used to be the same folio-and-rows page as Courses, which is why
  // the owner could not tell the two apart.
  // A passed gate on the route says when it was passed (T-038): "Passed 9 Oct".
  // Under its old target month it read as if it were still ahead.
  const passedLabel = iso => { const d = new Date(iso + "T00:00:00");
    return "Passed " + d.getDate() + " " + d.toLocaleString("en-US", { month: "short" }); };
  // The projection against the baseline, in words: months once it is half a
  // month or more (a calendar month is 30.44 days on average), days below that.
  function driftWords(days) {
    const a = Math.abs(days), m = Math.round(a / 30.44);
    return (m >= 1 ? m + " month" + (m === 1 ? "" : "s") : a + " day" + (a === 1 ? "" : "s")) + (days > 0 ? " ahead" : " behind");
  }
  V.atlas = function () {
    const gates = gatePlan();
    const drift = planDrift();
    const ng = nextGate();
    const today = todayISO();
    const { starts, running, later } = courseSets();

    // ---- the route: Start and the five gates, evenly spaced ----
    // k is the node of the next gate (1..5), 0 once every gate is passed. The
    // fill runs through the passed segments and into the current one in
    // proportion to the study days elapsed in it.
    const k = ng ? gates.findIndex(g => !g.doneDate) + 1 : 0;
    let f = 1, fill = 1;
    if (k) {
      const prev = k > 1 ? gates[k - 2] : null;
      const a = studyPos(prev ? (prev.doneDate || prev.target) : D.START_DATE);
      const b = studyPos(gates[k - 1].target);
      f = b > a ? Math.min(1, Math.max(0, (studyPos(today) - a) / (b - a))) : 0;
      fill = (k - 1 + f) / gates.length;
    }
    const nodes = [{ label: "Start", when: monthLabel(D.START_DATE), done: true }]
      .concat(gates.map(g => ({ label: g.label, when: g.doneDate ? passedLabel(g.doneDate) : monthLabel(g.target), done: !!g.doneDate })));
    const last = k ? k - 1 : nodes.length - 1;           // the node the pin follows
    const pin = '<li class="rt-pin' + (fill > 0.5 ? " end" : "") + '">' +
      (today < D.START_DATE ? "Starts " + esc(monthLabel(D.START_DATE)) : "You are here · " + RN("day " + (studyPos(today) + 1))) + "</li>";
    const route = '<div class="card at-route"><ol class="rt" style="--fill:' + fill.toFixed(4) + "; --f:" + f.toFixed(4) + ';">' +
      nodes.map((n, i) => '<li class="rt-node' + (n.done ? " done" : "") + (k && i === k ? " next" : "") +
        (i <= last ? " past" : "") + (i === last ? " cur" : "") + '">' +
        '<span class="rt-dot"></span><span class="rt-lab"><b>' + esc(n.label) + "</b><span>" + esc(n.when) + "</span></span></li>" +
        (i === last ? pin : "")).join("") + "</ol></div>";

    // ---- the next gate: what it asks for, and the days left ----
    const nextCard = ng
      ? '<a class="card at-next" href="#/transcript"><div class="at-main">' +
        '<div class="at-k">Next gate · ' + RN(k + " of " + gates.length) + "</div>" +
        '<div class="at-gate">' + esc(ng.label) + "</div>" +
        // No requirement has a done-state yet, so every chip is hollow.
        '<div class="at-reqs">' + ng.req.split(" · ").map(r => '<span class="at-req">' + esc(capFirst(r)) + "</span>").join("") + "</div></div>" +
        '<div class="at-days"><b>' + Math.max(0, daysBetween(today, ng.target)) + "</b><span>days left</span></div></a>"
      : '<div class="card at-next"><div class="at-main"><div class="at-gate">All gates passed</div>' +
        '<div class="at-sub">You are what you set out to become.</div></div></div>';

    // ---- studying now: one tile per running course ----
    const tile = c => {
      const m = courseMastery(c);
      const st = c.tracker ? null : courseLessonStats(c);
      return '<a class="at-tile ' + facClass(c) + '" href="#/course/' + c.id + '"><span class="tl-main">' +
        '<span class="tl-code">' + esc(c.code) + "</span>" +
        '<span class="tl-t">' + esc(c.title) + "</span>" +
        '<span class="tl-m">' + (c.tracker ? dsaCount() + " of 150 problems" : st.verified + " of " + st.total + " proven") + "</span></span>" +
        '<span class="tl-ring">' + miniRing(m) + '<span class="tl-pct">' + m + "%</span></span></a>";
    };
    // ---- opens later: five chips, then the rest on Courses ----
    const chip = c => {
      const wk = opensWeek(starts, c);
      return '<a class="at-chip" href="#/course/' + c.id + '"><b>' + esc(c.code) + "</b>" + (wk ? " week " + wk : " later") + "</a>";
    };
    const more = later.length - 5;

    return '<div class="view-enter"><div class="page-head"><h1>Atlas</h1>' +
      '<div class="sub">Your route to ' + esc(monthLabel(drift.projected, true)) + ", in " +
      (NUM_WORDS[gates.length] || gates.length) + " gates.</div>" +
      (drift.aheadDays ? '<p class="at-base">Plan baseline ' + esc(monthLabel(drift.baseline, true)) + " \u00b7 " + driftWords(drift.aheadDays) + "</p>" : "") +
      "</div>" +
      route + nextCard +
      '<h2 class="ghead">Studying now<span class="gh-meta">' + running.length + " course" + (running.length === 1 ? "" : "s") + "</span></h2>" +
      '<div class="at-tiles">' + running.map(tile).join("") + "</div>" +
      (later.length
        ? '<h2 class="ghead">Opens later<span class="gh-meta">' + later.length + " course" + (later.length === 1 ? "" : "s") + "</span></h2>" +
          '<div class="at-chips">' + later.slice(0, 5).map(chip).join("") +
          (more > 0 ? '<a class="at-chip more" href="#/courses?later" aria-label="' + more + ' more opening later">+' + more + "</a>" : "") + "</div>"
        : "") +
      // T-067: Plan v2 as one ordered line per track, in the order the plan reaches each course.
      (function () {
        const lines = planLines();
        return [["Math & Physics", lines.Theory], ["AI / Python", lines.Build], ["Storytelling", lines.Publish]].filter(x => x[1].length).map(([lab, ids]) =>
          '<h2 class="ghead">' + esc(lab) + '<span class="gh-meta">in order</span></h2>' +
          '<div class="at-chips at-path">' + ids.map(cid => '<a class="at-step" href="#/course/' + cid + '"><b>' +
            esc((D.COURSES.find(c => c.id === cid) || {}).code || cid) + "</b></a>").join("") + "</div>").join("");
      })() +
      // The concept map used to be a row of its own in "The rest of it"; it is
      // one link now, under the chips.
      (CONCEPTS().length ? '<div><a class="at-concepts" href="#/concept/' + CONCEPTS()[0].id + '">Concept map →</a></div>' : "") +
      "</div>";
  };

  V.concept = function (id) {
    const c = conceptById(id);
    if (!c) return '<div class="card">Unknown concept.</div>';
    const st = conceptState(id);
    const revealed = !!st.revealed;
    const rv = S.review[cKey(id)];
    const course = D.COURSES.find(x => x.id === c.course);
    const last = (st.sketches || [])[st.sketches.length - 1];
    return '<div class="view-enter"><div class="page-head"><div class="kicker">' +
      (course ? '<a href="#/course/' + course.id + '">' + esc(course.code) + "</a>" : "Concept") + "</div>" +
      "<h1>" + esc(c.title) + "</h1>" +
      '<div class="sub">' + esc(c.one) + "</div></div>" +

      // ---- draw it before you are shown it ----
      '<div class="card"><div style="display:flex; align-items:baseline; justify-content:space-between; gap:10px; flex-wrap:wrap;">' +
      "<h2>Draw it from memory</h2>" +
      (st.proven ? '<span class="pill good">' + TICK + " proven</span>" : "") + "</div>" +
      '<p style="font-size:var(--fs-tiny); color:var(--ink-3); margin:2px 0 10px;">Sketch first — then compare. Producing beats recognising.</p>' +
      '<canvas id="sketchPad" class="sketchpad" width="640" height="360"></canvas>' +
      '<div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
      '<button class="btn ghost" data-act="sketchClear">Clear</button>' +
      '<button class="btn ghost" data-act="sketchSave" data-cid="' + esc(id) + '">Save sketch</button>' +
      (revealed
        ? '<button class="btn ghost" data-act="hideFig" data-cid="' + esc(id) + '">Hide the figure</button>'
        : '<button class="btn" data-act="revealFig" data-cid="' + esc(id) + '">Reveal the figure</button>') +
      '<span class="mono" style="font-size:var(--fs-tiny); color:var(--ink-3);">' +
      (st.sketches || []).length + " saved</span></div>" +
      (last ? '<div style="margin-top:12px;"><div class="field">Your last sketch · ' + esc(last.date) + "</div>" +
        '<img class="sketch-prev" src="' + last.png + '" alt="your previous sketch"></div>' : "") +
      "</div>" +

      // ---- the reference figure ----
      (revealed && D.FIG && D.FIG[c.fig]
        ? '<div class="card" style="margin-top:16px;"><h2>The figure</h2>' + D.FIG[c.fig]({}) +
          '<div class="glist" style="margin-top:10px;">' +
          '<div class="grow"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">Where people go wrong</span>' +
          '<span class="g-s">' + esc(c.miss) + "</span></span></div>" +
          '<div class="grow"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">What it is for, in AI</span>' +
          '<span class="g-s">' + esc(c.applies) + "</span></span></div>" +
          "</div></div>"
        : "") +

      // ---- the interactive figure, where one exists ----
      // Not gated behind the reveal: this one is not an answer to be spoiled, it
      // is an instrument. Playing with it before you can draw it is fine — the
      // point is to watch the number move when the picture moves.
      (c.lab && D.LAB && D.LAB[c.lab]
        ? '<div class="card" style="margin-top:16px;"><div class="row-split"><h2>Try it</h2>' +
          '<span class="pill">interactive</span></div>' +
          '<p class="note" style="margin:2px 0 0;">' + esc(D.LAB[c.lab].title) + "</p>" +
          '<div class="lab" id="labMount" data-lab="' + esc(c.lab) + '"></div>' +
          '<p class="note" style="margin-top:12px;"><strong style="color:var(--ink);">Ask yourself:</strong> ' +
          esc(D.LAB[c.lab].ask) + "</p></div>"
        : "") +

      // ---- probes ----
      '<div class="card" style="margin-top:16px;"><h2>Probe</h2>' +
      '<p style="font-size:var(--fs-tiny); color:var(--ink-3); margin:2px 0 10px;">All of them right, once, and this idea enters spaced recall</p>' +
      '<div id="probeMount"><button class="btn" data-act="startProbe" data-cid="' + esc(id) + '">Begin ' + c.probes.length + " question" + (c.probes.length === 1 ? "" : "s") + "</button></div></div>" +

      // ---- where it sits ----
      '<div class="card" style="margin-top:16px;"><h2>Stands on</h2>' +
      ((c.prereq || []).length
        ? '<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">' +
          c.prereq.map(p => { const q = conceptById(p); return q ? '<a class="pill wrapping" href="#/concept/' + p + '">' + esc(q.title) + "</a>" : ""; }).join("") + "</div>"
        : '<p style="font-size:var(--fs-small); color:var(--ink-2);">Nothing — this is bedrock.</p>') +
      (rv ? '<p class="note" style="margin-top:12px;">Next recall <span class="mono" style="color:' +
        (rv.due <= todayISO() ? "var(--accent)" : "var(--ink-3)") + ';">' + esc(rv.due) + "</span></p>" : "") +
      "</div>" +
      "</div>" +
      '<h2 class="ghead">Taught in<span class="gh-meta">' + (c.lectures || []).length + "</span></h2>" +
      '<div class="glist">' +
      (c.lectures || []).map(k => {
        const L = lessonLabel(k);
        if (typeof L === "string") return "";
        return '<a class="grow" href="#/lesson/' + L.cid + "/" + L.ui + "/" + L.li + '">' +
          '<span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">' + esc(L.title) + "</span>" +
          '<span class="g-s">' + esc(L.code) + "</span></span></a>";
      }).join("") + "</div></div>";
  };

  V.method = function () {
    const step = (n, title, body) =>
      '<div class="mstep"><span class="mnum">' + n + '</span><div><strong style="color:var(--ink);">' + title + "</strong>" +
      '<div style="font-size:var(--fs-small); color:var(--ink-2);">' + body + "</div></div></div>";
    return '<div class="view-enter">' + folio("The Method") + '<div class="page-head">' +
      '<div class="sub">Watching is the cheapest part. These loops are the rest.</div></div>' +

      // ---- the curve does the arguing ----
      '<div class="card"><h2>Why watching fades</h2>' +
      retentionSVG() +
      '<div class="cal-legend" style="margin-top:4px;">' +
      '<span><i style="width:14px;height:0;border-top:2px dashed var(--bad);display:inline-block;"></i> watch once</span>' +
      '<span><i style="width:14px;height:0;border-top:2px solid var(--accent);display:inline-block;"></i> recall at widening gaps</span>' +
      '<span><i class="pdot" style="background:var(--accent);"></i> a recall check</span></div></div>' +

      // ---- the four gates ----
      '<div class="card" style="margin-top:16px;"><h2>Four gates per lecture</h2>' +
      '<p style="font-size:var(--fs-tiny); color:var(--ink-3); margin:2px 0 12px;">All four, or it counts as watched — not proven</p>' +
      '<div class="stagger">' +
      step(1, "Recall cold", "Blank page, three minutes, no video. What did it establish?") +
      step(2, "Rebuild", "Reproduce the derivation or the code from memory. Diff it.") +
      step(3, "Solve unaided", "Three problems from the real source. Solutions only after.") +
      step(4, "Explain plainly", "A few sentences a smart friend would follow. That is your post.") +
      "</div></div>" +

      // ---- spacing ----
      '<div class="card" style="margin-top:16px;"><h2>Then it comes back</h2>' +
      '<p style="font-size:var(--fs-tiny); color:var(--ink-3); margin:2px 0 12px;">Solid recall pushes it out · forgetting resets it</p>' +
      '<div class="spacing">' +
      BOXES.map((d, i) => '<div class="sp-node"><span class="sp-dot" style="opacity:' + (0.45 + i * 0.14).toFixed(2) + '"></span>' +
        '<span class="sp-lab">' + d + "d</span></div>").join('<span class="sp-line"></span>') +
      "</div>" +
      '<div style="margin-top:14px;"><a class="btn" href="#/recall">Open Recall</a></div></div>' +

      // ---- coverage vs mastery, shown ----
      '<div class="card" style="margin-top:16px;"><h2>Two different numbers</h2>' +
      '<div style="margin-top:10px;"><div style="display:flex; justify-content:space-between; font-size:var(--fs-small); color:var(--ink-2);"><span>Watched</span><span class="mono">70%</span></div>' +
      '<div class="bar" style="margin-top:4px;"><u style="transform:scaleX(0.7);"></u></div></div>' +
      '<div style="margin-top:12px;"><div style="display:flex; justify-content:space-between; font-size:var(--fs-small); color:var(--ink);"><span>Proven</span><span class="mono">25%</span></div>' +
      '<div class="bar" style="margin-top:4px;"><i style="transform:scaleX(0.25);"></i></div></div>' +
      '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:12px;">Mastery counts the second one. The gap is the honest picture of where you stand.</p>' +
      "</div></div>";
  };

  V.recall = function () {
    const due = reviewsDue();
    const all = Object.keys(S.review).filter(k => isPracticeKey(k) ? !!practiceRef(k) : (S.lessons[k] || {}).verified);
    const next = all.filter(k => S.review[k].due > todayISO())
      .sort((a, b) => S.review[a].due < S.review[b].due ? -1 : 1).slice(0, 6);
    const card = k => {
      // T-067 step 3: a practice item due again is a card too, with its question.
      const pr = practiceRef(k);
      const L = lessonLabel(pr ? pr.k : k);
      if (typeof L === "string") return "";
      const rv = S.review[k];
      return '<div class="card"><div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px; flex-wrap:wrap;">' +
        '<div><div style="font-size:var(--fs-tiny); letter-spacing:0.1em; text-transform:uppercase; color:var(--ink-3); font-weight:600;">' + esc(L.code) + "</div>" +
        '<div style="color:var(--ink); font-weight:600;">' + esc(L.title) + (pr ? " \u00b7 practice " + (practiceItems(pr.k).indexOf(pr.it) + 1) : "") + "</div></div>" +
        '<span class="pill' + (rv.lapses > 1 ? " crimson" : "") + '">interval ' + BOXES[rv.box] + "d" + (rv.lapses ? " · " + rv.lapses + " lapse" + (rv.lapses === 1 ? "" : "s") : "") + "</span></div>" +
        (pr ? '<div class="pr-q pr-recall">' + pr.it.q + "</div>" : "") +
        '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:8px;">' + (pr ? "Solve it again on paper before you open anything. Then judge honestly." : "Say it out loud before you open anything. Then judge honestly.") + "</p>" +
        '<div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">' +
        '<button class="btn ghost" data-recall="forgot" data-k="' + esc(k) + '">Forgot</button>' +
        '<button class="btn ghost" data-recall="shaky" data-k="' + esc(k) + '">Shaky</button>' +
        '<button class="btn" data-recall="solid" data-k="' + esc(k) + '">Solid</button>' +
        '<a class="btn ghost" href="#/lesson/' + L.cid + "/" + L.ui + "/" + L.li + '">Open lecture</a></div></div>';
    };
    return '<div class="view-enter">' + folio("Recall") +

      (due.length
        ? '<div class="onecounts" style="margin-bottom:16px;">' +
          "<div><b>" + due.length + "</b><span>due now</span></div>" +
          "<div><b>" + all.length + "</b><span>scheduled</span></div>" +
          "</div>" + due.slice(0, 8).map(card).join("")
        : '<div class="card"><div class="vseal"><div class="vico ok">' + TICK + '</div><div class="vtext"><div class="vhead">Nothing due</div>' +
          '<div style="font-size:var(--fs-small); color:var(--ink-2);">' +
          (all.length ? all.length + " lecture" + (all.length === 1 ? "" : "s") + " scheduled ahead." : "Prove a lecture and it enters the rotation.") +
          "</div></div></div></div>") +

      (next.length
        ? '<h2 class="ghead">Coming up<span class="gh-meta">' + next.length + "</span></h2>" +
          '<div class="glist">' +
          next.map(k => {
            const pr = practiceRef(k), L = lessonLabel(pr ? pr.k : k);
            if (typeof L === "string") return "";
            return '<div class="grow"><span class="g-lead"></span>' +
              '<span class="g-main"><span class="g-t">' + esc(L.title) + "</span>" +
              '<span class="g-s">' + esc(L.code) + (pr ? " \u00b7 practice " + (practiceItems(pr.k).indexOf(pr.it) + 1) : "") + "</span></span>" +
              '<span class="g-v">' + esc(S.review[k].due.slice(5)) + "</span></div>";
          }).join("") + "</div>"
        : "") +
      "</div>";
  };

  V.record = function () {
    const v = verifyChain();
    const led = S.ledger;
    const cur = streak(), best = bestStreak();
    const proven = Object.values(S.lessons).filter(l => l && l.verified).length;

    // ---- T-026b: three numbers, the sealed days, the newest links ----
    // It was a verdict card and a register of rows, the same shape as every
    // other page. Now the run is three tiles (the streak and the longest ever
    // side by side, CLAUDE.md), the sealed days are the heatmap, and the chain
    // is drawn as what it is: each seal pointing back at the one before it.
    const tile = (n, label) => '<div class="at-tile pf-tile"><span class="at-days"><b>' + n + "</b><span>" + label + "</span></span></div>";
    // A seal's name: the lecture's code and its place in the course where the
    // entry is about a lecture; otherwise what kind of entry it is.
    const sealName = e => {
      const L = lessonLabel(e.ref);
      if (typeof L !== "string") {
        const c = D.COURSES.find(x => x.id === L.cid);
        let n = L.li + 1;
        for (let u = 0; u < L.ui; u++) n += c.units[u].lessons.length;
        return L.code + " \u00b7 L" + n;
      }
      return EV_LABEL[e.type] || capFirst(e.type);
    };
    const shortHash = h => "#" + String(h).slice(0, 4) + "\u2026" + String(h).slice(-4);
    const seals = led.slice(-4).reverse();
    const sealsHTML = seals.map(e => '<span class="seal"><b>' + esc(sealName(e)) + '</b><span class="seal-h">' + esc(shortHash(e.hash)) + "</span></span>")
      .concat(seals.length && seals[seals.length - 1].i === 0 ? ['<span class="seal gen"><b>Genesis</b><span class="seal-h">the first link</span></span>'] : [])
      .join('<span class="seal-arrow" aria-hidden="true">\u2190</span>');

    return '<div class="view-enter"><div class="page-head"><h1>Proof</h1>' +
      '<div class="sub">Every lecture you prove is sealed into a record nobody can quietly edit.</div></div>' +

      '<div class="at-tiles pf-tiles">' + tile(cur, "day streak") + tile(best, "longest streak") + tile(proven, "lectures proven") + "</div>" +

      '<h2 class="ghead">Sealed days<span class="gh-meta">last 6 months</span></h2>' +
      '<div class="card pf-heat">' + heatmapHTML(26) +
      '<div class="cal-legend"><span>Quiet</span>' +
      [0, 1, 2, 3, 4].map(l => '<span class="hc l' + l + '" style="display:inline-block;"></span>').join("") +
      "<span>Busy</span></div></div>" +

      '<h2 class="ghead">Latest seals<span class="gh-meta' + (led.length && !v.ok ? " pf-broken" : "") + '">' +
      (!led.length ? "none yet" : v.ok ? "newest first" : "chain broken at entry " + v.brokenAt) + "</span></h2>" +
      (led.length ? '<div class="pf-seals">' + sealsHTML + "</div>"
        : '<p class="shelf-empty">The first lecture you prove starts the chain.</p>') +

      // T-069: the checkpoints. T-083 #2: the whole block moved here from Today
      // (it was one row here, linking to it there), with "Where you stand" after
      // it. After the seals, so the page still opens on the run, the sealed days
      // and the chain.
      checkpointsHTML() +
      standHTML() +

      // Everything you touch a few times a year, as pills. The reset keeps its
      // confirmation and sits last, in its danger colour; it is never filled.
      '<div class="pf-pills">' +
      '<a class="at-chip" href="#/transcript">Transcript &amp; gates</a>' +
      '<button type="button" class="at-chip" data-act="toggleAdv">Verify a file</button>' +
      '<a class="at-chip" href="#/method">How it works</a>' +
      '<button type="button" class="at-chip pf-reset" data-act="resetStreak">Reset the streak counter</button>' +
      "</div>" +

      '<div id="advBox" hidden style="margin-top:var(--sp-3);">' +
      (led.length ? '<div class="hash">head ' + esc(chainHead()) + "</div>" +
        '<div class="row-actions"><button class="btn ghost" data-act="copyHead">Copy head hash</button>' +
        '<button class="btn ghost" data-act="exportRecord">Download record</button></div>' : "") +
      '<div class="card" style="margin-top:12px;"><h2>Public anchors</h2>' +
      '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:2px;">Timestamps inside this app are self-reported. Publish the head hash somewhere public and its date becomes third-party evidence.</p>' +
      (S.anchors.length
        ? '<div class="glist" style="margin-top:10px;">' + S.anchors.slice().reverse().map((an, ri) => {
            const i = S.anchors.length - 1 - ri;
            return '<div class="grow"><span class="g-lead">◆</span>' +
              '<span class="g-main"><span class="g-t">' + (an.url ? '<a href="' + esc(an.url) + '" target="_blank" rel="noopener">' + esc(an.where || an.url) + "</a>" : esc(an.where || "—")) + "</span>" +
              '<span class="g-s">' + esc(an.date) + '</span><div class="hash" style="margin-top:4px;">' + esc(an.head) + "</div></span>" +
              '<button class="btn tiny" data-delanchor="' + i + '">Remove</button></div>';
          }).join("") + "</div>"
        : '<p class="note">No anchors yet.</p>') +
      '<div class="grid cols-2" style="margin-top:12px;">' +
      '<div><label class="field" for="anWhere">Where published</label><input id="anWhere" type="text" placeholder="a commit, or an X post"></div>' +
      '<div><label class="field" for="anUrl">Link (optional)</label><input id="anUrl" type="text" placeholder="https://…"></div></div>' +
      '<div style="margin-top:10px;"><button class="btn" data-act="addAnchor">Anchor today’s head</button></div></div>' +
      '<div class="card" style="margin-top:12px;"><h2>Verify a record file</h2>' +
      '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:2px;">Anyone can check an exported record here — the file ships the exact bytes that were hashed.</p>' +
      '<div style="margin-top:10px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">' +
      '<button class="btn ghost" data-act="pickRecord">Choose file…</button>' +
      '<input type="file" id="recFile" accept=".json" style="display:none;">' +
      '<span id="recResult" style="font-size:var(--fs-small); color:var(--ink-2);"></span></div></div>' +
      "</div></div>";
  };

  V.transcript = function () {
    const counted = D.COURSES.filter(c => !c.elective && c.phase <= currentPhase());
    const overall = counted.length ? Math.round(counted.reduce((a, c) => a + courseMastery(c), 0) / counted.length) : 0;
    const [stEn, stGrade] = standing(overall);
    const plan = gatePlan();
    const ng = nextGate();

    // Only the next gate can be passed and only the last passed one unmarked
    // (T-038); each control opens the confirm sheet (gateSheet), never a toggle.
    const lastPassed = plan.filter(g => g.doneDate).pop();
    const gateBtn = g => '<button class="btn" data-gate="' + g.n + '" data-gate-do="pass">Mark passed — honestly</button>';


    // A gate as one row. This was a spine — an <ol class="quest"> with its own
    // rail, its own nodes and its own two-line body, drawn nowhere else in the
    // app since the Atlas stopped using it. Same five facts, the shape every
    // other list on every other page already has.
    const gateLine = g => {
      const passed = !!g.doneDate;
      const left = daysBetween(todayISO(), g.target);
      return '<div class="grow' + (passed ? " done-row" : "") + '">' +
        '<span class="g-lead">' + (passed ? TICK : RN(g.n)) + "</span>" +
        '<span class="g-main"><span class="g-t">' + RN("Gate " + g.n) + " — " + esc(g.label) + "</span>" +
        '<span class="g-s">' + esc(g.req) + "</span></span>" +
        '<span class="g-v"' + (!passed && left < 0 ? ' style="color:var(--bad);"' : "") + ">" +
        (passed ? esc(g.doneDate) : left >= 0 ? left + "d" : (-left) + "d over") +
        "</span></div>";
    };

    return '<div class="view-enter">' + folio("Transcript") +

      // The seal. It is the page's whole claim, so it stays — at the size a
      // statement needs rather than the 36px-padded block it was.
      '<div class="card feature" style="text-align:center;">' +
      // The wordmark is --font-display, the system face since T-005 (it was
      // Libre Caslon, which shipped only 400 and 700). 700 is the title weight of
      // the iOS ramp (loop/design/brief.md §3), so the seal matches the headings.
      '<div style="font-family:var(--font-display); font-weight:700; font-size:1.35rem; letter-spacing:0.12em; text-transform:uppercase; color:var(--ink);">Brickford</div>' +
      '<div style="font-size:var(--fs-tiny); letter-spacing:0.16em; text-transform:uppercase; color:var(--ink-3); margin-top:2px;">Academic record</div>' +
      '<div class="mono" style="font-size:2.4rem; font-weight:600; color:var(--ink); margin-top:10px;">' + overall + "%</div>" +
      '<div class="pill gold" style="margin-top:6px;">' + stEn + (stGrade !== "—" ? " · Grade " + stGrade : "") + "</div></div>" +

      // The gate you are at, with the one control this page exists for.
      (ng
        ? '<div class="card one' + (daysBetween(todayISO(), ng.target) < 0 ? " urgent" : "") + '">' +
          '<div class="one-kind">' + RN("Gate " + ng.n) + " — " + esc(ng.label) +
          ' <span class="one-more">' + Math.max(0, daysBetween(todayISO(), ng.target)) + "d left</span></div>" +
          '<p class="one-hint">' + esc(ng.req) + "</p>" +
          '<div class="one-go" style="display:flex; gap:8px; flex-wrap:wrap;">' + gateBtn(ng) + "</div></div>"
        : '<div class="card one one-clear"><div class="one-kind">All gates passed</div>' +
          '<p class="one-hint">You are what you set out to become.</p></div>') +

      // No "Mastery" cell: the seal above states that number at 2.4rem, and no
      // "Mastered 0" — an absence, three lines under a 0% that already said so.
      (function () {
        const mastered = D.COURSES.filter(c => courseMastery(c) >= 85).length;
        const cells = [
          "<div><b>" + plan.filter(g => g.doneDate).length + " / " + plan.length + "</b><span>Gates passed</span></div>",
          "<div><b>" + counted.length + "</b><span>Courses counted</span></div>",
          mastered ? "<div><b>" + mastered + "</b><span>Mastered</span></div>" : "",
        ].filter(Boolean);
        return '<div class="onecounts">' + cells.join("") + "</div>";
      })() +

      '<h2 class="ghead">The five gates<span class="gh-meta">each from the last one passed</span></h2>' +
      '<div class="glist">' + plan.map(gateLine).join("") + "</div>" +

      // The buttons used to be a second copy of the same five gates, in a
      // different row shape, behind a fold. One list is enough: the fold now
      // holds only the controls, one per gate, named by number.
      '<details class="unit"><summary><span class="u-name">Mark a gate passed</span>' +
      '<span class="pill">honestly</span><span class="u-prog" style="width:100%;"></span></summary>' +
      '<div class="u-body"><p class="note" style="margin:0 0 10px;">Adaptive: pass one early and every later target moves earlier with it. Gates pass in order, and only the last one passed can be unmarked.</p>' +
      '<div class="row-actions" style="margin-top:0;">' +
      (ng ? '<button class="btn" data-gate="' + ng.n + '" data-gate-do="pass">Pass ' + ng.n + "</button>" : "") +
      (lastPassed ? '<button class="btn ghost" data-gate="' + lastPassed.n + '" data-gate-do="unmark">Unmark ' + lastPassed.n + "</button>" : "") +
      "</div></div></details>" +

      '<details class="unit"><summary><span class="u-name">Mastery, course by course</span>' +
      '<span class="pill">' + D.COURSES.length + "</span>" +
      '<span class="u-prog" style="width:' + overall + '%;"></span></summary><div class="u-body">' +
      '<div class="table-wrap"><table><thead><tr><th>Course</th><th style="width:34%;">Mastery</th><th>Best exam</th><th>Standing</th></tr></thead><tbody>' +
      D.COURSES.map(c => {
        const m = courseMastery(c);
        const q = c.quiz ? bestQuiz(c.quiz) : null;
        const [sEn] = standing(m);
        return "<tr><td><strong style='color:var(--accent);'>" + esc(c.code) + "</strong><div style='font-size:var(--fs-tiny); color:var(--ink-3);'>" + esc(c.title) + "</div></td>" +
          '<td><div class="bar"><i style="transform:scaleX(' + (m / 100) + ');"></i></div></td>' +
          "<td>" + (q != null ? q + "%" : "—") + "</td><td>" + m + "% · " + sEn + "</td></tr>";
      }).join("") + "</tbody></table></div></div></details>" +
      "</div>";
  };

  // ---- T-026c: the plan week as dates ----
  // Week w is study days (w-1)*6 .. w*6-1. Its dates run from the first of
  // them to the last, so the Saturday between Friday and Sunday is inside it
  // (a payment logged on a rest day still belongs to the week it sits in).
  function weekSpan(w) {
    return { from: dateForStudy((w - 1) * STUDY_WEEK), to: dateForStudy(w * STUDY_WEEK - 1) };
  }
  // ---- T-056 r2: the revision week (owner, 2026-10-23: "Keep Sunday") ----
  // Sunday is the seal-and-revision day whatever weekday the plan started on.
  // Revision week r is the study days Sunday..Friday before its Sunday, `sun`;
  // week 1 also takes the study days before the first Sunday, so with the
  // Friday start it is 16-23 Oct (days 1-7), revised Sun 25 Oct. These are
  // NOT plan weeks (weekNumber/weekSpan count from START_DATE, Fri-Thu since
  // reset seven): a seal names the days just worked, never a plan week still
  // running. A Sunday start revises its first week a week later, not that day.
  function firstSunday() { return addDaysISO(D.START_DATE, (7 - dowOf(D.START_DATE)) % 7); }
  function revisionWeek(r) {
    const sun = addDaysISO(firstSunday(), 7 * r);
    return { r, from: r === 1 ? D.START_DATE : addDaysISO(sun, -7), to: prevStudyDay(sun), sun };
  }
  // The revision week a date answers to: the first whose Sunday is on or after
  // it (on a revision Sunday, the week that Sunday seals).
  function revisionWeekOf(iso) { return Math.max(1, Math.ceil(daysBetween(firstSunday(), iso) / 7)); }
  // The Sundays that seal: every Sunday from the first revision Sunday on.
  function isSealDay(iso) { return dowOf(iso) === 0 && iso >= revisionWeek(1).sun; }
  // The lectures the plan as drawn puts in revision week r (no work-ahead
  // re-anchoring, so progress never changes it): distinct lectures, pseudo
  // blocks left out — what tools/revision-pdf.js prints for that week.
  function revisionLectures(r) {
    const { from, to } = revisionWeek(r), keys = new Set();
    planOnly = true;
    try {
      for (let iso = from; iso <= to; iso = addDaysISO(iso, 1))
        scheduledFor(iso).forEach(it => { if (!it.pseudo) keys.add(lessonKey(it.cid, it.ui, it.li)); });
    } finally { planOnly = false; }
    return keys.size;
  }
  // "16–23 Oct", or "26 Oct–1 Nov" across a month.
  function shortRange(a, b) {
    const d = iso => new Date(iso + "T00:00:00");
    return (a.slice(0, 7) === b.slice(0, 7) ? String(d(a).getDate()) : shortDay(a)) + "\u2013" + shortDay(b);
  }
  const shortDay = iso => { const d = new Date(iso + "T00:00:00");
    return d.getDate() + " " + d.toLocaleString("en-US", { month: "short" }); };
  const numText = v => (Math.round(v * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

  // T-026c: four numbers, two questions, one Seal. It was a form of five
  // captioned fields over a register table, so "what is all this about?" was
  // a fair question. The numbers the app already knows are counted here, at
  // render, and written nowhere (a render is a read). They reach storage only
  // through the Seal handler, which is unchanged and reads the same input ids
  // it always has, so a sealed week is the shape it always was:
  // { week, date, shipped, dsa, posts, revenue, notes }. DSA is the running
  // total, as that field always was (the dashboard draws it "over time").
  // T-080 PR 3: a week as a strip of seven days, Sunday to Saturday, ending the
  // day before `sun` (the Sunday that seals it). A read: dayStatus per date.
  function weekStripHTML(sun) {
    const word = { completed: "done", partial: "part done", missed: "missed", today: "today", upcoming: "ahead", rest: "rest", before: "before the start" };
    const today = todayISO();
    let out = "";
    for (let i = 0; i < 7; i++) {
      const iso = addDaysISO(sun, i - 7);
      const st = iso < D.START_DATE ? "before" : dayStatus(iso);
      const d = new Date(iso + "T00:00:00");
      out += '<li class="wk-d st-' + st + (iso === today ? " now" : "") + '" aria-label="' +
        esc(d.toLocaleString("en-US", { weekday: "long" }) + " " + d.getDate() + ", " + word[st]) + '">' +
        '<span class="wk-dw" aria-hidden="true">' + d.toLocaleString("en-US", { weekday: "narrow" }) + "</span>" +
        '<span class="wk-dn" aria-hidden="true">' + d.getDate() + "</span>" +
        '<span class="wk-dm" aria-hidden="true">' + (st === "completed" ? TICK : st === "rest" ? "\u2014" : "") + "</span></li>";
    }
    return '<ol class="wk-strip" aria-label="This week, day by day">' + out + "</ol>";
  }
  V.review = function () {
    // T-056 r2: the revision week, sealed on its Sunday. Its Saturday is in
    // it (a payment logged on the rest day belongs to the week just worked).
    const today = todayISO(), w = revisionWeekOf(today);
    const { from, sun } = revisionWeek(w);
    const inWeek = iso => typeof iso === "string" && iso >= from && iso < sun;
    // T-056 r3: a week sealed under an earlier start can carry the same
    // number; it is this week only if it was sealed on or after this week began.
    const sealed = S.weeks.find(x => +x.week === w && (x.date || "") >= from);
    const dsa = dsaCount();
    const proven = Object.values(S.lessons).filter(l => l && l.verified && inWeek(l.verifiedAt)).length;
    // BHD is counted from the Treasury ledger once it has any entry at all (a
    // week with none in it is a counted 0); with an empty ledger it is typed.
    const counted = S.treasury.entries.length > 0;
    const earned = Math.round(S.treasury.entries.filter(e => e && inWeek(e.date))
      .reduce((a, e) => a + (+e.amount || 0), 0) * 100) / 100;

    // --n is the number's length in characters: a long one (1,149.5 BHD) is
    // set smaller so it fits its tile at any width (style.css, .wk-tile b).
    const tile = (n, label, em) => '<div class="at-tile pf-tile wk-tile"><span class="at-days"><b style="--n:' + String(n).length + '">' + n + "</b>" +
      "<span>" + label + '</span><em class="wk-auto">' + em + "</em></span></div>";
    // The one you type: the whole tile is the label, so a tap anywhere on it
    // puts the cursor in the number.
    const edit = (id, label, step) => '<label class="at-tile pf-tile wk-tile wk-edit"><span class="at-days">' +
      '<input type="number" id="' + id + '" value="0" min="0" step="' + step + '" inputmode="decimal" aria-label="' + label + ' this week">' +
      "<span>" + label + '</span><em class="wk-hand">tap to edit</em></span></label>';

    const state = sealed ? "Sealed " + shortDay(sealed.date)
      : today >= sun ? "Ready to seal"
      : (() => { const n = daysBetween(today, sun);
          return "Opens " + new Date(sun + "T00:00:00").toLocaleString("en-US", { weekday: "long" }) + " " + shortDay(sun) +
            " · " + n + " day" + (n === 1 ? "" : "s"); })();

    // Past weeks, newest first. A card opens to its notes: a <details>, so
    // opening one is the browser's and stays in memory.
    const past = S.weeks.slice().sort((a, b) => (+b.week || 0) - (+a.week || 0));
    const card = x => {
      const n = +x.posts || 0;
      return '<details class="wk-card"><summary>' +
        '<span class="wk-h"><b>' + RN("Week " + esc(String(x.week))) + "</b><span>" + (x.date ? esc(shortDay(x.date)) : "") + "</span></span>" +
        (x.shipped ? '<span class="wk-s">' + esc(clipTitle(String(x.shipped), 60)) + "</span>"
          : '<span class="wk-s wk-fail">nothing shipped</span>') +
        // Each number keeps its unit on its line ("BHD" over "0" reads as two facts).
        '<span class="wk-m">DSA\u00a0' + (+x.dsa || 0) + " · " + n + "\u00a0post" + (n === 1 ? "" : "s") + " · " +
        esc(fmtBHD(+x.revenue || 0).replace(" ", "\u00a0")) + "</span>" +
        '</summary><p class="wk-notes">' + (x.notes ? esc(x.notes) : "No notes.") + "</p></details>";
    };
    // T-083 #14: nothing sealed yet is one line saying when the first can be.
    // (It was this week and the three after it as empty cards, under "Past weeks".)
    const firstOpens = new Date(sun + "T00:00:00").toLocaleString("en-US", { weekday: "long" }) + " " + shortDay(sun);

    return '<div class="view-enter"><div class="page-head"><h1>' + RN("Week " + w) + "</h1>" +
      '<div class="sub">Every Sunday: what shipped, what didn’t. Seal it in two minutes.</div></div>' +
      // T-080 PR 3: the week leads with its own days — the seven from this
      // revision week's Sunday to its Saturday, each marked the way the
      // calendar marks it (dayStatus), Saturday visibly rest — then the form.
      weekStripHTML(sun) +

      '<div class="at-tiles wk-tiles">' +
      // The running total, as the stored field has always been: said so.
      tile(dsa, "DSA solved", "all time · counted for you") +
      tile(proven, "lectures proven", "counted for you") +
      edit("rvPosts", "posts", "1") +
      (counted ? tile(numText(earned), "BHD earned", "from Treasury") : edit("rvRev", "BHD earned", "0.01")) +
      "</div>" +
      '<input type="hidden" id="rvDsa" value="' + dsa + '">' +
      (counted ? '<input type="hidden" id="rvRev" value="' + earned + '">' : "") +

      '<div class="card wk-q"><label class="field wk-ql" for="rvShipped">What did you ship?</label>' +
      '<input type="text" id="rvShipped" autocomplete="off" placeholder="a repo, a post, a delivery… or leave it empty"></div>' +
      '<div class="card wk-q"><label class="field wk-ql" for="rvNotes">What got in the way?</label>' +
      '<input type="text" id="rvNotes" autocomplete="off" placeholder="one line is enough"></div>' +

      '<div class="wk-foot"><span class="wk-state">' + esc(state) + "</span>" +
      // T-083 #4: filled only from the week's Sunday. Before it the press is
      // early: a tinted "Seal early" that asks first (wire, logWeek).
      (today < sun
        ? '<button class="btn ghost" data-act="logWeek">Seal early</button></div>'
        : '<button class="btn" data-act="logWeek">Seal the week</button></div>') +

      '<h2 class="ghead">Past weeks<span class="gh-meta">' + (past.length ? past.length + " sealed" : "none sealed yet") + "</span></h2>" +
      (past.length ? '<div class="wk-weeks">' + past.map(card).join("") + "</div>"
        : '<p class="shelf-empty wk-none">Sealed weeks appear here; the first opens ' + esc(firstOpens) + ".</p>") +
      "</div>";
  };

  V.calendar = function () {
    const start = S.settings.dailyStart || "08:00";
    const openGates = gatePlan().filter(g => !g.doneDate);
    const dailyLink = gcalUrl("Brickford — Deep Track",
      "Theory ~2h, Build ~1.5h, Drill ~10min, Publish ~30min. Open Today for today's exact plan.",
      { startDate: todayISO() > D.START_DATE ? todayISO() : D.START_DATE, durationMin: 300, recur: "FREQ=WEEKLY;BYDAY=" + ICS_STUDY_DAYS });
    const nextSunday = [addDaysISO(todayISO(), (7 - new Date(todayISO() + "T00:00:00").getDay()) % 7 || 7), revisionWeek(1).sun].sort()[1];
    const reviewLink = gcalUrl("Brickford — Weekly Review (seal the week)",
      "No shipped artifact = a failed week. Fill the row before the day ends.",
      { startDate: nextSunday, atTime: "18:00", durationMin: 30, recur: "FREQ=WEEKLY;BYDAY=SU" });

    return '<div class="view-enter">' + folio("Calendar") +

      monthGridHTML() +
      dayDetailHTML() +

      // Five stacked cards of settings and export sat under the calendar - a
      // start-time field, two Google Calendar links, the gate deadlines, an ICS
      // download, and a static block table. None of them answer "what is on
      // which day", which is the page's job; you touch them once and never
      // again. apple-design 6: the common path first, the rest one level deeper.
      '<details class="unit" style="margin-top:16px;"><summary>' +
      '<span class="u-name">Sync to your calendar app</span>' +
      // Was "5 gates open", which is true but has nothing to do with exporting
      // an .ics — the pill names what is behind the fold, not a number it found.
      '<span class="pill">.ics</span>' +
      '<span class="u-prog" style="width:0%;"></span></summary><div class="u-body">' +

      '<div style="display:flex; gap:10px; align-items:flex-end; max-width:280px;">' +
      '<div style="flex:1;"><label class="field" for="calStart">Deep Track start time</label>' +
      '<input type="text" id="calStart" value="' + esc(start) + '" placeholder="08:00" inputmode="numeric"></div>' +
      '<button class="btn ghost" data-act="saveCalStart">Save</button></div>' +

      '<div style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap;">' +
      '<a class="btn" href="' + dailyLink + '" target="_blank" rel="noopener">Deep Track \u2014 daily, ' + esc(start) + "\u2013" + esc(addMinutesClock(start, 300)) + ' \u2197</a>' +
      '<a class="btn ghost" href="' + reviewLink + '" target="_blank" rel="noopener">Weekly review \u2014 Sundays 18:00 \u2197</a>' +
      '<button class="btn ghost" data-act="downloadIcs">Download .ics</button></div>' +

      (openGates.length
        ? '<div class="glist" style="margin-top:14px;">' + openGates.map(g =>
            '<div class="grow"><span class="g-lead">' + RN(g.n) + "</span>" +
            '<span class="g-main"><span class="g-t">' + esc(g.label) + "</span>" +
            '<span class="g-s">' + g.target + "</span></span>" +
            '<a class="btn tiny" href="' + gcalUrl("Brickford Gate " + g.n + " \u2014 " + g.label, g.req, { allDay: true, startDate: g.target }) + '" target="_blank" rel="noopener">Add \u2197</a></div>'
          ).join("") + "</div>"
        : '<p class="note" style="margin-top:12px; color:var(--good);">All five gates passed \u2014 nothing left to schedule.</p>') +
      "</div></details></div>";
  };

  // The brief: the mechanic in one sentence, three to five rules, one drill of
  // ten minutes or less that leaves an artifact, and one check. Nothing longer
  // than the drill - reading about storytelling is not the subject.
  function drillHTML(key) {
    const d = (D.DRILLS || {})[key];
    if (!d) return "";
    const ICON = { written: "✎", recorded: "●", spoken: "❝" };
    return '<h2 class="ghead">The mechanic<span class="gh-meta">module ' + esc(d.module || "") +
      " · drill " + d.drill.minutes + "m · same day</span></h2>" +
      '<div class="card drill">' +
      '<p class="dr-mech">' + esc(d.mechanic) + "</p>" +
      '<ol class="dr-rules">' + d.rules.map(r => "<li>" + r + "</li>").join("") + "</ol>" +
      '<div class="dr-do"><div class="dr-tag">' + (ICON[d.drill.artifact] || "•") + " " +
      esc(d.drill.artifact) + " · " + d.drill.minutes + "m</div>" +
      "<p><strong>Do this today.</strong> " + esc(d.drill.do) + "</p>" +
      '<p class="dr-check"><strong>It worked if:</strong> ' + esc(d.check) + "</p></div>" +
      '<div class="row-actions"><a class="btn ghost" href="#/practice">Log it on the Practice page' + CHEV + '</a></div>' +
      "</div>";
  }

  // The page you land on to DO a rep, not to read about one.
  //
  // It was four stacked cards, 241 words of instruction and twelve input fields
  // all on screen at once - you had to read four paragraphs before you could do
  // a two-minute entry. apple-design 6: "strip the unnecessary so the core
  // purpose shines... show the common path first, advanced options one level
  // deeper." The common path is the single rep owed right now. Everything else
  // is one level deeper, behind the counts row or the history fold.
  const REP_FORM = {
    bank: () =>
      '<label class="field" for="bankWhat">What happened</label>' +
      '<input id="bankWhat" type="text" autocomplete="off" placeholder="a client asked what an embedding was">' +
      '<label class="field" for="bankWhy" style="margin-top:10px;">Why it stuck</label>' +
      '<input id="bankWhy" type="text" autocomplete="off" placeholder="he got it in 20 seconds">',
    story: () =>
      '<div class="grid cols-2">' +
      '<div><label class="field" for="repSecs">Seconds</label><input id="repSecs" type="number" min="1" max="600" inputmode="numeric"></div>' +
      '<div><label class="field" for="repTakes">Takes</label><input id="repTakes" type="number" min="1" max="50" inputmode="numeric"></div></div>' +
      '<label class="field" for="repWhich" style="margin-top:10px;">Which entry</label>' +
      '<input id="repWhich" type="text" autocomplete="off" placeholder="the napkin one">',
    humor: () =>
      [0, 1, 2, 3, 4].map(k =>
        '<input id="joke' + k + '" type="text" autocomplete="off" style="margin-top:' + (k ? "8px" : "0") +
        ';" aria-label="Attempt ' + (k + 1) + '" placeholder="' + (k + 1) + '"></input>').join("") +
      '<label class="field" for="jokeKeep" style="margin-top:10px;">Keeper (1\u20135, blank for none)</label>' +
      '<input id="jokeKeep" type="number" min="1" max="5" inputmode="numeric">',
    review: () =>
      '<label class="field" for="revNotes">What the four-week-old recording shows</label>' +
      '<textarea id="revNotes" rows="4"></textarea>',
  };
  const REP_ACT = { bank: "repBank", story: "repStory", humor: "repHumor", review: "repReview" };
  const REP_VERB = { bank: "Log it", story: "Log the rep", humor: "Log five", review: "Log the review" };

  // ---------- T-028: record yourself ----------
  // The owner: "the practice is not clear enough … an audio button where I can
  // record myself." The page is now a recorder. Three things it must never do:
  //   - save during a render. The tab, the recording in progress and "the
  //     microphone failed" live in memory; the list of recordings is READ from
  //     IndexedDB after the render (wire(), clipsPaint) and writes nothing;
  //   - put audio in localStorage or the sync payload. A clip is a Blob in
  //     IndexedDB (database brickford_audio, store clips, key <date>-<n>) on
  //     the device that made it. What syncs is the rep, exactly as the hand
  //     form logs it (logRep below), so streaks and counts keep working;
  //   - break when there is no microphone. No getUserMedia, no MediaRecorder,
  //     no IndexedDB, or a refused prompt: one line, and the form by hand.
  const REC_LIMIT = 90;                       // seconds: the story rep's cap
  const AUDIO_DB = "brickford_audio", AUDIO_STORE = "clips";
  let practiceTab = null;                     // "story" | "humor" | "bank"; null = what is due
  let rec = null;                             // the recording in progress, in memory
  let micMissing = false;                     // this page load's microphone failed
  const clipURLs = [];                        // object URLs the list made, revoked on its next fill
  // The cap, or a shorter one a test sets (window.__recLimit, read only when defined).
  const recLimit = () => (typeof window.__recLimit === "number" && window.__recLimit > 0 ? window.__recLimit : REC_LIMIT);
  const recSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && window.indexedDB);
  // "Tue 20 Oct": the weekday, the day, the month — in the reader's own calendar.
  const recDay = iso => { const d = new Date(iso + "T00:00:00");
    return d.toLocaleString("en-US", { weekday: "short" }) + " " + d.getDate() + " " + d.toLocaleString("en-US", { month: "short" }); };
  const recSecs = r => Math.max(0, (performance.now() - r.t0) / 1000);

  // ---- IndexedDB: the clips, on this device only ----
  // A database left without its store (another open at version 1 before
  // ours ran) is upgraded once more rather than failing every read.
  function audioDB(version) {
    return new Promise((res, rej) => {
      const q = version ? indexedDB.open(AUDIO_DB, version) : indexedDB.open(AUDIO_DB);
      q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains(AUDIO_STORE)) q.result.createObjectStore(AUDIO_STORE); };
      q.onerror = () => rej(q.error);
      q.onsuccess = () => {
        const db = q.result;
        if (db.objectStoreNames.contains(AUDIO_STORE)) return res(db);
        const v = db.version + 1;
        db.close();
        audioDB(v).then(res, rej);
      };
    });
  }
  function clipTx(mode, fn) {
    return audioDB().then(db => new Promise((res, rej) => {
      const t = db.transaction(AUDIO_STORE, mode);
      let out;
      fn(t.objectStore(AUDIO_STORE), v => { out = v; });
      t.oncomplete = () => { db.close(); res(out); };
      t.onerror = t.onabort = () => { db.close(); rej(t.error); };
    }));
  }
  // Every clip as { key, n, date, seconds, kind, title, blob }, newest first.
  const clipList = () => clipTx("readonly", (st, done) => {
    const out = [];
    st.openCursor().onsuccess = e => {
      const c = e.target.result;
      if (!c) return done(out.sort((a, b) => (a.date === b.date ? b.n - a.n : a.date < b.date ? 1 : -1)));
      out.push(Object.assign({ key: c.key, n: +String(c.key).split("-").pop() || 0 }, c.value));
      c.continue();
    };
  });
  // Stored under <date>-<n>, n one more than the day's last.
  const clipAdd = clip => clipTx("readwrite", (st, done) => {
    st.getAllKeys(IDBKeyRange.bound(clip.date + "-", clip.date + "-\uffff")).onsuccess = e => {
      const n = e.target.result.reduce((m, k) => Math.max(m, +String(k).split("-").pop() || 0), 0) + 1;
      const key = clip.date + "-" + n;
      st.put(clip, key).onsuccess = () => done(key);
    };
  });
  const clipRename = (key, title) => clipTx("readwrite", st => {
    const g = st.get(key);
    g.onsuccess = () => { if (g.result) st.put(Object.assign({}, g.result, { title: title }), key); };
  });
  const clipDelete = key => clipTx("readwrite", st => { st.delete(key); });
  // T-046: one clip, and fields merged onto it (the transcript, the upload's
  // sha) in one transaction, so a rename in between is not lost. A deleted
  // clip stays deleted. clipPut keeps a clip pulled from the private repo,
  // and never over one this device already has under that key.
  const clipGet = key => clipTx("readonly", (st, done) => { const g = st.get(key); g.onsuccess = () => done(g.result || null); });
  const clipPatch = (key, fields) => clipTx("readwrite", st => {
    const g = st.get(key);
    g.onsuccess = () => { if (g.result) st.put(Object.assign({}, g.result, fields), key); };
  });
  const clipPut = (key, clip) => clipTx("readwrite", (st, done) => {
    const g = st.get(key);
    g.onsuccess = () => { if (g.result) return done(false); st.put(clip, key).onsuccess = () => done(true); };
  });

  // ---- the recorder ----
  // Its life, in memory: `rec` is { kind, starting } while the microphone
  // prompt is open, then { kind, stream, mr, … } while recording, and null
  // again once the clip is finished. Every way a recording ends — a press,
  // the cap, leaving the page, switching tab, the recorder stopping on its
  // own (the track ended, the device went away, an error) — comes through
  // recFinish, exactly once (T-028 review 1).
  const REC_MIN = 1;                          // seconds: under this there is no rep to log
  async function recStart(kind) {
    if (rec) return;
    if (!recSupported()) return micGone();
    const pending = rec = { kind: kind, starting: true };
    recPaint();
    let stream, mr;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      if (rec !== pending) return;            // cancelled while the prompt was open
      rec = null;
      return micGone();
    }
    // The prompt may have been open for a while. If the reader pressed again,
    // left the page or picked another tab meanwhile, this start is cancelled:
    // the microphone is released and nothing is recorded.
    const b = $("#view .pr-rec");
    if (rec !== pending || route() !== "/practice" || !b || b.dataset.kind !== kind) {
      stream.getTracks().forEach(t => t.stop());
      if (rec === pending) rec = null;
      recPaint();
      bgReplay();
      return;
    }
    try { mr = new MediaRecorder(stream); }
    catch (e) {
      stream.getTracks().forEach(t => t.stop());
      rec = null;
      return micGone();
    }
    const r = rec = { kind: kind, stream: stream, mr: mr, chunks: [], t0: performance.now(), date: todayISO(), limit: recLimit() };
    mr.ondataavailable = e => { if (e.data && e.data.size) r.chunks.push(e.data); };
    // A recorder that stops by itself still finishes the clip: onstop fires
    // whether recStop asked for it or the track ended underneath it.
    mr.onstop = () => recFinish(r);
    mr.onerror = () => { if (mr.state === "inactive") recFinish(r); else { try { mr.stop(); } catch (x) { recFinish(r); } } };
    // start() can throw (a recorder in a bad state, an unsupported stream):
    // release the microphone and fall back to the hand form, as a refused
    // prompt does (review 2) — never a button stuck on "Starting…".
    try { mr.start(); }
    catch (e) {
      stream.getTracks().forEach(t => t.stop());
      if (rec === r) rec = null;
      return micGone();
    }
    r.tick = setInterval(() => { if (recSecs(r) >= r.limit) recStop(); else recPaint(); }, 200);
    recPaint();
  }
  // A press, the cap, leaving, a tab: ask the recorder to stop. A start still
  // waiting on the prompt is cancelled instead.
  function recStop() {
    const r = rec;
    if (!r) return;
    if (!r.mr) { rec = null; recPaint(); bgReplay(); return; }
    if (r.stopped) return;
    recMark(r);
    if (r.mr.state !== "inactive") { try { r.mr.stop(); return; } catch (e) { /* finish below */ } }
    recFinish(r);
  }
  function recMark(r) {
    if (r.stopped) return;
    r.stopped = true;
    r.focused = !!document.activeElement && document.activeElement.classList.contains("pr-rec");
    clearInterval(r.tick);
    r.elapsed = Math.min(r.limit, recSecs(r));
  }
  function recFinish(r) {
    if (r.finished) return;
    r.finished = true;
    recMark(r);
    r.stream.getTracks().forEach(t => t.stop());
    recSaved(r);
  }
  // On stop: the Blob to IndexedDB, then the rep through the form's own path.
  // Under a second, or no audio at all, is not a rep: nothing is kept and
  // nothing is logged (the forms' rule — a rep must carry a payload).
  async function recSaved(r) {
    if (rec === r) rec = null;
    const blob = new Blob(r.chunks, { type: r.mr.mimeType || (r.chunks[0] && r.chunks[0].type) || "audio/webm" });
    // On this page, a foreground render (it also brings in any repaint that
    // was deferred while recording); anywhere else, the deferred one, if any.
    const after = () => { if (route() === "/practice") render({ after: () => { const b = $("#view .pr-rec"); if (b && r.focused) b.focus(); } }); else bgReplay(); };
    if (!(r.elapsed >= REC_MIN) || !r.chunks.length || !blob.size) {
      after();
      toast("Under a second — nothing kept. Hold it and talk.");
      return;
    }
    r.seconds = Math.max(REC_MIN, Math.round(r.elapsed));
    const title = (r.kind === "humor" ? "Humour" : "Story") + " · " + recDay(r.date);
    let kept = true, key = null;
    try { key = await clipAdd({ date: r.date, seconds: r.seconds, kind: r.kind, title: title, blob: blob }); }
    catch (e) { kept = false; }
    const iso = r.date;
    let msg;
    if (isRestDay(iso) && iso >= D.START_DATE) {
      msg = (kept ? "Kept on this device. " : "") + REST_NAME + " is a rest day — nothing logged.";
    } else if (r.kind === "humor") {
      const val = id => { const el = $("#" + id); return el ? el.value.trim() : ""; };
      const k = +val("jokeKeep") || 0;
      logRep("humor", { date: iso, attempts: [0, 1, 2, 3, 4].map(i => val("joke" + i)), keeper: k >= 1 && k <= 5 ? k : 0, seconds: r.seconds },
        { date: iso, keeper: k >= 1 && k <= 5 ? k : 0 });
      msg = "Logged, " + clockLabel(r.seconds) + " recorded.";
    } else {
      logRep("story", { date: iso, seconds: r.seconds, takes: 1, from: title }, { date: iso, seconds: r.seconds });
      msg = r.seconds <= 90 ? "Logged, and inside 90s." : "Logged — " + r.seconds + "s. The cap is 90.";
    }
    if (!(isRestDay(iso) && iso >= D.START_DATE)) save();
    if (!kept) msg = "Could not keep the recording on this device. " + msg;
    // T-046: a kept clip goes to the private repo, and on the desktop it is
    // offered for transcription (asked first, run if this device said yes,
    // left alone after Not now). This is the end of a recording (an event),
    // never a render.
    if (kept && key) { audioUpload(key); if (txDesktop()) txRequest(key); }
    // The reader pressed stop (or the cap did, on this page): a foreground
    // render, as the form's Log does. Anywhere else, the save is enough.
    after();
    toast(msg);
  }
  // Leaving the page stops the recording (and keeps it), as leaving a
  // recorder does, and cancels a start still waiting on the prompt: the
  // microphone is not left open behind another page. Registered before the
  // router's own listener, so it runs first.
  window.addEventListener("hashchange", () => { if (rec && route() !== "/practice") recStop(); });
  function micGone() {
    micMissing = true;
    bgReplay();
    const pane = $("#view .pr-pane");
    if (!pane) return;
    paintPane(pane);
    const f = $("input", pane);
    if (f) f.focus();
  }
  function recToggle(kind) { if (rec) recStop(); else recStart(kind); }
  // What the button shows for `kind`: "rec" recording, "wait" the prompt is
  // open, "" idle.
  const recMode = kind => (!rec || rec.kind !== kind ? "" : rec.mr ? (rec.stopped ? "" : "rec") : "wait");
  const recLabel = m => (m === "rec" ? "Stop recording" : m === "wait" ? "Starting the microphone — press to cancel" : "Start recording");
  const recTime = m => (m === "wait" ? "Starting…" : clockLabel(m === "rec" ? Math.floor(recSecs(rec)) : 0) + " / " + clockLabel(m === "rec" ? rec.limit : recLimit()));
  // The button and the timer, changed in place: no render while recording.
  function recPaint() {
    if (rec && rec.mr && !rec.stopped && route() !== "/practice") return recStop();
    const b = $("#view .pr-rec"), t = $("#view .pr-time");
    if (!b) return;
    const m = recMode(b.dataset.kind);
    b.classList.toggle("on", m === "rec");
    b.classList.toggle("wait", m === "wait");
    b.setAttribute("aria-pressed", String(m === "rec"));
    b.setAttribute("aria-busy", String(m === "wait"));
    b.setAttribute("aria-label", recLabel(m));
    if (t) t.textContent = recTime(m);
  }

  const PR_TABS = [["story", "Story"], ["humor", "Humour"], ["bank", "Story bank"]];
  // The kind owed today, the recorded ones first; nothing owed is Story.
  function practiceDefault() {
    const due = repsDue().map(d => d.kind);
    return ["story", "humor", "bank"].find(k => due.includes(k)) || "story";
  }
  function recorderHTML(kind, prompt, hint) {
    const m = recMode(kind);
    return '<div class="card pr-card">' +
      '<div class="pr-prompt">' + prompt + "</div>" +
      '<p class="pr-hint">' + hint + "</p>" +
      '<button type="button" class="pr-rec' + (m === "rec" ? " on" : m === "wait" ? " wait" : "") + '" data-act="recToggle" data-kind="' + kind +
      '" aria-pressed="' + (m === "rec") + '" aria-busy="' + (m === "wait") + '" aria-label="' + recLabel(m) + '">' +
      '<span class="pr-dot" aria-hidden="true"></span></button>' +
      '<div class="pr-time">' + recTime(m) + "</div></div>";
  }
  // A rest day owes nothing, so a form whose Log can only refuse is not drawn:
  // the line says so instead. Recording is still there.
  const practiceResting = () => isRestDay(todayISO()) && todayISO() >= D.START_DATE;
  const restLine = '<p class="pr-rest">Nothing owed today.</p>';
  function fallbackHTML(prompt, hint, form, act, verb) {
    return '<div class="card pr-card pr-hand">' +
      '<div class="pr-prompt">' + prompt + "</div>" +
      '<p class="pr-hint">' + hint + "</p>" +
      '<p class="pr-nomic">Microphone not available, so log it by hand</p>' +
      (practiceResting() ? restLine
        : '<div class="pr-form">' + form + "</div>" +
          '<button class="btn lg one-go" data-act="' + act + '">' + verb + "</button>") + "</div>";
  }
  function paneHTML(tab) {
    const hand = micMissing || !recSupported();
    if (tab === "bank")
      return '<div class="card pr-card pr-hand"><div class="pr-prompt">What happened today</div>' +
        '<p class="pr-hint">One real thing, two lines.</p>' +
        (practiceResting() ? restLine
          : '<div class="pr-form">' + REP_FORM.bank() + "</div>" +
            '<button class="btn lg one-go" data-act="repBank">' + REP_VERB.bank + "</button>") + "</div>";
    if (tab === "humor")
      return hand
        ? fallbackHTML("Five attempts at one joke", "Most will be bad. Volume is the mechanic.", REP_FORM.humor(), "repHumor", REP_VERB.humor)
        : recorderHTML("humor", "Five attempts at one joke", "Most will be bad. Volume is the mechanic.") +
          (practiceResting() ? ""
            : '<details class="unit pr-write"><summary><span class="u-name">Write the five down instead</span></summary>' +
              '<div class="u-body"><div class="pr-form">' + REP_FORM.humor() + "</div>" +
              '<button class="btn lg one-go" data-act="repHumor">' + REP_VERB.humor + "</button></div></details>");
    return hand
      ? fallbackHTML("Tell one story from this week", "Under 90 seconds. Beginning, turn, ending.", REP_FORM.story(), "repStory", REP_VERB.story)
      : recorderHTML("story", "Tell one story from this week", "Under 90 seconds. Beginning, turn, ending.");
  }
  function paintPane(pane) {
    pane.innerHTML = paneHTML(practiceTab || practiceDefault());
    wire(pane, route());
  }

  // ---- the list: read from IndexedDB after the render, never during it ----
  const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5 L12.5 8 L5 12.5 Z" fill="currentColor"/></svg>';
  const ICON_DL = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5 V12.5 M6 9 L10 13 L14 9 M4 16.5 H16"/></svg>';
  const ICON_DEL = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6 H16 M8 6 V4 H12 V6 M6 6 L7 16.5 H13 L14 6"/></svg>';
  const clipExt = type => (/ogg/.test(type) ? ".ogg" : /mp4|aac|m4a/.test(type) ? ".m4a" : /wav/.test(type) ? ".wav" : ".webm");
  function clipsPaint() {
    const host = $("#view #prClips");
    if (!host) return;
    // A refill (after a delete) can take away the clip that was holding the
    // page, so a deferred repaint is offered its turn here too.
    const done = html => { if (host.isConnected) { host.innerHTML = html; host.setAttribute("aria-busy", "false"); wireClips(host); bgReplay(); } };
    if (!window.indexedDB) return done('<p class="pr-empty">This browser cannot keep recordings.</p>');
    clipList().then(list => {
      while (clipURLs.length) URL.revokeObjectURL(clipURLs.pop());
      // T-046: what the transcript UI reads — never the Blob.
      txClips.clear();
      list.forEach(c => txClips.set(c.key, { key: c.key, seconds: c.seconds, transcript: c.transcript || null, remote: !!c.remote }));
      // T-080 PR 3: the second sentence only shows while a record button is on screen (CSS, .pr-empty-rec).
      if (!list.length) return done('<p class="pr-empty">Nothing recorded yet.<span class="pr-empty-rec"> Press the red button and talk.</span></p>');
      done('<div id="prTxAsk">' + txAskNow() + '</div><div class="pr-list">' + list.map(c => {
        const url = c.blob ? URL.createObjectURL(c.blob) : "";
        if (url) clipURLs.push(url);
        const t = esc(c.title || "Recording");
        return '<div class="pr-clip" data-clip="' + esc(c.key) + '" data-url="' + url + '">' +
          '<button type="button" class="pr-play" data-clip-play aria-label="Play ' + t + '">' + ICON_PLAY + "</button>" +
          '<span class="pr-main"><input class="pr-name" type="text" maxlength="80" autocomplete="off" value="' + t + '" aria-label="Title of the recording from ' + esc(recDay(c.date)) + '">' +
          '<span class="pr-meta">' + esc(recDay(c.date)) + " · " + clockLabel(c.seconds || 0) + "</span></span>" +
          '<span class="pr-wave" aria-hidden="true"></span>' +
          '<span class="pr-acts">' + (url ? '<a class="pr-ic" href="' + url + '" download="' + esc((c.title || "recording").replace(/[\\/:*?"<>|]+/g, "-")) + clipExt(c.blob.type) + '" aria-label="Download ' + t + '">' + ICON_DL + "</a>" : "") +
          '<button type="button" class="pr-ic" data-clip-del aria-label="Delete ' + t + '">' + ICON_DEL + "</button></span>" +
          '<div class="pr-player"></div>' +
          '<div class="pr-txrow">' + txRowHTML(txClips.get(c.key)) + "</div></div>";
      }).join("") + '</div><div id="prUp">' + upNow() + '</div><div id="prTxOff">' + txOffNow() + "</div>");
    }, () => done('<p class="pr-empty">This browser cannot keep recordings.</p>'));
  }
  function wireClips(host) {
    // T-046: the transcription controls are delegated from the list, so a row
    // repainted in place (progress, a finished transcript) needs no rewiring.
    host.onclick = txClick;
    if (!host.dataset.txWired) {
      host.dataset.txWired = "1";
      // An open transcript stays open through the next fill of the list.
      host.addEventListener("toggle", e => {
        const d = e.target, row = d.closest && d.matches("details.pr-tx") && d.closest(".pr-clip");
        if (row) { if (d.open) txOpen.add(row.dataset.clip); else txOpen.delete(row.dataset.clip); }
      }, true);
    }
    $$(".pr-clip", host).forEach(row => {
      const key = row.dataset.clip;
      $("[data-clip-play]", row).onclick = () => {
        let a = $("audio", row);
        if (!a) {
          a = document.createElement("audio");
          a.controls = true;
          a.preload = "auto";
          a.src = row.dataset.url;
          // Played to the end, the clip no longer holds the page: a repaint
          // deferred while it played runs now (review 2).
          a.addEventListener("ended", bgReplay);
          $(".pr-player", row).appendChild(a);
        }
        if (a.paused) { const p = a.play(); if (p && p.catch) p.catch(() => {}); } else a.pause();
      };
      const name = $(".pr-name", row);
      const keep = () => {
        const v = name.value.trim();
        if (!v) { name.value = name.defaultValue; return; }
        if (v === name.defaultValue) return;
        name.defaultValue = v;
        clipRename(key, v).catch(() => toast("Could not rename it."));
      };
      name.onchange = keep;
      name.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); keep(); name.blur(); } };
      $("[data-clip-del]", row).onclick = () => {
        // T-046: a clip that reached the private repo has a copy there, and
        // the desktop's pull must not bring back what was deleted here.
        const up = !!(txClips.get(key) || {}).remote;
        if (!confirm("Delete “" + name.value + "”?\n\n" + (up ? "It is deleted from this device; its copy in brickford-private stays."
          : "It is kept only on this device, so it cannot be brought back.") + " The rep stays logged.")) return;
        if (up) audioForget(key);
        clipDelete(key).then(clipsPaint, () => toast("Could not delete it."));
      };
    });
  }

  // ---------- T-046: the audio, in the private repo ----------
  // loop/specs/T-046-transcripts-v2/spec.md (the owner, 15 Nov: "Do this"):
  // record on the phone, transcribe on the laptop. A kept clip is uploaded to
  // SYNC_REPO (the private repo; never the public one) at
  // audio/<clip key><ext>, through the Contents API with the sync token, and
  // its record gets remote: { sha, at }. What must hold:
  //   - an upload is a write, so it never starts from a render: only from a
  //     clip being kept (recSaved) and from the Practice page being opened
  //     (practiceOpen, the route arriving), once per clip per open. A failure
  //     is not retried on a timer: it waits for the next open, and the list
  //     says so in one muted line (memory only, nothing stored);
  //   - the audio never enters localStorage, the sync payload or the chain;
  //   - on the desktop (txDesktop) the same open lists audio/ and brings down
  //     the clips this device lacks, into the same IndexedDB store, in the
  //     same record shape, so they can be transcribed here.
  // No token: nothing is tried, nothing is said (this device does not sync).
  const AUDIO_FAIL = "Audio stays on this device until your token can reach brickford-private";
  const AUDIO_TYPE = { ".webm": "audio/webm", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".wav": "audio/wav" };
  // The file a clip is kept as, in the private repo (the Flutter app builds the same path).
  function audioPath(key, type) { return "audio/" + key + clipExt(type || ""); }
  const upFailed = new Set();   // keys whose upload failed since the last open: memory only
  const upBusy = new Set();
  function ghAudio(method, file, body, raw) {
    const url = "https://api.github.com/repos/" + SYNC_REPO + "/contents/" + (file || "audio");
    return fetch(method === "GET" ? url + "?ref=main" : url, {
      method: method,
      headers: { Authorization: "Bearer " + ghToken(), Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  const blob64 = blob => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).slice(String(r.result).indexOf(",") + 1));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  const upNow = () => (upFailed.size ? '<p class="pr-upfail" role="status">' + AUDIO_FAIL + "</p>" : "");
  function upPaint() { const el = $("#view #prClips #prUp"); if (el) el.innerHTML = upNow(); }
  async function audioUpload(key) {
    if (!ghToken() || upBusy.has(key)) return;
    upBusy.add(key);
    let sha = null;
    try {
      const c = await clipGet(key);
      if (!c || !c.blob || c.remote) { upBusy.delete(key); return; }
      const file = audioPath(key, c.blob.type);
      const r = await ghAudio("PUT", file, { message: "audio: " + key + " from " + S.settings.deviceId, content: await blob64(c.blob) });
      if (r.ok) sha = ((await r.json()).content || {}).sha || null;
      else if (r.status === 422) {
        // Already there (a reply lost on the way back): the same clip if it is the same size.
        const g = await ghAudio("GET", file);
        const j = g.ok ? await g.json() : {};
        if (j.sha && +j.size === c.blob.size) sha = j.sha;
      }
      if (sha) await clipPatch(key, { remote: { sha: sha, at: new Date().toISOString() } });
    } catch (e) { sha = null; }
    upBusy.delete(key);
    const t = txClips.get(key);
    if (sha) { upFailed.delete(key); if (t) t.remote = true; } else upFailed.add(key);
    upPaint();
  }
  // Deleted here, kept there: the pull on this device leaves it alone. A
  // device setting, stored quietly (a press, and nothing about it syncs).
  function audioForget(key) {
    const gone = Array.isArray(S.settings.audioGone) ? S.settings.audioGone : (S.settings.audioGone = []);
    if (!gone.includes(key)) gone.push(key);
    syncQuiet++; save(); syncQuiet--;
  }
  // The Practice page was opened: every clip not yet uploaded is tried once,
  // in turn; then, on the desktop, what the repo has and this device lacks.
  function audioOpen() {
    if (route() !== "/practice" || !ghToken() || !window.indexedDB) return;
    upFailed.clear();
    clipList().then(list => list.filter(c => c.blob && !c.remote)
      .reduce((p, c) => p.then(() => audioUpload(c.key)), Promise.resolve())
      .then(() => (txDesktop() ? audioPull() : null)), () => {});
  }
  async function audioPull() {
    let files;
    try {
      const r = await ghAudio("GET");
      if (!r.ok) return;
      files = await r.json();
    } catch (e) { return; }
    if (!Array.isArray(files)) return;          // no audio/ yet, or not a listing
    const have = new Set((await clipList().catch(() => [])).map(c => c.key));
    const gone = new Set(Array.isArray(S.settings.audioGone) ? S.settings.audioGone : []);
    let added = 0;
    for (const f of files) {
      const m = /^(\d{4}-\d{2}-\d{2})-(\d+)(\.webm|\.ogg|\.m4a|\.wav)$/.exec((f && f.name) || "");
      if (!m) continue;
      const key = m[1] + "-" + m[2];
      if (have.has(key) || gone.has(key)) continue;
      try {
        const g = await ghAudio("GET", "audio/" + f.name, null, true);
        if (!g.ok) continue;
        const blob = new Blob([await g.arrayBuffer()], { type: AUDIO_TYPE[m[3]] });
        if (!blob.size) continue;
        const meta = await audioMeta(m[1], blob);
        if (await clipPut(key, Object.assign(meta, { blob: blob, remote: { sha: f.sha || null, at: new Date().toISOString() } }))) added++;
      } catch (e) { /* this one stays in the repo; the next open tries again */ }
    }
    // The list again, so they show with Transcribe; not over a clip playing.
    if (added && route() === "/practice" && !mediaBusy()) clipsPaint();
  }
  // A pulled clip's record: the date from its key, the seconds from the audio,
  // the kind and title from the synced rep of that day nearest those seconds
  // (a story rep carries its title as `from`), else a Story of that day.
  async function audioMeta(date, blob) {
    let secs = 0;
    try {
      const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      secs = (await new AC(1, 16000, 16000).decodeAudioData(await blob.arrayBuffer())).duration || 0;
    } catch (e) { secs = 0; }
    const reps = (S.reps.story || []).filter(e => e.date === date).map(e => ({ kind: "story", seconds: +e.seconds || 0, title: e.from }))
      .concat((S.reps.humor || []).filter(e => e.date === date && e.seconds).map(e => ({ kind: "humor", seconds: +e.seconds || 0 })));
    reps.sort((a, b) => Math.abs(a.seconds - secs) - Math.abs(b.seconds - secs));
    const rep = reps[0] && (!secs || Math.abs(reps[0].seconds - secs) <= 2) ? reps[0] : null;
    const kind = rep ? rep.kind : "story";
    return { date: date, seconds: Math.max(REC_MIN, rep && rep.seconds ? rep.seconds : Math.round(secs)), kind: kind,
      title: rep && rep.title ? rep.title : (kind === "humor" ? "Humour" : "Story") + " · " + recDay(date) };
  }

  // ---------- T-046: the story, transcribed on the desktop ----------
  // The owner, 2026-10-14: "make sure… the audio recorder is recording the
  // stories as audio and transcribing them as text too"; amended 2026-10-23
  // and 2026-11-15: on the laptop only. Whisper runs in a module Web Worker
  // (js/transcribe-worker.js) after a one-time download the reader agrees to,
  // and the audio never leaves the reader's devices and private repo. What
  // must hold:
  //   - the desktop only (txDesktop: a fine pointer and >= 1024px). A phone
  //     never draws Transcribe or the question, never makes a Worker and
  //     never imports the library;
  //   - consent first. No worker exists and nothing is imported or downloaded
  //     until Download is pressed once on this device. The answer is
  //     settings.transcribe ("on" / "off"), which is per device: syncPayload
  //     sends only theme, dailyStart and streakFrom from settings;
  //   - the transcript lives on the clip's IndexedDB record — { text, chunks,
  //     model, at } — and nowhere else: not localStorage, not the sync
  //     payload, not the chain, not the private repo;
  //   - a render is a read. A transcription starts from a press (Transcribe,
  //     Download) or from a clip being kept (recSaved), never from a render;
  //     V.practice and clipsPaint only draw what memory and IndexedDB hold;
  //   - every failure is one muted line on the row, and the recording stays.
  // The pins: verify-content holds TX_REVISION to the 40-hex commit and
  // TX_MODEL_MB to the summed file sizes recorded in the spec's
  // verification/notes.md (read from huggingface.co on 2026-11-15).
  const TX_LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0";
  const TX_MODEL = "onnx-community/whisper-large-v3-turbo";
  const TX_REVISION = "360ebcde2559d60bb474678be3c1de9ef347d01a";
  const TX_MODEL_MB = 1115;
  const TX_WORKER = "js/transcribe-worker.js?v=20270101c";
  const TX_MSG = {
    unsupported: "This browser cannot run the speech model, so this one stays audio only.",
    download: "Could not download the speech model. The recording is kept.",
    memory: "Not enough memory to transcribe this one. The recording is kept.",
    silence: "No speech found in this recording.",
    unreadable: "Could not read the audio of this one. The recording is kept.",
    failed: "Could not transcribe this one. The recording is kept.",
  };
  const txClips = new Map();   // key -> { key, seconds, transcript, remote }, as the list last read them
  const txState = {};          // key -> { phase: "wait" | "load" | "run" | "fail", pct, msg }: memory only
  const txOpen = new Set();    // keys whose transcript is open
  const txQueue = [];
  let txAsk = null;            // the clip the consent question is for
  let txBusy = null, txWorker = null, txLoaded = false;
  const txSetting = () => S.settings.transcribe;
  // The laptop: a mouse or trackpad, and a window at least 1024px wide.
  const txDesktop = () => !!(window.matchMedia && matchMedia("(pointer: fine)").matches) && window.innerWidth >= 1024;
  const txSupported = () => typeof Worker === "function" && typeof WebAssembly === "object" && !!(window.OfflineAudioContext || window.webkitOfflineAudioContext);
  // A press, not a render: stored quietly, because it does not sync.
  function txSet(v) {
    if (v) S.settings.transcribe = v; else delete S.settings.transcribe;
    syncQuiet++; save(); syncQuiet--;
  }

  // ---- fillers ----
  // Deterministic: a list and five context rules, no model. Each entry is the
  // words it matches (lower case) and when they count:
  //   always — every time: um, uh, er, ah, basically, actually, literally,
  //            so yeah;
  //   comma  — "like", only when a comma follows it: "it was, like, huge" and
  //            "Like, I don't know" count; "I like it", "looks like rain" and
  //            "things like that" do not. Whisper writes a filler "like" with
  //            commas round it; one it leaves bare is missed, which is better
  //            than striking a real verb;
  //   loose  — "you know", "I mean", only when punctuation follows, so they
  //            take no object: "you know, the napkin" counts; "you know him",
  //            "I mean it" do not;
  //   nodet  — "kind of", "sort of", not straight after a determiner: "I kind
  //            of froze" counts; "a kind of map", "what sort of person" do not;
  //   start  — "okay so", only at the start of a sentence or after a comma:
  //            "Okay so we tried again" counts; "it's okay so far" does not;
  //   tag    — "right?" after a comma: "it's hard, right?" counts; "is that
  //            right?" and "turn right" do not.
  // "So" alone is never a filler: it is how a story moves on. Only "so yeah"
  // (always) and "okay so" (start) are. The two-word entries come first, so a
  // phrase wins over its own words.
  const FILLERS = [
    { w: "you know", when: "loose" }, { w: "i mean", when: "loose", label: "I mean" },
    { w: "kind of", when: "nodet" }, { w: "sort of", when: "nodet" },
    { w: "so yeah", when: "always" }, { w: "okay so", when: "start" }, { w: "ok so", when: "start", label: "okay so" },
    { w: "um", when: "always" }, { w: "uh", when: "always" }, { w: "er", when: "always" }, { w: "ah", when: "always" },
    { w: "basically", when: "always" }, { w: "actually", when: "always" }, { w: "literally", when: "always" },
    { w: "like", when: "comma" }, { w: "right", when: "tag", label: "right?" },
  ];
  const TX_DET = new Set("a an the this that these those what which whatever any some every each one no same another my your his her our their its".split(" "));
  // { marks: [{ s, e, label }], counts: [[label, n]] in reading order, total, words }
  function txFillers(text) {
    const words = [], re = /[A-Za-z0-9]+(?:['’][A-Za-z]+)*(?:-[A-Za-z0-9]+)*/g;
    for (let m; (m = re.exec(text));) words.push({ w: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length });
    const gap = i => text.slice(i ? words[i - 1].e : 0, words[i].s);
    const next = i => (/^\s*(\S?)/.exec(text.slice(words[i].e, i + 1 < words.length ? words[i + 1].s : text.length)) || [])[1] || "";
    const marks = [], counts = new Map();
    for (let i = 0; i < words.length; i++) {
      for (const f of FILLERS) {
        const parts = f.w.split(" "), last = i + parts.length - 1;
        if (last >= words.length || parts.some((p, k) => words[i + k].w !== p)) continue;
        if (parts.some((p, k) => k > 0 && /\S/.test(gap(i + k)))) continue;   // a phrase is its words, spaces between
        const after = next(last);
        const ok = f.when === "always" ? true
          : f.when === "comma" ? after === ","
          : f.when === "loose" ? /^[,.?!;:]$/.test(after) || last === words.length - 1
          : f.when === "nodet" ? !(i > 0 && TX_DET.has(words[i - 1].w) && !/\S/.test(gap(i)))
          : f.when === "start" ? i === 0 || /[.?!,;:]/.test(gap(i))
          : f.when === "tag" ? after === "?" && /,/.test(gap(i))
          : false;
        if (!ok) continue;
        const label = f.label || f.w;
        marks.push({ s: words[i].s, e: words[last].e, label: label });
        counts.set(label, (counts.get(label) || 0) + 1);
        i = last;
        break;
      }
    }
    return { marks: marks, counts: [...counts], total: marks.length, words: words.length };
  }
  // Whisper's own non-speech tags ("[BLANK_AUDIO]", "(silence)") are not words.
  const txSpeech = text => /[A-Za-z0-9]/.test(String(text || "").replace(/\[[^\]]*\]|\([^)]*\)/g, ""));

  // ---- what the list shows (the desktop only) ----
  const txAskNow = () => (txDesktop() && txAsk && txClips.has(txAsk) && txSetting() !== "on" && txSetting() !== "off"
    ? '<div class="pr-ask" role="group" aria-label="Transcription"><p class="pr-ask-t">Download the speech model (~' + TX_MODEL_MB +
      " MB, once)? It runs on this device; your audio never leaves your devices and your private repo. Each transcription then takes about a minute per 30 seconds of speech.</p>" +
      '<div class="pr-ask-b"><button type="button" class="btn" data-tx="yes">Download</button>' +
      '<button type="button" class="btn ghost" data-tx="no">Not now</button></div></div>' : "");
  const txOffNow = () => (txDesktop() && txSetting() === "off" && txClips.size
    ? '<div class="pr-txoff"><p class="pr-txoff-t">Transcription is off on this device.</p>' +
      '<button type="button" class="btn tiny ghost" data-tx="on">Turn on transcription</button></div>' : "");
  // T-075: the run is honest about time. Each 30 s window of audio takes about
  // a minute on a laptop CPU (measured: 67 s for one window, 4.5 min for a
  // 60 s clip), and a percentage only moves when a window ends, so a short
  // clip sat at "0%" for its whole run and looked dead. The line is a clock
  // instead, with an estimate: before the first window ends, "about a minute
  // per 30 seconds of speech"; after it, the rest from the measured pace.
  const txClock = sec => Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
  function txProgress(s) {
    if (s.phase === "load") return "Loading the speech model… " + (s.pct || 0) + "%";
    if (s.phase !== "run") return "Preparing the audio…";
    const el = Math.max(0, (Date.now() - (s.t0 || Date.now())) / 1000), total = s.total || 1, done = Math.min(s.done || 0, total);
    let rest;
    if (done >= total) rest = "almost done";
    else if (done > 0) { const m = Math.ceil(el / done * (total - done) / 60); rest = "about " + m + " min left"; }
    else rest = total > 1 ? "about " + total + " min on a laptop" : "about a minute on a laptop";
    return "Transcribing… " + txClock(el) + " · " + rest + ". Keep this tab open.";
  }
  // The clock ticks in place: one text node per running row, never a render
  // and never a save. It stops itself when nothing is running.
  let txTimer = 0;
  function txTick() {
    const run = Object.keys(txState).filter(k => txState[k].phase === "run");
    if (!run.length) { clearInterval(txTimer); txTimer = 0; return; }
    run.forEach(k => {
      const row = $('#view #prClips .pr-clip[data-clip="' + CSS.escape(k) + '"] .tx-line');
      if (row) row.textContent = txProgress(txState[k]);
    });
  }
  const txTickOn = () => { if (!txTimer) txTimer = setInterval(txTick, 1000); };
  function txRowHTML(c) {
    if (!c || !txDesktop()) return "";
    if (c.transcript && typeof c.transcript.text === "string") return txCardHTML(c);
    const s = txState[c.key];
    if (s && s.phase !== "fail") return '<p class="tx-line" role="status">' + txProgress(s) + "</p>";
    return (s ? '<p class="tx-line" role="status">' + esc(s.msg) + "</p>" : "") +
      (!(s && s.unsupported) && txSetting() !== "off" ? '<button type="button" class="btn tiny ghost" data-tx-go>Transcribe</button>' : "");
  }
  function txCardHTML(c) {
    const text = c.transcript.text.trim(), f = txFillers(text);
    let body = "", at = 0;
    f.marks.forEach(k => { body += esc(text.slice(at, k.s)) + '<s class="tx-f">' + esc(text.slice(k.s, k.e)) + "</s>"; at = k.e; });
    body += esc(text.slice(at));
    const wpm = c.seconds > 0 ? Math.round(f.words * 60 / c.seconds) : null;
    return '<details class="pr-tx"' + (txOpen.has(c.key) ? " open" : "") + "><summary>Transcript</summary>" +
      '<div class="tx-card"><div class="tx-stats">' + f.words + " words" + (wpm === null ? "" : " · " + wpm + " per minute") + "</div>" +
      '<p class="tx-text">' + body + "</p>" +
      '<div class="tx-chips"><span class="tx-chip tx-total">' + (f.total ? f.total + " filler" + (f.total === 1 ? "" : "s") + " to cut" : "No fillers marked") + "</span>" +
      f.counts.map(([l, n]) => '<span class="tx-chip">' + esc(l) + " ×" + n + "</span>").join("") + "</div>" +
      "<p class=\"tx-note\">Whisper can miss 'um' and 'uh'.</p>" +
      '<button type="button" class="btn tiny ghost" data-tx-copy>Copy</button></div></details>';
  }
  // In place: the slots and each row's transcript, never the whole list
  // (a refill would stop a clip that is playing).
  function txPaint() {
    const host = $("#view #prClips");
    if (!host) return;
    const ask = $("#prTxAsk", host), off = $("#prTxOff", host);
    if (ask) ask.innerHTML = txAskNow();
    if (off) off.innerHTML = txOffNow();
    $$(".pr-clip", host).forEach(row => { const slot = $(".pr-txrow", row); if (slot) slot.innerHTML = txRowHTML(txClips.get(row.dataset.clip)); });
  }
  function txClick(e) {
    const b = e.target.closest("[data-tx], [data-tx-go], [data-tx-copy]");
    if (!b) return;
    const row = b.closest(".pr-clip"), key = row && row.dataset.clip;
    if (b.dataset.tx === "yes") { const k = txAsk; txAsk = null; txSet("on"); if (k) txRequest(k); else txPaint(); }
    else if (b.dataset.tx === "no") { txAsk = null; txSet("off"); txPaint(); }
    else if (b.dataset.tx === "on") {
      // Back to "ask", and asked again for the newest clip with no transcript.
      txSet(null);
      const c = [...txClips.values()].find(x => !x.transcript);
      txAsk = c ? c.key : null;
      txPaint();
    }
    else if (b.hasAttribute("data-tx-go") && key) txRequest(key);
    else if (b.hasAttribute("data-tx-copy") && key) {
      const c = txClips.get(key), text = c && c.transcript ? c.transcript.text.trim() : "";
      const no = () => toast("Could not copy. Select the text instead.");
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast("Copied."), no); else no();
    }
  }

  // ---- running it ----
  function txRequest(key) {
    if (!txDesktop()) return;                                // the phone records; the laptop transcribes
    if (!txSupported()) { txState[key] = { phase: "fail", unsupported: true, msg: TX_MSG.unsupported }; return txPaint(); }
    if (txSetting() === "off") return;                       // Not now: nothing is asked or run
    if (txSetting() !== "on") { txAsk = key; return txPaint(); }   // the first use asks
    if (txBusy === key || txQueue.includes(key)) return;
    txState[key] = { phase: "wait" };
    txQueue.push(key);
    txPaint();
    txNext();
  }
  // The clip as 16 kHz mono PCM, decoded on the page: an OfflineAudioContext
  // at 16 kHz resamples as it decodes; the channels are averaged.
  async function txPCM(blob) {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new AC(1, 16000, 16000).decodeAudioData(await blob.arrayBuffer());
    const n = buf.length, ch = buf.numberOfChannels, out = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch; }
    return out;
  }
  function txWorkerGet() {
    if (txWorker) return txWorker;
    const w = new Worker(TX_WORKER, { type: "module" });
    w.onmessage = e => txHeard(e.data || {});
    // The worker itself failed (its script, or something it threw outside a
    // run): drop it, so the next press makes a new one.
    w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); if (txWorker === w) txWorker = null; try { w.terminate(); } catch (x) { /* gone */ } if (txBusy) txEnd(txBusy, TX_MSG.failed); };
    return (txWorker = w);
  }
  async function txNext() {
    if (txBusy || !txQueue.length) return;
    const key = txBusy = txQueue.shift();
    let pcm;
    try {
      const c = await clipGet(key);
      if (!c || !c.blob) return txEnd(key, TX_MSG.unreadable);
      pcm = await txPCM(c.blob);
    } catch (e) { return txEnd(key, e instanceof RangeError ? TX_MSG.memory : TX_MSG.unreadable); }
    if (!pcm.length) return txEnd(key, TX_MSG.silence);
    let w;
    try { w = txWorkerGet(); } catch (e) { return txEnd(key, TX_MSG.unsupported, true); }   // e.g. no Worker on this origin
    txState[key] = txLoaded ? { phase: "run", pct: 0, t0: Date.now(), done: 0, total: 0 } : { phase: "load", pct: 0 };
    if (txLoaded) txTickOn();
    txPaint();
    w.postMessage({ type: "run", id: key, lib: TX_LIB, model: TX_MODEL, revision: TX_REVISION, pcm: pcm }, [pcm.buffer]);
  }
  function txHeard(m) {
    if (!m.id || m.id !== txBusy) return;
    if (m.type === "progress") {
      if (m.phase === "run") txLoaded = true;
      const was = txState[m.id] || {}, pct = Math.max(0, Math.min(100, m.pct | 0));
      if (m.phase !== "run") txState[m.id] = { phase: "load", pct: pct };
      else {
        txState[m.id] = { phase: "run", pct: pct, t0: was.phase === "run" && was.t0 ? was.t0 : Date.now(), done: m.done | 0, total: m.total | 0 };
        txTickOn();
      }
      return txPaint();
    }
    if (m.type === "done") {
      txLoaded = true;
      if (!txSpeech(m.text)) return txEnd(m.id, TX_MSG.silence);
      const t = { text: String(m.text), chunks: Array.isArray(m.chunks) ? m.chunks : [], model: TX_MODEL + "@" + TX_REVISION, at: new Date().toISOString() };
      return clipPatch(m.id, { transcript: t }).then(() => { const c = txClips.get(m.id); if (c) c.transcript = t; txEnd(m.id, null); },
        () => txEnd(m.id, TX_MSG.failed));
    }
    if (m.type === "error") txEnd(m.id, m.kind === "memory" ? TX_MSG.memory : m.kind === "download" ? TX_MSG.download : TX_MSG.failed);
  }
  function txEnd(key, msg, unsupported) {
    if (msg) txState[key] = { phase: "fail", msg: msg, unsupported: !!unsupported }; else delete txState[key];
    if (txBusy === key) txBusy = null;
    txPaint();
    txNext();
  }

  V.practice = function () {
    const R = S.reps, today = todayISO(), due = repsDue();
    const resting = isRestDay(today) && today >= D.START_DATE;
    const n = k => (R[k] || []).length;
    const bank = (R.bank || []).slice().reverse();
    const wk = weekOf(today);
    const tab = practiceTab || practiceDefault();

    // ---- The week, as six dots ----
    // Without it a good week and a bad week look identical.
    let logged = 0;
    const dots = wk < 0 ? "" : (function () {
      let out = "";
      for (let i = 0; i < STUDY_WEEK; i++) {
        const iso = dateForStudy(wk * STUDY_WEEK + i);
        const on = (R.bank || []).some(e => e.date === iso);
        if (on) logged++;
        // Today counts as ahead until it is over — drawing it as a gap the
        // moment the page loads would mark a day you still have hours of.
        const ahead = iso >= today;
        out += '<span class="wd' + (on ? " on" : ahead ? " ahead" : "") +
          (iso === today ? " now" : "") + '" title="' + iso + (on ? " · logged" : "") + '"></span>';
      }
      return out;
    })();

    const head = '<div class="view-enter"><div class="page-head pr-head"><div class="pr-title"><h1>Practice</h1>' +
      '<div class="sub">Speak it out loud. Recording yourself is the practice.</div></div>' +
      (wk < 0 ? "" : '<div class="pr-week"><span class="weekdots" role="img" aria-label="' + logged + " of " + STUDY_WEEK + ' days logged this week">' + dots + "</span>" +
        '<span class="pr-week-t">' + logged + " of " + STUDY_WEEK + " days this week</span></div>") +
      "</div>";

    // A rest day owes nothing, and says so above the recorder; recording is
    // still there. The monthly review, when it is owed, is the one rep that
    // has no tab, so it keeps its card here — otherwise it could never be done.
    const rev = due.find(d => d.kind === "review");
    const above = (resting
      ? '<div class="card one"><div class="one-kind">' + REST_NAME + '</div><p class="one-hint">Nothing owed today.</p></div>' : "") +
      (rev ? '<div class="card one"><div class="one-kind">' + esc(rev.label) + '</div><p class="one-hint">' + esc(rev.hint) + "</p>" +
        '<div class="one-body">' + REP_FORM.review() + "</div>" +
        '<button class="btn lg one-go" data-act="' + REP_ACT.review + '">' + REP_VERB.review + "</button></div>" : "");

    const seg = '<div class="seg pr-seg" role="group" aria-label="What to practise">' +
      PR_TABS.map(([k, label]) => '<button type="button" data-ptab="' + k + '" aria-pressed="' + (k === tab) + '">' + label + "</button>").join("") + "</div>";

    const counts = [["bank", "Story bank", "one real thing, two lines"],
                    ["story", "Story reps", "recorded, under 90 seconds"],
                    ["humor", "Humour reps", "five attempts, most will be bad"],
                    ["review", "Monthly reviews", "rewatch what you recorded"]]
      .filter(([k]) => n(k) > 0)
      .map(([k, t, sub]) => '<div class="grow"><span class="g-main"><span class="g-t">' + t + "</span>" +
        '<span class="g-s">' + sub + '</span></span><span class="g-v">' + n(k) + "</span></div>");

    return head + above + seg +
      '<div class="pr-pane">' + paneHTML(tab) + "</div>" +
      '<h2 class="ghead">Your recordings<span class="gh-meta">kept on this device</span></h2>' +
      '<div class="pr-clips" id="prClips" aria-busy="true"></div>' +
      repHistoryHTML(bank, R, counts) + "</div>";
  };

  // "Logged so far" and everything logged, folded away under the list. It is
  // a record, not a task.
  function repHistoryHTML(bank, R, counts) {
    if (!bank.length && !(R.story || []).length && !(R.humor || []).length && !(R.review || []).length) return "";
    const row = (date, what, sub) =>
      '<div class="grow"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">' + esc(what) + "</span>" +
      (sub ? '<span class="g-s">' + esc(sub) + "</span>" : "") + "</span>" +
      '<span class="g-v">' + esc(date.slice(5)) + "</span></div>";
    return '<details class="unit pr-log"><summary>' +
      '<span class="u-name">Logged so far</span><span class="pill">' +
      (bank.length + (R.story || []).length + (R.humor || []).length + (R.review || []).length) + " logged</span>" +
      '<span class="u-prog" style="width:100%;"></span></summary><div class="u-body">' +
      (counts.length ? '<div class="glist">' + counts.join("") + "</div>" : "") +
      '<h2 class="ghead">History</h2><div class="glist">' +
      bank.slice(0, 10).map(e => row(e.date, e.what, e.why)).join("") +
      (R.story || []).slice(-4).reverse().map(e => row(e.date, e.seconds + "s story rep · " + e.takes + " take" + (e.takes === 1 ? "" : "s"), e.from)).join("") +
      (R.humor || []).slice(-4).reverse().map(e => row(e.date, e.seconds ? "Humour rep, recorded · " + clockLabel(e.seconds)
        : (e.attempts || []).filter(Boolean).length + " jokes written", e.keeper ? "kept #" + e.keeper : "none kept")).join("") +
      (R.review || []).slice(-3).reverse().map(e => row(e.date, "Monthly review", (e.notes || "").slice(0, 90))).join("") +
      "</div></div></details>";
  }

  // T-080 PR 2: which Treasury form is on screen. In memory, like the Courses
  // filter: picking one is not progress and writes nothing.
  let trPane = "offer";
  V.treasury = function () {
    const t = S.treasury;
    const total = revenueTotal();
    return '<div class="view-enter">' + folio("Treasury", "\u22642h/day \u00b7 max 2 clients") +
      (function () {
        const locked = D.NICHES.find(x => x.id === t.niche);
        if (locked) {
          return '<div class="card" style="border-color:var(--accent);"><div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px; flex-wrap:wrap;">' +
            '<h2>Your niche — ' + esc(locked.name) + '</h2><button class="btn ghost" data-niche="">Change niche</button></div>' +
            '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:6px;"><strong style="color:var(--ink);">The offer:</strong> ' + esc(locked.offer) + " <span class='mono' style='color:var(--accent);'>" + esc(locked.pricing) + "</span></p>" +
            '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:4px;"><strong style="color:var(--ink);">Why they buy:</strong> ' + esc(locked.pain) + "</p>" +
            "</div>" +
            '<h2 class="ghead">The first five moves</h2>' +
            '<div class="glist">' +
            ["List 30 targets from Google Maps + Instagram — name, owner, number", "Record a 60-second Arabic demo of the agent answering on YOUR number", "Send 10 DMs a day for 3 days (script: Library → Earning Offers)", "Close ONE pilot at 50% price with a testimonial + referral clause", "Deliver in ≤2 weeks, publish the case study, raise the price"]
              .map((s, i) => '<div class="grow"><span class="g-lead">' + RN(i + 1) + "</span>" +
                '<span class="g-main"><span class="g-t">' + esc(s) + "</span></span></div>").join("") +
            "</div>";
        }
        // Six cards, each with a name, a market line, a verdict and its own
        // button, for a choice made once and then locked for at least ten
        // pitches. The recommended one is the page; the other five are a fold.
        const pick = D.NICHES.find(n => n.pick) || D.NICHES[0];
        const rest = D.NICHES.filter(n => n !== pick);
        const nicheRow = n => '<div class="grow"><span class="g-lead"></span>' +
          '<span class="g-main"><span class="g-t">' + esc(n.name) + "</span>" +
          '<span class="g-s">' + esc(n.market) + " · " + esc(n.pricing) + " — " + esc(n.verdict) + "</span></span>" +
          '<button class="btn tiny" data-niche="' + n.id + '">Lock</button></div>';
        return '<div class="card one">' +
          '<div class="one-kind">' + esc(pick.name) + ' <span class="one-more">recommended</span></div>' +
          '<p class="one-hint">' + esc(pick.market) + " · " + esc(pick.pricing) + " — " + esc(pick.verdict) + "</p>" +
          '<button class="btn lg one-go" data-niche="' + pick.id + '">Lock this niche</button></div>' +
          '<p class="note">One industry, one buyer, one offer. Generalists chase; specialists get referred. Stay locked for at least 10 pitches before judging it.</p>' +
          '<details class="unit"><summary><span class="u-name">The other five</span>' +
          '<span class="pill">' + rest.length + "</span>" +
          '<span class="u-prog" style="width:0%;"></span></summary><div class="u-body">' +
          '<div class="glist">' + rest.map(nicheRow).join("") + "</div></div></details>";
      })() +

      // Three cards for three numbers, in the row this app uses for numbers.
      (function () {
        // An empty ledger says so in words a few lines down; a 0 here would be
        // the third place on this page saying the same nothing.
        const cells = [
          total > 0 ? "<div><b>" + Math.round(total) + "</b><span>BHD collected</span></div>" : "",
          "<div><b>" + t.clients.length + " / 2</b><span>Clients</span></div>",
          t.entries.length ? "<div><b>" + t.entries.length + "</b><span>Entries</span></div>" : "",
        ].filter(Boolean);
        return cells.length > 1 ? '<div class="onecounts">' + cells.join("") + "</div>" : "";
      })() +
      // T-080 PR 2 (owner: "fewer buttons per page"): the offer, the clients and
      // the ledger were three forms open at once, two of them with filled
      // buttons beside the niche's. One segmented control, one form on screen,
      // and every form button tinted — the page's one filled button is the niche.
      '<div class="seg tr-seg" role="group" aria-label="Treasury">' +
      [["offer", "Offer"], ["clients", "Clients"], ["ledger", "Ledger"]].map(([k, l]) =>
        '<button type="button" data-trpane="' + k + '" aria-pressed="' + (k === trPane) + '">' + l + "</button>").join("") + "</div>" +
      '<div class="tr-pane" data-pane="offer"' + (trPane === "offer" ? "" : " hidden") + '>' +
      '<div class="card"><h2>The one offer</h2><textarea id="trOffer" placeholder="Write your single productized offer here — niche, deliverable, days, fixed BHD price. See Library → Earning Offers for the three drafts.">' + esc(t.offer) + '</textarea>' +
      '<div style="margin-top:10px;"><button class="btn ghost" data-act="saveOffer">Save offer</button></div></div></div>' +
      '<div class="tr-pane" data-pane="clients"' + (trPane === "clients" ? "" : " hidden") + '>' +
      '<div class="card"><h2>Clients</h2>' +
      (t.clients.length ? '<div class="table-wrap"><table><thead><tr><th>Client</th><th>Project</th><th>Price</th><th></th></tr></thead><tbody>' +
        t.clients.map((c, i) => "<tr><td>" + esc(c.name) + "</td><td>" + esc(c.project) + "</td><td>" + fmtBHD(+c.price || 0) + '</td><td><button class="btn danger tiny" data-delclient="' + i + '" aria-label="Remove client">×</button></td></tr>').join("") + "</tbody></table></div>" : '<p style="color:var(--ink-3); font-size:var(--fs-small);">No clients yet — send the 10 messages.</p>') +
      '<div class="grid cols-3" style="margin-top:12px; gap:8px;">' +
      '<div><label class="field" for="clName">Client</label><input type="text" id="clName" placeholder="Name"></div>' +
      '<div><label class="field" for="clProject">Project</label><input type="text" id="clProject" placeholder="Scope"></div>' +
      '<div><label class="field" for="clPrice">Price</label><input type="number" id="clPrice" placeholder="BHD"></div></div>' +
      '<div style="margin-top:8px;"><button class="btn ghost" data-act="addClient">Add client</button></div></div></div>' +
      '<div class="tr-pane" data-pane="ledger"' + (trPane === "ledger" ? "" : " hidden") + '>' +
      '<div class="card"><h2>Revenue ledger</h2>' +
      (t.entries.length ? '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Amount</th><th>Note</th></tr></thead><tbody>' +
        t.entries.slice().reverse().map(e => "<tr><td>" + e.date + "</td><td><strong style='color:var(--accent);'>" + fmtBHD(+e.amount) + "</strong></td><td>" + esc(e.note || "") + "</td></tr>").join("") + "</tbody></table></div>" : '<p style="color:var(--ink-3); font-size:var(--fs-small);">Empty ledger. It will not stay empty.</p>') +
      '<div class="grid cols-2" style="margin-top:12px; gap:8px;">' +
      '<div><label class="field" for="enAmount">Amount</label><input type="number" id="enAmount" placeholder="BHD" step="0.01"></div>' +
      '<div><label class="field" for="enNote">Note</label><input type="text" id="enNote" placeholder="Client / deliverable"></div></div>' +
      '<div style="margin-top:8px;"><button class="btn ghost" data-act="addEntry">Record payment</button></div></div>' +
      "</div></div>";
  };

  V.workshop = function () {
    const labsDone = D.LABS.filter(l => (S.labs[l.id] || {}).done).length;
    const psetTotal = D.PSETS.reduce((a, g) => a + g.items.length, 0);
    const psetDone = D.PSETS.reduce((a, g) => a + g.items.filter(i => S.psets[i.id]).length, 0);
    const phase = currentPhase();
    const PHASE_NAME = ["Phase 0 — Calibration", "Phase 1 — Foundations", "Phase 2 — Depth", "Phase 3 — Frontier"];

    // A lab, as a row. The proof-URL field appears once the lab is ticked —
    // which is the only moment it can be filled in. Rendering all seventeen
    // unconditionally put twenty text inputs on a page where at most one of
    // them was ever going to be typed into, and made Phase 3 — three years out
    // — as heavy on screen as the lab that is due this week.
    const lab = (l, last) => {
      const st = S.labs[l.id] || { done: false, proof: "" };
      return '<div style="padding:12px 0;' + (last ? "" : " border-bottom:1px solid var(--line);") + '">' +
        '<label class="check-row" style="padding:0;"><input type="checkbox" data-lab="' + l.id + '" ' + (st.done ? "checked" : "") + '><span class="checkbox">' + CHECK_SVG + "</span>" +
        '<span class="check-label" style="flex:1;"><strong style="color:var(--ink);">' + esc(l.title) + '</strong> <span class="mono" style="font-size:var(--fs-tiny); color:var(--ink-3);">~' + l.hours + "h</span><br>" + esc(l.req) + "</span></label>" +
        (st.done
          ? '<input type="text" data-proof="' + l.id + '" placeholder="Proof URL — repo, post, or screenshot" value="' + esc(st.proof || "") + '" style="margin-top:8px;">' +
            (st.proof ? "" : '<div class="note" style="margin-top:4px;">Law 6: no proof URL, no credit.</div>')
          : "") +
        "</div>";
    };
    const labsIn = ph => D.LABS.filter(l => l.phase === ph);
    const phaseCard = ph => {
      const ls = labsIn(ph);
      if (!ls.length) return "";
      return '<div class="card" style="margin-top:16px;"><h2>' + PHASE_NAME[ph] + "</h2>" +
        ls.map((l, i) => lab(l, i === ls.length - 1)).join("") + "</div>";
    };
    const later = [0, 1, 2, 3].filter(ph => ph !== phase && labsIn(ph).length);
    const laterCount = later.reduce((a, ph) => a + labsIn(ph).length, 0);

    // A lab's description cut to its first clause, and to about fifty
    // characters on a word: never an ellipsis inside a word.
    const firstClause = t => {
      let c = String(t).split(/;|,| \u2014 |: |\. /)[0].replace(/[.\s]+$/, "");
      if (c.length <= 50) return c;
      c = c.slice(0, 51);
      return c.slice(0, c.lastIndexOf(" ")).replace(/[\s,;:(\u2014-]+$/, "") + "\u2026";
    };
    const labRow = l => {
      const st = S.labs[l.id] || { done: false, proof: "" };
      return '<div class="pb-lab"><label class="check-row pb-row"><input type="checkbox" data-lab="' + l.id + '" ' + (st.done ? "checked" : "") + '><span class="checkbox">' + CHECK_SVG + "</span>" +
        '<span class="pb-lt"><span class="pb-lt-t">' + esc(l.title) + '</span><span class="pb-lt-d">' + esc(firstClause(l.req)) + "</span></span>" +
        '<span class="pb-h">~' + l.hours + " h</span></label>" +
        (st.done
          ? '<input type="text" data-proof="' + l.id + '" placeholder="Proof URL — repo, post, or screenshot" value="' + esc(st.proof || "") + '" style="margin-top:8px;">' +
            (st.proof ? "" : '<div class="note" style="margin-top:4px;">Law 6: no proof URL, no credit.</div>')
          : "") +
        "</div>";
    };
    // ---- T-045: only what is due now, each row saying what it is and why ----
    // The page used to open on three catalogue cards that explained nothing
    // and were tied to no lecture. Now: the quizzes waiting, the psets and
    // labs their lecture has unlocked, the daily review when it has misses to
    // serve; what each kind is; the next few still locked; and the whole
    // catalogue, as it was, behind "Everything". The first row's action is
    // the page's one filled primary.
    const P = problemsDue();
    // T-083 #8 (the owner's "design fixes"): the row is the control — a link,
    // or the summary of its fold — so it carries a chevron, not a button-shaped
    // pill. Twenty-four identical "Take it" pills said nothing a row did not.
    const go = () => '<span class="pd-chev" aria-hidden="true">' + CHEV + "</span>";
    const ic = g => '<span class="pd-ic" aria-hidden="true">' + g + "</span>";
    const body = (t, tag, m) => '<span class="pd-b"><span class="pd-t">' + esc(t) + '</span><span class="pd-m">' +
      (tag ? '<span class="pd-tag">' + tag + "</span> " : "") + esc(m) + "</span></span>";
    const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
    const quizRow = (q, catchUp) => {
      const n = lessonQuiz(q.k).length, nx = flatLessons(q.cid)[flatLessons(q.cid).findIndex(f => f.ui === q.ui && f.li === q.li) + 1];
      const locks = !catchUp && !!nx && !!lockedBy(nx.cid, nx.ui, nx.li);
      return '<a class="pd-row" data-due="' + (catchUp ? "catchup" : "quiz") + '" data-id="' + q.k + '" href="#/lesson/' + q.cid + "/" + q.ui + "/" + q.li + '">' +
        ic(ICON.quiz) + body("Lecture quiz · " + q.title, "Quiz",
          q.code + (catchUp ? " · catch-up" : "") + " · watched, not passed · " + plural(n, "question") + (locks ? " · locks the next lecture" : "")) +
        go("Take it") + "</a>";
    };
    // "passed" only when its quiz was: a lecture cleared because it has no
    // quiz, or because it was watched before the gate (its quiz still on the
    // catch-up list, review r1), was watched, not passed.
    const psetRow = i => {
      const L = lessonOf(i.after);
      return '<details class="pd-item" data-due="pset" data-id="' + i.id + '"><summary class="pd-row">' + ic(ICON.pen) +
        body("Problem set · " + i.course + ", " + i.label, "Problem set", "Pen and paper · unlocked: you " + (quizPassed(i.after) ? "passed " : "watched ") + (L ? L.l.t : i.after)) + go("Open") +
        '</summary><div class="pd-body"><a class="btn ghost" href="' + i.url + '" target="_blank" rel="noopener">The set, at the source ↗</a>' +
        '<label class="check-row"><input type="checkbox" data-pset="' + i.id + '" ' + (S.psets[i.id] ? "checked" : "") + '><span class="checkbox">' + CHECK_SVG +
        '</span><span class="check-label">Done — ' + esc(i.label) + "</span></label></div></details>";
    };
    const labDueRow = l => '<details class="pd-item" data-due="lab" data-id="' + l.id + '"><summary class="pd-row">' + ic(ICON.lab) +
      body("Lab · " + l.title, "Lab", firstClause(l.req) + " · Phase " + l.phase + " · ~" + l.hours + " h") + go("Start") +
      '</summary><div class="pd-body">' + lab(l, true) + "</div></details>";
    const soonRow = c => {
      const L = lessonOf(c.after), at = L ? "After lecture " + L.n + " · " + L.l.t : "After " + c.after;
      return c.pset
        ? '<div class="pd-row muted" data-soon="pset" data-id="' + c.pset.id + '">' + ic(ICON.pen) + body("Problem set · " + c.pset.course + ", " + c.pset.label, "", at) + "</div>"
        : '<div class="pd-row muted" data-soon="lab" data-id="' + c.lab.id + '">' + ic(ICON.lab) + body("Lab · " + c.lab.title, "", at + " · Phase " + c.lab.phase) + "</div>";
    };
    // T-083 #8: what is due, grouped by course — one fold per course with its
    // count, the first open — then the labs, then the daily review. Within a
    // group the order is the old one: quizzes, catch-up, problem sets.
    const groups = [], groupOf = (key, title) => {
      let g = groups.find(x => x.key === key);
      if (!g) groups.push(g = { key, title, rows: [] });
      return g;
    };
    const courseName = code => { const c = D.COURSES.find(x => x.code === code); return c ? c.title : ""; };
    P.quizzes.forEach(q => groupOf(q.code, courseName(q.code)).rows.push(quizRow(q, false)));
    P.catchUp.forEach(q => groupOf(q.code, courseName(q.code)).rows.push(quizRow(q, true)));
    P.psets.forEach(i => groupOf(i.course, courseName(i.course)).rows.push(psetRow(i)));
    P.labs.forEach(l => groupOf("Labs", "build projects").rows.push(labDueRow(l)));
    if (P.review) groupOf("Daily review", "").rows.push('<a class="pd-row" data-due="review" data-id="drill" href="#/drill">' + ic(ICON.again) +
      body("Daily review", "", "questions you missed, served back until they stick") + go("Start") + "</a>");
    const rows = [].concat(...groups.map(g => g.rows));
    const groupHTML = (g, i) => '<details class="unit pd-group" data-group="' + esc(g.key) + '"' + (i === 0 ? " open" : "") + ">" +
      '<summary><span class="u-name">' + esc(g.key) + (g.title ? ' <span class="pd-gt">' + esc(g.title) + "</span>" : "") + "</span>" +
      '<span class="pill">' + g.rows.length + "</span></summary>" +
      '<div class="pd-list">' + g.rows.join("") + "</div></details>";
    // The page's one filled button: the next quiz waiting (the first in plan order, catch-up after).
    const nextQ = P.quizzes[0] || P.catchUp[0] || null;
    // Nothing due: the next lecture not yet cleared, from today on — or, when
    // a chain of unwatched lectures locks it, the first of that chain (the
    // one the lesson page's lock card would send you to).
    const nextLec = (() => {
      let iso = todayISO() < D.START_DATE ? D.START_DATE : todayISO();
      for (let g = 0; g < 60; g++, iso = addDaysISO(iso, 1)) {
        const it = realSched(iso).find(x => !schedDone(x));
        if (it) return lockRoot(it.cid, it.ui, it.li) || it;
      }
      return null;
    })();
    const catalogue =
      // The phase you are in, at weight. Phase 3 is three years away.
      (labsIn(phase).length
        ? '<h2 class="ghead">This phase\u2019s labs<span class="gh-meta">' + PHASE_NAME[phase].replace(" \u2014 ", " \u00b7 ") + "</span></h2>" +
          '<div class="pb-labs" id="pbLabs">' + labsIn(phase).map(labRow).join("") + "</div>"
        : '<div id="pbLabs"></div>') +

      (later.length
        ? '<details class="unit"><summary><span class="u-name">Labs in the other phases</span>' +
          '<span class="pill">' + laterCount + "</span>" +
          '<span class="u-prog" style="width:100%;"></span></summary><div class="u-body">' +
          later.map(phaseCard).join("") + "</div></details>"
        : "") +

      // Pen and paper, on a schedule of their own — you go to these, they do not
      // come to you.
      '<details class="unit" id="pbSets"><summary><span class="u-name">Problem sets — pen and paper</span>' +
      '<span class="pill' + (psetDone === psetTotal ? " good" : "") + '">' + psetDone + " / " + psetTotal + "</span>" +
      '<span class="u-prog" style="width:' + (psetTotal ? (psetDone / psetTotal) * 100 : 0) + '%;"></span></summary>' +
      '<div class="u-body"><div class="grid cols-2">' +
      D.PSETS.map(g =>
        '<div class="card"><div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;"><h3>' + esc(g.title) + '</h3><a class="btn ghost tiny" style="flex-shrink:0;" href="' + g.url + '" target="_blank" rel="noopener">Open ↗</a></div>' +
        g.items.map(i =>
          '<label class="check-row"><input type="checkbox" data-pset="' + i.id + '" ' + (S.psets[i.id] ? "checked" : "") + '><span class="checkbox">' + CHECK_SVG + '</span><span class="check-label">' + esc(i.label) + "</span></label>"
        ).join("") + "</div>"
      ).join("") + "</div></div></details>";

    const how = '<div class="pd-how" role="group" aria-label="How this works">' +
      "<div><b>Lecture quiz</b>After every lecture. Pass it to count the lecture and open the next one.</div>" +
      "<div><b>Problem set</b>Unlocks when you finish a unit. Pen and paper, checked against the course’s solutions.</div>" +
      "<div><b>Lab</b>A build project, one or two per phase. Done when it’s on GitHub and meets its checklist.</div></div>";
    return '<div class="view-enter"><div class="page-head"><h1>Problems</h1>' +
      '<div class="sub">Only what’s due now. Each item says what it is and why it’s here.</div></div>' +
      // T-083 #8: the legend first, then the one filled action, then the groups.
      how +
      (nextQ
        ? '<div class="pd-next"><a class="btn lg one-go" href="#/lesson/' + nextQ.cid + "/" + nextQ.ui + "/" + nextQ.li + '">Start next quiz' + CHEV + "</a>" +
          '<p class="pd-next-t">' + esc(nextQ.code) + " \u00b7 " + esc(nextQ.title) + "</p></div>"
        : "") +
      '<h2 class="ghead">Due now<span class="gh-meta pd-count">' + P.n + "</span></h2>" +
      (rows.length
        ? '<div class="pd-groups" id="pdDue">' + groups.map(groupHTML).join("") + "</div>"
        : '<div class="card pd-empty"><p>Nothing due. Your next lecture is ' +
          (nextLec ? '<a href="#/lesson/' + nextLec.cid + "/" + nextLec.ui + "/" + nextLec.li + '">' + esc(nextLec.l.t) + "</a>" : '<a href="#/courses">in Courses</a>') +
          ".</p></div>") +
      (P.coming.length
        ? '<h2 class="ghead">Coming up<span class="gh-meta">unlocks as you go</span></h2>' +
          '<div class="pd-list pd-soon">' + P.coming.slice(0, 3).map(soonRow).join("") + "</div>"
        : "") +
      '<details class="unit" id="pbAll"><summary><span class="u-name">Everything</span>' +
      '<span class="pill">' + (psetDone + labsDone) + " / " + (psetTotal + D.LABS.length) + "</span>" +
      '<span class="u-prog" style="width:' + ((psetDone + labsDone) / (psetTotal + D.LABS.length)) * 100 + '%;"></span></summary>' +
      '<div class="u-body">' + catalogue + "</div></details>" +
      "</div>";
  };

  V.drill = function () {
    setTimeout(() => {
      let pool = missPool().filter(p => questionUnlocked(p.bankId, D.QUIZZES[p.bankId].questions[p.idx]))
        .sort(() => Math.random() - 0.5).slice(0, 10);
      if (pool.length < 5) {
        // Pad only from material already taught — never from a course you have
        // not opened. That was the bug that served SVD questions on day one.
        const have = new Set(pool.map(p => p.bankId + "|" + p.idx));
        const all = Object.keys(D.QUIZZES).flatMap(b => unlockedIdx(b).map(i => ({ bankId: b, idx: i })));
        all.sort(() => Math.random() - 0.5);
        for (const p of all) {
          if (pool.length >= 10) break;
          const k = p.bankId + "|" + p.idx;
          if (!have.has(k)) { have.add(k); pool.push(p); }
        }
      }
      if (!pool.length) {
        $("#drillMount").innerHTML = '<div class="card"><h2>Nothing to drill yet</h2>' +
          '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:6px;">The drill only serves lectures you have already watched. Watch one, then come back.</p>' +
          '<div style="margin-top:12px;"><a class="btn" href="#/">Today\u2019s plan</a></div></div>';
        return;
      }
      const map = pool; // position in the synthetic bank -> {bankId, idx}
      const bank = {
        title: "Daily Drill", course: "Workshop", perSitting: pool.length,
        questions: pool.map(p => D.QUIZZES[p.bankId].questions[p.idx]),
      };
      DAR.Quiz.mount($("#drillMount"), bank, {
        onFinish(res) {
          const byBank = {};
          res.missed.forEach(j => { const p = map[j]; (byBank[p.bankId] = byBank[p.bankId] || { m: [], c: [] }).m.push(p.idx); });
          res.correct.forEach(j => { const p = map[j]; (byBank[p.bankId] = byBank[p.bankId] || { m: [], c: [] }).c.push(p.idx); });
          Object.keys(byBank).forEach(b => updateMisses(b, byBank[b].m, byBank[b].c));
          toast("Drill sealed — " + res.pct + "%." + (res.missed.length ? " The misses stay in the pool." : " The pool shrinks."));
        },
        onExit() { location.hash = "#/workshop"; },
      });
    }, 0);
    return '<div class="view-enter">' + folio("Daily Drill") + '<div class="page-head">' +
      '<div class="sub">Drawn from questions you have personally missed, across every examination bank. Wrong answers stay in the pool; right answers leave it.</div></div><div id="drillMount"></div></div>';
  };

  V.electives = function () {
    const phases = { 0: "Phase 0", 1: "Phase 1", 2: "Phase 2", 3: "Phase 3" };
    const now = currentPhase();
    // Current phase and the next one. Filtering to the current phase alone left
    // this page completely empty for the first six months — every elective is
    // tagged Phase 1 or later — and a reference list you plan from has to have
    // something on it before you arrive.
    const fits = e => e.phase == null || e.phase <= now + 1;
    const head = '<thead><tr><th>Provider</th><th>Course</th><th>Fits</th><th>Cost</th><th>Brickford verdict</th><th></th><th>Status</th></tr></thead>';
    const body = list => "<tbody>" + list.map(e => {
      const st = S.electives[e.id];
      return "<tr><td style='white-space:nowrap;'>" + esc(e.provider) + "</td><td><strong style='color:var(--ink);'>" + esc(e.what) + "</strong></td>" +
        "<td style='white-space:nowrap;'>" + (phases[e.phase] || "Any") + "</td><td>" + esc(e.cost) + "</td><td>" + esc(e.verdict) + "</td>" +
        '<td><a class="btn ghost tiny" href="' + e.url + '" target="_blank" rel="noopener" aria-label="Open source">↗</a></td>' +
        '<td><button class="btn ghost tiny bare" data-elective="' + e.id + '" aria-label="Cycle status">' +
        (st === "done" ? '<span class="pill good">done</span>' : st === "planned" ? '<span class="pill teal">planned</span>' : '<span class="pill">—</span>') +
        "</button></td></tr>";
    }).join("") + "</tbody>";

    const open = D.ELECTIVES.filter(fits);
    const later = D.ELECTIVES.filter(e => !fits(e));

    // The whole catalogue in one table stacks into fourteen labelled blocks on a
    // phone — 6356px of courses most of which do not fit the phase you are in.
    // The ones that fit now are the table; the rest wait where they belong.
    return '<div class="view-enter">' + folio("Electives") + '<div class="page-head">' +
      '<div class="sub">Audit free. Pay only when a credential opens a door. Tap a status to cycle.</div></div>' +
      (open.length
        ? '<div class="card"><div class="table-wrap"><table>' + head + body(open) + "</table></div></div>"
        : '<p class="note">Nothing lines up with Phase ' + now + " yet.</p>") +
      (later.length
        ? '<details class="unit"><summary><span class="u-name">Further out</span>' +
          '<span class="pill">' + later.length + "</span>" +
          '<span class="u-prog" style="width:0%;"></span></summary><div class="u-body">' +
          '<div class="table-wrap"><table>' + head + body(later) + "</table></div></div></details>"
        : "") +
      "</div>";
  };

  V.guide = function () {
    // Eleven steps across three loops, each with its own little "go" button, is
    // eleven buttons on a page you read rather than operate. The row is the link
    // where there is somewhere to go, and plain text where there is not — the
    // same rule the day list, the library and the exam list already follow.
    const row = (n, title, body, href) => {
      // The chevron comes from a.grow::after, so a row that goes nowhere does
      // not grow one — a control's look has to predict what it does.
      const inner = '<span class="g-lead">' + (/^\d+$/.test(n) ? RN(n) : n) + "</span>" +
        '<span class="g-main"><span class="g-t">' + title + "</span>" +
        '<span class="g-s">' + body + "</span></span>";
      return href ? '<a class="grow" href="' + href + '">' + inner + "</a>"
                  : '<div class="grow">' + inner + "</div>";
    };
    const law = (n, title, body) =>
      '<div class="grow"><span class="g-lead">' + (/^\d+$/.test(n) ? RN(n) : n) + "</span>" +
      '<span class="g-main"><span class="g-t">' + title + "</span>" +
      '<span class="g-s">' + body + "</span></span></div>";
    // A room is a row, not a card. Nine cards with a title, a pill and a blurb
    // came to 14 cards on a page whose job is to be read once and referred to.
    const mod = (name, when, what, href) =>
      '<a class="grow" href="' + href + '"><span class="g-lead"></span>' +
      '<span class="g-main"><span class="g-t">' + name + "</span>" +
      '<span class="g-s">' + what + "</span></span>" +
      '<span class="g-v">' + when + "</span></a>";

    return '<div class="view-enter">' + folio("The Handbook") +

      // REST_DOW is the source of truth for the week, and this page used to say
      // "7 days" — the one number the whole schedule is built to contradict.
      // Six days is not a concession here, it is the design: seven was not
      // survivable, and a plan nobody keeps teaches nothing.
      '<div class="card one"><div class="one-kind">The daily loop' +
      ' <span class="one-more">4\u20135h</span></div>' +
      '<p class="one-hint">Six days a week — ' + REST_NAME + " is off, and taking it is following the plan, not breaking it. Same order every day.</p>" +
      '<a class="btn lg one-go" href="#/">Open Today' + CHEV + "</a></div>" +
      '<h2 class="ghead">In this order<span class="gh-meta">6 steps</span></h2>' +
      '<div class="glist">' +
      row("1", "Open Today", "the day’s lectures, plus anything owed from earlier days", "#/") +
      row("2", "Theory · ~2h", "the math rotation — Linear Algebra → Calculus → Probability", null) +
      row("3", "Build · ~1.5h", "today’s spine lecture + the two named NeetCode problems", "#/course/cs150") +
      row("4", "Drill · ~10 min", "the questions you missed, served back until they stick", "#/drill") +
      row("5", "Publish · ~30 min", "the day’s rep — one real thing, two lines", "#/practice") +
      row("6", "Seal the day", "the streak counts pressed days", "#/") +
      "</div>" +

      // The daily loop is what you need when you open this page. The weekly and
      // monthly ones are things you look up on a Sunday or a gate day, so they
      // go one level deeper rather than sitting between you and them.
      '<details class="unit"><summary><span class="u-name">The weekly and monthly loops</span>' +
      '<span class="pill">2</span><span class="u-prog" style="width:100%;"></span></summary>' +
      '<div class="u-body">' +

      '<h2 class="ghead">The weekly loop<span class="gh-meta">Sunday · 30 min</span></h2>' +
      '<div class="glist">' +
      row("1", "Week", "what shipped, DSA, posts, revenue. No artifact = a failed week", "#/review") +
      row("2", "Sit one examination", "one concept exam \u00b7 \u226585% is Mastered \u00b7 40% of course mastery", "#/exams") +
      row("3", "Export a backup", "sidebar \u2192 Backup. This browser is the only copy", null) +
      "</div>" +

      '<h2 class="ghead">The monthly loop<span class="gh-meta">gate day</span></h2>' +
      '<div class="glist">' +
      row("1", "Transcript & gates", "pass a gate the day it is true \u2014 every later target moves earlier", "#/transcript") +
      row("2", "Lab audit", "every done lab needs a proof URL \u2014 the list is your CV", "#/workshop") +
      "</div>" +

      "</div></details>" +

      // The laws are read once and remembered, and the map is a thing you look
      // up. Neither is a thing you scroll past every time you open the Handbook.
      '<details class="unit"><summary><span class="u-name">The seven laws</span>' +
      '<span class="pill">7</span><span class="u-prog" style="width:100%;"></span></summary>' +
      '<div class="u-body"><div class="glist">' +
      law(1, "Never just watch", "Close the video, rebuild from memory, compare.") +
      law(2, "The gates are honest or they are nothing", "You grade yourself. Cheat and you cheat only yourself.") +
      law(3, "Ship every week", "A repo, a post, or a delivery. Or the week is failed.") +
      law(4, "The drill is daily", "Ten minutes. The miss pool maps what you don’t know.") +
      law(5, "One niche, capped hours", "≤2h/day, max 2 clients, one niche. It funds the mission.") +
      law(6, "Proof or it didn’t happen", "No proof URL, no credit. Links are the only currency.") +
      law(7, "Back up weekly", "Export every Sunday. Restore anywhere.") +
      "</div></div></details>" +

      // This list named four rooms that no longer exist under those names —
      // Workshop, Exam Hall, Transcript & Gates and Weekly Review were renamed
      // to Problems, Exams, Proof and Week — and omitted the Atlas, Practice
      // and the Calendar entirely. Every entry below matches a nav label.
      '<details class="unit"><summary><span class="u-name">The map</span>' +
      '<span class="pill">11 rooms</span><span class="u-prog" style="width:100%;"></span></summary>' +
      '<div class="u-body"><div class="glist">' +
      mod("Today", "daily", "The next lecture, the rest of today, and where you stand.", "#/") +
      mod("The Atlas", "weekly", "What is running now, the gates ahead, and what opens later.", "#/atlas") +
      mod("Courses", "reference", "Pick a lecture back up: what is running, what opens later, what is finished.", "#/courses") +
      mod("Problems", "daily", "Labs with proof URLs, pen-and-paper problem sets, and the daily drill.", "#/workshop") +
      mod("Exams", "weekly", "The official MIT/Harvard diagnostics, plus the auto-graded concept banks.", "#/exams") +
      mod("Proof", "monthly", "The hash-chained record of everything done, the streak, and the export.", "#/record") +
      mod("Practice", "daily", "The speaking reps — story bank, story rep, humour rep, monthly review.", "#/practice") +
      mod("Week", "Sunday", "The sealing ritual. Feeds every chart and every number.", "#/review") +
      mod("Calendar", "reference", "Every day of the three years, and what belongs to each.", "#/calendar") +
      mod("Treasury", "selling", "The locked niche, the one offer, clients (max 2), and the revenue ledger.", "#/treasury") +
      mod("Library", "reference", "The founding documents and the outside courses.", "#/library") +
      "</div></div></details>" +

      // T-058: the owner asked for it as an app, and for it to work offline.
      '<h2 class="ghead">On your phone</h2>' +
      '<div class="glist">' +
      row("", "Install it", "iPhone: Safari → Share → Add to Home Screen. Android: Chrome → ⋮ → Install app", null) +
      row("", "Offline", "everything works without a connection except the videos; progress syncs when you are back online", null) +
      "</div>" +

      '<div class="card" style="margin-top:16px;"><h2>Right now — Phase 0, weeks 1–2</h2>' +
      '<p style="font-size:var(--fs-small); color:var(--ink-2); margin-top:4px;">Four things, then Phase 1 opens: three math diagnostics (≥70%), the coding diagnostic, GitHub/blog/X, and the Treasury’s first five moves.</p>' +
      '<div style="margin-top:12px;"><a class="btn" href="#/exams">Sit the diagnostics</a></div></div>' +
      "</div>";
  };

  const DOCS = [
    { id: "readme", file: "../README.md", title: "Phase 0 — Calibration Kit", sub: "The Week 1–2 checklist: exams, diagnostics, setup" },
    { id: "curriculum", file: "../phase-1-curriculum.md", title: "Phase 1 — Curriculum (Months 1–6)", sub: "Week-by-week plan + adjustment rules" },
    { id: "coding", file: "../coding-diagnostic.md", title: "Coding Diagnostic", sub: "The no-AI flashcards build + NeetCode 10" },
    { id: "offers", file: "../earning-offers.md", title: "Earning Offers", sub: "Three productized offers, Arabic pitch included" },
    { id: "log", file: "../progress-log.md", title: "Progress Log (file)", sub: "The original markdown log — the Week page supersedes it" },
  ];
  // T-026c: the Library in three groups. "Start here" is the Handbook (its
  // --accent edge says read this first), the Method and the Calibration Kit;
  // "Guides" is every other document, as the same card; the outside links
  // are chips, five and then "+N". A card carries a short title and one
  // line; DOCS keeps the long titles each document's own page heads with.
  const DOC_CARD = {
    readme: ["Calibration Kit", "Weeks 1–2 checklist"],
    curriculum: ["Phase 1 curriculum", "Months 1–6, week by week"],
    coding: ["Coding diagnostic", "Flashcards build + NeetCode 10"],
    offers: ["Earning offers", "Three offers, Arabic pitch"],
  };
  // The five reached for most, then the rest. Each opens in a new tab with
  // rel="noopener", so the page it opens cannot reach back into this one.
  const LINKS = [
    ["MIT OpenCourseWare", "https://ocw.mit.edu/"],
    ["3Blue1Brown", "https://www.3blue1brown.com/"],
    ["Karpathy", "https://karpathy.ai/zero-to-hero.html"],
    ["NeetCode", "https://neetcode.io/roadmap"],
    ["fast.ai", "https://course.fast.ai/"],
    ["ARENA curriculum", "https://www.arena.education/"],
    ["Mathematics for ML", "https://mml-book.github.io/"],
    ["Understanding Deep Learning", "https://udlbook.github.io/udlbook/"],
    ["Stat 110", "https://stat110.hsites.harvard.edu/"],
    ["nanoGPT", "https://github.com/karpathy/nanoGPT"],
  ];
  const LINKS_SHOWN = 5;
  // T-055: the revision weeks with a PDF in revision/ (weeks 1..REVISION_PDFS).
  // T-056 r2: each tile's dates and lecture count are the revision week's own
  // (revisionWeek, revisionLectures), never a table of an older start's dates.
  const REVISION_PDFS = 6;
  // T-058 r1: in the Home Screen app a tile opens its PDF in the app's own
  // window, not a new tab. On an iPhone a new tab leaves the app for a Safari
  // view that does not share the app's storage, so the worker and its cached
  // PDFs would not be there offline. manifest.json's scope is the site root
  // (../), so revision/ is inside the app and iOS keeps the PDF in its
  // window. A read: nothing is stored. Not seen on an iPhone by any gate.
  const standalone = () => navigator.standalone === true ||
    !!(window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  function revisionTiles() {
    const out = [];
    for (let n = 1; n <= REVISION_PDFS; n++) {
      const rw = revisionWeek(n);
      out.push({ n, from: rw.from, to: rw.to, sun: rw.sun, dates: shortRange(rw.from, rw.to), lectures: revisionLectures(n),
        href: "../revision/week-" + String(n).padStart(2, "0") + ".pdf" });
    }
    return out;
  }
  V.library = function () {
    const glyph = '<span class="pb-glyph lb-ic" aria-hidden="true"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5 5.5h8M5 9h8M5 12.5h5"/></svg></span>';
    const doc = (href, t, m, cls) => '<a class="at-tile pb-mode lb-doc' + (cls ? " " + cls : "") + '" href="' + href + '">' + glyph +
      '<span class="pb-t">' + esc(t) + '</span><span class="pb-d">' + esc(m) + "</span></a>";
    const face = d => DOC_CARD[d.id] || [d.title, d.sub];
    const kit = DOCS.find(d => d.id === "readme");
    const guides = DOCS.filter(d => d !== kit);
    const more = LINKS.length - LINKS_SHOWN;
    return '<div class="view-enter"><div class="page-head"><h1>Library</h1>' +
      '<div class="sub">The rules of Brickford, and the guides for each phase.</div></div>' +

      '<h2 class="ghead">Start here</h2>' +
      '<div class="at-tiles lb-docs lb-start">' +
      doc("#/guide", "The Handbook", "How Brickford works, end to end", "start") +
      doc("#/method", "The Method", "Why mastery beats coverage") +
      (kit ? doc("#/doc/" + kit.id, face(kit)[0], face(kit)[1]) : "") + "</div>" +

      // "Progress Log (file)" keeps its own title and its superseded note, in
      // the quieter ink: it is there to be found, not to be read first.
      '<h2 class="ghead">Guides</h2>' +
      '<div class="at-tiles lb-docs lb-guides">' +
      guides.map(d => doc("#/doc/" + d.id, face(d)[0], face(d)[1], d.id === "log" ? "lb-old" : "")).join("") + "</div>" +

      // T-055: the Sunday revision PDFs (T-035), one per revision week, made by
      // tools/revision-pdf.js into revision/ at the repo root. They open in a
      // new tab, or in the Home Screen app's own window (T-058 r1,
      // standalone); the browser's own viewer handles the PDF.
      '<h2 class="ghead">Sunday revision<span class="gh-meta">' + REVISION_PDFS + " weeks</span></h2>" +
      '<div class="at-tiles lb-docs lb-rev">' +
      revisionTiles().map(t => '<a class="at-tile pb-mode lb-doc" href="' + t.href +
        '"' + (standalone() ? "" : ' target="_blank" rel="noopener"') + ">" + glyph + '<span class="pb-t">' + RN("Week " + t.n) + "</span>" +
        '<span class="pb-d">' + esc(t.dates) + " \u00b7 " + t.lectures + " lectures</span></a>").join("") + "</div>" +

      '<h2 class="ghead">Outside links<span class="gh-meta">' + LINKS.length + "</span></h2>" +
      '<div class="at-chips lb-links">' +
      LINKS.map(([t, u], i) => '<a class="at-chip" href="' + u + '" target="_blank" rel="noopener"' +
        (i >= LINKS_SHOWN ? " hidden data-lb-more" : "") + ">" + esc(t) + ' <span aria-hidden="true">↗</span></a>').join("") +
      (more > 0 ? '<button type="button" class="at-chip lb-more" data-act="lbMore" aria-label="Show ' + more + ' more links">+' + more + "</button>" : "") +
      "</div></div>";
  };


  // Not a fallback to Today: an answer. Says what was asked for, and offers the
  // two places worth going from a dead link.
  // =================== T-054: Monk Mode (#/monk) ===================
  // loop/specs/T-054-monk-page/spec.md; the layout, logic and copy mirror
  // loop/design/monk-mode.html. A render is a read: nothing here creates
  // S.monk — the seed loops are drawn from monkSeedLoops() until the first
  // write stores them. Typed text not yet saved lives in monkDraft (memory).
  let monkDraft = {};
  const mkNice = iso => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const mkNowMin = () => { const t = new Date(); return t.getHours() * 60 + t.getMinutes(); };
  const mkRow = (tm, title, v, cls) => '<div class="grow mk-static' + (cls ? " " + cls : "") + '">' +
    (tm != null ? '<span class="mk-tm">' + esc(tm) + "</span>" : "") +
    '<span class="g-main"><span class="g-t">' + esc(title) + "</span></span>" + (v ? '<span class="g-v">' + esc(v) + "</span>" : "") + "</div>";
  function monkNowRows(iso) {
    const min = mkNowMin(), evs = monkPlanFor(iso);
    const cur = evs.filter(e => e.start <= min && min < e.end).sort((a, b) => (b.kind === "prayer") - (a.kind === "prayer") || b.start - a.start)[0];
    const nxt = evs.find(e => e.start > min);
    const pt = monkPrayerTimes(iso), np = monkSlots().map(s => ({ l: s.label, m: pt[s.at] })).find(p => p.m > min);
    let h = cur ? mkRow("Now", cur.title, "until " + mkHHMM(cur.end), "mk-cur") : mkRow("Now", "Free", "");
    if (nxt) h += mkRow(mkHHMM(nxt.start), nxt.title, "in " + mkDur(nxt.start - min));
    if (np && !(nxt && nxt.kind === "prayer" && Math.abs(nxt.start - np.m) < 20)) h += mkRow(mkHHMM(np.m), np.l, "adhan · in " + mkDur(np.m - min));
    return h;
  }
  function monkPrayerStreak(days, today) {
    const n = monkSlots().length, full = i => mkPrayed(days[i] || {}) === n;
    let s = 0, i = today;
    if (!full(i)) i = addDaysISO(i, -1);
    while (i >= MONK.from && full(i)) { s++; i = addDaysISO(i, -1); }
    return s;
  }
  V.monk = function () {
    // T-065: until the owner starts it there is no day, no score and no plan to
    // show: the 21 empty days and the one Start button (it opens the sheet).
    if (!MONK.from) {
      const col = '<div class="hcol">' + '<span class="hc"></span>'.repeat(7) + "</div>";
      return '<div class="view-enter mk">' + folio("Monk Mode", MONK.days + " days") +
        '<div class="card one mk-start"><div class="one-kind">' + MONK.days + " days</div>" +
        '<div class="heat" style="--wk:3" aria-hidden="true">' + col + col + col + "</div>" +
        '<button type="button" class="btn lg one-go" data-monk-start>Start Monk Mode</button></div></div>';
    }
    const iso = todayISO(), n = monkDay(iso), before = iso < MONK.from;
    const M = S.monk || {}, days = monkLive(M.days), d = days[iso] || {}, w = mkDow(iso), sc = monkScore(d);
    const from = Number(MONK.from.slice(8)) + " " + mkNice(MONK.from).split(" ").pop();
    const head = n ? "Day " + n + " of " + MONK.days : before ? "Starts " + from : MONK.days + " days done";
    const weeks = Math.ceil(MONK.days / 7), week = n ? "Week " + (Math.floor((n - 1) / 7) + 1) + " of " + weeks : "";
    const gh = (t, meta) => '<h2 class="ghead">' + esc(t) + (meta ? '<span class="gh-meta">' + esc(meta) + "</span>" : "") + "</h2>";
    const tick = on => on ? CHECK_SVG : '<span class="mk-ring"></span>';

    // ---- Now / Next, and the full day behind a disclosure ----
    const min = mkNowMin(), evs = monkPlanFor(iso);
    const nowHTML = gh("Now", "Plan") + '<div class="glist" id="mkNow">' + monkNowRows(iso) + "</div>" +
      '<details class="glist mk-day"><summary class="grow"><span class="g-main"><span class="g-t">Full day</span></span><span class="g-v">' + evs.length + " blocks</span></summary>" +
      evs.map(e => mkRow(mkHHMM(e.start), e.title, "", e.end <= min ? "muted-row" : "")).join("") + "</details>";

    // ---- Top 3 today: last night's plan, or the day-type defaults ----
    const plan = (M.plans || {})[iso] || {};
    const def = { business: "Decide the business idea: one hour, one page",
      content: w === 2 || w === 6 ? "Stream at 19:00, script ready by 18:00" : w === 0 || w === 3 ? "Cut 4–5 clips from the stream" : "Script one video, post one short",
      education: "Today’s Brickford lectures + their quizzes" };
    const topHTML = gh("Top 3 today", plan.at ? "Planned" : "") + '<div class="glist" id="mkTop3">' +
      [["business", "B"], ["content", "C"], ["education", "E"]].map(([k, g]) =>
        '<div class="grow mk-static mk-top"><span class="g-lead">' + g + '</span><span class="g-main"><span class="g-t">' + esc(plan[k] || def[k]) + "</span></span></div>").join("") + "</div>";

    // ---- A stepper row (hours and counts), the page's one stepper shape ----
    const numRow = ([k, l, step, target, cmp], attr) => {
      const v = +(d[k] || 0), good = cmp === ">=" ? v >= target : cmp === "<" ? d[k] != null && v < target : false;
      return '<div ' + (attr || "") + 'class="grow mk-static mk-num"><span class="g-main"><span class="g-t">' + l + '</span></span><span class="mk-step">' +
        '<button type="button" class="btn tiny bare" data-mk-num="' + k + '" data-d="' + -step + '" aria-label="Less: ' + l + '">−</button>' +
        '<output data-mk-out="' + k + '"' + (good ? ' class="mk-good"' : "") + ">" + v + (cmp ? " / " + target : "") + "</output>" +
        '<button type="button" class="btn tiny bare" data-mk-num="' + k + '" data-d="' + step + '" aria-label="More: ' + l + '">+</button></span></div>';
    };
    const toggle = (k, l, attr) => '<button type="button" ' + (attr || "") + 'class="grow mk-habit' + (d[k] ? " done-row" : "") + '" data-mk-habit="' + k + '" aria-pressed="' + !!d[k] + '">' +
      '<span class="g-lead">' + tick(!!d[k]) + '</span><span class="g-main"><span class="g-t">' + esc(l) + "</span></span></button>";

    // ---- T-057: the five priorities, in the owner's order ----
    const pt = monkPrayerTimes(iso), ps = monkPrayerStreak(days, iso), pr = d.prayers || {}, nSlots = monkSlots().length, pDone = mkPrayed(d);
    const ger = d.german && typeof d.german === "object" ? d.german : {}, gDone = MONK_GERMAN.filter(([g]) => ger[g]).length;
    const priHTML = gh("Priorities", sc.done + " of " + sc.n) + '<div class="glist" id="mkPri">' +
      '<div class="grow mk-static' + (pDone === nSlots ? " done-row" : "") + '" data-mk-pri="prayers"><span class="g-lead">' + tick(pDone === nSlots) + '</span><span class="g-main"><span class="g-t">Prayer on time</span></span><span class="g-v">' +
        (ps ? ps + "-day streak · " : "") + pDone + " of " + nSlots + "</span></div>" +
      '<div class="mk-chips">' + monkSlots().map(s => '<button type="button" class="mk-chip" data-mk-pray="' + s.k + '" aria-pressed="' + !!pr[s.k] + '">' +
        esc(s.label) + "<small>" + mkHHMM(pt[s.at]) + "</small></button>").join("") + "</div>" +
      toggle("nosin", "No sin today", 'data-mk-pri="nosin" ') +
      numRow(["work", "Work 10 h", 0.5, 10, ">="], 'data-mk-pri="work" ') +
      numRow(["bfh", "Brickford 3 h", 0.5, 3, ">="], 'data-mk-pri="bfh" ') +
      '<div class="grow mk-static' + (gDone === 4 ? " done-row" : "") + '" data-mk-pri="german"><span class="g-lead">' + tick(gDone === 4) + '</span><span class="g-main"><span class="g-t">German 1.5 h</span></span><span class="g-v">' + gDone + " of 4</span></div>" +
      '<div class="mk-chips mk-german">' + MONK_GERMAN.map(([g, l, mins]) => '<button type="button" class="mk-chip" data-mk-german="' + g + '" aria-pressed="' + !!ger[g] + '">' +
        l + "<small>" + mins + " min</small></button>").join("") + "</div></div>";

    // ---- Also: the rest of the day, done as before, not in the ring ----
    const alsoDone = MONK_HABITS.filter(([k]) => mkHabitDone(d, k)).length + (mkPhoneOk(d) ? 1 : 0);
    const alsoHTML = gh("Also", alsoDone + " of " + (MONK_HABITS.length + 1)) + '<div class="glist" id="mkAlso">' +
      MONK_HABITS.map(([k, l]) => toggle(k, l)).join("") + numRow(["phone", "Phone hours", 0.5, 2, "<"]) + "</div>";

    // ---- Numbers ----
    const NUMS = [["gym", "Gym", 1], ["shorts", "Short-form posted", 1],
      ["video", "Videos published", 1], ["scripts", "Scripts written", 1], ["stream", "Streams done", 1], ["clips", "Clips cut", 1], ["book", "Books finished", 1]];
    const numHTML = gh("Numbers") + '<div class="glist">' + NUMS
      .filter(([k]) => k !== "stream" || w === 2 || w === 6).filter(([k]) => k !== "clips" || w === 0 || w === 3 || (d.clips || 0) > 0)
      .map(r => numRow(r)).join("") + "</div>";

    // ---- This week (Sunday to Saturday) and this month ----
    const prog = (l, v, t) => { const p = Math.min(100, Math.round(100 * v / t));
      return '<div class="grow mk-static"><span class="g-main"><span class="g-t">' + l + '</span></span><span class="g-v">' + +v.toFixed(1) + " / " + t +
        '</span><span class="mk-bar" aria-hidden="true"><i style="width:' + p + '%"></i></span></div>'; };
    const ws = monkWeekStart(iso), wk = monkWeekSums(days, iso), mo = monkMonthSums(days, iso);
    const strip = x => x.replace(/^\w+ /, "");
    const sumHTML = gh("This week", strip(mkNice(ws)) + " – " + strip(mkNice(addDaysISO(ws, 6)))) + '<div class="glist">' + MONK_WEEK.map(([k, l, t]) => prog(l, wk[k], t)).join("") + "</div>" +
      gh("This month", new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })) + '<div class="glist">' + MONK_MONTH.map(([k, l, t]) => prog(l, mo[k], t)).join("") + "</div>";

    // ---- MONK.days days (21: 3 week columns x 7 days), by the day's score: the five priorities ----
    let cols = "", sum = 0, past = 0;
    for (let c = 0; c < weeks; c++) {
      cols += '<div class="hcol">';
      for (let r = 0; r < 7; r++) {
        const k = c * 7 + r;
        if (k >= MONK.days) { cols += '<span class="hc void"></span>'; continue; }
        const di = addDaysISO(MONK.from, k);
        if (di > iso) { cols += '<span class="hc' + '" title="' + esc(mkNice(di)) + '"></span>'; continue; }
        const p = monkScore(days[di]).pct;
        if (di < iso) { sum += p; past++; }
        const lv = p >= 90 ? "l4" : p >= 70 ? "l3" : p >= 40 ? "l2" : p > 0 ? "l1" : "l0";
        cols += '<span class="hc ' + lv + (di === iso ? " now" : "") + '" title="' + esc(mkNice(di)) + " · " + p + '%"></span>';
      }
      cols += "</div>";
    }
    const mapHTML = gh(MONK.days + " days", past ? "avg " + Math.round(sum / past) + "%" : "") +
      '<div class="glist mk-mapbox"><div class="heat" id="mkMap" style="--wk:' + weeks + '" role="img" aria-label="Daily score, ' + MONK.days + ' days">' + cols + "</div></div>";

    // ---- Focus this week: the weakest priority, and its one-line fix ----
    const f = monkFocus(days, iso);
    const focusHTML = gh("Focus this week") + '<div class="glist">' + (f
      ? '<div class="grow mk-static"><span class="g-main"><span class="g-t">' + esc(f.label) + " · " + f.rate + '%</span><span class="g-s">' + esc(f.fix) + "</span></span></div>"
      : mkRow(null, iso === MONK.from ? "Starts tomorrow" : "Starts " + Number(addDaysISO(MONK.from, 1).slice(8)) + " " + mkNice(MONK.from).split(" ").pop(), "", "muted-row")) + "</div>";

    // ---- Open loops ----
    const loops = M.loops || monkSeedLoops();
    const ids = Object.keys(loops).sort((a, b) => (!!loops[a].done - !!loops[b].done) || (loops[a].at || "").localeCompare(loops[b].at || "") || a.localeCompare(b, "en", { numeric: true }));
    const open = ids.filter(k => !loops[k].done).length;
    const loopHTML = gh("Open loops", open ? open + " open" : "") + '<div class="glist">' + (ids.length ? ids.map(k =>
      '<button type="button" class="grow mk-habit' + (loops[k].done ? " done-row" : "") + '" data-mk-loop="' + esc(k) + '" aria-pressed="' + !!loops[k].done + '">' +
      '<span class="g-lead">' + tick(!!loops[k].done) + '</span><span class="g-main"><span class="g-t">' + esc(loops[k].text) + "</span></span></button>").join("")
      : mkRow(null, "Nothing open", "", "muted-row")) + "</div>" +
      '<form class="glist mk-add" id="mkLoopForm"><div class="grow mk-static mk-field"><label for="mkLoopNew">New</label>' +
      '<input id="mkLoopNew" autocomplete="off" maxlength="200" placeholder="Something to close" value="' + esc(monkDraft.loop || "") + '">' +
      '<button type="submit" class="btn tiny ghost" data-mk-add>Add</button></div></form>';

    // ---- Plan tomorrow ----
    const tm = addDaysISO(iso, 1), tp = (M.plans || {})[tm] || {};
    const fld = (k, l) => { const v = monkDraft[k] != null ? monkDraft[k] : tp[k] || "", id = "mkPlan" + capFirst(k);
      return '<div class="grow mk-static mk-field"><label for="' + id + '">' + l + '</label><input id="' + id + '" data-mk-plan="' + k + '" autocomplete="off" maxlength="200" value="' + esc(v) + '"></div>'; };
    const planHTML = gh("Plan tomorrow", mkNice(tm)) + '<div class="glist">' + fld("business", "Business") + fld("content", "Content") + fld("education", "Education") + "</div>" +
      '<div class="mk-actions"><button type="button" class="btn" data-mk-save>Save tomorrow’s plan</button>' +
      (tp.at ? '<span class="mk-note">Saved for ' + esc(mkNice(tm)) + "</span>" : "") + "</div>";

    const extHTML = '<div class="glist mk-extbox"><a class="grow mk-ext" href="' + MONK.url + '" target="_blank" rel="noopener"><span class="g-main"><span class="g-t">Calendar and inbox</span></span></a></div>';

    return '<div class="view-enter mk">' + folio("Monk Mode", week || mkNice(iso)) +
      '<div class="card one mk-head"><div class="mk-hl"><div class="one-kind">' + (n ? RN(head) : esc(head)) + '</div><div class="one-hint">' + esc(mkNice(iso)) + (week ? '<span class="mk-wk"> · ' + RN(week) + "</span>" : "") + "</div></div>" +
      ringHTML(sc.pct, sc.pct + "%", "", "good", 64) + "</div>" +
      nowHTML + priHTML + topHTML + mapHTML + focusHTML + alsoHTML + numHTML + sumHTML + loopHTML + planHTML + extHTML + "</div>";
  };
  function wireMonk(root) {
    const iso = todayISO(), stamp = () => new Date().toISOString();
    const dayPatch = fn => { const m = monkStore(), d = Object.assign({}, m.days[iso]); fn(d); d.at = stamp(); m.days[iso] = d; monkSave(); render(); };
    $$("[data-mk-pray]", root).forEach(b => { b.onclick = () => dayPatch(d => { const p = Object.assign({}, d.prayers), k = b.dataset.mkPray; p[k] = !p[k]; d.prayers = p; }); });
    $$("[data-mk-german]", root).forEach(b => { b.onclick = () => dayPatch(d => {
      const g = Object.assign({}, d.german && typeof d.german === "object" ? d.german : {}), k = b.dataset.mkGerman; g[k] = !g[k]; d.german = g; }); });
    $$("[data-mk-habit]", root).forEach(b => { b.onclick = () => dayPatch(d => { const k = b.dataset.mkHabit; d[k] = !d[k]; }); });
    $$("[data-mk-num]", root).forEach(b => { b.onclick = () => dayPatch(d => {
      const k = b.dataset.mkNum; let v = Math.max(0, Math.round((+(d[k] || 0) + +b.dataset.d) * 2) / 2);
      if (k === "gym") v = Math.min(1, v);                    // one session a day
      d[k] = v; }); });
    $$("[data-mk-loop]", root).forEach(b => { b.onclick = () => {
      const m = monkStore(), l = m.loops[b.dataset.mkLoop]; if (!l) return;
      m.loops[b.dataset.mkLoop] = Object.assign({}, l, { done: !l.done, at: stamp() }); monkSave(); render(); }; });
    const form = $("#mkLoopForm", root);
    if (form) form.onsubmit = e => {
      e.preventDefault();
      const inp = $("#mkLoopNew", root), text = (inp.value || "").trim().slice(0, 200);
      if (!text) return;
      const m = monkStore();
      m.loops["l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)] = { text, done: false, at: stamp() };
      monkDraft.loop = ""; monkSave(); render();
    };
    const ln = $("#mkLoopNew", root);
    if (ln) ln.oninput = () => { monkDraft.loop = ln.value; };
    $$("[data-mk-plan]", root).forEach(i => { i.oninput = () => { monkDraft[i.dataset.mkPlan] = i.value; }; });
    // Typing is what a background repaint would interrupt; it waits, and runs on leaving the field.
    $$(".mk-field input", root).forEach(i => i.addEventListener("blur", bgReplay));
    const sv = $("[data-mk-save]", root);
    if (sv) sv.onclick = () => {
      const m = monkStore(), tm = addDaysISO(iso, 1), at = stamp(), p = { at };
      $$("[data-mk-plan]", root).forEach(i => { p[i.dataset.mkPlan] = (i.value || "").trim().slice(0, 200); });
      m.plans[tm] = p;
      m.days[iso] = Object.assign({}, m.days[iso], { plan: true, at });  // saving it is today's "Plan tomorrow"
      monkDraft = {}; monkSave(); render();
    };
    // Now / Next follows the clock: the rows are rewritten in place (a read,
    // nothing stored); a new day repaints the page.
    timerH = setInterval(() => {
      if (route() !== "/monk") return;
      if (todayISO() !== iso) { render({ background: true }); return; }
      const g = $("#mkNow"); if (g) g.innerHTML = monkNowRows(iso);
    }, 30000);
  }

  // T-080 PR 2: the phone's fifth tab. The same grouped list as the sidebar, for
  // everything the other four tabs do not hold: the daily places, Study tools,
  // Life and Settings. A read: links, the due count, and the glyphs the sidebar
  // already draws. Settings opens the one sheet (wired in wire(), not here).
  const MORE_GROUPS = [
    // T-083 #7: Practice and Week are tabs on the phone now (.more-tab hides them there); they go last in
    // their group so hiding them leaves no gap. Problems and Exams left the tab bar and show here again.
    ["", [["/record", "Proof"], ["/practice", "Practice"], ["/review", "Week"]]],
    ["Study tools", [["/workshop", "Problems"], ["/exams", "Exams"], ["/atlas", "The Atlas"], ["/calendar", "Calendar"], ["/library", "Library"]]],
    ["Life", [["/monk", "Monk Mode"], ["/treasury", "Treasury"]]],
  ];
  const MORE_ROUTES = ["/more"].concat(...MORE_GROUPS.map(g => g[1].map(x => x[0]))).filter(x => x !== "/practice" && x !== "/review");
  V.more = function () {
    const glyph = rt => { const g = $('#nav a[href="#' + rt + '"] svg'); return g ? g.outerHTML : ""; };
    const due = reviewsDue().length;
    // T-083 #7: Practice and Week are tabs in the phone's bar; .more-tab hides them here below 861px.
    const row = ([rt, t]) => '<a class="grow' + (rt === "/practice" || rt === "/review" ? " more-tab" : "") + '" href="#' + rt + '"><span class="g-lead">' + glyph(rt) + "</span>" +
      '<span class="g-main"><span class="g-t">' + esc(t) + "</span></span>" +
      (rt === "/review" && due ? '<span class="g-v">' + due + " due</span>" : "") + "</a>";
    return '<div class="view-enter more-page">' + folio("More") +
      MORE_GROUPS.map(([h, rows]) => (h ? '<h2 class="ghead">' + esc(h) + "</h2>" : "") +
        '<div class="glist">' + rows.map(row).join("") + "</div>").join("") +
      '<div class="glist more-set"><button type="button" class="grow" data-open-settings>' +
      '<span class="g-lead">' + (($("#settingsBtn svg") || {}).outerHTML || "") + "</span>" +
      '<span class="g-main"><span class="g-t">Settings</span><span class="g-s">theme, backup, sync</span></span></button></div>' +
      "</div>";
  };

  V.notFound = function (r) {
    return '<div class="view-enter">' + folio("Not found") + '<div class="page-head">' +
      '<div class="sub">Nothing in Brickford answers to <code>#' + esc(r) + "</code>. It may have been renamed, or the link may be old.</div></div>" +
      '<div class="card one"><div class="one-kind">Back to today</div>' +
      '<p class="one-hint">The day\u2019s lectures, and the next one to open.</p>' +
      '<a class="btn lg one-go" href="#/">Open Today' + CHEV + "</a></div>" +
      '<div class="row-actions"><a class="btn ghost" href="#/atlas">The Atlas</a>' +
      '<a class="btn ghost" href="#/guide">Handbook</a></div></div>';
  };

  V.doc = function (id) {
    const d = DOCS.find(x => x.id === id);
    if (!d) return "<p>Unknown document.</p>";
    setTimeout(async () => {
      const host = $("#docHost");
      try {
        const res = await fetch(d.file);
        if (!res.ok) throw new Error(res.status);
        host.innerHTML = md(await res.text());
      } catch (e) {
        host.innerHTML = '<p style="color:var(--bad);">Could not load ' + esc(d.file) + " — make sure you launched via Brickford.bat (the server must serve the career-path folder).</p>";
      }
    }, 0);
    return '<div class="view-enter"><div class="page-head"><div class="kicker"><a href="#/library">Library</a></div><h1>' + esc(d.title) + '</h1></div><div class="card prose" id="docHost">Loading…</div></div>';
  };

  // ---------- actions ----------
  function wire(root, route) {
    if (route === "/monk") wireMonk(root);
    $$("[data-monk-start]", root).forEach(b => { b.onclick = monkStartSheet; });
    $$("[data-open-settings]", root).forEach(b => { b.onclick = openSettings; });   // T-080 PR 2: the More page's Settings row   // T-065: the page's and the dashboard's Start
    // A lecture's player, if one was just drawn: start the handshake.
    // And again the moment the frame has loaded: whatever was said before
    // that went to a page that was not the player yet.
    const yt = $(".video-frame iframe[data-k]", root);
    if (yt) { hailPlayer(yt); yt.addEventListener("load", () => hailPlayer(yt)); probeNet(); }
    // T-058 r2: a panel drawn for netDown (not for navigator.onLine) asks the
    // network itself: an answer puts the frame back (netState → videoBack).
    // Nothing else would, while the panel stands where the frame would ask.
    if ($(".video-off[data-frame]", root) && !offline()) probeNet();
    // T-043: the lecture's quiz, mounted once the view is on screen — never
    // from the render, which only leaves the empty mount.
    const lq = $("#lqMount", root);
    if (lq && window.DAR.Quiz && lessonQuiz(lq.dataset.k)) {
      const k = lq.dataset.k;
      DAR.Quiz.mount(lq, { title: "Lecture quiz", course: "", questions: lessonQuiz(k) }, {
        mastery: true,
        onRewatch: at => expandVideo(at),
        onFinish: res => { recordQuizPass(k, res); render(); toast("Passed. " + res.firstTry + " of " + res.total + " on the first try."); },
      });
    }
    // T-067 step 3: the lecture's Practice block (its handlers write; the render did not).
    const prl = $(".pr-list", root);
    if (prl) wirePractice(prl);
    // T-026a: the Courses filter. In memory, and a swap of the shelf alone:
    // no save() (a render is a read, and this is not even a render), and no
    // render(), so the page keeps its scroll.
    $$("[data-shelf]", root).forEach(b => {
      b.onclick = () => {
        courseFilter = b.dataset.shelf;
        const shelf = $("#shelf", root);
        if (shelf) shelf.innerHTML = shelfHTML(courseFilter);
        $$("[data-shelf]", root).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      };
    });
    // T-080 PR 2: the Treasury forms, one at a time. A swap of what is shown, no
    // save() and no render(), as the Courses filter does.
    $$("[data-trpane]", root).forEach(b => {
      b.onclick = () => {
        trPane = b.dataset.trpane;
        $$("[data-trpane]", root).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        $$(".tr-pane", root).forEach(p => { p.hidden = p.dataset.pane !== trPane; });
      };
    });
    // T-028: the Practice tabs. In memory, and a swap of the pane alone, as
    // the Courses filter is: no save(), no render(). A recording in progress
    // is stopped (and kept) first, as leaving a recorder does.
    $$("[data-ptab]", root).forEach(b => {
      b.onclick = () => {
        practiceTab = b.dataset.ptab;
        if (rec) recStop();
        // The view on screen now, and the pick by value (review 3): never the
        // nodes this handler was bound with, which a render may have replaced.
        const pane = $("#view .pr-pane");
        if (pane) paintPane(pane);
        $$("#view [data-ptab]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.ptab === practiceTab)));
      };
    });
    // The recordings: read from IndexedDB once the view is on screen.
    if ($("#prClips", root)) clipsPaint();
    // generic data-act buttons
    $$("[data-act]", root).forEach(b => {
      b.onclick = () => {
        const act = b.dataset.act;
        if (act === "studied") {
          // Guard the action, not just the button. Hiding the control is the UI;
          // refusing the write is what keeps the ledger true if it is ever
          // reachable another way.
          if (isRestDay(todayISO()) && todayISO() >= D.START_DATE) {
            toast(REST_NAME + " is a rest day — nothing to mark.");
            return;
          }
          if (!S.studyDays.includes(todayISO())) { S.studyDays.push(todayISO()); logEvent("day", todayISO(), {}); }
          save(); render();
          toast("Counted. The chain grows.");
        } else if (act === "syncShowTok" || act === "syncHideTok") {
          const box = $("#tokBox");
          if (box) box.hidden = act === "syncHideTok";
        } else if (act === "syncCopyTok") {
          const el = $("#tokOut");
          if (!el) return;
          el.select();
          // navigator.clipboard needs a secure context and is absent in some
          // in-app browsers; execCommand still works where it is not.
          const done = () => toast("Copied. Paste it on the other device and press Connect.");
          if (navigator.clipboard && navigator.clipboard.writeText)
            navigator.clipboard.writeText(el.value).then(done, () => { document.execCommand("copy"); done(); });
          else { document.execCommand("copy"); done(); }
        } else if (act === "recToggle") {
          recToggle(b.dataset.kind);
        } else if (act === "repBank" || act === "repStory" || act === "repHumor" || act === "repReview") {
          // Guard the write, not just the control: a rep must carry a payload or
          // it does not exist. This is the same discipline as verified-vs-done on
          // a lecture, and it is the only reason the rest of the record is worth
          // anything - a "mark as done" with nothing behind it is a lie you told
          // yourself in a form you will later read as evidence.
          const iso = todayISO();
          if (isRestDay(iso) && iso >= D.START_DATE) {
            toast(REST_NAME + " is a rest day \u2014 nothing owed.");
            return;
          }
          const val = id => { const el = $("#" + id); return el ? el.value.trim() : ""; };
          if (act === "repBank") {
            const what = val("bankWhat");
            if (!what) { toast("Write what happened first \u2014 an empty entry is not an entry."); return; }
            logRep("bank", { date: iso, what: what, why: val("bankWhy") }, { date: iso });
            toast("Logged. The bank is the input to every other rep.");
          } else if (act === "repStory") {
            const secs = +val("repSecs") || 0;
            if (!secs) { toast("How long was it? The 90-second cap is the teacher."); return; }
            logRep("story", { date: iso, seconds: secs, takes: +val("repTakes") || 1, from: val("repWhich") }, { date: iso, seconds: secs });
            toast(secs <= 90 ? "Logged, and inside 90s." : "Logged \u2014 " + secs + "s. The cap is 90.");
          } else if (act === "repHumor") {
            const attempts = [0, 1, 2, 3, 4].map(i => val("joke" + i));
            const n = attempts.filter(Boolean).length;
            if (n < 5) { toast("Five attempts, not " + n + ". Volume is the mechanic."); return; }
            const k = +val("jokeKeep") || 0;
            logRep("humor", { date: iso, attempts: attempts, keeper: k >= 1 && k <= 5 ? k : 0 }, { date: iso, keeper: k });
            toast(k ? "Logged, one keeper." : "Logged. No keeper this week \u2014 that is a normal week.");
          } else {
            const notes = val("revNotes");
            if (!notes) { toast("A review with no writing is a rewatch."); return; }
            logRep("review", { date: iso, notes: notes }, { date: iso });
            toast("Review logged.");
          }
          save(); render();
        } else if (act === "resetStreak") {
          // Deliberately the smallest possible reset: it moves the line the
          // counter starts from and touches nothing else. Deleting the sealed
          // days would take the heatmap, the day count and the calendar with
          // them, and none of that stopped being true.
          const was = streak();
          if (!confirm("Reset the streak to zero?\n\nThe counter starts again from today. Every sealed day stays in the record — the heatmap, the day count and the chain are untouched.")) return;
          S.settings.streakFrom = todayISO();
          logEvent("streak", todayISO(), { was: was, best: bestStreak() });
          save(); render();
          toast("Streak reset. It starts again when you seal a day.");
        } else if (act === "revealFig" || act === "hideFig") {
          const st = conceptState(b.dataset.cid);
          st.revealed = act === "revealFig";
          save(); render();
        } else if (act === "sketchClear") {
          const cv = $("#sketchPad");
          if (cv) { const g = cv.getContext("2d"); g.clearRect(0, 0, cv.width, cv.height); sketchDirty = false; }
        } else if (act === "sketchSave") {
          const cv = $("#sketchPad"), id = b.dataset.cid;
          if (!cv) return;
          // Downscale hard: storage is a few megabytes total and sketches are
          // the only thing here that could ever fill it.
          const small = document.createElement("canvas");
          small.width = 320; small.height = 180;
          small.getContext("2d").drawImage(cv, 0, 0, 320, 180);
          const png = small.toDataURL("image/png");
          const st = conceptState(id);
          st.sketches = (st.sketches || []).concat([{ date: todayISO(), png: png }]).slice(-2);
          try { save(); } catch (e) {
            st.sketches = st.sketches.slice(-1);
            try { save(); toast("Storage is tight — keeping only the newest sketch."); }
            catch (e2) { st.sketches = []; save(); toast("Out of storage. Export a backup, then clear old sketches."); return; }
          }
          render(); toast("Sketch saved. Now reveal and compare.");
        } else if (act === "startSummaryCheck") {
          const sm = (D.SUMMARIES || {})[sumKey(b.dataset.k)];
          const mount = $("#sumCheck");
          if (!sm || !mount || !window.DAR.Quiz) return;
          DAR.Quiz.mount(mount, { title: "Summary check", course: "Review", perSitting: sm.checks.length, questions: sm.checks }, {
            onFinish(res) { logEvent("summary-check", b.dataset.k, { pct: res.pct }); save(); },
            onExit() { render(); },
          });
        } else if (act === "startProbe") {
          const c = conceptById(b.dataset.cid);
          const mount = $("#probeMount");
          if (!c || !mount || !window.DAR.Quiz) return;
          const st = conceptState(c.id);
          st.attempts = (st.attempts || 0) + 1; save();
          DAR.Quiz.mount(mount, { title: c.title, course: (D.COURSES.find(x => x.id === c.course) || {}).code || "", perSitting: c.probes.length, questions: c.probes }, {
            onFinish(res) {
              const s2 = conceptState(c.id);
              if (res.pct === 100) {
                const already = s2.proven;
                s2.proven = true; s2.provenAt = todayISO();
                if (!already) { scheduleReview(cKey(c.id), 0); logEvent("concept", c.id, { proven: true }); }
                save();
                toast(already ? "Still solid." : "Proven — first recall in " + BOXES[0] + " days.");
              } else {
                logEvent("probe", c.id, { pct: res.pct });
                save();
                toast(res.pct + "% — read the misses, then sit it again.");
              }
            },
            onExit() { render(); },
          });
        } else if (act === "syncConnect") {
          const v = $("#ghTok") ? $("#ghTok").value.trim() : "";
          if (!v) { toast("Paste the token first."); return; }
          try { localStorage.setItem("brickford_gh_token", v); } catch (e) { toast("Could not store the token."); return; }
          // A new token deserves a fresh verdict — the old one's rejection must
          // not keep this device latched off.
          syncQuiet++; S.settings.syncError = null; save(); syncQuiet--;
          render(); toast("Connected. Pull to bring this device up to date.");
        } else if (act === "aiKeySave") {
          // T-067 step 3: the Anthropic key, on this device only. No save(): it is not in S.
          const v = $("#aiKeyIn") ? $("#aiKeyIn").value.trim() : "";
          if (!v) { toast("Paste the key first."); return; }
          try { localStorage.setItem(AI_KEY, v); } catch (e) { toast("Could not store the key."); return; }
          render(); toast("Key saved on this device.");
        } else if (act === "aiKeyForget") {
          try { localStorage.removeItem(AI_KEY); } catch (e) {}
          render(); toast("Key forgotten.");
        } else if (act === "copyWeek") {
          const w = weekText(), out = $("#weekOut");
          const show = () => { if (out) { out.value = w.text; out.hidden = false; out.select(); } toast("Select and copy the text below."); };
          try {
            navigator.clipboard.writeText(w.text).then(() => toast("Copied " + w.n + " answer" + (w.n === 1 ? "" : "s") + ". Paste them into a chat."), show);
          } catch (e) { show(); }
        } else if (act === "syncForget") {
          try { localStorage.removeItem("brickford_gh_token"); } catch (e) {}
          syncQuiet++; S.settings.syncError = null; save(); syncQuiet--;
          render(); toast("Token forgotten.");
        } else if (act === "syncPull" || act === "syncPush") {
          runSync(act === "syncPull" ? "pull" : "push", t => { const m = $("#syncMsg"); if (m) m.innerHTML = t; });
        } else if (act === "toggleAdv") {
          // The rare tools live in a box the page already rendered; the row just
          // reveals it. No re-render, so the scroll position does not move under
          // the thumb (apple-design 1: nothing on the input path that is not
          // essential).
          const box = $("#advBox");
          if (box) { box.hidden = !box.hidden; if (!box.hidden) box.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
        } else if (act === "exMore") {
          // T-026b: the locked exams past the sixth, shown in place. In memory.
          $$("[data-ex-more]").forEach(el => { el.hidden = false; });
          b.remove();
        } else if (act === "lbMore") {
          // T-026c: the outside links past the fifth, shown in place. In
          // memory; the first of them takes the focus the button had.
          const rest = $$("[data-lb-more]");
          rest.forEach(el => { el.hidden = false; });
          b.remove();
          if (rest[0]) rest[0].focus();
        } else if (act === "copyHead") {
          const h = chainHead();
          if (navigator.clipboard) navigator.clipboard.writeText(h).then(() => toast("Head hash copied."), () => toast(h));
          else toast(h);
        } else if (act === "exportRecord") {
          const blob = new Blob([JSON.stringify(recordBundle(), null, 2)], { type: "application/json" });
          const a2 = document.createElement("a");
          a2.href = URL.createObjectURL(blob);
          a2.download = "brickford-record-" + todayISO() + ".json";
          a2.click(); URL.revokeObjectURL(a2.href);
          toast("Record exported — " + S.ledger.length + " entries.");
        } else if (act === "addAnchor") {
          const where = ($("#anWhere") && $("#anWhere").value.trim()) || "";
          const url = ($("#anUrl") && $("#anUrl").value.trim()) || "";
          if (!where && !url) { toast("Say where you published it."); return; }
          if (!S.ledger.length) { toast("Nothing to anchor yet."); return; }
          S.anchors.push({ date: todayISO(), head: chainHead(), where: where, url: url });
          save(); render(); toast("Anchored. Its public timestamp now backs this record.");
        } else if (act === "pickRecord") {
          if ($("#recFile")) $("#recFile").click();
        } else if (act === "backup") {
          exportBackup();
        } else if (act === "rewatch") {
          expandVideo(null);
        } else if (act === "toggleDone" || act === "saveNotes" || act === "saveLesson" || act === "verify" || act === "unverify") {
          const m = location.hash.match(/#\/lesson\/([^/]+)\/(\d+)\/(\d+)/);
          if (!m) return;
          const k = lessonKey(m[1], +m[2], +m[3]);
          const st = S.lessons[k] || { done: false, notes: "", checks: [] };
          st.checks = st.checks || [];   // T-074: a frozen entry can be { scheduledFor } alone
          // always carry the open editors into state so nothing is lost
          if ($("#lessonNotes")) st.notes = $("#lessonNotes").value;
          if ($("#lessonRecall")) st.recall = $("#lessonRecall").value;
          const cs = D.COURSES.find(x => x.id === m[1]);
          const ls = cs && cs.units[+m[2]] ? cs.units[+m[2]].lessons[+m[3]] : null;
          if (act === "toggleDone") {
            st.done = !st.done;
            // T-074: the first mark stamps firstDoneAt, once; an unmark never writes it.
            if (st.done) { st.doneAt = todayISO(); if (!st.firstDoneAt) st.firstDoneAt = new Date().toISOString(); }
            else delete st.doneAt;
          }
          if (act === "verify") {
            if (!lessonCanVerify(st, ls, k)) { S.lessons[k] = st; save(); render(); toast("Finish the four gates first."); return; }
            st.verified = true; st.verifiedAt = todayISO();
            if (!st.done) { st.done = true; st.doneAt = st.doneAt || todayISO(); if (!st.firstDoneAt) st.firstDoneAt = new Date().toISOString(); }
            S.lessons[k] = st;
            scheduleReview(k, 0);
            logEvent("verified", k, { solved: st.solved || 0 });
            save(); render();
            toast("Proven. First recall check in " + BOXES[0] + " days.");
            return;
          }
          if (act === "unverify") {
            st.verified = false; delete st.verifiedAt; delete S.review[k];
            S.lessons[k] = st; logEvent("unverified", k, {}); save(); render();
            toast("Unverified."); return;
          }
          S.lessons[k] = st; save();
          if (act === "toggleDone") { logEvent("lesson", k, { done: st.done }); render(); toast(st.done ? (lessonCleared(k) ? "Marked watched." : "Marked watched — now its quiz.") : "Unmarked."); }
          else { render(); toast("Saved."); }
        } else if (act === "saveDiag") {
          const m = location.hash.match(/#\/diag\/(.+)/);
          const v = parseFloat($("#diagScore").value);
          if (!isFinite(v)) { toast("Enter the honest number."); return; }
          S.diag[m[1]] = { score: Math.round(v), date: todayISO() };
          logEvent("diagnostic", m[1], { score: Math.round(v) }); save(); render();
          toast(v >= 70 ? "Verified. Full speed." : "Recorded. The gap block begins — truth over comfort.");
        } else if (act === "saveDiagDone") {
          const m = location.hash.match(/#\/diag\/(.+)/);
          S.diag[m[1]] = { score: null, date: todayISO() };
          logEvent("diagnostic", m[1], { score: null }); save(); render(); toast("Diagnostic marked complete.");
        } else if (act === "logWeek") {
          const w = revisionWeekOf(todayISO());      // T-056 r2: the revision week, as the page shows it
          // T-083 #4: before the week's Sunday a seal is early, and early asks
          // first. Decided here from the date, never from the button's label,
          // so no path writes a week before Sunday without the confirm.
          const sun = revisionWeek(w).sun;
          if (todayISO() < sun && !b.dataset.confirmed) {
            const n = daysBetween(todayISO(), sun);
            askSheet({
              title: "Seal week " + w + " early?",
              lede: "The week opens for sealing on " + esc(new Date(sun + "T00:00:00").toLocaleString("en-US", { weekday: "long" })) + " " + esc(shortDay(sun)) +
                ", in " + n + " day" + (n === 1 ? "" : "s") + ". Sealing now records it as it stands today" +
                ($("#rvShipped").value.trim() ? "" : ", with nothing shipped, which is a failed week") +
                ", and adds it to the chain. You can seal it again before Sunday ends; the record keeps both.",
              go: "Seal early",
            }, () => { b.dataset.confirmed = "1"; b.click(); delete b.dataset.confirmed; });
            return;
          }
          const entry = {
            week: w, date: todayISO(),
            shipped: $("#rvShipped").value.trim(),
            dsa: +$("#rvDsa").value || 0,
            posts: +$("#rvPosts").value || 0,
            revenue: +$("#rvRev").value || 0,
            notes: $("#rvNotes").value.trim(),
          };
          // T-056 r3: re-sealing replaces this week's entry; one from an earlier
          // start with the same number is kept, and the new one appended.
          const wFrom = revisionWeek(w).from;
          const i = S.weeks.findIndex(x => +x.week === w && (x.date || "") >= wFrom);
          if (i >= 0) S.weeks[i] = entry; else S.weeks.push(entry);
          logEvent("week", "week" + w, { shipped: entry.shipped, dsa: entry.dsa, posts: entry.posts, revenue: entry.revenue });
          save(); render();
          toast(entry.shipped ? "Week " + w + " sealed." : "Week " + w + " sealed — as a failed week. Next week answers it.");
        } else if (act === "saveOffer") {
          S.treasury.offer = $("#trOffer").value; save(); toast("Offer saved.");
        } else if (act === "addClient") {
          const name = $("#clName").value.trim();
          if (!name) return;
          if (S.treasury.clients.length >= 2 && !confirm("The cap is 2 clients. The cap protects the Deep Track. Add anyway?")) return;
          S.treasury.clients.push({ name, project: $("#clProject").value.trim(), price: +$("#clPrice").value || 0 });
          save(); render();
        } else if (act === "addEntry") {
          const amount = +$("#enAmount").value;
          if (!amount) return;
          S.treasury.entries.push({ date: todayISO(), amount, note: $("#enNote").value.trim() });
          save(); render(); toast(fmtBHD(amount) + " recorded.");
        } else if (act === "saveCalStart") {
          const v = $("#calStart").value.trim();
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) { toast("Use 24h HH:MM, e.g. 08:00."); return; }
          S.settings.dailyStart = v; save(); render();
          toast("Start time saved — links updated.");
        } else if (act === "downloadIcs") {
          const blob = new Blob([buildICS()], { type: "text/calendar" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "brickford.ics";
          a.click();
          URL.revokeObjectURL(a.href);
          toast("brickford.ics downloaded — import it into Google Calendar.");
        }
      };
    });
    // lesson ritual checks
    $$("[data-check]", root).forEach(cb => {
      cb.onchange = () => {
        const m = location.hash.match(/#\/lesson\/([^/]+)\/(\d+)\/(\d+)/);
        if (!m) return;
        const k = lessonKey(m[1], +m[2], +m[3]);
        const st = S.lessons[k] || { done: false, notes: "", checks: [] };
        st.checks = st.checks || [];   // T-074: a frozen entry can be { scheduledFor } alone
        st.checks[+cb.dataset.check] = cb.checked;
        // carry the open editors so a re-render cannot discard unsaved text
        if ($("#lessonNotes")) st.notes = $("#lessonNotes").value;
        if ($("#lessonRecall")) st.recall = $("#lessonRecall").value;
        S.lessons[k] = st; save(); render();
      };
    });
    // T-069: a checkpoint tick. One save(), and the counts repainted in place, so
    // a folded or opened checkpoint stays as the reader left it.
    $$("[data-cp-tick]", root).forEach(cb => {
      cb.onchange = () => {
        const [cid, iid] = cb.dataset.cpTick.split("|");
        if (!cpToggle(cid, iid, cb.checked)) { cb.checked = !cb.checked; return; }
        save();
        const v = checkpointsView().find(x => x.id === cid), meta = root.querySelector('[data-cp-meta="' + cid + '"]');
        if (v && meta) meta.textContent = cpMeta(v);
      };
    });
    // problem tracker
    $$("[data-prob]", root).forEach(cb => {
      cb.onchange = () => {
        S.problems[cb.dataset.prob] = cb.checked ? todayISO() : false; save();
        logEvent("problem", cb.dataset.prob, { solved: cb.checked });
        const c = D.COURSES.find(x => x.tracker);
        // update header count without full rerender
        const n = dsaCount();
        const strong = root.querySelector(".bar.teal + div strong");
        if (strong) strong.textContent = n + " / 150";
        const bar = root.querySelector(".bar.teal > i");
        if (bar) bar.style.transform = "scaleX(" + n / 150 + ")";
        if (n === 150) toast("One hundred and fifty. The gate number is met.");
      };
    });
    // calendar month grid
    $$("[data-cal-day]", root).forEach(c => {
      c.onclick = () => { calSel = c.dataset.calDay; render(); };
    });
    $$("[data-cal-nav]", root).forEach(b => {
      b.onclick = () => {
        const nav = b.dataset.calNav;
        if (nav === "today") { calCursor = todayISO().slice(0, 7); calSel = todayISO() > D.START_DATE ? todayISO() : D.START_DATE; }
        else {
          const [y, m] = (calCursor || todayISO().slice(0, 7)).split("-").map(Number);
          const nd = new Date(y, m - 1 + (nav === "next" ? 1 : -1), 1);
          calCursor = nd.getFullYear() + "-" + pad2(nd.getMonth() + 1);
        }
        if (b.closest(".cd-seg")) dayRender("#view .cd-seg [data-cal-nav='today']");
        else render();
      };
    });
    // T-026c: the day view's ‹ and › step the selected day (never before day
    // 1), and the grid follows it into the next month. In memory, no save.
    $$("[data-cal-step]", root).forEach(b => {
      b.onclick = () => {
        let d = addDaysISO(calSel || todayISO(), +b.dataset.calStep);
        if (d < D.START_DATE) d = D.START_DATE;
        calSel = d; calCursor = d.slice(0, 7);
        dayRender("#view .cd-seg [data-cal-step='" + b.dataset.calStep + "']");
      };
    });
    // workshop labs + proof URLs + psets + electives
    $$("[data-lab]", root).forEach(cb => {
      cb.onchange = () => {
        const st = S.labs[cb.dataset.lab] || { done: false, proof: "" };
        st.done = cb.checked;
        S.labs[cb.dataset.lab] = st; save();
        logEvent("lab", cb.dataset.lab, { done: st.done });
        // The proof field only exists once the lab is ticked, so it has to be
        // put there now — the toast says "paste the proof URL below it", and
        // without this there was nothing below it to paste into. Inserted in
        // place rather than by re-rendering, so the page does not jump and the
        // cursor lands in the field the toast is talking about.
        const box = cb.closest("label") && cb.closest("label").parentElement;
        if (box) {
          const existing = box.querySelector("[data-proof]");
          if (st.done && !existing) {
            const inp = document.createElement("input");
            inp.type = "text";
            inp.setAttribute("data-proof", cb.dataset.lab);
            inp.placeholder = "Proof URL — repo, post, or screenshot";
            inp.value = st.proof || "";
            inp.style.marginTop = "8px";
            box.appendChild(inp);
            wireProof(inp);
            inp.focus();
          } else if (!st.done && existing) {
            const note = existing.nextElementSibling;
            if (note && note.classList.contains("note")) note.remove();
            existing.remove();
          }
        }
        if (cb.checked) toast("Lab shipped. Paste the proof URL below it.");
      };
    });
    $$("[data-proof]", root).forEach(wireProof);
    function wireProof(inp) {
      inp.onchange = () => {
        const st = S.labs[inp.dataset.proof] || { done: false, proof: "" };
        st.proof = inp.value.trim();
        S.labs[inp.dataset.proof] = st; save();
        toast("Proof recorded.");
      };
    }
    $$("[data-pset]", root).forEach(cb => {
      // T-045: a set ticked done leaves "Due now" at once, so the page is
      // rebuilt (a foreground render: the reader acted), with the folds that
      // were open kept open.
      cb.onchange = () => {
        S.psets[cb.dataset.pset] = cb.checked; save();
        const open = $$("#view details[open][id]").map(d => d.id);
        render({ after: () => open.forEach(id => { const d = document.getElementById(id); if (d) d.open = true; }) });
      };
    });
    $$("[data-niche]", root).forEach(b => {
      b.onclick = () => {
        S.treasury.niche = b.dataset.niche;
        save(); render();
        if (b.dataset.niche) toast("Niche locked. Ten pitches minimum before you judge it.");
      };
    });
    $$("[data-elective]", root).forEach(b => {
      b.onclick = () => {
        const id = b.dataset.elective;
        const cur = S.electives[id];
        if (!cur) S.electives[id] = "planned";
        else if (cur === "planned") S.electives[id] = "done";
        else delete S.electives[id];
        save(); render();
      };
    });
    // Interactive figure, if this concept has one.
    const labEl = $("#labMount", root);
    if (labEl && D.LAB && D.LAB[labEl.dataset.lab]) {
      labEl.innerHTML = "";
      D.LAB[labEl.dataset.lab].mount(labEl);
    }
    // Sketch pad: pointer drawing, restored nothing — the point is a blank page.
    if ($("#sketchPad", root)) {
      const cv = $("#sketchPad", root), g = cv.getContext("2d");
      let drawing = false;
      const themeInk = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#2b2118";
      g.lineWidth = 2.4; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = themeInk;
      const at = ev => {
        const r = cv.getBoundingClientRect();
        return [(ev.clientX - r.left) * (cv.width / r.width), (ev.clientY - r.top) * (cv.height / r.height)];
      };
      cv.addEventListener("pointerdown", ev => {
        drawing = true; sketchDirty = true; cv.setPointerCapture(ev.pointerId);
        const [x, y] = at(ev); g.beginPath(); g.moveTo(x, y);
      });
      cv.addEventListener("pointermove", ev => {
        if (!drawing) return;
        ev.preventDefault();
        const [x, y] = at(ev); g.lineTo(x, y); g.stroke();
      });
      const stop = () => { drawing = false; };
      cv.addEventListener("pointerup", stop);
      cv.addEventListener("pointerleave", stop);
    }
    // Concept graph nodes navigate.
    $$("[data-concept]", root).forEach(n => {
      const go = () => { location.hash = "#/concept/" + n.dataset.concept; };
      n.onclick = go;
      n.onkeydown = ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } };
    });
    // 3-minute blank-page recall timer
    $$('[data-act="recallTimer"]', root).forEach(b => {
      b.onclick = () => {
        // T-043's Go deeper tile: the recall lives in the Prove disclosure.
        if (b.dataset.openProve && $("#proveBox", root)) $("#proveBox", root).open = true;
        const clock = $("#recallClock", root);
        if (!clock) return;
        let left = 180;
        clearInterval(timerH);
        const tick = () => {
          clock.textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " left";
          if (left <= 0) { clearInterval(timerH); clock.textContent = "time — stop writing, now compare"; toast("Recall window closed. Compare against the source."); }
          left--;
        };
        tick();
        timerH = setInterval(tick, 1000);
        const ta = $("#lessonRecall", root);
        if (ta) ta.focus();
      };
    });
    // problems solved unaided
    $$("[data-solve]", root).forEach(b => {
      b.onclick = () => {
        const m = location.hash.match(/#\/lesson\/([^/]+)\/(\d+)\/(\d+)/);
        if (!m) return;
        const k = lessonKey(m[1], +m[2], +m[3]);
        const st = S.lessons[k] || { done: false, notes: "", checks: [] };
        if ($("#lessonNotes", root)) st.notes = $("#lessonNotes", root).value;
        if ($("#lessonRecall", root)) st.recall = $("#lessonRecall", root).value;
        st.solved = Math.max(0, (st.solved || 0) + (+b.dataset.solve));
        S.lessons[k] = st; save(); render();
      };
    });
    // recall grading: forgetting resets the interval, solid recall extends it
    $$("[data-recall]", root).forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.k, grade = btn.dataset.recall;
        const rv = S.review[k];
        if (!rv) return;
        if (grade === "forgot") { rv.lapses = (rv.lapses || 0) + 1; scheduleReview(k, 0); S.review[k].lapses = rv.lapses; }
        else if (grade === "shaky") { const l = rv.lapses || 0; scheduleReview(k, rv.box); S.review[k].lapses = l; }
        else { const l = rv.lapses || 0; scheduleReview(k, (rv.box || 0) + 1); S.review[k].lapses = l; }
        logEvent("recall", k, { grade: grade, box: S.review[k].box });
        save(); render();
        toast(grade === "solid" ? "Solid — next check in " + BOXES[S.review[k].box] + " days."
          : grade === "shaky" ? "Held at " + BOXES[S.review[k].box] + " days."
          : "Reset — back in " + BOXES[0] + " days. That is the system working.");
      };
    });
    // heatmap day -> that day in the calendar
    $$("[data-hday]", root).forEach(el => {
      el.onclick = () => {
        calSel = el.dataset.hday; calCursor = calSel.slice(0, 7);
        location.hash = "#/calendar";
      };
    });
    $$("[data-delanchor]", root).forEach(b => {
      b.onclick = () => { S.anchors.splice(+b.dataset.delanchor, 1); save(); render(); toast("Anchor removed."); };
    });
    // verify an exported record file, independently of the live state
    if ($("#recFile", root)) {
      $("#recFile", root).onchange = ev => {
        const f = ev.target.files && ev.target.files[0];
        const out = $("#recResult", root);
        if (!f || !out) return;
        const rd = new FileReader();
        rd.onload = () => {
          let bundle;
          try { bundle = JSON.parse(rd.result); } catch (e) { out.innerHTML = '<span style="color:var(--bad);">Not valid JSON.</span>'; return; }
          const entries = bundle.entries || [];
          if (!entries.length) { out.innerHTML = '<span style="color:var(--bad);">No entries in that file.</span>'; return; }
          const chain = verifyChain(entries);
          // if the file ships preimages, confirm they hash to the stated hash
          let preOk = true, preBad = -1;
          entries.forEach((e, i) => {
            if (preOk && typeof e.preimage === "string") {
              if (sha256(e.preimage) !== e.hash || e.preimage !== preimage(e)) { preOk = false; preBad = i; }
            }
          });
          if (chain.ok && preOk)
            out.innerHTML = '<span style="color:var(--good);">✓ ' + entries.length + " entries verify · " +
              esc(entries[0].ts.slice(0, 10)) + " → " + esc(entries[entries.length - 1].ts.slice(0, 10)) +
              ' · head ' + esc(String(entries[entries.length - 1].hash).slice(0, 12)) + "…</span>";
          else if (!chain.ok)
            out.innerHTML = '<span style="color:var(--bad);">✗ chain breaks at entry ' + chain.brokenAt + " of " + entries.length + "</span>";
          else
            out.innerHTML = '<span style="color:var(--bad);">✗ entry ' + preBad + " does not hash to its stated value</span>";
        };
        rd.readAsText(f);
      };
    }
    // gates
    $$("[data-gate]", root).forEach(b => {
      b.onclick = () => gateSheet(+b.dataset.gate, b.dataset.gateDo !== "unmark");
    });
    // client delete
    $$("[data-delclient]", root).forEach(b => {
      b.onclick = () => { S.treasury.clients.splice(+b.dataset.delclient, 1); save(); render(); };
    });
    // diag timer
    if (route.startsWith("/diag/")) {
      const d = D.DIAGNOSTICS.find(x => x.id === route.split("/")[2]);
      const el = $("#diagTimer");
      let remaining = d.minutes * 60;
      const draw = () => {
        const h = Math.floor(remaining / 3600), m = Math.floor((remaining % 3600) / 60), s = remaining % 60;
        el.textContent = String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
        el.classList.toggle("low", remaining <= 600);
      };
      $("#timerStart").onclick = () => {
        clearInterval(timerH);
        remaining = d.minutes * 60; draw();
        toast("Exam conditions begin. No notes. No AI. Truth only.");
        timerH = setInterval(() => {
          remaining--; draw();
          if (remaining <= 0) { clearInterval(timerH); toast("Time. Pens down — grade honestly."); }
        }, 1000);
      };
      $("#timerStop").onclick = () => { clearInterval(timerH); };
    }
    wireChartTips(root);
  }

  // ---------- backup ----------
  function exportBackup() {
    S.settings.lastBackup = todayISO(); save();
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "brickford-backup-" + todayISO() + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Backup exported. Keep it somewhere safe.");
    render();
  }
  // T-083 #4 / #5: a confirm, as the gate sheet asks: a native modal <dialog>,
  // Escape or Cancel or a press outside closes it and writes nothing; only the
  // go button runs onGo. o: { title, lede (HTML, already escaped), body (HTML),
  // go, danger }. Opening it writes nothing.
  function askSheet(o, onGo) {
    const old = $("dialog.ask-sheet");
    if (old) old.remove();
    const set = $("#settingsSheet");          // never two sheets at once: the confirm replaces Settings
    if (set && set.open) set.close();
    const dlg = document.createElement("dialog");
    dlg.className = "sheet ask-sheet";
    dlg.setAttribute("aria-labelledby", "sheetTitle");
    dlg.innerHTML = '<div class="sheet-in"><h2 id="sheetTitle">' + esc(o.title) + "</h2>" +
      (o.lede ? '<p class="sheet-lede">' + o.lede + "</p>" : "") + (o.body || "") +
      '<div class="sheet-go"><button class="btn ghost" type="button" data-sheet-cancel>Cancel</button>' +
      '<button class="btn' + (o.danger ? " danger" : "") + '" type="button" data-sheet-go>' + esc(o.go) + "</button></div></div>";
    document.body.appendChild(dlg);
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.addEventListener("close", () => { dlg.remove(); window.removeEventListener("hashchange", close); });
    window.addEventListener("hashchange", close);
    $("[data-sheet-cancel]", dlg).onclick = close;
    dlg.onclick = e => { if (e.target === dlg) close(); };
    $("[data-sheet-go]", dlg).onclick = () => { close(); onGo(); };
    dlg.showModal();
    return dlg;
  }
  // ---------- the gate confirm sheet (T-038) ----------
  // A pass was a bare toggle behind a fold, and the owner's device ended up
  // with Gates 1-3 passed by accident. Now each control opens this: a native
  // modal <dialog> on <body>, outside #view, so a background render cannot
  // take it away; the page behind is inert, Escape closes it, and focus starts
  // inside it. A pass lists the gate's requirements, and "Pass gate n" is
  // disabled until every one is ticked. Opening, ticking and cancelling write
  // nothing; the button is setGate()'s one save().
  function gateSheet(n, pass) {
    const g = gatePlan().find(x => x.n === n);
    if (!g) return;
    const old = $("dialog.sheet");
    if (old) old.remove();
    const dlg = document.createElement("dialog");
    dlg.className = "sheet";
    dlg.setAttribute("aria-labelledby", "sheetTitle");
    dlg.innerHTML = '<div class="sheet-in">' +
      '<h2 id="sheetTitle">' + (pass ? "Pass" : "Unmark") + " Gate " + g.n + " \u2014 " + esc(g.label) + "</h2>" +
      '<p class="sheet-lede">' + (pass
        ? "Tick each requirement that is true today. Every later target will count from today."
        : "Gate " + g.n + " goes back to open, and every later target counts from its target again.") + "</p>" +
      (pass ? '<div class="sheet-reqs">' + g.req.split(" \u00b7 ").map(r =>
        '<label class="check-row"><input type="checkbox" data-gate-req><span class="checkbox">' + CHECK_SVG +
        '</span><span class="check-label">' + esc(capFirst(r)) + "</span></label>").join("") + "</div>" : "") +
      '<div class="sheet-go"><button class="btn ghost" type="button" data-sheet-cancel>Cancel</button>' +
      '<button class="btn" type="button" data-sheet-go>' + (pass ? "Pass" : "Unmark") + " gate " + g.n + "</button></div></div>";
    document.body.appendChild(dlg);
    const go = $("[data-sheet-go]", dlg), boxes = $$("[data-gate-req]", dlg);
    const ready = () => { go.disabled = !boxes.every(b => b.checked); };
    boxes.forEach(b => { b.onchange = ready; });
    ready();
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.addEventListener("close", () => { dlg.remove(); window.removeEventListener("hashchange", close); });
    window.addEventListener("hashchange", close);
    $("[data-sheet-cancel]", dlg).onclick = close;
    // A press on the dimmed page around the sheet dismisses it.
    dlg.onclick = e => { if (e.target === dlg) close(); };
    go.onclick = () => {
      if (go.disabled) return;
      close();
      if (!setGate(n, pass)) { toast(pass ? "Only the next gate can be passed." : "Only the last gate passed can be unmarked."); render(); return; }
      render();
      toast(pass ? "Gate " + n + " passed \u2014 every later target now counts from today." : "Gate " + n + " is open again.");
    };
    dlg.showModal();
  }

  // ---------- the Monk Mode start sheet (T-065) ----------
  // Starting is irreversible, so a tap cannot do it. The sheet says what it
  // costs, wants a tick, and then its last button must be PRESSED AND HELD for
  // MONK_HOLD ms - the pointer, or Space/Enter on the keyboard. The sweep is the
  // wait; letting go, leaving the button, losing focus or closing the sheet puts
  // it back. A click does nothing. Same shape as gateSheet: a native modal
  // <dialog> on <body>, outside #view, focus kept inside, Escape closes it.
  const MONK_HOLD = 1500;
  function monkStartSheet() {
    if (MONK.from) return;
    const old = $("dialog.sheet");
    if (old) old.remove();
    const dlg = document.createElement("dialog");
    dlg.className = "sheet";
    dlg.setAttribute("aria-labelledby", "sheetTitle");
    dlg.innerHTML = '<div class="sheet-in"><h2 id="sheetTitle">Start Monk Mode</h2>' +
      '<p class="sheet-lede">' + MONK.days + " days. Day 1 is today (" + esc(mkNice(todayISO())) + "). This can't be undone or reset.</p>" +
      '<div class="sheet-reqs"><label class="check-row"><input type="checkbox" data-monk-ack><span class="checkbox">' + CHECK_SVG +
      '</span><span class="check-label">I understand it can\'t be reset</span></label></div>' +
      '<div class="sheet-go"><button class="btn ghost" type="button" data-sheet-cancel>Cancel</button>' +
      '<button class="btn mk-hold" type="button" data-monk-hold disabled><i></i><span>Hold to start</span></button></div></div>';
    document.body.appendChild(dlg);
    const ack = $("[data-monk-ack]", dlg), hold = $("[data-monk-hold]", dlg), fill = $("i", hold);
    let timer = null, sweep = null;
    const stop = () => { clearTimeout(timer); timer = null; if (sweep) { sweep.cancel(); sweep = null; } };
    const begin = () => {
      if (timer || hold.disabled) return;
      sweep = fill.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: MONK_HOLD, easing: "linear", fill: "forwards" });
      timer = setTimeout(() => { stop(); dlg.close(); if (startMonk()) render(); }, MONK_HOLD);
    };
    ack.onchange = () => { hold.disabled = !ack.checked; if (hold.disabled) stop(); };
    hold.addEventListener("pointerdown", e => { if (e.button === 0) begin(); });
    ["pointerup", "pointerleave", "pointercancel", "keyup", "blur"].forEach(t => hold.addEventListener(t, stop));
    hold.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) begin(); } });
    hold.addEventListener("contextmenu", e => e.preventDefault());
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.addEventListener("close", () => { stop(); dlg.remove(); window.removeEventListener("hashchange", close); });
    window.addEventListener("hashchange", close);
    $("[data-sheet-cancel]", dlg).onclick = close;
    dlg.onclick = e => { if (e.target === dlg) close(); };
    dlg.showModal();
  }

  // T-080 PR 2: the Settings sheet (index.html), opened from the sidebar's
  // Settings row or the More page's. Opening it writes nothing.
  function openSettings() {
    const sheet = $("#settingsSheet");
    if (!sheet || sheet.open) return;
    $("#sidebar").classList.remove("open");
    sheet.showModal();
  }

  // T-083 #5: Restore backup asks first, and can be undone. It used to replace
  // everything on this device the moment a file was picked. Now: the file is
  // read and checked, a confirm sets the two side by side (how recent, lectures
  // watched, days sealed), and only "Restore" replaces this device's state —
  // through the same steps as before. The state it replaced is kept, in memory,
  // for ten seconds behind an Undo in the toast; Undo puts it back exactly.
  // Nothing is written until Restore is pressed.
  let restoreUndo = null;
  function stateSummary(st) {
    const L = Object.values((st && st.lessons) || {}).filter(l => l && l.done).length;
    const days = Array.isArray(st && st.studyDays) ? st.studyDays.filter(d => typeof d === "string") : [];
    let last = "";
    days.forEach(d => { if (d > last) last = d; });
    Object.values((st && st.lessons) || {}).forEach(l => { if (l && typeof l.doneAt === "string" && l.doneAt > last) last = l.doneAt; });
    return { watched: L, sealed: days.length, last };
  }
  function importBackup(file) {
    const r = new FileReader();
    r.onload = () => {
      let data;
      try {
        data = JSON.parse(r.result);
        if (!data || typeof data !== "object" || !("lessons" in data)) throw new Error("bad file");
      } catch (e) { toast("That file is not a valid backup."); return; }
      const fileDay = file.lastModified ? localDate(file.lastModified) : "";
      const made = ((data.settings || {}).lastBackup) || fileDay;
      const b = stateSummary(data), here = stateSummary(S);
      const when = iso => iso ? shortDay(iso) : "\u2014";
      const col = (head, o, date) => '<div class="rs-col"><b>' + head + "</b>" +
        '<span>' + esc(date) + "</span>" +
        "<span>" + o.watched + " lecture" + (o.watched === 1 ? "" : "s") + " watched</span>" +
        "<span>" + o.sealed + " day" + (o.sealed === 1 ? "" : "s") + " sealed</span>" +
        "<span>last activity " + esc(when(o.last)) + "</span></div>";
      askSheet({
        title: "Restore this backup?",
        lede: "It replaces everything on this device. You can undo it for ten seconds after.",
        body: '<div class="rs-cmp">' + col("Backup", b, made ? "made " + when(made) : "date unknown") + col("This device", here, "today " + when(todayISO())) + "</div>" +
          (b.watched < here.watched ? '<p class="rs-warn">The backup has ' + (here.watched - b.watched) + " fewer lecture" + (here.watched - b.watched === 1 ? "" : "s") + " watched than this device.</p>" : ""),
        go: "Restore", danger: true,
      }, () => restoreFrom(data));
    };
    r.readAsText(file);
  }
  function restoreFrom(data) {
    const before = JSON.stringify(S);
    const kept = S.monkStart;
    S = Object.assign({}, DEFAULT, data);
    S.treasury = Object.assign({}, DEFAULT.treasury, S.treasury);
    S.settings = Object.assign({}, DEFAULT.settings, S.settings);
    // T-065: a backup can add the Monk start where this device has none; it
    // can never replace or clear one (and a value that is not a date is dropped).
    if (kept) S.monkStart = kept;
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(S.monkStart || "")) delete S.monkStart;
    // The same defaults load() fills in, so a backup missing a field (an old
    // one, or a hand-made one) renders instead of throwing in reviewsDue.
    S.ledger = S.ledger || [];
    S.review = S.review || {};
    S.concepts = S.concepts || {};
    S.anchors = S.anchors || [];
    S.practice = S.practice && typeof S.practice === "object" ? S.practice : {};
    S.checkpoints = S.checkpoints && typeof S.checkpoints === "object" && !Array.isArray(S.checkpoints) ? S.checkpoints : {};
    S.foreignLedgers = S.foreignLedgers || {};
    S.gates = S.gates || {};
    save(); render();
    const token = {};
    restoreUndo = { token, before, until: Date.now() + RESTORE_UNDO_MS };
    toastUndo("Backup restored.", RESTORE_UNDO_MS, () => {
      if (!restoreUndo || restoreUndo.token !== token) return;
      S = JSON.parse(restoreUndo.before);
      restoreUndo = null;
      save(); render();
      toast("Restore undone. This device is as it was.");
    }, () => { if (restoreUndo && restoreUndo.token === token) restoreUndo = null; });
  }
  const RESTORE_UNDO_MS = 10000;
  // A toast with one action. The action is a real button (44px), the toast a
  // live region; when the time is up the action goes and onExpire runs.
  function toastUndo(msg, ms, onUndo, onExpire) {
    const t = $("#toast");
    clearTimeout(t._h);
    t.innerHTML = '<span class="toast-t">' + esc(msg) + '</span><button type="button" class="toast-undo" data-toast-undo>Undo</button>';
    t.classList.add("show", "has-act");
    const end = () => { t.classList.remove("show", "has-act"); const u = $("[data-toast-undo]", t); if (u) u.remove(); };
    $("[data-toast-undo]", t).onclick = () => { clearTimeout(t._h); end(); onUndo(); };
    t._h = setTimeout(() => { end(); if (onExpire) onExpire(); }, ms);
  }

  // ---------- router ----------
  function route() {
    const h = location.hash.replace(/^#/, "") || "/";
    return h;
  }
  // SVG donut. pathLength=100 lets the dash offset be read straight off the
  // percentage, so the CSS animation just sweeps to (100 - pct).
  function ringHTML(pct, label, sub, tone, size) {
    const s = size || 84, r = (s - 9) / 2, p = Math.max(0, Math.min(100, Math.round(pct)));
    return '<div class="ring-wrap" style="width:' + s + "px; height:" + s + 'px;">' +
      '<svg class="ring" width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + " " + s + '" aria-hidden="true">' +
      '<circle class="track" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + r + '" stroke-width="5"/>' +
      '<circle class="fill' + (tone ? " " + tone : "") + '" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + r +
      '" stroke-width="5" pathLength="100" style="--to:' + (100 - p) + '; transform:rotate(-90deg); transform-origin:center;"/>' +
      "</svg>" +
      '<div class="ring-label">' + esc(label) + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</div></div>";
  }

  // Count a number up from zero on entry. The element already holds its final
  // text, so this is decoration only — reduced-motion and no-JS both keep it.
  function animateCounts(root) {
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    $$("[data-count]", root).forEach(el => {
      const to = parseFloat(el.getAttribute("data-count"));
      if (!isFinite(to) || to === 0) return;
      const dec = +(el.getAttribute("data-dec") || 0), t0 = performance.now(), dur = 700;
      el.textContent = (0).toFixed(dec);
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        el.textContent = (to * (1 - Math.pow(1 - k, 3))).toFixed(dec);
        if (k < 1) requestAnimationFrame(step); else el.textContent = to.toFixed(dec);
      };
      requestAnimationFrame(step);
    });
  }

  // Phone layout for tables: a desktop table on a 300px-wide card clips its
  // last columns off the card edge — on Outside Courses that hid the Status
  // control entirely. Stamping each body cell with its column header lets CSS
  // restack the row as labelled lines below 640px, with nothing off-screen.
  function stackTables(root) {
    $$(".table-wrap table", root).forEach(t => {
      const heads = $$("thead th", t).map(th => th.textContent.trim());
      if (!heads.length) return;
      t.classList.add("stack-table");
      $$("tbody tr", t).forEach(tr => {
        Array.from(tr.children).forEach((td, i) => {
          if (td.hasAttribute("colspan")) return;
          if (heads[i]) td.setAttribute("data-label", heads[i]);
        });
      });
    });
  }

  // Re-entrancy guard: a failed sync re-renders so its banner reaches whatever
  // page is open, and a sync that fails DURING a render would otherwise recurse.
  let rendering = false;
  // Is there a video on screen right now? Re-attaching an <iframe> discards its
  // browsing context and reloads it — that is the specification, not a quirk —
  // so there is no way to carry a playing lecture across an innerHTML swap. The
  // only honest fix is not to swap. Presence on the page is the right test:
  // the frame is cross-origin, so whether it is actually playing is unknowable,
  // and being cautious here costs nothing.
  const videoOnScreen = () => !!document.querySelector("#view .video-frame iframe");
  // T-028: the same for the Practice page. A recording in progress (or a
  // microphone prompt open), or one of your recordings started and not
  // finished — playing, or paused part-way (review 2: a paused player was
  // detached and its place lost) — would be destroyed by a repaint nobody
  // asked for: the button and its focus, or the <audio> and where it was.
  const mediaBusy = () => !!rec || $$("#view audio").some(a => !a.paused || (a.currentTime > 0 && !a.ended));
  // A repaint skipped for that is remembered (bgSkipped), and replayed once the
  // page is free again: when a clip plays to its end, when a prompt is
  // cancelled, when a recording finishes away from this page or falls back to
  // the hand form. Any render that does run clears it — it has painted the
  // same state. So the skip is a deferral, never a loss.
  // Always queued, never run inside its caller (review 3): called from a tab
  // click, a synchronous render under reduced motion would replace the view
  // under the handler still working on it; called from the hashchange
  // listener, it would paint before the router does, and then the router
  // would paint again. Queued, the caller finishes first, and a render that
  // runs in between clears bgSkipped so this one does nothing.
  // T-043: a lecture quiz part-way through is the same: a repaint would throw
  // the sitting away (leaving keeps nothing), so a background one waits.
  const quizLive = () => !!document.querySelector("#view #lqMount .lq-card");
  // T-054: a Monk Mode field being typed in (its text is kept in monkDraft,
  // but a repaint would still take the caret away). Replayed on blur.
  const monkTyping = () => { const a = document.activeElement; return !!a && !!a.closest && !!a.closest("#view .mk-field"); };
  let bgSkipped = false;
  function bgReplay() {
    setTimeout(() => { if (bgSkipped && !mediaBusy() && !videoOnScreen() && !monkTyping()) render({ background: true }); }, 0);
  }

  // ---------- resume points (T-016) ----------
  // The embed is asked for enablejsapi=1, and the player then talks to the
  // page over postMessage — the protocol YouTube's IFrame API speaks
  // underneath, so iframe_api is not loaded. The page says it is listening;
  // the player answers with infoDelivery (currentTime, playerState) a few
  // times a second, and onStateChange.
  //
  // The time lives in memory (`player`), and is written as
  // S.lessons[k].pos (+ posAt, for the merge) at three moments only: a pause,
  // leaving — the route or the page (pagehide, or hidden, which is how a
  // phone mostly leaves) — and the end, which clears it. Never
  // from a tick and never from a render: a write per tick is a sync push
  // armed four times a second, and a write from a render is the reload loop
  // CLAUDE.md describes.
  const YT = "https://www.youtube.com";
  const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;
  const PS = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  let player = null;        // { k, own, v, t, state, dirty, moved } for the lecture on screen
  let hailH = null, heardFrom = null;
  const ytFrame = () => document.querySelector("#view .video-frame iframe[data-k]");
  // Say "listening" until the player answers, the way the IFrame API does
  // (every 250ms; the browser drops it until the frame is on YouTube's
  // origin). Messages out only — nothing here writes. No cap: this used to
  // stop after 60 tries (15s), and a phone on a slow connection can take
  // longer than that to put a player in the frame — which then waits to be
  // asked, says nothing, and resume silently never starts. After the first
  // 60 it asks once a second, for as long as the frame is on the page and
  // has not answered; wire() also starts it again on the frame's own load.
  function hailPlayer(f) {
    clearInterval(hailH);
    let n = 0;
    const hail = () => {
      if (!f.isConnected || heardFrom === f) { clearInterval(hailH); return; }
      try { f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT); } catch (e) {}
      if (++n === 60) { clearInterval(hailH); hailH = setInterval(hail, 1000); }
    };
    hail();
    hailH = setInterval(hail, 250);
  }
  function onPlayerMessage(ev) {
    const f = ytFrame();
    if (!f || ev.source !== f.contentWindow || !YT_ORIGIN.test(ev.origin)) return;
    playerEvent(f, ev.data);
  }
  function playerEvent(f, raw) {
    let m = raw;
    if (typeof m === "string") { try { m = JSON.parse(m); } catch (e) { return; } }
    if (!m || typeof m !== "object") return;
    if (heardFrom !== f) {
      heardFrom = f;
      // State changes arrive in infoDelivery as well; asking for the event
      // too is what the IFrame API does when a page subscribes to it.
      try { f.contentWindow.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onStateChange"], id: 1, channel: "widget" }), YT); } catch (e) {}
    }
    const k = f.dataset.k;
    if (!player || player.k !== k) player = { k, own: f.dataset.v, v: f.dataset.v, t: null, state: null, dirty: false, moved: false };
    let state = null;
    if (m.event === "onStateChange") state = +m.info;
    else if (m.event === "infoDelivery" || m.event === "initialDelivery") {
      const info = m.info || {};
      // A playlist embed moves on to the next video by itself; that time is
      // not this lecture's.
      if (info.videoData && info.videoData.video_id) player.v = info.videoData.video_id;
      if (typeof info.playerState === "number") state = info.playerState;
      const live = state != null ? state : player.state;
      // A cued or unstarted player reports 0, and an ended one its length:
      // neither is where the reader is. Nor, as a rule, is anything under a
      // second: a player opened at start= reports 0 while it buffers, before
      // it has seeked there (iOS does it on an ordinary open), and taking
      // that would send a resume point back to the beginning. The one real
      // 0 is a reader who went back to the start of a lecture that began
      // there — playing or paused, after it had really played.
      const t = info.currentTime;
      if (typeof t === "number" && player.v === f.dataset.v &&
          live !== PS.UNSTARTED && live !== PS.CUED && live !== PS.ENDED &&
          (t >= 1 || (player.moved && !/[?&]start=/.test(f.getAttribute("src") || "") &&
                      (live === PS.PLAYING || live === PS.PAUSED)))) {
        player.t = t;
        player.dirty = true;
        if (t >= 1 && live === PS.PLAYING) player.moved = true;
      }
    }
    if (state == null || isNaN(state) || state === player.state) return;
    player.state = state;
    if (player.v !== f.dataset.v) return;
    if (state === PS.PAUSED) keepPosition("pause");
    else if (state === PS.ENDED) keepPosition("ended");
  }
  // The only writer of pos, through the ordinary save path.
  function keepPosition(why) {
    if (!player) return;
    const k = player.k;
    const st = S.lessons[k] || { done: false, notes: "", checks: [] };
    if (why === "ended") {
      // Stamped even when nothing was stored here, if it played: the clear
      // has to be newer than a resume point another device is still holding.
      const played = player.t != null;
      player.t = null; player.dirty = false;
      if (st.pos == null && !played) return;
      delete st.pos;
    } else {
      // Not once a playlist embed has moved on to another video: the time it
      // is holding is that video's, not this lecture's.
      if (!player.dirty || player.t == null || player.v !== player.own) return;
      player.dirty = false;
      const p = Math.floor(player.t);
      if (st.pos === p) return;
      st.pos = p;
    }
    st.posAt = new Date().toISOString();
    S.lessons[k] = st;
    save();
  }
  // T-043: the quiz record, written once, on finish, through the ordinary
  // save (logEvent saves). A pass is permanent: a later sitting only raises
  // the best first-try score, and unmarking watched never touches it.
  function recordQuizPass(k, res) {
    const st = S.lessons[k] || { done: false, notes: "", checks: [] };
    const was = st.quiz;
    if (was && was.passedAt) {
      const share = x => (+x.total > 0 ? (+x.firstTry || 0) / +x.total : 0);
      if (share(res) > share(was) || (share(res) === share(was) && (+res.total || 0) > (+was.total || 0)))
        Object.assign(was, { firstTry: +res.firstTry || 0, total: +res.total || 0, attempts: +res.attempts || 0 });
    } else {
      st.quiz = { passedAt: todayISO(), at: new Date().toISOString(),
                  firstTry: +res.firstTry || 0, total: +res.total || 0, attempts: +res.attempts || 0 };
    }
    S.lessons[k] = st;
    logEvent("quiz", k, { firstTry: +res.firstTry || 0, total: +res.total || 0 });
  }
  // Rewatch, in place: the watched bar becomes the player again, at `at`
  // seconds (Rewatch from m:ss) or at the resume point. A foreground action
  // that never re-renders, so a quiz part-way through stays where it is.
  // The start is the resume mechanism's own (T-016's start=).
  function expandVideo(at) {
    // T-058: no frame without a connection; it could only show an error page.
    if (noNet()) { toast("Video needs a connection."); return; }
    const bar = $("#view #lqWatched");
    const f = ytFrame();
    const base = bar ? bar.dataset.src : f ? f.dataset.src0 : null;
    if (!base) return;
    const k = bar ? bar.dataset.k : f.dataset.k;
    const st = S.lessons[k] || {};
    const t = at != null ? at : player && player.k === k && player.t != null ? player.t : st.pos;
    const src = base + (t >= 1 ? "&start=" + Math.floor(t) : "");
    if (f) {
      f.setAttribute("src", src);
      f.scrollIntoView({ block: "nearest" });
      return;
    }
    const box = document.createElement("div");
    box.className = "video-frame";
    box.innerHTML = '<iframe src="' + esc(src) + '" data-k="' + esc(k) + '" data-v="' + esc(bar.dataset.v) + '" data-src0="' + esc(base) +
      '" title="' + esc(bar.dataset.title) + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
    bar.replaceWith(box);
    const nf = box.querySelector("iframe");
    hailPlayer(nf);
    nf.addEventListener("load", () => hailPlayer(nf));
    box.scrollIntoView({ block: "nearest" });
  }
  const VIDEO_OFF = "Video needs a connection. The summary, quiz and notes on this page work offline.";
  // T-058 r1: the network turned out not to be there (netState; r2: the
  // probe's own failure, never a sync's word alone), and the
  // lecture's frame was drawn before that was known. A frame whose player has
  // never answered (heardFrom) holds an error page or a portal's, not a
  // video: it becomes the panel, carrying itself for videoBack(). A player
  // that has answered is a video on screen and is never touched, and neither
  // is a playlist frame (no data-k: it never answers, so it cannot be told).
  function videoGone() {
    const f = ytFrame();
    if (!f || heardFrom === f) return;
    const box = f.closest(".video-frame");
    if (!box) return;
    clearInterval(hailH);
    const off = document.createElement("div");
    off.className = "card video-off";
    off.setAttribute("data-frame", f.outerHTML);
    off.textContent = VIDEO_OFF;
    box.replaceWith(off);
  }
  // T-058 r1: is there a network behind navigator.onLine? Asked when a lesson
  // draws its frame, so a device with no sync token finds out too: a HEAD for
  // ../sw.js, which the worker does not answer for (it answers GETs only). Only
  // a request that fails counts; there is no timeout, so a slow network is
  // never taken for none. http(s) only: the gates' file:// pages have no network.
  // r2: asked as well when a sync's request goes unanswered (netState), when
  // the panel is drawn (wire) and when the page comes back with netDown set, so
  // the panel always has a way back. A failure while hidden counts for nothing.
  function probeNet() {
    if (!/^https?:$/.test(location.protocol) || offline()) return;
    const seen = hiddenMark();
    fetch("../sw.js", { method: "HEAD", cache: "no-store" }).then(() => netState(false), () => { if (!hiddenSince(seen)) netState(true, true); });
  }
  // T-058: the connection is back, and a lecture drawn offline has its panel
  // where the video goes. The frame it carries goes in its place, the frame
  // the page would have drawn. Not a render: nothing else on the page moves.
  function videoBack() {
    const off = $("#view .video-off[data-frame]");
    if (!off) return;
    const box = document.createElement("div");
    box.className = "video-frame";
    box.innerHTML = off.dataset.frame;
    off.replaceWith(box);
    const f = box.querySelector("iframe[data-k]");
    if (f) { hailPlayer(f); f.addEventListener("load", () => hailPlayer(f)); }
  }
  // Leaving the lecture: the route changes (registered ahead of the render
  // that replaces the frame) or the page goes away (ahead of the push).
  function leaveLecture() {
    clearInterval(hailH);
    if (!player) return;
    keepPosition("leave");
    player = null;
  }
  // render({ background: true }) — a repaint nobody asked for.
  //
  // Every caller of this kind is a sync that has just finished: a banner to
  // show, a merge to reflect. None of them is worth restarting a lecture ten
  // minutes in, or a recording, or a clip part-way through. The paint is
  // deferred, not lost: bgSkipped remembers it; leaving the page renders, and
  // so does any action taken on the page, because those callers are in the
  // foreground and pass nothing; and the Practice page replays it itself the
  // moment it is free (bgReplay).
  function render(opts) {
    if (rendering) return;
    if (opts && opts.background && (videoOnScreen() || mediaBusy() || quizLive() || monkTyping())) { bgSkipped = true; return; }
    bgSkipped = false;
    rendering = true;
    renderBg = !!(opts && opts.background);
    // opts.after runs once the view is rebuilt, on either path below (T-026c:
    // the day controls put the page back where the reader had it).
    const done = () => { rendering = false; if (opts && opts.after) opts.after(); };
    // apple-design 7: a route change is a spatial move, and a hard swap gives
    // the eye nothing to follow. The View Transition API cross-fades the old
    // page into the new one at the compositor, so it costs nothing on the
    // input path — and where it is missing, or where reduced motion is asked
    // for, the swap simply happens as before. Nothing depends on it.
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !reduce) {
      // The re-entrancy guard used to live in a `finally` around this call, and
      // it did nothing: startViewTransition returns immediately and runs the
      // callback later, so `rendering` was already back to false before the
      // view was rebuilt. updateCallbackDone is the hook that settles when the
      // callback has actually run, whether or not the animation plays.
      const t = document.startViewTransition(() => { renderInner(); });
      if (t && t.updateCallbackDone) t.updateCallbackDone.then(done, done);
      else done();
    } else {
      try { renderInner(); } finally { done(); }
    }
  }
  let lastRoute = null, renderBg = false;
  function renderInner() {
    clearInterval(timerH);
    freezeSchedule();   // T-074: once per date, in memory (a render is a read)
    const r = route();
    // T-023: leaving a tab keeps its scroll position, in memory only.
    const prevRoute = lastRoute, moved = prevRoute !== r;
    lastRoute = r;
    if (moved && TAB_ROUTES.includes(prevRoute)) tabScroll[prevRoute] = window.scrollY;
    const view = $("#view");
    let html;
    const seg = r.split("/").filter(Boolean);
    if (r === "/") html = V.dashboard();
    // T-026a: #/courses?later is the Atlas's "+N" chip. The filter is taken
    // from it only on arriving (moved); a repaint keeps the one picked.
    else if (r === "/courses" || r.indexOf("/courses?") === 0) html = V.courses(r.slice("/courses?".length), moved);
    else if (seg[0] === "course") html = V.course(seg[1]);
    else if (seg[0] === "lesson") html = V.lesson(seg[1], +seg[2], +seg[3]);
    else if (r === "/exams") html = V.exams();
    else if (seg[0] === "quiz") html = V.quiz(seg[1]);
    else if (seg[0] === "diag") html = V.diag(seg[1]);
    else if (r === "/transcript") html = V.transcript();
    else if (r === "/record") html = V.record();
    else if (r === "/recall") html = V.recall();
    else if (r === "/method") html = V.method();
    else if (r === "/atlas") html = V.atlas();
    else if (r === "/sync") html = V.sync();
    else if (seg[0] === "concept") html = V.concept(seg[1]);
    // The summary is part of the lecture now, so this route is a bookmark from
    // before that. Send it to the one page that holds the content, rather than
    // keeping a second copy of it alive.
    else if (seg[0] === "summary") html = V.lesson(seg[1], +seg[2], +seg[3]);
    else if (r === "/review") html = V.review();
    else if (r === "/more") html = V.more();
    else if (r === "/treasury") html = V.treasury();
    else if (r === "/practice") html = V.practice();
    else if (r === "/workshop") html = V.workshop();
    else if (r === "/drill") html = V.drill();
    else if (r === "/electives") html = V.electives();
    else if (r === "/guide") html = V.guide();
    else if (r === "/calendar") html = V.calendar();
    else if (r === "/library") html = V.library();
    else if (r === "/monk") html = V.monk();
    else if (seg[0] === "doc") html = V.doc(seg[1]);
    // Every unrecognised hash used to render the dashboard, silently. A typo, a
    // stale bookmark or a route that was renamed all looked like "you are on
    // Today" rather than "that page is not here" — and tools/verify-contrast.js
    // listed /settings among its routes, so one of its thirty was the dashboard
    // measured a second time.
    else html = V.notFound(r);
    view.innerHTML = html;
    renderMath(view);
    stackTables(view);
    animateCounts(view);
    wire(view, r);
    // Rendered after the view, because V.lesson writes settings.lastLesson while
    // it renders and the rail reads it.
    mountRail();
    // nav active state (sidebar + mobile tab bar)
    $$(".nav a, .tabbar a").forEach(a => {
      const rt = a.dataset.route;
      const active = rt === "/" ? r === "/" : r.startsWith(rt) ||
        (rt === "/courses" && (seg[0] === "course" || seg[0] === "lesson")) ||
        (rt === "/exams" && (seg[0] === "quiz" || seg[0] === "diag")) ||
        (rt === "/workshop" && r === "/drill") ||
        (rt === "/library" && seg[0] === "doc") ||
        // T-080 PR 2: the More tab stands for every page its list holds.
        (rt === "/more" && !!a.closest("#tabbar") && MORE_ROUTES.some(x => r.startsWith(x)));
      a.classList.toggle("active", !!active);
    });
    // T-080 PR 2: the sidebar group holding the current page is open, so its
    // current row shows. Only ever opened here; closing is the reader's.
    $$(".nav details.nav-group").forEach(d => { if ($("a.active", d)) d.open = true; });
    // The Review tab's count of due reviews: a read of state, nothing more.
    const badge = $("#tabBadge");
    if (badge) {
      const due = reviewsDue().length;
      badge.textContent = due > 99 ? "99+" : due ? String(due) : "";
      badge.hidden = !due;
      // T-080 PR 2: it rides on the More tab now, where Week is.
      badge.parentElement.setAttribute("aria-label", due ? "Week, " + due + " due" : "Week");   // T-083 #7: on the Week tab
    }
    if (tabbar) tabbar.sync();
    // Last, because it reads what the view drew AND, for a route with no h1 of
    // its own, which nav link is active — and that is set six lines up. Called
    // before it, the bar showed the name of the page the reader had just left.
    mountTopbar();
    $("#sidebar").classList.remove("open");
    // Back on a tab: where it was left. Anywhere else, and a re-render of the
    // same page, start at the top as before.
    if (moved && tabScroll[r] !== undefined) window.scrollTo({ top: tabScroll[r], behavior: "instant" });
    else window.scrollTo({ top: 0 });
    // T-083 #11: a new page takes focus, so a screen reader and the next Tab
    // start on it rather than on the link that was pressed. Only a foreground
    // route change: never the first paint, never a repaint of the same page and
    // never a background render (a sync landing must not move anyone's focus).
    if (moved && prevRoute !== null && !renderBg) view.focus({ preventScroll: true });
  }

  // ---------- boot ----------
  function boot() {
    // "auto" follows the phone's light/dark setting. It is stored as that
    // string and resolved here, never written back as "light" or "dark", so
    // the phone stays in charge.
    // Unset means the default, which is "dark" (T-024; since T-025 the iOS
    // near-black, not navy). Only an unset theme moves, plus the one-time
    // switch at load (a stored "light" without themeNavyOnce; see the state
    // block). A pick made from the Theme menu carries the marker and is never
    // rewritten.
    // Three choices since T-025 (the owner's decision of 2026-10-07): Auto,
    // Dark, Light. A stored theme that no longer exists (parchment, forest,
    // midnight, latte, slate) or any unknown string renders as dark — and is
    // NOT rewritten: this is a read, and the stored value stays until the
    // next pick from the menu. index.html's first-paint script does the same.
    const THEMES = ["light", "dark"];
    const darkQ = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const applyTheme = () => {
      let pick = S.settings.theme || "light";   // T-092: unset, or a theme that no longer exists, opens on paper
      if (pick !== "auto" && !THEMES.includes(pick)) pick = "light";
      document.documentElement.dataset.theme =
        pick === "auto" ? (darkQ && darkQ.matches ? "dark" : "light") : pick;
      // The Home Screen app's status bar is painted from this meta, and it was
      // hard-coded to the brown panel — so picking a dark theme left a brown
      // bar above a near-black page. It follows the theme now. Read AFTER the
      // dataset is set, so it is this theme's panel and not the last one's.
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content",
        getComputedStyle(document.documentElement).getPropertyValue("--panel").trim() || "#0d1c36");
      $$("#themeMenu [data-theme-pick]").forEach(b =>
        b.classList.toggle("on", b.dataset.themePick === pick));
    };
    applyTheme();
    // The phone switching light/dark while the app is open. This is a read:
    // it re-applies the theme and nothing else — no save(), which would arm a
    // sync push, and no render(), since every colour is a token and follows
    // data-theme on its own.
    if (darkQ) {
      const follow = () => { if (S.settings.theme === "auto") applyTheme(); };
      if (darkQ.addEventListener) darkQ.addEventListener("change", follow);
      else if (darkQ.addListener) darkQ.addListener(follow);   // Safari before 14
    }
    // T-080 PR 2: Theme, Backup, Restore and Sync are one Settings sheet.
    const setSheet = $("#settingsSheet");
    if (setSheet) {
      const closeSet = () => { if (setSheet.open) setSheet.close(); };
      $("[data-settings-done]", setSheet).onclick = closeSet;
      setSheet.onclick = e => { if (e.target === setSheet) closeSet(); };
      window.addEventListener("hashchange", closeSet);
    }
    $("#settingsBtn").onclick = openSettings;
    // T-083 #11: the skip link. Its href would be a route in this hash router,
    // so it focuses the page instead of navigating.
    const skip = $("#skipLink");
    if (skip) skip.onclick = e => { e.preventDefault(); $("#view").focus({ preventScroll: false }); };
    $$("#themeMenu [data-theme-pick]").forEach(b => {
      b.onclick = () => {
        S.settings.theme = b.dataset.themePick;
        S.settings.themeNavyOnce = true;   // an explicit pick is kept (see load)
        save(); applyTheme();
      };
    });
    $("#exportBtn").onclick = exportBackup;
    $("#importBtn").onclick = () => $("#importFile").click();
    $("#importFile").onchange = e => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ""; };
    // T-083 #7: no drawer. Below 861px the tab bar and More are the one
    // navigation (the sidebar is display:none there); above it the sidebar is
    // a column and never needed one. mountDrawer stays for nothing to call.
    // mountDrawer();
    mountTabbar();
    // Before render: the frame is still the old lecture's when this runs.
    window.addEventListener("hashchange", leaveLecture);
    window.addEventListener("hashchange", render);
    // T-046: the Practice page being opened (the route arriving, or the app
    // starting on it) is when audio is uploaded and pulled. An event, queued
    // after the router's render: never from inside one.
    const practiceOpen = () => { if (route() === "/practice") setTimeout(audioOpen, 0); };
    window.addEventListener("hashchange", practiceOpen);
    window.addEventListener("message", onPlayerMessage);
    // Rotating the phone changes which furniture exists and how tall it is —
    // including the nav bar, whose height is the observer's rootMargin.
    let rt = null;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { measureFurniture(); watchTopbar($("#view h1")); }, 120);
    });
    render();
    practiceOpen();
    // Pull once on open so a device that has been away is current before the
    // first tap, and push anything still pending when the tab goes away.
    // T-058 r1: a push instead while a sync is owed (it merges first).
    if (ghToken()) runSync(owedMark() ? "push" : "pull");
    // Pull again whenever the page comes back to the foreground. Pulling only on
    // load meant a phone with the tab already open — the normal case, since iOS
    // resumes rather than reloads — never saw progress made on the laptop.
    let lastPull = Date.now();
    document.addEventListener("visibilitychange", () => {
      // Hidden: keep the lecture's place first, so the push below carries
      // it. A phone backgrounds a page — another app, the lock button —
      // far more often than it fires pagehide. The player is not let go:
      // the page may well come back to it.
      if (document.visibilityState === "hidden") keepPosition("hide");
      if (!ghToken()) return;
      if (document.visibilityState === "visible") {
        if (Date.now() - lastPull < 20000) return;   // do not hammer the API
        lastPull = Date.now();
        runSync(owedMark() ? "push" : "pull");
      } else {
        runSync("push");
      }
    });
    // iOS kills in-flight fetches as it backgrounds a page, so the push above is
    // best-effort. pagehide fires earlier and more reliably; both are cheap.
    // The resume point is kept first, so the push carries it.
    window.addEventListener("pagehide", leaveLecture);
    window.addEventListener("pagehide", () => { if (ghToken()) runSync("push"); });
    // T-058: the connection going and coming back. The sync words change in
    // place and a lecture drawn offline gets its video back; neither repaints
    // the page. What is owed is pushed once, through armPush: the automatic
    // path, latch and all.
    window.addEventListener("offline", paintSync);
    window.addEventListener("online", () => {
      paintSync();
      if (!netDown) videoBack();
      else probeNet();   // T-058 r3: netDown is the network's word, so ask it again (a device with no token has no sync to)
      if (owedMark()) armPush();
    });
  }
  if (/__test/.test(location.hash)) window.__brickfordTest = Object.freeze({ roman, REST_DOW, studyIndex, dateForStudy, addStudyDays, scheduledFor, dayStatus, streak, bestStreak, backlogCount, // test-only hook; these are reads, for tools/verify-logic.js (spec T-000)
    // T-067, for verify-logic and tools/plan-dates.js: the cutover and the v1 path (reads only).
    PLAN_V2_FROM, scheduledV1,
    // T-084, for verify-logic and tools/plan-dates.js: Plan v3's cutover and its constants (reads only).
    PLAN_V3_FROM, V3_MATH_FROM, V3_START, isPaused, CARRIED: Object.freeze(Object.assign({}, CARRIED)), carriedOn: iso => { const c = carriedOn(iso); return c ? lessonKey(c.cid, c.ui, c.li) : null; }, planV3Start: () => planV3().start, planV3Last: () => planV3().last, planProgress: () => planProgress(), V3: Object.freeze({ FLOOR: V3_FLOOR, CAP: V3_CAP, CEIL: V3_CEIL, SPAN: V3_SPAN }), planDays, firstOwed: () => { const it = firstOwed(); return it ? lessonKey(it.cid, it.ui, it.li) : null; },
    // T-079, for verify-logic and verify-app: the owed list (a read), without the schedule item.
    owedList: () => owedList().map(e => ({ k: e.k, title: e.title, due: e.due, late: e.late })),
    // T-016, for tools/verify-flows.js: a message as the lecture's player would
    // send it, handed to playerEvent — so it WRITES through the same path a
    // real player message does (a pause or an end saves); only the
    // origin/source filter in front of it is skipped. And a foreground render.
    playerMessage: data => { const f = ytFrame(); if (f) playerEvent(f, data); return !!f; },
    render: () => render(),
    // T-038, for tools/verify-logic.js: the gate plan (a read), setGate (the
    // one write the confirm sheet makes, order guard included) and the sync
    // merge, handed a remote file's shape.
    gatePlan, setGate, mergeState,
    // T-043, for tools/verify-logic.js and verify-flows.js: reads only.
    QUIZ_GATE_FROM, monkDay, MONK, schedDone,
    // T-065, for tools/verify-logic.js: the one write to the Monk start (a second call is a no-op).
    startMonk,
    // T-054, for tools/verify-logic.js: Monk Mode's arithmetic, reads only.
    MONK_SYNCS, PRAYER_METHOD, monkPrayerTimes, monkSlots, monkPlanFor, monkScore, monkWeekStart, monkWeekSums, monkMonthSums, monkFocus, mkPhoneOk, lessonCleared, lockedBy: (cid, ui, li) => !!lockedBy(cid, ui, li), catchUpQuizzes,
    lockRoot: (cid, ui, li) => { const r = lockRoot(cid, ui, li); return r ? lessonKey(r.cid, r.ui, r.li) : null; }, planDateOf,
    // T-056 r2, for verify-logic, verify-content and tools/revision-pdf.js: the revision weeks (reads only).
    revisionWeek, revisionWeekOf, revisionLectures, revisionTiles, buildICS,
    // T-069, for verify-logic and verify-app: the checkpoints as drawn, and the week's number (reads only).
    checkpointsView, problemsThisWeek,
    // T-074, for verify-logic's contract check and verify-app: what a push would write (a read).
    syncPayload });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

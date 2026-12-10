# T-089: a 7 p.m. notification when the day is not done

## Context
**The owner, 10 Dec 2026:** "if before 7 p.m. I did not do my tasks for the day in Brickford … the app should send me a notification that, oh, you did not do this."

The owner's working method applies: plan, independent review, one approval stop, implement, audit. Push the branch; merge only when asked.

## Facts (verified)
- **Brickford is static.** It is GitHub Pages: `platform/`, plus `app-web/` for the Flutter app. There is no server, and `sw.js` has no push handler. A web page cannot fire a notification at 7 p.m. while it is closed, so the check has to run somewhere else.
- **Progress syncs.** It syncs to the private repo `Nexline1/brickford-private`, at `progress/brickford-state.json` (`SYNC_REPO`/`SYNC_PATH`, `platform/js/app.js:277`).
- **A day is done when it is sealed.** "Mark today's Deep Track done" pushes today's ISO date into `S.studyDays` (`app.js:7702`), and that array syncs and merges by union (`app.js:370`).
- **The owner is in Bahrain** (UTC+3, no daylight saving; `app.js:13`). Saturday is a rest day (`REST_DOW = 6`).
- **Sync is not reliable today.** The owner's own screenshot of 9 Dec showed "This device is not syncing". A check that reads the synced state is only as good as sync.

## Design (the simplest thing that works with the app closed)
1. **A scheduled GitHub Actions workflow in `brickford-private`** runs daily at 19:00 Bahrain time (16:00 UTC).
   - It reads its own `progress/brickford-state.json` with the workflow's built-in token. No new secret is needed for reading.
   - Being in the private repo, the owner's progress never leaves it.
   - GitHub may start a scheduled run a few minutes late, typically 5–15, so the cron is set to 15:50 UTC to land near 7 p.m.
2. **The rule:**
   - If today in Bahrain is a Saturday, or is before `START_DATE`, nothing is sent.
   - Otherwise, if today is **not** in `studyDays`, one notification is sent: "Brickford: today isn't done yet. Open it and finish today's lectures, then mark the day done." It carries a tap-through link to the platform.
   - If the state file cannot be read, or is older than 24 hours with today not sealed, it still notifies, saying the day isn't sealed or this device may not be syncing. Silence must never mean "unknown".
   - The logic is a small script, `tools/nudge-check.js`, with no dependencies (Node 20 on the runner). It is tested with fixtures (sealed, not sealed, Saturday, missing file, stale file) in `tools/verify-nudge.js`.
3. **Delivery** is the owner's choice at the stop. Recommended: **ntfy**.
   - It is a free app for iPhone and Android, with no account. The phone subscribes to a long random topic name, and the workflow sends with one HTTPS POST to `ntfy.sh/<topic>`.
   - It works with Brickford closed and the phone locked.
   - The topic name acts as the password, so it is kept as an Actions secret in the private repo, `NTFY_TOPIC`, and never committed.
   - **Alternatives:**
     - email from his own Gmail (needs an app password as a secret);
     - Telegram (needs a bot token);
     - true web push into the installed Brickford PWA. This needs VAPID keys, a subscription stored somewhere and a push library. It is the most moving parts, and on iPhone it works only when Brickford is added to the home screen (iOS 16.4+).
4. **A test button.** The workflow also runs on manual dispatch with `force: true`, so the owner can send one test notification right away.
5. **Settings line.** Settings gains a static row explaining the 7 p.m. reminder and that it needs sync on. The app itself is otherwise unchanged; no state shape changes.

## Files
- **In `brickford-private`** (attached with `add_repo`, push access): `.github/workflows/nudge.yml`, and `tools/nudge-check.js` copied from this repo by the workflow at run time, or vendored there.
  - Decision: **vendor** a copy in `brickford-private`. It then does not depend on the public repo, and `verify-nudge` pins the two copies byte-equal.
- **In `brickford`:**
  - `tools/nudge-check.js`, `tools/verify-nudge.js`;
  - a Settings row in `platform/js/app.js` plus a `?v=` bump;
  - `loop/state.md`.

## Risks
- **Sync off:** the check reads stale state and nags on a day he did finish. It is mitigated by the stale wording, and the real fix is a working sync token (Settings → Sync), which this plan asks him to check.
- **Late runs:** GitHub cron can run late or, rarely, be skipped under load. That is acceptable for a nudge, and it is stated to the owner.
- **Disabled schedule:** GitHub disables scheduled workflows in a repo with no activity for 60 days. Sync commits to `brickford-private` constantly, so this does not apply while he uses Brickford.
- **Secrets:** the topic lives only in Actions secrets and is never printed. Workflow logs show only "sent" or "not needed".
- **Cost:** about 20 seconds a day of private-repo Actions minutes, well inside the free 2,000 per month.
- **Not affected:** the schedule, the streak and stored data. The check only reads.

## Verification
- `verify-nudge.js`: 6 fixture cases pass. Each rule is planted to break once (Saturday not exempt, sealed day still nagging) and must fail.
- A manual dispatch with `force` delivers a real notification to the owner's phone. The owner confirms.
- One real scheduled run at 19:00: the Actions log shows the decision.
- The existing gates (content, logic, shell, contrast, design, clip, flows) run on the Settings change.

---

## Independent review: Changes Requested (folded in; supersedes the text above where they differ)
- **M1. The file's shape.** The file is `syncPayload()`: `{v, updatedAt, device, state:{studyDays, lessons, …}, ledgers}`, in plain JSON. The check reads `doc.state.studyDays`, which must be an array of `YYYY-MM-DD` strings; otherwise the file is malformed and the check notifies. Fixtures are built from the real payload shape, and the top-level-`studyDays` bug is planted.
- **M2. What "done" means.** The rule is **sealed**: "Mark done" was pressed, which is what the Today page shows. The message counts today's watched lectures (`state.lessons[*].doneAt === today`) and says so, for example: "2 lectures watched, day not sealed: tap Mark done". The owner confirms this rule at the stop.
- **M3. Keeping the private copy in step.** `tools/nudge-check.sha256` pins the script's hash. The copy in the private repo carries the same hash in its header and is checked when it is deployed, not continuously. verify-nudge asserts the script's start date equals `DAR.START_DATE`.
- **M4. No silent failure.** The script's failure fails the job. ntfy is retried 3 times with backoff, and an `if: failure()` step sends "Brickford reminder check failed".
- **M5. Reading the file.** A sparse, shallow checkout of `progress/` and the script only. The workflow has `permissions: contents: read` and a 20 MB size guard; anything over the guard counts as malformed and notifies.
- **Minor.**
  - "Today" is computed in Asia/Bahrain. A run that GitHub starts late, past Bahrain midnight, is skipped.
  - The sync hint is shown when `updatedAt` falls before today in Bahrain.
  - ntfy is sent as JSON with an ASCII-safe body. The topic has 32 or more random characters and is never echoed.
  - The workflow has a `concurrency` group. A test dispatch plus the scheduled run can still notify twice on the same day, which is accepted.
  - The script is not pinned to any Node version.
  - Scheduled runs can be 15–60 minutes late and are occasionally dropped. This is stated to the owner.

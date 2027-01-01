// Brickford — content correctness harness.  node tools/verify-content.js
//
// Teaching content that is subtly wrong is worse than no content: it installs a
// false belief and the platform then rehearses it on a spaced schedule. So every
// structural claim is checked, and every numeric answer is recomputed here from
// the mathematics rather than copied from the data file.
"use strict";
const fs = require("fs"), vm = require("vm"), path = require("path");
const ROOT_T055 = path.resolve(__dirname, "..");

const ROOT = path.resolve(__dirname, "..");
const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
["platform/data/curriculum.js", "platform/data/prerequisites.js", "platform/data/workshop.js", "platform/js/figures.js", "platform/js/lab.js",
 "platform/data/concepts-linear-algebra.js",
 "platform/data/quiz-linear-algebra.js","platform/data/quiz-calculus.js","platform/data/quiz-probability.js",
 "platform/data/quiz-dsa.js","platform/data/quiz-zero-to-hero.js","platform/data/quiz-math-for-ml.js",
 "platform/data/quiz-llm-engineering.js","platform/data/summaries-math110.js",
 "platform/data/summaries-math110-mit.js",
 "platform/data/summaries-math120.js",
 "platform/data/summaries-math130.js",
 "platform/data/summaries-phys100.js",
 "platform/data/summaries-math210.js",
 "platform/data/summaries-sys250.js",
 "platform/data/summaries-ai200.js",
 "platform/data/summaries-ai210.js",
 "platform/data/summaries-ai310.js",
 "platform/data/summaries-res400.js",
 "platform/data/storytelling.js",
 "platform/data/practice-math110.js", "platform/data/practice-math120.js", "platform/data/practice-math130.js", "platform/data/practice-phys100.js", "platform/data/practice-ai200.js", "platform/data/practice-cs100.js"]
  .forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }));

const D = ctx.DAR;
let fail = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fail++; console.log("  FAIL " + msg); } };

// ---------- structure ----------
const lessonKeys = new Set();
D.COURSES.forEach(c => (c.units || []).forEach((u, ui) =>
  u.lessons.forEach((_, li) => lessonKeys.add(c.id + "." + ui + "." + li))));

const ids = new Set(D.CONCEPTS.map(c => c.id));
ok(ids.size === D.CONCEPTS.length, "concept ids are unique");

D.CONCEPTS.forEach(c => {
  ok(!!c.one && c.one.length > 30, c.id + ": has a real one-line statement");
  ok(!!c.fig && typeof D.FIG[c.fig] === "function", c.id + ": figure '" + c.fig + "' exists in DAR.FIG");
  ok(!!c.miss, c.id + ": names a misconception");
  ok(!!c.applies, c.id + ": says where it applies in AI");
  ok(Array.isArray(c.probes) && c.probes.length >= 2, c.id + ": has at least 2 probes");
  (c.prereq || []).forEach(p => ok(ids.has(p), c.id + ": prereq '" + p + "' resolves"));
  (c.lectures || []).forEach(l => ok(lessonKeys.has(l), c.id + ": lecture '" + l + "' exists"));
  ok((c.lectures || []).length > 0, c.id + ": points at least one lecture");
});

// Interactive figures. A `lab:` key pointing at nothing fails silently — the
// panel simply does not render — so the link is asserted here rather than
// discovered by noticing an absence.
const LAB = D.LAB || {};
D.CONCEPTS.forEach(c => {
  if (!c.lab) return;
  ok(!!LAB[c.lab], c.id + ": lab '" + c.lab + "' exists in DAR.LAB");
  const l = LAB[c.lab];
  if (!l) return;
  ok(!!l.title, c.lab + ": states what to do with it");
  ok(!!l.ask, c.lab + ": asks something the dragging answers");
  ok(typeof l.mount === "function", c.lab + ": has a mount function");
});
// An unreferenced lab is dead weight: it can never be reached from a concept.
Object.keys(LAB).forEach(k =>
  ok(D.CONCEPTS.some(c => c.lab === k), "lab " + k + ": is referenced by a concept"));

// The graph must be a DAG or the Atlas cannot be laid out and prerequisites lie.
(function acyclic() {
  const byId = {}; D.CONCEPTS.forEach(c => byId[c.id] = c);
  const state = {};
  let cycle = null;
  const visit = (id, stack) => {
    if (state[id] === 2) return;
    if (state[id] === 1) { cycle = stack.concat(id).join(" → "); return; }
    state[id] = 1;
    (byId[id].prereq || []).forEach(p => byId[p] && visit(p, stack.concat(id)));
    state[id] = 2;
  };
  D.CONCEPTS.forEach(c => visit(c.id, []));
  ok(!cycle, "concept graph is acyclic" + (cycle ? " (cycle: " + cycle + ")" : ""));
})();

// Every figure in the library should be reachable and produce valid-looking SVG.
Object.keys(D.FIG).forEach(k => {
  let s = "";
  try { s = D.FIG[k]({}); } catch (e) { s = ""; }
  ok(/^<svg[\s\S]*<\/svg>$/.test(s.trim()), "figure " + k + ": renders an svg");
  ok(/viewBox=/.test(s), "figure " + k + ": has a viewBox (needed to scale to 320px)");
  ok(/aria-label="[^"]{10,}"/.test(s), "figure " + k + ": has a descriptive aria-label");
  ok(!/#[0-9a-fA-F]{3,6}\b/.test(s), "figure " + k + ": uses theme variables, not hard-coded colours");
});

// ---------- the mathematics, recomputed ----------
// Each entry states the answer independently. If the data file and this
// calculation disagree, one of them is wrong and the build stops.
const det2 = m => m[0][0] * m[1][1] - m[0][1] * m[1][0];
const matmul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const trace = m => m.reduce((s, r, i) => s + r[i], 0);
const eig2 = m => { // eigenvalues of a 2x2 via the characteristic polynomial
  const t = trace(m), d = det2(m), r = Math.sqrt(t * t / 4 - d);
  return [t / 2 + r, t / 2 - r];
};
const rank = M => { // Gaussian elimination with partial pivoting
  const A = M.map(r => r.slice()); const rows = A.length, cols = A[0].length;
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r; for (let i = r; i < rows; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < 1e-12) continue;
    [A[r], A[p]] = [A[p], A[r]];
    for (let i = r + 1; i < rows; i++) { const f = A[i][c] / A[r][c]; for (let j = c; j < cols; j++) A[i][j] -= f * A[r][j]; }
    r++;
  }
  return r;
};

const expected = {
  "la-vector":         [{ i: 0, v: (function () { return -1 + 4; })() }],
  "la-span":           [{ i: 1, v: rank([[1, 0, 0], [0, 1, 0], [1, 1, 0]]) }],
  "la-independence":   [{ i: 1, v: (function () { // c making {(1,2),(3,c)} dependent -> det = 0
                              let c = null; for (let k = -20; k <= 20; k++) if (Math.abs(det2([[1, 3], [2, k]])) < 1e-12) c = k; return c; })() }],
  "la-basis":          [{ i: 0, v: (function () { // (2,2) = a(1,0)+b(1,1) -> a
                              const b = 2; return 2 - b; })() },
                        { i: 1, v: 4 }],
  "la-linear-map":     [{ i: 1, v: (function () { const A = [[2, 0], [0, 3]]; return A[1][0] * 1 + A[1][1] * 1; })() }],
  "la-matmul":         [{ i: 1, v: matmul([[1, 1], [0, 1]], [[1, 0], [1, 1]])[0][0] }],
  "la-determinant":    [{ i: 0, v: det2([[3, 1], [2, 4]]) }],
  "la-rank-nullity":   [{ i: 0, v: 7 - 3 }],
  "la-eigen":          [{ i: 0, v: Math.max.apply(null, eig2([[4, 1], [0, 3]])) },
                        { i: 1, v: trace([[5, 2], [1, 3]]) }],
  "la-projection":     [{ i: 1, v: 0 }],
  "la-spectral":       [{ i: 1, v: Math.max(2, 5) }],
  "la-svd":            [{ i: 1, v: rank([[1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 0], [2, 2, 0]]) }],
};

let numChecked = 0;
D.CONCEPTS.forEach(c => {
  (c.probes || []).forEach((p, i) => {
    const isNum = p.num !== undefined;
    ok(isNum || (Array.isArray(p.opts) && p.a !== undefined), c.id + " probe " + i + ": is numeric or multiple choice");
    ok(!!p.expl, c.id + " probe " + i + ": has an explanation");
    if (isNum) {
      const want = (expected[c.id] || []).find(e => e.i === i);
      ok(!!want, c.id + " probe " + i + ": numeric answer is independently checked");
      if (want) {
        numChecked++;
        ok(Math.abs(want.v - p.num) < 1e-9,
          c.id + " probe " + i + ": stated " + p.num + ", recomputed " + want.v);
      }
    }
  });
});

// ---------- exam banks: nothing may be asked before it is taught ----------
// Each question names the lecture that unlocks it. A tag that cannot be read at
// a glance cannot be trusted, so the mapping is printed grouped by lecture.
const lessonTitle = {};
D.COURSES.forEach(c => (c.units || []).forEach((u, ui) =>
  u.lessons.forEach((l, li) => lessonTitle[c.id + "." + ui + "." + li] = l.t)));

const banks = D.QUIZZES || {};
let tagged = 0, untagged = 0;
Object.keys(banks).forEach(id => {
  const course = D.COURSES.find(c => c.quiz === id);
  ok(!!course, "bank " + id + ": belongs to a course");
  banks[id].questions.forEach((q, i) => {
    if (q.after) {
      tagged++;
      ok(!!lessonTitle[q.after], id + " q" + i + ": unlock key '" + q.after + "' resolves to a lecture");
      if (course) ok(q.after.indexOf(course.id + ".") === 0, id + " q" + i + ": unlocks from its own course");
    } else untagged++;
  });
});

if (process.argv.indexOf("--tags") >= 0) {
  Object.keys(banks).forEach(id => {
    const g = {};
    banks[id].questions.forEach(q => { if (q.after) (g[q.after] = g[q.after] || []).push(q.q); });
    const keys = Object.keys(g).sort((a, b) => {
      const A = a.split("."), B = b.split(".");
      return (A[1] - B[1]) || (A[2] - B[2]);
    });
    if (!keys.length) return;
    console.log("\n" + id.toUpperCase());
    keys.forEach(k => {
      console.log("  " + k + "  " + lessonTitle[k]);
      g[k].forEach(q => console.log("      · " + q.replace(/\$|\\\\/g, "").slice(0, 60)));
    });
  });
}

// ---------- practice sources ----------
// ---------- the drill layer ----------
// A drill keyed to a lesson that does not exist renders nothing and says nothing,
// so the failure is invisible in the browser and has to be caught here.
Object.keys(D.DRILLS || {}).forEach(k => {
  const d = D.DRILLS[k];
  ok(lessonKeys.has(k), "drill " + k + ": keys a lecture that exists");
  ok(!!d.mechanic && d.mechanic.length > 40, "drill " + k + ": states a mechanic in a real sentence");
  ok(Array.isArray(d.rules) && d.rules.length >= 3 && d.rules.length <= 5,
     "drill " + k + ": has 3-5 extractable rules (has " + (d.rules || []).length + ")");
  ok(!!d.drill && !!d.drill.do, "drill " + k + ": says what to actually do");
  ok(!!d.drill && d.drill.minutes > 0 && d.drill.minutes <= 10,
     "drill " + k + ": the drill is 10 minutes or less");
  ok(!!d.drill && ["written", "recorded", "spoken"].indexOf(d.drill.artifact) >= 0,
     "drill " + k + ": produces a written, recorded or spoken artifact");
  ok(!!d.check && d.check.length > 20, "drill " + k + ": says how you know it worked");
  // The brief: "No summaries longer than the drill."
  ok(d.mechanic.length < d.rules.join(" ").length, "drill " + k + ": mechanic is a sentence, not a summary");
});

// ---------- the lecture summaries ----------
// This layer had NO checks at all until 22 Sep 2026, which was survivable while
// it was six entries written in one sitting. It is on its way to fifty-one.
//
// Every way a summary can be wrong fails SILENTLY in the browser. app.js's
// summaryHTML() returns "" for a key that matches no lecture; the figure lookup
// is guarded by `b.fig && D.FIG[b.fig]`; the concept lookup is a .find() whose
// miss renders an empty string. So a typo in any of the three produces a page
// that is merely missing something, which is indistinguishable from a lecture
// that has no summary yet. And a wrong `num` is worse than missing: the spaced
// scheduler rehearses it for months. That is the failure CONTENT-STANDARD.md
// exists to prevent, so the numbers are recomputed here rather than trusted.
const expectedSummary = {
  "math110.0.0":  [{ i: 1, v: (function () { return 1 + 3; })() }],            // first component of (1,2)+(3,-1)
  "math110.0.1":  [{ i: 1, v: rank([[1, 0, 0], [0, 1, 0], [0, 0, 1]]) }],      // size of a basis of R^3
  "math110.0.2":  [{ i: 1, v: (function () {   // 90 deg CCW, second component of column 1
                        const t = Math.PI / 2;
                        const R = [[Math.cos(t), -Math.sin(t)], [Math.sin(t), Math.cos(t)]];
                        return Math.round(R[1][0]); })() }],
  "math110.0.4":  [{ i: 1, v: (function () {   // 90 deg about y, third component of column 1
                        const t = Math.PI / 2;
                        const Ry = [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
                        return Math.round(Ry[2][0]); })() }],
  "math110.0.5":  [{ i: 1, v: det2([[3, 0], [0, 2]]) }],
  "math110.0.6":  [{ i: 1, v: (function () {   // nullity of a 7-column, rank-3 matrix
                        const M = [[1, 0, 0, 2, 1, 0, 3], [0, 1, 0, 1, 1, 0, 1], [0, 0, 1, 0, 2, 0, 5]];
                        return M[0].length - rank(M); })() }],
  "math110.0.7":  [{ i: 1, v: (function () {   // columns of a matrix taking R^4 to R^2
                        const A = [[1, 0, 0, 0], [0, 1, 0, 0]];
                        return A[0].length; })() }],
  "math110.0.8":  [{ i: 1, v: (function () {   // (1,2) . (3,4)
                        const v = [1, 2], w = [3, 4];
                        return v.reduce((s, x, i) => s + x * w[i], 0); })() }],
  "math110.0.9":  [{ i: 1, v: det2([[-3, 2], [1, 1]]) }],                   // 2D cross product IS the determinant
  "math110.0.10": [{ i: 1, v: (function () {   // area spanned by two perpendicular vectors of length 2
                        return Math.abs(det2([[2, 0], [0, 2]])); })() }],
  "math110.0.11": [{ i: 1, v: (function () {   // Cramer: swap v into column one, divide by det A
                        const A = [[3, 1], [1, 2]], v = [9, 8];
                        const A1 = [[v[0], A[0][1]], [v[1], A[1][1]]];
                        return det2(A1) / det2(A); })() }],
  "math110.0.12": [{ i: 1, v: (function () {   // her (-1,2) read into our coordinates, first component
                        const B = [[2, -1], [1, 1]];          // her basis vectors as columns
                        const c = [-1, 2];
                        return B[0][0] * c[0] + B[0][1] * c[1]; })() }],
  "math110.0.13": [{ i: 1, v: Math.max.apply(null, eig2([[3, 1], [0, 2]])) }],
  "math110.0.14": [{ i: 1, v: Math.max.apply(null, eig2([[2, 7], [1, 8]])) }],
  "math110.0.15": [{ i: 1, v: (function () {   // d/dx of x^3+5x^2+4x+5, coefficient of x
                        const c = [5, 4, 5, 1];              // constant term first
                        const d = c.slice(1).map((v, i) => (i + 1) * v);
                        return d[1]; })() }],
  "math110.1.0":  [{ i: 1, v: (function () {   // x*(2,-1) + y*(-1,2) at x=1,y=2, second component
                        const c1 = [2, -1], c2 = [-1, 2], x = 1, y = 2;
                        return x * c1[1] + y * c2[1]; })() }],
  "math110.1.1":  [{ i: 1, v: (function () {   // det of the lecture's matrix, by cofactor expansion
                        const A = [[1, 2, 1], [3, 8, 1], [0, 4, 1]];
                        return A[0][0] * det2([[A[1][1], A[1][2]], [A[2][1], A[2][2]]])
                             - A[0][1] * det2([[A[1][0], A[1][2]], [A[2][0], A[2][2]]])
                             + A[0][2] * det2([[A[1][0], A[1][1]], [A[2][0], A[2][1]]]); })() }],
  "math110.1.2":  [{ i: 1, v: (function () {   // inverse of [[1,3],[2,7]], entry 1,2
                        const A = [[1, 3], [2, 7]], d = det2(A);
                        return -A[0][1] / d; })() }],
  "math110.1.3":  [{ i: 1, v: (function () {   // the spurious 10 in E32 E21
                        const E21 = [[1, 0, 0], [-2, 1, 0], [0, 0, 1]];
                        const E32 = [[1, 0, 0], [0, 1, 0], [0, -5, 1]];
                        return matmul(E32, E21)[2][0]; })() }],
  "math110.1.4":  [{ i: 1, v: (function () {   // R R^T is symmetric; entry 1,3
                        const R = [[1, 3], [2, 3], [4, 1]];
                        const Rt = R[0].map((_, j) => R.map(r => r[j]));
                        return matmul(R, Rt)[0][2]; })() }],
  "math110.1.5":  [{ i: 1, v: rank([[1, 1, 2], [2, 1, 3], [3, 1, 4], [4, 1, 5]]) }],
  "math110.1.6":  [{ i: 1, v: (function () {   // free variables = n - r
                        const A = [[1, 2, 2, 2], [2, 4, 6, 8], [3, 6, 8, 10]];
                        return A[0].length - rank(A); })() }],
  "math110.1.7":  [{ i: 1, v: (function () {   // x_p with the free variables at zero
                        const x3 = 3 / 2;                    // 2*x3 = 3 from row two
                        return 1 - 2 * x3; })() }],          // x1 + 2*x3 = 1 from row one
  "math110.1.8":  [{ i: 1, v: (function () {   // dim N(A) = n - r
                        const A = [[1, 2, 3, 1], [1, 1, 2, 1], [1, 2, 3, 1]];
                        return A[0].length - rank(A); })() }],
  "math110.1.9":  [{ i: 1, v: (function () {   // dim N(A^T) = m - r
                        const A = [[1, 2, 3, 1], [1, 1, 2, 1], [1, 2, 3, 1]];
                        return A.length - rank(A); })() }],
  "math110.1.10": [{ i: 1, v: (function () {   // components summing to zero: null space of a row of ones
                        const A = [[1, 1, 1, 1]];
                        return A[0].length - rank(A); })() }],
  "math110.1.11": [{ i: 1, v: (function () {   // independent loops = m - r for the incidence matrix
                        const A = [[-1, 1, 0, 0], [0, -1, 1, 0], [-1, 0, 1, 0],
                                   [-1, 0, 0, 1], [0, 0, -1, 1]];
                        return A.length - rank(A); })() }],
  "math110.1.12": [{ i: 1, v: (function () {   // dim N(C^T) for C = [[U,U],[U,0]] with U 5x3 of rank 3
                        const U = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1]];
                        const Z = [0, 0, 0];
                        const C = U.map(r => r.concat(r)).concat(U.map(r => r.concat(Z)));
                        return C.length - rank(C); })() }],
  "math110.1.13": [{ i: 1, v: (function () {   // (A^T A)[1][1] for the lecture's tall matrix
                        const A = [[1, 1], [1, 2], [1, 5]];
                        const At = A[0].map((_, c) => A.map(r => r[c]));
                        return matmul(At, A)[1][1]; })() }],
  "math110.1.14": [{ i: 1, v: (function () {   // projection multiplier onto a line
                        const a = [1, 1, 1], b = [1, 2, 3];
                        const dot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
                        return dot(a, b) / dot(a, a); })() }],
  "math110.1.15": [{ i: 1, v: (function () {   // least-squares slope, from the normal equations
                        const A = [[1, 1], [1, 2], [1, 3]], b = [[1], [2], [2]];
                        const At = A[0].map((_, c) => A.map(r => r[c]));
                        const N = matmul(At, A), f = matmul(At, b);
                        const ND = [[N[0][0], f[0][0]], [N[1][0], f[1][0]]];
                        return det2(ND) / det2(N); })() }],
  "math110.1.16": [{ i: 1, v: (function () {   // Gram-Schmidt second vector, component two
                        const a = [1, 1, 1], b = [1, 0, 2];
                        const dot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
                        const k = dot(a, b) / dot(a, a);
                        return b.map((x, i) => x - k * a[i])[1]; })() }],
  "math110.1.17": [{ i: 1, v: (function () {   // det(2A) is 2^n det A; compute the doubled matrix directly
                        const A = [[1, 2], [3, 4]];
                        return det2(A.map(r => r.map(x => 2 * x))); })() }],
  "math110.1.18": [{ i: 1, v: (function () {   // 4x4 tridiagonal of ones, by elimination not by the recursion
                        const M = [[1, 1, 0, 0], [1, 1, 1, 0], [0, 1, 1, 1], [0, 0, 1, 1]];
                        const A = M.map(r => r.slice()); let d = 1;
                        for (let c = 0; c < 4; c++) {
                          let p = c; for (let i = c; i < 4; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
                          if (Math.abs(A[p][c]) < 1e-12) return 0;
                          if (p !== c) { [A[c], A[p]] = [A[p], A[c]]; d = -d; }
                          d *= A[c][c];
                          for (let i = c + 1; i < 4; i++) {
                            const f = A[i][c] / A[c][c];
                            for (let j = c; j < 4; j++) A[i][j] -= f * A[c][j];
                          }
                        }
                        return Math.round(d); })() }],
  "math110.1.19": [{ i: 1, v: (function () {   // triangle area from two edge vectors
                        return Math.abs(det2([[3, 1], [1, 2]])) / 2; })() }],
  "math110.1.20": [{ i: 1, v: Math.max.apply(null, eig2([[3, 1], [1, 3]])) }],
  "math110.1.21": [{ i: 1, v: (function () {   // largest eigenvalue of A^3, from A^3 itself
                        const A = [[3, 1], [1, 3]];
                        return Math.max.apply(null, eig2(matmul(matmul(A, A), A))); })() }],
  "math110.1.22": [{ i: 1, v: Math.min.apply(null, eig2([[-1, 2], [1, -2]])) }],
  "math110.1.23": [{ i: 1, v: Math.min.apply(null, eig2([[0.9, 0.2], [0.1, 0.8]])) }],
  "math110.1.24": [{ i: 1, v: (function () {   // determinant of the 4x4 tridiagonal 1,2,3 matrix
                        const M = [[0, 1, 0, 0], [1, 0, 2, 0], [0, 2, 0, 3], [0, 0, 3, 0]];
                        const A = M.map(r => r.slice()); let d = 1;
                        for (let c = 0; c < 4; c++) {
                          let p = c; for (let i = c; i < 4; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
                          if (Math.abs(A[p][c]) < 1e-12) return 0;
                          if (p !== c) { [A[c], A[p]] = [A[p], A[c]]; d = -d; }
                          d *= A[c][c];
                          for (let i = c + 1; i < 4; i++) {
                            const f = A[i][c] / A[c][c];
                            for (let j = c; j < 4; j++) A[i][j] -= f * A[c][j];
                          }
                        }
                        return Math.round(d); })() }],
  "math110.1.25": [{ i: 1, v: (function () {   // second pivot = det / first pivot
                        const A = [[5, 2], [2, 3]];
                        return det2(A) / A[0][0]; })() }],
  "math110.1.26": [{ i: 1, v: (function () {   // (n/2) log2 n at n = 1024
                        const n = 1024;
                        return (n / 2) * Math.log2(n); })() }],
  "math110.1.27": [{ i: 1, v: (function () {   // c making [[2,6],[6,c]] singular
                        return 6 * 6 / 2; })() }],
  "math110.1.28": [{ i: 1, v: (function () {   // det of M^-1 A M, from the product itself
                        const A = [[2, 1], [1, 2]], M = [[1, 4], [0, 1]], Mi = [[1, -4], [0, 1]];
                        return det2(matmul(Mi, matmul(A, M))); })() }],
  "math110.1.29": [{ i: 1, v: (function () {   // non-zero eigenvalue of A^T A
                        const A = [[4, 3], [8, 6]];
                        const At = A[0].map((_, c) => A.map(r => r[c]));
                        return Math.max.apply(null, eig2(matmul(At, A))); })() }],
  "math110.1.30": [{ i: 1, v: (function () {   // derivative matrix, row 2 column 3
                        const c = [0, 0, 1];                 // the basis input x^2
                        const d = c.slice(1).map((v, i) => (i + 1) * v);   // coefficients of the derivative
                        return d[1]; })() }],
  "math110.1.31": [{ i: 1, v: (function () {   // how many finest Haar wavelets sum to (1,-1,...)
                        const fine = [0, 2, 4, 6].map(k => {
                          const w = [0, 0, 0, 0, 0, 0, 0, 0]; w[k] = 1; w[k + 1] = -1; return w; });
                        const sum = fine.reduce((a, w) => a.map((x, i) => x + w[i]));
                        const alt = [1, -1, 1, -1, 1, -1, 1, -1];
                        return sum.every((x, i) => x === alt[i]) ? fine.length : -1; })() }],
  "math110.1.32": [{ i: 1, v: (function () {   // trace of A^2 for a symmetric orthogonal 3x3
                        const A = [[0, 1, 0], [1, 0, 0], [0, 0, 1]];   // symmetric and orthogonal
                        return trace(matmul(A, A)); })() }],
  "math110.1.33": [{ i: 1, v: (function () {   // trace of the projection onto a 2-dimensional column space
                        const A = [[1, 1], [1, 2], [1, 5]];
                        const At = A[0].map((_, c) => A.map(r => r[c]));
                        const N = matmul(At, A), d = det2(N);
                        const Ni = [[N[1][1] / d, -N[0][1] / d], [-N[1][0] / d, N[0][0] / d]];
                        return trace(matmul(A, matmul(Ni, At))); })() }],
  "math110.1.34": [{ i: 1, v: (function () {   // least-squares slope, by Cramer on the normal equations
                        const A = [[1, 0], [1, 1], [1, 2]], b = [[3], [4], [1]];
                        const At = A[0].map((_, c) => A.map(r => r[c]));
                        const N = matmul(At, A), f = matmul(At, b);
                        const ND = [[N[0][0], f[0][0]], [N[1][0], f[1][0]]];
                        return det2(ND) / det2(N); })() }],

  // ---- MATH 120, Single-Variable Calculus ----
  "math120.0.0":  [{ i: 1, v: (function () {   // dA/dx for the area under y = x^2, at x = 3
                        const f = x => x * x;
                        return f(3); })() }],
  "math120.0.1":  [{ i: 1, v: (function () {   // d/dt of t^3 at t = 2, from the difference quotient
                        const s = t => t * t * t, t = 2, h = 1e-6;
                        return Math.round((s(t + h) - s(t - h)) / (2 * h)); })() }],
  "math120.0.2":  [{ i: 1, v: (function () {   // power rule on x^5 at x = 2, by difference quotient
                        const f = x => Math.pow(x, 5), x = 2, h = 1e-5;
                        return Math.round((f(x + h) - f(x - h)) / (2 * h)); })() }],
  "math120.0.3":  [{ i: 1, v: (function () {   // chain rule on (x^2)^3 at x = 1, numerically
                        const g = x => Math.pow(x * x, 3), x = 1, h = 1e-5;
                        return Math.round((g(x + h) - g(x - h)) / (2 * h)); })() }],
  "math120.0.4":  [{ i: 1, v: Math.round(Math.log(8) / Math.log(2)) }],
  "math120.0.5":  [{ i: 1, v: (function () {   // dy/dx = -x/y on the circle, at (3,4)
                        const x = 3, y = 4;
                        return -x / y; })() }],
  "math120.0.6":  [{ i: 1, v: (function () {   // L'Hopital on (x^2-4)/(x-2) at x = 2, numerically
                        const f = x => (x * x - 4) / (x - 2);
                        return Math.round(f(2 + 1e-7)); })() }],
  "math120.0.7":  [{ i: 1, v: (function () {   // integral of t(8-t) from 0 to 6, by Riemann sum
                        const v = t => t * (8 - t); let s = 0, n = 2000000, a = 0, b = 6, h = (b - a) / n;
                        for (let i = 0; i < n; i++) s += v(a + (i + 0.5) * h) * h;
                        return Math.round(s); })() }],
  "math120.0.8":  [{ i: 1, v: (function () {   // integral of sin from 0 to pi
                        let s = 0, n = 2000000, h = Math.PI / n;
                        for (let i = 0; i < n; i++) s += Math.sin((i + 0.5) * h) * h;
                        return Math.round(s); })() }],
  "math120.0.9":  [{ i: 1, v: (function () {   // second derivative of x^3 at x = 3
                        const f = x => x * x * x, x = 3, h = 1e-4;
                        return Math.round((f(x + h) - 2 * f(x) + f(x - h)) / (h * h)); })() }],
  "math120.0.10": [{ i: 1, v: (function () {   // 1 - x^2/2 at x = 0.1
                        const x = 0.1;
                        return 1 - x * x / 2; })() }],
  "math120.0.11": [{ i: 1, v: (function () {   // local stretch factor of x^2 at 3 = its derivative
                        const f = x => x * x, x = 3, h = 1e-6;
                        return Math.round((f(x + h) - f(x - h)) / (2 * h)); })() }],
  "math120.1.0":  [{ i: 1, v: (function () {   // triangle under a tangent to y = 1/x
                        const x0 = 3, y0 = 1 / x0;
                        return 0.5 * (2 * x0) * (2 * y0); })() }],
  "math120.1.1":  [{ i: 1, v: (function () {   // h = 80 - 5t^2, speed at t = 4
                        const h = t => 80 - 5 * t * t, t = 4, e = 1e-6;
                        return Math.round((h(t + e) - h(t - e)) / (2 * e)); })() }],
  "math120.1.2":  [{ i: 1, v: (function () {   // d/dx sin x at pi/3, from the difference quotient
                        const x = Math.PI / 3, e = 1e-6;
                        const d = (Math.sin(x + e) - Math.sin(x - e)) / (2 * e);
                        return Math.round(d * 1e6) / 1e6; })() }],
  "math120.1.3":  [{ i: 1, v: (function () {   // n-th derivative of x^n is n!
                        let f = 1; for (let k = 2; k <= 5; k++) f *= k; return f; })() }],
  "math120.1.4":  [{ i: 1, v: (function () {   // d/dx arctan x at x = 2, numerically
                        const x = 2, e = 1e-6;
                        return Math.round(((Math.atan(x + e) - Math.atan(x - e)) / (2 * e)) * 1e6) / 1e6; })() }],
  "math120.1.5":  [{ i: 1, v: (function () {   // d/dx x^x at x = 1, numerically from the definition
                        const f = x => Math.pow(x, x), x = 1, e = 1e-6;
                        return Math.round((f(x + e) - f(x - e)) / (2 * e)); })() }],
  "math120.1.6":  [{ i: 1, v: (function () {   // d/dx e^(x arctan x) at x = 1, by central difference
                        const f = x => Math.exp(x * Math.atan(x)), x = 1, e = 1e-5;
                        return Math.round(((f(x + e) - f(x - e)) / (2 * e)) * 1000) / 1000; })() }],
  "math120.1.7":  [{ i: 1, v: (function () {   // f'(0) for e^(-3x)/sqrt(1+x), numerically, not by the product
                        const f = x => Math.exp(-3 * x) / Math.sqrt(1 + x), e = 1e-6;
                        return Math.round(((f(e) - f(-e)) / (2 * e)) * 1e6) / 1e6; })(),
                    },
                    { i: 2, v: (function () {   // ln(1.1) to 3dp, from the true logarithm
                        return Math.round(Math.log(1.1) * 1000) / 1000; })() }],
  "math120.1.8":  [{ i: 1, v: (function () {   // f''(0)/2 for the same function, by second difference
                        const f = x => Math.exp(-3 * x) / Math.sqrt(1 + x), h = 1e-4;
                        const d2 = (f(h) - 2 * f(0) + f(-h)) / (h * h);
                        return Math.round((d2 / 2) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // critical value of 3x - x^3, found by scanning
                        const f = x => 3 * x - x * x * x; let best = -Infinity;
                        for (let i = 0; i <= 200000; i++) { const x = i / 100000; if (f(x) > best) best = f(x); }
                        return Math.round(best); })() }],
  "math120.1.9":  [{ i: 2, v: (function () {   // min of x/ln x for x > 1, by scanning
                        const f = x => x / Math.log(x); let best = Infinity;
                        for (let i = 1; i <= 400000; i++) { const x = 1 + i / 10000; const y = f(x); if (y < best) best = y; }
                        return Math.round(best * 1000) / 1000; })() }],
  "math120.1.10": [{ i: 1, v: (function () {   // x:y for the least-surface open box, by scanning with V = 1
                        const V = 1, A = x => x * x + 4 * V / x;
                        let bx = 0, best = Infinity;
                        for (let i = 1; i <= 2000000; i++) { const x = i / 100000; const a = A(x); if (a < best) { best = a; bx = x; } }
                        return Math.round(bx / (V / (bx * bx))); })(),
                    },
                    { i: 2, v: (function () {   // least area of the two squares, by scanning the cut
                        const a = x => (x / 4) * (x / 4) + ((1 - x) / 4) * ((1 - x) / 4);
                        let best = Infinity;
                        for (let i = 0; i <= 100000; i++) { const v = a(i / 100000); if (v < best) best = v; }
                        return Math.round(best * 1e5) / 1e5; })() }],
  "math120.1.11": [{ i: 1, v: (function () {   // dx/dt from x(d) = sqrt(d^2 - 900), by the chain rule numerically
                        const x = d => Math.sqrt(d * d - 900), d = 50, e = 1e-6;
                        const dxdd = (x(d + e) - x(d - e)) / (2 * e);
                        return Math.round(Math.abs(dxdd * -80)); })(),
                    },
                    { i: 2, v: (function () {   // dh/dt = 2 / (dV/dh) at h = 5, dV/dh by difference
                        const V = h => (1 / 3) * Math.PI * Math.pow(2 * h / 5, 2) * h, h = 5, e = 1e-6;
                        const dVdh = (V(h + e) - V(h - e)) / (2 * e);
                        return Math.round((2 / dVdh) * 1000) / 1000; })() }],
  "math120.1.12": [{ i: 1, v: (function () {   // the MVT c for x^2 on [1,3], found by scanning for f'(c) = secant slope
                        const f = x => x * x, a = 1, b = 3, e = 1e-6;
                        const sec = (f(b) - f(a)) / (b - a);
                        let bc = 0, gap = Infinity;
                        for (let i = 1; i < 200000; i++) {
                          const c = a + (b - a) * i / 200000;
                          const g = Math.abs((f(c + e) - f(c - e)) / (2 * e) - sec);
                          if (g < gap) { gap = g; bc = c; } }
                        return Math.round(bc); })() }],
  "math120.1.13": [{ i: 1, v: (function () {   // the true cube root, not the tangent-line estimate
                        return Math.round(Math.cbrt(64.1) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the gap between the two antiderivatives, sampled
                        const d = x => 0.5 * Math.sin(x) * Math.sin(x) - (-0.5 * Math.cos(x) * Math.cos(x));
                        const a = d(0.3), b = d(1.7), c = d(2.9);
                        if (Math.abs(a - b) > 1e-12 || Math.abs(b - c) > 1e-12) return NaN;
                        return Math.round(a * 1000) / 1000; })() }],
  "math120.1.14": [{ i: 1, v: (function () {   // y' = -x y from y(0) = 3, integrated by RK4 rather than solved
                        const f = (x, y) => -x * y; let y = 3, x = 0; const h = 1e-4;
                        for (let i = 0; i < 10000; i++) {
                          const k1 = f(x, y), k2 = f(x + h / 2, y + h * k1 / 2);
                          const k3 = f(x + h / 2, y + h * k2 / 2), k4 = f(x + h, y + h * k3);
                          y += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6; x += h; }
                        return Math.round(y * 1000) / 1000; })() }],
  "math120.1.15": [{ i: 1, v: (function () {   // area under x^2 on [0,3] by midpoint Riemann sum, not by b^3/3
                        const f = x => x * x, a = 0, b = 3, n = 4000000, h = (b - a) / n;
                        let s = 0; for (let i = 0; i < n; i++) s += f(a + (i + 0.5) * h) * h;
                        return Math.round(s); })(),
                    },
                    { i: 2, v: (function () {   // sum of squares over n^3, evaluated directly at large n
                        const n = 4000000; let s = 0;
                        for (let i = 1; i <= n; i++) s += (i / n) * (i / n) * (1 / n);
                        return Math.round(s * 1000) / 1000; })() }],
  "math120.1.16": [{ i: 1, v: (function () {   // one hump of sine, by Simpson rather than by -cos
                        const f = Math.sin, a = 0, b = Math.PI, n = 100000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round(s * h / 3); })(),
                    },
                    { i: 2, v: (function () {   // the substitution example, integrated in x directly
                        const f = x => Math.pow(x * x * x + 2, 5) * x * x;
                        const a = 1, b = 2, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.17": [{ i: 1, v: (function () {   // integral of 1/(1+x) on [0,4] by Simpson, not as ln 5
                        const f = x => 1 / (1 + x), a = 0, b = 4, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.18": [{ i: 1, v: (function () {   // the area by VERTICAL slices, the decomposition the summary calls the hard way
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const left = simp(x => 2 * Math.sqrt(x), 0, 1, 200000);
                        const right = simp(x => Math.sqrt(x) - (x - 2), 1, 4, 200000);
                        return Math.round((left + right) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the Gaussian tail, by Simpson out to where it is negligible
                        const f = t => Math.exp(-t * t), a = 0, b = 10, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.19": [{ i: 1, v: (function () {   // ball of radius 3 by the disk integral, not by 4/3 pi a^3
                        const a = 3, f = x => Math.PI * (2 * a * x - x * x);
                        const lo = 0, hi = 2 * a, n = 200000, h = (hi - lo) / n;
                        let s = f(lo) + f(hi);
                        for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the cauldron by HORIZONTAL disks in y, where the summary used shells in x
                        const f = y => Math.PI * y, lo = 0, hi = 1, n = 200000, h = (hi - lo) / n;
                        let s = f(lo) + f(hi);
                        for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.20": [{ i: 1, v: (function () {   // mean of sin over [0,pi] by Simpson, not as 2/pi
                        const f = Math.sin, a = 0, b = Math.PI, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round(((s * h / 3) / Math.PI) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the weighted mean temperature, both integrals done numerically
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const top = simp(y => (100 - 30 * y) * Math.PI * y, 0, 1, 200000);
                        const bot = simp(y => Math.PI * y, 0, 1, 200000);
                        return Math.round(top / bot); })() }],
  "math120.1.21": [{ i: 1, v: (function () {   // the annulus probability from the SHELL integral, not from powers of 1/2
                        const simp = (f, lo, hi, n) => { const h = (hi - lo) / n; let s = f(lo) + f(hi);
                          for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const a = Math.sqrt(Math.log(2));          // from e^(-a^2) = 1/2
                        const w = r => 2 * Math.PI * r * Math.exp(-r * r);
                        return Math.round((simp(w, 2 * a, 3 * a, 200000) / simp(w, 0, 40, 400000)) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // two hours of twelve of that same integral
                        const simp = (f, lo, hi, n) => { const h = (hi - lo) / n; let s = f(lo) + f(hi);
                          for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const a = Math.sqrt(Math.log(2));
                        const w = r => 2 * Math.PI * r * Math.exp(-r * r);
                        const band = simp(w, 2 * a, 3 * a, 200000) / simp(w, 0, 40, 400000);
                        return Math.round((band * 2 / 12) * 1000) / 1000; })() }],
  "math120.1.22": [{ i: 1, v: (function () {   // the trapezoid as the MEAN of the two Riemann sums, not from the y0/2 pattern
                        const y = x => 1 / x, dx = 0.5;
                        const L = dx * (y(1) + y(1.5)), R = dx * (y(1.5) + y(2));
                        return Math.round(((L + R) / 2) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // Simpson by fitting the parabola through the three points and integrating it exactly
                        const pts = [[1, 1], [1.5, 2 / 3], [2, 0.5]];
                        // Lagrange -> coefficients of a x^2 + b x + c
                        let A = 0, B = 0, C = 0;
                        for (let i = 0; i < 3; i++) {
                          const [xi, yi] = pts[i];
                          const [xj] = pts[(i + 1) % 3], [xk] = pts[(i + 2) % 3];
                          const d = (xi - xj) * (xi - xk);
                          A += yi / d; B += yi * (-(xj + xk)) / d; C += yi * (xj * xk) / d; }
                        const F = x => A * x * x * x / 3 + B * x * x / 2 + C * x;
                        return Math.round((F(2) - F(1)) * 1000) / 1000; })() }],
  "math120.1.23": [{ i: 1, v: (function () {   // sin^2 cos^2 over a quarter period, by quadrature on the raw integrand
                        const f = x => Math.pow(Math.sin(x), 2) * Math.pow(Math.cos(x), 2);
                        const a = 0, b = Math.PI / 2, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the tab's area straight from sqrt(25 - y^2), no trig substitution
                        const f = y => Math.sqrt(25 - y * y), a = 0, b = 3, n = 400000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.24": [{ i: 1, v: (function () {   // sec^4 by quadrature on 1/cos^4, not via tan + tan^3/3
                        const f = t => 1 / Math.pow(Math.cos(t), 4);
                        const a = 0, b = Math.PI / 4, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the same integral straight in x, no trig substitution at all
                        const f = x => 1 / (x * x * Math.sqrt(1 + x * x));
                        const a = 1, b = 2, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.25": [{ i: 1, v: (function () {   // the cover-up coefficient as a numerical limit of (x+2)f(x)
                        const f = x => (x * x + 2) / ((x - 1) * (x - 1) * (x + 2));
                        const e = 1e-7, x = -2 + e;
                        return Math.round(((x + 2) * f(x)) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the definite integral by quadrature on the undecomposed fraction
                        const f = x => (4 * x - 1) / (x * x + x - 2);
                        const a = 2, b = 3, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.26": [{ i: 1, v: (function () {   // (ln y)^2 by quadrature, not via the reduction formula
                        const f = y => Math.pow(Math.log(y), 2);
                        const a = 1, b = Math.E, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // x e^x by quadrature, not via G1
                        const f = x => x * Math.exp(x), a = 0, b = 1, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round(s * h / 3); })() }],
  "math120.1.27": [{ i: 1, v: (function () {   // arc length by quadrature on sqrt(1 + 4x^2), not via the log formula
                        const f = x => Math.sqrt(1 + 4 * x * x);
                        const a = 0, b = 1, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // sphere area from the ANGLE parametrisation, where ds = a dtheta
                        const a = 2, f = t => 2 * Math.PI * (a * Math.sin(t)) * a;
                        const lo = 0, hi = Math.PI, n = 200000, h = (hi - lo) / n;
                        let s = f(lo) + f(hi);
                        for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.28": [{ i: 1, v: (function () {   // ellipse perimeter from the RECTANGULAR arc-length element, not the parametrisation
                        // y = sqrt(1 - x^2/4) on a quarter arc, ds = sqrt(1 + y'^2) dx, times 4
                        const yp = x => -x / (4 * Math.sqrt(1 - x * x / 4));
                        const f = x => Math.sqrt(1 + yp(x) * yp(x));
                        const lo = 0, hi = 2 - 1e-9, n = 4000000, h = (hi - lo) / n;
                        let s = 0;                                   // midpoint, to dodge the endpoint singularity
                        for (let i = 0; i < n; i++) s += f(lo + (i + 0.5) * h) * h;
                        return Math.round(4 * s * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // ellipsoid area by midpoint sum on the parametric integrand
                        const g = t => 2 * Math.PI * 2 * Math.sin(t) *
                                       Math.sqrt(4 * Math.cos(t) * Math.cos(t) + Math.sin(t) * Math.sin(t));
                        const n = 4000000, h = Math.PI / n; let s = 0;
                        for (let i = 0; i < n; i++) s += g((i + 0.5) * h) * h;
                        return Math.round(s * 1000) / 1000; })() }],
  "math120.1.29": [{ i: 1, v: (function () {   // one rose petal by quadrature on (1/2) r^2, not via pi/8
                        const f = t => 0.5 * Math.pow(Math.sin(2 * t), 2);
                        const a = 0, b = Math.PI / 2, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // x arctan x by quadrature, not by parts
                        const f = x => x * Math.atan(x), a = 0, b = 1, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.30": [{ i: 1, v: (function () {   // the limit by direct numerical evaluation, not by differentiating twice
                        const f = x => (Math.cos(x) - 1) / (x * x);
                        const a = f(1e-4), b = f(1e-5);
                        if (Math.abs(a - b) > 1e-6) return NaN;      // must have settled
                        return Math.round(b * 10) / 10; })(),
                    },
                    { i: 2, v: (function () {   // likewise, straight from the quotient at small x
                        const f = x => Math.sin(5 * x) / Math.sin(2 * x);
                        const a = f(1e-5), b = f(1e-6);
                        if (Math.abs(a - b) > 1e-6) return NaN;
                        return Math.round(b * 10) / 10; })() }],
  "math120.1.31": [{ i: 1, v: (function () {   // substitute x = 1/t to pull the infinite tail onto [0,1], then sum it
                        // integral 1..inf of x^(-3/2) dx becomes integral 0..1 of t^(-1/2) dt
                        const f = t => 1 / Math.sqrt(t), n = 8000000, h = 1 / n;
                        let s = 0; for (let i = 0; i < n; i++) s += f((i + 0.5) * h) * h;
                        return Math.round(s * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // e^(-4x) by quadrature out to where it is under 1e-50
                        const f = x => Math.exp(-4 * x), a = 0, b = 30, n = 300000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],
  "math120.1.32": [{ i: 1, v: (function () {   // the Basel sum added up directly, not quoted as pi^2/6
                        let s = 0; for (let n = 20000000; n >= 1; n--) s += 1 / (n * n);
                        return Math.round(s * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the geometric sum added up term by term, not via 1/(1-a)
                        let s = 0, t = 1; for (let n = 0; n < 200; n++) { s += t; t /= 3; }
                        return Math.round(s * 1000) / 1000; })() }],
  "math120.1.33": [{ i: 1, v: (function () {   // e from the LIMIT definition (1 + 1/n)^n, not from the factorial series
                        const n = 1e9;
                        return Math.round(Math.pow(1 + 1 / n, n) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the first N whose harmonic sum reaches 4, by summing
                        let s = 0; for (let n = 1; n <= 1000; n++) { s += 1 / n; if (s >= 4) return n; }
                        return NaN; })() }],
  "math120.1.34": [{ i: 1, v: (function () {   // ln 1.5 from the logarithm itself, not from the alternating series
                        return Math.round(Math.log(1.5) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // erf(1) by quadrature on e^(-t^2), not by the series
                        const f = t => Math.exp(-t * t), a = 0, b = 1, n = 200000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((2 / Math.sqrt(Math.PI)) * (s * h / 3) * 1000) / 1000; })() }],

  // MATH 130 — probability. These recompute by ENUMERATION or simulation, never
  // by re-evaluating the combinatorial formula the summary derives.
  "math130.0.0": [{ i: 1, v: (function () {   // full house by walking all 2,598,960 five-card hands
                        const rank = c => (c / 4) | 0;
                        let full = 0, total = 0;
                        for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++)
                        for (let c = b + 1; c < 52; c++) for (let d = c + 1; d < 52; d++)
                        for (let e = d + 1; e < 52; e++) {
                          total++;
                          const n = {};
                          for (const x of [a, b, c, d, e]) { const r = rank(x); n[r] = (n[r] || 0) + 1; }
                          const counts = Object.values(n).sort();
                          if (counts.length === 2 && counts[0] === 2 && counts[1] === 3) full++; }
                        return Math.round((full / total) * 1e5) / 1e5; })(),
                    },
                    { i: 2, v: (function () {   // multisets of size 3 from 10, counted by listing them
                        let n = 0;
                        for (let a = 0; a < 10; a++) for (let b = a; b < 10; b++) for (let c = b; c < 10; c++) n++;
                        return n; })() }],
  "math130.0.1": [{ i: 1, v: (function () {   // enumerate 10-bit masks, count the splits, halve the double count
                        let half = 0;
                        for (let m = 0; m < 1024; m++) {
                          let bits = 0; for (let i = 0; i < 10; i++) if (m & (1 << i)) bits++;
                          if (bits === 5) half++; }
                        return half / 2; })(),
                    },
                    { i: 2, v: (function () {   // 5-subsets of 8 listed directly, not via the Vandermonde sum
                        let n = 0;
                        for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) for (let c = b + 1; c < 8; c++)
                        for (let d = c + 1; d < 8; d++) for (let e = d + 1; e < 8; e++) n++;
                        return n; })() }],
  // A simulation was tried here first and rejected: the true value 0.50730 sits
  // about 1.8 standard errors from the 0.5075 rounding boundary even at twenty
  // million trials, so the gate would have failed a few runs in a hundred. A
  // gate that is flaky is worse than one that is absent. This counts exactly
  // instead, by a different decomposition than the summary's: choose WHICH 23
  // days are used, then assign the people to them, in exact integer arithmetic.
  "math130.0.2": [{ i: 1, v: (function () {
                        const C = (n, k) => { let r = 1n; for (let i = 0n; i < BigInt(k); i++)
                          r = r * (BigInt(n) - i) / (i + 1n); return r; };
                        let ways = C(365, 23);                      // which days are occupied
                        for (let i = 1n; i <= 23n; i++) ways *= i;   // assign the 23 people to them
                        let total = 1n; for (let i = 0; i < 23; i++) total *= 365n;
                        const noMatch = Number(ways * 1000000n / total) / 1000000;
                        return Math.round((1 - noMatch) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // 1 - D_n/n! by the derangement RECURRENCE, not the inclusion-exclusion sum
                        let a = 1, b = 0;                           // d_n = D_n/n!, d_0 = 1, d_1 = 0
                        for (let n = 2; n <= 52; n++) { const d = (n - 1) / n * b + a / n; a = b; b = d; }
                        return Math.round((1 - b) * 1000) / 1000; })() }],
  "math130.0.3": [{ i: 1, v: (function () {   // all 6^6 outcomes walked, rather than 1 - (5/6)^6
                        let hits = 0, total = 0;
                        for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++)
                        for (let d = 1; d <= 6; d++) for (let e = 1; e <= 6; e++) for (let f = 1; f <= 6; f++) {
                          total++;
                          if (a === 6 || b === 6 || c === 6 || d === 6 || e === 6 || f === 6) hits++; }
                        return Math.round((hits / total) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // the count of sixes built up die by die, never using the binomial formula
                        let dist = [1];
                        for (let i = 0; i < 18; i++) {
                          const next = new Array(dist.length + 1).fill(0);
                          for (let k = 0; k < dist.length; k++) {
                            next[k] += dist[k] * 5 / 6;             // this die is not a six
                            next[k + 1] += dist[k] * 1 / 6; }       // this die is a six
                          dist = next; }
                        return Math.round((1 - (dist[0] + dist[1] + dist[2])) * 1000) / 1000; })() }],
  "math130.0.4": [{ i: 1, v: (function () {   // count a synthetic population in integers, the lecture's own intuition, not Bayes' rule
                        const N = 100000000, ill = N / 100, well = N - ill;
                        const truePos = ill * 95 / 100, falsePos = well * 5 / 100;
                        return Math.round((truePos / (truePos + falsePos)) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // every two-card hand enumerated; no symmetry argument used
                        const AS = 0;                               // cards 0..51, ranks are card/4, ace of spades is 0
                        let withAS = 0, bothAces = 0;
                        for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) {
                          if (a !== AS && b !== AS) continue;
                          withAS++;
                          if (((a / 4) | 0) === 0 && ((b / 4) | 0) === 0) bothAces++; }
                        return Math.round((bothAces / withAS) * 1000) / 1000; })() }],
  "math130.0.5": [{ i: 1, v: (function () {   // switching wins iff the first guess was wrong: count the 9 (car, guess) pairs
                        let wins = 0, total = 0;                    // no tree, no law of total probability
                        for (let car = 1; car <= 3; car++) for (let guess = 1; guess <= 3; guess++) {
                          total++; if (car !== guess) wins++; }
                        return Math.round((wins / total) * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // Dr Nick's rate as a weighted average of his two conditionals, not by summing cells
                        const pHeart = 10 / 100, pBand = 90 / 100;
                        return Math.round((pHeart * (2 / 10) + pBand * (81 / 90)) * 100) / 100; })() }],
  "math130.0.6": [{ i: 1, v: (function () {   // solve the tridiagonal RECURSION by elimination, never the closed form
                        const p = 0.49, q = 0.51, N = 100;
                        // p_i - p*p_{i+1} - q*p_{i-1} = 0 for 1..N-1, with p_0 = 0 and p_N = 1.
                        // Forward sweep: write p_i = c_i * p_{i+1} + d_i, then back-substitute.
                        const c = new Array(N).fill(0), d = new Array(N).fill(0);
                        for (let i = 1; i < N; i++) {
                          const denom = 1 - q * c[i - 1];
                          c[i] = p / denom;
                          d[i] = q * d[i - 1] / denom; }
                        const a = new Array(N + 1).fill(0); a[N] = 1;
                        for (let i = N - 1; i >= 1; i--) a[i] = c[i] * a[i + 1] + d[i];
                        return Math.round(a[50] * 1000) / 1000; })(),
                    },
                    { i: 2, v: (function () {   // Bin(7, 1/2) at k = 3 by enumerating all 128 outcome strings
                        let hits = 0, total = 0;
                        for (let m = 0; m < 128; m++) {
                          let ones = 0; for (let b = 0; b < 7; b++) if (m & (1 << b)) ones++;
                          total++; if (ones === 3) hits++; }
                        return Math.round((hits / total) * 10000) / 10000; })() }],

  // The hypergeometric, recomputed as a SEQUENTIAL draw: deal five cards one at a
  // time and carry the distribution of the ace count forward with the conditional
  // probabilities of the moment. Never the binomial-coefficient PMF the summary derives.
  "math130.0.7": [{ i: 1, v: (function () {
                        let cur = [1];
                        for (let i = 0; i < 5; i++) {
                          const nx = new Array(i + 2).fill(0);
                          for (let j = 0; j <= i; j++) {
                            if (!cur[j]) continue;
                            const aces = 4 - j, left = 52 - i;
                            nx[j + 1] += cur[j] * aces / left;
                            nx[j] += cur[j] * (left - aces) / left; }
                          cur = nx; }
                        return Math.round(cur[2] * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // the same count WITH replacement, by convolving five Bernoullis
                        let b = [1];
                        for (let i = 0; i < 5; i++) {
                          const nx = new Array(i + 2).fill(0);
                          for (let j = 0; j <= i; j++) {
                            nx[j + 1] += b[j] * (1 / 13);
                            nx[j] += b[j] * (12 / 13); }
                          b = nx; }
                        return Math.round(b[2] * 10000) / 10000; })() }],

  "math130.0.8": [{ i: 1, v: (function () {   // the same sequential deal, now averaged — not indicators and symmetry
                        let cur = [1];
                        for (let i = 0; i < 5; i++) {
                          const nx = new Array(i + 2).fill(0);
                          for (let j = 0; j <= i; j++) {
                            if (!cur[j]) continue;
                            const aces = 4 - j, left = 52 - i;
                            nx[j + 1] += cur[j] * aces / left;
                            nx[j] += cur[j] * (left - aces) / left; }
                          cur = nx; }
                        let e = 0; for (let j = 0; j < cur.length; j++) e += j * cur[j];
                        return Math.round(e * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // E(X) = sum of the tail probabilities P(X >= k), not q/p and not the derivative trick
                        let e = 0;
                        for (let k = 1; k <= 2000; k++) e += Math.pow(0.8, k);
                        return Math.round(e * 1000) / 1000; })() }],

  "math130.0.9": [{ i: 0, v: (function () {   // walk all 5040 permutations of 1..7 and count the local maxima
                        const out = [];
                        (function rec(rest, acc) {
                          if (!rest.length) { out.push(acc); return; }
                          for (let i = 0; i < rest.length; i++) {
                            const r = rest.slice(); const x = r.splice(i, 1)[0];
                            rec(r, acc.concat([x])); } })([1, 2, 3, 4, 5, 6, 7], []);
                        let total = 0;
                        out.forEach(perm => {
                          for (let i = 0; i < 7; i++) {
                            const l = i > 0 ? perm[i - 1] : -1, r = i < 6 ? perm[i + 1] : -1;
                            if (perm[i] > l && perm[i] > r) total++; } });
                        return Math.round((total / out.length) * 1000) / 1000; })() },
                   { i: 1, v: (function () {   // sum n against the negative binomial PMF directly — the route the lecture avoids
                        const r = 3, p = 0.4, q = 0.6;
                        let pmf = Math.pow(p, r), e = 0;
                        for (let n = 0; n <= 5000; n++) { e += n * pmf; pmf = pmf * q * (n + r) / (n + 1); }
                        return Math.round(e * 1000) / 1000; })() }],

  "math130.0.10": [{ i: 0, v: (function () {   // count the triplets one by one, and take the exponential from its series
                        let triples = 0;
                        for (let i = 1; i <= 100; i++) for (let j = i + 1; j <= 100; j++) triples += 100 - j;
                        const lam = triples / (365 * 365);
                        let e = 0, term = 1;
                        for (let n = 0; n < 200; n++) { e += term; term = term * (-lam) / (n + 1); }
                        return Math.round((1 - e) * 1000) / 1000; })() },
                   { i: 1, v: (function () {   // the EXACT binomial, by convolving 1000 Bernoullis — never the Poisson limit
                        let d = [1];
                        for (let i = 0; i < 1000; i++) {
                          const nx = new Array(Math.min(i + 2, 8)).fill(0);
                          for (let j = 0; j < d.length && j < 7; j++) {
                            nx[j + 1] += d[j] * 0.002;
                            nx[j] += d[j] * 0.998; }
                          d = nx; }
                        return Math.round(d[3] * 10000) / 10000; })() }],

  // Continuous distributions recompute by Simpson quadrature on the density, which
  // is the pattern already used across MATH 120: exact to far more places than the
  // check states, and a different route from the closed forms the summary derives.
  "math130.0.11": [{ i: 1, v: (function () {   // integrate (x - 1/2)^2 — the definition of variance, not E(X^2) - (EX)^2
                        const f = x => (x - 0.5) * (x - 0.5), n = 2000, h = 1 / n;
                        let s = f(0) + f(1);
                        for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // integrate the exponential DENSITY over [0,1], never 1 - e^{-1}
                        const f = x => Math.exp(-x), n = 2000, h = 1 / n;
                        let s = f(0) + f(1);
                        for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  // Batch two. Simpson on densities throughout, as for 0.11 — but each quantity is
  // reached by the route the summary does NOT use: brute quadrature where the
  // lecture squares an integral into polar coordinates, enumeration where it
  // expands indicators, inclusion–exclusion where it sums a harmonic series.
  "math130.0.12": [{ i: 1, v: (function () {   // integrate e^{-z^2/2} on the line directly, never via polar coordinates
                        const f = z => Math.exp(-z * z / 2), a = -12, b = 12, n = 4000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // Phi(1) as area under the density from -12 up to 1
                        const f = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), a = -12, b = 1, n = 4000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  "math130.0.13": [{ i: 1, v: (function () {   // area of the standard normal density over [-2, 2]
                        const f = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), a = -2, b = 2, n = 2000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // walk all 1024 outcome strings of ten trials, not npq and not the indicator expansion
                        let m1 = 0, m2 = 0;
                        for (let m = 0; m < 1024; m++) {
                          let k = 0, pr = 1;
                          for (let b = 0; b < 10; b++) { if (m & (1 << b)) { k++; pr *= 0.3; } else pr *= 0.7; }
                          m1 += k * pr; m2 += k * k * pr; }
                        return Math.round((m2 - m1 * m1) * 1000) / 1000; })() }],

  "math130.0.14": [{ i: 1, v: (function () {   // E(T) = sum of P(T > t), with P(T > t) by inclusion–exclusion over missing types
                        const n = 6, C = (a, b) => { let r = 1; for (let i = 0; i < b; i++) r = r * (a - i) / (i + 1); return r; };
                        let e = 0;
                        for (let t = 0; t < 3000; t++) {
                          let p = 0;
                          for (let j = 1; j <= n; j++) p += (j % 2 ? 1 : -1) * C(n, j) * Math.pow(1 - j / n, t);
                          e += p; }
                        return Math.round(e * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // integrate e^{u^2} term by term: sum of 1 / (n! (2n+1))
                        let s = 0, fact = 1;
                        for (let n = 0; n < 30; n++) { if (n > 0) fact *= n; s += 1 / (fact * (2 * n + 1)); }
                        return Math.round(s * 10000) / 10000; })() }],

  "math130.0.15": [{ i: 1, v: (function () {   // a ratio of two areas under the density, not the memoryless shortcut
                        const f = x => 0.5 * Math.exp(-0.5 * x);
                        const area = (a, b) => { const n = 20000, h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        return Math.round((area(3, 120) / area(1, 120)) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // integrate (x - 1/2)^2 against the Expo(2) density, not 1/lambda^2
                        const f = x => (x - 0.5) * (x - 0.5) * 2 * Math.exp(-2 * x), a = 0, b = 40, n = 20000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],

  "math130.0.16": [{ i: 1, v: (function () {   // Bayes by quadrature: integral of p * p^100 over integral of p^100
                        const area = g => { const n = 4000, h = 1 / n; let s = g(0) + g(1);
                          for (let i = 1; i < n; i++) s += g(i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        return Math.round((area(p => Math.pow(p, 101)) / area(p => Math.pow(p, 100))) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // E(e^Z) by integrating e^z against the density, never by completing the square
                        const f = z => Math.exp(z - z * z / 2) / Math.sqrt(2 * Math.PI), a = -15, b = 15, n = 6000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  // Batch three. Joint distributions invite 2-D Simpson and enumeration; the
  // summaries reach their numbers through series, symmetry, stories and closed
  // forms, so each check below is reached some other way.
  "math130.0.17": [{ i: 1, v: (function () {   // integrate z^6 against the density, not the MGF series
                        const f = z => Math.pow(z, 6) * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), a = -15, b = 15, n = 6000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // integrate y^3 against the Expo(2) density, not n!/lambda^n
                        const f = y => y * y * y * 2 * Math.exp(-2 * y), a = 0, b = 40, n = 20000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 1000) / 1000; })() }],

  "math130.0.18": [{ i: 1, v: (function () {   // 2-D Simpson of |x - y| over the whole square, no splitting and no symmetry
                        const n = 400, h = 1 / n, w = i => (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
                        let s = 0;
                        for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) s += w(i) * w(j) * Math.abs(i - j) * h;
                        return Math.round((s * h * h / 9) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // area of the strip by plane geometry — the disc minus two circular segments
                        const d = 0.5, segment = Math.acos(d) - d * Math.sqrt(1 - d * d);
                        return Math.round(((Math.PI - 2 * segment) / Math.PI) * 1000) / 1000; })() }],

  "math130.0.19": [{ i: 1, v: (function () {   // walk all 3^4 = 81 category sequences, never the multinomial coefficient
                        const p = [0.5, 0.3, 0.2];
                        let s = 0;
                        for (let m = 0; m < 81; m++) {
                          const c = [0, 0, 0]; let x = m, pr = 1;
                          for (let k = 0; k < 4; k++) { const r = x % 3; x = (x - r) / 3; c[r]++; pr *= p[r]; }
                          if (c[0] === 2 && c[1] === 1 && c[2] === 1) s += pr; }
                        return Math.round(s * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // P(X <= 2|Y|) by nested quadrature over two normals — never the Cauchy density
                        const phi = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const Phi = x => simp(phi, -12, x, 800);
                        return Math.round(simp(y => phi(y) * Phi(2 * Math.abs(y)), -10, 10, 800) * 10000) / 10000; })() }],

  "math130.0.20": [{ i: 1, v: (function () {   // E(X1 X2) - E(X1)E(X2) summed over the whole trinomial table, not by lumping
                        const n = 10, p1 = 0.2, p2 = 0.3, p3 = 0.5;
                        const fact = k => { let r = 1; for (let i = 2; i <= k; i++) r *= i; return r; };
                        let e1 = 0, e2 = 0, e12 = 0;
                        for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
                          const c = n - a - b;
                          const pr = fact(n) / (fact(a) * fact(b) * fact(c)) * Math.pow(p1, a) * Math.pow(p2, b) * Math.pow(p3, c);
                          e1 += a * pr; e2 += b * pr; e12 += a * b * pr; }
                        return Math.round((e12 - e1 * e2) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // sequential draw, carrying the distribution of the white count ball by ball
                        let cur = [1];
                        for (let i = 0; i < 5; i++) {
                          const nx = new Array(i + 2).fill(0);
                          for (let j = 0; j <= i; j++) {
                            if (!cur[j]) continue;
                            const white = 5 - j, left = 20 - i;
                            nx[j + 1] += cur[j] * white / left;
                            nx[j] += cur[j] * (left - white) / left; }
                          cur = nx; }
                        let m1 = 0, m2 = 0; cur.forEach((p, j) => { m1 += j * p; m2 += j * j * p; });
                        return Math.round((m2 - m1 * m1) * 1000) / 1000; })() }],

  "math130.0.21": [{ i: 1, v: (function () {   // build a concrete assignment and average the overlap over all 105 pairs
                        const C = []; for (let c = 0; c < 15; c++) C.push(new Set());
                        for (let i = 0; i < 100; i++) for (let k = 0; k < 3; k++) C[(3 * i + k) % 15].add(i);
                        let total = 0, pairs = 0;
                        for (let a = 0; a < 15; a++) for (let b = a + 1; b < 15; b++) {
                          C[a].forEach(x => { if (C[b].has(x)) total++; }); pairs++; }
                        return Math.round((total / pairs) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // integrate the log-normal density itself from 0 to 2, not Phi(ln 2)
                        const f = y => Math.exp(-(Math.log(y) * Math.log(y)) / 2) / (y * Math.sqrt(2 * Math.PI)), a = 1e-12, b = 2, n = 20000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  // Batch four. Beta and Gamma quantities by quadrature, never via the Gamma-function
  // identities the lectures derive; waiting times by propagating the distribution
  // of a small Markov chain, never by first-step equations.
  "math130.0.22": [{ i: 1, v: (function () {   // Bayes by quadrature: integral of p * likelihood * prior over the same without p
                        const simp = (f, n) => { const h = 1 / n; let s = f(0) + f(1);
                          for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const post = p => Math.pow(p, 7) * Math.pow(1 - p, 3) * p * (1 - p);   // Bin likelihood x Beta(2,2) kernel
                        return Math.round((simp(p => p * post(p), 2000) / simp(post, 2000)) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // integrate the polynomial numerically, not by billiard balls
                        const f = x => 10 * x * x * Math.pow(1 - x, 3), n = 2000, h = 1 / n;
                        let s = f(0) + f(1);
                        for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  "math130.0.23": [{ i: 1, v: (function () {   // Gamma(1/2) as 2 * integral of e^{-u^2} on [0, 12], by Simpson
                        const f = u => Math.exp(-u * u), a = 0, b = 12, n = 4000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((2 * s * h / 3) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // integrate the Gamma(3, 2) density over [0, 1], not the Poisson count
                        const f = t => 8 * t * t * Math.exp(-2 * t) / 2, n = 2000, h = 1 / n;
                        let s = f(0) + f(1);
                        for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  "math130.0.24": [{ i: 1, v: (function () {   // integrate the Beta(3,3) density to 0.4, not the binomial tail
                        const f = x => 30 * x * x * (1 - x) * (1 - x), a = 0, b = 0.4, n = 2000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // one over the numerical integral of x^2 (1-x)^3, not the Gamma ratio
                        const f = x => x * x * Math.pow(1 - x, 3), n = 2000, h = 1 / n;
                        let s = f(0) + f(1);
                        for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2);
                        return Math.round((1 / (s * h / 3)) * 1000) / 1000; })() }],

  "math130.0.25": [{ i: 1, v: (function () {   // push probability mass through the HH chain flip by flip, sum t * P(done at t)
                        let none = 1, lastH = 0, e = 0;
                        for (let t = 1; t <= 400; t++) {
                          const done = 0.5 * lastH;
                          e += t * done;
                          [none, lastH] = [0.5 * none + 0.5 * lastH, 0.5 * none]; }
                        return Math.round(e * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // ratio of Poisson products, P(X=4)P(Y=6) over the sum across all splits
                        const pm = (k, l) => { let r = Math.exp(-l); for (let i = 1; i <= k; i++) r *= l / i; return r; };
                        let d = 0; for (let k = 0; k <= 10; k++) d += pm(k, 3) * pm(10 - k, 3);
                        return Math.round((pm(4, 3) * pm(6, 3) / d) * 10000) / 10000; })() }],

  // Batch five. Conditional expectation and limit theorems invite shortcuts —
  // Adam, Eve, independence, Phi tables — so each check is reached the long way:
  // nested quadrature over the joint set-up, exact convolution, or an integral
  // over the region the event describes.
  "math130.0.26": [{ i: 1, v: (function () {   // integrate y over the joint density 1/x on 0 < y < x < 1, never Adam's law
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        return Math.round(simp(x => simp(y => y / x, 0, x, 200), 1e-9, 1, 400) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // build the beta-binomial PMF by quadrature and take its variance, never Eve's law
                        const simp = (f, n) => { const h = 1 / n; let s = f(0) + f(1);
                          for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const C = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; };
                        let m1 = 0, m2 = 0;
                        for (let k = 0; k <= 10; k++) {
                          const p = C(10, k) * simp(q => Math.pow(q, k) * Math.pow(1 - q, 10 - k) * 12 * q * (1 - q) * (1 - q), 2000);
                          m1 += k * p; m2 += k * k * p; }
                        return Math.round((m2 - m1 * m1) * 1000) / 1000; })() }],

  "math130.0.27": [{ i: 1, v: (function () {   // P(X <= 7) as P(T_8 > 4) for a Gamma(8,1) arrival time, not a PMF sum
                        const f = t => Math.pow(t, 7) * Math.exp(-t) / 5040, a = 4, b = 80, n = 20000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((Math.exp(-4) + 1 - s * h / 3) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // integrate (1/x) against the Unif(1,3) density
                        const f = x => 0.5 / x, a = 1, b = 3, n = 2000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  "math130.0.28": [{ i: 1, v: (function () {   // exact Bin(100, 1/2) by convolving 100 fair Bernoullis
                        let d = [1];
                        for (let i = 0; i < 100; i++) {
                          const nx = new Array(i + 2).fill(0);
                          for (let j = 0; j <= i; j++) { nx[j + 1] += d[j] * 0.5; nx[j] += d[j] * 0.5; }
                          d = nx; }
                        let s = 0; for (let k = 60; k <= 100; k++) s += d[k];
                        return Math.round(s * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // area under the standard normal density beyond 1.9
                        const f = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), a = 1.9, b = 12, n = 4000, h = (b - a) / n;
                        let s = f(a) + f(b);
                        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
                        return Math.round((s * h / 3) * 10000) / 10000; })() }],

  "math130.0.29": [{ i: 1, v: (function () {   // integrate the bivariate normal over the disc of radius sqrt 2, never the chi-square
                        const phi = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        const r = Math.SQRT2;   // x = r sin(theta) removes the square-root endpoints
                        return Math.round(simp(t => phi(r * Math.sin(t)) * 2 * simp(phi, 0, r * Math.cos(t), 200) * r * Math.cos(t),
                          -Math.PI / 2, Math.PI / 2, 400) * 10000) / 10000; })() },
                   { i: 2, v: (function () {   // integrate the joint density over the wedge |y| < x, not by independence
                        const phi = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                          for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
                        return Math.round(simp(x => phi(x) * simp(phi, -x, x, 200), 0, 10, 400) * 1000) / 1000; })() }],

  // Batch six. Markov chain quantities by iteration where the summary solves an
  // equation, and by elimination where the summary iterates; the survey's slope by
  // gradient descent on squared error rather than the covariance formula.
  "math130.0.30": [{ i: 1, v: (function () {   // walk every two-step path 1 -> k -> 3 explicitly
                        const Q = [[1/3, 2/3, 0, 0], [1/2, 0, 1/2, 0], [0, 0, 0, 1], [1/2, 0, 1/4, 1/4]];
                        let p = 0; for (let k = 0; k < 4; k++) p += Q[0][k] * Q[k][2];
                        return Math.round(p * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // run the chain from state 1 until it settles, never solve sQ = s
                        const Q = [[1/3, 2/3, 0, 0], [1/2, 0, 1/2, 0], [0, 0, 0, 1], [1/2, 0, 1/4, 1/4]];
                        let s = [1, 0, 0, 0];
                        for (let t = 0; t < 5000; t++) {
                          const n = [0, 0, 0, 0];
                          for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) n[j] += s[i] * Q[i][j];
                          s = n; }
                        return Math.round(s[0] * 1000) / 1000; })() }],

  "math130.0.31": [{ i: 1, v: (function () {   // run the walk until it settles, never the degree formula
                        const A = [[1, 2], [0, 2], [0, 1, 3], [2]];
                        let s = [1, 0, 0, 0];
                        for (let t = 0; t < 5000; t++) {
                          const n = [0, 0, 0, 0];
                          for (let i = 0; i < 4; i++) A[i].forEach(j => { n[j] += s[i] / A[i].length; });
                          s = n; }
                        return Math.round(s[2] * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // first-step hitting times to node 4 by value iteration, then one step out and back
                        const A = [[1, 2], [0, 2], [0, 1, 3], [2]];
                        let h = [0, 0, 0, 0];
                        for (let it = 0; it < 20000; it++) {
                          const n = [0, 0, 0, 0];
                          for (let i = 0; i < 3; i++) n[i] = 1 + A[i].reduce((acc, j) => acc + h[j], 0) / A[i].length;
                          h = n; }
                        return Math.round((1 + h[2]) * 1000) / 1000; })() }],

  "math130.0.32": [{ i: 1, v: (function () {   // run the weighted walk until it settles, never the weighted-degree formula
                        const W = [[0, 1, 2], [1, 0, 3], [2, 3, 0]];
                        let s = [1, 0, 0];
                        for (let t = 0; t < 5000; t++) {
                          const n = [0, 0, 0];
                          for (let i = 0; i < 3; i++) {
                            const tot = W[i][0] + W[i][1] + W[i][2];
                            for (let j = 0; j < 3; j++) n[j] += s[i] * W[i][j] / tot; }
                          s = n; }
                        return Math.round(s[2] * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // Gaussian elimination on s(G - I) = 0 with sum 1 — the method the lecture avoids
                        const Q = [[0, 0.5, 0.5, 0], [0.5, 0, 0.5, 0], [0, 0, 0, 1], [0.25, 0.25, 0.25, 0.25]];
                        const G = Q.map(r => r.map(x => 0.85 * x + 0.15 / 4));
                        const M = [];
                        for (let j = 0; j < 4; j++) { M.push([]); for (let i = 0; i < 4; i++) M[j].push(G[i][j] - (i === j ? 1 : 0)); M[j].push(0); }
                        M[3] = [1, 1, 1, 1, 1];
                        for (let c = 0; c < 4; c++) {
                          let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
                          [M[c], M[p]] = [M[p], M[c]];
                          for (let r = 0; r < 4; r++) { if (r === c) continue;
                            const f = M[r][c] / M[c][c]; for (let k = c; k < 5; k++) M[r][k] -= f * M[c][k]; } }
                        return Math.round((M[3][4] / M[3][3]) * 10000) / 10000; })() }],

  "math130.0.33": [{ i: 2, v: (function () {   // minimise squared error by gradient descent, never Cov / Var
                        const X = [1, 2, 3, 4], Y = [2, 3, 5, 6];
                        let a = 0, b = 0;
                        for (let it = 0; it < 200000; it++) {
                          let ga = 0, gb = 0;
                          for (let i = 0; i < 4; i++) { const e = Y[i] - a - b * X[i]; ga += -2 * e; gb += -2 * e * X[i]; }
                          a -= 0.01 * ga; b -= 0.01 * gb; }
                        return Math.round(b * 1000) / 1000; })() }],

  // PHYS 100. Every kinematics answer below comes from STEPPING the motion —
  // advancing position and velocity in small time steps under constant g and
  // reading the answer off the trajectory — never from the closed form the
  // summary derives. Each step uses the exact constant-acceleration update, and
  // the final partial step is solved within the step, so the result is exact
  // up to rounding rather than approximate to O(dt).
  "phys100.0.1": [{ i: 1, v: (function () {   // step two falls, from 3 m and from 1.5 m, and divide the times
                        const g = 9.8, fall = h => { let y = h, v = 0, t = 0; const dt = 1e-5;
                          for (;;) { const y2 = y + v * dt - 0.5 * g * dt * dt;
                            if (y2 <= 0) { const a = -0.5 * g; return t + (-v - Math.sqrt(v * v - 4 * a * y)) / (2 * a); }
                            v -= g * dt; y = y2; t += dt; } };
                        return Math.round((fall(3) / fall(1.5)) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // step a single fall from 3 m
                        const g = 9.8; let y = 3, v = 0, t = 0; const dt = 1e-5;
                        for (;;) { const y2 = y + v * dt - 0.5 * g * dt * dt;
                          if (y2 <= 0) { const a = -0.5 * g; t += (-v - Math.sqrt(v * v - 4 * a * y)) / (2 * a); break; }
                          v -= g * dt; y = y2; t += dt; }
                        return Math.round(t * 1000) / 1000; })() }],

  "phys100.0.2": [{ i: 1, v: (function () {   // step x'' = 2 from x = 8, v = -6 and record the lowest position reached
                        let x = 8, v = -6, lo = Infinity; const a = 2, dt = 1e-4;
                        for (let i = 0; i <= 60000; i++) { if (x < lo) lo = x; x += v * dt + 0.5 * a * dt * dt; v += a * dt; }
                        return Math.round(lo * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // change in velocity over impact time, with the reversal counted
                        const vIn = -5, vOut = 5, dt = 0.01;
                        return Math.round(Math.abs(vOut - vIn) / dt * 1000) / 1000; })() }],

  "phys100.0.3": [{ i: 1, v: Math.round(Math.hypot(Math.hypot(3, -5), 6) * 1000) / 1000 },   // two perpendicular Pythagoras steps
                   { i: 2, v: Math.round(Math.atan2(Math.hypot(3, -5), 6) * 180 / Math.PI * 100) / 100 }],   // atan2 of the perpendicular part, not arccos

  "phys100.0.4": [{ i: 1, v: (function () {   // fly the ball at 45 degrees step by step and find where it lands
                        const g = 9.8, v0 = Math.sqrt(60.172), al = Math.PI / 4;
                        let x = 0, y = 0, vx = v0 * Math.cos(al), vy = v0 * Math.sin(al); const dt = 1e-5;
                        for (;;) { const y2 = y + vy * dt - 0.5 * g * dt * dt;
                          if (y2 < 0 && vy < 0) { const a = -0.5 * g; x += vx * (-vy - Math.sqrt(vy * vy - 4 * a * y)) / (2 * a); break; }
                          x += vx * dt; y = y2; vy -= g * dt; }
                        return Math.round(x * 100) / 100; })() },
                   { i: 2, v: (function () {   // the same at 30 degrees
                        const g = 9.8, v0 = Math.sqrt(60.172), al = Math.PI / 6;
                        let x = 0, y = 0, vx = v0 * Math.cos(al), vy = v0 * Math.sin(al); const dt = 1e-5;
                        for (;;) { const y2 = y + vy * dt - 0.5 * g * dt * dt;
                          if (y2 < 0 && vy < 0) { const a = -0.5 * g; x += vx * (-vy - Math.sqrt(vy * vy - 4 * a * y)) / (2 * a); break; }
                          x += vx * dt; y = y2; vy -= g * dt; }
                        return Math.round(x * 100) / 100; })() }],

  // Circular motion recomputes by differencing the velocity vector over a tiny time
  // step — measuring how fast it turns — never by v^2/r. Statics by the vector
  // triangle and the law of sines (Lewin's second method), dynamics by energy or by
  // stepping, friction thresholds by bisection on the net force.
  "phys100.0.5": [{ i: 1, v: (function () {   // |dv|/dt for the rotating velocity vector
                        const r = 0.1, w = 2 * Math.PI / 0.1, dt = 1e-6;
                        const v = t => [-r * w * Math.sin(w * t), r * w * Math.cos(w * t)];
                        const a = v(0), b = v(dt);
                        return Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / dt * 10) / 10; })() },
                   { i: 2, v: (function () {   // bisect on the period until the differenced acceleration at 100 m is 10
                        const acc = T => { const w = 2 * Math.PI / T, dt = 1e-6;
                          const v = t => [-100 * w * Math.sin(w * t), 100 * w * Math.cos(w * t)];
                          const a = v(0), b = v(dt); return Math.hypot(b[0] - a[0], b[1] - a[1]) / dt; };
                        let lo = 1, hi = 100;
                        for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (acc(m) > 10) lo = m; else hi = m; }
                        return Math.round(lo * 100) / 100; })() }],

  "phys100.0.6": [{ i: 1, v: Math.round(40 * Math.sin(Math.PI / 4) / Math.sin(105 * Math.PI / 180) * 100) / 100 },   // law of sines on the force triangle
                   { i: 2, v: Math.round(40 * Math.sin(Math.PI / 6) / Math.sin(105 * Math.PI / 180) * 100) / 100 }],

  "phys100.0.7": [{ i: 1, v: (function () {   // energy: drop 1 m, v^2 from lost potential energy, then a = v^2 / 2h
                        const m1 = 1.1, m2 = 1.25, g = 10, h = 1;
                        return Math.round((2 * (m2 - m1) * g * h / (m1 + m2)) / (2 * h) * 1000) / 1000; })() },
                   { i: 2, v: (function () {   // tension from the lighter mass's own equation, with a found by energy
                        const m1 = 1.1, m2 = 1.25, g = 10, a = (m2 - m1) * g / (m1 + m2);
                        return Math.round(m1 * (a + g) * 100) / 100; })() }],

  "phys100.0.8": [{ i: 1, v: (function () {   // step the sliding system for one second and read the speed gained
                        const m1 = 1, m2 = 2, g = 10, al = Math.PI / 6, mk = 0.4, dt = 1e-5;
                        let v = 0;
                        for (let i = 0; i < 100000; i++) v += (m2 * g - m1 * g * Math.sin(al) - mk * m1 * g * Math.cos(al)) / (m1 + m2) * dt;
                        return Math.round(v * 100) / 100; })() },
                   { i: 2, v: (function () {   // bisect on mu until the uphill net force is exactly zero
                        const m1 = 0.361, m2 = 0.27, al = 20 * Math.PI / 180;
                        let lo = 0, hi = 2;
                        for (let i = 0; i < 200; i++) { const mu = (lo + hi) / 2;
                          if (m2 - m1 * Math.sin(al) - mu * m1 * Math.cos(al) > 0) lo = mu; else hi = mu; }
                        return Math.round(lo * 1000) / 1000; })() }],

  "phys100.0.9": [{ i: 1, v: (function () {   // step the climb until vertical velocity reaches zero and record the height
                        let y = 0, v = 133, top = 0; const g = 10, dt = 1e-5;
                        while (v > 0) { y += v * dt - 0.5 * g * dt * dt; v -= g * dt; if (y > top) top = y; }
                        return Math.round(top); })() },
                   { i: 2, v: (function () {   // difference the velocity vector on the 15 m arm
                        const r = 15, w = 2 * Math.PI / 2.5, dt = 1e-6;
                        const v = t => [-r * w * Math.sin(w * t), r * w * Math.cos(w * t)];
                        const a = v(0), b = v(dt);
                        return Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / dt * 10) / 10; })() }],

  // Oscillations by stepping the equation of motion with RK4 and timing zero
  // crossings; the loop by bisection on the energy condition; g by differencing the
  // potential; terminal speed by stepping the drag equation to steady state; escape
  // by quadrature of the force out to (effectively) infinity; the orbit by stepping
  // it in two dimensions and timing one revolution.
  "phys100.0.10": [{ i: 0, v: (function () {   // step x'' = -(k/m) x, time between alternate zero crossings
                        const w2 = 10 / 0.1, dt = 1e-5; let x = 0, v = -3, t = 0; const cr = [];
                        const f = (x, v) => [v, -w2 * x];
                        while (cr.length < 3) {
                          const a = f(x, v), b = f(x + a[0] * dt / 2, v + a[1] * dt / 2), c = f(x + b[0] * dt / 2, v + b[1] * dt / 2), d = f(x + c[0] * dt, v + c[1] * dt);
                          const nx = x + dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]), nv = v + dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
                          if (x > 0 && nx <= 0) cr.push(t + dt * x / (x - nx));
                          x = nx; v = nv; t += dt; }
                        return Math.round((cr[2] - cr[1]) * 1000) / 1000; })() }],

  "phys100.0.11": [{ i: 0, v: (function () {   // bisect on release height until the speed at the top just meets v^2 = gR
                        const g = 9.8, R = 1; let lo = 2, hi = 4;
                        for (let i = 0; i < 200; i++) { const h = (lo + hi) / 2; if (2 * g * (h - 2 * R) >= g * R) hi = h; else lo = h; }
                        return Math.round(hi * 10) / 10; })() },
                   { i: 1, v: (function () {   // g = -dU/dr, differenced across one metre of height
                        const G = 6.67e-11, M = 5.97e24, R = 6.37e6, U = r => -G * M / r;
                        return Math.round((U(R + 1) - U(R - 1)) / 2 * 100) / 100; })() }],

  "phys100.0.12": [{ i: 0, v: (function () {   // step m v' = mg - C2 r^2 v^2 for 30 s from rest
                        const m = 0.034, r = 0.35, C2 = 0.85, g = 9.8, dt = 1e-3, f = v => g - C2 * r * r * v * v / m;
                        let v = 0;
                        for (let i = 0; i < 30000; i++) { const a = f(v), b = f(v + a * dt / 2), c = f(v + b * dt / 2), d = f(v + c * dt); v += dt / 6 * (a + 2 * b + 2 * c + d); }
                        return Math.round(v * 100) / 100; })() }],

  "phys100.0.13": [{ i: 0, v: (function () {   // step the full theta'' = -(g/R) sin(theta) from 1.2 degrees
                        const w2 = 9.8 / 115, dt = 1e-3; let th = 1.2 * Math.PI / 180, om = 0, t = 0; const cr = [];
                        const f = (x, v) => [v, -w2 * Math.sin(x)];
                        while (cr.length < 3) {
                          const a = f(th, om), b = f(th + a[0] * dt / 2, om + a[1] * dt / 2), c = f(th + b[0] * dt / 2, om + b[1] * dt / 2), d = f(th + c[0] * dt, om + c[1] * dt);
                          const n = th + dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]), nv = om + dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
                          if (th > 0 && n <= 0) cr.push(t + dt * th / (th - n));
                          th = n; om = nv; t += dt; }
                        return Math.round((cr[2] - cr[1]) * 10) / 10; })() }],

  "phys100.0.14": [{ i: 0, v: (function () {   // Simpson on the work against GM/r^2 from R outward, r = R e^s, s to 40
                        const G = 6.67e-11, M = 5.97e24, R = 6.37e6, N = 4000, S = 40, h = S / N;
                        const f = s => G * M / (R * Math.exp(s));   // (GM/r^2) dr/ds
                        let sum = 0;
                        for (let i = 0; i <= N; i++) sum += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * f(i * h);
                        return Math.round(Math.sqrt(2 * sum * h / 3) / 100) / 10; })() },
                   { i: 1, v: (function () {   // step the orbit in two dimensions and time one revolution
                        const GM = 6.67e-11 * 5.97e24, r0 = 6.8e6, dt = 0.5; let s = [r0, 0, 0, Math.sqrt(GM / r0)], t = 0;
                        const f = s => { const r3 = Math.pow(s[0] * s[0] + s[1] * s[1], 1.5); return [s[2], s[3], -GM * s[0] / r3, -GM * s[1] / r3]; };
                        for (;;) {
                          const k1 = f(s), k2 = f(s.map((x, i) => x + k1[i] * dt / 2)), k3 = f(s.map((x, i) => x + k2[i] * dt / 2)), k4 = f(s.map((x, i) => x + k3[i] * dt));
                          const n = s.map((x, i) => x + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
                          if (t > 100 && s[1] < 0 && n[1] >= 0) return Math.round((t + dt * -s[1] / (n[1] - s[1])) / 60);
                          s = n; t += dt; } })() }],

  // Collisions recompute in the other frame (CM-frame internal energy against the
  // lab-frame difference, and back), elastic outcomes by stepping a stiff spring
  // between the carts, the centre of mass by bisecting on the mass moment, the
  // ballistic pendulum with the exact geometry instead of x^2/2L, the rocket by
  // stepping the ejection, and moments of inertia by quadrature over the disk.
  "phys100.0.15": [{ i: 0, v: (function () {   // K after = K before minus the CM-frame (internal) energy
                        const m1 = 1, v1 = 5, m2 = 2, v2 = -3, mu = m1 * m2 / (m1 + m2);
                        return Math.round((0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2 - 0.5 * mu * (v1 - v2) * (v1 - v2)) * 100) / 100; })() },
                   { i: 1, v: (function () {   // bisect for the x where the mass moments balance
                        const P = [[0, 1], [1, 2], [0.5, 1]]; let lo = 0, hi = 1;
                        for (let i = 0; i < 200; i++) { const x = (lo + hi) / 2; if (P.reduce((a, p) => a + p[1] * (p[0] - x), 0) > 0) lo = x; else hi = x; }
                        return Math.round(lo * 1000) / 1000; })() }],

  "phys100.0.16": [{ i: 0, v: (function () {   // a stiff spring between the carts, stepped through the whole contact
                        const m1 = 1, m2 = 2, k = 1e5, L = 0.1, dt = 1e-6; let x1 = -1, x2 = 0, v1 = 6, v2 = 0;
                        for (let i = 0; i < 2e6; i++) { const c = L - (x2 - x1), F = c > 0 ? k * c : 0;
                          v1 -= F / m1 * dt; v2 += F / m2 * dt; x1 += v1 * dt; x2 += v2 * dt; }
                        return Math.round(v2 * 10) / 10; })() },
                   { i: 1, v: (function () {   // lab frame: kinetic energy before minus after the sticking
                        const m1 = 1, m2 = 2, v = 6, vp = m1 * v / (m1 + m2);
                        return Math.round((0.5 * m1 * v * v - 0.5 * (m1 + m2) * vp * vp) * 100) / 100; })() }],

  "phys100.0.17": [{ i: 0, v: (function () {   // exact geometry: sin(theta) = x/L, h = L(1 - cos theta)
                        const m = 0.002, M = 3.2, L = 1.13, x = 0.052, g = 9.8, th = Math.asin(x / L);
                        return Math.round((m + M) / m * Math.sqrt(2 * g * L * (1 - Math.cos(th)))); })() },
                   { i: 1, v: (function () {   // step the burn: a = u (dm/dt) / m - g, mass falling linearly
                        const u = 1000, g = 10, T = 100, mdot = 0.9 / T, dt = 1e-3; let m = 1, v = 0;
                        for (let i = 0; i < T / dt; i++) { v += (u * mdot / (m - mdot * dt / 2) - g) * dt; m -= mdot * dt; }
                        return Math.round(v / 100) / 10; })() }],

  "phys100.0.18": [{ i: 0, v: (function () {   // step the slide at constant acceleration, finish the last step exactly
                        const g = 9.8, th = Math.PI / 6, mu = 0.2, l = 2, a = g * (Math.sin(th) - mu * Math.cos(th)), dt = 1e-4;
                        let s = 0, v = 0;
                        for (;;) { if (s + v * dt + 0.5 * a * dt * dt >= l) { v = Math.sqrt(v * v + 2 * a * (l - s)); break; }
                          s += v * dt + 0.5 * a * dt * dt; v += a * dt; }
                        return Math.round(v * 100) / 100; })() },
                   { i: 1, v: (function () {   // step the full pendulum until it stops rising
                        const g = 9.8, l = 1, dt = 1e-5, f = (x, w) => [w, -g / l * Math.sin(x)];
                        let th = 5 * Math.PI / 180, om = 0.3 / l;
                        while (om > 0) { const a = f(th, om), b = f(th + a[0] * dt / 2, om + a[1] * dt / 2), c = f(th + b[0] * dt / 2, om + b[1] * dt / 2), d = f(th + c[0] * dt, om + c[1] * dt);
                          th += dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]); om += dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]); }
                        return Math.round(th * 180 / Math.PI * 10) / 10; })() }],

  "phys100.0.19": [{ i: 0, v: (function () {   // I by Simpson over rings, then omega from the energy
                        const M = 200, R = 0.5, sig = M / (Math.PI * R * R), N = 1000, h = R / N; let s = 0;
                        for (let i = 0; i <= N; i++) s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * sig * 2 * Math.PI * Math.pow(i * h, 3);
                        return Math.round(Math.sqrt(2 * 5e6 / (s * h / 3))); })() },
                   { i: 1, v: (function () {   // 2-D Simpson over the disk of the squared distance to a rim point
                        const M = 2, R = 0.5, sig = M / (Math.PI * R * R), N = 200, hr = R / N, hp = 2 * Math.PI / N;
                        const w = (i) => (i === 0 || i === N ? 1 : i % 2 ? 4 : 2); let tot = 0;
                        for (let i = 0; i <= N; i++) { const r = i * hr; let inner = 0;
                          for (let j = 0; j <= N; j++) { const p = j * hp, x = r * Math.cos(p) - R, y = r * Math.sin(p); inner += w(j) * (x * x + y * y); }
                          tot += w(i) * inner * hp / 3 * sig * r; }
                        return Math.round(tot * hr / 3 * 100) / 100; })() }],

  // Angular momentum, torque and orbits: moments of inertia by quadrature, periods
  // by stepping the full nonlinear equation about the pivot, orbits by stepping in
  // two dimensions from the initial conditions (the sandwich throw by bisecting on
  // the stepped return time), escape and infall by Simpson on the work, the horizon
  // by bisection, precession by stepping the L vector under its torque, the ladder
  // by bisection on the friction needed, and the capstan by stepping dT/dtheta.
  "phys100.0.20": [{ i: 0, v: (function () {   // body I by Simpson over rings, then the ratio of the two moments
                        const M = 75, R = 0.2, N = 1000, h = R / N, sig = M / (Math.PI * R * R); let s = 0;
                        for (let i = 0; i <= N; i++) s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * sig * 2 * Math.PI * Math.pow(i * h, 3);
                        const Ib = s * h / 3; return Math.round((Ib + 2 * 1.8 * 0.81) / Ib * 100) / 100; })() }],

  "phys100.0.21": (function () {
    const rk = (f, s, dt) => { const k1 = f(s), k2 = f(s.map((x, i) => x + k1[i] * dt / 2)), k3 = f(s.map((x, i) => x + k2[i] * dt / 2)), k4 = f(s.map((x, i) => x + k3[i] * dt));
      return s.map((x, i) => x + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); };
    const per = (Ip, Mgb) => { const dt = 1e-4, f = s => [s[1], -Mgb / Ip * Math.sin(s[0])]; let s = [0.05, 0], t = 0; const cr = [];
      while (cr.length < 3) { const n = rk(f, s, dt); if (s[0] > 0 && n[0] <= 0) cr.push(t + dt * s[0] / (s[0] - n[0])); s = n; t += dt; }
      return cr[2] - cr[1]; };
    let s = 0; const N = 1000, h = 1 / N;   // unit-mass metre stick from -0.1 to 0.9 m about the pin
    for (let i = 0; i <= N; i++) { const x = -0.1 + i * h; s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * x * x; }
    let hoop = 0; const R = 0.4, K = 2000;   // unit-mass hoop, squared distances to a rim point
    for (let j = 0; j < K; j++) { const p = 2 * Math.PI * j / K, x = R * Math.cos(p), y = R * Math.sin(p) - R; hoop += (x * x + y * y) / K; }
    return [{ i: 0, v: Math.round(per(s * h / 3, 9.8 * 0.4) * 100) / 100 }, { i: 1, v: Math.round(per(hoop, 9.8 * R) * 100) / 100 }];
  })(),

  "phys100.0.22": (function () {
    const GM = 6.67e-11 * 6e24;
    const f = s => { const r3 = Math.pow(s[0] * s[0] + s[1] * s[1], 1.5); return [s[2], s[3], -GM * s[0] / r3, -GM * s[1] / r3]; };
    const rk = (s, dt) => { const k1 = f(s), k2 = f(s.map((x, i) => x + k1[i] * dt / 2)), k3 = f(s.map((x, i) => x + k2[i] * dt / 2)), k4 = f(s.map((x, i) => x + k3[i] * dt));
      return s.map((x, i) => x + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); };
    const round = (s, dt) => { let t = 0, ang = 0, pa = Math.atan2(s[1], s[0]);   // time to sweep one full turn
      for (;;) { const n = rk(s, dt), a = Math.atan2(n[1], n[0]); let d = a - pa; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
        if (ang + d >= 2 * Math.PI) return t + dt * (2 * Math.PI - ang) / d; ang += d; pa = a; s = n; t += dt; } };
    const ph = 120 * Math.PI / 180, T = round([9e6, 0, 9000 * Math.cos(ph), 9000 * Math.sin(ph)], 0.5);
    const R = 7e6, va = Math.sqrt(GM / R), target = 0.95 * 2 * Math.PI * R / va;
    let lo = 0.9 * va, hi = va;   // bisect on the throw until the stepped orbit returns in 95% of the circular period
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (round([R, 0, 0, m], 1) > target) hi = m; else lo = m; }
    return [{ i: 0, v: Math.round(T / 3600) }, { i: 1, v: Math.round(lo - va) }];
  })(),

  "phys100.0.23": [{ i: 0, v: (function () {   // Simpson on the work done falling in from far away, r = R e^s
                        const G = 6.67e-11, M = 3e30, R = 1e4, N = 4000, S = 40, h = S / N; let s = 0;
                        for (let i = 0; i <= N; i++) s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * G * M / (R * Math.exp(i * h));
                        return Math.round(Math.sqrt(2 * s * h / 3) / 3e8 * 100) / 100; })() },
                   { i: 1, v: (function () {   // bisect on the radius where the escape speed reaches c
                        const G = 6.67e-11, M = 2e30, c = 3e8; let lo = 1, hi = 1e5;
                        for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (Math.sqrt(2 * G * M / m) > c) lo = m; else hi = m; }
                        return Math.round(lo / 10) / 100; })() }],

  "phys100.0.24": [{ i: 0, v: (function () {   // I/MR^2 of a disk by Simpson, then step the roll down 1 m
                        const N = 1000, h = 1 / N; let s = 0;
                        for (let i = 0; i <= N; i++) s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * 2 * Math.pow(i * h, 3);
                        const a = 9.8 * Math.sin(10 * Math.PI / 180) / (1 + s * h / 3), dt = 1e-4; let x = 0, v = 0, t = 0;
                        for (;;) { if (x + v * dt + 0.5 * a * dt * dt >= 1) { t += (-v + Math.sqrt(v * v + 2 * a * (1 - x))) / a; break; }
                          x += v * dt + 0.5 * a * dt * dt; v += a * dt; t += dt; }
                        return Math.round(t * 100) / 100; })() },
                   { i: 1, v: (function () {   // step the horizontal L vector under a torque always perpendicular to it
                        const r = 0.17, Rw = 0.29, g = 9.8, ws = 2 * Math.PI * 5, L = Rw * Rw * ws, tq = r * g, dt = 1e-4;
                        let Lx = L, Ly = 0, ang = 0, t = 0, pa = 0;
                        for (;;) { const n = Math.hypot(Lx, Ly); Lx += -Ly / n * tq * dt; Ly += Lx / n * tq * dt;
                          const k = L / Math.hypot(Lx, Ly); Lx *= k; Ly *= k; t += dt;
                          const a = Math.atan2(Ly, Lx); let d = a - pa; if (d < -Math.PI) d += 2 * Math.PI; ang += d; pa = a; if (ang >= 2 * Math.PI) break; }
                        return Math.round(t * 10) / 10; })() }],

  "phys100.0.25": [{ i: 0, v: (function () {   // bisect on the angle until the wall's push equals the floor's maximum friction
                        const mu = 0.25; let lo = 1e-3, hi = Math.PI / 2 - 1e-3;
                        for (let i = 0; i < 200; i++) { const al = (lo + hi) / 2; if (0.5 * Math.cos(al) / Math.sin(al) > mu) lo = al; else hi = al; }
                        return Math.round(hi * 180 / Math.PI * 10) / 10; })() },
                   { i: 1, v: (function () {   // step dT/dtheta = mu T around three turns
                        const mu = 0.2, dt = 1e-4; let T = 1;
                        for (let i = 0; i < Math.round(6 * Math.PI / dt); i++) { const a = mu * T, b = mu * (T + a * dt / 2), c = mu * (T + b * dt / 2), d = mu * (T + c * dt); T += dt / 6 * (a + 2 * b + 2 * c + d); }
                        return Math.round(T); })() }],

  // Elasticity, fluids and oscillators: stretches and column heights by bisection on
  // the balance, frequencies and periods by stepping the equation of motion and
  // timing zero crossings (the rod with I by quadrature), the siphon as a stepped
  // free fall, the crown by bisection on density, the Atwood machine by energy with
  // the pulley's spin, the rolling limit with the sphere's I built from disk slices,
  // and the driven amplitude by stepping a lightly damped oscillator to steady state.
  "phys100.0.26": (function () {
    const per = (w2, dt) => { let x = 1e-4, v = 0, t = 0; const cr = [], f = (x, v) => [v, -w2 * x];
      while (cr.length < 3) { const a = f(x, v), b = f(x + a[0] * dt / 2, v + a[1] * dt / 2), c = f(x + b[0] * dt / 2, v + b[1] * dt / 2), d = f(x + c[0] * dt, v + c[1] * dt);
        const nx = x + dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]), nv = v + dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
        if (x > 0 && nx <= 0) cr.push(t + dt * x / (x - nx)); x = nx; v = nv; t += dt; }
      return cr[2] - cr[1]; };
    const Y = 20e10, A = Math.PI * 0.005 * 0.005; let lo = 0, hi = 0.01;   // bisect until the rod's spring force carries 5000 N
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (Y * A * m / 1 < 5000) lo = m; else hi = m; }
    return [{ i: 0, v: Math.round(lo * 1e5) / 100 }, { i: 1, v: Math.round(1 / per(11e10 * 2e-7 / 0.36, 1e-5)) }];
  })(),

  "phys100.0.27": (function () {
    const P = 13.6e3 * 9.8 * 0.76; let lo = 0, hi = 20;   // bisect for the water column that matches the mercury's pressure
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (1000 * 9.8 * m < P) lo = m; else hi = m; }
    return [{ i: 0, v: Math.round(P / 1e3) / 100 }, { i: 1, v: Math.round(lo * 10) / 10 }];
  })(),

  "phys100.0.28": [{ i: 0, v: (function () {   // bisect on density until the submerged weight comes out at 9.48 N
                        let lo = 1, hi = 50;
                        for (let i = 0; i < 200; i++) { const r = (lo + hi) / 2, V = 10 / (r * 1000 * 9.8); if (10 - V * 1000 * 9.8 < 9.48) lo = r; else hi = r; }
                        return Math.round(lo * 10) / 10; })() },
                   { i: 1, v: (function () {   // a pebble stepped through a 0.8 m free fall
                        const g = 9.8, dt = 1e-5; let y = 0.8, v = 0;
                        for (;;) { if (y - v * dt - 0.5 * g * dt * dt <= 0) { v = Math.sqrt(v * v + 2 * g * y); break; } y -= v * dt + 0.5 * g * dt * dt; v += g * dt; }
                        return Math.round(v * 100) / 100; })() }],

  "phys100.0.29": (function () {
    const rk = (f, s, dt) => { const k1 = f(s), k2 = f(s.map((x, i) => x + k1[i] * dt / 2)), k3 = f(s.map((x, i) => x + k2[i] * dt / 2)), k4 = f(s.map((x, i) => x + k3[i] * dt));
      return s.map((x, i) => x + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); };
    // Atwood by energy: drop 1 m, share (m2 - m1) g h among both masses and the disk's spin, then a = v^2 / 2h
    const m1 = 1, m2 = 2, M = 2, g = 9.8, v2 = 2 * (m2 - m1) * g * 1 / (m1 + m2 + M / 2);
    // rod: I about the end by Simpson, then step the full pendulum
    const L = 0.372, N = 1000, h = L / N; let s = 0;
    for (let i = 0; i <= N; i++) s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * Math.pow(i * h, 2) / L;
    const Ip = s * h / 3, f = st => [st[1], -g * L / 2 / Ip * Math.sin(st[0])]; let st = [0.05, 0], t = 0; const cr = [];
    while (cr.length < 3) { const n = rk(f, st, 1e-4); if (st[0] > 0 && n[0] <= 0) cr.push(t + 1e-4 * st[0] / (st[0] - n[0])); st = n; t += 1e-4; }
    // sphere: I/MR^2 from disk slices, then bisect on mu until friction needed equals mu N
    let S = 0; for (let i = 0; i <= N; i++) { const z = -1 + 2 * i / N; S += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * 0.5 * (1 - z * z) * 0.75 * (1 - z * z); }
    const k = S * (2 / N) / 3, b = 20 * Math.PI / 180, a = g * Math.sin(b) / (1 + k); let lo = 0, hi = 1;
    for (let i = 0; i < 200; i++) { const mu = (lo + hi) / 2; if (k * a > mu * g * Math.cos(b)) lo = mu; else hi = mu; }
    return [{ i: 0, v: Math.round(v2 / 2 * 100) / 100 }, { i: 1, v: Math.round((cr[2] - cr[1]) * 100) / 100 }, { i: 2, v: Math.round(hi * 1000) / 1000 }];
  })(),

  "phys100.0.30": (function () {
    const per = (w2, x0, dt) => { let x = x0, v = 0, t = 0; const cr = [], f = (x, v) => [v, -w2 * x];
      while (cr.length < 3) { const a = f(x, v), b = f(x + a[0] * dt / 2, v + a[1] * dt / 2), c = f(x + b[0] * dt / 2, v + b[1] * dt / 2), d = f(x + c[0] * dt, v + c[1] * dt);
        const nx = x + dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]), nv = v + dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
        if (x > 0 && nx <= 0) cr.push(t + dt * x / (x - nx)); x = nx; v = nv; t += dt; }
      return cr[2] - cr[1]; };
    return [{ i: 0, v: Math.round(per(2 * 9.8 / 0.72, 0.05, 1e-4) * 100) / 100 }, { i: 1, v: Math.round(per(4e-4 / 0.036, 1, 1e-3)) }];
  })(),

  "phys100.0.31": [{ i: 0, v: (function () {   // step a lightly damped driven oscillator 700 s and read the late amplitude
                        const k = 10, m = 0.1, F0 = 0.5, w = 5, gm = 0.05, dt = 1e-3;
                        const f = (x, v, t) => [v, -k / m * x - gm * v + F0 / m * Math.cos(w * t)];
                        let x = 0, v = 0, t = 0, mx = 0;
                        for (let i = 0; i < 700000; i++) {
                          const a = f(x, v, t), b = f(x + a[0] * dt / 2, v + a[1] * dt / 2, t + dt / 2), c = f(x + b[0] * dt / 2, v + b[1] * dt / 2, t + dt / 2), d = f(x + c[0] * dt, v + c[1] * dt, t + dt);
                          x += dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]); v += dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]); t += dt;
                          if (t > 680) mx = Math.max(mx, Math.abs(x)); }
                        return Math.round(mx * 1e4) / 100; })() }],

  // Thermal expansion, gases and quanta: the rail by stepping dL/dT = alpha L, the
  // thermometer, molar volume, gauge pressure, wavelength and Gamow's ball by
  // bisection on the defining relation, the atmosphere by stepping dP/dy with RK4,
  // and the last lecture's pendulum by stepping the full equation from 5 degrees.
  "phys100.0.32": (function () {
    let L = 1000; for (let i = 0; i < 50000; i++) L += 12e-6 * L * 1e-3;   // step dL/dT = alpha L over 50 degrees
    const dV = 18e-5 * 1 * 10; let lo = 0, hi = 100;   // bisect for the column holding the extra volume
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (Math.PI * 0.01 * 0.01 * m < dV) lo = m; else hi = m; }
    return [{ i: 0, v: Math.round((L - 1000) * 100) }, { i: 1, v: Math.round(lo * 10) / 10 }];
  })(),

  "phys100.0.33": (function () {
    const bis = (ok, lo, hi) => { for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } return lo; };
    const V = bis(m => 1.03e5 * m < 8.3 * 293, 0, 1), P2 = bis(m => m / 373 < 1 / 273, 0, 5);
    const k = 1.38e-23, T = 273, m = 29 * 1.66e-27, g = 9.8, f = P => -P * m * g / (k * T); let P = 1;
    for (let i = 0; i < 8900; i++) { const a = f(P), b = f(P + a / 2), c = f(P + b / 2), d = f(P + c); P += (a + 2 * b + 2 * c + d) / 6; }   // RK4 in 1 m steps
    return [{ i: 0, v: Math.round(V * 1e4) / 10 }, { i: 1, v: Math.round((P2 - 1) * 15 * 10) / 10 }, { i: 2, v: Math.round(P * 100) / 100 }];
  })(),

  "phys100.0.34": (function () {
    let lo = 1e-9, hi = 1e-5;   // bisect for the wavelength whose momentum h / lambda equals m v
    for (let i = 0; i < 300; i++) { const l = (lo + hi) / 2; if (6.6e-34 / l > 9.11e-31 * 1000) lo = l; else hi = l; }
    let a = 0, b = 100;   // bisect for the smallest dv with m dv dx = hbar, hbar = 1
    for (let i = 0; i < 200; i++) { const v = (a + b) / 2; if (1 * v * 0.3 < 1) a = v; else b = v; }
    return [{ i: 0, v: Math.round(lo * 1e9) }, { i: 1, v: Math.round(b * 100) / 100 }];
  })(),

  "phys100.0.36": [{ i: 0, v: (function () {   // step the full pendulum from 5 degrees and time a swing
                        const w2 = 9.8 / 5.21, dt = 1e-4; let th = 5 * Math.PI / 180, om = 0, t = 0; const cr = [];
                        const f = (x, v) => [v, -w2 * Math.sin(x)];
                        while (cr.length < 3) {
                          const a = f(th, om), b = f(th + a[0] * dt / 2, om + a[1] * dt / 2), c = f(th + b[0] * dt / 2, om + b[1] * dt / 2), d = f(th + c[0] * dt, om + c[1] * dt);
                          const n = th + dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]), nv = om + dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
                          if (th > 0 && n <= 0) cr.push(t + dt * th / (th - n)); th = n; om = nv; t += dt; }
                        return Math.round((cr[2] - cr[1]) * 100) / 100; })() }],

  // MATH 210. Matrix calculus recomputes by central (or forward) finite differences
  // at a concrete point — the method lecture 0.5 teaches — never by the closed form
  // the summary derives. Kronecker determinants by building the Kronecker product
  // explicitly and eliminating; machine epsilon by halving until 1 + e == 1.
  "math210.0.0": [{ i: 0, v: (function () {   // the true change f(x + dx) - f(x), rounded
                        const f = x => x[0] * x[0] + x[1] * x[1];
                        return Math.round((f([3.001, 4.002]) - f([3, 4])) * 1000) / 1000; })() }],

  "math210.0.1": [{ i: 0, v: (function () {   // central difference in x2 of x^T A x at (1, 1)
                        const A = [[1, 2], [0, 3]], h = 1e-5;
                        const f = x => { let s = 0; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) s += x[i] * A[i][j] * x[j]; return s; };
                        return Math.round((f([1, 1 + h]) - f([1, 1 - h])) / (2 * h) * 1000) / 1000; })() }],

  "math210.0.2": [{ i: 0, v: (function () {   // finite-difference Jacobian columns, then the 2x2 determinant
                        const F = x => [x[0] * x[0] * x[1], x[0] + Math.pow(x[1], 3)], h = 1e-6, x = [1, 2];
                        const col = j => { const p = x.slice(), m = x.slice(); p[j] += h; m[j] -= h; const a = F(p), b = F(m); return [(a[0] - b[0]) / (2 * h), (a[1] - b[1]) / (2 * h)]; };
                        const c0 = col(0), c1 = col(1);
                        return Math.round((c0[0] * c1[1] - c1[0] * c0[1]) * 1000) / 1000; })() }],

  "math210.0.3": [{ i: 0, v: (function () {   // central difference of the explicit 2x2 inverse along dA
                        const inv = M => { const d = M[0][0] * M[1][1] - M[0][1] * M[1][0]; return [[M[1][1] / d, -M[0][1] / d], [-M[1][0] / d, M[0][0] / d]]; };
                        const h = 1e-6, P = inv([[2, 1], [h, 1]]), Q = inv([[2, 1], [-h, 1]]);
                        return Math.round((P[0][0] - Q[0][0]) / (2 * h) * 1000) / 1000; })() }],

  "math210.0.4": [{ i: 0, v: (function () {   // build the 6x6 Kronecker product and eliminate
                        const A = [[2, 1], [1, 2]], B = [[1, 1, 0], [0, 2, 1], [1, 0, 1]], K = [];
                        for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) { const row = []; for (let j = 0; j < 2; j++) for (let l = 0; l < 3; l++) row.push(A[i][j] * B[k][l]); K.push(row); }
                        let d = 1; const n = 6;
                        for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(K[r][c]) > Math.abs(K[p][c])) p = r;
                          if (p !== c) { const t = K[p]; K[p] = K[c]; K[c] = t; d = -d; } d *= K[c][c];
                          for (let r = c + 1; r < n; r++) { const f = K[r][c] / K[c][c]; for (let k = c; k < n; k++) K[r][k] -= f * K[c][k]; } }
                        return Math.round(d); })() },
                   { i: 1, v: (function () {   // central difference of the norm in x1 at (3, 4)
                        const f = x => Math.hypot(x[0], x[1]), h = 1e-6;
                        return Math.round((f([3 + h, 4]) - f([3 - h, 4])) / (2 * h) * 1000) / 1000; })() }],

  "math210.0.5": [{ i: 0, v: (function () {   // halve until 1 + e/2 rounds to 1, then take the square root
                        let e = 1; while (1 + e / 2 > 1) e /= 2;
                        return Math.round(Math.sqrt(e) * 1e8 * 100) / 100; })() },
                   { i: 1, v: (function () {   // measure the forward-difference error for sin at 1 with h = 1e-5
                        const h = 1e-5, fd = (Math.sin(1 + h) - Math.sin(1)) / h;
                        return Math.round(Math.abs(fd - Math.cos(1)) / Math.cos(1) / h * 100) / 100; })() }],

  "math210.0.6": [{ i: 0, v: (function () {   // central difference of x^T A y in the entry a21
                        const x = [1, 2], y = [3, 1, 2], h = 1e-6;
                        const f = A => { let s = 0; for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) s += x[i] * A[i][j] * y[j]; return s; };
                        const P = [[1, 0, 2], [h, 1, 1]], M = [[1, 0, 2], [-h, 1, 1]];
                        return Math.round((f(P) - f(M)) / (2 * h) * 1000) / 1000; })() },
                   { i: 1, v: (function () {   // entrywise products summed, not the trace
                        const A = [[1, 2], [3, 4]], B = [[0, 1], [1, 0]]; let s = 0;
                        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) s += A[i][j] * B[i][j];
                        return s; })() }],

  "math210.0.7": [{ i: 0, v: (function () {   // two Newton steps with a finite-difference slope
                        const f = x => x * x - 2, h = 1e-6; let x = 1;
                        for (let k = 0; k < 2; k++) x -= f(x) / ((f(x + h) - f(x - h)) / (2 * h));
                        return Math.round(x * 1e4) / 1e4; })() },
                   { i: 1, v: (function () {   // solve A(p) x = b by Cramer at p = +-h and difference x1
                        const h = 1e-6, x1 = p => { const a = 2 + p, d = a * 3 - 1; return (1 * 3 - 1 * 0) / d; };
                        return Math.round((x1(h) - x1(-h)) / (2 * h) * 100) / 100; })() }],

  "math210.0.8": [{ i: 0, v: (function () {   // central difference of log det in a11
                        const h = 1e-6, ld = a => Math.log(a * 3 - 1);
                        return Math.round((ld(2 + h) - ld(2 - h)) / (2 * h) * 1000) / 1000; })() }],

  "math210.0.9": [{ i: 0, v: (function () {   // central difference of the Babylonian iteration itself
                        const bab = x => { let t = (1 + x) / 2; for (let i = 1; i < 10; i++) t = (t + x / t) / 2; return t; }, h = 1e-6;
                        return Math.round((bab(49 + h) - bab(49 - h)) / (2 * h) * 1e4) / 1e4; })() },
                   { i: 1, v: (function () {   // central difference of x^5 at 1
                        const h = 1e-6; return Math.round((Math.pow(1 + h, 5) - Math.pow(1 - h, 5)) / (2 * h) * 1000) / 1000; })() }],

  "math210.0.10": (function () {
    const z = (x, y) => Math.sin(x) / y + x, h = 1e-6;   // difference the whole program, not the graph
    return [{ i: 0, v: Math.round((z(h, 2) - z(-h, 2)) / (2 * h) * 1000) / 1000 },
            { i: 1, v: Math.round((z(Math.PI / 2, 2 + h) - z(Math.PI / 2, 2 - h)) / (2 * h) * 1000) / 1000 }];
  })(),

  "math210.0.11": [{ i: 0, v: (function () {   // RK4-solve the falling ball at g +- h and difference the final height
                        const sol = g => { let z = 10, v = 0; const dt = 1e-3, f = (z, v) => [v, -g];
                          for (let i = 0; i < 2000; i++) { const a = f(z, v), b = f(z + a[0] * dt / 2, v + a[1] * dt / 2), c = f(z + b[0] * dt / 2, v + b[1] * dt / 2), d = f(z + c[0] * dt, v + c[1] * dt);
                            z += dt / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]); v += dt / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]); }
                          return z; };
                        return Math.round((sol(9.8 + 1e-4) - sol(9.8 - 1e-4)) / 2e-4 * 100) / 100; })() }],

  "math210.0.12": (function () {
    const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                                   for (let k = 1; k < n; k++) s += (k % 2 ? 4 : 2) * f(a + k * h); return s * h / 3; };
    const F = e => simp(x => Math.sin(x + e), 0, 1, 2000), h = 1e-5;   // the functional itself, differenced along du = 1
    return [{ i: 0, v: Math.round((F(h) - F(-h)) / (2 * h) * 100) / 100 },
            { i: 1, v: Math.round(simp(x => Math.sqrt(1 + 4 * x * x), 0, 1, 2000) * 100) / 100 }];   // length by quadrature, not by asinh
  })(),

  "math210.0.13": [{ i: 0, v: (function () {   // E[X^2] by Simpson over t = -log(1 - w), then a central difference in p
                        const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b);
                                                       for (let k = 1; k < n; k++) s += (k % 2 ? 4 : 2) * f(a + k * h); return s * h / 3; };
                        const E = p => simp(t => p * p * t * t * Math.exp(-t), 0, 80, 40000), h = 1e-4;
                        return Math.round((E(3 + h) - E(3 - h)) / (2 * h) * 100) / 100; })() }],

  "math210.0.14": [{ i: 0, v: (function () {   // second central difference of det(I + tE), det by the 2x2 formula
                        const f = t => (1 + t) * (1 + 4 * t) - (2 * t) * (3 * t), h = 1e-3;
                        return Math.round((f(h) - 2 * f(0) + f(-h)) / (h * h) * 100) / 100; })() },
                   { i: 1, v: (function () {   // gradient and Hessian of x^2 y by finite differences, then the model
                        const f = (x, y) => x * x * y, h = 1e-4, d = 0.1;
                        const gx = (f(1 + h, 1) - f(1 - h, 1)) / (2 * h), gy = (f(1, 1 + h) - f(1, 1 - h)) / (2 * h);
                        const hxx = (f(1 + h, 1) - 2 * f(1, 1) + f(1 - h, 1)) / (h * h), hyy = (f(1, 1 + h) - 2 * f(1, 1) + f(1, 1 - h)) / (h * h);
                        const hxy = (f(1 + h, 1 + h) - f(1 + h, 1 - h) - f(1 - h, 1 + h) + f(1 - h, 1 - h)) / (4 * h * h);
                        return Math.round((f(1, 1) + (gx + gy) * d + 0.5 * (hxx + 2 * hxy + hyy) * d * d) * 100) / 100; })() }],

  "math210.0.15": [{ i: 0, v: (function () {   // central difference of the closed-form 2x2 eigenvalue in s11
                        const lam = (a, b, c) => (a + c) / 2 + Math.sqrt(((a - c) / 2) * ((a - c) / 2) + b * b), h = 1e-6;
                        return Math.round((lam(3 + h, 1, 1) - lam(3 - h, 1, 1)) / (2 * h) * 100) / 100; })() },
                   { i: 1, v: (function () {   // count the free entries of an antisymmetric 4x4 Q^T dQ
                        let n = 0; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (r < c) n++; return n; })() }],

  "math210.0.16": (function () {
    const z = (x, y) => 2 * x * y + (x - 1) * (x - 1), h = 1e-6;   // difference the program, not the tape
    let m = 1; for (let k = 0; k < 10; k++) m++;                     // cd once, then one multiply per source
    return [{ i: 0, v: Math.round((z(3 + h, 5) - z(3 - h, 5)) / (2 * h) * 100) / 100 },
            { i: 1, v: Math.round((z(3, 5 + h) - z(3, 5 - h)) / (2 * h) * 100) / 100 },
            { i: 2, v: m }];
  })(),

  "math210.1.0": (function () {   // enumerate every hinge term; softmax by the naive exp / sum / log
    const S = [[3.2, 5.1, -1.7], [1.3, 4.9, 2.0], [2.2, 2.5, -3.1]], y = [0, 1, 2];
    let L = 0; for (let r = 0; r < 3; r++) for (let j = 0; j < 3; j++) if (j !== y[r]) L += Math.max(0, S[r][j] - S[r][y[r]] + 1);
    const e = S[0].map(Math.exp), Z = e[0] + e[1] + e[2];
    let Z0 = 0; for (let k = 0; k < 10; k++) Z0 += Math.exp(0);
    return [{ i: 0, v: Math.round(L / 3 * 100) / 100 },
            { i: 1, v: Math.round(-Math.log(e[0] / Z) * 100) / 100 },
            { i: 2, v: Math.round(-Math.log(Math.exp(0) / Z0) * 100) / 100 }];
  })(),

  "math210.1.1": (function () {
    const sg = x => 1 / (1 + Math.exp(-x)), h = 1e-5;   // difference the sigmoid, not sigma(1 - sigma)
    const simp = (f, a, b, n) => { const k = (b - a) / n; let s = f(a) + f(b);
                                   for (let j = 1; j < n; j++) s += (j % 2 ? 4 : 2) * f(a + j * k); return s * k / 3; };
    const er = simp(z => z * z * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), 0, 12, 6000);   // E[relu(z)^2] for unit z
    const b = [1, 2, 3, 6], m = (1 + 2 + 3 + 6) / 4, v = b.reduce((a, c) => a + c * c, 0) / 4 - m * m;   // E[x^2] - E[x]^2
    return [{ i: 0, v: Math.round((sg(h) - sg(-h)) / (2 * h) * 100) / 100 },
            { i: 1, v: Math.round(1 / Math.sqrt(500 * er) * 1000) / 1000 },   // weight std that keeps the variance at 1
            { i: 2, v: Math.round((6 - m) / Math.sqrt(v) * 100) / 100 }];
  })(),

  "math210.1.2": (function () {
    let vel = 0; for (let t = 0; t < 2000; t++) vel = 0.9 * vel + 1;           // iterate momentum under a constant gradient
    const g = 2; let m = 0, s = 0; m = 0.9 * m + 0.1 * g; s = 0.999 * s + 0.001 * g * g;   // one raw Adam step
    let e = 0; for (const [k1, k2] of [[0, 0], [0, 1], [1, 0], [1, 1]]) e += (k1 * 2 * 3 + k2 * 1 * 4) / 4;   // all four masks
    return [{ i: 0, v: Math.round(vel * 100) / 100 },
            { i: 1, v: Math.round(m / Math.sqrt(s) / Math.sign(g) * 100) / 100 },
            { i: 2, v: e }];
  })(),

  "math210.1.3": (function () {
    // gradient descent: golden-section over alpha on the measured worst-case contraction of both eigen-directions
    const rate = a => { let x = 1, y = 1; for (let k = 0; k < 40; k++) { x *= 1 - a; y *= 1 - 100 * a; }
                        return Math.max(Math.pow(Math.abs(x), 1 / 40), Math.pow(Math.abs(y), 1 / 40)); };
    let lo = 0, hi = 0.02; const gr = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 200; k++) { const c = hi - gr * (hi - lo), d = lo + gr * (hi - lo); if (rate(c) < rate(d)) hi = d; else lo = c; }
    // momentum: grid-search (alpha, beta) for the smallest spectral radius of the 2x2 recurrence, both eigenvalues
    const rad = (a, b, l) => { const T = b + 1 - a * l, disc = T * T - 4 * b;
                               return disc < 0 ? Math.sqrt(b) : Math.max(Math.abs((T + Math.sqrt(disc)) / 2), Math.abs((T - Math.sqrt(disc)) / 2)); };
    let best = Infinity;
    for (let bi = 0; bi < 2000; bi++) for (let ai = 1; ai <= 2000; ai++) {
      const a = ai * 0.00002, b = bi * 0.0005, r = Math.max(rad(a, b, 1), rad(a, b, 100)); if (r < best) best = r; }
    // largest stable step: bisect on whether the steep component grows over 5000 iterations
    let slo = 0, shi = 1;
    for (let k = 0; k < 60; k++) { const a = (slo + shi) / 2; let y = 1; for (let j = 0; j < 5000; j++) y *= 1 - 100 * a;
                                   if (Math.abs(y) < 1) slo = a; else shi = a; }
    return [{ i: 0, v: Math.round(rate((lo + hi) / 2) * 100) / 100 },
            { i: 1, v: Math.round(best * 100) / 100 },
            { i: 2, v: Math.round(slo * 100) / 100 }];
  })(),

  "math210.1.4": (function () {
    let G = 0, first = 0, at100 = 0;                                            // run Adagrad on a constant unit gradient
    for (let t = 1; t <= 100; t++) { G += 1; const step = 1 / Math.sqrt(G); if (t === 1) first = step; if (t === 100) at100 = step; }
    let E = 0; for (let t = 0; t < 10; t++) E = 0.9 * E + 0.1 * 1;               // iterate the decaying average
    return [{ i: 0, v: Math.round(at100 / first * 100) / 100 },
            { i: 1, v: Math.round(E * 100) / 100 }];
  })(),

  "math210.1.5": (function () {
    const jensen = (Math.exp(0) + Math.exp(2)) / 2 - Math.exp((0 + 2) / 2);    // enumerate the two outcomes
    const f = x => -2 * x + Math.log(x);                                       // golden-section the sup, not -1 - log(-y)
    let lo = 1e-6, hi = 10; const gr = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 300; k++) { const c = hi - gr * (hi - lo), d = lo + gr * (hi - lo); if (f(c) > f(d)) hi = d; else lo = c; }
    return [{ i: 0, v: Math.round(jensen * 100) / 100 },
            { i: 1, v: Math.round(f((lo + hi) / 2) * 100) / 100 }];
  })(),

  // Unit III, information theory: entropies and capacities by enumerating joint
  // tables or maximizing over the input distribution; codes by running their
  // decoders over every noise pattern; optimal codes by brute force over lengths.
  "math210.2.0": (function () {
    const f = 0.1; let r3 = 0;                                                // majority vote over all 8 noise patterns
    for (let n = 0; n < 8; n++) { const k = (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1); if (k >= 2) r3 += Math.pow(f, k) * Math.pow(1 - f, 3 - k); }
    const I = q => { const pj = [[(1 - q) * (1 - f), (1 - q) * f], [q * f, q * (1 - f)]], px = [1 - q, q], py = [pj[0][0] + pj[1][0], pj[0][1] + pj[1][1]];
                     let s = 0; for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) if (pj[x][y] > 0) s += pj[x][y] * Math.log2(pj[x][y] / (px[x] * py[y])); return s; };
    let lo = 0, hi = 1; const gr = (Math.sqrt(5) - 1) / 2;                   // capacity: golden-section over P(x = 1)
    for (let k = 0; k < 200; k++) { const c = hi - gr * (hi - lo), d = lo + gr * (hi - lo); if (I(c) > I(d)) hi = d; else lo = c; }
    const enc = s => [s[0], s[1], s[2], s[3], (s[0] + s[1] + s[2]) % 2, (s[1] + s[2] + s[3]) % 2, (s[0] + s[2] + s[3]) % 2];
    const book = []; for (let m = 0; m < 16; m++) { const s = [m & 1, (m >> 1) & 1, (m >> 2) & 1, (m >> 3) & 1]; book.push([s.join(''), enc(s)]); }
    const t0 = enc([1, 0, 0, 0]); let blk = 0;                                  // nearest-codeword decoding of all 128 noise patterns
    for (let n = 0; n < 128; n++) { const r = t0.map((v, i) => v ^ ((n >> i) & 1)); let best = '', bd = 9;
      for (const [s, t] of book) { const d = t.reduce((a, v, i) => a + (v !== r[i] ? 1 : 0), 0); if (d < bd) { bd = d; best = s; } }
      const k = r.reduce((a, v, i) => a + (v !== t0[i] ? 1 : 0), 0); if (best !== '1000') blk += Math.pow(f, k) * Math.pow(1 - f, 7 - k); }
    return [{ i: 0, v: Math.round(r3 * 1000) / 1000 }, { i: 1, v: Math.round(I((lo + hi) / 2) * 100) / 100 }, { i: 2, v: Math.round(blk * 100) / 100 }];
  })(),

  "math210.2.1": (function () {
    let lo = 0, hi = 10; for (let k = 0; k < 100; k++) { const m = (lo + hi) / 2; if (Math.pow(2, m) < 10) lo = m; else hi = m; }   // solve 2^h = 10
    const Hn = ps => ps.reduce((a, p) => a + (p > 0 ? -p * Math.log(p) : 0), 0) / Math.LN2;
    const c = [0, 0, 0];                                                       // 24 hypotheses through a 4 v 4 weighing
    for (let b = 0; b < 12; b++) for (const w of [1, -1]) { const s = (b < 4 ? w : 0) - (b >= 4 && b < 8 ? w : 0); c[s > 0 ? 0 : s < 0 ? 2 : 1]++; }
    return [{ i: 0, v: Math.round(lo * 100) / 100 }, { i: 1, v: Math.round(Hn([0.9, 0.1]) * 100) / 100 },
            { i: 2, v: Math.round(Hn(c.map(v => v / 24)) * 1000) / 1000 }];
  })(),

  "math210.2.2": (function () {
    let s = 0; for (let k = 0; k < 32; k++) s += Math.log2((64 - k) / (63 - k));   // add up the 32 misses one by one
    const N = 1000, f = 0.1; let p = Math.pow(1 - f, N), m = 0, m2 = 0;          // moments summed over the whole binomial pmf
    for (let k = 0; k <= N; k++) { m += k * p; m2 += k * k * p; p = p * (N - k) / (k + 1) * f / (1 - f); }
    let n = 1000, q = 0; while (n > 1) { n = Math.ceil(n / 2); q++; }            // halve the candidates until one is left
    return [{ i: 0, v: Math.round(s) }, { i: 1, v: Math.round(Math.sqrt(m2 - m * m) * 100) / 100 }, { i: 2, v: q }];
  })(),

  "math210.2.3": (function () {
    let hits = 0; for (let s = 0; s < 8; s++) {                                // fraction of 3-bit strings each codeword claims
      const str = s.toString(2).padStart(3, '0'); for (const w of ['0', '10', '110', '11']) if (str.startsWith(w)) hits++; }
    const p = [0.5, 0.25, 0.125, 0.125]; let kl = 0; for (const v of p) kl += v * Math.log2(v / 0.25);
    const q = [0.25, 0.25, 0.2, 0.15, 0.15]; let best = Infinity;              // brute force over every length assignment within Kraft
    const rec = (i, ls) => { if (i === 5) { if (ls.reduce((a, l) => a + Math.pow(2, -l), 0) <= 1) best = Math.min(best, ls.reduce((a, l, j) => a + l * q[j], 0)); return; }
                             for (let l = 1; l <= 6; l++) rec(i + 1, ls.concat(l)); };
    rec(0, []);
    return [{ i: 0, v: hits / 8 }, { i: 1, v: Math.round(kl * 100) / 100 }, { i: 2, v: Math.round(best * 100) / 100 }];
  })(),

  "math210.2.4": (function () {
    const h = -(0.99 * Math.log(0.99) + 0.01 * Math.log(0.01)) / Math.LN2;
    let w = 1; for (let k = 0; k < 10; k++) w *= 0.01; for (let k = 0; k < 990; k++) w *= 0.99;   // subdivide the interval
    const simp = (g, a, b, n) => { const d = (b - a) / n; let t = g(a) + g(b); for (let k = 1; k < n; k++) t += (k % 2 ? 4 : 2) * g(a + k * d); return t * d / 3; };
    return [{ i: 0, v: Math.round(1 / h * 100) / 100 }, { i: 1, v: Math.round(-Math.log2(w) * 100) / 100 },
            { i: 2, v: Math.round(simp(x => Math.pow(x, 5) * (1 - x), 0, 1, 2000) / simp(x => Math.pow(x, 4) * (1 - x), 0, 1, 2000) * 100) / 100 }];
  })(),

  "math210.2.5": (function () {
    const cards = [['w', 'w'], ['b', 'b'], ['w', 'b']]; let seen = 0, both = 0;   // enumerate card and side
    for (const c of cards) for (const s of [0, 1]) if (c[s] === 'w') { seen++; if (c[1 - s] === 'w') both++; }
    const code = { a: '0', b: '10', c: '110', d: '111' }, pr = { a: 0.5, b: 0.25, c: 0.125, d: 0.125 }; let ones = 0, bits = 0;
    const rec = (k, w, s) => { if (k === 0) { ones += w * s.split('1').length - w; bits += w * s.length; return; } for (const x in code) rec(k - 1, w * pr[x], s + code[x]); };
    rec(6, 1, '');                                                             // every 6-symbol source string, weighted
    const P = [[1 / 8, 1 / 16, 1 / 32, 1 / 32], [1 / 16, 1 / 8, 1 / 32, 1 / 32], [1 / 16, 1 / 16, 1 / 16, 1 / 16], [1 / 4, 0, 0, 0]];
    const px = [0, 1, 2, 3].map(x => P.reduce((a, r) => a + r[x], 0)), py = P.map(r => r.reduce((a, b) => a + b, 0));
    let hxy = 0, hy = 0, mi = 0;
    for (let y = 0; y < 4; y++) { hy -= py[y] * Math.log2(py[y]);
      for (let x = 0; x < 4; x++) if (P[y][x] > 0) { hxy -= P[y][x] * Math.log2(P[y][x]); mi += P[y][x] * Math.log2(P[y][x] / (px[x] * py[y])); } }
    return [{ i: 0, v: Math.round(both / seen * 100) / 100 }, { i: 1, v: Math.round(ones / bits * 1000) / 1000 },
            { i: 2, v: Math.round((hxy - hy) * 1000) / 1000 }, { i: 3, v: Math.round(mi * 1000) / 1000 }];
  })(),

  "math210.2.6": (function () {
    const mi = (px, Q) => { const py = Q[0].map((_, y) => px.reduce((a, p, x) => a + p * Q[x][y], 0)); let s = 0;
                            px.forEach((p, x) => Q[x].forEach((q, y) => { if (p * q > 0) s += p * q * Math.log2(p * q / (p * py[y])); })); return s; };
    const joint10 = 0.1 * 0.1, joint00 = 0.9 * 0.9;                          // P(x = 1, y = 0) and P(x = 0, y = 0)
    const T = [[1, 0], [0.5, 0.5], [0, 1]]; let best = 0;                     // grid over the input simplex
    for (let a = 0; a <= 200; a++) for (let b = 0; a + b <= 200; b++) best = Math.max(best, mi([a / 200, b / 200, 1 - (a + b) / 200], T));
    return [{ i: 0, v: Math.round((joint10 + joint00) / joint10) }, { i: 1, v: Math.round(mi([0.9, 0.1], [[0.9, 0.1], [0.1, 0.9]]) * 100) / 100 },
            { i: 2, v: Math.round(best * 100) / 100 }];
  })(),

  "math210.2.7": (function () {
    const Q = [...Array(27)].map((_, i) => [...Array(27)].map((_, j) => ((j - i + 27) % 27 <= 1 || (i - j + 27) % 27 === 1) ? 1 / 3 : 0));
    const px = Array(27).fill(1 / 27), py = Q[0].map((_, y) => px.reduce((a, p, x) => a + p * Q[x][y], 0)); let mi = 0;   // sum the 27 x 27 table
    for (let x = 0; x < 27; x++) for (let y = 0; y < 27; y++) if (Q[x][y] > 0) mi += px[x] * Q[x][y] * Math.log2(Q[x][y] / py[y]);
    let even = 0; for (let h = 0; h < 16; h++) { const d = ((h >> 1) & 1) + ((h >> 2) & 1) + ((h >> 3) & 1); if (d % 2 === 0) even++; }   // every row against x = 0111
    return [{ i: 0, v: Math.round(mi * 100) / 100 }, { i: 1, v: Math.round(1 / Math.pow(even / 16, 10)) }];
  })(),

  "math210.2.8": (function () {
    const f = 0.2, I = p => { const px = [1 - p, p], Q = [[1 - f, f, 0], [0, f, 1 - f]], py = [0, 1, 2].map(y => px[0] * Q[0][y] + px[1] * Q[1][y]); let s = 0;
      for (let x = 0; x < 2; x++) for (let y = 0; y < 3; y++) if (px[x] * Q[x][y] > 0) s += px[x] * Q[x][y] * Math.log2(Q[x][y] / py[y]); return s; };
    let lo = 0, hi = 1; const gr = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 200; k++) { const c = hi - gr * (hi - lo), d = lo + gr * (hi - lo); if (I(c) > I(d)) hi = d; else lo = c; }
    const X = [2, 4, 6, 8], ll = (m, s) => X.reduce((a, x) => a - Math.log(s) - (x - m) * (x - m) / (2 * s * s), 0);
    const gs = (g, a, b) => { for (let k = 0; k < 200; k++) { const c = b - gr * (b - a), d = a + gr * (b - a); if (g(c) > g(d)) b = d; else a = c; } return (a + b) / 2; };
    const sML = gs(s => ll(gs(m => ll(m, s), 0, 10), s), 0.1, 10);          // maximize the joint likelihood numerically
    const simp = (g, a, b, n) => { const d = (b - a) / n; let t = g(a) + g(b); for (let k = 1; k < n; k++) t += (k % 2 ? 4 : 2) * g(a + k * d); return t * d / 3; };
    const sMarg = gs(s => simp(m => Math.exp(ll(m, s)), -40, 50, 4000), 0.5, 10);   // integrate mu out by Simpson, then maximize
    return [{ i: 0, v: Math.round(I((lo + hi) / 2) * 100) / 100 }, { i: 1, v: Math.round(sML * 100) / 100 }, { i: 2, v: Math.round(sMarg * 100) / 100 }];
  })(),

  "math210.2.9": (function () {
    const simp = (g, a, b, n) => { const d = (b - a) / n; let t = g(a) + g(b); for (let k = 1; k < n; k++) t += (k % 2 ? 4 : 2) * g(a + k * d); return t * d / 3; };
    const D = [1.5, 2, 3, 4, 5, 12];                                           // Z(lambda) by quadrature over the window
    const ll = l => { const Z = simp(x => Math.exp(-x / l) / l, 1, 20, 2000); return D.reduce((a, x) => a - x / l - Math.log(l) - Math.log(Z), 0); };
    let lo = 0.5, hi = 50; const gr = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 200; k++) { const c = hi - gr * (hi - lo), d = lo + gr * (hi - lo); if (ll(c) > ll(d)) hi = d; else lo = c; }
    const coin = simp(p => p * Math.pow(1 - p, 5), 0, 1, 2000), die = (1 / 6) * Math.pow(5 / 6, 5);   // coin's evidence by integrating over p_a
    return [{ i: 0, v: Math.round((lo + hi) / 2 * 10) / 10 }, { i: 1, v: Math.round(die / coin * 100) / 100 }];
  })(),

  "math210.2.10": (function () {
    const npdf = (y, m, s) => Math.exp(-(y - m) * (y - m) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));   // Bayes with the densities themselves
    const post = npdf(1.2, 1, 0.5) / (npdf(1.2, 1, 0.5) + npdf(1.2, 2, 0.5));
    let m = [0, 5]; const X = [1, 2, 4, 7, 8];                                 // run k-means to a fixed point
    for (let it = 0; it < 20; it++) { const r = X.map(x => Math.abs(x - m[0]) <= Math.abs(x - m[1]) ? 0 : 1);
      m = [0, 1].map(k => { const s = X.filter((_, i) => r[i] === k); return s.reduce((a, b) => a + b, 0) / s.length; }); }
    const resp = npdf(0, 1, 1) / (npdf(0, 1, 1) + npdf(0, 3, 1));             // beta = 1 is sigma = 1
    return [{ i: 0, v: Math.round(post * 100) / 100 }, { i: 1, v: Math.round(m[1] * 100) / 100 }, { i: 2, v: Math.round(resp * 100) / 100 }];
  })(),

  "math210.2.11": (function () {
    let c = 1; for (let k = 0; k < 1000; k++) c *= 1.01;                     // multiply out the envelope ratio
    const pdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);            // with its normalizer, which must cancel
    let T = 0, v = 0; while (v < 100) { v += 1; T++; }                          // grow the walk's variance (step 1) to L^2 = 100
    return [{ i: 0, v: Math.round(c / 1000) * 1000 }, { i: 1, v: Math.round(Math.min(1, pdf(1) / pdf(0)) * 100) / 100 }, { i: 2, v: T }];
  })(),

  "math210.2.12": (function () {
    const wUp = Math.exp(0.5 * 2), wDown = Math.exp(-0.5 * 2);                 // Boltzmann weights of the two states
    let lo = 0, hi = 5; for (let k = 0; k < 100; k++) { const m = (lo + hi) / 2; if (Math.exp(-m * m / 2) > 0.5) lo = m; else hi = m; }
    let tl = 1, th = 4; for (let k = 0; k < 100; k++) { const t = (tl + th) / 2; if (Math.sinh(2 / t) > 1) tl = t; else th = t; }   // Onsager's condition
    return [{ i: 0, v: Math.round(wUp / (wUp + wDown) * 100) / 100 }, { i: 1, v: Math.round(2 * lo * 100) / 100 }, { i: 2, v: Math.round(tl * 100) / 100 }];
  })(),

  "math210.2.13": (function () {
    let kl = 0; for (const p of [1 / 3, 1 / 3, 1 / 3]) kl += p * Math.log2(p / 0.25);
    let x = 0.5; for (let k = 0; k < 10000; k++) x = Math.tanh(2 * x);           // iterate the mean-field equation
    const He = q => (q <= 0 || q >= 1) ? 0 : -(q * Math.log(q) + (1 - q) * Math.log(1 - q));
    let best = Infinity;                                                        // grid-minimize F over (q1, q2) directly
    for (let i = 1; i < 2000; i++) for (let j = 1; j < 2000; j++) { const q1 = i / 2000, q2 = j / 2000;
      best = Math.min(best, -2 * (2 * q1 - 1) * (2 * q2 - 1) - He(q1) - He(q2)); }
    return [{ i: 0, v: Math.round(kl * 1000) / 1000 }, { i: 1, v: Math.round(x * 100) / 100 }, { i: 2, v: Math.round(best * 100) / 100 }];
  })(),

  "math210.2.14": (function () {
    const out = w => 1 / (1 + Math.exp(-(w[0] + w[1] * 3 + w[2] * 1)));
    const G = w => -Math.log(1 - out(w)), h = 1e-6;                            // difference the objective, not (t - y)x
    let n = 0; for (let u = 0; u < 25; u++) n += 3; n += 1;                    // count weights and biases unit by unit
    return [{ i: 0, v: Math.round(out([-5, 2, 1]) * 100) / 100 }, { i: 1, v: Math.round((G([-5, 2 + h, 1]) - G([-5, 2 - h, 1])) / (2 * h) * 100) / 100 },
            { i: 2, v: n }];
  })(),

  "math210.2.15": (function () {
    const xi = [1, 1, 1, 1, -1], xj = [1, 1, 1, 1, 1]; let w = 0;             // five patterns: four agreements, one disagreement
    for (let n = 0; n < 5; n++) w += xi[n] * xj[n];
    let pairs = 0; for (let i = 0; i < 25; i++) for (let j = i + 1; j < 25; j++) pairs++;
    return [{ i: 0, v: w }, { i: 1, v: pairs }];
  })(),

  // SYS 250. Gradients recompute by central finite differences of the forward
  // function (never the backprop or adjoint formula the summary derives); counts
  // by walking the loops or index space.
  "sys250.0.1": (function () {
    const ce = h => -h[0] + Math.log(h.reduce((a, v) => a + Math.exp(v), 0)), e = 1e-6;
    let n = 0; for (let r = 0; r < 28 * 28; r++) for (let c = 0; c < 10; c++) n++;    // every entry of theta
    return [{ i: 0, v: Math.round(ce([2, 1, 0]) * 100) / 100 }, { i: 1, v: Math.round((ce([2 + e, 1, 0]) - ce([2 - e, 1, 0])) / (2 * e) * 100) / 100 },
            { i: 2, v: n }];
  })(),

  "sys250.0.2": [{ i: 0, v: (function () {   // count W1 then W2 entry by entry
                    let n = 0; for (let a = 0; a < 784; a++) for (let b = 0; b < 100; b++) n++;
                    for (let a = 0; a < 100; a++) for (let b = 0; b < 10; b++) n++; return n; })() }],

  "sys250.0.3": (function () {
    const L = (a, b, p, q, r, s) => { const h = [Math.max(0, a), Math.max(0, b)], z = [h[0] * p + h[1] * r, h[0] * q + h[1] * s];
                                      return -z[1] + Math.log(Math.exp(z[0]) + Math.exp(z[1])); }, e = 1e-6;
    return [{ i: 0, v: Math.round((L(1 + e, -1, 2, 0, 0, 1) - L(1 - e, -1, 2, 0, 0, 1)) / (2 * e) * 100) / 100 },
            { i: 1, v: Math.round((L(1, -1, 2 + e, 0, 0, 1) - L(1, -1, 2 - e, 0, 0, 1)) / (2 * e) * 100) / 100 }];
  })(),

  "sys250.0.4": (function () {
    const f = (a, b) => Math.log(a) + a * b - Math.sin(b), e = 1e-6;
    let m = 0; for (let k = 0; k < 10; k++) for (let j = 0; j < 10; j++) if (j !== k) m++;   // factors in each product...
    m -= 10;                                                                                // ...minus one multiply per product
    return [{ i: 0, v: Math.round((f(2 + e, 5) - f(2 - e, 5)) / (2 * e) * 100) / 100 }, { i: 1, v: Math.round((f(2, 5 + e) - f(2, 5 - e)) / (2 * e) * 100) / 100 },
            { i: 2, v: m }];
  })(),

  "sys250.0.5": (function () {
    const v4 = v1 => { const v2 = Math.exp(v1), v3 = v2 + 1; return v2 * v3; }, e = 1e-6;
    return [{ i: 0, v: v4(0) }, { i: 1, v: Math.round((v4(e) - v4(-e)) / (2 * e) * 100) / 100 }];
  })(),

  // Kaiming by the second-moment integral, not by quoting 2/n: integrate E[relu(z)^2]
  // for z ~ N(0,1) by the trapezoid rule, then solve n * var * E = 1.
  "sys250.0.6": (function () {
    let I = 0; const h = 1e-4, g = a => a * a * Math.exp(-a * a / 2) / Math.sqrt(2 * Math.PI);
    for (let z = 0; z < 12; z += h) I += (g(z) + g(z + h)) / 2 * h;
    const beta = 0.9, f = x => 2 * x * x, e = 1e-6;
    let th = 1; for (let k = 0; k < 2; k++) th -= 0.1 * (f(th + e) - f(th - e)) / (2 * e);   // finite-difference gradient
    return [{ i: 0, v: Math.round(Math.sqrt(1 / (50 * I)) * 100) / 100 },
            { i: 1, v: Math.round((1 - Math.pow(beta, 2)) * 100) / 100 },                   // closed form of the EMA of a constant
            { i: 2, v: Math.round(th * 100) / 100 }];
  })(),

  // Parameter count by looping over every weight tensor's entries.
  "sys250.0.7": (function () {
    const shapes = [];
    for (let b = 0; b < 3; b++) shapes.push([100, 100], [100, 100]);
    shapes.push([100, 10]);
    let n = 0; shapes.forEach(([r, c]) => { for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) n++; });
    return [{ i: 0, v: n }];
  })(),

  // Loss and gradient by central differences of the forward function; softmax via logsumexp.
  "sys250.0.8": (function () {
    const L = (s0, s1) => { const out = 2 * s0 + 0 + 2 * s1 + 0; return (out - 2) * (out - 2); }, e = 1e-6;
    const x = [100, 100, 101], m = Math.max(...x), lse = m + Math.log(x.reduce((a, v) => a + Math.exp(v - m), 0));
    return [{ i: 0, v: L(1, 1) }, { i: 1, v: Math.round((L(1 + e, 1) - L(1 - e, 1)) / (2 * e) * 100) / 100 },
            { i: 2, v: Math.round(Math.exp(101 - lse) * 100) / 100 }];
  })(),

  // Variance as E[x^2] - E[x]^2 (the summary uses squared deviations); weight decay as a
  // finite-difference step on the regularised loss w + (lambda/2) w^2.
  "sys250.0.9": (function () {
    const x = [1, 2, 3, 6], m = x.reduce((a, b) => a + b) / 4, v = x.reduce((a, b) => a + b * b, 0) / 4 - m * m;
    const R = w => 1 * w + 0.25 * w * w, e = 1e-6;
    const p = 0.2; let s = 0; for (const [prob, val] of [[p, 0], [1 - p, 1]]) s += prob * val;   // keep-probability
    return [{ i: 0, v: Math.round((6 - m) / Math.sqrt(v) * 100) / 100 },
            { i: 1, v: Math.round((2 - 0.1 * (R(2 + e) - R(2 - e)) / (2 * e)) * 100) / 100 },
            { i: 2, v: Math.round(3 / s * 100) / 100 }];
  })(),

  // Count weights by nested loops; count output rows by sliding the window.
  "sys250.0.10": (function () {
    let p = 0; for (let o = 0; o < 64; o++) for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) p++;
    let rows = 0; for (let i = 0; i + 3 <= 7; i += 2) rows++;
    return [{ i: 0, v: p }, { i: 1, v: rows }];
  })(),

  // Offset by walking the index tuples in column-major order; loads and registers by
  // simulating the register-tiled loop nest.
  "sys250.0.11": (function () {
    let off = -1, k = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { if (i === 2 && j === 1) off = k; k++; }
    const n = 64, v1 = 4, v2 = 4, v3 = 1; let loads = 0;
    for (let i = 0; i < n / v1; i++) for (let j = 0; j < n / v2; j++) for (let kk = 0; kk < n / v3; kk++) loads += v1 * v3 + v2 * v3;
    const regs = new Set(); for (let a = 0; a < v1 * v3; a++) regs.add("a" + a); for (let b = 0; b < v2 * v3; b++) regs.add("b" + b); for (let c = 0; c < v1 * v2; c++) regs.add("c" + c);
    return [{ i: 0, v: off }, { i: 1, v: loads }, { i: 2, v: regs.size }];
  })(),

  // Blocks by stepping block starts across n; shared loads as the union of every
  // thread's window; threads by stepping register tiles across the block tile.
  "sys250.0.12": (function () {
    let blocks = 0; for (let s = 0; s < 1000; s += 256) blocks++;
    const need = new Set(); for (let t = 0; t < 256; t++) for (let k = 0; k < 5; k++) need.add(t + k);
    let th = 0; for (let a = 0; a < 64; a += 8) for (let c = 0; c < 64; c += 8) th++;
    return [{ i: 0, v: blocks }, { i: 1, v: need.size }, { i: 2, v: th }];
  })(),

  // Build the matrices and read the element, instead of using stride arithmetic.
  "sys250.0.13": (function () {
    const M = [[0, 1, 2], [3, 4, 5]], T = [0, 1, 2].map(i => [0, 1].map(j => M[j][i]));
    const flat = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) flat.push([i, j]);
    return [{ i: 0, v: T[2][1] }, { i: 1, v: flat.findIndex(([i, j]) => i === 1 && j === 1) }];
  })(),

  // Direct 2-D correlation (not im2col) for the output; rows by sliding every window.
  "sys250.0.14": (function () {
    let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += (6 * i + j) * (3 * i + j);
    let rows = 0; for (let n = 0; n < 10; n++) for (let y = 0; y + 3 <= 32; y++) for (let x = 0; x + 3 <= 32; x++) rows++;
    let cols = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 8; c++) cols++;
    return [{ i: 0, v: s }, { i: 1, v: rows }, { i: 2, v: cols }];
  })(),

  // Search every divisor k rather than quoting sqrt(n).
  "sys250.0.15": (function () {
    let best = Infinity; for (let k = 1; k <= 100; k++) if (100 % k === 0) best = Math.min(best, 100 / k + k);
    return [{ i: 0, v: best }];
  })(),

  // Logarithms by integrating 1/x with the trapezoid rule, not Math.log.
  "sys250.0.16": (function () {
    const ln = x => { let I = 0; const N = 200000, h = (x - 1) / N; for (let i = 0; i < N; i++) { const a = 1 + i * h; I += (1 / a + 1 / (a + h)) / 2 * h; } return I; };
    return [{ i: 0, v: Math.round(ln(5) * 100) / 100 },
            { i: 1, v: Math.round((ln(1 / 0.9) + ln(1 / 0.8)) * 100) / 100 }];
  })(),

  // Variance by 2-D quadrature of x2^2 against the Gaussian density on a grid,
  // not by forming A^T A; parameters by looping over weight and bias entries.
  "sys250.0.17": (function () {
    const A = [[1, 2], [-0.2, 0.5]], h = 0.02, phi = t => Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
    let v = 0; for (let a = -8; a <= 8; a += h) for (let b = -8; b <= 8; b += h) { const x2 = a * A[0][1] + b * A[1][1]; v += x2 * x2 * phi(a) * phi(b) * h * h; }
    let p = 0; [[2, 20], [20, 10], [10, 2]].forEach(([i, o]) => { for (let r = 0; r < i; r++) for (let c = 0; c < o; c++) p++; for (let c = 0; c < o; c++) p++; });
    return [{ i: 0, v: Math.round(v * 100) / 100 }, { i: 1, v: p }];
  })(),

  // Derivative by central differences of the simulated recurrence; tanh from exponentials.
  "sys250.0.18": (function () {
    const sim = h0 => { let h = h0; for (let t = 0; t < 10; t++) h = 0.9 * h + 0; return h; }, e = 1e-6;
    let c = 2; c = c * 0.5 + 1 * 0.5; const th = (Math.exp(2 * c) - 1) / (Math.exp(2 * c) + 1);
    return [{ i: 0, v: Math.round((sim(1 + e) - sim(1 - e)) / (2 * e) * 100) / 100 }, { i: 1, v: Math.round(1 * th * 100) / 100 }];
  })(),

  // Parameters by looping over each tensor; the time stride by walking index tuples.
  "sys250.0.19": (function () {
    let p = 0; [[400, 100], [400, 20], [400, 1], [400, 1]].forEach(([r, c]) => { for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) p++; });
    let k = 0, a = -1, b = -1;
    for (let t = 0; t < 2; t++) for (let bb = 0; bb < 128; bb++) for (let n = 0; n < 20; n++) { if (bb === 0 && n === 0) { if (t === 0) a = k; else b = k; } k++; }
    return [{ i: 0, v: p }, { i: 1, v: b - a }];
  })(),

  // Softmax weight as a logistic of the score difference; mask by counting j > i.
  "sys250.0.20": (function () {
    const s1 = (1 * 2 + 0 * 0) / Math.sqrt(2), s2 = (1 * 0 + 0 * 2) / Math.sqrt(2), w = 1 / (1 + Math.exp(s2 - s1));
    let m = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (j > i) m++;
    return [{ i: 0, v: Math.round(w * 100) / 100 }, { i: 1, v: Math.round((w * 1 + (1 - w) * 3) * 100) / 100 }, { i: 2, v: m }];
  })(),

  // Parameters by looping; multiply counts by summing each product's inner loops.
  "sys250.0.21": (function () {
    let p = 0; [[64, 192], [64, 64]].forEach(([r, c]) => { for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) p++; });
    const mm = (m, k, n) => { let c = 0; for (let i = 0; i < m; i++) c += k * n; return c; };   // rows of an m×k by k×n product
    const T = 1000, d = 64, naive = mm(T, d, T) + mm(T, T, d), lowrank = mm(d, T, d) + mm(T, d, d);
    return [{ i: 0, v: p }, { i: 1, v: Math.round(naive / lowrank * 1000) / 1000 }];
  })(),

  // Enumerate the split loop nest in order and find the position of (5, 3).
  "sys250.0.22": (function () {
    let k = 0, at = -1; for (let i0 = 0; i0 < 32; i0++) for (let i1 = 0; i1 < 4; i1++) { if (i0 === 5 && i1 === 3) at = k; k++; }
    return [{ i: 0, v: at }];
  })(),

  "sys250.0.23": (function () {
    let tiles = 0; for (let yo = 0; yo < 1024; yo += 32) for (let xo = 0; xo < 1024; xo += 32) tiles++;
    return [{ i: 0, v: tiles }, { i: 1, v: Math.round(3.71 / 0.37) }];
  })(),

  // Waves by summing each block's share of the SMs.
  "sys250.1.0": (function () {
    let w = 0; for (let b = 0; b < 32; b++) w += 1 / 82;
    return [{ i: 0, v: Math.round(w * 100) / 100 }];
  })(),

  // Blocks by stepping; boundary counts by testing every window cell against the image.
  "sys250.1.1": (function () {
    let b = 0; for (let s = 0; s < 8000; s += 1024) b++;
    const cnt = (r, c) => { let n = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const y = r + dr, x = c + dc; if (y >= 0 && y < 10 && x >= 0 && x < 10) n++; } return n; };
    return [{ i: 0, v: b }, { i: 1, v: cnt(0, 0) }, { i: 2, v: cnt(0, 5) }];
  })(),

  "sys250.1.2": (function () {
    let cores = 0; for (let sm = 0; sm < 82; sm++) cores += 128;
    let px = 0; for (let i = 0; i < 150; i++) for (let j = 0; j < 225; j++) px++;
    let by = 0; for (let s = 0; s < 50000; s += 16) by++;
    return [{ i: 0, v: cores }, { i: 1, v: px }, { i: 2, v: by }];
  })(),

  // Speed of light by summing bytes per pixel; occupancy by packing blocks into the SM.
  "sys250.1.3": (function () {
    let bytes = 0; for (let p = 0; p < 2048; p++) bytes += 2048 * (3 + 1);
    let resident = 0; while (resident + 1024 <= 1536) resident += 1024;
    return [{ i: 0, v: Math.round(bytes / 900e9 * 1e6 * 10) / 10 }, { i: 1, v: 5 / 4 }, { i: 2, v: Math.round(resident / 1536 * 100) / 100 }];
  })(),

  "sys250.1.4": (function () {
    let floats = 0; for (let t = 0; t < 2; t++) for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) floats++;
    let ph = 0; for (let s = 0; s < 256; s += 16) ph++;
    return [{ i: 0, v: floats * 4 }, { i: 1, v: ph }];
  })(),

  // FLOPs by summing 2k per output over the output grid; intensity ratio from the two byte counts.
  "sys250.1.5": (function () {
    let f = 0; for (let i = 0; i < 1024; i++) for (let j = 0; j < 1024; j++) f += 2 * 1024;
    const relu = b => 1 / (2 * b);
    return [{ i: 0, v: relu(4) }, { i: 1, v: Math.round(f / (3 * 1024 * 1024) * 100) / 100 }, { i: 2, v: relu(2) / relu(4) }];
  })(),

  // Run the tree, halving until one element is left.
  "sys250.1.6": (function () {
    let n = 2048, steps = 0; while (n > 1) { n = Math.ceil(n / 2); steps++; }
    return [{ i: 0, v: steps }];
  })(),

  // Direct max-then-sum, not the streamed update the summary teaches.
  "sys250.1.7": (function () {
    const x = [1, 3, 2], m = Math.max(...x); const l = x.reduce((a, v) => a + Math.exp(v - m), 0);
    return [{ i: 0, v: Math.round(l * 100) / 100 }, { i: 1, v: m }];
  })(),

  // Enumerate the A and B tiles each output set touches.
  "sys250.1.8": (function () {
    const need = outs => { const A = new Set(), B = new Set(); outs.forEach(([i, j]) => { for (let k = 0; k < 9; k++) { A.add(i + "," + k); B.add(k + "," + j); } }); return A.size + B.size; };
    const sq = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) sq.push([i, j]);
    let progs = 0; for (let s = 0; s < 6; s += 4) progs++;
    return [{ i: 0, v: need(sq) }, { i: 1, v: progs }];
  })(),

  "sys250.1.9": (function () {
    let t = 0, tok = 0; for (let step = 0; step < 100; step++) { t += 40; tok += 2.5; }
    return [{ i: 0, v: t / tok }, { i: 1, v: Math.round(2.5 / 3 * 100) / 100 }];
  })(),

  "sys250.1.10": (function () {
    let steps = 0; for (let k = 0; k < 4096; k += 16) steps++;
    let loads = 0, outs = 0; for (let a = 0; a < 3; a++) { loads++; for (let b = 0; b < 3; b++) outs++; } loads += 3;
    return [{ i: 0, v: steps }, { i: 1, v: Math.round(loads / outs * 100) / 100 }];
  })(),

  "sys250.1.11": (function () {
    let g = 0; for (let a = 0; a < 1024; a += 128) for (let b = 0; b < 1024; b += 128) g++;
    return [{ i: 0, v: g }];
  })(),

  // ---- T-033: AI 200, AI 210, AI 300, AI 310, RES 400 lecture quizzes ----
  // Same rule as everything above: derived here by a different route from the
  // one the summary teaches, never copied from the data file.

  // ViT patches of a 224x224 image: walk the pixel grid in 16-pixel steps and
  // count the top-left corners that leave a whole patch inside the image.
  "ai310.1.0": (function () {
    let n = 0; for (let y = 0; y + 16 <= 224; y += 16) for (let x = 0; x + 16 <= 224; x += 16) n++;
    return [{ i: 3, v: n }];
  })(),

  // mean_token_accuracy under completion-only loss: lay the tokens out with a
  // loss mask and a hit flag, and average the hits over the unmasked ones.
  "ai310.1.1": (function () {
    const toks = [];
    for (let j = 0; j < 4; j++) toks.push({ masked: true, hit: true });            // prompt
    for (let j = 0; j < 6; j++) toks.push({ masked: false, hit: j % 2 === 0 });    // completion, 3 of 6 right
    const live = toks.filter(t => !t.masked);
    return [{ i: 2, v: live.filter(t => t.hit).length / live.length }];
  })(),

  // bf16 to int4: recover the parameter count from the bf16 size, then price
  // each parameter at 4 bits.
  "ai310.1.2": (function () {
    const params = 16e9 * 8 / 16;                 // bytes x bits-per-byte / bits-per-weight
    return [{ i: 1, v: params * 4 / 8 / 1e9 }];   // GB at int4
  })(),

  // vLLM tensor x data parallel: one ray actor per replica, each holding its
  // tensor-parallel shard set; count the GPUs the actors reserve.
  "ai310.1.3": (function () {
    const actors = []; for (let r = 0; r < 4; r++) actors.push({ gpus: Array.from({ length: 2 }, (_, j) => r * 2 + j) });
    return [{ i: 2, v: new Set([].concat(...actors.map(a => a.gpus))).size }];
  })(),

  // Prefix caching: build chained block hashes (parent hash + block tokens) for
  // the cached prompt, then walk the new prompt's full blocks until one misses.
  "ai310.1.4": (function () {
    const B = 16, old = Array.from({ length: 64 }, (_, j) => "t" + j);
    const neu = Array.from({ length: 50 }, (_, j) => (j < 40 ? "t" + j : "u" + j));
    const hashes = toks => { const out = []; let parent = "";
      for (let b = 0; (b + 1) * B <= toks.length; b++) { parent = parent + "|" + toks.slice(b * B, (b + 1) * B).join(","); out.push(parent); }
      return out; };
    const cached = new Set(hashes(old));
    let hit = 0; for (const h of hashes(neu)) { if (!cached.has(h)) break; hit += B; }
    return [{ i: 4, v: hit }];
  })(),

  // Years to 10,000 hours at Karpathy's working year: count working days of 8
  // hours until the total reaches 10,000, then express the days in 260-day years.
  "res400.2.2": (function () {
    let hours = 0, days = 0; while (hours < 10000) { hours += 8; days++; }
    return [{ i: 3, v: Math.round(days / 260 * 100) / 100 }];
  })(),

  // micrograd: the slope of 3x^2 - 4x + 5 at 3 by a central difference; dL/db by
  // nudging b in L = (a*b + c)*f; the MLP's parameters by building its neurons.
  "ai200.1.0": (function () {
    const f = x => 3 * x * x - 4 * x + 5, h = 1e-5;
    const L = b => (2 * b + 10) * -2;
    const sizes = [3, 4, 4, 1]; let params = 0;
    for (let l = 1; l < sizes.length; l++) for (let n = 0; n < sizes[l]; n++) params += sizes[l - 1] + 1;
    return [{ i: 0, v: Math.round((f(3 + h) - f(3 - h)) / (2 * h)) },
            { i: 2, v: Math.round((L(-3 + h) - L(-3 - h)) / (2 * h)) },
            { i: 6, v: params }];
  })(),

  // makemore 1: count the adjacent pairs of '.isabella.'; the uniform model's
  // NLL as the entropy of 27 equal probabilities, summed term by term.
  "ai200.1.1": (function () {
    const s = "." + "isabella" + "."; let pairs = 0;
    for (let i = 0; i + 1 < s.length; i++) pairs++;
    let H = 0; for (let k = 0; k < 27; k++) H -= (1 / 27) * Math.log(1 / 27);
    return [{ i: 1, v: pairs }, { i: 4, v: Math.round(H * 100) / 100 }];
  })(),

  // makemore 2: parameters by tensor shapes; the examples of 'emma' by sliding
  // a 3-character window over it, one per target including the final '.'.
  "ai200.1.2": (function () {
    const shapes = [[27, 10], [30, 200], [200], [200, 27], [27]];
    const params = shapes.reduce((a, sh) => a + sh.reduce((x, y) => x * y, 1), 0);
    let ctx = [".", ".", "."], n = 0;
    for (const ch of "emma.") { n++; ctx = ctx.slice(1).concat([ch]); }
    return [{ i: 0, v: params }, { i: 1, v: n }];
  })(),

  // makemore 3: the Kaiming std via its variance, gain^2 / fan_in, then the root;
  // the batch-norm net's trainable tensors by shape (buffers excluded).
  "ai200.1.3": (function () {
    const fanIn = 10 * 3, variance = (5 / 3) * (5 / 3) / fanIn;
    const shapes = [[27, 10], [30, 200], [200, 27], [27], [1, 200], [1, 200]];
    return [{ i: 1, v: Math.round(Math.sqrt(variance) * 1000) / 1000 },
            { i: 6, v: shapes.reduce((a, sh) => a + sh.reduce((x, y) => x * y, 1), 0) }];
  })(),

  // makemore 4: dlogprobs by differentiating the mean-of-32 loss numerically at
  // one label entry; dlogit for p = 0.0165 by a central difference of -log softmax
  // over two logits built to give that probability.
  "ai200.1.4": (function () {
    const n = 32, h = 1e-6;
    const lossOf = v => -(v + (n - 1) * 0) / n;                  // the other 31 label entries held at 0
    const d1 = (lossOf(h) - lossOf(-h)) / (2 * h);
    const nll = z => { const a = Math.exp(z), b = Math.exp(Math.log(0.9835)); return -Math.log(a / (a + b)); };
    const z = Math.log(0.0165), d2 = (nll(z + h) - nll(z - h)) / (2 * h);
    return [{ i: 1, v: Math.round(d1 * 1e6) / 1e6 }, { i: 4, v: Math.round(d2 * 1e4) / 1e4 }];
  })(),

  // makemore 5: walk the layer list with a running shape, adding each layer's
  // parameters as it is applied (flatten doubles the width and halves T).
  "ai200.1.5": (function () {
    let width = 24, total = 27 * 24;                      // embedding
    for (let b = 0; b < 3; b++) { width *= 2; total += width * 128 + 2 * 128; width = 128; }
    total += 128 * 27 + 27;
    return [{ i: 0, v: total }];
  })(),

  // Let's build GPT: list the (context, target) pairs one chunk yields; the
  // attention scale from head_size = n_embd / n_head, as a reciprocal root.
  "ai200.1.6": (function () {
    const block = 8, data = Array.from({ length: block + 1 }, (_, j) => j); let pairs = 0;
    for (let t = 0; t < block; t++) { const ctx = data.slice(0, t + 1), target = data[t + 1]; if (ctx.length && target !== undefined) pairs++; }
    // Scaled attention by the head size (the lecture's rule), not by C: head_size = n_embd // n_head.
    const nEmbd = 384, nHead = 6, hs = Math.floor(nEmbd / nHead);
    return [{ i: 0, v: pairs }, { i: 2, v: Math.round(Math.pow(hs, -0.5) * 1000) / 1000 }];
  })(),

  // The tokenizer: an independent byte-level BPE (train by most frequent pair,
  // first occurrence wins ties as in Python's max over an insertion-ordered dict;
  // encode by lowest merge index), run on Wikipedia's example; the merge count
  // by building the id ranges.
  "ai200.1.7": (function () {
    const bytes = Array.from("aaabdaaabac", ch => ch.charCodeAt(0));
    const stats = ids => { const m = new Map(); for (let i = 0; i + 1 < ids.length; i++) { const k = ids[i] + "," + ids[i + 1]; m.set(k, (m.get(k) || 0) + 1); } return m; };
    const merge = (ids, k, idx) => { const [a, b] = k.split(",").map(Number), out = [];
      for (let i = 0; i < ids.length; i++) { if (i + 1 < ids.length && ids[i] === a && ids[i + 1] === b) { out.push(idx); i++; } else out.push(ids[i]); } return out; };
    let ids = bytes.slice(); const merges = new Map();
    for (let m = 0; m < 3; m++) { let best = null, cnt = -1; for (const [k, c] of stats(ids)) if (c > cnt) { best = k; cnt = c; }
      merges.set(best, 256 + m); ids = merge(ids, best, 256 + m); }
    let enc = bytes.slice();
    for (;;) { let best = null, rank = Infinity; for (const k of stats(enc).keys()) if (merges.has(k) && merges.get(k) < rank) { best = k; rank = merges.get(k); }
      if (best === null) break; enc = merge(enc, best, rank); }
    const ids32k = []; for (let id = 256; id < 32768; id++) ids32k.push(id);
    // GPT-4's \p{N}{1,3}: run the actual regex over the digits and count the matches.
    const numChunks = ("1234567".match(/\p{N}{1,3}/gu) || []).length;
    return [{ i: 0, v: enc.length }, { i: 1, v: ids32k.length }, { i: 5, v: numChunks }];
  })(),

  // GPT-2 reproduction: the tied matrix's size; micro-steps by counting tokens
  // until the total batch is reached; get_lr re-implemented and evaluated at the
  // decay's midpoint step; whole steps in 10B tokens by integer division.
  "ai200.1.8": (function () {
    const tied = 50257 * 768;
    let micro = 0, seen = 0; while (seen < 524288) { seen += 64 * 1024; micro++; }
    const maxLr = 6e-4, minLr = maxLr * 0.1, warm = 715, maxSteps = 19073;
    const lr = it => it < warm ? maxLr * (it + 1) / warm : it > maxSteps ? minLr
      : minLr + 0.5 * (1 + Math.cos(Math.PI * (it - warm) / (maxSteps - warm))) * (maxLr - minLr);
    const mid = warm + (maxSteps - warm) / 2;
    // (check 6, max_steps by integer division, was swapped for a flash-attention MCQ in review 1)
    return [{ i: 0, v: tied }, { i: 2, v: micro }, { i: 5, v: Math.round(lr(mid) * 1e7) / 1e7 }];
  })(),
  // AI 210 (fast.ai 2022) — recomputed, never copied from the data file.
  "ai210.0.2": (function () {
    // double_relu at x = -3: evaluate each hinge as a piecewise branch rather than max().
    const hinge = (m, b, x) => { const y = m * x + b; return y > 0 ? y : 0; };
    const dbl = hinge(-1.5, -1.5, -3) + hinge(1.5, 1.5, -3);
    // nnet sheet row: two ReLUs summed, then the squared error against Survived = 0.
    const relu = v => (v < 0 ? 0 : v);
    const pred = relu(-1.5) + relu(0.05);
    return [{ i: 2, v: dbl }, { i: 5, v: Math.round(Math.pow(0 - pred, 2) * 1e8) / 1e8 }];
  })(),
  "ai210.0.4": (function () {
    // Inputs: the notebook's indep_cols, counted from the lists, not taken as 12.
    const cont = ["Age", "SibSp", "Parch", "LogFare"];
    const dummies = { Sex: ["male", "female"], Pclass: [1, 2, 3], Embarked: ["C", "Q", "S"] };
    const nIn = cont.length + Object.values(dummies).reduce((t, v) => t + v.length, 0);
    const shapes = [[nIn, 20], [20, 1], [1]];                 // layer1, layer2, const
    const params = shapes.reduce((t, sh) => t + sh.reduce((a, b) => a * b, 1), 0);
    // LogFare via log1p (the framework notebook's form), rounded to the 2 dp asked for.
    return [{ i: 4, v: params }, { i: 5, v: Math.round(Math.log1p(7.25) * 100) / 100 }];
  })(),
  "ai210.0.5": (function () {
    // Threshold splits ("code <= t") needed to isolate one level of an ordered code:
    // one cut below it unless it is the smallest, one above it unless it is the largest.
    const codes = { C: 0, Q: 1, S: 2 }, vals = Object.values(codes);
    const lo = Math.min(...vals), hi = Math.max(...vals), q = codes.Q;
    const splits = (q > lo ? 1 : 0) + (q < hi ? 1 : 0);
    // Gini as the chance two draws differ (survived then not, or not then survived).
    const p = 3 / 4, giniDiff = p * (1 - p) + (1 - p) * p;
    return [{ i: 1, v: splits }, { i: 7, v: giniDiff }];
  })(),
  "ai210.0.6": (function () {
    const bs = Math.floor(64 / 4);                               // bs=64//accum
    // Rebuild the prediction list in dict order, then append the slice [2:4].
    const runs = ["convnext", "convnext", "vit", "vit", "swinv2", "swinv2", "swin", "swin"];
    const all = runs.concat(runs.slice(2, 4));
    const vitShare = all.filter(r => r === "vit").length / all.length;
    // Binary cross-entropy for a non-cat at PredCat = 0.9, base-10 log as in Excel.
    const bce = -Math.log(1 - 0.9) / Math.LN10;
    return [{ i: 1, v: bs }, { i: 2, v: vitShare }, { i: 4, v: Math.round(bce * 1e6) / 1e6 }];
  })(),
  "ai210.0.7": (function () {
    // Count window positions by sliding a kernel over the padded row, not by formula.
    const n = 7, pad = 1, ks = 3, stride = 2;
    let positions = 0;
    for (let start = -pad; start + ks <= n + pad; start += stride) positions++;
    // Conv2d(4, 8, 3): each output channel has its own kernel per input channel, plus a bias.
    let params = 0;
    for (let out = 0; out < 8; out++) params += 4 * 3 * 3 + 1;
    return [{ i: 3, v: positions }, { i: 4, v: params }];
  })(),
  // AI 310 Unit I (CS336 2025), from the lecture materials.
  "ai310.0.0": (function () {
    // D* = 20 N* and C proportional to N*D: search for the N* whose compute is 4x that of N* = 1.
    const computeAt = n => n * (20 * n);
    let lo = 0, hi = 100; for (let it = 0; it < 200; it++) { const mid = (lo + hi) / 2; if (computeAt(mid) < 4 * computeAt(1)) lo = mid; else hi = mid; }
    const dStar = Math.round(lo * 1e6) / 1e6;
    const str = "Hello, \u{1F30D}! \u4F60\u597D!";
    const ratio = Buffer.byteLength(str, "utf8") / Array.from(str).length;
    // Byte-level BPE, written again: count adjacent pairs, merge the first most common.
    const mergeAll = (ids, a, b, nid) => { const out = []; for (let i = 0; i < ids.length; i++) {
      if (i + 1 < ids.length && ids[i] === a && ids[i + 1] === b) { out.push(nid); i++; } else out.push(ids[i]); } return out; };
    let ids = Array.from(Buffer.from("the cat in the hat", "utf8")); const merges = [];
    for (let m = 0; m < 3; m++) {
      const counts = new Map();
      for (let i = 0; i + 1 < ids.length; i++) { const k = ids[i] + "," + ids[i + 1]; counts.set(k, (counts.get(k) || 0) + 1); }
      let best = null, bestN = -1; for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n; }
      const [a, b] = best.split(",").map(Number); merges.push([a, b, 256 + m]); ids = mergeAll(ids, a, b, 256 + m);
    }
    let enc = Array.from(Buffer.from("the quick brown fox", "utf8"));
    merges.forEach(([a, b, nid]) => { enc = mergeAll(enc, a, b, nid); });
    return [{ i: 3, v: dStar }, { i: 4, v: Math.round(ratio * 100) / 100 }, { i: 5, v: enc.length }];
  })(),
  "ai310.0.1": (function () {
    // Days: work in units of 1e22 FLOPs to keep the arithmetic exact enough, then round.
    const total = 6 * 70 * 15 * 1e21;                      // 6 x 70e9 x 15e12
    const perSecond = (1979e12 / 2) * 0.5 * 1024;          // dense H100 peak x MFU x GPUs
    const days = total / (perSecond * 24 * 3600);
    // AdamW in float32: parameter, gradient, two moments.
    const bytesPer = [4, 4, 4, 4].reduce((a, b) => a + b, 0);
    const billions = (8 * 80e9 / bytesPer) / 1e9;
    return [{ i: 4, v: Math.round(days) }, { i: 5, v: billions }];
  })(),
  "ai310.0.2": (function () {
    // Equal parameters: 2 matrices at ratio 4 versus 3 matrices at ratio r, solved by bisection.
    let lo = 0, hi = 10;
    for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (3 * mid < 2 * 4) lo = mid; else hi = mid; }
    const t5 = (128 * 128) / 1024;
    return [{ i: 4, v: Math.round(lo * 100) / 100 }, { i: 5, v: t5 }];
  })(),
  "ai310.0.3": (function () {
    const scores = [2, 1, 0, -1], k = 2;
    const top = scores.slice().sort((a, b) => b - a).slice(0, k);
    const z = top.reduce((t, v) => t + Math.exp(v), 0);
    const gate = Math.exp(top[0]) / z;
    const ffnEquivalents = (6 + 2) / 4;
    return [{ i: 4, v: Math.round(gate * 1000) / 1000 }, { i: 5, v: ffnEquivalents }];
  })(),
  "ai310.0.4": (function () {
    // Count tiles by stepping across the output, not by a ceiling formula.
    const tilesAlong = (n, t) => { let c = 0; for (let x = 0; x < n; x += t) c++; return c; };
    const tiles = tilesAlong(1600, 256) * tilesAlong(1600, 128);
    const fp16Bytes = 16 / 8, readsPlusWrites = 2;
    return [{ i: 4, v: tiles }, { i: 5, v: fp16Bytes * readsPlusWrites / 1 }];
  })(),
  "ai310.0.5": (function () {
    const n = 16384 * 16384, bs = 1024;
    const blocks = Math.floor((n + bs - 1) / bs);                // cdiv
    // Sum the per-step read counts for M = 2, N = 3.
    const M = 2, N = 3, MN = M * N;
    const reads = [MN, MN + M, MN, MN, MN].reduce((a, b) => a + b, 0);
    return [{ i: 4, v: blocks }, { i: 5, v: reads }];
  })(),
  "ai310.0.6": (function () {
    // Per-GPU bytes under ZeRO-2 on 8 GPUs: weights whole, gradients + optimizer state sharded.
    const weights = 2, grads = 2, master = 4, adam = 2 + 2, gpus = 8;
    const perParam = weights + (grads + master + adam) / gpus;
    const billions = 80e9 / perParam / 1e9;
    const bubble = (4 - 1) / 12;
    return [{ i: 4, v: Math.round(billions * 10) / 10 }, { i: 5, v: bubble }];
  })(),
  "ai310.0.7": (function () {
    // Simulate the reduce-scatter: sum element-wise over ranks, rank 2 keeps element 2.
    const world = 4, base = [0, 1, 2, 3];
    const summed = base.map((_, j) => { let t = 0; for (let r = 0; r < world; r++) t += base[j] + r; return t; });
    const gib = (100 * 1024 * 1024 * 4) * 2 * (world - 1) / Math.pow(1024, 3);
    return [{ i: 4, v: summed[2] }, { i: 5, v: Math.round(gib * 100) / 100 }];
  })(),
  "ai310.0.8": (function () {
    // Smallest n with sigma^2 / n <= 0.01, found by search rather than division.
    let n = 1; while (4 / n > 0.01 + 1e-12) n++;
    // Same compute (N x D) as Mistral 7B at 110 tokens/param, re-spent at 20 tokens/param: bisect for N.
    const C = 7 * (7 * 110);                                      // in units of 1e18 (billions x billions)
    let lo = 0, hi = 1000; for (let it = 0; it < 200; it++) { const mid = (lo + hi) / 2; if (mid * 20 * mid < C) lo = mid; else hi = mid; }
    return [{ i: 4, v: n }, { i: 5, v: Math.round(lo * 10) / 10 }];
  })(),
  "ai310.0.9": (function () {
    const accel = 989e12 / 3.35e12;                               // FLOPs per byte the H100 can feed
    // KV cache: one key and one value vector per token, layer and KV head, 2 bytes each.
    let bytes = 0;
    const S = 1024, L = 40, K = 40, H = 128;
    for (const kv of ["key", "value"]) bytes += S * L * K * H * 2;
    return [{ i: 4, v: Math.round(accel) }, { i: 5, v: Math.round(bytes / 1e9 * 100) / 100 }];
  })(),
  "ai310.0.10": (function () {
    // lr x fan-in is invariant under the 1/fan-in rule: solve for the new rate.
    const invariant = 0.01 * 1024;
    const lr = invariant / 4096;
    // WSD: one stable run to the last branch point plus a 10% decay per data size, summed size by size.
    let stableEnd = 0, decays = 0;
    for (let size = 1; size <= 8; size++) { stableEnd = Math.max(stableEnd, size - 0.1 * size); decays += 0.1 * size; }
    const wsd = Math.round((stableEnd + decays) * 10) / 10;
    return [{ i: 4, v: lr }, { i: 5, v: wsd }];
  })(),
  "ai310.0.11": (function () {
    // Perplexity through bits: average -log2 p, then 2 to that power.
    const ps = [0.5, 0.25, 0.125];
    const bits = ps.reduce((t, p) => t - Math.log2(p), 0) / ps.length;
    const ppl = Math.pow(2, bits);
    // Perplexity by the definition, (1/p(D))^(1/|D|), for |D| = 5 tokens each at probability e^-2.
    const nTok = 5; let pD = 1; for (let t = 0; t < nTok; t++) pD *= Math.exp(-2);
    const ppl2 = Math.pow(1 / pD, 1 / nTok);
    return [{ i: 4, v: Math.round(ppl * 1e9) / 1e9 }, { i: 5, v: Math.round(ppl2 * 100) / 100 }];
  })(),
  "ai310.0.12": (function () {
    const bytesPerToken = 806e9 / 156e9;
    // C4's line rule applied to the five lines: ends in terminal punctuation and has at least 5 words.
    const lines = ["Home | About | Contact", "Click here to subscribe.", "The river floods every spring after the snow melts.",
      "Rooms start at 80 euros per night!", "Read the full story"];
    const kept = lines.filter(l => /[.!?"]$/.test(l) && l.trim().split(/\s+/).length >= 5).length;
    return [{ i: 4, v: Math.round(bytesPerToken * 100) / 100 }, { i: 5, v: kept }];
  })(),
  "ai310.0.13": (function () {
    // LSH: the pair escapes only if every band misses; a band hits only if all r MinHashes agree.
    const s = 0.8, b = 5, r = 10;
    let bandHit = 1;
    for (let j = 0; j < r; j++) bandHit *= s;
    let allMiss = 1;
    for (let j = 0; j < b; j++) allMiss *= (1 - bandHit);
    // fastText: embedding table V x H plus head H x K, counted entry by entry.
    const V = 8192, H = 16, K = 64;
    return [{ i: 4, v: Math.round((1 - allMiss) * 1000) / 1000 }, { i: 5, v: V * H + H * K }];
  })(),
  "ai310.0.14": (function () {
    // The mean of [4, 3, 6, 10, 8] by deviations from 6, not by summing the list.
    const xs = [4, 3, 6, 10, 8];
    const dev = xs.map((x) => x - 6).reduce((u, v) => u + v, 0) / xs.length;
    return [{ i: 5, v: Math.round((6 + dev) * 1000) / 1000 }];
  })(),
  "ai310.0.15": (function () {
    // Group z-score with the population variance taken as E[x^2] - E[x]^2.
    const rs = [1, 0, 0, 0];
    const m1 = rs.reduce((u, v) => u + v, 0) / rs.length;
    const m2 = rs.reduce((u, v) => u + v * v, 0) / rs.length;
    const adv = (rs[0] - m1) / Math.sqrt(m2 - m1 * m1);
    // Sampling weights 1 - success, in tenths to stay exact.
    const ratio = (10 - 4) / (10 - 9);
    return [{ i: 4, v: Math.round(adv * 1000) / 1000 }, { i: 5, v: ratio }];
  })(),
  "ai310.0.16": (function () {
    // Sample sd via n/(n-1) times the population variance E[x^2] - E[x]^2.
    const xs = [11 - 10, 9 - 10, 0 - 1, 2 - 1];
    const n = xs.length;
    const m1 = xs.reduce((u, v) => u + v, 0) / n;
    const m2 = xs.reduce((u, v) => u + v * v, 0) / n;
    const sd = Math.sqrt((n / (n - 1)) * (m2 - m1 * m1));
    // Partial credit: prompt numbers present, plus (pairs - descents).
    const prompt = [3, 1, 0, 2], resp = [0, 3, 1, 2];
    const present = new Set(resp);
    let inc = 0;
    prompt.forEach((x) => { if (present.has(x)) inc += 1; });
    let descents = 0;
    for (let j = 1; j < resp.length; j++) if (resp[j] < resp[j - 1]) descents += 1;
    return [{ i: 4, v: Math.round(sd * 1000) / 1000 }, { i: 5, v: inc + (resp.length - 1 - descents) }];
  })(),
};

let sumNums = 0;
const summaryKeys = Object.keys(D.SUMMARIES || {});
summaryKeys.forEach(k => {
  const s = D.SUMMARIES[k];
  ok(lessonKeys.has(k), "summary " + k + ": keys a lecture that exists");
  ok(!!s.takeaway && s.takeaway.length > 30, "summary " + k + ": takeaway is a real claim");
  ok(!!s.worked && s.worked.length > 30, "summary " + k + ": has a worked pattern");
  ok(!!s.watch && s.watch.length > 20, "summary " + k + ": names the error people make");
  ok(Array.isArray(s.beats) && s.beats.length >= 3,
     "summary " + k + ": has at least 3 beats (has " + ((s.beats || []).length) + ")");
  (s.beats || []).forEach((b, i) => {
    ok(!!b.t && !!b.d, "summary " + k + " beat " + i + ": has a title and a body");
    ok(!b.fig || typeof D.FIG[b.fig] === "function",
       "summary " + k + " beat " + i + ": figure '" + b.fig + "' exists in DAR.FIG");
  });
  (s.concepts || []).forEach(id => ok(ids.has(id), "summary " + k + ": concept '" + id + "' resolves"));
  ok(Array.isArray(s.checks) && s.checks.length >= 1, "summary " + k + ": has at least one check");
  (s.checks || []).forEach((c, i) => {
    const isNum = c.num !== undefined;
    ok(isNum || (Array.isArray(c.opts) && c.opts.length >= 3 && c.a !== undefined),
       "summary " + k + " check " + i + ": is numeric or multiple choice");
    ok(!isNum || c.a === undefined, "summary " + k + " check " + i + ": is not numeric AND multiple choice");
    ok(!!c.expl, "summary " + k + " check " + i + ": has an explanation");
    if (!isNum && Array.isArray(c.opts)) ok(c.a >= 0 && c.a < c.opts.length,
       "summary " + k + " check " + i + ": answer index " + c.a + " is inside opts");
    if (isNum) {
      const want = (expectedSummary[k] || []).find(e => e.i === i);
      ok(!!want, "summary " + k + " check " + i + ": numeric answer is independently checked");
      if (want) {
        sumNums++;
        ok(Math.abs(want.v - c.num) < 1e-9,
           "summary " + k + " check " + i + ": stated " + c.num + ", recomputed " + want.v);
      }
    }
  });
  // Every prose field is injected as raw HTML so KaTeX can see the $...$ — which
  // means a bare "<" before a letter or a slash is parsed as a tag and eats the
  // rest of the sentence. In mathematics write \lt, or leave a space after it.
  [["takeaway", s.takeaway], ["worked", s.worked], ["watch", s.watch]]
    .concat((s.beats || []).map((b, i) => ["beat " + i, b.d]))
    .forEach(([where, text]) => ok(!/<[a-zA-Z/]/.test(text || ""),
       "summary " + k + " " + where + ": no raw '<' — it is injected unescaped"));
});

// The other direction. A recomputation that names a lesson which does not exist,
// or a check index that is not numeric, is dead code that looks like coverage —
// and it stays green, because the loop above only ever reads expectedSummary by
// the keys it already has. This caught a math120.1.14 entry written before the
// summary it checked.
Object.keys(expectedSummary).forEach(k => {
  const s = (D.SUMMARIES || {})[k];
  ok(!!s, "expectedSummary " + k + ": names a summary that exists");
  if (!s) return;
  expectedSummary[k].forEach(e => {
    const c = (s.checks || [])[e.i];
    ok(!!c && c.num !== undefined,
       "expectedSummary " + k + " check " + e.i + ": is a numeric check on that summary");
  });
});

// ---------- T-033: the lecture quizzes for AI 200, AI 210, AI 300, AI 310, RES 400 ----------
// The owner, 2026-10-14: "create a quiz after each video… The quiz should actually
// be valuable and cover what's in each video." Each summary in these courses is
// written from its source — a transcript, or the paper or page itself — and its
// checks are the lecture quiz. The ways one goes wrong silently:
//   * the wrong SIZE. 5 checks for a video of 30 minutes or less, 6 for 31-90,
//     8 for longer, 6 for a paper or reading. A long lecture quizzed with five
//     questions covers its first hour and calls it done;
//   * a check that does not say WHERE it is taught. `at` (whole seconds into the
//     video) and/or `src` (the file, section or cell), each on every check or on
//     none. An `at` past the end of the video points "rewatch from here" (T-043)
//     at nothing;
//   * an MCQ that is not four options with its answer among them, or two options
//     that are the same text;
//   * the tell. If the answer is the unique longest option in most of a lesson's
//     MCQs, picking the longest passes without watching (the SPCH failure, 436 of
//     479). At most a third per lesson may be, and the same bound holds for the
//     unique shortest so the fix cannot overshoot. And within a course no answer
//     slot may hold more than 40% of the answers: the engine shuffles options at
//     mount, but the bank should not lean on that;
//   * raw HTML. q, opts and expl are injected unescaped like the prose, so no bare
//     '<' before a letter or slash, and every '$' must be paired (KaTeX).
// Where a `src` quiz is allowed on a video lesson. (1) A lesson that names a paper
// or reading: AI 300's lessons whose `v` is a duplicate or another course's lecture
// are quizzed from the paper the lesson is named for, sized as a paper (6).
// (2) The spec's amendment of 2026-10-14: both transcript tools are down, and the
// owner chose "course materials now, transcripts later" for three units, whose
// quizzes are written from the authors' own companion material on GitHub (the
// lecture notebooks or executable notes) and carry `src`; `at` is added when
// transcripts work again. Those are still sized by the VIDEO's length — the quiz
// is for the lecture, not for the file. Every other video lesson (3Blue1Brown,
// Silver, the two big-picture talks, Hamming's talk) waits for a transcript.
const T033 = ["ai200", "ai210", "ai300", "ai310", "res400"];
const T033_COMPANION = ["ai200.1", "ai210.0", "ai310.0"];   // course.unit
const t033 = {};
T033.forEach(cid => {
  const c = D.COURSES.find(x => x.id === cid);
  ok(!!c, cid + ": the course exists");
  t033[cid] = { code: c ? c.code : cid, lessons: c ? c.units.reduce((n, u) => n + u.lessons.length, 0) : 0,
                summaries: 0, checks: 0, mcq: 0, num: 0, slots: [0, 0, 0, 0], longest: 0, shortest: 0 };
});
const noTag = t => !/<[a-zA-Z/]/.test(t || "");
const pairedDollars = t => ((t || "").replace(/\\\$/g, "").match(/\$/g) || []).length % 2 === 0;
Object.keys(D.SUMMARIES || {}).filter(k => T033.includes(k.split(".")[0])).forEach(k => {
  const p = k.split("."), cid = p[0], c = D.COURSES.find(x => x.id === cid);
  const u = c && c.units[+p[1]], l = u && u.lessons[+p[2]];
  if (!l) return;                       // already failed above: "keys a lecture that exists"
  const s = D.SUMMARIES[k], cs = Array.isArray(s.checks) ? s.checks : [], T = t033[cid];
  T.summaries++;
  const atN = cs.filter(q => q.at !== undefined).length, srcN = cs.filter(q => q.src !== undefined).length;
  ok(cs.every(q => q.at !== undefined || q.src !== undefined),
     k + ": every check says where it is taught — `at` (seconds into the video) and/or `src` (file, section or cell)");
  ok(atN === 0 || atN === cs.length, k + ": `at` is on every check or on none (" + atN + " of " + cs.length + ")");
  ok(srcN === 0 || srcN === cs.length, k + ": `src` is on every check or on none (" + srcN + " of " + cs.length + ")");
  if (atN) ok(!!l.v && +l.min > 0, k + ": a quiz with `at` is on a lesson with a video and a length");
  if (srcN) ok(!!(l.paper || l.read) || T033_COMPANION.includes(cid + "." + p[1]),
     k + ": a `src` quiz is on a lesson that names a paper or reading, or in a unit the amendment admits companion material for (" +
     T033_COMPANION.join(", ") + ")");
  const byLength = !!l.v && +l.min > 0 && !l.paper;
  const want = byLength ? (l.min <= 30 ? 5 : l.min <= 90 ? 6 : 8) : 6;
  ok(cs.length === want, k + ": has " + want + " checks, the size for " +
     (byLength ? "a " + l.min + "-minute lecture" : "a paper or reading") + " (has " + cs.length + ")");
  let mcq = 0, longest = 0, shortest = 0;
  cs.forEach((q, i) => {
    const tag = k + " check " + i;
    T.checks++;
    if (q.at !== undefined) ok(Number.isInteger(q.at) && q.at >= 0 && q.at < (+l.min || 0) * 60,
      tag + ": at " + q.at + "s is a whole second inside the " + l.min + "-minute video (0 to " + ((+l.min || 0) * 60 - 1) + ")");
    if (q.src !== undefined) ok(typeof q.src === "string" && q.src.trim().length > 3, tag + ": src names a section");
    ok(typeof q.q === "string" && q.q.length > 15, tag + ": asks a question");
    ok(typeof q.expl === "string" && q.expl.length > 40, tag + ": has an explanation that teaches");
    const isNum = q.num !== undefined;
    if (isNum) {
      T.num++;
      ok(typeof q.num === "number" && isFinite(q.num) && q.opts === undefined, tag + ": numeric, with no options");
      ok(q.tol === undefined || (typeof q.tol === "number" && q.tol >= 0), tag + ": tol, if given, is a non-negative number");
    } else {
      mcq++; T.mcq++;
      const o = Array.isArray(q.opts) ? q.opts : [];
      ok(o.length === 4 && o.every(x => typeof x === "string" && x.trim().length > 0), tag + ": multiple choice with exactly 4 options");
      ok(new Set(o).size === o.length, tag + ": options are distinct");
      ok(Number.isInteger(q.a) && q.a >= 0 && q.a < o.length, tag + ": answer index " + q.a + " is one of its " + o.length + " options");
      if (Number.isInteger(q.a) && q.a >= 0 && q.a < 4) T.slots[q.a]++;
      if (o.length && o[q.a] !== undefined) {
        const len = o.map(x => String(x).length), mine = len[q.a], mx = Math.max(...len), mn = Math.min(...len);
        if (mine === mx && len.filter(x => x === mx).length === 1) longest++;
        if (mine === mn && len.filter(x => x === mn).length === 1) shortest++;
      }
    }
    [["q", q.q], ["expl", q.expl]].concat((q.opts || []).map((x, j) => ["option " + j, x])).forEach(([w, t]) => {
      ok(noTag(t), tag + " " + w + ": no raw '<' — it is injected unescaped");
      ok(pairedDollars(t), tag + " " + w + ": every '$' is paired (KaTeX delimiter)");
    });
  });
  const bound = Math.ceil(mcq / 3);
  ok(longest <= bound, k + ": the answer is the unique longest option in " + longest + " of " + mcq +
     " MCQs — at most " + bound + ", or the quiz can be passed by picking the longest option");
  ok(shortest <= bound, k + ": the answer is the unique shortest option in " + shortest + " of " + mcq + " MCQs — at most " + bound);
  T.longest += longest; T.shortest += shortest;
  (s.beats || []).forEach((b, i) => ok(noTag(b.t), k + " beat " + i + " title: no raw '<'"));
  [s.takeaway, s.worked, s.watch].concat((s.beats || []).map(b => b.t + " " + b.d))
    .forEach((t, i) => ok(pairedDollars(t), k + " prose field " + i + ": every '$' is paired (KaTeX delimiter)"));
});
T033.forEach(cid => {
  const T = t033[cid], total = T.slots.reduce((a, b) => a + b, 0);
  T.slots.forEach((n, j) => ok(n <= 0.4 * total, T.code + ": answer slot " + "ABCD"[j] + " holds " + n + " of " + total +
    " MCQ answers — no slot may hold more than 40%"));
});
const t033Line = T033.map(cid => t033[cid].code + " " + t033[cid].summaries + "/" + t033[cid].lessons).join(", ");
console.log("T-033 lecture quizzes: " + t033Line + " — " +
  T033.reduce((a, cid) => a + t033[cid].checks, 0) + " checks (" + T033.reduce((a, cid) => a + t033[cid].mcq, 0) + " MCQ, " +
  T033.reduce((a, cid) => a + t033[cid].num, 0) + " numeric); answer slots A-D " +
  T033.map(cid => t033[cid].code + " " + t033[cid].slots.join("/")).join(", ") + "; unique longest " +
  T033.reduce((a, cid) => a + t033[cid].longest, 0) + ", unique shortest " + T033.reduce((a, cid) => a + t033[cid].shortest, 0));

// ---------- SPCH 100, the storytelling course (T-037) ----------
// Fifteen core modules (B8 is archived) and some forty-five hours of video, every
// lesson installed only after its transcript was read. Four ways it can go wrong silently, each of which the
// browser would render as something merely missing:
//   * a lesson whose transcript was never stored — the hard rule says no video is
//     installed unread, and the stored file is the only proof it was read;
//   * a unit INSERTED rather than appended — keys are positional, so the owner's
//     progress on spch100.0.0 would quietly re-point to a different video. The
//     ledger pins every key to its video id and only ever grows;
//   * a drill or summary that is missing or malformed — drillHTML/summaryHTML
//     return "" for a key with nothing behind it;
//   * a check whose answer index is outside its options — the quiz engine would
//     mark every reply wrong;
//   * the same video installed under two keys — it renders twice, is scheduled
//     twice and its minutes count twice towards the hour budget.
// The prose is injected raw (rules, summaries, checks), so no bare "<" and no
// "$": a dollar sign is KaTeX's delimiter and would eat the sentence after it.
const SPCH = D.COURSES.find(c => c.id === "spch100");
const spchLedger = JSON.parse(fs.readFileSync(path.join(ROOT, "data/storytelling/ledger.json"), "utf8")).keys;
const SPCH_MODULE = /^(A[1-8]|B[1-8])$/;
let spchLessons = 0, spchMin = 0;
const spchByModule = {};
ok(!!SPCH, "spch100: the course exists");
if (SPCH) {
  Object.keys(spchLedger).forEach(k => {
    const p = k.split("."), u = SPCH.units[+p[1]], l = u && u.lessons[+p[2]];
    ok(!!l && l.v === spchLedger[k], "spch100 ledger: " + k + " still points at " + spchLedger[k] +
      (l ? " (it now points at " + l.v + " — a unit or lesson was inserted or reordered)" : " (the key no longer exists)"));
  });
  const spchSeen = {};
  SPCH.units.forEach((u, ui) => u.lessons.forEach((l, li) => {
    const k = "spch100." + ui + "." + li;
    ok(!spchSeen[l.v], k + ": " + l.v + " is not already installed" + (spchSeen[l.v] ? " at " + spchSeen[l.v] +
      " (a video installed twice is watched twice and counted twice in the hours)" : ""));
    spchSeen[l.v] = spchSeen[l.v] || k;
    spchLessons++;
    spchMin += +l.min || 0;
    ok(spchLedger[k] === l.v, k + ": is pinned in data/storytelling/ledger.json (append one line for a new lesson)");
    ok(typeof l.t === "string" && l.t.length > 8, k + ": has a title");
    ok(typeof l.min === "number" && l.min > 0, k + ": min is a positive number of minutes");
    ok(/^[A-Za-z0-9_-]{11}$/.test(l.v || ""), k + ": v is an 11-character video id");
    const tp = path.join(ROOT, "data/storytelling/transcripts", (l.v || "none") + ".txt");
    const tx = fs.existsSync(tp) ? fs.readFileSync(tp, "utf8") : "";
    ok(!!tx, k + ": transcript data/storytelling/transcripts/" + l.v + ".txt exists (no video is installed unread)");
    ok(!tx || tx.indexOf("watch?v=" + l.v) >= 0, k + ": the stored transcript is for " + l.v);
    ok(!tx || tx.length > 1500, k + ": the stored transcript is a transcript, not a stub");
    // A stored transcript that the tool cut short carries a NOTE with the time it
    // stops. That is only acceptable when the lesson itself stops earlier (the
    // title says "stop at" or "talk ends" at or before that time) — otherwise the
    // end of the video is installed unread and its minutes are counted anyway.
    const cut = tx.match(/NOTE: the transcript tool truncates[^\n]*ends at about (\d+(?::\d\d){1,2})/);
    const secs = t => t.split(":").reduce((a, x) => a * 60 + +x, 0);
    const stop = (l.t || "").match(/\((?:stop at|talk ends) (\d+(?::\d\d){1,2})\)/);
    ok(!cut || (!!stop && secs(stop[1]) <= secs(cut[1]) && l.min <= Math.ceil(secs(stop[1]) / 60)),
       k + ": the stored transcript covers everything the lesson counts" +
       (cut ? " (it stops at " + cut[1] + "; re-fetch it whole, or title the lesson '(stop at mm:ss)' and set min to the part read)" : ""));
    const d = (D.DRILLS || {})[k];
    ok(!!d, k + ": has a drill (mechanic, rules, drill, check)");
    if (d) {
      ok(SPCH_MODULE.test(d.module || ""), k + ": drill names its taxonomy module (A1-A8, B1-B8)");
      ok(!!d.drill && !!d.drill.do && d.drill.minutes > 0, k + ": drill says what to do and for how long");
      ok(!!d.check && d.check.length > 20, k + ": drill has its check");
      spchByModule[d.module] = (spchByModule[d.module] || 0) + (+l.min || 0);
      [d.mechanic, d.drill && d.drill.do, d.check].concat(d.rules || []).forEach((t, i) =>
        ok(!/\$/.test(t || ""), k + " drill field " + i + ": no '$'"));
      (d.rules || []).forEach((t, i) => ok(!/<(?![/]?(em|strong)>)/.test(t), k + " rule " + i + ": only <em>/<strong> markup, no bare '<'"));
    }
    const s = (D.SUMMARIES || {})[k];
    ok(!!s, k + ": has a revision summary");
    if (s) {
      const cs = s.checks || [];
      ok(cs.length >= 3, k + ": summary has at least 3 checks (has " + cs.length + ")");
      cs.forEach((c, i) => {
        ok(Array.isArray(c.opts) && c.opts.length >= 3 && Number.isInteger(c.a) && c.a >= 0 && c.a < c.opts.length,
           k + " check " + i + ": multiple choice with its answer inside its options");
        ok(Array.isArray(c.opts) && new Set(c.opts).size === c.opts.length, k + " check " + i + ": options are distinct");
        [c.q, c.expl].concat(c.opts || []).forEach(t => ok(!/<[a-zA-Z/]/.test(t || "") && !/\$/.test(t || ""),
           k + " check " + i + ": no raw '<' or '$' (injected unescaped)"));
      });
      ok(cs.length < 2 || new Set(cs.map(c => c.a)).size > 1, k + ": answers are not all in the same position");
      [s.takeaway, s.worked, s.watch].concat((s.beats || []).map(b => b.t + " " + b.d))
        .forEach((t, i) => ok(!/\$/.test(t || ""), k + " summary field " + i + ": no '$' (KaTeX delimiter)"));
    }
  }));
  console.log("SPCH 100: " + spchLessons + " lessons, " + (spchMin / 60).toFixed(1) + " h of video — " +
    Object.keys(spchByModule).sort().map(m => m + " " + (spchByModule[m] / 60).toFixed(2) + "h").join(", "));

  // ---- can the checks be answered without the lesson? (T-037 review round 1) ----
  // At review, in 436 of 479 SPCH summary checks the answer was the unique
  // longest option: pick the longest and you passed without watching anything.
  // CONTENT-STANDARD: distractors must encode real errors, never filler — and a
  // real misreading of a lesson is about as long as the right reading. With
  // four options of honest, similar lengths the answer is the unique longest
  // about a quarter of the time by chance, so the bound is about a third. The
  // unique shortest is bounded the same way, so the fix cannot overshoot into
  // the opposite tell. Scoped to spch100: other courses' checks are numeric.
  let spchChecks = 0, longestN = 0, shortestN = 0;
  Object.keys(D.SUMMARIES || {}).filter(k => k.startsWith("spch100.")).forEach(k =>
    (D.SUMMARIES[k].checks || []).forEach(c => {
      if (!Array.isArray(c.opts) || !Number.isInteger(c.a) || c.opts[c.a] === undefined) return;
      const len = c.opts.map(o => String(o).length), mine = len[c.a];
      const mx = Math.max(...len), mn = Math.min(...len);
      spchChecks++;
      if (mine === mx && len.filter(x => x === mx).length === 1) longestN++;
      if (mine === mn && len.filter(x => x === mn).length === 1) shortestN++;
    }));
  const third = Math.ceil(spchChecks / 3);
  ok(longestN <= third, "SPCH checks: the answer is the unique longest option in " + longestN + " of " + spchChecks +
     " — at most about a third (" + third + ") may be, or the checks can be passed by picking the longest option");
  ok(shortestN <= third, "SPCH checks: the answer is the unique shortest option in " + shortestN + " of " + spchChecks +
     " — at most about a third (" + third + ") may be");
  console.log("SPCH check options: answer unique longest in " + longestN + " of " + spchChecks + " (" +
    (100 * longestN / Math.max(1, spchChecks)).toFixed(1) + "%), unique shortest in " + shortestN + " (" +
    (100 * shortestN / Math.max(1, spchChecks)).toFixed(1) + "%); bound " + third);

  // ---- who the lessons say said it (T-037 review round 1) ----
  // A lesson that names a teacher, a channel or a person has to be able to show
  // where that name came from. data/storytelling/candidates.jsonl carries, for
  // every installed video, `credits`: each name with the forms the lessons use
  // (aka) and a source — the logged title, a quote from the stored transcript,
  // a logged WebSearch (query plus the sentence of the result that says it), or
  // another lesson whose video carries the name. The failure this exists for:
  // a lesson credited to "Rachel's English" with nothing anywhere saying so.
  //   * every credited name (any video) found in a lesson must be credited for
  //     THAT lesson's video — a known name cannot drift onto the wrong video;
  //   * "Firstname Surname" spans that match no credit at all fail too, so a
  //     brand-new unlogged person cannot slip in (a bare unknown surname can;
  //     the first-name list is the heuristic's whole reach);
  //   * every credit's source is checked: quotes are looked up, references
  //     resolved, WebSearch evidence must be present.
  const candRows = fs.readFileSync(path.join(ROOT, "data/storytelling/candidates.jsonl"), "utf8")
    .split("\n").filter(Boolean).map(l => JSON.parse(l));
  const installedById = {};
  candRows.forEach(c => { if (c.status === "installed") installedById[c.id] = c; });
  const creditAliases = [];
  Object.values(installedById).forEach(c => (c.credits || []).forEach(cr =>
    [cr.name].concat(cr.aka || []).forEach(a => creditAliases.push({ a, name: cr.name }))));
  const seenAlias = new Set();
  const aliasList = creditAliases.filter(x => !seenAlias.has(x.a + "\u0000" + x.name) && seenAlias.add(x.a + "\u0000" + x.name))
    .sort((x, y) => y.a.length - x.a.length);
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const aliasRe = aliasList.map(x => ({ name: x.name, a: x.a, re: new RegExp("(?<![\\w'’-])" + reEsc(x.a) + "(?![\\w-])", "g") }));
  const FIRST_NAMES = new Set(("Aaron Abigail Adam Al Alan Alex Alexander Alexandra Alfred Ali Alice Alison Allen Allison Amanda Amy Andrea " +
    "Andrew Andy Angela Ann Anna Anne April Ashley Austin Barack Barbara Ben Benjamin Beth Bill Bob Brad Brandon Brendan Brian " +
    "Bruce Carl Carlos Carol Caroline Catherine Celeste Charles Charlie Cheri Chip Chris Christine Christopher Claire Cole Colin " +
    "Craig Dan Daniel Danielle Dave David Deborah Derek Diana Donald Doug Edward Eddie Elizabeth Ellen Emily Emma Eric Florence " +
    "Frank Gad Gary George Grace Greg Hannah Harry Heather Helen Henry Ira Jack Jackie James Jane Janet Jason Jeff Jefferson Jen " +
    "Jennifer Jenny Jerry Jessica Jill Jim Joan Joe John Johnnie Johnny Jon Jonah Jonathan Jordan Joseph Josh Judy Julia Julian " +
    "Justin Karen Kate Katherine Kathy Keith Kelly Ken Kevin Kim Kindra Kio Kirsty Kristen Kurt Larry Laura Lauren LeeAnn Leslie " +
    "Linda Lisa Liz Lucy Madeleine Marc Marco Maria Marianna Marie Mark Marques Martin Mary Matt Matthew Maya Mel Melissa Michael " +
    "Michelle Mike Miriam Modupe Monica Naomi Nancy Natalia Neil Nick Nicole Norm Oliver Paddy Pat Patricia Patrick Patton Paul " +
    "Pete Peter Phil Philip Philipp Rachel Randy Rebecca Rene Riaz Ric Richard Rick Rob Robert Rodney Roger Ron Ronald Ryan Safwat " +
    "Sam Samir Samuel Sandra Sarah Scott Sean Seth Simon Sofia Stephen Steve Steven Susan Tamsen Ted Thomas Tim Tina Todd Tom Tony " +
    "Tracey Vanessa Viola Vinh William").split(/\s+/));
  const firstRe = /(?<![\w'’-])([A-Z][a-z]+)\s+([A-Z][a-zA-Z'’-]+)/g;
  const lower = s => (s || "").toLowerCase().replace(/\s+/g, " ");
  let creditsChecked = 0, namesChecked = 0;
  SPCH.units.forEach((u, ui) => u.lessons.forEach((l, li) => {
    const k = "spch100." + ui + "." + li, c = installedById[l.v];
    ok(!!c, k + ": " + l.v + " is logged as installed in data/storytelling/candidates.jsonl");
    if (!c) return;
    const credited = new Set((c.credits || []).map(x => x.name).concat(c.channel ? [c.channel] : []));
    const d = (D.DRILLS || {})[k] || {}, s = (D.SUMMARIES || {})[k] || {};
    const text = [l.t, d.mechanic, d.check, d.drill && d.drill.do, s.takeaway, s.worked, s.watch]
      .concat(d.rules || [], (s.beats || []).map(b => b.t + ". " + b.d),
        (s.checks || []).map(q => [q.q].concat(q.opts || [], [q.expl]).join(" | ")))
      .filter(Boolean).join("\n").replace(/<\/?(em|strong)>/g, "");
    const covered = new Uint8Array(text.length);
    aliasRe.forEach(x => {
      x.re.lastIndex = 0; let m;
      while ((m = x.re.exec(text))) {
        let hit = false; for (let i = m.index; i < m.index + m[0].length; i++) if (covered[i]) { hit = true; break; }
        if (hit) continue;
        covered.fill(1, m.index, m.index + m[0].length);
        namesChecked++;
        ok(credited.has(x.name), k + ": names '" + x.a + "' (" + x.name + "), which is not credited for " + l.v +
          " in candidates.jsonl — log where the name comes from, or take it out of the lesson");
      }
    });
    let m; firstRe.lastIndex = 0;
    while ((m = firstRe.exec(text))) {
      if (FIRST_NAMES.has(m[1])) {
        let hit = false; for (let i = m.index; i < m.index + m[0].length; i++) if (covered[i]) { hit = true; break; }
        ok(hit, k + ": names '" + m[0] + "', who is credited nowhere in candidates.jsonl — log the name with its source for " + l.v);
      }
      firstRe.lastIndex = m.index + m[1].length;
    }
    const tp = path.join(ROOT, "data/storytelling/transcripts", l.v + ".txt");
    const tx = lower(fs.existsSync(tp) ? fs.readFileSync(tp, "utf8") : "");
    (c.credits || []).forEach(cr => {
      creditsChecked++;
      const tag = k + " credit '" + cr.name + "'";
      if (cr.src === "title") ok(!!cr.quote && lower(c.title).includes(lower(cr.quote)), tag + ": its quote is in the logged title");
      else if (cr.src === "transcript") ok(!!cr.quote && tx.includes(lower(cr.quote)), tag + ": its quote is in the stored transcript");
      else if (cr.src === "websearch") ok(!!cr.query && !!cr.evidence && cr.evidence.length > 20, tag + ": logs the WebSearch query and the sentence that supports it");
      else if (cr.src === "lesson") {
        const ref = (cr.ref || "").split("."), rl = SPCH.units[+ref[1]] && SPCH.units[+ref[1]].lessons[+ref[2]];
        const rc = rl && installedById[rl.v];
        ok(!!rc && (rc.credits || []).some(x => x.name === cr.name && x.src !== "lesson"),
           tag + ": the lesson it refers to (" + cr.ref + ") carries the name with its own source");
      } else ok(false, tag + ": has a source (title, transcript, websearch or lesson)");
    });
    // The uploading channel, where one is logged, carries its own source: the
    // video naming itself in the stored transcript ("welcome back to English
    // with Lucy"), or a logged WebSearch and the sentence of the result that
    // names it. A row with no channel says why in channel_source.note.
    const cs = c.channel_source || {};
    ok(c.channel ? (cs.src === "transcript" ? !!cs.quote && tx.includes(lower(cs.quote))
                    : cs.src === "websearch" && !!cs.query && !!cs.evidence && cs.evidence.length > 20)
                 : !!cs.note,
       k + ": the channel " + (c.channel ? "'" + c.channel + "' has the transcript quote or WebSearch evidence that names it"
                                         : "is not logged, and channel_source.note says why"));
  }));
  console.log("SPCH attributions: " + namesChecked + " names in lessons, " + creditsChecked + " credits with sources checked");
}

D.COURSES.forEach(c => {
  ok(!!c.practice && /^https:\/\//.test(c.practice.url), c.code + ": has an https practice source");
  ok(!!c.practice && c.practice.label && c.practice.label.length > 8, c.code + ": practice source says what to do");
});

// ---------- T-045: when each problem set and lab unlocks ----------
// Every pset and lab names the lecture that prepares for it (`after`), and
// Problems lists it as due once that lecture is cleared. A key that resolves
// to nothing would never unlock — the item would sit in "Coming up" for three
// years and nothing would say why — so each must be a real lesson. A lab also
// waits for its phase, so its `after` lecture must be scheduled in that phase
// or earlier: one the plan reaches only in a later phase would quietly move
// the lab out of the phase it is listed under. The plan date is the app's
// own (planDateOf, through the test hook, with app.js run in a bare VM whose
// boot never fires); the phase of that date is worked out here from the
// study index, with the week thresholds of currentPhase() restated.
let t45Items = 0;
let APP_T = null;                        // the app's test hook, kept for T-055's tiles below
{
  const store = {};
  const app = { console, Date, Math, JSON, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem() {} },
    location: { hash: "#/__test", href: "file:///verify-content" }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {}, navigator: { userAgent: "" },
    document: { readyState: "loading", addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      documentElement: { setAttribute() {}, dataset: {}, style: { setProperty() {} } }, createElement: () => ({ style: {} }) } };
  app.window = app; vm.createContext(app);
  const html = fs.readFileSync(path.join(ROOT, "platform/index.html"), "utf8");
  (html.match(/<script[^>]+src="(?!https?:)[^"]+"/g) || []).map(m => /src="([^"?]+)/.exec(m)[1])
    .forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, "platform", f), "utf8"), app, { filename: f }));
  const T = app.__brickfordTest;
  APP_T = T;
  ok(!!T && typeof T.planDateOf === "function", "T-045: app.js loads in a bare VM and exposes planDateOf");
  const phaseOf = iso => { const w = Math.floor(T.studyIndex(iso) / 6) + 1; return w > 78 ? 3 : w > 26 ? 2 : w > 2 ? 1 : 0; };
  const items = D.LABS.map(l => ({ id: l.id, after: l.after, phase: l.phase, lab: true }))
    .concat(...D.PSETS.map(g => g.items.map(i => ({ id: i.id, after: i.after }))));
  items.forEach(it => {
    t45Items++;
    ok(typeof it.after === "string" && lessonKeys.has(it.after), "T-045 " + it.id + ": after \"" + it.after + "\" is a real lesson");
    if (it.lab && T && lessonKeys.has(it.after)) {
      const d = T.planDateOf(it.after);
      ok(!!d && phaseOf(d) <= it.phase, "T-045 lab " + it.id + " (phase " + it.phase + "): its after lecture " + it.after +
        " is scheduled " + d + ", phase " + (d ? phaseOf(d) : "none") + " — in its phase or earlier");
    }
  });
}

// T-055: every Sunday-revision week the Library links must have its PDF in
// revision/ at the repo root, and every PDF there must be linked. A missing
// file would be a tile that opens a 404.
// T-056 r2: the tiles are no longer a table in app.js (it held the old
// start's dates); they are revisionTiles(), read here through the test hook.
// Each tile's range must be the owner's revision week ("Keep Sunday": week 1
// 16-23 Oct, then Sun-Fri, each revised the Sunday after), written out here,
// and its lecture count the distinct lectures the plan as drawn puts on those
// days, counted here from scheduledFor on an empty state, as
// tools/revision-pdf.js counts them for the PDF.
{
  const tiles = APP_T && typeof APP_T.revisionTiles === "function" ? APP_T.revisionTiles() : null;
  ok(!!tiles && tiles.length > 0, "T-055 the Library's revision tiles are read from the app (revisionTiles)");
  const weeks = (tiles || []).map(t => [t.n]);
  const OWNER = [["2026-10-16", "2026-10-23", "2026-10-25"], ["2026-10-25", "2026-10-30", "2026-11-01"], ["2026-11-01", "2026-11-06", "2026-11-08"],
    ["2026-11-08", "2026-11-13", "2026-11-15"], ["2026-11-15", "2026-11-20", "2026-11-22"], ["2026-11-22", "2026-11-27", "2026-11-29"]];
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const sh = iso => Number(iso.slice(8)) + " " + mon[Number(iso.slice(5, 7)) - 1];
  const rangeOf = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? String(Number(a.slice(8))) : sh(a)) + "\u2013" + sh(b);
  ok(!!tiles && tiles.length === OWNER.length, "T-056 r2 one revision tile per week 1-" + OWNER.length + " (" + (tiles || []).length + ")");
  (tiles || []).forEach((t, i) => {
    const o = OWNER[i] || [];
    const keys = new Set();
    for (let d = new Date(o[0] + "T00:00:00Z"); o[1] && d.toISOString().slice(0, 10) <= o[1]; d.setUTCDate(d.getUTCDate() + 1))
      APP_T.scheduledFor(d.toISOString().slice(0, 10)).forEach(it => { if (!it.pseudo) keys.add(it.cid + "." + it.ui + "." + it.li); });
    ok(t.n === i + 1 && t.from === o[0] && t.to === o[1] && t.sun === o[2] && t.dates === rangeOf(o[0], o[1]) &&
        t.lectures === keys.size && keys.size > 0 && t.href === "../revision/week-" + String(i + 1).padStart(2, "0") + ".pdf",
      "T-056 r2 revision tile " + (i + 1) + " is " + rangeOf(o[0] || "", o[1] || "") + " (revised " + o[2] + "), " + keys.size + " lectures: got " +
        JSON.stringify({ n: t.n, from: t.from, to: t.to, sun: t.sun, dates: t.dates, lectures: t.lectures }));
  });
  const dir = path.join(ROOT_T055, "revision");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^week-\d\d\.pdf$/.test(f)).sort() : [];
  for (const [n] of weeks) {
    const f = "week-" + String(n).padStart(2, "0") + ".pdf";
    const fp = path.join(dir, f);
    ok(fs.existsSync(fp) && fs.readFileSync(fp).slice(0, 5).toString() === "%PDF-", "T-055 revision/" + f + " exists and is a PDF");
  }
  ok(files.length === weeks.length, "T-055 every revision PDF is linked (" + files.length + " files, " + weeks.length + " linked)");
}

// ---------- T-067: Plan v2 — the prerequisite map, the flags, the ledger ----------
// The v2 scheduler (app.js planV2, ported in app/lib/engine) schedules a lecture only
// after everything DAR.PREREQ says it needs. Every way that map can be wrong is silent
// in the browser: a `needs` key that resolves to nothing is never met, so the lecture
// (and everything after it) is never scheduled; a cycle does the same to every lecture
// on it; a core lecture that needs an optional or video-less one waits for something
// that is never scheduled. And keys are positional, so a lesson inserted rather than
// appended re-points the owner's progress: the ledger pins every key to its video, as
// SPCH 100's does, and only ever grows.
const PRE = D.PREREQ || {};
const preJSON = JSON.parse(fs.readFileSync(path.join(ROOT, "loop/specs/T-067-plan-v2/prerequisites.json"), "utf8"));
const lessonByKey = {};
D.COURSES.forEach(c => (c.units || []).forEach((u, ui) => u.lessons.forEach((l, li) => { lessonByKey[c.id + "." + ui + "." + li] = l; })));
const v2Sched = l => !l.optional && !!(l.v || l.read || l.paper);
let preEdges = 0;
ok(Object.keys(PRE).length > 600, "T-067 DAR.PREREQ is loaded (" + Object.keys(PRE).length + " lectures)");
Object.keys(lessonByKey).forEach(k => ok(!!PRE[k], "T-067 " + k + ": has an entry in DAR.PREREQ (needs and level)"));
Object.keys(PRE).forEach(k => {
  const e = PRE[k], l = lessonByKey[k];
  ok(!!l, "T-067 DAR.PREREQ " + k + ": is a real lesson");
  ok(Array.isArray(e.needs), "T-067 " + k + ": needs is a list");
  ok([1, 2, 3].includes(e.level), "T-067 " + k + ": level is 1, 2 or 3 (" + e.level + ")");
  (e.needs || []).forEach(n => {
    preEdges++;
    ok(!!lessonByKey[n], "T-067 " + k + ": needs " + n + ", which exists");
    ok(n !== k, "T-067 " + k + ": does not need itself");
    if (l && v2Sched(l) && lessonByKey[n]) ok(v2Sched(lessonByKey[n]), "T-067 " + k + " (scheduled) needs " + n + ", which is never scheduled (optional or no video)");
  });
  const j = preJSON[k];
  ok(!!j && JSON.stringify(j.needs) === JSON.stringify(e.needs) && j.level === e.level,
    "T-067 " + k + ": DAR.PREREQ equals loop/specs/T-067-plan-v2/prerequisites.json (the map the plan was computed from)");
  if (l && j) ok(v2Sched(l) === (j.status === "core"), "T-067 " + k + ": scheduled by v2 exactly when the audit marks it core (" + j.status +
    (l.optional ? ", flagged optional" : "") + (l.v || l.read || l.paper ? "" : ", no video") + ")");
});
let preCycle = null;
(function acyclicPrereq() {
  const state = {};
  let cycle = null;
  const visit = (k, stack) => {
    if (cycle || state[k] === 2) return;
    if (state[k] === 1) { cycle = stack.slice(stack.indexOf(k)).concat(k).join(" -> "); return; }
    state[k] = 1;
    ((PRE[k] || {}).needs || []).forEach(n => visit(n, stack.concat(k)));
    state[k] = 2;
  };
  Object.keys(PRE).forEach(k => visit(k, []));
  ok(!cycle, "T-067 the prerequisite map has no cycle" + (cycle ? " (cycle: " + cycle + ")" : ""));
  preCycle = cycle;
})();
// The second pass re-uses the first pass's video, summary and quiz by alias.
Object.keys(lessonByKey).forEach(k => {
  const l = lessonByKey[k];
  if (!l.alias) return;
  const a = lessonByKey[l.alias];
  ok(!!a && !a.alias && a.v === l.v && a.min === l.min, "T-067 " + k + ": alias " + l.alias + " is a real first-pass lecture with the same video and length");
});
// The ledger: every key in every course but SPCH 100 (which has its own) pinned to its video.
const curLedger = JSON.parse(fs.readFileSync(path.join(ROOT, "data/curriculum-ledger.json"), "utf8")).keys;
Object.keys(curLedger).forEach(k => {
  const l = lessonByKey[k];
  ok(!!l && (l.v || null) === curLedger[k], "T-067 ledger: " + k + " still points at " + curLedger[k] +
    (l ? " (it now points at " + (l.v || null) + " — a unit or lesson was inserted, reordered or re-pointed)" : " (the key no longer exists)"));
});
Object.keys(lessonByKey).filter(k => !/^spch/.test(k)).forEach(k =>
  ok(k in curLedger, "T-067 " + k + ": is pinned in data/curriculum-ledger.json (append one line for a new lesson)"));
console.log("T-067 Plan v2: " + Object.keys(PRE).length + " lectures in the map, " + preEdges + " edges, " + (preCycle ? "a CYCLE (" + preCycle + ")" : "no cycle") + "; " +
  Object.keys(curLedger).length + " keys in the curriculum ledger; " + Object.keys(lessonByKey).filter(k => lessonByKey[k].optional).length + " optional");

// ---------- T-067 step 3: practice items (DAR.PRACTICE) ----------
// docs/CONTENT-STANDARD.md, "Practice items". Every way an item can be wrong
// fails quietly in the browser, as the summaries do: an unknown key is a
// lecture with no Practice block, a wrong `num` marks a right answer wrong and
// sends it to Recall for months. So: the shape, every key real, every numeric
// answer recomputed below by a different route than the item states (numeric
// derivatives and integrals, elimination, a grid search, a series), every
// `output` item's reference solution run with python3 and its printed value
// compared, and a coverage ratchet.
const PRACTICE = D.PRACTICE || {};
const PTYPES = ["numeric", "output", "worked", "write"];
// app.js practiceTarget, restated: the item count a lecture's gate asks for.
const pTarget = l => (l && l.solve) || (!(l && l.min) ? 2 : l.min <= 15 ? 1 : l.min <= 35 ? 2 : 3);
const pDot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
const pCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pSarrus = m => m[0][0] * m[1][1] * m[2][2] + m[0][1] * m[1][2] * m[2][0] + m[0][2] * m[1][0] * m[2][1]
  - m[0][2] * m[1][1] * m[2][0] - m[0][0] * m[1][2] * m[2][1] - m[0][1] * m[1][0] * m[2][2];
const pSolve2 = (A, b) => {            // elimination, not Cramer
  const f = A[1][0] / A[0][0], a22 = A[1][1] - f * A[0][1], b2 = b[1] - f * b[0];
  const y = b2 / a22; return [(b[0] - A[0][1] * y) / A[0][0], y];
};
const pD = (f, x, h) => { h = h || 1e-5; return (f(x + h) - f(x - h)) / (2 * h); };
const pD2 = (f, x, h) => { h = h || 1e-4; return (f(x + h) - 2 * f(x) + f(x - h)) / (h * h); };
const pInt = (f, a, b, n) => {         // Simpson, n even
  n = n || 20000; const h = (b - a) / n; let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return s * h / 3;
};
const pRoot = (f, a, b) => { for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if ((f(a) > 0) === (f(m) > 0)) a = m; else b = m; } return (a + b) / 2; };
const pMin = (f, a, b) => { const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a);
  for (let i = 0; i < 300; i++) { if (f(c) < f(d)) b = d; else a = c; c = b - g * (b - a); d = a + g * (b - a); } return (a + b) / 2; };
const pGridMax = (f, a, b, n) => { let m = -Infinity; n = n || 300000; for (let i = 0; i <= n; i++) m = Math.max(m, f(a + (b - a) * i / n)); return m; };
const pCols = cols => cols[0].map((_, i) => cols.map(c => c[i]));   // columns -> a matrix
const pInc = (n, edges) => edges.map(([a, b]) => { const r = new Array(n).fill(0); r[a] = -1; r[b] = 1; return r; });
// T-068 (batch 2): three more independent routes.
// The big formula: a sum over every permutation with its parity, never elimination or cofactors.
const pDetPerm = M => { const n = M.length, out = [];
  const walk = (p, left) => { if (!left.length) { out.push(p); return; } left.forEach((c, i) => walk(p.concat(c), left.slice(0, i).concat(left.slice(i + 1)))); };
  walk([], M.map((_, i) => i));
  return out.reduce((s, p) => { let sg = 1; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (p[i] > p[j]) sg = -sg;
    return s + sg * p.reduce((t, c, r) => t * M[r][c], 1); }, 0); };
// A fitted line by covariance over variance, never the normal equations: [C, D].
const pFit = (ts, ys) => { const mt = ts.reduce((a, b) => a + b) / ts.length, my = ys.reduce((a, b) => a + b) / ys.length;
  const D = pDot(ts.map(t => t - mt), ys.map(y => y - my)) / pDot(ts.map(t => t - mt), ts.map(t => t - mt)); return [my - D * mt, D]; };
// y' = f(x, y) stepped with classical Runge-Kutta, never separated.
const pRK4 = (f, x0, y0, x1, n) => { n = n || 20000; const h = (x1 - x0) / n; let x = x0, y = y0;
  for (let i = 0; i < n; i++) { const k1 = f(x, y), k2 = f(x + h / 2, y + h * k1 / 2), k3 = f(x + h / 2, y + h * k2 / 2), k4 = f(x + h, y + h * k3);
    y += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6; x += h; } return y; };
// The point of the line through a nearest to b, by minimising the squared distance (no a.b/a.a).
const pNear = (a, b) => { const d2 = t => b.reduce((s, x, i) => s + (x - t * a[i]) ** 2, 0); const t = pMin(d2, -100, 100); return { t, p: a.map(x => t * x), d2: d2(t) }; };
const expectedPractice = {
  "math110.0.0/p1": [2, -3].map((x, i) => x + [-5, 4][i])[1],
  "math110.0.0/p2": [3, -1].map(x => -2 * x).map((x, i) => x + [1, 5][i])[0],
  "math110.0.1/p1": (function () { const a = -6 / 2, b = 3 / -1; return a === b ? a : NaN; })(),
  "math110.0.1/p2": pSolve2([[1, 1], [1, -1]], [7, 4])[0],
  "math110.0.2/p1": Math.round(-Math.sin(-Math.PI / 2)),                        // R(-90deg), entry (1,2) = -sin
  "math110.0.2/p2": matmul([[2, -1], [1, 3]], [[3], [2]])[1][0],
  "math110.0.3/p1": matmul([[1, 1], [0, 1]], [[0, -1], [1, 0]])[1][1],
  "math110.0.3/p2": matmul([[1, 2], [0, 1]], matmul([[2, 0], [0, 1]], [[1], [1]]))[0][0],
  "math110.0.4/p1": Math.round(-Math.sin(Math.PI / 2)),                          // Rz(90deg), entry (1,2)
  "math110.0.4/p2": matmul(pCols([[1, 0, 2], [0, 1, 0], [1, 1, 1]]), [[2], [1], [-1]])[2][0],
  "math110.0.5/p1": det2([[4, 0], [0, -3]]),
  "math110.0.5/p2": det2([[2, 6], [1, 3]]),
  "math110.0.5/p3": 2 * Math.abs(det2([[5, 0], [0, 1]])),
  "math110.0.6/p1": rank([[1, 2, 3], [2, 4, 6], [3, 6, 9]]),
  "math110.0.6/p2": (function () { const r1 = [1, 0, 2, 0, 1, 3], r2 = [0, 1, 1, 4, 0, 2];
                      return 6 - rank([r1, r2, r1.map((x, i) => x + r2[i]), r1.map((x, i) => x - r2[i])]); })(),
  "math110.0.7/p1": [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]].length,   // R^5 -> R^3: one row per output
  "math110.0.7/p2": matmul([[3, -2]], [[4], [5]])[0][0],
  "math110.0.8/p1": pDot([2, -1, 3], [4, 5, -1]),
  "math110.0.8/p2": Math.hypot(3, 4) * Math.cos(Math.atan2(4, 3) - Math.atan2(0.8, 0.6)),
  "math110.0.8/p3": "" + pDot([1, 2, 3], [4, -5, 6]),
  "math110.0.9/p1": det2(pCols([[4, 1], [-1, 2]])),
  "math110.0.9/p2": (function () { const p = [[0, 0], [2, 3], [7, 4], [5, 1]];   // shoelace on the parallelogram
                      let s = 0; for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; })(),
  "math110.0.10/p1": 3 * 5 * Math.sin(Math.PI / 2),
  "math110.0.10/p2": pCross([1, 0, 0], [0, 2, 0])[2],
  "math110.0.10/p3": pSarrus([[1, 1, 0], [0, 2, 1], [0, 0, 3]]),
  "math110.0.11/p1": pSolve2([[2, 1], [1, 3]], [7, 11])[0],
  "math110.0.11/p2": pSolve2([[2, 1], [1, 3]], [7, 11])[1],
  "math110.0.12/p1": [1, 2].map((x, i) => 2 * x + 1 * [3, -1][i])[1],
  "math110.0.12/p2": pSolve2([[1, 3], [2, -1]], [7, 0])[0],
  "math110.0.13/p1": Math.max.apply(null, eig2([[5, 2], [0, -1]])),
  "math110.0.13/p2": Math.min.apply(null, eig2([[4, 1], [2, 3]])),
  "math110.0.14/p1": Math.max.apply(null, eig2([[6, 2], [2, 3]])),
  "math110.0.14/p2": Math.max.apply(null, eig2([[1, 4], [2, -1]])),
  "math110.0.15/p1": (function () { const Dm = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => (j === i + 1 ? j : 0)));
                       return matmul(Dm, [[0], [7], [-1], [2]])[2][0]; })(),
  "math110.0.15/p2": pD2(x => 4 * x ** 3 + 3 * x * x, 0),   // the coefficient of x in f' is f''(0)
  "math110.0.15/p3": "[" + [8, -2, 5, 3].slice(1).map((c, i) => (i + 1) * c).join(", ") + "]",
  // T-084: math110.1.7. p1 solves the pivot columns by their normal equations (not back substitution) and checks the residual;
  // p2 finds where det([A | b]) vanishes (it is linear in b3); p3 solves the two equations with x2, x4 fixed.
  "math110.1.7/p1": (function () { const A = [[1, 2, 1, 3], [2, 4, 4, 8], [3, 6, 5, 11]], b = [2, 10, 12], C = A.map(r => [r[0], r[2]]);
                      const AtA = [0, 1].map(i => [0, 1].map(j => pDot(C.map(r => r[i]), C.map(r => r[j])))), Atb = [0, 1].map(i => pDot(C.map(r => r[i]), b));
                      const x = pSolve2(AtA, Atb); return C.every((r, i) => Math.abs(r[0] * x[0] + r[1] * x[1] - b[i]) < 1e-9) ? x[0] : NaN; })(),
  "math110.1.7/p2": (function () { const d = t => pDetPerm([[1, 1, 2], [2, 3, 5], [3, 4, t]]); return -d(0) / (d(1) - d(0)); })(),
  "math110.1.7/p3": pSolve2([[1, 1], [2, 3]], [3 - 2 * 1, 8 - 4 * 1 - 3])[0],
  "math110.1.8/p1": 5 - rank([[1, 2, 0, 1, 1], [2, 4, 1, 3, 0], [3, 6, 1, 4, 1]]),
  "math110.1.8/p2": rank(pCols([[1, 0, 1], [0, 1, 1], [1, 1, 2]])),
  "math110.1.9/p1": (function () { const r = [[1, 0, 2, 0, 1, 1, 0], [0, 1, 1, 0, 0, 2, 1], [0, 0, 0, 1, 3, 1, 1]];
                      const A = r.concat([r[0].map((x, i) => x + r[1][i]), r[1].map((x, i) => x - r[2][i])]); return A.length - rank(A); })(),
  "math110.1.9/p2": (function () { const r = [[1, 0, 2, 0, 1, 1, 0], [0, 1, 1, 0, 0, 2, 1], [0, 0, 0, 1, 3, 1, 1]];
                      const A = r.concat([r[0].map((x, i) => x + r[1][i]), r[1].map((x, i) => x - r[2][i])]); return A[0].length - rank(A); })(),
  "math110.1.9/p3": (function () { const E = (i, j) => { const m = new Array(9).fill(0); m[3 * i + j] = 1; return m; }, out = [];
                      for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) { out.push(E(i, j)); out.push(E(i, j).map((x, t) => x + E(j, i)[t])); }
                      return rank(out); })(),
  "math110.1.10/p1": matmul([[1], [2], [3]], [[4, -1]])[2][0],
  "math110.1.10/p2": 5 - rank([[1, 1, 1, 1, 1]]),
  "math110.1.11/p1": (function () { const A = pInc(6, [[0, 3], [0, 4], [0, 5], [1, 3], [1, 4], [1, 5], [2, 3], [2, 4], [2, 5]]); return A.length - rank(A); })(),   // K(3,3)
  "math110.1.11/p2": rank(pInc(6, [[0, 3], [0, 4], [0, 5], [1, 3], [1, 4], [1, 5], [2, 3], [2, 4], [2, 5]])),
  "math110.1.12/p1": (function () { const U = [[1, 0], [0, 1], [1, 1], [2, 3]];
                       return rank(U.map(r => r.concat(r)).concat(U.map(r => r.concat([0, 0])))); })(),
  "math110.1.12/p2": rank([[1, 0, 0, 1, 1], [0, 1, 0, 1, 0], [0, 0, 1, 0, 1]]),
  "math110.1.13/p1": pDot([0, 1, 3], [0, 1, 3]),
  "math110.1.13/p2": (function () { const c1 = [1, 1, 1], c2 = [0, 1, 3]; return pDot(c1, c1) * pDot(c2, c2) - pDot(c1, c2) ** 2; })(),   // Gram determinant
  "math120.0.0/p1": pD(x => pInt(t => 3 * t * t, 0, x, 200), 2),
  "math120.0.0/p2": pInt(r => 2 * Math.PI * r, 0, 3),
  "math120.0.1/p1": pD(t => t * t, 4),
  "math120.0.1/p2": pD(t => t * t + t, 3),
  "math120.0.2/p1": pD(x => x ** 4, 3),
  "math120.0.2/p2": pD(Math.cos, Math.PI / 2),
  "math120.0.3/p1": pD(x => (3 * x + 1) ** 2, 1),
  "math120.0.3/p2": pD(x => x * x * Math.sin(x), Math.PI),
  "math120.0.4/p1": pD(t => 16 ** t, 0) / pD(t => 2 ** t, 0),
  "math120.0.5/p1": pD(x => Math.sqrt(13 - x * x), 2),
  "math120.0.5/p2": pD(x => 6 / x, 2),
  "math120.0.6/p1": (function () { const x = 3 + 1e-7; return (x * x - 9) / (x - 3); })(),
  "math120.0.6/p2": Math.sin(3e-7) / 1e-7,
  "math120.0.7/p1": pInt(t => t * (10 - t), 0, 6),
  "math120.0.7/p2": pInt(t => 6 - 2 * t, 0, 5),
  "math120.0.8/p1": pInt(Math.sin, 0, Math.PI) / Math.PI,
  "math120.0.9/p1": pD2(x => x ** 4, 2),
  "math120.0.10/p1": Math.exp(0) + pD(Math.exp, 0) * 0.2 + pD2(Math.exp, 0) * 0.04 / 2,
  "math120.0.10/p2": Math.sqrt(4) + pD(Math.sqrt, 4) * 0.1 + pD2(Math.sqrt, 4) * 0.01 / 2,
  "math120.0.11/p1": pD(x => x ** 3, 2),
  "math120.1.7/p1": 1 + pD(x => Math.sqrt(1 + x), 0) * 0.06,
  "math120.1.7/p2": 1 + pD(Math.exp, 0) * 0.1 + pD2(Math.exp, 0) * 0.01 / 2,
  "math120.1.7/p3": pD(x => Math.exp(2 * x) * (1 + x) ** 3, 0),
  "math120.1.8/p1": (function () { const f = x => x ** 3 - 12 * x; return f(pRoot(x => pD(f, x), 0.5, 10)); })(),
  "math120.1.8/p2": pRoot(x => pD2(y => y ** 3 - 6 * y * y + 1, x), -10, 10.3),
  "math120.1.8/p3": pGridMax(x => x / (x * x + 1), -20, 20),
  "math120.1.9/p1": (function () { const f = x => x + 4 / x; return f(pMin(f, 0.01, 50)); })(),
  "math120.1.9/p2": pGridMax(x => x * Math.exp(-x), 0, 30),
  "math120.1.9/p3": pGridMax(x => x ** 3 - 3 * x, 0, 3),
  "math120.1.10/p1": (function () { const x = pMin(s => s * s + 4 * s * (32 / (s * s)), 0.5, 20); return 32 / (x * x); })(),
  "math120.1.10/p2": (function () { const f = x => (x / 4) ** 2 + ((12 - x) / 4) ** 2; return f(pMin(f, 0, 12)); })(),
  "math120.1.10/p3": -pD(t => Math.sqrt(100 - (6 + 2 * t) ** 2), 0),
  "math120.1.11/p1": (function () { const f = x => x * x - 10; return 3 - f(3) / pD(f, 3); })(),
  "math120.1.11/p2": (function () { const h = V => Math.cbrt(12 * V / Math.PI), V6 = Math.PI * 216 / 12; return pD(t => h(V6 + 3 * t), 0); })(),
  "math120.1.11/p3": (function () { const f = x => x ** 3 - 2; let x = 1; for (let i = 0; i < 2; i++) x = x - f(x) / pD(f, x); return x; })(),
  // T-084: math120.1.5. p1 and p2 by numeric derivatives (no ln a, no log rule); p3 by evaluating the power itself.
  "math120.1.5/p1": pD(x => 3 ** x, 0),
  "math120.1.5/p2": pD(x => x ** x, 2),
  "math120.1.5/p3": (1 + 2 / 1e7) ** 1e7,
  "math120.1.12/p1": pRoot(c => pD(x => x ** 3, c) - (27 - 0) / 3, 0.001, 3),
  "math120.1.12/p2": 5 + pInt(() => 2, 1, 4),
  // T-068, batch 2: the lectures Plan v2 schedules 7 to 20 Dec.
  "math110.1.14/p1": pNear([1, 1, 2], [5, 1, 6]).t,
  "math110.1.14/p2": pNear([1, 2, 2], [0, 0, 1]).p[1],                         // column 3 of P is P e3
  "math110.1.14/p3": (function () { const n = pCross([1, 1, 0], [0, 1, 1]), b = [1, 2, 3], k = pDot(b, n) / pDot(n, n);   // b minus its normal part
                       return b[1] - k * n[1]; })(),
  "math110.1.15/p1": pFit([0, 1, 2], [0, 1, 5])[1],
  "math110.1.15/p2": pNear([1, 1, 1], [3, 1, 2]).d2,
  "math110.1.15/p3": pFit([-1, 0, 1], [1, 1, 4])[0],
  "math110.1.16/p1": (function () { const b = [1, 2, 3, 6]; return b[3] - pNear([1, 1, 1, 1], b).p[3]; })(),
  "math110.1.16/p2": (function () { const q1 = [1, 1, 1, 1].map(x => x / 2), q2 = [1, -1, 1, -1].map(x => x / 2), b = [3, 1, 4, 2];   // the full normal equations, solved
                       return pSolve2([[pDot(q1, q1), pDot(q1, q2)], [pDot(q2, q1), pDot(q2, q2)]], [pDot(q1, b), pDot(q2, b)])[1]; })(),
  "math110.1.16/p3": (function () { const n = pCross([1, 1, 0], [1, 0, 1]), c = [0, 1, 1];   // in 3D, C is c's part along the normal of span(a, b)
                       return pDot(c, n) / pDot(n, n) * n[0]; })(),
  "math110.1.17/p1": (function () { const M = [[2, 1, 0], [0, 1, 1], [0, 0, 1]]; return pSarrus(M) === 2 ? pSarrus(M.map(r => r.map(x => 3 * x))) : NaN; })(),
  "math110.1.17/p2": pDetPerm([[2, 1, 3], [4, 5, 7], [-2, 2, 1]]),
  "math110.1.17/p3": (function () { const M = [[2, 1, 0, 0], [1, 2, 0, 0], [0, 0, 1, 1], [0, 0, 0, 1]];
                       return pDetPerm(M) === 3 ? pDetPerm(M.map(r => r.map(x => 2 * x))) : NaN; })(),
  "math110.1.18/p1": (function () { const A = a12 => [[2, a12, 3], [0, 4, 5], [1, -1, 2]]; return pSarrus(A(1)) - pSarrus(A(0)); })(),   // det is linear in a12; C12 is its coefficient
  "math110.1.18/p2": pDetPerm([0, 1, 2, 3, 4].map(i => [0, 1, 2, 3, 4].map(j => (i === j ? 2 : Math.abs(i - j) === 1 ? 1 : 0)))),
  "math110.1.18/p3": pDetPerm([[1, 2, 3], [5, 0, 0], [2, 1, 4]]),
  "math120.1.13/p1": 5 + pD(Math.cbrt, 125) * 0.3,
  "math120.1.13/p2": pInt(x => x * x * (x ** 3 + 1) ** 4, 0, 1),
  "math120.1.13/p3": pInt(x => Math.log(x) ** 2 / x, 1, Math.E ** 2),
  "math120.1.14/p1": pRK4((x, y) => 2 * x * y, 0, 2, 1),
  "math120.1.14/p2": pRK4((x, y) => 3 * y / x, 1, 2, 2),
  "math120.1.14/p3": pRK4((x, y) => y * y, 0, 1, 0.5),
  "math120.1.15/p1": (function () { let s = 0; for (let i = 1; i <= 4; i++) s += 0.5 * (0.5 * i) ** 2; return s; })(),
  "math120.1.15/p2": (function () { const n = 100000, h = 2 / n; let s = 0; for (let i = 0; i < n; i++) s += h * ((i + 0.5) * h) ** 3; return s; })(),   // midpoint sum
  "math120.1.15/p3": pInt(x => 2 * x, 0, 4),
  "math120.1.16/p1": pInt(Math.sqrt, 1, 4),
  "math120.1.16/p2": pInt(x => x * (x * x + 1) ** 3, 0, 1),
  "math120.1.16/p3": pInt(t => t * t - 4 * t + 3, 0, 4),
  "math120.1.17/p1": pD(x => pInt(t => Math.sqrt(1 + t ** 3), 0, x), 2),
  "math120.1.17/p2": pInt(x => 1 / (1 + x), 0, 3) / 3,
  "math120.1.17/p3": pD(x => pInt(t => Math.sqrt(t * t + 16), x, 3), 0),
  "math130.0.11/p1": pInt(() => 1 / (6 - 2), 3, 4.5),
  "math130.0.11/p2": (function () { const f = () => 1 / 4, m = pInt(x => x * f(x), 0, 4); return pInt(x => (x - m) ** 2 * f(x), 0, 4); })(),   // the definition, not E(X^2) - (EX)^2
  "math130.0.11/p3": (function () { const f = x => 3 * x * x, m = pInt(x => x * f(x), 0, 1); return pInt(x => (x - m) ** 2 * f(x), 0, 1); })(),
  "phys100.0.0/p1": 145000 * 12 * 2.54 / 100 / 1000,                            // feet to inches to centimetres
  "phys100.0.1/p1": (935 - 924) / 10,                                           // in millimetres, then centimetres
  "phys100.0.1/p2": Math.sqrt(9 ** 3) / 9,                                      // M grows as S^3, d as the root of M, l as S
  "phys100.0.1/p3": (2 * Math.PI * Math.sqrt(2 / 9.8)) / (2 * Math.PI * Math.sqrt(0.5 / 9.8)),   // the full period formula
  "math130.0.10/p1": (function () { let s = 0, t = 1; for (let k = 0; k < 60; k++) { s += t; t *= 2 / (k + 1); } return 1 / s; })(),   // 1 / sum 2^k/k!
  "math130.0.10/p2": (function () { let pairs = 0; for (let i = 0; i < 30; i++) for (let j = i + 1; j < 30; j++) pairs++; return 1 - Math.exp(-pairs / 365); })(),
  "math130.0.10/p3": (function () { let p = 0.996 ** 500, s = 0; for (let k = 0; k < 500; k++) { p *= (500 - k) / (k + 1) * (0.004 / 0.996); s += p; } return s; })(),   // sum of P(X=k), k >= 1
  // T-091: the eight core maths lectures the T-090 restart puts on 20-25 Dec. Each by a different route than the item:
  // LU multipliers as ratios of leading minors and the forward row of E as the row that kills A's first two columns
  // (not elimination), Cramer by the permutation sum (not two triangular sweeps), permutation matrices counted by
  // brute force over all 0/1 matrices (not 4!), the mirror entry of R^T R, a rank by elimination (not the column
  // relation), a consistent b from the other two rows, null vectors by a cross product of rows (not -F), derivatives
  // and limits numerically (no rules), an implicit curve by root-finding y(x) then differencing, and Monty Hall by
  // enumerating every path (four doors) or by counting 900 equally weighted games (the lazy Monty), Simpson by the
  // conditional law of total probability (rates times case-mix weights, not pooled counts).
  "math110.1.3/p1": det2([[1, 1], [-1, 5]]) / det2([[1, 1], [2, 5]]),
  "math110.1.3/p2": (function () { const A = [[1, 1, 2], [2, 5, 3], [-1, 5, 4]], ef = pSolve2([[A[0][0], A[1][0]], [A[0][1], A[1][1]]], [-A[2][0], -A[2][1]]);
                      return ef[0]; })(),   // row 3 of E is the (e, f, 1) with (e, f, 1) A zero in columns 1 and 2
  "math110.1.3/p3": (function () { const A = [[2, 1, 1], [4, 3, 3], [8, 7, 9]], b = [3, 7, 19]; return pDetPerm(A.map((r, i) => r.map((x, j) => (j === 1 ? b[i] : x)))) / pDetPerm(A); })(),
  "math110.1.4/p1": (function () { let c = 0; for (let m = 0; m < 1 << 16; m++) { const bit = (r, k) => (m >> (4 * r + k)) & 1; let ok1 = true;
                      for (let i = 0; i < 4; i++) { let rs = 0, cs = 0; for (let j = 0; j < 4; j++) { rs += bit(i, j); cs += bit(j, i); } if (rs !== 1 || cs !== 1) ok1 = false; }
                      if (ok1) c++; } return c; })(),
  "math110.1.4/p2": (function () { const R = [[2, 1], [0, 3], [1, -1]]; return matmul(pCols(R), R)[1][0]; })(),   // pCols(R) is R^T; the mirror entry
  "math110.1.5/p1": rank([[1, 1, 1], [0, 1, -1], [2, 0, 4], [1, 3, -1]]),
  "math110.1.5/p2": (function () { const A = [[1, 1, 1], [0, 1, -1], [2, 0, 4], [1, 3, -1]], b = [5, 2, 6, 9];
                      const x = pSolve2([[A[2][0], A[2][1]], [A[3][0], A[3][1]]], [b[2], b[3]]);   // rows 3 and 4, x3 = 0
                      return [0, 1].every(i => Math.abs(A[i][0] * x[0] + A[i][1] * x[1] - b[i]) < 1e-12) ? x[0] : NaN; })(),
  "math110.1.5/p3": (function () { const A = [[1, 1, 1], [0, 1, -1], [2, 0, 4], [1, 3, -1]], n = pCross(A[0], A[1]), v = n.map(x => x * 4 / n[0]);
                      return A.every(r => Math.abs(pDot(r, v)) < 1e-12) ? v[2] : NaN; })(),
  "math110.1.6/p1": 5 - rank([[1, 2, 0, 1, 3], [0, 0, 1, 2, 1], [1, 2, 1, 3, 4]]),
  "math110.1.6/p2": (function () { const A = [[1, 3, 0, 2], [2, 6, 1, 7], [3, 9, 1, 9]];   // x2 = 0, x4 = 1 in the ORIGINAL rows 1 and 2
                      const s = pSolve2([[A[0][0], A[0][2]], [A[1][0], A[1][2]]], [-A[0][3], -A[1][3]]), x = [s[0], 0, s[1], 1];
                      return Math.abs(pDot(A[2], x)) < 1e-12 ? s[1] : NaN; })(),
  "math110.1.6/p3": (function () { const A = [[2, 4, 2, 6], [1, 2, 2, 5], [1, 2, 0, 1]];
                      const s = pSolve2([[A[0][0], A[0][2]], [A[1][0], A[1][2]]], [-A[0][3], -A[1][3]]), x = [s[0], 0, s[1], 1];
                      return Math.abs(pDot(A[2], x)) < 1e-12 ? s[0] : NaN; })(),
  "math120.1.2/p1": pD(x => 3 * Math.sin(x) - 2 * Math.cos(x), Math.PI / 3),
  "math120.1.2/p2": Math.sin(5e-6) / Math.sin(2e-6),
  "math120.1.2/p3": pD(x => Math.sin(x * Math.PI / 180), 0),
  "math120.1.3/p1": pD(x => x * x * Math.sin(x), Math.PI / 2),
  "math120.1.3/p2": pD(x => (x + 1) / (x * x + 1), 1),
  "math120.1.3/p3": pD(t => (1 + t * t) ** 5, 1),
  "math120.1.4/p1": pD(x => -Math.sqrt(25 - x * x), 3),                        // the explicit lower branch
  "math120.1.4/p2": pD(Math.asin, 0.6),
  "math120.1.4/p3": pD(x => pRoot(y => y ** 3 + x * y - 3, 0, 2), 2),            // y(x) by bisection, then differenced
  "math130.0.5/p1": (function () { let w = 0;   // car c, Monty opens goat door m != 1, you switch to s: every path, weighted
                      for (let c = 1; c <= 4; c++) { const ms = [2, 3, 4].filter(d => d !== c);
                        ms.forEach(m => { const ss = [2, 3, 4].filter(d => d !== m); ss.forEach(s => { if (s === c) w += 0.25 / ms.length / ss.length; }); }); }
                      return w; })(),
  "math130.0.5/p2": (function () { let opened2 = 0, won = 0;   // 900 equally weighted games, 300 per car door, played one by one
                      for (let g = 0; g < 900; g++) { const car = 1 + Math.floor(g / 300), i = g % 300;
                        const opens = car === 1 ? (i < 240 ? 2 : 3) : car === 2 ? 3 : 2;
                        if (opens === 2) { opened2++; if (car === 3) won++; } }
                      return won / opened2; })(),
  "math130.0.5/p3": 100 * ((0.9 * 0.8 + 0.45 * 0.2) - (0.95 * 0.2 + 0.5 * 0.8)),   // P(cure | clinic) = sum of rate x P(kind | clinic)
  // T-070: CS50P lectures 3 to 5. Each `out` is derived here in JS, not by re-running the item's program
  // (which the gate also runs with python3): Python's int() rule restated as a regex, shuffle's return value as
  // the language defines it, argv as a list holding the program name, and the bug's fixed points by solving.
  "cs100.0.3/p1": (function () { const xs = ["12", "dog", "-3", "4.5", "0"], isInt = s => /^\s*[-+]?\d+\s*$/.test(s);
                     return xs.filter(isInt).reduce((t, s) => t + Number(s), 0) + " " + xs.filter(s => !isInt(s)).length; })(),
  "cs100.0.4/p1": "None " + ["ace", "two", "three"].length,                     // shuffle works in place and returns None
  "cs100.0.4/p2": "arguments: " + (["count.py"].length - 1),                   // argv[0] is the program's own name
  "cs100.0.5/p1": [1, 2, 0, -2, 5].filter(n => n * (n - 2) === 0).length,       // 2n = n^2 exactly when n(n - 2) = 0
  "cs100.0.5/p2": (function () { let c = 0; for (let n = -1000; n <= 1000; n++) if (n + n === n * n) c++; return c; })(),   // by search, not by factoring
  // T-071: NumPy for beginners. The ring is classified by position, never by replaying the assignments: a cell is
  // inside when it is off every edge; (2, 3) was written last. nbytes = rows * cols * 2 bytes (int16).
  "cs100.1.0/p1": (function () { const R = 4, C = 6, at = (r, c) => (r === 2 && c === 3) ? 5 : (r > 0 && r < R - 1 && c > 0 && c < C - 1) ? 0 : 1;
                     return "(" + R + ", " + C + ") " + (R * C * 2) + " " + at(2, 3) + " " + at(1, 1) + " " + at(0, 3); })(),
  // T-073: PyTorch fundamentals. No product is formed: shapes by the rule (outer dimensions of (3, 2) @ (2, 3) and of
  // (2, 3) @ (3, 2)), each entry as one dot product, and the sum of every entry of A @ B.T as (column sums of A) dot
  // (column sums of B), since sum_ij a_i . b_j = (sum_i a_i) . (sum_j b_j).
  "cs100.1.1/p1": (function () { const A = [[1, 0], [2, 1], [0, 3]], B = [[4, 1], [2, 5], [1, 2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1],
                     colSum = M => [M.reduce((t, r) => t + r[0], 0), M.reduce((t, r) => t + r[1], 0)];
                     return "(" + A.length + ", " + B.length + ") " + dot(A[0], B[0]) + " " + dot(A[2], B[1]) + " " + dot(colSum(A), colSum(B)) +
                       " (" + A[0].length + ", " + B[0].length + ")"; })(),
};
// T-071: numpy is not a dependency and may be missing here. Every `output` item whose code imports numpy has a
// plain-Python restatement with lists below; it is ALWAYS run and must print `out`, and the item's own NumPy code
// is run too whenever numpy is importable. So the check is never skipped, only narrowed to the list version.
// T-073: the same holds for torch (cs100.1.1), which is not a dependency either.
const pListRef = {
  "cs100.1.0/p1": "g = [[1] * 6 for _ in range(4)]\nfor r in range(1, len(g) - 1):\n    for c in range(1, len(g[0]) - 1):\n        g[r][c] = 0\ng[2][3] = 5\nitemsize = 2  # int16\nprint((len(g), len(g[0])), len(g) * len(g[0]) * itemsize, g[2][3], g[1][1], g[0][3])\n",
  "cs100.1.1/p1": "A = [[1, 0], [2, 1], [0, 3]]\nB = [[4, 1], [2, 5], [1, 2]]\nBT = [list(col) for col in zip(*B)]\n" +
    "def matmul(X, Y):\n    assert len(X[0]) == len(Y), 'inner dimensions differ'\n    return [[sum(x * y for x, y in zip(row, col)) for col in zip(*Y)] for row in X]\n" +
    "C = matmul(A, BT)\nD = matmul(BT, A)\nprint((len(C), len(C[0])), C[0][0], C[2][1], sum(sum(r) for r in C), (len(D), len(D[0])))\n",
};
// The libraries an `output` item may import only through a list restatement, and whether each is importable here.
const pLibRe = /^\s*(?:import|from)\s+(numpy|torch)\b/m;
const pLibOf = code => { const m = pLibRe.exec(code || ""); return m ? m[1] : null; };
let pItems = 0, pNums = 0, pRuns = 0;
const pByType = {}, pByCourse = {};
const noTagP = t => !/<[a-zA-Z/]/.test(t || "");
const childP = require("child_process");
const pHasLib = lib => { try { childP.execFileSync("python3", ["-I", "-c", "import " + lib], { timeout: 15000, stdio: "ignore" }); return true; } catch (e) { return false; } };
const pHas = { numpy: pHasLib("numpy"), torch: pHasLib("torch") };
const pPy = src => { try { return childP.execFileSync("python3", ["-I", "-c", src || ""], { timeout: 15000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch (e) { return "(python3 failed: " + String(e.message).split("\n")[0] + ")"; } };
Object.keys(PRACTICE).forEach(k => {
  const items = PRACTICE[k], l = lessonByKey[k];
  ok(lessonKeys.has(k), "T-067 practice " + k + ": keys a lecture that exists");
  ok(Array.isArray(items) && items.length > 0, "T-067 practice " + k + ": is a non-empty list");
  if (!Array.isArray(items)) return;
  // Maths and physics are sized by practiceTarget (the plan); elsewhere the gate asks for min(target, items).
  if (/^(math|phys)/.test(k)) ok(!l || items.length >= pTarget(l), "T-067 practice " + k + ": " + items.length + " item(s), at least the " + pTarget(l) + " practiceTarget asks for");
  const seen = new Set();
  items.forEach((it, i) => {
    const at = "T-067 practice " + k + "/" + (it.id || "#" + i);
    pItems++;
    pByType[it.type] = (pByType[it.type] || 0) + 1;
    const cc = k.split(".")[0]; pByCourse[cc] = pByCourse[cc] || {}; pByCourse[cc][it.type] = (pByCourse[cc][it.type] || 0) + 1;
    ok(/^p\d+$/.test(it.id || "") && !seen.has(it.id), at + ": a unique id p1, p2, ... (its state is stored under it)");
    seen.add(it.id);
    ok(PTYPES.indexOf(it.type) >= 0, at + ": type is one of " + PTYPES.join(", ") + " (" + it.type + ")");
    ok(typeof it.q === "string" && it.q.length > 10, at + ": has a question");
    // q, expl, result, steps, points and model are raw HTML for KaTeX; code is shown escaped.
    [["q", it.q], ["expl", it.expl], ["result", it.result], ["model", it.model]].concat((it.steps || []).map((s, j) => ["step " + j, s]), (it.points || []).map((s, j) => ["point " + j, s]))
      .forEach(([w, t]) => ok(noTagP(t), at + " " + w + ": no bare '<' before a letter or a slash (raw HTML)"));
    if (it.type === "numeric") {
      ok(typeof it.num === "number" && isFinite(it.num), at + ": num is a finite number");
      ok(typeof it.expl === "string" && it.expl.length > 10, at + ": has an explanation that teaches");
    }
    if (it.type === "worked") {
      ok(typeof it.result === "string" && it.result.length > 0, at + ": states its result");
      ok(Array.isArray(it.steps) && it.steps.length >= 2, at + ": has at least two worked steps");
      ok(it.num == null || (typeof it.num === "number" && isFinite(it.num)), at + ": num, when given, is a finite number");
    }
    if (it.type === "write") {
      ok(Array.isArray(it.points) && it.points.length >= 4 && it.points.length <= 6, at + ": has a 4-6 point checklist (" + (it.points || []).length + ")");
      ok(typeof it.model === "string" && it.model.length >= 200, at + ": has a model answer");
    }
    ok(it.tol == null || (typeof it.tol === "number" && it.tol >= 0), at + ": tol, when given, is a non-negative number");
    if (it.type === "output") {
      ok(typeof it.code === "string" && it.code.length > 0 && typeof it.out === "string" && it.out.length > 0, at + ": has reference code and the value it prints");
      const lib = pLibOf(it.code), lref = pListRef[k + "/" + it.id];
      if (lib) ok(typeof lref === "string" && !/numpy|torch/.test(lref), at + ": imports " + lib + ", so it has a plain-Python list restatement in pListRef that imports neither numpy nor torch");
      if (!lib || pHas[lib]) {
        const printed = pPy(it.code); pRuns++;
        ok(printed === String(it.out).trim(), at + ": the reference solution, run with python3, prints " + JSON.stringify(it.out) + " (printed " + JSON.stringify(printed) + ")");
      }
      if (typeof lref === "string") {
        const printed = pPy(lref); pRuns++;
        ok(printed === String(it.out).trim(), at + ": its plain-Python list restatement, run with python3, prints " + JSON.stringify(it.out) + " (printed " + JSON.stringify(printed) + ")");
      }
      const e = expectedPractice[k + "/" + it.id];
      ok(e !== undefined && String(e) === String(it.out).trim(), at + ": out " + JSON.stringify(it.out) + " is recomputed in expectedPractice (" + JSON.stringify(e) + ")");
      if (e !== undefined) pNums++;
    }
    if (typeof it.num === "number") {
      const e = expectedPractice[k + "/" + it.id];
      const tol = Math.max(it.tol != null ? it.tol : 1e-6, 1e-6 * Math.max(1, Math.abs(it.num)));
      ok(typeof e === "number" && isFinite(e) && Math.abs(e - it.num) <= tol,
        at + ": num " + it.num + " is recomputed in expectedPractice (" + e + ", within " + tol + ")");
      pNums++;
    }
  });
});
Object.keys(pListRef).forEach(x => {
  const [k, id] = [x.slice(0, x.lastIndexOf("/")), x.slice(x.lastIndexOf("/") + 1)], it = (PRACTICE[k] || []).find(t => t.id === id);
  ok(!!it && it.type === "output" && !!pLibOf(it.code), "T-071 pListRef " + x + ": names an output item whose code imports numpy or torch (no stale entries)");
});
Object.keys(expectedPractice).forEach(x => {
  const [k, id] = x.split("/"), it = (PRACTICE[k] || []).find(t => t.id === id);
  ok(!!it && (typeof it.num === "number" || it.type === "output"), "T-067 expectedPractice " + x + ": names an item with a num or an output (no stale entries)");
});
// The coverage ratchet. Core maths and physics: every non-optional lecture with
// a video, reading or paper in a course whose id starts math or phys. The count
// WITHOUT items must equal the baseline file exactly: more is a lecture that lost
// its items, fewer means the baseline has to come down with the new items, so it
// can only ever go down. And from the pinned clock, every core maths or physics
// lecture the scheduler puts in the next 14 days must have items (the plan's
// "no lecture ships to the calendar without its problems").
const P_BASE = path.join(__dirname, "verify-content.practice-baseline.json");
const pBase = JSON.parse(fs.readFileSync(P_BASE, "utf8"));
const coreMP = Object.keys(lessonByKey).filter(k => /^(math|phys)/.test(k) && !lessonByKey[k].optional &&
  !!(lessonByKey[k].v || lessonByKey[k].read || lessonByKey[k].paper));
const uncovered = coreMP.filter(k => !(PRACTICE[k] || []).length);
ok(uncovered.length === pBase.uncovered, "T-067 practice ratchet: " + uncovered.length + " core maths/physics lectures have no items; the baseline in " +
  path.basename(P_BASE) + " says " + pBase.uncovered + (uncovered.length < pBase.uncovered ? " (lower the baseline to " + uncovered.length + ": it only goes down)" : uncovered.length > pBase.uncovered ? " (a lecture lost its items)" : ""));
// T-091: the clock moved from 2026-12-06 to 2026-12-18, the T-090 restart day. T-090 paused 30 Nov-17 Dec
// (scheduledFor returns [] there), so a 6 Dec window became vacuous: it held one maths lecture, 20 Dec's.
// From 18 Dec the 14-day window holds 17 core maths lectures (20 Dec-1 Jan), every one of which must have
// items. That is not a loosening: the window asserts more lectures than it did before, and the >= 10 floor
// below still fails a vacuous window.
// T-093: to 2027-01-03, the same way: the restart moved to Sun 3 Jan and everything before it is paused.
const P_CLOCK = pBase.clock;
const pWindow = [];
if (APP_T) for (let d = P_CLOCK; d <= addDaysP(P_CLOCK, 14); d = addDaysP(d, 1))
  APP_T.scheduledFor(d).forEach(it => { if (!it.pseudo && it.cid && /^(math|phys)/.test(it.cid) && !(it.l || {}).optional) pWindow.push(d + " " + it.cid + "." + it.ui + "." + it.li); });
function addDaysP(iso, n) { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
ok(pWindow.length >= 10, "T-067 practice: the scheduler (test hook) puts core maths/physics lectures in the 14 days from " + P_CLOCK + " (" + pWindow.length + ", not vacuous)");
pWindow.forEach(x => ok((PRACTICE[x.split(" ")[1]] || []).length > 0, "T-067 practice: " + x + " is scheduled within 14 days of " + P_CLOCK + " and has practice items"));
console.log("T-067 practice: " + pItems + " items on " + Object.keys(PRACTICE).length + " lectures (" + PTYPES.map(t => (pByType[t] || 0) + " " + t).join(", ") + "); " +
  pNums + " answers recomputed, " + pRuns + " reference solutions run with python3 (" + ["numpy", "torch"].map(lib => { const n = Object.keys(pListRef).filter(x => { const [k, id] = [x.slice(0, x.lastIndexOf("/")), x.slice(x.lastIndexOf("/") + 1)];
    return pLibOf(((PRACTICE[k] || []).find(t => t.id === id) || {}).code) === lib; }).length;
    return lib + " " + (pHas[lib] ? "importable" : "not importable: " + n + " item(s) checked by their list restatement"); }).join("; ") + "); " + uncovered.length + " of " + coreMP.length +
  " core maths/physics lectures still without items; " + new Set(pWindow.map(x => x.split(" ")[1])).size + " lectures in the 14 days from " + P_CLOCK + ", all covered" +
  "\n  by course: " + Object.keys(pByCourse).map(c => c + " " + Object.keys(pByCourse[c]).map(t => pByCourse[c][t] + " " + t).join("/")).join(", "));

// ---------- T-046: the speech model is pinned, not floating ----------
// loop/specs/T-046-transcripts-v2/spec.md approves ONE dependency, pinned:
// @huggingface/transformers@4.3.0 from jsdelivr, and the model
// onnx-community/whisper-large-v3-turbo at a commit read from huggingface.co
// and recorded in that folder's verification/notes.md. A revision of "main"
// (or anything that is not 40 hex characters) would download whatever the
// repo holds that day, so this fails unless the hash is real and written down
// next to the model id. The consent question's size is the sum of the bytes
// column notes.md records for every file the pipeline fetches. The worker's
// ?v= token is the page's, so a bumped page can never run a stale worker.
{
  const app = fs.readFileSync(path.join(ROOT, "platform/js/app.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "platform/index.html"), "utf8");
  const workerPath = path.join(ROOT, "platform/js/transcribe-worker.js");
  const notesPath = path.join(ROOT, "loop/specs/T-046-transcripts-v2/verification/notes.md");
  const notes = fs.existsSync(notesPath) ? fs.readFileSync(notesPath, "utf8") : "";
  const konst = name => { const m = new RegExp("const " + name + " = \"([^\"]*)\"").exec(app); return m ? m[1] : null; };
  const lib = konst("TX_LIB"), model = konst("TX_MODEL"), rev = konst("TX_REVISION"), worker = konst("TX_WORKER");
  const mb = /const TX_MODEL_MB = (\d+);/.exec(app);
  const hex40 = !!rev && /^[0-9a-f]{40}$/.test(rev);
  ok(lib === "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0",
     "T-046: TX_LIB is the pinned library, https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0 (got " + lib + ")");
  ok(model === "onnx-community/whisper-large-v3-turbo", "T-046: TX_MODEL is the pinned model, onnx-community/whisper-large-v3-turbo (got " + model + ")");
  ok(hex40, "T-046: TX_REVISION is a 40-hex commit of " + model + " (got \"" + rev + "\") — read it from https://huggingface.co/api/models/" + model +
     " and record it in loop/specs/T-046-transcripts-v2/verification/notes.md; until then the model is not pinned");
  ok(hex40 && notes.includes("`" + rev + "`") && notes.includes("`" + model + "`"),
     "T-046: verification/notes.md records the model id and its revision side by side");
  const rows = [...notes.matchAll(/^\| `([^`]+)`[^|]*\| (\d+) \|$/gm)].map(m => ({ file: m[1], bytes: +m[2] }));
  const total = rows.reduce((a, r) => a + r.bytes, 0);
  ok(rows.some(r => r.file === "onnx/encoder_model_quantized.onnx") && rows.some(r => r.file === "onnx/decoder_model_merged_quantized.onnx"),
     "T-046: notes.md sizes the q8 encoder and decoder (" + rows.map(r => r.file).join(", ") + ")");
  ok(fs.existsSync(workerPath) && /dtype: "q8"/.test(fs.readFileSync(workerPath, "utf8")), "T-046: the worker asks for dtype q8, the files notes.md sized");
  ok(!!mb && total > 0 && +mb[1] === Math.round(total / 1e6),
     "T-046: TX_MODEL_MB (" + (mb && mb[1]) + ") is the real size the consent question states: the " + rows.length + " files in notes.md sum to " + total + " bytes (" + Math.round(total / 1e6) + " MB)");
  const pageTok = (/css\/style\.css\?v=(\w+)/.exec(html) || [])[1], workerTok = ((worker || "").match(/\?v=(\w+)$/) || [])[1];
  ok(!!worker && /^js\/transcribe-worker\.js\?v=\w+$/.test(worker) && fs.existsSync(workerPath),
     "T-046: TX_WORKER is js/transcribe-worker.js with a ?v= token, and the file exists (got " + worker + ")");
  ok(!!pageTok && workerTok === pageTok, "T-046: the worker's ?v= token (" + workerTok + ") is the page's (" + pageTok + ")");
}

console.log("\n" + (fail === 0
  ? "PASS — " + checks + " checks, " + t45Items + " problem sets and labs unlocked by a real lecture, " + numChecked + " numeric answers recomputed, "
    + Object.keys(D.DRILLS || {}).length + " drills, " + D.CONCEPTS.length + " concepts, " + Object.keys(D.FIG).length + " figures, "
    + Object.keys(LAB).length + " interactive, "
    + summaryKeys.length + " lecture summaries (" + sumNums + " numerics recomputed), "
    + tagged + " questions gated (" + untagged + " untagged), "
    + "lecture quizzes " + t033Line
  : fail + " of " + checks + " checks FAILED"));
process.exit(fail === 0 ? 0 : 1);

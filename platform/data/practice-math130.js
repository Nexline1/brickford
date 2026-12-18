// Brickford — practice items, MATH 130 (T-067 step 3). The shape and the rules
// are in practice-math110.js and docs/CONTENT-STANDARD.md, "Practice items".
window.DAR = window.DAR || {};
DAR.PRACTICE = DAR.PRACTICE || {};
Object.assign(DAR.PRACTICE, {
  // T-091: the T-090 restart schedules this lecture on Sun 20 Dec.
  "math130.0.5": [
    { id: "p1", type: "numeric", q: "Monty Hall with four doors. You pick door 1. Monty, who knows where the car is, opens one of the other doors with a goat behind it (at random when he has a choice), then lets you switch to one of the two doors still closed, picked at random. The probability that switching wins is:", num: 0.375,
      expl: "Condition on what you wish you knew: whether your first pick was right. Right ($\\tfrac14$): switching loses. Wrong ($\\tfrac34$): the car is behind one of the two closed doors you can switch to, and you land on it with probability $\\tfrac12$. So $\\tfrac34\\cdot\\tfrac12=\\tfrac38$, against $\\tfrac14$ for staying." },
    { id: "p2", type: "numeric", q: "Three doors; you pick door 1. This Monty prefers door 2: when the car is behind door 1 he opens door 2 with probability $0.8$, and door 3 otherwise. Given that he opens door 2, the probability that switching to door 3 wins, to three decimals, is:", num: 0.556, tol: 0.001,
      expl: "Condition on what Monty did. Car behind 1 and he opens 2: $\\tfrac13\\cdot0.8$. Car behind 3, so he must open 2: $\\tfrac13\\cdot1$. Car behind 2: he cannot open it. So $P(\\text{car }3\\mid\\text{opens }2)=\\dfrac{1/3}{0.8/3+1/3}=\\dfrac{1}{1.8}\\approx0.556$. The unconditional chance that switching wins is still $\\tfrac23$." },
    { id: "p3", type: "worked", q: "Two clinics treat easy and hard cases. Clinic X cures 19 of 20 easy cases and 40 of 80 hard ones; clinic Y cures 72 of 80 easy cases and 9 of 20 hard ones. Which clinic is better within each kind of case, and which overall? By how many percentage points does the overall winner lead?",
      result: "X is better in both kinds (95% against 90%, 50% against 45%), yet Y wins overall, 81% to 59%: by 22 points", num: 22,
      steps: ["Within each kind: easy, $\\tfrac{19}{20}=95\\%$ against $\\tfrac{72}{80}=90\\%$; hard, $\\tfrac{40}{80}=50\\%$ against $\\tfrac{9}{20}=45\\%$. X wins both.",
              "Pool the counts: X cures $19+40=59$ of 100 and Y cures $72+9=81$ of 100. Y leads by 22 points.",
              "The case mix is the confounder: 80% of X's cases are hard and 80% of Y's are easy. Pooling weights each clinic's rates by its own mix, and those weights differ, so the inequalities do not carry through."] },
  ],
  "math130.0.10": [
    { id: "p1", type: "numeric", q: "$X\\sim\\mathrm{Pois}(2)$. $P(X=0)$, to four decimals, is:", num: 0.1353, tol: 0.0001,
      expl: "$P(X=0)=e^{-\\lambda}\\lambda^{0}/0!=e^{-2}$." },
    { id: "p2", type: "numeric", q: "By the Poisson approximation, the probability that some two of 30 people share a birthday, to three decimals, is:", num: 0.696, tol: 0.001,
      expl: "$\\lambda=\\binom{30}{2}/365=435/365$ pairs expected. $P(\\text{none})\\approx e^{-\\lambda}$; complement it." },
    { id: "p3", type: "worked", q: "$X\\sim\\mathrm{Bin}(500,\\,0.004)$. Approximate $P(X\\ge1)$ with a Poisson, then compute it exactly.",
      result: "Poisson $1-e^{-2}\\approx0.8647$; exact $1-0.996^{500}\\approx0.8652$", num: 0.865, tol: 0.001,
      steps: ["$\\lambda=np=500\\cdot0.004=2$.", "Poisson: $P(X\\ge1)=1-e^{-2}=0.8647$.",
              "Exact: $1-0.996^{500}=0.8652$. Many trials, each unlikely: the two agree to three places."] },
  ],
  // Batch 2 (T-068): scheduled 14 Dec.
  "math130.0.11": [
    { id: "p1", type: "numeric", q: "$X$ is uniform on $(2,6)$. $P(3\\le X\\le4.5)$ is:", num: 0.375,
      expl: "The density is $\\tfrac14$ on the interval, so the probability is length times density: $1.5\\cdot\\tfrac14$." },
    { id: "p2", type: "numeric", q: "$X$ is uniform on $(0,4)$. Using LOTUS for $E(X^{2})$, $\\mathrm{Var}(X)$ to three decimals is:", num: 1.333, tol: 0.001,
      expl: "$E(X^{2})=\\int_{0}^{4}x^{2}\\cdot\\tfrac14\\,dx=\\tfrac{16}{3}$ and $E(X)=2$, so $\\tfrac{16}{3}-4=\\tfrac43$. In general $(b-a)^{2}/12$." },
    { id: "p3", type: "worked", q: "$X$ has PDF $f(x)=3x^{2}$ on $(0,1)$. Check it is valid, then find $E(X)$ and, with LOTUS, $\\mathrm{Var}(X)$.",
      result: "$E(X)=\\tfrac34$, $\\mathrm{Var}(X)=\\tfrac{3}{80}=0.0375$", num: 0.0375, tol: 0.0001,
      steps: ["$f\\ge0$ and $\\int_{0}^{1}3x^{2}dx=1$: valid. Note $f(1)=3$, above 1, and that is fine.",
              "$E(X)=\\int_{0}^{1}x\\cdot3x^{2}dx=\\tfrac34$; by LOTUS $E(X^{2})=\\int_{0}^{1}x^{2}\\cdot3x^{2}dx=\\tfrac35$.",
              "$\\mathrm{Var}(X)=\\tfrac35-\\tfrac{9}{16}=\\tfrac{3}{80}$."] },
  ],
});

# QC 300: Quantum computing, an optional elective (proposal; not scheduled)

Owner asked on 3 Dec 2026: "How can I understand quantum computing … how it relates to AI/AGI/physics/math? Should I study it?"

Status: **a saved proposal only.** Nothing is added to the curriculum or the calendar, and no plan dates move. Revisit it at Gate 4, "The fork" (target 31 Mar 2028).

## Why it is not core now
- **AGI link: weak today.** AGI work runs on GPUs and depends on models, data and compute. Current quantum hardware is small and noisy, and "quantum machine learning" has no proven advantage yet. The links are long-term and speculative: maths subroutines (optimisation, sampling, linear algebra), simulating physics and chemistry for an AI scientist, and AI helping to design quantum hardware.
- **Opportunity cost.** Before June 2027 every hour comes out of the core path: linear algebra, probability, Karpathy, projects and paper rebuilds.
- **Fit with the goal.** It suits the "maths and physics scientist" side of the owner's goal, and it rests directly on MATH 110 (linear algebra) and MATH 130 (probability).

## When
- **Not before all lectures are done** (planned to end 18 Jun 2027 under Plan v3).
- **Decide at Gate 4, "The fork".**
  - If the fork is **research or physics**: take QC 300 as a short elective, about 30–40 hours.
  - If it is **engineer or founder**: skip it, or treat it as a curiosity for later.

## What it needs (already in Brickford)
- **MATH 110, linear algebra:** vectors, unitary matrices, eigenvalues, tensor products. This is most of the maths of quantum computing.
- **MATH 130, probability:** measurement gives probabilities.
- **Complex numbers.** A short refresher is enough.

## Proposed sequence
| # | Source | What | Approx. |
|---|---|---|---|
| 1 | Michael Nielsen, *Quantum Computing for the Determined* (YouTube, 22 short videos) | the gentlest start: qubits, gates, measurement | 4–5 h |
| 2 | Andy Matuschak & Michael Nielsen, *Quantum Country* (quantum.country) | essays with built-in spaced repetition | 4–6 h |
| 3 | John Watrous, *Understanding Quantum Information & Computation* (IBM, YouTube) + the Qiskit textbook | the rigorous core course, about 16 lessons | 20–25 h |
| 4 | MIT 8.04 *Quantum Physics I* (Allan Adams, MIT OCW) | the physics underneath; optional, physics path only | about 30 h |

**Further reading** (not scheduled):
- Umesh Vazirani, Berkeley, *Quantum Mechanics and Quantum Computation* (YouTube);
- Scott Aaronson, *Introduction to Quantum Information Science* (lecture notes, UT Austin);
- Nielsen & Chuang, *Quantum Computation and Quantum Information* (textbook).

## Before anything is scheduled
- **Verify every video** against its transcript (title, length, availability), per `docs/CONTENT-STANDARD.md`. Nothing is added unread. These sources are well known but **not yet verified here**.
- **Add it as a new course with append-only keys,** marked as an elective, and scheduled only after the core lecture lines end, so no existing date moves.
- **Practice items:** 2–3 per lecture, with every numeric answer recomputed in `verify-content`, as for the maths courses.
- **The owner approves** the course and its placement first.

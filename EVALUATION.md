# FisherLab — Labeled Evaluation Results, Conformance Separation & Honest Limits

Reproduce all 34 labeled evaluation cases locally (zero API keys, zero dependencies, Node 22+; note: unit tests, browser checks, and the 34-case harness overlap in coverage and should **not** be summed):
```shell
node scripts/eval_benchmarks.mjs
node --test packages/doe-repair-core/test/core.test.mjs sites/fisherlab-bench/tests/bench.test.mjs sites/fisherlab-bench/tests/audit-honesty.test.mjs sites/protocol-registry/tests/registry.test.mjs
```

---

## 1. Labeled Evaluation Summary (34 / 34 PASS)

| Category | Metric | Verified Result | Notes |
|---|---|---|---|
| **A. `cognizant-ai-labs/doe-paper` Ground Truth** | Exact match on `Q1`–`Q4`, 4 of the 10 sample queries | **4 / 4 (100%)** | Exact 8-word `2^(7-3)` Res IV defining relation (zero 5-letter hallucinations), unreplicated `2^3` effects + Lenth PSE, blocked `2^2` Type-III ANOVA SS/F/p, replicated `2^3` Bonferroni outlier on Run #11 (`t = 28.86`, `Cook's D = 0.99`, 0 false outlier flags) |
| **B. Cross-Origin Audit — True Positive Rate** | Dropped runs, block shifts, 1-byte SHA-256 tamper | **6 / 6 (100%)** | Catches `MISSING_RUNS_DETECTED`, `BLOCK_DRIFT_DETECTED`, and `TAMPERED_PROTOCOL` across `FL-COFFEE-2026`, `FL-POLYMER-2026`, `FL-SCREEN-73` |
| **B. Cross-Origin Audit — False Positive Rate** | Intact preregistered controls | **0 / 4 (0%)** | Clean executions across all 4 registered protocols return `VERIFIED_COMPLETE` |
| **B. Fail-Closed Protocol Identity** | Unregistered custom design & unknown ID | **2 / 2 (100%)** | Custom `UNREGISTERED` designs are refused locally before opening any consent card (never substituted with `FL-COFFEE-2026`); unknown IDs return `PROTOCOL_NOT_FOUND` on Origin B |
| **B. Report honesty** | Off-target, unmeasured, unknown run ID, silently omitted row, other plan under a registered ID, visitor's own plan | **6 / 6** | Before 22 December 2026 the first three and the other-plan case returned `VERIFIED_COMPLETE`. The Bench sent only a list of losses, so the Registry could not see them. It now sends every coded row and the plan hash |
| **C. Partial-Run Repair, Locked-Model & Edge Integrity** | Rank recovery, empty block, unplanned B3, 4-block dominance, 4-block generator, all-runs-lost, inseparable pairs, Undo/VIF & replication switch | **12 / 12 (100%)** | Covers `REP-01`–`REP-12`, including `ordinary test` (`2^3`, 4 blk, 4 rep, drop `R01`), `2^3` 4-blk `7/7`, `R01->B3` locked 5-col separation, `A=B` & `Block=C` pairs, and planned-`y` count parity (`7===7`) |

---

## 2. Honest Repair Trade-off Breakdown (When Bounded Composite Search Helps vs. Ties)

FisherLab does **not** claim D-optimal optimization always beats naive re-runs. Instead, it computes both side by side and explicitly states the regime:

| Case | Design & Failure | Damaged Matrix | Exact Re-run (Planned) | Bounded Composite Rescue (Planned) | Honest Verdict Shown in UI |
|---|---|---|---|---|---|
| `REP-01` | Unblocked `2^3` (`FL-LLM-EVAL-2026`), 1 run spoiled | Rank 4/4, D-eff 96.1% | `+1` → **100%** (VIF 1.0, blk 0) | `+1` → **100%** (VIF 1.0, blk 0) | **True parity** — optimizer adds zero value; recommends simpler Exact Re-run |
| `REP-03` | Blocked `2^3` (`FL-COFFEE-2026`), `R03` spoiled + `R07` B2→B1 | Rank 5/5, D-eff 92.31% | `+1` → **94.41%** (VIF 1.333, blk **0.50**) | `+1` → **94.41%** (VIF **1.25**, blk **0.25**) | **Same D-eff (94.41%)** — NOT a D-eff win; Composite-Score Rescue halves block `\|cos\|` (`0.50 → 0.25`) at same +1 cost. Foldover `+4` projects `95.32%` at 4× cost (unmeasured until run) |
| `REP-04` | Blocked `2^3` (`FL-COFFEE-2026`), **Entire Block 2 lost (`R05–R08`)** | **Rank LOST 4/5**, D-eff **N/A**, `Block(2 vs 1)` unestimable | `+4` in Block 2 → **100%** (VIF 1.0) | `+4` in Block 2 → 94.41% (VIF 1.25) | **Locked model preserved** — never shrinks to 4/4 or 100%; explicitly warns fitting an unblocked 4-term model is a different model; recommends Exact Re-run (`+4` in Block 2) |
| `REP-05` | Blocked `2^(4-1)` (`FL-POLYMER-2026`, `Block = AB`), `R01+R03` spoiled in B1 (rescued in B2) | **Rank LOST 5/6**, D-eff **N/A** | `+2` → 79.37% (**VIF 3.0**, blk **0.50**) | `+2` → 79.37% (**VIF 1.5**, blk **0.00**) | **Same +2 cost, Day-1 block closed:** Composite-Score Rescue halves Max VIF (`3.0 → 1.5`) and eliminates block confounding (`0.50 → 0`) |
| `REP-06` | Blocked `2^(4-1)` (`FL-POLYMER-2026`), **Entire Block 2 lost (`R05–R08`)** | **Rank LOST 3/6**, D-eff **N/A** | `+4` → **100%** (VIF 1.0) | `+3` → 90.71% (VIF 1.286) | **Budget trade-off:** restores full 6/6 rank in 1 fewer run (`+3` vs `+4`), or operator picks `+4` for 100% orthogonality |
| `REP-07` | `2^(7-3)` Res IV (`FL-SCREEN-73`), 2 spoiled + unplanned Block 2 | Expanded 9-term model only: rank 9/9, D-eff 80.56%. Locked model is 8-term; no cross-model delta | `+2` → 87.88% (VIF 2.40, blk 0.50) | `+2` → **90.76%** (**VIF 1.161**, blk **0.25**) | **Composite-search advantage at identical +2 budget** (`+2.88%` D-eff, VIF halved) |

---

**Why D-efficiency is not enough.** It is normalized per run. In `REP-06` the +3 plan scores 90.71%, yet it keeps 79.4% of the planned information, leaves 1 residual degree of freedom instead of 2, and gives 95% intervals 3.62 times as wide for the same noise. An intact `2^3` in four blocks scores only 45.29% because of how block columns are coded. The Bench therefore leads with information kept and interval width, both relative to the intact plan (`comparePrecision` in `repair.mjs`).

## 3. Known Limitations & What These Numbers Do NOT Prove

1. **Planned Rescue Runs Are Not Measured Data:** Applying `+1`, `+2`, `+3`, or `+4` rescue runs adds rows labeled `planned (unmeasured)`. Projected D-efficiency and VIF reflect the locked design matrix *assuming* those runs will be executed; actual bias reduction only happens after running them in the lab and logging `y`.
2. **Bounded Composite-Score Search:** The search checks treatment and block allocations with a finite greedy budget of up to four additional rows and a capped pair enumeration for small candidate pools. Losing every row in a block is not evidence that the block can be revisited. The proposal states the assumed or selected availability and reports no bounded solution if it cannot restore the unchanged model. Neither heuristic score nor no-solution is a global optimality claim.
3. **Model Class Scope:** `doe-repair-core` models 2-level factorial and fractional-factorial linear + 2FI + additive block models (`k = 2..7`). Heatmap cells display uncentered column cosines `|cos(X₁)|` alongside exact alias matrix `A = (X₁ᵀX₁)⁻¹X₁ᵀX₂` (undefined when rank-deficient). It does not cover curved Response Surface designs (CCD/Box-Behnken), mixture designs, or random-effects / split-plot variance components.
4. **A consistency check, not proof of honesty:** Reports are self-declared, seal dates come from the visitor's device, and both sites have the same author. A plan that is not in the ledger is checked against the copy sent with the request. **Static Registry storage:** Origin B stores seeded protocols plus browser-local locked records (`localStorage`) so it remains a 100% static Open Agentic Website with zero central database. Production institutional preregistration requires a shared append-only backend (e.g., D1/R2/OSF).
5. **Automated Benchmarks Are Not Human Decision Evidence:** Passing 34/34 deterministic cases (alongside the local unit suite and 12 overlapping browser checks — do **not** sum these counts) verifies the specified fixtures, not general correctness; proving that humans actually make faster, more accurate experimental decisions than with spreadsheets requires independent human testing (see [`PILOT_PROTOCOL.md`](PILOT_PROTOCOL.md)).
6. **Lab B direction is not validation:** The direction metric compares point estimates only. It excludes shared terms when either estimate is at or below its lab-specific tolerance, takes the current Original revision into account, and keeps demonstrations explicitly synthetic.
7. **Native Windows runner limitation:** Earlier native Windows live runs ended at P1 with a connection reset, despite published files passing. The checker uses verbatim operating-system DNS order; IPv6-first lookup was observed, not established as the sole cause. Ubuntu WSL2 with the unmodified checker successfully opened and checked both public origins.

---

## 4. Version-scoped Stage 1 evidence

[CHECKER_EVIDENCE.md](CHECKER_EVIDENCE.md) records the official checker results release by release, including an older release that failed at P1 from the author's network. A record never covers a later build.

**Latest recorded release `19d976e`, 26 December 2026 12:45 UTC:** [Bench (36ab591c)](https://36ab591c.fisherlab-bench.pages.dev/), [Registry (26c9cf5d)](https://26c9cf5d.fisherlab-registry.pages.dev/) and Worker `cea7e217`. Both sites returned **P1-P6 PASS, exit 0** on the unmodified official checker `59efd7299d35` in Ubuntu WSL2.

- P2 was answered by a real model on both sites. The four sample prompts were tried by hand in very small numbers; one gave a wrong figure before a router fix. See the evidence file.
- A visitor's own key was tested with Google AI Studio only: one model answered correctly, two did not finish. Otari was not tested.
- P3-P6 are scripted checker visits, not a human pilot. No human pilot has been run.

# FisherLab — Labeled Evaluation Results, Conformance Separation & Honest Limits

Reproduce all 24 labeled evaluation cases locally (zero API keys, zero dependencies, Node 22+):
```shell
node scripts/eval_benchmarks.mjs
node --test packages/doe-repair-core/test/core.test.mjs sites/fisherlab-bench/tests/bench.test.mjs sites/protocol-registry/tests/registry.test.mjs
```

---

## 1. Labeled Evaluation Summary (24 / 24 PASS)

| Category | Metric | Verified Result | Notes |
|---|---|---|---|
| **A. `cognizant-ai-labs/doe-paper` Ground Truth** | Exact textbook match (`Q1`–`Q4`) | **4 / 4 (100%)** | Exact 8-word `2^(7-3)` Res IV defining relation (zero 5-letter hallucinations), unreplicated `2^3` effects + Lenth PSE, blocked `2^2` Type-III ANOVA SS/F/p, replicated `2^3` Bonferroni outlier on Run #11 (`t = 28.86`, `Cook's D = 0.99`, 0 false outlier flags) |
| **B. Cross-Origin Audit — True Positive Rate** | Dropped runs, block shifts, 1-byte SHA-256 tamper | **6 / 6 (100%)** | Catches `MISSING_RUNS_DETECTED`, `BLOCK_DRIFT_DETECTED`, and `TAMPERED_PROTOCOL` across `FL-COFFEE-2026`, `FL-POLYMER-2026`, `FL-SCREEN-73` |
| **B. Cross-Origin Audit — False Positive Rate** | Intact preregistered controls | **0 / 4 (0%)** | Clean executions across all 4 registered protocols return `VERIFIED_COMPLETE` |
| **B. Fail-Closed Protocol Identity** | Unregistered custom design & unknown ID | **2 / 2 (100%)** | Custom `UNREGISTERED` designs are refused locally before opening any consent card (never substituted with `FL-COFFEE-2026`); unknown IDs return `PROTOCOL_NOT_FOUND` on Origin B |
| **C. Partial-Run Repair & Undo/VIF Integrity** | Rank recovery, honest parity detection, Undo VIF sync | **8 / 8 (100%)** | Includes exact Undo #1 / Undo #2 VIF equality regression check (`REP-08`) |

---

## 2. Honest Repair Trade-off Breakdown (When D-Optimal Helps vs. Ties)

FisherLab does **not** claim D-optimal optimization always beats naive re-runs. Instead, it computes both side by side and explicitly states the regime:

| Case | Design & Failure | Damaged Matrix | Exact Re-run (Planned) | Minimum D-Optimal (Planned) | Honest Verdict Shown in UI |
|---|---|---|---|---|---|
| `REP-01` | Unblocked `2^3` (`FL-LLM-EVAL-2026`), 1 run spoiled | Rank 4/4, D-eff 96.1% | `+1` → **100%** (VIF 1.0, blk 0) | `+1` → **100%** (VIF 1.0, blk 0) | **True parity** — optimizer adds zero value; recommends simpler Exact Re-run |
| `REP-03` | Blocked `2^3` (`FL-COFFEE-2026`), `R03` spoiled + `R07` B2→B1 | Rank 5/5, D-eff 92.31% | `+1` → **94.41%** (VIF 1.333, blk **0.50**) | `+1` → **94.41%** (VIF **1.25**, blk **0.25**) | **Same D-eff (94.41%)** — NOT a D-eff win; D-optimal halves block confounding (`0.50 → 0.25`) at same +1 cost. Foldover `+4` projects `95.32%` at 4× cost (unmeasured until run) |
| `REP-05` | Blocked `2^(4-1)` (`FL-POLYMER-2026`), `R03` spoiled | **Rank LOST 5/6**, D-eff **0%** | `+1` → 75.65% (**VIF 5.0**, blk 0.75) | `+2` → **87.94%** (**VIF 1.733**, blk 0.56) | **Optimizer advantage** (`+12.29%` D-eff, VIF `5.0 → 1.73`) when rescuing Block 1 loss in Block 2 |
| `REP-07` | `2^(7-3)` Res IV (`FL-SCREEN-73`), 2 spoiled + unplanned Block 2 | Rank 9/9, D-eff 80.56% | `+2` → 87.88% (VIF 2.40, blk 0.50) | `+2` → **90.76%** (**VIF 1.161**, blk **0.25**) | **Optimizer advantage at identical +2 budget** (`+2.88%` D-eff, VIF halved) |

---

## 3. Known Limitations & What These Numbers Do NOT Prove

1. **Planned Rescue Runs Are Not Measured Data:** Applying `+1`, `+2`, or `+4` rescue runs adds rows labeled `planned (unmeasured)`. Projected D-efficiency and VIF reflect the design matrix *assuming* those runs will be executed; actual bias reduction only happens after running them in the lab and logging `y`.
2. **Model Class Scope:** `doe-repair-core` models 2-level factorial and fractional-factorial linear + 2FI + additive block models (`k = 2..7`). It does not cover curved Response Surface designs (CCD/Box-Behnken), mixture designs, or random-effects / split-plot variance components.
3. **Static Registry Storage:** Origin B stores seeded protocols plus browser-local locked records (`localStorage`) so it remains a 100% static Open Agentic Website with zero central database. Production institutional preregistration requires a shared append-only backend (e.g., D1/R2/OSF).
4. **Automated Benchmarks Are Not Human Decision Evidence:** Passing 24/24 deterministic cases proves mathematical and protocol-audit correctness; proving that humans actually make faster, more accurate experimental decisions than with spreadsheets requires independent human testing (see [`PILOT_PROTOCOL.md`](PILOT_PROTOCOL.md)).
5. **Local Checker vs. Global Runners:** On the author's Indonesian residential ISP, IPv6 connections (`2606:4700:...`) to Cloudflare occasionally experience mid-handshake `ECONNRESET` during `check_site.mjs` runs, whereas IPv4 TLSv1.3 and browser verification pass cleanly. Always record exact `PASS` / `WARN` / `SKIPPED` lines from the official checker (never conflate zero-key UI actions with `P2 page.model`).

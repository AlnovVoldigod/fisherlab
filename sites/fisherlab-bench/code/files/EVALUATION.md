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

**Observed public release 4d6af64, 22 December 2026 WIB:** [Bench (db945c93)](https://db945c93.fisherlab-bench.pages.dev/) and [Registry (db5a6c88)](https://db5a6c88.fisherlab-registry.pages.dev/) both returned **P1-P6 PASS, exit 0** on the official checker in WSL2 Chrome (publisher P2 HTTP 200; Otari BYOK not exercised). The [evidence summary](CHECKER_EVIDENCE.md) labels each tested revision. This does not certify any later release.

**Observed public release 2771829 — 22 December 2026 WIB:** [Origin A (958c33a6)](https://958c33a6.fisherlab-bench.pages.dev/) and [Origin B (56f70559)](https://56f70559.fisherlab-registry.pages.dev/) both returned **PASS (exit 0, P1–P6)** under the [official checker 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md) from Ubuntu WSL2. P2 used the published keyless publisher router and returned HTTP 200; Otari BYOK was not tested. P3–P6 used the checker's scripted visits. No human pilot was evaluated. A later candidate still needs a live checker rerun.

### Historical checker archive: 44a8da5 (PASS / WARN / SKIPPED separated)

Verified on **2026-12-21 UTC** at commit **`44a8da5`** (`fisherlab-bench.pages.dev`, `fisherlab-registry.pages.dev`, `fisherlab-router.fisherlab-alnov.workers.dev`). See the [version-scoped evidence summary](CHECKER_EVIDENCE.md). The verbatim archive stays outside the public package:

**Recorded verdicts, not a new checker run:** On commit `44a8da5`, the two full live HTTPS checker runs **both returned FAIL (exit 1 at P1; P2-P6 not checked)**. The two separate `--local-site` runs against the live router returned **PASS (exit 0, S2 WARN)**. The Otari BYOK path was not exercised. Neither the file checks nor the local-site passes override the live FAIL results; the raw log is unchanged.

### A. Official Stage 1 Conformance (`conformance/check_site.mjs`) & Partner Check (`check_partner.mjs`)
| Target | PASS | WARN / Environmental Note | SKIPPED |
|---|---|---|---|
| **1A/1B. Live HTTPS Published Files (`fisherlab-bench.pages.dev` & `fisherlab-registry.pages.dev`)** | All listed published-file HTTPS checks on BOTH origins: `S1`, `S2 (HTTPS)`, `M1`, `M2 (CORS *)`, `M3`, `M4 (publisher_funded)`, `M5`, `L1`, `N1`–`N12`, `F1`, `R1` | Live HTTPS Chrome page check from this Indonesian residential ISP hit IPv6 `net::ERR_CONNECTION_CLOSED` inside `guard_proxy.mjs` (`verbatim: true` DNS lookup) during `fetchManifest` / page load; judges running `check_site.mjs` from standard dual-stack/IPv4 runners can verify live HTTPS directly | `CONFORMANCE_OTARI_API_KEY` not set (Otari BYOK path skipped in automated CLI; `byok_router: https://api.otari.ai/api/v1` verified via `M4`) |
| **2A. Origin A Exact Bundle (`--local-site` + Live Workers AI Router)** | **Overall `Result: PASS` (`exit 0`):** `S1`, `M1`–`M5`, `L1`, `N1`–`N12`, `F1`, `R1`, `P1 page.runs` (10 requests), **`P2 page.model` (200 OK from live `fisherlab-router.fisherlab-alnov.workers.dev` / `@cf/meta/llama-3.3-70b-instruct-fp8-fast`)**, `P3 page.grounded`, `P4 page.asks` (DOM dialog declined), `P5 page.partner` (Consent Card declined), `P6 page.key` | `S2 WARN` (expected under `--local-site` HTTP loopback; live HTTPS `S2 PASS` verified in 1A above) | Same `CONFORMANCE_OTARI_API_KEY` note above |
| **2B. Origin B Exact Bundle (`--local-site` + Live Workers AI Router)** | **Overall `Result: PASS` (`exit 0`):** `S1`, `M1`–`M5`, `L1`, `N1`–`N12`, `F1`, `R1`, `P1 page.runs` (10 requests), **`P2 page.model` (200 OK from live `fisherlab-router.fisherlab-alnov.workers.dev` / `@cf/meta/llama-3.3-70b-instruct-fp8-fast`)**, `P3 page.grounded`, `P4 page.asks` (DOM dialog declined), `P5 page.partner`, `P6 page.key` | `S2 WARN` (expected under `--local-site` HTTP loopback; live HTTPS `S2 PASS` verified in 1B above) | Same `CONFORMANCE_OTARI_API_KEY` note above |
| **3A/3B. Live HTTPS `check_partner.mjs` (both directions)** | `https://fisherlab-registry.pages.dev/protocol_registry` callable from `https://fisherlab-bench.pages.dev` (**`OK`**, `exit 0`) and vice versa (**`OK`**, `exit 0`) | Pages clean-URL redirect `/bridge/action-bridge.html -> /bridge/action-bridge` (followed cleanly by runtime) | None |

### B. Live HTTPS Regression & Real End-to-End Neuro-SAN Agent Flow (0 Console Errors)
1. **Undo / VIF Synchronization (`https://fisherlab-bench.pages.dev/`):**
   - Baseline Espresso: `100%` D-eff, `VIF 1`, `INTACT`.
   - Crisis (`Spoil R03 + Shift R07`): `92.31% (-7.69%)`, `|r| 0.4286 · VIF 1.247`, `CONFOUNDED`.
   - Apply `+1 Planned Rescue Run` (`R09-FIX`, badge `planned (unmeasured)`): `94.41% proj. (-5.59%)`, `|r| 0.25 · VIF 1.25`, measured-only D-eff still shown as `92.31%`.
   - **Undo #1:** `#kpi-corr` (`VIF 1.247`), `#damage-banner` (`Max VIF: 1.247`), and `#repair-compare-grid` (`1.247`) all matched verbatim (zero stale post-repair VIF).
   - **Undo #2:** Restored `100%`, `VIF 1`, `INTACT`, banner hidden.
2. **Earlier release: `UNREGISTERED` Custom Design (`https://fisherlab-bench.pages.dev/`):**
   - Generated custom `2^(4-1)` run-sheet (`Registry ID: UNREGISTERED (custom/unsealed)`).
   - Clicking `Verify Live on Protocol Registry (Origin B, Zero-Key)` kept `#bridge-consent-card` hidden and displayed `Audit refused (fail-closed): Protocol not registered yet (UNREGISTERED)` (never substituted `FL-COFFEE-2026`).
3. **Non-Espresso Preset (`Polymer 3D-Print 2^(4-1) Res IV`, `FL-POLYMER-2026`, Orthogonal `Block = AB`):**
   - Intact baseline agrees 100% across Bench and Registry (`6 / 6 (Full)`, `100%` D-eff, `VIF 1`).
   - Losing entire Block 2 (`R05–R08`) drops locked rank to `3 / 6 (LOST)` (`D-eff N/A`, `VIF ∞`), where `Composite-Score Rescue (+3)` restores full `6/6` rank at `90.71%` (`VIF 1.286`), `Exact Re-run (+4)` reaches `100%` (`VIF 1`), and `Targeted Foldover` is honestly disabled because it cannot restore full rank.
4. **Live End-to-End Neuro-SAN Cross-Origin Agent Flow (Keyless Publisher-Funded Workers AI):**
   - **Prompt:** `"Ask Protocol Registry to audit FL-COFFEE-2026 if run R03 was dropped and run R07 shifted to block 1."`
   - **Consent Card:** `Contact FisherLab Protocol Registry on your behalf? fisherlab-registry.pages.dev · est. ~186 tokens "audit FL-COFFEE-2026 with run R03 dropped and run R07 shifted to block 1"` → clicked **Allow**.
   - **Origin B Execution:** `AGENT registry_clerk @ fisherlab-registry.pages.dev` executed `website_audit_execution` (`472ms`, `status: "succeeded"`).
   - **Final Grounded Reply (`32.1s`, 0 console errors):**
     > `The audit of protocol FL-COFFEE-2026 detected MISSING_RUNS_DETECTED with one run (R03) missing and one run (R07) shifted to block 1. The protocol integrity is valid with a matching SHA-256 hash (ef55210889fb9edb6ab42ae5fae52e61e49d867ca5d407fa01d2ff6adcbb890e). The D-efficiency dropped by 7.69 due to the changes.`


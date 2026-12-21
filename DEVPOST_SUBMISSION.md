# Devpost Submission Draft — FisherLab

## Project Name
**FisherLab — Mid-Experiment Partial Run Repair & Cross-Origin Preregistered DoE Bench**

## Tagline (Short Pitch)
When a run spoils or shifts to Day 2 mid-experiment, deterministic browser linear algebra diagnoses newly confounded effects, compares minimum D-optimal rescue runs side by side, and audits missing combinations across origins—keeping proprietary factor labels inside browser-local `sly_data`.

## Inspiration
Even strong multi-agent LLM DoE advisors (such as Cognizant AI Lab's own `doe-paper` benchmark) document two recurring pain points: LLMs occasionally hallucinate 5-letter defining relations on `2^(7-3)` fractional factorials or miscompute blocked ANOVA sums of squares when skipping code, and chat advisors stop before the hardest real-world laboratory moment—**when Run #3 spoils mid-execution, Run #7 slips into Day 2, or an unfavorable combination is quietly dropped before reporting.**

We built **FisherLab** to show why the **Open Agentic Web** solves a problem a single centralized chatbot cannot:
- **Zero-hallucination browser computation** runs deterministically in the scientist's own browser with zero API key needed.
- **Proprietary factor names & hypotheses** stay strictly in browser-local `sly_data`.
- **Independent cross-origin accountability** lets an independent **Protocol Registry** (Origin B) verify anonymous coded design matrices, catch missing runs or block drift, and issue freshly blinded replication run-sheets—while optionally consulting live community peer **Out of How Many? Trial Desk** (`outofhowmany.pages.dev`) for multiple-testing checks.

## What It Does
1. **FisherLab Bench (Origin A — 3-Agent Neuro-SAN Network `fisherlab_bench`):**
   - **Exact DoE Math Verified Against `doe-paper`:** Implements exact GF(2) defining relations, orthogonal fractional blocking (e.g., `Block = AB` on `2^(4-1)` Res IV so all 6 locked model columns stay 100% orthogonal), numerical alias matrices `A = (X1^T X1)^(-1) X1^T X2` + uncentered column cosines `|cos(X1)|`, Type-III Blocked ANOVA, Lenth PSE, and Bonferroni R-student / Cook's D outlier forensics—verified via automated unit tests against all 4 benchmark queries in `cognizant-ai-labs/doe-paper/docs/doe/sample_queries.md`.
   - **Locked-Model Empty-Block Integrity, Plain-Language Decision Explainer & Honest Trade-offs:** Losing an entire planned block (e.g., `R05–R08` in Espresso Block 2) NEVER shrinks the model to 4/4 or 100% — FisherLab preserves all locked protocol columns, reports **Rank Lost 4/5**, flags `Block(2 vs 1)` as unestimable, withholds D-efficiency as **N/A (Rank Lost)**, and warns explicitly that dropping the block column fits a different model. One click switches into a **side-by-side Repair Comparison Table** (*Exact Re-run* vs *Composite-Score Rescue (Bounded Search)* vs *Targeted Foldover*) labeling added rows as **`planned (unmeasured)`** and stating honestly when strategies tie in D-efficiency (Espresso R03/R07: both project 94.41%, with composite search halving block `|cos|` 0.50 → 0.25) versus non-Espresso Polymer `2^(4-1)` (`FL-POLYMER-2026`, where spoiling Block 1 runs `R01+R03` and rescuing in Block 2 drops rank to 5/6 and composite search halves Max VIF `3.0 → 1.5` and eliminates block confounding `0.50 → 0` at the same +2 run cost).
   - **Fail-Closed Protocol Identity, Historical Stale-Audit Guards & `sly_data` Privacy:** Custom `UNREGISTERED` experiments are refused fail-closed before opening any consent card; switching protocols clears prior Lab B replication sheets and disables CSV export; editing or undoing after a Registry audit immediately marks prior verdicts **`[HISTORICAL AUDIT — STALE]`** with a 1-click Re-audit button; local factor labels stay strictly inside browser-local `sly_data`.

## Evaluation, Conformance & Honest Limitations
- **24/24 Reproducible Labeled Benchmarks (`node scripts/eval_benchmarks.mjs` — full breakdown in `EVALUATION.md`):**
  - `4/4` exact match on `cognizant-ai-labs/doe-paper` textbook queries (`Q1`–`Q4`).
  - `6/6` (100%) True Positive Rate on dropped runs, block shifts, and 1-byte SHA-256 tampering; `0/4` (0%) False Positive Rate on intact controls; `2/2` (100%) fail-closed refusal on `UNREGISTERED` / unknown IDs.
  - `8/8` partial-repair regimes verified across True Parity (`FL-LLM-EVAL-2026`), Block-Confounding Reduction (`FL-COFFEE-2026`), Optimizer D-Eff/Rank Recovery (`FL-POLYMER-2026`, `FL-SCREEN-73`), and Undo/VIF consistency.
- **Explicit Limitations:** Appended rescue rows are *planned (unmeasured)* until run in the lab; math scope covers 2-level factorial / fractional-factorial linear + 2FI + block models (`k = 2..7`, not curved CCD/RSM); Origin B uses static seeded + browser-local storage (`localStorage`) rather than a central database. Human usability pilot results (`PILOT_PROTOCOL.md`, non-Espresso `2^(4-1)` scenario comparing Spreadsheet vs. FisherLab) should be reported strictly as an `n = 1` exploratory pilot once executed.

2. **FisherLab Protocol Registry (Origin B — 2-Agent Neuro-SAN Network `protocol_registry`):**
   - Independent preregistration ledger storing only anonymous coded design matrices and canonical SHA-256 commitments.
   - Detects silently dropped runs (`MISSING_RUNS_DETECTED`), block drift, rank loss, and 1-byte SHA-256 tampering—both interactively on its own page and remotely via its public read-only action bridge (`callerOrigins: ["*"]`).

3. **Reusable Open-Source Community Tool (`doe-repair-core`):**
   - Zero-dependency isomorphic ESM library and CLI (`packages/doe-repair-core/`) usable by any scientist, CI pipeline, or Open Agentic Website (`plan`, `repair`, `seal`, `audit`, `analyze`).

## Built With
- Open Agentic Web MVP Profile 0.3 (`nsDeploy` browser runtime, unchanged)
- Neuro-SAN HOCON / resolved `.network.json` multi-agent networks (`bench_coordinator`, `repair_analyst`, `protocol_steward` + `registry_clerk`, `protocol_archivist`)
- Standard Open Web Technologies: Vanilla ES Modules, HTML5, CSS3, Inline SVG, Web Crypto SHA-256, `MessageChannel` Action Bridge
- Cloudflare Pages (dual HTTPS origins) + Cloudflare Workers AI (`publisher_funded: true` keyless demo router running `@cf/meta/llama-3.3-70b-instruct-fp8-fast`)
- Mozilla Otari (`https://api.otari.ai/api/v1`, `alibaba/qwen3.8-flash`) + BYOK OpenAI-compatible routing
- Node.js 22+ built-in test runner (`node --test`) & Official Stage 1 `conformance/check_site.mjs`

## Mozilla Otari Usage & Feedback (Fill After Testing Your Otari Account)
- **Otari Account Email:** *(Isi email akun `otari.ai` Anda)*
- **Problem Faced & How Otari Could Improve:** *(Isi 1–2 kalimat jujur setelah mencoba `Connect with Otari` di situs live — misalnya kejelasan pesan error antara endpoint US `api.otari.ai` vs EU `eu.api.otari.ai` atau indikator model mana yang paling stabil untuk multi-step tool calling di browser).*

## Links to Include on Devpost
- **Live Site (Origin A — FisherLab Bench):** `https://fisherlab-bench.pages.dev/`
- **Live Peer (Origin B — Protocol Registry):** `https://fisherlab-registry.pages.dev/`
- **Public Source, Fixtures, Apache-2.0 License & Browser Reproducer (No Login Required):** `https://fisherlab-bench.pages.dev/code/`
- **Publisher-Funded Workers AI Router (keyless judge inference):** `https://fisherlab-router.fisherlab-alnov.workers.dev/v1`
- **GitHub Repository (including `doe-repair-core`):** `https://github.com/AlnovVoldigod/fisherlab`
- **YouTube Demo Video (< 2 minutes, human narration):** `https://youtu.be/...`

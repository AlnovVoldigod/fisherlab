# Devpost Submission Draft — FisherLab

## Project Name
**FisherLab — Mid-Experiment Partial Run Repair & Cross-Origin Preregistered DoE Bench**

## Tagline (Short Pitch)
When a run spoils or shifts to Day 2 mid-experiment, deterministic browser linear algebra preserves the locked protocol model, diagnoses newly confounded effects and exact inseparable pairs, compares bounded rescue options honestly side by side, and audits missing combinations across origins—keeping proprietary factor labels inside browser-local `sly_data`.

## Inspiration
Even strong multi-agent LLM DoE advisors (such as Cognizant AI Lab's own `doe-paper` benchmark) document two recurring pain points: LLMs occasionally hallucinate 5-letter defining relations on `2^(7-3)` fractional factorials or miscompute blocked ANOVA sums of squares when skipping code, and chat advisors stop before the hardest real-world laboratory moment—**when Run #3 spoils mid-execution, Run #7 slips into Day 2, or an unfavorable combination is quietly dropped before reporting.**

We built **FisherLab** to show why the **Open Agentic Web** solves a problem a single centralized chatbot cannot:
- **Zero-hallucination browser computation** runs deterministically in the scientist's own browser with zero API key needed.
- **Proprietary factor names & hypotheses** stay strictly in browser-local `sly_data`.
- **Independent cross-origin accountability** lets an independent **Protocol Registry** (Origin B) verify anonymous coded design matrices, catch missing runs or block drift, and issue freshly blinded replication run-sheets—while optionally consulting live community peer **Out of How Many? Trial Desk** (`outofhowmany.pages.dev`) for multiple-testing checks.

## What It Does
1. **FisherLab Bench (Origin A — 3-Agent Neuro-SAN Network `fisherlab_bench`):**
   - **Exact DoE Math Verified Against `doe-paper`:** Implements exact GF(2) defining relations, orthogonal 2-block and 4-block generators (e.g., `Block = AB` on `2^(4-1)` Res IV for `6/6` full rank, and Box-Hunter-Hunter `Blocks = AB, AC (BC)` on `2^3` 4-block 1-rep for `7/7` full rank with fail-closed feasibility checks), numerical alias matrices `A = (X1^T X1)^(-1) X1^T X2` + uncentered column cosines `|cos(X1)|`, exact inseparable linear-pair solver (e.g., `A = B`, `Block(2 vs 1) = C`), Type-III Blocked ANOVA, Lenth PSE, and Bonferroni R-student / Cook's D outlier forensics—verified against all 4 benchmark queries in `cognizant-ai-labs/doe-paper/docs/doe/sample_queries.md`.
   - **Strict Locked-Model Integrity, Pareto-Safe Repair & Honest Trade-offs:** Losing an entire planned block (e.g., `R05–R08` in Polymer `2^(4-1)` or Espresso) NEVER shrinks the model—FisherLab preserves all locked protocol columns, flags unestimable terms and exact inseparable pairs, and withholds incomparable D-efficiency as **N/A (Rank Lost)**. Likewise, moving a run into an unplanned extra block (`R01 -> B3`) NEVER silently expands the locked 5-column model to 6 columns to compare incompatible D-efficiencies; instead, the locked-model audit reports `N/A (Unplanned Block)` while showing the separate 6-column expanded block model explicitly marked non-comparable. One click opens a **side-by-side Repair Comparison Table** (*Exact Re-run* vs *Composite-Score Rescue (Bounded Search)* vs *Targeted Foldover*) with Pareto-dominance and zero-viable-repair guards, labeling added rows as **`planned (unmeasured)`**, disabling strategies that cannot restore full rank, and stating honestly when strategies tie in D-efficiency (Espresso `R03/R07`: both project `94.41%`, composite search halves block `|cos|` `0.50 → 0.25`) versus Polymer `2^(4-1)` (`FL-POLYMER-2026`, losing Block 2 drops rank to `3/6` where `+3` restores full `6/6` rank at `90.71%` vs `+4` reaches `100%` orthogonality, and Foldover is honestly disabled).
   - **Fail-Closed Protocol Identity, Historical Stale-Audit Guards & `sly_data` Privacy:** Custom `UNREGISTERED` experiments are refused fail-closed before opening any consent card; switching protocols clears prior Lab B replication sheets on Bench, clears prior CSV previews on Registry, and disables stale CSV downloads; editing or undoing after a Registry audit immediately marks prior verdicts **`[HISTORICAL AUDIT — STALE]`** with a 1-click Re-audit button; local factor labels stay strictly inside browser-local `sly_data`.

## Evaluation, Conformance & Honest Limitations
- **28/28 Reproducible Labeled Benchmarks (`node scripts/eval_benchmarks.mjs` — full breakdown in `EVALUATION.md`, plus 20/20 unit & regression tests and 12/12 live browser checks at `/code/`; these suites overlap in scope and are NOT summed):**
  - `4/4` exact match on `cognizant-ai-labs/doe-paper` textbook queries (`Q1`–`Q4`).
  - `6/6` (100%) True Positive Rate on dropped runs, block shifts, and 1-byte SHA-256 tampering; `0/4` (0%) False Positive Rate on intact controls; `2/2` (100%) fail-closed refusal on `UNREGISTERED` / unknown IDs.
  - `12/12` partial-repair, locked-model, and edge-integrity regimes verified: True Parity (`FL-LLM-EVAL-2026`), Espresso `R03/R07` & Empty Block 2, Unplanned Extra Block (`R01 -> B3`), Polymer `2^(4-1)` Block 2 Loss (`+3` vs `+4`) & Day-1 Rescue, `2^(7-3)` Res IV (`FL-SCREEN-73`), 4-Block Dominance (`2^3`, 4 blk, 4 rep, `seed="ordinary test"`), Orthogonal 4-Block Generator (`7/7`), All-Runs-Lost guard, Inseparable Pairs (`A=B`, `Block=C`), Planned-`y` Count Parity (`7===7`), and Undo/VIF + Replication Switch consistency.
- **Self-Contained Repro Archive & Verbatim Stage 1 Checker Log:** Judges can download [`fisherlab-repro-kit.zip`](https://fisherlab-bench.pages.dev/code/files/fisherlab-repro-kit.zip) (zero login, zero `npm install`) to run `node --test` and `node scripts/eval_benchmarks.mjs` locally, and inspect the verbatim Stage 1 conformance output (`PASS` / `WARN` / `SKIPPED` separated) at [`CHECKER_LOG.txt`](https://fisherlab-bench.pages.dev/code/files/CHECKER_LOG.txt).
- **Explicit Limitations:** Appended rescue rows are *planned (unmeasured)* until run in the lab; `Composite-Score Rescue` uses bounded deterministic search rather than a global D-optimality guarantee; math scope covers 2-level factorial / fractional-factorial linear + 2FI + additive block models (`k = 2..7`, not curved CCD/RSM); Origin B uses static seeded + browser-local storage (`localStorage`) rather than a central database. Human usability pilot results (`PILOT_PROTOCOL.md`, non-Espresso `2^(4-1)` scenario comparing Spreadsheet vs. FisherLab) should be reported strictly as an `n = 1` exploratory pilot once executed.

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
- **Public Source, Repro ZIP, Verbatim Checker Log, Apache-2.0 License & Live 12-Check Browser Runner (No Login Required):** `https://fisherlab-bench.pages.dev/code/`
- **Downloadable Zero-Dependency Repro Archive:** `https://fisherlab-bench.pages.dev/code/files/fisherlab-repro-kit.zip`
- **Verbatim Official Stage 1 Checker Log:** `https://fisherlab-bench.pages.dev/code/files/CHECKER_LOG.txt`
- **Publisher-Funded Workers AI Router (keyless judge inference):** `https://fisherlab-router.fisherlab-alnov.workers.dev/v1`
- **GitHub Repository (including `doe-repair-core`):** `https://github.com/AlnovVoldigod/fisherlab`
- **YouTube Demo Video (< 2 minutes, human narration):** `https://youtu.be/...`

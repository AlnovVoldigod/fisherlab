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
   - **Exact DoE Math Verified Against `doe-paper`:** Implements exact GF(2) defining relations, numerical alias matrices `A = (X1^T X1)^(-1) X1^T X2`, Type-III Blocked ANOVA, Lenth PSE, and Bonferroni R-student / Cook's D outlier forensics—verified via automated unit tests against all 4 benchmark queries in `cognizant-ai-labs/doe-paper/docs/doe/sample_queries.md`.
   - **Mid-Experiment Partial Run Repair + Explicit View Toggle:** Marking a run as spoiled or shifting its execution block updates the live SVG Confounding Heatmap immediately. One click switches the run-sheet into a **side-by-side Repair Comparison Table** (*Exact Re-run* vs *Minimum D-Optimal Rescue* vs *Targeted Foldover*) showing Rank restoration, D-Efficiency, VIF, and 2FI alias leakage, with 1-click apply and 1-click Undo.
   - **Custom Factorial Builder & Blinded Replication Forest Plot:** Create any `2^k` or `2^(k-p)` design (`k = 2..7`), generate a freshly randomized Lab B replication CSV, and compare Original vs. Replication effects on an inline SVG forest plot.
   - **Privacy-Preserving Cross-Origin Composition:** Uses strict browser-local `sly_data` (local labels like `"Aceh Gayo Grind Size"` never leave the tab), asks explicit visitor consent on `<140`-character anonymous requests before calling Origin B (`protocol_registry`) or `outofhowmany.pages.dev/trial_desk`, and guards irreversible SHA-256 preregistration sealing behind a custom DOM confirmation dialog with `expectedVersion` locking.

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
- **Publisher-Funded Workers AI Router (keyless judge inference):** `https://fisherlab-router.fisherlab-alnov.workers.dev/v1`
- **GitHub Repository (including `doe-repair-core`):** `https://github.com/AlnovVoldigod/fisherlab`
- **YouTube Demo Video (< 2 minutes, human narration):** `https://youtu.be/...`

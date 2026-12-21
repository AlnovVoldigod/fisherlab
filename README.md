# FisherLab — Open Agentic Web DoE Execution, Partial Run Repair & Cross-Origin Protocol Registry

Built for the **[Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/)** (Worldwide Agentic Web MVP Profile 0.3).

- **Live Origin A (FisherLab Bench):** https://fisherlab-bench.pages.dev/
- **Live Origin B (Protocol Registry):** https://fisherlab-registry.pages.dev/
- **Live Publisher-Funded Workers AI Router (keyless judge demo):** https://fisherlab-router.fisherlab-alnov.workers.dev/v1
- **Reproducible Evaluation & Honest Limits:** [EVALUATION.md](EVALUATION.md) (`node scripts/eval_benchmarks.mjs` — 28/28 labeled cases; no false alarms in 4 intact fixtures; 2/2 unregistered/unknown IDs refused)
- **Start here:** [Judge walkthrough and versioned evidence](JUDGE_HANDOFF.md)
- **Synthetic spreadsheet pilot packet (not run):** [PILOT_PROTOCOL.md](PILOT_PROTOCOL.md)
- **Public source, test fixtures and self-contained repro ZIP (no login):** https://fisherlab-bench.pages.dev/code/

## Why FisherLab Exists

Cognizant AI Lab's own [`doe-paper`](https://github.com/cognizant-ai-labs/doe-paper) (*From Fisher to Agents*) demonstrates that multi-agent DoE chat assistants still hallucinate 5-letter defining relations on `2^(7-3)` designs and miscalculate blocked ANOVA sums of squares when an LLM attempts arithmetic in prose — and stops completely before the hardest part of real experimental science: **what happens mid-experiment when a run spoils, shifts to Day 2, or gets silently dropped before publication?**

FisherLab turns Design of Experiments into **two interconnected browser-native Open Agentic Websites** backed by a zero-dependency deterministic math & repair library (**`doe-repair-core`**):

1. **Origin A — `FisherLab Bench` (`sites/fisherlab-bench/`)**
   - **Deterministic browser math** verified against all 4 benchmark queries in `cognizant-ai-labs/doe-paper/docs/doe/sample_queries.md` (exact GF(2) defining relations, exact Type-III Blocked ANOVA, Lenth PSE, and Bonferroni R-student / Cook's D outlier forensics).
   - **Mid-Experiment Partial Run Repair & Honest Decision Explainer:** Mark any run as *spoiled/dropped* or shift it to an unplanned execution block. A plain-language **What changed / What you can still conclude** panel and live SVG confounding heatmap immediately explain which terms lost rank vs. which remain estimable with block-drift bias. One click switches into a **side-by-side Repair Comparison Table** (*Exact Re-run* vs *Composite-Score Rescue (Bounded Search)* vs *Targeted Foldover*) with an **honest trade-off callout** (explicitly stating when composite search ties an exact rerun vs. when it improves D-efficiency or reduces block confounding, and clearly labeling added rows as `planned (unmeasured)` until executed), with 1-click apply and synchronized 1-click Undo across all VIFs and metrics.
   - **Fail-Closed Cross-Origin Protocol Identity:** Custom `UNREGISTERED` designs are explicitly refused before opening any consent card (never audited against another experiment's Protocol ID); Origin B returns `PROTOCOL_NOT_FOUND` on any unmatched ID.
   - **Strict Local `sly_data` Privacy Vault:** Proprietary factor names, units, and hypotheses stay strictly in browser memory; outbound cross-origin requests carry only anonymous coded factor labels (`A..G`), run IDs, and `<140`-char consent summaries.
   - **3-Agent Neuro-SAN Network (`fisherlab_bench`):** `bench_coordinator` (front-man + partner calls), `repair_analyst` (grounded math & repair actions), and `protocol_steward` (sole holder of the `irreversible` SHA-256 preregistration seal behind a DOM confirmation dialog).

2. **Origin B — `FisherLab Protocol Registry` (`sites/protocol-registry/`)**
   - Independent preregistration & execution audit ledger storing **anonymous coded design matrices and canonical SHA-256 commitments only**.
   - **Cross-Origin Missing-Run & Tamper Audit:** If an experimenter or judge deletes a run (e.g., `R03`), shifts `R07` to another block, or alters 1 byte of the protocol, Origin B catches it deterministically — both interactively on its own page and remotely via its public read-only action bridge (`callerOrigins: ["*"]`).
   - **Independent Replication Sheet Generator:** Issues freshly re-randomized blinded run orders (CSV) and compares cross-lab effect directions (`compare_replication`).
   - **2-Agent Neuro-SAN Network (`protocol_registry`):** `registry_clerk` + `protocol_archivist`.

3. **Community Open-Source Package — `doe-repair-core` (`packages/doe-repair-core/`)**
   - Zero-dependency isomorphic ESM library & CLI (`plan`, `repair`, `seal`, `audit`, `analyze`) reusable in any browser app or Node 22+ pipeline.

4. **Live Ecosystem Composition**
   - Origin A composes across origins with **Origin B (`protocol_registry`)** and the live community peer **[Out of How Many? Trial Desk](https://outofhowmany.pages.dev/)** (`trial_desk`) for multiple-testing audits — each gated by an explicit visitor Consent Card.

---

## Quick Verification (Node 22+ & Chrome)

### 1. Run `doe-repair-core` unit tests (verifies all 4 `doe-paper` benchmarks)
```shell
node --test "packages/doe-repair-core/test/*.test.mjs"
```

See [versioned checker evidence](CHECKER_EVIDENCE.md) before citing live conformance. Use the full unit command in [EVALUATION.md](EVALUATION.md) for Bench and Registry as well as core.

### 2. Serve both linked origins locally (two host names keep cookies isolated)
```shell
# Terminal 1 — Origin A (FisherLab Bench)
node ../agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs sites/fisherlab-bench --port 8082 --open-as 127.0.0.1

# Terminal 2 — Origin B (FisherLab Protocol Registry)
node ../agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs sites/protocol-registry --port 8081 --open-as localhost
```

### 3. Run the official Stage 1 Conformance Check (`check_site.mjs`) & Partner Check
```shell
node ../agentic-web-ref/conformance/check_site.mjs https://fisherlab-bench.pages.dev/
node ../agentic-web-ref/conformance/check_site.mjs https://fisherlab-registry.pages.dev/
node ../agentic-web-ref/skills/agentify-website/scripts/check_partner.mjs https://fisherlab-registry.pages.dev/protocol_registry --origin https://fisherlab-bench.pages.dev
```

### 4. Reconfigure Origins (Local Dev ↔ Production HTTPS)
Deploy `sites/fisherlab-bench` and `sites/protocol-registry` to two distinct HTTPS static hosts (`_headers` and `vercel.json` are included for CORS `*` and worker CSP), then run:
```shell
node scripts/configure_origins.mjs \
  --bench https://fisherlab-bench.pages.dev \
  --registry https://fisherlab-registry.pages.dev \
  --publisher-router https://fisherlab-router.fisherlab-alnov.workers.dev/v1
```

## Privacy & Inference Disclosure
- All deterministic design, partial repair, ANOVA, outlier, and SHA-256 verification tools run **100% locally in the browser with zero API key**.
- When using the chat assistant, your chat messages and non-private bench state are sent either to our keyless publisher-funded Cloudflare Workers AI demo router (`https://fisherlab-router.fisherlab-alnov.workers.dev/v1`, running `@cf/meta/llama-3.3-70b-instruct-fp8-fast` with per-IP daily limits) or to the BYOK LLM provider you configure in **AI model settings** (default BYOK router: **Mozilla Otari** `https://api.otari.ai/api/v1` with `alibaba/qwen3.8-flash`). Visitor keys are never sent to the publisher-funded router.
- Local `sly_data` factor labels and private hypothesis notes are never included in partner calls or preregistration envelopes.
- **Workspace backup** is an explicit local JSON download of the active Bench, including measurements and private labels in readable text. It is not auto-saved or uploaded by FisherLab. Keep it private. Restoring that file does not send partner requests or restore an old audit as current. The separate blinded replication CSV contains the original coded schedule, not the current worksheet.
- Bench ANOVA uses measured rows in the original planned blocks. The full set of two-factor interactions is included automatically on supported small designs only when jointly estimable in that scope. Constant responses do not define R²; saturated or numerically exact fits do not supply p-values.
- When testing locally with your own key, delete the saved setup under **Advanced settings (optional)** and close the tab when done.

## License
Apache-2.0 (see `packages/doe-repair-core/package.json`; unchanged reference runtime in `*/runtime/` carries its own `LICENSE.txt`).

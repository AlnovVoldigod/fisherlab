# FisherLab — Open Agentic Web DoE Execution, Partial Run Repair & Cross-Origin Protocol Registry

Built for the **[Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/)** (Worldwide Agentic Web MVP Profile 0.3).

## Why FisherLab Exists

Cognizant AI Lab's own [`doe-paper`](https://github.com/cognizant-ai-labs/doe-paper) (*From Fisher to Agents*) demonstrates that multi-agent DoE chat assistants still hallucinate 5-letter defining relations on `2^(7-3)` designs and miscalculate blocked ANOVA sums of squares when an LLM attempts arithmetic in prose — and stops completely before the hardest part of real experimental science: **what happens mid-experiment when a run spoils, shifts to Day 2, or gets silently dropped before publication?**

FisherLab turns Design of Experiments into **two interconnected browser-native Open Agentic Websites** backed by a zero-dependency deterministic math & repair library (**`doe-repair-core`**):

1. **Origin A — `FisherLab Bench` (`sites/fisherlab-bench/`)**
   - **Zero-hallucination deterministic browser math** verified against all 4 benchmark queries in `cognizant-ai-labs/doe-paper/docs/doe/sample_queries.md` (exact GF(2) defining relations, exact Type-III Blocked ANOVA, Lenth PSE, and Bonferroni R-student / Cook's D outlier forensics).
   - **Mid-Experiment Partial Run Repair:** Mark any run as *spoiled/dropped* or shift it to an unplanned execution block. The SVG confounding heatmap immediately highlights newly aliased or rank-deficient terms, and an explicit view toggle transforms the run-sheet into a **side-by-side Repair Comparison Table** (*Exact Re-run* vs *Minimum D-Optimal Rescue* vs *Targeted Foldover*) with 1-click apply and 1-click Undo.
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

### 2. Serve both linked origins locally (two host names keep cookies isolated)
```shell
# Terminal 1 — Origin A (FisherLab Bench)
node ../agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs sites/fisherlab-bench --port 8080 --open-as 127.0.0.1

# Terminal 2 — Origin B (FisherLab Protocol Registry)
node ../agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs sites/protocol-registry --port 8081 --open-as localhost
```

### 3. Run the official Stage 1 Conformance Check (`check_site.mjs`) & Partner Check
```shell
node ../agentic-web-ref/conformance/check_site.mjs http://127.0.0.1:8080/ --local-site
node ../agentic-web-ref/conformance/check_site.mjs http://localhost:8081/ --local-site
node ../agentic-web-ref/skills/agentify-website/scripts/check_partner.mjs http://localhost:8081/protocol_registry --origin http://127.0.0.1:8080
```

### 4. Configure Production HTTPS Origins Before Deployment
Deploy `sites/fisherlab-bench` and `sites/protocol-registry` to two distinct HTTPS static hosts (e.g., Cloudflare Pages, GitHub Pages + Vercel, or Netlify; `_headers` and `vercel.json` are included for CORS `*` and worker CSP), then run:
```shell
node scripts/configure_origins.mjs \
  --bench https://your-bench-origin.example \
  --registry https://your-registry-origin.example
```

## Privacy & Inference Disclosure
- All deterministic design, partial repair, ANOVA, outlier, and SHA-256 verification tools run **100% locally in the browser with zero API key**.
- When using the chat assistant, your chat messages and non-private bench state are sent to the LLM provider you configure in **AI model settings** (default BYOK router: **Mozilla Otari** `https://api.otari.ai/api/v1` with `alibaba/qwen3.8-flash`, or optional `publisher_funded` Worker in `worker/publisher-router.js`).
- Local `sly_data` factor labels and private hypothesis notes are never included in partner calls or preregistration envelopes.
- When testing locally with your own key, delete the saved setup under **Advanced settings (optional)** and close the tab when done.

## License
Apache-2.0 (see `packages/doe-repair-core/package.json`; unchanged reference runtime in `*/runtime/` carries its own `LICENSE.txt`).

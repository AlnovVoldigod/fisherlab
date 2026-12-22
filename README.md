# FisherLab: repair a broken experiment

Two agentic websites for the **[Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/)** (MVP profile 0.3). When runs in a two-level factorial experiment are lost or moved, FisherLab shows which effects can still be estimated, what each repair really buys, and lets a second site check the run sheet against the plan.

- **Bench:** https://fisherlab-bench.pages.dev/
- **Protocol Registry:** https://fisherlab-registry.pages.dev/
- **Source, tests and evidence without a login:** https://fisherlab-bench.pages.dev/code/
- **Three-minute walkthrough:** [JUDGE_HANDOFF.md](JUDGE_HANDOFF.md)
- **What is tested and what is not:** [EVALUATION.md](EVALUATION.md) (`node scripts/eval_benchmarks.mjs`, 34 labelled cases)

## The problem

Lost runs are an old problem: NIST has a section on [repairing a design](https://www.itl.nist.gov/div898/handbook/pri/section5/pri522.htm), and JMP documents [assessing the impact of lost runs](https://www.jmp.com/support/help/en/15.2/jmp/assessing-the-impact-of-lost-runs.shtml). Those tools need a licence or statistical skill, and an AI agent cannot call them from another website.

Cognizant AI Lab's [`doe-paper`](https://github.com/cognizant-ai-labs/doe-paper) covers design choice, randomization, analysis and outliers with a team of agents. Its own test notes report wrong defining relations in some runs and wrong blocked-ANOVA sums of squares in two of four runs, when the model worked in text instead of running code. Its agents can advise reruns and re-blocking. FisherLab adds a computed answer to one narrower question: *these runs are gone, so which runs should I add, and what do I get?*

## What each part does

**Bench** (`sites/fisherlab-bench/`)
- Compares three repairs on the original model: repeat the lost runs, a bounded search, and a foldover. For each it shows the information kept from the plan, the width of 95% intervals and the spare runs left to estimate noise. D-efficiency per run is shown too, but it hides the cost of having fewer runs.
- Blocked ANOVA, effect estimates and outlier checks. The code reproduces Q1 to Q4 of the 10 sample queries in `doe-paper`.
- A real case: 4 blocks of Yates' 1933 potato trial with 7 of 32 plots missing (via the MIT-licensed `agridat` package).
- Three agents: `bench_coordinator`, `repair_analyst`, `protocol_steward`.

**Protocol Registry** (`sites/protocol-registry/`)
- Compares every reported row with the plan and finds missing, moved, off-target and unmeasured runs. It refuses unknown run IDs, and a different plan under a registered ID.
- The plan comes from its ledger of four examples, or travels with the request as a sealed plan with its SHA-256.
- Two agents: `registry_clerk`, `protocol_archivist`.

**`doe-repair-core`** (`packages/doe-repair-core/`): the same code as a dependency-free Apache-2.0 library and command-line tool.

The Bench also calls [Out of How Many?](https://outofhowmany.pages.dev/), an independent community site, for multiple-testing questions.

## Limits

- Two-level factorial designs with 2 to 7 factors only. No response surfaces, mixtures or split-plots.
- Run reports are self-declared, seal dates come from the visitor's device, and both sites have the same author. The audit checks consistency, not honesty.
- Interval widths assume the same noise as planned. Repairs are projections until the new runs are measured, and the search is not a proven optimum.
- Except for the 1933 trial, the data is synthetic. No user study has been completed.

---

## Quick Verification (Node 22+ & Chrome)

### 1. Run `doe-repair-core` unit tests (includes `doe-paper` Q1 to Q4)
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
- The page's own calculations run in the browser and need no key.
- The Registry check sends coded rows (run ID, block, coded settings, status) and the plan's SHA-256, plus the sealed plan if it is your own. It sends no measurements, factor names or notes.
- Without a key, chat messages and the results the agents read, which can include measurements, go to our demo router (`@cf/meta/llama-3.3-70b-instruct-fp8-fast` on Cloudflare Workers AI) with per-visitor and shared limits. With your own key they go to your provider; the default is Mozilla Otari with `alibaba/qwen3.8-flash`. A visitor's key is never sent to our router.
- Factor names and private hypothesis notes stay in this browser and are never included in partner calls or preregistration envelopes.
- **Workspace backup** is an explicit local JSON download of the active Bench, including measurements and private labels in readable text. It is not auto-saved or uploaded by FisherLab. Keep it private. Restoring that file does not send partner requests or restore an old audit as current. The separate blinded replication CSV contains the original coded schedule, not the current worksheet.
- Bench ANOVA uses measured rows in the original planned blocks. The full set of two-factor interactions is included automatically on supported small designs only when jointly estimable in that scope. Constant responses do not define R²; saturated or numerically exact fits do not supply p-values.
- When testing locally with your own key, delete the saved setup under **Advanced settings (optional)** and close the tab when done.

## License
Apache-2.0 (see `packages/doe-repair-core/package.json`; unchanged reference runtime in `*/runtime/` carries its own `LICENSE.txt`).

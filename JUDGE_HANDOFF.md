# FisherLab: what can your experiment still tell you?

**Use the synthetic Polymer example.** A failed print batch takes four of eight runs away. FisherLab shows which conclusions are no longer supported, compares how to regain estimability, and asks a second origin to check the missing runs against the coded plan.

## Judge walkthrough (no account, key, or model call)

1. Open [FisherLab Bench](https://fisherlab-bench.pages.dev/). Select **Polymer 3D-Print 2^(4-1) Res IV** and click **Simulate: Lose Entire Block 2**. Locked rank drops from **6/6 to 3/6**; D-efficiency is unavailable. The unchanged model is the important part.
2. Click **Switch to Repair Comparison Table**. **Composite +3** gets back to 6/6 with **90.71% projected D-efficiency / VIF 1.286**. **Exact +4** gets back to 6/6 with **100% / VIF 1**. Foldover cannot regain rank here. Choose the +3 plan if limited to three prints, or +4 if the fourth print is affordable and higher projected efficiency matters.
3. Without applying either option, click **Verify Live on Protocol Registry (Origin B, Zero-Key)** and allow the consent card. The Registry reports **R05–R08 missing** and **locked rank 3/6** independently of the Bench display. It audits in a second web origin; it is not a second institution. No outcome y, descriptive factor name or private note is needed by this audit.
4. From the comparison table, apply +3 if you want to see the three **planned, unmeasured** rows. Undo returns to the damaged sheet. After a change or Undo the prior audit is historical until refreshed.

## Evidence, separated by version

- **Observed public r2771829 (22 December 2026, 04:10 WIB):** [Bench build 958c33a6](https://958c33a6.fisherlab-bench.pages.dev/) and [Registry build 56f70559](https://56f70559.fisherlab-registry.pages.dev/) passed P1–P6 in the [official checker at 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md), with exit 0 on each. P2 used the publisher-funded router (HTTP 200); the Otari BYOK path was not tested. Grounded actions and consent are the checker's scripted tests.
- **Later candidate:** adds bounded repair across available original blocks, measured-response status, revision-aware Lab B comparisons, clearer Registry simulation and CSV handling, and judge-facing evidence. Do not use the r2771829 result as evidence for a later release; check that release separately.
- **Reproducibility:** [public source and ZIP](https://fisherlab-bench.pages.dev/code/). In an extracted repro folder (Node 22+, no npm install), run:

    ~~~text
    node --test packages/doe-repair-core/test/core.test.mjs sites/fisherlab-bench/tests/bench.test.mjs sites/protocol-registry/tests/registry.test.mjs
    node scripts/eval_benchmarks.mjs
    ~~~

    The **12 browser checks**, unit suite, and **28 labeled benchmark cases** overlap; do not add their counts. Browser checks are not the official checker. See [checker evidence by release](CHECKER_EVIDENCE.md) for separate historical verdicts. Raw runner logs are retained separately and not packaged.
- **Impact, not yet measured:** the +3 versus +4 example is a simulated design comparison, not one fewer print actually run in a lab. The spreadsheet pilot packet is ready. No participant has been tested.

## Before submission

Judges can decide without opening either site. Put the **3/6 → 6/6, three vs. four additional runs** decision in the opening text, browser footage and at least one genuine screenshot. Record and narrate the browser demo yourself, keep it **under two minutes**, publish it on YouTube, and include English materials or an English translation. Do not list or upload an unrecorded video. Keep both public origins accessible through judging. See the [official rules](https://cognizant-agenticweb.devpost.com/rules) and [submission page](https://cognizant-agenticweb.devpost.com/).

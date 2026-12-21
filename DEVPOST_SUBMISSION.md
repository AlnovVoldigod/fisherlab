# FisherLab: Recover a Broken Experiment
**Working submission draft. Do not submit until the public demo video, website screenshot, and tested release match.**

## Short description

When experimental runs go missing, FisherLab shows which effects you can still estimate and compares what each proposed repair costs. A second agentic site checks the deviations against the original coded plan without needing measurements or private factor names.

## The decision we demo

A synthetic four-factor Polymer experiment loses every run in Block 2. FisherLab keeps the original model instead of deleting the missing block column: locked rank drops from **6/6 to 3/6**. A **three-run** plan regains full rank at **90.71% projected D-efficiency**; an exact **four-run** rerun reaches **100%**. A foldover does not resolve the deficiency in this case. The three-run plan is useful when print time is limited, and the four-run repeat remains a valid option. Every added row is labeled planned and unmeasured.

## Why two agentic websites?

- **Bench** prepares designs, explains lost estimability, and compares exact reruns, bounded composite search, and foldover using deterministic browser computation.
- **Protocol Registry** exposes a read-only audit on another origin. After the visitor approves the request, the Registry checks the coded run IDs and deviations against the original protocol and reports run compliance separately from model rank. The demonstrated zero-key audit works without a model request.
- The sites publish agent manifests, runnable networks, and grounded actions. An assistant can use these capabilities, but model text does not decide the numerical result. The reproducible core is Apache-2.0 and runs without npm dependencies.

## What is verified

- **Observed public r2771829:** official Stage 1 **P1–P6 PASS** on both public origins (22 December 2026 WIB). The benchmark harness has **28 labeled cases**. The browser checks and unit tests overlap with that harness; we report them separately.
- The later candidate adds scoped multi-block repair, separates scheduled design from measured responses, and recomputes Lab B directions after Original edits. Zero/near-zero estimates are inconclusive, not sign matches. A fresh Stage 1 run is required before claiming that result for a later release.
- The examples are synthetic. Projected rank and D-efficiency are not measurements. The Registry uses seeded and browser-local storage, not an institutional write-once service. The bounded repair search does not promise a global optimum. The human pilot has not yet been run.

## Links and required assets

- Site: [FisherLab Bench](https://fisherlab-bench.pages.dev/)
- Second origin: [Protocol Registry](https://fisherlab-registry.pages.dev/)
- Source, tests, and reproducibility ZIP: [FisherLab /code/](https://fisherlab-bench.pages.dev/code/)
- **Required:** Insert public YouTube URL after the entrant records their own narration over a real browser walkthrough, under two minutes.
- **Required:** Attach at least one genuine screenshot of the demonstrated website; the Polymer comparison shot is the strongest.
- **Optional:** Otari feedback only after actually trying it. Publisher-funded model verification is not Otari BYOK verification.

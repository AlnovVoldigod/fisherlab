# FisherLab in three minutes

No account, key or AI model is needed for steps 1 to 4.

1. Open [FisherLab Bench](https://fisherlab-bench.pages.dev/) and click **Try the failed print batch**, then **Lose all of Block 2**. Six estimable terms become **3 of 6**.
2. Click **Compare repairs**. **+3 runs** brings all six back but keeps 79.4% of the planned information, with 95% intervals **3.62 times** as wide as planned. **+4 runs** restores the plan. D-efficiency per run (90.71%) hides that difference, so both are shown.
3. Click **Check on Protocol Registry** and approve. The second site receives coded rows and finds R05 to R08 itself.
4. Try to fool it. Choose **Build a custom factorial design**, then seal it as `FL-COFFEE-2026`: refused, because that ID belongs to another plan. Seal it under your own ID and check it: unmeasured runs are reported as such. Clear a measurement in the espresso example and check again: no green result.
5. Click a sample question in **Ask the assistant to do it**. Without a key the demo model has a daily limit; you can add your own key in AI model settings.
6. Load **Real data: 1933 potato trial**. Seven of 32 plots are missing in the published source.

## What to know

- Run reports are self-declared and both sites are ours. This is a consistency check, not proof of honesty.
- The ledger holds four example plans. A plan you seal is sent with the request and is not stored there.
- Except for the 1933 trial, all data is synthetic. The [pilot](PILOT_PROTOCOL.md) has not been run.
- Stage 1 results are listed per release in [CHECKER_EVIDENCE.md](CHECKER_EVIDENCE.md). A result never covers a later build.

## Reproduce

Download the ZIP from [/code/](https://fisherlab-bench.pages.dev/code/), extract it, and with Node 22 or later run:

~~~text
node --test packages/doe-repair-core/test/core.test.mjs sites/fisherlab-bench/tests/bench.test.mjs sites/fisherlab-bench/tests/audit-honesty.test.mjs sites/protocol-registry/tests/registry.test.mjs
node scripts/eval_benchmarks.mjs
~~~

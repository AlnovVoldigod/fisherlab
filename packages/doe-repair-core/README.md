# doe-repair-core

Zero-dependency isomorphic JavaScript (Browser ES Modules + Node 22+) engine and CLI for:

- **Exact `2^k` and `2^(k-p)` Factorial Generation & GF(2) Defining Relations** (no LLM-hallucinated alias words).
- **Exact Numerical Alias Matrix** `A = (X1^T X1)^(-1) X1^T X2`, column-pivot rank detection, VIF, and D-efficiency even on damaged or off-target designs.
- **Type-III Blocked ANOVA, Lenth PSE, and Bonferroni R-Student / Cook's D Outlier Forensics** — unit-tested against Q1 to Q4 of the 10 sample queries in `cognizant-ai-labs/doe-paper`.
- **Mid-Experiment Partial Run Repair Optimizer:** Diagnoses spoiled runs or unplanned block splits and compares *Exact Re-run*, *Bounded Composite-Score Rescue*, and *Targeted Foldover* side by side, with `comparePrecision` reporting information kept and 95% interval width relative to the intact plan.
- **Canonical SHA-256 Protocol Commitments & Missing-Run Auditing:** Strips local private labels (`sly_data`), seals coded design matrices, detects 1-byte tampering, and finds omitted, moved, off-target and unmeasured runs in a full run report. Reports are self-declared: this checks consistency, not honesty.

## CLI Usage
```shell
node bin/doe-repair.mjs plan --factors 7 --fraction 3 --seed my-trial
node bin/doe-repair.mjs repair --plan plan.json --drop R03 --shift R07:2
node bin/doe-repair.mjs seal --plan plan.json --id FL-TRIAL-01 --title "Anonymous Trial"
node bin/doe-repair.mjs audit --protocol envelope.json --runs reported-runs.json
```

## Library Usage
```js
import {
  generateFactorialPlan,
  diagnoseRunSheet,
  proposeRepairStrategies,
  analyzeExperiment,
  createPublicProtocolEnvelope,
  auditExecutionAgainstProtocol,
} from "./src/index.mjs";
```

## Tests
```shell
node --test "test/*.test.mjs"
```

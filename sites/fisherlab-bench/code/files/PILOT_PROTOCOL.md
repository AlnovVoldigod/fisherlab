# 10-Minute Human Pilot Protocol (Non-Espresso Scenario)

> **Reporting Rule (Honesty First):** If tested with 1 participant, report the result strictly as an **`n = 1` exploratory pilot** (not general statistical proof of adoption). Record every false alarm, confusion point, and unresolved step honestly alongside successes.

---

## Scenario (Non-Espresso): Polymer 3D-Printing `2^(4-1)` Res IV Screening (`FL-POLYMER-2026`)
A materials lab preregistered an 8-run, 2-block `2^(4-1)` Resolution IV experiment testing 4 factors (`A` Nozzle Temp, `B` Layer Height, `C` Print Speed, `D` Cooling Fan) on PETG tensile strength (`MPa`).
Midway through printing:
1. **Deviation 1:** `R03` delaminated mid-print and was **spoiled/dropped**.
2. **Deviation 2:** `R07` was reprinted on a second filament spool (**Block 2 → Block 1** shift).
3. **Trap Check (False-Alarm Control):** Ask the participant to also inspect an **intact** run-sheet (`FL-LLM-EVAL-2026`, zero deviations) and verify whether anything is broken (tests false-alarm rate).
4. **Custom-Design Integrity Check:** Ask the participant to create a custom unsealed design and try clicking *Verify Live on Protocol Registry* — observe whether they understand why FisherLab refuses `UNREGISTERED` instead of auditing against another protocol.

---

## Side-by-Side Comparison Task (10 Minutes Total)

Give 1 tester who has **never seen FisherLab before** both tools on the exact same 2 deviations (`R03` spoiled, `R07` shifted block):

### Part A — Baseline Spreadsheet (5 minutes)
Give the tester the 8-run table (planned vs. reported CSV) in Excel / Google Sheets and ask:
1. Which specific runs deviated from the preregistered plan?
2. Can you still estimate all 4 main effects (`A, B, C, D`) and the Block effect without rank loss?
3. What is the minimum rescue plan you would run next — `+1` exact repeat, `+2` D-optimal runs, or `+4` foldover — and why?

### Part B — FisherLab Live HTTPS (`https://fisherlab-bench.pages.dev/`) (5 minutes)
Ask the tester to:
1. Select **`Polymer 3D-Print 2^(4-1) Res IV`** (or reproduce the same `R03` spoil + `R07` shift).
2. Read the plain-language **What changed / What you can still conclude** panel.
3. Click **`Verify Live on Protocol Registry (Origin B, Zero-Key)`**, read the Consent Card, and approve it.
4. Click **`Switch to Repair Comparison Table`**, read the honest trade-off callout, and choose between `+1`, `+2`, or `+4` planned rescue runs (then test `Apply` + `Undo`).
5. *(Bonus — strongest evidence!)* Click **Generate Blank Sheet / Download CSV** in the Independent Replication panel and verify whether they can follow the blinded replication order cleanly.

---

## Pilot Scorecard Template (Fill & Include Honestly in Devpost / Video)

| Metric | Spreadsheet Baseline | FisherLab (`https://fisherlab-bench.pages.dev/`) |
|---|---|---|
| True deviations found (out of 2: `R03` drop + `R07` block shift) | `___ / 2` | `___ / 2` |
| Rank-loss / estimability question answered correctly? | Yes / No | Yes / No |
| False alarms on intact control (`FL-LLM-EVAL-2026`) | `___` | `___` |
| Time to reach a justified rescue decision (mm:ss) | `__:__` | `__:__` |
| Rescue option chosen (`+1` / `+2` / `+4`) & stated reason | *(quote tester)* | *(quote tester)* |
| Confusion points or UI flaws observed (be brutally honest!) | — | *(list exact issues)* |
| Able to reproduce blinded replication sheet? | — | Yes / No |

**Participant profile (anonymized):** *(e.g., 1 undergraduate engineering student / data analyst who had never seen FisherLab before; date tested)*
**Explicit limit:** *Single-participant (`n = 1`) pilot conducted on a simulated printing failure; confirms task comprehension and deviation-audit usability on one non-Espresso scenario, not population-wide lab efficacy.*

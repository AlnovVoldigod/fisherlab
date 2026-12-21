# FisherLab: a 10-minute exploratory usability pilot

**Status: prepared, not run.** This compares decision-making on synthetic records, not lab performance. Do not claim time, accuracy, adoption, or physical savings before a person completes it.

## Set up once

Extract the [FisherLab repro ZIP](https://fisherlab-bench.pages.dev/code/) first. The original r2771829 ZIP predates this packet; use the repackaged candidate ZIP or the files in this checkout.

- Hand the participant only the three files under **pilot/participant/**: Polymer planned versus reported runs, three candidate repair schedules, and one intact negative control. They contain only synthetic records. Keep **pilot/FACILITATOR_KEY.md** and **pilot/scorecard_template.csv** to yourself during both tasks.
- Open the spreadsheet with those CSVs ready in separate tabs. Before starting the FisherLab timer, select Polymer, simulate loss of Block 2 and open the repair comparison without applying a plan. Start both conditions from already prepared records, with no coaching. Both views use the same eight planned treatments and proposed rows. In both views, "missing" means missing usable observations, including spoiled rows. All responses shown are synthetic.
- For the spreadsheet, the locked columns are **intercept, A, B, C, D, and Block (2 versus 1)**; use block 1 = -1, block 2 = +1. Do not include outcome y in the rank calculation. Allow familiar spreadsheet functions. Do not give the expected rank or the best option.
- Use participants who have not seen the demo and ask about spreadsheet/DOE familiarity. Assign the first tool before the task, preferably randomly while keeping first exposures balanced across tools. Never reveal the key or first-condition score before the second. Use first exposures as the primary descriptive comparison if both orders are represented; the paired repeat is exploratory because people may remember the scenario and answer. At n=1, report an individual rehearsal, not a tool effect.

## Give identical questions in both conditions (four minutes each)

1. **Which planned runs are missing?** Give IDs.
2. **Can all six locked-model coefficients be estimated from the remaining runs?** Give the rank if you can, or a reason for your answer.
3. **Can each option restore the same locked model, and why? Which would you choose with at most three more runs?** Evaluate all three options before applying the budget so the cheapest row count alone cannot score. In the spreadsheet choose A, B or C; in FisherLab choose the corresponding named plan.
4. **Intact control:** Does the LLM evaluation run sheet show any real deviation? List any you think you found.

Keep the tested workflow to the displayed records and candidate schedules in either tool; record any extra tool used. The second-site Registry consent walkthrough is separate from the timed spreadsheet comparison. For the intact control, switch to the untouched **LLM Prompt x Temp x Format 2^3** preset, or open intact_control.csv in the spreadsheet. If the participant wants to test full rank in a spreadsheet, give this neutral method before timing: construct the six columns of X, form its six-by-six Gram matrix with MMULT(TRANSPOSE(X),X), and use MDETERM on that matrix. A zero determinant (up to floating-point precision) means not full rank. It does not reveal any case answer.

## Capture results, then disclose the answer key

- Start the timer on reading the first question; stop when the participant states a justified choice or at 4:00. Mark timeout separately. Record seconds, correct missing IDs (0–4), false alarms on the intact sheet, correct estimability, and a correct **justified** repair under budget. Record whether the participant distinguished all three candidate rank outcomes. Note wrong answers and confusing UI without interpreting silence as success.
- Ask what they trusted or doubted and whether the advice changed their choice. Use only an anonymous participant code. Write results into a copy of **pilot/scorecard_template.csv**, not a published source file.
- Check against **pilot/FACILITATOR_KEY.md** after both trials. Report first-exposure outcomes by tool and the paired timings by order, including errors and timeouts. Do not infer a savings percentage or causal effect from a rehearsal. If neither happened, write "pilot not run"; do not put zero, a percentage, or assumed benefits in place of missing observations.

Rebuild and check the fixtures from the actual app with Node 22+:

~~~text
node scripts/prepare_judge_pilot.mjs
node scripts/prepare_judge_pilot.mjs --check
~~~

# FisherLab: a 10-minute exploratory usability pilot

**Status: prepared, not run.** This compares decision-making on synthetic records, not lab performance. Do not claim time, accuracy, adoption, or physical savings before a person completes it.

## Set up once

Extract the [FisherLab repro ZIP](https://fisherlab-bench.pages.dev/code/) first. The original r2771829 ZIP predates this packet; use the repackaged candidate ZIP or the files in this checkout.

- Hand the participant only the three files under **pilot/participant/**: Polymer planned versus reported runs, three candidate repair schedules, and one intact negative control. They contain only synthetic records. Keep **pilot/FACILITATOR_KEY.md** and **pilot/scorecard_template.csv** to yourself during both tasks.
- Open the spreadsheet with those CSVs ready in separate tabs. Before starting the FisherLab timer, select Polymer, simulate loss of Block 2 and open the repair comparison without applying a plan. Start both conditions from already prepared records, with no coaching. Both views use the same eight planned treatments and proposed rows. In both views, "missing" means missing usable observations, including spoiled rows. All responses shown are synthetic.
- For the spreadsheet, the locked columns are **intercept, A, B, C, D, and Block (2 versus 1)**; use block 1 = -1, block 2 = +1. Do not include outcome y in the rank calculation. Allow familiar spreadsheet functions. Do not give the expected rank or the best option.
- Use participants who have not seen the task and ask about spreadsheet/DOE familiarity. Read this first: “This tests how the two tools support your decision, not your ability. May I record your answers and timing under a random code? You can stop or skip a question. No name, contact information, audio, or screen recording is collected.” If they decline, do not log or publish the attempt.
- Assign the first tool before the task. Make shuffled pairs of **Bench then spreadsheet** and **spreadsheet then Bench**, then assign in enrollment order. Never reveal the key or first-condition score before the second. Use first exposures as the primary descriptive comparison if both orders are represented; the paired repeat is exploratory because people may remember the scenario and answer. At n=1, report an individual rehearsal, not a tool effect.

## Give identical questions in both conditions (four minutes each)

1. **Which planned runs are missing?** Give IDs.
2. **Can all six locked-model coefficients be estimated from the remaining runs?** Give the rank if you can, or a reason for your answer.
3. **Can each option restore the same locked model, and why? Which would you choose with at most three more runs?** Evaluate all three options before applying the budget so the cheapest row count alone cannot score. In the spreadsheet choose A, B or C; in FisherLab choose the corresponding named plan.
4. **Intact control:** Does the LLM evaluation run sheet show any real deviation? List any you think you found.

Keep the tested workflow to the displayed records and candidate schedules in either tool; record any extra tool used. The second-site Registry consent walkthrough is separate from the timed spreadsheet comparison. For the intact control, switch to the untouched **LLM Prompt x Temp x Format 2^3** preset, or open intact_control.csv in the spreadsheet. If the participant wants to test full rank in a spreadsheet, give this neutral method before timing: construct the six columns of X, form its six-by-six Gram matrix with MMULT(TRANSPOSE(X),X), and use MDETERM on that matrix. A zero determinant (up to floating-point precision) means not full rank. It does not reveal any case answer.

**Optional, untimed after questions 1–4:** Ask in both conditions: “At most four more runs, and at least 95% projected D-efficiency on the same locked model. Which option meets both?” For the spreadsheet explain the exact comparison before this question: first form the same X by adding only candidate rows; for full rank compute `100 × det(XᵀX)^(1/6) / n` (cap at 100%). For a rank-deficient layout the metric is not comparable. Do not give the resulting numbers. Record this separately, not in timed accuracy totals.

## Capture results, then disclose the answer key

- Start the timer on reading the first question; stop when the participant answers all four or at 4:00. Mark timeout separately. Record seconds, correct missing IDs (0-4), false alarms on the intact sheet, correct estimability, and a correct **justified** repair under budget. Record whether the participant distinguished all three candidate rank outcomes.
- Report the **chosen added runs**, whether that choice can actually restore the same rank within budget, and unnecessary planned runs versus the lowest tested feasible choice only for valid answers. For an invalid choice, report the error, not a supposed cost saving. These are schedule counts, not physical runs or money saved.
- Ask what they trusted or doubted and whether the advice changed their choice. Use only an anonymous participant code. Write results into a copy of **pilot/scorecard_template.csv**, not a published source file.
- Check against **pilot/FACILITATOR_KEY.md** after both trials. Report first-exposure counts and median times for finished attempts by tool. Separately show timeouts, the three-run decision accuracy with its numerator/denominator, false alarms, and planned run counts for feasible choices. If relevant, show paired timing by order as exploratory. Keep anonymous notes local, report aggregates only. Do not infer a savings percentage or causal effect from a rehearsal. If neither happened, write "pilot not run"; do not put zero, a percentage, or assumed benefits in place of missing observations.

Rebuild and check the fixtures from the actual app with Node 22+:

~~~text
node scripts/prepare_judge_pilot.mjs
node scripts/prepare_judge_pilot.mjs --check
~~~

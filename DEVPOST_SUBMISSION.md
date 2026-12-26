# FisherLab: repair a broken experiment

**Draft. Before submitting: add the video, and check that all four sample questions answer correctly with a real model, five times in a row.**

## Tagline

When runs in an experiment fail, FisherLab shows what you can still learn, what each repair really buys, and lets a second site check the run sheet against the plan.

## What it does

A 3D-print strength test needs eight prints to separate six model terms. One batch fails and four prints are lost. Only **3 of 6** terms can still be estimated.

FisherLab compares ways back, on the original model:

| Repair | Terms | Information kept | 95% intervals |
|---|---|---|---|
| +3 best runs found by search | 6 of 6 | 79.4% | 3.6 times as wide as planned |
| +4, repeat the lost runs | 6 of 6 | 100% | same as planned |

The usual per-run score (D-efficiency) rates the three-run plan at 90.71%, which looks almost as good. It is not: one spare run is left to estimate noise. FisherLab shows both numbers and suggests the fourth print.

Then a **second website** checks the run sheet. After you approve, the Bench sends coded rows (run ID, block, coded settings, status) and the plan's SHA-256. The Registry works out by itself which runs are missing, moved, off target or not measured. It never sees measurements, factor names or notes.

You can also load a **real case**: four blocks of a 1933 potato trial published by F. Yates, with 7 of 32 plots missing.

## Why it needs agents and two sites

- Ask in plain words: "I lost R03 and moved R07. What now?" Three agents record the event, run the calculation and explain the result. The page does the maths. The free demo checks each reply against the results: a figure that is not in them is replaced by the computed answer or flagged.
- The Bench and the Registry are separate agentic websites with their own networks. Each can be called by other agent sites through read-only actions, with the visitor's consent. Any site can send its own two-level design to `propose_repairs`, or its own sealed plan to `audit_execution`.
- The Bench also calls an independent community site, *Out of How Many?*, which estimates how often luck alone would produce a best result.

## Who it is for

Students, small labs and makers who run two-level factorial experiments without a JMP or Design-Expert licence, and reviewers who want to know whether the reported runs match the plan.

## Security and privacy

- Every cross-site request shows its content first and is sent only after approval. The audit is cancelled if the run sheet changes in between.
- Factor names and notes never leave the browser. Measurements are not sent to the Registry. If you use the assistant for analysis, results that include measurements go to the model provider.
- Text returned by other sites is treated as data, not instructions. The demo router accepts only this project's tools and origins and has per-visitor and shared limits. A visitor's own key goes only to their provider, and the router's figure checks do not cover those replies.
- Strict Content Security Policy, Trusted Types, and no HTML injection in our code.

## Which model answers

Without a key: Llama 3.3 70B on Cloudflare Workers AI, paid for by us, with a daily limit. When it is used up, the chat says so and asks for your own key; everything on the page still works. With your own key: your provider, through AI model settings.

## What we share

`doe-repair-core`: the design, repair, analysis and audit code as a dependency-free Apache-2.0 library and command-line tool, with tests, at [/code/](https://fisherlab-bench.pages.dev/code/).

## What it does not claim

- JMP already documents [assessing the impact of lost runs](https://www.jmp.com/support/help/en/15.2/jmp/assessing-the-impact-of-lost-runs.shtml), and commercial and R tools cover far more designs. We did not find a free browser tool that agents can call and that lets a second site check the runs.
- Run reports are self-declared and both sites are ours. The audit checks consistency, not honesty. Seal dates come from the visitor's device.
- Except for the 1933 trial, the examples are synthetic. No user study has been completed yet. *(Replace with raw counts once the pilot has been run.)*

## Links

- Site to submit (Bench): https://fisherlab-bench.pages.dev/
- Second site (Registry): https://fisherlab-registry.pages.dev/
- Source, tests and evidence: https://fisherlab-bench.pages.dev/code/
- Video: *add the public YouTube link*
- Screenshot: upload `submission/screenshots/1-repair-comparison.png` (live site, 26 December 2026)

Search terms: design of experiments, factorial experiment, missing runs, reproducibility, preregistration, open agentic web, multi-agent, Neuro SAN, consent, 3D printing.

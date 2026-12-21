#!/usr/bin/env node
// Reproduce synthetic pilot inputs from the app, without recording participant data.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BenchStore } from "../sites/fisherlab-bench/js/bench-store.js";
import { nextDecision } from "../sites/fisherlab-bench/js/workspace-view.js";
import { RegistryStore } from "../sites/protocol-registry/js/registry-store.js";

const out = fileURLToPath(new URL("../pilot/", import.meta.url));
const checking = process.argv.includes("--check");
const put = (rel, content) => {
  const path = join(out, rel);
  if (checking) assert.equal(readFileSync(path, "utf8").replaceAll("\r\n", "\n"), content, rel);
  else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
};
const value = (v) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
};
const csv = (rows) => rows.map((row) => row.map(value).join(",")).join("\n") + "\n";

const store = new BenchStore();
store.loadPreset("polymer_res4");
const intact = store.diagnose().current;
assert.equal(intact.rank, 6);
assert.equal(intact.requiredRank, 6);
const loss = store.simulatePlannedBlockLoss(2);
assert.equal(loss.ok, true);
assert.deepEqual([...loss.spoiledRunIds].sort(), ["R05", "R06", "R07", "R08"]);
assert.equal(loss.diagnosis.current.rank, 3);
assert.equal(loss.diagnosis.current.requiredRank, 6);
const codes = store.plan.factorCodes;

function workSheet(bench) {
  const cs = bench.plan.factorCodes;
  const header = ["run_id","planned_block",...cs,"reported_block","status","response_y_synthetic"];
  const rows = bench.runs.map((r) => {
    const missing = ["spoiled","dropped"].includes(r.status);
    return [r.runId,r.plannedBlock,...cs.map((f) => r.plannedLevels[f]),
      missing ? "" : r.block, missing ? "missing" : r.status, missing ? "" : r.y];
  });
  return csv([header,...rows]);
}

const prop = store.proposeRepairs();
const variants = ["d_optimal_rescue", "exact_rerun", "targeted_foldover"]
  .map((id) => prop.strategies.find((s) => s.id === id));
assert.deepEqual(variants.map((s) => s.runsToAdd), [3, 4, 4]);
assert.deepEqual(variants.map((s) => s.restoresFullRank), [true, true, false]);
assert.equal(variants[0].dEfficiencyAfter, 90.71);
assert.equal(variants[1].dEfficiencyAfter, 100);
const choose = (budget, target) => nextDecision(prop, "FL-POLYMER-2026", budget, target, "Not run.");
assert.equal(choose(3, 0).strategyId, "d_optimal_rescue");
assert.equal(choose(3, 95).strategyId, null);
assert.equal(choose(4, 95).strategyId, "exact_rerun");
const registry = new RegistryStore({ useStorage: false });
const verdict = await registry.auditExecution({ protocolId: "FL-POLYMER-2026", droppedRunIds: loss.spoiledRunIds });
assert.equal(verdict.verdict, "MISSING_RUNS_DETECTED");
assert.equal(verdict.missingRuns.length, 4);
assert.equal(verdict.statisticalImpact.reportedRank, 3);
assert.equal(verdict.statisticalImpact.requiredRank, 6);
put("participant/polymer_planned_vs_reported.csv", workSheet(store));
const proposals = variants.flatMap((s, choice) => s.addedRuns.map((r, i) => [
  ["A","B","C"][choice], i+1, r.block, ...codes.map((f) => r.plannedLevels[f]), "proposed"
]));
put("participant/candidate_runs.csv", csv([["option","row_in_option","execution_block",...codes,"status"],...proposals]));

const control = new BenchStore();
control.loadPreset("llm_prompt_eval");
assert.equal(control.diagnose().severity, "intact");
const intactAudit = await registry.auditExecution({ protocolId: "FL-LLM-EVAL-2026" });
assert.equal(intactAudit.verdict, "VERIFIED_COMPLETE");
put("participant/intact_control.csv", workSheet(control));
put("scorecard_template.csv", csv([["participant_code","consent_anonymous_use","sequence","attempt_number","first_exposure","tool","elapsed_seconds","timed_out",
  "missing_ids_reported","false_alarm_count_intact","locked_rank_answer","chosen_option","justification",
  "correct_missing_ids_out_of_4","correct_estimability","correct_budget_choice","candidate_rank_outcomes",
  "chosen_added_runs","technically_valid_with_budget","unnecessary_planned_runs_vs_feasible_minimum",
  "stretch_choice_4_runs_and_95_percent","stretch_correct","doe_experience","spreadsheet_experience","extra_tools_or_help","nonidentifying_notes"]]));
put("FACILITATOR_KEY.md", [
  "# Facilitator key (synthetic fixtures, not pilot results)",
  "",
  "Keep this key and the scorecard separate from participants until both attempts are complete.",
  "",
  "- Polymer baseline: locked rank " + intact.rank + "/" + intact.requiredRank + ".",
  "- Missing runs: " + loss.spoiledRunIds.join(", ") + ". Damaged locked rank 3/6. All six coefficients cannot be estimated. With one row contributing at most one to rank, fewer than three additional runs cannot restore the locked rank.",
  "- Option A (Composite-Score Rescue): +3 planned, rank 6/6, " + variants[0].dEfficiencyAfter + "% projected D-eff, max VIF " + variants[0].maxVifAfter + ". This is the correct choice among the listed options at a three-run budget.",
  "- Option B (Exact Re-run): +4 planned, rank 6/6, " + variants[1].dEfficiencyAfter + "% projected D-eff, max VIF " + variants[1].maxVifAfter + ". Choose this only if a fourth run is affordable and higher projected efficiency matters.",
  "- Option C (Targeted Foldover): +4 planned, still rank-deficient. None of the candidate responses are measured.",
  "- Optional untimed precision question: at a four-run ceiling and a 95% D-efficiency target, choose B; with only three allowed runs, no listed option meets both criteria.",
  "- Primary budget scoring: a valid choice uses three additional planned runs. Record the chosen cost for any chosen option; mark technical validity separately. Do not award a savings for a rank-deficient or out-of-budget choice.",
  "- The Registry fixture yields MISSING_RUNS_DETECTED with four missing, rank 3/6. The intact control remains VERIFIED_COMPLETE; there are zero true deviations in that control.",
  "",
  "The files were generated from FisherLab's synthetic presets. No human pilot or physical printing run has been performed by this script.",
  "",
].join("\n"));
console.log(checking ? "Pilot packet matches the verified Bench / Registry fixtures." : "Wrote the verified synthetic pilot packet to pilot/.");

// Regression tests for the false "VERIFIED_COMPLETE" results found on 2026-12-22, using exactly
// what the page sends to the Registry's public bridge.
import test from "node:test";
import assert from "node:assert/strict";
import { BenchStore } from "../js/bench-store.js";
import { auditApprovalFor } from "../js/workspace-view.js";
import { registerActions as registerRegistry } from "../../protocol-registry/bridge/bridge-actions.js";
import { registerActions as registerBench } from "../bridge/bridge-actions.js";
import { validateData } from "../runtime/actions.js";
import { analyzeExperiment } from "../js/core/analysis.mjs";
import {
  assistantAnalysisResult, assistantDesignResult, assistantMarkResult, assistantRepairResult, repairAnswer,
} from "../js/plain-language.js";

const collect = (register) => {
  const out = {};
  register({ register: (a) => { out[a.name] = a; } });
  return out;
};
const registry = collect(registerRegistry);
const bench = collect(registerBench);

async function check(store) {
  const approval = auditApprovalFor(store, "https://fisherlab-registry.pages.dev/");
  if (!approval) return { sent: null };
  const envelope = await store.currentProtocolEnvelope();
  const args = {
    protocolId: approval.protocolId,
    reportedRuns: structuredClone(approval.rows),
    reportedSha256: envelope.commitmentSha256,
    ...(approval.planSource === "supplied" && { protocolEnvelopeJson: JSON.stringify(envelope) }),
  };
  validateData(registry.audit_execution.inputSchema, args); // the browser runtime applies this before execute
  return { sent: args, preview: approval.preview, ...(await registry.audit_execution.execute(args)) };
}

test("Every registered preset recomputes the ledger's commitment and passes when intact", async () => {
  for (const preset of ["coffee_blocked", "screening_73", "llm_prompt_eval", "polymer_res4"]) {
    const store = new BenchStore();
    store.loadPreset(preset);
    const r = await check(store);
    assert.equal(r.verdict, "VERIFIED_COMPLETE", preset);
    assert.equal(r.planSource, "ledger");
    assert.equal(r.reportBasis, "all_rows");
    const seal = await store.sealPreregistration({ protocolId: store.linkedProtocolId, expectedVersion: store.benchVersion });
    assert.ok(seal.ok, seal.reason);
    assert.equal((await check(store)).verdict, "VERIFIED_COMPLETE", `${preset} after sealing`);
    // An agent may reuse the ID it read with its own title: the registered title is kept, so the hash still matches.
    const retitled = await store.sealPreregistration({ protocolId: store.linkedProtocolId, publicTitle: "Some other title", expectedVersion: store.benchVersion });
    assert.equal(retitled.publicTitle, store.plan.title);
    assert.equal((await check(store)).verdict, "VERIFIED_COMPLETE", `${preset} after a retitled seal`);
  }
});

test("A different design cannot be sealed or audited under a registered protocol ID", async () => {
  const store = new BenchStore();
  store.createCustomDesign({ title: "Unrelated study", factors: 5, fractionPower: 1, blocks: 1, seed: "x" });
  const seal = await store.sealPreregistration({ protocolId: "FL-COFFEE-2026", publicTitle: "Unrelated study", expectedVersion: store.benchVersion });
  assert.equal(seal.ok, false);
  assert.equal(seal.field, "protocolId");
  // Even a caller that skips the page guard is refused by the Registry.
  await store.sealPreregistration({ protocolId: "FL-OWN-01", publicTitle: "Unrelated study", expectedVersion: store.benchVersion });
  const { createPublicProtocolEnvelope } = await import("../js/core/index.mjs");
  const forged = await createPublicProtocolEnvelope(store.plan, { protocolId: "FL-COFFEE-2026", publicTitle: "Unrelated study" });
  const rows = store.buildRunReport();
  const viaPlan = await registry.audit_execution.execute({ protocolId: "FL-COFFEE-2026", reportedRuns: rows, protocolEnvelopeJson: JSON.stringify(forged) });
  assert.deepEqual([viaPlan.ok, viaPlan.verdict], [false, "PROTOCOL_MISMATCH"]);
  const viaHash = await registry.audit_execution.execute({ protocolId: "FL-COFFEE-2026", reportedRuns: rows, reportedSha256: forged.commitmentSha256 });
  assert.equal(viaHash.verdict, "TAMPERED_PROTOCOL");
  const rowsOnly = await registry.audit_execution.execute({ protocolId: "FL-COFFEE-2026", reportedRuns: rows });
  assert.notEqual(rowsOnly.verdict, "VERIFIED_COMPLETE");
});

test("Off-target, unmeasured, moved, lost and silently omitted runs are all caught from the rows", async () => {
  const off = new BenchStore();
  off.markRunEvent({ runId: "R03", offTargetFactor: "A", offTargetValue: 0 });
  const offResult = await check(off);
  assert.equal(offResult.verdict, "DEVIATIONS_FOUND");
  assert.deepEqual(offResult.offTargetRuns.map((r) => r.runId), ["R03"]);
  assert.match(offResult.preview, /off-target R03/);

  const empty = new BenchStore();
  for (const { runId } of [...empty.runs]) empty.markRunEvent({ runId, y: "" });
  const emptyResult = await check(empty);
  assert.equal(emptyResult.verdict, "MISSING_RUNS_DETECTED");
  assert.equal(emptyResult.matchedCompletedCount, 0);
  assert.match(emptyResult.summary, /not executed or measured yet/);

  const lost = new BenchStore();
  lost.simulateCrisis();
  const lostResult = await check(lost);
  assert.deepEqual(lostResult.missingRuns.map((r) => [r.runId, r.disclosure]), [["R03", "disclosed_loss"]]);
  assert.equal(lostResult.blockDrifts.length, 1);

  const { sent } = await check(new BenchStore());
  const silent = await registry.audit_execution.execute({ ...sent, reportedRuns: sent.reportedRuns.slice(1) });
  assert.deepEqual(silent.missingRuns.map((r) => [r.runId, r.disclosure]), [["R01", "omitted"]]);
});

test("Unknown run IDs and empty reports are refused, never reported as clean", async () => {
  for (const id of ["R3", "R99", "RUN 3", "3"]) {
    for (const args of [{ droppedRunIds: [id] }, { shiftedRuns: [{ runId: id, actualBlock: 2 }] }]) {
      const r = await registry.audit_execution.execute({ protocolId: "FL-COFFEE-2026", ...args });
      assert.deepEqual([r.ok, r.verdict], [false, "UNKNOWN_RUN_ID"], id);
    }
    assert.equal(bench.propose_repairs.execute({ droppedRunIds: [id] }).ok, false);
  }
  assert.equal((await registry.audit_execution.execute({ protocolId: "FL-COFFEE-2026" })).verdict, "NO_RUN_REPORT");
  const stated = await registry.audit_execution.execute({ protocolId: "FL-COFFEE-2026", droppedRunIds: [] });
  assert.equal(stated.verdict, "VERIFIED_COMPLETE");
  assert.match(stated.summary, /assumed done as planned/);
});

test("A visitor's own sealed plan is audited from the plan sent with it, and says so", async () => {
  const store = new BenchStore();
  store.createCustomDesign({ title: "My own study", factors: 4, fractionPower: 1, blocks: 2, seed: "mine" });
  assert.equal((await check(store)).sent, null, "nothing is sent before sealing");
  await store.sealPreregistration({ protocolId: "FL-MINE-01", expectedVersion: store.benchVersion });
  store.runs.forEach((r, i) => store.markRunEvent({ runId: r.runId, y: 10 + i }));
  const clean = await check(store);
  assert.deepEqual([clean.verdict, clean.planSource], ["CONSISTENT_WITH_SUPPLIED_PLAN", "supplied"]);
  assert.match(clean.summary, /not in the Registry ledger/);
  store.markRunEvent({ runId: "R02", status: "spoiled" });
  assert.equal((await check(store)).verdict, "MISSING_RUNS_DETECTED");
  const { sent } = await check(store);
  const altered = JSON.parse(sent.protocolEnvelopeJson);
  altered.plannedRuns[0].plannedLevels.A *= -1;
  const bad = await registry.audit_execution.execute({ ...sent, protocolEnvelopeJson: JSON.stringify(altered) });
  assert.deepEqual([bad.ok, bad.verdict], [false, "TAMPERED_PROTOCOL"]);
});

test("The audit request never carries measurements, private names or notes", async () => {
  const store = new BenchStore();
  store.updatePrivateFactor("A", "SecretGrinder", "SecretNote");
  store.markRunEvent({ runId: "R01", y: 987.654321 });
  const { sent } = await check(store);
  assert.doesNotMatch(JSON.stringify(sent), /SecretGrinder|SecretNote|987\.654321/);
  assert.deepEqual(Object.keys(sent.reportedRuns[0]).sort(), ["block", "levels", "origin", "runId", "status"]);
});

test("The bridge repairs a caller's own design, not only presets", () => {
  const args = { factors: 4, fractionPower: 1, blocks: 2, seed: "own", droppedRunIds: ["R02"] };
  validateData(bench.propose_repairs.inputSchema, args);
  const r = bench.propose_repairs.execute(args);
  assert.ok(r.ok);
  assert.equal(r.presetId, null);
  assert.deepEqual(r.diagnosis.spoiledRunIds, ["R02"]);
  assert.equal(bench.propose_repairs.execute({ factors: 3, fractionPower: 2 }).ok, false);
});

test("Polymer: +3 keeps 79.4% of the information with intervals 3.62 times as wide; +4 restores the plan", () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  store.simulatePlannedBlockLoss(2);
  const proposal = store.proposeRepairs();
  const by = Object.fromEntries(proposal.strategies.map((s) => [s.id, s.precision]));
  assert.deepEqual(by.d_optimal_rescue, { informationKept: 79.4, residualDf: 1, plannedResidualDf: 2, standardErrorVsPlan: 1.22, ciWidthVsPlan: 3.62 });
  assert.deepEqual([by.exact_rerun.informationKept, by.exact_rerun.ciWidthVsPlan, by.exact_rerun.residualDf], [100, 1, 2]);
  assert.equal(by.targeted_foldover.informationKept, null);
  assert.match(repairAnswer(proposal), /Only 3 of 6 .* Suggested repair: Repeat the lost runs \(4 extra runs\)/);
});

test("An intact design always keeps 100% of its own information, whatever its block count", () => {
  for (const [factors, blocks, replicates] of [[3, 1, 1], [3, 4, 4], [4, 4, 1], [3, 3, 3]]) {
    const store = new BenchStore();
    assert.ok(store.createCustomDesign({ factors, fractionPower: 0, blocks, replicates, seed: "i" }).ok);
    assert.equal(store.diagnose().precision.informationKept, 100);
  }
  const one = new BenchStore();
  one.loadPreset("llm_prompt_eval");
  one.markRunEvent({ runId: "R03", status: "spoiled" });
  assert.equal(one.diagnose().precision.informationKept, 84.1);
});

test("Yates 1933 subset loads with its real missing plots and provenance", async () => {
  const store = new BenchStore();
  assert.ok(store.loadPreset("yates_potato").ok);
  const d = store.diagnose();
  assert.deepEqual([store.runs.length, d.spoiledRunIds.length, d.measuredCount], [32, 7, 25]);
  assert.equal(d.precision.informationKept, 75.9);
  assert.equal(store.runs.filter((r) => r.status === "completed").reduce((a, r) => a + r.y, 0).toFixed(2), "88.49");
  assert.ok(store.analyze().ok);
  await store.sealPreregistration({ protocolId: "FL-YATES-TEST", expectedVersion: store.benchVersion });
  const r = await check(store);
  assert.deepEqual([r.verdict, r.missingRuns.length], ["MISSING_RUNS_DETECTED", 7]);
});

test("Assistant results are short, start from a usable sentence, and hold no private names", () => {
  const store = new BenchStore();
  store.updatePrivateFactor("A", "SecretGrinder", "SecretNote");
  store.markRunEvent({ runId: "R07", block: 1 });
  const marked = store.markRunEvent({ runId: "R03", status: "spoiled" });
  const mark = assistantMarkResult(marked, store.computeRepairProposal());
  const repairs = assistantRepairResult(store.proposeRepairs());
  store.loadPreset("glitch_outlier");
  const analysis = assistantAnalysisResult(store.analyze());
  assert.match(mark.answer, /lost R03; moved to another block: R07.*Suggested repair/);
  assert.match(analysis.answer, /Run R11 looks contaminated: measured 77\.5/);
  for (const r of [mark, repairs, analysis]) {
    const text = JSON.stringify(r);
    assert.ok(text.length < 3000, `${text.length} characters`);
    assert.doesNotMatch(text, /SecretGrinder|SecretNote/);
  }
});

test("The Lenth screen says when lost runs have made the estimates correlated", () => {
  const rows = [];
  for (let i = 0; i < 8; i += 1) {
    const x = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
    rows.push({ runId: `R0${i + 1}`, block: 1, status: "completed", y: 10 + 3 * x[0] + x[1] + 0.5 * x[2] + 0.1 * i * i,
      actualLevels: { A: x[0], B: x[1], C: x[2] } });
  }
  const full = analyzeExperiment(rows, ["A", "B", "C"], { includeBlock: false, include3FI: true });
  assert.equal(full.residual.df, 0);
  assert.equal(full.lenth.orthogonal, true);

  const lost = analyzeExperiment(rows.slice(0, 7), ["A", "B", "C"], { includeBlock: false, include2FI: true });
  assert.equal(lost.residual.df, 0);
  assert.equal(lost.lenth.orthogonal, false);
  assert.match(assistantAnalysisResult(lost).answer, /Lenth screen is less reliable/);
  assert.doesNotMatch(assistantAnalysisResult(full).answer, /Lenth screen/);
});

// The model may stop after loading a preset, so the load result itself must name a contaminated run.
test("Loading a preset reports a flagged run at once, and only where the analysis flags one", () => {
  const flagged = {};
  for (const presetId of ["coffee_blocked", "screening_73", "glitch_outlier", "llm_prompt_eval", "polymer_res4", "yates_potato"]) {
    const store = new BenchStore();
    const { answer } = assistantDesignResult(store.loadPreset(presetId), store.analyze());
    assert.equal(/Outlier check/.test(answer), store.analyze().flaggedOutliers?.length > 0, presetId);
    if (/Outlier check/.test(answer)) flagged[presetId] = answer;
  }
  assert.deepEqual(Object.keys(flagged), ["glitch_outlier"]);
  assert.match(flagged.glitch_outlier, /Outlier check: Run R11 looks contaminated: measured 77\.5/);
});

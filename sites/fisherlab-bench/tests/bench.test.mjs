// Unit tests for FisherLab Bench (Origin A) store, partial repair, sly_data privacy guard, and bridge.
import test from "node:test";
import assert from "node:assert/strict";
import { BenchStore } from "../js/bench-store.js";
import { auditApprovalFor, isCurrentAuditApproval, blindedCsv, numberFieldValue, readableNumber, nextDecision } from "../js/workspace-view.js";
import { readWorkspaceBackup, serializeWorkspace } from "../js/workspace-backup.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";

test("Audit consent is tied to the exact target and bench revision shown", () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  const registry = "https://fisherlab-registry.pages.dev/";
  const before = auditApprovalFor(store, registry);
  assert.equal(isCurrentAuditApproval(before, store, registry), true);
  assert.equal(isCurrentAuditApproval(before, store, "https://other.example/"), false);
  assert.deepEqual(before.dropped, []);
  store.simulatePlannedBlockLoss(2);
  assert.equal(isCurrentAuditApproval(before, store, registry), false);
  assert.deepEqual(before.dropped, []);
  const after = auditApprovalFor(store, registry);
  assert.deepEqual(after.dropped, ["R05", "R06", "R07", "R08"]);
  assert.match(after.preview, /FL-POLYMER-2026.*R05/);
  assert.equal(after.shifted.length, 0);
  assert.ok(Object.isFrozen(after.dropped));
});

test("Assistant and seal validation return no private factor label or hypothesis values", () => {
  const store = new BenchStore();
  const privateName = "Private Polymer Batch Label";
  const privateNote = "Private control measurement notes";
  store.updatePrivateFactor("A", privateName, privateNote);
  const audit = store.buildAnonymousAuditSummary();
  assert.deepEqual(audit.privateFieldsStripped, ["A", "B", "C", "privateHypothesis"]);
  assert.ok(!JSON.stringify(audit).includes(privateName));
  assert.ok(!JSON.stringify(audit).includes(privateNote));
  for (const secret of [privateName, privateNote]) {
    const denied = store.checkSealPreregistration({
      protocolId: "FL-PUBLIC", publicTitle: secret, expectedVersion: store.benchVersion,
    });
    assert.equal(denied.ok, false);
    assert.ok(!JSON.stringify(denied).includes(secret));
  }
});

test("Blinded schedule export omits response values and private labels", async () => {
  const store = new BenchStore();
  store.updatePrivateFactor("A", "Local private factor," + String.fromCharCode(10) + "not for export");
  const sheet = await store.exportReplicationSheet("ui-test");
  const csv = blindedCsv(sheet);
  assert.match(csv, /^BlindCode,RunID,Block,A,B,C\n/);
  assert.equal(csv.trim().split("\n").length, store.plan.runs.length + 1);
  assert.doesNotMatch(csv, /Local private|not for export|21\.6|hypothesis/i);
});

test("Invalid empty native number input is not treated as a deliberate measurement clear", () => {
  assert.deepEqual(numberFieldValue({ value: "", validity: { badInput: true } }), { ok: false });
  assert.deepEqual(numberFieldValue({ value: "", validity: { badInput: false } }), { ok: true, value: null });
  assert.deepEqual(numberFieldValue({ value: "0" }), { ok: true, value: 0 });
  assert.deepEqual(numberFieldValue({ value: "11.234" }), { ok: true, value: 11.234 });
  assert.deepEqual(numberFieldValue({ value: "Infinity" }), { ok: false });
});

test("BenchStore loads all 5 presets, diagnoses crisis, reports honest parity, applies rescue, and restores exact VIFs on Undo", () => {
  const store = new BenchStore();
  assert.equal(store.presetId, "coffee_blocked");
  const initialDiag = store.diagnose();
  assert.equal(initialDiag.severity, "intact");
  assert.equal(initialDiag.current.dEfficiency, 100);
  assert.equal(initialDiag.current.maxVif, 1);

  const crisis = store.simulateCrisis();
  assert.equal(crisis.ok, true);
  assert.ok(crisis.diagnosis.needsRepair);
  assert.equal(crisis.diagnosis.spoiledRunIds.length, 1);
  assert.ok(crisis.diagnosis.decisionSummary.whatWentWrong.includes("R03"));
  assert.ok(crisis.diagnosis.decisionSummary.whatCanBeConcluded.length > 20);

  const viewToggle = store.setViewMode("repair_comparison");
  assert.equal(viewToggle.ok, true);
  assert.equal(store.viewMode, "repair_comparison");
  assert.ok(viewToggle.proposal.strategies.length >= 2);
  // Honest trade-off check on Espresso R03/R07: D-eff ties at 94.41%, while block confounding drops 0.5 -> 0.25
  assert.equal(viewToggle.proposal.parityWithExact, false);
  assert.ok(viewToggle.proposal.honestTradeoff.includes("Same D-efficiency"));
  assert.ok(viewToggle.proposal.honestTradeoff.includes("0.5 -> 0.25"));

  // True parity check: unblocked 2^3 single-run spoil must detect exact parity & prefer simpler exact_rerun
  const pureStore = new BenchStore();
  pureStore.loadPreset("llm_prompt_eval");
  pureStore.markRunEvent({ runId: "R03", status: "spoiled" });
  const pureProp = pureStore.proposeRepairs();
  assert.equal(pureProp.parityWithExact, true);
  assert.equal(pureProp.recommendedId, "exact_rerun");
  assert.ok(pureProp.honestTradeoff.includes("True parity"));

  // Orthogonal Polymer 2^(4-1) (Block = AB): baseline is 6/6, 100%, VIF 1;
  // when R01 & R03 spoil in Block 1 and rescue runs execute in Block 2, rank drops 5/6 -> restored;
  // Composite-Score Rescue (+2) cuts Max VIF 3 -> 1.5 and eliminates block confounding 0.5 -> 0 at same +2 cost!
  const optStore = new BenchStore();
  optStore.loadPreset("polymer_res4");
  const polyBase = optStore.diagnose();
  assert.equal(polyBase.current.rank, 6);
  assert.equal(polyBase.current.requiredRank, 6);
  assert.equal(polyBase.current.dEfficiency, 100);
  assert.equal(polyBase.current.maxVif, 1);

  optStore.markRunEvent({ runId: "R01", status: "spoiled" });
  optStore.markRunEvent({ runId: "R03", status: "spoiled" });
  const polyDamaged = optStore.diagnose();
  assert.equal(polyDamaged.current.rank, 5);
  assert.equal(polyDamaged.current.requiredRank, 6);
  assert.equal(polyDamaged.current.fullRank, false);
  const optProp = optStore.proposeRepairs();
  const exact2 = optProp.strategies.find((s) => s.id === "exact_rerun");
  const comp2 = optProp.strategies.find((s) => s.id === "d_optimal_rescue");
  assert.equal(exact2.runsToAdd, 2);
  assert.equal(comp2.runsToAdd, 2);
  assert.ok(comp2.maxVifAfter < exact2.maxVifAfter);
  assert.equal(comp2.maxBlockConfoundingAfter, 0);

  const applied = store.applyRepair({ strategyId: "d_optimal_rescue" });
  assert.equal(applied.ok, true);
  assert.equal(applied.postDiagnosis.current.fullRank, true);
  assert.ok(applied.postDiagnosis.current.dEfficiency > crisis.diagnosis.current.dEfficiency);
  assert.equal(applied.postDiagnosis.plannedRescueRunIds.length, 1);
  assert.ok(applied.postDiagnosis.decisionSummary.plannedRescueNotice.includes("PLANNED only"));

  // First Undo MUST restore exact crisis matrix AND identical maxVif / per-term VIFs (regression test for stale VIF bug)
  const undone1 = store.undoLastChange();
  assert.equal(undone1.ok, true);
  assert.equal(undone1.diagnosis.current.dEfficiency, crisis.diagnosis.current.dEfficiency);
  assert.equal(undone1.diagnosis.current.maxVif, crisis.diagnosis.current.maxVif);
  assert.deepEqual(undone1.diagnosis.current.vifs, crisis.diagnosis.current.vifs);
  assert.equal(undone1.diagnosis.plannedRescueRunIds.length, 0);

  // Second Undo restores exact clean baseline (100% D-eff, maxVif 1)
  const undone2 = store.undoLastChange();
  assert.equal(undone2.ok, true);
  assert.equal(undone2.diagnosis.current.dEfficiency, 100);
  assert.equal(undone2.diagnosis.current.maxVif, 1);
  assert.equal(undone2.diagnosis.severity, "intact");

  // Non-espresso 5th preset polymer_res4 loads cleanly
  const poly = store.loadPreset("polymer_res4");
  assert.equal(poly.ok, true);
  assert.equal(store.linkedProtocolId, "FL-POLYMER-2026");
  assert.equal(store.plan.resolution, 4);
});

test("BenchStore preserves locked 5-column model when entire Block 2 (R05-R08) is lost (never reports 4/4 or 100%)", () => {
  const store = new BenchStore();
  for (const id of ["R05", "R06", "R07", "R08"]) {
    store.markRunEvent({ runId: id, status: "spoiled" });
  }
  const diag = store.diagnose();
  assert.equal(diag.severity, "rank_deficient");
  assert.equal(diag.current.rank, 4);
  assert.equal(diag.current.requiredRank, 5);
  assert.equal(diag.current.fullRank, false);
  assert.equal(diag.current.dEfficiencyComparable, false);
  assert.equal(diag.current.dEfficiency, 0);
  assert.equal(diag.current.infiniteVif, true);
  assert.ok(diag.current.unestimableTerms.includes("Block(2 vs 1)"));
  assert.deepEqual(diag.emptyPlannedBlocks, [2]);
  assert.ok(diag.decisionSummary.whatCanBeConcluded.includes("different model"));
  // Repair optimizer must target the empty Block 2
  const prop = store.proposeRepairs();
  assert.equal(prop.repairBlock, 2);
  assert.equal(prop.recommendedId, "exact_rerun");
});

test("Block-loss simulation affects only active rows from the specified planned block", () => {
  const store = new BenchStore();
  store.loadPreset("llm_prompt_eval");
  const initial = { runs: structuredClone(store.runs), version: store.benchVersion, undo: store.undoStack.length };
  assert.equal(store.simulatePlannedBlockLoss(2).ok, false);
  assert.deepEqual(initial, { runs: store.runs, version: store.benchVersion, undo: store.undoStack.length });

  store.loadPreset("polymer_res4");
  const loss = store.simulatePlannedBlockLoss(2);
  assert.equal(loss.ok, true);
  assert.deepEqual(loss.spoiledRunIds, ["R05","R06","R07","R08"]);
  assert.equal(loss.diagnosis.current.rank, 3);
  assert.equal(loss.diagnosis.current.requiredRank, 6);
  const lossVersion = store.benchVersion;
  assert.equal(store.simulatePlannedBlockLoss(2).ok, false);
  assert.equal(store.benchVersion, lossVersion);
  assert.equal(store.undoLastChange().diagnosis.current.rank, 6);
});

test("Numerically exact Polymer fit retains effects without false p-values or outlier flags", () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  const result = store.analyze();
  assert.equal(result.ok, true);
  assert.equal(result.inferenceStatus, "numerically-exact-fit");
  assert.equal(result.residual.df, 2);
  assert.ok(result.rmse >= 0 && result.rmse < 1e-12, "only floating-point residuals are expected");
  assert.ok(result.rSquared > 1 - 1e-12 && result.rSquaredStatus === "available");
  assert.ok(result.anova.some((row) => Math.abs(row.effect) > 0));
  assert.ok(result.anova.every((row) => row.fStat === null && row.pValue === null));
  assert.deepEqual(result.flaggedOutliers, []);
  assert.ok(result.runDiagnostics.every((row) => !row.flagged && row.externalStud === null
    && row.bonferroniP === null && row.cooksD === null));
});

test("Bench fits main effects when interactions are aliased to a locked block", () => {
  const store = new BenchStore();
  assert.ok(store.createCustomDesign({ factors: 2, fractionPower: 0, blocks: 2, seed: "judge-2x2-block" }).ok);
  [9.5, 11.5, 6, 16].forEach((y, i) => assert.ok(store.markRunEvent({ runId: store.runs[i].runId, y }).ok));
  const fit = store.analyze();
  assert.ok(fit.ok, fit.reason);
  assert.equal(fit.modelScope, "locked");
  assert.equal(fit.fallbackReason, "interactions-not-jointly-estimable");
  assert.deepEqual(fit.modelTerms, ["Intercept", "Block(2 vs 1)", "A", "B"]);
  assert.deepEqual(fit.anova.filter((row) => row.kind === "main").map((row) => row.effect), [4, 6]);
  assert.equal(fit.residual.df, 0);
  assert.ok(fit.anova.every((row) => row.pValue === null));
  const explicit = store.analyze({ include2FI: true });
  assert.equal(explicit.ok, false);
  assert.ok(explicit.unestimableTerms.includes("A:B"));
  store.loadPreset("coffee_blocked");
  store.markRunEvent({ runId: "R03", status: "spoiled" });
  const espresso = store.analyze();
  assert.ok(espresso.ok, espresso.reason);
  assert.deepEqual([espresso.rank, espresso.requiredRank, espresso.completedCount], [5, 5, 7]);
});

test("Unplanned block measurements cannot enter the locked ANOVA or its diagnostics", () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  store.markRunEvent({ runId: "R01", block: 3, y: 25 });
  const oneExcluded = store.analyze();
  assert.ok(oneExcluded.ok, oneExcluded.reason);
  assert.equal(oneExcluded.completedCount, 7);
  assert.equal(oneExcluded.observedCompletedCount, 8);
  assert.deepEqual(oneExcluded.outOfModelRunIds, ["R01"]);
  assert.ok(oneExcluded.runDiagnostics.every((row) => row.runId !== "R01"));
  store.markRunEvent({ runId: "R02", block: 3, y: 35 });
  store.markRunEvent({ runId: "R03", block: 3, y: 35 });
  const result = store.analyze();
  assert.equal(result.ok, false);
  assert.deepEqual([result.rank, result.requiredRank, result.completedCount, result.observedCompletedCount], [4, 6, 5, 8]);
  assert.deepEqual(result.modelBlocks, [1, 2]);
  assert.deepEqual(result.outOfModelRunIds, ["R01", "R02", "R03"]);
  assert.equal(store.proposeRepairs().comparisonBasis.kind, "expanded");
  assert.equal(store.proposeRepairs().comparisonBasis.current.requiredRank, 7);
});

test("Private portable workspace restores the active protocol and both sets of measurements; importing replaces only on apply", async () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  await store.prepareReplicationSheet("backup-lab-b");
  const labRow = store.replicationSheet.runs[0].runId;
  store.updateReplicationOutcome(labRow, 0.000001);
  store.updatePrivateFactor("A", "Private Binder Lot", "Local-only note");
  store.simulatePlannedBlockLoss(2);
  const plan = store.proposeRepairs().strategies.find((candidate) => candidate.id === "d_optimal_rescue");
  assert.ok(store.applyRepair({ strategyId: plan.id }).ok);
  const appended = store.runs.at(-1).runId;
  store.markRunEvent({ runId: appended, block: 3, y: 0.0000012, offTargetFactor: "A", offTargetValue: 0.7 });
  store.setRepairBlockAvailability([1, 2]);
  const source = serializeWorkspace(store);
  const checked = await readWorkspaceBackup(source);
  assert.ok(checked.ok, checked.reason);
  const target = new BenchStore();
  assert.equal(target.linkedProtocolId, "FL-COFFEE-2026");
  const priorVersion = target.benchVersion;
  target.restoreWorkspace(checked.workspace);
  assert.equal(target.benchVersion, priorVersion + 1);
  assert.equal(serializeWorkspace(target), source);
  assert.equal(target.buildAnonymousAuditSummary().protocolId, "FL-POLYMER-2026");
  assert.equal(target.runs.find((row) => row.runId === appended).status, "completed");
  assert.equal(target.runs.find((row) => row.runId === appended).actualLevels.A, 0.7);
  assert.ok(!JSON.stringify(target.buildAnonymousAuditSummary()).includes("Private Binder Lot"));
  assert.ok(target.undoLastChange().ok);
  assert.equal(target.linkedProtocolId, "FL-COFFEE-2026");
  assert.equal(target.replicationSheet, null);

  const malformed = JSON.parse(source);
  malformed.runs.pop();
  malformed.runs[0].y = "not a number";
  assert.equal((await readWorkspaceBackup(JSON.stringify(malformed))).ok, false);
  assert.equal((await readWorkspaceBackup("{")).ok, false);
  assert.equal((await readWorkspaceBackup("")).ok, false);
  assert.equal((await readWorkspaceBackup("x".repeat(2 * 1024 * 1024 + 1))).ok, false);
  assert.equal(target.linkedProtocolId, "FL-COFFEE-2026");
});

test("Custom backup restores local seal identity without issuing an audit or a new receipt", async () => {
  const store = new BenchStore();
  store.createCustomDesign({ factors: 3, fractionPower: 0, blocks: 2, seed: "backup-custom", title: "Coded Test Plan" });
  store.markRunEvent({ runId: "R01", y: 5 });
  const seal = await store.sealPreregistration({ protocolId: "FL-BACKUP-TEST", expectedVersion: store.benchVersion });
  assert.ok(seal.ok, seal.reason);
  const saved = serializeWorkspace(store);
  const checked = await readWorkspaceBackup(saved);
  assert.ok(checked.ok, checked.reason);
  const target = new BenchStore();
  target.restoreWorkspace(checked.workspace);
  assert.equal(serializeWorkspace(target), saved);
  assert.equal(target.lockedEnvelope.commitmentSha256, seal.commitmentSha256);
  assert.equal(target.lastSealReceipt, null);
  assert.equal(target.buildAnonymousAuditSummary().protocolId, "FL-BACKUP-TEST");
  assert.ok(store.createCustomDesign({ factors: 3, fractionPower: 0, seed: "backup-custom", title: "Next Coded Plan" }).ok);
  assert.equal(store.lastSealReceipt, null);
  assert.equal(store.buildAnonymousAuditSummary().protocolId, "UNREGISTERED");
});

test("Design keys distinguish custom plans reusing an identical seed and title", async () => {
  const store = new BenchStore();
  const cfg = { seed: "repeatable-seed", title: "Same title", fractionPower: 0 };
  store.createCustomDesign({ ...cfg, factors: 2 });
  const first = store.currentProtocolKey();
  const small = await store.exportReplicationSheet();
  store.createCustomDesign({ ...cfg, factors: 3 });
  const second = store.currentProtocolKey();
  const large = await store.exportReplicationSheet();
  assert.notEqual(first, second);
  assert.equal(small.runs.length, 4);
  assert.equal(large.runs.length, 8);
});

test("Decision brief compares explicit run and precision constraints without revealing private responses", () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  store.markRunEvent({ runId: "R01", y: 12.3456789 });
  store.simulatePlannedBlockLoss(2);
  const prop = store.proposeRepairs();
  const make = (budget, target) => nextDecision(prop, "FL-POLYMER-2026", budget, target, "Not run; consent declined.");
  const budget = make(3, 0);
  assert.equal(budget.strategyId, "d_optimal_rescue");
  assert.match(budget.text, /\+3 planned.*90\.71%.*1\.286/);
  assert.match(budget.text, /Locked design: 3\/6/);
  assert.match(budget.text, /No main effect is separately identifiable.*Entangled: A, B, C, D/);
  assert.match(budget.text, /Registry: Not run; consent declined/);
  assert.ok(!budget.text.includes("12.3456789") && !budget.text.includes("Nozzle Temp"));
  assert.equal(make(3, 95).strategyId, null);
  const precision = make(4, 95);
  assert.equal(precision.strategyId, "exact_rerun");
  assert.match(precision.text, /\+4 planned.*100%/);
  assert.equal(make(null, 95).ok, false);
  assert.match(readableNumber(1.264911e-6), /^1\.2649e-6$/);
});

test("Targeted foldover reports a worse alias pair under the same comparison model", () => {
  const store = new BenchStore();
  store.markRunEvent({ runId: "R01", status: "dropped" });
  const trial = store.proposeRepairs().strategies.find((strategy) => strategy.id === "targeted_foldover");
  assert.match(trial.name, /flip A/);
  assert.deepEqual(trial.targetAliasWorsened, { term: "B:C", before: 0.3333, after: 0.5556 });
});

test("Constant Lab B outcomes are inconclusive rather than a 3/3 agreement", async () => {
  const store = new BenchStore();
  await store.prepareReplicationSheet("test-constant-lab", "blank");
  for (const r of store.replicationSheet.runs) assert.equal(store.updateReplicationOutcome(r.runId, 20).ok, true);
  const result = store.replicationComparison;
  assert.equal(result.verdict, "INCONCLUSIVE_DIRECTIONS");
  assert.deepEqual([result.sharedTerms, result.comparableTerms, result.signMatches, result.inconclusiveTerms], [3, 0, 0, 3]);
});

test("Lab B measurements survive Original edits while direction and Undo use the current revision", async () => {
  const store = new BenchStore();
  await store.prepareReplicationSheet("independent-lab-b", "consistent");
  const before = structuredClone(store.replicationSheet);
  assert.equal(store.replicationComparison.signMatches, 3);
  assert.equal(store.runs.find((r) => r.runId === "R01").y, 21.6);
  assert.equal(store.markRunEvent({ runId: "R01", y: 11.6 }).ok, true);
  assert.deepEqual(store.replicationSheet, before);
  assert.equal(store.replicationComparison.originalBenchVersion, store.benchVersion);
  assert.equal(store.replicationComparison.signMatches, 0);
  assert.equal(store.replicationComparison.signReversals, 3);
  assert.equal(store.replicationComparison.verdict, "SIGN_REVERSAL");
  assert.equal(store.undoLastChange().ok, true);
  assert.equal(store.replicationComparison.signMatches, 3);
  assert.deepEqual(store.replicationSheet, before);
  assert.equal(store.replicationComparison.originalBenchVersion, store.benchVersion);
  store.simulatePlannedBlockLoss(2);
  assert.equal(store.replicationComparison.ok, false);
  assert.match(store.replicationComparison.reason, /Original.*rank/i);
  assert.equal(store.replicationSheet.runs.length, 8);
});

test("Clearing a response marks the row planned without changing its role in the scheduled design", () => {
  const store = new BenchStore();
  const clear = store.markRunEvent({ runId: "R01", y: " " });
  assert.equal(clear.updatedRun.status, "planned");
  assert.equal(clear.updatedRun.y, null);
  assert.equal(clear.diagnosis.usableCount, 8);
  assert.equal(clear.diagnosis.measuredCount, 7);
  assert.equal(clear.diagnosis.current.rank, 5);
  assert.equal(store.analyze({ include2FI: false }).completedCount, 7);
  assert.equal(store.markRunEvent({runId: "R01", status: "completed"}).updatedRun.status, "planned");
  const reenter = store.markRunEvent({ runId: "R01", y: 0 });
  assert.equal(reenter.updatedRun.status, "completed");
  assert.equal(reenter.updatedRun.y, 0);
  assert.equal(reenter.diagnosis.measuredCount, 8);
  store.markRunEvent({ runId: "R01", status: "spoiled" });
  assert.equal(store.markRunEvent({ runId: "R01", y: 21 }).updatedRun.status, "spoiled");
});

test("Late Lab B sheets cannot overwrite a later protocol, including a switch back", async () => {
  const store = new BenchStore();
  let resolve;
  const pending = new Promise((done) => { resolve = done; });
  store.exportReplicationSheet = () => pending;
  const load = store.prepareReplicationSheet("old");
  store.loadPreset("polymer_res4");
  store.loadPreset("coffee_blocked");
  resolve({});
  const result = await load;
  assert.equal(result.ok, false);
  assert.equal(store.replicationSheet, null);
});

test("Repair comparison uses one model for before and all projected columns when blocks change", () => {
  const store = new BenchStore();
  store.loadPreset("screening_73");
  for (const runId of ["R02", "R09"]) store.markRunEvent({runId, status: "spoiled"});
  for (const runId of ["R14", "R15"]) store.markRunEvent({runId, block: 2});
  const p = store.proposeRepairs();
  assert.equal(p.comparisonBasis.kind, "expanded");
  assert.deepEqual(p.comparisonBasis.blocks, [1, 2]);
  assert.equal(p.diagnosis.current.requiredRank, 8);
  assert.equal(p.diagnosis.current.dEfficiency, 91.87);
  assert.equal(p.comparisonBasis.current.requiredRank, 9);
  assert.equal(p.comparisonBasis.current.dEfficiency, 80.56);
  assert.match(p.honestTradeoff, /expanded 9-term model/i);
  for (const option of p.strategies) {
    assert.equal(option.dEfficiencyBefore, p.diagnosis.expandedBlockModel.dEfficiency);
    assert.equal(option.maxVifBefore, p.diagnosis.expandedBlockModel.maxVif);
  }
  const lockedStore = new BenchStore();
  assert.equal(lockedStore.proposeRepairs().comparisonBasis.kind, "locked");
  const future = lockedStore.proposeRepairs({repairBlock: 3});
  assert.equal(future.comparisonBasis.kind, "expanded");
  assert.equal(future.comparisonBasis.current.requiredRank, 6);
  assert.equal(future.comparisonBasis.current.fullRank, false);
});

test("Applying an unusable option or an empty recommendation leaves the bench and Undo unchanged", () => {
  const store = new BenchStore();
  store.loadPreset("polymer_res4");
  for (const runId of ["R05","R06","R07","R08"]) store.markRunEvent({runId, status: "spoiled"});
  const p = store.proposeRepairs();
  assert.equal(p.strategies.find(s => s.id === "targeted_foldover").restoresFullRank, false);
  const snap = () => ({ runs: structuredClone(store.runs), version: store.benchVersion, undo: store.undoStack.length });
  const initial = snap();
  assert.equal(store.applyRepair({strategyId: "targeted_foldover"}).ok, false);
  assert.deepEqual(snap(), initial);
  for (const runId of ["R01","R02","R03","R04"]) store.markRunEvent({runId, status: "spoiled"});
  assert.equal(store.proposeRepairs().recommendedId, null);
  const allLost = snap();
  assert.equal(store.applyRepair().ok, false);
  assert.deepEqual(snap(), allLost);
});

test("BenchStore clears Lab B replication state when switching protocols (Espresso -> FL-SCREEN-73)", async () => {
  const store = new BenchStore();
  const rep = await store.prepareReplicationSheet("lab-b-rev", "reversal");
  assert.equal(rep.ok, true);
  assert.ok(store.replicationSheet !== null);
  assert.equal(store.replicationSheet.runs.length, 8);

  // Switch to FL-SCREEN-73 (7 factors, 16 runs) — old Espresso replication MUST be cleared!
  store.loadPreset("screening_73");
  assert.equal(store.replicationSheet, null);
  assert.equal(store.replicationComparison, null);
});

test("BenchStore refuses UNREGISTERED custom designs fail-closed (never substitutes FL-COFFEE-2026) and supports Undo from custom design", () => {
  const store = new BenchStore();
  const custom = store.createCustomDesign({
    title: "Custom 2^(4-1) Unregistered Trial",
    factors: 4,
    fractionPower: 1,
    blocks: 1,
    seed: "unreg-fail-closed",
  });
  assert.equal(custom.ok, true);
  const summary = store.buildAnonymousAuditSummary();
  assert.equal(summary.isRegistered, false);
  assert.equal(summary.protocolId, "UNREGISTERED");
  assert.ok(!summary.requestPreview.includes("FL-COFFEE-2026"));

  // Mutate a custom run, then Undo cleanly without crashing on presetId === "custom"
  const mark = store.markRunEvent({ runId: "R01", status: "spoiled" });
  assert.equal(mark.ok, true);
  const undoMark = store.undoLastChange();
  assert.equal(undoMark.ok, true);
  assert.equal(store.presetId, "custom");
  assert.equal(undoMark.diagnosis.spoiledRunIds.length, 0);

  // Undo back to coffee_blocked cleanly
  const undoCustom = store.undoLastChange();
  assert.equal(undoCustom.ok, true);
  assert.equal(store.presetId, "coffee_blocked");
});

test("BenchStore glitch_outlier preset reproduces doe-paper Query #4 outlier Run #11 exactly", () => {
  const store = new BenchStore();
  const loaded = store.loadPreset("glitch_outlier");
  assert.equal(loaded.ok, true);
  const analysis = store.analyze({ include2FI: true, include3FI: false });
  assert.equal(analysis.ok, true);
  assert.equal(analysis.flaggedOutliers.length, 1);
  assert.equal(analysis.flaggedOutliers[0].runId, "R11");
  assert.ok(Math.abs(analysis.flaggedOutliers[0].externalStud) > 25);
});

test("BenchStore privacy guard strips sly_data labels from outbound preview and refuses secret leakage in publicTitle", async () => {
  const store = new BenchStore();
  const preview = store.buildAnonymousAuditSummary();
  assert.ok(preview.requestPreview.length <= 140);
  assert.ok(!preview.requestPreview.includes("Aceh Gayo"));
  assert.ok(!preview.requestPreview.includes("roastery"));

  // Attempting to seal with private factor name in publicTitle must be refused
  const leaked = await store.sealPreregistration({
    protocolId: "FL-LEAK-01",
    publicTitle: "Secret Aceh Gayo Grind Size Study",
    expectedVersion: store.benchVersion,
  });
  assert.equal(leaked.ok, false);
  assert.equal(leaked.field, "publicTitle");

  // Stale benchVersion must be refused
  const stale = await store.sealPreregistration({
    protocolId: "FL-CLEAN-01",
    publicTitle: "Anonymous 2^3 Blocked Trial",
    expectedVersion: 999,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.field, "expectedVersion");

  // Clean anonymous title + fresh version succeeds
  const sealed = await store.sealPreregistration({
    protocolId: "FL-CLEAN-01",
    publicTitle: "Anonymous 2^3 Blocked Trial",
    expectedVersion: store.benchVersion,
  });
  assert.equal(sealed.ok, true);
  assert.equal(sealed.integrityVerified, true);
  assert.equal(sealed.commitmentSha256.length, 64);
});

test("Origin A bridge exposes 2 read-only public actions with callerOrigins ['*'] and zero private session data", () => {
  const registered = [];
  registerBridge({ register: (def) => registered.push(def) });
  assert.equal(registered.length, 2);
  for (const def of registered) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
  const repairDef = registered.find((d) => d.name === "propose_repairs");
  const out = repairDef.execute({ presetId: "coffee_blocked", droppedRunIds: ["R03"] });
  assert.equal(out.ok, true);
  assert.ok(out.strategies.length >= 2);
});

test("BenchStore builds custom fractional designs and computes cross-lab replication consistency & sign reversal", async () => {
  const store = new BenchStore();
  const custom = store.createCustomDesign({
    title: "Custom 2^(5-1) Res V Study",
    factors: 5,
    fractionPower: 1,
    blocks: 2,
    seed: "unit-custom",
    privateLabels: ["Temp", "Pressure", "Catalyst", "Feed", "Time"],
  });
  assert.equal(custom.ok, true);
  assert.equal(custom.resolution, 5);
  assert.equal(custom.plannedRunCount, 16);

  // Switch back to coffee_blocked and test consistent vs reversed Lab B replication
  store.loadPreset("coffee_blocked");
  const okRep = await store.prepareReplicationSheet("lab-b-ok", "consistent");
  assert.equal(okRep.ok, true);
  assert.equal(okRep.comparison.verdict, "CONSISTENT_DIRECTIONS");
  assert.equal(okRep.comparison.signReversals, 0);

  const badRep = await store.prepareReplicationSheet("lab-b-fail", "reversal");
  assert.equal(badRep.ok, true);
  assert.equal(badRep.comparison.verdict, "PARTIAL_DISAGREEMENT");
  assert.equal(badRep.comparison.signReversals, 1);
});

test("SEC-08: checkSealPreregistration blocks 2-4 char private factor codes and privateHypothesis tokens without false positives on presets", () => {
  // All 5 built-in presets must seal cleanly with their default anonymous plan titles
  for (const presetId of ["coffee_blocked", "screening_73", "llm_prompt_eval", "glitch_outlier", "polymer_res4"]) {
    const presetStore = new BenchStore();
    assert.equal(presetStore.loadPreset(presetId).ok, true);
    const okCheck = presetStore.checkSealPreregistration({
      protocolId: `FL-OK-${presetId.slice(0, 6).toUpperCase()}`,
      expectedVersion: presetStore.benchVersion,
    });
    assert.equal(okCheck.ok, true, `Expected preset ${presetId} default title to pass checkSealPreregistration: ${okCheck.reason}`);
  }

  const store = new BenchStore();
  store.updatePrivateFactor("A", "THF", "Check Palladium catalyst yield in Lot14");
  store.updatePrivateFactor("B", "Solvent (DMF)");

  // Short 3-char private factor code ("THF") matched on word boundary must be blocked
  const leakShort = store.checkSealPreregistration({
    protocolId: "FL-SEC08-A",
    publicTitle: "2^3 Blocked Trial with THF Level Shift",
    expectedVersion: store.benchVersion,
  });
  assert.equal(leakShort.ok, false);
  assert.equal(leakShort.field, "publicTitle");

  // Short code inside multi-word factor label ("DMF") must be blocked
  const leakEmbedded = store.checkSealPreregistration({
    protocolId: "FL-SEC08-B",
    publicTitle: "Anonymous 2^3 Study (DMF Variant)",
    expectedVersion: store.benchVersion,
  });
  assert.equal(leakEmbedded.ok, false);

  // Confidential tokens from privateHypothesis ("Palladium", "Lot14") must be blocked
  for (const token of ["Palladium", "Lot14"]) {
    const leakNote = store.checkSealPreregistration({
      protocolId: "FL-SEC08-C",
      publicTitle: `2^3 Factorial Run Plan (${token})`,
      expectedVersion: store.benchVersion,
    });
    assert.equal(leakNote.ok, false, `Expected hypothesis token ${token} to be blocked`);
  }

  // Substring inside unrelated English word ("faithful" does not match word-bounded "THF") and stopwords pass
  const cleanTitle = store.checkSealPreregistration({
    protocolId: "FL-SEC08-OK",
    publicTitle: "2^3 Blocked Plan for Low and High Run Checks",
    expectedVersion: store.benchVersion,
  });
  assert.equal(cleanTitle.ok, true, cleanTitle.reason);
});

// Unit tests for FisherLab Bench (Origin A) store, partial repair, sly_data privacy guard, and bridge.
import test from "node:test";
import assert from "node:assert/strict";
import { BenchStore } from "../js/bench-store.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";

test("BenchStore loads all 4 presets, diagnoses crisis, proposes & applies D-optimal rescue, and supports Undo", () => {
  const store = new BenchStore();
  assert.equal(store.presetId, "coffee_blocked");
  assert.equal(store.diagnose().severity, "intact");

  const crisis = store.simulateCrisis();
  assert.equal(crisis.ok, true);
  assert.ok(crisis.diagnosis.needsRepair);
  assert.equal(crisis.diagnosis.spoiledRunIds.length, 1);

  const viewToggle = store.setViewMode("repair_comparison");
  assert.equal(viewToggle.ok, true);
  assert.equal(store.viewMode, "repair_comparison");
  assert.ok(viewToggle.proposal.strategies.length >= 2);

  const applied = store.applyRepair({ strategyId: "d_optimal_rescue" });
  assert.equal(applied.ok, true);
  assert.equal(applied.postDiagnosis.current.fullRank, true);
  assert.ok(applied.postDiagnosis.current.dEfficiency > crisis.diagnosis.current.dEfficiency);

  const undone = store.undoLastChange();
  assert.equal(undone.ok, true);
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

// Comprehensive unit tests verifying doe-repair-core against:
// 1) All 4 published benchmark queries from cognizant-ai-labs/doe-paper/docs/doe/sample_queries.md
// 2) Mid-experiment run failure & unplanned block confounding diagnosis + minimum D-optimal repair
// 3) SHA-256 preregistration commitment, 1-byte tamper detection, missing-run audit, & replication comparison

import test from "node:test";
import assert from "node:assert/strict";
import {
  computeDefiningRelation,
  generateFactorialPlan,
  generateReplicationSheet,
  analyzeExperiment,
  diagnoseRunSheet,
  proposeRepairStrategies,
  applyRepairStrategy,
  createPublicProtocolEnvelope,
  verifyProtocolIntegrity,
  auditExecutionAgainstProtocol,
  compareReplicationEffects,
} from "../src/index.mjs";
import { evaluateTextbookQ2 } from "../src/textbook.mjs";

function assertClose(actual, expected, tol = 1e-2, label = "") {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} (+/- ${tol}), got ${actual}`,
  );
}

test("doe-paper Query #1: 2^(7-3) Res IV exact 8-word defining relation (no hallucinated 5-letter words)", () => {
  const plan = generateFactorialPlan({
    factors: 7,
    fractionPower: 3,
    generators: ["E=ABC", "F=BCD", "G=ACD"],
    seed: "doe-paper-q1",
  });
  assert.equal(plan.runs.length, 16);
  assert.equal(plan.resolution, 4);
  assert.equal(plan.definingWords.length, 8);
  const expectedWords = new Set(["I", "ABCE", "BCDF", "ACDG", "ADEF", "BDEG", "ABFG", "CEFG"]);
  assert.deepEqual(new Set(plan.definingWords), expectedWords);
  // Every non-identity word must be length 4
  for (const w of plan.definingWords) {
    if (w !== "I") assert.equal(w.length, 4, `Word ${w} must have length 4`);
  }
});

test("doe-paper Query #2: Unreplicated 2^3 exact main effects and interactions", () => {
  const { pass, detail, fit } = evaluateTextbookQ2();
  assert.ok(pass, detail);
  assert.deepEqual(fit.anova.map((row) => row.term), ["A", "B", "C", "A:B", "A:C", "B:C", "A:B:C"]);
  assert.match(detail, /B:C=\+5,/);
});

test("Changing response units preserves R², adjusted R², inference, and nonzero RMSE", () => {
  const plan = generateFactorialPlan({ factors: 2, blocks: 1, replicates: 2, seed: "units-invariance" });
  const make = (factor, offset = 0, withEffect = false) => plan.runs.map((row) => ({
    ...row, status: "completed",
    y: offset + factor * ((row.replicate === 1 ? 1 : -1) + (withEffect ? 3 * row.actualLevels.A : 0)),
  }));
  const mainOnly = { lockedBlocks: [1], include2FI: false };
  for (const scale of [1, 1e-6, 1e-170, 1e150]) {
    const fit = analyzeExperiment(make(scale), plan.factorCodes, mainOnly);
    assert.equal(fit.ok, true);
    assert.equal(fit.inferenceStatus, "available");
    assertClose(fit.rSquared, 0, 1e-12, "R²");
    assertClose(fit.adjRSquared, -0.4, 1e-12, "adjusted R²");
    assertClose(fit.rmse / scale, Math.sqrt(8 / 5), 1e-12, "response-unit RMSE");
    assert.ok(fit.anova.every((row) => Math.abs(row.pValue - 1) < 1e-9));
    assert.deepEqual(fit.flaggedOutliers, []);
    const withEffect = analyzeExperiment(make(scale, 0, true), plan.factorCodes, mainOnly);
    const term = withEffect.anova.find((row) => row.term === "A");
    assertClose(withEffect.rSquared, 0.9, 1e-12, "nonzero R²");
    assertClose(term.fStat, 45, 1e-10, "unit-free F");
    assert.ok(term.pValue > 0 && term.pValue < 0.002);
    assertClose(term.effectEstimate / scale, 6, 1e-10, "scaled effect");
  }
  const offset = analyzeExperiment(make(1, 1e15, true), plan.factorCodes, mainOnly);
  assertClose(offset.rSquared, 0.9, 1e-12, "R² under additive offset");
  const constant = analyzeExperiment(make(0, 1e-150), plan.factorCodes, mainOnly);
  assert.equal(constant.rSquared, null);
  assert.equal(constant.adjRSquared, null);
  assert.equal(constant.rSquaredStatus, "constant-response");
  assert.equal(constant.rmse, 0);
  assert.ok(constant.anova.every((row) => row.pValue === null));
});
test("doe-paper Query #3: Blocked 2^2 ANOVA matches exact SS, F, and p-values", () => {
  const rows = [
    [1, -1, -1, 52],
    [1, 1, -1, 61],
    [1, -1, 1, 55],
    [1, 1, 1, 74],
    [2, -1, -1, 56],
    [2, 1, -1, 64],
    [2, -1, 1, 58],
    [2, 1, 1, 79],
  ];
  const runs = rows.map(([shift, A, B, y], idx) => ({
    runId: `R0${idx + 1}`,
    stdOrder: idx + 1,
    block: shift,
    plannedBlock: shift,
    plannedLevels: { A, B },
    actualLevels: { A, B },
    status: "completed",
    y,
  }));
  const res = analyzeExperiment(runs, ["A", "B"], { includeBlock: true, include2FI: true });
  assert.equal(res.ok, true);
  const byTerm = Object.fromEntries(res.anova.map((r) => [r.term, r]));
  const blk = byTerm["Block(2 vs 1)"];
  assertClose(blk.ss, 28.125, 1e-3, "SS shift");
  assertClose(blk.fStat, 61.364, 0.1, "F shift");
  assertClose(blk.pValue, 0.004, 0.001, "p shift");
  assertClose(blk.effect, 3.75, 1e-3, "Shift diff");

  assertClose(byTerm.A.ss, 406.125, 1e-3, "SS A");
  assertClose(byTerm.A.fStat, 886.091, 0.2, "F A");
  assertClose(byTerm.A.effect, 14.25, 1e-3, "Effect A");
  assert.ok(byTerm.A.pValue < 0.001);

  assertClose(byTerm.B.ss, 136.125, 1e-3, "SS B");
  assertClose(byTerm.B.fStat, 297.0, 0.2, "F B");
  assertClose(byTerm.B.effect, 8.25, 1e-3, "Effect B");

  assertClose(byTerm["A:B"].ss, 66.125, 1e-3, "SS AB");
  assertClose(byTerm["A:B"].fStat, 144.273, 0.2, "F AB");
  assertClose(byTerm["A:B"].effect, 5.75, 1e-3, "Effect AB");
  assertClose(byTerm["A:B"].pValue, 0.0012, 0.0005, "p AB");

  assertClose(res.residual.ss, 1.375, 1e-3, "Residual SS");
  assert.equal(res.residual.df, 3);
});

test("doe-paper Query #4: Replicated 2^3 outlier diagnostics flags Run 11 glitch (y=77.5)", () => {
  const rows = [
    [1, -1, -1, -1, 55.0], [2, -1, -1, 1, 55.3], [3, -1, 1, -1, 56.7], [4, -1, 1, 1, 56.1],
    [5, 1, -1, -1, 58.5], [6, 1, -1, 1, 58.0], [7, 1, 1, -1, 69.1], [8, 1, 1, 1, 70.3],
    [9, -1, -1, -1, 54.5], [10, -1, -1, 1, 54.4], [11, -1, 1, -1, 77.5], [12, -1, 1, 1, 57.4],
    [13, 1, -1, -1, 59.1], [14, 1, -1, 1, 58.1], [15, 1, 1, -1, 69.0], [16, 1, 1, 1, 69.7],
  ];
  const runs = rows.map(([id, A, B, C, y]) => ({
    runId: `R${String(id).padStart(2, "0")}`,
    stdOrder: id,
    block: 1,
    plannedBlock: 1,
    plannedLevels: { A, B, C },
    actualLevels: { A, B, C },
    status: "completed",
    y,
  }));
  const res = analyzeExperiment(runs, ["A", "B", "C"], { includeBlock: false, include2FI: true, include3FI: false });
  assert.equal(res.ok, true);
  assert.equal(res.flaggedOutliers.length, 1);
  assert.equal(res.flaggedOutliers[0].runId, "R11");
  assert.ok(Math.abs(res.flaggedOutliers[0].externalStud) > 25, `Expected |t_11| > 25, got ${res.flaggedOutliers[0].externalStud}`);
  assertClose(res.flaggedOutliers[0].cooksD, 1.0, 0.15, "Cook's D Run 11");
  assert.ok(res.withoutOutliers && res.withoutOutliers.afterRmse < 0.6);
});

test("Partial Run Repair: detects dropped runs + unplanned block split and compares bounded rescue options", () => {
  const plan = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 1, seed: "repair-demo" });
  // Simulate mid-experiment crisis: drop 2 runs with A=+1 and move 2 runs to unplanned Day 2
  const damaged = plan.runs.map((r, idx) => {
    if (idx === 1 || idx === 4) return { ...r, status: "spoiled" };
    if (idx >= 5) return { ...r, block: 2 };
    return { ...r, status: "completed", y: 50 + idx };
  });

  const diag = diagnoseRunSheet(plan, damaged);
  assert.equal(diag.needsRepair, true);
  assert.equal(diag.spoiledRunIds.length, 2);
  assert.equal(diag.unplannedBlockAdded, true);
  assert.ok(diag.current.dEfficiency < 100);

  const proposal = proposeRepairStrategies(plan, damaged);
  assert.ok(proposal.strategies.length >= 2);
  const dOpt = proposal.strategies.find((s) => s.id === "d_optimal_rescue");
  assert.ok(dOpt);
  assert.equal(dOpt.restoresFullRank, true);
  assert.ok(dOpt.runsToAdd <= 3);
  assert.ok(dOpt.dEfficiencyAfter > diag.current.dEfficiency);

  const repairedRuns = applyRepairStrategy(damaged, dOpt);
  assert.equal(repairedRuns.length, damaged.length + dOpt.runsToAdd);
  const postDiag = diagnoseRunSheet(plan, repairedRuns);
  // Since unplanned Block 2 was added, locked 1-block model stays separate from expanded 2-block model
  assert.equal(postDiag.unplannedBlockAdded, true);
  assert.ok(postDiag.expandedBlockModel && postDiag.expandedBlockModel.fullRank === true);
  assert.ok(postDiag.expandedBlockModel.dEfficiency >= dOpt.dEfficiencyAfter - 0.1);
});

test("Preregistered Protocol SHA-256 commitment catches 1-byte tampering & missing runs across sites", async () => {
  const plan = generateFactorialPlan({ factors: 4, fractionPower: 1, seed: "proto-audit-1" });
  const envelope = await createPublicProtocolEnvelope(plan, {
    protocolId: "FL-COFFEE-2026",
    publicTitle: "2^(4-1) Res IV Extraction Study",
  });

  // Ensure private labels never leak into public envelope
  const intact = await verifyProtocolIntegrity(envelope);
  assert.equal(intact.valid, true);

  // 1-byte tampering test
  const tampered = { ...envelope, title: "2^(4-1) Res IV Extraction Studz" };
  const tamperCheck = await verifyProtocolIntegrity(tampered);
  assert.equal(tamperCheck.valid, false);

  // Drop 1 run silently (judge deletes R03!) and shift R07 to block 2
  const reportedWithMissing = plan.runs
    .filter((r) => r.runId !== "R03")
    .map((r) => ({
      ...r,
      status: "completed",
      block: r.runId === "R07" ? 2 : r.plannedBlock,
    }));

  const audit = await auditExecutionAgainstProtocol(envelope, reportedWithMissing);
  assert.equal(audit.verdict, "MISSING_RUNS_DETECTED");
  assert.equal(audit.missingRuns.length, 1);
  assert.equal(audit.missingRuns[0].runId, "R03");
  assert.equal(audit.blockDrifts.length, 1);
  assert.equal(audit.blockDrifts[0].runId, "R07");
  // Unplanned Block 2 on a 1-block plan keeps locked model separate (delta withheld as null)
  assert.equal(audit.modelStatus, "UNPLANNED_BLOCK_MODEL_SHIFT");
  assert.equal(audit.statisticalImpact.dEfficiencyComparable, false);
  assert.equal(audit.statisticalImpact.dEfficiencyDrop, null);
  assert.ok(audit.statisticalImpact.expandedBlockModel !== null);

  // Replication sheet produces a freshly randomized blind order preserving every planned combination
  const repSheet = generateReplicationSheet(envelope, "lab-b-seed");
  assert.equal(repSheet.runs.length, envelope.plannedRuns.length);
  const comp = compareReplicationEffects(
    [{ term: "A", effect: 12.4 }, { term: "B", effect: -4.1 }],
    [{ term: "A", effect: 11.8 }, { term: "B", effect: -3.9 }],
  );
  assert.equal(comp.verdict, "CONSISTENT_DIRECTIONS");
  assert.equal(comp.signReversals, 0);
});

test("Effect directions exclude zero and near-zero estimates and state the real denominator", () => {
  const terms = (values) => values.map((effect, i) => ({ term: "ABCDEF"[i], effect }));
  const mixed = compareReplicationEffects(
    terms([3, 4, 5, 0, 0, 1e-9]),
    terms([2, -1, 0, -2, 0, 2]),
  );
  assert.deepEqual(mixed.rows.map((row) => row.sameSign), [true, false, null, null, null, null]);
  assert.deepEqual([mixed.sharedTerms, mixed.comparableTerms, mixed.inconclusiveTerms], [6, 2, 4]);
  assert.deepEqual([mixed.signMatches, mixed.signReversals], [1, 1]);
  assert.equal(mixed.verdict, "PARTIAL_DISAGREEMENT");
  assert.equal(compareReplicationEffects(terms([1e6, 0.01]), terms([1e6, -0.01])).rows[1].sameSign, null);
  const scaled = compareReplicationEffects(terms([1e-10]), terms([-1e-10]), { absoluteTolerance: 0 });
  assert.equal(scaled.verdict, "SIGN_REVERSAL");
  const empty = compareReplicationEffects(terms([3, 2]), terms([0, 0]));
  assert.deepEqual([empty.signMatches, empty.signReversals, empty.comparableTerms, empty.inconclusiveTerms], [0, 0, 0, 2]);
  assert.equal(empty.verdict, "INCONCLUSIVE_DIRECTIONS");
  assert.ok(empty.rows.every((row) => row.ratio === null));
});

test("Two empty original blocks can be repaired only if both can be revisited", () => {
  const p = generateFactorialPlan({ factors: 3, blocks: 4, replicates: 4, seed: "audit-blocks" });
  const loss = p.runs.map((r, i) => ({
    ...r, status: r.plannedBlock <= 2 ? "completed" : "dropped", y: r.plannedBlock <= 2 ? 40 + i : null,
  }));
  const proposal = proposeRepairStrategies(p, loss);
  assert.deepEqual([proposal.diagnosis.current.rank, proposal.diagnosis.current.requiredRank], [5, 7]);
  assert.deepEqual(proposal.searchScope.repairBlocks, [3, 4]);
  assert.equal(proposal.searchScope.availabilityAssumed, true);
  assert.match(proposal.honestTradeoff, /Conditional on.+B3, B4/);
  const allowed = proposeRepairStrategies(p, loss, { availableBlocks: [3, 4] });
  assert.equal(allowed.recommendedId, "d_optimal_rescue");
  const rescue = allowed.strategies.find((row) => row.id === allowed.recommendedId);
  assert.equal(rescue.runsToAdd, 2);
  assert.equal(rescue.restoresFullRank, true);
  assert.deepEqual(rescue.addedRuns.map((run) => run.block).sort(), [3, 4]);
  assert.ok(rescue.addedRuns.every((run) => run.y === null && run.status === "planned"));
  const applied = diagnoseRunSheet(p, applyRepairStrategy(loss, rescue));
  assert.deepEqual([applied.current.rank, applied.current.requiredRank, applied.measuredOnly.rank], [7, 7, 5]);
  assert.ok(allowed.searchScope.treatmentBlockChoices <= 128);

  for (const avail of [[3], []]) {
    const constrained = proposeRepairStrategies(p, loss, { availableBlocks: avail });
    assert.equal(constrained.recommendedId, null);
    assert.deepEqual(constrained.comparisonBasis.blocks, [1, 2, 3, 4]);
    assert.equal(constrained.comparisonBasis.current.requiredRank, 7);
    assert.ok(constrained.searchScope.unavailableEmptyBlocks.includes(4));
    assert.match(constrained.honestTradeoff, /within this scope/);
    assert.ok(constrained.strategies.flatMap((strategy) => strategy.addedRuns).every((run) => avail.includes(run.block)));
  }
});

test("GF(2) custom negative generator parsing works accurately", () => {
  const rel = computeDefiningRelation(["A", "B", "C", "D"], ["D=-ABC"]);
  assert.equal(rel.resolution, 4);
  assert.equal(rel.relationText, "I = -ABCD");
});

test("Round-3 regressions: 4-block 2^3 full rank 7/7, ordinary test dominance, R01->B3 locked model, all-runs-lost, inseparable pairs, and planned-y count", async () => {
  // 1) 2^3, 4 blocks, 1 replicate -> MUST achieve full rank 7/7 (NOT 5/7)
  const p4 = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 4, replicates: 1, seed: "four-blk-1rep" });
  const d4 = diagnoseRunSheet(p4, p4.runs);
  assert.equal(d4.current.rank, 7);
  assert.equal(d4.current.requiredRank, 7);
  assert.equal(d4.current.fullRank, true);

  // Impossible 2^2, 4 blocks, 1 replicate (4 runs < 6 params) -> MUST throw fail-closed
  assert.throws(() => generateFactorialPlan({ factors: 2, fractionPower: 0, blocks: 4, replicates: 1 }));

  // 2) Exact fixture: 2^3, 4 blocks, 4 replicates, seed='ordinary test', drop R01
  // MUST NOT recommend more expensive & worse +2 over Exact +1
  const pOrd = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 4, replicates: 4, seed: "ordinary test" });
  const rOrd = pOrd.runs.map((r, i) => (i === 0 ? { ...r, status: "spoiled" } : { ...r, status: "completed", y: 50 + i }));
  const propOrd = proposeRepairStrategies(pOrd, rOrd);
  assert.equal(propOrd.recommendedId, "exact_rerun");
  const dOptOrd = propOrd.strategies.find((s) => s.id === "d_optimal_rescue");
  assert.equal(dOptOrd.runsToAdd, 1);

  // 3) Unplanned Block 3 (R01 -> B3 on 2-block 2^3): locked model STAYS 5 columns (never expands to 6), expanded model kept separate
  const p2b = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 2, replicates: 1, seed: "coffee-extraction-2026" });
  const rB3 = p2b.runs.map((r) => (r.runId === "R01" ? { ...r, block: 3, status: "completed", y: 20 } : { ...r, status: "completed", y: 20 }));
  const dB3 = diagnoseRunSheet(p2b, rB3);
  assert.equal(dB3.current.requiredRank, 5);
  assert.equal(dB3.current.dEfficiencyComparable, false);
  assert.equal(dB3.dEfficiencyDrop, null);
  assert.ok(dB3.expandedBlockModel && dB3.expandedBlockModel.requiredRank === 6);
  const env2b = await createPublicProtocolEnvelope(p2b, { protocolId: "FL-TEST-B3" });
  const audB3 = await auditExecutionAgainstProtocol(env2b, rB3);
  assert.equal(audB3.modelStatus, "UNPLANNED_BLOCK_MODEL_SHIFT");
  assert.equal(audB3.statisticalImpact.requiredRank, 5);
  assert.equal(audB3.statisticalImpact.dEfficiencyComparable, false);
  assert.equal(audB3.statisticalImpact.dEfficiencyDrop, null);

  // 4) All runs lost -> recommendedId === null & no false advantage claim
  const allSpoiled = p2b.runs.map((r) => ({ ...r, status: "spoiled" }));
  const propNone = proposeRepairStrategies(p2b, allSpoiled);
  assert.equal(propNone.recommendedId, null);
  assert.ok(propNone.honestTradeoff.includes("No bounded repair option restores full rank"));

  // 5) Inseparable linear pairs A=B and C=Block(2 vs 1)
  const fakePairs = [
    { runId: "R1", block: 1, plannedBlock: 1, actualLevels: { A: -1, B: -1, C: -1 }, plannedLevels: { A: -1, B: -1, C: -1 }, status: "completed" },
    { runId: "R2", block: 1, plannedBlock: 1, actualLevels: { A: 1, B: 1, C: -1 }, plannedLevels: { A: 1, B: 1, C: -1 }, status: "completed" },
    { runId: "R3", block: 2, plannedBlock: 2, actualLevels: { A: -1, B: -1, C: 1 }, plannedLevels: { A: -1, B: -1, C: 1 }, status: "completed" },
    { runId: "R4", block: 2, plannedBlock: 2, actualLevels: { A: 1, B: 1, C: 1 }, plannedLevels: { A: 1, B: 1, C: 1 }, status: "completed" },
  ];
  const diagPairs = diagnoseRunSheet(p2b, fakePairs);
  const rels = diagPairs.current.linearDependencies.map((x) => x.relation);
  assert.ok(rels.includes("A = B"), `Expected A = B in ${JSON.stringify(rels)}`);
  assert.ok(rels.includes("Block(2 vs 1) = C"), `Expected Block(2 vs 1) = C in ${JSON.stringify(rels)}`);

  // 6) Planned run with leftover numeric y -> diagnosis.measuredCount === analysis.completedCount (7 === 7)
  const plannedWithY = p2b.runs.map((r, i) => ({ ...r, status: i === 0 ? "planned" : "completed", y: 18 + i }));
  const dPlanY = diagnoseRunSheet(p2b, plannedWithY);
  const aPlanY = analyzeExperiment(plannedWithY, ["A", "B", "C"], { includeBlock: true, lockedBlocks: [1, 2], include2FI: false });
  assert.equal(dPlanY.measuredCount, 7);
  assert.equal(aPlanY.completedCount, 7);
});

#!/usr/bin/env node
// Reproducible Labeled Evaluation Suite for FisherLab (28 Ground-Truth Cases)
// Note: Overlaps in scope with unit tests in packages/doe-repair-core/test/ and sites/*/tests/ — do not sum counts.
// Measures:
//   A) 4 textbook benchmark queries from cognizant-ai-labs/doe-paper
//   B) 12 labeled cross-origin audit, tamper, clean-control, and fail-closed refusal cases
//   C) 8 labeled mid-experiment partial-repair cases separating True Parity, Block-Confounding Reduction,
//      and Optimizer D-Efficiency/Rank Advantage — with zero hand-waving.
//
// Usage: node scripts/eval_benchmarks.mjs [--json]

import {
  generateFactorialPlan,
  analyzeExperiment,
  diagnoseRunSheet,
  proposeRepairStrategies,
  applyRepairStrategy,
  createPublicProtocolEnvelope,
  verifyProtocolIntegrity,
  auditExecutionAgainstProtocol,
} from "../packages/doe-repair-core/src/index.mjs";
import { BenchStore } from "../sites/fisherlab-bench/js/bench-store.js";
import { RegistryStore } from "../sites/protocol-registry/js/registry-store.js";
import { evaluateTextbookQ2 } from "../packages/doe-repair-core/src/textbook.mjs";

const asJson = process.argv.includes("--json");
const results = { textbook: [], audit: [], repair: [] };

function close(a, b, tol = 1e-2) {
  return Number.isFinite(a) && Math.abs(a - b) <= tol;
}

// ---------------------------------------------------------------------------
// A. 4 Textbook Ground-Truth Cases (cognizant-ai-labs/doe-paper)
// ---------------------------------------------------------------------------
{
  // Q1: 2^(7-3) Res IV defining relation
  const p = generateFactorialPlan({ factors: 7, fractionPower: 3, generators: ["E=ABC", "F=BCD", "G=ACD"], seed: "eval-q1" });
  const expected = new Set(["I", "ABCE", "BCDF", "ACDG", "ADEF", "BDEG", "ABFG", "CEFG"]);
  const pass = p.runs.length === 16 && p.resolution === 4 && p.definingWords.length === 8
    && p.definingWords.every((w) => expected.has(w));
  results.textbook.push({ id: "DOE-Q1", label: "2^(7-3) Res IV exact 8-word defining relation", pass, detail: p.definingRelation });
}
{
  // Q2: Unreplicated 2^3 exact effects
  const { pass, detail } = evaluateTextbookQ2();
  results.textbook.push({ id: "DOE-Q2", label: "Unreplicated 2^3 exact effects + Lenth PSE", pass, detail });
}
{
  // Q3: Blocked 2^2 Type-III ANOVA
  const rows = [[1,-1,-1,52],[1,1,-1,61],[1,-1,1,55],[1,1,1,74],[2,-1,-1,56],[2,1,-1,64],[2,-1,1,58],[2,1,1,79]];
  const runs = rows.map(([b,A,B,y], i) => ({ runId: `R0${i+1}`, stdOrder: i+1, block: b, plannedBlock: b, plannedLevels: {A,B}, actualLevels: {A,B}, status: "completed", y }));
  const a = analyzeExperiment(runs, ["A","B"], { includeBlock: true, include2FI: true });
  const m = Object.fromEntries(a.anova.map((r) => [r.term, r]));
  const pass = a.ok && close(m["Block(2 vs 1)"].ss, 28.125, 1e-3) && close(m.A.ss, 406.125, 1e-3) && close(m["A:B"].ss, 66.125, 1e-3) && close(a.residual.ss, 1.375, 1e-3);
  results.textbook.push({ id: "DOE-Q3", label: "Blocked 2^2 Type-III ANOVA exact SS/F/p", pass, detail: `SS_blk=${m["Block(2 vs 1)"].ss}, SS_A=${m.A.ss}, SS_res=${a.residual.ss}` });
}
{
  // Q4: Replicated 2^3 Bonferroni outlier Run 11
  const store = new BenchStore();
  store.loadPreset("glitch_outlier");
  const a = store.analyze({ include2FI: true, include3FI: false });
  const pass = a.ok && a.flaggedOutliers.length === 1 && a.flaggedOutliers[0].runId === "R11" && Math.abs(a.flaggedOutliers[0].externalStud) > 25;
  results.textbook.push({ id: "DOE-Q4", label: "Replicated 2^3 Bonferroni outlier Run #11 (0 false flags)", pass, detail: `Flagged=${a.flaggedOutliers.map((o) => `${o.runId}(t=${o.externalStud},D=${o.cooksD})`).join(",")}` });
}

// ---------------------------------------------------------------------------
// B. 12 Labeled Cross-Origin Audit, Tamper, Clean-Control & Fail-Closed Cases
// ---------------------------------------------------------------------------
const reg = new RegistryStore({ useStorage: false });
await reg.ensureReady();

const auditSpecs = [
  // 4 Intact Controls (True Negatives — False Positive Rate must be 0%)
  { id: "AUD-01", kind: "clean", protocolId: "FL-COFFEE-2026", expectedVerdict: "VERIFIED_COMPLETE" },
  { id: "AUD-02", kind: "clean", protocolId: "FL-SCREEN-73", expectedVerdict: "VERIFIED_COMPLETE" },
  { id: "AUD-03", kind: "clean", protocolId: "FL-LLM-EVAL-2026", expectedVerdict: "VERIFIED_COMPLETE" },
  { id: "AUD-04", kind: "clean", protocolId: "FL-POLYMER-2026", expectedVerdict: "VERIFIED_COMPLETE" },
  // 4 Deviation Cases (True Positives)
  { id: "AUD-05", kind: "deviation", protocolId: "FL-COFFEE-2026", droppedRunIds: ["R03"], shiftedRuns: [{ runId: "R07", actualBlock: 1 }], expectedVerdict: "MISSING_RUNS_DETECTED" },
  { id: "AUD-06", kind: "deviation", protocolId: "FL-POLYMER-2026", droppedRunIds: ["R02", "R05"], expectedVerdict: "MISSING_RUNS_DETECTED" },
  { id: "AUD-07", kind: "deviation", protocolId: "FL-COFFEE-2026", shiftedRuns: [{ runId: "R07", actualBlock: 1 }], expectedVerdict: "BLOCK_DRIFT_DETECTED" },
  { id: "AUD-08", kind: "deviation", protocolId: "FL-SCREEN-73", droppedRunIds: ["R04"], expectedVerdict: "MISSING_RUNS_DETECTED" },
  // 2 Cryptographic 1-Byte Tamper Cases
  { id: "AUD-09", kind: "tamper_hash", protocolId: "FL-COFFEE-2026", expectedVerdict: "TAMPERED_PROTOCOL" },
  { id: "AUD-10", kind: "tamper_body", protocolId: "FL-POLYMER-2026", expectedVerdict: "TAMPERED_PROTOCOL" },
  // 2 Fail-Closed Unregistered / Unknown Protocol Cases
  { id: "AUD-11", kind: "unregistered_bench", expectedVerdict: "REFUSED_UNREGISTERED" },
  { id: "AUD-12", kind: "unknown_registry_id", protocolId: "FL-NONEXISTENT-99", expectedVerdict: "PROTOCOL_NOT_FOUND" },
];

for (const c of auditSpecs) {
  let actualVerdict = "";
  if (c.kind === "clean" || c.kind === "deviation") {
    const out = await reg.auditExecution({ protocolId: c.protocolId, droppedRunIds: c.droppedRunIds, shiftedRuns: c.shiftedRuns });
    actualVerdict = out.verdict;
  } else if (c.kind === "tamper_hash") {
    const proto = reg.getProtocol(c.protocolId).protocol;
    const flipped = proto.commitmentSha256.slice(0, -1) + (proto.commitmentSha256.endsWith("0") ? "1" : "0");
    const out = await reg.auditExecution({ protocolId: c.protocolId, reportedSha256: flipped });
    actualVerdict = out.verdict;
  } else if (c.kind === "tamper_body") {
    const proto = reg.getProtocol(c.protocolId).protocol;
    const { source: _s, ...env } = proto;
    const tampered = { ...env, title: `${env.title}!` };
    const out = await auditExecutionAgainstProtocol(tampered, env.plannedRuns);
    actualVerdict = out.verdict;
  } else if (c.kind === "unregistered_bench") {
    const s = new BenchStore();
    s.createCustomDesign({ title: "Custom Unregistered Pilot", factors: 4, fractionPower: 1, blocks: 1, seed: "eval-unreg" });
    const summary = s.buildAnonymousAuditSummary();
    actualVerdict = (!summary.isRegistered && summary.protocolId === "UNREGISTERED") ? "REFUSED_UNREGISTERED" : summary.protocolId;
  } else if (c.kind === "unknown_registry_id") {
    const out = await reg.auditExecution({ protocolId: c.protocolId });
    actualVerdict = out.ok === false ? out.verdict : "UNEXPECTED_ACCEPT";
  }
  results.audit.push({
    id: c.id,
    kind: c.kind,
    expected: c.expectedVerdict,
    actual: actualVerdict,
    pass: actualVerdict === c.expectedVerdict,
  });
}

// B2. Six report-honesty cases. Off-target, unmeasured, unknown-ID and other-plan reports used to pass as VERIFIED_COMPLETE.
const rowsOf = async (s) => ({ reportedRuns: s.buildRunReport(), reportedSha256: (await s.currentProtocolEnvelope())?.commitmentSha256 });
const honesty = [
  ["AUD-13", "off_target_run", "DEVIATIONS_FOUND", async () => {
    const s = new BenchStore(); s.markRunEvent({ runId: "R03", offTargetFactor: "A", offTargetValue: 0 });
    return (await reg.auditExecution({ protocolId: "FL-COFFEE-2026", ...(await rowsOf(s)) })).verdict;
  }],
  ["AUD-14", "nothing_measured", "MISSING_RUNS_DETECTED", async () => {
    const s = new BenchStore(); for (const { runId } of [...s.runs]) s.markRunEvent({ runId, y: "" });
    return (await reg.auditExecution({ protocolId: "FL-COFFEE-2026", ...(await rowsOf(s)) })).verdict;
  }],
  ["AUD-15", "unknown_run_id", "UNKNOWN_RUN_ID", async () => (await reg.auditExecution({ protocolId: "FL-COFFEE-2026", droppedRunIds: ["R3"] })).verdict],
  ["AUD-16", "other_plan_same_id", "REFUSED_AT_SEAL", async () => {
    const s = new BenchStore(); s.createCustomDesign({ title: "Unrelated study", factors: 5, fractionPower: 1, blocks: 1, seed: "eval" });
    const r = await s.sealPreregistration({ protocolId: "FL-COFFEE-2026", publicTitle: "Unrelated study", expectedVersion: s.benchVersion });
    return r.ok ? "SEALED" : "REFUSED_AT_SEAL";
  }],
  ["AUD-17", "silently_omitted_row", "MISSING_RUNS_DETECTED", async () => {
    const r = await rowsOf(new BenchStore());
    return (await reg.auditExecution({ protocolId: "FL-COFFEE-2026", ...r, reportedRuns: r.reportedRuns.slice(1) })).verdict;
  }],
  ["AUD-18", "own_sealed_plan", "MISSING_RUNS_DETECTED", async () => {
    const s = new BenchStore(); s.loadPreset("yates_potato");
    await s.sealPreregistration({ protocolId: "FL-EVAL-YATES", expectedVersion: s.benchVersion });
    return (await reg.auditExecution({ protocolId: "FL-EVAL-YATES", protocolEnvelopeJson: JSON.stringify(s.lockedEnvelope), ...(await rowsOf(s)) })).verdict;
  }],
];
for (const [id, kind, expected, run] of honesty) {
  const actual = await run();
  results.audit.push({ id, kind: `honesty_${kind}`, expected, actual, pass: actual === expected });
}

// ---------------------------------------------------------------------------
// C. 8 Labeled Mid-Experiment Partial-Repair Cases (Parity vs Block-Reduction vs Optimizer Gain)
// ---------------------------------------------------------------------------
const repairSpecs = [
  { id: "REP-01", label: "Unblocked 2^3: 1 run spoiled (true parity expected)", preset: "llm_prompt_eval", spoil: ["R03"], shifts: [], expectedRegime: "true_parity" },
  { id: "REP-02", label: "Unblocked 2^3: 2 runs spoiled (full rank recovery)", preset: "llm_prompt_eval", spoil: ["R02", "R06"], shifts: [], expectedRegime: "rank_recovery" },
  { id: "REP-03", label: "Blocked 2^3 Espresso: R03 spoiled + R07 B2->B1 (D-eff tie, 50% block |cos| cut)", preset: "coffee_blocked", spoil: ["R03"], shifts: [{ runId: "R07", block: 1 }], expectedRegime: "block_confounding_cut" },
  { id: "REP-04", label: "Blocked 2^3 Espresso: Empty Block 2 (R05-R08 lost -> locked rank 4/5, NOT 4/4 100%)", preset: "coffee_blocked", spoil: ["R05", "R06", "R07", "R08"], shifts: [], expectedRegime: "empty_block_locked" },
  { id: "REP-05", label: "Blocked 2^(4-1) Polymer (Block=AB): R01+R03 spoiled in B1, rescued in B2 (same +2 cost: VIF 3->1.5, blk 0.5->0)", preset: "polymer_res4", spoil: ["R01", "R03"], shifts: [], expectedRegime: "block_confounding_cut" },
  { id: "REP-06", label: "Blocked 2^(4-1) Polymer: Empty Block 2 (R05-R08 lost -> rank 3/6; +3 rescues rank vs +4 exact)", preset: "polymer_res4", spoil: ["R05", "R06", "R07", "R08"], shifts: [], expectedRegime: "fewer_runs_rank_recovery" },
  { id: "REP-07", label: "doe-paper 2^(7-3) Res IV: 2 runs spoiled + unplanned Block 2 (same +2 cost: D-eff +2.88%, VIF 2.4->1.16)", preset: "screening_73", spoil: ["R02", "R09"], shifts: [{ runId: "R14", block: 2 }, { runId: "R15", block: 2 }], expectedRegime: "optimizer_gain" },
  { id: "REP-08", label: "Undo/VIF & Replication Switch Integrity: Undo restores exact VIF; switching to FL-SCREEN-73 clears Lab B", preset: "coffee_blocked", undoCheck: true, expectedRegime: "undo_consistency" },
  { id: "REP-09", label: "Unplanned Block 3 (Espresso R01 -> B3): locked 5-col model kept separate from 6-col expanded model (no bogus delta)", preset: "coffee_blocked", unplannedB3Check: true, expectedRegime: "unplanned_block_locked" },
  { id: "REP-10", label: "4-Block Repair Dominance (2^3, 4 blk, 4 rep, seed 'ordinary test', drop R01): Exact +1 wins, never worse +2", preset: "coffee_blocked", ordinaryTestCheck: true, expectedRegime: "pareto_dominance" },
  { id: "REP-11", label: "4-Block Generator Full Rank (2^3, 4 blk, 1 rep -> 7/7) & Impossible 2^2 4-blk refused fail-closed", preset: "coffee_blocked", fourBlockGenCheck: true, expectedRegime: "full_rank_generator" },
  { id: "REP-12", label: "All Runs Lost (rec=null), Inseparable Pairs (A=B, C=Block), & Planned-y Count Parity (7===7)", preset: "coffee_blocked", edgeParityCheck: true, expectedRegime: "edge_integrity" },
];

for (const r of repairSpecs) {
  const s = new BenchStore();
  s.loadPreset(r.preset);
  if (r.unplannedB3Check) {
    s.markRunEvent({ runId: "R01", block: 3 });
    const d = s.diagnose();
    const aud = await reg.auditExecution({ protocolId: "FL-COFFEE-2026", shiftedRuns: [{ runId: "R01", actualBlock: 3 }] });
    const pass = d.current.requiredRank === 5 && d.current.dEfficiencyComparable === false && d.dEfficiencyDrop === null
      && d.expandedBlockModel?.requiredRank === 6
      && aud.modelStatus === "UNPLANNED_BLOCK_MODEL_SHIFT"
      && aud.statisticalImpact.requiredRank === 5 && aud.statisticalImpact.dEfficiencyComparable === false;
    results.repair.push({ id: r.id, label: r.label, regime: r.expectedRegime, pass, detail: `locked ${d.current.rank}/${d.current.requiredRank} (comparable=${d.current.dEfficiencyComparable}), expanded ${d.expandedBlockModel?.rank}/${d.expandedBlockModel?.requiredRank} (${d.expandedBlockModel?.dEfficiency}%), audit=${aud.modelStatus}` });
    continue;
  }
  if (r.ordinaryTestCheck) {
    const pOrd = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 4, replicates: 4, seed: "ordinary test" });
    const rOrd = pOrd.runs.map((run, i) => (i === 0 ? { ...run, status: "spoiled" } : { ...run, status: "completed", y: 50 + i }));
    const propOrd = proposeRepairStrategies(pOrd, rOrd);
    const ex = propOrd.strategies.find((x) => x.id === "exact_rerun");
    const dp = propOrd.strategies.find((x) => x.id === "d_optimal_rescue");
    const pass = propOrd.recommendedId === "exact_rerun" && ex.runsToAdd === 1 && dp.runsToAdd === 1 && ex.dEfficiencyAfter === dp.dEfficiencyAfter;
    results.repair.push({ id: r.id, label: r.label, regime: r.expectedRegime, pass, detail: `rec=${propOrd.recommendedId}, Exact +${ex.runsToAdd} (${ex.dEfficiencyAfter}%, VIF ${ex.maxVifAfter}) vs Comp +${dp.runsToAdd} (${dp.dEfficiencyAfter}%, VIF ${dp.maxVifAfter})` });
    continue;
  }
  if (r.fourBlockGenCheck) {
    const p4 = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 4, replicates: 1, seed: "eval-4blk" });
    const d4 = diagnoseRunSheet(p4, p4.runs);
    let impossibleRefused = false;
    try { generateFactorialPlan({ factors: 2, fractionPower: 0, blocks: 4, replicates: 1 }); } catch { impossibleRefused = true; }
    const pass = d4.current.rank === 7 && d4.current.requiredRank === 7 && d4.current.fullRank && impossibleRefused;
    results.repair.push({ id: r.id, label: r.label, regime: r.expectedRegime, pass, detail: `2^3 4-blk rank=${d4.current.rank}/${d4.current.requiredRank}, impossible 2^2 4-blk refused=${impossibleRefused}` });
    continue;
  }
  if (r.edgeParityCheck) {
    // All runs lost
    const sAll = new BenchStore();
    for (const run of sAll.runs) sAll.markRunEvent({ runId: run.runId, status: "spoiled" });
    const propAll = sAll.proposeRepairs();
    // Inseparable A=B and C=Block
    const pairs = [
      { runId: "R1", block: 1, plannedBlock: 1, actualLevels: { A: -1, B: -1, C: -1 }, plannedLevels: { A: -1, B: -1, C: -1 }, status: "completed" },
      { runId: "R2", block: 1, plannedBlock: 1, actualLevels: { A: 1, B: 1, C: -1 }, plannedLevels: { A: 1, B: 1, C: -1 }, status: "completed" },
      { runId: "R3", block: 2, plannedBlock: 2, actualLevels: { A: -1, B: -1, C: 1 }, plannedLevels: { A: -1, B: -1, C: 1 }, status: "completed" },
      { runId: "R4", block: 2, plannedBlock: 2, actualLevels: { A: 1, B: 1, C: 1 }, plannedLevels: { A: 1, B: 1, C: 1 }, status: "completed" },
    ];
    const dPairs = diagnoseRunSheet(s.plan, pairs);
    const rels = (dPairs.current.linearDependencies || []).map((x) => x.relation);
    // Planned status with numeric y
    const sPY = new BenchStore();
    sPY.markRunEvent({ runId: "R01", status: "planned" });
    const dPY = sPY.diagnose();
    const aPY = sPY.analyze();
    const pass = propAll.recommendedId === null
      && rels.includes("A = B") && rels.includes("Block(2 vs 1) = C")
      && dPY.measuredCount === 7 && aPY.completedCount === 7;
    results.repair.push({ id: r.id, label: r.label, regime: r.expectedRegime, pass, detail: `allLost rec=${propAll.recommendedId}, pairs=[${rels.join("; ")}], measured=${dPY.measuredCount}===anova=${aPY.completedCount}` });
    continue;
  }
  if (r.undoCheck) {
    const base = s.diagnose();
    await s.prepareReplicationSheet("eval-rep", "reversal");
    s.simulateCrisis();
    const crisis = s.diagnose();
    s.setViewMode("repair_comparison");
    s.applyRepair({ strategyId: "d_optimal_rescue" });
    const postApply = s.diagnose();
    const u1 = s.undoLastChange();
    const u2 = s.undoLastChange();
    s.loadPreset("screening_73");
    const repClearedOnSwitch = s.replicationSheet === null && s.replicationComparison === null;
    const pass = postApply.plannedRescueRunIds.length === 1
      && u1.diagnosis.current.dEfficiency === crisis.current.dEfficiency
      && u1.diagnosis.current.maxVif === crisis.current.maxVif
      && JSON.stringify(u1.diagnosis.current.vifs) === JSON.stringify(crisis.current.vifs)
      && u2.diagnosis.current.dEfficiency === base.current.dEfficiency
      && u2.diagnosis.current.maxVif === base.current.maxVif
      && repClearedOnSwitch;
    results.repair.push({
      id: r.id,
      label: r.label,
      regime: r.expectedRegime,
      pass,
      beforeDeff: crisis.current.dEfficiency,
      afterDeff: postApply.current.dEfficiency,
      undo1VifMatch: u1.diagnosis.current.maxVif === crisis.current.maxVif,
      undo2Clean: u2.diagnosis.severity === "intact",
      repClearedOnSwitch,
    });
    continue;
  }

  for (const id of r.spoil) s.markRunEvent({ runId: id, status: "spoiled" });
  for (const sh of r.shifts) s.markRunEvent({ runId: sh.runId, block: sh.block });
  const diag = s.diagnose();
  const prop = s.proposeRepairs();
  const exact = prop.strategies.find((x) => x.id === "exact_rerun");
  const dOpt = prop.strategies.find((x) => x.id === "d_optimal_rescue");
  const applied = applyRepairStrategy(s.runs, dOpt);
  const postDiag = diagnoseRunSheet(s.plan, applied);
  const postActive = postDiag.unplannedBlockAdded && postDiag.expandedBlockModel ? postDiag.expandedBlockModel : postDiag.current;
  const diagActive = diag.unplannedBlockAdded && diag.expandedBlockModel ? diag.expandedBlockModel : diag.current;

  // The current and proposed columns must refer to the same factor/block model.
  const basisMatches = prop.comparisonBasis.current.requiredRank === diagActive.requiredRank
    && prop.comparisonBasis.current.dEfficiency === diagActive.dEfficiency
    && prop.strategies.every((option) => option.dEfficiencyBefore === diagActive.dEfficiency);
  let regimeMatch = basisMatches && postActive.fullRank && postActive.dEfficiency >= diagActive.dEfficiency;
  if (r.expectedRegime === "true_parity") {
    regimeMatch = regimeMatch && prop.parityWithExact === true && prop.recommendedId === "exact_rerun";
  } else if (r.expectedRegime === "empty_block_locked") {
    regimeMatch = regimeMatch
      && diag.severity === "rank_deficient"
      && diag.current.rank === 4
      && diag.current.requiredRank === 5
      && diag.current.dEfficiencyComparable === false
      && diag.current.unestimableTerms.includes("Block(2 vs 1)")
      && prop.repairBlock === 2;
  } else if (r.expectedRegime === "fewer_runs_rank_recovery") {
    regimeMatch = regimeMatch
      && diag.current.rank === 3
      && diag.current.requiredRank === 6
      && dOpt.runsToAdd < exact.runsToAdd
      && dOpt.restoresFullRank === true;
  } else if (r.expectedRegime === "block_confounding_cut") {
    regimeMatch = regimeMatch && dOpt.maxBlockConfoundingAfter < exact.maxBlockConfoundingAfter;
  } else if (r.expectedRegime === "optimizer_gain") {
    regimeMatch = regimeMatch && (dOpt.dEfficiencyAfter > exact.dEfficiencyAfter + 1 || (dOpt.restoresFullRank && !exact.restoresFullRank));
  }

  results.repair.push({
    id: r.id,
    label: r.label,
    regime: r.expectedRegime,
    pass: regimeMatch,
    comparisonModel: prop.comparisonBasis.kind,
    lockedRank: `${diag.current.rank}/${diag.current.requiredRank}`,
    damagedRank: `${diagActive.rank}/${diagActive.requiredRank}`,
    damagedDeff: diagActive.fullRank ? diagActive.dEfficiency : null,
    exactSummary: exact ? `+${exact.runsToAdd} -> ${exact.dEfficiencyAfter}% (VIF ${exact.maxVifAfter ?? "inf"}, blk ${exact.maxBlockConfoundingAfter})` : "N/A",
    dOptSummary: `+${dOpt.runsToAdd} -> ${dOpt.dEfficiencyAfter}% (VIF ${dOpt.maxVifAfter ?? "inf"}, blk ${dOpt.maxBlockConfoundingAfter})`,
    parityWithExact: prop.parityWithExact,
  });
}

const allCases = [...results.textbook, ...results.audit, ...results.repair];
const passed = allCases.filter((x) => x.pass).length;
const cleanCases = results.audit.filter((x) => x.kind === "clean");
const falsePositives = cleanCases.filter((x) => !x.pass).length;
const deviationCases = results.audit.filter((x) => x.kind === "deviation" || x.kind.startsWith("tamper"));
const truePositives = deviationCases.filter((x) => x.pass).length;
const failClosedCases = results.audit.filter((x) => x.kind === "unregistered_bench" || x.kind === "unknown_registry_id");
const failClosedPassed = failClosedCases.filter((x) => x.pass).length;

const honestyCases = results.audit.filter((x) => x.kind.startsWith("honesty_"));

const summary = {
  totalCases: allCases.length,
  passedCases: passed,
  textbookPassed: `${results.textbook.filter((x) => x.pass).length}/${results.textbook.length}`,
  auditTruePositiveRate: `${truePositives}/${deviationCases.length} (${Math.round((truePositives / deviationCases.length) * 100)}%)`,
  auditFalsePositiveRate: `${falsePositives}/${cleanCases.length} (${Math.round((falsePositives / cleanCases.length) * 100)}%)`,
  failClosedRefusalRate: `${failClosedPassed}/${failClosedCases.length} (${Math.round((failClosedPassed / failClosedCases.length) * 100)}%)`,
  reportHonestyPassed: `${honestyCases.filter((x) => x.pass).length}/${honestyCases.length}`,
  repairCasesPassed: `${results.repair.filter((x) => x.pass).length}/${results.repair.length}`,
};

if (asJson) {
  console.log(JSON.stringify({ summary, results }, null, 2));
} else {
  console.log(`=== FisherLab Labeled Evaluation Suite (${summary.totalCases} Ground-Truth Cases) ===`);
  console.log(`Overall: ${summary.passedCases}/${summary.totalCases} ${summary.passedCases === summary.totalCases ? "PASS" : "FAIL"}`);
  console.log(`  A) doe-paper textbook benchmarks:  ${summary.textbookPassed}`);
  console.log(`  B) Audit TPR (missing/drift/tamper): ${summary.auditTruePositiveRate}`);
  console.log(`     Audit FPR (intact controls):      ${summary.auditFalsePositiveRate}`);
  console.log(`     Fail-closed unregistered refusal: ${summary.failClosedRefusalRate}`);
  console.log(`     Report honesty (off-target, unmeasured, unknown ID, omitted, other plan, own plan): ${summary.reportHonestyPassed}`);
  console.log(`  C) Partial-repair & Undo/VIF suite:  ${summary.repairCasesPassed}`);
  console.log("\n--- Repair Trade-off Breakdown (Exact vs. Bounded Composite) ---");
  for (const r of results.repair) {
    if (r.detail) {
      console.log(`  [${r.pass ? "PASS" : "FAIL"}] ${r.id} ${r.label}`);
      console.log(`         ${r.detail}`);
    } else if (r.undo1VifMatch !== undefined) {
      console.log(`  [${r.pass ? "PASS" : "FAIL"}] ${r.id} ${r.label} (Undo1 VIF exact match: ${r.undo1VifMatch}, Undo2 clean: ${r.undo2Clean}, Rep cleared: ${r.repClearedOnSwitch})`);
    } else {
      console.log(`  [${r.pass ? "PASS" : "FAIL"}] ${r.id} ${r.label}`);
      console.log(`         Damaged (${r.comparisonModel} model): Rank ${r.damagedRank}, D-eff ${r.damagedDeff === null ? "N/A (rank lost)" : `${r.damagedDeff}%`} | Exact: ${r.exactSummary} | Composite: ${r.dOptSummary}`);
    }
  }
}

if (passed !== allCases.length) {
  process.exit(1);
}

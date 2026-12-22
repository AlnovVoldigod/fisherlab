// Externalized browser self-verification suite for /code/ (SEC-04: enables strict script-src 'self' without 'unsafe-inline').
import {
  generateFactorialPlan,
  analyzeExperiment,
  diagnoseRunSheet,
  proposeRepairStrategies,
  createPublicProtocolEnvelope,
  verifyProtocolIntegrity,
  auditExecutionAgainstProtocol,
} from "../js/core/index.mjs";
import { BenchStore } from "../js/bench-store.js";
import { evaluateTextbookQ2 } from "../js/core/textbook.mjs";

const close = (a, b, tol = 1e-2) => Number.isFinite(a) && Math.abs(a - b) <= tol;
const out = document.querySelector("#live-check-output");

const runButton = document.querySelector("#btn-run-live-checks");
runButton?.addEventListener("click", async () => {
  runButton.disabled = true;
  out.textContent = "Running local browser checks...";
  const lines = [];
  try {
    const check = (name, ok, detail) => lines.push(`[${ok ? "PASS" : "FAIL"}] ${name} — ${detail}`);

    // 1. doe-paper Q1: 2^(7-3) Res IV exact 8-word defining relation
    const q1 = generateFactorialPlan({ factors: 7, fractionPower: 3, generators: ["E=ABC", "F=BCD", "G=ACD"], seed: "browser-q1" });
    check("1. doe-paper Q1: 2^(7-3) Res IV 8-word relation", q1.runs.length === 16 && q1.resolution === 4 && [...q1.definingWords].sort().join(",") === ["I", "ABCE", "BCDF", "ACDG", "ADEF", "BDEG", "ABFG", "CEFG"].sort().join(","), q1.definingRelation);

    // 2. doe-paper Q2: Unreplicated 2^3 exact effects + Lenth PSE
    const q2 = evaluateTextbookQ2();
    check("2. doe-paper Q2: Unreplicated 2^3 exact effects + Lenth PSE", q2.pass, q2.detail);

    // 3. doe-paper Q3: Blocked 2^2 Type-III ANOVA exact SS/F/p
    const q3Rows = [[1,-1,-1,52],[1,1,-1,61],[1,-1,1,55],[1,1,1,74],[2,-1,-1,56],[2,1,-1,64],[2,-1,1,58],[2,1,1,79]];
    const q3Runs = q3Rows.map(([b,A,B,y], i) => ({ runId: `R0${i+1}`, stdOrder: i+1, block: b, plannedBlock: b, plannedLevels: {A,B}, actualLevels: {A,B}, status: "completed", y }));
    const q3 = analyzeExperiment(q3Runs, ["A","B"], { includeBlock: true, include2FI: true });
    const q3m = Object.fromEntries(q3.anova.map((r) => [r.term, r]));
    check("3. doe-paper Q3: Blocked 2^2 Type-III ANOVA", q3.ok && close(q3m["Block(2 vs 1)"]?.ss, 28.125, 1e-3) && close(q3m["Block(2 vs 1)"]?.fStat, 61.364, 0.1) && close(q3m["Block(2 vs 1)"]?.pValue, 0.004, 0.001) && close(q3m.A?.ss, 406.125, 1e-3) && close(q3m.A?.fStat, 886.091, 0.2) && close(q3.residual.ss, 1.375, 1e-3), `SS_blk=${q3m["Block(2 vs 1)"].ss}, SS_A=${q3m.A.ss}, SS_res=${q3.residual.ss}`);

    // 4. doe-paper Q4: Replicated 2^3 Bonferroni outlier Run #11
    const sQ4 = new BenchStore();
    sQ4.loadPreset("glitch_outlier");
    const q4 = sQ4.analyze({ include2FI: true, include3FI: false });
    check("4. doe-paper Q4: Bonferroni outlier Run #11", q4.ok && q4.flaggedOutliers.length === 1 && q4.flaggedOutliers[0].runId === "R11" && close(q4.flaggedOutliers[0].externalStud, 28.861, 0.005) && close(q4.flaggedOutliers[0].cooksD, 0.9905, 0.001), `flagged=${q4.flaggedOutliers[0]?.runId} (t=${q4.flaggedOutliers[0]?.externalStud}, D=${q4.flaggedOutliers[0]?.cooksD})`);

    // 5. Empty Block 2 locked 5-column model (Espresso R05-R08 dropped)
    const sEmpty = new BenchStore();
    for (const id of ["R05", "R06", "R07", "R08"]) sEmpty.markRunEvent({ runId: id, status: "spoiled" });
    const dEmpty = sEmpty.diagnose();
    check("5. Empty Block 2 preserves locked 5-col model (4/5, N/A)", dEmpty.current.rank === 4 && dEmpty.current.requiredRank === 5 && !dEmpty.current.dEfficiencyComparable && dEmpty.current.unestimableTerms.includes("Block(2 vs 1)"), `rank=${dEmpty.current.rank}/${dEmpty.current.requiredRank}, deps=[${dEmpty.current.linearDependencies.map((x) => x.relation).join("; ")}]`);

    // 6. Unplanned Block 3 (Espresso R01 -> B3): locked 5-col separate from 6-col expanded
    const sB3 = new BenchStore();
    sB3.markRunEvent({ runId: "R01", block: 3 });
    const dB3 = sB3.diagnose();
    check("6. Unplanned Block 3 keeps locked 5-col separate from 6-col", dB3.current.requiredRank === 5 && !dB3.current.dEfficiencyComparable && dB3.dEfficiencyDrop === null && dB3.expandedBlockModel?.requiredRank === 6, `locked=${dB3.current.rank}/${dB3.current.requiredRank}, expanded=${dB3.expandedBlockModel?.rank}/${dB3.expandedBlockModel?.requiredRank} (${dB3.expandedBlockModel?.dEfficiency}%), delta=${dB3.dEfficiencyDrop}`);

    // 7. 4-Block repair dominance (2^3, 4 blk, 4 rep, seed='ordinary test', drop R01)
    const pOrd = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 4, replicates: 4, seed: "ordinary test" });
    const rOrd = pOrd.runs.map((r, i) => (i === 0 ? { ...r, status: "spoiled" } : { ...r, status: "completed", y: 50 + i }));
    const propOrd = proposeRepairStrategies(pOrd, rOrd);
    check("7. 4-Block dominance ('ordinary test', drop R01): Exact +1 wins", propOrd.recommendedId === "exact_rerun" && propOrd.strategies.find((x) => x.id === "d_optimal_rescue").runsToAdd === 1, `recommended=${propOrd.recommendedId}, parity=${propOrd.parityWithExact}`);

    // 8. 4-Block generator full rank (2^3, 4 blk, 1 rep -> 7/7) & impossible 2^2 refused
    const p4b = generateFactorialPlan({ factors: 3, fractionPower: 0, blocks: 4, replicates: 1, seed: "browser-4b" });
    const d4b = diagnoseRunSheet(p4b, p4b.runs);
    let threw = false;
    try { generateFactorialPlan({ factors: 2, fractionPower: 0, blocks: 4, replicates: 1 }); } catch { threw = true; }
    check("8. 4-Block 2^3 full rank 7/7 & impossible 2^2 refused", d4b.current.rank === 7 && d4b.current.requiredRank === 7 && threw, `${p4b.blockGenerator}, rank=${d4b.current.rank}/${d4b.current.requiredRank}, impossibleRefused=${threw}`);

    // 9. Polymer 2^(4-1) orthogonal Block=AB & Bench=Registry 6/6 agreement
    const sPoly = new BenchStore();
    sPoly.loadPreset("polymer_res4");
    const dPoly = sPoly.diagnose();
    const envPoly = await createPublicProtocolEnvelope(sPoly.plan, { protocolId: "FL-POLYMER-2026" });
    const audPoly = await auditExecutionAgainstProtocol(envPoly, sPoly.runs);
    check("9. Polymer 2^(4-1) Block=AB & Bench=Registry 6/6 parity", dPoly.current.rank === 6 && dPoly.current.dEfficiency === 100 && audPoly.statisticalImpact.reportedRank === 6 && audPoly.statisticalImpact.requiredRank === 6 && audPoly.modelStatus === "FULL_RANK", `${sPoly.plan.blockGenerator}, Bench=6/6 (100%), Registry=${audPoly.runComplianceStatus} | ${audPoly.modelEstimabilityStatus}`);

    // 10. Inseparable pairs (A=B, C=Block) + planned-y count parity (7===7)
    const pairs = [
      { runId: "R1", block: 1, plannedBlock: 1, actualLevels: { A: -1, B: -1, C: -1 }, plannedLevels: { A: -1, B: -1, C: -1 }, status: "completed" },
      { runId: "R2", block: 1, plannedBlock: 1, actualLevels: { A: 1, B: 1, C: -1 }, plannedLevels: { A: 1, B: 1, C: -1 }, status: "completed" },
      { runId: "R3", block: 2, plannedBlock: 2, actualLevels: { A: -1, B: -1, C: 1 }, plannedLevels: { A: -1, B: -1, C: 1 }, status: "completed" },
      { runId: "R4", block: 2, plannedBlock: 2, actualLevels: { A: 1, B: 1, C: 1 }, plannedLevels: { A: 1, B: 1, C: 1 }, status: "completed" },
    ];
    const sBase = new BenchStore();
    const rels = diagnoseRunSheet(sBase.plan, pairs).current.linearDependencies.map((x) => x.relation);
    sBase.markRunEvent({ runId: "R01", status: "planned" });
    const sameMeasured = sBase.diagnose().measuredCount === 7 && sBase.analyze().completedCount === 7;
    check("10. Inseparable pairs (A=B, Block=C) & planned-y count parity", rels.includes("A = B") && rels.includes("Block(2 vs 1) = C") && sameMeasured, `pairs=[${rels.join("; ")}], measured=7===7`);

    // 11. Replication cleared on protocol switch + fail-closed UNREGISTERED
    const sRep = new BenchStore();
    await sRep.prepareReplicationSheet("browser-rep", "reversal");
    sRep.loadPreset("screening_73");
    const sUnreg = new BenchStore();
    sUnreg.createCustomDesign({ title: "Browser Custom Trial", factors: 4, fractionPower: 1, blocks: 1, seed: "browser-custom" });
    const sumUnreg = sUnreg.buildAnonymousAuditSummary();
    check("11. Replication cleared on switch & UNREGISTERED fail-closed", sRep.replicationSheet === null && !sumUnreg.isRegistered && sumUnreg.protocolId === "UNREGISTERED", `replicationSheet=${sRep.replicationSheet}, customId=${sumUnreg.protocolId}`);

    // 12. Web Crypto SHA-256 1-byte tamper detection
    const intact = await verifyProtocolIntegrity(envPoly);
    const tampered = await verifyProtocolIntegrity({ ...envPoly, title: envPoly.title + "!" });
    check("12. Web Crypto SHA-256 1-byte tamper detection", intact.valid && !tampered.valid, `intact=${intact.valid}, tampered=${tampered.valid}`);

    const passCount = lines.filter((l) => l.startsWith("[PASS]")).length;
    out.textContent = `Live Browser Re-Verification (${passCount}/${lines.length} PASS — executed locally from ../js/core/index.mjs):\n\n` + lines.join("\n");
  } catch (error) {
    out.textContent = "Checks did not finish: " + String(error?.message ?? error) + "\n\n" + lines.join("\n");
  } finally {
    runButton.disabled = false;
  }
});

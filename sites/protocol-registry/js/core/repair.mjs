// Mid-experiment failure diagnosis & minimum partial run repair optimizer.
// Answers: "Run #7 spoiled and Runs 5-8 shifted to Day 2 — which effects just became
// confounded, and what are the minimum 1-2 rescue runs without redoing the whole design?"

import { computeDesignQuality, roundNum } from "./linalg.mjs";
import { buildModelMatrix, treatmentKey } from "./design.mjs";
import { computeAliasMatrix } from "./analysis.mjs";

function isActiveRun(run) {
  return run.status !== "spoiled" && run.status !== "dropped";
}

function isOffTarget(run, factorCodes) {
  if (!run.actualLevels || !run.plannedLevels) return false;
  return factorCodes.some((c) => Math.abs(Number(run.actualLevels[c]) - Number(run.plannedLevels[c])) > 1e-6);
}

/**
 * Compares the current live run-sheet against the clean baseline plan to diagnose
 * rank loss, D-efficiency drop, VIF inflation, unplanned block confounding, and 2FI aliasing.
 */
export function diagnoseRunSheet(plan, currentRuns, options = {}) {
  const factorCodes = plan.factorCodes;
  const baselineRuns = plan.runs.map((r) => ({ ...r, status: "planned", block: r.plannedBlock, actualLevels: r.plannedLevels }));
  const activeRuns = currentRuns.filter(isActiveRun);

  const spoiledRuns = currentRuns.filter((r) => r.status === "spoiled" || r.status === "dropped");
  const shiftedBlockRuns = activeRuns.filter((r) => Number(r.block) !== Number(r.plannedBlock));
  const offTargetRuns = activeRuns.filter((r) => isOffTarget(r, factorCodes));

  const plannedBlocks = new Set(plan.runs.map((r) => Number(r.plannedBlock ?? 1)));
  const currentBlocks = new Set(activeRuns.map((r) => Number(r.block ?? r.plannedBlock ?? 1)));
  const unplannedBlockAdded = Array.from(currentBlocks).some((b) => !plannedBlocks.has(b));

  const baselineAlias = computeAliasMatrix(baselineRuns, factorCodes, {
    includeBlock: options.includeBlock ?? "auto",
    usePlannedLevels: true,
  });
  const currentAlias = computeAliasMatrix(activeRuns, factorCodes, {
    includeBlock: options.includeBlock ?? "auto",
    usePlannedLevels: false,
  });

  const dEffDrop = roundNum((baselineAlias.dEfficiency ?? 0) - (currentAlias.dEfficiency ?? 0), 2);
  const aliasIncrease = roundNum(
    (currentAlias.maxMainAlias ?? 1) - (baselineAlias.maxMainAlias ?? 0),
    4,
  );

  let severity = "intact";
  if (!currentAlias.fullRank) {
    severity = "rank_deficient";
  } else if (
    currentAlias.maxBlockConfounding > 0.25
    || currentAlias.maxPrimaryCorr > 0.25
    || (currentAlias.maxVif !== null && currentAlias.maxVif > 1.8)
    || (currentAlias.maxMainAlias !== null && baselineAlias.maxMainAlias !== null && currentAlias.maxMainAlias - baselineAlias.maxMainAlias > 0.15)
  ) {
    severity = "confounded";
  } else if (spoiledRuns.length > 0 || shiftedBlockRuns.length > 0 || offTargetRuns.length > 0 || dEffDrop > 0.5) {
    severity = "degraded";
  }

  // Identify specific damaged terms for visual heatmap highlighting
  const affectedTerms = [];
  for (const name of currentAlias.primaryTerms) {
    if (name === "Intercept") continue;
    const isUnestimable = currentAlias.unestimableTerms.includes(name);
    const curVif = currentAlias.vifs[name];
    const baseVif = baselineAlias.vifs[name] ?? 1;
    const corrHit = currentAlias.primaryCorrelations.find((c) => c.termA === name || c.termB === name);
    const aliasHit = currentAlias.nonZeroAliases.find((a) => a.primaryTerm === name);
    if (isUnestimable || (curVif && curVif > baseVif + 0.05) || (corrHit && corrHit.absCorrelation > 0.05)) {
      affectedTerms.push({
        term: name,
        unestimable: isUnestimable,
        vif: curVif,
        baselineVif: baseVif,
        maxPrimaryCorr: corrHit ? corrHit.absCorrelation : 0,
        confoundedWith: corrHit ? (corrHit.termA === name ? corrHit.termB : corrHit.termA) : null,
        max2FiAlias: aliasHit ? aliasHit.absCoefficient : 0,
        top2FiTerm: aliasHit ? aliasHit.secondaryTerm : null,
      });
    }
  }

  return {
    severity,
    plannedCount: plan.runs.length,
    usableCount: activeRuns.length,
    spoiledRunIds: spoiledRuns.map((r) => r.runId),
    shiftedBlockRunIds: shiftedBlockRuns.map((r) => r.runId),
    offTargetRunIds: offTargetRuns.map((r) => r.runId),
    unplannedBlockAdded,
    baseline: baselineAlias,
    current: currentAlias,
    dEfficiencyDrop: dEffDrop,
    aliasIncrease,
    affectedTerms,
    needsRepair: severity !== "intact",
  };
}

/**
 * Generates candidate coded treatments in {-1, +1}^k for D-optimal search.
 * Exhaustive for k <= 5 (up to 32 vertices); for k = 6..7 includes spoiled treatments,
 * full foldover complements of existing runs, and deterministic orthogonal probes.
 */
function buildCandidateVertices(plan, currentRuns) {
  const factorCodes = plan.factorCodes;
  const k = factorCodes.length;
  const seen = new Set();
  const candidates = [];

  const add = (levels, source) => {
    const key = treatmentKey(levels, factorCodes);
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push({ levels, key, source });
    }
  };

  if (k <= 5) {
    const total = 1 << k;
    for (let m = 0; m < total; m += 1) {
      const levels = {};
      for (let i = 0; i < k; i += 1) {
        levels[factorCodes[i]] = (m >> i) & 1 ? 1 : -1;
      }
      add(levels, "full_vertex");
    }
    return candidates;
  }

  // k = 6 or 7: start with spoiled/dropped runs, foldover complements, and single-factor flips
  for (const r of currentRuns) {
    if (!isActiveRun(r)) add({ ...r.plannedLevels }, "spoiled_exact");
  }
  for (const r of plan.runs) {
    add({ ...r.plannedLevels }, "planned");
    const flippedAll = {};
    for (const c of factorCodes) flippedAll[c] = -Number(r.plannedLevels[c]);
    add(flippedAll, "foldover_full");
  }
  // Single-factor flips of spoiled runs (high D-optimality leverage)
  for (const r of currentRuns.filter((x) => !isActiveRun(x))) {
    for (const c of factorCodes) {
      add({ ...r.plannedLevels, [c]: -Number(r.plannedLevels[c]) }, `flip_${c}`);
    }
  }
  return candidates;
}

function makeRepairRun(levels, block, idx, strategyId) {
  const pad = String(idx).padStart(2, "0");
  return {
    runId: `REP-${pad}`,
    blindCode: `RESCUE-${pad}`,
    runOrder: 900 + idx,
    stdOrder: null,
    replicate: 1,
    plannedBlock: block,
    block,
    plannedLevels: { ...levels },
    actualLevels: { ...levels },
    status: "planned",
    y: null,
    origin: "repair",
    strategyId,
    note: `Rescue run (${strategyId})`,
  };
}

function scoreAugmented(activeRuns, repairRuns, factorCodes, includeBlock) {
  const combined = [...activeRuns, ...repairRuns];
  const alias = computeAliasMatrix(combined, factorCodes, {
    includeBlock,
    usePlannedLevels: false,
  });
  const mat = buildModelMatrix(combined, factorCodes, {
    includeBlock,
    include2FI: false,
    usePlannedLevels: false,
  });
  const q = computeDesignQuality(mat.X);
  // Composite objective: full rank first, then D-efficiency, then low primary corr & low 2FI alias
  const score = (q.fullRank ? 10000 : q.rank * 500)
    + (q.dEfficiency * 10)
    - ((alias.maxPrimaryCorr ?? 1) * 400)
    - ((alias.maxMainAlias ?? 1) * 150)
    - ((alias.maxBlockConfounding ?? 0) * 300);

  return { alias, quality: q, score };
}

/**
 * Computes side-by-side repair strategies for a damaged or confounded run-sheet.
 */
export function proposeRepairStrategies(plan, currentRuns, options = {}) {
  const factorCodes = plan.factorCodes;
  const includeBlock = options.includeBlock ?? "auto";
  const diagnosis = diagnoseRunSheet(plan, currentRuns, { includeBlock });
  const activeRuns = currentRuns.filter(isActiveRun);
  const spoiledRuns = currentRuns.filter((r) => !isActiveRun(r));

  // New rescue runs execute in the latest active block (or a fresh repair block if requested)
  const existingBlocks = currentRuns.map((r) => Number(r.block ?? r.plannedBlock ?? 1));
  const repairBlock = options.repairBlock ?? Math.max(1, ...existingBlocks);

  const strategies = [];

  // Strategy 1: Exact Re-run of spoiled/dropped runs (if any spoiled)
  if (spoiledRuns.length > 0) {
    const exactRuns = spoiledRuns.map((r, idx) =>
      makeRepairRun(r.plannedLevels, repairBlock, idx + 1, "exact_rerun"),
    );
    const evalExact = scoreAugmented(activeRuns, exactRuns, factorCodes, includeBlock);
    strategies.push({
      id: "exact_rerun",
      name: "Exact Re-run of Spoiled Treatments",
      summary: `Repeat the exact ${spoiledRuns.length} spoiled/dropped combination(s) in Block ${repairBlock}.`,
      runsToAdd: exactRuns.length,
      totalRunsAfter: activeRuns.length + exactRuns.length,
      restoresFullRank: evalExact.alias.fullRank,
      dEfficiencyBefore: diagnosis.current.dEfficiency,
      dEfficiencyAfter: evalExact.alias.dEfficiency,
      maxVifBefore: diagnosis.current.maxVif,
      maxVifAfter: evalExact.alias.maxVif,
      maxPrimaryCorrBefore: diagnosis.current.maxPrimaryCorr,
      maxPrimaryCorrAfter: evalExact.alias.maxPrimaryCorr,
      maxMainAliasBefore: diagnosis.current.maxMainAlias,
      maxMainAliasAfter: evalExact.alias.maxMainAlias,
      maxBlockConfoundingAfter: evalExact.alias.maxBlockConfounding,
      addedRuns: exactRuns,
      _score: evalExact.score,
    });
  }

  // Strategy 2: Minimum D-Optimal Rescue (sequential greedy / exact pair search up to maxBudget)
  const maxBudget = Math.min(4, Math.max(2, spoiledRuns.length + (diagnosis.unplannedBlockAdded ? 1 : 0)));
  const candidates = buildCandidateVertices(plan, currentRuns);

  // Search 1-run, then 2-run (and up to maxBudget) to find the MINIMUM run count that restores rank & high efficiency
  let bestDOpt = null;
  const chosenGreedy = [];
  for (let step = 1; step <= maxBudget; step += 1) {
    let bestCand = null;
    let bestEval = null;
    for (const cand of candidates) {
      const trialRuns = [
        ...chosenGreedy,
        makeRepairRun(cand.levels, repairBlock, step, "d_optimal_rescue"),
      ];
      const ev = scoreAugmented(activeRuns, trialRuns, factorCodes, includeBlock);
      if (!bestEval || ev.score > bestEval.score) {
        bestEval = ev;
        bestCand = cand;
      }
    }
    if (bestCand) {
      chosenGreedy.push(makeRepairRun(bestCand.levels, repairBlock, step, "d_optimal_rescue"));
      // Stop early once we restore full rank with >= 88% D-efficiency & low confounding
      bestDOpt = { runs: chosenGreedy.slice(), eval: bestEval };
      if (
        bestEval.alias.fullRank
        && bestEval.alias.dEfficiency >= 88
        && bestEval.alias.maxPrimaryCorr <= 0.25
        && bestEval.alias.maxBlockConfounding <= 0.25
      ) {
        break;
      }
    }
  }

  // For 2-run budget on k <= 4, also check exact best pair (avoids greedy local optima!)
  if (factorCodes.length <= 4 && (!bestDOpt || bestDOpt.runs.length >= 2) && candidates.length <= 16) {
    let bestPairEval = null;
    let bestPairRuns = null;
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i; j < candidates.length; j += 1) {
        const pairRuns = [
          makeRepairRun(candidates[i].levels, repairBlock, 1, "d_optimal_rescue"),
          makeRepairRun(candidates[j].levels, repairBlock, 2, "d_optimal_rescue"),
        ];
        const ev = scoreAugmented(activeRuns, pairRuns, factorCodes, includeBlock);
        if (!bestPairEval || ev.score > bestPairEval.score) {
          bestPairEval = ev;
          bestPairRuns = pairRuns;
        }
      }
    }
    if (bestPairEval && (!bestDOpt || bestPairEval.score > bestDOpt.eval.score + 0.5)) {
      bestDOpt = { runs: bestPairRuns, eval: bestPairEval };
    }
  }

  if (bestDOpt) {
    strategies.push({
      id: "d_optimal_rescue",
      name: "Minimum D-Optimal Rescue",
      summary: `Add ${bestDOpt.runs.length} D-optimal combination(s) in Block ${repairBlock} maximizing det(X^T X) and breaking confounding.`,
      runsToAdd: bestDOpt.runs.length,
      totalRunsAfter: activeRuns.length + bestDOpt.runs.length,
      restoresFullRank: bestDOpt.eval.alias.fullRank,
      dEfficiencyBefore: diagnosis.current.dEfficiency,
      dEfficiencyAfter: bestDOpt.eval.alias.dEfficiency,
      maxVifBefore: diagnosis.current.maxVif,
      maxVifAfter: bestDOpt.eval.alias.maxVif,
      maxPrimaryCorrBefore: diagnosis.current.maxPrimaryCorr,
      maxPrimaryCorrAfter: bestDOpt.eval.alias.maxPrimaryCorr,
      maxMainAliasBefore: diagnosis.current.maxMainAlias,
      maxMainAliasAfter: bestDOpt.eval.alias.maxMainAlias,
      maxBlockConfoundingAfter: bestDOpt.eval.alias.maxBlockConfounding,
      addedRuns: bestDOpt.runs,
      _score: bestDOpt.eval.score,
    });
  }

  // Strategy 3: Targeted Foldover Augmentation (4-run mini-foldover on worst confounded factor)
  const targetFactor = diagnosis.affectedTerms.find((t) => factorCodes.includes(t.term))?.term ?? factorCodes[0];
  const foldCount = Math.min(4, Math.max(2, Math.floor(plan.runs.length / 2)));
  const foldPool = spoiledRuns.length > 0 ? [...spoiledRuns, ...activeRuns] : activeRuns;
  const seenFold = new Set();
  const foldRuns = [];
  for (const r of foldPool) {
    if (foldRuns.length >= foldCount) break;
    const flipped = { ...r.plannedLevels, [targetFactor]: -Number(r.plannedLevels[targetFactor]) };
    const key = treatmentKey(flipped, factorCodes);
    if (seenFold.has(key)) continue;
    seenFold.add(key);
    foldRuns.push(makeRepairRun(flipped, repairBlock, foldRuns.length + 1, "targeted_foldover"));
  }
  if (foldRuns.length > 0) {
    const evalFold = scoreAugmented(activeRuns, foldRuns, factorCodes, includeBlock);
    strategies.push({
      id: "targeted_foldover",
      name: `Targeted Foldover (De-alias ${targetFactor})`,
      summary: `Add ${foldRuns.length} sign-flipped run(s) on factor ${targetFactor} in Block ${repairBlock} to break 2FI aliasing.`,
      runsToAdd: foldRuns.length,
      totalRunsAfter: activeRuns.length + foldRuns.length,
      restoresFullRank: evalFold.alias.fullRank,
      dEfficiencyBefore: diagnosis.current.dEfficiency,
      dEfficiencyAfter: evalFold.alias.dEfficiency,
      maxVifBefore: diagnosis.current.maxVif,
      maxVifAfter: evalFold.alias.maxVif,
      maxPrimaryCorrBefore: diagnosis.current.maxPrimaryCorr,
      maxPrimaryCorrAfter: evalFold.alias.maxPrimaryCorr,
      maxMainAliasBefore: diagnosis.current.maxMainAlias,
      maxMainAliasAfter: evalFold.alias.maxMainAlias,
      maxBlockConfoundingAfter: evalFold.alias.maxBlockConfounding,
      addedRuns: foldRuns,
      _score: evalFold.score - foldRuns.length * 25,
    });
  }

  // Pick deterministic recommendation (prefer minimum runs among full-rank high-efficiency strategies)
  strategies.sort((a, b) => b._score - a._score);
  const recommendedId = strategies.length ? strategies[0].id : null;
  const cleanStrategies = strategies.map(({ _score, ...rest }) => ({
    ...rest,
    recommended: rest.id === recommendedId,
  }));

  return {
    diagnosis,
    repairBlock,
    recommendedId,
    strategies: cleanStrategies,
  };
}

/**
 * Pure helper that appends a chosen repair strategy's runs to the current run-sheet.
 */
export function applyRepairStrategy(currentRuns, strategy) {
  if (!strategy || !Array.isArray(strategy.addedRuns)) {
    throw new Error("Invalid repair strategy.");
  }
  const existingIds = new Set(currentRuns.map((r) => r.runId));
  let seq = currentRuns.length + 1;
  const appended = strategy.addedRuns.map((r, idx) => {
    let id = `R${String(seq).padStart(2, "0")}-FIX`;
    while (existingIds.has(id)) {
      seq += 1;
      id = `R${String(seq).padStart(2, "0")}-FIX`;
    }
    existingIds.add(id);
    seq += 1;
    return {
      ...r,
      runId: id,
      blindCode: `RESCUE-${String(idx + 1).padStart(2, "0")}`,
      runOrder: currentRuns.length + idx + 1,
      plannedLevels: { ...r.plannedLevels },
      actualLevels: { ...r.actualLevels },
    };
  });
  return [...currentRuns.map((r) => ({ ...r })), ...appended];
}

// Mid-experiment failure diagnosis and bounded partial run repair.
// Compare what remains estimable and which tested treatments and blocks can restore rank.

import { computeDesignQuality, gramMatrix, invertMatrix, roundNum, tCriticalTwoSided, toNumber } from "./linalg.mjs";
import { buildModelMatrix, treatmentKey } from "./design.mjs";
import { computeAliasMatrix } from "./analysis.mjs";

function isActiveRun(run) {
  return run.status !== "spoiled" && run.status !== "dropped";
}

function isCompletedMeasuredRun(run) {
  return run.status === "completed" && Number.isFinite(toNumber(run.y));
}

function isOffTarget(run, factorCodes) {
  if (!run.actualLevels || !run.plannedLevels) return false;
  // Negated so a missing or non-numeric level (NaN) counts as off-target.
  return factorCodes.some((c) => !(Math.abs(toNumber(run.actualLevels[c]) - Number(run.plannedLevels[c])) <= 1e-6));
}

/**
 * Precision of a run set relative to the intact plan, under the same locked main-effects model.
 * D-efficiency is normalized per run, so it hides information lost by having fewer runs. This does not:
 *   informationKept = 100 * (|X'X| / |X0'X0|)^(1/p)
 *   ciWidthVsPlan   = widest main-effect 95% interval relative to the same term in the intact plan,
 *                     assuming the same noise (standard error ratio times t-critical ratio).
 * Returns null fields where a quantity is undefined (rank lost, or no residual degrees of freedom).
 */
export function comparePrecision(plan, runs) {
  const lockedBlocks = Array.from(new Set(plan.runs.map((r) => Number(r.plannedBlock ?? 1))));
  const options = { includeBlock: "auto", lockedBlocks, strictLockedBlocks: true };
  const planned = buildModelMatrix(
    plan.runs.map((r) => ({ ...r, block: r.plannedBlock })), plan.factorCodes, { ...options, usePlannedLevels: true },
  );
  const current = buildModelMatrix(runs.filter(isActiveRun), plan.factorCodes, options);
  const p = planned.terms.length;
  const base = computeDesignQuality(planned.X);
  const now = computeDesignQuality(current.X);
  const residualDf = now.fullRank ? current.X.length - p : null;
  const plannedResidualDf = planned.X.length - p;
  const empty = { informationKept: null, residualDf, plannedResidualDf, standardErrorVsPlan: null, ciWidthVsPlan: null };
  if (!now.fullRank || !base.fullRank || !(now.detXtX > 0) || !(base.detXtX > 0)) return empty;
  const inv0 = invertMatrix(gramMatrix(planned.X));
  const inv1 = invertMatrix(gramMatrix(current.X));
  if (!inv0 || !inv1) return empty;
  const ratios = planned.terms.flatMap((term, j) => (term.kind === "main" ? [Math.sqrt(inv1[j][j] / inv0[j][j])] : []));
  const standardError = Math.max(...ratios);
  const t0 = tCriticalTwoSided(plannedResidualDf);
  const t1 = tCriticalTwoSided(residualDf);
  return {
    informationKept: roundNum(100 * (now.detXtX / base.detXtX) ** (1 / p), 1),
    residualDf,
    plannedResidualDf,
    standardErrorVsPlan: roundNum(standardError, 2),
    ciWidthVsPlan: t0 && t1 ? roundNum((standardError * t1) / t0, 2) : null,
  };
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
  const plannedRescueRuns = activeRuns.filter(
    (r) => r.origin === "repair" && !isCompletedMeasuredRun(r),
  );
  const measuredRescueRuns = activeRuns.filter(
    (r) => r.origin === "repair" && isCompletedMeasuredRun(r),
  );
  const measuredRuns = activeRuns.filter(isCompletedMeasuredRun);

  const plannedBlocks = Array.from(new Set(plan.runs.map((r) => Number(r.plannedBlock ?? 1)))).sort((a, b) => a - b);
  const plannedBlockSet = new Set(plannedBlocks);
  const currentBlocks = new Set(activeRuns.map((r) => Number(r.block ?? r.plannedBlock ?? 1)));
  const unplannedBlocks = Array.from(currentBlocks).filter((b) => !plannedBlockSet.has(b)).sort((a, b) => a - b);
  const unplannedBlockRuns = activeRuns.filter((r) => !plannedBlockSet.has(Number(r.block ?? r.plannedBlock ?? 1)));
  const emptyPlannedBlocks = plannedBlocks.filter((b) => !currentBlocks.has(b));
  const unplannedBlockAdded = unplannedBlocks.length > 0;
  const expandedBlocks = Array.from(new Set([...plannedBlocks, ...currentBlocks])).sort((a, b) => a - b);

  const baselineAlias = computeAliasMatrix(baselineRuns, factorCodes, {
    includeBlock: options.includeBlock ?? "auto",
    lockedBlocks: plannedBlocks,
    strictLockedBlocks: true,
    usePlannedLevels: true,
  });
  // Locked protocol model: NEVER silently expands to extra columns when a run moves to an unplanned block (e.g., B3)!
  const currentAlias = computeAliasMatrix(activeRuns, factorCodes, {
    includeBlock: options.includeBlock ?? "auto",
    lockedBlocks: plannedBlocks,
    strictLockedBlocks: true,
    usePlannedLevels: false,
  });
  // Separate expanded block analysis ONLY when unplanned blocks exist (explicitly marked as a DIFFERENT model)
  const expandedBlockModel = unplannedBlockAdded
    ? computeAliasMatrix(activeRuns, factorCodes, {
        includeBlock: "auto",
        lockedBlocks: expandedBlocks,
        strictLockedBlocks: false,
        usePlannedLevels: false,
      })
    : null;
  const measuredAlias = measuredRuns.length > 0
    ? computeAliasMatrix(measuredRuns, factorCodes, {
        includeBlock: options.includeBlock ?? "auto",
        lockedBlocks: plannedBlocks,
        strictLockedBlocks: true,
        usePlannedLevels: false,
      })
    : null;

  const dEffDrop = (currentAlias.fullRank && baselineAlias.fullRank && !unplannedBlockAdded)
    ? roundNum((baselineAlias.dEfficiency ?? 0) - (currentAlias.dEfficiency ?? 0), 2)
    : null;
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
  } else if (spoiledRuns.length > 0 || shiftedBlockRuns.length > 0 || offTargetRuns.length > 0 || (dEffDrop !== null && dEffDrop > 0.5)) {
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

  // Plain-language decision summary: what broke, what can still be concluded, and planned vs measured honesty
  const failureBits = [];
  if (spoiledRuns.length > 0) {
    failureBits.push(`${spoiledRuns.length} run(s) spoiled/dropped (${spoiledRuns.map((r) => r.runId).join(", ")})`);
  }
  if (shiftedBlockRuns.length > 0) {
    failureBits.push(
      `${shiftedBlockRuns.length} run(s) shifted block (${shiftedBlockRuns.map((r) => `${r.runId}: B${r.plannedBlock}->B${r.block}`).join(", ")})`,
    );
  }
  if (offTargetRuns.length > 0) {
    failureBits.push(`${offTargetRuns.length} run(s) executed off-target (${offTargetRuns.map((r) => r.runId).join(", ")})`);
  }
  const whatWentWrong = failureBits.length
    ? `${failureBits.join("; ")}.`
    : "No execution deviations detected; all planned runs remain in their scheduled blocks.";

  let whatCanBeConcluded;
  const depStrings = (currentAlias.linearDependencies ?? []).map((d) => d.relation);
  if (!currentAlias.fullRank) {
    const emptyNote = emptyPlannedBlocks.length
      ? ` Block ${emptyPlannedBlocks.join(", ")} has 0 active runs, so its block contrast cannot be separated from the intercept.`
      : "";
    const pairNote = currentAlias.rank === 0
      ? " No term can be estimated."
      : depStrings.length
        ? ` Inseparable linear pairs: [${depStrings.join("; ")}].`
        : ` Cannot estimate [${currentAlias.unestimableTerms.join(", ")}].`;
    const altModelNote = emptyPlannedBlocks.length
      ? ` Dropping the block column to fit a reduced ${currentAlias.requiredRank - emptyPlannedBlocks.length}-term model is a different model, NOT a recovered original experiment.`
      : "";
    whatCanBeConcluded = `Locked ${currentAlias.requiredRank}-term protocol model lost rank (${currentAlias.rank}/${currentAlias.requiredRank}).${pairNote}${emptyNote} D-efficiency is not comparable under the locked model until rescue runs are executed and measured.${altModelNote}`;
  } else if (unplannedBlockAdded) {
    const expRank = expandedBlockModel ? `${expandedBlockModel.rank}/${expandedBlockModel.requiredRank}` : "N/A";
    const expDeff = expandedBlockModel?.fullRank ? `${expandedBlockModel.dEfficiency}%` : "N/A";
    whatCanBeConcluded = `Unplanned block(s) [B${unplannedBlocks.join(", B")}] introduced by [${unplannedBlockRuns.map((r) => r.runId).join(", ")}]. Under the locked ${currentAlias.requiredRank}-term protocol model (blocks [${plannedBlocks.join(", ")}] only, ${currentAlias.inModelRunCount} in-block runs), rank is ${currentAlias.rank}/${currentAlias.requiredRank} (D-eff ${currentAlias.dEfficiency}%). Separate expanded ${expandedBlockModel?.requiredRank}-column model across blocks [${expandedBlocks.join(", ")}] has rank ${expRank} (D-eff ${expDeff}, NOT comparable to the locked ${baselineAlias.requiredRank}-column baseline).`;
  } else if (severity === "confounded") {
    const biasedTerms = affectedTerms.map((t) => t.term).join(", ") || factorCodes.join(", ");
    const hasVifInflation = currentAlias.maxVif !== null && currentAlias.maxVif > 1.01;
    const hasBlockCorr = currentAlias.maxBlockConfounding > 0.05;
    const hasPrimaryCorr = currentAlias.maxPrimaryCorr > 0.05;
    const causes = [];
    if (hasVifInflation) causes.push(`inflated variance (max VIF ${currentAlias.maxVif})`);
    if (hasBlockCorr) causes.push(`block confounding |cos| = ${currentAlias.maxBlockConfounding}`);
    else if (hasPrimaryCorr) causes.push(`primary column cosine |cos| = ${currentAlias.maxPrimaryCorr}`);
    if (currentAlias.maxMainAlias !== null && currentAlias.maxMainAlias > 0.05) {
      causes.push(`2FI alias leakage up to ${currentAlias.maxMainAlias}`);
    }
    const causeText = causes.length ? causes.join(" and ") : "elevated aliasing";
    whatCanBeConcluded = `Main effects (${factorCodes.join(", ")}) remain estimable under the locked ${currentAlias.requiredRank}-term model (full rank ${currentAlias.rank}/${currentAlias.requiredRank}), NOT rank-deficient — but [${biasedTerms}] exhibit ${causeText}. Shift/block drift or active 2FI effects can bias estimates until resolved.`;
  } else if (severity === "degraded") {
    whatCanBeConcluded = `All main effects remain estimable under the locked ${currentAlias.requiredRank}-term model with low collinearity (max |cos| = ${currentAlias.maxPrimaryCorr}, max VIF = ${currentAlias.maxVif ?? "—"}), though design efficiency dropped by ${dEffDrop ?? 0}%.`;
  } else {
    whatCanBeConcluded = `Orthogonal balance is intact under the locked ${currentAlias.requiredRank}-term model (rank ${currentAlias.rank}/${currentAlias.requiredRank}, D-efficiency ${currentAlias.dEfficiency}%, max VIF ${currentAlias.maxVif ?? 1}). Main effects are cleanly estimable without block bias.`;
  }

  const plannedRescueNotice = plannedRescueRuns.length > 0
    ? `${plannedRescueRuns.length} rescue run(s) (${plannedRescueRuns.map((r) => r.runId).join(", ")}) are PLANNED only (outcome y not yet measured). Matrix metrics (${currentAlias.fullRank ? `${currentAlias.dEfficiency}% D-eff` : "N/A — rank lost"}, max VIF ${currentAlias.maxVif ?? "∞"}) show the projected design once executed; measured-only D-eff is currently ${measuredAlias ? (measuredAlias.fullRank ? `${measuredAlias.dEfficiency}%` : "N/A (rank lost)") : "N/A"}.`
    : null;

  return {
    severity,
    plannedCount: plan.runs.length,
    usableCount: activeRuns.length,
    measuredCount: measuredRuns.length,
    plannedRescueRunIds: plannedRescueRuns.map((r) => r.runId),
    measuredRescueRunIds: measuredRescueRuns.map((r) => r.runId),
    spoiledRunIds: spoiledRuns.map((r) => r.runId),
    shiftedBlockRunIds: shiftedBlockRuns.map((r) => r.runId),
    offTargetRunIds: offTargetRuns.map((r) => r.runId),
    lockedBlocks: plannedBlocks,
    unplannedBlocks,
    unplannedBlockRunIds: unplannedBlockRuns.map((r) => r.runId),
    emptyPlannedBlocks,
    unplannedBlockAdded,
    baseline: baselineAlias,
    current: currentAlias,
    expandedBlockModel,
    measuredOnly: measuredAlias,
    dEfficiencyDrop: dEffDrop,
    precision: comparePrecision(plan, currentRuns),
    measuredPrecision: comparePrecision(plan, measuredRuns),
    aliasIncrease,
    affectedTerms,
    decisionSummary: {
      whatWentWrong,
      whatCanBeConcluded,
      plannedRescueNotice,
    },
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

function scoreAugmented(activeRuns, repairRuns, factorCodes, includeBlock, lockedBlocks, strictLockedBlocks = false) {
  const combined = [...activeRuns, ...repairRuns];
  const alias = computeAliasMatrix(combined, factorCodes, {
    includeBlock,
    lockedBlocks,
    strictLockedBlocks,
    usePlannedLevels: false,
  });
  const mat = buildModelMatrix(combined, factorCodes, {
    includeBlock,
    lockedBlocks,
    strictLockedBlocks,
    include2FI: false,
    usePlannedLevels: false,
  });
  const q = computeDesignQuality(mat.X);
  // Composite objective: full rank first, then D-efficiency, then low primary cosine & low 2FI alias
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
  const lockedBlocks = diagnosis.lockedBlocks;
  const activeRuns = currentRuns.filter(isActiveRun);
  const spoiledRuns = currentRuns.filter((r) => !isActiveRun(r));

  // An availability list constrains scheduling but may not remove locked model columns.
  // Otherwise assume all empty original blocks can be revisited; make that assumption explicit.
  const existingBlocks = currentRuns.map((r) => Number(r.block ?? r.plannedBlock ?? 1));
  const defaultBlocks = diagnosis.emptyPlannedBlocks.length > 0
    ? diagnosis.emptyPlannedBlocks : [Math.max(1, ...existingBlocks)];
  const hasAvailability = options.repairBlock !== undefined || Array.isArray(options.availableBlocks);
  const requestedBlocks = options.repairBlock !== undefined
    ? [options.repairBlock] : (options.availableBlocks ?? defaultBlocks);
  const repairBlocks = Array.from(new Set((Array.isArray(requestedBlocks) ? requestedBlocks : [])
    .filter((b) => Number.isInteger(b) && b >= 1 && b <= 6))).sort((a, b) => a - b);
  const repairBlock = repairBlocks[0] ?? null;
  const multiBlockSearch = repairBlocks.length > 1;
  const blockNames = repairBlocks.map((b) => "B" + b).join(", ");
  const fixedBlockNotice = hasAvailability || diagnosis.emptyPlannedBlocks.length > 1
    ? (repairBlocks.length > 0
      ? (hasAvailability ? "Available repair blocks: " : "Conditional on these original blocks being available: ") + blockNames + ". "
      : "No repair blocks are marked available. ")
    : "";
  // Evaluate the before column and every candidate on precisely the same basis,
  // including a proposed future block that has no observations yet.
  const evalBlocks = Array.from(new Set([...lockedBlocks, ...diagnosis.unplannedBlocks, ...repairBlocks])).sort((a, b) => a - b);
  const isExpanded = evalBlocks.some((b) => !lockedBlocks.includes(b));
  const strictEval = !isExpanded;
  const before = isExpanded
    ? computeAliasMatrix(activeRuns, factorCodes, { includeBlock, lockedBlocks: evalBlocks, strictLockedBlocks: strictEval, usePlannedLevels: false })
    : diagnosis.current;
  const comparisonBasis = {
    kind: isExpanded ? "expanded" : "locked",
    blocks: evalBlocks,
    current: Object.fromEntries(["rank", "requiredRank", "fullRank", "dEfficiency", "maxVif", "infiniteVif", "maxBlockConfounding", "maxPrimaryCorr", "maxMainAlias"].map((k) => [k, before[k]])),
  };
  const basisNotice = isExpanded
    ? `Expanded ${before.requiredRank}-term model (blocks ${evalBlocks.join(", ")}): current and projected columns use this same model, not the original locked baseline. `
    : "";
  // No locked-model stopping threshold when the target basis is different.
  const targetDeff = isExpanded ? (before.fullRank ? before.dEfficiency : 0)
    : Math.max(20, (diagnosis.baseline.dEfficiency || 100) * 0.88);

  const strategies = [];
  // Only the locked model has an intact plan to compare against.
  const precisionOf = (added) => (isExpanded ? null : comparePrecision(plan, [...activeRuns, ...added]));

  // Strategy 1: Exact Re-run of spoiled/dropped runs (if any spoiled)
  if (spoiledRuns.length > 0 && activeRuns.length > 0 && repairBlocks.length > 0) {
    const exactRuns = spoiledRuns.map((r, idx) =>
      makeRepairRun(r.plannedLevels,
        multiBlockSearch && repairBlocks.includes(Number(r.plannedBlock)) ? Number(r.plannedBlock) : repairBlock,
        idx + 1, "exact_rerun"),
    );
    const evalExact = scoreAugmented(activeRuns, exactRuns, factorCodes, includeBlock, evalBlocks, strictEval);
    strategies.push({
      id: "exact_rerun",
      name: "Exact Re-run of Spoiled Treatments",
      summary: "Repeat the spoiled/dropped treatments in the scheduled blocks below; this repeats treatments, not necessarily the original block schedule.",
      runsToAdd: exactRuns.length,
      totalRunsAfter: activeRuns.length + exactRuns.length,
      restoresFullRank: evalExact.alias.fullRank,
      dEfficiencyBefore: before.dEfficiency,
      dEfficiencyAfter: evalExact.alias.dEfficiency,
      maxVifBefore: before.maxVif,
      maxVifAfter: evalExact.alias.maxVif,
      maxPrimaryCorrBefore: before.maxPrimaryCorr,
      maxPrimaryCorrAfter: evalExact.alias.maxPrimaryCorr,
      maxMainAliasBefore: before.maxMainAlias,
      maxMainAliasAfter: evalExact.alias.maxMainAlias,
      maxBlockConfoundingAfter: evalExact.alias.maxBlockConfounding,
      addedRuns: exactRuns,
      precision: precisionOf(exactRuns),
      _score: evalExact.score,
    });
  }

  // Strategy 2: Composite-Score Rescue (bounded search up to maxBudget)
  // Monotonicity rule: NEVER add extra runs unless they strictly improve rank OR meaningfully improve D-eff / VIF / confounding!
  const maxBudget = Math.min(4, Math.max(2, repairBlocks.length,
    spoiledRuns.length + (diagnosis.unplannedBlockAdded ? 1 : 0)));
  const candidates = activeRuns.length > 0 && repairBlocks.length > 0
    ? buildCandidateVertices(plan, currentRuns) : [];
  // Multi-block trials stay bounded and give each available block the same treatment pool.
  const trialVertices = multiBlockSearch ? candidates.slice(0, Math.floor(128 / repairBlocks.length)) : candidates;
  const choices = repairBlocks.flatMap((block) => trialVertices.map((cand) => ({ ...cand, block })));
  const betterEval = (trial, current) => !current || (
    multiBlockSearch && trial.alias.rank !== current.alias.rank
      ? trial.alias.rank > current.alias.rank
      : trial.score > current.score
  );

  let bestDOpt = null;
  const chosenGreedy = [];
  for (let step = 1; choices.length > 0 && step <= maxBudget; step += 1) {
    let bestCand = null;
    let bestEval = null;
    for (const cand of choices) {
      const trialRuns = [
        ...chosenGreedy,
        makeRepairRun(cand.levels, cand.block, step, "d_optimal_rescue"),
      ];
      const ev = scoreAugmented(activeRuns, trialRuns, factorCodes, includeBlock, evalBlocks, strictEval);
      if (betterEval(ev, bestEval)) {
        bestEval = ev;
        bestCand = cand;
      }
    }
    if (bestCand) {
      chosenGreedy.push(makeRepairRun(bestCand.levels, bestCand.block, step, "d_optimal_rescue"));
      const shouldAdopt = !bestDOpt
        || (!bestDOpt.eval.alias.fullRank && bestEval.alias.fullRank)
        || (!bestDOpt.eval.alias.fullRank && bestEval.alias.rank > bestDOpt.eval.alias.rank)
        || (bestDOpt.eval.alias.fullRank && bestEval.alias.fullRank && (
          bestEval.alias.dEfficiency > bestDOpt.eval.alias.dEfficiency + 1.0
          || ((bestDOpt.eval.alias.maxVif ?? Infinity) - (bestEval.alias.maxVif ?? Infinity)) > 0.15
          || ((bestDOpt.eval.alias.maxBlockConfounding ?? 0) - (bestEval.alias.maxBlockConfounding ?? 0)) > 0.1
        ) && bestEval.score > bestDOpt.eval.score + 20);
      if (shouldAdopt) {
        bestDOpt = { runs: chosenGreedy.slice(), eval: bestEval };
      }
      if (
        bestDOpt.eval.alias.fullRank
        && (multiBlockSearch || (
          bestDOpt.eval.alias.dEfficiency >= targetDeff
          && bestDOpt.eval.alias.maxPrimaryCorr <= 0.25
          && bestDOpt.eval.alias.maxBlockConfounding <= 0.25
        ))
      ) {
        break;
      }
    }
  }

  // Optional two-run enumeration, capped at 528 pairs, only if one run did not already suffice.
  if (factorCodes.length <= 4 && choices.length >= 1 && choices.length <= 32
      && (!bestDOpt || bestDOpt.runs.length >= 2)) {
    let bestPairEval = null;
    let bestPairRuns = null;
    for (let i = 0; i < choices.length; i += 1) {
      for (let j = i; j < choices.length; j += 1) {
        const pairRuns = [
          makeRepairRun(choices[i].levels, choices[i].block, 1, "d_optimal_rescue"),
          makeRepairRun(choices[j].levels, choices[j].block, 2, "d_optimal_rescue"),
        ];
        const ev = scoreAugmented(activeRuns, pairRuns, factorCodes, includeBlock, evalBlocks, strictEval);
        if (betterEval(ev, bestPairEval)) {
          bestPairEval = ev;
          bestPairRuns = pairRuns;
        }
      }
    }
    const pairImproves = bestPairEval && (!bestDOpt || (multiBlockSearch
      ? (bestPairEval.alias.rank > bestDOpt.eval.alias.rank
        || (bestPairEval.alias.fullRank && bestDOpt.runs.length > 2)
        || (bestPairEval.alias.rank === bestDOpt.eval.alias.rank && bestPairEval.score > bestDOpt.eval.score + 0.5))
      : bestPairEval.score > bestDOpt.eval.score + 0.5));
    if (pairImproves) bestDOpt = { runs: bestPairRuns, eval: bestPairEval };
  }

  if (bestDOpt) {
    strategies.push({
      id: "d_optimal_rescue",
      name: "Composite-Score Rescue (Bounded Search)",
      summary: "Schedule the listed treatment/block combinations from a bounded rank-first search; no global-optimum claim.",
      runsToAdd: bestDOpt.runs.length,
      totalRunsAfter: activeRuns.length + bestDOpt.runs.length,
      restoresFullRank: bestDOpt.eval.alias.fullRank,
      dEfficiencyBefore: before.dEfficiency,
      dEfficiencyAfter: bestDOpt.eval.alias.dEfficiency,
      maxVifBefore: before.maxVif,
      maxVifAfter: bestDOpt.eval.alias.maxVif,
      maxPrimaryCorrBefore: before.maxPrimaryCorr,
      maxPrimaryCorrAfter: bestDOpt.eval.alias.maxPrimaryCorr,
      maxMainAliasBefore: before.maxMainAlias,
      maxMainAliasAfter: bestDOpt.eval.alias.maxMainAlias,
      maxBlockConfoundingAfter: bestDOpt.eval.alias.maxBlockConfounding,
      addedRuns: bestDOpt.runs,
      precision: precisionOf(bestDOpt.runs),
      _score: bestDOpt.eval.score,
    });
  }

  // Strategy 3: Targeted Foldover Augmentation (up to 4-run mini-foldover on worst confounded factor)
  const targetFactor = diagnosis.affectedTerms.find((t) => factorCodes.includes(t.term))?.term ?? factorCodes[0];
  const foldCount = Math.min(4, Math.max(2, Math.floor(plan.runs.length / 2)));
  const foldPool = spoiledRuns.length > 0 ? [...spoiledRuns, ...activeRuns] : activeRuns;
  const seenFold = new Set();
  const foldRuns = [];
  for (const r of (repairBlocks.length > 0 && activeRuns.length > 0 ? foldPool : [])) {
    if (foldRuns.length >= foldCount) break;
    const flipped = { ...r.plannedLevels, [targetFactor]: -Number(r.plannedLevels[targetFactor]) };
    const key = treatmentKey(flipped, factorCodes);
    if (seenFold.has(key)) continue;
    seenFold.add(key);
    const block = repairBlocks[foldRuns.length % repairBlocks.length];
    foldRuns.push(makeRepairRun(flipped, block, foldRuns.length + 1, "targeted_foldover"));
  }
  if (foldRuns.length > 0) {
    const evalFold = scoreAugmented(activeRuns, foldRuns, factorCodes, includeBlock, evalBlocks, strictEval);
    const i = before.primaryTerms.indexOf(targetFactor);
    const targetAliasWorsened = before.matrix && evalFold.alias.matrix && i >= 0
      ? before.secondaryTerms.map((term, j) => ({
        term,
        before: Math.abs(before.matrix[i][j]),
        after: Math.abs(evalFold.alias.matrix[i][j]),
      })).filter((metric) => metric.after - metric.before > 0.0002)
        .sort((a, b) => (b.after - b.before) - (a.after - a.before))[0] ?? null
      : null;
    strategies.push({
      id: "targeted_foldover",
      name: `Targeted Foldover (flip ${targetFactor})`,
      summary: "Trial sign-flipped combinations; alias can improve or worsen.",
      targetFactor,
      targetAliasWorsened,
      runsToAdd: foldRuns.length,
      totalRunsAfter: activeRuns.length + foldRuns.length,
      restoresFullRank: evalFold.alias.fullRank,
      dEfficiencyBefore: before.dEfficiency,
      dEfficiencyAfter: evalFold.alias.dEfficiency,
      maxVifBefore: before.maxVif,
      maxVifAfter: evalFold.alias.maxVif,
      maxPrimaryCorrBefore: before.maxPrimaryCorr,
      maxPrimaryCorrAfter: evalFold.alias.maxPrimaryCorr,
      maxMainAliasBefore: before.maxMainAlias,
      maxMainAliasAfter: evalFold.alias.maxMainAlias,
      maxBlockConfoundingAfter: evalFold.alias.maxBlockConfounding,
      addedRuns: foldRuns,
      precision: precisionOf(foldRuns),
      _score: evalFold.score - foldRuns.length * 25,
    });
  }

  // Pareto dominance guard: NEVER recommend a strictly more expensive strategy when a cheaper full-rank strategy beats or matches BOTH D-eff & VIF!
  for (const a of strategies) {
    for (const b of strategies) {
      if (a === b || !b.restoresFullRank) continue;
      const bCheaper = b.runsToAdd < a.runsToAdd;
      const bDeffAtLeast = b.dEfficiencyAfter >= a.dEfficiencyAfter - 0.05;
      const bVifAtMost = (b.maxVifAfter ?? Infinity) <= (a.maxVifAfter ?? Infinity) + 0.02;
      if (bCheaper && bDeffAtLeast && bVifAtMost) {
        a._score = Math.min(a._score, b._score - 500);
      }
    }
  }

  // Honest comparison: handle zero-viable-repair case first (e.g., all runs lost!)
  const anyRestoresRank = strategies.some((s) => s.restoresFullRank);
  const exactStrat = strategies.find((s) => s.id === "exact_rerun") || null;
  const dOptStrat = strategies.find((s) => s.id === "d_optimal_rescue") || null;
  const foldStrat = strategies.find((s) => s.id === "targeted_foldover") || null;

  const unavailableEmptyBlocks = diagnosis.emptyPlannedBlocks.filter((b) => !repairBlocks.includes(b));
  const searchScope = {
    repairBlocks, availabilityAssumed: !hasAvailability, unavailableEmptyBlocks,
    maxCompositeAddedRuns: maxBudget, treatmentBlockChoices: choices.length,
  };
  let parityWithExact = false;
  let honestTradeoff = "All repair runs below are added as PLANNED (unmeasured) rows; their projected metrics take effect only after you execute and record y.";

  if (!anyRestoresRank) {
    const scope = repairBlocks.length ? ("in " + blockNames) : "with no available blocks";
    honestTradeoff = `No bounded repair option restores full rank ${scope} for the ${isExpanded ? "expanded" : "locked"} ${before.requiredRank}-term model. `
      + (activeRuns.length === 0 ? "No active original rows remain for a partial rescue. "
        : `Composite search tried up to ${maxBudget} new runs in the available scope. `)
      + (unavailableEmptyBlocks.length > 0
        ? `Original ${unavailableEmptyBlocks.map((b) => "B" + b).join(", ")} cannot be revisited within this scope. `
        : "")
      + "Check block availability or compare a separate model; this result is not proof that other scopes or budgets cannot work.";
    return {
      diagnosis,
      comparisonBasis,
      repairBlock,
      searchScope,
      recommendedId: null,
      parityWithExact: false,
      honestTradeoff: basisNotice + fixedBlockNotice + honestTradeoff,
      strategies: strategies.map(({ _score, ...rest }) => ({ ...rest, recommended: false })),
    };
  }

  if (exactStrat && dOptStrat && (!exactStrat.restoresFullRank || !dOptStrat.restoresFullRank)) {
    const projection = (s) => s.restoresFullRank ? (s.dEfficiencyAfter + "% projected D-eff") : "D-eff N/A (rank lost)";
    honestTradeoff = `Exact Re-run (+${exactStrat.runsToAdd}: ${projection(exactStrat)}) vs Composite-Score Rescue (+${dOptStrat.runsToAdd}: ${projection(dOptStrat)}). Both are projections until the planned rows are measured.`;
  } else if (exactStrat && dOptStrat) {
    const sameCount = exactStrat.runsToAdd === dOptStrat.runsToAdd;
    const sameDeff = Math.abs(exactStrat.dEfficiencyAfter - dOptStrat.dEfficiencyAfter) < 0.05;
    const sameVif = (exactStrat.maxVifAfter === null && dOptStrat.maxVifAfter === null)
      || (exactStrat.maxVifAfter !== null && dOptStrat.maxVifAfter !== null
        && Math.abs(exactStrat.maxVifAfter - dOptStrat.maxVifAfter) < 0.02);
    const sameBlk = Math.abs((exactStrat.maxBlockConfoundingAfter ?? 0) - (dOptStrat.maxBlockConfoundingAfter ?? 0)) < 0.02;
    parityWithExact = sameCount && sameDeff && sameVif && sameBlk;

    if (parityWithExact) {
      exactStrat._score = Math.max(exactStrat._score, dOptStrat._score + 1);
      honestTradeoff = `True parity: Composite-Score Rescue (+${dOptStrat.runsToAdd}) matches Exact Re-run (+${exactStrat.runsToAdd}) on every metric (${exactStrat.dEfficiencyAfter}% projected D-eff, max VIF ${exactStrat.maxVifAfter ?? "∞"}, max block |cos| ${exactStrat.maxBlockConfoundingAfter}). The search gives no advantage here — repeating the spoiled treatment is simpler.`;
    } else if (exactStrat.restoresFullRank && exactStrat.runsToAdd < dOptStrat.runsToAdd && exactStrat.dEfficiencyAfter >= dOptStrat.dEfficiencyAfter - 0.05) {
      exactStrat._score = Math.max(exactStrat._score, dOptStrat._score + 500);
      honestTradeoff = `Exact Re-run (+${exactStrat.runsToAdd}: ${exactStrat.dEfficiencyAfter}% D-eff, max VIF ${exactStrat.maxVifAfter ?? "∞"}) dominates Composite-Score Rescue (+${dOptStrat.runsToAdd}: ${dOptStrat.dEfficiencyAfter}% D-eff, max VIF ${dOptStrat.maxVifAfter ?? "∞"}) with fewer runs and equal or better metrics.`;
    } else if (sameCount && sameDeff && ((dOptStrat.maxBlockConfoundingAfter ?? 1) < (exactStrat.maxBlockConfoundingAfter ?? 1) - 0.02 || ((dOptStrat.maxVifAfter ?? Infinity) < (exactStrat.maxVifAfter ?? Infinity) - 0.02))) {
      honestTradeoff = `Same D-efficiency (${dOptStrat.dEfficiencyAfter}% vs ${exactStrat.dEfficiencyAfter}% — NOT a D-efficiency win), but Composite-Score Rescue (+${dOptStrat.runsToAdd} planned) lowers block confounding (${exactStrat.maxBlockConfoundingAfter} -> ${dOptStrat.maxBlockConfoundingAfter}) and max VIF (${exactStrat.maxVifAfter ?? "∞"} -> ${dOptStrat.maxVifAfter ?? "∞"}) at the same +${dOptStrat.runsToAdd} run cost.`;
    } else if (dOptStrat.runsToAdd < exactStrat.runsToAdd && dOptStrat.restoresFullRank && dOptStrat.dEfficiencyAfter < exactStrat.dEfficiencyAfter - 0.05) {
      honestTradeoff = `Budget trade-off: Composite-Score Rescue restores full rank with ${exactStrat.runsToAdd - dOptStrat.runsToAdd} fewer planned run(s) (+${dOptStrat.runsToAdd} -> ${dOptStrat.dEfficiencyAfter}% D-eff, max VIF ${dOptStrat.maxVifAfter ?? "∞"}) than Exact Re-run (+${exactStrat.runsToAdd} -> ${exactStrat.dEfficiencyAfter}% D-eff, max VIF ${exactStrat.maxVifAfter ?? "∞"}).`;
    } else if (dOptStrat.restoresFullRank && (dOptStrat.dEfficiencyAfter > exactStrat.dEfficiencyAfter + 0.05 || !exactStrat.restoresFullRank)) {
      const gain = roundNum(dOptStrat.dEfficiencyAfter - exactStrat.dEfficiencyAfter, 2);
      honestTradeoff = `Composite-search advantage: Rescue (+${dOptStrat.runsToAdd} planned) projects ${dOptStrat.dEfficiencyAfter}% D-eff (${gain >= 0 ? `+${gain}` : gain}% vs Exact Re-run's ${exactStrat.dEfficiencyAfter}%, max VIF ${dOptStrat.maxVifAfter ?? "∞"} vs ${exactStrat.maxVifAfter ?? "∞"}).`;
    } else {
      honestTradeoff = `Exact Re-run (+${exactStrat.runsToAdd}: ${exactStrat.dEfficiencyAfter}% D-eff, max VIF ${exactStrat.maxVifAfter ?? "∞"}) vs Composite-Score Rescue (+${dOptStrat.runsToAdd}: ${dOptStrat.dEfficiencyAfter}% D-eff, max VIF ${dOptStrat.maxVifAfter ?? "∞"}).`;
    }
    if (foldStrat) {
      const ratio = dOptStrat.runsToAdd > 0 ? roundNum(foldStrat.runsToAdd / dOptStrat.runsToAdd, 1) : foldStrat.runsToAdd;
      honestTradeoff += ` Targeted Foldover (+${foldStrat.runsToAdd} planned runs, ${ratio}x cost) projects ${foldStrat.restoresFullRank ? `${foldStrat.dEfficiencyAfter}% D-eff` : "N/A (rank lost)"} (max VIF ${foldStrat.maxVifAfter ?? "∞"}), and remains unproven until all ${foldStrat.runsToAdd} runs are executed and measured.`;
    }
  } else if (dOptStrat && foldStrat) {
    honestTradeoff = `No spoiled runs to repeat; Composite-Score Rescue (+${dOptStrat.runsToAdd} planned) projects ${dOptStrat.dEfficiencyAfter}% D-eff vs Targeted Foldover (+${foldStrat.runsToAdd} planned) at ${foldStrat.dEfficiencyAfter}%. Rescue runs require actual lab execution before improving ANOVA.`;
  }

  // Pick deterministic recommendation (prefer simpler strategy on ties; never recommend a rank-deficient option)
  strategies.sort((a, b) => b._score - a._score);
  const viable = strategies.filter((s) => s.restoresFullRank);
  // In a multi-block loss, favor the lowest tested run cost that restores rank.
  if (multiBlockSearch && diagnosis.emptyPlannedBlocks.length > 1) viable.sort((a, b) => a.runsToAdd - b.runsToAdd);
  const topFullRank = viable[0] || null;
  const recommendedId = topFullRank ? topFullRank.id : null;
  const cleanStrategies = strategies.map(({ _score, ...rest }) => ({
    ...rest,
    recommended: rest.id === recommendedId,
  }));

  return {
    diagnosis,
    comparisonBasis,
    repairBlock,
    searchScope,
    recommendedId,
    parityWithExact,
    honestTradeoff: basisNotice + fixedBlockNotice + honestTradeoff,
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

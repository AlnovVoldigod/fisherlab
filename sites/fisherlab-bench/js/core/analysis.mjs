// Exact numerical alias matrix A = (X1^T X1)^{-1} X1^T X2, Type-III Blocked ANOVA,
// unreplicated Lenth PSE, and studentized residual / Cook's D outlier diagnostics.

import {
  computeDesignQuality,
  findLinearDependencies,
  fitOLS,
  fTestPValue,
  gramMatrix,
  invertMatrix,
  matMul,
  roundNum,
  tTestTwoSidedPValue,
  transpose,
} from "./linalg.mjs";
import { buildModelMatrix } from "./design.mjs";

/**
 * Computes numerical alias matrix A = (X1^T X1)^{-1} X1^T X2
 * where X1 = primary model (Intercept + Blocks + Main effects) and X2 = all 2-factor interactions.
 * Also reports exact rank loss and main-to-block / main-to-main collinearity.
 */
export function computeAliasMatrix(runs, factorCodes, options = {}) {
  const activeRuns = runs.filter((r) => r.status !== "spoiled" && r.status !== "dropped");
  const primary = buildModelMatrix(activeRuns, factorCodes, {
    includeBlock: options.includeBlock ?? "auto",
    lockedBlocks: options.lockedBlocks,
    strictLockedBlocks: options.strictLockedBlocks === true,
    include2FI: false,
    include3FI: false,
    usePlannedLevels: options.usePlannedLevels ?? false,
  });

  const usedRuns = primary.effectiveRuns ?? activeRuns;
  const quality = computeDesignQuality(primary.X);
  const primaryNames = primary.terms.map((t) => t.name);
  const unestimableTerms = quality.dependentCols.map((idx) => primaryNames[idx]);
  const linearDependencies = !quality.fullRank
    ? findLinearDependencies(primary.X, primaryNames, {
        rank: quality.rank,
        independentCols: quality.independentCols,
        dependentCols: quality.dependentCols,
      })
    : [];

  // Build 2FI secondary matrix X2
  const secondaryTerms = [];
  for (let i = 0; i < factorCodes.length; i += 1) {
    for (let j = i + 1; j < factorCodes.length; j += 1) {
      secondaryTerms.push({
        name: `${factorCodes[i]}:${factorCodes[j]}`,
        factors: [factorCodes[i], factorCodes[j]],
      });
    }
  }
  const X2 = usedRuns.map((run) => {
    const lv = options.usePlannedLevels ? run.plannedLevels : (run.actualLevels ?? run.plannedLevels);
    return secondaryTerms.map((t) => Number(lv[t.factors[0]]) * Number(lv[t.factors[1]]));
  });

  let matrix = null;
  let maxMainAlias = null;
  const nonZeroAliases = [];

  if (quality.fullRank && usedRuns.length >= primary.terms.length) {
    const XtX = gramMatrix(primary.X);
    const inv = invertMatrix(XtX);
    if (inv) {
      const XtX2 = matMul(transpose(primary.X), X2);
      matrix = matMul(inv, XtX2);
      maxMainAlias = 0;
      for (let i = 0; i < primary.terms.length; i += 1) {
        const pTerm = primary.terms[i];
        if (pTerm.kind !== "main" && pTerm.kind !== "block") continue;
        for (let j = 0; j < secondaryTerms.length; j += 1) {
          const val = matrix[i][j];
          const absVal = Math.abs(val);
          if (pTerm.kind === "main" && absVal > maxMainAlias) {
            maxMainAlias = absVal;
          }
          if (absVal > 0.01) {
            nonZeroAliases.push({
              primaryTerm: pTerm.name,
              primaryKind: pTerm.kind,
              secondaryTerm: secondaryTerms[j].name,
              coefficient: roundNum(val, 4),
              absCoefficient: roundNum(absVal, 4),
            });
          }
        }
      }
      nonZeroAliases.sort((a, b) => b.absCoefficient - a.absCoefficient);
    }
  }

  // Pairwise cosine correlation among primary non-intercept columns (catches main-main & main-block confounding!)
  const primaryCorrelations = [];
  let maxPrimaryCorr = 0;
  let maxBlockConfounding = 0;
  for (let a = 1; a < primary.terms.length; a += 1) {
    for (let b = a + 1; b < primary.terms.length; b += 1) {
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let r = 0; r < usedRuns.length; r += 1) {
        const va = primary.X[r][a];
        const vb = primary.X[r][b];
        dot += va * vb;
        na += va * va;
        nb += vb * vb;
      }
      const corr = na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
      const absCorr = Math.abs(corr);
      if (absCorr > maxPrimaryCorr) maxPrimaryCorr = absCorr;
      const involvesBlock = primary.terms[a].kind.startsWith("block") || primary.terms[b].kind.startsWith("block");
      if (involvesBlock && absCorr > maxBlockConfounding) {
        maxBlockConfounding = absCorr;
      }
      if (absCorr > 0.01) {
        primaryCorrelations.push({
          termA: primary.terms[a].name,
          termB: primary.terms[b].name,
          correlation: roundNum(corr, 4),
          absCorrelation: roundNum(absCorr, 4),
          involvesBlock,
        });
      }
    }
  }
  primaryCorrelations.sort((a, b) => b.absCorrelation - a.absCorrelation);

  return {
    activeRunCount: activeRuns.length,
    inModelRunCount: usedRuns.length,
    modelBlocks: primary.modelBlocks,
    observedBlocks: primary.uniqueBlocks,
    emptyLockedBlocks: primary.emptyLockedBlocks,
    unplannedBlocks: primary.unplannedBlocks ?? [],
    outOfModelRunIds: primary.outOfModelRunIds ?? [],
    primaryTerms: primaryNames,
    secondaryTerms: secondaryTerms.map((t) => t.name),
    rank: quality.rank,
    requiredRank: primary.terms.length,
    fullRank: quality.fullRank,
    unestimableTerms,
    linearDependencies,
    dEfficiency: quality.fullRank ? roundNum(quality.dEfficiency, 2) : 0,
    dEfficiencyComparable: quality.fullRank && (primary.unplannedBlocks?.length ?? 0) === 0,
    vifs: Object.fromEntries(primaryNames.map((name, idx) => [name, quality.vifs[idx] === Infinity ? null : roundNum(quality.vifs[idx], 3)])),
    maxVif: quality.maxVif === Infinity ? null : roundNum(quality.maxVif, 3),
    infiniteVif: quality.maxVif === Infinity || !quality.fullRank,
    maxMainAlias: maxMainAlias !== null ? roundNum(maxMainAlias, 4) : null,
    maxPrimaryCorr: roundNum(maxPrimaryCorr, 4),
    maxBlockConfounding: roundNum(maxBlockConfounding, 4),
    matrix: matrix ? matrix.map((row) => row.map((v) => roundNum(v, 4))) : null,
    nonZeroAliases,
    primaryCorrelations,
  };
}

/**
 * Lenth's Pseudo Standard Error (PSE) for unreplicated 2^k experiments (dfResid === 0).
 */
export function computeLenthPSE(effects) {
  const absEff = effects.map((e) => Math.abs(e)).sort((a, b) => a - b);
  if (absEff.length === 0) return null;
  const median = (arr) => {
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 === 0 ? (arr[mid - 1] + arr[mid]) / 2 : arr[mid];
  };
  const s0 = 1.5 * median(absEff);
  const trimmed = absEff.filter((v) => v < 2.5 * s0);
  const pse = trimmed.length > 0 ? 1.5 * median(trimmed) : s0;
  return { s0: roundNum(s0, 4), pse: roundNum(pse, 4) };
}

/**
 * Runs complete factorial effect estimation, exact Type-III Blocked ANOVA, and outlier forensics.
 */
export function analyzeExperiment(runs, factorCodes, options = {}) {
  const completed = runs.filter(
    (r) => r.status === "completed" && r.y !== null && r.y !== undefined && Number.isFinite(Number(r.y)),
  );
  if (completed.length < 3) {
    return {
      ok: false,
      reason: `Need at least 3 completed runs with numeric responses y to analyze (currently ${completed.length}).`,
      completedCount: completed.length,
    };
  }

  const y = completed.map((r) => Number(r.y));
  const includeBlock = options.includeBlock ?? "auto";

  // Automatically pick highest estimable model unless caller explicitly specifies
  let include2FI = options.include2FI;
  let include3FI = options.include3FI ?? false;
  if (include2FI === undefined) {
    const twoFiCandidate = buildModelMatrix(completed, factorCodes, { includeBlock, include2FI: true, include3FI: false });
    const q2 = computeDesignQuality(twoFiCandidate.X);
    include2FI = q2.fullRank && completed.length >= twoFiCandidate.terms.length;
  }

  const { X, terms, uniqueBlocks, modelBlocks, emptyLockedBlocks } = buildModelMatrix(completed, factorCodes, {
    includeBlock,
    lockedBlocks: options.lockedBlocks,
    include2FI,
    include3FI,
    usePlannedLevels: options.usePlannedLevels ?? false,
  });

  const fit = fitOLS(X, y);
  if (!fit.ok) {
    const depNames = (fit.quality?.dependentCols || []).map((i) => terms[i]?.name).filter(Boolean);
    const emptyNote = emptyLockedBlocks.length
      ? ` Empty planned block(s): Block ${emptyLockedBlocks.join(", ")}.`
      : "";
    return {
      ok: false,
      reason: `${fit.reason}${depNames.length ? ` Unestimable locked term(s): [${depNames.join(", ")}].` : ""}${emptyNote}`,
      completedCount: completed.length,
      modelTerms: terms.map((t) => t.name),
      unestimableTerms: depNames,
      emptyLockedBlocks,
      quality: fit.quality,
    };
  }

  // Exact Type-III (drop-one) ANOVA table
  const anovaRows = [];
  for (let j = 1; j < terms.length; j += 1) {
    const term = terms[j];
    const reducedX = X.map((row) => row.filter((_, idx) => idx !== j));
    const reducedFit = fitOLS(reducedX, y);
    const ss = reducedFit.ok ? Math.max(0, reducedFit.sse - fit.sse) : null;
    const df = 1;
    const ms = ss !== null ? ss / df : null;
    const fStat = ms !== null && fit.hasResidualVariance ? ms / fit.mse : null;
    const pValue = fStat !== null && fit.dfResid > 0 ? fTestPValue(fStat, df, fit.dfResid) : null;
    // Coded -1/+1 factorial effect is 2 * beta_j (for block_indicator 0/1 it is 1 * beta_j)
    const effect = term.kind === "block_indicator" ? fit.beta[j] : 2 * fit.beta[j];
    anovaRows.push({
      term: term.name,
      kind: term.kind,
      effect: roundNum(effect, 4),
      effectEstimate: effect, // Full precision for direction comparisons, not the display value.
      beta: roundNum(fit.beta[j], 4),
      ss: ss !== null ? roundNum(ss, 4) : null,
      df,
      ms: ms !== null ? roundNum(ms, 4) : null,
      fStat: fStat !== null ? roundNum(fStat, 3) : null,
      pValue: pValue !== null ? roundNum(pValue, 6) : null,
      significant: pValue !== null ? pValue < 0.05 : null,
    });
  }

  // Unreplicated screening via Lenth PSE when dfResid === 0
  let lenth = null;
  if (fit.dfResid === 0) {
    const nonBlockEffects = anovaRows.filter((r) => r.kind !== "block" && r.kind !== "block_indicator");
    lenth = computeLenthPSE(nonBlockEffects.map((r) => r.effect));
    if (lenth && lenth.pse > 0) {
      for (const row of nonBlockEffects) {
        row.lenthRatio = roundNum(Math.abs(row.effect) / lenth.pse, 2);
        row.likelyActive = Math.abs(row.effect) > 2.2 * lenth.pse;
      }
    }
  }

  // Outlier & influence forensics using exact Bonferroni-adjusted R-student test
  const runDiagnostics = fit.diagnostics.map((d, idx) => {
    const run = completed[idx];
    const extP = d.externalStud !== null && fit.dfResid > 1
      ? (Number.isFinite(d.externalStud) ? tTestTwoSidedPValue(d.externalStud, fit.dfResid - 1) : 0)
      : null;
    const bonferroniP = extP !== null ? Math.min(1, extP * completed.length) : null;
    const flagged = (bonferroniP !== null && bonferroniP < 0.05)
      || (d.cooksD !== null && d.cooksD >= 0.85 && Math.abs(d.externalStud ?? 0) >= 3.5);
    return {
      runId: run.runId,
      stdOrder: run.stdOrder,
      block: run.block,
      y: roundNum(d.y, 4),
      fitted: roundNum(d.fitted, 4),
      residual: roundNum(d.residual, 4),
      leverage: roundNum(d.leverage, 4),
      internalStud: roundNum(d.internalStud, 3),
      externalStud: Number.isFinite(d.externalStud) ? roundNum(d.externalStud, 3) : null,
      externalStudUnbounded: d.externalStud === Infinity || d.externalStud === -Infinity,
      bonferroniP: bonferroniP !== null ? roundNum(bonferroniP, 6) : null,
      cooksD: roundNum(d.cooksD, 4),
      flagged,
    };
  });

  const flaggedOutliers = runDiagnostics.filter((d) => d.flagged);

  // If outliers detected and enough runs remain, compute before/after effect shift table
  let withoutOutliers = null;
  if (flaggedOutliers.length > 0 && options.computeSensitivity !== false) {
    const badIds = new Set(flaggedOutliers.map((d) => d.runId));
    const cleanedRuns = completed.filter((r) => !badIds.has(r.runId));
    if (cleanedRuns.length > terms.length) {
      const refit = analyzeExperiment(cleanedRuns, factorCodes, {
        includeBlock,
        include2FI,
        include3FI,
        usePlannedLevels: options.usePlannedLevels,
        computeSensitivity: false,
      });
      if (refit.ok) {
        withoutOutliers = {
          removedRunIds: Array.from(badIds),
          effectComparison: anovaRows.map((row) => {
            const after = refit.anova.find((a) => a.term === row.term);
            return {
              term: row.term,
              beforeEffect: row.effect,
              afterEffect: after ? after.effect : null,
              delta: after ? roundNum(after.effect - row.effect, 4) : null,
              afterPValue: after ? after.pValue : null,
            };
          }),
          afterRmse: refit.rmse,
        };
      }
    }
  }

  return {
    ok: true,
    completedCount: completed.length,
    modelTerms: terms.map((t) => t.name),
    blocksUsed: uniqueBlocks,
    include2FI,
    include3FI,
    intercept: roundNum(fit.beta[0], 4),
    anova: anovaRows,
    residual: {
      ss: roundNum(fit.sse, 4),
      df: fit.dfResid,
      ms: fit.mse !== null ? roundNum(fit.mse, 4) : null,
    },
    rmse: fit.sigma !== null ? roundNum(fit.sigma, 4) : null,
    inferenceStatus: fit.dfResid === 0 ? "no-residual-df" : (fit.hasResidualVariance
      ? "available"
      : (Number.isFinite(fit.sigma) ? "numerically-exact-fit" : "unavailable")),
    rSquared: roundNum(fit.rSquared, 5),
    adjRSquared: roundNum(fit.adjRSquared, 5),
    dEfficiency: roundNum(fit.quality.dEfficiency, 2),
    lenth,
    runDiagnostics,
    flaggedOutliers,
    withoutOutliers,
  };
}

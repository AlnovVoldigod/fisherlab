// Plain-language wording shared by the page and the assistant. No DOM, no private labels, no y values.
// Assistant results stay short: a large JSON result costs quota, slows the reply and gets echoed back.

export function repairLabel(strategy) {
  if (strategy.id === "exact_rerun") return "Repeat the lost runs";
  if (strategy.id === "d_optimal_rescue") return "Best extra runs found by search";
  return strategy.targetFactor ? `Mirror runs, factor ${strategy.targetFactor} flipped (foldover)` : strategy.name;
}

export function intervalText(precision) {
  if (!precision || precision.informationKept === null) return "not available";
  if (precision.ciWidthVsPlan === null) {
    return precision.residualDf > 0 ? "not comparable" : "no interval possible";
  }
  return Math.abs(precision.ciWidthVsPlan - 1) < 0.005 ? "same as planned" : `${precision.ciWidthVsPlan}× as wide as planned`;
}

const runs = (n) => `${n} extra run${n === 1 ? "" : "s"}`;

function repairSentence(strategy) {
  const p = strategy.precision;
  const kept = p?.informationKept === null || p?.informationKept === undefined
    ? `${strategy.dEfficiencyAfter}% projected D-efficiency per run on an expanded model`
    : `${p.informationKept}% of the planned information, 95% intervals ${intervalText(p)}`;
  return `${repairLabel(strategy)} (${runs(strategy.runsToAdd)}): ${kept}`;
}

export function diagnosisAnswer(diagnosis) {
  const { current, precision } = diagnosis;
  const events = [];
  if (diagnosis.spoiledRunIds.length) events.push(`lost ${diagnosis.spoiledRunIds.join(", ")}`);
  if (diagnosis.shiftedBlockRunIds.length) events.push(`moved to another block: ${diagnosis.shiftedBlockRunIds.join(", ")}`);
  if (diagnosis.offTargetRunIds.length) events.push(`wrong settings: ${diagnosis.offTargetRunIds.join(", ")}`);
  const what = events.length ? `Run sheet: ${events.join("; ")}. ` : "No runs are lost, moved or off target. ";
  if (!current.fullRank) {
    return `${what}Only ${current.rank} of ${current.requiredRank} planned model terms can be estimated now.`;
  }
  const kept = precision?.informationKept ?? null;
  return `${what}All ${current.requiredRank} planned model terms can still be estimated`
    + (kept === null ? "." : `, with ${kept}% of the planned information and 95% intervals ${intervalText(precision)}.`);
}

export function repairAnswer(proposal) {
  const viable = proposal.strategies.filter((s) => s.restoresFullRank);
  const pick = viable.find((s) => s.recommended);
  if (!pick) return `${diagnosisAnswer(proposal.diagnosis)} No tested repair restores the original model in the available blocks.`;
  if (!proposal.diagnosis.needsRepair) return `${diagnosisAnswer(proposal.diagnosis)} No repair is needed.`;
  const others = viable.filter((s) => s !== pick).map(repairSentence);
  return `${diagnosisAnswer(proposal.diagnosis)} Suggested repair: ${repairSentence(pick)}.`
    + (others.length ? ` Alternatives: ${others.join("; ")}.` : "")
    + (pick.id === "exact_rerun" && proposal.diagnosis.spoiledRunIds.length
      ? " If those settings caused the loss, repeating them can fail again." : "")
    + " These are projections until the new runs are measured.";
}

export function compactDiagnosis(diagnosis) {
  const c = diagnosis.current;
  return {
    status: diagnosis.severity,
    estimableTerms: `${c.rank}/${c.requiredRank}`,
    notEstimable: c.unestimableTerms,
    informationKeptPercent: diagnosis.precision?.informationKept ?? null,
    intervalWidthVsPlan: diagnosis.precision?.ciWidthVsPlan ?? null,
    lostRuns: diagnosis.spoiledRunIds,
    movedRuns: diagnosis.shiftedBlockRunIds,
    offTargetRuns: diagnosis.offTargetRunIds,
    measuredRuns: diagnosis.measuredCount,
    dEfficiencyPerRunPercent: c.fullRank ? c.dEfficiency : null,
    maxVif: c.maxVif,
    maxBlockConfounding: c.maxBlockConfounding,
  };
}

export function compactProposal(proposal) {
  return {
    recommendedId: proposal.recommendedId,
    options: proposal.strategies.map((s) => ({
      strategyId: s.id,
      name: repairLabel(s),
      addedRuns: s.runsToAdd,
      restoresOriginalModel: s.restoresFullRank,
      informationKeptPercent: s.precision?.informationKept ?? null,
      intervalWidthVsPlan: s.precision?.ciWidthVsPlan ?? null,
      errorDegreesOfFreedom: s.precision?.residualDf ?? null,
      dEfficiencyPerRunPercent: s.restoresFullRank ? s.dEfficiencyAfter : null,
      runs: s.addedRuns.map((r) => `B${r.block} ` + Object.entries(r.plannedLevels).map(([k, v]) => k + (v > 0 ? "+" : "-")).join("")),
    })),
  };
}

export function assistantMarkResult(result, proposal) {
  if (!result.ok) return result;
  const { runId, status, block } = result.updatedRun;
  return {
    ok: true, answer: repairAnswer(proposal), updatedRun: { runId, status, block },
    benchVersion: result.benchVersion, diagnosis: compactDiagnosis(result.diagnosis), repairs: compactProposal(proposal),
  };
}

const outlierSentence = (o) => `Run ${o.runId} looks contaminated: measured ${o.y}, model expects ${o.fitted}, Cook's D ${o.cooksD}${o.externalStud === null ? "" : `, R-student ${o.externalStud}`}.`;

// `analysis` is optional: a flagged run is reported at once, so the reply does not depend on a further tool call.
export function assistantDesignResult(result, analysis = null) {
  if (!result.ok) return result;
  const { diagnosis, ...rest } = result;
  const flagged = analysis?.ok ? analysis.flaggedOutliers?.[0] : null;
  return { ...rest, answer: `Loaded ${result.designFamily} with ${result.plannedRunCount} runs. Defining relation: ${result.definingRelation}. ${diagnosisAnswer(diagnosis)}${flagged ? ` Outlier check: ${outlierSentence(flagged)}` : ""}`, diagnosis: compactDiagnosis(diagnosis) };
}

export function assistantRepairResult(result) {
  if (!result.ok) return result;
  return { ok: true, answer: repairAnswer(result), benchVersion: result.benchVersion, diagnosis: compactDiagnosis(result.diagnosis), ...compactProposal(result) };
}

export function assistantApplyResult(result) {
  if (!result.ok) return result;
  return {
    ok: true,
    answer: `Added ${result.runsAdded} planned run${result.runsAdded === 1 ? "" : "s"} to the run sheet. They are not measured yet. ${diagnosisAnswer(result.postDiagnosis)} Undo is available on the page.`,
    benchVersion: result.benchVersion, diagnosis: compactDiagnosis(result.postDiagnosis),
  };
}

export function assistantAnalysisResult(result) {
  if (!result.ok) return { ok: false, reason: result.reason };
  const effects = result.anova.map((r) => ({ term: r.term, effect: r.effect, f: r.fStat, p: r.pValue }));
  const mains = result.anova.filter((r) => r.kind === "main").sort((a, b) => Math.abs(b.effectEstimate) - Math.abs(a.effectEstimate));
  const o = result.flaggedOutliers[0];
  const size = mains.slice(0, 3).map((r) => `${r.term} ${r.effect > 0 ? "+" : ""}${r.effect}${r.pValue === null ? "" : ` (p ${r.pValue < 0.001 ? "< 0.001" : `= ${Number(r.pValue.toPrecision(2))}`})`}`).join(", ");
  const outlier = o
    ? outlierSentence(o)
    : (result.residual.df < 2 ? "There are too few spare runs to test for outliers." : "No run is flagged as an outlier; with few runs this test can miss real ones.");
  return {
    ok: true,
    answer: `${outlier} Largest main effects: ${size}.`
      + (result.lenth?.orthogonal === false ? " The estimates are correlated here, so the Lenth screen is less reliable." : "")
      + (result.residual.df === 0 ? " No p-values are possible because there are no spare runs to estimate noise." : ""),
    measuredRuns: result.completedCount, residualDf: result.residual.df, rmse: result.rmse, effects,
    outliers: result.flaggedOutliers.map((x) => ({ runId: x.runId, y: x.y, fitted: x.fitted, cooksD: x.cooksD, rStudent: x.externalStud, bonferroniP: x.bonferroniP })),
    effectsWithoutOutliers: result.withoutOutliers?.effectComparison.map((x) => ({ term: x.term, effect: x.afterEffect })) ?? null,
  };
}

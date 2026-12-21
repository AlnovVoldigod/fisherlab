// UI-only formatting and snapshot checks. The math and bridge protocol are unchanged.
export function auditApprovalFor(store, target) {
  const summary = store.buildAnonymousAuditSummary();
  if (!target || !summary.isRegistered || !summary.protocolId) return null;
  return Object.freeze({
    target,
    designKey: store.currentProtocolKey(),
    version: store.benchVersion,
    protocolId: summary.protocolId,
    preview: summary.requestPreview,
    dropped: Object.freeze(summary.droppedRunIds.slice()),
    shifted: Object.freeze(summary.shiftedRuns.map((entry) => Object.freeze({ ...entry }))),
  });
}

export function isCurrentAuditApproval(snapshot, store, target) {
  return Boolean(snapshot && snapshot.target === target && snapshot.version === store.benchVersion
    && snapshot.designKey === store.currentProtocolKey());
}

export function blindedCsv(sheet) {
  const rows = [["BlindCode", "RunID", "Block", ...sheet.factorCodes]];
  for (const run of sheet.runs) {
    rows.push([run.blindCode, run.runId, run.plannedBlock, ...sheet.factorCodes.map((c) => run.plannedLevels[c])]);
  }
  const encode = (value) => {
    const cell = String(value ?? "");
    return /[",\n\r]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell;
  };
  return rows.map((row) => row.map(encode).join(",")).join("\n") + "\n";
}

// An invalid numeric edit may expose an empty value in native number inputs.
// Do not silently turn that into a deliberate clearing of the measurement.
export function numberFieldValue(input) {
  if (input.validity?.badInput) return { ok: false };
  if (input.value.trim() === "") return { ok: true, value: null };
  const value = Number(input.value);
  return Number.isFinite(value) ? { ok: true, value } : { ok: false };
}

export function readableNumber(value) {
  if (!Number.isFinite(value)) return "N/A";
  if (value === 0) return "0";
  if (Math.abs(value) < 0.0001 || Math.abs(value) >= 1e7) return value.toExponential(4);
  return String(Number(value.toPrecision(6)));
}

export function nextDecision(proposal, protocolId, budget, target, audit) {
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 512 || !Number.isFinite(target) || target < 0 || target > 100) {
    return { ok: false, text: "Enter a whole run budget (0–512) and a D-efficiency target from 0 to 100%." };
  }
  const diag = proposal.diagnosis;
  const basis = proposal.comparisonBasis;
  const blocks = proposal.searchScope.repairBlocks.map((b) => "B" + b).join(", ") || "none";
  const measuredRank = diag.measuredOnly?.rank ?? 0;
  const withinBudget = proposal.strategies.filter((strategy) => strategy.restoresFullRank && strategy.runsToAdd <= budget);
  const proposed = withinBudget.filter((strategy) => strategy.dEfficiencyAfter >= target)
    .sort((a, b) => a.runsToAdd - b.runsToAdd || b.dEfficiencyAfter - a.dEfficiencyAfter
      || (a.maxVifAfter ?? Infinity) - (b.maxVifAfter ?? Infinity)
      || Number(b.id === "exact_rerun") - Number(a.id === "exact_rerun"))[0];
  const budgetLine = "At most " + budget + " added runs; target ≥" + target + "% projected D-efficiency.";
  let outcome;
  let strategyId = null;
  if (basis.current.fullRank && basis.current.dEfficiency >= target) {
    outcome = "No added runs are needed to meet those design criteria. Check measured rows before drawing conclusions.";
  } else if (proposed) {
    strategyId = proposed.id;
    outcome = proposed.name + ": +" + proposed.runsToAdd + " planned, full rank " + basis.current.requiredRank
      + "/" + basis.current.requiredRank + ", " + proposed.dEfficiencyAfter + "% projected D-efficiency"
      + (proposed.maxVifAfter === null ? "." : ", max VIF " + proposed.maxVifAfter + ".");
  } else {
    const best = Math.max(...withinBudget.map((strategy) => strategy.dEfficiencyAfter));
    outcome = "No tested option meets both criteria in these blocks."
      + (Number.isFinite(best) ? " Best full-rank projection within budget: " + best + "%." : "");
  }
  const modelLine = (basis.kind === "expanded" ? "Comparison uses an expanded model; original locked design is " : "Locked design: ")
    + diag.current.rank + "/" + diag.current.requiredRank + ". Measured-only locked rank: " + measuredRank + "/" + diag.current.requiredRank + ".";
  const measured = diag.measuredOnly;
  const inaccessible = new Set((measured?.linearDependencies ?? []).flatMap((dep) => dep.relatedTerms));
  const main = (measured?.primaryTerms ?? []).filter((term) => /^[A-G]$/.test(term));
  const separated = main.filter((term) => !inaccessible.has(term));
  const entangled = main.filter((term) => inaccessible.has(term));
  let measuredLine = "No measured rows usable in the locked blocks.";
  if (measured?.inModelRunCount > 0) {
    measuredLine = separated.length ? "Main effects separable in the measured locked model: " + separated.join(", ") + "."
      : "No main effect is separately identifiable in the measured locked model.";
    if (entangled.length) measuredLine += " Entangled: " + entangled.join(", ") + ".";
    measuredLine += " This is not a significance test.";
  }
  const scheduleLine = blocks === "none" ? "No blocks marked available." : (proposal.searchScope.availabilityAssumed
    ? "Assumes access to " + blocks + "." : "Blocks selected: " + blocks + ".");
  const lines = [
    "FisherLab next-run brief • " + protocolId,
    modelLine,
    measuredLine,
    budgetLine,
    outcome,
    scheduleLine + " Projections, not measured outcomes. Search is bounded.",
    "Registry: " + audit,
  ];
  return { ok: true, text: lines.join("\n"), budgetLine, outcome, modelLine, measuredLine, scheduleLine, strategyId };
}

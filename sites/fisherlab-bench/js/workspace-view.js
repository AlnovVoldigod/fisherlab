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

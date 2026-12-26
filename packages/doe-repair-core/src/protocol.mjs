// Isomorphic SHA-256 preregistered protocol commitment, privacy-stripping envelope,
// missing-run / block-drift auditor, and cross-lab replication comparator.

import { roundNum, toNumber } from "./linalg.mjs";
import { treatmentKey } from "./design.mjs";
import { computeAliasMatrix } from "./analysis.mjs";

export function canonicalJson(value) {
  if (typeof value === "number" && !Number.isFinite(value)) {
    // JSON.stringify would write null, so NaN and null would share one commitment.
    throw new TypeError(`Cannot commit to a non-finite number (${value}).`);
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item) ?? "null").join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys
    .filter((k) => !["undefined", "function", "symbol"].includes(typeof value[k]))
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`);
  return `{${pairs.join(",")}}`;
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto subtle.digest is required for SHA-256.");
  }
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Strips private factor labels, reagent names, and hypothesis notes (sly_data stays local!)
 * and produces a SHA-256 sealed public protocol envelope.
 */
export async function createPublicProtocolEnvelope(plan, meta = {}) {
  const payload = {
    schemaVersion: "fisherlab-protocol/1",
    protocolId: String(meta.protocolId ?? `FL-${String(plan.seed).slice(0, 12).toUpperCase()}`),
    title: String(meta.publicTitle ?? plan.title ?? "Anonymous Factorial Protocol"),
    domainTag: String(meta.domainTag ?? "general-experiment"),
    designFamily: plan.designFamily,
    factors: plan.factors,
    fractionPower: plan.fractionPower,
    factorCodes: [...plan.factorCodes],
    replicates: plan.replicates,
    blocks: plan.blocks,
    seed: plan.seed,
    generators: [...(plan.generators ?? [])],
    definingRelation: plan.definingRelation,
    resolution: plan.resolution,
    plannedRuns: plan.runs.map((r) => ({
      runId: r.runId,
      stdOrder: r.stdOrder,
      runOrder: r.runOrder,
      plannedBlock: Number(r.plannedBlock ?? 1),
      plannedLevels: Object.fromEntries(plan.factorCodes.map((c) => [c, Number(r.plannedLevels[c])])),
    })),
    createdAt: String(meta.createdAt ?? new Date().toISOString().slice(0, 10)),
  };

  const canonical = canonicalJson(payload);
  const commitmentSha256 = await sha256Hex(canonical);
  return {
    ...payload,
    commitmentSha256,
  };
}

/**
 * Verifies a protocol envelope's SHA-256 commitment (detects 1-byte tampering).
 */
export async function verifyProtocolIntegrity(envelope) {
  if (!envelope || typeof envelope !== "object" || !envelope.commitmentSha256) {
    return { ok: false, valid: false, reason: "Missing protocol envelope or commitmentSha256." };
  }
  const { commitmentSha256, ...payload } = envelope;
  let canonical;
  try {
    canonical = canonicalJson(payload);
  } catch (err) {
    return {
      ok: true,
      valid: false,
      expectedSha256: commitmentSha256,
      recomputedSha256: null,
      reason: `TAMPER DETECTED: Protocol content cannot be canonicalized. ${err.message}`,
    };
  }
  const recomputed = await sha256Hex(canonical);
  const valid = recomputed === commitmentSha256;
  return {
    ok: true,
    valid,
    expectedSha256: commitmentSha256,
    recomputedSha256: recomputed,
    reason: valid
      ? "Protocol SHA-256 matches canonical design matrix verbatim."
      : "TAMPER DETECTED: Protocol content no longer matches its locked SHA-256 commitment.",
  };
}

// Rows that carry no execution evidence. A missing status is accepted: reporters may omit it.
const UNEXECUTED_STATUSES = new Set(["planned", "dropped", "spoiled"]);

/**
 * Deterministic cross-site auditor: detects missing/dropped runs, silent block drift,
 * off-target substitutions, extra unreported trials, and resulting rank/alias damage.
 */
export async function auditExecutionAgainstProtocol(envelope, reportedRuns = []) {
  const integrity = await verifyProtocolIntegrity(envelope);
  if (!integrity.valid) {
    return {
      ok: true,
      verdict: "TAMPERED_PROTOCOL",
      integrity,
      summary: integrity.reason,
      missingRuns: [],
      blockDrifts: [],
      offTargetRuns: [],
      extraRuns: [],
    };
  }

  const factorCodes = envelope.factorCodes;
  const plannedById = new Map(envelope.plannedRuns.map((r) => [r.runId, r]));
  const reportedById = new Map();
  const extraRuns = [];

  for (const r of reportedRuns) {
    const id = String(r.runId ?? "");
    if (plannedById.has(id) && !reportedById.has(id)) {
      reportedById.set(id, r);
    } else if (r.origin !== "repair") {
      extraRuns.push({
        runId: id || "(unnamed)",
        treatment: r.actualLevels ? treatmentKey(r.actualLevels, factorCodes) : "unknown",
        reason: plannedById.has(id)
          ? "Run ID reported more than once."
          : "Run not present in preregistered design matrix.",
      });
    }
  }

  const missingRuns = [];
  const blockDrifts = [];
  const offTargetRuns = [];
  // A planned run relabelled as "repair" is already matched above; do not count its row twice.
  const matchedRows = new Set(reportedById.values());
  const repairRunsIncluded = reportedRuns.filter((r) => r.origin === "repair" && !matchedRows.has(r));
  const usableReported = [];

  for (const planned of envelope.plannedRuns) {
    const rep = reportedById.get(planned.runId);
    if (!rep || UNEXECUTED_STATUSES.has(rep.status)) {
      missingRuns.push({
        runId: planned.runId,
        plannedBlock: planned.plannedBlock,
        treatment: treatmentKey(planned.plannedLevels, factorCodes),
        reason: !rep
          ? "Silently omitted from reported dataset."
          : (rep.status === "planned" ? "Planned but not executed or measured yet." : `Disclosed as ${rep.status}.`),
        disclosure: !rep ? "omitted" : (rep.status === "planned" ? "not_executed" : "disclosed_loss"),
      });
      continue;
    }

    const actualBlock = Number(rep.block ?? planned.plannedBlock);
    if (actualBlock !== Number(planned.plannedBlock)) {
      blockDrifts.push({
        runId: planned.runId,
        plannedBlock: planned.plannedBlock,
        actualBlock,
        treatment: treatmentKey(planned.plannedLevels, factorCodes),
      });
    }

    const actualLevels = rep.actualLevels ?? rep.plannedLevels ?? planned.plannedLevels;
    const deviations = [];
    for (const c of factorCodes) {
      const expected = Number(planned.plannedLevels[c]);
      const actual = toNumber(actualLevels[c]);
      // Negated so a missing or non-numeric level (NaN) is a deviation, not a silent match.
      if (!(Math.abs(actual - expected) <= 1e-6)) {
        deviations.push({ factor: c, planned: expected, actual });
      }
    }
    if (deviations.length > 0) {
      offTargetRuns.push({ runId: planned.runId, deviations });
    }

    usableReported.push({
      runId: planned.runId,
      plannedBlock: planned.plannedBlock,
      block: actualBlock,
      plannedLevels: planned.plannedLevels,
      actualLevels,
      status: "completed",
    });
  }

  const matchedCompletedCount = usableReported.length;
  for (const rr of repairRunsIncluded) {
    if (!UNEXECUTED_STATUSES.has(rr.status)) {
      usableReported.push({
        runId: rr.runId,
        plannedBlock: Number(rr.block ?? 1),
        block: Number(rr.block ?? 1),
        plannedLevels: rr.plannedLevels,
        actualLevels: rr.actualLevels ?? rr.plannedLevels,
        status: "completed",
      });
    }
  }

  // Evaluate statistical integrity impact under the STRICT LOCKED protocol model columns
  // (never silently drop a block column when a block goes empty, AND never silently expand to 6 columns when an unplanned block B3 appears!)
  const plannedBlocks = Array.from(
    new Set(envelope.plannedRuns.map((r) => Number(r.plannedBlock ?? 1))),
  ).sort((a, b) => a - b);
  const plannedBlockSet = new Set(plannedBlocks);
  const expandedBlocks = Array.from(
    new Set([...plannedBlocks, ...usableReported.map((r) => Number(r.block ?? r.plannedBlock ?? 1))]),
  ).sort((a, b) => a - b);
  const unplannedBlocks = expandedBlocks.filter((b) => !plannedBlockSet.has(b));

  const baselineAlias = computeAliasMatrix(
    envelope.plannedRuns.map((r) => ({ ...r, block: r.plannedBlock, actualLevels: r.plannedLevels, status: "completed" })),
    factorCodes,
    { includeBlock: "auto", lockedBlocks: plannedBlocks, strictLockedBlocks: true, usePlannedLevels: true },
  );
  const reportedAlias = computeAliasMatrix(usableReported, factorCodes, {
    includeBlock: "auto",
    lockedBlocks: plannedBlocks,
    strictLockedBlocks: true,
    usePlannedLevels: false,
  });
  const expandedModel = unplannedBlocks.length > 0
    ? computeAliasMatrix(usableReported, factorCodes, {
        includeBlock: "auto",
        lockedBlocks: expandedBlocks,
        strictLockedBlocks: false,
        usePlannedLevels: false,
      })
    : null;

  const comparableToBaseline = baselineAlias.fullRank && reportedAlias.fullRank && unplannedBlocks.length === 0;
  const dEfficiencyDrop = comparableToBaseline
    ? roundNum((baselineAlias.dEfficiency ?? 0) - (reportedAlias.dEfficiency ?? 0), 2)
    : null;
  // With no usable run there are no columns to compare, so the dependency lists are empty.
  const rankLoss = reportedAlias.rank === 0
    ? "no term can be estimated"
    : (reportedAlias.linearDependencies ?? []).map((d) => d.relation).join("; ")
      || `unestimable terms [${reportedAlias.unestimableTerms.join(", ")}]`;
  let verdict = "VERIFIED_COMPLETE";
  const findings = [];

  if (missingRuns.length > 0) {
    verdict = "MISSING_RUNS_DETECTED";
    const listed = (kind) => missingRuns.filter((m) => m.disclosure === kind).map((m) => m.runId);
    const phrases = [
      ["omitted", "absent from the report"], ["disclosed_loss", "reported as lost"], ["not_executed", "not executed or measured yet"],
    ].flatMap(([kind, text]) => (listed(kind).length ? [`${text}: ${listed(kind).join(", ")}`] : []));
    findings.push(`${missingRuns.length} preregistered run(s) missing or dropped (${phrases.join("; ")}).`);
  }
  if (blockDrifts.length > 0) {
    if (verdict === "VERIFIED_COMPLETE") verdict = "BLOCK_DRIFT_DETECTED";
    findings.push(`${blockDrifts.length} run(s) shifted to a different execution block (${blockDrifts.map((b) => `${b.runId}: B${b.plannedBlock}->B${b.actualBlock}`).join(", ")}).`);
  }
  if (unplannedBlocks.length > 0) {
    findings.push(`Unplanned block(s) [B${unplannedBlocks.join(", B")}] fall outside locked protocol blocks [${plannedBlocks.join(", ")}]; locked ${reportedAlias.requiredRank}-term model kept separate from expanded ${expandedModel.requiredRank}-term model (D-eff ${expandedModel.fullRank ? `${expandedModel.dEfficiency}%` : "N/A"}, not comparable to baseline).`);
  }
  if (offTargetRuns.length > 0) {
    if (verdict === "VERIFIED_COMPLETE") verdict = "DEVIATIONS_FOUND";
    findings.push(`${offTargetRuns.length} run(s) had off-target factor settings.`);
  }
  if (extraRuns.length > 0) {
    if (verdict === "VERIFIED_COMPLETE") verdict = "DEVIATIONS_FOUND";
    findings.push(`${extraRuns.length} reported row(s) do not match one preregistered run (${extraRuns.slice(0, 8).map((r) => r.runId).join(", ")}).`);
  }
  if (reportedAlias.emptyLockedBlocks?.length > 0) {
    findings.push(`Entire planned block(s) empty: Block ${reportedAlias.emptyLockedBlocks.join(", ")} (0 active runs).`);
  }
  if (!reportedAlias.fullRank) {
    findings.push(`Locked model rank-deficient (${reportedAlias.rank}/${reportedAlias.requiredRank}): ${rankLoss}.`);
  }
  if (repairRunsIncluded.length > 0) {
    findings.push(`${repairRunsIncluded.length} disclosed repair run(s) appended; post-repair D-efficiency is ${reportedAlias.fullRank ? `${reportedAlias.dEfficiency}%` : "N/A (rank lost)"}.`);
  }

  // matchedCompletedCount counts planned runs that were carried out. Only runs in the planned block
  // at the planned settings match the plan.
  const deviatingIds = new Set([...blockDrifts, ...offTargetRuns].map((r) => r.runId));
  const asPlannedCount = matchedCompletedCount - deviatingIds.size;
  const runComplianceStatus = verdict === "VERIFIED_COMPLETE"
    ? `${matchedCompletedCount}/${envelope.plannedRuns.length} runs match protocol`
    : `${asPlannedCount}/${envelope.plannedRuns.length} planned runs matched (${missingRuns.length} missing, ${blockDrifts.length} shifted${offTargetRuns.length ? `, ${offTargetRuns.length} off target` : ""})`;
  const modelStatus = !reportedAlias.fullRank
    ? "MODEL_RANK_DEFICIENT"
    : (unplannedBlocks.length > 0 ? "UNPLANNED_BLOCK_MODEL_SHIFT" : "FULL_RANK");
  const modelEstimabilityStatus = !reportedAlias.fullRank
    ? `Model rank-deficient (${reportedAlias.rank}/${reportedAlias.requiredRank} — ${rankLoss})`
    : (unplannedBlocks.length > 0
        ? `Locked ${reportedAlias.requiredRank}-term model (${reportedAlias.rank}/${reportedAlias.requiredRank} on in-block runs); separate ${expandedModel.requiredRank}-term expanded model (${expandedModel.rank}/${expandedModel.requiredRank})`
        : `Full rank (${reportedAlias.rank}/${reportedAlias.requiredRank})`);

  return {
    ok: true,
    protocolId: envelope.protocolId,
    verdict,
    modelStatus,
    runComplianceStatus,
    modelEstimabilityStatus,
    integrity,
    plannedCount: envelope.plannedRuns.length,
    matchedCompletedCount,
    repairRunCount: repairRunsIncluded.length,
    missingRuns,
    blockDrifts,
    offTargetRuns,
    extraRuns,
    statisticalImpact: {
      baselineRank: baselineAlias.rank,
      requiredRank: reportedAlias.requiredRank,
      reportedRank: reportedAlias.rank,
      fullRank: reportedAlias.fullRank,
      unestimableTerms: reportedAlias.unestimableTerms,
      linearDependencies: reportedAlias.linearDependencies ?? [],
      emptyPlannedBlocks: reportedAlias.emptyLockedBlocks ?? [],
      unplannedBlocks,
      expandedBlockModel: expandedModel ? {
        modelBlocks: expandedModel.modelBlocks,
        rank: expandedModel.rank,
        requiredRank: expandedModel.requiredRank,
        fullRank: expandedModel.fullRank,
        dEfficiency: expandedModel.fullRank ? expandedModel.dEfficiency : null,
        comparableToBaseline: false,
      } : null,
      baselineDEfficiency: baselineAlias.fullRank ? baselineAlias.dEfficiency : null,
      reportedDEfficiency: comparableToBaseline ? reportedAlias.dEfficiency : null,
      inModelDEfficiency: reportedAlias.fullRank ? reportedAlias.dEfficiency : null,
      dEfficiencyComparable: comparableToBaseline,
      dEfficiencyDrop,
      maxPrimaryCorr: reportedAlias.maxPrimaryCorr,
      maxBlockConfounding: reportedAlias.maxBlockConfounding,
      maxMainAlias: reportedAlias.maxMainAlias,
    },
    summary: findings.length
      ? findings.join(" ")
      : "All preregistered runs present in planned blocks with intact SHA-256 commitment and full-rank locked model.",
  };
}

/**
 * Compares point-estimate directions (not statistical replication). Only shared, finite
 * effects above both an absolute floor in response units and a lab-relative floor
 * are assigned a sign. Tolerances are numerical heuristics, not intervals or p-values.
 */
export function compareReplicationEffects(originalEffects = [], replicationEffects = [], options = {}) {
  const finiteNonnegative = (v, fallback) => Number.isFinite(v) && v >= 0 ? v : fallback;
  const absoluteTolerance = finiteNonnegative(options.absoluteTolerance, 1e-6);
  const relativeTolerance = finiteNonnegative(options.relativeTolerance, 1e-6);
  const unique = (effects) => new Map(effects
    .filter((e) => typeof e?.term === "string" && Number.isFinite(e.effect))
    .map((e) => [e.term, e.effect]));
  const origMap = unique(originalEffects);
  const repMap = unique(replicationEffects);
  const pairs = [...origMap].flatMap(([term, effect]) => repMap.has(term)
    ? [{ term, originalEffect: effect, replicationEffect: repMap.get(term) }] : []);
  const tolerance = (key) => Math.max(absoluteTolerance, pairs.reduce(
    (scale, row) => Math.max(scale, Math.abs(row[key])), 0,
  ) * relativeTolerance);
  const originalTolerance = tolerance("originalEffect");
  const replicationTolerance = tolerance("replicationEffect");
  const sign = (effect, threshold) => Math.abs(effect) <= threshold ? 0 : Math.sign(effect);
  let signMatches = 0;
  let signReversals = 0;

  const rows = pairs.map(({ term, originalEffect, replicationEffect }) => {
    const origSign = sign(originalEffect, originalTolerance);
    const repSign = sign(replicationEffect, replicationTolerance);
    const sameSign = origSign === 0 || repSign === 0 ? null : origSign === repSign;
    if (sameSign === true) signMatches += 1;
    if (sameSign === false) signReversals += 1;
    const delta = replicationEffect - originalEffect;
    const ratio = sameSign === null ? null : (replicationEffect / originalEffect);
    return {
      term,
      originalEffect,
      replicationEffect,
      delta: Number.isFinite(delta) ? delta : null,
      ratio: Number.isFinite(ratio) ? ratio : null,
      direction: sameSign === null ? "INCONCLUSIVE" : (sameSign ? "MATCH" : "REVERSAL"),
      sameSign,
    };
  });

  const comparableTerms = signMatches + signReversals;
  let verdict = "INSUFFICIENT_SHARED_TERMS";
  if (rows.length > 0) {
    if (!comparableTerms) verdict = "INCONCLUSIVE_DIRECTIONS";
    else if (signReversals === 0) verdict = "CONSISTENT_DIRECTIONS";
    else if (signMatches > 0) verdict = "PARTIAL_DISAGREEMENT";
    else verdict = "SIGN_REVERSAL";
  }
  return {
    ok: true,
    sharedTerms: rows.length,
    comparableTerms,
    inconclusiveTerms: rows.length - comparableTerms,
    signMatches,
    signReversals,
    tolerance: { absolute: absoluteTolerance, relative: relativeTolerance, original: originalTolerance, replication: replicationTolerance },
    verdict,
    rows,
  };
}

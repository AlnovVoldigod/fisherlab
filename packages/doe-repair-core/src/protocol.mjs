// Isomorphic SHA-256 preregistered protocol commitment, privacy-stripping envelope,
// missing-run / block-drift auditor, and cross-lab replication comparator.

import { roundNum } from "./linalg.mjs";
import { treatmentKey } from "./design.mjs";
import { computeAliasMatrix } from "./analysis.mjs";

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys
    .filter((k) => value[k] !== undefined)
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
  const recomputed = await sha256Hex(canonicalJson(payload));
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
        reason: "Run not present in preregistered design matrix.",
      });
    }
  }

  const missingRuns = [];
  const blockDrifts = [];
  const offTargetRuns = [];
  const repairRunsIncluded = reportedRuns.filter((r) => r.origin === "repair");
  const usableReported = [];

  for (const planned of envelope.plannedRuns) {
    const rep = reportedById.get(planned.runId);
    if (!rep || rep.status === "dropped" || rep.status === "spoiled") {
      missingRuns.push({
        runId: planned.runId,
        plannedBlock: planned.plannedBlock,
        treatment: treatmentKey(planned.plannedLevels, factorCodes),
        reason: !rep
          ? "Silently omitted from reported dataset."
          : `Marked ${rep.status} without completion.`,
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
      const actual = Number(actualLevels[c]);
      if (Math.abs(actual - expected) > 1e-6) {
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

  for (const rr of repairRunsIncluded) {
    if (rr.status !== "spoiled" && rr.status !== "dropped") {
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

  // Evaluate statistical integrity impact under the LOCKED protocol model columns
  // (never silently drop a block column when a whole block goes missing!)
  const plannedBlocks = Array.from(
    new Set(envelope.plannedRuns.map((r) => Number(r.plannedBlock ?? 1))),
  ).sort((a, b) => a - b);
  const lockedBlocks = Array.from(
    new Set([...plannedBlocks, ...usableReported.map((r) => Number(r.block ?? r.plannedBlock ?? 1))]),
  ).sort((a, b) => a - b);

  const baselineAlias = computeAliasMatrix(
    envelope.plannedRuns.map((r) => ({ ...r, block: r.plannedBlock, actualLevels: r.plannedLevels, status: "completed" })),
    factorCodes,
    { includeBlock: "auto", lockedBlocks: plannedBlocks, usePlannedLevels: true },
  );
  const reportedAlias = computeAliasMatrix(usableReported, factorCodes, {
    includeBlock: "auto",
    lockedBlocks,
    usePlannedLevels: false,
  });

  const dEfficiencyDrop = (baselineAlias.fullRank && reportedAlias.fullRank)
    ? roundNum((baselineAlias.dEfficiency ?? 0) - (reportedAlias.dEfficiency ?? 0), 2)
    : null;
  let verdict = "VERIFIED_COMPLETE";
  const findings = [];

  if (missingRuns.length > 0) {
    verdict = "MISSING_RUNS_DETECTED";
    findings.push(`${missingRuns.length} preregistered run(s) missing or dropped (${missingRuns.map((m) => m.runId).join(", ")}).`);
  }
  if (blockDrifts.length > 0) {
    if (verdict === "VERIFIED_COMPLETE") verdict = "BLOCK_DRIFT_DETECTED";
    findings.push(`${blockDrifts.length} run(s) shifted to a different execution block (${blockDrifts.map((b) => `${b.runId}: B${b.plannedBlock}->B${b.actualBlock}`).join(", ")}).`);
  }
  if (offTargetRuns.length > 0) {
    if (verdict === "VERIFIED_COMPLETE") verdict = "DEVIATIONS_FOUND";
    findings.push(`${offTargetRuns.length} run(s) had off-target factor settings.`);
  }
  if (extraRuns.length > 0) {
    if (verdict === "VERIFIED_COMPLETE") verdict = "DEVIATIONS_FOUND";
    findings.push(`${extraRuns.length} unreported extra run(s) found outside preregistration.`);
  }
  if (reportedAlias.emptyLockedBlocks?.length > 0) {
    findings.push(`Entire planned block(s) empty: Block ${reportedAlias.emptyLockedBlocks.join(", ")} (0 active runs).`);
  }
  if (!reportedAlias.fullRank) {
    findings.push(`Locked model rank-deficient (${reportedAlias.rank}/${reportedAlias.requiredRank}): unestimable terms [${reportedAlias.unestimableTerms.join(", ")}].`);
  }
  if (repairRunsIncluded.length > 0) {
    findings.push(`${repairRunsIncluded.length} disclosed repair run(s) appended; post-repair D-efficiency is ${reportedAlias.fullRank ? `${reportedAlias.dEfficiency}%` : "N/A (rank lost)"}.`);
  }

  const matchedCompletedCount = usableReported.length - repairRunsIncluded.length;
  const runComplianceStatus = verdict === "VERIFIED_COMPLETE"
    ? `${matchedCompletedCount}/${envelope.plannedRuns.length} runs match protocol`
    : `${matchedCompletedCount}/${envelope.plannedRuns.length} planned runs matched (${missingRuns.length} missing, ${blockDrifts.length} shifted)`;
  const modelStatus = reportedAlias.fullRank ? "FULL_RANK" : "MODEL_RANK_DEFICIENT";
  const modelEstimabilityStatus = reportedAlias.fullRank
    ? `Full rank (${reportedAlias.rank}/${reportedAlias.requiredRank})`
    : `Model rank-deficient (${reportedAlias.rank}/${reportedAlias.requiredRank} — unestimable: ${reportedAlias.unestimableTerms.join(", ")})`;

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
      emptyPlannedBlocks: reportedAlias.emptyLockedBlocks ?? [],
      baselineDEfficiency: baselineAlias.fullRank ? baselineAlias.dEfficiency : null,
      reportedDEfficiency: reportedAlias.fullRank ? reportedAlias.dEfficiency : null,
      dEfficiencyComparable: reportedAlias.fullRank && baselineAlias.fullRank,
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
 * Compares effect estimates between an original experiment and an independent replication.
 */
export function compareReplicationEffects(originalEffects = [], replicationEffects = []) {
  const repMap = new Map(replicationEffects.map((e) => [e.term, e]));
  const rows = [];
  let signMatches = 0;
  let signReversals = 0;
  let shared = 0;

  for (const orig of originalEffects) {
    const rep = repMap.get(orig.term);
    if (!rep || !Number.isFinite(orig.effect) || !Number.isFinite(rep.effect)) continue;
    shared += 1;
    const origSign = Math.abs(orig.effect) < 1e-6 ? 0 : Math.sign(orig.effect);
    const repSign = Math.abs(rep.effect) < 1e-6 ? 0 : Math.sign(rep.effect);
    const sameSign = origSign === repSign || origSign === 0 || repSign === 0;
    if (sameSign) signMatches += 1;
    else signReversals += 1;

    const delta = rep.effect - orig.effect;
    const relRatio = Math.abs(orig.effect) > 1e-6 ? rep.effect / orig.effect : null;
    rows.push({
      term: orig.term,
      originalEffect: roundNum(orig.effect, 4),
      replicationEffect: roundNum(rep.effect, 4),
      delta: roundNum(delta, 4),
      ratio: relRatio !== null ? roundNum(relRatio, 3) : null,
      sameSign,
    });
  }

  let verdict = "INSUFFICIENT_SHARED_TERMS";
  if (shared > 0) {
    if (signReversals === 0) verdict = "CONSISTENT_DIRECTIONS";
    else if (signReversals < shared) verdict = "PARTIAL_DISAGREEMENT";
    else verdict = "SIGN_REVERSAL";
  }

  return {
    ok: true,
    sharedTerms: shared,
    signMatches,
    signReversals,
    verdict,
    rows,
  };
}

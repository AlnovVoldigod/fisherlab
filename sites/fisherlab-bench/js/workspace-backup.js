// Portable local workspace data. No browser storage, network, auth, or audit receipts.
import { createPublicProtocolEnvelope, generateFactorialPlan, generateReplicationSheet } from "./core/index.mjs";
import { PRESET_CATALOG, buildPresetInstance } from "./bench-presets.js";

const FORMAT = "fisherlab-workspace/1";
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const STATUSES = new Set(["planned", "completed", "spoiled", "dropped"]);
const RECOVERY_KINDS = new Set(["exact_rerun", "d_optimal_rescue", "targeted_foldover"]);
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, limit) => typeof value === "string" && value.length <= limit;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const measurement = (value) => value === null || Number.isFinite(value);

export function serializeWorkspace(store) {
  const seal = store.lockedEnvelope;
  const replication = store.replicationSheet;
  const { title, factors, fractionPower, replicates, blocks, seed } = store.plan;
  return JSON.stringify({
    format: FORMAT,
    presetId: store.presetId,
    custom: store.presetId === "custom" ? { title, factors, fractionPower, replicates, blocks, seed, responseLabel: store.responseLabel } : null,
    runs: store.runs.map((row) => ({
      runId: row.runId, origin: row.origin, blindCode: row.blindCode, plannedBlock: row.plannedBlock,
      plannedLevels: row.plannedLevels, actualLevels: row.actualLevels, block: row.block,
      status: row.status, y: row.y, note: row.note, strategyId: row.strategyId,
    })),
    privateFactorMap: store.privateFactorMap,
    privateHypothesis: store.privateHypothesis,
    repairAvailability: store.repairAvailability,
    seal: seal ? {
      protocolId: seal.protocolId, title: seal.title, createdAt: seal.createdAt, commitmentSha256: seal.commitmentSha256,
    } : null,
    replication: replication?.protocolKey === store.currentProtocolKey() ? {
      mode: replication.mode,
      seed: replication.replicateSeed,
      rows: replication.runs.map(({ runId, blindCode, y }) => ({ runId, blindCode, y })),
    } : null,
  }, null, 2) + "\n";
}

function levels(value, codes, planned = false) {
  return object(value) && Object.keys(value).length === codes.length && codes.every((code) =>
    Object.hasOwn(value, code) && (planned ? (value[code] === -1 || value[code] === 1)
      : Number.isFinite(value[code]) && Math.abs(value[code]) <= 2));
}

function readRun(value, plan, base, index) {
  const codes = plan.factorCodes;
  if (!object(value) || !integer(value.block, 1, 6) || !integer(value.plannedBlock, 1, 6)
    || !STATUSES.has(value.status) || !measurement(value.y) || (value.status === "completed" && value.y === null)
    || !text(value.note, 120) || !levels(value.plannedLevels, codes, true) || !levels(value.actualLevels, codes)) return null;
  const defaults = base ?? {
    runId: "R" + String(index + 1).padStart(2, "0") + "-FIX",
    runOrder: index + 1, stdOrder: null, replicate: 1, origin: "repair",
  };
  if (value.runId !== defaults.runId || value.origin !== defaults.origin) return null;
  if (base && (value.blindCode !== base.blindCode || value.plannedBlock !== base.plannedBlock
    || codes.some((code) => value.plannedLevels[code] !== base.plannedLevels[code]))) return null;
  if (!base && (!/^RESCUE-\d{2,3}$/.test(value.blindCode ?? "") || !RECOVERY_KINDS.has(value.strategyId))) return null;
  return {
    ...defaults,
    blindCode: value.blindCode, plannedBlock: value.plannedBlock,
    plannedLevels: Object.fromEntries(codes.map((code) => [code, value.plannedLevels[code]])),
    actualLevels: Object.fromEntries(codes.map((code) => [code, value.actualLevels[code]])),
    block: value.block, status: value.status, y: value.y, note: value.note,
    ...(!base && { strategyId: value.strategyId }),
  };
}

export async function readWorkspaceBackup(source) {
  const fail = (reason) => ({ ok: false, reason });
  if (typeof source !== "string" || new TextEncoder().encode(source).length > MAX_BACKUP_BYTES) return fail("Choose a FisherLab JSON backup smaller than 2 MB.");
  let data;
  try { data = JSON.parse(source); }
  catch { return fail("This file is not valid JSON."); }
  if (!object(data) || data.format !== FORMAT) return fail("This is not a supported FisherLab workspace backup.");
  let seedWorkspace;
  if (data.presetId === "custom") {
    const cfg = data.custom;
    if (!object(cfg) || !text(cfg.title, 120) || !text(cfg.seed, 120) || !text(cfg.responseLabel, 40)
      || !integer(cfg.factors, 2, 7) || !integer(cfg.fractionPower, 0, 5)
      || !integer(cfg.replicates, 1, 4) || !integer(cfg.blocks, 1, 4)) return fail("The saved custom design settings are invalid.");
    let plan;
    try {
      plan = generateFactorialPlan({
        title: cfg.title, seed: cfg.seed, factors: cfg.factors, fractionPower: cfg.fractionPower,
        replicates: cfg.replicates, blocks: cfg.blocks,
      });
    } catch { return fail("The saved custom design cannot be regenerated."); }
    seedWorkspace = { presetId: "custom", label: plan.title, linkedProtocolId: null, domainTag: "custom-experiment",
      responseLabel: cfg.responseLabel, plan };
  } else if (typeof data.presetId === "string" && Object.hasOwn(PRESET_CATALOG, data.presetId)) {
    seedWorkspace = buildPresetInstance(data.presetId);
  } else {
    return fail("The saved protocol preset is not recognized.");
  }
  const { plan } = seedWorkspace;
  if (!Array.isArray(data.runs) || data.runs.length < plan.runs.length || data.runs.length > 2048) {
    return fail("The backup run count does not match its planned design.");
  }
  const runs = data.runs.map((row, index) => readRun(row, plan, plan.runs[index], index));
  if (runs.some((row) => row === null)) return fail("Saved runs do not match the coded plan or contain invalid data.");
  const ids = new Set(runs.map((row) => row.runId));
  if (ids.size !== runs.length) return fail("The backup contains duplicate run IDs.");
  const factorMap = data.privateFactorMap;
  if (!object(factorMap) || Object.keys(factorMap).length !== plan.factorCodes.length || !text(data.privateHypothesis, 200)
    || !plan.factorCodes.every((code) => {
      const entry = factorMap[code];
      return object(entry) && text(entry.name, 60) && text(entry.low, 120) && text(entry.high, 120);
    })) return fail("The backup has invalid local factor labels or notes.");
  const privateFactorMap = Object.fromEntries(plan.factorCodes.map((code) => {
    const { name, low, high } = factorMap[code];
    return [code, { name, low, high }];
  }));
  if (data.repairAvailability !== null && (!Array.isArray(data.repairAvailability)
    || data.repairAvailability.length > 6 || data.repairAvailability.some((block) => !integer(block, 1, 6))
    || new Set(data.repairAvailability).size !== data.repairAvailability.length)) return fail("The backup has invalid block availability.");
  let lockedEnvelope = null;
  const seal = data.seal;
  try {
    if (seal !== null) {
      if (!object(seal) || !text(seal.protocolId, 32) || !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(seal.protocolId)
        || !text(seal.title, 120) || seal.title.length < 4 || !text(seal.createdAt, 10)
        || !/^\d{4}-\d{2}-\d{2}$/.test(seal.createdAt)
        || !text(seal.commitmentSha256, 64) || !/^[a-f0-9]{64}$/.test(seal.commitmentSha256)) return fail("The local protocol seal metadata is invalid.");
      lockedEnvelope = await createPublicProtocolEnvelope(plan, {
        protocolId: seal.protocolId, publicTitle: seal.title, createdAt: seal.createdAt, domainTag: seedWorkspace.domainTag,
      });
      if (lockedEnvelope.commitmentSha256 !== seal.commitmentSha256) return fail("The saved local seal does not match the coded plan.");
    }
    let replicationSheet = null;
    if (data.replication !== null) {
      const rep = data.replication;
      if (!object(rep) || !["blank", "consistent", "reversal"].includes(rep.mode) || !text(rep.seed, 120)
        || !Array.isArray(rep.rows) || rep.rows.length !== plan.runs.length) return fail("The saved Lab B sheet is invalid.");
      const envelope = lockedEnvelope ?? await createPublicProtocolEnvelope(plan, {
        protocolId: seedWorkspace.linkedProtocolId ?? "FL-" + seedWorkspace.presetId.toUpperCase(),
        publicTitle: plan.title, domainTag: seedWorkspace.domainTag,
      });
      const regenerated = generateReplicationSheet(envelope, rep.seed);
      if (regenerated.runs.some((row, i) => !object(rep.rows[i]) || rep.rows[i].runId !== row.runId
        || rep.rows[i].blindCode !== row.blindCode || !measurement(rep.rows[i].y))) return fail("The saved Lab B order does not match the protocol.");
      replicationSheet = {
        ...regenerated,
        mode: rep.mode,
        sourcePresetId: seedWorkspace.presetId,
        sourceTitle: seedWorkspace.label,
        runs: regenerated.runs.map((row, i) => ({
          ...row, y: rep.rows[i].y, status: rep.rows[i].y === null ? "planned" : "completed",
        })),
      };
    }
    return { ok: true, workspace: {
      ...seedWorkspace, runs, privateFactorMap, privateHypothesis: data.privateHypothesis,
      repairAvailability: data.repairAvailability, lockedEnvelope, replicationSheet,
    } };
  } catch {
    return fail("The coded protocol or Lab B sheet could not be restored on this browser.");
  }
}

// Stateful browser-local DoE bench store (zero DOM dependencies).
// Enforces strict sly_data privacy: secret factor labels & hypotheses never enter public envelopes.

import {
  generateFactorialPlan,
  STANDARD_FRACTIONS,
  analyzeExperiment,
  diagnoseRunSheet,
  proposeRepairStrategies,
  applyRepairStrategy,
  createPublicProtocolEnvelope,
  verifyProtocolIntegrity,
  generateReplicationSheet,
  compareReplicationEffects,
} from "./core/index.mjs";
import { PRESET_CATALOG, buildPresetInstance, presetIds } from "./bench-presets.js";

function parseMeasurement(value) {
  if (value === null || (typeof value === "string" && value.trim() === "")) return null;
  if (typeof value !== "number" && typeof value !== "string") return NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

const SHORT_LABEL_STOPWORDS = new Set([
  "an", "as", "at", "by", "do", "go", "if", "in", "is", "it", "no", "of", "on", "or", "so", "to", "up", "vs",
  "the", "and", "for", "are", "but", "not", "you", "all", "any", "can", "had", "her", "was", "one", "our", "out",
  "day", "get", "has", "him", "his", "how", "man", "new", "now", "old", "see", "two", "way", "who", "use", "via",
  "low", "high", "run", "runs", "blk", "res", "rep", "doe", "llm", "fit", "row", "set", "lab", "try", "raw",
  "test", "plan", "eval", "seed", "step", "mode", "data", "rate", "time", "temp", "heat", "size", "load", "part", "line",
]);

const HYPOTHESIS_GENERIC_WORDS = new Set([
  ...SHORT_LABEL_STOPWORDS,
  "local", "browser", "only", "hypothesis", "never", "transmitted", "protocol", "factorial", "fractional",
  "blocked", "block", "blocks", "benchmark", "screening", "resolution", "experiment", "experimental", "anonymous",
  "factor", "factors", "replicated", "replicate", "measurement", "process", "pilot", "scenario", "whether",
  "without", "target", "exact", "query", "defining", "relation", "dataset", "study", "trial", "design",
  "structured", "schema", "temperature", "prompt", "format", "model", "reliability", "yield", "strength",
  "check", "checks", "using", "across", "level", "levels", "effect", "effects", "response", "outcomes",
]);

// IDs the Registry already holds. Sealing one of them is allowed only for that exact plan and title.
const LEDGER_PRESETS = new Map(Object.values(PRESET_CATALOG)
  .filter((p) => p.linkedProtocolId).map((p) => [p.linkedProtocolId, p]));

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWordBoundaryMatch(haystack, needle) {
  if (!needle) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:[^a-z0-9]|$)`, "i");
  return re.test(haystack);
}

export class BenchStore {
  constructor() {
    this.benchVersion = 1;
    this.viewMode = "run_sheet"; // "run_sheet" | "repair_comparison"
    this.undoStack = [];
    this.lockedEnvelope = null;
    this.lastSealReceipt = null;
    this.lastRepairProposal = null;
    this.replicationSheet = null;
    this.replicationComparison = null;
    this.replicationRequest = 0;
    this.loadPreset("coffee_blocked", { resetVersion: true });
  }

  createCustomDesign(args = {}) {
    const factors = Number(args.factors ?? 4);
    const fractionPower = Number(args.fractionPower ?? 1);
    const blocks = Number(args.blocks ?? 1);
    const replicates = Number(args.replicates ?? 1);
    const seed = String(args.seed ?? `custom-${Date.now().toString(36)}`).trim().slice(0, 120);
    const title = String(args.title ?? `Custom 2^(${factors}-${fractionPower}) Experiment`).trim().slice(0, 120);

    if (!Number.isInteger(factors) || factors < 2 || factors > 7) {
      return { ok: false, field: "factors", reason: "factors must be an integer between 2 and 7." };
    }
    if (!Number.isInteger(fractionPower) || fractionPower < 0 || factors - fractionPower < 2) {
      return { ok: false, field: "fractionPower", reason: `fractionPower ${fractionPower} is invalid for ${factors} factors.` };
    }
    if (fractionPower > 0 && !STANDARD_FRACTIONS[`${factors}-${fractionPower}`]) {
      return { ok: false, field: "fractionPower", reason: `Unsupported fractional design 2^(${factors}-${fractionPower}).` };
    }
    if (!Number.isInteger(blocks) || blocks < 1 || blocks > 4) {
      return { ok: false, field: "blocks", reason: "blocks must be an integer between 1 and 4." };
    }

    let plan;
    try {
      plan = generateFactorialPlan({ title, factors, fractionPower, replicates, blocks, seed });
    } catch (err) {
      return { ok: false, field: "blocks", reason: String(err?.message || err) };
    }
    this._pushUndo(true);
    const privateLabels = Array.isArray(args.privateLabels) ? args.privateLabels : [];
    const privateFactorMap = {};
    plan.factorCodes.forEach((code, idx) => {
      privateFactorMap[code] = {
        name: String(privateLabels[idx] || `Local Factor ${code}`).slice(0, 60),
        low: "Low (-1)",
        high: "High (+1)",
      };
    });

    this.presetId = "custom";
    this.label = title;
    this.linkedProtocolId = null;
    this.domainTag = "custom-experiment";
    this.responseLabel = String(args.responseLabel ?? "Measured Response (y)").slice(0, 40);
    this.plan = plan;
    this.runs = plan.runs.map((r) => ({
      ...r,
      plannedLevels: { ...r.plannedLevels },
      actualLevels: { ...r.actualLevels },
      status: "planned",
      y: null,
    }));
    this.privateFactorMap = privateFactorMap;
    this.privateHypothesis = String(args.privateHypothesis ?? "Local browser-only hypothesis (never transmitted).").slice(0, 200);
    this.viewMode = "run_sheet";
    this.lockedEnvelope = null;
    this.lastSealReceipt = null;
    this.lastRepairProposal = null;
    this.replicationSheet = null;
    this.replicationComparison = null;
    this.replicationRequest += 1;
    this.repairAvailability = null;
    this.benchVersion += 1;

    return {
      ok: true,
      designFamily: this.plan.designFamily,
      definingRelation: this.plan.definingRelation,
      resolution: this.plan.resolution,
      plannedRunCount: this.plan.runs.length,
      benchVersion: this.benchVersion,
      diagnosis: this.diagnose(),
    };
  }

  currentProtocolKey() {
    const id = this.lockedEnvelope?.protocolId ?? this.linkedProtocolId ?? "UNREGISTERED";
    const plan = this.plan;
    return JSON.stringify([this.presetId, id, plan.title, plan.seed, plan.factors, plan.fractionPower,
      plan.replicates, plan.blocks, plan.generators, this.lockedEnvelope?.commitmentSha256 ?? null]);
  }

  async prepareReplicationSheet(seed = "independent-lab-b", mode = "blank") {
    seed = String(seed).slice(0, 120);
    const protocolKey = this.currentProtocolKey();
    const request = (this.replicationRequest ?? 0) + 1;
    this.replicationRequest = request;
    const sheet = await this.exportReplicationSheet(seed);
    if (request !== this.replicationRequest || protocolKey !== this.currentProtocolKey()) {
      return { ok: false, reason: "The active protocol or replication request changed while preparing the sheet." };
    }
    const origAnalysis = this.analyze({ include2FI: false });
    const baseIntercept = origAnalysis.ok ? origAnalysis.intercept : 20;
    const origMap = new Map((origAnalysis.ok ? origAnalysis.anova : []).map((r) => [r.term, r.effectEstimate ?? r.effect]));

    // Optional deterministic Lab B synthetic measurements so judges can test consistent vs failed replication in 1 click
    const runs = sheet.runs.map((r, idx) => {
      let y = null;
      let status = "planned";
      if (mode === "consistent" || mode === "reversal") {
        let val = baseIntercept + 0.4; // slight lab baseline offset
        for (const c of sheet.factorCodes) {
          const eff = origMap.get(c) ?? 0;
          const mult = mode === "reversal" && c === sheet.factorCodes[0] ? -0.85 : 0.92;
          val += 0.5 * eff * mult * Number(r.plannedLevels[c]);
        }
        // Small deterministic measurement noise
        const noise = ((idx % 3) - 1) * 0.14;
        y = Number((val + noise).toFixed(2));
        status = "completed";
      }
      return { ...r, y, status };
    });

    this._pushUndo(true);
    this.replicationSheet = {
      ...sheet,
      runs,
      protocolKey,
      mode,
      sourceBenchVersion: this.benchVersion,
      sourcePresetId: this.presetId,
      sourceTitle: this.label,
    };
    this.recomputeReplicationComparison();
    return {
      ok: true,
      sheet: this.replicationSheet,
      comparison: this.replicationComparison,
    };
  }

  updateReplicationOutcome(runId, yVal) {
    const value = parseMeasurement(yVal);
    if (Number.isNaN(value)) return { ok: false, reason: "Lab B measurement must be a finite number or blank." };
    if (!this.replicationSheet || this.replicationSheet.protocolKey !== this.currentProtocolKey()) {
      return { ok: false, reason: "No replication sheet generated for this protocol yet." };
    }
    const r = this.replicationSheet.runs.find((x) => x.runId === runId);
    if (!r) return { ok: false, reason: `Run ${runId} not found in replication sheet.` };
    if (r.y === value) return { ok: true, comparison: this.replicationComparison };
    this._pushUndo(true);
    r.y = value;
    r.status = value !== null ? "completed" : "planned";
    this.recomputeReplicationComparison();
    return { ok: true, comparison: this.replicationComparison };
  }

  recomputeReplicationComparison() {
    if (!this.replicationSheet || this.replicationSheet.protocolKey !== this.currentProtocolKey()) {
      this.replicationSheet = null;
      this.replicationComparison = null;
      return null;
    }
    const orig = this.analyze({ include2FI: false });
    const rep = analyzeExperiment(this.replicationSheet.runs, this.replicationSheet.factorCodes, {
      includeBlock: "auto",
      include2FI: false,
    });
    const originalBenchVersion = this.benchVersion;
    if (!orig.ok || !rep.ok) {
      this.replicationComparison = {
        ok: false,
        originalBenchVersion,
        reason: [!orig.ok && ("Original: " + orig.reason), !rep.ok && ("Lab B: " + rep.reason)]
          .filter(Boolean).join(" "),
      };
      return this.replicationComparison;
    }
    const mainEffects = (fit) => fit.anova.filter((r) => r.kind === "main")
      .map((r) => ({ term: r.term, effect: r.effectEstimate ?? r.effect }));
    this.replicationComparison = {
      ...compareReplicationEffects(mainEffects(orig), mainEffects(rep)),
      originalBenchVersion,
    };
    return this.replicationComparison;
  }

  _snapshot(includeReplication = false) {
    return {
      presetId: this.presetId,
      label: this.label,
      linkedProtocolId: this.linkedProtocolId,
      domainTag: this.domainTag,
      responseLabel: this.responseLabel,
      plan: structuredClone(this.plan),
      runs: this.runs.map((r) => ({
        ...r,
        plannedLevels: { ...r.plannedLevels },
        actualLevels: { ...r.actualLevels },
      })),
      privateFactorMap: structuredClone(this.privateFactorMap),
      privateHypothesis: this.privateHypothesis,
      lockedEnvelope: this.lockedEnvelope ? structuredClone(this.lockedEnvelope) : null,
      lastSealReceipt: this.lastSealReceipt ? structuredClone(this.lastSealReceipt) : null,
      viewMode: this.viewMode,
      repairAvailability: this.repairAvailability?.slice() ?? null,
      ...(includeReplication && { replicationSheet: structuredClone(this.replicationSheet) }),
    };
  }

  _pushUndo(includeReplication = false) {
    this.undoStack.push(this._snapshot(includeReplication));
    if (this.undoStack.length > 20) this.undoStack.shift();
  }

  loadPreset(presetId, options = {}) {
    if (typeof presetId !== "string" || !Object.hasOwn(PRESET_CATALOG, presetId)) {
      return {
        ok: false,
        field: "presetId",
        reason: `Unknown preset "${presetId}". Choose one of: ${presetIds().join(", ")}.`,
      };
    }
    if (!options.resetVersion) {
      this._pushUndo(true);
      this.benchVersion += 1;
    }
    const inst = buildPresetInstance(presetId);
    this.presetId = inst.presetId;
    this.label = inst.label;
    this.linkedProtocolId = inst.linkedProtocolId;
    this.domainTag = inst.domainTag;
    this.responseLabel = inst.responseLabel;
    this.plan = inst.plan;
    this.runs = inst.runs;
    this.privateFactorMap = inst.privateFactorMap;
    this.privateHypothesis = inst.privateHypothesis;
    this.viewMode = "run_sheet";
    this.lastRepairProposal = null;
    this.lockedEnvelope = null;
    this.lastSealReceipt = null;
    this.replicationSheet = null;
    this.replicationComparison = null;
    this.replicationRequest += 1;
    this.repairAvailability = null;
    return {
      ok: true,
      presetId: this.presetId,
      label: this.label,
      designFamily: this.plan.designFamily,
      definingRelation: this.plan.definingRelation,
      plannedRunCount: this.plan.runs.length,
      benchVersion: this.benchVersion,
      diagnosis: this.diagnose(),
    };
  }

  diagnose() {
    return diagnoseRunSheet(this.plan, this.runs);
  }

  restoreWorkspace(workspace) {
    // The decoder validates the original coded plan, all rows, and any local
    // seal before this atomic replacement. A fresh bench revision invalidates
    // peer consent; opening a backup neither registers nor calls a peer.
    this._pushUndo(true);
    const {
      presetId, label, linkedProtocolId, domainTag, responseLabel, plan, runs,
      privateFactorMap, privateHypothesis, repairAvailability, lockedEnvelope, replicationSheet,
    } = workspace;
    Object.assign(this, {
      presetId, label, linkedProtocolId, domainTag, responseLabel, plan, runs,
      privateFactorMap, privateHypothesis, repairAvailability, lockedEnvelope,
    });
    this.lastSealReceipt = null;
    this.lastRepairProposal = null;
    this.replicationRequest += 1;
    this.viewMode = "run_sheet";
    this.benchVersion += 1;
    this.replicationSheet = replicationSheet ? { ...replicationSheet, protocolKey: this.currentProtocolKey() } : null;
    this.recomputeReplicationComparison();
  }

  analyze(options = {}) {
    const use3FI = options.include3FI ?? false;
    const use2FI = options.include2FI ?? (this.plan.factors <= 3 ? undefined : false);
    const useBlock = options.includeBlock ?? "auto";
    const plannedBlocks = Array.from(new Set(this.plan.runs.map((r) => Number(r.plannedBlock ?? 1)))).sort((a, b) => a - b);
    return analyzeExperiment(this.runs, this.plan.factorCodes, {
      includeBlock: useBlock,
      lockedBlocks: plannedBlocks,
      strictLockedBlocks: true,
      include2FI: use2FI,
      include3FI: use3FI,
    });
  }

  markRunEvent(args = {}) {
    const runId = String(args.runId ?? "").trim().toUpperCase();
    const idx = this.runs.findIndex((r) => r.runId === runId);
    if (idx === -1) {
      return {
        ok: false,
        field: "runId",
        reason: `Run "${runId}" was not found. Active run IDs: ${this.runs.map((r) => r.runId).join(", ")}.`,
      };
    }

    const allowedStatuses = new Set(["planned", "completed", "spoiled", "dropped"]);
    if (args.status !== undefined && !allowedStatuses.has(args.status)) {
      return {
        ok: false,
        field: "status",
        reason: `Status must be one of: planned, completed, spoiled, dropped.`,
      };
    }

    if (args.block !== undefined) {
      const b = Number(args.block);
      if (!Number.isInteger(b) || b < 1 || b > 6) {
        return {
          ok: false,
          field: "block",
          reason: "block must be an integer between 1 and 6.",
        };
      }
    }

    const parsedY = args.y === undefined ? undefined : parseMeasurement(args.y);
    if (Number.isNaN(parsedY)) {
      return {
        ok: false,
        field: "y",
        reason: "y must be a finite numeric measurement.",
      };
    }

    const run = {
      ...this.runs[idx],
      plannedLevels: { ...this.runs[idx].plannedLevels },
      actualLevels: { ...this.runs[idx].actualLevels },
    };

    if (args.status !== undefined) run.status = args.status;
    if (args.block !== undefined) run.block = Number(args.block);
    if (parsedY !== undefined) run.y = parsedY;
    if (run.status === "completed" && !Number.isFinite(parseMeasurement(run.y))) {
      run.y = null;
      run.status = "planned";
    }
    if (args.status === undefined && run.status === "planned" && Number.isFinite(parsedY)) run.status = "completed";
    if (args.note !== undefined) run.note = String(args.note).slice(0, 120);
    if (args.offTargetFactor && args.offTargetValue !== undefined) {
      const code = String(args.offTargetFactor).trim().toUpperCase();
      const val = Number(args.offTargetValue);
      if (!this.plan.factorCodes.includes(code) || !Number.isFinite(val) || val < -2 || val > 2) {
        return {
          ok: false,
          field: "offTargetFactor",
          reason: `offTargetFactor must be one of [${this.plan.factorCodes.join(", ")}] with value between -2 and 2.`,
        };
      }
      run.actualLevels[code] = val;
    }

    const original = this.runs[idx];
    if (run.y === original.y && run.block === original.block && run.status === original.status && run.note === original.note
      && this.plan.factorCodes.every((code) => run.actualLevels[code] === original.actualLevels[code])) {
      return { ok: true, updatedRun: original, benchVersion: this.benchVersion, diagnosis: this.diagnose(),
        recommendedRepairId: this.lastRepairProposal?.recommendedId ?? null };
    }
    this._pushUndo();
    this.runs[idx] = run;
    this.benchVersion += 1;
    this.recomputeReplicationComparison();
    this.lastRepairProposal = this.computeRepairProposal();
    return {
      ok: true,
      updatedRun: run,
      benchVersion: this.benchVersion,
      diagnosis: this.lastRepairProposal.diagnosis,
      recommendedRepairId: this.lastRepairProposal.recommendedId,
    };
  }

  plannedBlockLossTargets(block) {
    const plannedIds = new Set(this.plan.runs.filter((run) => run.plannedBlock === block).map((run) => run.runId));
    return this.runs.filter((run) => plannedIds.has(run.runId) && !["spoiled", "dropped"].includes(run.status));
  }

  simulatePlannedBlockLoss(block) {
    const targets = this.plannedBlockLossTargets(block);
    if (targets.length === 0) return { ok: false, reason: "No active planned runs in that block." };
    const ids = new Set(targets.map((run) => run.runId));
    this._pushUndo();
    this.runs = this.runs.map((run) => ids.has(run.runId)
      ? { ...run, status: "spoiled", note: "Entire planned block lost" }
      : run);
    this.benchVersion += 1;
    this.recomputeReplicationComparison();
    this.lastRepairProposal = this.computeRepairProposal();
    return { ok: true, spoiledRunIds: Array.from(ids), diagnosis: this.lastRepairProposal.diagnosis };
  }

  simulateCrisis() {
    this._pushUndo();
    if (this.runs.length >= 7) {
      this.runs[2] = { ...this.runs[2], status: "spoiled", note: "Mid-run equipment fault" };
      const r7 = this.runs[6];
      const nextBlock = r7.plannedBlock === 1 ? 2 : 1;
      this.runs[6] = { ...r7, block: nextBlock, note: `Shifted to Block ${nextBlock}` };
    } else if (this.runs.length >= 2) {
      this.runs[1] = { ...this.runs[1], status: "spoiled", note: "Mid-run fault" };
    }
    this.benchVersion += 1;
    this.recomputeReplicationComparison();
    this.lastRepairProposal = this.computeRepairProposal();
    return {
      ok: true,
      benchVersion: this.benchVersion,
      diagnosis: this.lastRepairProposal.diagnosis,
      proposal: this.lastRepairProposal,
    };
  }

  computeRepairProposal(options = {}) {
    return proposeRepairStrategies(this.plan, this.runs, {
      repairBlock: options.repairBlock,
      availableBlocks: options.availableBlocks ?? this.repairAvailability ?? undefined,
    });
  }

  setRepairBlockAvailability(blocks) {
    this.repairAvailability = blocks === null ? null : [...new Set(blocks)];
    this.lastRepairProposal = this.computeRepairProposal();
    return this.lastRepairProposal;
  }

  proposeRepairs(options = {}) {
    const proposal = this.computeRepairProposal(options);
    this.lastRepairProposal = proposal;
    return {
      ok: true,
      benchVersion: this.benchVersion,
      ...proposal,
    };
  }

  applyRepair(args = {}) {
    const proposal = this.lastRepairProposal ?? this.computeRepairProposal();
    if (!proposal.recommendedId) {
      return { ok: false, field: "strategyId", reason: "No available repair restores full rank. The run sheet was not changed." };
    }
    const wantedId = String(args.strategyId ?? proposal.recommendedId).trim();
    const strategy = proposal.strategies.find((s) => s.id === wantedId);
    if (!strategy) {
      return {
        ok: false,
        field: "strategyId",
        reason: `Strategy "${wantedId}" is not available. Choose one of: ${proposal.strategies.map((s) => s.id).join(", ")}.`,
      };
    }
    if (!strategy.restoresFullRank) {
      return { ok: false, field: "strategyId", reason: "This repair cannot restore full rank. The run sheet was not changed." };
    }
    this._pushUndo();
    this.runs = applyRepairStrategy(this.runs, strategy);
    this.benchVersion += 1;
    this.recomputeReplicationComparison();
    this.viewMode = "run_sheet";
    const postDiagnosis = this.diagnose();
    this.lastRepairProposal = this.computeRepairProposal();
    return {
      ok: true,
      appliedStrategyId: strategy.id,
      appliedStrategyName: strategy.name,
      runsAdded: strategy.runsToAdd,
      benchVersion: this.benchVersion,
      postDiagnosis,
    };
  }

  undoLastChange() {
    if (this.undoStack.length === 0) {
      return { ok: false, reason: "Nothing to undo on the current bench." };
    }
    const prev = this.undoStack.pop();
    this.presetId = prev.presetId;
    this.label = prev.label;
    this.linkedProtocolId = prev.linkedProtocolId;
    this.domainTag = prev.domainTag;
    this.responseLabel = prev.responseLabel;
    this.plan = prev.plan;
    this.runs = prev.runs;
    this.privateFactorMap = prev.privateFactorMap;
    this.privateHypothesis = prev.privateHypothesis;
    this.lockedEnvelope = prev.lockedEnvelope;
    this.lastSealReceipt = prev.lastSealReceipt;
    this.viewMode = prev.viewMode;
    this.repairAvailability = prev.repairAvailability;
    this.benchVersion += 1;
    this.replicationRequest += 1;
    if (Object.hasOwn(prev, "replicationSheet")) this.replicationSheet = prev.replicationSheet;
    // Recompute ALL derived diagnostics & repair proposals strictly from the restored runs matrix
    this.lastRepairProposal = this.computeRepairProposal();
    this.recomputeReplicationComparison();
    return {
      ok: true,
      benchVersion: this.benchVersion,
      undoRemaining: this.undoStack.length,
      diagnosis: this.lastRepairProposal.diagnosis,
      proposal: this.lastRepairProposal,
    };
  }

  setViewMode(mode) {
    if (mode !== "run_sheet" && mode !== "repair_comparison") {
      return {
        ok: false,
        field: "mode",
        reason: `mode must be "run_sheet" or "repair_comparison".`,
      };
    }
    this.viewMode = mode;
    if (mode === "repair_comparison") {
      this.lastRepairProposal = this.computeRepairProposal();
    }
    return {
      ok: true,
      viewMode: this.viewMode,
      proposal: mode === "repair_comparison" ? this.lastRepairProposal : null,
    };
  }

  updatePrivateFactor(code, name, hypothesis) {
    if (code && this.privateFactorMap[code]) {
      this.privateFactorMap[code] = { ...this.privateFactorMap[code], name: String(name || code).slice(0, 60) };
    }
    if (hypothesis !== undefined) {
      this.privateHypothesis = String(hypothesis).slice(0, 200);
    }
  }

  /**
   * Generates an anonymous peer audit summary (<140 chars) strictly excluding sly_data labels.
   */
  /** Every row on the sheet as the Registry needs it: coded settings and status, never y or names. */
  buildRunReport() {
    return this.runs.map((r) => ({
      runId: r.runId,
      block: Number(r.block),
      status: r.status === "completed" && !Number.isFinite(parseMeasurement(r.y)) ? "planned" : r.status,
      levels: this.plan.factorCodes.map((c) => Number(r.actualLevels[c])),
      origin: r.origin === "repair" ? "repair" : "planned",
    }));
  }

  /** The sealed plan, or the plan exactly as the Registry ledger committed it. Null when neither exists. */
  async currentProtocolEnvelope() {
    if (this.lockedEnvelope) return structuredClone(this.lockedEnvelope);
    const registered = LEDGER_PRESETS.get(this.linkedProtocolId);
    if (!registered) return null;
    return createPublicProtocolEnvelope(this.plan, {
      protocolId: this.linkedProtocolId,
      publicTitle: this.plan.title,
      domainTag: this.domainTag,
      createdAt: registered.registeredOn,
    });
  }

  buildAnonymousAuditSummary() {
    const diag = this.diagnose();
    const rawId = this.lockedEnvelope?.protocolId ?? this.linkedProtocolId ?? null;
    const isRegistered = Boolean(rawId && rawId !== "UNREGISTERED");
    const protoId = isRegistered ? rawId : "UNREGISTERED";
    const dropped = diag.spoiledRunIds;
    const shifted = this.runs
      .filter((r) => r.status !== "spoiled" && r.status !== "dropped" && r.origin === "planned" && Number(r.block) !== Number(r.plannedBlock))
      .map((r) => ({ runId: r.runId, actualBlock: Number(r.block) }));
    const offTarget = diag.offTargetRunIds;
    const unmeasured = this.buildRunReport()
      .filter((r) => r.origin === "planned" && r.status === "planned").map((r) => r.runId);

    let requestPreview;
    if (!isRegistered) {
      requestPreview = "UNREGISTERED protocol — audit blocked (fail-closed) until sealed/registered with an exact Protocol ID.";
    } else {
      const parts = [`Audit ${protoId}`];
      if (dropped.length) parts.push(`dropped ${dropped.join(",")}`);
      if (shifted.length) parts.push(`shifted ${shifted.map((s) => `${s.runId}->B${s.actualBlock}`).join(",")}`);
      if (offTarget.length) parts.push(`off-target ${offTarget.join(",")}`);
      if (unmeasured.length) parts.push(`${unmeasured.length} run(s) not measured yet`);
      if (parts.length === 1) parts.push("all planned runs measured as planned");
      requestPreview = parts.join(": ").slice(0, 138);
    }

    return {
      isRegistered,
      protocolId: protoId,
      droppedRunIds: dropped,
      shiftedRuns: shifted,
      offTargetRunIds: offTarget,
      unmeasuredRunIds: unmeasured,
      planSource: !isRegistered ? null : (LEDGER_PRESETS.has(protoId) ? "ledger" : "supplied"),
      anonymousFactorCodes: [...this.plan.factorCodes],
      // This metadata is also exposed in the assistant's current state.
      // Send only field descriptors, never the stripped values themselves.
      privateFieldsStripped: [...Object.keys(this.privateFactorMap), "privateHypothesis"],
      requestPreview,
    };
  }

  checkSealPreregistration(args = {}) {
    const expectedVersion = Number(args.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== this.benchVersion) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `Bench version mismatch (expected ${this.benchVersion}, got ${args.expectedVersion}). Call get_bench_state first in the same turn and pass the current benchVersion.`,
      };
    }
    const protocolId = String(args.protocolId ?? this.linkedProtocolId ?? `FL-${this.presetId.toUpperCase().slice(0, 10)}`).trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(protocolId)) {
      return {
        ok: false,
        field: "protocolId",
        reason: "protocolId must be 3 to 32 uppercase letters, digits, hyphens, or underscores.",
      };
    }
    // One ID, one commitment. The registered plan keeps its registered title, so re-sealing it matches the
    // ledger; any other plan must use a new ID, or it would be audited as that protocol.
    const ledger = LEDGER_PRESETS.get(protocolId);
    if (ledger && this.linkedProtocolId !== protocolId) {
      return {
        ok: false,
        field: "protocolId",
        reason: `${protocolId} is already registered for a different plan. Choose a new protocol ID for this one.`,
      };
    }
    const publicTitle = ledger ? this.plan.title : String(args.publicTitle ?? this.plan.title).trim();
    if (publicTitle.length < 4 || publicTitle.length > 120) {
      return {
        ok: false,
        field: "publicTitle",
        reason: "publicTitle must be between 4 and 120 characters.",
      };
    }
    // SEC-08: Guard against leaking private factor names (including 2-4 char codes via word boundaries)
    // or distinctive tokens from privateHypothesis into publicTitle.
    const lowerTitle = publicTitle.toLowerCase();
    const baselineTitleLower = String(this.plan?.title ?? "").toLowerCase();
    const baselinePublicWords = new Set([
      ...(baselineTitleLower.match(/[a-z0-9]+/g) || []),
      ...(baselineTitleLower.match(/[a-z][a-z0-9_-]{1,}/g) || []),
    ]);
    for (const info of Object.values(this.privateFactorMap)) {
      const secret = String(info?.name ?? "").trim().toLowerCase();
      if (!secret || /^[a-h]$/.test(secret) || /^local factor [a-h]$/.test(secret)) continue;
      if (secret.length >= 5) {
        if (lowerTitle.includes(secret)) {
          return {
            ok: false,
            field: "publicTitle",
            reason: "Privacy guard blocked sealing: the public title includes a private factor label. Use anonymous factor codes instead.",
          };
        }
        // Also check distinctive >=2-char non-stopword chemical/code tokens inside a multi-word factor label
        const labelTokens = secret.match(/[a-z0-9#_-]{2,}/g) || [];
        for (const tok of labelTokens) {
          if (/^\d+$/.test(tok) || /^[a-h]$/.test(tok) || SHORT_LABEL_STOPWORDS.has(tok) || HYPOTHESIS_GENERIC_WORDS.has(tok)) continue;
          if (tok.length <= 4) {
            if (hasWordBoundaryMatch(publicTitle, tok)) {
              return {
                ok: false,
                field: "publicTitle",
                reason: "Privacy guard blocked sealing: the public title includes a private factor code. Use anonymous factor codes instead.",
              };
            }
          } else if (!baselinePublicWords.has(tok) && hasWordBoundaryMatch(publicTitle, tok)) {
            // SEC-08: distinctive 5+ char word inside a multi-word private label (e.g. "Palladium" in "Palladium loading").
            return {
              ok: false,
              field: "publicTitle",
              reason: "Privacy guard blocked sealing: the public title includes a distinctive word from a private factor label. Use anonymous factor codes instead.",
            };
          }
        }
      } else if (secret.length >= 2 && !/^\d+$/.test(secret) && !SHORT_LABEL_STOPWORDS.has(secret)) {
        if (hasWordBoundaryMatch(publicTitle, secret)) {
          return {
            ok: false,
            field: "publicTitle",
            reason: "Privacy guard blocked sealing: the public title includes a short private factor label. Use anonymous factor codes instead.",
          };
        }
      }
    }
    const privateNote = this.privateHypothesis.trim().toLowerCase();
    const isDefaultNote = privateNote === "local browser-only hypothesis (never transmitted).";
    if (!isDefaultNote) {
      if (privateNote.length >= 6 && lowerTitle.includes(privateNote)) {
        return {
          ok: false,
          field: "publicTitle",
          reason: "Privacy guard blocked sealing: the public title includes the private note. Choose an anonymous title.",
        };
      }
      const noteTokens = privateNote.match(/[a-z][a-z0-9_-]{1,}/g) || [];
      for (const tok of noteTokens) {
        if (baselinePublicWords.has(tok) || HYPOTHESIS_GENERIC_WORDS.has(tok)) continue;
        const isShortCode = tok.length >= 3 && tok.length <= 4 && (/\d/.test(tok) || !SHORT_LABEL_STOPWORDS.has(tok));
        const isLongSecretWord = tok.length >= 5;
        if ((isShortCode || isLongSecretWord) && hasWordBoundaryMatch(publicTitle, tok)) {
          return {
            ok: false,
            field: "publicTitle",
            reason: "Privacy guard blocked sealing: the public title includes a confidential term from the private hypothesis note. Choose an anonymous title.",
          };
        }
      }
    }

    return {
      ok: true,
      normalized: {
        protocolId,
        publicTitle,
        designFamily: this.plan.designFamily,
        definingRelation: this.plan.definingRelation,
        plannedRunCount: this.plan.runs.length,
        blocks: this.plan.blocks,
      },
    };
  }

  async sealPreregistration(args = {}) {
    const check = this.checkSealPreregistration(args);
    if (!check.ok) return check;

    const envelope = await createPublicProtocolEnvelope(this.plan, {
      protocolId: check.normalized.protocolId,
      publicTitle: check.normalized.publicTitle,
      domainTag: this.domainTag,
      // Re-sealing a registered preset reproduces the ledger's own commitment.
      createdAt: LEDGER_PRESETS.get(check.normalized.protocolId)?.registeredOn,
    });
    const verified = await verifyProtocolIntegrity(envelope);
    this.lockedEnvelope = envelope;
    this.benchVersion += 1;
    this.recomputeReplicationComparison();
    const receipt = {
      ok: true,
      protocolId: envelope.protocolId,
      publicTitle: envelope.title,
      designFamily: envelope.designFamily,
      definingRelation: envelope.definingRelation,
      plannedRunCount: envelope.plannedRuns.length,
      commitmentSha256: envelope.commitmentSha256,
      integrityVerified: verified.valid,
      benchVersion: this.benchVersion,
      sealedAt: envelope.createdAt,
      privacyNote: "Private factor names and hypothesis stayed in local browser sly_data.",
    };
    this.lastSealReceipt = receipt;
    return receipt;
  }

  async exportReplicationSheet(seed = "replication-lab-b") {
    const env = this.lockedEnvelope ?? await createPublicProtocolEnvelope(this.plan, {
      protocolId: this.linkedProtocolId ?? `FL-${this.presetId.toUpperCase()}`,
      publicTitle: this.plan.title,
      domainTag: this.domainTag,
    });
    return generateReplicationSheet(env, seed);
  }
}

// Pure data & cryptographic protocol store for FisherLab Protocol Registry (Origin B).
// Zero DOM dependencies so both the main page and bridge/bridge-actions.js share one source of truth.

import {
  generateFactorialPlan,
  generateReplicationSheet,
  createPublicProtocolEnvelope,
  verifyProtocolIntegrity,
  auditExecutionAgainstProtocol,
  compareReplicationEffects,
  STANDARD_FRACTIONS,
} from "./core/index.mjs";

const STORAGE_KEY = "fisherlab_protocol_registry_v1";
const PROTOCOL_ID_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * SEC-05: Strict structural & Web Crypto SHA-256 verification for locked protocol records
 * deserialized from browser localStorage. Rejects malformed, prototype-polluted, or tampered records.
 */
export async function sanitizeStoredLockedProtocol(item) {
  if (!isPlainObject(item)) return null;
  if (item.schemaVersion !== "fisherlab-protocol/1") return null;
  if (typeof item.protocolId !== "string" || !PROTOCOL_ID_RE.test(item.protocolId)) return null;
  if (typeof item.title !== "string" || item.title.length < 4 || item.title.length > 120) return null;
  if (typeof item.domainTag !== "string" || item.domainTag.length < 1 || item.domainTag.length > 60) return null;
  if (typeof item.designFamily !== "string" || item.designFamily.length < 2 || item.designFamily.length > 80) return null;
  if (!Number.isInteger(item.factors) || item.factors < 2 || item.factors > 7) return null;
  if (!Number.isInteger(item.fractionPower) || item.fractionPower < 0 || item.factors - item.fractionPower < 2) return null;
  if (!Number.isInteger(item.replicates) || item.replicates < 1 || item.replicates > 4) return null;
  if (!Number.isInteger(item.blocks) || item.blocks < 1 || item.blocks > 4) return null;
  if (typeof item.seed !== "string" || item.seed.length < 1 || item.seed.length > 120) return null;
  if (!Array.isArray(item.factorCodes) || item.factorCodes.length !== item.factors) return null;
  if (!item.factorCodes.every((c) => typeof c === "string" && /^[A-H]$/.test(c))) return null;
  if (new Set(item.factorCodes).size !== item.factorCodes.length) return null;
  if (!Array.isArray(item.generators) || item.generators.length > 7) return null;
  if (!item.generators.every((g) => typeof g === "string" && g.length >= 3 && g.length <= 32)) return null;
  if (typeof item.definingRelation !== "string" || item.definingRelation.length < 1 || item.definingRelation.length > 240) return null;
  if (item.resolution !== null && (!Number.isInteger(item.resolution) || item.resolution < 3 || item.resolution > 8)) return null;
  if (typeof item.createdAt !== "string" || !ISO_DATE_RE.test(item.createdAt)) return null;
  if (typeof item.commitmentSha256 !== "string" || !SHA256_HEX_RE.test(item.commitmentSha256)) return null;
  if (!Array.isArray(item.plannedRuns) || item.plannedRuns.length < 4 || item.plannedRuns.length > 512) return null;

  const cleanRuns = [];
  const seenRunIds = new Set();
  for (const r of item.plannedRuns) {
    if (!isPlainObject(r)) return null;
    if (typeof r.runId !== "string" || !/^R\d{2,3}$/.test(r.runId) || seenRunIds.has(r.runId)) return null;
    if (!Number.isInteger(r.stdOrder) || r.stdOrder < 1 || r.stdOrder > 512) return null;
    if (!Number.isInteger(r.runOrder) || r.runOrder < 1 || r.runOrder > 512) return null;
    if (!Number.isInteger(r.plannedBlock) || r.plannedBlock < 1 || r.plannedBlock > 6) return null;
    if (!isPlainObject(r.plannedLevels) || Object.keys(r.plannedLevels).length !== item.factorCodes.length) return null;
    const levels = {};
    for (const code of item.factorCodes) {
      if (!Object.hasOwn(r.plannedLevels, code)) return null;
      const lv = r.plannedLevels[code];
      if (lv !== -1 && lv !== 1) return null;
      levels[code] = lv;
    }
    seenRunIds.add(r.runId);
    cleanRuns.push({
      runId: r.runId,
      stdOrder: r.stdOrder,
      runOrder: r.runOrder,
      plannedBlock: r.plannedBlock,
      plannedLevels: levels,
    });
  }

  const cleanEnvelope = {
    schemaVersion: "fisherlab-protocol/1",
    protocolId: item.protocolId,
    title: item.title,
    domainTag: item.domainTag,
    designFamily: item.designFamily,
    factors: item.factors,
    fractionPower: item.fractionPower,
    factorCodes: [...item.factorCodes],
    replicates: item.replicates,
    blocks: item.blocks,
    seed: item.seed,
    generators: [...item.generators],
    definingRelation: item.definingRelation,
    resolution: item.resolution,
    plannedRuns: cleanRuns,
    createdAt: item.createdAt,
    commitmentSha256: item.commitmentSha256,
  };

  try {
    const check = await verifyProtocolIntegrity(cleanEnvelope);
    return check.ok && check.valid ? cleanEnvelope : null;
  } catch {
    return null;
  }
}

const SEED_SPECS = [
  {
    protocolId: "FL-COFFEE-2026",
    publicTitle: "2^3 Blocked Extraction Protocol (Anonymous Factors A, B, C)",
    domainTag: "physical-formulation",
    factors: 3,
    fractionPower: 0,
    replicates: 1,
    blocks: 2,
    seed: "coffee-extraction-2026",
    createdAt: "2026-12-20",
    baselineEffects: [
      { term: "A", effect: 1.82 },
      { term: "B", effect: 0.95 },
      { term: "C", effect: -0.64 },
      { term: "A:B", effect: 0.38 },
    ],
  },
  {
    protocolId: "FL-SCREEN-73",
    publicTitle: "2^(7-3) Res IV Screening Protocol (doe-paper Benchmark)",
    domainTag: "industrial-screening",
    factors: 7,
    fractionPower: 3,
    generators: ["E=ABC", "F=BCD", "G=ACD"],
    replicates: 1,
    blocks: 1,
    seed: "doe-paper-q1-benchmark",
    createdAt: "2026-12-20",
    baselineEffects: [
      { term: "A", effect: 6.4 },
      { term: "B", effect: -2.1 },
      { term: "C", effect: 9.8 },
      { term: "D", effect: 0.4 },
      { term: "E", effect: -5.2 },
      { term: "F", effect: 1.1 },
      { term: "G", effect: 0.3 },
    ],
  },
  {
    protocolId: "FL-LLM-EVAL-2026",
    publicTitle: "2^3 Prompt x Temperature x Format Eval Protocol",
    domainTag: "llm-evaluation",
    factors: 3,
    fractionPower: 0,
    replicates: 1,
    blocks: 1,
    seed: "llm-eval-bench-2026",
    createdAt: "2026-12-21",
    baselineEffects: [
      { term: "A", effect: 12.5 },
      { term: "B", effect: -6.2 },
      { term: "C", effect: 8.4 },
      { term: "A:C", effect: 4.1 },
    ],
  },
  {
    protocolId: "FL-POLYMER-2026",
    publicTitle: "2^(4-1) Res IV Polymer Process Protocol (Anonymous Factors A..D)",
    domainTag: "additive-manufacturing",
    factors: 4,
    fractionPower: 1,
    replicates: 1,
    blocks: 2,
    seed: "polymer-3dprint-2026",
    createdAt: "2026-12-21",
    baselineEffects: [
      { term: "A", effect: 6.2 },
      { term: "B", effect: -4.8 },
      { term: "C", effect: -2.2 },
      { term: "D", effect: -1.6 },
    ],
  },
];

export class RegistryStore {
  constructor(options = {}) {
    this.storage = options.storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null);
    this.useStorage = options.useStorage ?? Boolean(this.storage);
    this.version = 1;
    this.readyPromise = null;
    this.protocols = new Map();
    this.baselineEffects = new Map();
    this.lastAudit = null;
    this.lastLockReceipt = null;
    // What browser storage held that failed SEC-05 verification: null, or { kind, count }.
    this.storageIssue = null;
  }

  async ensureReady() {
    if (!this.readyPromise) {
      this.readyPromise = this._init();
    }
    await this.readyPromise;
    return this;
  }

  async _init() {
    for (const spec of SEED_SPECS) {
      const plan = generateFactorialPlan({
        title: spec.publicTitle,
        factors: spec.factors,
        fractionPower: spec.fractionPower,
        generators: spec.generators,
        replicates: spec.replicates,
        blocks: spec.blocks,
        seed: spec.seed,
      });
      const envelope = await createPublicProtocolEnvelope(plan, {
        protocolId: spec.protocolId,
        publicTitle: spec.publicTitle,
        domainTag: spec.domainTag,
        createdAt: spec.createdAt,
      });
      this.protocols.set(spec.protocolId, {
        ...envelope,
        source: "seeded",
      });
      this.baselineEffects.set(spec.protocolId, spec.baselineEffects);
    }

    if (this.useStorage && this.storage) {
      let raw = null;
      try {
        raw = this.storage.getItem(STORAGE_KEY);
        if (raw && raw.length > 2 * 1024 * 1024) this.storageIssue = { kind: "unreadable", count: 0 };
        if (raw && raw.length <= 2 * 1024 * 1024) {
          const saved = JSON.parse(raw);
          if (isPlainObject(saved) && Array.isArray(saved.locked)) {
            let rejected = 0;
            for (const item of saved.locked.slice(0, 64)) {
              const verified = await sanitizeStoredLockedProtocol(item);
              if (verified && !this.protocols.has(verified.protocolId)) {
                this.protocols.set(verified.protocolId, { ...verified, source: "locked" });
              } else {
                rejected += 1;
              }
            }
            if (rejected) this.storageIssue = { kind: "rejected", count: rejected };
          } else {
            this.storageIssue = { kind: "unreadable", count: 0 };
          }
          if (isPlainObject(saved) && Number.isInteger(saved.version) && saved.version > this.version && saved.version <= 100000) {
            this.version = saved.version;
          }
        }
      } catch {
        // Ignore corrupt localStorage and continue with clean seeded records.
        if (raw) this.storageIssue = { kind: "unreadable", count: 0 };
      }
    }
  }

  _persist() {
    if (!this.useStorage || !this.storage) return;
    try {
      const locked = Array.from(this.protocols.values()).filter((p) => p.source === "locked");
      this.storage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: this.version, locked }),
      );
      this.storageIssue = null;
    } catch {
      // Non-fatal in private browsing modes.
    }
  }

  /** Rewrites browser storage with verified records only. Returns false if nothing was removed. */
  discardRejectedStorage() {
    if (!this.storageIssue) return false;
    this._persist();
    return this.storageIssue === null;
  }

  listProtocols() {
    const items = Array.from(this.protocols.values()).map((p) => ({
      protocolId: p.protocolId,
      title: p.title,
      domainTag: p.domainTag,
      designFamily: p.designFamily,
      factors: p.factors,
      fractionPower: p.fractionPower,
      factorCodes: p.factorCodes,
      blocks: p.blocks,
      plannedRunCount: p.plannedRuns.length,
      resolution: p.resolution,
      definingRelation: p.definingRelation,
      commitmentSha256: p.commitmentSha256,
      createdAt: p.createdAt,
      source: p.source,
    }));
    return {
      ok: true,
      registryVersion: this.version,
      count: items.length,
      protocols: items,
    };
  }

  getProtocol(protocolId) {
    const cleanId = String(protocolId ?? "").trim();
    const proto = this.protocols.get(cleanId);
    if (!proto) {
      return {
        ok: false,
        field: "protocolId",
        reason: `Protocol "${cleanId}" was not found in the registry. Available IDs: ${Array.from(this.protocols.keys()).join(", ")}.`,
      };
    }
    return {
      ok: true,
      protocol: {
        ...proto,
        plannedRuns: proto.plannedRuns.map((r) => ({ ...r, plannedLevels: { ...r.plannedLevels } })),
      },
      baselineEffects: this.baselineEffects.get(cleanId) ?? [],
    };
  }

  /**
   * Audits one report. The plan comes from the ledger, or from a sealed plan sent with the request
   * (args.protocolEnvelopeJson) when the ledger does not hold that ID.
   * args.requireReport refuses a call that reports nothing instead of assuming every run was done.
   */
  async auditExecution(args = {}) {
    await this.ensureReady();
    const cleanId = String(args.protocolId ?? "").trim();
    let proto = this.protocols.get(cleanId);
    let planSource = "ledger";
    if (args.protocolEnvelopeJson !== undefined) {
      const refuse = (verdict, reason) => ({ ok: false, verdict, field: "protocolEnvelopeJson", reason });
      let supplied = null;
      try { supplied = await sanitizeStoredLockedProtocol(JSON.parse(String(args.protocolEnvelopeJson))); } catch { supplied = null; }
      if (!supplied) return refuse("TAMPERED_PROTOCOL", "The supplied plan is malformed or does not match its own SHA-256. Nothing was audited.");
      if (supplied.protocolId !== cleanId) return refuse("PROTOCOL_MISMATCH", `The supplied plan is ${supplied.protocolId}, not ${cleanId}. Nothing was audited.`);
      if (proto && proto.commitmentSha256 !== supplied.commitmentSha256) {
        return refuse("PROTOCOL_MISMATCH", `${cleanId} is already registered with a different commitment. Seal this plan under a new ID.`);
      }
      if (!proto) {
        proto = supplied;
        planSource = "supplied";
      }
    }
    if (!proto) {
      return {
        ok: false,
        verdict: "PROTOCOL_NOT_FOUND",
        field: "protocolId",
        reason: `Protocol "${cleanId}" is not registered in this ledger. Refusing to substitute another protocol. Available registered IDs: ${Array.from(this.protocols.keys()).join(", ")}.`,
      };
    }

    // Optional SHA-256 cross-check (detects 1-byte protocol tampering between sites)
    const suppliedHash = args.reportedSha256 ? String(args.reportedSha256).trim().toLowerCase() : null;
    if (suppliedHash && suppliedHash !== proto.commitmentSha256) {
      const report = {
        ok: true,
        protocolId: proto.protocolId,
        verdict: "TAMPERED_PROTOCOL",
        integrity: {
          valid: false,
          expectedSha256: proto.commitmentSha256,
          recomputedSha256: suppliedHash,
          reason: "Submitted SHA-256 does not match the preregistered protocol commitment.",
        },
        plannedCount: proto.plannedRuns.length,
        missingRuns: [],
        blockDrifts: [],
        offTargetRuns: [],
        extraRuns: [],
        summary: `TAMPER DETECTED: Submitted commitment ${suppliedHash.slice(0, 8)}…${suppliedHash.slice(-8)} does not match locked commitment ${proto.commitmentSha256.slice(0, 8)}…${proto.commitmentSha256.slice(-8)}.`,
      };
      this.lastAudit = report;
      return report;
    }

    const hasRows = Array.isArray(args.reportedRuns);
    if (args.requireReport && !hasRows && !Array.isArray(args.droppedRunIds) && !Array.isArray(args.shiftedRuns)) {
      return {
        ok: false,
        verdict: "NO_RUN_REPORT",
        field: "reportedRuns",
        reason: `No run report was sent for ${cleanId}, so nothing was verified. Send reportedRuns, or state the exceptions in droppedRunIds and shiftedRuns (empty lists mean none).`,
      };
    }
    // An unknown run ID (R3 for R03) must stop the audit: ignoring it would report a clean experiment.
    const plannedIds = new Set(proto.plannedRuns.map((r) => r.runId));
    const unknownIds = hasRows ? [] : [
      ...(Array.isArray(args.droppedRunIds) ? args.droppedRunIds : []),
      ...(Array.isArray(args.shiftedRuns) ? args.shiftedRuns.map((s) => s?.runId) : []),
    ].map((id) => String(id ?? "").trim().toUpperCase()).filter((id) => !plannedIds.has(id));
    if (unknownIds.length > 0) {
      return {
        ok: false,
        verdict: "UNKNOWN_RUN_ID",
        field: "droppedRunIds",
        reason: `Unknown run ID(s) for ${cleanId}: ${unknownIds.slice(0, 8).join(", ")}. Nothing was audited. Use IDs exactly as planned: ${proto.plannedRuns.slice(0, 3).map((r) => r.runId).join(", ")} ... ${proto.plannedRuns.at(-1).runId}.`,
      };
    }

    let reportedRuns;
    if (hasRows) {
      const plannedById = new Map(proto.plannedRuns.map((r) => [r.runId, r]));
      reportedRuns = args.reportedRuns.map((r) => {
        const runId = String(r?.runId ?? "").trim().toUpperCase();
        // Bridge callers send levels as a list in factorCodes order; a short list becomes a deviation.
        const actualLevels = Array.isArray(r?.levels)
          ? Object.fromEntries(proto.factorCodes.map((c, i) => [c, r.levels[i]]))
          : r?.actualLevels;
        return {
          ...r, runId, actualLevels,
          plannedLevels: plannedById.get(runId)?.plannedLevels ?? r?.plannedLevels ?? actualLevels,
        };
      });
    } else {
      const droppedSet = new Set(
        Array.isArray(args.droppedRunIds)
          ? args.droppedRunIds.map((id) => String(id).trim().toUpperCase())
          : [],
      );
      const shiftMap = new Map();
      if (Array.isArray(args.shiftedRuns)) {
        for (const s of args.shiftedRuns) {
          if (s && s.runId && Number.isInteger(Number(s.actualBlock))) {
            shiftMap.set(String(s.runId).trim().toUpperCase(), Number(s.actualBlock));
          }
        }
      }
      reportedRuns = proto.plannedRuns
        .filter((r) => !droppedSet.has(r.runId))
        .map((r) => ({
          runId: r.runId,
          plannedBlock: r.plannedBlock,
          block: shiftMap.has(r.runId) ? shiftMap.get(r.runId) : r.plannedBlock,
          plannedLevels: { ...r.plannedLevels },
          actualLevels: { ...r.plannedLevels },
          status: "completed",
        }));
    }

    const { source: _ignore, ...envelope } = proto;
    const audited = await auditExecutionAgainstProtocol(envelope, reportedRuns);
    const report = {
      ...audited,
      planSource,
      reportBasis: hasRows ? "all_rows" : "declared_exceptions",
      reportedRowCount: hasRows ? reportedRuns.length : null,
    };
    if (!hasRows) report.summary += " Based only on the exceptions stated in the request; every other run is assumed done as planned.";
    if (planSource === "supplied") {
      if (report.verdict === "VERIFIED_COMPLETE") report.verdict = "CONSISTENT_WITH_SUPPLIED_PLAN";
      report.summary += " This plan is not in the Registry ledger: it came with the request. Its hash shows the plan and seal match, not when it was sealed.";
    }
    this.lastAudit = report;
    return report;
  }

  compareReplication(args = {}) {
    const cleanId = String(args.protocolId ?? "").trim();
    const proto = this.protocols.get(cleanId);
    if (!proto) {
      return {
        ok: false,
        field: "protocolId",
        reason: `Protocol "${cleanId}" is not registered.`,
      };
    }
    const orig = Array.isArray(args.originalEffects) && args.originalEffects.length > 0
      ? args.originalEffects
      : (this.baselineEffects.get(cleanId) ?? []);
    const rep = Array.isArray(args.replicationEffects) ? args.replicationEffects : [];
    if (orig.length === 0 || rep.length === 0) {
      return {
        ok: false,
        field: "replicationEffects",
        reason: "Provide at least one replication effect entry ({term, effect}) to compare against the registered baseline.",
      };
    }
    const result = compareReplicationEffects(orig, rep);
    return {
      ...result,
      protocolId: cleanId,
      designFamily: proto.designFamily,
    };
  }

  buildReplicationSheet(protocolId, replicateSeed = "replication-lab-b") {
    const cleanId = String(protocolId ?? "").trim();
    const proto = this.protocols.get(cleanId);
    if (!proto) {
      return {
        ok: false,
        field: "protocolId",
        reason: `Protocol "${cleanId}" is not registered.`,
      };
    }
    const sheet = generateReplicationSheet(proto, String(replicateSeed || "replication-lab-b"));
    return {
      ok: true,
      ...sheet,
      commitmentSha256: proto.commitmentSha256,
    };
  }

  checkLockProtocol(args = {}) {
    const expectedVersion = Number(args.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== this.version) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `Registry version mismatch (expected ${this.version}, got ${args.expectedVersion}). Read the registry list first and pass the current registryVersion.`,
      };
    }
    const rawSlug = String(args.proposalSlug ?? args.newProtocolId ?? args.protocolId ?? "").trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    const protocolId = rawSlug.length >= 3 ? rawSlug.slice(0, 32) : "";
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(protocolId)) {
      return {
        ok: false,
        field: "proposalSlug",
        reason: "proposalSlug must contain 3 to 32 uppercase letters, digits, hyphens, or underscores (e.g., FL-DEMO-01).",
      };
    }
    if (this.protocols.has(protocolId)) {
      return {
        ok: false,
        field: "proposalSlug",
        reason: `Protocol "${protocolId}" is already locked in the registry and cannot be overwritten.`,
      };
    }
    const title = String(args.title ?? "").trim();
    if (title.length < 4 || title.length > 120) {
      return {
        ok: false,
        field: "title",
        reason: "title must be between 4 and 120 characters and must stay anonymous (no personal names or secrets).",
      };
    }
    const factors = Number(args.factors);
    const fractionPower = Number(args.fractionPower ?? 0);
    const blocks = Number(args.blocks ?? 1);
    if (!Number.isInteger(factors) || factors < 2 || factors > 7) {
      return {
        ok: false,
        field: "factors",
        reason: "factors must be an integer between 2 and 7.",
      };
    }
    if (!Number.isInteger(fractionPower) || fractionPower < 0 || factors - fractionPower < 2) {
      return {
        ok: false,
        field: "fractionPower",
        reason: `fractionPower ${fractionPower} is not valid for ${factors} factors.`,
      };
    }
    if (fractionPower > 0 && !STANDARD_FRACTIONS[`${factors}-${fractionPower}`]) {
      return {
        ok: false,
        field: "fractionPower",
        reason: `Unsupported fractional design 2^(${factors}-${fractionPower}).`,
      };
    }
    if (!Number.isInteger(blocks) || blocks < 1 || blocks > 4) {
      return {
        ok: false,
        field: "blocks",
        reason: "blocks must be an integer between 1 and 4.",
      };
    }
    const seed = String(args.seed ?? `${protocolId}-seed`).trim();
    let previewPlan;
    try {
      previewPlan = generateFactorialPlan({
        title,
        factors,
        fractionPower,
        blocks,
        seed,
      });
    } catch (err) {
      return { ok: false, field: "blocks", reason: String(err?.message || err) };
    }
    return {
      ok: true,
      normalized: {
        protocolId,
        title,
        domainTag: String(args.domainTag ?? "custom-experiment").trim() || "custom-experiment",
        factors,
        fractionPower,
        blocks,
        seed,
        designFamily: previewPlan.designFamily,
        plannedRunCount: previewPlan.runs.length,
        definingRelation: previewPlan.definingRelation,
        resolution: previewPlan.resolution,
      },
      previewPlan,
    };
  }

  async lockProtocol(args = {}) {
    await this.ensureReady();
    const check = this.checkLockProtocol(args);
    if (!check.ok) return check;

    const { normalized, previewPlan } = check;
    const envelope = await createPublicProtocolEnvelope(previewPlan, {
      protocolId: normalized.protocolId,
      publicTitle: normalized.title,
      domainTag: normalized.domainTag,
    });
    const verified = await verifyProtocolIntegrity(envelope);
    const record = { ...envelope, source: "locked" };
    this.protocols.set(normalized.protocolId, record);
    this.version += 1;
    this._persist();

    const receipt = {
      ok: true,
      protocolId: record.protocolId,
      title: record.title,
      designFamily: record.designFamily,
      plannedRunCount: record.plannedRuns.length,
      definingRelation: record.definingRelation,
      commitmentSha256: record.commitmentSha256,
      integrityVerified: verified.valid,
      registryVersion: this.version,
      lockedAt: record.createdAt,
    };
    this.lastLockReceipt = receipt;
    return receipt;
  }
}

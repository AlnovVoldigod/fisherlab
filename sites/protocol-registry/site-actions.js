// Local site actions for FisherLab Protocol Registry (Origin B).
// Wraps App.page so both the page UI and agents obey identical validation & SHA-256 rules.

import { App } from "./js/registry-page.js";

export function registerActions(actions) {
  actions.register({
    name: "list_protocols",
    description: "List all preregistered experimental protocols in the registry with their design families, defining relations, SHA-256 commitments, and current registryVersion. Changes nothing. Call this before answering about available protocols or before calling lock_protocol.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => {
      await App.page.store.ensureReady();
      return App.page.getState();
    },
  });

  actions.register({
    name: "get_protocol",
    description: "Read the complete preregistered design matrix, planned blocks, and SHA-256 commitment for one protocolId. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["protocolId"],
      properties: {
        protocolId: {
          type: "string",
          minLength: 3,
          maxLength: 40,
          description: "Protocol ID from list_protocols, such as FL-COFFEE-2026 or FL-SCREEN-73.",
        },
      },
    },
    execute: async (args) => {
      await App.page.store.ensureReady();
      return App.page.getProtocol(args.protocolId);
    },
  });

  actions.register({
    name: "audit_execution",
    description: "Audit a reported experiment against a preregistered protocol to detect missing or dropped combinations, silent block drift, rank loss, D-efficiency drop, or 1-byte SHA-256 tampering. Changes no locked record. Call this whenever a visitor or partner asks to audit dropped runs or verify a protocol.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["protocolId"],
      properties: {
        protocolId: {
          type: "string",
          minLength: 3,
          maxLength: 40,
          description: "Registered protocol ID to audit against, such as FL-COFFEE-2026.",
        },
        droppedRunIds: {
          type: "array",
          maxItems: 32,
          items: { type: "string", minLength: 2, maxLength: 16 },
          description: "Run IDs that were not completed, exactly as planned, such as ['R03']. Unknown IDs are refused; [] means none.",
        },
        shiftedRuns: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["runId", "actualBlock"],
            properties: {
              runId: { type: "string", minLength: 2, maxLength: 16, description: "Run ID shifted to another block." },
              actualBlock: { type: "integer", minimum: 1, maximum: 8, description: "Actual execution block number." },
            },
          },
          description: "Optional list of runs executed in a different block than preregistered.",
        },
        reportedSha256: {
          type: "string",
          minLength: 16,
          maxLength: 80,
          description: "Optional SHA-256 commitment reported by the caller to check for tampering.",
        },
      },
    },
    execute: async (args) => App.page.auditExecution({ ...args, requireReport: true }),
  });

  actions.register({
    name: "compare_replication",
    description: "Compare effect estimates from an independent replication lab against the registered baseline effects for a protocol. Reports sign consistency, deltas, and magnitude ratios. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["protocolId", "replicationEffects"],
      properties: {
        protocolId: {
          type: "string",
          minLength: 3,
          maxLength: 40,
          description: "Protocol ID from list_protocols.",
        },
        replicationEffects: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["term", "effect"],
            properties: {
              term: { type: "string", minLength: 1, maxLength: 20, description: "Coded factor term such as A, B, or A:B." },
              effect: { type: "number", minimum: -100000, maximum: 100000, description: "Estimated effect in the replication run." },
            },
          },
          description: "Array of {term, effect} estimates measured in the replication.",
        },
      },
    },
    execute: async (args) => {
      await App.page.store.ensureReady();
      return App.page.compareReplication(args);
    },
  });

  actions.register({
    name: "lock_protocol",
    description: "Permanently lock a new anonymous preregistered factorial protocol with a SHA-256 commitment in this registry. Cannot be undone once confirmed. Always call list_protocols first in the same turn to read the latest registryVersion and pass it as expectedVersion. Never put personal names or private ingredients in title.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["proposalSlug", "title", "factors", "fractionPower", "blocks", "expectedVersion"],
      properties: {
        proposalSlug: {
          type: "string",
          minLength: 3,
          maxLength: 32,
          default: "FL-NEW-2027",
          description: "Unique new protocol slug not already in list_protocols (e.g., FL-DEMO-01).",
        },
        title: {
          type: "string",
          minLength: 4,
          maxLength: 120,
          default: "Anonymous 2^3 Factorial Study",
          description: "Anonymous public protocol title (no private names or secrets).",
        },
        domainTag: {
          type: "string",
          minLength: 2,
          maxLength: 40,
          default: "custom-experiment",
          description: "Optional category tag such as physical-formulation or llm-evaluation.",
        },
        factors: {
          type: "integer",
          minimum: 2,
          maximum: 7,
          default: 3,
          description: "Number of two-level factors (2 to 7).",
        },
        fractionPower: {
          type: "integer",
          minimum: 0,
          maximum: 4,
          default: 0,
          description: "Fractional power p in 2^(k-p) (0 for full factorial).",
        },
        blocks: {
          type: "integer",
          minimum: 1,
          maximum: 4,
          default: 1,
          description: "Number of planned execution blocks (1 to 4).",
        },
        seed: {
          type: "string",
          minLength: 2,
          maxLength: 48,
          default: "new-protocol-seed",
          description: "Optional deterministic randomization seed.",
        },
        expectedVersion: {
          type: "integer",
          minimum: 1,
          maximum: 100000,
          description: "Current registryVersion returned by list_protocols in the same turn.",
        },
      },
    },
    execute: async (args) => App.page.lockProtocol(args),
  });
}

// Public read-only bridge actions shared by FisherLab Protocol Registry (Origin B)
// with every Open Agentic Website on the web (callerOrigins: ["*"]).

import { RegistryStore } from "../js/registry-store.js";

const EVERY_SITE = ["*"];

async function freshStore() {
  const store = new RegistryStore({ useStorage: false });
  await store.ensureReady();
  return store;
}

export function registerActions(actions) {
  actions.register({
    name: "list_protocols",
    description: "List all public preregistered experimental protocols in the FisherLab Protocol Registry with design families, defining relations, and SHA-256 commitments. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => {
      const store = await freshStore();
      return store.listProtocols();
    },
  });

  actions.register({
    name: "get_protocol",
    description: "Read the complete preregistered design matrix, planned blocks, and SHA-256 commitment for one protocolId. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["protocolId"],
      properties: {
        protocolId: {
          type: "string",
          minLength: 3,
          maxLength: 40,
          description: "Protocol ID from list_protocols.",
        },
      },
    },
    execute: async (args) => {
      const store = await freshStore();
      return store.getProtocol(args.protocolId);
    },
  });

  actions.register({
    name: "audit_execution",
    description: "Audit a reported experiment against a preregistered protocol to detect missing or dropped runs, silent block drift, rank loss, D-efficiency drop, or SHA-256 tampering. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["protocolId"],
      properties: {
        protocolId: {
          type: "string",
          minLength: 3,
          maxLength: 40,
          description: "Registered protocol ID to audit against, such as FL-COFFEE-2026 or FL-SCREEN-73.",
        },
        reportedRuns: {
          type: "array",
          minItems: 1,
          maxItems: 600,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["runId", "block", "status", "levels"],
            properties: {
              runId: { type: "string", minLength: 2, maxLength: 16 },
              block: { type: "integer", minimum: 1, maximum: 8 },
              status: { type: "string", enum: ["planned", "completed", "spoiled", "dropped"] },
              levels: { type: "array", minItems: 2, maxItems: 7, items: { type: "number", minimum: -3, maximum: 3 }, description: "Coded settings actually used, in factorCodes order." },
              origin: { type: "string", enum: ["planned", "repair"] },
            },
          },
          description: "Every row of the run sheet. Preferred: the Registry finds missing, moved and off-target runs itself.",
        },
        protocolEnvelopeJson: {
          type: "string",
          minLength: 100,
          maxLength: 65536,
          description: "Page-to-page use only: a sealed coded plan as JSON, for a plan that is not in the ledger.",
        },
        droppedRunIds: {
          type: "array",
          maxItems: 32,
          items: { type: "string", minLength: 2, maxLength: 16 },
          description: "Without reportedRuns: run IDs that were not completed, exactly as planned, such as ['R03']. Unknown IDs are refused; [] means none.",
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
    execute: async (args) => {
      const store = await freshStore();
      return store.auditExecution({ ...args, requireReport: true });
    },
  });

  actions.register({
    name: "compare_replication",
    description: "Compare effect estimates from an independent replication run against the registered baseline effects for a protocol. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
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
      const store = await freshStore();
      return store.compareReplication(args);
    },
  });
}

// Public read-only bridge actions shared by FisherLab Bench (Origin A)
// with every Open Agentic Website on the web (callerOrigins: ["*"]).
// Zero private sly_data is ever exposed — only deterministic mathematical tools over anonymous factor codes.

import {
  generateFactorialPlan,
  proposeRepairStrategies,
} from "../js/core/index.mjs";
import { PRESET_CATALOG, presetIds } from "../js/bench-presets.js";

const EVERY_SITE = ["*"];

export function registerActions(actions) {
  actions.register({
    name: "get_bench_state",
    description: "List the public factorial design templates supported by FisherLab Bench (anonymous factor codes only, no private session state). Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => ({
      ok: true,
      siteName: "FisherLab Bench",
      presets: Object.values(PRESET_CATALOG).map((p) => ({
        id: p.id,
        label: p.label,
        linkedProtocolId: p.linkedProtocolId,
        factors: p.designConfig.factors,
        fractionPower: p.designConfig.fractionPower,
        blocks: p.designConfig.blocks,
      })),
    }),
  });

  actions.register({
    name: "propose_repairs",
    description: "Compare bounded rescue options for a preset, or for your own two-level design (send factors, fractionPower, blocks, replicates, seed), when runs are lost or moved. Runs statelessly on public coded matrices; changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: EVERY_SITE,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        presetId: {
          type: "string",
          enum: presetIds(),
          description: "Optional preset ID to test (defaults to coffee_blocked).",
        },
        factors: { type: "integer", minimum: 2, maximum: 7, description: "Your own design instead of a preset: number of two-level factors." },
        fractionPower: { type: "integer", minimum: 0, maximum: 4, description: "p in 2^(k-p); 0 is a full factorial." },
        blocks: { type: "integer", minimum: 1, maximum: 4 },
        replicates: { type: "integer", minimum: 1, maximum: 4 },
        seed: { type: "string", minLength: 1, maxLength: 48, description: "Randomization seed of your plan; run IDs depend on it." },
        shiftedRuns: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["runId", "actualBlock"],
            properties: {
              runId: { type: "string", minLength: 2, maxLength: 16 },
              actualBlock: { type: "integer", minimum: 1, maximum: 6 },
            },
          },
          description: "Runs done in another block than planned.",
        },
        droppedRunIds: {
          type: "array",
          maxItems: 16,
          items: { type: "string", minLength: 2, maxLength: 16 },
          description: "Lost run IDs exactly as planned, such as ['R03']. Unknown IDs are refused.",
        },
        repairBlock: {
          type: "integer",
          minimum: 1,
          maximum: 6,
          description: "Optional block number for repair runs.",
        },
      },
    },
    execute: (args = {}) => {
      const spec = PRESET_CATALOG[args.presetId || "coffee_blocked"] ?? PRESET_CATALOG.coffee_blocked;
      const own = args.factors !== undefined;
      let plan;
      try {
        plan = generateFactorialPlan(own ? {
          factors: args.factors, fractionPower: args.fractionPower ?? 0, blocks: args.blocks ?? 1,
          replicates: args.replicates ?? 1, seed: args.seed ?? "bridge-design",
        } : spec.designConfig);
      } catch (err) {
        return { ok: false, field: "factors", reason: String(err?.message || err) };
      }
      const cleanId = (x) => String(x ?? "").trim().toUpperCase();
      const dropSet = new Set((args.droppedRunIds ?? []).map(cleanId));
      const shiftMap = new Map((args.shiftedRuns ?? []).map((s) => [cleanId(s.runId), s.actualBlock]));
      const known = new Set(plan.runs.map((r) => r.runId));
      const unknown = [...dropSet, ...shiftMap.keys()].filter((id) => !known.has(id));
      if (unknown.length) {
        return { ok: false, field: "droppedRunIds", reason: `Unknown run ID(s): ${unknown.slice(0, 8).join(", ")}. This plan uses ${plan.runs[0].runId} to ${plan.runs.at(-1).runId}.` };
      }
      const damaged = plan.runs.map((r) => ({
        ...r,
        block: shiftMap.get(r.runId) ?? r.block,
        status: dropSet.has(r.runId) ? "spoiled" : "completed",
      }));
      return {
        ok: true,
        presetId: own ? null : spec.id,
        designFamily: plan.designFamily,
        ...proposeRepairStrategies(plan, damaged, { repairBlock: args.repairBlock }),
      };
    },
  });
}

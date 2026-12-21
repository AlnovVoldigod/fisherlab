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
    description: "Compare deterministic bounded rescue options for a standard preset or factorial design when one or more runs are spoiled. Runs statelessly on public coded matrices; changes nothing.",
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
        droppedRunIds: {
          type: "array",
          maxItems: 16,
          items: { type: "string", minLength: 2, maxLength: 16 },
          description: "Optional list of spoiled/dropped run IDs such as ['R03'].",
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
      const plan = generateFactorialPlan(spec.designConfig);
      const dropSet = new Set((args.droppedRunIds ?? ["R03"]).map((x) => String(x).trim().toUpperCase()));
      const damaged = plan.runs.map((r) => ({
        ...r,
        status: dropSet.has(r.runId) ? "spoiled" : "completed",
      }));
      return {
        ok: true,
        presetId: spec.id,
        ...proposeRepairStrategies(plan, damaged, { repairBlock: args.repairBlock }),
      };
    },
  });
}

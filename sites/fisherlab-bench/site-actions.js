// Local site actions for FisherLab Bench (Origin A).
// Connects Neuro SAN agents to exact deterministic DoE math, partial run repair,
// explicit view toggling, and irreversible SHA-256 protocol sealing.

import { App } from "./js/bench-page.js";
import { presetIds } from "./js/bench-presets.js";
import {
  assistantAnalysisResult, assistantApplyResult, assistantDesignResult, assistantMarkResult, assistantRepairResult,
} from "./js/plain-language.js";

// Writes run without a consent card, so the page states what changed and with which arguments.
function announce(label, args, result) {
  if (!result.ok) return result;
  const detail = Object.entries(args).map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(" ") : v}`).join(", ");
  App.page.showWorkspaceFeedback?.(`Assistant: ${label} (${detail}).`
    + (App.page.store?.undoStack?.length ? " Undo is available." : ""));
  return result;
}

export function registerActions(actions) {
  actions.register({
    name: "get_bench_state",
    description: "Read the current experimental design, defining relation, runs, damage diagnosis, benchVersion, anonymous audit preview, and partner links. Changes nothing. Call this before answering about the bench, before calling partners, or in the same turn before seal_preregistration.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => App.page.getState(),
  });

  actions.register({
    name: "load_preset",
    description: "Load one of the built-in experimental presets onto the bench (replaces the active run-sheet, undoable). Call only when the visitor asks to switch experiments.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["presetId"],
      properties: {
        presetId: {
          type: "string",
          enum: presetIds(),
          description: "Preset ID: coffee_blocked, screening_73 (doe-paper 2^(7-3)), glitch_outlier (doe-paper Run 11), llm_prompt_eval, polymer_res4 (2^(4-1) Res IV), or yates_potato (real 1933 field trial with missing plots).",
        },
      },
    },
    execute: (args) => {
      const result = announce("loaded an example", args, App.page.loadPreset(args.presetId));
      return assistantDesignResult(result, result.ok ? App.page.store.analyze() : null);
    },
  });

  actions.register({
    name: "create_design",
    description: "Generate a brand-new 2^k or 2^(k-p) factorial design on the bench with deterministic seeded randomization and optional blocking (undoable). Call only when the visitor asks to build a custom factorial design.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["factors", "fractionPower", "blocks"],
      properties: {
        title: {
          type: "string",
          minLength: 4,
          maxLength: 100,
          description: "Anonymous public title for the new design.",
        },
        factors: {
          type: "integer",
          minimum: 2,
          maximum: 7,
          description: "Number of two-level factors (2 to 7).",
        },
        fractionPower: {
          type: "integer",
          minimum: 0,
          maximum: 4,
          description: "Fractional power p in 2^(k-p) (0 for full factorial).",
        },
        blocks: {
          type: "integer",
          minimum: 1,
          maximum: 4,
          description: "Number of planned execution blocks (1 to 4).",
        },
        seed: {
          type: "string",
          minLength: 2,
          maxLength: 48,
          description: "Optional deterministic randomization seed.",
        },
      },
    },
    execute: (args) => assistantDesignResult(announce("built a design", args, App.page.createCustomDesign(args))),
  });

  actions.register({
    name: "mark_run_event",
    description: "Mark a run on the active run-sheet as spoiled, dropped, completed, or planned, shift its execution block, record an off-target factor level, or enter a measured outcome y. Returns the updated diagnosis and a ready repair recommendation, so propose_repairs is not needed afterwards. Call only when the visitor asks to modify or simulate a run event.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["runId"],
      properties: {
        runId: {
          type: "string",
          minLength: 2,
          maxLength: 16,
          description: "Run ID from get_bench_state, such as R03 or R07.",
        },
        status: {
          type: "string",
          enum: ["planned", "completed", "spoiled", "dropped"],
          description: "New status for the run.",
        },
        block: {
          type: "integer",
          minimum: 1,
          maximum: 6,
          description: "Actual execution block number (e.g., 2 if delayed to Shift 2).",
        },
        y: {
          type: "number",
          minimum: -1000000,
          maximum: 1000000,
          description: "Optional measured numeric outcome y.",
        },
        offTargetFactor: {
          type: "string",
          minLength: 1,
          maxLength: 2,
          description: "Optional factor code (A..G) whose actual level drifted off target.",
        },
        offTargetValue: {
          type: "number",
          minimum: -2,
          maximum: 2,
          description: "Actual coded level for offTargetFactor (e.g., 0.6 instead of 1).",
        },
      },
    },
    execute: (args) => {
      const result = announce("changed a run", args, App.page.markRunEvent(args));
      return assistantMarkResult(result, result.ok ? App.page.store.computeRepairProposal() : null);
    },
  });

  actions.register({
    name: "propose_repairs",
    description: "Compute deterministic side-by-side partial repair strategies (Exact Re-run, Bounded Composite-Score Rescue, Targeted Foldover) for the active damaged or block-shifted bench, including how much planned information each one keeps and how wide its intervals become. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        repairBlock: {
          type: "integer",
          minimum: 1,
          maximum: 6,
          description: "Optional legacy single block override; use availableBlocks for multiple possible blocks.",
        },
        availableBlocks: {
          type: "array",
          maxItems: 6,
          items: { type: "integer", minimum: 1, maximum: 6 },
          description: "Block numbers the laboratory can revisit. Empty means none; does not remove terms from the locked model.",
        },
      },
    },
    execute: (args) => assistantRepairResult(App.page.proposeRepairs(args)),
  });

  actions.register({
    name: "toggle_comparison_view",
    description: "Explicitly switch the main page workspace between the editable run-sheet ('run_sheet') and the side-by-side repair strategy comparison table ('repair_comparison'). Call only when the visitor asks to compare repair options visually or return to the run-sheet.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["mode"],
      properties: {
        mode: {
          type: "string",
          enum: ["run_sheet", "repair_comparison"],
          description: "Target workspace view mode.",
        },
      },
    },
    execute: (args) => {
      const result = announce("switched the view", args, App.page.toggleComparisonView(args.mode));
      return result.ok ? { ok: true, viewMode: result.viewMode } : result;
    },
  });

  actions.register({
    name: "apply_repair",
    description: "Append the chosen planned rescue runs from propose_repairs to the active run-sheet (undoable via Undo button). Call only when the visitor asks to apply a repair strategy.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["strategyId"],
      properties: {
        strategyId: {
          type: "string",
          enum: ["exact_rerun", "d_optimal_rescue", "targeted_foldover"],
          description: "Repair strategy ID from propose_repairs.",
        },
      },
    },
    execute: (args) => assistantApplyResult(announce("added repair runs", args, App.page.applyRepair(args))),
  });

  actions.register({
    name: "analyze_experiment",
    description: "Run deterministic Type-III Blocked ANOVA, factorial effect estimation, Lenth PSE (if unreplicated), and Bonferroni R-student / Cook's D outlier forensics on completed runs. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        include2FI: {
          type: "boolean",
          description: "Include two-factor interactions in the linear model.",
        },
        include3FI: {
          type: "boolean",
          description: "Include three-factor interactions in the linear model.",
        },
      },
    },
    execute: (args) => assistantAnalysisResult(App.page.analyzeExperiment(args)),
  });

  actions.register({
    name: "seal_preregistration",
    description: "Seal the current anonymous coded design matrix with a SHA-256 preregistration commitment. Cannot be undone once confirmed. Always call get_bench_state first in the same turn and pass its benchVersion as expectedVersion. Never put private local factor labels or hypothesis notes into publicTitle.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["protocolId", "publicTitle", "expectedVersion"],
      properties: {
        protocolId: {
          type: "string",
          minLength: 3,
          maxLength: 32,
          default: "FL-BENCH-2027",
          description: "New uppercase protocol ID such as FL-EXP-01. IDs of the example plans are already taken.",
        },
        publicTitle: {
          type: "string",
          minLength: 4,
          maxLength: 120,
          default: "Anonymous 2^3 Blocked Factorial Protocol",
          description: "Anonymous public protocol title (must not contain private local factor names).",
        },
        expectedVersion: {
          type: "integer",
          minimum: 1,
          maximum: 100000,
          description: "Current benchVersion from get_bench_state in the same turn.",
        },
      },
    },
    execute: async (args) => App.page.sealPreregistration(args),
  });
}

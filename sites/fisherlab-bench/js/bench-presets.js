// Grounded experimental presets for FisherLab Bench (Origin A).
// Zero DOM dependencies so both the main bench and bridge/bridge-actions.js share one catalog.

import { generateFactorialPlan } from "./core/index.mjs";

export const PRESET_CATALOG = {
  coffee_blocked: {
    id: "coffee_blocked",
    label: "Espresso extraction (2³, two blocks)",
    linkedProtocolId: "FL-COFFEE-2026",
    registeredOn: "2026-12-20",
    domainTag: "physical-formulation",
    responseLabel: "Extraction Yield (%)",
    designConfig: {
      title: "2^3 Blocked Extraction Protocol (Anonymous Factors A, B, C)",
      factors: 3,
      fractionPower: 0,
      replicates: 1,
      blocks: 2,
      seed: "coffee-extraction-2026",
    },
    // Private browser-local sly_data mapping — NEVER sent to partner sites!
    privateFactorMap: {
      A: { name: "Aceh Gayo Grind Size", low: "280 um (Coarse)", high: "220 um (Fine)" },
      B: { name: "Boiler Water Temp", low: "91 C", high: "95 C" },
      C: { name: "Basket Dose", low: "18.0 g", high: "20.0 g" },
    },
    privateHypothesis: "Internal roastery lot #14 target >= 21.5% yield without channel bitterness.",
    // Deterministic realistic outcomes mapped by coded treatment (A,B,C,block)
    outcomesByKey: {
      "-1,-1,-1": 18.4,
      "1,-1,-1": 20.1,
      "-1,1,-1": 19.2,
      "1,1,-1": 21.6,
      "-1,-1,1": 17.8,
      "1,-1,1": 19.7,
      "-1,1,1": 18.6,
      "1,1,1": 20.9,
    },
    blockShift: 0.35,
  },

  screening_73: {
    id: "screening_73",
    label: "Coating screen (2⁷⁻³, doe-paper Q1)",
    linkedProtocolId: "FL-SCREEN-73",
    registeredOn: "2026-12-20",
    domainTag: "industrial-screening",
    responseLabel: "Coating Adhesion (MPa)",
    designConfig: {
      title: "2^(7-3) Res IV Screening Protocol (doe-paper Benchmark)",
      factors: 7,
      fractionPower: 3,
      generators: ["E=ABC", "F=BCD", "G=ACD"],
      replicates: 1,
      blocks: 1,
      seed: "doe-paper-q1-benchmark",
    },
    privateFactorMap: {
      A: { name: "Cure Temp", low: "160 C", high: "190 C" },
      B: { name: "Surface Grit", low: "120 mesh", high: "240 mesh" },
      C: { name: "Resin Catalyst", low: "1.2%", high: "2.4%" },
      D: { name: "Line Speed", low: "2 m/min", high: "4 m/min" },
      E: { name: "Primer Coat", low: "Thin", high: "Thick" },
      F: { name: "Booth Humidity", low: "35% RH", high: "65% RH" },
      G: { name: "Pre-bake Dwell", low: "3 min", high: "8 min" },
    },
    privateHypothesis: "Benchmark from cognizant-ai-labs/doe-paper Query #1: exact 8-word Resolution IV defining relation.",
    formulaY: (lv) => Number((42.0 + 3.2 * lv.A - 1.05 * lv.B + 4.9 * lv.C + 0.2 * lv.D - 2.6 * lv.E + 0.55 * lv.F + 0.15 * lv.G + 1.4 * lv.A * lv.C).toFixed(2)),
  },

  glitch_outlier: {
    id: "glitch_outlier",
    label: "Contaminated run (2³ twice, doe-paper Q4)",
    linkedProtocolId: null,
    domainTag: "outlier-diagnostics",
    responseLabel: "Process Yield",
    designConfig: {
      title: "Replicated 2^3 Factorial — Run 11 Measurement Glitch Benchmark",
      factors: 3,
      fractionPower: 0,
      replicates: 2,
      blocks: 1,
      seed: "doe-paper-q4-benchmark",
    },
    privateFactorMap: {
      A: { name: "Reactor Temp", low: "Low (-1)", high: "High (+1)" },
      B: { name: "Catalyst Load", low: "Low (-1)", high: "High (+1)" },
      C: { name: "Stirring Speed", low: "Low (-1)", high: "High (+1)" },
    },
    privateHypothesis: "Exact 16-run dataset from cognizant-ai-labs/doe-paper Query #4 with sensor spike y=77.5 on Run 11.",
    // Exact ordered rows from doe-paper Query #4
    exactRows: [
      [1, -1, -1, -1, 55.0], [2, -1, -1, 1, 55.3], [3, -1, 1, -1, 56.7], [4, -1, 1, 1, 56.1],
      [5, 1, -1, -1, 58.5], [6, 1, -1, 1, 58.0], [7, 1, 1, -1, 69.1], [8, 1, 1, 1, 70.3],
      [9, -1, -1, -1, 54.5], [10, -1, -1, 1, 54.4], [11, -1, 1, -1, 77.5], [12, -1, 1, 1, 57.4],
      [13, 1, -1, -1, 59.1], [14, 1, -1, 1, 58.1], [15, 1, 1, -1, 69.0], [16, 1, 1, 1, 69.7],
    ],
  },

  llm_prompt_eval: {
    id: "llm_prompt_eval",
    label: "LLM prompt test (2³)",
    linkedProtocolId: "FL-LLM-EVAL-2026",
    registeredOn: "2026-12-21",
    domainTag: "llm-evaluation",
    responseLabel: "Rubric Score (0-100)",
    designConfig: {
      title: "2^3 Prompt x Temperature x Format Eval Protocol",
      factors: 3,
      fractionPower: 0,
      replicates: 1,
      blocks: 1,
      seed: "llm-eval-bench-2026",
    },
    privateFactorMap: {
      A: { name: "System Prompt Style", low: "Concise Direct", high: "Step-by-Step Rubric" },
      B: { name: "Sampling Temperature", low: "0.1 (Focused)", high: "0.8 (Creative)" },
      C: { name: "Output Structure", low: "Free Prose", high: "Typed JSON Schema" },
    },
    privateHypothesis: "Test whether structured schema + low temperature lifts open-weight model reliability without cherry-picking.",
    outcomesByKey: {
      "-1,-1,-1": 68,
      "1,-1,-1": 79,
      "-1,1,-1": 62,
      "1,1,-1": 73,
      "-1,-1,1": 75,
      "1,-1,1": 91,
      "-1,1,1": 69,
      "1,1,1": 83,
    },
  },

  polymer_res4: {
    id: "polymer_res4",
    label: "3D-print strength (2⁴⁻¹, two blocks)",
    linkedProtocolId: "FL-POLYMER-2026",
    registeredOn: "2026-12-21",
    domainTag: "additive-manufacturing",
    responseLabel: "Tensile Strength (MPa)",
    designConfig: {
      title: "2^(4-1) Res IV Polymer Process Protocol (Anonymous Factors A..D)",
      factors: 4,
      fractionPower: 1,
      replicates: 1,
      blocks: 2,
      seed: "polymer-3dprint-2026",
    },
    privateFactorMap: {
      A: { name: "Nozzle Temp", low: "205 C", high: "225 C" },
      B: { name: "Layer Height", low: "0.12 mm", high: "0.24 mm" },
      C: { name: "Print Speed", low: "40 mm/s", high: "80 mm/s" },
      D: { name: "Part Cooling Fan", low: "30%", high: "100%" },
    },
    privateHypothesis: "Non-espresso pilot scenario: check whether nozzle heat + thin layers lift PETG tensile strength without spool-batch drift.",
    formulaY: (lv) => Number((44.5 + 3.1 * lv.A - 2.4 * lv.B - 1.1 * lv.C - 0.8 * lv.D + 1.2 * lv.A * lv.B).toFixed(2)),
  },

  yates_potato: {
    id: "yates_potato",
    label: "Real data: 1933 potato trial, 7 plots missing",
    linkedProtocolId: null,
    domainTag: "field-trial",
    responseLabel: "Infection intensity",
    // Shown under the preset bar: provenance must travel with real data.
    sourceNote: "Real published data. Potato tuber infection under nitrogen, phosphorus and potassium, from F. Yates (1933), Empire Journal of Experimental Agriculture 1, 129-142, via the agridat R package (MIT). This is 4 of the original 10 blocks (B05 to B08), chosen because they hold 7 of the 9 missing plots. The source does not say why they are missing. Row order follows the data file, not the field layout.",
    designConfig: {
      title: "2^3 Field Trial in 4 Blocks (Yates 1933 Subset)",
      factors: 3,
      fractionPower: 0,
      replicates: 4,
      blocks: 4,
      seed: "yates-1933-b05-b08",
    },
    privateFactorMap: {
      A: { name: "Nitrogen", low: "None", high: "Applied" },
      B: { name: "Phosphorus", low: "None", high: "Applied" },
      C: { name: "Potassium", low: "None", high: "Applied" },
    },
    privateHypothesis: "Published historical data; nothing here is confidential.",
    // [run, N, P, K, y or null when missing, block]
    exactRows: [
      [1, -1, -1, -1, 3.34, 1], [2, 1, -1, -1, 3.29, 1], [3, -1, -1, 1, 2.94, 1], [4, -1, 1, -1, 4.49, 1],
      [5, 1, -1, 1, 3.99, 1], [6, 1, 1, -1, 3.26, 1], [7, -1, 1, 1, 3.77, 1], [8, 1, 1, 1, null, 1],
      [9, -1, -1, -1, 3.83, 2], [10, 1, -1, -1, 2.93, 2], [11, -1, -1, 1, 3.7, 2], [12, -1, 1, -1, 4.7, 2],
      [13, 1, -1, 1, 3.48, 2], [14, 1, 1, -1, 3.28, 2], [15, -1, 1, 1, null, 2], [16, 1, 1, 1, null, 2],
      [17, -1, -1, -1, 3.86, 3], [18, 1, -1, -1, null, 3], [19, -1, -1, 1, 3.82, 3], [20, -1, 1, -1, 3.86, 3],
      [21, 1, -1, 1, 3.8, 3], [22, 1, 1, -1, null, 3], [23, -1, 1, 1, 3.2, 3], [24, 1, 1, 1, 3.85, 3],
      [25, -1, -1, -1, 3.5, 4], [26, 1, -1, -1, 2.55, 4], [27, -1, -1, 1, 2.54, 4], [28, -1, 1, -1, null, 4],
      [29, 1, -1, 1, 3.68, 4], [30, 1, 1, -1, null, 4], [31, -1, 1, 1, 3.47, 4], [32, 1, 1, 1, 3.36, 4],
    ],
  },
};

export function presetIds() {
  return Object.keys(PRESET_CATALOG);
}

export function buildPresetInstance(presetId) {
  const spec = PRESET_CATALOG[presetId];
  if (!spec) {
    throw new Error(`Unknown preset "${presetId}".`);
  }

  let plan;
  let runs;
  if (spec.exactRows) {
    plan = generateFactorialPlan(spec.designConfig);
    // Replace runs with exact canonical order so Run 11 matches doe-paper Query #4 verbatim
    runs = spec.exactRows.map(([id, A, B, C, y, block = 1]) => {
      const pad = String(id).padStart(2, "0");
      return {
        runId: `R${pad}`,
        blindCode: `BLIND-${pad}`,
        runOrder: id,
        stdOrder: id,
        replicate: Math.ceil(id / 2 ** spec.designConfig.factors),
        plannedBlock: block,
        block,
        plannedLevels: { A, B, C },
        actualLevels: { A, B, C },
        status: y === null ? "dropped" : "completed",
        y,
        origin: "planned",
        note: y === null ? "Missing in the source" : (id === 11 && spec.id === "glitch_outlier" ? "Suspected sensor glitch" : ""),
      };
    });
    plan = { ...plan, runs: runs.map((r) => ({ ...r, plannedLevels: { ...r.plannedLevels }, actualLevels: { ...r.actualLevels } })) };
  } else {
    plan = generateFactorialPlan(spec.designConfig);
    runs = plan.runs.map((r) => {
      let y = null;
      if (spec.formulaY) {
        y = spec.formulaY(r.plannedLevels);
      } else if (spec.outcomesByKey) {
        const key = plan.factorCodes.map((c) => r.plannedLevels[c]).join(",");
        const base = spec.outcomesByKey[key] ?? 20;
        const shift = (spec.blockShift ?? 0) * (r.plannedBlock - 1);
        y = Number((base + shift).toFixed(2));
      }
      return {
        ...r,
        plannedLevels: { ...r.plannedLevels },
        actualLevels: { ...r.actualLevels },
        status: "completed",
        y,
      };
    });
  }

  return {
    presetId: spec.id,
    label: spec.label,
    linkedProtocolId: spec.linkedProtocolId,
    domainTag: spec.domainTag,
    responseLabel: spec.responseLabel,
    plan,
    runs,
    privateFactorMap: structuredClone(spec.privateFactorMap),
    privateHypothesis: spec.privateHypothesis,
  };
}

import { analyzeExperiment } from "./analysis.mjs";

// Cognizant AI Lab, doe-paper, sample query 2 (#2. Effect estimation).
// https://github.com/cognizant-ai-labs/doe-paper/blob/main/docs/doe/sample_queries.md
const Q2_ROWS = [
  [-1,-1,-1,45], [1,-1,-1,71], [-1,1,-1,48], [1,1,-1,65],
  [-1,-1,1,68], [1,-1,1,60], [-1,1,1,80], [1,1,1,65],
];
const Q2_EFFECTS = Object.freeze({ A: 5, B: 3.5, C: 11, "A:B": -4, "A:C": -16.5, "B:C": 5, "A:B:C": 0.5 });

export function evaluateTextbookQ2() {
  const factorCodes = ["A", "B", "C"];
  const rows = Q2_ROWS.map(([A, B, C, y], i) => ({
    runId: "R0" + (i + 1), stdOrder: i + 1, block: 1, plannedBlock: 1,
    plannedLevels: { A, B, C }, actualLevels: { A, B, C }, status: "completed", y,
  }));
  const fit = analyzeExperiment(rows, factorCodes, { include2FI: true, include3FI: true });
  const close = (actual, expected) => Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-4;
  const effects = Object.fromEntries((fit.anova ?? []).map((row) => [row.term, row.effectEstimate]));
  const pass = fit.ok && fit.residual.df === 0 && fit.anova.every((row) => row.pValue === null)
    && Object.entries(Q2_EFFECTS).every(([term, expected]) => close(effects[term], expected))
    && close(fit.lenth?.pse, 7.5);
  const detail = Object.keys(Q2_EFFECTS).map((term) => {
    const effect = effects[term];
    return term + "=" + (Number.isFinite(effect) ? (effect > 0 ? "+" : "") + Number(effect.toFixed(4)) : "N/A");
  }).join(", ") + "; Lenth PSE=" + (fit.lenth?.pse ?? "N/A");
  return { pass, detail, fit, effects };
}

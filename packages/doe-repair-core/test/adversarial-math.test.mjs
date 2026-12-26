// Adversarial mathematical and numerical stress tests for doe-repair-core (node:test, zero deps).
// Every expectation comes from an independent oracle (exact integer rank, brute-force word products,
// matroid rank of the full candidate pool, closed-form distributions), not from a previous output.
// Findings and rationale: .workflow/DOE_MATH_AUDIT.md (local file).

import test from "node:test";
import assert from "node:assert/strict";
import {
  STANDARD_FRACTIONS,
  analyzeExperiment,
  auditExecutionAgainstProtocol,
  buildModelMatrix,
  canonicalJson,
  columnPivotRank,
  computeAliasMatrix,
  computeDesignQuality,
  createPublicProtocolEnvelope,
  determinant,
  diagnoseRunSheet,
  fTestPValue,
  fitOLS,
  generateFactorialPlan,
  generateReplicationSheet,
  gramMatrix,
  invertMatrix,
  matMul,
  mulberry32,
  proposeRepairStrategies,
  roundNum,
  sha256Hex,
  tTestTwoSidedPValue,
  verifyProtocolIntegrity,
} from "../src/index.mjs";

const relErr = (actual, expected) => Math.abs(actual - expected) / Math.max(Math.abs(expected), Number.MIN_VALUE);
const complete = (runs, y = (r, i) => 10 + i + (i % 3)) => runs.map((r, i) => ({ ...r, status: "completed", y: y(r, i) }));
const product = (levels, word) => [...word].reduce((acc, code) => acc * levels[code], 1);

// Independent oracle: exact fraction-free (Bareiss) rank over the integers.
function exactRank(matrix) {
  const A = matrix.map((row) => row.map((v) => BigInt(v)));
  let rank = 0;
  let previous = 1n;
  for (let c = 0; c < (A[0]?.length ?? 0) && rank < A.length; c += 1) {
    const pivot = A.findIndex((row, r) => r >= rank && row[c] !== 0n);
    if (pivot === -1) continue;
    [A[rank], A[pivot]] = [A[pivot], A[rank]];
    for (let r = rank + 1; r < A.length; r += 1) {
      for (let j = c + 1; j < A[r].length; j += 1) {
        A[r][j] = (A[r][j] * A[rank][c] - A[r][c] * A[rank][j]) / previous;
      }
      A[r][c] = 0n;
    }
    previous = A[rank][c];
    rank += 1;
  }
  return rank;
}

// ---------------------------------------------------------------------------
// linalg.mjs
// ---------------------------------------------------------------------------

test("linalg: floating-point rank equals exact integer rank on 1,500 random coded matrices", () => {
  const rng = mulberry32(20261222);
  let deficient = 0;
  for (let trial = 0; trial < 1500; trial += 1) {
    const cols = 2 + Math.floor(rng() * 9);
    const rows = 1 + Math.floor(rng() * 14);
    const X = Array.from({ length: rows }, () => [1, ...Array.from({ length: cols - 1 }, () => (rng() < 0.5 ? -1 : 1))]);
    // Plant exact duplicates, negations and three-column sums, so aliasing is common.
    if (cols > 3 && rng() < 0.5) {
      const kind = Math.floor(rng() * 3);
      for (const row of X) row[cols - 1] = kind === 0 ? row[1] : (kind === 1 ? -row[1] : row[1] + row[2] - row[0]);
    }
    const expected = exactRank(X);
    const info = columnPivotRank(X);
    assert.equal(info.rank, expected);
    assert.equal(info.independentCols.length + info.dependentCols.length, cols);
    assert.equal(computeDesignQuality(X).fullRank, expected === cols);
    if (expected < cols) deficient += 1;
  }
  assert.ok(deficient > 300, `only ${deficient} deficient matrices were exercised`);
});

test("linalg: every reported alias relation holds on the actual rows", () => {
  const rng = mulberry32(41);
  let relations = 0;
  for (let trial = 0; trial < 300; trial += 1) {
    const plan = generateFactorialPlan({ factors: 4, blocks: 1 + Math.floor(rng() * 2), seed: `alias-${trial}` });
    const runs = plan.runs.filter(() => rng() < 0.35);
    if (!runs.length) continue;
    const alias = computeAliasMatrix(runs, plan.factorCodes, { lockedBlocks: [1, 2].slice(0, plan.blocks), strictLockedBlocks: true });
    const { X, terms } = buildModelMatrix(runs, plan.factorCodes, { lockedBlocks: [1, 2].slice(0, plan.blocks), strictLockedBlocks: true });
    const col = (name) => X.map((row) => row[terms.findIndex((t) => t.name === name)]);
    assert.equal(alias.linearDependencies.length, alias.requiredRank - alias.rank);
    for (const dep of alias.linearDependencies) {
      const simple = dep.relation.match(/^(.+) = (-?)(Intercept|Block\(2 vs 1\)|[A-D])$/);
      if (!simple) continue;
      const sign = simple[2] ? -1 : 1;
      assert.deepEqual(col(simple[1]), col(simple[3]).map((v) => sign * v), dep.relation);
      relations += 1;
    }
  }
  assert.ok(relations > 50);
});

test("linalg: non-finite matrix entries never count as an estimable (full-rank) design", () => {
  for (const bad of [NaN, undefined, Infinity, -Infinity]) {
    const X = [[1, -1], [1, 1], [1, bad]];
    assert.equal(columnPivotRank(X).rank, 0, String(bad));
    const quality = computeDesignQuality(X);
    assert.equal(quality.fullRank, false, String(bad));
    assert.equal(quality.dEfficiency, 0);
    assert.equal(fitOLS(X, [1, 2, 3]).ok, false, String(bad));
  }
});

test("linalg: near-singular designs are either solved accurately or refused, never silently wrong", () => {
  const plan = generateFactorialPlan({ factors: 3, seed: "near-singular" });
  const noise = [0.1, -0.2, 0.05, 0.3, -0.1, 0.2, -0.15, -0.05];
  const shapes = {
    // Factor A is constant except for a drift of eps in one run (A ~ Intercept).
    constant: { base: 0, levels: (lv, i, eps) => ({ ...lv, A: i === 0 ? 1 - eps : 1 }) },
    // Factor A tracks factor B except for a drift of eps in some runs (A ~ B).
    collinear: { base: 2, levels: (lv, i, eps) => ({ ...lv, A: lv.B + (i % 2 ? eps : 0) }) },
  };
  let solved = 0;
  let refused = 0;
  for (const [name, shape] of Object.entries(shapes)) {
    for (const eps of [1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8, 1e-9, 1e-12, 0]) {
      const runs = plan.runs.map((r, i) => ({ ...r, status: "completed", actualLevels: shape.levels(r.plannedLevels, i, eps) }));
      const { X } = buildModelMatrix(runs, plan.factorCodes);
      const y = X.map((row, i) => 10 * row[0] + 3 * row[1] - 2 * row[2] + row[3] + noise[i]);
      const fit = fitOLS(X, y);
      const label = `${name} eps=${eps}`;
      // One verdict everywhere: rank, VIF, and fit must agree.
      assert.equal(fit.ok, computeDesignQuality(X).fullRank, label);
      if (!fit.ok) {
        refused += 1;
        continue;
      }
      solved += 1;
      assert.ok(Number.isFinite(fit.quality.maxVif), `${label}: accepted fit has an infinite VIF`);
      // Oracle: the same model with the tiny direction rescaled to unit size is well conditioned.
      const reference = fitOLS(X.map((row) => [row[0], (row[1] - row[shape.base]) / eps, row[2], row[3]]), y);
      assert.ok(relErr(fit.beta[1], reference.beta[1] / eps) < 1e-4, `${label}: beta_A ${fit.beta[1]} vs ${reference.beta[1] / eps}`);
      assert.ok(relErr(fit.sse, reference.sse) < 1e-4, `${label}: SSE ${fit.sse} vs ${reference.sse}`);
    }
  }
  assert.ok(solved >= 6 && refused >= 6, `solved=${solved} refused=${refused}`);
});

test("linalg: a constant column is legitimate when the model has no intercept", () => {
  const X = [[1, 2], [-1, 2], [1, 2], [-1, 2]];
  const fit = fitOLS(X, [7, 1, 7.5, 0.5]);
  assert.equal(fit.ok, true, fit.reason);
  assert.ok(Math.abs(fit.beta[0] - 3.25) < 1e-12 && Math.abs(fit.beta[1] - 2) < 1e-12, String(fit.beta));
});

test("linalg: orthogonal 2^7 interaction model has exact determinant, inverse, VIF and no drift under a large offset", () => {
  const plan = generateFactorialPlan({ factors: 7, seed: "drift" });
  const { X, terms } = buildModelMatrix(plan.runs, plan.factorCodes, { include2FI: true });
  assert.deepEqual([X.length, terms.length], [128, 29]);
  const G = gramMatrix(X);
  assert.ok(G.every((row, i) => row.every((v, j) => v === (i === j ? 128 : 0))));
  assert.equal(determinant(G), 128 ** 29);
  assert.ok(invertMatrix(G).every((row, i) => row.every((v, j) => v === (i === j ? 1 / 128 : 0))));
  const quality = computeDesignQuality(X);
  assert.ok(Math.abs(quality.dEfficiency - 100) < 1e-9);
  assert.ok(Math.abs(quality.maxVif - 1) < 1e-12);
  const beta = terms.map((_, j) => (j % 2 ? 1 : -1) * (j + 1) / 8);
  const y = X.map((row) => 2 ** 40 + row.reduce((sum, v, j) => sum + v * beta[j], 0));
  const fit = fitOLS(X, y);
  for (let j = 1; j < beta.length; j += 1) assert.ok(Math.abs(fit.beta[j] - beta[j]) < 1e-9, terms[j].name);
});

test("linalg: inverse residual stays small while VIF climbs to 1e6", () => {
  for (const eps of [1, 0.3, 0.1, 1e-2, 2e-3]) {
    const X = [[1, -1, -1], [1, 1, 1 + eps], [1, -1, -1 - eps], [1, 1, 1], [1, 1, 1 - eps], [1, -1, -1 + eps / 2]];
    const G = gramMatrix(X);
    const I = matMul(G, invertMatrix(G));
    assert.ok(I.every((row, i) => row.every((v, j) => Math.abs(v - (i === j ? 1 : 0)) < 1e-8)), `eps=${eps}`);
  }
});

test("linalg: F and t p-values match closed forms, including extreme tails", () => {
  for (const t of [0, 1e-8, 0.1, 1, 2.5, 12.706, 1e3, 1e6, 1e10]) {
    const df1 = t > 1 ? (2 / Math.PI) * Math.atan(1 / t) : 1 - (2 / Math.PI) * Math.atan(t);
    // 1 - t/sqrt(2+t^2), rearranged so it does not cancel in the tail.
    const root = Math.sqrt(2 + t * t);
    const df2 = 2 / (root * (root + t));
    assert.ok(relErr(tTestTwoSidedPValue(t, 1), df1) < 1e-7, `df=1 t=${t}`);
    assert.ok(relErr(tTestTwoSidedPValue(-t, 2), df2) < 1e-7, `df=2 t=${t}`);
  }
  // F(2, d2) has survival function (1 + 2F/d2)^(-d2/2).
  for (const F of [0.01, 1, 10, 500]) {
    for (const d2 of [1, 3, 10, 100]) assert.ok(relErr(fTestPValue(F, 2, d2), (1 + 2 * F / d2) ** (-d2 / 2)) < 1e-7, `F=${F} d2=${d2}`);
  }
  for (const bad of [NaN, Infinity]) assert.equal(fTestPValue(bad, 1, 3), null);
});

test("linalg: roundNum returns a finite number or null across the whole double range", () => {
  for (const v of [0, -0, 5e-324, 1e-7, 1.23456, 1e15, 1e306, Number.MAX_VALUE, -Number.MAX_VALUE]) {
    const out = roundNum(v);
    assert.ok(Number.isFinite(out), `${v} -> ${out}`);
    assert.ok(Math.abs(out - v) <= 1e-4 || relErr(out, v) < 1e-12, `${v} -> ${out}`);
  }
  for (const v of [NaN, Infinity, -Infinity, null, undefined]) assert.equal(roundNum(v), null);
});

// ---------------------------------------------------------------------------
// design.mjs
// ---------------------------------------------------------------------------

test("design: every catalogued k/p/block/replicate combination is balanced, full rank, or refused", () => {
  let built = 0;
  let refused = 0;
  for (let k = 2; k <= 7; k += 1) {
    for (let p = 0; k - p >= 2; p += 1) {
      if (p > 0 && !STANDARD_FRACTIONS[`${k}-${p}`]) continue;
      for (let blocks = 1; blocks <= 4; blocks += 1) {
        for (let replicates = 1; replicates <= 4; replicates += 1) {
          const label = `k=${k} p=${p} blocks=${blocks} reps=${replicates}`;
          const config = { factors: k, fractionPower: p, blocks, replicates, seed: "sweep" };
          let plan;
          try {
            plan = generateFactorialPlan(config);
          } catch (err) {
            assert.match(err.message, /full-rank/, label);
            refused += 1;
            continue;
          }
          built += 1;
          assert.equal(plan.runs.length, 2 ** (k - p) * replicates, label);
          assert.ok(plan.runs.every((r) => plan.factorCodes.every((c) => Math.abs(r.plannedLevels[c]) === 1)), label);
          const counts = new Map();
          for (const r of plan.runs) {
            const key = plan.factorCodes.map((c) => r.plannedLevels[c]).join();
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          assert.equal(counts.size, 2 ** (k - p), label);
          assert.ok([...counts.values()].every((n) => n === replicates), label);
          assert.deepEqual([...new Set(plan.runs.map((r) => r.plannedBlock))].sort(), [1, 2, 3, 4].slice(0, blocks), label);
          assert.equal(new Set(plan.runs.map((r) => r.runId)).size, plan.runs.length, label);
          const { X, terms } = buildModelMatrix(plan.runs, plan.factorCodes, { includeBlock: blocks > 1 });
          assert.equal(exactRank(X), terms.length, label);
          if (p > 0) assert.equal(plan.resolution, STANDARD_FRACTIONS[`${k}-${p}`].resolution, label);
        }
      }
    }
  }
  assert.ok(built > 200 && refused > 0, `built=${built} refused=${refused}`);
  const again = { factors: 7, fractionPower: 3, blocks: 4, replicates: 2, seed: "sweep" };
  assert.deepEqual(generateFactorialPlan(again), generateFactorialPlan(again));
});

test("design: GF(2) defining relation equals the brute-force set of constant word products", () => {
  const cases = Object.values(STANDARD_FRACTIONS).map((f) => ({ factors: f.k, fractionPower: f.p }));
  cases.push({ factors: 4, fractionPower: 1, generators: ["D=-ABC"] });
  cases.push({ factors: 5, fractionPower: 2, generators: ["D=-AB", "E=-AC"] });
  cases.push({ factors: 5, fractionPower: 2, generators: ["D=ABC", "E=-AD"] });
  for (const config of cases) {
    const plan = generateFactorialPlan({ ...config, seed: "gf2" });
    const constant = new Set(["I"]);
    for (let mask = 1; mask < 1 << plan.factors; mask += 1) {
      const word = plan.factorCodes.filter((_, i) => mask & (1 << i)).join("");
      const values = new Set(plan.runs.map((r) => product(r.plannedLevels, word)));
      if (values.size === 1) constant.add(`${values.has(-1) ? "-" : ""}${word}`);
    }
    assert.deepEqual(new Set(plan.definingWords), constant, JSON.stringify(config));
  }
});

test("design: generator order does not matter and circular generators are refused", () => {
  const ordered = generateFactorialPlan({ factors: 5, fractionPower: 2, generators: ["D=ABC", "E=AD"], seed: "order" });
  const swapped = generateFactorialPlan({ factors: 5, fractionPower: 2, generators: ["E=AD", "D=ABC"], seed: "order" });
  assert.ok(swapped.runs.every((r) => swapped.factorCodes.every((c) => Math.abs(r.plannedLevels[c]) === 1)));
  assert.deepEqual(swapped.runs.map((r) => ({ ...r.plannedLevels })), ordered.runs.map((r) => ({ ...r.plannedLevels })));
  assert.equal(swapped.definingRelation, ordered.definingRelation);
  assert.throws(() => generateFactorialPlan({ factors: 5, fractionPower: 2, generators: ["D=AE", "E=AD"] }), /circular/i);
});

test("design: out-of-range and aliased configurations fail closed", () => {
  for (const bad of [
    { factors: 1 }, { factors: 8 }, { factors: 2.5 }, { factors: NaN }, { factors: 3, fractionPower: 2 },
    { factors: 3, fractionPower: -1 }, { factors: 3, replicates: 0 }, { factors: 3, replicates: 5 },
    { factors: 3, blocks: 0 }, { factors: 3, blocks: 5 }, { factors: 4, fractionPower: 1, generators: ["D=A"] },
    { factors: 5, fractionPower: 2, generators: ["D=AB", "D=AC"] }, { factors: 4, fractionPower: 1, generators: ["D=AD"] },
    { factors: 4, fractionPower: 1, generators: ["D=AA"] }, { factors: 4, fractionPower: 1, generators: ["D=AZ"] },
  ]) assert.throws(() => generateFactorialPlan(bad), Error, JSON.stringify(bad));
});

// ---------------------------------------------------------------------------
// repair.mjs
// ---------------------------------------------------------------------------

// Rows form a linear matroid: if pool + active rows span the model, exactly (required - rank) added
// rows suffice. That gives an exact feasibility oracle for a bounded rescue search.
function rescueOracle(proposal, runs, codes) {
  const { blocks, current, kind } = proposal.comparisonBasis;
  const rows = (list) => buildModelMatrix(list, codes, { lockedBlocks: blocks, strictLockedBlocks: kind === "locked" }).X;
  const active = runs.filter((r) => r.status === "completed");
  const pool = proposal.searchScope.repairBlocks.flatMap((block) => Array.from({ length: 1 << codes.length }, (_, m) => ({
    block, actualLevels: Object.fromEntries(codes.map((c, i) => [c, (m >> i) & 1 ? 1 : -1])),
  })));
  return {
    deficit: current.requiredRank - exactRank(rows(active)),
    spans: pool.length > 0 && exactRank(rows([...active, ...pool])) === current.requiredRank,
    rankWith: (added) => exactRank(rows([...active, ...added])),
  };
}

function checkRescue(plan, runs, options, stats, label) {
  if (!runs.some((r) => r.status === "completed")) return;
  const proposal = proposeRepairStrategies(plan, runs, options);
  if (proposal.comparisonBasis.current.fullRank) return;
  const oracle = rescueOracle(proposal, runs, plan.factorCodes);
  const { requiredRank } = proposal.comparisonBasis.current;
  for (const s of proposal.strategies) {
    assert.equal(s.restoresFullRank, oracle.rankWith(s.addedRuns) === requiredRank, `${label} ${s.id}: false rank claim`);
    assert.ok(s.addedRuns.every((r) => proposal.searchScope.repairBlocks.includes(r.block)), `${label} ${s.id}: block outside scope`);
  }
  if (!oracle.spans) {
    assert.equal(proposal.recommendedId, null, `${label}: recommended an impossible repair`);
    stats.impossible += 1;
  } else if (oracle.deficit <= proposal.searchScope.maxCompositeAddedRuns) {
    const rescue = proposal.strategies.find((s) => s.id === "d_optimal_rescue");
    assert.equal(rescue?.restoresFullRank, true, `${label}: missed a rank-restoring repair of ${oracle.deficit} run(s)`);
    assert.notEqual(proposal.recommendedId, null, label);
    stats.feasible += 1;
  }
}

test("repair: bounded search never misses a feasible rank-restoring repair (all 255 loss patterns on three 8-run plans)", () => {
  const stats = { feasible: 0, impossible: 0 };
  for (const config of [{ factors: 3 }, { factors: 3, blocks: 2 }, { factors: 4, fractionPower: 1, blocks: 2 }]) {
    const plan = generateFactorialPlan({ ...config, seed: "exhaustive" });
    for (let mask = 0; mask < 255; mask += 1) {
      const runs = plan.runs.map((r, i) => ((mask >> i) & 1 ? { ...r, status: "spoiled" } : { ...r, status: "completed", y: i }));
      checkRescue(plan, runs, {}, stats, `${JSON.stringify(config)} mask=${mask}`);
    }
  }
  assert.ok(stats.feasible > 250, JSON.stringify(stats));
});

test("repair: seeded fuzz with drops, block drift 1..6 and availability limits agrees with the matroid oracle", () => {
  const rng = mulberry32(528);
  const pick = (n) => Math.floor(rng() * n);
  const stats = { feasible: 0, impossible: 0 };
  for (let trial = 0; trial < 400; trial += 1) {
    const factors = 2 + pick(3);
    const plan = generateFactorialPlan({ factors, blocks: factors === 2 ? 1 : 1 + pick(2), replicates: 1 + pick(2), seed: `fuzz-${trial}` });
    const keep = 0.2 + rng() * 0.4;
    const runs = plan.runs.map((r, i) => (rng() > keep
      ? { ...r, status: "dropped" }
      : { ...r, status: "completed", y: i, block: rng() < 0.2 ? 1 + pick(6) : r.block }));
    const options = [{}, { repairBlock: 1 + pick(6) }, { availableBlocks: [1, 2, 3, 4, 5, 6].filter(() => rng() < 0.4) }][pick(3)];
    checkRescue(plan, runs, options, stats, `trial=${trial} ${JSON.stringify(options)}`);
  }
  assert.ok(stats.feasible > 150 && stats.impossible > 10, JSON.stringify(stats));
});

test("repair: pair enumeration stays within 528 pairs, block scope 1..6, and is deterministic and non-mutating", () => {
  const plan = generateFactorialPlan({ factors: 4, blocks: 2, seed: "pairs" });
  const runs = plan.runs.map((r, i) => (i % 3 === 0 ? { ...r, status: "completed", y: i } : { ...r, status: "dropped" }));
  const before = JSON.stringify([plan, runs]);
  const first = proposeRepairStrategies(plan, runs, { availableBlocks: [1, 2] });
  const n = first.searchScope.treatmentBlockChoices;
  assert.deepEqual([n, (n * (n + 1)) / 2], [32, 528]);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(JSON.stringify(proposeRepairStrategies(structuredClone(plan), structuredClone(runs), { availableBlocks: [2, 1, 2] })), JSON.stringify(first));
  }
  assert.equal(JSON.stringify([plan, runs]), before);
  for (const block of [1, 6]) assert.deepEqual(proposeRepairStrategies(plan, runs, { repairBlock: block }).searchScope.repairBlocks, [block]);
  for (const block of [0, 7, -1, 1.5, NaN, Infinity, "2", null]) {
    const refused = proposeRepairStrategies(plan, runs, { repairBlock: block });
    assert.deepEqual([refused.searchScope.repairBlocks, refused.recommendedId], [[], null], String(block));
  }
});

// ---------------------------------------------------------------------------
// analysis.mjs and estimability consistency
// ---------------------------------------------------------------------------

test("analysis: only real finite measurements count as y, and diagnosis agrees with ANOVA", () => {
  const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: "y-gate" });
  const options = { lockedBlocks: [1, 2], include2FI: false };
  const count = (y) => {
    const runs = complete(plan.runs).map((r, i) => (i === 0 ? { ...r, y } : r));
    const fit = analyzeExperiment(runs, plan.factorCodes, options);
    assert.equal(fit.completedCount, diagnoseRunSheet(plan, runs).measuredCount, `counts disagree for ${JSON.stringify(y)}`);
    return fit.completedCount;
  };
  for (const y of [NaN, Infinity, -Infinity, null, undefined, "", "   ", "\t\n", "abc", "1e999", "NaN", true, false, [], [7], {}]) {
    assert.equal(count(y), 7, `accepted ${JSON.stringify(y)} (${String(y)}) as a measurement`);
  }
  for (const y of [0, -0, 5e-324, 1e308, -1e308, "52.1", " 7 ", "1e3"]) assert.equal(count(y), 8, `rejected ${y}`);
});

test("analysis: extreme finite responses never leak NaN or Infinity into the report", () => {
  const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: "extreme" });
  for (const scale of [5e-324, 1e-300, 1, 1e150, 1e300, Number.MAX_VALUE]) {
    const runs = complete(plan.runs, (r, i) => (i % 2 ? scale : -scale) * (i > 4 ? 0.5 : 1));
    const fit = analyzeExperiment(runs, plan.factorCodes, { lockedBlocks: [1, 2], include2FI: false });
    assert.equal(fit.ok, true);
    const walk = (v, path) => {
      if (typeof v === "number") assert.ok(Number.isFinite(v), `scale=${scale}: ${path}=${v}`);
      else if (v && typeof v === "object") for (const [k, item] of Object.entries(v)) walk(item, `${path}.${k}`);
    };
    // Raw effectEstimate is documented as full precision and 2*beta can exceed the double range at MAX_VALUE.
    walk({ ...fit, anova: fit.anova.map(({ effectEstimate, ...row }) => row) }, "fit");
  }
});

test("estimability: diagnosis, audit, and ANOVA give one verdict for random loss, drift, and malformed levels", async () => {
  const rng = mulberry32(77);
  const seen = { full: 0, deficient: 0 };
  for (let trial = 0; trial < 300; trial += 1) {
    const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: `verdict-${trial}` });
    const envelope = await createPublicProtocolEnvelope(plan, { createdAt: "2026-12-22" });
    const mode = trial % 4;
    const runs = complete(plan.runs).filter(() => rng() < 0.8).map((r, i) => {
      if (mode === 1 && i === 0) return { ...r, block: 3 };
      if (mode === 2) return { ...r, actualLevels: { ...r.actualLevels, A: 1 + (i === 0 ? 10 ** -(4 + (trial % 9)) : 0) } };
      if (mode === 3 && i === 0) return { ...r, actualLevels: { B: 1, C: 1 } };
      return r;
    });
    const diagnosis = diagnoseRunSheet(plan, runs);
    const audit = await auditExecutionAgainstProtocol(envelope, runs);
    const label = `trial=${trial} mode=${mode} n=${runs.length}`;
    assert.equal(audit.statisticalImpact.fullRank, diagnosis.current.fullRank, label);
    assert.equal(audit.statisticalImpact.reportedRank, diagnosis.current.rank, label);
    assert.equal(diagnosis.severity === "rank_deficient", !diagnosis.current.fullRank, label);
    const fit = analyzeExperiment(runs, plan.factorCodes, { lockedBlocks: [1, 2], include2FI: false });
    assert.equal(fit.ok, diagnosis.current.fullRank, `${label}: ${fit.reason}`);
    assert.equal(fit.requiredRank, 5);
    seen[diagnosis.current.fullRank ? "full" : "deficient"] += 1;
  }
  assert.ok(seen.full > 50 && seen.deficient > 50, JSON.stringify(seen));
});

// ---------------------------------------------------------------------------
// protocol.mjs
// ---------------------------------------------------------------------------

test("audit: missing or non-numeric factor levels are deviations, never VERIFIED_COMPLETE", async () => {
  const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: "levels" });
  const envelope = await createPublicProtocolEnvelope(plan, { createdAt: "2026-12-22" });
  for (const actualLevels of [{}, { A: 1, B: 1 }, { A: "oops", B: 1, C: 1 }, { A: null, B: 1, C: 1 }, { A: "", B: 1, C: 1 }, { A: NaN, B: 1, C: 1 }]) {
    const runs = complete(plan.runs).map((r, i) => (i === 0 ? { ...r, actualLevels } : r));
    const label = JSON.stringify(actualLevels);
    const audit = await auditExecutionAgainstProtocol(envelope, runs);
    assert.equal(audit.verdict, "DEVIATIONS_FOUND", label);
    assert.deepEqual(audit.offTargetRuns.map((r) => r.runId), [runs[0].runId], label);
    assert.equal(audit.modelStatus, "MODEL_RANK_DEFICIENT", label);
    const diagnosis = diagnoseRunSheet(plan, runs);
    assert.deepEqual([diagnosis.offTargetRunIds, diagnosis.severity], [[runs[0].runId], "rank_deficient"], label);
  }
});

test("audit: compliance counts stay truthful with spoiled, relabelled, planned, and extra rows", async () => {
  const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: "counts" });
  const envelope = await createPublicProtocolEnvelope(plan, { createdAt: "2026-12-22" });
  const runs = complete(plan.runs);
  const repair = { runId: "R09-FIX", origin: "repair", block: 1, plannedLevels: { A: 1, B: 1, C: 1 }, status: "completed" };
  const audit = (rows) => auditExecutionAgainstProtocol(envelope, rows);

  const clean = await audit(runs);
  assert.deepEqual([clean.verdict, clean.matchedCompletedCount, clean.statisticalImpact.inModelDEfficiency], ["VERIFIED_COMPLETE", 8, 100]);
  // A spoiled repair row contributes nothing and must not eat into the planned-run count.
  assert.equal((await audit([...runs, { ...repair, status: "spoiled" }])).matchedCompletedCount, 8);
  const repaired = await audit([...runs, repair]);
  assert.deepEqual([repaired.matchedCompletedCount, repaired.repairRunCount], [8, 1]);
  // A planned run relabelled origin:"repair" is still one row, not two.
  const relabelled = await audit(runs.map((r, i) => (i === 0 ? { ...r, origin: "repair" } : r)));
  assert.deepEqual([relabelled.matchedCompletedCount, relabelled.statisticalImpact.inModelDEfficiency], [8, 100]);
  // A row still marked "planned" was never executed.
  const pending = await audit(runs.map((r, i) => (i === 0 ? { ...r, status: "planned", y: null } : r)));
  assert.deepEqual([pending.verdict, pending.missingRuns.length, pending.matchedCompletedCount], ["MISSING_RUNS_DETECTED", 1, 7]);
  // A planned (unexecuted) repair must not be credited with restoring rank.
  const lost = runs.filter((r) => r.plannedLevels.A === -1);
  const promised = await audit([...lost, { ...repair, status: "planned" }]);
  assert.equal(promised.statisticalImpact.fullRank, false);
  assert.equal((await audit([...lost, repair])).statisticalImpact.fullRank, true);
  assert.equal((await audit([...runs, runs[0]])).verdict, "DEVIATIONS_FOUND");
});

test("protocol: canonical JSON and SHA-256 are invariant to key order and JSON transport", async () => {
  const shuffle = (value, rng) => {
    if (Array.isArray(value)) return value.map((v) => shuffle(v, rng));
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map((e) => [rng(), e]).sort((a, b) => a[0] - b[0]).map(([, [k, v]]) => [k, shuffle(v, rng)]));
  };
  const doc = {
    z: 1, a: { "10": "ten", "9": "nine", b: [{ y: 1, x: [] }, {}, null, false] }, "": "empty key", "é": "NFC", "e\u0301": "NFD",
    emoji: "🧪\u2028\u0000\"\\", lone: "\ud800", "__proto__x": 1, floats: [0.1 + 0.2, 1e21, 1e-7, -0, 5e-324, 2 ** 53, Number.MAX_VALUE],
  };
  const canonical = canonicalJson(doc);
  const digest = await sha256Hex(canonical);
  assert.equal(canonicalJson(JSON.parse(canonical)), canonical);
  for (let i = 0; i < 50; i += 1) {
    const variant = JSON.parse(JSON.stringify(shuffle(doc, mulberry32(i))));
    assert.equal(await sha256Hex(canonicalJson(variant)), digest);
  }
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(canonicalJson({ b: 1, a: [1, { d: undefined, c: 2 }] }), '{"a":[1,{"c":2}],"b":1}');
  // Distinct content keeps distinct commitments (no Unicode normalization, no type coercion).
  const variants = [{ v: 1 }, { v: "1" }, { v: null }, { v: [] }, { v: {} }, { v: "é" }, { v: "e\u0301" }, { v: 0.1 }, { v: 0.1 + Number.EPSILON }, {}];
  assert.equal(new Set(variants.map(canonicalJson)).size, variants.length);
});

test("protocol: values JSON cannot represent never produce an ambiguous commitment", async () => {
  // Array holes follow JSON.stringify, so the hash survives transport.
  assert.equal(canonicalJson([undefined, 1]), "[null,1]");
  assert.equal(canonicalJson({ f: () => 1, a: 1 }), '{"a":1}');
  for (const bad of [NaN, Infinity, -Infinity]) assert.throws(() => canonicalJson({ v: [bad] }), /non-finite/i);
  const plan = generateFactorialPlan({ factors: 3, seed: "nonfinite" });
  const envelope = await createPublicProtocolEnvelope(plan, { createdAt: "2026-12-22" });
  assert.equal(envelope.resolution, null);
  for (const resolution of [NaN, Infinity]) {
    const check = await verifyProtocolIntegrity({ ...envelope, resolution });
    assert.equal(check.valid, false, `resolution=${resolution} passed as null`);
  }
  const broken = { ...plan, runs: plan.runs.map((r, i) => (i ? r : { ...r, plannedLevels: { ...r.plannedLevels, A: undefined } })) };
  await assert.rejects(createPublicProtocolEnvelope(broken), /non-finite/i);
});

test("protocol: any single-field change breaks the seal, and replication sheets preserve every treatment", async () => {
  const plan = generateFactorialPlan({ factors: 4, fractionPower: 1, blocks: 2, seed: "seal" });
  const envelope = JSON.parse(JSON.stringify(await createPublicProtocolEnvelope(plan, { createdAt: "2026-12-22" })));
  assert.equal((await verifyProtocolIntegrity(envelope)).valid, true);
  let mutations = 0;
  const mutate = async (node, path) => {
    for (const key of Object.keys(node)) {
      if (path.length === 0 && key === "commitmentSha256") continue;
      if (node[key] && typeof node[key] === "object") {
        await mutate(node[key], [...path, key]);
        continue;
      }
      const copy = structuredClone(envelope);
      const target = path.reduce((acc, k) => acc[k], copy);
      target[key] = typeof node[key] === "number" ? node[key] + 1 : `${node[key]} `;
      assert.equal((await verifyProtocolIntegrity(copy)).valid, false, [...path, key].join("."));
      mutations += 1;
    }
  };
  await mutate(envelope, []);
  assert.ok(mutations > 70, `mutations=${mutations}`);
  const sheet = generateReplicationSheet(envelope, "lab-b");
  const signature = (runs) => runs.map((r) => canonicalJson([r.runId, r.plannedBlock, r.plannedLevels])).sort();
  assert.deepEqual(signature(sheet.runs), signature(envelope.plannedRuns));
});

test("audit: the compliance text counts only runs carried out as planned, and names a total loss", async () => {
  const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: "wording" });
  const envelope = await createPublicProtocolEnvelope(plan, { createdAt: "2026-12-26" });
  const runs = complete(plan.runs);
  const otherBlock = (r) => (r.plannedBlock === 1 ? 2 : 1);
  const offTarget = (r) => ({ ...r.plannedLevels, A: r.plannedLevels.A / 2 });
  const edit = (changes) => auditExecutionAgainstProtocol(envelope, runs.map((r, i) => ({ ...r, ...changes[i]?.(r) })));

  const lostAndMoved = await edit({ 0: () => ({ status: "spoiled" }), 1: (r) => ({ block: otherBlock(r) }) });
  assert.equal(lostAndMoved.runComplianceStatus, "6/8 planned runs matched (1 missing, 1 shifted)");
  assert.equal(lostAndMoved.matchedCompletedCount, 7);
  // One run that is both moved and off target is one deviating run, not two.
  const both = await edit({ 0: (r) => ({ block: otherBlock(r), actualLevels: offTarget(r) }), 1: (r) => ({ actualLevels: offTarget(r) }) });
  assert.equal(both.runComplianceStatus, "6/8 planned runs matched (0 missing, 1 shifted, 2 off target)");
  assert.equal((await edit({})).runComplianceStatus, "8/8 runs match protocol");

  const none = await auditExecutionAgainstProtocol(envelope, plan.runs.map((r) => ({ ...r, status: "planned" })));
  assert.equal(none.runComplianceStatus, "0/8 planned runs matched (8 missing, 0 shifted)");
  assert.match(none.summary, /Locked model rank-deficient \(0\/5\): no term can be estimated\./);
  assert.equal(none.modelEstimabilityStatus, "Model rank-deficient (0/5 — no term can be estimated)");
});

test("diagnosis: losing every run names every effect as lost instead of an empty list", () => {
  const plan = generateFactorialPlan({ factors: 3, blocks: 2, seed: "all-lost" });
  const diagnosis = diagnoseRunSheet(plan, complete(plan.runs).map((r) => ({ ...r, status: "spoiled" })));
  assert.deepEqual([diagnosis.current.rank, diagnosis.current.requiredRank], [0, 5]);
  assert.deepEqual(diagnosis.current.unestimableTerms, ["Block(2 vs 1)", "A", "B", "C"]);
  assert.deepEqual(diagnosis.affectedTerms.map((t) => [t.term, t.unestimable]),
    diagnosis.current.unestimableTerms.map((term) => [term, true]));
  assert.match(diagnosis.decisionSummary.whatCanBeConcluded, /lost rank \(0\/5\)\. No term can be estimated\./);
  assert.doesNotMatch(diagnosis.decisionSummary.whatCanBeConcluded, /\[\]/);
});

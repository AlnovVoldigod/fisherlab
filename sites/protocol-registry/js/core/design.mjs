// Exact 2^k and 2^(k-p) factorial design generator, GF(2) defining relation solver,
// deterministic seeded randomization, and design matrix builder.

import { columnPivotRank, toNumber } from "./linalg.mjs";

export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/**
 * Standard minimum-aberration fractional factorial catalog.
 */
export const STANDARD_FRACTIONS = {
  "3-1": { k: 3, p: 1, runs: 4, resolution: 3, generators: ["C=AB"] },
  "4-1": { k: 4, p: 1, runs: 8, resolution: 4, generators: ["D=ABC"] },
  "5-1": { k: 5, p: 1, runs: 16, resolution: 5, generators: ["E=ABCD"] },
  "5-2": { k: 5, p: 2, runs: 8, resolution: 3, generators: ["D=AB", "E=AC"] },
  "6-1": { k: 6, p: 1, runs: 32, resolution: 6, generators: ["F=ABCDE"] },
  "6-2": { k: 6, p: 2, runs: 16, resolution: 4, generators: ["E=ABC", "F=BCD"] },
  "6-3": { k: 6, p: 3, runs: 8, resolution: 3, generators: ["D=AB", "E=AC", "F=BC"] },
  "7-1": { k: 7, p: 1, runs: 64, resolution: 7, generators: ["G=ABCDEF"] },
  "7-2": { k: 7, p: 2, runs: 32, resolution: 4, generators: ["F=ABCD", "G=ABDE"] },
  "7-3": { k: 7, p: 3, runs: 16, resolution: 4, generators: ["E=ABC", "F=BCD", "G=ACD"] },
  "7-4": { k: 7, p: 4, runs: 8, resolution: 3, generators: ["D=AB", "E=AC", "F=BC", "G=ABC"] },
};

export function factorCodesFor(count) {
  if (!Number.isInteger(count) || count < 2 || count > 8) {
    throw new Error(`Factor count must be an integer between 2 and 8 (got ${count}).`);
  }
  return LETTERS.slice(0, count);
}

/**
 * Deterministic string -> 32-bit seed (FNV-1a) + Mulberry32 PRNG.
 */
export function hashSeed(seedInput) {
  const str = String(seedInput ?? "fisherlab-seed");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function popcount(mask) {
  let x = mask >>> 0;
  let c = 0;
  while (x) {
    x &= x - 1;
    c += 1;
  }
  return c;
}

export function maskToWord(mask, factorCodes) {
  if (mask === 0) return "I";
  let out = "";
  for (let i = 0; i < factorCodes.length; i += 1) {
    if (mask & (1 << i)) out += factorCodes[i];
  }
  return out;
}

export function wordToMask(word, factorCodes) {
  const clean = String(word).trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!clean || clean === "I") return 0;
  let mask = 0;
  for (const ch of clean) {
    const idx = factorCodes.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Unknown factor letter "${ch}" in word "${word}". Expected one of ${factorCodes.join(", ")}.`);
    }
    mask ^= 1 << idx;
  }
  return mask;
}

/**
 * Parses generator syntax such as "E=ABC" or "E=-ABC".
 */
export function parseGenerator(genStr, factorCodes) {
  const raw = String(genStr).replace(/\s+/g, "").toUpperCase();
  const match = raw.match(/^([A-Z])=([+-]?)([A-Z]+)$/);
  if (!match) {
    throw new Error(`Invalid generator "${genStr}". Use syntax like "E=ABC" or "D=-ABC".`);
  }
  const target = match[1];
  const sign = match[2] === "-" ? -1 : 1;
  const expr = match[3];
  const targetIdx = factorCodes.indexOf(target);
  if (targetIdx === -1) {
    throw new Error(`Generator target "${target}" is outside factor list [${factorCodes.join(", ")}].`);
  }
  const exprMask = wordToMask(expr, factorCodes);
  if (exprMask === 0) {
    throw new Error(`Generator "${genStr}" must multiply at least one base factor.`);
  }
  if (exprMask & (1 << targetIdx)) {
    throw new Error(`Generator "${genStr}" cannot reference "${target}" on both sides.`);
  }
  return {
    raw: `${target}=${sign < 0 ? "-" : ""}${maskToWord(exprMask, factorCodes)}`,
    target,
    targetIdx,
    sign,
    exprMask,
    wordMask: exprMask | (1 << targetIdx),
  };
}

/**
 * Exact GF(2) Defining Relation & Symbolic Alias Chain Solver.
 */
export function computeDefiningRelation(factorCodes, generatorStrings = []) {
  const parsed = generatorStrings.map((g) => parseGenerator(g, factorCodes));
  const p = parsed.length;
  const wordMap = new Map();
  wordMap.set(0, { mask: 0, sign: 1, word: "I", length: 0 });

  const subsetCount = 1 << p;
  for (let s = 1; s < subsetCount; s += 1) {
    let mask = 0;
    let sign = 1;
    for (let bit = 0; bit < p; bit += 1) {
      if (s & (1 << bit)) {
        mask ^= parsed[bit].wordMask;
        sign *= parsed[bit].sign;
      }
    }
    if (!wordMap.has(mask)) {
      wordMap.set(mask, {
        mask,
        sign,
        word: maskToWord(mask, factorCodes),
        length: popcount(mask),
      });
    }
  }

  const words = Array.from(wordMap.values()).sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    return a.word.localeCompare(b.word);
  });

  const nonIdentity = words.filter((w) => w.mask !== 0);
  const resolution = nonIdentity.length
    ? Math.min(...nonIdentity.map((w) => w.length))
    : null;

  const relationText = words
    .map((w, idx) => {
      if (idx === 0) return "I";
      return `${w.sign < 0 ? "-" : ""}${w.word}`;
    })
    .join(" = ");

  // Compute alias chains for main effects (and 2FI aliases up to order 3)
  const mainAliases = {};
  for (let i = 0; i < factorCodes.length; i += 1) {
    const baseMask = 1 << i;
    const aliases = [];
    for (const w of nonIdentity) {
      const aliasedMask = baseMask ^ w.mask;
      const len = popcount(aliasedMask);
      if (len >= 1 && len <= 3) {
        aliases.push({
          term: maskToWord(aliasedMask, factorCodes),
          order: len,
          sign: w.sign,
        });
      }
    }
    aliases.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.term.localeCompare(b.term)));
    mainAliases[factorCodes[i]] = aliases;
  }

  const twoFactorAliases = {};
  for (let i = 0; i < factorCodes.length; i += 1) {
    for (let j = i + 1; j < factorCodes.length; j += 1) {
      const baseMask = (1 << i) | (1 << j);
      const name = `${factorCodes[i]}${factorCodes[j]}`;
      const aliases = [];
      for (const w of nonIdentity) {
        const aliasedMask = baseMask ^ w.mask;
        const len = popcount(aliasedMask);
        if (len >= 1 && len <= 2) {
          aliases.push({
            term: maskToWord(aliasedMask, factorCodes),
            order: len,
            sign: w.sign,
          });
        }
      }
      aliases.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.term.localeCompare(b.term)));
      twoFactorAliases[name] = aliases;
    }
  }

  return {
    generators: parsed.map((g) => g.raw),
    words,
    wordCount: words.length,
    resolution,
    relationText,
    mainAliases,
    twoFactorAliases,
  };
}

/**
 * Generates a full 2^k or fractional 2^(k-p) design plan with optional replicates and blocking.
 */
export function generateFactorialPlan(config = {}) {
  const k = Number(config.factors ?? 3);
  const p = Number(config.fractionPower ?? 0);
  const replicates = Number(config.replicates ?? 1);
  const blocks = Number(config.blocks ?? 1);
  const seed = String(config.seed ?? "fisherlab-2026");

  if (!Number.isInteger(k) || k < 2 || k > 7) {
    throw new Error(`factors must be an integer between 2 and 7 (got ${k}).`);
  }
  if (!Number.isInteger(p) || p < 0 || k - p < 2) {
    throw new Error(`Invalid fractionPower=${p} for k=${k} factors (need at least 4 base runs).`);
  }
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 4) {
    throw new Error(`replicates must be an integer between 1 and 4 (got ${replicates}).`);
  }
  if (!Number.isInteger(blocks) || blocks < 1 || blocks > 4) {
    throw new Error(`blocks must be an integer between 1 and 4 (got ${blocks}).`);
  }

  const factorCodes = factorCodesFor(k);
  const baseCount = k - p;
  let generatorStrings = Array.isArray(config.generators) ? config.generators : null;

  if (p > 0 && (!generatorStrings || generatorStrings.length === 0)) {
    const key = `${k}-${p}`;
    const catalog = STANDARD_FRACTIONS[key];
    if (!catalog) {
      throw new Error(`No default generators for 2^(${k}-${p}). Supply explicit generators.`);
    }
    generatorStrings = catalog.generators;
  }
  if (p === 0) {
    generatorStrings = [];
  }

  const parsedGens = generatorStrings.map((g) => parseGenerator(g, factorCodes));
  if (parsedGens.length !== p) {
    throw new Error(`Expected ${p} generator(s) for 2^(${k}-${p}), received ${parsedGens.length}.`);
  }

  const baseIndices = [];
  const generatedSet = new Set(parsedGens.map((g) => g.targetIdx));
  for (let i = 0; i < k; i += 1) {
    if (!generatedSet.has(i)) baseIndices.push(i);
  }
  if (baseIndices.length !== baseCount) {
    throw new Error("Generator targets must be distinct factor letters.");
  }

  // Evaluate each generator only after the generated factors it refers to (e.g. "E=AD" after "D=ABC").
  const orderedGens = [];
  let resolvedMask = baseIndices.reduce((mask, i) => mask | (1 << i), 0);
  while (orderedGens.length < parsedGens.length) {
    const next = parsedGens.find((g) => !orderedGens.includes(g) && (g.exprMask & ~resolvedMask) === 0);
    if (!next) throw new Error(`Circular generators [${generatorStrings.join(", ")}]: define each factor from base factors.`);
    orderedGens.push(next);
    resolvedMask |= 1 << next.targetIdx;
  }

  const defining = computeDefiningRelation(factorCodes, generatorStrings);
  const baseRunCount = 1 << baseCount;
  const totalRunCount = baseRunCount * replicates;
  const lockedParamCount = 1 + (blocks > 1 ? blocks - 1 : 0) + k;
  if (totalRunCount < lockedParamCount) {
    throw new Error(
      `Cannot generate a full-rank 2^(${k}-${p}) design with ${blocks} block(s) and ${replicates} replicate(s): `
      + `${totalRunCount} run(s) cannot estimate ${lockedParamCount} locked parameters `
      + `(Intercept + ${blocks - 1} block contrast(s) + ${k} main effects). Reduce blocks or add replicates.`,
    );
  }

  // Build standard Yates-order base treatments (-1/+1)
  const baseTreatments = [];
  for (let row = 0; row < baseRunCount; row += 1) {
    const levels = {};
    for (let b = 0; b < baseCount; b += 1) {
      const bitVal = (row >> b) & 1 ? 1 : -1;
      levels[factorCodes[baseIndices[b]]] = bitVal;
    }
    for (const gen of orderedGens) {
      let prod = gen.sign;
      for (let i = 0; i < k; i += 1) {
        if (gen.exprMask & (1 << i)) {
          prod *= levels[factorCodes[i]];
        }
      }
      levels[gen.target] = prod;
    }
    baseTreatments.push(levels);
  }

  const minAliasOrderOf = (mask) => {
    let minOrder = popcount(mask);
    for (const w of defining.words) {
      const prodOrder = popcount(mask ^ w.mask);
      if (prodOrder < minOrder) minOrder = prodOrder;
    }
    return minOrder;
  };

  const maskProduct = (levels, mask) => {
    let prod = 1;
    for (let i = 0; i < k; i += 1) {
      if (mask & (1 << i)) prod *= levels[factorCodes[i]];
    }
    return prod;
  };

  // Collect candidate interaction masks from baseIndices that never alias with I or any single main effect
  const validBlockMasks = [];
  if (blocks > 1 && !(blocks === replicates && replicates > 1)) {
    const subsetMax = 1 << baseCount;
    for (let s = 1; s < subsetMax; s += 1) {
      let mask = 0;
      for (let b = 0; b < baseCount; b += 1) {
        if (s & (1 << b)) mask |= 1 << baseIndices[b];
      }
      const order = popcount(mask);
      if (order < 2) continue;
      const minAliasOrder = minAliasOrderOf(mask);
      if (minAliasOrder >= 2) {
        validBlockMasks.push({ mask, order, minAliasOrder });
      }
    }
    validBlockMasks.sort((a, b) => {
      if (b.minAliasOrder !== a.minAliasOrder) return b.minAliasOrder - a.minAliasOrder;
      if (b.order !== a.order) return b.order - a.order;
      return a.mask - b.mask;
    });
  }

  // Choose orthogonal block generators for blocks === 2 or blocks === 4 (standard Box-Hunter-Hunter blocking!)
  let blockMask = null;
  let blockPair = null;
  let blockGeneratorText = null;
  if (blocks === replicates && replicates > 1) {
    blockGeneratorText = `Complete Replicate Blocks (${blocks} replicates)`;
  } else if (blocks === 2 && validBlockMasks.length > 0) {
    blockMask = validBlockMasks[0].mask;
    blockGeneratorText = `Block = ${maskToWord(blockMask, factorCodes)}`;
  } else if (blocks === 4 && validBlockMasks.length >= 2) {
    let bestPair = null;
    for (let i = 0; i < validBlockMasks.length; i += 1) {
      for (let j = i + 1; j < validBlockMasks.length; j += 1) {
        const m1 = validBlockMasks[i];
        const m2 = validBlockMasks[j];
        const m3Mask = m1.mask ^ m2.mask;
        if (m3Mask === 0) continue;
        const m3Min = minAliasOrderOf(m3Mask);
        if (m3Min < 2) continue;
        const worst = Math.min(m1.minAliasOrder, m2.minAliasOrder, m3Min);
        const total = m1.order + m2.order + popcount(m3Mask);
        if (!bestPair || worst > bestPair.worst || (worst === bestPair.worst && total > bestPair.total)) {
          bestPair = { m1: m1.mask, m2: m2.mask, m3: m3Mask, worst, total };
        }
      }
    }
    if (bestPair) {
      blockPair = bestPair;
      blockGeneratorText = `Blocks = ${maskToWord(bestPair.m1, factorCodes)}, ${maskToWord(bestPair.m2, factorCodes)} (${maskToWord(bestPair.m3, factorCodes)})`;
    }
  }

  // Assign replicates and blocks cleanly
  const buildRawRuns = (mode = "default", altRng = null) => {
    const out = [];
    let std = 1;
    for (let rep = 1; rep <= replicates; rep += 1) {
      const orderIdx = baseTreatments.map((_, i) => i);
      if (mode === "shuffled" && altRng) {
        for (let i = orderIdx.length - 1; i > 0; i -= 1) {
          const j = Math.floor(altRng() * (i + 1));
          const tmp = orderIdx[i];
          orderIdx[i] = orderIdx[j];
          orderIdx[j] = tmp;
        }
      }
      for (let pos = 0; pos < orderIdx.length; pos += 1) {
        const t = orderIdx[pos];
        const levels = { ...baseTreatments[t] };
        let block = 1;
        if (blocks === replicates && replicates > 1) {
          block = rep;
        } else if (blocks === 2 && blockMask !== null && mode === "default") {
          block = maskProduct(levels, blockMask) < 0 ? 1 : 2;
        } else if (blocks === 4 && blockPair !== null && mode === "default") {
          const b1 = maskProduct(levels, blockPair.m1) > 0 ? 1 : 0;
          const b2 = maskProduct(levels, blockPair.m2) > 0 ? 2 : 0;
          block = 1 + b1 + b2;
        } else if (blocks > 1) {
          block = ((std - 1) % blocks) + 1;
        }
        out.push({
          stdOrder: std,
          replicate: rep,
          plannedBlock: block,
          block,
          plannedLevels: levels,
          actualLevels: { ...levels },
        });
        std += 1;
      }
    }
    return out;
  };

  let rawRuns = buildRawRuns("default");
  const checkFullRankBaseline = (candidateRuns) => {
    const plannedB = Array.from({ length: blocks }, (_, idx) => idx + 1);
    const mat = buildModelMatrix(candidateRuns, factorCodes, {
      includeBlock: blocks > 1,
      lockedBlocks: plannedB,
      strictLockedBlocks: true,
      usePlannedLevels: true,
    });
    const rk = columnPivotRank(mat.X);
    return rk.rank === mat.terms.length && candidateRuns.length >= mat.terms.length;
  };

  // Guarantee generated baseline is ALWAYS full rank (handles non-power-of-2 blocks like blocks=3 or rare constrained cases!)
  if (!checkFullRankBaseline(rawRuns)) {
    const searchRng = mulberry32(hashSeed(`${seed}:block-search`));
    let found = null;
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const trial = buildRawRuns("shuffled", searchRng);
      if (checkFullRankBaseline(trial)) {
        found = trial;
        if (!blockGeneratorText) blockGeneratorText = `Balanced full-rank ${blocks}-block allocation`;
        break;
      }
    }
    if (!found) {
      throw new Error(
        `Cannot construct a full-rank 2^(${k}-${p}) design in ${blocks} block(s) with ${replicates} replicate(s): `
        + `main effects cannot be separated from the ${blocks}-block contrasts. Reduce blocks or increase replicates.`,
      );
    }
    rawRuns = found;
  }

  // Deterministic seeded randomization within each block
  const rng = mulberry32(hashSeed(seed));
  const byBlock = new Map();
  for (const run of rawRuns) {
    if (!byBlock.has(run.plannedBlock)) byBlock.set(run.plannedBlock, []);
    byBlock.get(run.plannedBlock).push(run);
  }

  const runs = [];
  let runSeq = 1;
  const sortedBlockIds = Array.from(byBlock.keys()).sort((a, b) => a - b);
  for (const bId of sortedBlockIds) {
    const group = byBlock.get(bId);
    // Fisher-Yates shuffle
    for (let i = group.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = group[i];
      group[i] = group[j];
      group[j] = tmp;
    }
    for (const item of group) {
      const pad = String(runSeq).padStart(2, "0");
      runs.push({
        runId: `R${pad}`,
        blindCode: `BLIND-${pad}`,
        runOrder: runSeq,
        stdOrder: item.stdOrder,
        replicate: item.replicate,
        plannedBlock: item.plannedBlock,
        block: item.block,
        plannedLevels: item.plannedLevels,
        actualLevels: item.actualLevels,
        status: "planned",
        y: null,
        origin: "planned",
        note: "",
      });
      runSeq += 1;
    }
  }

  const designFamily = p === 0
    ? `2^${k} Full Factorial`
    : `2^(${k}-${p}) Fractional Factorial (Res ${toRoman(defining.resolution)})`;

  return {
    title: String(config.title ?? `${designFamily} Protocol`),
    designFamily,
    factors: k,
    fractionPower: p,
    factorCodes,
    replicates,
    blocks,
    blockGenerator: blockGeneratorText,
    seed,
    generators: defining.generators,
    definingRelation: defining.relationText,
    definingWords: defining.words.map((w) => (w.sign < 0 ? `-${w.word}` : w.word)),
    resolution: defining.resolution,
    symbolicAliases: {
      main: defining.mainAliases,
      twoFactor: defining.twoFactorAliases,
    },
    runs,
  };
}

export function toRoman(n) {
  if (!n) return "Full";
  const map = { 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII" };
  return map[n] ?? String(n);
}

/**
 * Generates deterministic treatment signature string, e.g. "A:-1|B:+1|C:+1".
 */
export function treatmentKey(levels, factorCodes) {
  return factorCodes
    .map((code) => {
      const v = Number(levels[code]);
      const formatted = Number.isInteger(v) ? (v > 0 ? `+${v}` : `${v}`) : v.toFixed(2);
      return `${code}:${formatted}`;
    })
    .join("|");
}

/**
 * Builds model matrix X and term labels for given runs and model specification.
 */
export function buildModelMatrix(runs, factorCodes, options = {}) {
  const includeBlock = options.includeBlock ?? "auto";
  const include2FI = options.include2FI ?? false;
  const include3FI = options.include3FI ?? false;
  const usePlannedLevels = options.usePlannedLevels ?? false;
  const strictLockedBlocks = options.strictLockedBlocks === true;

  const uniqueBlocks = Array.from(new Set(runs.map((r) => Number(r.block ?? r.plannedBlock ?? 1)))).sort((a, b) => a - b);
  const lockedList = Array.isArray(options.lockedBlocks)
    ? Array.from(new Set(options.lockedBlocks.map((b) => Number(b)).filter((b) => Number.isFinite(b)))).sort((a, b) => a - b)
    : [];
  const lockedSet = new Set(lockedList);
  const unplannedBlocks = lockedList.length > 0
    ? uniqueBlocks.filter((b) => !lockedSet.has(b))
    : [];

  // Under strictLockedBlocks, NEVER silently expand the locked model columns when a run moves to an unplanned block!
  const modelBlocks = lockedList.length > 0
    ? (strictLockedBlocks ? lockedList : Array.from(new Set([...lockedList, ...uniqueBlocks])).sort((a, b) => a - b))
    : uniqueBlocks;

  const effectiveRuns = strictLockedBlocks && lockedList.length > 0 && unplannedBlocks.length > 0
    ? runs.filter((r) => lockedSet.has(Number(r.block ?? r.plannedBlock ?? 1)))
    : runs;
  const outOfModelRunIds = strictLockedBlocks && lockedList.length > 0 && unplannedBlocks.length > 0
    ? runs.filter((r) => !lockedSet.has(Number(r.block ?? r.plannedBlock ?? 1))).map((r) => r.runId)
    : [];

  const observedInModelBlocks = Array.from(
    new Set(effectiveRuns.map((r) => Number(r.block ?? r.plannedBlock ?? 1))),
  ).sort((a, b) => a - b);
  const emptyLockedBlocks = modelBlocks.filter((b) => !observedInModelBlocks.includes(b));

  const shouldIncludeBlock = includeBlock === true || (includeBlock === "auto" && modelBlocks.length > 1);

  const terms = [{ name: "Intercept", kind: "intercept" }];
  if (shouldIncludeBlock && modelBlocks.length > 1) {
    if (modelBlocks.length === 2) {
      terms.push({
        name: `Block(${modelBlocks[1]} vs ${modelBlocks[0]})`,
        kind: "block",
        blockHigh: modelBlocks[1],
        blockLow: modelBlocks[0],
      });
    } else {
      for (let idx = 1; idx < modelBlocks.length; idx += 1) {
        terms.push({
          name: `Block(${modelBlocks[idx]})`,
          kind: "block_indicator",
          blockValue: modelBlocks[idx],
        });
      }
    }
  }

  for (const code of factorCodes) {
    terms.push({ name: code, kind: "main", factors: [code] });
  }

  if (include2FI) {
    for (let i = 0; i < factorCodes.length; i += 1) {
      for (let j = i + 1; j < factorCodes.length; j += 1) {
        terms.push({
          name: `${factorCodes[i]}:${factorCodes[j]}`,
          kind: "2fi",
          factors: [factorCodes[i], factorCodes[j]],
        });
      }
    }
  }

  if (include3FI) {
    for (let i = 0; i < factorCodes.length; i += 1) {
      for (let j = i + 1; j < factorCodes.length; j += 1) {
        for (let m = j + 1; m < factorCodes.length; m += 1) {
          terms.push({
            name: `${factorCodes[i]}:${factorCodes[j]}:${factorCodes[m]}`,
            kind: "3fi",
            factors: [factorCodes[i], factorCodes[j], factorCodes[m]],
          });
        }
      }
    }
  }

  const X = effectiveRuns.map((run) => {
    const lv = usePlannedLevels ? run.plannedLevels : (run.actualLevels ?? run.plannedLevels);
    const blk = Number(run.block ?? run.plannedBlock ?? 1);
    return terms.map((term) => {
      if (term.kind === "intercept") return 1;
      if (term.kind === "block") return blk === term.blockHigh ? 1 : -1;
      if (term.kind === "block_indicator") return blk === term.blockValue ? 1 : 0;
      let prod = 1;
      for (const f of term.factors) {
        prod *= toNumber(lv[f]);
      }
      return prod;
    });
  });

  return { X, terms, uniqueBlocks, modelBlocks, emptyLockedBlocks, unplannedBlocks, outOfModelRunIds, effectiveRuns };
}

/**
 * Generates a freshly re-randomized blind replication run-sheet from a public protocol envelope.
 */
export function generateReplicationSheet(protocolEnvelope, replicateSeed = "replication-run-1") {
  const rng = mulberry32(hashSeed(replicateSeed));
  const copies = protocolEnvelope.plannedRuns.map((r) => ({ ...r, plannedLevels: { ...r.plannedLevels } }));
  const byBlock = new Map();
  for (const r of copies) {
    const b = Number(r.plannedBlock ?? 1);
    if (!byBlock.has(b)) byBlock.set(b, []);
    byBlock.get(b).push(r);
  }
  const sheet = [];
  let seq = 1;
  for (const b of Array.from(byBlock.keys()).sort((a, c) => a - c)) {
    const group = byBlock.get(b);
    for (let i = group.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = group[i];
      group[i] = group[j];
      group[j] = tmp;
    }
    for (const r of group) {
      const pad = String(seq).padStart(2, "0");
      sheet.push({
        runId: r.runId,
        blindCode: `REP-${pad}`,
        runOrder: seq,
        plannedBlock: b,
        block: b,
        plannedLevels: { ...r.plannedLevels },
        actualLevels: { ...r.plannedLevels },
        status: "planned",
        y: null,
        origin: "replication",
      });
      seq += 1;
    }
  }
  return {
    protocolId: protocolEnvelope.protocolId,
    replicateSeed,
    factorCodes: protocolEnvelope.factorCodes,
    runs: sheet,
  };
}

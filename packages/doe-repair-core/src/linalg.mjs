// Zero-dependency linear algebra and exact F/t distributions for browser & Node.

const EPS = 1e-10;

export function roundNum(value, digits = 4) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  if (!Number.isFinite(rounded)) return value; // value * factor overflowed; no decimals to round anyway.
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Strict numeric reading of untrusted run fields: numbers and non-blank numeric
 * strings only. Number() alone turns "", null, false and [] into a real-looking 0.
 */
export function toNumber(value) {
  if (typeof value === "number") return value;
  return typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
}

export function transpose(A) {
  const rows = A.length;
  const cols = rows ? A[0].length : 0;
  const T = Array.from({ length: cols }, () => new Array(rows));
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      T[j][i] = A[i][j];
    }
  }
  return T;
}

export function matMul(A, B) {
  const m = A.length;
  const k = m ? A[0].length : 0;
  const n = B.length ? B[0].length : 0;
  const C = Array.from({ length: m }, () => new Array(n).fill(0));
  for (let i = 0; i < m; i += 1) {
    const rowA = A[i];
    const rowC = C[i];
    for (let t = 0; t < k; t += 1) {
      const a = rowA[t];
      if (a === 0) continue;
      const rowB = B[t];
      for (let j = 0; j < n; j += 1) {
        rowC[j] += a * rowB[j];
      }
    }
  }
  return C;
}

export function matVec(A, v) {
  const m = A.length;
  const out = new Array(m).fill(0);
  for (let i = 0; i < m; i += 1) {
    let sum = 0;
    const row = A[i];
    for (let j = 0; j < row.length; j += 1) {
      sum += row[j] * v[j];
    }
    out[i] = sum;
  }
  return out;
}

export function gramMatrix(X) {
  const rows = X.length;
  const cols = rows ? X[0].length : 0;
  const G = Array.from({ length: cols }, () => new Array(cols).fill(0));
  for (let r = 0; r < rows; r += 1) {
    const row = X[r];
    for (let i = 0; i < cols; i += 1) {
      const xi = row[i];
      if (xi === 0) continue;
      for (let j = i; j < cols; j += 1) {
        G[i][j] += xi * row[j];
      }
    }
  }
  for (let i = 0; i < cols; i += 1) {
    for (let j = 0; j < i; j += 1) {
      G[i][j] = G[j][i];
    }
  }
  return G;
}

/**
 * Gauss-Jordan inversion with partial pivoting.
 * Returns null if the matrix is numerically singular.
 */
export function invertMatrix(M, tol = 1e-9) {
  const n = M.length;
  if (n === 0) return [];
  const aug = M.map((row, i) => {
    const ext = new Array(2 * n).fill(0);
    for (let j = 0; j < n; j += 1) ext[j] = row[j];
    ext[n + i] = 1;
    return ext;
  });

  let maxScale = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      maxScale = Math.max(maxScale, Math.abs(M[i][j]));
    }
  }
  const pivotFloor = Math.max(tol, maxScale * 1e-11);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const val = Math.abs(aug[r][col]);
      if (val > pivotAbs) {
        pivotAbs = val;
        pivotRow = r;
      }
    }
    if (pivotAbs <= pivotFloor) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let j = col; j < 2 * n; j += 1) {
      aug[col][j] /= pivot;
    }
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = col; j < 2 * n; j += 1) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

export function determinant(M) {
  const n = M.length;
  if (n === 0) return 1;
  const A = M.map((row) => row.slice());
  let sign = 1;
  let det = 1;
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const v = Math.abs(A[r][col]);
      if (v > pivotAbs) {
        pivotAbs = v;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-12) return 0;
    if (pivotRow !== col) {
      const tmp = A[col];
      A[col] = A[pivotRow];
      A[pivotRow] = tmp;
      sign = -sign;
    }
    const pivot = A[col][col];
    det *= pivot;
    for (let r = col + 1; r < n; r += 1) {
      const factor = A[r][col] / pivot;
      for (let j = col + 1; j < n; j += 1) {
        A[r][j] -= factor * A[col][j];
      }
    }
  }
  return sign * det;
}

/**
 * Computes numerical rank and identifies linearly independent pivot columns.
 */
export function columnPivotRank(X, tol = 1e-9) {
  const rows = X.length;
  const cols = rows ? X[0].length : 0;
  if (rows === 0 || cols === 0) {
    return { rank: 0, independentCols: [], dependentCols: Array.from({ length: cols }, (_, i) => i) };
  }
  const A = X.map((row) => row.slice());
  const independentCols = [];
  const dependentCols = [];
  let pivotRow = 0;

  let maxEntry = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      maxEntry = Math.max(maxEntry, Math.abs(A[r][c]));
    }
  }
  // NaN fails every comparison below, so it would otherwise be accepted as a pivot.
  if (!Number.isFinite(maxEntry)) {
    return { rank: 0, independentCols: [], dependentCols: Array.from({ length: cols }, (_, i) => i) };
  }
  const cutoff = Math.max(tol, maxEntry * 1e-10);

  for (let c = 0; c < cols; c += 1) {
    if (pivotRow >= rows) {
      dependentCols.push(c);
      continue;
    }
    let bestRow = pivotRow;
    let bestVal = Math.abs(A[pivotRow][c]);
    for (let r = pivotRow + 1; r < rows; r += 1) {
      const v = Math.abs(A[r][c]);
      if (v > bestVal) {
        bestVal = v;
        bestRow = r;
      }
    }
    if (bestVal <= cutoff) {
      dependentCols.push(c);
      continue;
    }
    if (bestRow !== pivotRow) {
      const tmp = A[pivotRow];
      A[pivotRow] = A[bestRow];
      A[bestRow] = tmp;
    }
    const pv = A[pivotRow][c];
    for (let r = pivotRow + 1; r < rows; r += 1) {
      const factor = A[r][c] / pv;
      if (Math.abs(factor) < 1e-15) continue;
      for (let j = c; j < cols; j += 1) {
        A[r][j] -= factor * A[pivotRow][j];
      }
    }
    independentCols.push(c);
    pivotRow += 1;
  }

  return { rank: independentCols.length, independentCols, dependentCols };
}

/**
 * Identifies exact linear-dependence relationships (e.g., "A = B", "Block(2 vs 1) = C",
 * or "Block(2 vs 1) = -Intercept") for every dependent column in a rank-deficient matrix X.
 */
export function findLinearDependencies(X, termNames = [], rankInfo = null) {
  const rows = X.length;
  const cols = rows ? X[0].length : 0;
  const info = rankInfo ?? columnPivotRank(X);
  if (!info.dependentCols.length || cols === 0) return [];

  const names = termNames.length === cols
    ? termNames
    : Array.from({ length: cols }, (_, i) => `Col${i}`);

  const ind = info.independentCols;
  const results = [];
  const emptyReason = X.every((row) => row.every(Number.isFinite)) ? "insufficient runs" : "non-numeric factor level";

  let Xind = null;
  let invInd = null;
  let XtInd = null;
  if (ind.length > 0 && rows > 0) {
    Xind = X.map((row) => ind.map((c) => row[c]));
    XtInd = transpose(Xind);
    invInd = invertMatrix(gramMatrix(Xind));
  }

  for (const depIdx of info.dependentCols) {
    const depName = names[depIdx];
    if (!invInd || !XtInd || rows === 0) {
      results.push({
        dependentTerm: depName,
        relatedTerms: [depName],
        relation: `${depName} = 0 (${emptyReason})`,
      });
      continue;
    }
    const colVec = X.map((row) => row[depIdx]);
    const coef = matVec(invInd, matVec(XtInd, colVec));
    const contributors = [];
    for (let k = 0; k < ind.length; k += 1) {
      if (Math.abs(coef[k]) > 1e-6) {
        contributors.push({ name: names[ind[k]], weight: roundNum(coef[k], 4) });
      }
    }

    if (contributors.length === 0) {
      results.push({
        dependentTerm: depName,
        relatedTerms: [depName],
        relation: `${depName} = 0 (all active entries zero)`,
      });
    } else if (contributors.length === 1 && Math.abs(contributors[0].weight - 1) < 1e-4) {
      results.push({
        dependentTerm: depName,
        relatedTerms: [contributors[0].name, depName],
        relation: `${contributors[0].name} = ${depName}`,
      });
    } else if (contributors.length === 1 && Math.abs(contributors[0].weight + 1) < 1e-4) {
      results.push({
        dependentTerm: depName,
        relatedTerms: [contributors[0].name, depName],
        relation: `${depName} = -${contributors[0].name}`,
      });
    } else {
      const expr = contributors
        .map((c, idx) => {
          const absW = Math.abs(c.weight);
          const coeffStr = Math.abs(absW - 1) < 1e-4 ? "" : `${absW}*`;
          const sign = c.weight < 0 ? (idx === 0 ? "-" : " - ") : (idx === 0 ? "" : " + ");
          return `${sign}${coeffStr}${c.name}`;
        })
        .join("");
      results.push({
        dependentTerm: depName,
        relatedTerms: [...contributors.map((c) => c.name), depName],
        relation: `${depName} = ${expr}`,
      });
    }
  }
  return results;
}

/**
 * Computes D-efficiency (%) for a design matrix X with coded columns in [-1, 1]:
 * D_eff = 100 * (det(X^T X)^(1/p)) / N
 */
export function computeDesignQuality(X) {
  const quality = measureDesignQuality(X, columnPivotRank(X));
  // VIFs are centered, so an infinite one only signals collinearity when X has an intercept.
  const unresolved = quality.maxVif === null
    || (quality.maxVif === Infinity && X.every((row) => row[0] === 1));
  if (!quality.fullRank || !unresolved) return quality;
  // Full rank only on paper: the Gram matrix squares the condition number, so OLS on this X would
  // return wrong effects. Drop the weakest pivot column(s) so every caller sees one verdict.
  for (let tol = 1e-8; ; tol *= 10) {
    const rankInfo = columnPivotRank(X, tol);
    if (rankInfo.rank < quality.p) return measureDesignQuality(X, rankInfo);
  }
}

function measureDesignQuality(X, rankInfo) {
  const n = X.length;
  const p = n ? X[0].length : 0;
  if (n === 0 || p === 0) {
    return {
      n, p, rank: 0, fullRank: false,
      detXtX: 0, dEfficiency: 0,
      vifs: [], maxVif: null,
      independentCols: [], dependentCols: [],
    };
  }
  const fullRank = rankInfo.rank === p && n >= p;
  const XtX = gramMatrix(X);
  const det = fullRank ? Math.max(0, determinant(XtX)) : 0;
  const dEfficiency = fullRank && det > 0
    ? Math.min(100, (Math.pow(det, 1 / p) / n) * 100)
    : 0;

  let vifs = new Array(p).fill(null);
  let maxVif = null;
  if (fullRank) {
    const inv = invertMatrix(XtX);
    if (inv) {
      // Standard VIF for non-intercept columns: diag(inv)_j * (XtX)_jj
      // For centered/orthogonal coded designs with intercept at col 0, this equals R_j^2 VIF.
      // To be exact even when columns are slightly uncentered, compute R^2 of col j on all other cols.
      vifs = [];
      for (let j = 0; j < p; j += 1) {
        if (j === 0) {
          vifs.push(1);
          continue;
        }
        const col = X.map((row) => row[j]);
        const mean = col.reduce((a, b) => a + b, 0) / n;
        const ssTot = col.reduce((acc, v) => acc + (v - mean) ** 2, 0);
        if (ssTot <= EPS) {
          vifs.push(Infinity);
          continue;
        }
        const otherCols = X.map((row) => row.filter((_, idx) => idx !== j));
        const otherG = gramMatrix(otherCols);
        const otherInv = invertMatrix(otherG);
        if (!otherInv) {
          vifs.push(Infinity);
          continue;
        }
        const rhs = matVec(transpose(otherCols), col);
        const coef = matVec(otherInv, rhs);
        const pred = matVec(otherCols, coef);
        let ssRes = 0;
        for (let i = 0; i < n; i += 1) {
          ssRes += (col[i] - pred[i]) ** 2;
        }
        const r2 = Math.max(0, Math.min(1, 1 - ssRes / ssTot));
        const vif = r2 >= 1 - 1e-12 ? Infinity : 1 / (1 - r2);
        vifs.push(vif);
      }
      const finiteVifs = vifs.slice(1).filter((v) => Number.isFinite(v));
      maxVif = vifs.slice(1).some((v) => !Number.isFinite(v))
        ? Infinity
        : (finiteVifs.length ? Math.max(...finiteVifs) : 1);
    }
  }

  return {
    n,
    p,
    rank: rankInfo.rank,
    fullRank,
    detXtX: det,
    dEfficiency,
    vifs,
    maxVif,
    independentCols: rankInfo.independentCols,
    dependentCols: rankInfo.dependentCols,
  };
}

/**
 * Fits Ordinary Least Squares y = X * beta + e.
 */
export function fitOLS(X, y) {
  const n = X.length;
  const p = n ? X[0].length : 0;
  const quality = computeDesignQuality(X);
  if (!quality.fullRank) {
    return {
      ok: false,
      reason: `Design matrix is rank-deficient (rank ${quality.rank} < ${p} parameters).`,
      quality,
    };
  }
  const XtX = gramMatrix(X);
  const inv = invertMatrix(XtX);
  if (!inv) {
    return {
      ok: false,
      reason: "Gram matrix X^T X is numerically singular.",
      quality,
    };
  }
  // Fit in dimensionless units. Squaring a tiny or huge measurement first can
  // underflow/overflow and corrupt R², F and t statistics. Subtracting a reference
  // in models with an intercept also protects variation around a large offset.
  const hasIntercept = X.every((row) => row[0] === 1);
  const reference = hasIntercept ? y[0] : 0;
  const centered = y.map((value) => value - reference);
  const finiteDifferences = centered.every(Number.isFinite);
  const responseScale = (finiteDifferences ? centered : y)
    .reduce((scale, value) => Math.max(scale, Math.abs(value)), 0) || 1;
  const scaledY = finiteDifferences ? centered.map((value) => value / responseScale)
    : y.map((value) => value / responseScale - reference / responseScale);
  const betaScaled = matVec(inv, matVec(transpose(X), scaledY));
  const fittedScaled = matVec(X, betaScaled);
  const scaledResiduals = scaledY.map((value, i) => value - fittedScaled[i]);
  const scaledSse = scaledResiduals.reduce((acc, r) => acc + r * r, 0);
  const scaledMean = scaledY.reduce((sum, value) => sum + value, 0) / n;
  const scaledSst = scaledY.reduce((acc, value) => acc + (value - scaledMean) ** 2, 0);
  const hasResponseVariation = !y.every((value) => value === y[0]);
  const inResponseUnits = (value, offset = 0) => {
    const restored = value * responseScale + offset;
    return Number.isFinite(restored) ? restored : (value + offset / responseScale) * responseScale;
  };
  const beta = betaScaled.map((value, j) => inResponseUnits(value, hasIntercept && j === 0 ? reference : 0));
  const fitted = fittedScaled.map((value) => inResponseUnits(value, reference));
  const residuals = scaledResiduals.map((value) => value * responseScale);
  const sse = (scaledSse * responseScale) * responseScale;
  const sst = (scaledSst * responseScale) * responseScale;
  const dfResid = n - p;
  const scaledMse = dfResid > 0 ? scaledSse / dfResid : null;
  const scaledSigma = scaledMse !== null ? Math.sqrt(scaledMse) : null;
  const mse = scaledMse !== null ? (scaledMse * responseScale) * responseScale : null;
  const sigma = scaledSigma !== null ? scaledSigma * responseScale : null;
  // For a numerically exact fit, roundoff is not evidence of experimental noise.
  const numericalTolerance = 64 * Number.EPSILON;
  const signalScaled = scaledY.reduce((scale, value, i) => Math.max(scale, Math.abs(value), Math.abs(fittedScaled[i])), 0);
  const hasResidualVariance = dfResid > 0 && Number.isFinite(scaledSigma)
    && scaledSigma > signalScaled * numericalTolerance;

  // Hat diagonal h_ii = x_i^T (X^T X)^{-1} x_i
  const hatDiag = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const xi = X[i];
    let h = 0;
    for (let a = 0; a < p; a += 1) {
      let inner = 0;
      for (let b = 0; b < p; b += 1) {
        inner += inv[a][b] * xi[b];
      }
      h += xi[a] * inner;
    }
    hatDiag[i] = Math.max(0, Math.min(1, h));
  }

  const scaledSeBeta = hasResidualVariance
    ? inv.map((row, j) => Math.sqrt(Math.max(0, scaledMse * row[j])))
    : new Array(p).fill(null);

  const seBeta = scaledSeBeta.map((se) => se === null ? null : se * responseScale);
  const tStats = scaledSeBeta.map((se, j) => (se && se > 0
    ? (betaScaled[j] + (hasIntercept && j === 0 ? reference / responseScale : 0)) / se : null));
  const pValues = tStats.map((t) => (t !== null && dfResid > 0 ? tTestTwoSidedPValue(t, dfResid) : null));

  // Internally & externally studentized residuals and Cook's Distance
  const diagnostics = scaledResiduals.map((e, i) => {
    const h = hatDiag[i];
    const oneMinusH = Math.max(1e-12, 1 - h);
    let internalStud = null;
    let externalStud = null;
    let cooksD = null;
    if (hasResidualVariance && h < 1 - 1e-9) {
      internalStud = e / (scaledSigma * Math.sqrt(oneMinusH));
      cooksD = ((internalStud * internalStud) / p) * (h / oneMinusH);
      if (dfResid > 1) {
        const retainedSse = scaledSse * oneMinusH;
        const errorSquared = e * e;
        const denom = retainedSse - errorSquared;
        const denomTolerance = numericalTolerance * Math.max(retainedSse, errorSquared);
        if (denom > denomTolerance) {
          externalStud = e * Math.sqrt((dfResid - 1) / denom);
        } else if (denom >= -denomTolerance && e !== 0) {
          externalStud = Math.sign(e) * Infinity;
        }
      }
    }
    return {
      index: i,
      y: y[i],
      fitted: fitted[i],
      residual: residuals[i],
      leverage: h,
      internalStud,
      externalStud,
      cooksD,
    };
  });

  const rSquared = hasResponseVariation && scaledSst > 0
    ? (hasIntercept ? Math.max(0, 1 - scaledSse / scaledSst) : 1 - scaledSse / scaledSst) : null;
  const adjRSquared = dfResid > 0 && n > 1 && rSquared !== null
    ? 1 - (scaledSse / dfResid) / (scaledSst / (n - 1))
    : null;

  return {
    ok: true,
    n,
    p,
    dfResid,
    beta,
    seBeta,
    tStats,
    pValues,
    fitted,
    residuals,
    sse,
    sst,
    mse,
    scaledSse,
    scaledMse,
    responseScale,
    sigma,
    hasResponseVariation,
    hasResidualVariance,
    rSquared,
    adjRSquared,
    invXtX: inv,
    hatDiag,
    diagnostics,
    quality,
  };
}

/**
 * Lanczos approximation to ln(Gamma(z)) accurate to ~15 decimal digits.
 */
export function logGamma(z) {
  const coeffs = [
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < coeffs.length; i += 1) {
    x += coeffs[i] / (zm + i + 1);
  }
  const t = zm + coeffs.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaContinuedFraction(x, a, b) {
  const maxIter = 200;
  const eps = 3e-12;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

/**
 * Regularized incomplete beta function I_x(a, b).
 */
export function regIncompleteBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaContinuedFraction(x, a, b)) / a;
  }
  return 1 - (bt * betaContinuedFraction(1 - x, b, a)) / b;
}

/**
 * Upper-tail p-value P(F_{df1, df2} >= fStat).
 */
export function fTestPValue(fStat, df1, df2) {
  if (!Number.isFinite(fStat) || df1 <= 0 || df2 <= 0) return null;
  if (fStat <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return Math.max(0, Math.min(1, regIncompleteBeta(x, df2 / 2, df1 / 2)));
}

/**
 * Two-sided Student-t p-value P(|T_df| >= |tStat|).
 */
export function tTestTwoSidedPValue(tStat, df) {
  if (!Number.isFinite(tStat) || df <= 0) return null;
  return fTestPValue(tStat * tStat, 1, df);
}

/**
 * Two-sided critical value t* with P(|T_df| >= t*) = alpha, by bisection on the exact p-value.
 */
export function tCriticalTwoSided(df, alpha = 0.05) {
  if (!(df > 0) || !(alpha > 0 && alpha < 1)) return null;
  let low = 0;
  let high = 1;
  while (tTestTwoSidedPValue(high, df) > alpha && high < 1e12) high *= 2;
  for (let i = 0; i < 100; i += 1) {
    const mid = (low + high) / 2;
    if (tTestTwoSidedPValue(mid, df) > alpha) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

import { createRng } from './dataset';
import {
  fitStandardScaler,
  preprocessMatrix,
  transformStandardScaler,
} from './preprocessing';
import type {
  CVRunResult,
  GridSearchCandidate,
  HyperparameterSweepResult,
  MetricsSummary,
  ModelParams,
  ModelType,
  PredictionPoint,
  PreprocessType,
  SpectralRecord,
  SubgroupErrorRow,
  ValidationMode,
} from './types';

export const DEFAULT_MODEL_PARAMS: ModelParams = {
  plsrComponents: 6,
  rfEstimators: 30,
  rfMaxDepth: 7,
  svrC: 25,
  svrGamma: 0.03,
  svrEpsilon: 0.4,
};

export const MODEL_META: Record<
  ModelType,
  { label: string; shortLabel: string; description: string }
> = {
  plsr: {
    label: 'PLS Regression',
    shortLabel: 'PLSR',
    description:
      'Linear latent-variable baseline (NIPALS). Projects collinear wavelength channels onto orthogonal components maximizing covariance with elapsed hours.',
  },
  random_forest: {
    label: 'Random Forest',
    shortLabel: 'Random Forest',
    description:
      'Bootstrap-aggregated ensemble of regression trees with random feature subsampling. Captures nonlinear spectral interactions without assuming linearity.',
  },
  svr: {
    label: 'Support Vector Regression',
    shortLabel: 'SVR (RBF)',
    description:
      'Epsilon-insensitive RBF-kernel regression trained via dual coordinate descent. Models smooth nonlinear manifolds in high-dimensional spectra.',
  },
};

export const VALIDATION_META: Record<
  ValidationMode,
  { label: string; shortLabel: string; description: string; isLeaky: boolean }
> = {
  group_sample: {
    label: 'GroupKFold (sample_id)',
    shortLabel: 'Group: sample_id',
    description:
      'Strict 5-fold split grouping all replicate spectra from the same physical sample into the same fold. Prevents replicate leakage.',
    isLeaky: false,
  },
  group_source: {
    label: 'Leave-One-Source-Out',
    shortLabel: 'Group: source_group',
    description:
      'Holds out an entire biological source group per fold to test cross-donor generalization.',
    isLeaky: false,
  },
  leave_substrate: {
    label: 'Leave-One-Substrate-Out',
    shortLabel: 'Unseen Substrate',
    description:
      'Evaluates performance on a surface material never seen during training. Exposes substrate-induced domain shift.',
    isLeaky: false,
  },
  leave_instrument: {
    label: 'Leave-One-Instrument-Out',
    shortLabel: 'Unseen Instrument',
    description:
      'Evaluates cross-device calibration stability by testing on a spectrometer held out from training.',
    isLeaky: false,
  },
  naive_kfold: {
    label: 'Naive Random KFold (Leaky)',
    shortLabel: 'Naive KFold (Leaky)',
    description:
      'Shuffles individual rows across folds without grouping. Repeated spectra from the same physical sample leak across train/test, optimistically skewing metrics.',
    isLeaky: true,
  },
};

// -------------------- Linear algebra helpers --------------------

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function norm(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

// -------------------- 1. Partial Least Squares Regression (NIPALS) --------------------

export interface FittedPLSR {
  yMean: number;
  coef: number[];
}

export function fitPLSR(
  Xtrain: number[][],
  ytrain: number[],
  nComponents: number
): FittedPLSR {
  const n = Xtrain.length;
  const p = Xtrain[0]?.length ?? 0;
  const kMax = Math.max(1, Math.min(nComponents, p, n - 1));

  const yMean = ytrain.reduce((s, v) => s + v, 0) / n;
  const E = Xtrain.map((row) => [...row]);
  const f = ytrain.map((v) => v - yMean);

  const W: number[][] = []; // k x p
  const P: number[][] = []; // k x p
  const q: number[] = []; // k

  for (let k = 0; k < kMax; k++) {
    const fNorm = dot(f, f);
    if (fNorm < 1e-12) break;

    // Weight vector w = E^T f / ||E^T f||
    const w = new Array<number>(p).fill(0);
    for (let j = 0; j < p; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += E[i][j] * f[i];
      w[j] = sum;
    }
    const wn = norm(w);
    if (wn < 1e-12) break;
    for (let j = 0; j < p; j++) w[j] /= wn;

    // Score vector t = E w
    const t = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < p; j++) sum += E[i][j] * w[j];
      t[i] = sum;
    }
    const tt = dot(t, t);
    if (tt < 1e-12) break;

    // X loading p_k = E^T t / (t^T t)
    const pk = new Array<number>(p).fill(0);
    for (let j = 0; j < p; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += E[i][j] * t[i];
      pk[j] = sum / tt;
    }

    // y loading q_k = f^T t / (t^T t)
    const qk = dot(f, t) / tt;

    // Deflate E and f
    for (let i = 0; i < n; i++) {
      const ti = t[i];
      f[i] -= ti * qk;
      for (let j = 0; j < p; j++) E[i][j] -= ti * pk[j];
    }

    W.push(w);
    P.push(pk);
    q.push(qk);
  }

  const m = W.length;
  if (m === 0) return { yMean, coef: new Array(p).fill(0) };

  // Compute B = W (P^T W)^{-1} q
  const PtW: number[][] = Array.from({ length: m }, (_, a) =>
    Array.from({ length: m }, (_, b) => dot(P[a], W[b]))
  );
  // Small Tikhonov stabilization for numerical safety near collinear limit
  for (let a = 0; a < m; a++) PtW[a][a] += 1e-9;

  const alpha = solveLinearSystem(PtW, q);
  const coef = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    let sum = 0;
    for (let a = 0; a < m; a++) sum += W[a][j] * alpha[a];
    coef[j] = sum;
  }

  return { yMean, coef };
}

export function predictPLSR(model: FittedPLSR, X: number[][]): number[] {
  return X.map((row) => model.yMean + dot(row, model.coef));
}

// -------------------- 2. Random Forest Regressor --------------------

interface TreeNode {
  leaf?: number;
  feature?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildRegressionTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  mtry: number,
  rng: () => number
): TreeNode {
  const n = indices.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += y[indices[i]];
  const mean = sum / n;

  if (depth >= maxDepth || n < minSamplesSplit) {
    return { leaf: mean };
  }

  let totalVar = 0;
  for (let i = 0; i < n; i++) {
    const d = y[indices[i]] - mean;
    totalVar += d * d;
  }
  if (totalVar < 1e-8) return { leaf: mean };

  const p = X[0].length;
  // Partial Fisher-Yates feature subsample
  const featPool = Array.from({ length: p }, (_, i) => i);
  const take = Math.min(mtry, p);
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(rng() * (p - i));
    const tmp = featPool[i];
    featPool[i] = featPool[j];
    featPool[j] = tmp;
  }

  let bestFeature = -1;
  let bestThreshold = 0;
  let bestScore = Infinity;

  // Test quantile thresholds per candidate feature for fast, accurate splits
  for (let fIdx = 0; fIdx < take; fIdx++) {
    const f = featPool[fIdx];
    const pairs = indices.map((idx) => ({ x: X[idx][f], y: y[idx] }));
    pairs.sort((a, b) => a.x - b.x);
    if (pairs[0].x === pairs[n - 1].x) continue;

    const totalSum = sum;
    let totalSq = 0;
    for (let i = 0; i < n; i++) totalSq += pairs[i].y * pairs[i].y;

    let leftSum = 0;
    let leftSq = 0;
    const step = Math.max(1, Math.floor(n / 30));

    for (let i = 0; i < n - 1; i++) {
      const py = pairs[i].y;
      leftSum += py;
      leftSq += py * py;
      const nL = i + 1;
      const nR = n - nL;
      if (i % step !== 0 && n > 34) continue;
      if (pairs[i].x === pairs[i + 1].x) continue;

      const rightSum = totalSum - leftSum;
      const rightSq = totalSq - leftSq;
      const sseL = leftSq - (leftSum * leftSum) / nL;
      const sseR = rightSq - (rightSum * rightSum) / nR;
      const score = sseL + sseR;

      if (score < bestScore) {
        bestScore = score;
        bestFeature = f;
        bestThreshold = 0.5 * (pairs[i].x + pairs[i + 1].x);
      }
    }
  }

  if (bestFeature === -1) return { leaf: mean };

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeature] <= bestThreshold) leftIdx.push(idx);
    else rightIdx.push(idx);
  }
  if (leftIdx.length === 0 || rightIdx.length === 0) return { leaf: mean };

  return {
    feature: bestFeature,
    threshold: bestThreshold,
    left: buildRegressionTree(X, y, leftIdx, depth + 1, maxDepth, minSamplesSplit, mtry, rng),
    right: buildRegressionTree(X, y, rightIdx, depth + 1, maxDepth, minSamplesSplit, mtry, rng),
  };
}

function evalTree(node: TreeNode, x: number[]): number {
  let curr = node;
  while (curr.leaf === undefined) {
    curr = x[curr.feature!] <= curr.threshold! ? curr.left! : curr.right!;
  }
  return curr.leaf;
}

export interface FittedRF {
  trees: TreeNode[];
}

export function fitRandomForest(
  Xtrain: number[][],
  ytrain: number[],
  nEstimators: number,
  maxDepth: number,
  seed = 42
): FittedRF {
  const n = Xtrain.length;
  const p = Xtrain[0]?.length ?? 1;
  const mtry = Math.max(4, Math.floor(p * 0.35));
  const rng = createRng(seed);
  const trees: TreeNode[] = [];

  for (let t = 0; t < nEstimators; t++) {
    const bootIdx = new Array<number>(n);
    for (let i = 0; i < n; i++) bootIdx[i] = Math.floor(rng() * n);
    trees.push(buildRegressionTree(Xtrain, ytrain, bootIdx, 0, maxDepth, 2, mtry, rng));
  }
  return { trees };
}

export function predictRandomForest(model: FittedRF, X: number[][]): number[] {
  const tCount = model.trees.length || 1;
  return X.map((row) => {
    let s = 0;
    for (let i = 0; i < tCount; i++) s += evalTree(model.trees[i], row);
    return s / tCount;
  });
}

// -------------------- 3. Support Vector Regression (RBF ε-SVR) --------------------

function rbfKernel(a: number[], b: number[], gamma: number): number {
  let d2 = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    d2 += d * d;
  }
  return Math.exp(-gamma * d2);
}

export interface FittedSVR {
  Xtrain: number[][];
  beta: number[]; // alpha_i - alpha*_i
  bias: number;
  gamma: number;
}

/**
 * Dual coordinate descent for ε-insensitive RBF Support Vector Regression.
 * Minimizes 0.5 * beta^T K beta + epsilon * sum(|beta_i|) - y^T beta subject to |beta_i| <= C.
 */
export function fitSVR(
  Xtrain: number[][],
  ytrain: number[],
  C: number,
  gamma: number,
  epsilon = 0.4,
  maxPasses = 45
): FittedSVR {
  const n = Xtrain.length;
  const K: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    K[i][i] = 1.0 + 1e-6;
    for (let j = i + 1; j < n; j++) {
      const k = rbfKernel(Xtrain[i], Xtrain[j], gamma);
      K[i][j] = k;
      K[j][i] = k;
    }
  }

  const yMean = ytrain.reduce((s, v) => s + v, 0) / n;
  const yc = ytrain.map((v) => v - yMean);
  const beta = new Array<number>(n).fill(0);
  const grad = new Array<number>(n).fill(0); // K * beta

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  // Coordinate descent with soft-thresholding for the ε-insensitive L1 penalty
  for (let pass = 0; pass < maxPasses; pass++) {
    let maxChange = 0;
    for (let i = 0; i < n; i++) {
      const oldBeta = beta[i];
      const qi = K[i][i];
      const gi = grad[i] - qi * oldBeta - yc[i]; // partial derivative excluding beta_i

      let newBeta = 0;
      if (gi < -epsilon) newBeta = (-gi - epsilon) / qi;
      else if (gi > epsilon) newBeta = (-gi + epsilon) / qi;
      newBeta = clamp(newBeta, -C, C);

      const delta = newBeta - oldBeta;
      if (Math.abs(delta) > 1e-7) {
        beta[i] = newBeta;
        for (let j = 0; j < n; j++) grad[j] += delta * K[j][i];
        if (Math.abs(delta) > maxChange) maxChange = Math.abs(delta);
      }
    }
    if (maxChange < 1e-4) break;
  }

  // Estimate optimal intercept b from support vectors inside (0, C)
  let bSum = 0;
  let bCount = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(beta[i]) > 1e-4 && Math.abs(beta[i]) < C - 1e-4) {
      const margin = beta[i] > 0 ? epsilon : -epsilon;
      bSum += ytrain[i] - grad[i] - margin;
      bCount++;
    }
  }
  const bias =
    bCount > 0
      ? bSum / bCount
      : ytrain.reduce((s, v, i) => s + (v - grad[i]), 0) / n;

  return { Xtrain, beta, bias, gamma };
}

export function predictSVR(model: FittedSVR, X: number[][]): number[] {
  const nTrain = model.Xtrain.length;
  return X.map((row) => {
    let s = model.bias;
    for (let i = 0; i < nTrain; i++) {
      if (Math.abs(model.beta[i]) < 1e-9) continue;
      s += model.beta[i] * rbfKernel(row, model.Xtrain[i], model.gamma);
    }
    return s;
  });
}

// -------------------- Validation Splitters --------------------

export interface CVFold {
  label: string;
  trainIdx: number[];
  testIdx: number[];
}

export function buildCVFolds(
  records: SpectralRecord[],
  mode: ValidationMode,
  nSplits = 5,
  seed = 101
): CVFold[] {
  const n = records.length;

  const makeGroupKFold = (keyFn: (r: SpectralRecord) => string, k: number): CVFold[] => {
    const groups = new Map<string, number[]>();
    records.forEach((r, i) => {
      const g = keyFn(r);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(i);
    });
    const keys = Array.from(groups.keys()).sort();
    const effectiveK = Math.min(k, Math.max(2, keys.length));
    const buckets: number[][] = Array.from({ length: effectiveK }, () => []);
    keys.forEach((key, idx) => {
      buckets[idx % effectiveK].push(...groups.get(key)!);
    });
    return buckets.map((testIdx, b) => {
      const testSet = new Set(testIdx);
      const trainIdx: number[] = [];
      for (let i = 0; i < n; i++) if (!testSet.has(i)) trainIdx.push(i);
      return { label: `Fold ${b + 1}`, trainIdx, testIdx };
    });
  };

  const makeLOGO = (keyFn: (r: SpectralRecord) => string): CVFold[] => {
    const groups = new Map<string, number[]>();
    records.forEach((r, i) => {
      const g = keyFn(r);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(i);
    });
    const keys = Array.from(groups.keys()).sort();
    if (keys.length < 2) return makeGroupKFold((r) => r.sample_id, nSplits);
    return keys.map((key) => {
      const testIdx = groups.get(key)!;
      const testSet = new Set(testIdx);
      const trainIdx: number[] = [];
      for (let i = 0; i < n; i++) if (!testSet.has(i)) trainIdx.push(i);
      return { label: key, trainIdx, testIdx };
    });
  };

  switch (mode) {
    case 'group_sample':
      return makeGroupKFold((r) => r.sample_id, nSplits);
    case 'group_source':
      return makeLOGO((r) => r.source_group);
    case 'leave_substrate':
      return makeLOGO((r) => r.substrate);
    case 'leave_instrument':
      return makeLOGO((r) => r.instrument_id);
    case 'naive_kfold': {
      const rng = createRng(seed);
      const perm = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = perm[i];
        perm[i] = perm[j];
        perm[j] = tmp;
      }
      const buckets: number[][] = Array.from({ length: nSplits }, () => []);
      perm.forEach((idx, i) => buckets[i % nSplits].push(idx));
      return buckets.map((testIdx, b) => {
        const testSet = new Set(testIdx);
        const trainIdx: number[] = [];
        for (let i = 0; i < n; i++) if (!testSet.has(i)) trainIdx.push(i);
        return { label: `Random ${b + 1}`, trainIdx, testIdx };
      });
    }
  }
}

// -------------------- Metrics & Subgroup Breakdown --------------------

export function computeMetrics(predictions: PredictionPoint[]): MetricsSummary {
  const n = predictions.length;
  if (n === 0) {
    return { mae: 0, rmse: 0, mape: 0, r2: 0, nSamples: 0, residualQuantile90: 0, coverage90: 0 };
  }

  let absSum = 0;
  let sqSum = 0;
  let ySum = 0;
  let mapeSum = 0;
  let mapeCount = 0;
  const absResiduals: number[] = [];

  for (const p of predictions) {
    const err = p.actual - p.predicted;
    const absErr = Math.abs(err);
    absSum += absErr;
    sqSum += err * err;
    ySum += p.actual;
    absResiduals.push(absErr);
    if (p.actual >= 0.5) {
      mapeSum += (absErr / p.actual) * 100;
      mapeCount++;
    }
  }

  const yMean = ySum / n;
  let ssTot = 0;
  for (const p of predictions) ssTot += (p.actual - yMean) ** 2;

  absResiduals.sort((a, b) => a - b);
  const q90Idx = Math.min(n - 1, Math.floor(0.9 * n));
  const q90 = absResiduals[q90Idx];
  const covered = predictions.filter(
    (p) => p.actual >= p.lowerBound && p.actual <= p.upperBound
  ).length;

  return {
    mae: absSum / n,
    rmse: Math.sqrt(sqSum / n),
    mape: mapeCount > 0 ? mapeSum / mapeCount : 0,
    r2: ssTot > 1e-12 ? 1 - sqSum / ssTot : 0,
    nSamples: n,
    residualQuantile90: q90,
    coverage90: (covered / n) * 100,
  };
}

export function computeSubgroupBreakdown(
  predictions: PredictionPoint[],
  keyFn: (p: PredictionPoint) => string,
  sortOrder?: string[]
): SubgroupErrorRow[] {
  const groups = new Map<string, PredictionPoint[]>();
  for (const p of predictions) {
    const k = keyFn(p);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }

  const rows: SubgroupErrorRow[] = [];
  for (const [group, items] of groups.entries()) {
    const n = items.length;
    const mae = items.reduce((s, p) => s + Math.abs(p.actual - p.predicted), 0) / n;
    const rmse = Math.sqrt(
      items.reduce((s, p) => s + (p.actual - p.predicted) ** 2, 0) / n
    );
    const meanBias = items.reduce((s, p) => s + (p.predicted - p.actual), 0) / n;
    const yMean = items.reduce((s, p) => s + p.actual, 0) / n;
    const ssTot = items.reduce((s, p) => s + (p.actual - yMean) ** 2, 0);
    const ssRes = items.reduce((s, p) => s + (p.actual - p.predicted) ** 2, 0);
    const r2 = n >= 4 && ssTot > 1e-6 ? 1 - ssRes / ssTot : null;
    rows.push({ group, count: n, mae, rmse, meanBias, r2 });
  }

  if (sortOrder) {
    rows.sort((a, b) => {
      const ia = sortOrder.indexOf(a.group);
      const ib = sortOrder.indexOf(b.group);
      if (ia !== -1 && ib !== -1) return ia - ib;
      return a.group.localeCompare(b.group);
    });
  } else {
    rows.sort((a, b) => b.rmse - a.rmse);
  }
  return rows;
}

// -------------------- Full Cross-Validation Runner --------------------

export function runCrossValidation(
  records: SpectralRecord[],
  model: ModelType,
  preprocess: PreprocessType,
  validationMode: ValidationMode,
  params: ModelParams
): CVRunResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const Xpre = preprocessMatrix(records, preprocess);
  const y = records.map((r) => r.elapsed_hours);
  const folds = buildCVFolds(records, validationMode, 5);

  const rawPredictions: Array<{ idx: number; actual: number; predicted: number; foldLabel: string }> = [];

  for (let f = 0; f < folds.length; f++) {
    const fold = folds[f];
    if (fold.trainIdx.length < 3 || fold.testIdx.length === 0) continue;

    const XtrRaw = fold.trainIdx.map((i) => Xpre[i]);
    const ytr = fold.trainIdx.map((i) => y[i]);
    const XteRaw = fold.testIdx.map((i) => Xpre[i]);

    // StandardScaler is ALWAYS fit strictly inside each training fold
    const scaler = fitStandardScaler(XtrRaw);
    const Xtr = transformStandardScaler(XtrRaw, scaler);
    const Xte = transformStandardScaler(XteRaw, scaler);

    let preds: number[];
    if (model === 'plsr') {
      const fitted = fitPLSR(Xtr, ytr, params.plsrComponents);
      preds = predictPLSR(fitted, Xte);
    } else if (model === 'random_forest') {
      const fitted = fitRandomForest(
        Xtr,
        ytr,
        params.rfEstimators,
        params.rfMaxDepth,
        100 + f * 31
      );
      preds = predictRandomForest(fitted, Xte);
    } else {
      const fitted = fitSVR(Xtr, ytr, params.svrC, params.svrGamma, params.svrEpsilon);
      preds = predictSVR(fitted, Xte);
    }

    fold.testIdx.forEach((origIdx, j) => {
      const predVal = Math.max(0, preds[j]); // Physical age cannot be negative
      rawPredictions.push({
        idx: origIdx,
        actual: y[origIdx],
        predicted: predVal,
        foldLabel: fold.label,
      });
    });
  }

  // Sort back by rowId order
  rawPredictions.sort((a, b) => a.idx - b.idx);

  // Compute empirical 90% conformal residual half-width out-of-fold
  const absRes = rawPredictions.map((p) => Math.abs(p.actual - p.predicted)).sort((a, b) => a - b);
  const q90 = absRes.length > 0 ? absRes[Math.min(absRes.length - 1, Math.floor(0.9 * absRes.length))] : 0;

  const predictions: PredictionPoint[] = rawPredictions.map((p) => {
    const r = records[p.idx];
    return {
      rowId: r.rowId,
      sample_id: r.sample_id,
      source_group: r.source_group,
      substrate: r.substrate,
      instrument_id: r.instrument_id,
      temperature: r.temperature,
      humidity: r.humidity,
      actual: p.actual,
      predicted: p.predicted,
      residual: p.actual - p.predicted,
      lowerBound: Math.max(0, p.predicted - q90),
      upperBound: p.predicted + q90,
      foldLabel: p.foldLabel,
    };
  });

  const metrics = computeMetrics(predictions);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const notes =
    validationMode === 'naive_kfold'
      ? 'Warning: replicate spectra from identical physical samples appear in both train and test folds.'
      : validationMode === 'leave_substrate'
      ? 'Evaluates generalization to surfaces unseen during training.'
      : validationMode === 'leave_instrument'
      ? 'Evaluates calibration transfer to an unseen spectrometer.'
      : 'Scaling and regression fit inside each training fold with zero replicate leakage.';

  return {
    model,
    preprocess,
    validationMode,
    params,
    metrics,
    predictions,
    elapsedMs: Math.max(1, Math.round(t1 - t0)),
    foldCount: folds.length,
    isLeaky: VALIDATION_META[validationMode].isLeaky,
    notes,
  };
}

/**
 * Fits a final regression model on all dataset records for interactive single-spectrum prediction.
 */
export function fitFullModel(
  records: SpectralRecord[],
  model: ModelType,
  preprocess: PreprocessType,
  params: ModelParams
): (rawSpectrum: number[], wavelengths: number[]) => number {
  const Xpre = preprocessMatrix(records, preprocess);
  const y = records.map((r) => r.elapsed_hours);
  const scaler = fitStandardScaler(Xpre);
  const X = transformStandardScaler(Xpre, scaler);

  if (model === 'plsr') {
    const fitted = fitPLSR(X, y, params.plsrComponents);
    return (raw, wls) => {
      const p = preprocessMatrix(
        [{ ...records[0], wavelengths: wls, reflectance: raw }],
        preprocess
      );
      const s = transformStandardScaler(p, scaler);
      return Math.max(0, predictPLSR(fitted, s)[0]);
    };
  }
  if (model === 'random_forest') {
    const fitted = fitRandomForest(X, y, params.rfEstimators, params.rfMaxDepth, 42);
    return (raw, wls) => {
      const p = preprocessMatrix(
        [{ ...records[0], wavelengths: wls, reflectance: raw }],
        preprocess
      );
      const s = transformStandardScaler(p, scaler);
      return Math.max(0, predictRandomForest(fitted, s)[0]);
    };
  }
  const fitted = fitSVR(X, y, params.svrC, params.svrGamma, params.svrEpsilon);
  return (raw, wls) => {
    const p = preprocessMatrix(
      [{ ...records[0], wavelengths: wls, reflectance: raw }],
      preprocess
    );
    const s = transformStandardScaler(p, scaler);
    return Math.max(0, predictSVR(fitted, s)[0]);
  };
}

// -------------------- Hyperparameter Tuning Grid Search --------------------

export function runHyperparameterSweep(
  records: SpectralRecord[],
  preprocess: PreprocessType,
  validationMode: ValidationMode,
  baseParams: ModelParams = DEFAULT_MODEL_PARAMS
): HyperparameterSweepResult {
  const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const plsrGrid: Array<{ label: string; params: Partial<ModelParams> }> = [
    { label: 'n_components=2', params: { plsrComponents: 2 } },
    { label: 'n_components=4', params: { plsrComponents: 4 } },
    { label: 'n_components=6', params: { plsrComponents: 6 } },
    { label: 'n_components=8', params: { plsrComponents: 8 } },
    { label: 'n_components=10', params: { plsrComponents: 10 } },
  ];

  const rfGrid: Array<{ label: string; params: Partial<ModelParams> }> = [
    { label: 'trees=15, depth=5', params: { rfEstimators: 15, rfMaxDepth: 5 } },
    { label: 'trees=25, depth=7', params: { rfEstimators: 25, rfMaxDepth: 7 } },
    { label: 'trees=40, depth=9', params: { rfEstimators: 40, rfMaxDepth: 9 } },
  ];

  const svrGrid: Array<{ label: string; params: Partial<ModelParams> }> = [
    { label: 'C=5, γ=0.015', params: { svrC: 5, svrGamma: 0.015, svrEpsilon: 0.4 } },
    { label: 'C=25, γ=0.03', params: { svrC: 25, svrGamma: 0.03, svrEpsilon: 0.4 } },
    { label: 'C=60, γ=0.05', params: { svrC: 60, svrGamma: 0.05, svrEpsilon: 0.3 } },
  ];

  const rawCandidates: Array<Omit<GridSearchCandidate, 'isBestForModel' | 'deltaMaeVsPlsr' | 'deltaRmseVsPlsr'>> = [];

  const evalGrid = (model: ModelType, grid: Array<{ label: string; params: Partial<ModelParams> }>) => {
    grid.forEach((cfg, idx) => {
      const merged: ModelParams = { ...baseParams, ...cfg.params };
      const res = runCrossValidation(records, model, preprocess, validationMode, merged);
      rawCandidates.push({
        id: `${model}_${idx}`,
        model,
        paramLabel: cfg.label,
        params: cfg.params,
        mae: res.metrics.mae,
        rmse: res.metrics.rmse,
        mape: res.metrics.mape,
        r2: res.metrics.r2,
        elapsedMs: res.elapsedMs,
      });
    });
  };

  evalGrid('plsr', plsrGrid);
  evalGrid('random_forest', rfGrid);
  evalGrid('svr', svrGrid);

  const pickBest = (m: ModelType) => {
    const subset = rawCandidates.filter((c) => c.model === m);
    subset.sort((a, b) => a.rmse - b.rmse);
    return subset[0];
  };

  const bestPlsr = pickBest('plsr');
  const bestRf = pickBest('random_forest');
  const bestSvr = pickBest('svr');

  const bestIds = new Set([bestPlsr.id, bestRf.id, bestSvr.id]);

  const candidates: GridSearchCandidate[] = rawCandidates
    .map((c) => ({
      ...c,
      isBestForModel: bestIds.has(c.id),
      deltaMaeVsPlsr: c.mae - bestPlsr.mae,
      deltaRmseVsPlsr: c.rmse - bestPlsr.rmse,
    }))
    .sort((a, b) => a.rmse - b.rmse);

  const bestByModel: Record<ModelType, GridSearchCandidate> = {
    plsr: candidates.find((c) => c.id === bestPlsr.id)!,
    random_forest: candidates.find((c) => c.id === bestRf.id)!,
    svr: candidates.find((c) => c.id === bestSvr.id)!,
  };

  const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    preprocess,
    validationMode,
    candidates,
    bestByModel,
    bestOverall: candidates[0],
    totalElapsedMs: Math.max(1, Math.round(tEnd - tStart)),
  };
}

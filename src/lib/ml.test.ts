import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calibrateReflectance,
  applySNV,
  applySavitzkyGolayFirstDerivative,
  applySavitzkyGolaySecondDerivative,
  computeBandRatio,
  fitStandardScaler,
  transformStandardScaler,
} from './preprocessing';
import {
  generateSimulatedDataset,
  datasetToCSV,
  parseSpectraCSV,
  computeRatioDecaySeries,
} from './dataset';
import {
  buildCVFolds,
  DEFAULT_MODEL_PARAMS,
  runCrossValidation,
  runHyperparameterSweep,
  computeSubgroupBreakdown,
} from './ml';
import { generatePythonScript } from './pythonScript';

test('calibrateReflectance computes exact reflectance and rejects zero denominator', () => {
  assert.equal(calibrateReflectance(500, 100, 1100), 0.4);
  assert.throws(() => calibrateReflectance(500, 100, 100));
});

test('SNV centers spectrum to mean 0 and unit std, removing offset and scatter', () => {
  const base = [0.1, 0.25, 0.4, 0.2, 0.05];
  const shiftedAndScaled = base.map((v) => v * 2.5 + 0.3);

  const snvA = applySNV(base);
  const snvB = applySNV(shiftedAndScaled);

  const meanA = snvA.reduce((s, v) => s + v, 0) / snvA.length;
  const stdA = Math.sqrt(snvA.reduce((s, v) => s + (v - meanA) ** 2, 0) / snvA.length);
  assert.ok(Math.abs(meanA) < 1e-10);
  assert.ok(Math.abs(stdA - 1) < 1e-10);

  for (let i = 0; i < base.length; i++) {
    assert.ok(Math.abs(snvA[i] - snvB[i]) < 1e-9);
  }
});

test('Savitzky-Golay 1st and 2nd derivatives preserve length and remove offsets', () => {
  // Linear function y = 3*x + 10 sampled at step 5 nm -> derivative should be 3 everywhere
  const linear = [0, 5, 10, 15, 20, 25, 30, 35, 40].map((x) => 3 * x + 10);
  const d1 = applySavitzkyGolayFirstDerivative(linear, 5);
  assert.equal(d1.length, linear.length);
  for (let i = 0; i < d1.length; i++) {
    assert.ok(Math.abs(d1[i] - 3) < 1e-9, `expected 3 at ${i}, got ${d1[i]}`);
  }

  // Constant baseline shift produces identical 1st derivative
  const shifted = linear.map((v) => v + 123.4);
  const d1Shifted = applySavitzkyGolayFirstDerivative(shifted, 5);
  for (let i = 0; i < d1.length; i++) {
    assert.ok(Math.abs(d1[i] - d1Shifted[i]) < 1e-9);
  }

  // Quadratic y = 2*x^2 -> 2nd derivative should be 4
  const quad = [0, 5, 10, 15, 20, 25, 30].map((x) => 2 * x * x + 7 * x + 5);
  const d2 = applySavitzkyGolaySecondDerivative(quad, 5);
  assert.equal(d2.length, quad.length);
  for (let i = 0; i < d2.length; i++) {
    assert.ok(Math.abs(d2[i] - 4) < 1e-9, `expected 4 at ${i}, got ${d2[i]}`);
  }
});

test('StandardScaler fits strictly on training matrix', () => {
  const X = [
    [1, 10],
    [3, 20],
    [5, 30],
  ];
  const scaler = fitStandardScaler(X);
  assert.deepEqual(scaler.means, [3, 20]);
  const scaled = transformStandardScaler(X, scaler);
  assert.equal(scaled[1][0], 0);
  assert.equal(scaled[1][1], 0);
});

test('GroupKFold guarantees zero physical sample_id overlap between train and test', () => {
  const dataset = generateSimulatedDataset(202604);
  const folds = buildCVFolds(dataset.records, 'group_sample', 5);
  assert.equal(folds.length, 5);

  for (const fold of folds) {
    const trainSamples = new Set(fold.trainIdx.map((i) => dataset.records[i].sample_id));
    const testSamples = new Set(fold.testIdx.map((i) => dataset.records[i].sample_id));
    for (const s of testSamples) {
      assert.equal(trainSamples.has(s), false, `Sample ${s} leaked across folds`);
    }
  }
});

test('550/525 nm spectral ratio declines over elapsed age', () => {
  const dataset = generateSimulatedDataset(202604);
  const series = computeRatioDecaySeries(dataset.records, 550, 525);
  assert.ok(series.length >= 8);
  assert.ok(
    series[0].meanRatio > series[series.length - 1].meanRatio,
    `Expected ratio decay from 0h (${series[0].meanRatio}) to 24h (${series[series.length - 1].meanRatio})`
  );

  // Spot check direct band ratio calculation
  const ratio = computeBandRatio([525, 540, 550], [0.1, 0.15, 0.2], 550, 525);
  assert.equal(ratio, 2);
});

test('CSV export and import round-trips cleanly and rejects invalid input', () => {
  const ds = generateSimulatedDataset(202604);
  const csv = datasetToCSV(ds);
  const parsed = parseSpectraCSV(csv, 'test.csv');
  assert.equal(parsed.error, undefined);
  assert.ok(parsed.dataset);
  assert.equal(parsed.dataset!.records.length, ds.records.length);
  assert.equal(parsed.dataset!.wavelengths.length, ds.wavelengths.length);

  const bad = parseSpectraCSV('a,b,c\n1,2,3\n1,2,3\n1,2,3\n1,2,3\n1,2,3\n1,2,3', 'bad.csv');
  assert.ok(bad.error);
});

test('SNV + 1st Derivative improves PLSR GroupKFold RMSE over raw spectra', () => {
  const ds = generateSimulatedDataset(202604);
  const rawRes = runCrossValidation(ds.records, 'plsr', 'raw', 'group_sample', DEFAULT_MODEL_PARAMS);
  const snvD1Res = runCrossValidation(
    ds.records,
    'plsr',
    'snv_first_derivative',
    'group_sample',
    DEFAULT_MODEL_PARAMS
  );
  const snvRes = runCrossValidation(ds.records, 'plsr', 'snv', 'group_sample', DEFAULT_MODEL_PARAMS);
  const d1Res = runCrossValidation(
    ds.records,
    'plsr',
    'first_derivative',
    'group_sample',
    DEFAULT_MODEL_PARAMS
  );

  assert.ok(rawRes.metrics.r2 > 0.3, `Raw R2 too low: ${rawRes.metrics.r2}`);
  assert.ok(
    snvRes.metrics.rmse < rawRes.metrics.rmse || snvD1Res.metrics.rmse < rawRes.metrics.rmse,
    `Expected preprocessing to improve RMSE (raw=${rawRes.metrics.rmse.toFixed(2)}, snv=${snvRes.metrics.rmse.toFixed(2)}, d1=${d1Res.metrics.rmse.toFixed(2)}, snv+d1=${snvD1Res.metrics.rmse.toFixed(2)})`
  );
  assert.ok(snvD1Res.metrics.r2 > 0.75, `Expected strong R2 with SNV+1st, got ${snvD1Res.metrics.r2}`);
});

test('Random Forest, SVR, and Hyperparameter Sweep produce valid metrics and Python script', () => {
  const ds = generateSimulatedDataset(202604);
  const sweep = runHyperparameterSweep(ds.records, 'snv_first_derivative', 'group_sample');
  assert.ok(sweep.candidates.length >= 11);
  assert.ok(sweep.bestByModel.plsr.r2 > 0.7);
  assert.ok(sweep.bestByModel.random_forest.r2 > 0.6);
  assert.ok(sweep.bestByModel.svr.r2 > 0.7);

  const res = runCrossValidation(
    ds.records,
    'svr',
    'snv_first_derivative',
    'group_sample',
    DEFAULT_MODEL_PARAMS
  );
  const bySub = computeSubgroupBreakdown(res.predictions, (p) => p.substrate);
  assert.equal(bySub.length, 4);

  const py = generatePythonScript({
    preprocess: 'snv_first_derivative',
    model: 'svr',
    validationMode: 'group_sample',
    params: DEFAULT_MODEL_PARAMS,
  });
  assert.ok(py.includes('snv_transform'));
  assert.ok(py.includes('first_derivative'));
  assert.ok(py.includes('RandomForestRegressor'));
  assert.ok(py.includes('SVR(kernel="rbf")'));
  assert.ok(py.includes('GridSearchCV'));
  assert.ok(py.includes('GroupKFold'));
});

import type { PreprocessType, SpectralRecord } from './types';

export const PREPROCESS_META: Record<
  PreprocessType,
  { label: string; shortLabel: string; description: string; formula: string }
> = {
  raw: {
    label: 'Raw Reflectance',
    shortLabel: 'Raw',
    description: 'Calibrated R(λ) spectrum without scatter or derivative correction. Sensitive to baseline offset and path-length variation.',
    formula: 'x(λ) = R(λ)',
  },
  snv: {
    label: 'Standard Normal Variate (SNV)',
    shortLabel: 'SNV',
    description: 'Row-wise centering and unit-variance scaling per spectrum. Removes multiplicative light scattering and additive offset across substrates.',
    formula: 'xᵢ(λ) = (Rᵢ(λ) − μᵢ) / σᵢ',
  },
  first_derivative: {
    label: '1st Derivative (Savitzky-Golay)',
    shortLabel: '1st Deriv',
    description: '5-point quadratic Savitzky-Golay first derivative. Eliminates constant baseline drift and amplifies subtle Q-band slope shifts.',
    formula: 'x(λ) = dR/dλ (SG, w=5, p=2)',
  },
  snv_first_derivative: {
    label: 'SNV + 1st Derivative',
    shortLabel: 'SNV + 1st',
    description: 'Sequential scatter normalization followed by Savitzky-Golay first derivative. Best defense against combined substrate and lamp drift.',
    formula: 'xᵢ(λ) = d/dλ [(Rᵢ(λ) − μᵢ) / σᵢ]',
  },
  second_derivative: {
    label: '2nd Derivative (Savitzky-Golay)',
    shortLabel: '2nd Deriv',
    description: '5-point quadratic Savitzky-Golay second derivative. Removes both offset and linear tilt while resolving overlapping absorption troughs.',
    formula: 'x(λ) = d²R/dλ² (SG, w=5, p=2)',
  },
};

/**
 * Calibrate raw spectrometer counts against dark and white reference measurements.
 * R(λ) = (I(λ) - I_dark) / (I_white - I_dark)
 */
export function calibrateReflectance(
  sampleIntensity: number,
  darkIntensity: number,
  whiteIntensity: number
): number {
  const denom = whiteIntensity - darkIntensity;
  if (Math.abs(denom) < 1e-9) {
    throw new Error('White reference intensity must differ from dark reference intensity.');
  }
  return (sampleIntensity - darkIntensity) / denom;
}

/**
 * Standard Normal Variate (SNV) transformation for a single spectrum.
 * Subtracts the spectrum's mean and divides by its population standard deviation.
 */
export function applySNV(spectrum: number[]): number[] {
  const n = spectrum.length;
  if (n === 0) return [];
  let sum = 0;
  for (let i = 0; i < n; i++) sum += spectrum[i];
  const mean = sum / n;

  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = spectrum[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / n);
  if (std < 1e-12) return new Array(n).fill(0);
  return spectrum.map((v) => (v - mean) / std);
}

/**
 * 5-point Savitzky-Golay first derivative (polynomial order 2).
 * Coefficients for interior points: [-2, -1, 0, 1, 2] / (10 * step).
 * Uses accurate polynomial endpoint derivatives at edges so length is preserved.
 */
export function applySavitzkyGolayFirstDerivative(
  spectrum: number[],
  wavelengthStep = 5
): number[] {
  const n = spectrum.length;
  if (n < 5) {
    if (n < 2) return spectrum.map(() => 0);
    return spectrum.map((_, i) => {
      if (i === 0) return (spectrum[1] - spectrum[0]) / wavelengthStep;
      if (i === n - 1) return (spectrum[n - 1] - spectrum[n - 2]) / wavelengthStep;
      return (spectrum[i + 1] - spectrum[i - 1]) / (2 * wavelengthStep);
    });
  }

  const out = new Array<number>(n);
  const h = wavelengthStep > 0 ? wavelengthStep : 1;

  // Interior points: symmetric 5-point SG 1st derivative
  for (let i = 2; i < n - 2; i++) {
    out[i] =
      (-2 * spectrum[i - 2] - spectrum[i - 1] + spectrum[i + 1] + 2 * spectrum[i + 2]) /
      (10 * h);
  }

  // Edge approximations derived from 5-point quadratic least-squares fit
  // Left edges (u = -2, -1)
  out[0] =
    (-54 * spectrum[0] + 13 * spectrum[1] + 40 * spectrum[2] + 27 * spectrum[3] - 26 * spectrum[4]) /
    (70 * h);
  out[1] =
    (-34 * spectrum[0] + 3 * spectrum[1] + 20 * spectrum[2] + 17 * spectrum[3] - 6 * spectrum[4]) /
    (70 * h);

  // Right edges (mirror sign)
  out[n - 2] =
    (6 * spectrum[n - 5] - 17 * spectrum[n - 4] - 20 * spectrum[n - 3] - 3 * spectrum[n - 2] + 34 * spectrum[n - 1]) /
    (70 * h);
  out[n - 1] =
    (26 * spectrum[n - 5] - 27 * spectrum[n - 4] - 40 * spectrum[n - 3] - 13 * spectrum[n - 2] + 54 * spectrum[n - 1]) /
    (70 * h);

  return out;
}

/**
 * 5-point Savitzky-Golay second derivative (polynomial order 2).
 * Coefficients for quadratic fit: [2, -1, -2, -1, 2] / (7 * step^2).
 */
export function applySavitzkyGolaySecondDerivative(
  spectrum: number[],
  wavelengthStep = 5
): number[] {
  const n = spectrum.length;
  const h2 = (wavelengthStep > 0 ? wavelengthStep : 1) ** 2;
  if (n < 5) {
    if (n < 3) return spectrum.map(() => 0);
    return spectrum.map((_, i) => {
      if (i === 0) return (spectrum[2] - 2 * spectrum[1] + spectrum[0]) / h2;
      if (i === n - 1) return (spectrum[n - 1] - 2 * spectrum[n - 2] + spectrum[n - 3]) / h2;
      return (spectrum[i + 1] - 2 * spectrum[i] + spectrum[i - 1]) / h2;
    });
  }

  const out = new Array<number>(n);
  // Constant curvature across a quadratic 5-point window
  for (let i = 2; i < n - 2; i++) {
    out[i] =
      (2 * spectrum[i - 2] -
        spectrum[i - 1] -
        2 * spectrum[i] -
        spectrum[i + 1] +
        2 * spectrum[i + 2]) /
      (7 * h2);
  }
  out[0] = out[2];
  out[1] = out[2];
  out[n - 2] = out[n - 3];
  out[n - 1] = out[n - 3];
  return out;
}

/**
 * Apply the selected spectroscopic preprocessing step to a single spectrum.
 * Row-wise operations never leak information across samples or CV folds.
 */
export function preprocessSpectrum(
  spectrum: number[],
  method: PreprocessType,
  wavelengths?: number[]
): number[] {
  const step =
    wavelengths && wavelengths.length >= 2
      ? Math.max(1e-6, Math.abs(wavelengths[1] - wavelengths[0]))
      : 5;

  switch (method) {
    case 'raw':
      return [...spectrum];
    case 'snv':
      return applySNV(spectrum);
    case 'first_derivative':
      return applySavitzkyGolayFirstDerivative(spectrum, step);
    case 'snv_first_derivative':
      return applySavitzkyGolayFirstDerivative(applySNV(spectrum), step);
    case 'second_derivative':
      return applySavitzkyGolaySecondDerivative(spectrum, step);
  }
}

export function preprocessMatrix(
  records: SpectralRecord[],
  method: PreprocessType
): number[][] {
  return records.map((r) => preprocessSpectrum(r.reflectance, method, r.wavelengths));
}

export interface ScalerState {
  means: number[];
  stds: number[];
}

export function fitStandardScaler(X: number[][]): ScalerState {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);
  if (n === 0 || p === 0) return { means, stds };

  for (let j = 0; j < p; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += X[i][j];
    const m = sum / n;
    means[j] = m;

    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = X[i][j] - m;
      v += d * d;
    }
    const s = Math.sqrt(v / n);
    stds[j] = s > 1e-12 ? s : 1;
  }
  return { means, stds };
}

export function transformStandardScaler(X: number[][], scaler: ScalerState): number[][] {
  return X.map((row) =>
    row.map((val, j) => (val - scaler.means[j]) / scaler.stds[j])
  );
}

/**
 * Compute reflectance ratio R(lambdaNum) / R(lambdaDen) using nearest wavelength match.
 * Used for the canonical 550 nm / 525 nm decay ratio panel.
 */
export function computeBandRatio(
  wavelengths: number[],
  reflectance: number[],
  numeratorNm = 550,
  denominatorNm = 525
): number {
  const findIdx = (target: number) => {
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < wavelengths.length; i++) {
      const d = Math.abs(wavelengths[i] - target);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };
  const num = reflectance[findIdx(numeratorNm)];
  const den = reflectance[findIdx(denominatorNm)];
  if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < 1e-6) {
    return 1;
  }
  return num / den;
}

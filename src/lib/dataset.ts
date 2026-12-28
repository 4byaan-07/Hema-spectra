import type { InstrumentId, SourceGroup, SpectralDataset, SpectralRecord, SubstrateType } from './types';

// Deterministic Mulberry32 PRNG so dataset and CV splits are 100% reproducible
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianRandom(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function gaussianPeak(nm: number, center: number, sigma: number, height: number): number {
  const z = (nm - center) / sigma;
  return height * Math.exp(-0.5 * z * z);
}

export const DEFAULT_WAVELENGTHS: number[] = Array.from(
  { length: 57 },
  (_, i) => 400 + i * 5
); // 400, 405, ..., 680 nm (includes exact 525 nm and 550 nm)

export const SUBSTRATE_LABELS: Record<SubstrateType, string> = {
  cotton: 'White Cotton',
  glass: 'Glass Slide',
  drywall: 'Painted Drywall',
  wood: 'Untreated Wood',
};

export const INSTRUMENT_LABELS: Record<InstrumentId, string> = {
  spec_a: 'Spectrometer A (Lab UV-Vis)',
  spec_b: 'Spectrometer B (Portable VIS)',
};

export const SOURCE_LABELS: Record<SourceGroup, string> = {
  donor_01: 'Source Group 1',
  donor_02: 'Source Group 2',
  donor_03: 'Source Group 3',
};

/**
 * Generates a physically motivated synthetic hemoglobin reflectance spectrum (400–680 nm)
 * simulating controlled oxidation (oxyhemoglobin -> methemoglobin -> hemichrome) over elapsed hours.
 * Includes optional substrate baseline shifts, multiplicative scatter, and environmental kinetics.
 */
export function simulateSingleSpectrum(params: {
  wavelengths: number[];
  elapsedHours: number;
  substrate: SubstrateType;
  temperature: number;
  humidity: number;
  instrument: InstrumentId;
  sourceGroup: SourceGroup;
  scatterScale?: number;
  baselineOffset?: number;
  noiseLevel?: number;
  rng?: () => number;
}): number[] {
  const {
    wavelengths,
    elapsedHours,
    substrate,
    temperature,
    humidity,
    instrument,
    sourceGroup,
    scatterScale = 1,
    baselineOffset = 0,
    noiseLevel = 0.0022,
    rng,
  } = params;

  // Environmental aging rate factor: warmer temperatures and moderate humidity accelerate oxidation
  const tempFactor = Math.exp(0.042 * (temperature - 22));
  const humidityFactor = 1 + 0.004 * (humidity - 45);
  const sourceShift =
    sourceGroup === 'donor_01' ? 1.0 : sourceGroup === 'donor_02' ? 0.94 : 1.07;

  // Effective chemical aging coordinate (saturating kinetics)
  const effectiveAge = Math.max(0, elapsedHours) * tempFactor * humidityFactor * sourceShift;
  const f = 1 - Math.exp(-effectiveAge / 11.5); // 0 = fresh (0h), ~0.88 = aged (~24h)
  const fSlow = 1 - Math.exp(-effectiveAge / 24.0);

  // Subtle substrate optical shifts (multiplicative scatter & additive baseline offset)
  const substrateScatter =
    substrate === 'cotton'
      ? 1.0
      : substrate === 'glass'
      ? 0.92
      : substrate === 'drywall'
      ? 1.1
      : 0.86;

  const substrateOffset =
    substrate === 'cotton'
      ? 0.008
      : substrate === 'glass'
      ? 0.002
      : substrate === 'drywall'
      ? 0.02
      : 0.014;

  const instSlope = instrument === 'spec_b' ? 0.00014 : 0;
  const instOffset = instrument === 'spec_b' ? 0.012 : 0;

  return wavelengths.map((nm) => {
    // Primary Soret reflectance edge around 434 nm (fresh: ~0.39, aged 24h: ~0.22)
    const soretPeak = gaussianPeak(nm, 434 + 2.5 * f, 24, 0.345 - 0.145 * f);
    // Secondary shoulder extending 460–495 nm
    const shoulder = gaussianPeak(nm, 474, 21, 0.1 - 0.042 * f);
    // Q-band profile engineered so R(550)/R(525) decays smoothly from ~2.42 (0h) to ~1.64 (24h)
    const q550Peak = gaussianPeak(nm, 558, 17, 0.118 - 0.056 * f);
    const q590Peak = gaussianPeak(nm, 594, 15, 0.092 - 0.044 * f);
    // Subtle 525 nm fill-in representing progressive oxidation into methemoglobin
    const valley525 = gaussianPeak(nm, 520, 15, 0.018 + 0.015 * f);
    // Methemoglobin feature emerging near 625–635 nm
    const metHbBand = gaussianPeak(nm, 628, 16, 0.008 + 0.018 * fSlow);
    // Oxyhemoglobin absorption dips flattening with age
    const oxyDip540 = gaussianPeak(nm, 540, 5.5, -0.014 * (1 - 0.65 * f));
    const oxyDip576 = gaussianPeak(nm, 577, 7.0, -0.026 * (1 - 0.72 * f));

    // Positive optical floor prevents ratio division artifacts at 525 nm
    const base =
      0.032 +
      soretPeak +
      shoulder +
      valley525 +
      q550Peak +
      q590Peak +
      metHbBand +
      oxyDip540 +
      oxyDip576;

    // Apply multiplicative scattering (path length), additive baseline shift, and instrument slope
    const noise = rng ? gaussianRandom(rng) * noiseLevel : 0;
    const raw =
      base * substrateScatter * scatterScale +
      substrateOffset +
      baselineOffset +
      instOffset +
      instSlope * (nm - 540) +
      noise;

    return Number(Math.max(0.015, Math.min(0.95, raw)).toFixed(5));
  });
}

/**
 * Generates a clean reference dataset representing a controlled laboratory study design.
 * Explicitly labeled as simulated demonstration data (not real casework measurements).
 */
export function generateSimulatedDataset(seed = 202604): SpectralDataset {
  const rng = createRng(seed);
  const wavelengths = DEFAULT_WAVELENGTHS;
  const substrates: SubstrateType[] = ['cotton', 'glass', 'drywall', 'wood'];
  const sourceGroups: SourceGroup[] = ['donor_01', 'donor_02', 'donor_03'];
  const instruments: InstrumentId[] = ['spec_a', 'spec_b'];
  const ageSchedule = [0, 1.5, 3, 5, 7, 9, 12, 15, 18, 21, 24];

  const records: SpectralRecord[] = [];
  let rowId = 1;
  let sampleCounter = 1;

  // 48 physical samples across substrates, donors, instruments, and environments; 3 replicates each = 144 spectra
  for (let i = 0; i < ageSchedule.length; i++) {
    const baseAge = ageSchedule[i];
    const samplesAtAge = i % 2 === 0 ? 5 : 4; // 49–50 physical samples

    for (let s = 0; s < samplesAtAge; s++) {
      const substrate = substrates[(i + s) % substrates.length];
      const sourceGroup = sourceGroups[(i * 2 + s) % sourceGroups.length];
      const instrument = (i + s) % 3 === 0 ? instruments[1] : instruments[0];
      const elapsedHours = Number(
        Math.max(0, Math.min(24.5, baseAge + (rng() - 0.5) * 0.4)).toFixed(2)
      );
      const temperature = Number((19.5 + rng() * 6.5).toFixed(1)); // 19.5 - 26.0 °C
      const humidity = Math.round(35 + rng() * 35); // 35 - 70% RH

      const sampleId = `S${String(sampleCounter).padStart(3, '0')}`;
      sampleCounter++;

      // Sample-level multiplicative scatter and additive baseline shift
      // (mimics sample thickness, fiber angle, and lighting drift)
      const sampleScatter = 0.84 + rng() * 0.36;
      const sampleBaseline = (rng() - 0.15) * 0.05;

      for (let rep = 1; rep <= 3; rep++) {
        // Replicate-level minor drift (shares physical sample baseline so naive CV leaks!)
        const repScatter = sampleScatter * (1 + gaussianRandom(rng) * 0.015);
        const repBaseline = sampleBaseline + gaussianRandom(rng) * 0.0028;

        const reflectance = simulateSingleSpectrum({
          wavelengths,
          elapsedHours,
          substrate,
          temperature,
          humidity,
          instrument,
          sourceGroup,
          scatterScale: repScatter,
          baselineOffset: repBaseline,
          noiseLevel: 0.0024,
          rng,
        });

        records.push({
          rowId: rowId++,
          sample_id: sampleId,
          source_group: sourceGroup,
          substrate,
          temperature,
          humidity,
          elapsed_hours: elapsedHours,
          instrument_id: instrument,
          replicate_id: `R${rep}`,
          wavelengths,
          reflectance,
        });
      }
    }
  }

  return {
    name: 'Controlled Hemoglobin Kinetics (Simulated Demo)',
    isSimulated: true,
    wavelengths,
    records,
  };
}

/**
 * Generates clean showcase spectra for Panel (a) and (b) at canonical elapsed hours
 * (0 h, 2 h, 4 h, 8 h, 12 h, 24 h) on white cotton at 22 °C, 45% RH.
 */
export function generateCanonicalAgeCurves(
  wavelengths = DEFAULT_WAVELENGTHS,
  temperature = 22,
  humidity = 45,
  substrate: SubstrateType = 'cotton',
  instrument: InstrumentId = 'spec_a'
): Array<{ hours: number; color: string; reflectance: number[] }> {
  const schedule = [
    { hours: 0, color: '#991B1B' },
    { hours: 2, color: '#C2410C' },
    { hours: 4, color: '#CA8A04' },
    { hours: 8, color: '#15803D' },
    { hours: 12, color: '#1D4ED8' },
    { hours: 24, color: '#4338CA' },
  ];

  return schedule.map((item) => ({
    hours: item.hours,
    color: item.color,
    reflectance: simulateSingleSpectrum({
      wavelengths,
      elapsedHours: item.hours,
      substrate,
      temperature,
      humidity,
      instrument,
      sourceGroup: 'donor_01',
      scatterScale: 1,
      baselineOffset: 0,
      noiseLevel: 0,
    }),
  }));
}

/**
 * Computes canonical 550 nm / 525 nm spectral ratio decay summary across dataset records
 * (binned by elapsed hour) for Panel (c).
 */
export function computeRatioDecaySeries(
  records: SpectralRecord[],
  numeratorNm = 550,
  denominatorNm = 525
): Array<{ age: number; meanRatio: number; stdRatio: number; count: number }> {
  const bins = new Map<number, number[]>();

  const nearestIdx = (wls: number[], target: number) => {
    let best = 0;
    let diff = Infinity;
    for (let i = 0; i < wls.length; i++) {
      const d = Math.abs(wls[i] - target);
      if (d < diff) {
        diff = d;
        best = i;
      }
    }
    return best;
  };

  for (const r of records) {
    const nIdx = nearestIdx(r.wavelengths, numeratorNm);
    const dIdx = nearestIdx(r.wavelengths, denominatorNm);
    const den = r.reflectance[dIdx];
    const num = r.reflectance[nIdx];
    if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < 1e-6) continue;
    const ratio = num / den;
    const ageBin = Math.round(r.elapsed_hours);
    if (!bins.has(ageBin)) bins.set(ageBin, []);
    bins.get(ageBin)!.push(ratio);
  }

  return Array.from(bins.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([age, vals]) => {
      const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
      const variance =
        vals.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, vals.length);
      return {
        age,
        meanRatio: mean,
        stdRatio: Math.sqrt(variance),
        count: vals.length,
      };
    });
}

export function datasetToCSV(dataset: SpectralDataset): string {
  const wlCols = dataset.wavelengths.map((nm) => `nm_${nm}`);
  const header = [
    'sample_id',
    'source_group',
    'substrate',
    'temperature',
    'humidity',
    'elapsed_hours',
    'instrument_id',
    'replicate_id',
    ...wlCols,
  ].join(',');

  const rows = dataset.records.map((r) =>
    [
      r.sample_id,
      r.source_group,
      r.substrate,
      r.temperature,
      r.humidity,
      r.elapsed_hours,
      r.instrument_id,
      r.replicate_id,
      ...r.reflectance.map((v) => v.toFixed(5)),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export interface CSVParseResult {
  dataset?: SpectralDataset;
  error?: string;
}

/**
 * Parses and validates an uploaded CSV following the exact schema:
 * sample_id, elapsed_hours, and wavelength columns prefixed with `nm_` (e.g. nm_450).
 * Optional metadata columns default cleanly only when omitted from header.
 */
export function parseSpectraCSV(csvText: string, fileName = 'uploaded_spectra.csv'): CSVParseResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 6) {
    return {
      error: 'CSV must include a header row and at least 5 measurement rows for cross-validation.',
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const idxSampleId = headers.indexOf('sample_id');
  const idxElapsed = headers.indexOf('elapsed_hours');

  if (idxSampleId === -1 || idxElapsed === -1) {
    return {
      error: 'Missing required columns. Expected at minimum: sample_id, elapsed_hours, and nm_* wavelength columns.',
    };
  }

  const nmCols: Array<{ colIndex: number; nm: number }> = [];
  headers.forEach((h, colIndex) => {
    const m = /^nm_(\d+(?:\.\d+)?)$/.exec(h);
    if (m) nmCols.push({ colIndex, nm: Number(m[1]) });
  });

  if (nmCols.length < 5) {
    return {
      error: `Found only ${nmCols.length} wavelength columns (nm_*). At least 5 numeric nm_* channels are required.`,
    };
  }

  nmCols.sort((a, b) => a.nm - b.nm);
  const wavelengths = nmCols.map((c) => c.nm);

  const idxSource = headers.indexOf('source_group');
  const idxSub = headers.indexOf('substrate');
  const idxTemp = headers.indexOf('temperature');
  const idxHum = headers.indexOf('humidity');
  const idxInst = headers.indexOf('instrument_id');
  const idxRep = headers.indexOf('replicate_id');

  const records: SpectralRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cells.length < headers.length) {
      return { error: `Row ${i + 1} has ${cells.length} columns; expected ${headers.length}.` };
    }
    const elapsed = Number(cells[idxElapsed]);
    if (!Number.isFinite(elapsed)) {
      return { error: `Row ${i + 1} has invalid numeric value for elapsed_hours: "${cells[idxElapsed]}".` };
    }
    const sampleId = cells[idxSampleId];
    if (!sampleId) {
      return { error: `Row ${i + 1} is missing sample_id.` };
    }
    const reflectance: number[] = [];
    for (const col of nmCols) {
      const val = Number(cells[col.colIndex]);
      if (!Number.isFinite(val)) {
        return {
          error: `Row ${i + 1} has non-numeric reflectance value at nm_${col.nm}: "${cells[col.colIndex]}".`,
        };
      }
      reflectance.push(val);
    }

    records.push({
      rowId: i,
      sample_id: sampleId,
      source_group: idxSource >= 0 && cells[idxSource] ? cells[idxSource] : 'group_1',
      substrate: idxSub >= 0 && cells[idxSub] ? cells[idxSub] : 'unspecified',
      temperature: idxTemp >= 0 && Number.isFinite(Number(cells[idxTemp])) ? Number(cells[idxTemp]) : 22,
      humidity: idxHum >= 0 && Number.isFinite(Number(cells[idxHum])) ? Number(cells[idxHum]) : 45,
      elapsed_hours: elapsed,
      instrument_id: idxInst >= 0 && cells[idxInst] ? cells[idxInst] : 'default_spec',
      replicate_id: idxRep >= 0 && cells[idxRep] ? cells[idxRep] : `R${i}`,
      wavelengths,
      reflectance,
    });
  }

  return {
    dataset: {
      name: fileName,
      isSimulated: false,
      wavelengths,
      records,
    },
  };
}

import React, { useMemo, useState } from 'react';
import { ArrowRight, AlertTriangle } from 'lucide-react';
import { BloodstainStrip } from './charts/BloodstainStrip';
import { ReflectanceChart } from './charts/ReflectanceChart';
import { RatioDecayChart } from './charts/RatioDecayChart';
import { PredictionScatterChart } from './charts/PredictionScatterChart';
import {
  computeRatioDecaySeries,
  generateCanonicalAgeCurves,
  simulateSingleSpectrum,
  SUBSTRATE_LABELS,
} from '../lib/dataset';
import { fitFullModel, MODEL_META, VALIDATION_META } from '../lib/ml';
import { PREPROCESS_META } from '../lib/preprocessing';
import type {
  CVRunResult,
  ModelParams,
  ModelType,
  PreprocessType,
  SpectralDataset,
  SubstrateType,
  ValidationMode,
} from '../lib/types';
import type { NavTab } from './TopNav';

interface OverviewViewProps {
  dataset: SpectralDataset;
  cvResult: CVRunResult;
  model: ModelType;
  preprocess: PreprocessType;
  validationMode: ValidationMode;
  params: ModelParams;
  onChangeModel: (m: ModelType) => void;
  onChangePreprocess: (p: PreprocessType) => void;
  onChangeValidation: (v: ValidationMode) => void;
  onNavigate: (tab: NavTab) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  dataset,
  cvResult,
  model,
  preprocess,
  validationMode,
  params,
  onChangeModel,
  onChangePreprocess,
  onChangeValidation,
  onNavigate,
}) => {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [probeAge, setProbeAge] = useState<number>(8);
  const [probeTemp, setProbeTemp] = useState<number>(22);
  const [probeSubstrate, setProbeSubstrate] = useState<SubstrateType>('cotton');

  const uniqueSamples = useMemo(
    () => new Set(dataset.records.map((r) => r.sample_id)).size,
    [dataset.records]
  );

  const canonicalSeries = useMemo(() => {
    return generateCanonicalAgeCurves(dataset.wavelengths, 22, 45, 'cotton', 'spec_a').map(
      (c) => ({
        id: `age_${c.hours}`,
        label: `${c.hours} h`,
        hours: c.hours,
        color: c.color,
        values: c.reflectance,
      })
    );
  }, [dataset.wavelengths]);

  const ratioData = useMemo(
    () => computeRatioDecaySeries(dataset.records, 550, 525),
    [dataset.records]
  );

  const predictor = useMemo(
    () => fitFullModel(dataset.records, model, preprocess, params),
    [dataset.records, model, preprocess, params]
  );

  const liveProbePrediction = useMemo(() => {
    const spec = simulateSingleSpectrum({
      wavelengths: dataset.wavelengths,
      elapsedHours: probeAge,
      substrate: probeSubstrate,
      temperature: probeTemp,
      humidity: 45,
      instrument: 'spec_a',
      sourceGroup: 'donor_01',
      scatterScale: 1,
      baselineOffset: 0,
      noiseLevel: 0,
    });
    const pred = predictor(spec, dataset.wavelengths);
    const half = cvResult.metrics.residualQuantile90;
    return {
      predicted: pred,
      low: Math.max(0, pred - half),
      high: pred + half,
      half,
    };
  }, [dataset.wavelengths, probeAge, probeSubstrate, probeTemp, predictor, cvResult.metrics.residualQuantile90]);

  const { metrics } = cvResult;

  return (
    <div className="space-y-8">
      {/* Header block — clean editorial hierarchy, unboxed metadata */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="max-w-3xl space-y-2.5">
          <h1 className="text-[clamp(1.75rem,3vw,2.4rem)] font-semibold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
            Bloodstain Age Estimation Using Spectral Regression
          </h1>
          <p className="text-[15px] text-slate-600 leading-relaxed max-w-[68ch]">
            Can measured spectral reflectance changes in a controlled bloodstain sample estimate elapsed time since deposition? Explore preprocessing, grouped cross-validation, and regression error intervals across substrates and instruments.
          </p>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs text-slate-500 font-mono tabular-nums">
            <span>{dataset.isSimulated ? 'Simulated research-design dataset' : dataset.name}</span>
            <span aria-hidden="true">·</span>
            <span>{dataset.records.length} spectra</span>
            <span aria-hidden="true">·</span>
            <span>{uniqueSamples} physical samples</span>
            <span aria-hidden="true">·</span>
            <span>{dataset.wavelengths[0]}–{dataset.wavelengths[dataset.wavelengths.length - 1]} nm ({dataset.wavelengths.length} ch)</span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('modeling')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Open tuning workbench</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Inline figure toolbar — functional segmented controls below header */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            {/* Preprocessing switcher */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Preprocess</span>
              <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md" role="group" aria-label="Spectral preprocessing selector">
                {(['raw', 'snv', 'first_derivative', 'snv_first_derivative'] as PreprocessType[]).map(
                  (p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onChangePreprocess(p)}
                      aria-pressed={preprocess === p}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        preprocess === p
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {PREPROCESS_META[p].shortLabel}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Model switcher */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Model</span>
              <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md" role="group" aria-label="Regression model selector">
                {(['plsr', 'random_forest', 'svr'] as ModelType[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeModel(m)}
                    aria-pressed={model === m}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      model === m
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {MODEL_META[m].shortLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* CV Strategy toggle */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Split</span>
            <select
              aria-label="Validation split strategy"
              value={validationMode}
              onChange={(e) => onChangeValidation(e.target.value as ValidationMode)}
              className={`text-xs font-medium px-2.5 py-1.5 rounded-md border bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#991B1B] ${
                VALIDATION_META[validationMode].isLeaky
                  ? 'border-[#991B1B] text-[#991B1B]'
                  : 'border-slate-300 text-slate-800'
              }`}
            >
              {(Object.keys(VALIDATION_META) as ValidationMode[]).map((k) => (
                <option key={k} value={k}>
                  {VALIDATION_META[k].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {cvResult.isLeaky && (
          <div
            role="status"
            className="flex items-center gap-2 text-xs text-[#991B1B] bg-red-50 border border-red-200 rounded-md px-3.5 py-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Data leakage active:</strong> Naive Random KFold splits replicate spectra from identical physical samples across train and test folds, producing artificially optimistic R² and RMSE.
            </span>
          </div>
        )}

        {/* Dominant Focal Anchor: 4-Panel Publication Figure matching reference infographic */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-8">
            <BloodstainStrip
              selectedHour={selectedHour}
              onSelectHour={setSelectedHour}
            />
            <ReflectanceChart
              title={`(b) Reflectance spectra (${dataset.wavelengths[0]}–${dataset.wavelengths[dataset.wavelengths.length - 1]} nm)${preprocess !== 'raw' ? ` · ${PREPROCESS_META[preprocess].shortLabel}` : ''}`}
              wavelengths={dataset.wavelengths}
              series={canonicalSeries}
              preprocess={preprocess}
              highlightedHour={selectedHour}
              onSelectHour={setSelectedHour}
              height={230}
            />
            <RatioDecayChart data={ratioData} numeratorNm={550} denominatorNm={525} height={230} />
            <PredictionScatterChart
              title="(d) Predicted vs Actual Age"
              predictions={cvResult.predictions}
              metrics={metrics}
              showIntervals={true}
              height={230}
            />
          </div>
        </div>
      </section>

      {/* Full-width 4-column metric readout row beneath hero figure */}
      <section aria-label="Cross-validation performance metrics" className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-[11px] font-medium text-slate-500 tracking-wide">
            Coefficient of Determination (R²)
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
              {metrics.r2.toFixed(3)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            {cvResult.isLeaky ? 'Inflated (leaky split)' : `${cvResult.foldCount}-fold grouped CV`}
          </div>
        </div>

        <div className="p-5">
          <div className="text-[11px] font-medium text-slate-500 tracking-wide">
            Root Mean Squared Error (RMSE)
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
              {metrics.rmse.toFixed(2)}
            </span>
            <span className="font-mono text-xs text-slate-500">h</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            Penalizes large outliers
          </div>
        </div>

        <div className="p-5">
          <div className="text-[11px] font-medium text-slate-500 tracking-wide">
            Mean Absolute Error (MAE)
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
              {metrics.mae.toFixed(2)}
            </span>
            <span className="font-mono text-xs text-slate-500">h</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            90% PI ±{metrics.residualQuantile90.toFixed(2)} h
          </div>
        </div>

        <div className="p-5">
          <div className="text-[11px] font-medium text-slate-500 tracking-wide">
            Mean Absolute % Error (MAPE)
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
              {metrics.mape.toFixed(1)}
            </span>
            <span className="font-mono text-xs text-slate-500">%</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            Evaluated on age ≥ 0.5 h
          </div>
        </div>
      </section>

      {/* Interactive Single-Sample Estimator + Equations Reference */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Interactive Age & Interval Estimator
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tests how temperature and substrate shift the fitted {MODEL_META[model].shortLabel} ({PREPROCESS_META[preprocess].shortLabel}) prediction.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              Simulated probe spectrum
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="probe-age" className="font-medium text-slate-700">
                  True age
                </label>
                <span className="font-mono tabular-nums text-slate-900">{probeAge.toFixed(1)} h</span>
              </div>
              <input
                id="probe-age"
                type="range"
                min={0}
                max={24}
                step={0.5}
                value={probeAge}
                onChange={(e) => setProbeAge(Number(e.target.value))}
                className="w-full lab-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="probe-temp" className="font-medium text-slate-700">
                  Temperature
                </label>
                <span className="font-mono tabular-nums text-slate-900">{probeTemp.toFixed(1)} °C</span>
              </div>
              <input
                id="probe-temp"
                type="range"
                min={14}
                max={32}
                step={0.5}
                value={probeTemp}
                onChange={(e) => setProbeTemp(Number(e.target.value))}
                className="w-full lab-slider"
              />
            </div>

            <div>
              <label htmlFor="probe-sub" className="block text-xs font-medium text-slate-700 mb-1.5">
                Substrate
              </label>
              <select
                id="probe-sub"
                value={probeSubstrate}
                onChange={(e) => setProbeSubstrate(e.target.value as SubstrateType)}
                className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#991B1B]"
              >
                {(Object.keys(SUBSTRATE_LABELS) as SubstrateType[]).map((s) => (
                  <option key={s} value={s}>
                    {SUBSTRATE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Model estimate (not a forensic clock)</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="font-mono text-2xl font-semibold text-[#991B1B] tabular-nums">
                  {liveProbePrediction.predicted.toFixed(2)} h
                </span>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  90% interval [{liveProbePrediction.low.toFixed(1)} h, {liveProbePrediction.high.toFixed(1)} h]
                </span>
              </div>
            </div>
            <div className="text-xs font-mono text-slate-600 tabular-nums">
              Thermal bias vs 22 °C: {liveProbePrediction.predicted - probeAge >= 0 ? '+' : ''}
              {(liveProbePrediction.predicted - probeAge).toFixed(2)} h
            </div>
          </div>
        </div>

        {/* Core Mathematical Equations from reference brief */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Core Equations
          </h2>
          <dl className="space-y-3 text-xs">
            <div className="pb-2.5 border-b border-slate-100 flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 shrink-0">Reflectance</dt>
              <dd className="font-mono text-slate-900 text-right">
                R(λ) = (I(λ) − I_dark) / (I_white − I_dark)
              </dd>
            </div>
            <div className="pb-2.5 border-b border-slate-100 flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 shrink-0">SNV Norm.</dt>
              <dd className="font-mono text-slate-900 text-right">
                xᵢ(λ) = (Rᵢ(λ) − μᵢ) / σᵢ
              </dd>
            </div>
            <div className="pb-2.5 border-b border-slate-100 flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 shrink-0">RMSE</dt>
              <dd className="font-mono text-slate-900 text-right">
                √[ (1/n) · Σ (yᵢ − ŷᵢ)² ]
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 shrink-0">MAPE</dt>
              <dd className="font-mono text-slate-900 text-right">
                (100/n) · Σ | (yᵢ − ŷᵢ) / yᵢ |
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
            Research design demonstration using synthetic hemoglobin reflectance spectra. Do not treat model estimates or phone photos as calibrated crime-scene clocks.
          </p>
        </div>
      </section>
    </div>
  );
};

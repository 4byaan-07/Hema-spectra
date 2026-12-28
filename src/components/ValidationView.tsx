import React, { useMemo } from 'react';
import { ComparisonBarChart } from './charts/ComparisonBarChart';
import {
  computeSubgroupBreakdown,
  MODEL_META,
  runCrossValidation,
  VALIDATION_META,
} from '../lib/ml';
import { PREPROCESS_META } from '../lib/preprocessing';
import type {
  CVRunResult,
  ModelParams,
  ModelType,
  PreprocessType,
  SpectralDataset,
  SubgroupErrorRow,
  ValidationMode,
} from '../lib/types';

interface ValidationViewProps {
  dataset: SpectralDataset;
  cvResult: CVRunResult;
  model: ModelType;
  preprocess: PreprocessType;
  params: ModelParams;
}

const SubgroupTable: React.FC<{
  title: string;
  subtitle: string;
  rows: SubgroupErrorRow[];
  maxRmse: number;
}> = ({ title, subtitle, rows, maxRmse }) => (
  <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
    <div>
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
    </div>

    <div className="overflow-x-auto">
      <table className="w-full text-xs font-mono tabular-nums text-left">
        <thead className="border-b border-slate-200 text-slate-500">
          <tr>
            <th className="py-2 pr-3 font-medium">Group</th>
            <th className="py-2 px-2 font-medium text-right">n</th>
            <th className="py-2 px-2 font-medium text-right">MAE</th>
            <th className="py-2 px-2 font-medium text-right">RMSE</th>
            <th className="py-2 px-2 font-medium text-right">Bias</th>
            <th className="py-2 pl-2 font-medium w-28">Error bar</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-800">
          {rows.map((row) => {
            const pct = maxRmse > 0 ? Math.min(100, (row.rmse / maxRmse) * 100) : 0;
            return (
              <tr key={row.group}>
                <td className="py-2.5 pr-3 font-medium text-slate-900 whitespace-nowrap">{row.group}</td>
                <td className="py-2.5 px-2 text-right text-slate-500">{row.count}</td>
                <td className="py-2.5 px-2 text-right">{row.mae.toFixed(2)}</td>
                <td className="py-2.5 px-2 text-right font-semibold">{row.rmse.toFixed(2)}</td>
                <td className="py-2.5 px-2 text-right text-slate-600">
                  {row.meanBias >= 0 ? '+' : ''}
                  {row.meanBias.toFixed(2)}
                </td>
                <td className="py-2.5 pl-2">
                  <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[#991B1B]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export const ValidationView: React.FC<ValidationViewProps> = ({
  dataset,
  cvResult,
  model,
  preprocess,
  params,
}) => {
  const bySubstrate = useMemo(
    () => computeSubgroupBreakdown(cvResult.predictions, (p) => p.substrate),
    [cvResult.predictions]
  );

  const byAgeRange = useMemo(
    () =>
      computeSubgroupBreakdown(
        cvResult.predictions,
        (p) => {
          if (p.actual < 4) return '0–4 h';
          if (p.actual < 10) return '4–10 h';
          if (p.actual < 18) return '10–18 h';
          return '18–25 h';
        },
        ['0–4 h', '4–10 h', '10–18 h', '18–25 h']
      ),
    [cvResult.predictions]
  );

  const bySource = useMemo(
    () => computeSubgroupBreakdown(cvResult.predictions, (p) => p.source_group),
    [cvResult.predictions]
  );

  const byTempBand = useMemo(
    () =>
      computeSubgroupBreakdown(
        cvResult.predictions,
        (p) => {
          if (p.temperature < 21.5) return 'Cool (< 21.5 °C)';
          if (p.temperature <= 23.8) return 'Ambient (21.5–23.8 °C)';
          return 'Warm (> 23.8 °C)';
        },
        ['Cool (< 21.5 °C)', 'Ambient (21.5–23.8 °C)', 'Warm (> 23.8 °C)']
      ),
    [cvResult.predictions]
  );

  const byInstrument = useMemo(
    () => computeSubgroupBreakdown(cvResult.predictions, (p) => p.instrument_id),
    [cvResult.predictions]
  );

  // Run cross-split audit contrasting leak-free, OOD, and leaky validation protocols
  const splitComparison = useMemo(() => {
    const modes: ValidationMode[] = [
      'naive_kfold',
      'group_sample',
      'group_source',
      'leave_substrate',
      'leave_instrument',
    ];
    return modes.map((mode) => {
      const res = runCrossValidation(dataset.records, model, preprocess, mode, params);
      return {
        mode,
        label: VALIDATION_META[mode].shortLabel,
        isLeaky: VALIDATION_META[mode].isLeaky,
        mae: res.metrics.mae,
        rmse: res.metrics.rmse,
        r2: res.metrics.r2,
      };
    });
  }, [dataset.records, model, preprocess, params]);

  const maxRmseAll = Math.max(
    1,
    ...bySubstrate.map((r) => r.rmse),
    ...byAgeRange.map((r) => r.rmse),
    ...bySource.map((r) => r.rmse),
    ...byTempBand.map((r) => r.rmse)
  );

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Validation Design & Subgroup Error Breakdown
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-[68ch]">
          Auditing {MODEL_META[model].label} ({PREPROCESS_META[preprocess].shortLabel}) across substrates, elapsed-time windows, source groups, temperature bands, and unseen-domain holdout protocols.
        </p>
      </div>

      {/* Data Leakage vs Out-of-Domain Split Audit */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Split Protocol Audit: Leakage vs. True Generalization
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare how identical model hyperparameters perform when replicate scans leak (Naive KFold) versus strict sample grouping or unseen substrate/instrument holdouts.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
          <div className="xl:col-span-7">
            <ComparisonBarChart
              title="MAE & RMSE across Validation Protocols (hours)"
              data={splitComparison.map((s) => ({
                label: s.label.replace('Group: ', '').replace(' (Leaky)', '*'),
                mae: s.mae,
                rmse: s.rmse,
                subtitle: `R²=${s.r2.toFixed(2)}`,
              }))}
              height={230}
            />
          </div>

          <div className="xl:col-span-5 overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-xs font-mono tabular-nums text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 font-medium">Protocol</th>
                  <th className="py-2 px-2 font-medium text-right">MAE</th>
                  <th className="py-2 px-2 font-medium text-right">RMSE</th>
                  <th className="py-2 px-3 font-medium text-right">R²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {splitComparison.map((s) => (
                  <tr
                    key={s.mode}
                    className={
                      s.mode === cvResult.validationMode
                        ? 'bg-red-50/40 font-semibold'
                        : ''
                    }
                  >
                    <td className="py-2 px-3 font-sans text-slate-900 whitespace-nowrap">
                      {VALIDATION_META[s.mode].shortLabel}
                    </td>
                    <td className="py-2 px-2 text-right">{s.mae.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right">{s.rmse.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right">{s.r2.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Subgroup Breakdown Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SubgroupTable
          title="Error by Substrate"
          subtitle="Surface texture, absorption, and scattering alter reflectance baselines."
          rows={bySubstrate}
          maxRmse={maxRmseAll}
        />
        <SubgroupTable
          title="Error by Elapsed-Time Range"
          subtitle="Saturation kinetics slow spectral change at later hours, widening residuals."
          rows={byAgeRange}
          maxRmse={maxRmseAll}
        />
        <SubgroupTable
          title="Error by Source Group"
          subtitle="Inter-sample biological differences shift initial oxidation rate."
          rows={bySource}
          maxRmse={maxRmseAll}
        />
        <SubgroupTable
          title="Error by Temperature Band"
          subtitle="Thermal acceleration causes systematic bias when temperature is excluded from features."
          rows={byTempBand}
          maxRmse={maxRmseAll}
        />
      </section>

      {/* Instrument Breakdown */}
      <SubgroupTable
        title="Error by Instrument / Calibration State"
        subtitle="Different spectrometers introduce additive offset and spectral slope drift."
        rows={byInstrument}
        maxRmse={maxRmseAll}
      />
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Copy, Check, Play, AlertTriangle } from 'lucide-react';
import { PredictionScatterChart } from './charts/PredictionScatterChart';
import { ResidualChart } from './charts/ResidualChart';
import { ComparisonBarChart } from './charts/ComparisonBarChart';
import { MODEL_META, VALIDATION_META } from '../lib/ml';
import { PREPROCESS_META } from '../lib/preprocessing';
import { generatePythonScript } from '../lib/pythonScript';
import type {
  CVRunResult,
  GridSearchCandidate,
  HyperparameterSweepResult,
  ModelParams,
  ModelType,
  PreprocessType,
  ValidationMode,
} from '../lib/types';

interface ModelingViewProps {
  cvResult: CVRunResult;
  model: ModelType;
  preprocess: PreprocessType;
  validationMode: ValidationMode;
  params: ModelParams;
  sweepResult: HyperparameterSweepResult | null;
  isSweeping: boolean;
  onChangeModel: (m: ModelType) => void;
  onChangePreprocess: (p: PreprocessType) => void;
  onChangeValidation: (v: ValidationMode) => void;
  onChangeParams: (next: ModelParams) => void;
  onRunSweep: () => void;
  onApplyCandidate: (candidate: GridSearchCandidate) => void;
}

export const ModelingView: React.FC<ModelingViewProps> = ({
  cvResult,
  model,
  preprocess,
  validationMode,
  params,
  sweepResult,
  isSweeping,
  onChangeModel,
  onChangePreprocess,
  onChangeValidation,
  onChangeParams,
  onRunSweep,
  onApplyCandidate,
}) => {
  const [copied, setCopied] = useState(false);
  const [colorBy, setColorBy] = useState<'uniform' | 'substrate' | 'instrument'>('substrate');
  const [showOnlyBest, setShowOnlyBest] = useState(false);

  const pythonCode = useMemo(
    () =>
      generatePythonScript({
        preprocess,
        model,
        validationMode,
        params,
      }),
    [preprocess, model, validationMode, params]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pythonCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored silently
    }
  };

  const barData = useMemo(() => {
    if (!sweepResult) return [];
    const order: ModelType[] = ['plsr', 'random_forest', 'svr'];
    return order.map((m) => {
      const best = sweepResult.bestByModel[m];
      return {
        label: MODEL_META[m].shortLabel,
        mae: best.mae,
        rmse: best.rmse,
        subtitle: best.paramLabel,
      };
    });
  }, [sweepResult]);

  const displayedCandidates = useMemo(() => {
    if (!sweepResult) return [];
    return showOnlyBest
      ? sweepResult.candidates.filter((c) => c.isBestForModel)
      : sweepResult.candidates;
  }, [sweepResult, showOnlyBest]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Regression Modeling & Hyperparameter Tuning
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-[68ch]">
          Tune PLSR baseline latent components alongside non-linear Random Forest and RBF SVR models inside a leak-free preprocessing and cross-validation pipeline.
        </p>
      </div>

      {/* Asymmetric Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Control Rail */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-lg p-5 space-y-6 lg:sticky lg:top-20">
          {/* Preprocessing */}
          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-slate-900">
              1. Spectroscopic Preprocessing
            </h2>
            <div className="space-y-1.5">
              {(Object.keys(PREPROCESS_META) as PreprocessType[]).map((p) => {
                const active = preprocess === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChangePreprocess(p)}
                    aria-pressed={active}
                    className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[#991B1B] bg-red-50/50 text-slate-900 font-medium'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <div>{PREPROCESS_META[p].label}</div>
                    <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                      {PREPROCESS_META[p].formula}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model Family */}
          <div className="space-y-2.5 pt-4 border-t border-slate-100">
            <h2 className="text-xs font-semibold text-slate-900">
              2. Regression Algorithm
            </h2>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md" role="group" aria-label="Select model">
              {(['plsr', 'random_forest', 'svr'] as ModelType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeModel(m)}
                  aria-pressed={model === m}
                  className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer truncate ${
                    model === m
                      ? 'bg-white text-[#991B1B] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === 'plsr' ? 'PLSR' : m === 'random_forest' ? 'RF' : 'SVR'}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {MODEL_META[model].description}
            </p>

            {/* Hyperparameter sliders for active model */}
            <div className="pt-2 space-y-3.5">
              {model === 'plsr' && (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="hp-pls" className="text-slate-700 font-medium">n_components</label>
                    <span className="font-mono tabular-nums text-slate-900">{params.plsrComponents}</span>
                  </div>
                  <input
                    id="hp-pls"
                    type="range"
                    min={1}
                    max={14}
                    step={1}
                    value={params.plsrComponents}
                    onChange={(e) =>
                      onChangeParams({ ...params, plsrComponents: Number(e.target.value) })
                    }
                    className="w-full lab-slider"
                  />
                </div>
              )}

              {model === 'random_forest' && (
                <>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="hp-rf-n" className="text-slate-700 font-medium">n_estimators</label>
                      <span className="font-mono tabular-nums text-slate-900">{params.rfEstimators}</span>
                    </div>
                    <input
                      id="hp-rf-n"
                      type="range"
                      min={10}
                      max={60}
                      step={5}
                      value={params.rfEstimators}
                      onChange={(e) =>
                        onChangeParams({ ...params, rfEstimators: Number(e.target.value) })
                      }
                      className="w-full lab-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="hp-rf-d" className="text-slate-700 font-medium">max_depth</label>
                      <span className="font-mono tabular-nums text-slate-900">{params.rfMaxDepth}</span>
                    </div>
                    <input
                      id="hp-rf-d"
                      type="range"
                      min={3}
                      max={12}
                      step={1}
                      value={params.rfMaxDepth}
                      onChange={(e) =>
                        onChangeParams({ ...params, rfMaxDepth: Number(e.target.value) })
                      }
                      className="w-full lab-slider"
                    />
                  </div>
                </>
              )}

              {model === 'svr' && (
                <>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="hp-svr-c" className="text-slate-700 font-medium">C (regularization)</label>
                      <span className="font-mono tabular-nums text-slate-900">{params.svrC}</span>
                    </div>
                    <input
                      id="hp-svr-c"
                      type="range"
                      min={1}
                      max={80}
                      step={1}
                      value={params.svrC}
                      onChange={(e) =>
                        onChangeParams({ ...params, svrC: Number(e.target.value) })
                      }
                      className="w-full lab-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="hp-svr-g" className="text-slate-700 font-medium">gamma (RBF width)</label>
                      <span className="font-mono tabular-nums text-slate-900">{params.svrGamma.toFixed(3)}</span>
                    </div>
                    <input
                      id="hp-svr-g"
                      type="range"
                      min={0.005}
                      max={0.12}
                      step={0.005}
                      value={params.svrGamma}
                      onChange={(e) =>
                        onChangeParams({ ...params, svrGamma: Number(e.target.value) })
                      }
                      className="w-full lab-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="hp-svr-e" className="text-slate-700 font-medium">epsilon (tube)</label>
                      <span className="font-mono tabular-nums text-slate-900">{params.svrEpsilon.toFixed(2)}</span>
                    </div>
                    <input
                      id="hp-svr-e"
                      type="range"
                      min={0.05}
                      max={1.5}
                      step={0.05}
                      value={params.svrEpsilon}
                      onChange={(e) =>
                        onChangeParams({ ...params, svrEpsilon: Number(e.target.value) })
                      }
                      className="w-full lab-slider"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Validation Protocol */}
          <div className="space-y-2 pt-4 border-t border-slate-100">
            <label htmlFor="cv-select" className="block text-xs font-semibold text-slate-900">
              3. Cross-Validation Split
            </label>
            <select
              id="cv-select"
              value={validationMode}
              onChange={(e) => onChangeValidation(e.target.value as ValidationMode)}
              className="w-full text-xs px-2.5 py-2 border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#991B1B]"
            >
              {(Object.keys(VALIDATION_META) as ValidationMode[]).map((v) => (
                <option key={v} value={v}>
                  {VALIDATION_META[v].label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {VALIDATION_META[validationMode].description}
            </p>
          </div>

          {/* Primary Action */}
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onRunSweep}
              disabled={isSweeping}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#991B1B] rounded-md hover:bg-[#7F1D1D] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSweeping ? 'Running grid search...' : 'Run Hyperparameter Search'}</span>
            </button>
            <p className="text-[10.5px] text-slate-500 text-center mt-2">
              Evaluates 11 configs across PLSR, Random Forest, and SVR
            </p>
          </div>
        </aside>

        {/* Right Main Viewport */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-6">
          {cvResult.isLeaky && (
            <div role="status" className="flex items-start gap-2.5 text-xs text-[#991B1B] bg-red-50 border border-red-200 rounded-md p-3.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Naive Random KFold leaks replicate scans from the same physical sample into both training and test folds. Switch to <strong>GroupKFold (sample_id)</strong> for honest evaluation.
              </span>
            </div>
          )}

          {/* Active run metrics summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-4">
              <div className="text-[11px] text-slate-500">MAE</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {cvResult.metrics.mae.toFixed(3)} <span className="text-xs font-normal text-slate-500">h</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-slate-500">RMSE</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {cvResult.metrics.rmse.toFixed(3)} <span className="text-xs font-normal text-slate-500">h</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-slate-500">R² Score</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {cvResult.metrics.r2.toFixed(3)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-slate-500">90% PI Width</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                ±{cvResult.metrics.residualQuantile90.toFixed(2)} <span className="text-xs font-normal text-slate-500">h</span>
              </div>
            </div>
          </div>

          {/* Diagnostic Scatter & Residual Plots */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono text-slate-500">
                {MODEL_META[model].label} · {PREPROCESS_META[preprocess].shortLabel} · {VALIDATION_META[validationMode].shortLabel}
              </span>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Color points by</span>
                <select
                  aria-label="Color scatter points by group"
                  value={colorBy}
                  onChange={(e) => setColorBy(e.target.value as 'uniform' | 'substrate' | 'instrument')}
                  className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                >
                  <option value="substrate">Substrate</option>
                  <option value="instrument">Instrument</option>
                  <option value="uniform">Uniform</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <PredictionScatterChart
                title="Out-of-Fold Predicted vs. Actual"
                predictions={cvResult.predictions}
                metrics={cvResult.metrics}
                colorBy={colorBy}
                height={240}
              />
              <ResidualChart
                predictions={cvResult.predictions}
                q90={cvResult.metrics.residualQuantile90}
                height={240}
              />
            </div>
          </div>

          {/* Hyperparameter Grid Search Leaderboard */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Cross-Validation Benchmark vs. PLSR Baseline
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {sweepResult
                    ? `Completed 11 hyperparameter evaluations under ${PREPROCESS_META[sweepResult.preprocess].shortLabel} & ${VALIDATION_META[sweepResult.validationMode].label}.`
                    : 'Run hyperparameter search to benchmark tuned PLSR, Random Forest, and RBF SVR side by side.'}
                </p>
              </div>

              {sweepResult && (
                <button
                  type="button"
                  onClick={() => setShowOnlyBest((v) => !v)}
                  className="text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-md transition-colors cursor-pointer"
                >
                  {showOnlyBest ? 'Show all 11 configs' : 'Show best per model'}
                </button>
              )}
            </div>

            {sweepResult ? (
              <>
                <ComparisonBarChart
                  title="Best Cross-Validated MAE & RMSE per Model Family"
                  data={barData}
                  height={210}
                />

                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-xs font-mono tabular-nums text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">Model</th>
                        <th className="py-2.5 px-3 font-medium">Hyperparameters</th>
                        <th className="py-2.5 px-3 font-medium text-right">MAE (h)</th>
                        <th className="py-2.5 px-3 font-medium text-right">RMSE (h)</th>
                        <th className="py-2.5 px-3 font-medium text-right">ΔRMSE vs PLSR</th>
                        <th className="py-2.5 px-3 font-medium text-right">R²</th>
                        <th className="py-2.5 px-3 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayedCandidates.map((c) => {
                        const isBest = c.id === sweepResult.bestOverall.id;
                        return (
                          <tr
                            key={c.id}
                            className={isBest ? 'bg-red-50/40' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2 px-3 font-sans font-medium text-slate-900 whitespace-nowrap">
                              {MODEL_META[c.model].shortLabel}
                              {c.isBestForModel && (
                                <span className="ml-1.5 text-[10px] font-mono text-[#991B1B]">
                                  (best)
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{c.paramLabel}</td>
                            <td className="py-2 px-3 text-right text-slate-900">{c.mae.toFixed(3)}</td>
                            <td className="py-2 px-3 text-right font-semibold text-slate-900">{c.rmse.toFixed(3)}</td>
                            <td
                              className={`py-2 px-3 text-right whitespace-nowrap ${
                                c.deltaRmseVsPlsr < -0.01
                                  ? 'text-emerald-700'
                                  : c.deltaRmseVsPlsr > 0.01
                                  ? 'text-slate-500'
                                  : 'text-slate-600'
                              }`}
                            >
                              {c.model === 'plsr' && c.isBestForModel
                                ? 'baseline'
                                : `${c.deltaRmseVsPlsr >= 0 ? '+' : ''}${c.deltaRmseVsPlsr.toFixed(3)} h`}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-700">{c.r2.toFixed(3)}</td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => onApplyCandidate(c)}
                                className="font-sans text-[11px] font-medium text-[#991B1B] hover:underline cursor-pointer"
                              >
                                Apply
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-md">
                Click <strong>Run Hyperparameter Search</strong> to compare PLSR, Random Forest, and SVR across the current preprocessing pipeline.
              </div>
            )}
          </section>

          {/* Synced Python Modeling Script */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Python Reference Script (scikit-learn)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Synced with {PREPROCESS_META[preprocess].label}, {VALIDATION_META[validationMode].label}, and GridSearchCV for PLSR, Random Forest, and SVR.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{copied ? 'Copied' : 'Copy script'}</span>
              </button>
            </div>
            <pre className="p-5 overflow-x-auto bg-[#0F172A] text-slate-100 text-[11.5px] leading-relaxed font-mono">
              <code>{pythonCode}</code>
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
};

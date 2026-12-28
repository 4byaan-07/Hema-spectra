import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { ReflectanceChart } from './charts/ReflectanceChart';
import {
  INSTRUMENT_LABELS,
  simulateSingleSpectrum,
  SUBSTRATE_LABELS,
} from '../lib/dataset';
import { calibrateReflectance, PREPROCESS_META } from '../lib/preprocessing';
import type {
  InstrumentId,
  PreprocessType,
  SpectralDataset,
  SubstrateType,
} from '../lib/types';

interface SpectraViewProps {
  dataset: SpectralDataset;
  preprocess: PreprocessType;
  onChangePreprocess: (p: PreprocessType) => void;
  onDownloadCSV: () => void;
}

const SAMPLE_COLORS = [
  '#991B1B', '#B45309', '#0F766E', '#1D4ED8', '#4338CA',
  '#BE123C', '#047857', '#334155', '#6D28D9', '#0E7490',
];

export const SpectraView: React.FC<SpectraViewProps> = ({
  dataset,
  preprocess,
  onChangePreprocess,
  onDownloadCSV,
}) => {
  // Reflectance calibration calculator state
  const [sampleCounts, setSampleCounts] = useState(4820);
  const [darkCounts, setDarkCounts] = useState(320);
  const [whiteCounts, setWhiteCounts] = useState(18500);

  // Environmental curve shift explorer
  const [simTemp, setSimTemp] = useState(22);
  const [simHumidity, setSimHumidity] = useState(45);
  const [simSubstrate, setSimSubstrate] = useState<SubstrateType>('cotton');
  const [simInstrument, setSimInstrument] = useState<InstrumentId>('spec_a');

  // Table filters
  const [substrateFilter, setSubstrateFilter] = useState<string>('all');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 12;

  const calibratedValue = useMemo(() => {
    try {
      return calibrateReflectance(sampleCounts, darkCounts, whiteCounts);
    } catch {
      return null;
    }
  }, [sampleCounts, darkCounts, whiteCounts]);

  // Select 10 diverse real/simulated sample rows covering different substrates & ages
  // to visibly show baseline offset removal after SNV / 1st Derivative!
  const overlaySeries = useMemo(() => {
    const step = Math.max(1, Math.floor(dataset.records.length / 10));
    return dataset.records
      .filter((_, idx) => idx % step === 0)
      .slice(0, 10)
      .map((r, i) => ({
        id: `sample_${r.rowId}`,
        label: `${r.sample_id} (${r.elapsed_hours.toFixed(0)}h)`,
        color: SAMPLE_COLORS[i % SAMPLE_COLORS.length],
        values: r.reflectance,
        strokeWidth: 1.5,
        opacity: 0.78,
      }));
  }, [dataset.records]);

  const envCurves = useMemo(() => {
    return [0, 4, 12, 24].map((h, i) => ({
      id: `env_${h}`,
      label: `${h} h`,
      hours: h,
      color: ['#991B1B', '#CA8A04', '#1D4ED8', '#4338CA'][i],
      values: simulateSingleSpectrum({
        wavelengths: dataset.wavelengths,
        elapsedHours: h,
        substrate: simSubstrate,
        temperature: simTemp,
        humidity: simHumidity,
        instrument: simInstrument,
        sourceGroup: 'donor_01',
        noiseLevel: 0,
      }),
    }));
  }, [dataset.wavelengths, simSubstrate, simTemp, simHumidity, simInstrument]);

  const substrates = useMemo(
    () => Array.from(new Set(dataset.records.map((r) => r.substrate))).sort(),
    [dataset.records]
  );
  const instruments = useMemo(
    () => Array.from(new Set(dataset.records.map((r) => r.instrument_id))).sort(),
    [dataset.records]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.records.filter((r) => {
      if (substrateFilter !== 'all' && r.substrate !== substrateFilter) return false;
      if (instrumentFilter !== 'all' && r.instrument_id !== instrumentFilter) return false;
      if (q && !r.sample_id.toLowerCase().includes(q) && !r.source_group.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [dataset.records, substrateFilter, instrumentFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRecords = filteredRecords.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize
  );

  const previewWavelengths = useMemo(() => {
    const targets = [435, 525, 550, 575, 630];
    return targets.map((t) => {
      let bestIdx = 0;
      let bestDiff = Infinity;
      dataset.wavelengths.forEach((wl, idx) => {
        const d = Math.abs(wl - t);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = idx;
        }
      });
      return { nm: dataset.wavelengths[bestIdx], idx: bestIdx };
    });
  }, [dataset.wavelengths]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Spectral Explorer & Preprocessing Pipeline
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-[68ch]">
            Inspect how Standard Normal Variate (SNV) and Savitzky-Golay derivative transforms remove additive baseline offsets and multiplicative scattering before regression.
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadCSV}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
      </div>

      {/* Before vs After Preprocessing Comparison */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Before vs. After Preprocessing (10 Sample Overlay)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {PREPROCESS_META[preprocess === 'raw' ? 'snv_first_derivative' : preprocess].description}
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md" role="group" aria-label="Choose spectral transformation">
            {(['snv', 'first_derivative', 'snv_first_derivative', 'second_derivative', 'raw'] as PreprocessType[]).map(
              (p) => {
                const active = (preprocess === 'raw' ? 'snv_first_derivative' : preprocess) === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChangePreprocess(p)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#991B1B] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {PREPROCESS_META[p].shortLabel}
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2">
          <ReflectanceChart
            title="Input: Raw Calibrated Reflectance R(λ)"
            wavelengths={dataset.wavelengths}
            series={overlaySeries}
            preprocess="raw"
            compact={true}
            showLegend={false}
            height={250}
          />
          <ReflectanceChart
            title={`Output: ${PREPROCESS_META[preprocess === 'raw' ? 'snv_first_derivative' : preprocess].label}`}
            wavelengths={dataset.wavelengths}
            series={overlaySeries}
            preprocess={preprocess === 'raw' ? 'snv_first_derivative' : preprocess}
            compact={true}
            showLegend={false}
            height={250}
          />
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-mono text-[11px] bg-slate-50 px-2.5 py-1 rounded border border-slate-200 text-slate-800">
            {PREPROCESS_META[preprocess === 'raw' ? 'snv_first_derivative' : preprocess].formula}
          </span>
          <span>
            Row-wise transforms operate independently on each spectrum — safe inside cross-validation with zero inter-sample leakage.
          </span>
        </div>
      </section>

      {/* Calibration Lab & Environmental Simulator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dark / White Reflectance Calibration
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              R(λ) = (I(λ) − I_dark) / (I_white − I_dark)
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="cal-sample" className="text-slate-700 font-medium">Sample intensity I(λ)</label>
                <span className="font-mono tabular-nums text-slate-900">{sampleCounts} counts</span>
              </div>
              <input id="cal-sample" type="range" min={0} max={25000} step={50} value={sampleCounts} onChange={(e) => setSampleCounts(Number(e.target.value))} className="w-full lab-slider" />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="cal-dark" className="text-slate-700 font-medium">Dark current I_dark</label>
                <span className="font-mono tabular-nums text-slate-900">{darkCounts} counts</span>
              </div>
              <input id="cal-dark" type="range" min={0} max={5000} step={20} value={darkCounts} onChange={(e) => setDarkCounts(Number(e.target.value))} className="w-full lab-slider" />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="cal-white" className="text-slate-700 font-medium">White reference I_white</label>
                <span className="font-mono tabular-nums text-slate-900">{whiteCounts} counts</span>
              </div>
              <input id="cal-white" type="range" min={1000} max={30000} step={100} value={whiteCounts} onChange={(e) => setWhiteCounts(Number(e.target.value))} className="w-full lab-slider" />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-baseline justify-between">
            <span className="text-xs font-medium text-slate-600">Calibrated Reflectance R(λ)</span>
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {calibratedValue === null
                ? 'Invalid'
                : calibratedValue.toFixed(4)}
            </span>
          </div>
          {calibratedValue !== null && (calibratedValue < 0 || calibratedValue > 1) && (
            <p className="text-[11px] text-[#991B1B]">
              Reflectance outside [0, 1] indicates a saturated sensor, dark/white inversion, or reference drift.
            </p>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Environmental & Substrate Shift Simulator
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Observe how temperature, humidity, substrate, and instrument drift distort measured spectra.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="sim-temp" className="flex justify-between text-[11px] font-medium text-slate-700 mb-1">
                <span>Temp</span>
                <span className="font-mono tabular-nums">{simTemp}°C</span>
              </label>
              <input id="sim-temp" type="range" min={12} max={35} step={1} value={simTemp} onChange={(e) => setSimTemp(Number(e.target.value))} className="w-full lab-slider" />
            </div>
            <div>
              <label htmlFor="sim-hum" className="flex justify-between text-[11px] font-medium text-slate-700 mb-1">
                <span>Humidity</span>
                <span className="font-mono tabular-nums">{simHumidity}%</span>
              </label>
              <input id="sim-hum" type="range" min={15} max={90} step={5} value={simHumidity} onChange={(e) => setSimHumidity(Number(e.target.value))} className="w-full lab-slider" />
            </div>
            <div>
              <label htmlFor="sim-sub" className="block text-[11px] font-medium text-slate-700 mb-1">
                Substrate
              </label>
              <select
                id="sim-sub"
                value={simSubstrate}
                onChange={(e) => setSimSubstrate(e.target.value as SubstrateType)}
                className="w-full text-xs px-2 py-1 border border-slate-300 rounded bg-white"
              >
                {(Object.keys(SUBSTRATE_LABELS) as SubstrateType[]).map((s) => (
                  <option key={s} value={s}>{SUBSTRATE_LABELS[s]}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sim-inst" className="block text-[11px] font-medium text-slate-700 mb-1">
                Instrument
              </label>
              <select
                id="sim-inst"
                value={simInstrument}
                onChange={(e) => setSimInstrument(e.target.value as InstrumentId)}
                className="w-full text-xs px-2 py-1 border border-slate-300 rounded bg-white"
              >
                {(Object.keys(INSTRUMENT_LABELS) as InstrumentId[]).map((inst) => (
                  <option key={inst} value={inst}>{inst === 'spec_a' ? 'Spec A' : 'Spec B'}</option>
                ))}
              </select>
            </div>
          </div>

          <ReflectanceChart
            title={`Simulated response · ${SUBSTRATE_LABELS[simSubstrate]} · ${simTemp}°C · ${simHumidity}% RH`}
            wavelengths={dataset.wavelengths}
            series={envCurves}
            preprocess="raw"
            height={210}
          />
        </div>
      </section>

      {/* Measurement Schema Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Measurement Table Schema ({filteredRecords.length} rows)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              One row per spectral scan with explicit grouping keys to prevent replicate leakage across train/test splits.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter by sample ID or source group"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Search sample_id..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#991B1B]"
              />
            </div>

            <select
              aria-label="Filter table by substrate"
              value={substrateFilter}
              onChange={(e) => {
                setSubstrateFilter(e.target.value);
                setPage(0);
              }}
              className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All substrates</option>
              {substrates.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              aria-label="Filter table by instrument"
              value={instrumentFilter}
              onChange={(e) => {
                setInstrumentFilter(e.target.value);
                setPage(0);
              }}
              className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All instruments</option>
              {instruments.map((inst) => (
                <option key={inst} value={inst}>{inst}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">sample_id</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">source_group</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">substrate</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">temp (°C)</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">RH (%)</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap text-right">elapsed_h</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">instrument_id</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">rep</th>
                {previewWavelengths.map((w) => (
                  <th key={w.nm} className="py-2.5 px-3 font-medium whitespace-nowrap text-right">
                    nm_{w.nm}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {pagedRecords.map((r) => (
                <tr key={r.rowId} className="hover:bg-slate-50/70">
                  <td className="py-2 px-3 font-medium text-slate-900">{r.sample_id}</td>
                  <td className="py-2 px-3">{r.source_group}</td>
                  <td className="py-2 px-3">{r.substrate}</td>
                  <td className="py-2 px-3 text-right">{r.temperature.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right">{r.humidity}</td>
                  <td className="py-2 px-3 text-right font-semibold text-[#991B1B]">{r.elapsed_hours.toFixed(2)}</td>
                  <td className="py-2 px-3">{r.instrument_id}</td>
                  <td className="py-2 px-3 text-slate-500">{r.replicate_id}</td>
                  {previewWavelengths.map((w) => (
                    <td key={w.nm} className="py-2 px-3 text-right text-slate-600">
                      {r.reflectance[w.idx]?.toFixed(4)}
                    </td>
                  ))}
                </tr>
              ))}
              {pagedRecords.length === 0 && (
                <tr>
                  <td colSpan={8 + previewWavelengths.length} className="py-8 text-center font-sans text-slate-500">
                    No spectral rows match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Page {safePage + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-3 py-1 bg-white border border-slate-300 rounded disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="px-3 py-1 bg-white border border-slate-300 rounded disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

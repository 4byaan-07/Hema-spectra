import React, { useMemo, useState } from 'react';
import { preprocessSpectrum } from '../../lib/preprocessing';
import type { PreprocessType } from '../../lib/types';

export interface SpectrumSeries {
  id: string;
  label: string;
  hours?: number;
  color: string;
  values: number[];
  strokeWidth?: number;
  dashed?: boolean;
  opacity?: number;
}

interface ReflectanceChartProps {
  title: string;
  wavelengths: number[];
  series: SpectrumSeries[];
  preprocess?: PreprocessType;
  yAxisLabel?: string;
  highlightedHour?: number | null;
  onSelectHour?: (hour: number | null) => void;
  showLegend?: boolean;
  height?: number;
  compact?: boolean;
}

export const ReflectanceChart: React.FC<ReflectanceChartProps> = ({
  title,
  wavelengths,
  series,
  preprocess = 'raw',
  yAxisLabel,
  highlightedHour = null,
  onSelectHour,
  showLegend = true,
  height = 240,
  compact = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 560;
  const pad = { top: 18, right: compact ? 18 : 74, bottom: 40, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const transformedSeries = useMemo(() => {
    return series.map((s) => ({
      ...s,
      yVals:
        preprocess === 'raw'
          ? s.values
          : preprocessSpectrum(s.values, preprocess, wavelengths),
    }));
  }, [series, preprocess, wavelengths]);

  const { xMin, xMax, yMin, yMax, yTicks, xTicks } = useMemo(() => {
    const x0 = wavelengths[0] ?? 400;
    const x1 = wavelengths[wavelengths.length - 1] ?? 680;
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of transformedSeries) {
      for (const v of s.yVals) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 0.45;
    }
    if (preprocess === 'raw') {
      lo = 0;
      hi = Math.max(0.42, Math.ceil((hi + 0.02) * 20) / 20);
    } else {
      const span = Math.max(1e-4, hi - lo);
      lo -= span * 0.1;
      hi += span * 0.1;
    }

    const yt: number[] = [];
    const nTicks = 5;
    for (let i = 0; i < nTicks; i++) {
      yt.push(lo + ((hi - lo) * i) / (nTicks - 1));
    }

    const xt: number[] = [];
    const step = x1 - x0 <= 320 ? 50 : 100;
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      xt.push(x);
    }
    if (xt[xt.length - 1] !== x1) xt.push(x1);

    return { xMin: x0, xMax: x1, yMin: lo, yMax: hi, yTicks: yt, xTicks: xt };
  }, [transformedSeries, wavelengths, preprocess]);

  const xScale = (nm: number) =>
    pad.left + ((nm - xMin) / Math.max(1, xMax - xMin)) * plotW;
  const yScale = (val: number) =>
    pad.top + (1 - (val - yMin) / Math.max(1e-9, yMax - yMin)) * plotH;

  const formatY = (v: number) => {
    const absMax = Math.max(Math.abs(yMin), Math.abs(yMax));
    if (absMax < 0.01) return v.toFixed(4);
    if (absMax < 0.1) return v.toFixed(3);
    return v.toFixed(2);
  };

  const resolvedYLabel =
    yAxisLabel ??
    (preprocess === 'raw'
      ? 'Reflectance'
      : preprocess === 'snv'
      ? 'SNV (z-score)'
      : preprocess === 'first_derivative'
      ? 'dR / dλ'
      : preprocess === 'snv_first_derivative'
      ? 'd(SNV) / dλ'
      : 'd²R / dλ²');

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    if (relX < pad.left || relX > pad.left + plotW) {
      setHoverIdx(null);
      return;
    }
    const targetNm = xMin + ((relX - pad.left) / plotW) * (xMax - xMin);
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < wavelengths.length; i++) {
      const d = Math.abs(wavelengths[i] - targetNm);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  const hoverNm = hoverIdx !== null ? wavelengths[hoverIdx] : null;
  const hoverX = hoverNm !== null ? xScale(hoverNm) : null;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
        {hoverNm !== null && (
          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
            λ = {hoverNm} nm
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-[190px]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full cursor-crosshair select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={title}
        >
          {/* Horizontal grid lines */}
          {yTicks.map((tick, idx) => {
            const y = yScale(tick);
            const isZero = Math.abs(tick) < (yMax - yMin) * 0.02 && preprocess !== 'raw';
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  x2={pad.left + plotW}
                  y1={y}
                  y2={y}
                  stroke={isZero ? '#94A3B8' : '#E2E8F0'}
                  strokeDasharray={isZero ? '3 3' : undefined}
                  strokeWidth={isZero ? 1 : 0.75}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="font-mono text-[10px] fill-slate-500 tabular-nums"
                >
                  {formatY(tick)}
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line
            x1={pad.left}
            x2={pad.left}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="#94A3B8"
            strokeWidth={1}
          />
          <line
            x1={pad.left}
            x2={pad.left + plotW}
            y1={pad.top + plotH}
            y2={pad.top + plotH}
            stroke="#94A3B8"
            strokeWidth={1}
          />

          {/* X-axis ticks */}
          {xTicks.map((nm) => {
            const x = xScale(nm);
            return (
              <g key={nm}>
                <line
                  x1={x}
                  x2={x}
                  y1={pad.top + plotH}
                  y2={pad.top + plotH + 4}
                  stroke="#94A3B8"
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={pad.top + plotH + 17}
                  textAnchor="middle"
                  className="font-mono text-[10px] fill-slate-600 tabular-nums"
                >
                  {nm}
                </text>
              </g>
            );
          })}

          {/* Subtle wavelength band reference guides for 525 & 550 nm */}
          {wavelengths.includes(525) && wavelengths.includes(550) && (
            <>
              <line
                x1={xScale(525)}
                x2={xScale(525)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#CBD5E1"
                strokeDasharray="2 3"
                strokeWidth={0.8}
              />
              <line
                x1={xScale(550)}
                x2={xScale(550)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#CBD5E1"
                strokeDasharray="2 3"
                strokeWidth={0.8}
              />
            </>
          )}

          {/* Axis labels */}
          <text
            x={pad.left + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            className="text-[11px] font-medium fill-slate-700"
          >
            Wavelength (nm)
          </text>
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
            className="text-[11px] font-medium fill-slate-700"
          >
            {resolvedYLabel}
          </text>

          {/* Spectral lines */}
          {transformedSeries.map((s) => {
            const pathD = s.yVals
              .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xScale(wavelengths[i]).toFixed(2)} ${yScale(v).toFixed(2)}`)
              .join(' ');
            const isHighlighted =
              highlightedHour !== null && s.hours !== undefined && s.hours === highlightedHour;
            const isDimmed =
              highlightedHour !== null && s.hours !== undefined && s.hours !== highlightedHour;

            return (
              <path
                key={s.id}
                d={pathD}
                fill="none"
                stroke={s.color}
                strokeWidth={isHighlighted ? 2.8 : s.strokeWidth ?? 1.75}
                strokeDasharray={s.dashed ? '4 3' : undefined}
                strokeOpacity={isDimmed ? 0.2 : s.opacity ?? 0.92}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}

          {/* Crosshair hover probe */}
          {hoverIdx !== null && hoverX !== null && (
            <g pointerEvents="none">
              <line
                x1={hoverX}
                x2={hoverX}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="#475569"
                strokeWidth={0.9}
                strokeDasharray="3 2"
              />
              {transformedSeries.slice(0, 6).map((s) => (
                <circle
                  key={s.id}
                  cx={hoverX}
                  cy={yScale(s.yVals[hoverIdx])}
                  r={3}
                  fill={s.color}
                  stroke="#FFFFFF"
                  strokeWidth={1}
                />
              ))}
            </g>
          )}

          {/* Right-side legend matching reference figure */}
          {showLegend && !compact && (
            <g transform={`translate(${pad.left + plotW + 12}, ${pad.top + 8})`}>
              {transformedSeries.map((s, idx) => {
                const isSelected =
                  highlightedHour !== null && s.hours === highlightedHour;
                const isDim =
                  highlightedHour !== null && s.hours !== undefined && s.hours !== highlightedHour;
                return (
                  <g
                    key={s.id}
                    transform={`translate(0, ${idx * 18})`}
                    className={onSelectHour && s.hours !== undefined ? 'cursor-pointer' : undefined}
                    onClick={() => {
                      if (onSelectHour && s.hours !== undefined) {
                        onSelectHour(highlightedHour === s.hours ? null : s.hours);
                      }
                    }}
                    opacity={isDim ? 0.35 : 1}
                  >
                    <line
                      x1={0}
                      x2={14}
                      y1={0}
                      y2={0}
                      stroke={s.color}
                      strokeWidth={isSelected ? 2.6 : 1.8}
                      strokeDasharray={s.dashed ? '3 2' : undefined}
                    />
                    <text
                      x={20}
                      y={3.5}
                      className={`font-mono text-[10px] ${
                        isSelected ? 'fill-[#991B1B] font-semibold' : 'fill-slate-700'
                      }`}
                    >
                      {s.label}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </svg>

        {/* Compact floating hover readout */}
        {hoverIdx !== null && hoverNm !== null && transformedSeries.length <= 6 && (
          <div className="pointer-events-none absolute top-2 left-16 bg-white/95 border border-slate-200 rounded px-2.5 py-1.5 text-[10px] font-mono shadow-sm tabular-nums">
            <div className="text-slate-500 mb-0.5 font-semibold">{hoverNm} nm</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
              {transformedSeries.map((s) => (
                <div key={s.id} className="flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="inline-block w-2 h-0.5 shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="text-slate-500">{s.label}:</span>
                  <span className="text-slate-900">{formatY(s.yVals[hoverIdx])}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

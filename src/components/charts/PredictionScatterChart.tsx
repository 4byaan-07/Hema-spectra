import React, { useMemo, useState } from 'react';
import type { MetricsSummary, PredictionPoint } from '../../lib/types';

interface PredictionScatterChartProps {
  title: string;
  predictions: PredictionPoint[];
  metrics: MetricsSummary;
  showIntervals?: boolean;
  colorBy?: 'uniform' | 'substrate' | 'instrument';
  height?: number;
}

const SUBSTRATE_COLORS: Record<string, string> = {
  cotton: '#1D4ED8',
  glass: '#0F766E',
  drywall: '#B45309',
  wood: '#7C2D12',
};

const INSTRUMENT_COLORS: Record<string, string> = {
  spec_a: '#1D4ED8',
  spec_b: '#991B1B',
};

export const PredictionScatterChart: React.FC<PredictionScatterChartProps> = ({
  title,
  predictions,
  metrics,
  showIntervals = true,
  colorBy = 'uniform',
  height = 230,
}) => {
  const [hovered, setHovered] = useState<PredictionPoint | null>(null);

  const width = 560;
  const pad = { top: 18, right: 20, bottom: 40, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { maxVal, ticks } = useMemo(() => {
    const rawMax = Math.max(
      25,
      ...predictions.map((p) => Math.max(p.actual, p.predicted))
    );
    const rounded = Math.ceil(rawMax / 5) * 5;
    const t: number[] = [];
    for (let v = 0; v <= rounded; v += 5) t.push(v);
    return { maxVal: rounded, ticks: t };
  }, [predictions]);

  const xScale = (v: number) => pad.left + (Math.max(0, Math.min(maxVal, v)) / maxVal) * plotW;
  const yScale = (v: number) => pad.top + (1 - Math.max(0, Math.min(maxVal, v)) / maxVal) * plotH;

  const getColor = (p: PredictionPoint) => {
    if (colorBy === 'substrate') return SUBSTRATE_COLORS[p.substrate] ?? '#334155';
    if (colorBy === 'instrument') return INSTRUMENT_COLORS[p.instrument_id] ?? '#334155';
    return '#1D4ED8';
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
        <span className="font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
          R² = {metrics.r2.toFixed(2)} · RMSE = {metrics.rmse.toFixed(2)} h
        </span>
      </div>

      <div className="relative flex-1 min-h-[190px]">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full select-none" role="img" aria-label={title}>
          {/* Grid */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={pad.left + plotW} y1={yScale(t)} y2={yScale(t)} stroke="#E2E8F0" strokeWidth={0.75} />
              <text x={pad.left - 8} y={yScale(t) + 3.5} textAnchor="end" className="font-mono text-[10px] fill-slate-500 tabular-nums">
                {t}
              </text>
              <line x1={xScale(t)} x2={xScale(t)} y1={pad.top + plotH} y2={pad.top + plotH + 4} stroke="#94A3B8" strokeWidth={1} />
              <text x={xScale(t)} y={pad.top + plotH + 17} textAnchor="middle" className="font-mono text-[10px] fill-slate-600 tabular-nums">
                {t}
              </text>
            </g>
          ))}

          {/* 90% prediction interval band around y = x */}
          {showIntervals && metrics.residualQuantile90 > 0 && (
            <polygon
              points={[
                `${xScale(0)},${yScale(Math.min(maxVal, metrics.residualQuantile90))}`,
                `${xScale(maxVal - metrics.residualQuantile90)},${yScale(maxVal)}`,
                `${xScale(maxVal)},${yScale(maxVal)}`,
                `${xScale(maxVal)},${yScale(Math.max(0, maxVal - metrics.residualQuantile90))}`,
                `${xScale(metrics.residualQuantile90)},${yScale(0)}`,
                `${xScale(0)},${yScale(0)}`,
              ].join(' ')}
              fill="#991B1B"
              fillOpacity={0.07}
            />
          )}

          {/* Axes */}
          <line x1={pad.left} x2={pad.left} y1={pad.top} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />
          <line x1={pad.left} x2={pad.left + plotW} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />

          {/* Diagonal identity reference line y = x */}
          <line
            x1={xScale(0)}
            y1={yScale(0)}
            x2={xScale(maxVal)}
            y2={yScale(maxVal)}
            stroke="#991B1B"
            strokeWidth={1.3}
            strokeDasharray="4 3"
          />

          {/* Annotation matching reference layout */}
          <text
            x={pad.left + 14}
            y={pad.top + 18}
            className="font-mono text-[11px] font-semibold fill-slate-800 tabular-nums"
          >
            R² = {metrics.r2.toFixed(3)}
          </text>
          <text
            x={pad.left + 14}
            y={pad.top + 33}
            className="font-mono text-[11px] fill-slate-600 tabular-nums"
          >
            RMSE = {metrics.rmse.toFixed(2)} h
          </text>

          {/* Axis labels */}
          <text x={pad.left + plotW / 2} y={height - 6} textAnchor="middle" className="text-[11px] font-medium fill-slate-700">
            Actual Age (hours)
          </text>
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
            className="text-[11px] font-medium fill-slate-700"
          >
            Predicted Age (hours)
          </text>

          {/* Prediction dots */}
          {predictions.map((p) => {
            const isHovered = hovered?.rowId === p.rowId;
            return (
              <circle
                key={p.rowId}
                cx={xScale(p.actual)}
                cy={yScale(p.predicted)}
                r={isHovered ? 5 : 3.2}
                fill={getColor(p)}
                fillOpacity={isHovered ? 1 : 0.72}
                stroke={isHovered ? '#111827' : '#FFFFFF'}
                strokeWidth={isHovered ? 1.5 : 0.6}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHovered(p)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-4 bg-white/95 border border-slate-200 rounded px-2.5 py-1.5 text-[11px] font-mono shadow-sm tabular-nums">
            <div className="font-semibold text-slate-900">
              {hovered.sample_id} · {hovered.substrate}
            </div>
            <div className="text-slate-600">
              Actual: {hovered.actual.toFixed(2)} h · Pred: {hovered.predicted.toFixed(2)} h
            </div>
            <div className="text-slate-500">
              Error: {(hovered.predicted - hovered.actual >= 0 ? '+' : '') + (hovered.predicted - hovered.actual).toFixed(2)} h · 90% PI [{hovered.lowerBound.toFixed(1)}, {hovered.upperBound.toFixed(1)}]
            </div>
          </div>
        )}
      </div>

      {colorBy !== 'uniform' && (
        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          {Object.entries(colorBy === 'substrate' ? SUBSTRATE_COLORS : INSTRUMENT_COLORS).map(
            ([k, col]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: col }} />
                <span>{k}</span>
              </span>
            )
          )}
        </div>
      )}
    </div>
  );
};

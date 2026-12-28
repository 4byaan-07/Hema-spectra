import React, { useMemo, useState } from 'react';
import type { PredictionPoint } from '../../lib/types';

interface ResidualChartProps {
  predictions: PredictionPoint[];
  q90: number;
  height?: number;
}

export const ResidualChart: React.FC<ResidualChartProps> = ({
  predictions,
  q90,
  height = 220,
}) => {
  const [hovered, setHovered] = useState<PredictionPoint | null>(null);
  const width = 560;
  const pad = { top: 16, right: 20, bottom: 40, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { maxX, maxAbsY, xTicks, yTicks } = useMemo(() => {
    const mx = Math.max(25, Math.ceil(Math.max(...predictions.map((p) => p.predicted), 24) / 5) * 5);
    const myRaw = Math.max(q90 + 1, ...predictions.map((p) => Math.abs(p.residual)), 3);
    const my = Math.ceil(myRaw);
    const xt: number[] = [];
    for (let x = 0; x <= mx; x += 5) xt.push(x);
    return {
      maxX: mx,
      maxAbsY: my,
      xTicks: xt,
      yTicks: [-my, -my / 2, 0, my / 2, my],
    };
  }, [predictions, q90]);

  const xScale = (v: number) => pad.left + (Math.max(0, Math.min(maxX, v)) / maxX) * plotW;
  const yScale = (v: number) => pad.top + (1 - (v + maxAbsY) / (2 * maxAbsY)) * plotH;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-semibold text-slate-900">
          Residuals vs. Predicted Age
        </h3>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          90% band ±{q90.toFixed(2)} h
        </span>
      </div>

      <div className="relative flex-1 min-h-[180px]">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full select-none" role="img" aria-label="Residual error plot">
          {/* 90% interval guide */}
          <rect
            x={pad.left}
            y={yScale(q90)}
            width={plotW}
            height={Math.max(0, yScale(-q90) - yScale(q90))}
            fill="#F1F5F9"
          />

          {yTicks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={yScale(t)}
                y2={yScale(t)}
                stroke={t === 0 ? '#64748B' : '#E2E8F0'}
                strokeDasharray={t === 0 ? '4 3' : undefined}
                strokeWidth={t === 0 ? 1.1 : 0.75}
              />
              <text x={pad.left - 8} y={yScale(t) + 3.5} textAnchor="end" className="font-mono text-[10px] fill-slate-500 tabular-nums">
                {t > 0 ? `+${t.toFixed(1)}` : t.toFixed(1)}
              </text>
            </g>
          ))}

          {xTicks.map((x) => (
            <g key={x}>
              <text x={xScale(x)} y={pad.top + plotH + 17} textAnchor="middle" className="font-mono text-[10px] fill-slate-600 tabular-nums">
                {x}
              </text>
            </g>
          ))}

          <line x1={pad.left} x2={pad.left} y1={pad.top} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />
          <line x1={pad.left} x2={pad.left + plotW} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />

          <text x={pad.left + plotW / 2} y={height - 6} textAnchor="middle" className="text-[11px] font-medium fill-slate-700">
            Predicted Age (hours)
          </text>
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
            className="text-[11px] font-medium fill-slate-700"
          >
            Residual (Actual − Pred)
          </text>

          {predictions.map((p) => {
            const isOut = Math.abs(p.residual) > q90;
            const isHovered = hovered?.rowId === p.rowId;
            return (
              <circle
                key={p.rowId}
                cx={xScale(p.predicted)}
                cy={yScale(p.residual)}
                r={isHovered ? 5 : 3}
                fill={isOut ? '#991B1B' : '#334155'}
                fillOpacity={isHovered ? 1 : 0.7}
                stroke={isHovered ? '#111827' : '#FFFFFF'}
                strokeWidth={0.7}
                className="cursor-pointer"
                onMouseEnter={() => setHovered(p)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-4 bg-white/95 border border-slate-200 rounded px-2.5 py-1.5 text-[11px] font-mono shadow-sm tabular-nums">
            <div className="font-semibold text-slate-900">
              {hovered.sample_id} · {hovered.substrate} · {hovered.instrument_id}
            </div>
            <div className="text-slate-600">
              Residual: {hovered.residual >= 0 ? '+' : ''}{hovered.residual.toFixed(2)} h ({hovered.temperature}°C, {hovered.humidity}% RH)
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

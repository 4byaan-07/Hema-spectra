import React from 'react';

export interface BarDatum {
  label: string;
  mae: number;
  rmse: number;
  subtitle?: string;
}

interface ComparisonBarChartProps {
  title: string;
  data: BarDatum[];
  height?: number;
}

export const ComparisonBarChart: React.FC<ComparisonBarChartProps> = ({
  title,
  data,
  height = 210,
}) => {
  const width = 560;
  const pad = { top: 24, right: 20, bottom: 44, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    1,
    Math.ceil(Math.max(...data.map((d) => Math.max(d.mae, d.rmse))) * 1.15 * 2) / 2
  );
  const yTicks = [0, maxVal * 0.25, maxVal * 0.5, maxVal * 0.75, maxVal];
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.min(34, groupW * 0.28);
  const gap = 6;

  const yScale = (v: number) => pad.top + (1 - v / maxVal) * plotH;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
        <div className="flex items-center gap-4 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1D4ED8]" />
            <span>MAE (h)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#991B1B]" />
            <span>RMSE (h)</span>
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none" role="img" aria-label={title}>
        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={pad.left} x2={pad.left + plotW} y1={yScale(t)} y2={yScale(t)} stroke="#E2E8F0" strokeWidth={0.75} />
            <text x={pad.left - 8} y={yScale(t) + 3.5} textAnchor="end" className="font-mono text-[10px] fill-slate-500 tabular-nums">
              {t.toFixed(1)}
            </text>
          </g>
        ))}

        <line x1={pad.left} x2={pad.left} y1={pad.top} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />
        <line x1={pad.left} x2={pad.left + plotW} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />

        {data.map((d, i) => {
          const cx = pad.left + groupW * (i + 0.5);
          const maeH = Math.max(0, pad.top + plotH - yScale(d.mae));
          const rmseH = Math.max(0, pad.top + plotH - yScale(d.rmse));

          return (
            <g key={d.label}>
              <rect x={cx - barW - gap / 2} y={yScale(d.mae)} width={barW} height={maeH} fill="#1D4ED8" rx={2} />
              <text
                x={cx - barW / 2 - gap / 2}
                y={yScale(d.mae) - 5}
                textAnchor="middle"
                className="font-mono text-[10px] fill-slate-700 tabular-nums"
              >
                {d.mae.toFixed(2)}
              </text>

              <rect x={cx + gap / 2} y={yScale(d.rmse)} width={barW} height={rmseH} fill="#991B1B" rx={2} />
              <text
                x={cx + barW / 2 + gap / 2}
                y={yScale(d.rmse) - 5}
                textAnchor="middle"
                className="font-mono text-[10px] fill-slate-700 tabular-nums"
              >
                {d.rmse.toFixed(2)}
              </text>

              <text x={cx} y={pad.top + plotH + 17} textAnchor="middle" className="text-[11px] font-medium fill-slate-800">
                {d.label}
              </text>
              {d.subtitle && (
                <text x={cx} y={pad.top + plotH + 31} textAnchor="middle" className="font-mono text-[9.5px] fill-slate-500">
                  {d.subtitle}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

import React, { useMemo, useState } from 'react';

interface RatioPoint {
  age: number;
  meanRatio: number;
  stdRatio: number;
  count: number;
}

interface RatioDecayChartProps {
  data: RatioPoint[];
  numeratorNm?: number;
  denominatorNm?: number;
  height?: number;
}

export const RatioDecayChart: React.FC<RatioDecayChartProps> = ({
  data,
  numeratorNm = 550,
  denominatorNm = 525,
  height = 230,
}) => {
  const [hovered, setHovered] = useState<RatioPoint | null>(null);

  const width = 560;
  const pad = { top: 18, right: 20, bottom: 40, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { xMin, xMax, yMin, yMax, yTicks, xTicks } = useMemo(() => {
    if (data.length === 0) {
      return {
        xMin: 0,
        xMax: 25,
        yMin: 1.4,
        yMax: 2.6,
        yTicks: [1.5, 1.8, 2.1, 2.4],
        xTicks: [0, 5, 10, 15, 20, 25],
      };
    }
    const maxAge = Math.max(25, Math.ceil(Math.max(...data.map((d) => d.age)) / 5) * 5);
    const minVal = Math.min(...data.map((d) => d.meanRatio - d.stdRatio));
    const maxVal = Math.max(...data.map((d) => d.meanRatio + d.stdRatio));
    const y0 = Math.max(0, Math.floor((minVal - 0.08) * 10) / 10);
    const y1 = Math.ceil((maxVal + 0.08) * 10) / 10;

    const yt: number[] = [];
    const nTicks = 5;
    for (let i = 0; i < nTicks; i++) {
      yt.push(y0 + ((y1 - y0) * i) / (nTicks - 1));
    }

    const xt: number[] = [];
    for (let x = 0; x <= maxAge; x += 5) xt.push(x);

    return { xMin: 0, xMax: maxAge, yMin: y0, yMax: y1, yTicks: yt, xTicks: xt };
  }, [data]);

  const xScale = (age: number) =>
    pad.left + ((age - xMin) / Math.max(1, xMax - xMin)) * plotW;
  const yScale = (val: number) =>
    pad.top + (1 - (val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-semibold text-slate-900">
          (c) Spectral change over time ({numeratorNm}/{denominatorNm} nm ratio)
        </h3>
        {hovered && (
          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
            {hovered.age} h · {hovered.meanRatio.toFixed(2)} ± {hovered.stdRatio.toFixed(2)} (n={hovered.count})
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-[190px]">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full select-none" role="img" aria-label="Spectral ratio decay over elapsed hours">
          {/* Grid lines */}
          {yTicks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={yScale(t)}
                y2={yScale(t)}
                stroke="#E2E8F0"
                strokeWidth={0.75}
              />
              <text
                x={pad.left - 8}
                y={yScale(t) + 3.5}
                textAnchor="end"
                className="font-mono text-[10px] fill-slate-500 tabular-nums"
              >
                {t.toFixed(2)}
              </text>
            </g>
          ))}

          {/* Axes */}
          <line x1={pad.left} x2={pad.left} y1={pad.top} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />
          <line x1={pad.left} x2={pad.left + plotW} y1={pad.top + plotH} y2={pad.top + plotH} stroke="#94A3B8" strokeWidth={1} />

          {/* X ticks */}
          {xTicks.map((x) => (
            <g key={x}>
              <line
                x1={xScale(x)}
                x2={xScale(x)}
                y1={pad.top + plotH}
                y2={pad.top + plotH + 4}
                stroke="#94A3B8"
                strokeWidth={1}
              />
              <text
                x={xScale(x)}
                y={pad.top + plotH + 17}
                textAnchor="middle"
                className="font-mono text-[10px] fill-slate-600 tabular-nums"
              >
                {x}
              </text>
            </g>
          ))}

          {/* Axis labels */}
          <text
            x={pad.left + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            className="text-[11px] font-medium fill-slate-700"
          >
            Age (hours)
          </text>
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
            className="text-[11px] font-medium fill-slate-700"
          >
            Ratio ({numeratorNm} / {denominatorNm} nm)
          </text>

          {/* Subtle trend guide line */}
          {data.length > 1 && (
            <path
              d={data
                .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xScale(d.age).toFixed(2)} ${yScale(d.meanRatio).toFixed(2)}`)
                .join(' ')}
              fill="none"
              stroke="#CBD5E1"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}

          {/* Error bars and square markers */}
          {data.map((d) => {
            const cx = xScale(d.age);
            const cy = yScale(d.meanRatio);
            const yTop = yScale(d.meanRatio + d.stdRatio);
            const yBot = yScale(d.meanRatio - d.stdRatio);
            const isHovered = hovered?.age === d.age;

            return (
              <g
                key={d.age}
                onMouseEnter={() => setHovered(d)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                <rect x={cx - 8} y={pad.top} width={16} height={plotH} fill="transparent" />
                <line
                  x1={cx}
                  x2={cx}
                  y1={yTop}
                  y2={yBot}
                  stroke={isHovered ? '#991B1B' : '#475569'}
                  strokeWidth={isHovered ? 1.5 : 1}
                />
                <line x1={cx - 3.5} x2={cx + 3.5} y1={yTop} y2={yTop} stroke={isHovered ? '#991B1B' : '#475569'} strokeWidth={1} />
                <line x1={cx - 3.5} x2={cx + 3.5} y1={yBot} y2={yBot} stroke={isHovered ? '#991B1B' : '#475569'} strokeWidth={1} />
                <rect
                  x={cx - (isHovered ? 4 : 3)}
                  y={cy - (isHovered ? 4 : 3)}
                  width={isHovered ? 8 : 6}
                  height={isHovered ? 8 : 6}
                  fill={isHovered ? '#991B1B' : '#1E293B'}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

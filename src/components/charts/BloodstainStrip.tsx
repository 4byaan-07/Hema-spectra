import React from 'react';

interface BloodstainStripProps {
  selectedHour: number | null;
  onSelectHour: (hour: number | null) => void;
}

const STAGES: Array<{
  hour: number;
  label: string;
  coreColor: string;
  edgeColor: string;
  haloColor: string;
  size: number;
  haloOpacity: number;
}> = [
  { hour: 0, label: '0 h', coreColor: '#A91917', edgeColor: '#C52E24', haloColor: '#DF7A73', size: 12, haloOpacity: 0.2 },
  { hour: 2, label: '2 h', coreColor: '#981715', edgeColor: '#B82B22', haloColor: '#D67067', size: 15, haloOpacity: 0.24 },
  { hour: 4, label: '4 h', coreColor: '#831614', edgeColor: '#A3271F', haloColor: '#C96960', size: 19, haloOpacity: 0.26 },
  { hour: 8, label: '8 h', coreColor: '#6D1412', edgeColor: '#8A201A', haloColor: '#B55B54', size: 22, haloOpacity: 0.28 },
  { hour: 12, label: '12 h', coreColor: '#561311', edgeColor: '#721E18', haloColor: '#9E544E', size: 24, haloOpacity: 0.3 },
  { hour: 24, label: '24 h', coreColor: '#411110', edgeColor: '#5E1B16', haloColor: '#874D47', size: 26, haloOpacity: 0.32 },
];

/**
 * Panel (a): Visual schematic of controlled bloodstain oxidation over elapsed time
 * rendered on a subtle woven cotton substrate pattern. Click a stage to highlight its spectrum.
 */
export const BloodstainStrip: React.FC<BloodstainStripProps> = ({
  selectedHour,
  onSelectHour,
}) => {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h3 className="text-[13px] font-semibold text-slate-900">
          (a) Bloodstain samples (simulated oxidation)
        </h3>
        {selectedHour !== null && (
          <button
            type="button"
            onClick={() => onSelectHour(null)}
            className="text-[11px] font-medium text-[#991B1B] hover:underline cursor-pointer whitespace-nowrap"
          >
            Show all
          </button>
        )}
      </div>

      <div className="relative flex-1 min-h-[168px] rounded border border-slate-200 bg-[#F3F0EC] overflow-hidden flex items-center justify-center px-2 py-4">
        {/* Subtle fabric grain pattern */}
        <svg
          className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <pattern id="cotton-weave" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M 0 4 L 8 4 M 4 0 L 4 8" stroke="#D5CFC7" strokeWidth="0.6" />
            </pattern>
            <filter id="stain-blur" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="1.4" />
            </filter>
            <filter id="halo-blur" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.2" />
            </filter>
          </defs>
          <rect width="100%" height="100%" fill="url(#cotton-weave)" />
        </svg>

        <div className="relative z-10 w-full grid grid-cols-6 gap-1 sm:gap-2 items-center">
          {STAGES.map((stage, idx) => {
            const isSelected = selectedHour === stage.hour;
            const isDimmed = selectedHour !== null && !isSelected;
            const cx = 40;
            const cy = 40;
            return (
              <button
                key={stage.hour}
                type="button"
                onClick={() => onSelectHour(isSelected ? null : stage.hour)}
                aria-pressed={isSelected}
                aria-label={`Highlight ${stage.label} bloodstain spectrum`}
                className={`group flex flex-col items-center gap-1.5 p-1 rounded transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#991B1B] ${
                  isDimmed ? 'opacity-35 hover:opacity-75' : 'opacity-100'
                }`}
              >
                <svg
                  viewBox="0 0 80 80"
                  className="w-full max-w-[78px] aspect-square overflow-visible"
                >
                  {/* Diffused serum/capillary wicking halo */}
                  <ellipse
                    cx={cx + (idx % 2 === 0 ? 1.5 : -1.5)}
                    cy={cy - 1}
                    rx={stage.size + 11}
                    ry={stage.size + 9}
                    fill={stage.haloColor}
                    opacity={stage.haloOpacity}
                    filter="url(#halo-blur)"
                  />
                  {/* Micro-satellites */}
                  <circle cx={cx - stage.size - 5} cy={cy + 6} r={1.8} fill={stage.edgeColor} opacity={0.65} />
                  <circle cx={cx + stage.size + 4} cy={cy - 7} r={1.3} fill={stage.edgeColor} opacity={0.55} />
                  <circle cx={cx - 4} cy={cy + stage.size + 5} r={1.5} fill={stage.coreColor} opacity={0.6} />

                  {/* Irregular absorbed outer margin */}
                  <path
                    d={`M ${cx} ${cy - stage.size - 2}
                        C ${cx + stage.size * 0.72} ${cy - stage.size - 3}, ${cx + stage.size + 3} ${cy - stage.size * 0.4}, ${cx + stage.size + 1} ${cy + 2}
                        C ${cx + stage.size + 3} ${cy + stage.size * 0.65}, ${cx + stage.size * 0.45} ${cy + stage.size + 2}, ${cx - 1} ${cy + stage.size + 2}
                        C ${cx - stage.size * 0.68} ${cy + stage.size + 3}, ${cx - stage.size - 2} ${cy + stage.size * 0.45}, ${cx - stage.size - 2} ${cy - 2}
                        C ${cx - stage.size - 3} ${cy - stage.size * 0.65}, ${cx - stage.size * 0.45} ${cy - stage.size - 1}, ${cx} ${cy - stage.size - 2} Z`}
                    fill={stage.edgeColor}
                    opacity={0.85}
                    filter="url(#stain-blur)"
                  />

                  {/* Darkening central fibrin/hemoglobin core */}
                  <circle cx={cx} cy={cy} r={stage.size * 0.78} fill={stage.coreColor} />
                  <circle
                    cx={cx - 2}
                    cy={cy - 1.5}
                    r={stage.size * 0.45}
                    fill={stage.coreColor}
                    opacity={0.6}
                  />
                  {/* Selection indicator ring */}
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={36}
                      fill="none"
                      stroke="#991B1B"
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                  )}
                </svg>

                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isSelected
                      ? 'text-[#991B1B] font-semibold'
                      : 'text-slate-700 group-hover:text-slate-900'
                  }`}
                >
                  {stage.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
        Visual schematic illustrating progressive oxyhemoglobin darkening (0–24 h). Click any stage to isolate its spectrum in panel (b). Not photographic evidence.
      </p>
    </div>
  );
};

import { useState, useRef, useEffect, MouseEvent } from 'react';
import { BacktestRun } from '../domain/types';

interface MultiEquityChartProps {
  id: string;
  selectedExperiments: BacktestRun[];
}

const SERIES_COLORS = [
  '#3b82f6', // modern blue-500
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#f43f5e', // rose-500
  '#8b5cf6', // violet-500
  '#06b6d4', // cyan-500
  '#ec4899', // pink-500
];

export function MultiEquityChart({ id, selectedExperiments }: MultiEquityChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [isNormalized, setIsNormalized] = useState<boolean>(true); // default to indexed to $100k
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ width: 600, height: 320 });

  // Handle ResizeObserver to maintain fluid responsive dimensions
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setDims({
          width: Math.max(200, width),
          height: Math.max(150, height || 320),
        });
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  if (!selectedExperiments || selectedExperiments.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded border border-[#2D2D33] bg-[#111114]/50 text-xs text-slate-500 font-mono">
        Select multiple experiments to generate a performance overlay comparison.
      </div>
    );
  }

  // 1. Build a sorted list of unique dates across all selected experiments
  const allDatesSet = new Set<string>();
  selectedExperiments.forEach((exp) => {
    if (exp.equityCurve) {
      exp.equityCurve.forEach((p) => {
        allDatesSet.add(p.date);
      });
    }
  });
  const sortedDates = Array.from(allDatesSet).sort();

  if (sortedDates.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded border border-[#2D2D33] bg-[#111114]/50 text-xs text-slate-500 font-mono">
        No equity curve time-series data found for selected experiments.
      </div>
    );
  }

  // 2. Pre-calculate multipliers for normalization (Indexed to $100,000)
  const experimentScales = selectedExperiments.map((exp) => {
    const initialVal = exp.equityCurve?.[0]?.value ?? exp.startingCapital ?? 100000;
    return {
      id: exp.id,
      multiplier: 100000 / initialVal,
    };
  });

  // 3. Align time-series data points by date
  const alignedData = sortedDates.map((date) => {
    const row: { date: string; [key: string]: string | number } = { date };

    selectedExperiments.forEach((exp) => {
      const scale = experimentScales.find((s) => s.id === exp.id)?.multiplier ?? 1;
      const point = exp.equityCurve?.find((p) => p.date === date);

      let value = 100000;
      if (point) {
        value = point.value;
      } else {
        // Find closest prior available date
        const priorPoints = exp.equityCurve?.filter((p) => p.date < date) ?? [];
        if (priorPoints.length > 0) {
          value = priorPoints[priorPoints.length - 1].value;
        } else {
          value = exp.equityCurve?.[0]?.value ?? exp.startingCapital ?? 100000;
        }
      }

      // Store both absolute and normalized versions
      row[`${exp.id}_absolute`] = value;
      row[`${exp.id}_normalized`] = value * scale;
      row[exp.id] = isNormalized ? value * scale : value;
    });

    return row;
  });

  // SVG configuration
  const padding = { top: 25, right: 30, bottom: 40, left: 65 };
  const chartWidth = dims.width - padding.left - padding.right;
  const chartHeight = dims.height - padding.top - padding.bottom;

  // 4. Find global min and max across all series based on current mode
  let allSeriesValues: number[] = [];
  alignedData.forEach((row) => {
    selectedExperiments.forEach((exp) => {
      const val = row[exp.id];
      if (typeof val === 'number') {
        allSeriesValues.push(val);
      }
    });
  });

  let maxVal = Math.max(...allSeriesValues);
  let minVal = Math.min(...allSeriesValues);

  // Buffer
  const diff = maxVal - minVal;
  maxVal += diff * 0.08 || 1000;
  minVal -= diff * 0.08 || 1000;
  if (minVal < 0) minVal = 0; // Equity values cannot drop below 0

  // Coordinate mapping
  const getX = (index: number) => padding.left + (index / (alignedData.length - 1)) * chartWidth;
  const getY = (val: number) => {
    if (maxVal === minVal) return padding.top + chartHeight / 2;
    return padding.top + chartHeight - ((val - minVal) / (maxVal - minVal)) * chartHeight;
  };

  // Generate paths for each experiment
  const linePaths = selectedExperiments.map((exp, expIdx) => {
    let pathD = '';
    alignedData.forEach((row, i) => {
      const val = row[exp.id] as number;
      const x = getX(i);
      const y = getY(val);

      if (i === 0) {
        pathD = `M ${x} ${y}`;
      } else {
        pathD += ` L ${x} ${y}`;
      }
    });

    const color = SERIES_COLORS[expIdx % SERIES_COLORS.length];
    return {
      id: exp.id,
      name: exp.strategyName,
      pathD,
      color,
    };
  });

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left - padding.left;

    if (mouseX < 0 || mouseX > chartWidth) {
      setHoverIndex(null);
      return;
    }

    const pct = mouseX / chartWidth;
    const index = Math.round(pct * (alignedData.length - 1));
    if (index >= 0 && index < alignedData.length) {
      setHoverIndex(index);
      setTooltipPos({
        x: e.clientX - rect.left + 20,
        y: Math.max(10, e.clientY - rect.top - 70),
      });
    }
  };

  const handleMouseLeave = () => {
    setHoverIndex(null);
  };

  // Gridlines calculation (Y-axis labels)
  const gridCount = 5;
  const gridLines = [];
  for (let i = 0; i <= gridCount; i++) {
    const ratio = i / gridCount;
    const yVal = maxVal - ratio * (maxVal - minVal);
    gridLines.push({
      y: getY(yVal),
      label: `$${yVal.toLocaleString(undefined, { maximumFractionDigits: yVal > 1000 ? 0 : 2 })}`,
    });
  }

  // X-axis indices (show 4-5 dates across the bottom)
  const totalDays = alignedData.length;
  const xAxisIndices = [
    0,
    Math.floor(totalDays * 0.25),
    Math.floor(totalDays * 0.5),
    Math.floor(totalDays * 0.75),
    totalDays - 1,
  ].filter((idx) => idx >= 0 && idx < totalDays);

  return (
    <div className="rounded border border-[#2D2D33] bg-[#111114] p-5 space-y-4" id={id} ref={containerRef}>
      {/* Chart Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2D2D33]/60 pb-3">
        <div>
          <h4 className="font-sans text-xs font-semibold uppercase tracking-wider text-slate-300">
            Relative Equity curve overlay ({selectedExperiments.length} Saved Experiments)
          </h4>
          <p className="text-[10px] text-slate-500 font-mono mt-0.5">
            Compare compounded growth and drawdowns on an absolute or normalized base-100 timeline
          </p>
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-1.5 bg-[#0E0E11] p-1 rounded border border-[#2D2D33] self-start sm:self-center">
          <button
            onClick={() => setIsNormalized(true)}
            className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold transition-all ${
              isNormalized
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Indexed ($100k Base)
          </button>
          <button
            onClick={() => setIsNormalized(false)}
            className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold transition-all ${
              !isNormalized
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Absolute Balance ($)
          </button>
        </div>
      </div>

      {/* SVG Canvas Area */}
      <div className="relative">
        <svg
          width={dims.width}
          height={dims.height}
          className="overflow-visible cursor-crosshair"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        >
          {/* Grid lines and Y axis markers */}
          {gridLines.map((line, idx) => (
            <g key={idx}>
              <line
                x1={padding.left}
                y1={line.y}
                x2={dims.width - padding.right}
                y2={line.y}
                stroke="#2D2D33"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              <text
                x={padding.left - 10}
                y={line.y + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[9px]"
              >
                {line.label}
              </text>
            </g>
          ))}

          {/* X axis date labels */}
          {xAxisIndices.map((idx) => {
            const x = getX(idx);
            return (
              <text
                key={idx}
                x={x}
                y={dims.height - 10}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[9px]"
              >
                {alignedData[idx].date}
              </text>
            );
          })}

          {/* Draw each experiment's path */}
          {linePaths.map((p) => (
            <path
              key={p.id}
              d={p.pathD}
              fill="none"
              stroke={p.color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-all duration-300 hover:stroke-[3px]"
            />
          ))}

          {/* Interactive Crosshair & Marker Points */}
          {hoverIndex !== null && (
            <g>
              {/* Vertical dotted crosshair */}
              <line
                x1={getX(hoverIndex)}
                y1={padding.top}
                x2={getX(hoverIndex)}
                y2={dims.height - padding.bottom}
                stroke="#475569"
                strokeWidth="1"
                strokeDasharray="3 3"
              />

              {/* Draw colored markers for each series at the hovered date */}
              {selectedExperiments.map((exp, expIdx) => {
                const val = alignedData[hoverIndex][exp.id] as number;
                const color = SERIES_COLORS[expIdx % SERIES_COLORS.length];
                return (
                  <circle
                    key={exp.id}
                    cx={getX(hoverIndex)}
                    cy={getY(val)}
                    r="4"
                    fill={color}
                    stroke="#0f172a"
                    strokeWidth="2"
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Legend Panel */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-2 border-t border-[#2D2D33]/40 mt-1">
          {selectedExperiments.map((exp, expIdx) => {
            const color = SERIES_COLORS[expIdx % SERIES_COLORS.length];
            return (
              <div key={exp.id} className="flex items-center gap-1.5 text-xs font-mono">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                <span className="text-slate-300 font-bold">{exp.strategyName}</span>
                <span className="text-[10px] text-slate-500">({exp.id.substring(0, 6)})</span>
              </div>
            );
          })}
        </div>

        {/* Dynamic Tooltip */}
        {hoverIndex !== null && (
          <div
            className="pointer-events-none absolute z-50 rounded border border-[#2D2D33] bg-[#0E0E11] p-3 shadow-2xl transition-all duration-75 text-[10px] min-w-[240px] space-y-2"
            style={{ left: `${tooltipPos.x}px`, top: `${tooltipPos.y}px` }}
          >
            <div className="font-bold text-slate-200 border-b border-[#2D2D33] pb-1.5 mb-1.5 flex justify-between items-center">
              <span>Date: {alignedData[hoverIndex].date}</span>
              <span className="text-[8px] text-slate-500 uppercase tracking-widest font-mono">Overlay</span>
            </div>

            <div className="space-y-1.5">
              {selectedExperiments.map((exp, expIdx) => {
                const color = SERIES_COLORS[expIdx % SERIES_COLORS.length];
                const displayVal = alignedData[hoverIndex][exp.id] as number;
                const absVal = alignedData[hoverIndex][`${exp.id}_absolute`] as number;
                const initialVal = exp.equityCurve?.[0]?.value ?? exp.startingCapital ?? 100000;
                
                // Return relative to the start of backtest
                const returnPct = ((absVal - initialVal) / initialVal) * 100;

                return (
                  <div key={exp.id} className="flex items-center justify-between gap-4 font-mono text-[10px]">
                    <div className="flex items-center gap-1.5 text-slate-300 max-w-[120px] truncate">
                      <span className="inline-block h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                      <span className="truncate">{exp.strategyName}</span>
                    </div>
                    <div className="flex items-center gap-2 text-right">
                      <span className="text-slate-400">
                        ${displayVal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                      </span>
                      <span className={returnPct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                        {returnPct >= 0 ? '+' : ''}{returnPct.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

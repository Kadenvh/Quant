import { useState, useRef, useEffect, MouseEvent } from 'react';

interface ChartPoint {
  date: string;
  value: number;
  secondaryValue?: number;
}

interface CustomChartProps {
  id: string;
  data: ChartPoint[];
  title: string;
  valueLabel?: string;
  secondaryLabel?: string;
  color?: string; // hex or tailwind class color
  secondaryColor?: string;
  isArea?: boolean;
  isDrawdown?: boolean;
  currencyFormat?: boolean;
}

export function CustomChart({
  id,
  data,
  title,
  valueLabel = 'Value',
  secondaryLabel = '',
  color = '#3b82f6', // modern blue-500
  secondaryColor = '#a1a1aa', // zinc-400
  isArea = true,
  isDrawdown = false,
  currencyFormat = false,
}: CustomChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ width: 600, height: 260 });

  // Handle ResizeObserver to maintain fluid responsive dimensions
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setDims({
          width: Math.max(200, width),
          height: Math.max(150, height || 260),
        });
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded border border-[#2D2D33] bg-[#111114]/50 text-xs text-slate-500">
        No chart data available.
      </div>
    );
  }

  const padding = { top: 20, right: 20, bottom: 30, left: 55 };
  const chartWidth = dims.width - padding.left - padding.right;
  const chartHeight = dims.height - padding.top - padding.bottom;

  // Find min/max values
  const values = data.map(d => d.value);
  const secondaryValues = data.filter(d => d.secondaryValue !== undefined).map(d => d.secondaryValue as number);
  const allValues = [...values, ...secondaryValues];

  let maxVal = Math.max(...allValues);
  let minVal = Math.min(...allValues);

  // Buffer
  if (isDrawdown) {
    maxVal = 0;
    minVal = Math.min(-0.02, minVal * 1.1);
  } else {
    const diff = maxVal - minVal;
    maxVal += diff * 0.05 || 1;
    minVal -= diff * 0.05 || 1;
    if (minVal < 0 && Math.min(...allValues) >= 0) minVal = 0; // Don't dip below 0 for asset prices or equity
  }

  // Map data to SVG coordinates
  const getX = (index: number) => padding.left + (index / (data.length - 1)) * chartWidth;
  const getY = (val: number) => {
    if (maxVal === minVal) return padding.top + chartHeight / 2;
    return padding.top + chartHeight - ((val - minVal) / (maxVal - minVal)) * chartHeight;
  };

  // Generate SVG path points
  let pathD = '';
  let areaD = '';
  let secPathD = '';

  data.forEach((p, i) => {
    const x = getX(i);
    const y = getY(p.value);

    if (i === 0) {
      pathD = `M ${x} ${y}`;
      areaD = `M ${x} ${y}`;
    } else {
      pathD += ` L ${x} ${y}`;
      areaD += ` L ${x} ${y}`;
    }

    if (p.secondaryValue !== undefined) {
      const secY = getY(p.secondaryValue);
      if (i === 0) {
        secPathD = `M ${x} ${secY}`;
      } else {
        secPathD += ` L ${x} ${secY}`;
      }
    }
  });

  if (data.length > 0) {
    const firstX = getX(0);
    const lastX = getX(data.length - 1);
    const baseY = padding.top + chartHeight;
    areaD += ` L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }

  // Tooltip details on mouse hover
  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left - padding.left;

    if (mouseX < 0 || mouseX > chartWidth) {
      setHoverIndex(null);
      return;
    }

    const pct = mouseX / chartWidth;
    const index = Math.round(pct * (data.length - 1));
    if (index >= 0 && index < data.length) {
      setHoverIndex(index);
      setTooltipPos({
        x: e.clientX - rect.left + 15,
        y: Math.max(20, e.clientY - rect.top - 50),
      });
    }
  };

  const handleMouseLeave = () => {
    setHoverIndex(null);
  };

  // Gridlines calculation
  const gridCount = 4;
  const gridLines = [];
  for (let i = 0; i <= gridCount; i++) {
    const ratio = i / gridCount;
    const yVal = maxVal - ratio * (maxVal - minVal);
    gridLines.push({
      y: getY(yVal),
      label: isDrawdown
        ? `${(yVal * 100).toFixed(1)}%`
        : currencyFormat
        ? `$${yVal.toLocaleString(undefined, { maximumFractionDigits: yVal > 1000 ? 0 : 2 })}`
        : yVal.toFixed(2),
    });
  }

  // X axis dates (show 3-4 dates)
  const xAxisIndices = [0, Math.floor(data.length / 3), Math.floor((2 * data.length) / 3), data.length - 1];

  return (
    <div className="relative rounded border border-[#2D2D33] bg-[#111114] p-4" id={id} ref={containerRef}>
      <div className="mb-2 flex items-center justify-between">
        <h4 className="font-sans text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h4>
        {hoverIndex !== null && (
          <div className="font-mono text-[10px] text-slate-500">
            Date: <span className="text-slate-300">{data[hoverIndex].date}</span>
          </div>
        )}
      </div>

      <svg
        width={dims.width}
        height={dims.height}
        className="overflow-visible cursor-crosshair"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {/* Grids and Y labels */}
        {gridLines.map((line, idx) => (
          <g key={idx}>
            <line
              x1={padding.left}
              y1={line.y}
              x2={dims.width - padding.right}
              y2={line.y}
              stroke="#2D2D33"
              strokeDasharray="2 3"
            />
            <text
              x={padding.left - 8}
              y={line.y + 4}
              textAnchor="end"
              className="fill-slate-500 font-mono text-[9px]"
            >
              {line.label}
            </text>
          </g>
        ))}

        {/* X axis labels */}
        {xAxisIndices.map((idx) => {
          if (idx < 0 || idx >= data.length) return null;
          const x = getX(idx);
          return (
            <text
              key={idx}
              x={x}
              y={dims.height - 8}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[9px]"
            >
              {data[idx].date}
            </text>
          );
        })}

        {/* Shaded Area fill */}
        {isArea && pathD && (
          <path
            d={areaD}
            fill={`url(#area-gradient-${id})`}
            className="transition-all duration-300"
          />
        )}

        {/* Main Line path */}
        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={color}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-all duration-300"
          />
        )}

        {/* Secondary Line path */}
        {secPathD && (
          <path
            d={secPathD}
            fill="none"
            stroke={secondaryColor}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="1 1"
            className="transition-all duration-300"
          />
        )}

        {/* Hover Crosshairs & Tracking points */}
        {hoverIndex !== null && (
          <g>
            {/* Vertical crosshair line */}
            <line
              x1={getX(hoverIndex)}
              y1={padding.top}
              x2={getX(hoverIndex)}
              y2={dims.height - padding.bottom}
              stroke="#475569"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Tracking circle for main series */}
            <circle
              cx={getX(hoverIndex)}
              cy={getY(data[hoverIndex].value)}
              r="4"
              fill={color}
              stroke="#0f172a"
              strokeWidth="2"
            />
            {/* Tracking circle for secondary series */}
            {data[hoverIndex].secondaryValue !== undefined && (
              <circle
                cx={getX(hoverIndex)}
                cy={getY(data[hoverIndex].secondaryValue as number)}
                r="4"
                fill={secondaryColor}
                stroke="#0f172a"
                strokeWidth="2"
              />
            )}
          </g>
        )}

        {/* Gradient Definition */}
        <defs>
          <linearGradient id={`area-gradient-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0.00" />
          </linearGradient>
        </defs>
      </svg>

      {/* Dynamic Overlay Floating Tooltip */}
      {hoverIndex !== null && (
        <div
          className="pointer-events-none absolute z-50 rounded border border-[#2D2D33] bg-[#0E0E11] p-2.5 shadow-xl transition-all duration-75 text-[10px]"
          style={{ left: `${tooltipPos.x}px`, top: `${tooltipPos.y}px` }}
        >
          <div className="font-semibold text-slate-200 mb-1">{data[hoverIndex].date}</div>
          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }}></span>
            <span>{valueLabel}:</span>
            <span className="font-mono font-medium text-slate-100">
              {isDrawdown
                ? `${(data[hoverIndex].value * 100).toFixed(2)}%`
                : currencyFormat
                ? `$${data[hoverIndex].value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : data[hoverIndex].value.toFixed(4)}
            </span>
          </div>

          {data[hoverIndex].secondaryValue !== undefined && (
            <div className="flex items-center gap-1.5 text-slate-400 mt-1">
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: secondaryColor }}></span>
              <span>{secondaryLabel || 'Secondary'}:</span>
              <span className="font-mono font-medium text-slate-100">
                {currencyFormat
                  ? `$${(data[hoverIndex].secondaryValue as number).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : (data[hoverIndex].secondaryValue as number).toFixed(4)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

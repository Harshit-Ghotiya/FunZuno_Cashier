import { useId, useRef, useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import { formatCents } from '../../lib/totals';

export interface LineDatum {
  label: string;
  valueCents: number;
  checks: number;
}

interface LineChartProps {
  data: LineDatum[];
  height?: number;
  title: string;
  desc: string;
}

export function LineChart({ data, height = 220, title, desc }: LineChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const measuredW = useElementWidth(ref);
  const width = measuredW > 120 ? measuredW : 600;
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const titleId = useId();
  const descId = useId();

  const padLeft = 56;
  const padRight = 16;
  const padTop = 14;
  const padBottom = 28;
  const plotW = Math.max(80, width - padLeft - padRight);
  const plotH = Math.max(60, height - padTop - padBottom);

  const maxVal = Math.max(...data.map((d) => d.valueCents), 10000);
  const yMax = Math.ceil(maxVal / 10000) * 10000;

  const points = data.map((d, i) => {
    const x =
      data.length > 1
        ? padLeft + (i / (data.length - 1)) * plotW
        : padLeft + plotW / 2;
    const y = padTop + plotH - (d.valueCents / yMax) * plotH;
    return { ...d, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const skipStep = data.length > 8 ? 2 : 1;

  return (
    <div ref={ref} className="relative w-full">
      <svg
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: `${height}px`, display: 'block', fontFamily: "'Outfit', sans-serif" }}
      >
        <title id={titleId}>{title}</title>
        <desc id={descId}>{desc}</desc>

        {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
          const val = Math.round(yMax * frac);
          const y = padTop + plotH - frac * plotH;
          return (
            <g key={idx}>
              <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke="#DEDFD8" strokeWidth={1} />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fill="#63635D" fontSize={12}>
                ${Math.round(val / 100).toLocaleString('en-US')}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="#3D580B" fillOpacity={0.08} />}
        {linePath && <path d={linePath} fill="none" stroke="#3D580B" strokeWidth={2} />}

        {points.map((p, i) => (
          <g
            key={p.label}
            onMouseEnter={() => setHoveredIdx(i)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <circle
              cx={p.x}
              cy={p.y}
              r={hoveredIdx === i ? 6 : 4}
              fill="#3D580B"
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
            {i % skipStep === 0 && (
              <text x={p.x} y={height - 6} textAnchor="middle" fill="#63635D" fontSize={12}>
                {p.label}
              </text>
            )}
          </g>
        ))}
      </svg>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div
          className="pointer-events-none absolute top-2 right-2 px-3 py-1.5 rounded-lg bg-white border border-[#DEDFD8] text-[12px] font-medium text-[#282824] tabular-nums"
          style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
        >
          {points[hoveredIdx].label} · {formatCents(points[hoveredIdx].valueCents)} · {points[hoveredIdx].checks} checks
        </div>
      )}
    </div>
  );
}

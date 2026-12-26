import { useId, useRef } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';

export interface StackedSegment {
  label: string;
  value: number;
  percent: number;
  color: string;
}

interface StackedBarProps {
  segments: StackedSegment[];
  height?: number;
  title: string;
  desc: string;
}

export function StackedBar({ segments, height = 36, title, desc }: StackedBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const measuredW = useElementWidth(ref);
  const width = measuredW > 100 ? measuredW : 400;
  const titleId = useId();
  const descId = useId();

  const total = segments.reduce((s, seg) => s + seg.value, 0);
  const gap = 2;
  const nonZero = segments.filter((s) => s.value > 0);
  const usableW = Math.max(40, width - Math.max(0, nonZero.length - 1) * gap);

  let cursorX = 0;
  const rects = nonZero.map((seg) => {
    const segW = total > 0 ? (seg.value / total) * usableW : 0;
    const x = cursorX;
    cursorX += segW + gap;
    return { ...seg, x, w: segW };
  });

  return (
    <div ref={ref} className="w-full">
      <svg
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: `${height}px`, display: 'block', fontFamily: "'Outfit', sans-serif" }}
      >
        <title id={titleId}>{title}</title>
        <desc id={descId}>{desc}</desc>

        {rects.map((r) => (
          <g key={r.label}>
            <rect x={r.x} y={0} width={Math.max(2, r.w)} height={height} rx={4} fill={r.color} />
            {r.w >= 80 && (
              <text
                x={r.x + 10}
                y={height / 2 + 4}
                fill="#FFFFFF"
                fontSize={12}
                fontWeight={600}
              >
                {r.label} {r.percent}%
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

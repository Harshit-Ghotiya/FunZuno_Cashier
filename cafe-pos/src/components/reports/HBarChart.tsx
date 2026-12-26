import { useId, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useElementWidth } from '../../hooks/useElementWidth';

export interface HBarRow {
  label: string;
  value: number;
  valueText: string;
}

interface HBarChartProps {
  rows: HBarRow[];
  title: string;
  desc: string;
}

export function HBarChart({ rows, title, desc }: HBarChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const measuredW = useElementWidth(ref);
  const width = measuredW > 120 ? measuredW : 520;
  const shouldReduceMotion = useReducedMotion();
  const titleId = useId();
  const descId = useId();

  const rowH = 28;
  const rowGap = 6;
  const height = Math.max(40, rows.length * (rowH + rowGap));
  const labelW = Math.min(160, Math.round(width * 0.34));
  const valueW = 120;
  const barMaxW = Math.max(60, width - labelW - valueW - 16);
  const maxVal = Math.max(...rows.map((r) => r.value), 1);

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

        {rows.map((r, i) => {
          const y = i * (rowH + rowGap);
          const w = (r.value / maxVal) * barMaxW;
          const truncated =
            r.label.length > 22 ? `${r.label.slice(0, 21)}…` : r.label;
          return (
            <g key={r.label}>
              <title>{r.label}</title>
              <text
                x={0}
                y={y + rowH / 2 + 4}
                fill="#282824"
                fontSize={12}
                fontWeight={500}
              >
                {truncated}
              </text>
              <rect
                x={labelW + 8}
                y={y + 4}
                width={barMaxW}
                height={rowH - 8}
                rx={4}
                fill="#F7F6F3"
              />
              <motion.rect
                x={labelW + 8}
                y={y + 4}
                width={Math.max(4, w)}
                height={rowH - 8}
                rx={4}
                fill="#3D580B"
                initial={shouldReduceMotion ? false : { scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: 0.35, delay: i * 0.02 }
                }
                style={{ transformOrigin: `${labelW + 8}px ${y + rowH / 2}px` }}
              />
              <text
                x={labelW + 8 + barMaxW + 8}
                y={y + rowH / 2 + 4}
                fill="#282824"
                fontSize={12}
                fontWeight={600}
              >
                {r.valueText}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

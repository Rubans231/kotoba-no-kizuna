import { useState } from 'react';

interface Bar {
  label: string;
  value: number;
  /** For the readout, e.g. "Mon 3 Jun: 12 cards". */
  text: string;
}

const WIDTH = 720;
const HEIGHT = 150;
const BOTTOM = 20;
const TOP = 12;

/** One series over time. The readout under the chart shows the bar under the pointer. */
export function BarChart({ bars, labelEvery, summary, color }: { bars: Bar[]; labelEvery: number; summary: string; color: string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const step = WIDTH / bars.length;
  const width = Math.min(24, step - 2);
  const plot = HEIGHT - BOTTOM - TOP;

  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="bar-chart" role="img" aria-label={summary} onMouseLeave={() => setHovered(null)}>
        <line x1={0} x2={WIDTH} y1={TOP + plot} y2={TOP + plot} />
        {bars.map((bar, i) => {
          const height = bar.value === 0 ? 0 : Math.max(3, (bar.value / max) * plot);
          const radius = Math.min(4, width / 2, height);
          const x = i * step + (step - width) / 2;
          const y = TOP + plot - height;
          return (
            <g key={i} onMouseEnter={() => setHovered(i)} opacity={hovered === null || hovered === i ? 1 : 0.6}>
              <rect x={i * step} y={0} width={step} height={HEIGHT} fill="transparent" />
              {height > 0 && (
                <path
                  fill={color}
                  d={`M${x} ${TOP + plot}V${y + radius}q0 ${-radius} ${radius} ${-radius}h${width - 2 * radius}q${radius} 0 ${radius} ${radius}V${TOP + plot}z`}
                />
              )}
              {i % labelEvery === 0 && (
                <text x={i * step + step / 2} y={HEIGHT - 5} textAnchor={i === 0 ? 'start' : 'middle'}>
                  {bar.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="muted" aria-live="polite">
        {hovered === null ? summary : bars[hovered]?.text}
      </figcaption>
    </figure>
  );
}

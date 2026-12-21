// Small SVG charts for the overview. One series each (no legend), thin bars with 4px rounded tops
// anchored to the baseline, 2px gaps, recessive grid, and a hover tooltip on every bar.
import { useRef, useState } from "react";

const SERIES = "#257de0"; // categorical slot 1 (validated reference palette)
const GRID = "#e2e8f0";
const AXIS_TEXT = "#64748b";

// Rounded "nice" axis maximum and ~4 ticks.
function niceTicks(max, minStep) {
  if (max <= 0) return [0, minStep];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(minStep, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw));
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6));
}

// Rect with only the top corners rounded, so the bar sits flat on the baseline.
function barPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  if (h <= 0) return "";
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * data: [{ label, value, tooltip: [[name, formatted], ...] }]
 * formatTick: (n) => string for the y axis; minStep: smallest tick step (1 = whole numbers)
 */
export function BarChart({ data, formatTick = String, minStep = 1, height = 220, ariaLabel }) {
  const wrap = useRef(null);
  const [hover, setHover] = useState(null);
  const W = 560, H = height, PAD = { top: 12, right: 8, bottom: 28, left: 48 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const ticks = niceTicks(Math.max(...data.map((d) => d.value), 0), minStep);
  const top = ticks[ticks.length - 1];
  const slot = innerW / data.length;
  const gap = 2;
  const barW = Math.max(1, slot - gap);
  const y = (v) => PAD.top + innerH - (v / top) * innerH;
  const labelEvery = Math.ceil(data.length / 8);

  return (
    <div ref={wrap} className="relative" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="12" fill={AXIS_TEXT}>{formatTick(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = PAD.left + i * slot + gap / 2;
          const h = (d.value / top) * innerH;
          const active = hover === i;
          return (
            <g key={d.label}>
              <path d={barPath(x, y(d.value), barW, h, 4)} fill={SERIES} opacity={hover == null || active ? 1 : 0.45} />
              {/* hit target: the whole column, not just the bar */}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={innerH} fill="transparent"
                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                aria-label={`${d.label}: ${d.tooltip.map(([k, v]) => `${k} ${v}`).join(", ")}`} />
              {i % labelEvery === 0 && (
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize="12" fill={AXIS_TEXT}>{d.short || d.label}</text>
              )}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg whitespace-nowrap"
          style={{
            left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`,
            top: `${(Math.max(PAD.top, y(data[hover].value)) / H) * 100}%`,
            marginTop: -8
          }}>
          <p className="font-semibold mb-1">{data[hover].label}</p>
          {data[hover].tooltip.map(([k, v]) => (
            <p key={k} className="flex justify-between gap-4"><span className="text-slate-300">{k}</span><span className="tabular-nums">{v}</span></p>
          ))}
        </div>
      )}
    </div>
  );
}

// Horizontal bars for a distribution (e.g. CEFR levels), labelled directly with count and share.
export function DistributionBars({ items }) {
  const total = items.reduce((s, i) => s + i.count, 0);
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.level} className="grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-3 text-sm">
          <span className="font-medium text-slate-700">{i.level}</span>
          <span className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
            <span className="block h-full rounded-full" style={{ width: `${(i.count / max) * 100}%`, background: SERIES }} />
          </span>
          <span className="text-right tabular-nums text-slate-600">
            {i.count} <span className="text-slate-400">· {total ? Math.round((i.count / total) * 100) : 0}%</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Donut-free pass/fail split as a single stacked bar with labels (status colors + words, never color alone).
export function PassFailBar({ passed, failed }) {
  const total = passed + failed;
  if (!total) return <div className="h-3 rounded-full bg-slate-100" />;
  return (
    <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${passed} passed, ${failed} not passed`}>
      {passed > 0 && <span className="bg-emerald-600" style={{ width: `${(passed / total) * 100}%` }} />}
      {failed > 0 && <span className="bg-red-500" style={{ width: `${(failed / total) * 100}%` }} />}
    </div>
  );
}

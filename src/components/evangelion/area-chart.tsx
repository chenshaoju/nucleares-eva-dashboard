"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./styles/evangelion-area-chart.css";

/**
 * EvaAreaChart: an area chart card in the manner of shadcn/ui's area charts
 * (natural, linear and step curves; stacked and expanded; axes, legend,
 * tooltip, range toggle), drawn in plain SVG so every theme restyles it from
 * CSS (app/ui/evangelion/evangelion-area-chart.css). Series colours come from
 * tones, never from props, so Original, Modern and Mono stay in their palettes.
 */

export type AreaTone = "amber" | "red" | "blue" | "mint" | "grey";
export type AreaCurve = "natural" | "linear" | "step";

export interface AreaSeries {
  key: string;
  label: string;
  tone?: AreaTone;
}

export type AreaDatum = Record<string, number | string>;

export interface EvaAreaChartProps {
  data: AreaDatum[];
  /** the field holding the x label */
  xKey: string;
  series: AreaSeries[];
  curve?: AreaCurve;
  /** areas sit on top of each other */
  stacked?: boolean;
  /** stacked and scaled to 100% at every x */
  expanded?: boolean;
  /** y axis with ticks; the x axis is always labelled */
  axes?: boolean;
  /** Fit the y axis to the visible data's extent (min..max) instead of 0..niceMax.
      Use for slowly drifting readouts whose absolute offset is much larger than
      their variation, e.g. iodine/xenon inventory or core criticality. */
  autoScale?: boolean;
  legend?: boolean;
  /** svg plot height, px */
  height?: number;
  title?: string;
  titleJp?: string;
  description?: string;
  /** a line under the chart, e.g. "Trending up by 5.2% this month" */
  footer?: ReactNode;
  footerNote?: ReactNode;
  /** a range toggle in the header; each keeps the last `points` rows */
  ranges?: { label: string; points: number }[];
  formatX?: (v: number | string) => string;
  /** Omit with autoScale to pick a readable precision from the visible span. */
  formatY?: (v: number) => string;
  className?: string;
}

export type Pt = [number, number];

// monotone cubic (Fritsch-Carlson): smooth, never overshoots the data
function monotonePath(p: Pt[]): string {
  const n = p.length;
  if (n < 2) return "";
  if (n === 2) return `M${p[0][0]},${p[0][1]}L${p[1][0]},${p[1][1]}`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(p[i + 1][0] - p[i][0]);
    m.push((p[i + 1][1] - p[i][1]) / (dx[i] || 1));
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(p[i][0] + h).toFixed(1)},${(p[i][1] + t[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)},${(p[i + 1][1] - t[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)},${p[i + 1][1].toFixed(1)}`;
  }
  return d;
}

export function linePath(p: Pt[], curve: AreaCurve): string {
  if (curve === "natural") return monotonePath(p);
  if (curve === "step") {
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    for (let i = 1; i < p.length; i++) {
      const mx = (p[i - 1][0] + p[i][0]) / 2;
      d += `H${mx.toFixed(1)}V${p[i][1].toFixed(1)}`;
    }
    return d + `H${p[p.length - 1][0].toFixed(1)}`;
  }
  return p.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("");
}

// the area between an upper line and a lower line, both left to right
function bandPath(top: Pt[], base: Pt[], curve: AreaCurve): string {
  const up = linePath(top, curve);
  const back = linePath([...base].reverse(), curve).replace(/^M/, "L");
  return `${up}${back}Z`;
}

export const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};

/** A padded min..max domain over the visible values (the d3 `extent` idea). */
export function autoDomain(values: number[]): { min: number; max: number } {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo)) return { min: 0, max: 1 };
  const span = hi - lo;
  const pad = span > 1e-9 ? span * 0.12 : Math.max(Math.abs(hi) * 0.05, 1e-3);
  return { min: lo - pad, max: hi + pad };
}

/** Enough decimals that five auto-scaled tick labels don't all read the same. */
export function adaptiveFormatY(values: number[]): (v: number) => string {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = Number.isFinite(lo) ? hi - lo : 0;
  const d = span <= 1e-9 ? 3
    : span >= 1000 ? 0
    : span >= 100 ? 1
    : span >= 1 ? 2
    : span >= 0.01 ? 3
    : span >= 0.001 ? 4
    : 5;
  return (v: number) => v.toFixed(d);
}

const defaultFormatY = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));

export function EvaAreaChart({
  data,
  xKey,
  series,
  curve = "natural",
  stacked = false,
  expanded = false,
  axes = false,
  autoScale = false,
  legend = false,
  height = 220,
  title,
  titleJp,
  description,
  footer,
  footerNote,
  ranges,
  formatX = (v) => String(v),
  formatY,
  className,
}: EvaAreaChartProps) {
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(560);
  const [heightPx, setHeightPx] = useState(height);
  const [hover, setHover] = useState<number | null>(null);
  const [range, setRange] = useState(ranges ? ranges[0].points : 0);

  // Switching the range shrinks the row list; drop any hover index that no
  // longer exists before it is used to index rows.
  useEffect(() => { setHover(null); }, [range]);

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      setWidth(Math.max(80, Math.round(e.contentRect.width)));
      setHeightPx(Math.max(60, Math.round(e.contentRect.height)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = useMemo(() => (range ? data.slice(-range) : data), [data, range]);
  const stack = stacked || expanded;

  const geo = useMemo(() => {
    const padL = axes ? (autoScale ? 56 : 40) : 8, padR = 8, padT = 10, padB = 26;
    const W = width, H = heightPx;
    const iw = W - padL - padR, ih = H - padT - padB;
    const n = rows.length;
    const xs = rows.map((_, i) => padL + (n > 1 ? (i * iw) / (n - 1) : iw / 2));
    // per row: cumulative bottoms/tops for each series
    const vals = rows.map((r) => series.map((s) => Number(r[s.key]) || 0));
    const tot = vals.map((v) => v.reduce((a, b) => a + b, 0));
    let max = 0;
    vals.forEach((v, i) => { max = Math.max(max, stack ? tot[i] : Math.max(...v)); });
    const doAuto = autoScale && !stack && !expanded;
    const domain = doAuto
      ? autoDomain(vals.flat())
      : { min: 0, max: expanded ? 1 : niceMax(max * 1.05) };
    const ymin = domain.min, ymax = domain.max, yspan = ymax - ymin || 1;
    const y = (v: number) => padT + ih - ((Math.min(ymax, Math.max(ymin, v)) - ymin) / yspan) * ih;
    /** The area fill starts at the bottom of the visible domain, never below it. */
    const fillFloor = Math.max(0, ymin);
    const bands = series.map((_, k) => {
      const top: Pt[] = [], base: Pt[] = [];
      vals.forEach((v, i) => {
        const scale = expanded ? 1 / (tot[i] || 1) : 1;
        const below = stack ? v.slice(0, k).reduce((a, b) => a + b, 0) * scale : fillFloor;
        // In auto-scale mode `below` is the visible floor (not zero), so the
        // series value must not be added to it for a single (unstacked) band.
        const topValue = stack ? below + v[k] * scale : v[k] * scale;
        top.push([xs[i], y(topValue)]);
        base.push([xs[i], y(below)]);
      });
      return { top, base };
    });
    const ticks = Array.from({ length: 5 }, (_, i) => ymin + (yspan * i) / 4);
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 72))));
    return { W, H, padL, padT, ih, iw, xs, y, ticks, bands, vals, tot, every };
  }, [rows, series, width, heightPx, axes, stack, expanded, autoScale]);

  const fmtY = formatY ?? (autoScale && !stack && !expanded ? adaptiveFormatY(geo.vals.flat()) : defaultFormatY);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    let best = 0, bd = Infinity;
    geo.xs.forEach((gx, i) => { const d = Math.abs(gx - x); if (d < bd) { bd = d; best = i; } });
    setHover(best);
  };

  const hoverRow = hover != null && hover < rows.length ? hover : null;
  const hx = hoverRow != null ? geo.xs[hoverRow] : 0;
  const tipLeft = hoverRow != null && hx > geo.W * 0.62;
  // Narrow cards: keep the tooltip inside the plot instead of letting it spill
  // into the neighbouring card.
  const tipStyle = geo.W < 320
    ? { left: Math.min(Math.max(8, hx + 12), Math.max(8, geo.W - 168)), maxWidth: geo.W - 16 }
    : tipLeft ? { right: geo.W - hx + 12 } : { left: hx + 12 };

  return (
    <div className={["eu-ac", className].filter(Boolean).join(" ")}>
      {(title || ranges) && (
        <div className="eu-ac-head">
          <div className="eu-ac-titles">
            {title && (
              <div className="eu-ac-title">
                {title}
                {titleJp && <span className="eu-ac-jp">{titleJp}</span>}
              </div>
            )}
            {description && <div className="eu-ac-desc">{description}</div>}
          </div>
          {ranges && (
            <div className="eu-ac-ranges" role="group" aria-label="Range">
              {ranges.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  className="eu-ac-range"
                  aria-pressed={range === r.points}
                  onClick={() => setRange(r.points)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="eu-ac-plot" ref={plotRef}>
        <svg
          width={geo.W}
          height={geo.H}
          viewBox={`0 0 ${geo.W} ${geo.H}`}
          data-bloom
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={title ?? "Area chart"}
        >
          {geo.ticks.map((t, i) => (
            <line key={i} className="eu-ac-grid" x1={geo.padL} x2={geo.W - 8} y1={geo.y(t)} y2={geo.y(t)} />
          ))}
          {axes &&
            geo.ticks.map((t, i) => (
              <text key={i} className="eu-ac-tick" x={geo.padL - 8} y={geo.y(t)} textAnchor="end" dominantBaseline="central">
                {expanded ? `${Math.round(t * 100)}%` : fmtY(t)}
              </text>
            ))}
          {rows.map((r, i) =>
            i % geo.every === 0 ? (
              <text key={i} className="eu-ac-tick" x={geo.xs[i]} y={geo.H - 8} textAnchor={i === 0 ? "start" : "middle"}>
                {formatX(r[xKey])}
              </text>
            ) : null,
          )}
          {geo.bands.map((b, k) => (
            <g key={series[k].key} className="eu-ac-series" data-tone={series[k].tone ?? (["amber", "blue", "red", "mint"] as AreaTone[])[k % 4]}>
              <path className="eu-ac-area" d={bandPath(b.top, b.base, curve)} />
              <path className="eu-ac-line" d={linePath(b.top, curve)} />
            </g>
          ))}
          {hoverRow != null && (
            <g className="eu-ac-cursor">
              <line x1={hx} x2={hx} y1={geo.padT} y2={geo.padT + geo.ih} />
              {geo.bands.map((b, k) => (
                <circle key={k} cx={hx} cy={b.top[hoverRow][1]} r={3.5} data-tone={series[k].tone ?? (["amber", "blue", "red", "mint"] as AreaTone[])[k % 4]} />
              ))}
            </g>
          )}
        </svg>
        {hoverRow != null && (
          <div
            className="eu-ac-tip"
            style={tipStyle}
          >
            <div className="eu-ac-tip-x">{formatX(rows[hoverRow][xKey])}</div>
            {series.map((s, k) => (
              <div key={s.key} className="eu-ac-tip-row" data-tone={s.tone ?? (["amber", "blue", "red", "mint"] as AreaTone[])[k % 4]}>
                <i />
                <span>{s.label}</span>
                <b>{expanded ? `${Math.round((geo.vals[hoverRow][k] / (geo.tot[hoverRow] || 1)) * 100)}%` : fmtY(geo.vals[hoverRow][k])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
      {legend && (
        <div className="eu-ac-legend">
          {series.map((s, k) => (
            <span key={s.key} data-tone={s.tone ?? (["amber", "blue", "red", "mint"] as AreaTone[])[k % 4]}>
              <i />
              {s.label}
            </span>
          ))}
        </div>
      )}
      {(footer || footerNote) && (
        <div className="eu-ac-foot">
          {footer && <div className="eu-ac-foot-main">{footer}</div>}
          {footerNote && <div className="eu-ac-foot-note">{footerNote}</div>}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Sample data: unit telemetry, deterministic so stills match run to run.
   --------------------------------------------------------------------------- */
export const AREA_MONTHS: AreaDatum[] = [
  { month: "JAN", sync: 186, field: 80, load: 42 },
  { month: "FEB", sync: 305, field: 200, load: 66 },
  { month: "MAR", sync: 237, field: 120, load: 51 },
  { month: "APR", sync: 73, field: 190, load: 88 },
  { month: "MAY", sync: 209, field: 130, load: 57 },
  { month: "JUN", sync: 214, field: 140, load: 73 },
];

export function areaDays(n = 90, seed = 7): AreaDatum[] {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: AreaDatum[] = [];
  let i1 = 220, e1 = 160;
  for (let d = 0; d < n; d++) {
    i1 = Math.max(60, i1 + (rnd() - 0.48) * 90 + Math.sin(d / 6) * 25);
    e1 = Math.max(40, e1 + (rnd() - 0.5) * 70 + Math.cos(d / 9) * 18);
    out.push({ day: `D-${String(n - d).padStart(2, "0")}`, internal: Math.round(i1), external: Math.round(e1) });
  }
  return out;
}

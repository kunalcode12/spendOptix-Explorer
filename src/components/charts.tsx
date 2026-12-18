// Chart primitives in plain HTML and SVG, no chart library and no client JavaScript, so the server
// pages use them too. Thin marks with rounded ends, 2px gaps between touching segments, the bands
// your filters select drawn in the accent with stripes (texture as a second channel) and the rest in
// grey. Every value is printed as text; hover tips only repeat it.
import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const cssVars = (v: Record<string, string | number | undefined>) => v as CSSProperties;

export interface HBarItem {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  /** Bar length as a share (0–1); scaled to the largest item unless scaleMax is given. */
  share: number;
  value: ReactNode;
  extra?: ReactNode;
  selected?: boolean;
  /** Identity colour (a metro, say); otherwise the theme's data colour. */
  color?: string;
}

/** Ranked horizontal bars: label, bar, value. */
export function HBars({ items, scaleMax, labelWidth = "9.5rem", dense = false, className }: { items: readonly HBarItem[]; scaleMax?: number; labelWidth?: string; dense?: boolean; className?: string }) {
  const anySelected = items.some((i) => i.selected);
  const max = scaleMax ?? Math.max(...items.map((i) => i.share), 1e-9);
  return (
    <ul className={clsx(dense ? "space-y-2.5" : "space-y-3.5", className)}>
      {items.map((it, i) => {
        const w = it.share > 0 ? Math.max(it.share / max, 0.012) : 0;
        const fill = it.color ?? "var(--mark)";
        const muted = anySelected && !it.selected && !it.color;
        return (
          <li key={it.key} className="grid items-center gap-x-4" style={{ gridTemplateColumns: `minmax(5.5rem, ${labelWidth}) minmax(4rem, 1fr) auto` }}>
            <span className={clsx("min-w-0 text-[15px] leading-snug", it.selected && "font-semibold")}>
              {it.label}
              {it.selected && <span className="sr-only"> (in your filters)</span>}
              {it.sub && <span className="block text-[13px] font-normal text-on-surface-variant">{it.sub}</span>}
            </span>
            <span className="relative h-3 overflow-hidden rounded-full bg-track" aria-hidden="true">
              <span
                className={clsx("grow-x absolute inset-y-0 left-0 rounded-full", it.selected && "stripes")}
                style={cssVars({ width: `${w * 100}%`, background: it.selected ? undefined : muted ? "var(--mark-muted)" : fill, "--c": fill, "--i": i })}
              />
            </span>
            <span className="text-right text-[15px] tabular">
              <span className={it.selected ? "font-bold" : "font-semibold"}>{it.value}</span>
              {it.extra && <span className="block text-[13px] text-on-surface-variant">{it.extra}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export interface ColumnItem {
  key: string;
  label: ReactNode;
  share: number;
  value: ReactNode;
  extra?: ReactNode;
  selected?: boolean;
}

/** Vertical columns on one baseline, value on each cap. */
export function Columns({ items, height = 160, className }: { items: readonly ColumnItem[]; height?: number; className?: string }) {
  const anySelected = items.some((i) => i.selected);
  const max = Math.max(...items.map((i) => i.share), 1e-9);
  return (
    <div className={className}>
      <div className="flex items-end justify-around gap-3 border-b border-outline-variant px-1" style={{ height }} aria-hidden="true">
        {items.map((it, i) => {
          const h = it.share > 0 ? Math.max(it.share / max, 0.03) : 0;
          const muted = anySelected && !it.selected;
          return (
            <div key={it.key} className="flex h-full flex-1 flex-col items-center justify-end">
              <span className={clsx("mb-1.5 text-[15px] tabular", it.selected ? "font-bold" : "font-semibold")}>{it.value}</span>
              <span
                className={clsx("grow-y w-full max-w-[34px] rounded-t-[8px]", it.selected && "stripes")}
                style={cssVars({ height: `${h * 76}%`, background: it.selected ? undefined : muted ? "var(--mark-muted)" : "var(--mark)", "--c": "var(--mark)", "--i": i })}
              />
            </div>
          );
        })}
      </div>
      <ul className="mt-2.5 flex justify-around gap-3 px-1">
        {items.map((it) => (
          <li key={it.key} className={clsx("flex-1 text-center text-[14px] leading-tight", it.selected && "font-semibold")}>
            {it.label}
            {it.selected && <span className="sr-only"> (in your filters)</span>}
            <span className="sr-only">: {it.value}</span>
            {it.extra && <span className="mt-0.5 block text-[12.5px] font-normal text-on-surface-variant">{it.extra}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface FunnelStep {
  key: string;
  label: ReactNode;
  valueText: string;
  /** Share of the first step (0–1). */
  share: number;
  factorText?: string;
}

/** The reach waterfall as hatched bars, each multiplier in a pill between the rows. */
export function Funnel({ steps }: { steps: readonly FunnelStep[] }) {
  return (
    <ol className="space-y-1">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <li key={s.key}>
            {i > 0 && s.factorText && (
              <div className="flex items-center gap-2.5 py-1.5 pl-4">
                <span className="h-5 w-px bg-outline" aria-hidden="true" />
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-[12.5px] font-semibold text-on-ink shadow-[var(--shadow-pill)] tabular">× {s.factorText}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3">
              <span className={clsx("text-[15px]", last && "font-semibold")}>{s.label}</span>
              <span className={clsx("tabular text-[15px]", last ? "font-bold" : "font-semibold")}>{s.valueText}</span>
            </div>
            <div className="mt-1.5 h-8 overflow-hidden rounded-[12px] bg-track" aria-hidden="true">
              <div
                className={clsx("grow-x h-full rounded-[12px]", last ? "hatch-solid" : "hatch")}
                style={cssVars({ width: `${Math.max(clamp01(s.share), s.share > 0 ? 0.01 : 0) * 100}%`, "--i": i })}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
  selected?: boolean;
}

/** One whole split into parts; widths proportional, 2px gaps, no text inside (the legend carries it). */
export function SegmentedBar({ parts, label, tall = false, className }: { parts: readonly Segment[]; label: string; tall?: boolean; className?: string }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div role="img" aria-label={label} className={clsx("flex w-full gap-[2px] overflow-hidden", tall ? "h-7 rounded-[10px]" : "h-2.5 rounded-full", className)}>
      {shown.map((p, i) => (
        <span
          key={p.key}
          className={clsx("grow-x h-full", p.selected && "stripes")}
          style={cssVars({ flexGrow: p.value, flexBasis: 0, background: p.selected ? undefined : p.color, "--c": p.color, "--i": i })}
        />
      ))}
      {shown.length === 0 && <span className="h-full w-full bg-track" />}
    </div>
  );
}

export function Legend({ items, className }: { items: readonly { key: string; label: ReactNode; color: string; value?: ReactNode; selected?: boolean }[]; className?: string }) {
  return (
    <ul className={clsx("flex flex-wrap gap-x-5 gap-y-2 text-[14px]", className)}>
      {items.map((it) => (
        <li key={it.key} className="inline-flex items-center gap-2">
          <span
            className={clsx("inline-block size-3 shrink-0 rounded-[4px]", it.selected && "stripes")}
            style={cssVars({ background: it.selected ? undefined : it.color, "--c": it.color })}
            aria-hidden="true"
          />
          <span className={clsx(it.selected && "font-semibold")}>
            {it.label}
            {it.selected && <span className="sr-only"> (in your filters)</span>}
          </span>
          {it.value !== undefined && <span className="tabular text-on-surface-variant">{it.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/** A dot-matrix mini chart: one column of dots per band, lit in proportion to the largest band. */
export function DotColumns({
  values,
  selected,
  labels,
  rows = 6,
  title,
  className,
}: {
  values: readonly number[];
  selected?: readonly boolean[];
  labels?: readonly string[];
  rows?: number;
  title: string;
  className?: string;
}) {
  const max = Math.max(...values, 1e-9);
  const any = selected?.some(Boolean) ?? false;
  const step = 13;
  const r = 4;
  const w = values.length * step + 2;
  const h = rows * step + (labels ? 14 : 2);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={title} className={clsx("shrink-0 overflow-visible", className)}>
      {values.map((v, c) => {
        const lit = v > 0 ? Math.max(1, Math.round((v / max) * rows)) : 0;
        const on = !any || selected?.[c];
        return Array.from({ length: rows }, (_, k) => (
          <circle
            key={`${c}-${k}`}
            cx={c * step + step / 2 + 1}
            cy={(rows - 1 - k) * step + step / 2}
            r={r}
            style={{ fill: k < lit ? (on ? "var(--mark)" : "var(--mark-muted)") : "var(--track)" }}
          />
        ));
      })}
      {labels?.map((l, c) => (
        <text key={l} x={c * step + step / 2 + 1} y={h - 1} textAnchor="middle" fontSize="9" style={{ fill: "var(--on-surface-variant)" }}>
          {l}
        </text>
      ))}
    </svg>
  );
}

export interface StripPoint {
  key: string;
  value: number;
  label: string;
  flagged?: boolean;
}

/** Dots on one line (a strip plot), identical values stacked so none hides another. */
export function StripPlot({
  points,
  min,
  max,
  reference,
  band,
  format,
  ariaLabel,
  height = 72,
}: {
  points: readonly StripPoint[];
  min: number;
  max: number;
  reference?: { value: number; label: string };
  band?: readonly [number, number];
  format: (v: number) => string;
  ariaLabel: string;
  height?: number;
}) {
  const span = max - min || 1;
  const pos = (v: number) => clamp01((v - min) / span) * 100;
  const seen = new Map<number, number>();
  const placed = points.map((p) => {
    const n = seen.get(p.value) ?? 0;
    seen.set(p.value, n + 1);
    return { ...p, off: n === 0 ? 0 : (n % 2 === 1 ? -1 : 1) * Math.ceil(n / 2) * 11 };
  });
  return (
    <div role="img" aria-label={ariaLabel} className="relative mx-1.5" style={{ height }}>
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-outline-variant" />
      {band && (
        <div
          className="absolute top-1/2 h-6 -translate-y-1/2 rounded-full bg-[color-mix(in_oklab,var(--mark)_15%,transparent)]"
          style={{ left: `${pos(band[0])}%`, width: `${Math.max(pos(band[1]) - pos(band[0]), 0.8)}%` }}
        />
      )}
      {reference && (
        <div className="absolute bottom-4 top-1 border-l-[1.5px] border-dashed border-on-surface-variant" style={{ left: `${pos(reference.value)}%` }}>
          <span className={clsx("absolute -top-1 whitespace-nowrap text-[12px] font-medium text-on-surface-variant", pos(reference.value) > 70 ? "right-1.5" : "left-1.5")}>
            {reference.label}
          </span>
        </div>
      )}
      {placed.map((p) => (
        <span
          key={p.key}
          data-tip={`${p.label} · ${format(p.value)}`}
          className={clsx(
            "absolute top-1/2 size-3 -translate-x-1/2 rounded-full ring-2 ring-[var(--surface-lowest)] transition-transform hover:scale-125",
            p.flagged ? "bg-[var(--conf-low-mark)]" : "bg-mark",
          )}
          style={{ left: `${pos(p.value)}%`, marginTop: p.off - 6 }}
        />
      ))}
      <span className="absolute -bottom-0.5 left-0 text-[12px] text-on-surface-variant tabular">{format(min)}</span>
      <span className="absolute -bottom-0.5 right-0 text-[12px] text-on-surface-variant tabular">{format(max)}</span>
    </div>
  );
}

/** A semicircular dial of ticks, lit up to the value, with its reading in the middle. */
export function Gauge({ value, label, children, size = 184, color = "var(--mark)", ticks = 30 }: { value: number; label: string; children?: ReactNode; size?: number; color?: string; ticks?: number }) {
  const v = clamp01(value);
  const cx = size / 2;
  const cy = size / 2 + 4;
  const r1 = size / 2 - 22;
  const r2 = size / 2 - 6;
  const lit = Math.round(v * ticks);
  return (
    // Shrinks with a narrow screen, never grows past `size`.
    <div className="relative mx-auto" style={{ width: size, maxWidth: "100%", aspectRatio: `${size} / ${size / 2 + 12}` }}>
      <svg width={size} height={size / 2 + 12} viewBox={`0 0 ${size} ${size / 2 + 12}`} role="img" aria-label={label} className="block h-auto w-full">
        {Array.from({ length: ticks }, (_, i) => {
          const t = Math.PI + ((i + 0.5) / ticks) * Math.PI;
          const on = i < lit;
          return (
            <line
              key={i}
              x1={cx + r1 * Math.cos(t)}
              y1={cy + r1 * Math.sin(t)}
              x2={cx + r2 * Math.cos(t)}
              y2={cy + r2 * Math.sin(t)}
              strokeWidth={on ? 4.5 : 3.5}
              strokeLinecap="round"
              style={{ stroke: on ? color : "var(--track)" }}
            />
          );
        })}
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center text-center">{children}</div>
    </div>
  );
}

/** A thin meter (0–1). */
export function Meter({ value, color = "var(--mark)", className, striped = false }: { value: number; color?: string; className?: string; striped?: boolean }) {
  return (
    <div className={clsx("h-2.5 w-full overflow-hidden rounded-full bg-track", className)} aria-hidden="true">
      <div className={clsx("grow-x h-full rounded-full", striped && "stripes")} style={cssVars({ width: `${clamp01(value) * 100}%`, background: striped ? undefined : color, "--c": color })} />
    </div>
  );
}

/** A row of dots, the first `filled` lit (e.g. "4 of 5 kept"). */
export function DotsRow({ total, filled, label, size = 12, className }: { total: number; filled: number; label: string; size?: number; className?: string }) {
  return (
    <span role="img" aria-label={label} className={clsx("inline-flex flex-wrap gap-1.5", className)}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={clsx("inline-block rounded-full", i < filled ? "bg-mark" : "bg-track")} style={{ width: size, height: size }} />
      ))}
    </span>
  );
}

// Shared building blocks: confidence and status badges, tags, bars, the metro bar, product icons,
// stat tiles and source links. Colour is never the only signal: every badge carries text and every
// bar's value is printed beside it.
import clsx from "clsx";
import { ArrowUpRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { METROS, type Confidence, type Metro, type Status } from "@/domain/enums";
import { compact, groupIndian } from "@/domain/format";
import { CSV_EVIDENCE_ID, getEvidence } from "@/lib/data";
import { iconFor } from "@/lib/icons";

export const METRO_COLOR: Record<Metro, string> = {
  Mumbai: "var(--metro-mumbai)",
  Delhi: "var(--metro-delhi)",
  Bengaluru: "var(--metro-bengaluru)",
  Hyderabad: "var(--metro-hyderabad)",
  Chennai: "var(--metro-chennai)",
  Pune: "var(--metro-pune)",
  Kolkata: "var(--metro-kolkata)",
  Ahmedabad: "var(--metro-ahmedabad)",
};

/** Mark colours for confidence (validated for colour-blind separation in both themes). */
export const CONF_MARK: Record<Confidence, string> = {
  High: "var(--conf-high-mark)",
  Medium: "var(--conf-medium-mark)",
  Low: "var(--conf-low-mark)",
};

const CONF_STYLE: Record<Confidence, { color: string; background: string; bars: number }> = {
  High: { color: "var(--conf-high)", background: "var(--conf-high-bg)", bars: 3 },
  Medium: { color: "var(--conf-medium)", background: "var(--conf-medium-bg)", bars: 2 },
  Low: { color: "var(--conf-low)", background: "var(--conf-low-bg)", bars: 1 },
};

/** Three little bars, filled by level, so confidence reads without colour too. */
export function SignalIcon({ bars, className }: { bars: number; className?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={clsx("shrink-0", className)}>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={i * 4.2} y={8 - i * 3} width="3" height={4 + i * 3} rx="0.8" fill="currentColor" opacity={i < bars ? 1 : 0.28} />
      ))}
    </svg>
  );
}

export function ConfBadge({ level, prefix, className }: { level: Confidence; prefix?: string; className?: string }) {
  const s = CONF_STYLE[level];
  return (
    <span
      className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-5", className)}
      style={{ color: s.color, background: s.background }}
    >
      <SignalIcon bars={s.bars} />
      {prefix ? `${prefix} ` : ""}
      {level}
      <span className="sr-only"> confidence</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return status === "known" ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-5" style={{ color: "var(--known)", background: "var(--known-bg)" }}>
      Known
    </span>
  ) : (
    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-dashed border-outline px-2.5 py-0.5 text-[13px] font-semibold leading-5 text-on-surface-variant">
      Estimated
    </span>
  );
}

export type TagTone = "neutral" | "warn" | "info" | "error" | "success" | "ink";

export function Tag({ children, tone = "neutral", title, icon, className }: { children: ReactNode; tone?: TagTone; title?: string; icon?: ReactNode; className?: string }) {
  const toneClass = {
    neutral: "bg-surface-container text-on-surface",
    warn: "bg-tertiary-container text-on-tertiary-container",
    info: "bg-accent-soft text-accent-ink",
    error: "bg-error-container text-on-error-container",
    success: "bg-[var(--known-bg)] text-[var(--known)]",
    ink: "bg-ink text-on-ink",
  }[tone];
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-medium leading-5", toneClass, className)}>
      {icon}
      {children}
    </span>
  );
}

/** A thin share bar (0–1). Selected bands use the accent with stripes; the rest are grey. */
export function ShareBar({ share, selected = false, className }: { share: number; selected?: boolean; className?: string }) {
  return (
    <div className={clsx("h-2.5 w-full overflow-hidden rounded-full bg-track", className)} aria-hidden="true">
      <div
        className={clsx("grow-x h-full rounded-full", selected ? "stripes" : "bg-mark-muted")}
        style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
      />
    </div>
  );
}

/**
 * Reach by place, as in the brief's mockup: the bar's length is this row's reach against the largest
 * reach in the results, and its segments are the 8 metros plus the rest of India (grey), split by
 * 2px gaps.
 */
export function MetroBar({ metro, rest, max, className, tall = false }: { metro: readonly number[]; rest: number; max: number; className?: string; tall?: boolean }) {
  const total = metro.reduce((a, b) => a + b, 0) + rest;
  const width = max > 0 && total > 0 ? Math.max(total / max, 0.014) : 0;
  const parts = METROS.map((m, i) => ({ name: m, v: metro[i] ?? 0 })).filter((x) => x.v > 0);
  const label = total
    ? `Reach by place: ${[...parts.map((x) => `${x.name} ${compact(x.v)}`), ...(rest > 0 ? [`rest of India ${compact(rest)}`] : [])].join(", ")}`
    : "No reach";
  return (
    <div role="img" aria-label={label} className={clsx("w-full overflow-hidden rounded-full bg-track", tall ? "h-4" : "h-2.5", className)}>
      <div className="grow-x flex h-full gap-[2px]" style={{ width: `${width * 100}%` }}>
        {parts.map((x) => (
          <span key={x.name} className="h-full first:rounded-l-full last:rounded-r-full" style={{ flexGrow: x.v, flexBasis: 0, background: METRO_COLOR[x.name] }} />
        ))}
        {rest > 0 && <span className="h-full first:rounded-l-full last:rounded-r-full" style={{ flexGrow: rest, flexBasis: 0, background: "var(--rest-of-india)" }} />}
      </div>
    </div>
  );
}

export function MetroLegend({ showRest = true, className, title = "Reading the bar" }: { showRest?: boolean; className?: string; title?: string }) {
  return (
    <div className={clsx("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-on-surface-variant", className)}>
      {title && <span className="font-semibold text-on-surface">{title}</span>}
      {METROS.map((m) => (
        <span key={m} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full" style={{ background: METRO_COLOR[m] }} aria-hidden="true" />
          {m}
        </span>
      ))}
      {showRest && (
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full" style={{ background: "var(--rest-of-india)" }} aria-hidden="true" />
          Rest of India
        </span>
      )}
    </div>
  );
}

/** Links to the evidence rows behind a value, as small chips. The CSV itself is named, not linked. */
export function SourceLinks({ ids, className }: { ids: readonly string[]; className?: string }) {
  if (ids.length === 0) return <span className={clsx("text-on-surface-variant", className)}>No source: an assumption, see the rule.</span>;
  return (
    <span className={clsx("inline-flex flex-wrap gap-1.5 align-middle", className)}>
      {ids.map((id) => {
        const e = getEvidence(id);
        if (!e) return <span key={id}>{id}</span>;
        if (id === CSV_EVIDENCE_ID || !/^https?:\/\//.test(e.url)) {
          return (
            <span key={id} className="inline-flex items-center gap-1 rounded-full bg-surface-container px-2 py-0.5 text-[13px] text-on-surface-variant" title={e.value}>
              {e.publisher} <span className="text-xs">({id})</span>
            </span>
          );
        }
        return (
          <a
            key={id}
            href={e.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group/src inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[13px] font-medium text-accent-ink transition-colors hover:bg-accent hover:text-on-accent"
            title={`${e.value} — ${e.publisher}, ${e.pageDate}`}
          >
            {e.publisher}
            <span className="text-xs font-normal"> ({id})</span>
            <ArrowUpRight className="size-3 transition-transform group-hover/src:-translate-y-px group-hover/src:translate-x-px" aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        );
      })}
    </span>
  );
}

export function Exact({ n }: { n: number }) {
  return <span className="tabular">{groupIndian(Math.round(n))}</span>;
}

// Monogram colours: dark steps of the chart palette, white text above 4.5:1 on each.
const MONOGRAM = ["#1b64be", "#5b3fd0", "#00701a", "#c9373a", "#a8480c"];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The property's official app or site icon, or a monogram when no verified listing exists. */
export function PropertyIcon({ id, name, size = 48, className, eager = false }: { id: string; name: string; size?: number; className?: string; eager?: boolean }) {
  const icon = iconFor(id);
  const style: CSSProperties = { width: size, height: size, borderRadius: Math.round(size * 0.27) };
  if (icon) {
    return (
      <span className={clsx("relative inline-block shrink-0 overflow-hidden bg-white shadow-[0_0_0_1px_var(--hairline)]", className)} style={style}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small local icons; the optimiser adds nothing here */}
        <img src={icon.file} alt="" width={size} height={size} loading={eager ? "eager" : "lazy"} decoding="async" className="block size-full object-cover" />
      </span>
    );
  }
  const initials =
    name
      .replace(/\(.*?\)/g, "")
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  return (
    <span
      aria-hidden="true"
      className={clsx("inline-flex shrink-0 items-center justify-center font-semibold tracking-tight text-white", className)}
      style={{ ...style, background: MONOGRAM[hash(id) % MONOGRAM.length], fontSize: Math.round(size * 0.36) }}
    >
      {initials}
    </span>
  );
}

/** A stat tile in the dashboard grid: eyebrow label, optional icon, then any content. */
export function Tile({ eyebrow, icon, children, className, as: As = "div" }: { eyebrow: ReactNode; icon?: ReactNode; children: ReactNode; className?: string; as?: "div" | "li" | "section" }) {
  return (
    <As className={clsx("card flex flex-col p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">{eyebrow}</p>
        {icon && (
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      {children}
    </As>
  );
}

/** A round icon badge used beside section titles. */
export function IconBadge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "accent" | "ink" | "warn"; className?: string }) {
  const toneClass = {
    neutral: "bg-surface-container text-on-surface",
    accent: "bg-accent-soft text-accent-ink",
    ink: "bg-ink text-on-ink",
    warn: "bg-tertiary-container text-on-tertiary-container",
  }[tone];
  return (
    <span className={clsx("inline-flex size-10 shrink-0 items-center justify-center rounded-2xl", toneClass, className)} aria-hidden="true">
      {children}
    </span>
  );
}

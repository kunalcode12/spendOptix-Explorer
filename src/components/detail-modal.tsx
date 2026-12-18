"use client";
// The detail view (rule 7) as a large dialog: every field, whether it is known or estimated, its
// method, rule, confidence and sources, in sections with a nav that follows the scroll. Splits show
// counts that add up to the users in the current inventory, language and place filters, with the
// bands your audience filters select highlighted.
import clsx from "clsx";
import {
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Calculator,
  CalendarRange,
  Check,
  Compass,
  FileSpreadsheet,
  FlaskConical,
  Heart,
  IndianRupee,
  Info,
  Languages,
  Layers,
  Library,
  Link2,
  MapPin,
  Newspaper,
  Plus,
  Radar,
  Scale,
  Shapes,
  ShieldCheck,
  Sparkles,
  Target,
  TriangleAlert,
  Tv,
  Users,
  Wallet,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AGE_BANDS, AGE_LABELS, GENDERS, INCOME_BANDS, INCOME_RANGES, METROS, type Confidence } from "@/domain/enums";
import { languageSummary, lowestConfidence, reachConfidence, stepLabel, whyLine } from "@/domain/explain";
import {
  FILTER_KEYS,
  FILTER_LABELS,
  activeCount,
  emptyFilters,
  isActive,
  isHiddenByDefault,
  matchProperty,
  matchingSurfaces,
  type FilterKey,
  type Filters,
  type Match,
} from "@/domain/filters";
import { compact, groupIndian, inr, pct, sharePct } from "@/domain/format";
import { largestRemainder } from "@/domain/math";
import { propertyMau, splitCounts } from "@/domain/reach";
import type { Evidence, Property, Provenance, Surface } from "@/domain/schema";
import { impressionsFor } from "@/domain/summary";
import { getEvidence, getRule, propertyById, sharedSplits, type SplitKind } from "@/lib/data";
import { Columns, Funnel, HBars, Meter, type HBarItem } from "./charts";
import { ConfBadge, METRO_COLOR, MetroBar, PropertyIcon, SignalIcon, SourceLinks, StatusBadge, Tag } from "./ui";

function keyOnly(f: Filters, k: FilterKey): Filters {
  const b = { ...emptyFilters(), showForeign: true };
  switch (k) {
    case "geography":
      return { ...b, metros: f.metros, states: f.states, nationalOnly: f.nationalOnly };
    case "price":
      return { ...b, priceMin: f.priceMin, priceMax: f.priceMax, priceBasis: f.priceBasis };
    default:
      return { ...b, [k]: f[k] };
  }
}

/** Why a property is not in the results: the filters that exclude it on their own. */
export function failingFilters(p: Property, f: Filters): string[] {
  const out: string[] = [];
  if (!f.showForeign && isHiddenByDefault(p)) out.push(`hidden by default (${p.relevance.value.toLowerCase()})`);
  for (const k of FILTER_KEYS) {
    if (!isActive(f, k)) continue;
    if (!matchingSurfaces(p, keyOnly(f, k))) out.push(FILTER_LABELS[k]);
  }
  if (out.length === 0 && !matchingSurfaces(p, { ...f, showForeign: true, minTargetPct: null })) {
    out.push("no single screen passes platform, media type, environment and price together");
  }
  if (out.length === 0 && f.minTargetPct !== null) out.push(`minimum target share ${f.minTargetPct}%`);
  return out;
}

const SECTIONS: readonly { id: string; label: string; icon: LucideIcon }[] = [
  { id: "d-overview", label: "Overview", icon: Compass },
  { id: "d-reach", label: "Reach", icon: Radar },
  { id: "d-audience", label: "Audience", icon: Users },
  { id: "d-languages", label: "Languages", icon: Languages },
  { id: "d-content", label: "Content", icon: Shapes },
  { id: "d-pricing", label: "Pricing & screens", icon: IndianRupee },
  { id: "d-quality", label: "Data quality", icon: ShieldCheck },
  { id: "d-method", label: "Method", icon: FlaskConical },
  { id: "d-sources", label: "Sources", icon: Library },
];

const KIND_ORDER = ["official", "secondary", "benchmark", "csv"] as const;
const KIND_META: Record<Evidence["kind"], { label: string; icon: LucideIcon; blurb: string }> = {
  official: { label: "Official sources", icon: BadgeCheck, blurb: "The owner's own pages, filings and app listings." },
  secondary: { label: "Press and research", icon: Newspaper, blurb: "Reporting and third-party research." },
  benchmark: { label: "Benchmarks", icon: Scale, blurb: "Industry and census figures the models lean on." },
  csv: { label: "The brief's CSV", icon: FileSpreadsheet, blurb: "The assignment's sample data." },
};

const SPLIT_NAMES: Record<SplitKind, string> = { gender: "gender", age: "age", income: "income" };
const BUDGET_PRESETS = [
  [100000, "₹1L"],
  [500000, "₹5L"],
  [1000000, "₹10L"],
  [5000000, "₹50L"],
] as const;

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

function Group({ id, label, icon: Icon, children }: { id: string; label: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section id={id} data-section aria-label={label} tabIndex={-1} className="scroll-mt-20 outline-none lg:scroll-mt-6">
      <h3 className="mb-3.5 flex items-center gap-2 px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </h3>
      {children}
    </section>
  );
}

function Panel({ title, icon: Icon, meta, children, className }: { title: string; icon?: LucideIcon; meta?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={clsx("card p-5 sm:p-6", className)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          {Icon && (
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-container text-on-surface" aria-hidden="true">
              <Icon className="size-[18px]" />
            </span>
          )}
          <h4 id={id} className="text-[18px] font-semibold tracking-tight">
            {title}
          </h4>
        </div>
        {meta && <div className="text-[13.5px] text-on-surface-variant">{meta}</div>}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, icon: Icon, children, badges }: { label: string; icon: LucideIcon; children: ReactNode; badges?: ReactNode }) {
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow pt-1">{label}</p>
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant" aria-hidden="true">
          <Icon className="size-[18px]" />
        </span>
      </div>
      {children}
      {badges && <div className="mt-auto flex flex-wrap gap-1.5 pt-4">{badges}</div>}
    </div>
  );
}

function ProvItem({ label, value, prov, tone = "low" }: { label: string; value?: ReactNode; prov: Provenance; tone?: "low" | "lowest" }) {
  const rule = getRule(prov.ruleId);
  return (
    <div className={clsx("rounded-[18px] p-4", tone === "low" ? "bg-surface-low" : "bg-surface-lowest shadow-[0_0_0_1px_var(--hairline)]")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-auto pr-2 font-semibold">{label}</span>
        <StatusBadge status={prov.status} />
        <ConfBadge level={prov.confidence} />
      </div>
      {value !== undefined && <div className="mt-1.5 text-[15px]">{value}</div>}
      <p className="mt-1.5 text-[13.5px] leading-snug text-on-surface-variant">{prov.method}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px]">
        <a
          href={`/methodology#rule-${prov.ruleId}`}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-1 rounded-full bg-surface-container px-2 py-0.5 font-medium text-on-surface-variant transition-colors hover:bg-ink hover:text-on-ink"
          title={rule ? `${rule.name}: ${rule.text}` : undefined}
        >
          Rule {prov.ruleId}
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </a>
        <SourceLinks ids={prov.sources} />
      </div>
    </div>
  );
}

function ScreenCard({ s, inFilters }: { s: Surface; inFilters: boolean }) {
  const verdict = s.mau.check.verdict;
  return (
    <div className={clsx("rounded-[22px] bg-surface-low p-4 sm:p-5", inFilters && "shadow-[inset_0_0_0_1.5px_var(--accent)]")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-lowest text-on-surface shadow-[0_0_0_1px_var(--hairline)]" aria-hidden="true">
            <Tv className="size-[18px]" />
          </span>
          <div>
            <p className="font-semibold">
              CSV row {s.csvRow}: “{s.csvName}”
            </p>
            <p className="text-[13.5px] text-on-surface-variant">Listed in the CSV as {s.csvType}.</p>
          </div>
        </div>
        <Tag tone={inFilters ? "info" : "neutral"} icon={inFilters ? <Check className="size-3.5" aria-hidden="true" /> : undefined}>
          {inFilters ? "Passes your screen filters" : "Outside your screen filters"}
        </Tag>
      </div>
      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        <ProvItem tone="lowest" label="Environment" value={s.environment.value} prov={s.environment.prov} />
        <ProvItem tone="lowest" label="Platforms" value={s.platforms.value.join(", ")} prov={s.platforms.prov} />
        <ProvItem tone="lowest" label="Media types" value={s.mediaTypes.value.join(", ") || "None verified"} prov={s.mediaTypes.prov} />
        <ProvItem
          tone="lowest"
          label="CPM"
          value={
            s.cpm.outlier ? (
              <>
                <span className="font-semibold">{inr(s.cpm.effective)}</span> used (CSV says {inr(s.cpm.original)}: robust z {s.cpm.outlier.robustZ.toFixed(1)} against the {s.cpm.outlier.csvType} median{" "}
                {inr(s.cpm.outlier.median)}, capped at {inr(s.cpm.outlier.cap)})
              </>
            ) : (
              <span className="font-semibold">{inr(s.cpm.effective)}</span>
            )
          }
          prov={s.cpm.prov}
        />
        <ProvItem tone="lowest" label="Floor CPM" value={<span className="font-semibold">{inr(s.floor.value)}</span>} prov={s.floor.prov} />
        <ProvItem
          tone="lowest"
          label="Monthly users (MAU)"
          value={
            <>
              <span className="font-semibold">{groupIndian(s.mau.value)}</span> ({compact(s.mau.value)}) · check: <span className="font-semibold">{verdict}</span>
              {s.mau.check.reference !== null && (
                <span className="block text-[13.5px] text-on-surface-variant">
                  Reference: {s.mau.check.referenceLabel}
                  {s.mau.check.ratio !== null && ` · CSV is ${s.mau.check.ratio.toFixed(2)}× the reference`}
                </span>
              )}
              {s.mau.check.note && <span className="block text-[13.5px] text-on-surface-variant">{s.mau.check.note}</span>}
            </>
          }
          prov={s.mau.prov}
        />
        <ProvItem
          tone="lowest"
          label="Metro skew"
          value={s.metroSkew.value === 1 ? "None (×1): spread like internet users of its languages" : `×${s.metroSkew.value.toFixed(2)} odds of a user being in a metro`}
          prov={s.metroSkew.prov}
        />
      </div>
    </div>
  );
}

function SourceCard({ e }: { e: Evidence }) {
  const link = /^https?:\/\//.test(e.url);
  const host = link ? hostOf(e.url) : null;
  const Icon = KIND_META[e.kind].icon;
  return (
    <li
      id={`src-${e.id}`}
      className={clsx(
        "group relative flex gap-3.5 rounded-[20px] bg-surface-low p-4 transition-[background-color,box-shadow,transform] duration-200",
        link && "hover:-translate-y-0.5 hover:bg-surface-lowest hover:shadow-[var(--shadow-lift)]",
      )}
    >
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-lowest text-on-surface-variant shadow-[0_0_0_1px_var(--hairline)]" aria-hidden="true">
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          {link ? (
            <a
              href={e.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1 font-semibold leading-snug transition-colors after:absolute after:inset-0 after:rounded-[20px] hover:text-accent-ink"
            >
              {e.publisher}
              <ArrowUpRight className="mt-0.5 size-4 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <p className="font-semibold leading-snug">{e.publisher}</p>
          )}
          <span className="shrink-0 rounded-full bg-surface-container px-2 py-0.5 text-[12px] font-semibold text-on-surface-variant tabular">{e.id}</span>
        </div>
        {host && <p className="truncate text-[13px] font-medium text-accent-ink">{host}</p>}
        <p className="mt-2 text-[14px] leading-snug">
          <span className="text-on-surface-variant">{e.field}: </span>
          {e.value}
        </p>
        <p className="mt-2 text-[12.5px] text-on-surface-variant">
          {e.pageDate} · retrieved {e.retrieved}
        </p>
      </div>
    </li>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={copied ? "Link copied" : "Copy a link to this property"}
      title={copied ? "Copied" : "Copy link"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        } catch {
          // Clipboard blocked: the address bar still has the same link.
        }
      }}
    >
      {copied ? <Check className="size-[18px]" aria-hidden="true" /> : <Link2 className="size-[18px]" aria-hidden="true" />}
    </button>
  );
}

export interface DetailProps {
  property: Property | null;
  match: Match | null;
  filters: Filters;
  avgTarget: number | null;
  onClose: () => void;
  onOpen: (id: string) => void;
  shortlisted: boolean;
  onToggleShortlist: (id: string) => void;
  budget: number | null;
  onBudget: (v: number | null) => void;
}

export function DetailModal(props: DetailProps) {
  const { property: p, onClose } = props;
  return (
    <Dialog.Root open={p !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-40 bg-[var(--scrim)] backdrop-blur-[6px]" />
        {p && <ModalBody key={p.id} {...props} property={p} />}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ModalBody({ property: p, match, filters: f, avgTarget, onOpen, shortlisted, onToggleShortlist, budget, onBudget }: DetailProps & { property: Property }) {
  const titleId = useId();
  const budgetId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(SECTIONS[0]!.id);

  // The nav follows the scroll: the active section is the last one whose top has passed the fold.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const line = root.getBoundingClientRect().top + 140;
        let current = SECTIONS[0]!.id;
        for (const s of SECTIONS) {
          const el = document.getElementById(s.id);
          if (el && el.getBoundingClientRect().top <= line) current = s.id;
        }
        if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = SECTIONS[SECTIONS.length - 1]!.id;
        setActive(current);
      });
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  // Scroll only the content column: scrollIntoView would also move the dialog box itself and push
  // its header (and the Close button) out of view.
  const go = (id: string) => {
    const el = document.getElementById(id);
    const root = scrollRef.current;
    if (!el || !root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const margin = Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    const top = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top - margin;
    root.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    setActive(id);
  };

  // A property outside the filters still opens (from search or a shared link): show it unfiltered.
  const view: Match = match ?? matchProperty(p, { ...emptyFilters(), showForeign: true })!;
  const failing = match ? [] : failingFilters(p, f);
  const r = view.reach;
  const a = p.audience;
  const mau = propertyMau(p);
  const base = Math.max(0, Math.round(r.base));
  const reachConf: Confidence = match ? reachConfidence(match, f) : view.reach.lead.mau.prov.confidence;

  const genderCounts = splitCounts(a.gender.pct, base);
  const u18 = a.under18?.share ?? 0;
  const adultBase = Math.round(base * (1 - u18));
  const ageCounts = splitCounts(a.age.pct, adultBase);
  const incomeTenths = largestRemainder(r.incomeMix, 1000).map((x) => x / 10);
  const incomeCounts = splitCounts(r.incomeMix, base);
  const shared = sharedSplits.get(p.id) ?? {};

  const envs = [...new Set(p.surfaces.map((s) => s.environment.value))];
  const platforms = [...new Set(p.surfaces.flatMap((s) => s.platforms.value))];
  const media = [...new Set(p.surfaces.flatMap((s) => s.mediaTypes.value))];
  const matchingIds = new Set(view.surfaces.map((s) => s.id));
  const audienceOn = f.genders.length > 0 || f.ages.length > 0 || f.incomes.length > 0;
  const sourceIds = [
    ...new Set(
      [
        p.owner.prov,
        p.relevance.prov,
        p.footprint.prov,
        a.languageMix.prov,
        a.geo.prov,
        a.gender.prov,
        a.age.prov,
        a.income.prov,
        ...(a.under18 ? [a.under18.prov] : []),
        ...p.languages.map((l) => l.prov),
        ...p.categories.map((c) => c.prov),
        ...p.affinities.map((x) => x.prov),
        ...p.surfaces.flatMap((s) => [s.environment.prov, s.platforms.prov, s.mediaTypes.prov, s.cpm.prov, s.floor.prov, s.mau.prov, s.metroSkew.prov]),
      ].flatMap((x) => x.sources),
    ),
  ].sort();
  const sources = sourceIds.map((id) => getEvidence(id)).filter((e): e is Evidence => e !== undefined);
  const lead = r.lead;
  const impressions = budget ? impressionsFor(budget, lead.cpm.effective) : 0;
  const impressionsAtFloor = budget ? impressionsFor(budget, lead.floor.value) : 0;
  const langShares = Object.entries(a.languageMix.shares)
    .filter(([, v]) => (v ?? 0) > 0)
    .sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0));
  const flags = p.flags;
  const headerFlags = flags.filter((fl) => fl.kind !== "merged" && fl.kind !== "foreign" && fl.kind !== "localised");
  const index = match && avgTarget ? r.targetShare / avgTarget : null;

  const facts: { icon: LucideIcon; label: string; value: string }[] = [
    { icon: Shapes, label: "Categories", value: p.categories.map((c) => `${c.category} (${c.role})`).join(", ") },
    {
      icon: MapPin,
      label: "Geography footprint",
      value: p.footprint.value.national ? "National" : p.footprint.value.unknown ? "Unknown (no India evidence)" : `Regional: ${p.footprint.value.states.join(", ")}`,
    },
    { icon: Building2, label: "Owner", value: p.owner.value },
  ];
  if (p.aliases.length) facts.push({ icon: Waypoints, label: "Also known as", value: p.aliases.join(", ") });

  const placeItems: HBarItem[] = [
    ...METROS.map((m, i) => {
      const v = r.metro[i] ?? 0;
      return { key: m, label: m, share: v, value: v > 0 ? compact(v) : "0", color: METRO_COLOR[m], selected: f.metros.includes(m) };
    }).sort((x, y) => y.share - x.share),
    { key: "rest", label: "Rest of India", share: r.rest, value: r.rest > 0 ? compact(r.rest) : "0", color: "var(--rest-of-india)" },
  ];

  return (
    <Dialog.Content
      aria-labelledby={titleId}
      className="dialog-pop fixed left-1/2 top-1/2 z-50 flex h-[min(95dvh,1100px)] w-[min(97vw,1340px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[26px] text-on-surface shadow-[var(--shadow-lg)] outline-none [background:radial-gradient(1000px_420px_at_0%_0%,color-mix(in_oklab,var(--glow-1)_12%,transparent),transparent_70%),radial-gradient(800px_380px_at_100%_0%,color-mix(in_oklab,var(--glow-3)_9%,transparent),transparent_70%),var(--surface)] sm:rounded-[34px]"
      data-testid="drawer"
    >
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3 border-b border-hairline bg-[color-mix(in_oklab,var(--surface-lowest)_70%,transparent)] px-5 py-4 backdrop-blur-xl sm:px-7 sm:py-5">
        <PropertyIcon id={p.id} name={p.name} size={60} eager />
        <div className="min-w-0 flex-1 basis-64">
          <Dialog.Title id={titleId} className="display-title text-[clamp(1.55rem,2.5vw,2.15rem)]">
            {p.name}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-[15px] text-on-surface-variant">
            {envs.join(", ")} · {platforms.join(", ")} · {media.join(", ") || "no verified ad format"} · {languageSummary(p)} language{p.languages.length === 1 ? "" : "s"}
          </Dialog.Description>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Tag tone={isHiddenByDefault(p) ? "error" : p.relevance.value === "Indian" ? "info" : "neutral"} title={p.relevance.reason}>
              {p.relevance.value}
            </Tag>
            {p.surfaces.length > 1 && <Tag>Merged from {p.surfaces.length} CSV rows</Tag>}
            {/* The relevance tag already says merged, foreign or localised; those details stay under Data quality. */}
            {headerFlags.map((fl) => (
              <Tag key={fl.kind + fl.label} tone="warn" title={fl.detail}>
                {fl.label}
              </Tag>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <CopyLinkButton />
          <button
            type="button"
            onClick={() => onToggleShortlist(p.id)}
            aria-pressed={shortlisted}
            className={clsx("btn min-h-11 px-4 text-[15px]", shortlisted ? "btn-ink" : "btn-outline")}
          >
            {shortlisted ? <Check className="size-4" strokeWidth={2.6} aria-hidden="true" /> : <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" />}
            {shortlisted ? "Shortlisted" : "Add to shortlist"}
          </button>
          <Dialog.Close className="icon-btn" aria-label="Close details">
            <X className="size-5" aria-hidden="true" />
          </Dialog.Close>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Sections" className="thin-scroll hidden w-60 shrink-0 flex-col gap-1 overflow-y-auto border-r border-hairline p-4 lg:flex">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => go(s.id)}
              aria-current={active === s.id ? "true" : undefined}
              className={clsx(
                "flex min-h-11 items-center gap-3 rounded-full px-4 text-left text-[15px] font-medium transition-colors",
                active === s.id ? "bg-ink text-on-ink shadow-[var(--shadow-pill)]" : "text-on-surface-variant hover:bg-surface-lowest hover:text-on-surface",
              )}
            >
              <s.icon className="size-4 shrink-0" aria-hidden="true" />
              {s.label}
            </button>
          ))}
          <div className="mt-auto rounded-[20px] bg-surface-lowest p-4 text-[13px] leading-snug text-on-surface-variant shadow-[var(--shadow-card)]">
            <p className="mb-2.5 font-semibold text-on-surface">Reading the labels</p>
            <p className="flex items-start gap-2">
              <StatusBadge status="known" />
            </p>
            <p className="mt-1">From the CSV or a cited source.</p>
            <p className="mt-2.5 flex items-start gap-2">
              <StatusBadge status="estimated" />
            </p>
            <p className="mt-1">Modelled; the method says how.</p>
            <p className="mt-2.5 flex items-center gap-1.5 font-medium text-on-surface">
              <SignalIcon bars={3} /> <SignalIcon bars={2} /> <SignalIcon bars={1} /> Confidence
            </p>
            <p className="mt-1">High, Medium or Low, from the quality of the evidence.</p>
          </div>
        </nav>

        {/* Positioned, so screen-reader-only text scrolls and clips with the column instead of
            making the dialog box itself scrollable. */}
        <div ref={scrollRef} className="thin-scroll relative min-w-0 flex-1 overflow-y-auto">
          <nav aria-label="Sections (compact)" className="no-scrollbar sticky top-0 z-10 flex gap-1.5 overflow-x-auto border-b border-hairline bg-[color-mix(in_oklab,var(--surface)_82%,transparent)] px-4 py-2.5 backdrop-blur-xl lg:hidden">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => go(s.id)}
                aria-current={active === s.id ? "true" : undefined}
                className={clsx(
                  "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-[14px] font-medium transition-colors",
                  active === s.id ? "bg-ink text-on-ink" : "bg-surface-lowest text-on-surface-variant shadow-[inset_0_0_0_1px_var(--outline-variant)]",
                )}
              >
                <s.icon className="size-4" aria-hidden="true" />
                {s.label}
              </button>
            ))}
          </nav>

          <div className="space-y-10 px-4 pb-16 pt-6 sm:px-7 sm:pt-7">
            {/* ---------- Overview ---------- */}
            <Group id="d-overview" label="Overview" icon={Compass}>
              {failing.length > 0 && (
                <p role="note" className="mb-4 flex items-start gap-3 rounded-[20px] bg-tertiary-container p-4 text-on-tertiary-container">
                  <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                  <span>Not in your current results: excluded by {failing.join(", ")}. Figures below are for all of India with no filters.</span>
                </p>
              )}
              <p className="max-w-4xl px-1 text-[17px] leading-relaxed">{p.about}</p>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
                <Kpi
                  label="Reach in current filters"
                  icon={Users}
                  badges={
                    <>
                      <StatusBadge status="estimated" />
                      <ConfBadge level={reachConf} />
                    </>
                  }
                >
                  <p className={clsx("mt-3", match ? "display-num text-[46px]" : "text-[26px] font-semibold tracking-tight")}>{match ? compact(r.reach) : "Not in filters"}</p>
                  {match && (
                    <p className="mt-2 text-[13.5px] text-on-surface-variant tabular">
                      {groupIndian(r.reach)} users · {sharePct(r.targetShare)} of {compact(r.mau)}
                    </p>
                  )}
                </Kpi>
                <Kpi
                  label="Max reach (India, MAU)"
                  icon={Radar}
                  badges={
                    <>
                      <StatusBadge status="known" />
                      <ConfBadge level={lowestConfidence(p.surfaces.map((s) => s.mau.prov.confidence))} prefix="MAU check" />
                    </>
                  }
                >
                  <p className="display-num mt-3 text-[46px]">{compact(mau)}</p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant tabular">
                    {groupIndian(mau)} monthly users{p.surfaces.length > 1 ? ", largest screen" : ""} · from the CSV
                  </p>
                </Kpi>
                <Kpi label="Target share" icon={Target}>
                  <p className="display-num mt-3 text-[46px]">{sharePct(r.targetShare)}</p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant">of monthly users are inside your filters</p>
                  {index !== null && avgTarget !== null && (
                    <div className="mt-4">
                      <HBars
                        dense
                        labelWidth="6.5rem"
                        items={[
                          { key: "this", label: "This property", share: r.targetShare, value: sharePct(r.targetShare), selected: true },
                          { key: "avg", label: "Average match", share: avgTarget, value: sharePct(avgTarget) },
                        ]}
                      />
                      <p className="mt-2 text-[13px] font-medium">{index.toFixed(1)}× the average fit</p>
                    </div>
                  )}
                </Kpi>
                <Kpi label="Price per 1,000" icon={IndianRupee}>
                  <p className="mt-3 flex items-baseline gap-2">
                    <span className="display-num text-[46px]">{inr(lead.cpm.effective)}</span>
                    <span className="text-[13.5px] text-on-surface-variant">CPM</span>
                  </p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant">
                    Rate card{lead.cpm.outlier ? ` (capped from ${inr(lead.cpm.original)})` : ""} · floor <span className="font-semibold text-on-surface">{inr(lead.floor.value)}</span> (est.)
                  </p>
                  <div className="mt-4">
                    <Meter value={lead.cpm.effective > 0 ? lead.floor.value / lead.cpm.effective : 0} striped />
                    <p className="mt-2 text-[13px] text-on-surface-variant">The estimated floor is {pct(lead.cpm.effective > 0 ? lead.floor.value / lead.cpm.effective : 0)} of the rate card.</p>
                  </div>
                </Kpi>
              </div>

              {match && activeCount(f) > 0 && (
                <div className="mt-4 flex items-start gap-3 rounded-[22px] bg-accent-soft p-4 sm:p-5">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent" aria-hidden="true">
                    <Sparkles className="size-[18px]" />
                  </span>
                  <p className="pt-1 text-[15px] leading-relaxed">
                    <span className="font-semibold">Why it&apos;s in the plan: </span>
                    {whyLine(match, f, avgTarget)}
                  </p>
                </div>
              )}
            </Group>

            {/* ---------- Reach ---------- */}
            <Group id="d-reach" label="Reach" icon={Radar}>
              <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
                <Panel title="How the reach is built" icon={Layers} meta="Each filter multiplies the share before it">
                  <Funnel
                    steps={r.steps.map((s, i) => ({
                      key: s.key,
                      label: i === 0 ? s.label : stepLabel(s.key, f, s.label),
                      valueText: groupIndian(Math.round(s.value)),
                      share: r.mau ? s.value / r.mau : 0,
                      factorText: i === 0 ? undefined : pct(s.factor, s.factor < 0.1 ? 1 : 0),
                    }))}
                  />
                  <p className="mt-5 text-[13.5px] leading-relaxed text-on-surface-variant">
                    Shares multiply as if gender, age and income were independent of each other and of language; income is applied per place, since metro users skew richer.
                    Rounded to whole users, never below 1.{" "}
                    <a className="font-medium text-accent-ink underline underline-offset-2" href="/methodology#reach" target="_blank" rel="noopener">
                      The reach model
                    </a>
                  </p>
                </Panel>
                <Panel title="Reach by place" icon={MapPin} meta={match ? `${groupIndian(r.reach)} in filters` : `${compact(r.reach)} across India`}>
                  <MetroBar metro={r.metro} rest={r.rest} max={r.reach} tall />
                  <HBars className="mt-5" dense labelWidth="8rem" items={placeItems} />
                  <p className="mt-5 text-[13.5px] leading-relaxed text-on-surface-variant">
                    Users are placed by language (census 2011 speakers by state and city), internet density (TRAI) and this screen&apos;s metro skew.{" "}
                    <ConfBadge level={a.geo.prov.confidence} prefix="Place split" />
                  </p>
                </Panel>
              </div>
            </Group>

            {/* ---------- Audience ---------- */}
            <Group id="d-audience" label="Audience" icon={Users}>
              <p className="mb-4 flex items-start gap-3 rounded-[20px] bg-surface-lowest p-4 text-[14.5px] leading-relaxed shadow-[var(--shadow-card)]">
                <Info className="mt-0.5 size-[18px] shrink-0 text-on-surface-variant" aria-hidden="true" />
                <span>
                  The splits below are of the <span className="font-semibold tabular">{groupIndian(base)}</span> users inside your inventory, language and place filters
                  {audienceOn ? "; the bands your audience filters pick are highlighted, and their product is the reach above." : "."} Shares add to 100%; counts add to{" "}
                  {compact(base)}.
                </span>
              </p>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Gender" icon={Users} meta={<>of {compact(base)} · est. {a.gender.prov.confidence}</>}>
                  <HBars
                    scaleMax={1}
                    labelWidth="6rem"
                    items={GENDERS.map((g, i) => ({
                      key: g,
                      label: g,
                      share: a.gender.pct[i]! / 100,
                      value: `${a.gender.pct[i]!.toFixed(1)}%`,
                      extra: compact(genderCounts[i]!),
                      selected: f.genders.includes(g),
                    }))}
                  />
                </Panel>
                <Panel title="Age" icon={CalendarRange} meta={<>of {compact(adultBase)} adults · est. {a.age.prov.confidence}</>}>
                  <Columns
                    height={150}
                    items={AGE_BANDS.map((band, i) => ({
                      key: band,
                      label: AGE_LABELS[band],
                      share: a.age.pct[i]!,
                      value: `${a.age.pct[i]!.toFixed(1)}%`,
                      extra: compact(ageCounts[i]!),
                      selected: f.ages.includes(band),
                    }))}
                  />
                  {a.under18 ? (
                    <p className="mt-4 text-[13.5px] text-on-surface-variant">
                      Plus about {pct(a.under18.share)} under 18 ({compact(base - adultBase)}), outside these bands and left out of reach when an age filter is on.{" "}
                      <ConfBadge level={a.under18.prov.confidence} />
                    </p>
                  ) : (
                    <p className="mt-4 text-[13.5px] text-on-surface-variant">No evidence of a large under-18 audience; the bands cover all users.</p>
                  )}
                </Panel>
                <Panel title="Household income (monthly)" icon={Wallet} meta={<>of {compact(base)} · est. {a.income.prov.confidence}</>} className="lg:col-span-2">
                  <HBars
                    scaleMax={1}
                    labelWidth="11rem"
                    items={INCOME_BANDS.map((band, i) => ({
                      key: band,
                      label: band,
                      sub: INCOME_RANGES[band],
                      share: incomeTenths[i]! / 100,
                      value: `${incomeTenths[i]!.toFixed(1)}%`,
                      extra: compact(incomeCounts[i]!),
                      selected: f.incomes.includes(band),
                    }))}
                  />
                  <p className="mt-4 text-[13.5px] text-on-surface-variant">For users in the places you picked: metro users skew richer, so the mix moves with the geography filter.</p>
                </Panel>
              </div>
              {Object.keys(shared).length > 0 && (
                <p role="note" className="mt-4 rounded-[20px] border border-dashed border-outline p-4 text-[14px] leading-relaxed">
                  {(Object.entries(shared) as [SplitKind, string[]][]).map(([kind, names]) => (
                    <span key={kind} className="block">
                      Same modelled {SPLIT_NAMES[kind]} split as {names.join(", ")}: identical model inputs (environment, categories, affinities
                      {kind === "income" ? ", languages and places" : ""}) and no published split for either, so the model gives the same estimate.
                    </span>
                  ))}
                </p>
              )}
            </Group>

            {/* ---------- Languages ---------- */}
            <Group id="d-languages" label="Languages" icon={Languages}>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Catalogue languages" icon={Languages} meta={`${p.languages.length} of the 11 listed`}>
                  {p.languages.length > 0 ? (
                    <ul className="flex flex-wrap gap-2">
                      {p.languages.map((l) => {
                        const on = f.languages.includes(l.language);
                        return (
                          <li
                            key={l.language}
                            className={clsx(
                              "inline-flex min-h-11 items-center gap-2 rounded-full py-1 pl-4 pr-1.5",
                              on ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-surface-low shadow-[inset_0_0_0_1px_var(--outline-variant)]",
                            )}
                          >
                            <span className="font-semibold">{l.language}</span>
                            {on && <span className="sr-only">(in your filters)</span>}
                            <span className="text-[13px] text-on-surface-variant">{l.depth}</span>
                            <ConfBadge level={l.prov.confidence} />
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-on-surface-variant">No verified Indian language: it never matches a language filter.</p>
                  )}
                  <div className="mt-4 space-y-1.5 text-[14px]">
                    {p.otherLanguages.length > 0 && <p>Other Indian languages (not filterable): {p.otherLanguages.join(", ")}.</p>}
                    {p.foreignLanguages.length > 0 && <p>Foreign catalogue languages (never counted in reach): {p.foreignLanguages.join(", ")}.</p>}
                    {p.unclearLanguages.map((u) => (
                      <p key={u.language} className="text-on-surface-variant">
                        {u.language}: not confirmed, so not used for matching. {u.note}
                      </p>
                    ))}
                  </div>
                  <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-[18px] bg-surface-low p-4 text-[13.5px]">
                    <dt className="font-semibold">core</dt>
                    <dd className="text-on-surface-variant">a main language</dd>
                    <dt className="font-semibold">full</dt>
                    <dd className="text-on-surface-variant">a dedicated catalogue, section or channel</dd>
                    <dt className="font-semibold">partial</dt>
                    <dd className="text-on-surface-variant">a thin dubbed or translated slice</dd>
                  </dl>
                </Panel>
                <Panel title="Modelled share of users by main language" icon={Users} meta={<ConfBadge level={a.languageMix.prov.confidence} prefix="Language mix" />}>
                  <HBars
                    scaleMax={1}
                    labelWidth="7.5rem"
                    items={langShares.map(([k, v]) => ({
                      key: k,
                      label: k === "Other" ? "Other Indian" : k === "Unknown" ? "Not verified" : k,
                      share: v ?? 0,
                      value: pct(v ?? 0, 1),
                      selected: (f.languages as readonly string[]).includes(k),
                    }))}
                  />
                  <p className="mt-4 text-[13.5px] text-on-surface-variant">A language filter keeps only the users who mainly watch or read in the languages you pick.</p>
                </Panel>
              </div>
            </Group>

            {/* ---------- Content ---------- */}
            <Group id="d-content" label="Content" icon={Shapes}>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Affinities" icon={Heart} meta={p.affinities.length ? `${p.affinities.length} from content evidence` : undefined}>
                  {p.affinities.length ? (
                    <ul className="flex flex-wrap gap-2">
                      {p.affinities.map((x) => {
                        const on = f.affinities.includes(x.affinity);
                        return (
                          <li
                            key={x.affinity}
                            title={`${x.prov.method} (${x.prov.confidence})`}
                            className={clsx(
                              "inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-medium",
                              on ? "bg-ink text-on-ink" : "bg-surface-low shadow-[inset_0_0_0_1px_var(--outline-variant)]",
                            )}
                          >
                            <Heart className={clsx("size-3.5", on ? "fill-current" : "text-on-surface-variant")} aria-hidden="true" />
                            {x.affinity}
                            {on && <span className="sr-only">(in your filters)</span>}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-on-surface-variant">None assigned: no content evidence for any affinity.</p>
                  )}
                  <p className="mt-4 text-[13.5px] text-on-surface-variant">Affinities select properties; they do not narrow reach.</p>
                </Panel>
                <Panel title="Content and footprint" icon={Shapes}>
                  <dl className="grid gap-3">
                    {facts.map(({ icon: Icon, label, value }) => (
                      <div key={label} className="rounded-[18px] bg-surface-low p-3.5">
                        <dt className="flex items-center gap-2 text-[13px] font-medium text-on-surface-variant">
                          <Icon className="size-4 shrink-0" aria-hidden="true" />
                          {label}
                        </dt>
                        <dd className="mt-1 pl-6 font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              </div>
            </Group>

            {/* ---------- Pricing & screens ---------- */}
            <Group id="d-pricing" label="Pricing & screens" icon={IndianRupee}>
              <Panel title="Budget estimator" icon={Calculator} meta="Impressions are ad views, not people">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor={budgetId} className="mb-1.5 block text-[14px] font-semibold">
                      Budget (₹)
                    </label>
                    <input
                      id={budgetId}
                      inputMode="numeric"
                      autoComplete="off"
                      value={budget ?? ""}
                      placeholder="e.g. 500000"
                      onChange={(e) => {
                        const d = e.target.value.replace(/[^\d]/g, "").slice(0, 12);
                        onBudget(d === "" ? null : Number(d));
                      }}
                      className="field tabular w-56"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {BUDGET_PRESETS.map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => onBudget(v)}
                        aria-pressed={budget === v}
                        aria-label={`Set the budget to ${inr(v)}`}
                        className={clsx("min-h-10 rounded-full px-3.5 text-[14px] font-semibold transition-colors", budget === v ? "bg-ink text-on-ink" : "bg-surface-container hover:bg-surface-high")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {budget ? (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-[20px] bg-surface-low p-5">
                      <p className="eyebrow">At the rate card</p>
                      <p className="display-num mt-2 text-[40px]">{compact(impressions)}</p>
                      <p className="mt-2 text-[13.5px] text-on-surface-variant">
                        <span className="font-semibold text-on-surface tabular">{groupIndian(impressions)}</span> impressions at the {inr(lead.cpm.effective)} CPM
                      </p>
                    </div>
                    <div className="rounded-[20px] bg-surface-low p-5">
                      <p className="eyebrow">At the estimated floor</p>
                      <p className="display-num mt-2 text-[40px]">{compact(impressionsAtFloor)}</p>
                      <p className="mt-2 text-[13.5px] text-on-surface-variant">
                        up to <span className="font-semibold text-on-surface tabular">{groupIndian(impressionsAtFloor)}</span> at the {inr(lead.floor.value)} floor (est.)
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-on-surface-variant">Budget ÷ CPM × 1,000 = impressions, on this property&apos;s lead screen.</p>
                )}
              </Panel>
              <Panel title="Screens (CSV rows)" icon={Tv} meta={`${p.surfaces.length} row${p.surfaces.length === 1 ? "" : "s"}; reach never adds screens`} className="mt-4">
                <div className="space-y-4">
                  {p.surfaces.map((s) => (
                    <ScreenCard key={s.id} s={s} inFilters={matchingIds.has(s.id) && match !== null} />
                  ))}
                </div>
              </Panel>
            </Group>

            {/* ---------- Data quality ---------- */}
            <Group id="d-quality" label="Data quality" icon={ShieldCheck}>
              <Panel title="Data quality notes" icon={TriangleAlert} meta={flags.length ? `${flags.length} note${flags.length === 1 ? "" : "s"}` : undefined}>
                {flags.length === 0 && p.related.length === 0 && (
                  <p className="flex items-center gap-2 text-on-surface-variant">
                    <BadgeCheck className="size-5 text-[var(--known)]" aria-hidden="true" />
                    No data quality notes for this property.
                  </p>
                )}
                {flags.length > 0 && (
                  <ul className="grid gap-3 md:grid-cols-2">
                    {flags.map((fl) => (
                      <li key={fl.kind + fl.label} className="flex items-start gap-3 rounded-[18px] bg-surface-low p-4">
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-tertiary-container text-on-tertiary-container" aria-hidden="true">
                          <TriangleAlert className="size-4" />
                        </span>
                        <p className="text-[14.5px] leading-snug">
                          <span className="block font-semibold">{fl.label}</span>
                          <span className="text-on-surface-variant">{fl.detail}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {p.related.length > 0 && (
                  <div className={clsx(flags.length > 0 && "mt-5")}>
                    <p className="mb-2.5 text-[14px] font-semibold">Related properties</p>
                    <ul className="grid gap-3 md:grid-cols-2">
                      {p.related.map((rel) => {
                        const q = propertyById.get(rel.id);
                        return (
                          <li key={rel.id} className="flex items-start gap-3 rounded-[18px] bg-surface-low p-4">
                            {q && <PropertyIcon id={q.id} name={q.name} size={40} />}
                            <div className="min-w-0">
                              {q ? (
                                <button type="button" className="inline-flex items-center gap-1 font-semibold text-accent-ink underline-offset-2 hover:underline" onClick={() => onOpen(q.id)}>
                                  {q.name}
                                  <ArrowUpRight className="size-4" aria-hidden="true" />
                                </button>
                              ) : (
                                <span className="font-semibold">{rel.id}</span>
                              )}
                              <p className="mt-0.5 text-[14px] leading-snug text-on-surface-variant">{rel.note}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </Panel>
            </Group>

            {/* ---------- Method ---------- */}
            <Group id="d-method" label="Method" icon={FlaskConical}>
              <Panel title="How estimated" icon={FlaskConical} meta="Method, rule and confidence for every property-level field">
                <div className="grid gap-3 xl:grid-cols-2">
                  <ProvItem label="India relevance" value={`${p.relevance.value}. ${p.relevance.reason}`} prov={p.relevance.prov} />
                  <ProvItem label="Owner" value={p.owner.value} prov={p.owner.prov} />
                  {p.languages.map((l) => (
                    <ProvItem key={l.language} label={`Language: ${l.language}`} value={`${l.depth}`} prov={l.prov} />
                  ))}
                  <ProvItem label="Language mix" prov={a.languageMix.prov} />
                  <ProvItem label="Place split" prov={a.geo.prov} />
                  <ProvItem label="Footprint" prov={p.footprint.prov} />
                  {p.categories.map((c) => (
                    <ProvItem key={c.category} label={`Category: ${c.category}`} value={c.role} prov={c.prov} />
                  ))}
                  {p.affinities.map((x) => (
                    <ProvItem key={x.affinity} label={`Affinity: ${x.affinity}`} prov={x.prov} />
                  ))}
                  <ProvItem label="Gender split" value={`${a.gender.pct.map((v, i) => `${GENDERS[i]} ${v}%`).join(" · ")}`} prov={a.gender.prov} />
                  <ProvItem label="Age split" value={`${a.age.pct.map((v, i) => `${AGE_LABELS[AGE_BANDS[i]!]} ${v}%`).join(" · ")}`} prov={a.age.prov} />
                  {a.under18 && <ProvItem label="Under-18 share" value={pct(a.under18.share)} prov={a.under18.prov} />}
                  <ProvItem label="Income split (all India)" value={`${a.income.pct.map((v, i) => `${INCOME_BANDS[i]} ${v}%`).join(" · ")}`} prov={a.income.prov} />
                </div>
                <p className="mt-4 text-[13.5px] text-on-surface-variant">Screen-level fields (environment, platforms, media, CPM, floor, MAU, metro skew) are under Screens above.</p>
              </Panel>
            </Group>

            {/* ---------- Sources ---------- */}
            <Group id="d-sources" label="Sources" icon={Library}>
              <Panel title="All sources for this property" icon={Library} meta={`${sources.length} evidence rows`}>
                <div className="space-y-6">
                  {KIND_ORDER.map((kind) => {
                    const list = sources.filter((e) => e.kind === kind);
                    if (list.length === 0) return null;
                    const meta = KIND_META[kind];
                    return (
                      <div key={kind}>
                        <p className="mb-3 flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold">{meta.label}</span>
                          <span className="rounded-full bg-surface-container px-2 text-[12.5px] font-semibold text-on-surface-variant tabular">{list.length}</span>
                          <span className="text-[13.5px] text-on-surface-variant">{meta.blurb}</span>
                        </p>
                        <ul className="grid gap-3 md:grid-cols-2">
                          {list.map((e) => (
                            <SourceCard key={e.id} e={e} />
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </Panel>
            </Group>
          </div>
        </div>
      </div>
    </Dialog.Content>
  );
}

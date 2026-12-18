// Data quality report: what was wrong or uncertain in the CSV, how each case is handled, and how
// well the data holds up when checked (a blind audit, the model against published figures, and
// sensitivity runs). Server-rendered from the dataset the explorer uses; every chart prints its numbers.
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Baby,
  BadgeCheck,
  ChevronDown,
  CircleCheck,
  Combine,
  EyeOff,
  Film,
  Flag,
  Globe,
  Info,
  Languages,
  LayoutTemplate,
  Layers,
  Microscope,
  PenLine,
  Rows3,
  Scale,
  ShieldCheck,
  Shuffle,
  Sigma,
  Smartphone,
  Split,
  TrendingUp,
  TriangleAlert,
  Tv,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { DotsRow, Gauge, HBars, Legend, SegmentedBar, StripPlot, type Segment } from "@/components/charts";
import { OnThisPage } from "@/components/on-this-page";
import { Card, PageHero, PillLink, ReadingPage, Section } from "@/components/page-kit";
import { CONF_MARK, ConfBadge, IconBadge, PropertyIcon, SourceLinks, Tag, type TagTone } from "@/components/ui";
import { CONFIDENCE_LEVELS, MAU_VERDICTS, type Confidence, type CsvType, type MauVerdict } from "@/domain/enums";
import { isHiddenByDefault } from "@/domain/filters";
import { compact, groupIndian, inr, pct } from "@/domain/format";
import type { Property, QualityIssue, Surface } from "@/domain/schema";
import { dataset, properties, propertyById, sharedSplits } from "@/lib/data";
import { provenanceByField } from "@/lib/provenance-stats";

export const metadata: Metadata = { title: "Data quality · SpendOptix" };

type Kind = QualityIssue["kind"];
type Severity = QualityIssue["severity"];

const KIND_ORDER: readonly Kind[] = ["duplicate", "environment", "foreign", "mau", "outlier", "templated", "media", "language", "minors", "naming"];

const KIND_META: Record<Kind, { label: string; icon: LucideIcon; rule?: string; about: string }> = {
  duplicate: {
    label: "Duplicates and variants",
    icon: Combine,
    rule: "R-MERGE",
    about: "CSV rows for the same product are merged into one property. Each row stays as a screen with its own type, CPM, floor and MAU, and reach never adds screens together.",
  },
  environment: { label: "Environment corrections", icon: Tv, rule: "R-ENV", about: "Where a row's CSV type does not fit the product, its environment is corrected from the evidence." },
  foreign: {
    label: "Non-Indian or unverified properties",
    icon: Globe,
    rule: "R-REL",
    about: "Foreign-focused properties, and those with no evidence of an India presence, are hidden by default and one click away. Global services localised for India stay visible.",
  },
  mau: { label: "MAU checks", icon: Users, rule: "R-MAU", about: "Each CSV user figure is checked against public figures. The CSV number is never replaced; the verdict sets its confidence." },
  outlier: { label: "CPM outliers", icon: TrendingUp, rule: "R-CPM-OUT", about: "A CPM far from its type's median is capped at the robust limit, rounded to ₹5. The original stays visible." },
  templated: {
    label: "Templated rate cards",
    icon: LayoutTemplate,
    rule: "R-CPM-TPL",
    about: "When at least 60% of a type's rows share one exact rate, those rows are flagged as a likely placeholder and get Low confidence.",
  },
  media: {
    label: "Ad formats",
    icon: Film,
    rule: "R-MEDIA",
    about: "A media type is listed only when it is evidenced for that screen. A web row with no evidence is listed as Display on the rate card alone, at Low confidence.",
  },
  language: { label: "Language evidence", icon: Languages, rule: "R-LANG-DEPTH", about: "Only verified languages are listed. Unconfirmed ones are shown as not verified and never match a filter." },
  minors: {
    label: "Under-18 audiences",
    icon: Baby,
    rule: "R-U18",
    about: "Where a property publishes an under-18 share or is built for school students, the share is shown and taken out of reach when an age filter is on.",
  },
  naming: { label: "Naming", icon: PenLine, about: "What a listing really is, where its CSV name could mislead a buyer." },
};

const SEVERITY_META: Record<Severity, { label: string; tone: TagTone; icon: LucideIcon; color: string; about: string }> = {
  fixed: { label: "Fixed", tone: "success", icon: Wrench, color: "var(--success)", about: "Changed in the data, with the CSV's own value still shown beside the change." },
  flagged: {
    label: "Flagged",
    tone: "warn",
    icon: Flag,
    color: "var(--conf-medium-mark)",
    about: "Kept as given and marked wherever it shows: a lower confidence, a warning, or hidden by default.",
  },
  note: { label: "Note", tone: "neutral", icon: Info, color: "var(--mark-muted)", about: "Context worth knowing before you buy. No figure was changed." },
};

const VERDICT_META: Record<MauVerdict, { label: string; confidence: Confidence; color: string; about: string }> = {
  corroborated: {
    label: "Corroborated",
    confidence: "High",
    color: "var(--conf-high-mark)",
    about: "An audited panel or a company figure from 2024 or later is within 0.5–2× of the CSV.",
  },
  plausible: { label: "Plausible", confidence: "Medium", color: "var(--conf-medium-mark)", about: "Older, network-level or proxy figures fit, but nothing confirms it exactly." },
  unverifiable: { label: "Unverifiable", confidence: "Medium", color: "var(--mark-muted)", about: "No comparable public figure was found, so the CSV figure is kept as given." },
  questioned: { label: "Questioned", confidence: "Low", color: "var(--conf-low-mark)", about: "The CSV is above an upper-bound proxy, such as monthly India visits, by less than 2×." },
  contradicted: { label: "Contradicted", confidence: "Low", color: "var(--conf-low)", about: "The CSV is more than 2× away from the best public figure." },
};

const BENCH_META = {
  consistent: { label: "Consistent", tone: "success", icon: CircleCheck, color: "var(--success)" },
  close: { label: "Close", tone: "info", icon: Scale, color: "var(--conf-medium-mark)" },
  diverges: { label: "Diverges", tone: "warn", icon: TriangleAlert, color: "var(--conf-low-mark)" },
} as const satisfies Record<string, { label: string; tone: TagTone; icon: LucideIcon; color: string }>;

const TYPE_ICON: Record<CsvType, LucideIcon> = { OTT: Film, CTV: Tv, App: Smartphone, Web: Globe };

const RESOLUTION = /^(Fixed|Kept|Partly fixed):\s*/;
const RESOLUTION_TONE: Record<string, TagTone> = { Fixed: "success", Kept: "neutral", "Partly fixed": "info" };

/** The leading percentage of a figure such as "14% in the top 9 metros". */
const leadingPct = (s: string): number | null => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*%/.exec(s);
  return m ? Number(m[1]) : null;
};

// Ratio scale for the MAU check: logarithmic from 0.2× to 5×, so halving and doubling look alike.
const LOG_MIN = Math.log(0.2);
const LOG_MAX = Math.log(5);
const logPos = (v: number) => Math.max(0, Math.min(1, (Math.log(v) - LOG_MIN) / (LOG_MAX - LOG_MIN))) * 100;

const CPM_MIN = 50;
const CPM_MAX = 350;

interface Row {
  p: Property;
  s: Surface;
}

function PropertyChip({ id }: { id: string }) {
  const p = propertyById.get(id);
  return (
    <Link
      href={`/?p=${id}&fx=1`}
      className="group/pc inline-flex min-h-9 items-center gap-2 rounded-full bg-surface-lowest py-1 pl-1 pr-3 text-[14px] font-medium shadow-[inset_0_0_0_1px_var(--outline-variant)] transition-shadow hover:shadow-[inset_0_0_0_1px_var(--outline)]"
    >
      <PropertyIcon id={id} name={p?.name ?? id} size={26} />
      {p?.name ?? id}
      <ArrowUpRight className="size-3.5 text-on-surface-variant transition-transform group-hover/pc:-translate-y-px group-hover/pc:translate-x-px" aria-hidden="true" />
      <span className="sr-only"> (opens in the explorer)</span>
    </Link>
  );
}

function RowChip({ children }: { children: ReactNode }) {
  return <span className="inline-flex min-h-7 items-center rounded-full bg-surface-container px-2.5 text-[13px] font-medium text-on-surface-variant tabular">{children}</span>;
}

function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex items-center gap-1 text-[14px] font-medium text-accent-ink underline-offset-4 hover:underline">
      {children}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </a>
  );
}

/** A dot on a log scale of CSV ÷ reference, with the "within 2×" band shaded and 1× marked. */
function RatioDot({ ratio, color }: { ratio: number; color: string }) {
  return (
    <span className="relative block h-6 min-w-[150px]" aria-hidden="true">
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-outline-variant" />
      <span className="absolute top-1/2 h-4 -translate-y-1/2 rounded-full bg-accent-soft" style={{ left: `${logPos(0.5)}%`, width: `${logPos(2) - logPos(0.5)}%` }} />
      <span className="absolute inset-y-0.5 w-px bg-outline" style={{ left: `${logPos(1)}%` }} />
      <span
        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--surface-lowest)]"
        style={{ left: `${logPos(ratio)}%`, background: color }}
      />
    </span>
  );
}

function RatioAxis() {
  const ticks = [0.25, 0.5, 1, 2, 4];
  return (
    <span className="relative block h-4 min-w-[150px] text-[11.5px] font-medium text-on-surface-variant" aria-hidden="true">
      {ticks.map((t) => (
        <span key={t} className="absolute -translate-x-1/2 tabular" style={{ left: `${logPos(t)}%` }}>
          {t}×
        </span>
      ))}
    </span>
  );
}

/** Model value against a published figure on 0–100%: shaded bands are the 5-point and 12-point zones. */
function Dumbbell({ model, bench, color }: { model: number; bench: number; color: string }) {
  const c = (v: number) => Math.max(0, Math.min(100, v));
  const zone = (d: number) => ({ left: `${c(bench - d)}%`, width: `${c(bench + d) - c(bench - d)}%` });
  const lo = Math.min(model, bench);
  const hi = Math.max(model, bench);
  return (
    <div aria-hidden="true">
      <div className="relative h-10">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-track" />
        <div className="absolute top-1/2 h-7 -translate-y-1/2 rounded-[10px] bg-[color-mix(in_oklab,var(--conf-medium-mark)_16%,transparent)]" style={zone(12)} />
        <div className="absolute top-1/2 h-7 -translate-y-1/2 rounded-[10px] bg-[color-mix(in_oklab,var(--success)_24%,transparent)]" style={zone(5)} />
        <div className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-on-surface-variant" style={{ left: `${c(lo)}%`, width: `${c(hi) - c(lo)}%` }} />
        <div className="absolute top-1/2 h-6 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink" style={{ left: `${c(bench)}%` }} />
        <div
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-[var(--surface-lowest)]"
          style={{ left: `${c(model)}%`, background: color }}
        />
      </div>
      <div className="flex justify-between text-[11.5px] font-medium text-on-surface-variant tabular">
        <span>0%</span>
        <span>50%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

/** The capped price on a ₹0 scale: the part kept in the accent, the part cut off striped in pink. */
function CapBar({ original, cap, median }: { original: number; cap: number; median: number }) {
  const max = Math.ceil((original * 1.08) / 50) * 50;
  const x = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="mb-5 mt-5" aria-hidden="true">
      <div className="relative h-7">
        <div className="absolute inset-0 rounded-[10px] bg-track" />
        <div className="absolute inset-y-0 left-0 rounded-l-[10px] bg-mark" style={{ width: x(cap) }} />
        <div className="stripes absolute inset-y-0 rounded-r-[10px]" style={{ left: `calc(${x(cap)} + 2px)`, width: `calc(${x(original - cap)} - 2px)`, "--c": "var(--conf-low-mark)" } as CSSProperties} />
        <div className="absolute -bottom-1.5 -top-1.5 border-l-[1.5px] border-dashed border-on-surface" style={{ left: x(median) }} />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-[3px] bg-mark" />
          Used {inr(cap)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="stripes inline-block size-2.5 rounded-[3px]" style={{ "--c": "var(--conf-low-mark)" } as CSSProperties} />
          Cut {inr(original - cap)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 border-l-[1.5px] border-dashed border-on-surface" />
          Median {inr(median)}
        </span>
      </div>
    </div>
  );
}

function splitTitle(issue: QualityIssue): { name: string | null; title: string } {
  const p = issue.propertyIds.length === 1 ? propertyById.get(issue.propertyIds[0]!) : undefined;
  if (p && issue.title.startsWith(`${p.name}: `)) return { name: p.name, title: issue.title.slice(p.name.length + 2) };
  return { name: null, title: issue.title };
}

function IssueCard({ issue }: { issue: QualityIssue }) {
  const sev = SEVERITY_META[issue.severity];
  const SevIcon = sev.icon;
  const { name, title } = splitTitle(issue);
  const lead = issue.propertyIds.length === 1 ? issue.propertyIds[0]! : null;
  return (
    <li id={issue.id} className="anchor-card card flex scroll-mt-40 flex-col p-5 sm:p-6">
      <div className="flex items-start gap-3.5">
        {lead ? (
          <PropertyIcon id={lead} name={propertyById.get(lead)?.name ?? lead} size={44} />
        ) : (
          <IconBadge className="size-11">
            <Layers className="size-5" />
          </IconBadge>
        )}
        <div className="min-w-0 flex-1">
          {name && <p className="text-[13.5px] font-medium text-on-surface-variant">{name}</p>}
          <h4 className="text-[17px] font-semibold leading-snug tracking-tight">{title}</h4>
        </div>
        <Tag tone={sev.tone} icon={<SevIcon className="size-3.5" aria-hidden="true" />} className="shrink-0">
          {sev.label}
        </Tag>
      </div>
      <p className="mt-3.5 text-[15px] leading-relaxed">{issue.detail}</p>
      <div className="well mt-4 flex gap-3 p-4">
        <Wrench className="mt-0.5 size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
        <p className="text-[14.5px] leading-relaxed">
          <span className="font-semibold">How it&apos;s handled: </span>
          {issue.handling}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {issue.csvRows.length > 0 && <RowChip>{issue.csvRows.length === 1 ? `CSV row ${issue.csvRows[0]}` : `CSV rows ${issue.csvRows.join(", ")}`}</RowChip>}
        {issue.propertyIds.map((id) => (
          <PropertyChip key={id} id={id} />
        ))}
      </div>
    </li>
  );
}

export default function QualityPage() {
  const issues = dataset.quality.issues;
  const kinds = KIND_ORDER.filter((k) => issues.some((i) => i.kind === k));
  const severityCount = (s: Severity) => issues.filter((i) => i.severity === s).length;
  const rows: Row[] = properties.flatMap((p) => p.surfaces.map((s) => ({ p, s })));
  const verdictRows = (v: MauVerdict) => rows.filter((r) => r.s.mau.check.verdict === v);
  const hidden = properties.filter(isHiddenByDefault);
  const merged = properties.filter((p) => p.surfaces.length > 1);
  const capped = rows.filter((r) => r.s.cpm.outlier);
  const stats = provenanceByField(properties);
  const totals = stats.reduce((t, r) => ({ High: t.High + r.High, Medium: t.Medium + r.Medium, Low: t.Low + r.Low }), { High: 0, Medium: 0, Low: 0 });
  const allValues = totals.High + totals.Medium + totals.Low;
  const jio = propertyById.get("jiohotstar");
  const audit = dataset.audit;
  const auditAgree = audit ? audit.fields.reduce((n, f) => n + f.agree, 0) : 0;
  const auditN = audit ? audit.fields.reduce((n, f) => n + f.n, 0) : 0;
  const auditShare = auditN ? auditAgree / auditN : 0;
  const benches = dataset.benchmarks;
  const benchCount = (v: keyof typeof BENCH_META) => benches.filter((b) => b.verdict === v).length;
  const sens = dataset.sensitivity;
  const sensAllKept = sens ? sens.runs.filter((r) => r.kept === sens.baselineTop5.length).length : 0;
  const sensMinKept = sens && sens.runs.length ? Math.min(...sens.runs.map((r) => r.kept)) : 0;
  const disagreements = (audit?.disagreements ?? []).map((d) => {
    const m = RESOLUTION.exec(d.resolution);
    return { ...d, verdict: m ? m[1]! : null, rest: m ? d.resolution.slice(m[0].length) : d.resolution };
  });
  const resolutionCounts = ["Fixed", "Partly fixed", "Kept"].map((v) => ({ v, n: disagreements.filter((d) => d.verdict === v).length })).filter((x) => x.n > 0);

  const toc = [
    { id: "glance", label: "At a glance", icon: <Sigma className="size-4" aria-hidden="true" /> },
    { id: "issues", label: "Issues", icon: <Flag className="size-4" aria-hidden="true" />, count: issues.length },
    { id: "cpm", label: "CPM", icon: <TrendingUp className="size-4" aria-hidden="true" /> },
    { id: "mau", label: "MAU checks", icon: <Users className="size-4" aria-hidden="true" />, count: rows.length },
    { id: "confidence", label: "Confidence", icon: <BadgeCheck className="size-4" aria-hidden="true" /> },
    ...(audit ? [{ id: "audit", label: "Blind audit", icon: <Microscope className="size-4" aria-hidden="true" /> }] : []),
    { id: "benchmarks", label: "Model checks", icon: <Scale className="size-4" aria-hidden="true" />, count: benches.length },
    ...(sens ? [{ id: "sensitivity", label: "Sensitivity", icon: <Shuffle className="size-4" aria-hidden="true" /> }] : []),
    { id: "shared", label: "Shared splits", icon: <Split className="size-4" aria-hidden="true" /> },
  ];

  const benchParts: Segment[] = (Object.keys(BENCH_META) as (keyof typeof BENCH_META)[]).map((v) => ({
    key: v,
    label: BENCH_META[v].label,
    value: benchCount(v),
    color: BENCH_META[v].color,
  }));
  const verdictParts: Segment[] = MAU_VERDICTS.map((v) => ({ key: v, label: VERDICT_META[v].label, value: verdictRows(v).length, color: VERDICT_META[v].color }));
  const confParts: Segment[] = CONFIDENCE_LEVELS.map((c) => ({ key: c, label: c, value: totals[c], color: CONF_MARK[c] }));
  const severityParts: Segment[] = (Object.keys(SEVERITY_META) as Severity[]).map((s) => ({ key: s, label: SEVERITY_META[s].label, value: severityCount(s), color: SEVERITY_META[s].color }));

  const scorecard = (
    <section aria-labelledby="scorecard-title" className="grain rise rounded-[28px] p-3 shadow-[var(--shadow-card)] sm:p-4" style={{ "--i": 1 } as CSSProperties}>
      <div className="grain-panel flex h-full flex-col rounded-[22px] p-5 sm:p-6">
        <p className="eyebrow">Scorecard</p>
        <h2 id="scorecard-title" className="mt-1 text-[20px] font-semibold tracking-tight">
          How well the data holds up
        </h2>
        <div className="mt-5 grid flex-1 gap-3">
          {audit && (
            <div className="flex items-center gap-4 rounded-[20px] bg-surface-lowest p-4">
              <div className="shrink-0">
                <Gauge value={auditShare} label={`Blind audit: ${pct(auditShare, 1)} agreement`} size={156} ticks={26}>
                  <span className="display-num text-[24px] tabular">{pct(auditShare, 1)}</span>
                </Gauge>
              </div>
              <div className="min-w-0">
                <p className="font-semibold">Blind audit</p>
                <p className="text-[14px] leading-snug text-on-surface-variant">
                  {auditAgree} of {auditN} field judgments match an independent re-coding.
                </p>
                <SectionLink href="#audit">See the audit</SectionLink>
              </div>
            </div>
          )}
          <div className="rounded-[20px] bg-surface-lowest p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-semibold">Model against published figures</p>
              <p className="text-[13px] text-on-surface-variant tabular">{benches.length} checks</p>
            </div>
            <SegmentedBar parts={benchParts} label={benchParts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ")} tall className="mt-3" />
            <Legend className="mt-2.5 text-[13px]" items={benchParts.map((p) => ({ key: p.key, label: p.label, color: p.color, value: p.value }))} />
            <div className="mt-2">
              <SectionLink href="#benchmarks">See the checks</SectionLink>
            </div>
          </div>
          {sens && (
            <div className="rounded-[20px] bg-surface-lowest p-4">
              <p className="font-semibold">Test brief under changed assumptions</p>
              <DotsRow total={sens.runs.length} filled={sensAllKept} label={`${sensAllKept} of ${sens.runs.length} runs keep the same top 5`} size={14} className="mt-3" />
              <p className="mt-2 text-[14px] leading-snug text-on-surface-variant">
                {sensAllKept} of {sens.runs.length} one-at-a-time changes keep the same top 5{sensMinKept < sens.baselineTop5.length ? `; the rest keep at least ${sensMinKept}` : ""}.
              </p>
              <SectionLink href="#sensitivity">See the runs</SectionLink>
            </div>
          )}
        </div>
      </div>
    </section>
  );

  const webRows = rows.filter((r) => r.s.csvType === "Web");
  const webMode = (() => {
    const c = new Map<number, number>();
    for (const r of webRows) c.set(r.s.cpm.original, (c.get(r.s.cpm.original) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0];
  })();
  const templated = dataset.quality.outlierStats.find((o) => o.templated);

  return (
    <ReadingPage>
      <PageHero
        eyebrow="Data quality report"
        icon={<ShieldCheck className="size-4" />}
        title={
          <>
            How far you can trust each number
          </>
        }
        lead={
          <>
            <p>
              What was wrong or uncertain in the {dataset.rows}-row CSV, how each case is handled, and how well the data holds up when it is checked. CSV values are never
              overwritten: corrections sit beside them, and every one is labelled in the detail view.
            </p>
          </>
        }
        stats={[
          { label: "CSV rows", value: dataset.rows, sub: `merged into ${properties.length} properties` },
          { label: "Issues handled", value: issues.length, sub: severityParts.map((s) => `${s.value} ${s.label.toLowerCase()}`).join(" · ") },
          ...(audit ? [{ label: "Audit agreement", value: pct(auditShare, 1), sub: `${auditAgree} of ${auditN} blind re-codings` }] : []),
          { label: "Sources", value: groupIndian(dataset.evidence.length), sub: "every page opened and read" },
        ]}
        aside={scorecard}
      />

      <OnThisPage items={toc} />

      <Section id="glance" icon={<Sigma className="size-5" />} eyebrow="Summary" title="At a glance">
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <li className="card rise flex flex-col p-6" style={{ "--i": 0 } as CSSProperties}>
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Duplicates</p>
              <IconBadge>
                <Combine className="size-[18px]" />
              </IconBadge>
            </div>
            <h3 className="mt-3 flex items-baseline gap-3">
              <span className="display-num text-[52px] tabular">
                {dataset.rows} → {properties.length}
              </span>
              <span className="sr-only">: CSV rows merged into properties</span>
            </h3>
            <p className="mt-1 text-[14.5px] text-on-surface-variant">CSV rows → properties. Each merged row stays as its own screen.</p>
            <ul className="mt-5 space-y-2.5">
              {merged.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <PropertyIcon id={p.id} name={p.name} size={32} />
                  <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                  <RowChip>rows {p.surfaces.map((s) => s.csvRow).join(" + ")}</RowChip>
                </li>
              ))}
            </ul>
          </li>

          <li className="card rise flex flex-col p-6" style={{ "--i": 1 } as CSSProperties}>
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Hidden by default</p>
              <IconBadge>
                <EyeOff className="size-[18px]" />
              </IconBadge>
            </div>
            <h3 className="mt-3">
              <span className="display-num text-[52px] tabular">{hidden.length}</span>
              <span className="ml-2 text-[17px] font-medium text-on-surface-variant">properties</span>
            </h3>
            <p className="mt-1 text-[14.5px] text-on-surface-variant">
              Foreign-focused, or with no evidence of an India presence. One click in the results summary shows them.
            </p>
            <div className="mt-5 flex flex-wrap gap-2" aria-hidden="true">
              {hidden.map((p) => (
                <PropertyIcon key={p.id} id={p.id} name={p.name} size={36} />
              ))}
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-on-surface-variant">{hidden.map((p) => p.name).join(", ")}</p>
          </li>

          <li className="card rise flex flex-col p-6" style={{ "--i": 2 } as CSSProperties}>
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Prices</p>
              <IconBadge>
                <TrendingUp className="size-[18px]" />
              </IconBadge>
            </div>
            {capped.map(({ p, s }) => (
              <div key={s.id}>
                <h3 className="mt-3 flex flex-wrap items-baseline gap-x-3">
                  <span className="display-num text-[44px] tabular">
                    {inr(s.cpm.original)} → {inr(s.cpm.effective)}
                  </span>
                </h3>
                <p className="mt-1 text-[14.5px] text-on-surface-variant">
                  {p.name}, row {s.csvRow}: robust z {s.cpm.outlier!.robustZ.toFixed(1)} within {s.cpm.outlier!.csvType} (median {inr(s.cpm.outlier!.median)}). Capped for
                  filters, sorting and budgets; the original stays visible.
                </p>
                <CapBar original={s.cpm.original} cap={s.cpm.effective} median={s.cpm.outlier!.median} />
              </div>
            ))}
            {templated && webMode && (
              <div className="well mt-auto flex gap-3 p-4">
                <LayoutTemplate className="mt-0.5 size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
                <p className="text-[14px] leading-relaxed">
                  {templated.csvType} rates look templated: {webMode[1]} of {webRows.length} rows are exactly {inr(webMode[0])}. Flagged, not changed.
                </p>
              </div>
            )}
          </li>

          <li className="card rise flex flex-col p-6" style={{ "--i": 3 } as CSSProperties}>
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Monthly users</p>
              <IconBadge>
                <Users className="size-[18px]" />
              </IconBadge>
            </div>
            <h3 className="mt-3">
              <span className="display-num text-[52px] tabular">{rows.length}</span>
              <span className="ml-2 text-[17px] font-medium text-on-surface-variant">MAU figures checked</span>
            </h3>
            <p className="mt-1 text-[14.5px] text-on-surface-variant">The CSV figure is kept; the verdict sets its confidence.</p>
            <SegmentedBar parts={verdictParts} label={verdictParts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ")} tall className="mt-5" />
            <Legend className="mt-3 text-[13.5px]" items={verdictParts.map((p) => ({ key: p.key, label: p.label, color: p.color, value: p.value }))} />
          </li>

          <li className="card rise flex flex-col p-6" style={{ "--i": 4 } as CSSProperties}>
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Labelled values</p>
              <IconBadge>
                <BadgeCheck className="size-[18px]" />
              </IconBadge>
            </div>
            <h3 className="mt-3">
              <span className="display-num text-[52px] tabular">{groupIndian(allValues)}</span>
              <span className="ml-2 text-[17px] font-medium text-on-surface-variant">values with a confidence</span>
            </h3>
            <p className="mt-1 text-[14.5px] text-on-surface-variant">Modelled audience splits are never High.</p>
            <SegmentedBar parts={confParts} label={confParts.map((p) => `${pct(p.value / allValues)} ${p.label}`).join(", ")} tall className="mt-5" />
            <Legend className="mt-3 text-[13.5px]" items={confParts.map((p) => ({ key: p.key, label: p.label, color: p.color, value: `${pct(p.value / allValues)} · ${groupIndian(p.value)}` }))} />
          </li>

          <li className="card rise flex flex-col p-6" style={{ "--i": 5 } as CSSProperties}>
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Regional languages</p>
              <IconBadge>
                <Languages className="size-[18px]" />
              </IconBadge>
            </div>
            {jio ? (
              <>
                <h3 className="mt-3 flex items-center gap-3">
                  <PropertyIcon id={jio.id} name={jio.name} size={44} />
                  <span className="text-[22px] font-semibold leading-tight tracking-tight">{jio.name} in Tamil and Telugu</span>
                </h3>
                <p className="mt-3 text-[14.5px] text-on-surface-variant">
                  It matches a Tamil or Telugu filter, with South Indian languages anchored to JioStar&apos;s 25% share.
                </p>
                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={`${jio.name} languages`}>
                  {jio.languages.map((l) => (
                    <li key={l.language}>
                      <Tag tone={l.language === "Tamil" || l.language === "Telugu" ? "ink" : "neutral"}>{l.language}</Tag>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-3">Missing.</p>
            )}
          </li>
        </ul>
      </Section>

      <Section
        id="issues"
        icon={<Flag className="size-5" />}
        eyebrow={`${issues.length} issues`}
        title="Issues and how each is handled"
        lead={<p>Every problem found while turning the CSV into the dataset, grouped by type. Each card links to the property in the explorer.</p>}
      >
        <div className="card mb-8 grid gap-6 p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)]">
          <div>
            <p className="eyebrow">By outcome</p>
            <SegmentedBar parts={severityParts} label={severityParts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ")} tall className="mt-3" />
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              {(Object.keys(SEVERITY_META) as Severity[]).map((s) => {
                const m = SEVERITY_META[s];
                const Icon = m.icon;
                return (
                  <div key={s} className="well p-3.5">
                    <dt className="flex items-center gap-2 font-semibold">
                      <span className="inline-block size-3 rounded-[4px]" style={{ background: m.color }} aria-hidden="true" />
                      <Icon className="size-4" aria-hidden="true" />
                      {m.label}
                      <span className="ml-auto tabular">{severityCount(s)}</span>
                    </dt>
                    <dd className="mt-1.5 text-[13.5px] leading-snug text-on-surface-variant">{m.about}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
          <div>
            <p className="eyebrow">By type</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {kinds.map((k) => {
                const Icon = KIND_META[k].icon;
                return (
                  <li key={k}>
                    <a
                      href={`#kind-${k}`}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full bg-surface-container px-3.5 text-[14px] font-medium transition-colors hover:bg-ink hover:text-on-ink"
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      {KIND_META[k].label}
                      <span className="rounded-full bg-surface-lowest px-1.5 text-[12px] font-semibold leading-5 text-on-surface tabular">{issues.filter((i) => i.kind === k).length}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="space-y-12">
          {kinds.map((k) => {
            const meta = KIND_META[k];
            const Icon = meta.icon;
            const list = issues.filter((i) => i.kind === k);
            return (
              <div key={k} id={`kind-${k}`} className="scroll-mt-40">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
                  <div className="flex items-center gap-3">
                    <IconBadge tone="accent">
                      <Icon className="size-[18px]" />
                    </IconBadge>
                    <h3 className="text-[21px] font-semibold tracking-tight">
                      {meta.label} <span className="font-normal text-on-surface-variant tabular">· {list.length}</span>
                    </h3>
                  </div>
                  {meta.rule && <PillLink href={`/methodology#rule-${meta.rule}`}>Rule {meta.rule}</PillLink>}
                </div>
                <p className="mb-4 max-w-[80ch] px-1 text-[15px] leading-relaxed text-on-surface-variant">{meta.about}</p>
                <ul className="grid items-stretch gap-4 md:grid-cols-2 2xl:grid-cols-3">
                  {list.map((i) => (
                    <IssueCard key={i.id} issue={i} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Section>

      <Section
        id="cpm"
        icon={<TrendingUp className="size-5" />}
        eyebrow="Prices"
        title="CPM spread by CSV type"
        lead={
          <p>
            Each dot is one CSV row on the same ₹{CPM_MIN}–₹{CPM_MAX} scale. The shaded band is the middle half of the rows (Q1–Q3), the dashed line the median, and a pink dot a
            capped outlier. Robust z = 0.6745 × (CPM − median) ÷ MAD; Tukey fences (1.5 × IQR) are shown for comparison only, since with 10 rows per type the quartiles move with
            every row.
          </p>
        }
      >
        <div className="grid gap-4 lg:grid-cols-3">
          {dataset.quality.outlierStats.map((o, idx) => {
            const typeRows = rows.filter((r) => r.s.csvType === o.csvType).sort((a, b) => a.s.cpm.original - b.s.cpm.original);
            const dup = Math.max(...[...new Set(typeRows.map((r) => r.s.cpm.original))].map((v) => typeRows.filter((r) => r.s.cpm.original === v).length));
            const Icon = TYPE_ICON[o.csvType];
            const lo = typeRows[0]?.s.cpm.original ?? 0;
            const hi = typeRows.at(-1)?.s.cpm.original ?? 0;
            return (
              <Card
                key={o.csvType}
                title={`${o.csvType} rows`}
                icon={<Icon className="size-[18px]" />}
                meta={<Tag>{o.n} rows</Tag>}
                className="rise flex flex-col"
                style={{ "--i": idx } as CSSProperties}
              >
                <div>
                  <StripPlot
                    points={typeRows.map((r) => ({ key: r.s.id, value: r.s.cpm.original, label: `${r.p.name} · row ${r.s.csvRow}`, flagged: o.robustFlags.includes(r.s.csvRow) }))}
                    min={CPM_MIN}
                    max={CPM_MAX}
                    band={[o.q1, o.q3]}
                    reference={{ value: o.median, label: `median ${inr(o.median)}` }}
                    format={inr}
                    ariaLabel={`${o.csvType} CPMs: ${o.n} rows from ${inr(lo)} to ${inr(hi)}, median ${inr(o.median)}`}
                    height={Math.max(84, dup * 11 + 44)}
                  />
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-3">
                  {[
                    ["Median", inr(o.median)],
                    ["MAD", inr(o.mad)],
                    ["Q1–Q3", `${inr(o.q1)}–${inr(o.q3)}`],
                    ["Most common rate", `${pct(o.modeShare)} of rows`],
                  ].map(([k, v]) => (
                    <div key={k} className="well px-4 py-3">
                      <dt className="text-[13px] text-on-surface-variant">{k}</dt>
                      <dd className="mt-0.5 text-[18px] font-semibold tabular">{v}</dd>
                    </div>
                  ))}
                </dl>
                <ul className="mt-4 space-y-2 text-[14.5px]">
                  <li className="flex items-start gap-2.5">
                    <Sigma className="mt-0.5 size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">Robust-z outliers:</span> {o.robustFlags.length ? `row ${o.robustFlags.join(", ")}, capped` : "none"}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Rows3 className="mt-0.5 size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">Tukey fences would flag:</span> {o.tukeyFlags.length ? `rows ${o.tukeyFlags.join(", ")}` : "none"}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <LayoutTemplate className="mt-0.5 size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">Templated:</span> {o.templated ? `yes, ${pct(o.modeShare)} share one rate` : "no"}
                    </span>
                  </li>
                </ul>
                <details className="group/d mt-auto pt-5">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-full bg-surface-container px-4 text-[14px] font-medium [&::-webkit-details-marker]:hidden">
                    All {o.n} rows
                    <ChevronDown className="size-4 transition-transform group-open/d:rotate-180" aria-hidden="true" />
                  </summary>
                  <table className="mt-3 w-full text-[14px]">
                    <caption className="sr-only">{o.csvType} rows and their CPMs</caption>
                    <thead className="text-left text-[12.5px] text-on-surface-variant">
                      <tr>
                        <th scope="col" className="py-1.5 font-medium">
                          Property
                        </th>
                        <th scope="col" className="num py-1.5 text-right font-medium">
                          Row
                        </th>
                        <th scope="col" className="num py-1.5 text-right font-medium">
                          CPM
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {typeRows.map((r) => (
                        <tr key={r.s.id}>
                          <td className="py-1.5 pr-2">{r.p.name}</td>
                          <td className="num py-1.5 text-right">{r.s.csvRow}</td>
                          <td className="num py-1.5 text-right font-medium">
                            {inr(r.s.cpm.original)}
                            {r.s.cpm.outlier && <span className="block text-[12.5px] font-normal text-on-surface-variant">used as {inr(r.s.cpm.effective)}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </Card>
            );
          })}
        </div>
      </Section>

      <Section
        id="mau"
        icon={<Users className="size-5" />}
        eyebrow="Monthly users"
        title="MAU checks, row by row"
        lead={
          <p>
            Every CSV user figure was compared with the best public figure found. The dot shows CSV ÷ reference on a log scale: the line is an exact match and the shaded band is
            within 2× either way. The CSV figure is never replaced.
          </p>
        }
      >
        <ul className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {MAU_VERDICTS.map((v) => {
            const m = VERDICT_META[v];
            return (
              <li key={v} className="card flex flex-col p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="inline-block size-3 rounded-full" style={{ background: m.color }} aria-hidden="true" />
                    {m.label}
                  </span>
                  <span className="display-num text-[30px] tabular">{verdictRows(v).length}</span>
                </div>
                <p className="mt-2 flex-1 text-[13.5px] leading-snug text-on-surface-variant">{m.about}</p>
                <ConfBadge level={m.confidence} className="mt-3 self-start" />
              </li>
            );
          })}
        </ul>
        <div className="card overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-[15px]">
              <caption className="sr-only">MAU check for every CSV row, grouped by verdict</caption>
              <thead className="bg-surface-low text-left text-[13px] text-on-surface-variant">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Property · CSV row
                  </th>
                  <th scope="col" className="num px-3 py-3 text-right font-medium">
                    CSV MAU
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Reference figure
                  </th>
                  <th scope="col" className="w-[320px] px-5 py-3 font-medium">
                    <span className="block">CSV ÷ reference</span>
                    <RatioAxis />
                  </th>
                </tr>
              </thead>
              {MAU_VERDICTS.map((v) => {
                const list = verdictRows(v);
                if (list.length === 0) return null;
                const m = VERDICT_META[v];
                return (
                  <tbody key={v} className="border-t border-outline-variant">
                    <tr className="bg-surface-low/60">
                      <th scope="rowgroup" colSpan={4} className="px-5 py-2.5 text-left">
                        <span className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-block size-3 rounded-full" style={{ background: m.color }} aria-hidden="true" />
                          <span className="font-semibold">{m.label}</span>
                          <span className="text-[13.5px] font-normal text-on-surface-variant">
                            {list.length} {list.length === 1 ? "row" : "rows"}
                          </span>
                          <ConfBadge level={m.confidence} />
                        </span>
                      </th>
                    </tr>
                    {list.map(({ p, s }) => (
                      <tr key={s.id} className="border-t border-hairline align-middle">
                        <td className="px-5 py-3">
                          <Link href={`/?p=${p.id}&fx=1`} className="group/m flex items-center gap-3">
                            <PropertyIcon id={p.id} name={p.name} size={32} />
                            <span>
                              <span className="font-medium group-hover/m:underline">{p.name}</span>
                              <span className="block text-[13px] text-on-surface-variant">
                                row {s.csvRow} · {s.csvType}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="num px-3 py-3 text-right font-semibold">{compact(s.mau.csv)}</td>
                        <td className="max-w-[340px] px-3 py-3 text-[13.5px] leading-snug text-on-surface-variant">{s.mau.check.referenceLabel || "None found"}</td>
                        <td className="px-5 py-3">
                          {s.mau.check.ratio !== null ? (
                            <span className="flex items-center gap-3">
                              <span className="flex-1">
                                <RatioDot ratio={s.mau.check.ratio} color={m.color} />
                              </span>
                              <span className="w-12 text-right font-semibold tabular">{s.mau.check.ratio.toFixed(2)}×</span>
                            </span>
                          ) : (
                            <span className="text-[13.5px] text-on-surface-variant">No comparable figure</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
          </div>
        </div>
      </Section>

      <Section
        id="confidence"
        icon={<BadgeCheck className="size-5" />}
        eyebrow="Labels"
        title="Confidence by field"
        lead={
          <p>
            Every value in the dataset carries Known or Estimated and a confidence. Each bar splits one field&apos;s values into High, Medium and Low; the counts sit beside it.{" "}
            <Link href="/methodology#confidence" className="font-medium text-accent-ink underline underline-offset-4">
              What the levels mean
            </Link>
          </p>
        }
      >
        <div className="card p-5 sm:p-6">
          <Legend className="mb-4 px-1" items={CONFIDENCE_LEVELS.map((c) => ({ key: c, label: c, color: CONF_MARK[c], value: groupIndian(totals[c]) }))} />
          <div role="region" aria-label="Confidence by field table" tabIndex={0} className="relative overflow-x-auto rounded-[16px]">
            <table className="w-full min-w-[720px] text-[15px]">
              <caption className="sr-only">Number of values per field by confidence and status</caption>
              <thead className="text-left text-[13px] text-on-surface-variant">
                <tr className="border-b border-outline-variant">
                  <th scope="col" className="py-2.5 pl-1 pr-3 font-medium">
                    Field
                  </th>
                  <th scope="col" className="w-[40%] px-3 py-2.5 font-medium">
                    <span className="sr-only">Split</span>
                  </th>
                  {CONFIDENCE_LEVELS.map((c) => (
                    <th key={c} scope="col" className="num px-2 py-2.5 text-right font-medium">
                      {c}
                    </th>
                  ))}
                  <th scope="col" className="num px-2 py-2.5 text-right font-medium">
                    Known
                  </th>
                  <th scope="col" className="num py-2.5 pl-2 pr-1 text-right font-medium">
                    Estimated
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {stats.map((r) => (
                  <tr key={r.field}>
                    <th scope="row" className="py-3 pl-1 pr-3 text-left font-medium">
                      {r.field}
                    </th>
                    <td className="px-3 py-3">
                      <SegmentedBar
                        parts={CONFIDENCE_LEVELS.map((c) => ({ key: c, label: c, value: r[c], color: CONF_MARK[c] }))}
                        label={`${r.field}: ${r.High} High, ${r.Medium} Medium, ${r.Low} Low`}
                      />
                    </td>
                    {CONFIDENCE_LEVELS.map((c) => (
                      <td key={c} className="num px-2 py-3 text-right">
                        {r[c] || <span className="text-on-surface-variant">0</span>}
                      </td>
                    ))}
                    <td className="num px-2 py-3 text-right">{r.known}</td>
                    <td className="num py-3 pl-2 pr-1 text-right">{r.estimated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {audit && (
        <Section
          id="audit"
          icon={<Microscope className="size-5" />}
          eyebrow="Independent check"
          title="Blind audit of the factual fields"
          lead={<p>A second coder rebuilt a fixed sample from primary sources without seeing this dataset. Agreement is counted against the coding frozen at audit time.</p>}
        >
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)]">
            <Card className="flex flex-col items-center text-center">
              <Gauge value={auditShare} label={`Overall agreement ${pct(auditShare, 1)}`} size={288} ticks={40}>
                <span className="display-num text-[46px] tabular">{pct(auditShare, 1)}</span>
                <span className="mt-1 text-[14px] text-on-surface-variant">agreement</span>
              </Gauge>
              <p className="mt-4 text-[15px]">
                <span className="font-semibold tabular">
                  {auditAgree} of {auditN}
                </span>{" "}
                field judgments match.
              </p>
              <DotsRow
                total={auditN}
                filled={auditAgree}
                size={11}
                label={`${auditAgree} of ${auditN} judgments agree`}
                className="mt-4 max-w-[17rem] justify-center gap-[5px]"
              />
              <p className="mt-4 text-[14px] text-on-surface-variant">
                {disagreements.length} disagreements, each reviewed: {resolutionCounts.map((x) => `${x.n} ${x.v.toLowerCase()}`).join(", ")}.
              </p>
            </Card>
            <Card title="Agreement by field" icon={<Rows3 className="size-[18px]" />}>
              <HBars
                labelWidth="14rem"
                scaleMax={1}
                items={audit.fields.map((f) => ({
                  key: f.field,
                  label: f.field,
                  share: f.n ? f.agree / f.n : 0,
                  value: f.n ? pct(f.agree / f.n) : "–",
                  extra: `${f.agree} of ${f.n}`,
                }))}
              />
            </Card>
          </div>
          <div className="well mt-4 flex gap-4 p-5 sm:p-6">
            <Info className="mt-1 size-5 shrink-0 text-on-surface-variant" aria-hidden="true" />
            <div>
              <h3 className="font-semibold">How the audit worked</h3>
              <p className="mt-1.5 max-w-[95ch] text-[15px] leading-relaxed text-on-surface-variant">{audit.method}</p>
            </div>
          </div>
          {disagreements.length > 0 && (
            <>
              <div className="mb-4 mt-10 flex flex-wrap items-center justify-between gap-3 px-1">
                <h3 className="text-[21px] font-semibold tracking-tight">Every disagreement and what was done</h3>
                <div className="flex flex-wrap gap-2">
                  {resolutionCounts.map((x) => (
                    <Tag key={x.v} tone={RESOLUTION_TONE[x.v]}>
                      {x.n} {x.v.toLowerCase()}
                    </Tag>
                  ))}
                </div>
              </div>
              <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {disagreements.map((d) => {
                  const p = propertyById.get(d.propertyId);
                  return (
                    <li key={`${d.propertyId}-${d.field}`} className="card flex flex-col p-5 sm:p-6">
                      <div className="flex items-start gap-3.5">
                        <PropertyIcon id={d.propertyId} name={p?.name ?? d.propertyId} size={40} />
                        <div className="min-w-0 flex-1">
                          <h4 className="font-semibold leading-snug">
                            <Link href={`/?p=${d.propertyId}&fx=1`} className="hover:underline">
                              {p?.name ?? d.propertyId}
                            </Link>
                          </h4>
                          <p className="text-[13.5px] text-on-surface-variant">{d.field}</p>
                        </div>
                        {d.verdict && (
                          <Tag tone={RESOLUTION_TONE[d.verdict]} className="shrink-0">
                            {d.verdict}
                          </Tag>
                        )}
                      </div>
                      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                        <div className="well p-3">
                          <p className="text-[12.5px] font-medium text-on-surface-variant">This dataset (at audit time)</p>
                          <p className="mt-1 text-[14.5px] font-medium leading-snug">{d.pipeline}</p>
                        </div>
                        <span className="flex items-center text-on-surface-variant" aria-hidden="true">
                          <ArrowRight className="size-4" />
                        </span>
                        <div className="well p-3">
                          <p className="text-[12.5px] font-medium text-on-surface-variant">Auditor</p>
                          <p className="mt-1 text-[14.5px] font-medium leading-snug">{d.auditor}</p>
                        </div>
                      </div>
                      <p className="mt-4 text-[14.5px] leading-relaxed">{d.rest}</p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Section>
      )}

      <Section
        id="benchmarks"
        icon={<Scale className="size-5" />}
        eyebrow="Model checks"
        title="The model against published figures"
        lead={
          <p>
            Each modelled split is compared with a figure the model did not use (leave-one-out where the figure was an input). Within 5 points is consistent, within 12 close,
            otherwise it diverges. Divergences are shown, not tuned away.
          </p>
        }
        aside={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13.5px] text-on-surface-variant">
            <span className="inline-flex items-center gap-2">
              <span className="inline-block size-3.5 rounded-full bg-mark" aria-hidden="true" />
              Model
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-4 w-1 rounded-full bg-ink" aria-hidden="true" />
              Published figure
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3 w-5 rounded-[4px] bg-[color-mix(in_oklab,var(--success)_24%,transparent)]" aria-hidden="true" />
              Within 5 points
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3 w-5 rounded-[4px] bg-[color-mix(in_oklab,var(--conf-medium-mark)_16%,transparent)]" aria-hidden="true" />
              Within 12 points
            </span>
          </div>
        }
      >
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {benches.map((b) => {
            const meta = BENCH_META[b.verdict];
            const Icon = meta.icon;
            const model = leadingPct(b.model);
            const bench = leadingPct(b.benchmark);
            return (
              <li key={b.id} id={b.id} className="anchor-card card flex scroll-mt-40 flex-col p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-[16.5px] font-semibold leading-snug tracking-tight">{b.name}</h3>
                  <Tag tone={meta.tone} icon={<Icon className="size-3.5" aria-hidden="true" />} className="shrink-0">
                    {meta.label}
                  </Tag>
                </div>
                {model !== null && bench !== null && (
                  <div className="mt-4">
                    <Dumbbell model={model} bench={bench} color={meta.color} />
                  </div>
                )}
                <dl className="mt-3 grid grid-cols-3 gap-2">
                  <div className="well px-3 py-2.5">
                    <dt className="text-[12.5px] text-on-surface-variant">Model</dt>
                    <dd className="text-[18px] font-semibold tabular">{b.model}</dd>
                  </div>
                  <div className="well px-3 py-2.5">
                    <dt className="text-[12.5px] text-on-surface-variant">Published</dt>
                    <dd className="text-[18px] font-semibold tabular">{bench !== null ? `${bench}%` : "–"}</dd>
                  </div>
                  <div className="well px-3 py-2.5">
                    <dt className="text-[12.5px] text-on-surface-variant">Gap</dt>
                    <dd className="text-[18px] font-semibold tabular">{model !== null && bench !== null ? `${Math.abs(model - bench).toFixed(1)} pts` : "–"}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-[14px] leading-relaxed">
                  <span className="font-semibold">Published: </span>
                  {b.benchmark}
                </p>
                <p className="mt-2 text-[13.5px] leading-relaxed text-on-surface-variant">{b.note}</p>
                <div className="mt-auto pt-4 text-[13px]">
                  <SourceLinks ids={b.sources} />
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      {sens && (
        <Section
          id="sensitivity"
          icon={<Shuffle className="size-5" />}
          eyebrow="Robustness"
          title="Sensitivity of the test brief"
          lead={
            <p>
              {sens.scenario} Each run changes one assumption and counts how many of the baseline top 5 stay in the top 5.
            </p>
          }
        >
          <div className="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.6fr)]">
            <Card title="Baseline top 5" icon={<BadgeCheck className="size-[18px]" />}>
              <ol className="space-y-2.5">
                {sens.baselineTop5.map((id, i) => {
                  const p = propertyById.get(id);
                  return (
                    <li key={id} className="flex items-center gap-3 rounded-[18px] bg-surface-low p-2.5 pr-4">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-on-ink tabular">{i + 1}</span>
                      <PropertyIcon id={id} name={p?.name ?? id} size={34} />
                      <span className="font-medium">{p?.name ?? id}</span>
                    </li>
                  );
                })}
              </ol>
            </Card>
            <Card title="One change at a time" icon={<Shuffle className="size-[18px]" />} meta={<Tag>{sens.runs.length} runs</Tag>}>
              <ul className="divide-y divide-hairline">
                {sens.runs.map((r) => {
                  const out = sens.baselineTop5.filter((id) => !r.top5.includes(id));
                  const inn = r.top5.filter((id) => !sens.baselineTop5.includes(id));
                  return (
                    <li key={r.name} className="grid gap-x-5 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                      <div className="min-w-0">
                        <p className="font-medium leading-snug">{r.name}</p>
                        {(out.length > 0 || inn.length > 0) && (
                          <p className="mt-1 text-[13.5px] text-on-surface-variant">
                            {out.length > 0 && <>Drops {out.map((id) => propertyById.get(id)?.name ?? id).join(", ")}</>}
                            {out.length > 0 && inn.length > 0 && " · "}
                            {inn.length > 0 && <>brings in {inn.map((id) => propertyById.get(id)?.name ?? id).join(", ")}</>}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <DotsRow total={sens.baselineTop5.length} filled={r.kept} label={`${r.kept} of ${sens.baselineTop5.length} kept`} />
                        <span className="w-[5.5rem] text-right text-[14px] font-semibold tabular" aria-hidden="true">
                          {r.kept} of {sens.baselineTop5.length} kept
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>
        </Section>
      )}

      <Section
        id="shared"
        icon={<Split className="size-5" />}
        eyebrow="Modelled splits"
        title="Identical modelled splits"
        lead={
          <p>
            The build fails if two properties share a whole audience profile. A single split may repeat only when the model inputs are identical and no property-level split was
            found; those cases are listed here and in each detail view.
          </p>
        }
      >
        {sharedSplits.size === 0 ? (
          <p className="card p-6">No property shares a modelled split with another.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {[...sharedSplits.entries()].map(([id, kinds]) => {
              const p = propertyById.get(id);
              return (
                <li key={id} className="card flex items-start gap-3.5 p-5">
                  <PropertyIcon id={id} name={p?.name ?? id} size={40} />
                  <div className="min-w-0">
                    <h3 className="font-semibold">{p?.name ?? id}</h3>
                    <ul className="mt-1.5 space-y-1 text-[14px] text-on-surface-variant">
                      {Object.entries(kinds).map(([k, names]) => (
                        <li key={k}>
                          <span className="font-medium text-on-surface">{k[0]!.toUpperCase() + k.slice(1)} split</span> same as {names.join(", ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </ReadingPage>
  );
}

// Methodology: how filters, reach and confidence work, the model's key figures, every rule, how AI
// is used, and the full evidence ledger. Server-rendered from the same dataset and engine as the
// explorer, so the worked example is computed, not typed in.
import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Calculator,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  Globe,
  IndianRupee,
  Languages,
  LayoutGrid,
  Library,
  MapPin,
  MonitorSmartphone,
  Radar,
  Shapes,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tv,
  Users,
  Wallet,
  WandSparkles,
  Workflow,
  X,
  Check,
  type LucideIcon,
} from "lucide-react";
import { Funnel, HBars, Legend, Meter, SegmentedBar, type Segment } from "@/components/charts";
import { OnThisPage } from "@/components/on-this-page";
import { Card, PageHero, ReadingPage, Section } from "@/components/page-kit";
import { CONF_MARK, ConfBadge, PropertyIcon, StatusBadge, Tag } from "@/components/ui";
import { CONFIDENCE_LEVELS, INCOME_BANDS, INCOME_RANGES, LANGUAGE_KEYS, type Confidence } from "@/domain/enums";
import { reachConfidence, stepLabel } from "@/domain/explain";
import { isActive, runFilters, TEST_BRIEF_FILTERS } from "@/domain/filters";
import { groupIndian, pct } from "@/domain/format";
import type { Evidence, Rule } from "@/domain/schema";
import { dataset, properties } from "@/lib/data";
import { provenanceByField, ruleUsage } from "@/lib/provenance-stats";

export const metadata: Metadata = { title: "Methodology · SpendOptix" };

const EVIDENCE_KINDS: readonly { kind: Evidence["kind"]; label: string; about: string; color: string }[] = [
  { kind: "official", label: "Official", about: "the company or a regulator", color: "var(--metro-mumbai)" },
  { kind: "secondary", label: "Secondary", about: "press, analysts and resellers", color: "var(--metro-delhi)" },
  { kind: "benchmark", label: "Benchmark", about: "market-wide figures", color: "var(--metro-bengaluru)" },
  { kind: "csv", label: "CSV", about: "the brief's file", color: "var(--rest-of-india)" },
];

const BASE_META: Record<string, { title: string; icon: LucideIcon; source: string }> = {
  video: { title: "Video (App, OTT)", icon: MonitorSmartphone, source: "Preferred language for online video (Google, 2020)" },
  ctv: { title: "CTV", icon: Tv, source: "First language of CTV viewers (WPP Media / The Trade Desk / Ormax, 2026)" },
  text: { title: "Text (Web)", icon: Globe, source: "Digital news users by language (KPMG–Google, 2021 projection)" },
};

const LEVEL_TEXT: Record<Confidence, string> = {
  High: "An authoritative source about this property: a company disclosure, an audited panel, an app store or the owner's site.",
  Medium: "A market benchmark combined with evidence about this property, or a plausible but unconfirmed figure.",
  Low: "A prior or stacked assumptions, or a figure the evidence questions. Modelled audience splits are never High; household income is always Low.",
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const hostname = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** A term of the reach formula, as a chip. */
function Term({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "ink" | "accent" }) {
  return (
    <span
      className={clsx(
        "inline-flex min-h-10 items-center rounded-[14px] px-3.5 py-1.5 text-[14.5px] font-medium leading-snug",
        tone === "ink" ? "bg-ink text-on-ink" : tone === "accent" ? "bg-accent-soft text-accent-ink" : "bg-surface-container",
      )}
    >
      {children}
    </span>
  );
}

function Op({ children }: { children: ReactNode }) {
  return <span className="text-[20px] font-light leading-none text-on-surface-variant">{children}</span>;
}

function FilterChip({ children }: { children: ReactNode }) {
  return <span className="inline-flex min-h-9 items-center rounded-full bg-surface-lowest px-3.5 text-[14px] font-medium shadow-[inset_0_0_0_1px_var(--outline-variant)]">{children}</span>;
}

function OrGroup({ label, values }: { label: string; values: readonly string[] }) {
  return (
    <div className="rounded-[20px] bg-surface-low p-3">
      <p className="px-1 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-on-surface-variant">{label}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {values.map((v, i) => (
          <span key={v} className="inline-flex items-center gap-1.5">
            {i > 0 && <span className="text-[13px] font-medium text-on-surface-variant">or</span>}
            <FilterChip>{v}</FilterChip>
          </span>
        ))}
      </div>
    </div>
  );
}

function RuleCard({ rule, uses, compact = false }: { rule: Rule; uses: number; compact?: boolean }) {
  return (
    <li id={`rule-${rule.id}`} className={clsx("anchor-card card flex scroll-mt-40 flex-col", compact ? "p-5" : "mb-4 break-inside-avoid p-5 sm:p-6")}>
      {!compact && <p className="eyebrow mb-2">{rule.field}</p>}
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="rounded-[8px] bg-ink px-2 py-0.5 font-mono text-[13px] font-semibold text-on-ink">{rule.id}</span>
        <h4 className="text-[16.5px] font-semibold leading-snug tracking-tight">{rule.name}</h4>
      </div>
      <p className={clsx("mt-3 flex-1 leading-relaxed text-on-surface-variant", compact ? "text-[14.5px]" : "text-[15px]")}>{rule.text}</p>
      {uses > 0 && (
        <p className="mt-4 text-[13px] font-medium text-on-surface-variant tabular">
          Labels {groupIndian(uses)} {uses === 1 ? "value" : "values"} in the dataset
        </p>
      )}
    </li>
  );
}

function AndPill() {
  return <span className="inline-flex h-8 items-center self-center rounded-full bg-ink px-3 text-[12.5px] font-bold tracking-[0.06em] text-on-ink">AND</span>;
}

export default function MethodologyPage() {
  const m = dataset.model;
  const bases = Object.entries(m.languageBases);
  const langKeys = LANGUAGE_KEYS.filter((k) => k !== "Unknown");
  const baseMax = Math.max(...bases.flatMap(([, shares]) => langKeys.map((k) => shares[k] ?? 0)));
  const fields = [...new Set(dataset.rules.map((r) => r.field))];
  const usage = ruleUsage(properties);
  const stats = provenanceByField(properties);
  const totals = stats.reduce((t, r) => ({ High: t.High + r.High, Medium: t.Medium + r.Medium, Low: t.Low + r.Low }), { High: 0, Medium: 0, Low: 0 });
  const allValues = totals.High + totals.Medium + totals.Low;
  const knownCount = stats.reduce((n, r) => n + r.known, 0);
  const kindCount = (k: Evidence["kind"]) => dataset.evidence.filter((e) => e.kind === k).length;
  const kindParts: Segment[] = EVIDENCE_KINDS.map((k) => ({ key: k.kind, label: k.label, value: kindCount(k.kind), color: k.color }));

  // The worked example: JioHotstar under the brief's test brief, computed by the explorer's engine.
  const f = TEST_BRIEF_FILTERS;
  const example = runFilters(properties, f).find((x) => x.property.id === "jiohotstar");
  const exampleInputs = example
    ? [
        { label: "Monthly users (MAU)", level: example.reach.lead.mau.prov.confidence },
        ...(f.languages.length ? [{ label: "Language mix", level: example.property.audience.languageMix.prov.confidence }] : []),
        ...(isActive(f, "geography") && (f.metros.length || f.states.length) ? [{ label: "Place split", level: example.property.audience.geo.prov.confidence }] : []),
        ...(f.genders.length ? [{ label: "Gender split", level: example.property.audience.gender.prov.confidence }] : []),
        ...(f.ages.length ? [{ label: "Age split", level: example.property.audience.age.prov.confidence }] : []),
        ...(f.incomes.length ? [{ label: "Income split", level: example.property.audience.income.prov.confidence }] : []),
      ]
    : [];

  const toc = [
    { id: "filters", label: "How filters work", icon: <SlidersHorizontal className="size-4" aria-hidden="true" /> },
    { id: "reach", label: "Reach", icon: <Radar className="size-4" aria-hidden="true" /> },
    { id: "confidence", label: "Confidence", icon: <ShieldCheck className="size-4" aria-hidden="true" /> },
    { id: "model", label: "Model figures", icon: <Calculator className="size-4" aria-hidden="true" /> },
    { id: "rules", label: "Rules", icon: <FlaskConical className="size-4" aria-hidden="true" />, count: dataset.rules.length },
    { id: "ai", label: "AI use", icon: <Sparkles className="size-4" aria-hidden="true" /> },
    { id: "sources", label: "Evidence ledger", icon: <Library className="size-4" aria-hidden="true" />, count: dataset.evidence.length },
  ];

  const pipeline: readonly { icon: LucideIcon; title: string; text: string }[] = [
    { icon: FileSpreadsheet, title: "The brief's CSV", text: `${dataset.rows} rows, each with a name, type, CPM and monthly users.` },
    { icon: Library, title: "Research", text: `${groupIndian(dataset.evidence.length)} evidence rows, each from a page that was opened and read.` },
    { icon: FlaskConical, title: "Rules", text: `${dataset.rules.length} versioned, deterministic rules turn evidence and benchmarks into values.` },
    { icon: ShieldCheck, title: "Checks", text: "The build fails on any schema or invariant break; a blind audit and benchmark checks measure the rest." },
    { icon: LayoutGrid, title: "Explorer", text: "Every value shows Known or Estimated, its method, rule, confidence and sources." },
  ];

  const aside = (
    <section aria-labelledby="pipeline-title" className="grain rise rounded-[28px] p-3 shadow-[var(--shadow-card)] sm:p-4" style={{ "--i": 1 } as CSSProperties}>
      <div className="grain-panel h-full rounded-[22px] p-5 sm:p-6">
        <p className="eyebrow">Pipeline</p>
        <h2 id="pipeline-title" className="mt-1 text-[20px] font-semibold tracking-tight">
          From the CSV to what you see
        </h2>
        <ol className="mt-5">
          {pipeline.map((s, i) => {
            const Icon = s.icon;
            const last = i === pipeline.length - 1;
            return (
              <li key={s.title} className="relative flex gap-4 pb-5 last:pb-0">
                {!last && <span className="absolute bottom-0 left-[21px] top-12 w-px bg-outline-variant" aria-hidden="true" />}
                <span
                  className={clsx(
                    "relative inline-flex size-11 shrink-0 items-center justify-center rounded-[15px]",
                    last ? "bg-ink text-on-ink" : "bg-surface-lowest text-on-surface shadow-[inset_0_0_0_1px_var(--outline-variant)]",
                  )}
                  aria-hidden="true"
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="font-semibold">
                    <span className="mr-2 text-[13px] font-medium text-on-surface-variant tabular">0{i + 1}</span>
                    {s.title}
                  </p>
                  <p className="mt-0.5 text-[14px] leading-snug text-on-surface-variant">{s.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );

  return (
    <ReadingPage>
      <PageHero
        eyebrow="Methodology"
        icon={<BookOpen className="size-4" />}
        title="How every number is made"
        lead={
          <>
            <p>
              The CSV gives four facts per row: name, type, CPM and monthly users. Everything else was researched, with a source for each fact, or modelled from published
              benchmarks by versioned, deterministic rules. Version {dataset.version}; the build fails if any value breaks the schema or an invariant.
            </p>
            <p>
              How well it holds up is measured on the{" "}
              <Link href={dataset.audit ? "/quality#audit" : "/quality#benchmarks"} className="font-medium text-accent-ink underline underline-offset-4">
                Data quality page
              </Link>
              : {dataset.audit ? "a blind audit of the factual fields, " : ""}checks of the model against published figures it did not use, and sensitivity runs on the test
              brief.
            </p>
          </>
        }
        stats={[
          { label: "Facts per CSV row", value: 4, sub: "name, type, CPM, monthly users" },
          { label: "Evidence rows", value: groupIndian(dataset.evidence.length), sub: `${kindCount("official")} official · ${kindCount("secondary")} secondary · ${kindCount("benchmark")} benchmark` },
          { label: "Rules", value: dataset.rules.length, sub: "versioned and deterministic" },
          { label: "Labelled values", value: groupIndian(allValues), sub: `${pct(knownCount / allValues)} known, the rest estimated` },
        ]}
        aside={aside}
      />

      <OnThisPage items={toc} />

      <Section
        id="filters"
        icon={<SlidersHorizontal className="size-5" />}
        eyebrow="Filters"
        title="How filters work"
        lead={<p>Filters follow the brief&apos;s rules: values inside one filter widen the search, different filters narrow it, and nothing resets on its own.</p>}
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Card
            title="OR inside a filter, AND across filters"
            icon={<Workflow className="size-[18px]" />}
            tone="ink"
            className="md:col-span-2 xl:col-span-3"
            meta={<Tag tone="info">The test brief</Tag>}
          >
            <div className="flex flex-wrap items-stretch gap-2.5">
              <OrGroup label="Media type" values={["Video"]} />
              <AndPill />
              <OrGroup label="Environment" values={["App", "OTT", "CTV"]} />
              <AndPill />
              <OrGroup label="Language" values={["Hindi", "English"]} />
              <AndPill />
              <OrGroup label="Price" values={["Floor ≤ ₹250"]} />
            </div>
            <div className="mt-5 grid gap-x-8 gap-y-2 text-[14.5px] leading-relaxed text-on-surface-variant lg:grid-cols-2">
              <p>
                A property matches when every filter has at least one of its values. Here: any video screen on App, OTT or CTV, in Hindi or English, with a floor of ₹250 or
                less. Women 25–34 in the 8 metros then shrink each match&apos;s reach rather than remove it.
              </p>
              <p>
                Options never disappear: each shows how many properties it would return, even at 0. Changes in the filter panel wait for Apply; Clear all resets every filter
                at once.
              </p>
            </div>
          </Card>
          {(
            [
              {
                icon: MonitorSmartphone,
                title: "Checked per screen",
                text: "Platform, media type, environment and price are checked per screen (CSV row), and must all hold on the same screen, so a CTV floor can never pass for a mobile one.",
              },
              { icon: Shapes, title: "Property-wide", text: "Category, language and affinity look at the property as a whole. Affinity selects properties." },
              {
                icon: Users,
                title: "Audience shrinks reach",
                text: "Gender, age and household income never remove a property (every property has some women aged 25–34); they shrink its reach instead. To drop thin matches, set a minimum share of target users.",
              },
              {
                icon: MapPin,
                title: "Geography is targeting",
                text: "National properties serve every place; regional ones match their home states, or any place holding at least 1% of their users. Reach then counts only users in the selected places.",
              },
              {
                icon: EyeOff,
                title: "Hidden, never deleted",
                text: "Foreign-focused properties and those with no evidence of an India presence are hidden by default and counted in the results summary, one click away.",
              },
              { icon: IndianRupee, title: "“Under ₹250” means the floor", text: "“Under ₹250 CPM” is read as floor CPM ≤ ₹250 by default; the price filter switches between floor and rate-card CPM." },
            ] as const
          ).map((c, i) => {
            const Icon = c.icon;
            return (
              <Card key={c.title} title={c.title} icon={<Icon className="size-[18px]" />} className="rise" style={{ "--i": i } as CSSProperties}>
                <p className="text-[15px] leading-relaxed text-on-surface-variant">{c.text}</p>
              </Card>
            );
          })}
        </div>
      </Section>

      <Section
        id="reach"
        icon={<Radar className="size-5" />}
        eyebrow="Reach"
        title="Reach in filters"
        lead={<p>Reach is how many monthly users of a property fall inside your filters. Each filter multiplies the share before it.</p>}
      >
        <div className="card p-6 sm:p-8">
          <p className="eyebrow">The formula</p>
          <p className="sr-only">
            reach = MAU of the largest matching screen × the sum, over the selected languages and places, of language share × place share × income share there, × gender share ×
            age share
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2" aria-hidden="true">
            <Term tone="ink">reach</Term>
            <Op>=</Op>
            <Term tone="accent">MAU of the largest matching screen</Term>
            <Op>×</Op>
            <span className="inline-flex flex-wrap items-center gap-2 rounded-[18px] p-1.5 shadow-[inset_0_0_0_1.5px_var(--outline-variant)]">
              <span className="pl-1.5 text-[22px] font-light leading-none text-on-surface-variant">Σ</span>
              <span className="text-[12px] font-medium leading-tight text-on-surface-variant">
                over chosen
                <br />
                languages, places
              </span>
              <Term>language share</Term>
              <Op>×</Op>
              <Term>place share</Term>
              <Op>×</Op>
              <Term>income share there</Term>
            </span>
            <Op>×</Op>
            <Term>gender share</Term>
            <Op>×</Op>
            <Term>age share</Term>
          </div>
          <p className="mt-6 max-w-[95ch] text-[15px] leading-relaxed text-on-surface-variant">
            This treats gender, age and income as independent of each other and of language; income is applied per place because metro users skew richer. Screens are never added
            (the same people use several). Reach is rounded to whole users and never shows 0. Combined reach adds properties and may count people twice; the shortlist shows the
            exact bounds for unique people (at least the largest single reach, at most the sum). Every property&apos;s detail view shows this waterfall with its numbers.
          </p>
        </div>

        {example && (
          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card
              title={
                <span className="flex items-center gap-3">
                  <PropertyIcon id={example.property.id} name={example.property.name} size={36} />
                  <span>Worked example: {example.property.name} under the test brief</span>
                </span>
              }
              meta={
                <Link
                  href={`/?p=${example.property.id}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container px-3.5 text-[14px] font-medium transition-colors hover:bg-ink hover:text-on-ink"
                >
                  Open in the explorer
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              }
            >
              <Funnel
                steps={example.reach.steps.map((s, i) => ({
                  key: s.key,
                  label: i === 0 ? s.label : stepLabel(s.key, f, s.label),
                  valueText: groupIndian(Math.round(s.value)),
                  share: example.reach.mau ? s.value / example.reach.mau : 0,
                  factorText: i === 0 ? undefined : pct(s.factor, s.factor < 0.1 ? 1 : 0),
                }))}
              />
              <p className="mt-5 text-[14px] leading-relaxed text-on-surface-variant">
                Computed live by the same engine as the explorer, from the dataset on this page. Final reach {groupIndian(example.reach.reach)}, which is{" "}
                {pct(example.reach.targetShare, 1)} of the screen&apos;s monthly users.
              </p>
            </Card>
            <Card title="How confident is that number?" icon={<ShieldCheck className="size-[18px]" />}>
              <p className="text-[15px] leading-relaxed text-on-surface-variant">
                A reach figure is only as strong as its weakest input. Its confidence is the lowest among the inputs your filters use:
              </p>
              <ul className="mt-4 space-y-2">
                {exampleInputs.map((x) => (
                  <li key={x.label} className="flex items-center justify-between gap-3 rounded-[16px] bg-surface-low px-4 py-2.5">
                    <span className="text-[15px]">{x.label}</span>
                    <ConfBadge level={x.level} />
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-between gap-3 rounded-[16px] bg-ink px-4 py-3 text-on-ink">
                <span className="font-semibold">Reach confidence (lowest input)</span>
                <ConfBadge level={reachConfidence(example, f)} />
              </div>
            </Card>
          </div>
        )}
      </Section>

      <Section
        id="confidence"
        icon={<ShieldCheck className="size-5" />}
        eyebrow="Labels"
        title="Known, estimated and confidence"
        lead={<p>Every value carries two labels: where it comes from, and how much weight it can bear.</p>}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Card title={<StatusBadge status="known" />} className="rise">
            <p className="text-[15px] leading-relaxed">
              From the CSV or a source about the property itself.{" "}
              <span className="text-on-surface-variant">
                {groupIndian(knownCount)} of {groupIndian(allValues)} values ({pct(knownCount / allValues)}).
              </span>
            </p>
          </Card>
          <Card title={<StatusBadge status="estimated" />} className="rise" style={{ "--i": 1 } as CSSProperties}>
            <p className="text-[15px] leading-relaxed">
              Derived by a rule from benchmarks and evidence; the rule and its method are shown beside the value.{" "}
              <span className="text-on-surface-variant">
                {groupIndian(allValues - knownCount)} of {groupIndian(allValues)} values ({pct((allValues - knownCount) / allValues)}).
              </span>
            </p>
          </Card>
        </div>
        <ul className="mt-4 grid gap-4 md:grid-cols-3">
          {CONFIDENCE_LEVELS.map((c, i) => (
            <li key={c} className="card rise flex flex-col p-6" style={{ "--i": i + 2 } as CSSProperties}>
              <div className="flex items-center justify-between gap-3">
                <ConfBadge level={c} className="px-3 py-1 text-[14px]" />
                <span className="display-num text-[36px] tabular">{pct(totals[c] / allValues)}</span>
              </div>
              <p className="mt-4 flex-1 text-[15px] leading-relaxed">{LEVEL_TEXT[c]}</p>
              <Meter value={totals[c] / allValues} color={CONF_MARK[c]} className="mt-5" />
              <p className="mt-2 text-[13px] text-on-surface-variant tabular">
                {groupIndian(totals[c])} of {groupIndian(allValues)} labelled values
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 px-1 text-[15px] text-on-surface-variant">
          A row&apos;s reach confidence is the lowest confidence among the inputs your filters use (MAU, language mix, place split, gender, age, income).{" "}
          <Link href="/quality#confidence" className="font-medium text-accent-ink underline underline-offset-4">
            Confidence by field
          </Link>
        </p>
      </Section>

      <Section
        id="model"
        icon={<Calculator className="size-5" />}
        eyebrow="Model"
        title="Model figures"
        lead={<p>The benchmark figures every property starts from before its own evidence is applied.</p>}
      >
        <h3 className="mb-3 px-1 text-[19px] font-semibold tracking-tight">Language bases: share of users by main language (rule R-LANG)</h3>
        <div className="grid gap-4 lg:grid-cols-3">
          {bases.map(([name, shares], i) => {
            const meta = BASE_META[name] ?? { title: name, icon: Languages, source: "" };
            const Icon = meta.icon;
            return (
              <Card key={name} title={meta.title} icon={<Icon className="size-[18px]" />} level={4} className="rise" style={{ "--i": i } as CSSProperties}>
                {meta.source && <p className="-mt-2 mb-4 text-[13.5px] text-on-surface-variant">{meta.source}</p>}
                <HBars
                  dense
                  labelWidth="6.5rem"
                  scaleMax={baseMax}
                  items={langKeys.map((k) => ({ key: k, label: k, share: shares[k] ?? 0, value: shares[k] !== undefined ? pct(shares[k]!, 1) : "–" }))}
                />
              </Card>
            );
          })}
        </div>
        <p className="mt-3 px-1 text-[14px] text-on-surface-variant">
          Bars share one scale across the three bases. Each property keeps the languages it carries, weighted by depth (core 1, full 0.25, partial 0.05); company-reported
          shares override the model where they exist.
        </p>

        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <Card title="National household income mix, 2026 (rule R-INCOME)" icon={<Wallet className="size-[18px]" />}>
            <HBars
              labelWidth="10rem"
              items={INCOME_BANDS.map((b, i) => ({ key: b, label: b, sub: `${INCOME_RANGES[b]} a month`, share: m.nationalIncome[i]!, value: pct(m.nationalIncome[i]!, 1) }))}
            />
            <p className="mt-5 text-[14px] leading-relaxed text-on-surface-variant">
              PRICE ICE 360 class shares moved halfway from FY21 to FY31, class thresholds lifted by CPI ({m.cpiFactor.toFixed(4)}×, RBI) to{" "}
              {m.incomeThresholdsLakh.map((x) => `₹${x.toFixed(2)} lakh`).join(", ")} a year, Pareto α 1.5 within classes. Always Low confidence.
            </p>
          </Card>
          <Card title="Places (rules R-GEO, R-SKEW)" icon={<MapPin className="size-[18px]" />}>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[14px] text-on-surface-variant">Share of internet users in the 8 metros</p>
                <p className="display-num mt-1 text-[48px] tabular">{pct(m.metroShareOfInternetUsers, 1)}</p>
              </div>
              <p className="max-w-[18rem] pb-1 text-right text-[13px] leading-snug text-on-surface-variant">
                Census 2011 urban agglomerations, scaled to 2026, with TRAI subscription density
              </p>
            </div>
            <Meter value={m.metroShareOfInternetUsers} className="mt-3" />
            <div className="mt-7 border-t border-hairline pt-6">
              <p className="font-semibold">TV screens lean towards metros</p>
              <ul className="mt-3 space-y-3">
                <li>
                  <div className="flex justify-between gap-3 text-[14.5px]">
                    <span>CTV viewers in 1M+ cities (Ormax)</span>
                    <span className="font-semibold tabular">41%</span>
                  </div>
                  <Meter value={0.41} striped className="mt-1.5" />
                </li>
                <li>
                  <div className="flex justify-between gap-3 text-[14.5px]">
                    <span>Internet users in 1M+ cities (IAMAI–Kantar ICUBE)</span>
                    <span className="font-semibold tabular">23%</span>
                  </div>
                  <Meter value={0.23} color="var(--mark-muted)" className="mt-1.5" />
                </li>
              </ul>
              <p className="mt-4 rounded-[16px] bg-surface-low px-4 py-3 text-[14.5px]">
                Odds ratio (41 ÷ 59) ÷ (23 ÷ 77) = <span className="font-semibold tabular">×{m.ctvMetroSkew.toFixed(2)}</span> on the odds of a CTV user being in a metro.
              </p>
              <p className="mt-3 text-[13.5px] leading-relaxed text-on-surface-variant">
                JioHotstar&apos;s CTV screen uses its own published 61% top-8-metro share instead. Phone and web screens use ×1.
              </p>
            </div>
          </Card>
        </div>
      </Section>

      <Section
        id="rules"
        icon={<FlaskConical className="size-5" />}
        eyebrow={`${dataset.rules.length} rules`}
        title="Every rule"
        lead={<p>Each estimated value names the rule that produced it; its &ldquo;Rule&rdquo; link in the detail view lands here.</p>}
      >
        <ul className="mb-8 flex flex-wrap gap-2" aria-label="Rules by field">
          {fields.map((field) => {
            const list = dataset.rules.filter((r) => r.field === field);
            return (
              <li key={field}>
                <a
                  href={list.length > 4 ? `#rules-${slug(field)}` : `#rule-${list[0]!.id}`}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full bg-surface-lowest px-3.5 text-[14px] font-medium shadow-[inset_0_0_0_1px_var(--outline-variant)] transition-colors hover:bg-ink hover:text-on-ink"
                >
                  {field}
                  <span className="rounded-full bg-surface-container px-1.5 text-[12px] font-semibold leading-5 text-on-surface tabular">{list.length}</span>
                </a>
              </li>
            );
          })}
        </ul>
        {/* Single rules flow as a masonry of cards; a field with many short rules gets its own grid. */}
        <ul className="gap-4 md:columns-2 2xl:columns-3">
          {dataset.rules
            .filter((r) => dataset.rules.filter((x) => x.field === r.field).length <= 4)
            .map((r) => (
              <RuleCard key={r.id} rule={r} uses={usage.get(r.id) ?? 0} />
            ))}
        </ul>
        {fields
          .filter((field) => dataset.rules.filter((r) => r.field === field).length > 4)
          .map((field) => (
            <div key={field} id={`rules-${slug(field)}`} className="mt-10 scroll-mt-40">
              <h3 className="mb-3 px-1 text-[19px] font-semibold tracking-tight">
                {field} rules <span className="font-normal text-on-surface-variant">· one per affinity: the evidence a property needs to carry it</span>
              </h3>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {dataset.rules
                  .filter((r) => r.field === field)
                  .map((r) => (
                    <RuleCard key={r.id} rule={r} uses={usage.get(r.id) ?? 0} compact />
                  ))}
              </ul>
            </div>
          ))}
      </Section>

      <Section
        id="ai"
        icon={<Sparkles className="size-5" />}
        eyebrow="AI"
        title="AI use in the product"
        lead={<p>Two optional helpers use a language model (open-weight gpt-oss-20b on Groq, strict JSON schema, validated again on the server). Neither can change the data.</p>}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Paste a brief" icon={<WandSparkles className="size-[18px]" />} tone="accent">
            <ul className="space-y-3 text-[15px] leading-relaxed">
              <li className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>Maps the words of a brief to the fixed filter lists. A rule parser always runs first.</span>
              </li>
              <li className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>The model can only fill filters the rules left empty, never prices, numbers or sources. Its values are marked, and nothing applies until you choose.</span>
              </li>
              <li className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>Without a key or a connection, the rule parser works alone.</span>
              </li>
            </ul>
          </Card>
          <Card title="Analyze my choices" icon={<Sparkles className="size-[18px]" />} tone="accent">
            <ul className="space-y-3 text-[15px] leading-relaxed">
              <li className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>The server rebuilds your shortlist plan from your filters and budget, and sends the model only that plan&apos;s own figures.</span>
              </li>
              <li className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>
                  Every number in the answer must match a figure from your plan. A list line that fails is dropped; if the headline or summary fails, the rule-based read-out is
                  shown instead.
                </span>
              </li>
              <li className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>Without a key, a connection or a valid answer, the same rule-based read-out appears, labelled Rules.</span>
              </li>
            </ul>
          </Card>
        </div>
        <div className="mt-4 flex items-start gap-4 rounded-[28px] bg-ink p-6 text-on-ink sm:p-7">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--on-ink)_14%,var(--ink))]" aria-hidden="true">
            <X className="size-5" />
          </span>
          <p className="text-[16px] leading-relaxed">
            <span className="font-semibold">What AI never does: </span>
            no data value, split or source in this app was produced by an AI at runtime. Every figure comes from the CSV, a cited source or a rule on this page.
          </p>
        </div>
      </Section>

      <Section
        id="sources"
        icon={<Library className="size-5" />}
        eyebrow={`${groupIndian(dataset.evidence.length)} rows`}
        title="Evidence ledger"
        lead={
          <p>
            Every source a value cites. Each page was opened and read; figures from search snippets were not used. Kinds:{" "}
            {EVIDENCE_KINDS.map((k, i) => (
              <span key={k.kind}>
                {i > 0 && (i === EVIDENCE_KINDS.length - 1 ? " and " : ", ")}
                {k.label.toLowerCase()} ({k.about})
              </span>
            ))}
            .
          </p>
        }
      >
        <div className="card ledger overflow-hidden">
          <div className="flex flex-col gap-5 border-b border-hairline p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1 lg:max-w-[46%]">
              <SegmentedBar parts={kindParts} label={kindParts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ")} tall />
              <Legend className="mt-3 text-[13.5px]" items={kindParts.map((p) => ({ key: p.key, label: p.label, color: p.color, value: p.value }))} />
            </div>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Show sources of one kind</legend>
              {[{ kind: "all", label: "All", n: dataset.evidence.length, color: null as string | null }, ...EVIDENCE_KINDS.map((k) => ({ kind: k.kind, label: k.label, n: kindCount(k.kind), color: k.color }))].map(
                (k) => (
                  <label key={k.kind} className="ledger-pill">
                    <input type="radio" name="ledger-kind" id={`ledger-${k.kind}`} value={k.kind} defaultChecked={k.kind === "all"} className="sr-only" />
                    {k.color && <span className="inline-block size-2.5 rounded-full" style={{ background: k.color }} aria-hidden="true" />}
                    {k.label}
                    <span className="ledger-count tabular">{k.n}</span>
                  </label>
                ),
              )}
            </fieldset>
          </div>
          {/* Positioned, so screen-reader-only text in the cells scrolls and clips with the table. */}
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[900px] text-[14px]">
              <caption className="sr-only">Evidence ledger: every source cited by a value</caption>
              <thead className="bg-surface-low text-left text-[12.5px] text-on-surface-variant">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">
                    ID
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Property · field
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Value
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Source
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Kind
                  </th>
                </tr>
              </thead>
              <tbody>
                {dataset.evidence.map((e) => {
                  const kind = EVIDENCE_KINDS.find((k) => k.kind === e.kind);
                  const host = /^https?:\/\//.test(e.url) ? hostname(e.url) : null;
                  const showHost = host !== null && host.toLowerCase() !== e.publisher.toLowerCase().replace(/^www\./, "");
                  return (
                    <tr key={e.id} id={e.id} data-kind={e.kind} className="scroll-mt-40 border-t border-hairline align-top target:bg-accent-soft">
                      <td className="whitespace-nowrap px-5 py-3">
                        <span className="rounded-[7px] bg-surface-container px-1.5 py-0.5 font-mono text-[12.5px] font-semibold">{e.id}</span>
                        <span className="mt-1 block text-[12px] text-on-surface-variant">{e.ref}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-medium">{e.property}</span>
                        <span className="block text-on-surface-variant">{e.field}</span>
                      </td>
                      <td className="max-w-[360px] px-3 py-3">
                        {e.value}
                        {e.note && <span className="mt-0.5 block text-[13px] text-on-surface-variant">{e.note}</span>}
                      </td>
                      <td className="max-w-[300px] px-3 py-3">
                        {host ? (
                          <a href={e.url} target="_blank" rel="noopener noreferrer" className="group/s inline-flex items-start gap-1 font-medium text-accent-ink hover:underline">
                            <span>{e.publisher}</span>
                            <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 transition-transform group-hover/s:-translate-y-px group-hover/s:translate-x-px" aria-hidden="true" />
                            <span className="sr-only"> (opens in a new tab)</span>
                          </a>
                        ) : (
                          <span className="font-medium">{e.publisher}</span>
                        )}
                        <span className="block text-[12.5px] text-on-surface-variant">
                          {showHost && <>{host} · </>}
                          {e.pageDate} · retrieved {e.retrieved}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-2.5 py-0.5 text-[12.5px] font-medium">
                          {kind && <span className="inline-block size-2 rounded-full" style={{ background: kind.color }} aria-hidden="true" />}
                          {kind?.label ?? e.kind}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Section>
    </ReadingPage>
  );
}

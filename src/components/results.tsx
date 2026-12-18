"use client";
// Results: the summary tiles (rule 4), the toolbar (sort, layout, export), the card grid and the
// sortable table (rule 5), pagination, and the empty state that names the filter to loosen (rule 6).
import clsx from "clsx";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Globe,
  IndianRupee,
  LayoutGrid,
  MonitorPlay,
  Plus,
  RotateCcw,
  SearchX,
  ShieldCheck,
  Smartphone,
  Table2,
  Tv,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { AGE_BANDS, AGE_LABELS, CONFIDENCE_LEVELS, METROS, type Confidence } from "@/domain/enums";
import { languageSummary, reachConfidence, whyLine } from "@/domain/explain";
import { activeCount, isActive, type Filters, type Match, type Relaxation } from "@/domain/filters";
import { compact, groupIndian, inr, plural, sharePct } from "@/domain/format";
import { SORT_OPTIONS, type SortKey, type SortState } from "@/domain/sort";
import type { Summary } from "@/domain/summary";
import { DotColumns, DotsRow, Legend, SegmentedBar, StripPlot } from "./charts";
import { CONF_MARK, ConfBadge, MetroBar, PropertyIcon, Tag } from "./ui";

const ENV_SHORT: Record<string, string> = { App: "app", OTT: "OTT", CTV: "CTV", "Web/mWeb": "web" };
const ENV_ICON: Record<string, LucideIcon> = { App: Smartphone, OTT: MonitorPlay, CTV: Tv, "Web/mWeb": Globe };
const uniq = <T,>(xs: T[]): T[] => [...new Set(xs)];
const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** Mouse users can click anywhere on a row or card; keyboard and screen-reader users use the name button.
 *  Clicks on controls inside the row, and text selections, are left alone. */
function openFromRow(e: MouseEvent, open: () => void) {
  if ((e.target as HTMLElement).closest("button, a, input, label, select, textarea")) return;
  if (window.getSelection()?.toString()) return;
  open();
}

/** Row subline as in the mockup: "Merged: web + app · Medium" or "Audience estimated · Low". */
export function rowSubline(m: Match, f: Filters): { text: string; conf: ReturnType<typeof reachConfidence> } {
  const p = m.property;
  const conf = reachConfidence(m, f);
  if (p.surfaces.length > 1) {
    const envs = [...new Set(p.surfaces.map((s) => s.environment.value))];
    const what = envs.length === 1 ? `${p.surfaces.length} ${ENV_SHORT[envs[0]!]} listings` : envs.map((e) => ENV_SHORT[e]).join(" + ");
    return { text: `Merged: ${what}`, conf };
  }
  const audience = f.languages.length || isActive(f, "geography") || f.genders.length || f.ages.length || f.incomes.length;
  return { text: audience ? "Audience estimated" : "MAU from the CSV", conf };
}

export function rowTags(m: Match): ReactNode[] {
  const p = m.property;
  const out: ReactNode[] = [];
  if (p.relevance.value === "Foreign-focused") out.push(<Tag key="foreign" tone="error">Foreign-focused</Tag>);
  if (p.relevance.value === "India presence not verified") out.push(<Tag key="unverified" tone="error">Not verified in India</Tag>);
  const verdicts = new Set(m.surfaces.map((s) => s.mau.check.verdict));
  if (verdicts.has("contradicted")) out.push(<Tag key="mau" tone="warn">MAU contradicted</Tag>);
  else if (verdicts.has("questioned")) out.push(<Tag key="mau" tone="warn">MAU questioned</Tag>);
  if (m.surfaces.some((s) => s.cpm.outlier)) out.push(<Tag key="cpm" tone="warn">CPM outlier capped</Tag>);
  if (p.flags.some((fl) => fl.kind === "minors")) out.push(<Tag key="minors" tone="warn">Many under-18 users</Tag>);
  return out;
}

function TileHead({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="eyebrow">{children}</span>
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant" aria-hidden="true">
        <Icon className="size-[18px]" />
      </span>
    </div>
  );
}

/**
 * Rule 4 as four tiles: the true count, the average CPM with every CPM on a strip, the combined
 * reach with where it lives, and how much of it rests on High, Medium or Low confidence inputs.
 */
export function SummaryTiles({
  summary,
  matches,
  filters,
  total,
  hidden,
  showForeign,
  onToggleForeign,
}: {
  summary: Summary;
  matches: readonly Match[];
  filters: Filters;
  total: number;
  hidden: number;
  showForeign: boolean;
  onToggleForeign: () => void;
}) {
  const n = summary.count;
  const cpms = matches.map((m) => m.reach.lead.cpm.effective);
  const lo = cpms.length ? Math.floor(Math.min(...cpms) / 50) * 50 : 0;
  const hiRaw = cpms.length ? Math.ceil(Math.max(...cpms) / 50) * 50 : 50;
  const hi = hiRaw > lo ? hiRaw : lo + 50;

  const metroSum = METROS.map((_, i) => matches.reduce((s, m) => s + (m.reach.metro[i] ?? 0), 0));
  const restSum = matches.reduce((s, m) => s + m.reach.rest, 0);
  const placed = metroSum.reduce((a, b) => a + b, 0) + restSum;
  const metroShare = placed > 0 ? metroSum.reduce((a, b) => a + b, 0) / placed : 0;
  const topMetros = METROS.map((m, i) => ({ m, v: metroSum[i]! }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 3);

  const conf: Record<Confidence, number> = { High: 0, Medium: 0, Low: 0 };
  for (const m of matches) conf[reachConfidence(m, filters)]++;
  const confParts = CONFIDENCE_LEVELS.map((c) => ({ key: c, label: c, value: conf[c], color: CONF_MARK[c] }));
  const most = [...CONFIDENCE_LEVELS].sort((a, b) => conf[b] - conf[a])[0]!;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="summary">
      <div className="card flex flex-col p-5 sm:p-6">
        <TileHead icon={LayoutGrid}>Matches</TileHead>
        <p className="mt-4" aria-live="polite" aria-atomic="true">
          <span className="display-num block text-[clamp(2.75rem,4.4vw,3.6rem)]">{groupIndian(n)}</span>{" "}
          <span className="mt-2 block text-[15px] font-medium">{n === 1 ? "property matches" : "properties match"}</span>
        </p>
        <DotsRow total={total} filled={n} label={`${n} of ${total} properties in the dataset`} size={10} className="mt-4" />
        <p className="mt-2 text-[13px] text-on-surface-variant">of {total} properties in the dataset</p>
        <div className="mt-auto pt-4">
          {hidden > 0 && !showForeign && (
            <button type="button" onClick={onToggleForeign} className="btn btn-soft min-h-10 w-full justify-start px-3 text-left text-[13.5px] font-medium whitespace-normal">
              <Eye className="size-4 shrink-0" aria-hidden="true" />
              <span>
                {hidden} hidden: foreign-focused or not verified in India · <span className="font-semibold underline underline-offset-2">Show</span>
              </span>
            </button>
          )}
          {showForeign && (
            <button
              type="button"
              onClick={onToggleForeign}
              className="btn min-h-10 w-full justify-start bg-error-container px-3 text-left text-[13.5px] font-medium whitespace-normal text-on-error-container"
            >
              <EyeOff className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Including foreign-focused and unverified · <span className="font-semibold underline underline-offset-2">Hide them</span>
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="card flex flex-col p-5 sm:p-6">
        <TileHead icon={IndianRupee}>Price</TileHead>
        <p className="mt-4">
          <span className="block text-[15px] font-medium">Avg CPM</span>{" "}
          <span className="display-num mt-1 block text-[clamp(2.75rem,4.4vw,3.6rem)]">{summary.avgCpm !== null ? inr(summary.avgCpm) : "–"}</span>
        </p>
        <p className="mt-2 text-[13.5px] text-on-surface-variant">
          rate card{summary.avgFloor !== null && <> · floor {inr(summary.avgFloor)} (est.)</>}
        </p>
        {cpms.length > 0 && (
          <div className="mt-auto pt-4">
            <StripPlot
              points={matches.map((m) => ({ key: m.property.id, value: m.reach.lead.cpm.effective, label: m.property.name }))}
              min={lo}
              max={hi}
              reference={summary.avgCpm !== null ? { value: summary.avgCpm, label: "avg" } : undefined}
              format={inr}
              ariaLabel={`CPM of each match, from ${inr(Math.min(...cpms))} to ${inr(Math.max(...cpms))}`}
              height={64}
            />
          </div>
        )}
      </div>

      <div className="card flex flex-col p-5 sm:p-6">
        <TileHead icon={Users}>Reach</TileHead>
        <p className="mt-4">
          <span className="display-num block text-[clamp(2.75rem,4.4vw,3.6rem)]">{n > 0 ? compact(summary.combinedReach) : "–"}</span>{" "}
          <span className="mt-2 block text-[15px] font-medium">
            combined reach <span className="font-normal text-on-surface-variant">(may overlap)</span>
          </span>
        </p>
        <p className="mt-2 text-[13.5px] text-on-surface-variant">Summed across properties: one person on two properties counts twice.</p>
        {placed > 0 && (
          <div className="mt-auto pt-4">
            <MetroBar metro={metroSum} rest={restSum} max={placed} />
            <p className="mt-2 text-[13px] text-on-surface-variant">
              <span className="font-semibold text-on-surface tabular">{sharePct(metroShare)}</span> in the 8 metros
              {topMetros.length > 0 && <> · most in {topMetros.map((x) => x.m).join(", ")}</>}
            </p>
          </div>
        )}
      </div>

      <div className="card flex flex-col p-5 sm:p-6">
        <TileHead icon={ShieldCheck}>Confidence</TileHead>
        <p className="mt-4">
          <span className="display-num block text-[clamp(2.75rem,4.4vw,3.6rem)]">{n > 0 ? `${conf.High + conf.Medium}/${n}` : "–"}</span>{" "}
          <span className="mt-2 block text-[15px] font-medium">reach estimates rated High or Medium</span>
        </p>
        {n > 0 && (
          <div className="mt-auto pt-4">
            <SegmentedBar parts={confParts} label={`Reach confidence: ${conf.High} High, ${conf.Medium} Medium, ${conf.Low} Low`} tall />
            <Legend className="mt-3" items={confParts.map((p) => ({ key: p.key, label: p.label, color: p.color, value: p.value }))} />
            <p className="mt-2 text-[13px] text-on-surface-variant">Mostly {most}: the weakest input behind each reach figure.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export type ResultsView = "grid" | "table";

export function ResultsToolbar({
  sort,
  onSort,
  view,
  onView,
  dirty,
  onExport,
  total,
}: {
  sort: SortState;
  onSort: (s: SortState) => void;
  view: ResultsView;
  onView: (v: ResultsView) => void;
  dirty: boolean;
  onExport: () => void;
  total: number;
}) {
  const groups = uniq(SORT_OPTIONS.map((o) => o.group));
  const views: [ResultsView, string, LucideIcon][] = [
    ["grid", "Grid view", LayoutGrid],
    ["table", "Table view", Table2],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Layout" className="hidden items-center gap-1 rounded-full bg-surface-lowest p-1 shadow-[inset_0_0_0_1px_var(--outline-variant)] md:inline-flex">
        {views.map(([v, label, Icon]) => (
          <button
            key={v}
            type="button"
            onClick={() => onView(v)}
            aria-pressed={view === v}
            className={clsx(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-colors",
              view === v ? "bg-ink text-on-ink shadow-[var(--shadow-pill)]" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="inline-flex items-center gap-1 rounded-full bg-surface-lowest p-1 pl-4 shadow-[inset_0_0_0_1px_var(--outline-variant)]">
        <label htmlFor="sort-select" className="text-[14px] text-on-surface-variant">
          Sort
        </label>
        <span className="relative">
          <select
            id="sort-select"
            value={sort.key}
            onChange={(e) => onSort({ key: e.target.value as SortKey, dir: e.target.value === "name" ? "asc" : "desc" })}
            className="h-9 max-w-[52vw] cursor-pointer appearance-none truncate rounded-full bg-transparent pl-1.5 pr-8 text-[15px] font-semibold text-on-surface hover:bg-surface-container"
          >
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {SORT_OPTIONS.filter((o) => o.group === g).map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-on-surface-variant" aria-hidden="true" />
        </span>
        <button
          type="button"
          onClick={() => onSort({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })}
          className="inline-flex size-9 items-center justify-center rounded-full bg-surface-container transition-colors hover:bg-surface-high"
          aria-label={sort.dir === "asc" ? "Ascending; switch to descending" : "Descending; switch to ascending"}
          title={sort.dir === "asc" ? "Ascending" : "Descending"}
        >
          {sort.dir === "asc" ? <ArrowUp className="size-4" aria-hidden="true" /> : <ArrowDown className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {dirty && <Tag tone="warn">Showing the last applied filters</Tag>}
      <button type="button" onClick={onExport} disabled={total === 0} className="btn btn-outline ml-auto min-h-11 text-[15px]">
        <Download className="size-4" aria-hidden="true" />
        Export CSV
      </button>
    </div>
  );
}

export interface ResultsProps {
  rows: readonly Match[];
  filters: Filters;
  sort: SortState;
  onSort: (s: SortState) => void;
  maxReach: number;
  avgTarget: number | null;
  shortlist: ReadonlySet<string>;
  onToggleShortlist: (id: string) => void;
  onOpen: (id: string) => void;
  whyCount: number;
}

function ShortlistToggle({ name, on, onToggle, className }: { name: string; on: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={`Shortlist ${name}`}
      title={on ? "In your shortlist: select to remove" : "Add to your shortlist"}
      className={clsx(
        "icon-btn transition-[background-color,color,box-shadow,transform] duration-200",
        on ? "bg-ink text-on-ink shadow-[var(--shadow-pill)] hover:shadow-[var(--shadow-pill)]" : "hover:bg-surface-container",
        className,
      )}
    >
      {on ? <Check className="size-[18px]" strokeWidth={2.6} aria-hidden="true" /> : <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />}
    </button>
  );
}

function EnvChips({ m }: { m: Match }) {
  const envs = uniq(m.surfaces.map((s) => s.environment.value));
  return (
    <>
      {envs.map((e) => {
        const Icon = ENV_ICON[e] ?? Globe;
        return (
          <span key={e} className="inline-flex items-center gap-1 rounded-full bg-surface-container px-2 py-0.5 text-[12.5px] font-medium text-on-surface">
            <Icon className="size-3.5 text-on-surface-variant" aria-hidden="true" />
            {e}
          </span>
        );
      })}
    </>
  );
}

function ResultCard({ m, i, f, maxReach, avgTarget, on, onToggle, onOpen, why }: { m: Match; i: number; f: Filters; maxReach: number; avgTarget: number | null; on: boolean; onToggle: () => void; onOpen: () => void; why: boolean }) {
  const p = m.property;
  const r = m.reach;
  const sub = rowSubline(m, f);
  const tags = rowTags(m);
  const index = avgTarget ? r.targetShare / avgTarget : null;
  const media = uniq(m.surfaces.flatMap((s) => s.mediaTypes.value));
  const primary = p.categories.find((c) => c.role === "primary")?.category ?? p.categories[0]?.category;
  const ages = p.audience.age.pct;
  const c = r.lead.cpm;
  return (
    <li
      className={clsx(
        "card lift rise group relative flex cursor-pointer flex-col p-5 sm:p-6",
        on && "bg-[color-mix(in_oklab,var(--accent-soft)_55%,var(--surface-lowest))] ring-2 ring-[var(--accent)]",
      )}
      style={vars({ "--i": i })}
      onClick={(e) => openFromRow(e, onOpen)}
      data-testid="result-card"
      data-property={p.id}
      data-reach={r.reach}
      data-target={r.targetShare}
      data-cpm={c.effective}
      data-floor={r.lead.floor.value}
    >
      <div className="flex items-start gap-4">
        <PropertyIcon id={p.id} name={p.name} size={56} eager={i < 6} />
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="text-[19px] font-semibold leading-tight tracking-tight">
            <button type="button" onClick={onOpen} className="rounded-md text-left transition-colors hover:text-accent-ink">
              {p.name}
            </button>
          </h3>
          <p className="mt-1 truncate text-[14px] text-on-surface-variant">
            {primary}
            {media.length > 0 ? ` · ${media.join(" + ")}` : " · no verified ad format"}
          </p>
        </div>
        <ShortlistToggle name={p.name} on={on} onToggle={onToggle} />
      </div>

      <div className="mt-3.5 flex flex-wrap gap-1.5">
        <EnvChips m={m} />
        {tags}
      </div>

      <p className="line-clamp-3 mt-3 text-[14.5px] leading-relaxed text-on-surface-variant">{p.about}</p>

      <div className="mt-5 flex items-end justify-between gap-4" data-testid="card-reach">
        <div className="min-w-0">
          <p className="eyebrow">Reach in filters</p>
          <p className="display-num mt-2 text-[44px]">{compact(r.reach)}</p>
          <p className="mt-2 text-[13.5px] text-on-surface-variant tabular">
            {sharePct(r.targetShare)} of {compact(r.mau)} MAU
            {index !== null && <> · {index.toFixed(1)}× avg fit</>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-center">
          <DotColumns
            values={ages}
            selected={AGE_BANDS.map((b) => f.ages.includes(b))}
            rows={5}
            title={`Age split: ${AGE_BANDS.map((b, k) => `${AGE_LABELS[b]} ${ages[k]}%`).join(", ")}`}
          />
          <span className="mt-1.5 text-[11.5px] font-medium text-on-surface-variant">Age 18 → 55+</span>
        </div>
      </div>
      <MetroBar metro={r.metro} rest={r.rest} max={maxReach} className="mt-4" />

      <dl className="well mt-4 grid grid-cols-3 divide-x divide-hairline py-3 text-center">
        <div className="px-2">
          <dt className="text-[12px] font-medium text-on-surface-variant">CPM</dt>
          <dd className="mt-0.5 text-[17px] font-semibold tabular">{inr(c.effective)}</dd>
          {c.outlier && <dd className="text-[11.5px] text-on-surface-variant">capped from {inr(c.original)}</dd>}
          {c.prov.ruleId === "R-CPM-TPL" && <dd className="text-[11.5px] text-on-surface-variant">template rate</dd>}
        </div>
        <div className="px-2">
          <dt className="text-[12px] font-medium text-on-surface-variant">Floor (est.)</dt>
          <dd className="mt-0.5 text-[17px] font-semibold tabular">{inr(r.lead.floor.value)}</dd>
        </div>
        <div className="min-w-0 px-2">
          <dt className="text-[12px] font-medium text-on-surface-variant">Language</dt>
          <dd className="mt-0.5 truncate text-[17px] font-semibold" title={p.languages.map((l) => l.language).join(", ") || undefined}>
            {languageSummary(p)}
          </dd>
        </div>
      </dl>

      {why && (
        <p className="mt-3.5 rounded-2xl bg-accent-soft/60 px-3.5 py-2.5 text-[14px] leading-snug">
          <span className="font-semibold">Why it&apos;s in the plan: </span>
          <span className="text-on-surface-variant">{whyLine(m, f, avgTarget)}</span>
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <span className="min-w-0 truncate text-[13.5px] text-on-surface-variant" title="How the reach figure was built">
          {sub.text}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <ConfBadge level={sub.conf} prefix="Reach" />
          <ArrowUpRight className="size-[18px] text-on-surface-variant transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </li>
  );
}

/** The default layout: one card per property, with its icon, description and key numbers. */
export function ResultsGrid({ rows, filters, maxReach, avgTarget, shortlist, onToggleShortlist, onOpen, whyCount }: ResultsProps) {
  const showWhy = activeCount(filters) > 0;
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3" data-testid="results-cards" aria-label="Matching properties">
      {rows.map((m, i) => (
        <ResultCard
          key={m.property.id}
          m={m}
          i={i}
          f={filters}
          maxReach={maxReach}
          avgTarget={avgTarget}
          on={shortlist.has(m.property.id)}
          onToggle={() => onToggleShortlist(m.property.id)}
          onOpen={() => onOpen(m.property.id)}
          why={showWhy && i < whyCount}
        />
      ))}
    </ul>
  );
}

function SortHeader({ label, k, sort, onSort, num, className, sub }: { label: string; k: SortKey; sort: SortState; onSort: (s: SortState) => void; num?: boolean; className?: string; sub?: string }) {
  const active = sort.key === k;
  const next = (): SortState => (active ? { key: k, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: k, dir: k === "name" ? "asc" : "desc" });
  return (
    <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={clsx("px-3 py-2 font-semibold", num ? "num text-right" : "text-left", className)}>
      <button
        type="button"
        onClick={() => onSort(next())}
        className={clsx("inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 transition-colors hover:bg-surface-container", num && "flex-row-reverse", active && "text-on-surface")}
      >
        <span className={num ? "text-right" : "text-left"}>
          {label}
          {sub && <span className="block text-[12px] font-normal normal-case tracking-normal text-on-surface-variant">{sub}</span>}
        </span>
        <span className={clsx("inline-flex size-6 items-center justify-center rounded-full", active ? "bg-ink text-on-ink" : "text-on-surface-variant opacity-40")}>
          {active && sort.dir === "asc" ? <ArrowUp className="size-3.5" aria-hidden="true" /> : <ArrowDown className="size-3.5" aria-hidden="true" />}
        </span>
      </button>
    </th>
  );
}

function cpmCell(m: Match) {
  const c = m.reach.lead.cpm;
  return (
    <>
      <span className="tabular font-semibold">{groupIndian(c.effective)}</span>
      {c.outlier && <span className="block text-xs text-on-surface-variant">capped from {c.original}</span>}
      {c.prov.ruleId === "R-CPM-TPL" && <span className="block text-xs text-on-surface-variant">template rate</span>}
    </>
  );
}

/** The dense layout: every numeric column sorts both ways from its header (rule 5). */
export function ResultsTable({ rows, filters, sort, onSort, maxReach, avgTarget, shortlist, onToggleShortlist, onOpen, whyCount }: ResultsProps) {
  const showWhy = activeCount(filters) > 0;
  return (
    <div className="card relative overflow-x-auto p-2">
      <table className="w-full border-collapse text-[15px]" data-testid="results-table">
        <caption className="sr-only">Matching properties. Select a property name to see every field, its method and confidence.</caption>
        <thead className="text-[13px] text-on-surface-variant">
          <tr className="border-b border-outline-variant">
            <th scope="col" className="w-14 px-3 py-2 text-left">
              <span className="sr-only">Shortlist</span>
            </th>
            <SortHeader label="Property" k="name" sort={sort} onSort={onSort} />
            <th scope="col" className="px-3 py-2 text-left font-semibold">
              Environment
            </th>
            <th scope="col" className="px-3 py-2 text-left font-semibold">
              Media
            </th>
            <SortHeader label="Reach (MAU)" sub="in current filters" k="reach" sort={sort} onSort={onSort} className="min-w-56" />
            <SortHeader label="Target %" sub="of the property's MAU" k="target" sort={sort} onSort={onSort} num />
            <SortHeader label="CPM (₹)" sub="rate card" k="cpm" sort={sort} onSort={onSort} num />
            <SortHeader label="Floor (₹)" sub="estimated" k="floor" sort={sort} onSort={onSort} num />
            <th scope="col" className="px-3 py-2 text-left font-semibold">
              Language
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m, i) => {
            const p = m.property;
            const sub = rowSubline(m, filters);
            const tags = rowTags(m);
            const index = avgTarget ? m.reach.targetShare / avgTarget : null;
            const on = shortlist.has(p.id);
            return [
              <tr
                key={p.id}
                className={clsx(
                  "cursor-pointer align-top transition-colors hover:bg-surface-low",
                  on && "bg-[color-mix(in_oklab,var(--accent-soft)_60%,transparent)] hover:bg-[color-mix(in_oklab,var(--accent-soft)_80%,transparent)]",
                  !(showWhy && i < whyCount) && "border-b border-outline-variant last:border-b-0",
                )}
                onClick={(e) => openFromRow(e, () => onOpen(p.id))}
                data-testid="result-row"
                data-property={p.id}
                data-reach={m.reach.reach}
                data-target={m.reach.targetShare}
                data-cpm={m.reach.lead.cpm.effective}
                data-floor={m.reach.lead.floor.value}
              >
                <td className="px-3 py-3">
                  <ShortlistToggle name={p.name} on={on} onToggle={() => onToggleShortlist(p.id)} className="size-10" />
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-start gap-3">
                    <PropertyIcon id={p.id} name={p.name} size={40} eager={i < 8} />
                    <div className="min-w-0">
                      <button type="button" onClick={() => onOpen(p.id)} className="rounded-md text-left font-semibold text-on-surface transition-colors hover:text-accent-ink">
                        {p.name}
                      </button>
                      <span className="block text-[13.5px] text-on-surface-variant" title="Confidence of the reach figure in the current filters">
                        {sub.text} · {sub.conf}
                      </span>
                      {tags.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{tags}</span>}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">{uniq(m.surfaces.map((s) => s.environment.value)).join(", ")}</td>
                <td className="px-3 py-3">{uniq(m.surfaces.flatMap((s) => s.mediaTypes.value)).join(", ") || "None verified"}</td>
                <td className="px-3 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="tabular font-semibold">{compact(m.reach.reach)}</span>
                    <span className="tabular text-[13px] text-on-surface-variant">of {compact(m.reach.mau)} MAU</span>
                  </div>
                  <MetroBar metro={m.reach.metro} rest={m.reach.rest} max={maxReach} className="mt-1.5" />
                </td>
                <td className="num px-3 py-3 text-right">
                  <span className="tabular font-semibold">{sharePct(m.reach.targetShare)}</span>
                  {index !== null && <span className="block text-xs text-on-surface-variant">{index.toFixed(1)}× avg</span>}
                </td>
                <td className="num px-3 py-3 text-right">{cpmCell(m)}</td>
                <td className="num px-3 py-3 text-right">
                  <span className="tabular font-semibold">{groupIndian(m.reach.lead.floor.value)}</span>
                  <span className="block text-xs text-on-surface-variant">est.</span>
                </td>
                <td className="px-3 py-3" title={p.languages.map((l) => l.language).join(", ") || undefined}>
                  {languageSummary(p)}
                </td>
              </tr>,
              showWhy && i < whyCount ? (
                <tr key={`${p.id}-why`} className="cursor-pointer border-b border-outline-variant last:border-b-0" onClick={(e) => openFromRow(e, () => onOpen(p.id))}>
                  <td />
                  <td colSpan={8} className="px-3 pb-3 pt-0 text-[14px] text-on-surface-variant">
                    <span className="rounded-xl bg-accent-soft/60 px-3 py-1.5 [box-decoration-break:clone]">
                      <span className="font-semibold text-on-surface">Why it&apos;s in the plan: </span>
                      {whyLine(m, filters, avgTarget)}
                    </span>
                  </td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

export const PER_PAGE_OPTIONS = [12, 24, 48, 96] as const;

export function Pagination({ total, page, perPage, onPage, onPerPage }: { total: number; page: number; perPage: number; onPage: (p: number) => void; onPerPage: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const start = total === 0 ? 0 : page * perPage + 1;
  const end = Math.min(total, (page + 1) * perPage);
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-[15px]">
      <div className="flex items-center gap-2">
        <label htmlFor="per-page" className="text-on-surface-variant">
          Per page
        </label>
        <span className="relative">
          <select
            id="per-page"
            value={perPage}
            onChange={(e) => onPerPage(Number(e.target.value))}
            className="h-10 cursor-pointer appearance-none rounded-full bg-surface-lowest pl-4 pr-9 font-semibold shadow-[inset_0_0_0_1px_var(--outline-variant)] hover:shadow-[inset_0_0_0_1px_var(--outline)]"
          >
            {PER_PAGE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-on-surface-variant" aria-hidden="true" />
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="tabular text-on-surface-variant">
          {start}–{end} of {groupIndian(total)}
        </span>
        <button type="button" onClick={() => onPage(page - 1)} disabled={page === 0} className="icon-btn disabled:opacity-35" aria-label="Previous page">
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <span className="tabular min-w-12 text-center font-semibold" aria-current="page">
          {page + 1} / {pages}
        </span>
        <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pages - 1} className="icon-btn disabled:opacity-35" aria-label="Next page">
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

export function EmptyState({
  filters,
  relax,
  hidden,
  onApply,
  onClearAll,
  onShowForeign,
}: {
  filters: Filters;
  relax: readonly Relaxation[];
  hidden: number;
  onApply: (f: Filters) => void;
  onClearAll: () => void;
  onShowForeign: () => void;
}) {
  const n = activeCount(filters) + (filters.minTargetPct !== null ? 1 : 0);
  const best = relax.reduce((mx, r) => Math.max(mx, r.count), 1);
  return (
    <div role="status" className="card dot-field overflow-hidden p-6 sm:p-10" data-testid="empty-state">
      <div className="mx-auto max-w-2xl text-center">
        <span className="relative mx-auto inline-flex size-16 items-center justify-center rounded-[22px] bg-ink text-on-ink shadow-[var(--shadow-pill)]" aria-hidden="true">
          <SearchX className="size-7" />
        </span>
        <h3 className="display-title mt-5 text-[28px]">No property matches all {n === 1 ? "of your filters" : `${n} filters`}</h3>
        <p className="mx-auto mt-2 max-w-lg text-[16px] text-on-surface-variant">
          {relax.length > 0
            ? "Loosen one filter. Each option below says which filter to change and how many properties it brings back."
            : "No single change brings a property back. Clear the filters and start again."}
        </p>
      </div>
      {relax.length > 0 && (
        <ul className="mx-auto mt-7 grid max-w-3xl gap-2.5 sm:grid-cols-2">
          {relax.slice(0, 6).map((r, i) => (
            <li key={`${r.key}-${r.label}`} className="rise" style={vars({ "--i": i })}>
              <button
                type="button"
                onClick={() => onApply(r.next)}
                className="group flex w-full items-center gap-3 rounded-[20px] bg-surface-lowest p-3.5 text-left shadow-[inset_0_0_0_1px_var(--outline-variant)] transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-[inset_0_0_0_1.5px_var(--ink)]"
              >
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink" aria-hidden="true">
                  <RotateCcw className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{r.label}</span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                      <span className="block h-full rounded-full bg-mark" style={{ width: `${(r.count / best) * 100}%` }} />
                    </span>
                    <span className="shrink-0 text-[13px] font-semibold text-on-surface-variant tabular">brings back {plural(r.count, "property", "properties")}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mx-auto mt-6 flex max-w-3xl flex-wrap items-center justify-center gap-2">
        {hidden > 0 && (
          <button type="button" onClick={onShowForeign} className="btn btn-outline">
            <Eye className="size-4" aria-hidden="true" />
            Show {plural(hidden, "hidden property", "hidden properties")} that {hidden === 1 ? "matches" : "match"}
          </button>
        )}
        <button type="button" onClick={onClearAll} className="btn btn-ink">
          Clear all filters
        </button>
      </div>
    </div>
  );
}

"use client";
// The filter card: Inventory and Audience pill rows, a chip for every drafted value, and the apply
// bar. Every edit goes to a draft; the results change only on Apply (rule 3). Options never
// disappear and each shows how many properties (or how much reach) it would give with the other
// filters as drafted (rule 2).
import clsx from "clsx";
import {
  CalendarRange,
  Check,
  ChevronDown,
  Film,
  Heart,
  IndianRupee,
  Languages,
  LayoutGrid,
  MapPin,
  MonitorSmartphone,
  RotateCcw,
  Search,
  Shapes,
  SlidersHorizontal,
  Target,
  Tv,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Popover } from "radix-ui";
import { useId, useState, type ReactNode } from "react";
import { AGE_LABELS, INCOME_RANGES, METROS, STATES, type Metro, type State } from "@/domain/enums";
import {
  FILTER_LABELS,
  FILTER_OPTIONS,
  activeCount,
  clearKey,
  isActive,
  type FilterKey,
  type Filters,
  type ListKey,
  type placeCounts,
} from "@/domain/filters";
import { compact, groupIndian } from "@/domain/format";
import { filterChips } from "./brief-dialog";
import { IconBadge, METRO_COLOR } from "./ui";

export type PlaceCounts = ReturnType<typeof placeCounts>;
export type AudienceKey = "genders" | "ages" | "incomes";
export type AudienceReach = Record<AudienceKey, Record<string, number>>;

const HELP: Record<FilterKey, string> = {
  platforms: "Where the ads run. A property matches if one of its screens runs on a selected platform.",
  mediaTypes: "Ad formats sold on the screen. Platform, media type, environment and price must all hold on the same screen.",
  environments: "App, OTT, CTV or Web/mWeb, checked per screen (CSV row).",
  geography: "",
  categories: "A property's primary or secondary content category.",
  languages: "Content languages. Reach then counts only users who mainly watch or read in the selected languages.",
  price: "",
  affinities: "Interest groups a property's content serves. Affinity selects properties.",
  genders: "Narrows reach; never removes a property. Shares are modelled estimates.",
  ages: "Adults 18+. Narrows reach; never removes a property.",
  incomes: "Monthly household income. Narrows reach; a Low-confidence model, see the detail view.",
};

const ICON: Record<FilterKey, LucideIcon> = {
  platforms: MonitorSmartphone,
  mediaTypes: Film,
  environments: Tv,
  geography: MapPin,
  categories: Shapes,
  languages: Languages,
  price: IndianRupee,
  affinities: Heart,
  genders: Users,
  ages: CalendarRange,
  incomes: Wallet,
};

const AUDIENCE_KEYS: readonly AudienceKey[] = ["genders", "ages", "incomes"];

const optionLabel = (key: ListKey, o: string): string => (key === "ages" ? AGE_LABELS[o as keyof typeof AGE_LABELS] : o);

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function keyChanged(draft: Filters, applied: Filters, key: FilterKey): boolean {
  switch (key) {
    case "geography":
      return !sameList(draft.metros, applied.metros) || !sameList(draft.states, applied.states) || draft.nationalOnly !== applied.nationalOnly;
    case "price":
      return draft.priceMin !== applied.priceMin || draft.priceMax !== applied.priceMax || draft.priceBasis !== applied.priceBasis;
    default:
      return !sameList(draft[key], applied[key]);
  }
}

export function priceError(f: Filters): string | null {
  if (f.priceMin !== null && f.priceMax !== null && f.priceMin > f.priceMax) return "The minimum is above the maximum.";
  return null;
}

function priceSummary(f: Filters): string {
  if (f.priceMin !== null && f.priceMax !== null) return `${f.priceMin}–${f.priceMax}`;
  if (f.priceMax !== null) return `≤ ${f.priceMax}`;
  if (f.priceMin !== null) return `≥ ${f.priceMin}`;
  return "";
}

function geoSummary(f: Filters): string {
  const parts: string[] = [];
  if (f.metros.length === METROS.length) parts.push("Top 8 metros");
  else if (f.metros.length) parts.push(f.metros.length <= 2 ? f.metros.join(", ") : `${f.metros.length} metros`);
  if (f.states.length) parts.push(f.states.length <= 2 ? f.states.join(", ") : `${f.states.length} states`);
  if (f.nationalOnly) parts.push("national only");
  return parts.join(" + ");
}

function listSummary(key: ListKey, values: readonly string[]): string {
  if (values.length === 0) return "";
  if (values.length <= 2) return values.map((v) => optionLabel(key, v)).join(", ");
  return `${values.length} selected`;
}

const pillClass = (active: boolean, dashed = false) =>
  clsx(
    "group inline-flex min-h-11 items-center gap-2 rounded-full pl-3.5 pr-3 text-[15px] font-medium transition-[background-color,box-shadow,color] duration-200",
    active
      ? "bg-ink text-on-ink shadow-[var(--shadow-pill)]"
      : dashed
        ? "border border-dashed border-outline text-on-surface-variant hover:bg-surface-lowest hover:text-on-surface"
        : "bg-surface-lowest text-on-surface shadow-[inset_0_0_0_1px_var(--outline-variant)] hover:shadow-[inset_0_0_0_1px_var(--outline)]",
  );

function ChangedDot() {
  return (
    <span className="ml-0.5 inline-block size-2 shrink-0 rounded-full bg-[var(--conf-medium-mark)] ring-2 ring-[var(--surface-lowest)]">
      <span className="sr-only">(changed, not applied yet)</span>
    </span>
  );
}

/** The pill that opens a filter's popover. Active pills are filled; drafted-but-unapplied ones carry a dot. */
function Pill({ k, label, summary, active, changed, children, wide }: { k: FilterKey; label: string; summary: string; active: boolean; changed: boolean; children: ReactNode; wide?: boolean }) {
  const Icon = ICON[k];
  return (
    <Popover.Root>
      <Popover.Trigger className={pillClass(active)}>
        <Icon className={clsx("size-4 shrink-0", !active && "text-on-surface-variant")} aria-hidden="true" />
        <span>
          {label}
          {summary && `: ${summary}`}
        </span>
        {changed && <ChangedDot />}
        <ChevronDown className="size-4 shrink-0 opacity-70 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className={clsx(
            "popover-pop thin-scroll z-50 max-h-[min(72vh,640px)] overflow-y-auto rounded-[24px] bg-surface-lowest p-5 text-on-surface shadow-[var(--shadow-lg)]",
            wide ? "w-[min(94vw,470px)]" : "w-[min(94vw,390px)]",
          )}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PopHeader({ k, title, help, id }: { k: FilterKey; title: string; help: string; id?: string }) {
  const Icon = ICON[k];
  return (
    <div className="mb-4 flex items-start gap-3">
      <IconBadge tone="accent">
        <Icon className="size-5" />
      </IconBadge>
      <div>
        <p id={id} className="text-[17px] font-semibold">
          {title}
        </p>
        {help && <p className="mt-0.5 text-[14px] leading-snug text-on-surface-variant">{help}</p>}
      </div>
    </div>
  );
}

function PopoverFooter({ onClear, disabled }: { onClear: () => void; disabled: boolean }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-2 border-t border-hairline pt-4">
      <button type="button" onClick={onClear} disabled={disabled} className="btn btn-ghost min-h-10 px-3 text-[15px]">
        Clear this filter
      </button>
      <Popover.Close className="btn btn-ink min-h-10 px-5 text-[15px]">Done</Popover.Close>
    </div>
  );
}

function OptionRow({ checked, onChange, label, sub, count, color, bar }: { checked: boolean; onChange: () => void; label: string; sub?: string; count: string; color?: string; bar?: number }) {
  const zero = count === "0" || count === "≈<1K";
  return (
    <label className={clsx("flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-1.5 transition-colors", checked ? "bg-surface-container" : "hover:bg-surface-low")}>
      <input type="checkbox" className="check" checked={checked} onChange={onChange} />
      {color && <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className={clsx("block leading-snug", checked && "font-semibold")}>{label}</span>
        {sub && <span className="block text-[13px] text-on-surface-variant">{sub}</span>}
        {bar !== undefined && (
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-track" aria-hidden="true">
            <span className="block h-full rounded-full bg-mark" style={{ width: `${Math.max(bar, bar > 0 ? 0.02 : 0) * 100}%` }} />
          </span>
        )}
      </span>
      <span className={clsx("tabular shrink-0 rounded-full px-2 py-0.5 text-[13px] font-semibold", zero ? "text-on-surface-variant" : "bg-surface-container text-on-surface")}>{count}</span>
    </label>
  );
}

function ListFilter({
  k,
  draft,
  applied,
  onDraft,
  counts,
  audienceReach,
}: {
  k: ListKey;
  draft: Filters;
  applied: Filters;
  onDraft: (f: Filters) => void;
  counts: Record<ListKey, Record<string, number>>;
  audienceReach: AudienceReach;
}) {
  const options = FILTER_OPTIONS[k] as readonly string[];
  const selected = draft[k] as readonly string[];
  const isAudience = (AUDIENCE_KEYS as readonly string[]).includes(k);
  const toggle = (o: string) => {
    const next = options.filter((x) => (x === o ? !selected.includes(x) : selected.includes(x)));
    onDraft({ ...draft, [k]: next });
  };
  const titleId = useId();
  const reaches = isAudience ? options.map((o) => audienceReach[k as AudienceKey][o] ?? 0) : [];
  const maxReach = Math.max(...reaches, 1);
  return (
    <Pill k={k} label={FILTER_LABELS[k]} summary={listSummary(k, selected)} active={selected.length > 0} changed={keyChanged(draft, applied, k)}>
      <div role="group" aria-labelledby={titleId}>
        <PopHeader k={k} id={titleId} title={FILTER_LABELS[k]} help={HELP[k]} />
        <p className="mb-1.5 flex justify-between px-2.5 text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant">
          <span>Any of</span>
          <span>{isAudience ? "Reach if chosen alone" : "Properties"}</span>
        </p>
        <div className="space-y-0.5">
          {options.map((o, i) => {
            const n = isAudience ? (reaches[i] ?? 0) : (counts[k][o] ?? 0);
            return (
              <OptionRow
                key={o}
                checked={selected.includes(o)}
                onChange={() => toggle(o)}
                label={optionLabel(k, o)}
                sub={k === "incomes" ? INCOME_RANGES[o as keyof typeof INCOME_RANGES] + " a month" : undefined}
                count={isAudience ? `≈${compact(n)}` : groupIndian(n)}
                bar={isAudience ? n / maxReach : undefined}
              />
            );
          })}
        </div>
      </div>
      <PopoverFooter onClear={() => onDraft(clearKey(draft, k))} disabled={selected.length === 0} />
    </Pill>
  );
}

function GeoFilter({ draft, applied, onDraft, places }: { draft: Filters; applied: Filters; onDraft: (f: Filters) => void; places: PlaceCounts }) {
  const [query, setQuery] = useState("");
  const allMetros = draft.metros.length === METROS.length;
  const someMetros = draft.metros.length > 0 && !allMetros;
  const toggleMetro = (m: Metro) => onDraft({ ...draft, metros: METROS.filter((x) => (x === m ? !draft.metros.includes(x) : draft.metros.includes(x))) });
  const toggleState = (s: State) => onDraft({ ...draft, states: STATES.filter((x) => (x === s ? !draft.states.includes(x) : draft.states.includes(x))) });
  const q = query.trim().toLowerCase();
  const states = STATES.filter((s) => !q || s.toLowerCase().includes(q));
  return (
    <Pill k="geography" label="Geography" summary={geoSummary(draft)} active={isActive(draft, "geography")} changed={keyChanged(draft, applied, "geography")} wide>
      <PopHeader
        k="geography"
        title="Geography"
        help="National properties serve every place. Regional ones match their home states, or any place holding at least 1% of their users. Reach counts only users in the places you pick."
      />
      <label className={clsx("flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-2.5 font-semibold transition-colors", allMetros ? "bg-surface-container" : "hover:bg-surface-low")}>
        <input
          type="checkbox"
          className="check"
          checked={allMetros}
          ref={(el) => {
            if (el) el.indeterminate = someMetros;
          }}
          onChange={() => onDraft({ ...draft, metros: allMetros ? [] : [...METROS] })}
        />
        <span className="flex-1">Top 8 metros</span>
        <span className="tabular rounded-full bg-surface-container px-2 py-0.5 text-[13px] font-semibold">{places.allMetros}</span>
      </label>
      <div className="ml-5 grid grid-cols-1 sm:grid-cols-2">
        {METROS.map((m) => (
          <OptionRow key={m} checked={draft.metros.includes(m)} onChange={() => toggleMetro(m)} label={m} color={METRO_COLOR[m]} count={String(places.metros[m] ?? 0)} />
        ))}
      </div>
      <label className={clsx("mt-2 flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-1.5 transition-colors", draft.nationalOnly ? "bg-surface-container" : "hover:bg-surface-low")}>
        <input type="checkbox" className="check" checked={draft.nationalOnly} onChange={() => onDraft({ ...draft, nationalOnly: !draft.nationalOnly })} />
        <span className="flex-1">
          National footprint only
          <span className="block text-[13px] text-on-surface-variant">Leaves out regional properties and those with no India evidence.</span>
        </span>
        <span className="tabular rounded-full bg-surface-container px-2 py-0.5 text-[13px] font-semibold">{places.nationalOnly}</span>
      </label>
      <div className="mt-4 border-t border-hairline pt-4">
        <label className="mb-2 block text-[14px] font-semibold" htmlFor="state-search">
          States and union territories{draft.states.length ? ` · ${draft.states.length} selected` : ""}
        </label>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-on-surface-variant" aria-hidden="true" />
          <input id="state-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type to find a state" className="field pl-10" />
        </div>
        <div className="thin-scroll max-h-60 overflow-y-auto">
          {states.map((s) => (
            <OptionRow key={s} checked={draft.states.includes(s)} onChange={() => toggleState(s)} label={s} count={String(places.states[s] ?? 0)} />
          ))}
          {states.length === 0 && <p className="px-2.5 py-2 text-[14px] text-on-surface-variant">No state matches “{query}”.</p>}
        </div>
      </div>
      <PopoverFooter onClear={() => onDraft(clearKey(draft, "geography"))} disabled={!isActive(draft, "geography")} />
    </Pill>
  );
}

const QUICK_PRICES = [150, 200, 250, 300];

function parsePrice(v: string): number | null {
  const digits = v.replace(/[^\d]/g, "").slice(0, 5);
  return digits === "" ? null : Number(digits);
}

function PriceFilter({ draft, applied, onDraft }: { draft: Filters; applied: Filters; onDraft: (f: Filters) => void }) {
  const error = priceError(draft);
  const label = draft.priceBasis === "floor" ? FILTER_LABELS.price : "Rate-card CPM (₹)";
  const minId = useId();
  const maxId = useId();
  return (
    <Pill k="price" label={label} summary={priceSummary(draft)} active={isActive(draft, "price")} changed={keyChanged(draft, applied, "price")}>
      <PopHeader k="price" title="Price per 1,000 impressions (₹)" help="" />
      <fieldset>
        <legend className="mb-1.5 px-1 text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant">Compare against</legend>
        <div className="grid gap-1.5">
          {(
            [
              ["floor", "Floor CPM", "The lowest price a seller accepts. Estimated: no property publishes floors."],
              ["rate", "Rate-card CPM", "The CPM in the CSV (outliers capped, see the detail view)."],
            ] as const
          ).map(([basis, name, sub]) => (
            <label
              key={basis}
              className={clsx(
                "flex cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors",
                draft.priceBasis === basis ? "bg-surface-container shadow-[inset_0_0_0_1.5px_var(--ink)]" : "shadow-[inset_0_0_0_1px_var(--outline-variant)] hover:bg-surface-low",
              )}
            >
              <input type="radio" name="price-basis" className="radio mt-0.5" checked={draft.priceBasis === basis} onChange={() => onDraft({ ...draft, priceBasis: basis })} />
              <span>
                <span className="font-semibold">{name}</span>
                <span className="block text-[13px] text-on-surface-variant">{sub}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={minId} className="mb-1 block text-[14px] font-semibold">
            Minimum ₹
          </label>
          <input
            id={minId}
            inputMode="numeric"
            autoComplete="off"
            value={draft.priceMin ?? ""}
            onChange={(e) => onDraft({ ...draft, priceMin: parsePrice(e.target.value) })}
            placeholder="Any"
            aria-invalid={error ? true : undefined}
            className="field tabular"
          />
        </div>
        <div>
          <label htmlFor={maxId} className="mb-1 block text-[14px] font-semibold">
            Maximum ₹
          </label>
          <input
            id={maxId}
            inputMode="numeric"
            autoComplete="off"
            value={draft.priceMax ?? ""}
            onChange={(e) => onDraft({ ...draft, priceMax: parsePrice(e.target.value) })}
            placeholder="Any"
            aria-invalid={error ? true : undefined}
            className="field tabular"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[14px] font-semibold text-error">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK_PRICES.map((v) => {
          const on = draft.priceMax === v && draft.priceMin === null;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onDraft({ ...draft, priceMin: null, priceMax: v })}
              aria-pressed={on}
              className={clsx("min-h-10 rounded-full px-3.5 text-[14px] font-semibold transition-colors", on ? "bg-ink text-on-ink" : "bg-surface-container hover:bg-surface-high")}
            >
              ≤ ₹{v}
            </button>
          );
        })}
      </div>
      <PopoverFooter onClear={() => onDraft(clearKey(draft, "price"))} disabled={!isActive(draft, "price")} />
    </Pill>
  );
}

const MIN_TARGET_OPTIONS = [null, 1, 5, 10, 25] as const;

function MinTargetFilter({ draft, applied, onDraft }: { draft: Filters; applied: Filters; onDraft: (f: Filters) => void }) {
  const v = draft.minTargetPct;
  return (
    <Popover.Root>
      <Popover.Trigger className={pillClass(v !== null, true)}>
        <Target className={clsx("size-4 shrink-0", v === null && "text-on-surface-variant")} aria-hidden="true" />
        Min. target share{v !== null ? `: ${v}%` : ""}
        {v !== applied.minTargetPct && <ChangedDot />}
        <ChevronDown className="size-4 opacity-70 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={10} collisionPadding={12} className="popover-pop z-50 w-[min(94vw,360px)] rounded-[24px] bg-surface-lowest p-5 text-on-surface shadow-[var(--shadow-lg)]">
          <div className="mb-3 flex items-start gap-3">
            <IconBadge tone="accent">
              <Target className="size-5" />
            </IconBadge>
            <div>
              <p className="text-[17px] font-semibold">Minimum target share</p>
              <p className="mt-0.5 text-[14px] leading-snug text-on-surface-variant">
                Hide properties where fewer than this share of monthly users fall inside your filters. Use it when gender, age or income should drop poor fits.
              </p>
            </div>
          </div>
          <fieldset className="space-y-0.5">
            <legend className="sr-only">Minimum target share</legend>
            {MIN_TARGET_OPTIONS.map((o) => (
              <label key={String(o)} className={clsx("flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-2.5 transition-colors", v === o ? "bg-surface-container font-semibold" : "hover:bg-surface-low")}>
                <input type="radio" name="min-target" className="radio" checked={v === o} onChange={() => onDraft({ ...draft, minTargetPct: o })} />
                {o === null ? "Off (default)" : `At least ${o}% of users in filters`}
              </label>
            ))}
          </fieldset>
          <div className="mt-4 flex justify-end border-t border-hairline pt-4">
            <Popover.Close className="btn btn-ink min-h-10 px-5 text-[15px]">Done</Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export interface FilterPanelProps {
  draft: Filters;
  applied: Filters;
  onDraft: (next: Filters) => void;
  onApply: () => void;
  onDiscard: () => void;
  onClearAll: () => void;
  counts: Record<ListKey, Record<string, number>>;
  places: PlaceCounts;
  audienceReach: AudienceReach;
  draftCount: number;
  dirty: boolean;
}

function Group({ title, icon: Icon, children, note }: { title: string; icon: LucideIcon; children: ReactNode; note?: string }) {
  return (
    <div className="flex flex-col gap-2.5 lg:flex-row lg:gap-5">
      <h3 className="eyebrow flex w-32 shrink-0 items-center gap-2 lg:min-h-11">
        <Icon className="size-4" aria-hidden="true" />
        {title}
      </h3>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap gap-2">{children}</div>
        {note && <p className="mt-2 text-[14px] text-on-surface-variant">{note}</p>}
      </div>
    </div>
  );
}

export function FilterPanel(props: FilterPanelProps) {
  const { draft, applied, onDraft, onApply, onDiscard, onClearAll, counts, places, audienceReach, draftCount, dirty } = props;
  const n = activeCount(draft);
  const error = priceError(draft);
  const anyDraft = n > 0 || draft.minTargetPct !== null;
  const anyApplied = activeCount(applied) > 0 || applied.minTargetPct !== null;
  const chips = filterChips(draft, new Set());
  const list = (k: ListKey) => <ListFilter key={k} k={k} draft={draft} applied={applied} onDraft={onDraft} counts={counts} audienceReach={audienceReach} />;
  return (
    <section aria-labelledby="filters-title" className="card p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <IconBadge tone="ink">
          <SlidersHorizontal className="size-5" />
        </IconBadge>
        <div className="min-w-0">
          <h2 id="filters-title" className="flex items-center gap-2 text-[19px] font-semibold tracking-tight">
            Filters
            <span className={clsx("inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[13px] font-bold tabular", n ? "bg-accent text-on-accent" : "bg-surface-container text-on-surface-variant")}>
              <span aria-hidden="true">{n}</span>
              <span className="sr-only">{n === 1 ? "1 filter set" : `${n} filters set`}</span>
            </span>
          </h2>
          <p className="text-[14px] text-on-surface-variant">Pick values, then Apply. Options show what they would return with your other choices.</p>
        </div>
      </div>

      <div className="space-y-4">
        <Group title="Inventory" icon={LayoutGrid}>
          {list("platforms")}
          {list("mediaTypes")}
          {list("environments")}
          <GeoFilter draft={draft} applied={applied} onDraft={onDraft} places={places} />
          {list("categories")}
          {list("languages")}
          <PriceFilter draft={draft} applied={applied} onDraft={onDraft} />
        </Group>
        <div className="h-px bg-hairline" />
        <Group title="Audience" icon={Users} note="Gender, age and income narrow each property's reach; they never remove a property. Affinity selects properties.">
          {list("affinities")}
          {list("genders")}
          {list("ages")}
          {list("incomes")}
          <MinTargetFilter draft={draft} applied={applied} onDraft={onDraft} />
        </Group>
      </div>

      {chips.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Drafted filter values">
          {chips.map((c) => {
            const at = c.label.indexOf(": ");
            const filter = at > 0 ? c.label.slice(0, at) : c.label;
            const value = at > 0 ? c.label.slice(at + 2) : "";
            return (
              <li key={c.id} className="inline-flex items-center gap-1 rounded-full bg-surface-container py-0.5 pl-3 pr-0.5 text-[14px]">
                <span className="text-on-surface-variant">{filter}</span>
                <span className="font-semibold">{value}</span>
                <button
                  type="button"
                  onClick={() => onDraft(c.remove(draft))}
                  className="inline-flex size-7 items-center justify-center rounded-full transition-colors hover:bg-surface-high"
                  aria-label={`Remove ${value || filter} from ${filter}`}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className={clsx("mt-5 flex flex-wrap items-center gap-2 rounded-[20px] p-2 pl-4 transition-colors", dirty ? "bg-tertiary-container/60" : "bg-surface-low")}>
        <p className="mr-auto py-1 text-[14px] text-on-surface-variant" aria-live="polite">
          {dirty ? (
            <>
              <span className="font-semibold text-on-surface">Changes not applied yet.</span>{" "}
              {draftCount === 1 ? "1 property would match." : `${groupIndian(draftCount)} properties would match.`}
            </>
          ) : (
            "Filters combine with AND; values inside one filter combine with OR."
          )}
        </p>
        {dirty && (
          <button type="button" onClick={onDiscard} className="btn btn-ghost text-[15px]">
            <RotateCcw className="size-4" aria-hidden="true" />
            Discard changes
          </button>
        )}
        <button type="button" onClick={onClearAll} disabled={!anyDraft && !anyApplied} className="btn btn-ghost text-[15px]">
          Clear all
        </button>
        <button type="button" onClick={onApply} disabled={!dirty || error !== null} className={clsx("btn px-6", dirty && !error ? "btn-ink" : "btn-soft")}>
          <Check className="size-4" aria-hidden="true" />
          {dirty ? "Apply" : "Applied"}
        </button>
      </div>
    </section>
  );
}

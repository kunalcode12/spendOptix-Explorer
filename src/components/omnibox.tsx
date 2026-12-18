"use client";
// Ctrl/Cmd+K search: properties (typo-tolerant, by name, alias, CSV name or owner), quick filters,
// and the typed text read as a brief. Recent searches are kept in localStorage.
import { Command } from "cmdk";
import { ArrowDown, ArrowUp, Clock, CornerDownLeft, Search, SlidersHorizontal, Sparkles, TrendingUp } from "lucide-react";
import MiniSearch from "minisearch";
import { Dialog } from "radix-ui";
import { useMemo, useState, type ReactNode } from "react";
import { parseBrief } from "@/domain/brief-rules";
import { AGE_LABELS, METROS, STATES } from "@/domain/enums";
import { FILTER_LABELS, FILTER_OPTIONS, TEST_BRIEF_FILTERS, activeCount, isHiddenByDefault, type Filters, type ListKey } from "@/domain/filters";
import { compact } from "@/domain/format";
import { propertyMau } from "@/domain/reach";
import type { Property } from "@/domain/schema";
import { properties, propertyById } from "@/lib/data";
import { useStoredList } from "@/lib/stored";
import { PropertyIcon } from "./ui";

interface QuickFilter {
  id: string;
  label: string;
  keywords: string;
  apply: (f: Filters) => Filters;
}

const KEYWORDS: Record<string, string> = {
  Mumbai: "bombay",
  Bengaluru: "bangalore",
  Chennai: "madras",
  Kolkata: "calcutta",
  Bengali: "bangla",
  Odia: "oriya",
  CTV: "connected tv smart tv",
  "Web/mWeb": "website mobile web",
  OTT: "streaming",
  "CTV/Smart TV": "connected tv",
};

function addValue<K extends ListKey>(f: Filters, key: K, value: string): Filters {
  const options = FILTER_OPTIONS[key] as readonly string[];
  const current = f[key] as readonly string[];
  return { ...f, [key]: options.filter((o) => o === value || current.includes(o)) };
}

const QUICK: QuickFilter[] = [
  {
    id: "test-brief",
    label: "Test brief: women 25–34 in metros, Hindi + English, premium video, floor ≤ ₹250",
    keywords: "test brief women premium video",
    apply: () => ({ ...TEST_BRIEF_FILTERS }),
  },
  ...(Object.keys(FILTER_OPTIONS) as ListKey[]).flatMap((key) =>
    (FILTER_OPTIONS[key] as readonly string[]).map((o) => ({
      id: `${key}:${o}`,
      label: `${FILTER_LABELS[key]}: ${key === "ages" ? AGE_LABELS[o as keyof typeof AGE_LABELS] : o}`,
      keywords: KEYWORDS[o] ?? "",
      apply: (f: Filters) => addValue(f, key, o),
    })),
  ),
  { id: "metros:all", label: "Geography: Top 8 metros", keywords: "metros tier 1 cities", apply: (f) => ({ ...f, metros: [...METROS] }) },
  ...METROS.map((m) => ({
    id: `metro:${m}`,
    label: `Geography: ${m}`,
    keywords: KEYWORDS[m] ?? "",
    apply: (f: Filters) => ({ ...f, metros: METROS.filter((x) => x === m || f.metros.includes(x)) }),
  })),
  ...STATES.map((s) => ({
    id: `state:${s}`,
    label: `Geography: ${s}`,
    keywords: "state",
    apply: (f: Filters) => ({ ...f, states: STATES.filter((x) => x === s || f.states.includes(x)) }),
  })),
  { id: "national", label: "Geography: National footprint only", keywords: "pan india nationwide", apply: (f) => ({ ...f, nationalOnly: true }) },
  ...[150, 200, 250, 300].map((v) => ({
    id: `price:${v}`,
    label: `Floor CPM (₹): ≤ ${v}`,
    keywords: `under ${v} cpm price`,
    apply: (f: Filters) => ({ ...f, priceMin: null, priceMax: v, priceBasis: "floor" as const }),
  })),
];
const quickById = new Map(QUICK.map((q) => [q.id, q]));

/** "JioHotstar" → "Jio Hotstar", so "hotstar" (or a typo of it) finds it. */
const splitWords = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2");

const propertyIndex = (() => {
  const ms = new MiniSearch<{ id: string; name: string; words: string; aliases: string; csv: string; owner: string }>({
    fields: ["name", "words", "aliases", "csv", "owner"],
    searchOptions: { boost: { name: 3, words: 3, aliases: 2, csv: 1.5 }, prefix: true, fuzzy: 0.3 },
  });
  ms.addAll(
    properties.map((p) => ({
      id: p.id,
      name: p.name,
      words: splitWords([p.name, ...p.aliases].join(" ")),
      aliases: p.aliases.join(" "),
      csv: p.surfaces.map((s) => s.csvName).join(" "),
      owner: p.owner.value,
    })),
  );
  return ms;
})();

const quickIndex = (() => {
  const ms = new MiniSearch<QuickFilter>({ fields: ["label", "keywords"], searchOptions: { prefix: true, fuzzy: 0.2, combineWith: "AND" } });
  ms.addAll(QUICK.map(({ id, label, keywords }) => ({ id, label, keywords, apply: (f: Filters) => f })));
  return ms;
})();

/** Shown before anything is typed: the largest verified properties. */
const POPULAR: readonly Property[] = [...properties]
  .filter((p) => !isHiddenByDefault(p))
  .sort((a, b) => propertyMau(b) - propertyMau(a))
  .slice(0, 4);

function Highlight({ text, terms }: { text: string; terms: readonly string[] }) {
  const clean = terms.filter((t) => t.length > 1).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (clean.length === 0) return <>{text}</>;
  const re = new RegExp(`(${clean.join("|")})`, "gi");
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-[4px] bg-accent-soft px-0.5 text-accent-ink">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

const isRecent = (v: string) => v.trim().length > 0;

const GROUP = "mb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-on-surface-variant";

function Item({ value, onSelect, icon, children, hint }: { value: string; onSelect: () => void; icon: ReactNode; children: ReactNode; hint?: string }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="group flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 transition-colors data-[selected=true]:bg-surface-container"
    >
      <span className="shrink-0" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      {hint && <span className="shrink-0 rounded-full bg-surface-container px-2.5 py-0.5 text-[12.5px] font-semibold text-on-surface-variant group-data-[selected=true]:bg-surface-lowest">{hint}</span>}
      <CornerDownLeft className="size-4 shrink-0 text-on-surface-variant opacity-0 transition-opacity group-data-[selected=true]:opacity-100" aria-hidden="true" />
    </Command.Item>
  );
}

const roundIcon = (node: ReactNode, tone: "neutral" | "accent" = "neutral") => (
  <span className={tone === "accent" ? "inline-flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent-ink" : "inline-flex size-9 items-center justify-center rounded-xl bg-surface-container text-on-surface-variant"}>
    {node}
  </span>
);

function PropertyLine({ p, terms }: { p: Property; terms: readonly string[] }) {
  return (
    <>
      <span className="block text-[15.5px] font-medium text-on-surface">
        <Highlight text={p.name} terms={terms} />
      </span>
      <span className="block truncate text-[13px] text-on-surface-variant">
        {[...new Set(p.surfaces.map((s) => s.environment.value))].join(", ")} · {p.relevance.value}
      </span>
    </>
  );
}

export function Omnibox({
  open,
  onOpenChange,
  applied,
  onApplyFilters,
  onOpenProperty,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  applied: Filters;
  onApplyFilters: (f: Filters, message: string) => void;
  onOpenProperty: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useStoredList("spendoptix:recent-searches", 6, isRecent);
  const q = query.trim();

  const propertyHits = useMemo(() => (q ? propertyIndex.search(q).slice(0, 6) : []), [q]);
  const quickHits = useMemo(() => (q ? quickIndex.search(q).slice(0, 6) : []), [q]);
  const brief = useMemo(() => (q.split(/\s+/).length >= 2 ? parseBrief(q) : null), [q]);
  const briefUseful = brief !== null && activeCount(brief.filters) >= 2;

  const remember = () => {
    if (q) setRecent([q, ...recent.filter((r) => r.toLowerCase() !== q.toLowerCase())]);
  };
  const close = () => {
    onOpenChange(false);
    setQuery("");
  };
  const openProperty = (id: string) => {
    remember();
    onOpenProperty(id);
    close();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-40 bg-[var(--scrim)] backdrop-blur-[6px]" />
        <Dialog.Content
          className="dialog-pop fixed left-1/2 top-[10vh] z-50 w-[min(94vw,720px)] -translate-x-1/2 overflow-hidden rounded-[28px] bg-surface-lowest text-on-surface shadow-[var(--shadow-lg)] outline-none"
          aria-describedby={undefined}
          data-testid="omnibox"
        >
          <Dialog.Title className="sr-only">Search properties and filters</Dialog.Title>
          <Command shouldFilter={false} label="Search properties, filters or type a brief" loop>
            <div className="flex items-center gap-3 border-b border-hairline px-4 sm:px-5">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-ink text-on-ink" aria-hidden="true">
                <Search className="size-[18px]" />
              </span>
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search properties, filters, or type a brief…"
                className="h-16 w-full bg-transparent text-[18px] outline-none placeholder:text-on-surface-variant focus-visible:outline-none"
              />
              <kbd className="hidden sm:inline-flex">Esc</kbd>
            </div>
            <Command.List className="thin-scroll relative max-h-[min(58vh,520px)] overflow-y-auto p-2">
              {q && propertyHits.length === 0 && quickHits.length === 0 && !briefUseful && (
                <Command.Empty className="px-3 py-10 text-center text-on-surface-variant">
                  <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-container" aria-hidden="true">
                    <Search className="size-5" />
                  </span>
                  No property or filter matches “{q}”.
                </Command.Empty>
              )}
              {!q && recent.length > 0 && (
                <Command.Group heading="Recent searches" className={GROUP}>
                  {recent.map((r) => (
                    <Item key={r} value={`recent:${r}`} onSelect={() => setQuery(r)} icon={roundIcon(<Clock className="size-4" />)}>
                      <span className="text-[15px] text-on-surface">{r}</span>
                    </Item>
                  ))}
                </Command.Group>
              )}
              {!q && (
                <Command.Group heading="Largest properties" className={GROUP}>
                  {POPULAR.map((p) => (
                    <Item key={p.id} value={`popular:${p.id}`} onSelect={() => openProperty(p.id)} icon={<PropertyIcon id={p.id} name={p.name} size={36} />} hint={`${compact(propertyMau(p))} MAU`}>
                      <PropertyLine p={p} terms={[]} />
                    </Item>
                  ))}
                </Command.Group>
              )}
              {!q && (
                <Command.Group heading="Try a filter" className={GROUP}>
                  {["test-brief", "languages:Tamil", "environments:CTV", "categories:News"].map((id) => {
                    const item = quickById.get(id)!;
                    return (
                      <Item
                        key={id}
                        value={`try:${id}`}
                        onSelect={() => {
                          onApplyFilters(item.apply(applied), item.label);
                          close();
                        }}
                        icon={roundIcon(id === "test-brief" ? <Sparkles className="size-4" /> : <TrendingUp className="size-4" />, id === "test-brief" ? "accent" : "neutral")}
                      >
                        <span className="text-[15px] text-on-surface">{item.label}</span>
                      </Item>
                    );
                  })}
                </Command.Group>
              )}
              {propertyHits.length > 0 && (
                <Command.Group heading="Properties" className={GROUP}>
                  {propertyHits.map((hit) => {
                    const p = propertyById.get(String(hit.id));
                    if (!p) return null;
                    return (
                      <Item key={p.id} value={`property:${p.id}`} onSelect={() => openProperty(p.id)} icon={<PropertyIcon id={p.id} name={p.name} size={36} />} hint={`${compact(propertyMau(p))} MAU`}>
                        <PropertyLine p={p} terms={hit.terms} />
                      </Item>
                    );
                  })}
                </Command.Group>
              )}
              {quickHits.length > 0 && (
                <Command.Group heading="Quick filters (applied at once)" className={GROUP}>
                  {quickHits.map((hit) => {
                    const item = quickById.get(String(hit.id));
                    if (!item) return null;
                    return (
                      <Item
                        key={item.id}
                        value={`quick:${item.id}`}
                        onSelect={() => {
                          remember();
                          onApplyFilters(item.apply(applied), item.label);
                          close();
                        }}
                        icon={roundIcon(<SlidersHorizontal className="size-4" />)}
                      >
                        <span className="text-[15px] text-on-surface">
                          <Highlight text={item.label} terms={hit.terms} />
                        </span>
                      </Item>
                    );
                  })}
                </Command.Group>
              )}
              {briefUseful && brief && (
                <Command.Group heading="Interpreted brief (rules)" className={GROUP}>
                  <Item
                    value="brief"
                    onSelect={() => {
                      remember();
                      onApplyFilters({ ...brief.filters, showForeign: applied.showForeign }, "Brief applied");
                      close();
                    }}
                    icon={roundIcon(<Sparkles className="size-4" />, "accent")}
                    hint="replaces filters"
                  >
                    <span className="block text-[15px] font-medium text-on-surface">Apply {brief.chips.length} interpreted filters</span>
                    <span className="block text-[13px] text-on-surface-variant">{brief.chips.map((c) => c.label).join(" · ")}</span>
                  </Item>
                </Command.Group>
              )}
            </Command.List>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline bg-surface-low px-5 py-2.5 text-[12.5px] text-on-surface-variant" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5">
                <kbd>
                  <ArrowUp className="size-3" />
                </kbd>
                <kbd>
                  <ArrowDown className="size-3" />
                </kbd>
                move
              </span>
              <span className="inline-flex items-center gap-1.5">
                <kbd>
                  <CornerDownLeft className="size-3" />
                </kbd>
                open or apply
              </span>
              <span className="inline-flex items-center gap-1.5">
                <kbd>Esc</kbd>
                close
              </span>
              <span className="ml-auto hidden sm:inline">Typo-tolerant: a misspelt name still finds the property.</span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

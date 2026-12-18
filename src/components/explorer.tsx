"use client";
// The explorer: the brief bar, draft vs applied filters, the results grid or table, the detail
// dialog, the shortlist plan and the brief tools. All numbers come from the pure domain layer
// (src/domain), which the tests and exports share.
import clsx from "clsx";
import { Check, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toCsv } from "@/domain/csv";
import { describeFilters } from "@/domain/explain";
import {
  FILTER_OPTIONS,
  TEST_BRIEF_FILTERS,
  clearAll,
  countMatches,
  hiddenForeignCount,
  optionCounts,
  placeCounts,
  relaxations,
  runFilters,
  type Filters,
} from "@/domain/filters";
import { buildPlan, type Allocation } from "@/domain/plan";
import { DEFAULT_SORT, sortMatches, type SortState } from "@/domain/sort";
import { summarize } from "@/domain/summary";
import { encodeState, type UrlState } from "@/domain/url";
import { dataset, properties, propertyById } from "@/lib/data";
import { downloadText, today } from "@/lib/download";
import { useStoredChoice, useStoredList } from "@/lib/stored";
import { BriefBar } from "./brief-bar";
import { BriefDialog, TEST_BRIEF_TEXT, type BriefDialogHandle } from "./brief-dialog";
import { DetailModal } from "./detail-modal";
import { FilterPanel, priceError, type AudienceReach } from "./filter-panel";
import { Logo, OfflineBanner, SiteHeader } from "./header";
import { Omnibox } from "./omnibox";
import { EmptyState, Pagination, ResultsGrid, ResultsTable, ResultsToolbar, SummaryTiles, type ResultsView } from "./results";
import { PlanDialog, ShortlistDock } from "./shortlist";
import { MetroLegend } from "./ui";

const sameFilters = (a: Filters, b: Filters) => JSON.stringify(a) === JSON.stringify(b);
const isPropertyId = (v: string) => propertyById.has(v);
const NAMES: ReadonlyMap<string, string> = new Map(properties.map((p) => [p.id, p.name]));
const VIEWS: readonly ResultsView[] = ["grid", "table"];

/** For gender, age and income options: combined reach if that option were the filter's only value. */
function audienceOptionReach(f: Filters): AudienceReach {
  const out: AudienceReach = { genders: {}, ages: {}, incomes: {} };
  for (const key of ["genders", "ages", "incomes"] as const) {
    for (const o of FILTER_OPTIONS[key]) {
      out[key][o] = runFilters(properties, { ...f, [key]: [o] }).reduce((s, m) => s + m.reach.reach, 0);
    }
  }
  return out;
}

/** Bring an element into view under the sticky header, without motion when that is asked for. */
function reveal(id: string) {
  window.requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  });
}

interface Notice {
  text: string;
  undo?: Filters;
}

const TEST_BRIEF_READING = [
  "Gender: Female",
  "Age: 25–34",
  "Geography: Top 8 metros",
  "Language: Hindi or English",
  "Video on App, OTT or CTV",
  "Floor CPM ≤ ₹250",
];

function TestBriefCard() {
  return (
    <section id="test-brief-card" aria-label="Test brief" className="grain scroll-mt-24 rounded-[28px] p-1.5 shadow-[var(--shadow-card)]">
      <div className="grain-panel flex flex-col gap-4 rounded-[23px] p-5 sm:flex-row sm:p-6">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-on-ink shadow-[var(--shadow-pill)]" aria-hidden="true">
          <Zap className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Test brief applied</p>
          <p className="mt-1.5 text-[clamp(1.05rem,1.6vw,1.3rem)] font-semibold leading-snug tracking-tight">“{TEST_BRIEF_TEXT}”</p>
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Read as">
            {TEST_BRIEF_READING.map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5 rounded-full bg-surface-lowest px-3 py-1 text-[13.5px] font-medium shadow-[0_0_0_1px_var(--hairline)]">
                <Check className="size-3.5 text-accent-ink" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-4xl text-[14.5px] leading-relaxed text-on-surface-variant">
            “Premium video” is read as video on App, OTT or CTV screens (web video left out). “Under ₹250 CPM” is read as the floor, the lowest price a seller accepts;
            switch the basis to rate card in the price filter. Each top result says why it is in the plan.
          </p>
        </div>
      </div>
    </section>
  );
}

export function Explorer({ initial }: { initial: UrlState }) {
  const [applied, setApplied] = useState<Filters>(initial.filters);
  const [draft, setDraft] = useState<Filters>(initial.filters);
  const [sort, setSortState] = useState<SortState>(initial.sort);
  const [openId, setOpenId] = useState<string | null>(initial.open && propertyById.has(initial.open) ? initial.open : null);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(48);
  const [briefOpen, setBriefOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [budget, setBudget] = useState<number | null>(null);
  const [allocation, setAllocation] = useState<Allocation>("equal");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [shortlist, setShortlist] = useStoredList("spendoptix:shortlist", 50, isPropertyId);
  const [view, setView] = useStoredChoice<ResultsView>("spendoptix:view", VIEWS, "grid");
  const briefRef = useRef<BriefDialogHandle>(null);

  const matches = useMemo(() => runFilters(properties, applied), [applied]);
  const sorted = useMemo(() => sortMatches(matches, sort), [matches, sort]);
  const summary = useMemo(() => summarize(matches), [matches]);
  const hidden = useMemo(() => hiddenForeignCount(properties, applied), [applied]);
  const relax = useMemo(() => (matches.length === 0 ? relaxations(properties, applied) : []), [matches, applied]);
  const counts = useMemo(() => optionCounts(properties, draft), [draft]);
  const places = useMemo(() => placeCounts(properties, draft), [draft]);
  const audienceReach = useMemo(() => audienceOptionReach(draft), [draft]);
  const draftCount = useMemo(() => countMatches(properties, draft), [draft]);
  const dirty = !sameFilters(draft, applied);
  const avgTarget = matches.length ? matches.reduce((s, m) => s + m.reach.targetShare, 0) / matches.length : null;
  const maxReach = matches.reduce((mx, m) => Math.max(mx, m.reach.reach), 0);
  const shortlistSet = useMemo(() => new Set(shortlist), [shortlist]);
  const plan = useMemo(() => buildPlan(shortlist, matches, NAMES, applied, budget, allocation), [shortlist, matches, applied, budget, allocation]);
  const planState = useMemo(() => encodeState({ filters: applied, sort: DEFAULT_SORT, open: null }), [applied]);
  const isTestBrief = sameFilters(applied, TEST_BRIEF_FILTERS);
  const appliedText = useMemo(() => describeFilters(applied), [applied]);

  const pages = Math.max(1, Math.ceil(sorted.length / perPage));
  const safePage = Math.min(page, pages - 1);
  const rows = sorted.slice(safePage * perPage, (safePage + 1) * perPage);

  // Shareable URL: applied filters, sort and the open property. Draft edits are not shared.
  useEffect(() => {
    const qs = encodeState({ filters: applied, sort, open: openId });
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [applied, sort, openId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Notices fade after a while; Undo stays available until then.
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 12000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const applyNow = useCallback((f: Filters, text?: string, undo?: Filters) => {
    setDraft(f);
    setApplied(f);
    setPage(0);
    setNotice(text ? { text, undo } : null);
  }, []);

  const setSort = (s: SortState) => {
    setSortState(s);
    setPage(0);
  };

  const onApply = () => {
    if (priceError(draft)) return;
    setApplied(draft);
    setPage(0);
    setNotice(null);
  };

  const toggleForeign = () => {
    const showForeign = !applied.showForeign;
    setApplied({ ...applied, showForeign });
    setDraft({ ...draft, showForeign });
  };

  const toggleShortlist = (id: string) => setShortlist(shortlistSet.has(id) ? shortlist.filter((x) => x !== id) : [...shortlist, id]);

  const exportCsv = (list = sorted, name = "inventory") =>
    downloadText(toCsv(list, applied, dataset.version), `spendoptix-${name}-${today()}.csv`, "text/csv;charset=utf-8");

  const runTestBrief = () => {
    setSortState(DEFAULT_SORT);
    applyNow({ ...TEST_BRIEF_FILTERS }, "Test brief applied.", applied);
    reveal("test-brief-card");
  };

  const openProperty = openId ? (propertyById.get(openId) ?? null) : null;
  const openMatch = openProperty ? (matches.find((m) => m.property.id === openProperty.id) ?? null) : null;
  const resultProps = {
    rows,
    filters: applied,
    sort,
    onSort: setSort,
    maxReach,
    avgTarget,
    shortlist: shortlistSet,
    onToggleShortlist: toggleShortlist,
    onOpen: setOpenId,
    whyCount: safePage === 0 ? 5 : 0,
  };

  return (
    <div className="min-h-dvh">
      <a href="#results" className="sr-only-focusable fixed left-4 top-4 z-50 rounded-full bg-ink px-5 py-3 font-semibold text-on-ink">
        Skip to results
      </a>
      <SiteHeader onSearch={() => setSearchOpen(true)} shortlistCount={shortlist.length} onShortlist={() => setPlanOpen(true)} />
      <OfflineBanner />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 pb-40 pt-2 sm:px-6">
        <BriefBar
          onInterpret={(text) => {
            briefRef.current?.run(text);
            setBriefOpen(true);
          }}
          onOpenDialog={() => setBriefOpen(true)}
          onTestBrief={runTestBrief}
          stats={{ properties: properties.length, rows: dataset.rows, evidence: dataset.evidence.length }}
        />

        <FilterPanel
          draft={draft}
          applied={applied}
          onDraft={setDraft}
          onApply={onApply}
          onDiscard={() => setDraft(applied)}
          onClearAll={() => applyNow(clearAll(applied), "All filters cleared.", applied)}
          counts={counts}
          places={places}
          audienceReach={audienceReach}
          draftCount={draftCount}
          dirty={dirty}
        />

        {isTestBrief && <TestBriefCard />}

        <section id="results" tabIndex={-1} aria-labelledby="results-title" className="scroll-mt-24 space-y-4 outline-none">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 px-1 pt-2">
            <div className="min-w-0">
              <p className="eyebrow">Results</p>
              <h2 id="results-title" className="display-title mt-1 text-[clamp(1.6rem,2.6vw,2.2rem)]">
                Matching inventory
              </h2>
            </div>
            <p className="max-w-3xl pb-1 text-[14.5px] text-on-surface-variant">{appliedText.length ? appliedText.join(" · ") : "All properties verified in India, no filters applied."}</p>
          </div>

          <SummaryTiles
            summary={summary}
            matches={matches}
            filters={applied}
            total={properties.length}
            hidden={hidden}
            showForeign={applied.showForeign}
            onToggleForeign={toggleForeign}
          />

          <div className="z-20 -mx-4 px-4 py-2 sm:-mx-6 sm:px-6 lg:sticky lg:top-[72px] lg:bg-[color-mix(in_oklab,var(--surface)_80%,transparent)] lg:backdrop-blur-xl">
            <ResultsToolbar sort={sort} onSort={setSort} view={view} onView={setView} dirty={dirty} onExport={() => exportCsv()} total={sorted.length} />
          </div>

          {matches.length > 0 ? (
            <>
              <MetroLegend title="Bars show reach by place" className="px-1" />
              {view === "table" ? (
                <>
                  <div className="hidden md:block">
                    <ResultsTable {...resultProps} />
                  </div>
                  <div className="md:hidden">
                    <ResultsGrid {...resultProps} />
                  </div>
                </>
              ) : (
                <ResultsGrid {...resultProps} />
              )}
              <Pagination
                total={sorted.length}
                page={safePage}
                perPage={perPage}
                onPage={setPage}
                onPerPage={(n) => {
                  setPerPage(n);
                  setPage(0);
                }}
              />
            </>
          ) : (
            <EmptyState
              filters={applied}
              relax={relax}
              hidden={applied.showForeign ? 0 : countMatches(properties, { ...applied, showForeign: true })}
              onApply={(f) => applyNow(f, "Filter loosened.", applied)}
              onClearAll={() => applyNow(clearAll(applied), "All filters cleared.", applied)}
              onShowForeign={toggleForeign}
            />
          )}
        </section>

        <footer className="card mt-10 flex flex-col gap-5 p-6 text-[14px] text-on-surface-variant sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Logo />
              <div>
                <p className="font-semibold text-on-surface">SpendOptix inventory explorer</p>
                <p className="tabular">
                  Data {dataset.version} · CSV sha256 {dataset.csvSha256.slice(0, 12)}… · {dataset.evidence.length} evidence rows retrieved by {dataset.retrieved}
                </p>
              </div>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap gap-2">
              <a className="btn btn-outline min-h-10 text-[14px]" href="/methodology">
                Methodology
              </a>
              <a className="btn btn-outline min-h-10 text-[14px]" href="/quality">
                Data quality
              </a>
            </nav>
          </div>
          <p className="leading-relaxed">
            Reach is the monthly users of a property&apos;s largest matching screen times the modelled share inside your filters; combined reach may count people twice.
            Take-home prototype for the SpendOptix Product Owner assignment, built on the brief&apos;s 30-row sample. Not an official SpendOptix product. App icons are the
            publishers&apos; own store or site icons, shown only to identify each listing; they belong to their owners.
          </p>
        </footer>
      </main>

      <ShortlistDock ids={shortlist} plan={plan} onOpen={() => setPlanOpen(true)} />

      {notice && (
        <div
          role="status"
          className={clsx(
            "rise fixed left-1/2 z-40 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full bg-ink py-1.5 pl-4 pr-1.5 text-[15px] text-on-ink shadow-[var(--shadow-lg)]",
            shortlist.length ? "bottom-24 sm:bottom-28" : "bottom-6",
          )}
        >
          <Check className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              className="min-h-9 rounded-full bg-[color-mix(in_oklab,var(--on-ink)_16%,transparent)] px-3.5 font-semibold transition-colors hover:bg-[color-mix(in_oklab,var(--on-ink)_26%,transparent)]"
              onClick={() => applyNow(notice.undo!, "Undone.")}
            >
              Undo
            </button>
          )}
          <button type="button" onClick={() => setNotice(null)} className="inline-flex size-9 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_oklab,var(--on-ink)_16%,transparent)]" aria-label="Dismiss">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <DetailModal
        property={openProperty}
        match={openMatch}
        filters={applied}
        avgTarget={avgTarget}
        onClose={() => setOpenId(null)}
        onOpen={setOpenId}
        shortlisted={openProperty ? shortlistSet.has(openProperty.id) : false}
        onToggleShortlist={toggleShortlist}
        budget={budget}
        onBudget={setBudget}
      />

      <PlanDialog
        open={planOpen}
        onOpenChange={setPlanOpen}
        plan={plan}
        ids={shortlist}
        state={planState}
        budget={budget}
        onBudget={setBudget}
        allocation={allocation}
        onAllocation={setAllocation}
        onRemove={(id) => setShortlist(shortlist.filter((x) => x !== id))}
        onOpenProperty={(id) => {
          setPlanOpen(false);
          setOpenId(id);
        }}
        onExportCsv={() => exportCsv(sorted.filter((m) => shortlistSet.has(m.property.id)), "shortlist")}
        onExportPdf={async () => (await import("@/lib/export-plan")).exportPlanPdf(plan, dataset.version)}
        onExportDocx={async () => (await import("@/lib/export-plan")).exportPlanDocx(plan, dataset.version)}
        onClear={() => {
          setShortlist([]);
          setPlanOpen(false);
        }}
      />

      <BriefDialog
        ref={briefRef}
        open={briefOpen}
        onOpenChange={setBriefOpen}
        onApply={(f) => {
          applyNow({ ...f, showForeign: applied.showForeign }, "Brief applied.", applied);
          reveal("results");
        }}
        onDraft={(f) => setDraft({ ...f, showForeign: applied.showForeign })}
        preview={(f) => countMatches(properties, { ...f, showForeign: applied.showForeign })}
      />

      <Omnibox
        open={searchOpen}
        onOpenChange={setSearchOpen}
        applied={applied}
        onApplyFilters={(f, label) => applyNow(f, `${label} applied.`, applied)}
        onOpenProperty={setOpenId}
      />
    </div>
  );
}

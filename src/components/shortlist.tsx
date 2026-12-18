"use client";
// Shortlist: a floating dock while anything is shortlisted, and the plan dialog with the budget
// estimator (impressions kept apart from people), reach bounds, the AI read-out and the CSV, PDF and
// DOCX exports.
import clsx from "clsx";
import { ArrowRight, FileDown, FileSpreadsheet, FileText, IndianRupee, ListChecks, LoaderCircle, Radar, Trash2, Users, X, type LucideIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { compact, groupIndian, inr, pct, sharePct } from "@/domain/format";
import type { Allocation, Plan } from "@/domain/plan";
import { propertyById } from "@/lib/data";
import { PlanInsights } from "./plan-insights";
import { ConfBadge, PropertyIcon } from "./ui";

export function ShortlistDock({ ids, plan, onOpen }: { ids: readonly string[]; plan: Plan; onOpen: () => void }) {
  if (ids.length === 0) return null;
  const shown = ids.slice(0, 4);
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3 sm:bottom-6">
      <div className="glass rise pointer-events-auto flex max-w-[min(96vw,720px)] items-center gap-3 rounded-full py-2 pl-2.5 pr-2 shadow-[var(--shadow-lg)] ring-1 ring-[var(--hairline)]">
        <span className="flex shrink-0 -space-x-3" aria-hidden="true">
          {shown.map((id) => {
            const p = propertyById.get(id);
            return p ? <PropertyIcon key={id} id={id} name={p.name} size={36} className="ring-[3px] ring-[var(--surface-lowest)]" /> : null;
          })}
          {ids.length > shown.length && (
            <span className="inline-flex size-9 items-center justify-center rounded-[10px] bg-ink text-[12px] font-bold text-on-ink ring-[3px] ring-[var(--surface-lowest)]">+{ids.length - shown.length}</span>
          )}
        </span>
        <p className="min-w-0 leading-tight">
          <span className="block font-semibold">{ids.length} shortlisted</span>
          <span className="block truncate text-[13px] text-on-surface-variant">
            Combined reach {compact(plan.combinedReach)} (may overlap)
            {plan.outside.length > 0 && ` · ${plan.outside.length} outside your filters`}
          </span>
        </p>
        <button type="button" onClick={onOpen} className="btn btn-ink ml-1 min-h-11 shrink-0 px-5">
          Open plan
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

const BUDGET_PRESETS = [
  [500000, "₹5L"],
  [1000000, "₹10L"],
  [2500000, "₹25L"],
  [10000000, "₹1Cr"],
] as const;

function PlanKpi({ label, icon: Icon, children }: { label: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow pt-1">{label}</p>
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant" aria-hidden="true">
          <Icon className="size-[18px]" />
        </span>
      </div>
      {children}
    </div>
  );
}

export interface PlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: Plan;
  ids: readonly string[];
  /** The applied filters as the page's query string, for the read-out. */
  state: string;
  budget: number | null;
  onBudget: (v: number | null) => void;
  allocation: Allocation;
  onAllocation: (a: Allocation) => void;
  onRemove: (id: string) => void;
  onOpenProperty: (id: string) => void;
  onExportCsv: () => void;
  onExportPdf: () => Promise<void>;
  onExportDocx: () => Promise<void>;
  onClear: () => void;
}

export function PlanDialog(props: PlanDialogProps) {
  const { open, onOpenChange, plan, ids, state, budget, onBudget, allocation, onAllocation, onRemove, onOpenProperty, onExportCsv, onExportPdf, onExportDocx, onClear } = props;
  const budgetId = useId();
  const [busy, setBusy] = useState<null | "pdf" | "docx">(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (kind: "pdf" | "docx") => {
    setBusy(kind);
    setError(null);
    try {
      await (kind === "pdf" ? onExportPdf() : onExportDocx());
    } catch {
      setError(`The ${kind.toUpperCase()} could not be built. CSV export still works.`);
    } finally {
      setBusy(null);
    }
  };
  const maxBudget = Math.max(...plan.rows.map((r) => r.budget), 1);
  const avgCpm = plan.rows.length ? plan.rows.reduce((s, r) => s + r.cpm, 0) / plan.rows.length : null;
  const avgFloor = plan.rows.length ? plan.rows.reduce((s, r) => s + r.floor, 0) / plan.rows.length : null;
  const none = plan.rows.length === 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-40 bg-[var(--scrim)] backdrop-blur-[6px]" />
        <Dialog.Content
          className="dialog-pop fixed left-1/2 top-1/2 z-50 flex h-[min(95dvh,1060px)] w-[min(97vw,1200px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[26px] bg-surface text-on-surface shadow-[var(--shadow-lg)] outline-none sm:rounded-[34px]"
          data-testid="plan-sheet"
        >
          <header className="flex items-start gap-4 border-b border-hairline bg-[color-mix(in_oklab,var(--surface-lowest)_70%,transparent)] px-5 py-4 backdrop-blur-xl sm:px-7 sm:py-5">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-on-ink shadow-[var(--shadow-pill)]" aria-hidden="true">
              <ListChecks className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="display-title text-[clamp(1.5rem,2.4vw,2rem)]">Shortlist plan</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[15px] text-on-surface-variant">Reach uses your applied filters. Impressions are ad views, not people.</Dialog.Description>
            </div>
            <Dialog.Close className="icon-btn" aria-label="Close plan">
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="thin-scroll relative min-h-0 flex-1 overflow-y-auto">
            <div className="space-y-5 px-4 py-5 sm:px-7 sm:py-6">
              <div className="card flex flex-wrap items-end gap-x-6 gap-y-4 p-5 sm:p-6">
                <div>
                  <label htmlFor={budgetId} className="mb-1.5 block text-[14px] font-semibold">
                    Total budget (₹)
                  </label>
                  <input
                    id={budgetId}
                    inputMode="numeric"
                    autoComplete="off"
                    value={budget ?? ""}
                    placeholder="e.g. 1000000"
                    onChange={(e) => {
                      const d = e.target.value.replace(/[^\d]/g, "").slice(0, 12);
                      onBudget(d === "" ? null : Number(d));
                    }}
                    className="field tabular w-60 text-[17px] font-semibold"
                  />
                  <span className="mt-1.5 block h-5 text-[13.5px] text-on-surface-variant tabular">{budget ? inr(budget) : "Budget ÷ CPM × 1,000 = impressions"}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pb-7">
                  {BUDGET_PRESETS.map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onBudget(v)}
                      aria-pressed={budget === v}
                      aria-label={`${label}: set the total budget to ${inr(v)}`}
                      className={clsx("min-h-10 rounded-full px-3.5 text-[14px] font-semibold transition-colors", budget === v ? "bg-ink text-on-ink" : "bg-surface-container hover:bg-surface-high")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <fieldset className="mb-7 ml-auto inline-flex items-center gap-1 rounded-full bg-surface-container p-1">
                  <legend className="sr-only">Split the budget</legend>
                  {(
                    [
                      ["equal", "Split equally"],
                      ["reach", "Split by reach"],
                    ] as const
                  ).map(([v, label]) => (
                    <label
                      key={v}
                      className={clsx(
                        "inline-flex min-h-10 cursor-pointer items-center rounded-full px-4 text-[14px] font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--accent)]",
                        allocation === v ? "bg-ink text-on-ink shadow-[var(--shadow-pill)]" : "text-on-surface-variant hover:text-on-surface",
                      )}
                    >
                      <input type="radio" name="allocation" className="sr-only" checked={allocation === v} onChange={() => onAllocation(v)} />
                      {label}
                    </label>
                  ))}
                </fieldset>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <PlanKpi label="Combined reach (may overlap)" icon={Users}>
                  <p className="display-num mt-3 text-[42px]">{compact(plan.combinedReach)}</p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant tabular">{groupIndian(plan.combinedReach)} users, summed</p>
                </PlanKpi>
                <PlanKpi label="Unique people" icon={Radar}>
                  <p className="display-num mt-3 text-[42px]">{plan.rows.length > 1 ? `${compact(plan.uniqueMin)}–${compact(plan.uniqueMax)}` : compact(plan.uniqueMin)}</p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant">At least the largest single reach, at most the sum. Overlap between properties isn&apos;t published.</p>
                </PlanKpi>
                <PlanKpi label="Impressions" icon={FileSpreadsheet}>
                  <p className="display-num mt-3 text-[42px]">{plan.budget ? compact(plan.impressions) : "–"}</p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant">
                    {plan.budget ? `${groupIndian(plan.impressions)} at rate card; up to ${compact(plan.impressionsAtFloor)} at estimated floors` : "Enter a budget: budget ÷ CPM × 1,000."}
                  </p>
                </PlanKpi>
                <PlanKpi label="Average price" icon={IndianRupee}>
                  <p className="display-num mt-3 text-[42px]">{avgCpm !== null ? inr(avgCpm) : "–"}</p>
                  <p className="mt-2 text-[13.5px] text-on-surface-variant">{avgFloor !== null ? `Mean CPM of the plan; floor ${inr(avgFloor)} (est.)` : "Mean CPM of the plan"}</p>
                </PlanKpi>
              </div>

              <PlanInsights plan={plan} ids={ids} state={state} budget={budget} allocation={allocation} />

              <section aria-labelledby="plan-rows-title" className="card p-2 sm:p-3">
                <h3 id="plan-rows-title" className="flex items-center gap-2 px-3 pb-2 pt-3 text-[17px] font-semibold">
                  In the plan
                  <span className="rounded-full bg-surface-container px-2 text-[13px] font-semibold text-on-surface-variant tabular">{plan.rows.length}</span>
                </h3>
                {none ? (
                  <p className="m-2 rounded-[18px] bg-surface-low p-4 text-on-surface-variant">None of your shortlisted properties match the applied filters.</p>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {plan.rows.map((r, i) => {
                      const share = plan.combinedReach > 0 ? r.reach / plan.combinedReach : 0;
                      return (
                        <li key={r.id} className="rise grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 px-3 py-4 md:grid-cols-[auto_minmax(12rem,1.3fr)_1fr_1fr_auto]" style={{ "--i": i } as CSSProperties}>
                          <PropertyIcon id={r.id} name={r.name} size={44} />
                          <div className="min-w-0">
                            <button type="button" onClick={() => onOpenProperty(r.id)} className="text-left font-semibold transition-colors hover:text-accent-ink">
                              {r.name}
                            </button>
                            <span className="block text-[13.5px] text-on-surface-variant">{r.environments}</span>
                            <ConfBadge level={r.confidence} prefix="Reach" className="mt-1" />
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemove(r.id)}
                            className="icon-btn md:order-last"
                            aria-label={`Remove ${r.name}`}
                            title="Remove from the shortlist"
                          >
                            <X className="size-4" aria-hidden="true" />
                          </button>
                          <div className="col-span-3 md:col-span-1">
                            <p className="flex items-baseline justify-between gap-2 text-[14px]">
                              <span>
                                <span className="font-semibold tabular">{compact(r.reach)}</span> <span className="text-on-surface-variant">reach</span>
                              </span>
                              <span className="text-on-surface-variant tabular">
                                {pct(share)} of plan · {sharePct(r.targetShare)} fit
                              </span>
                            </p>
                            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-track" aria-hidden="true">
                              <div className="stripes grow-x h-full rounded-full" style={{ width: `${Math.max(share, 0.01) * 100}%`, "--i": i } as CSSProperties} />
                            </div>
                            <p className="mt-1.5 text-[13px] text-on-surface-variant tabular">
                              CPM {inr(r.cpm)} · floor {inr(r.floor)} (est.)
                            </p>
                          </div>
                          <div className="col-span-3 md:col-span-1">
                            <p className="flex items-baseline justify-between gap-2 text-[14px]">
                              <span>
                                <span className="font-semibold tabular">{plan.budget ? inr(r.budget) : "–"}</span> <span className="text-on-surface-variant">budget</span>
                              </span>
                              <span className="text-on-surface-variant tabular">{plan.budget ? `${compact(r.impressions)} impr.` : ""}</span>
                            </p>
                            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-track" aria-hidden="true">
                              <div className="grow-x h-full rounded-full bg-ink" style={{ width: `${plan.budget ? Math.max(r.budget / maxBudget, 0.01) * 100 : 0}%`, "--i": i } as CSSProperties} />
                            </div>
                            <p className="mt-1.5 text-[13px] text-on-surface-variant tabular">{plan.budget ? `up to ${compact(r.impressionsAtFloor)} at the floor` : "Add a budget above"}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {plan.outside.length > 0 && (
                <p role="note" className="rounded-[20px] bg-tertiary-container p-4 text-on-tertiary-container">
                  Outside your applied filters, so left out of the totals: {plan.outside.join(", ")}.
                </p>
              )}
            </div>
          </div>

          <footer className="flex flex-wrap items-center gap-2 border-t border-hairline bg-[color-mix(in_oklab,var(--surface-lowest)_70%,transparent)] px-5 py-3.5 backdrop-blur-xl sm:px-7">
            <span className="mr-1 text-[13.5px] font-semibold text-on-surface-variant">Export</span>
            <button type="button" onClick={onExportCsv} disabled={none} className="btn btn-outline min-h-11 text-[15px]">
              <FileSpreadsheet className="size-4" aria-hidden="true" /> CSV
            </button>
            <button type="button" onClick={() => run("pdf")} disabled={none || busy !== null} className="btn btn-outline min-h-11 text-[15px]">
              {busy === "pdf" ? <LoaderCircle className="orbit size-4" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />}
              {busy === "pdf" ? "Building PDF…" : "PDF plan"}
            </button>
            <button type="button" onClick={() => run("docx")} disabled={none || busy !== null} className="btn btn-outline min-h-11 text-[15px]">
              {busy === "docx" ? <LoaderCircle className="orbit size-4" aria-hidden="true" /> : <FileText className="size-4" aria-hidden="true" />}
              {busy === "docx" ? "Building DOCX…" : "DOCX plan"}
            </button>
            {error && (
              <p role="alert" className="text-[14px] font-medium text-error">
                {error}
              </p>
            )}
            <button type="button" onClick={onClear} className="btn btn-ghost ml-auto min-h-11 text-[15px] text-error">
              <Trash2 className="size-4" aria-hidden="true" /> Clear shortlist
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

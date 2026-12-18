// Number formatting for an Indian planning audience. Deterministic: no locale lookups at runtime.

/** Indian digit grouping: 3,20,040 and ₹1,00,000. */
export function groupIndian(n: number): string {
  const neg = n < 0;
  const [int, frac] = Math.abs(n).toString().split(".");
  const digits = int!;
  let out: string;
  if (digits.length <= 3) out = digits;
  else {
    const last3 = digits.slice(-3);
    const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    out = `${rest},${last3}`;
  }
  return `${neg ? "-" : ""}${out}${frac ? `.${frac}` : ""}`;
}

const trim = (s: string) => s.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");

/** Compact user counts as in the mockup: 3.2M, 350M, 436K, 1.5K; below 1,000 shows "<1K". */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return "–";
  if (n < 1000) return "<1K";
  if (n < 1e6) return `${trim((n / 1e3).toFixed(n < 1e4 ? 1 : 0))}K`;
  if (n < 1e9) return `${trim((n / 1e6).toFixed(n < 1e8 ? 1 : 0))}M`;
  return `${trim((n / 1e9).toFixed(2))}B`;
}

export const inr = (n: number): string => `₹${groupIndian(Math.round(n))}`;

/** A 0–1 share as a percent. Shares under 1% keep one decimal so small segments don't read as 0%. */
export function pct(share: number, digits?: number): string {
  const v = share * 100;
  const d = digits ?? (v > 0 && v < 1 ? 1 : 0);
  if (v > 0 && v < 0.1 && d <= 1) return "<0.1%";
  return `${trim(v.toFixed(d))}%`;
}

/** A property's share of users in the filters: one decimal below 10% (0.9%, 1.1%), whole above (16%). */
export const sharePct = (share: number): string => pct(share, share < 0.1 ? 1 : 0);

export const plural = (n: number, one: string, many = `${one}s`): string => `${groupIndian(n)} ${n === 1 ? one : many}`;

/** "Hindi, English and Tamil" */
export function listJoin(items: readonly string[], conj = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${conj} ${items[items.length - 1]}`;
}

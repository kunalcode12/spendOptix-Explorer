// Small numeric helpers shared by the pipeline and the app. All deterministic.

/**
 * Hamilton's largest-remainder method: split `total` into integers proportional to `weights`
 * that add up to exactly `total`. Ties go to the earlier index, so the result never varies.
 */
export function largestRemainder(weights: readonly number[], total: number): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const t = Math.max(0, Math.round(total));
  const sum = weights.reduce((a, w) => a + Math.max(0, w), 0);
  if (sum <= 0 || t === 0) {
    const out = new Array<number>(n).fill(0);
    if (t > 0) out[0] = t;
    return out;
  }
  const exact = weights.map((w) => (Math.max(0, w) / sum) * t);
  const floors = exact.map((x) => Math.floor(x));
  let left = t - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, r: x - Math.floor(x) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) floors[order[k]!.i]! += 1;
  return floors;
}

/** Integer percentages that add to exactly 100. */
export const toPercents = (shares: readonly number[]): number[] => largestRemainder(shares, 100);

export function normalise(values: readonly number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error("normalise: non-positive sum");
  return values.map((v) => v / sum);
}

export const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) throw new Error("median of empty list");
  const mid = Math.floor(n / 2);
  return n % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Quartiles by the median-of-halves method (Tukey's hinges). */
export function quartiles(values: readonly number[]): { q1: number; q3: number } {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  const lower = s.slice(0, Math.floor(n / 2));
  const upper = s.slice(Math.ceil(n / 2));
  return { q1: median(lower), q3: median(upper) };
}

/** Round to a fixed number of decimals, avoiding binary noise in committed JSON. */
export const round = (x: number, decimals = 6): number => {
  const f = 10 ** decimals;
  return Math.round(x * f) / f;
};

export const floorTo = (x: number, step: number): number => Math.floor(x / step + 1e-9) * step;

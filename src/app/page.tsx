import { Explorer } from "@/components/explorer";
import { decodeState } from "@/domain/url";

// Rendered per request so a shared link (filters, sort, open property) arrives already filtered.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (typeof value === "string") qs.set(k, value.slice(0, 2000));
  }
  return <Explorer initial={decodeState(qs.toString())} />;
}

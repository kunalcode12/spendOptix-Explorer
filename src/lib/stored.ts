"use client";
// Small localStorage-backed lists (shortlist, recent searches). useSyncExternalStore keeps the
// server render and the first client render identical, then picks up the stored value.
import { useCallback, useMemo, useSyncExternalStore } from "react";

const listeners = new Map<string, Set<() => void>>();
/** Choices set in this tab; another tab's change (a storage event) clears the key here. */
const memory = new Map<string, string>();

function subscribe(key: string, cb: () => void): () => void {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== key) return;
    memory.delete(key);
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    set.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseList(raw: string | null, allowed?: (v: string) => boolean): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is string => typeof x === "string" && x.length <= 200 && (!allowed || allowed(x)));
  } catch {
    return [];
  }
}

/** One of a few fixed choices kept in localStorage (the results layout, say). Unknown values fall back. */
export function useStoredChoice<T extends string>(key: string, choices: readonly T[], fallback: T): [T, (next: T) => void] {
  const raw = useSyncExternalStore(
    useCallback((cb: () => void) => subscribe(key, cb), [key]),
    () => memory.get(key) ?? read(key),
    () => null,
  );
  const value = raw !== null && (choices as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const set = useCallback(
    (next: T) => {
      // Held in memory too, so the choice applies in private mode, where storage throws.
      memory.set(key, next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Not remembered after a reload; it still applies now.
      }
      listeners.get(key)?.forEach((cb) => cb());
    },
    [key],
  );
  return [value, set];
}

/** A list of strings kept in localStorage. `allowed` drops stale or tampered entries. */
export function useStoredList(key: string, max: number, allowed?: (v: string) => boolean): [string[], (next: string[]) => void] {
  const raw = useSyncExternalStore(
    useCallback((cb: () => void) => subscribe(key, cb), [key]),
    () => read(key),
    () => null,
  );
  const value = useMemo(() => parseList(raw, allowed).slice(0, max), [raw, allowed, max]);
  const set = useCallback(
    (next: string[]) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(next.slice(0, max)));
      } catch {
        // Private mode or storage full: the list just isn't remembered.
      }
      listeners.get(key)?.forEach((cb) => cb());
    },
    [key, max],
  );
  return [value, set];
}

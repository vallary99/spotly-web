"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { businessHref } from "@/lib/urls";

const RECENT_KEY = "spotly_recent_searches";

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function rememberSearch(q: string) {
  try {
    const list = [q, ...readRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // storage can be unavailable (private mode); recent searches are optional
  }
}

// Full-screen search (Val, Dec 2026). Live suggestions while typing; Enter
// hands the text back to the home page, which shows results filtered by the
// current city and neighborhood, like the quick filters.
export function SearchOverlay({
  open,
  initialQuery,
  locationLabel,
  categories,
  onClose,
  onSubmit,
  onPickLocation,
  onPickCategory,
}: {
  open: boolean;
  initialQuery: string;
  locationLabel: string;
  categories: { id: string; label: string }[];
  onClose: () => void;
  onSubmit: (q: string) => void;
  onPickLocation: () => void;
  onPickCategory: (id: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Awaited<ReturnType<typeof api.search>> | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setRecent(readRecent());
    const t = setTimeout(() => input.current?.focus(), 80);
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = "";
    };
  }, [open, initialQuery]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => {
      api.search(query).then(setResults).catch(() => setResults(null));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  if (!open) return null;

  const submit = (q: string) => {
    const text = q.trim();
    if (!text) return;
    rememberSearch(text);
    onSubmit(text);
  };

  const typed = query.trim().length >= 2;
  return (
    <div className="fixed inset-0 z-[280] flex flex-col bg-cream" role="dialog" aria-label="Search">
      <form
        className="flex items-center gap-2 border-b border-border px-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(query);
        }}
      >
        <button type="button" onClick={onClose} aria-label="Close search" className="flex h-10 w-10 flex-none items-center justify-center text-warm-brown">
          <i className="bi bi-arrow-left text-xl" aria-hidden="true" />
        </button>
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          enterKeyHint="search"
          placeholder="Search restaurants, coffee, experiences…"
          className="min-w-0 flex-1 rounded-full border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-terracotta"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="flex h-10 w-10 flex-none items-center justify-center text-warm-clay">
            <i className="bi bi-x-circle-fill" aria-hidden="true" />
          </button>
        )}
      </form>

      <button onClick={onPickLocation} className="flex items-center gap-2 px-4 py-3 text-left text-sm text-warm-clay">
        <i className="bi bi-geo-alt" aria-hidden="true" />
        Searching in <span className="font-semibold text-warm-brown">{locationLabel}</span>
        <span className="ml-auto text-terracotta">Change</span>
      </button>

      <div className="flex-1 overflow-y-auto px-3 pb-8">
        {typed ? (
          <>
            <button
              onClick={() => submit(query)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-3 text-left text-sm font-semibold text-terracotta hover:bg-surface"
            >
              <i className="bi bi-search" aria-hidden="true" /> See all results for “{query.trim()}”
            </button>
            {results?.businesses.map((b) => (
              <Link
                key={b.id}
                href={businessHref(b)}
                onClick={() => {
                  rememberSearch(query.trim());
                  onClose();
                }}
                className="flex items-center gap-2.5 rounded-xl px-3 py-3 text-sm text-text hover:bg-surface"
              >
                <i className="bi bi-shop text-warm-clay" aria-hidden="true" />
                <span className="flex-1">{b.name}</span>
                <span className="text-xs text-warm-clay">{b.categories?.[0]}</span>
              </Link>
            ))}
            {results?.experiences.map((e) => (
              <Link
                key={e.id}
                href={`/?experience=${e.id}`}
                onClick={onClose}
                className="flex items-center gap-2.5 rounded-xl px-3 py-3 text-sm text-text hover:bg-surface"
              >
                <i className="bi bi-calendar-event text-warm-clay" aria-hidden="true" />
                <span>{e.title}</span>
              </Link>
            ))}
          </>
        ) : (
          <>
            {recent.length > 0 && (
              <div className="mb-4">
                <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-warm-clay">Recent</p>
                {recent.map((r) => (
                  <button key={r} onClick={() => submit(r)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-3 text-left text-sm text-text hover:bg-surface">
                    <i className="bi bi-clock-history text-warm-clay" aria-hidden="true" /> {r}
                  </button>
                ))}
              </div>
            )}
            {categories.length > 0 && (
              <div>
                <p className="px-3 pb-2 pt-2 text-xs font-semibold uppercase tracking-wide text-warm-clay">Browse</p>
                <div className="flex flex-wrap gap-2 px-3">
                  {categories.map((c) => (
                    <button key={c.id} onClick={() => onPickCategory(c.id)} className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-text">
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

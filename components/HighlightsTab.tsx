"use client";

import { useCanPostHighlights } from "@/lib/useCanPostHighlights";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, type Highlight } from "@/lib/api";
import { useAuth } from "./AuthContext";
import { HighlightComposer, type HighlightComposerHandle } from "./HighlightComposer";
import { HighlightsViewer } from "./HighlightsViewer";
import { clearSeenHighlights, markHighlightSeen, seenHighlightIds } from "@/lib/seenHighlights";

function TabSwitch({ onDiscover }: { onDiscover: () => void }) {
  return (
    <div className="flex items-center gap-5 text-base">
      <button type="button" onClick={onDiscover} className="flex min-h-[44px] items-center font-medium text-white/75">
        Discover
      </button>
      <span className="border-b-[3px] border-gold py-2.5 font-bold text-white">Highlights</span>
    </div>
  );
}

// The Highlights tab (Val, Dec 2026): a full-screen vertical feed that
// covers the page, with the Discover | Highlights switch at the top. Hosts
// get a "+" at the top left to post. The bottom nav stays on top on mobile.
// A shared link (/?highlight=<id>) opens with that highlight first.
export function HighlightsTab({ onDiscover }: { onDiscover: () => void }) {
  const params = useSearchParams();
  const sharedId = params.get("highlight");
  const { businessId: ownBusinessId, authed } = useAuth();
  // Only a business that is visible to the public can post highlights.
  const canPost = useCanPostHighlights(ownBusinessId);
  const businessId = canPost ? ownBusinessId : null;
  const composer = useRef<HighlightComposerHandle>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [items, setItems] = useState<Highlight[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [version, setVersion] = useState(0);
  // What was watched before this visit. Fixed for the visit, so scrolling
  // back and paging stay consistent; new views only count next time.
  const excludeRef = useRef<string[]>([]);
  const [hadSeen, setHadSeen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let local = seenHighlightIds();
        if (authed) {
          // Signed in: the server remembers what you watched on every device.
          // Move anything this device saved before signing in over to it.
          if (local.length) {
            await api.highlights.markViewed(local).catch(() => {});
            clearSeenHighlights();
          }
          local = [];
        }
        excludeRef.current = local.filter((id) => id !== sharedId);
        const [feed, shared] = await Promise.all([
          api.highlights.feed({ limit: 10, exclude: excludeRef.current }),
          sharedId ? api.highlights.getOne(sharedId).catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setHadSeen(authed ? !!feed.returning : excludeRef.current.length > 0);
        const list = shared ? [shared, ...feed.items.filter((h) => h.id !== shared.id)] : feed.items;
        setItems(list);
        setCursor(feed.nextCursor);
        setHasMore(!!feed.nextCursor);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // authed is read once per load on purpose: signing in mid-visit (to like,
    // say) must not reset the feed you are scrolling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedId, version]);

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore || !cursor) return;
    setLoadingMore(true);
    api.highlights
      .feed({ limit: 10, cursor, exclude: excludeRef.current })
      .then((res) => {
        setItems((prev) => [...prev, ...res.items.filter((n) => !prev.some((p) => p.id === n.id))]);
        setCursor(res.nextCursor);
        setHasMore(!!res.nextCursor);
      })
      .catch(() => setHasMore(false))
      .finally(() => setLoadingMore(false));
  }, [loadingMore, hasMore, cursor]);

  const patch = useCallback((id: string, p: Partial<Highlight>) => {
    setItems((prev) => prev.map((h) => (h.id === id ? { ...h, ...p } : h)));
  }, []);

  const plus = businessId ? (
    <button type="button" onClick={() => composer.current?.start()} aria-label="Add your highlight" className="flex h-11 w-11 items-center justify-center">
      <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-terracotta text-white">
        <i className="bi bi-plus-lg text-base" aria-hidden="true" />
      </span>
    </button>
  ) : null;

  return (
    <div
      className="fixed inset-0 z-[240] bg-black"
      onTouchStart={(e) => {
        const t = e.touches[0];
        swipe.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const start = swipe.current;
        swipe.current = null;
        if (!start) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        // A clear sideways swipe to the right goes back to Discover; mostly
        // vertical swipes are the feed scrolling and are left alone.
        if (dx > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) onDiscover();
      }}
    >
      {loading ? (
        <div className="flex h-full items-center justify-center text-sm text-white/70">Loading...</div>
      ) : items.length === 0 ? (
        <div className="relative mx-auto flex h-full w-full max-w-[460px] flex-col items-center justify-center px-8 text-center text-white">
          <div className="absolute left-2 right-2 top-5 flex items-center justify-between">
            <div className="flex h-11 min-w-[44px] items-center">{plus}</div>
            <TabSwitch onDiscover={onDiscover} />
            <div className="w-11" />
          </div>
          <i className="bi bi-play-circle mb-4 text-5xl text-gold" aria-hidden="true" />
          {hadSeen ? (
            <>
              <h2 className="mb-2 text-xl font-bold">You&apos;re all caught up</h2>
              <p className="mb-6 text-sm text-white/75">New highlights will show up here as places post them.</p>
              <button
                onClick={async () => {
                  if (authed) await api.highlights.clearViews().catch(() => {});
                  else clearSeenHighlights();
                  setLoading(true);
                  setVersion((v) => v + 1);
                }}
                className="mb-3 min-h-[48px] rounded-full bg-terracotta px-7 text-sm font-semibold text-white"
              >
                Watch again
              </button>
            </>
          ) : (
            <>
              <h2 className="mb-2 text-xl font-bold">No highlights yet</h2>
              <p className="mb-6 text-sm text-white/75">Short videos from the places and hosts around Nairobi will show up here.</p>
            </>
          )}
          {businessId && !hadSeen ? (
            <button onClick={() => composer.current?.start()} className="min-h-[48px] rounded-full bg-terracotta px-7 text-sm font-semibold text-white">
              Post the first highlight
            </button>
          ) : (
            <button onClick={onDiscover} className="min-h-[48px] rounded-full border border-white/60 px-7 text-sm font-semibold text-white">
              Back to Discover
            </button>
          )}
        </div>
      ) : (
        <HighlightsViewer
          items={items}
          startIndex={0}
          hasMore={hasMore}
          onLoadMore={loadMore}
          onChange={patch}
          onSeen={(id) => {
            if (authed) api.highlights.markViewed([id]).catch(() => {});
            else markHighlightSeen(id);
          }}
          topLeft={plus}
          title={<TabSwitch onDiscover={onDiscover} />}
        />
      )}
      {businessId && <HighlightComposer ref={composer} businessId={businessId} onPosted={() => setVersion((v) => v + 1)} />}
    </div>
  );
}

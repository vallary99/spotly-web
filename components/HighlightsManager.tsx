"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type MyHighlight } from "@/lib/api";
import { useToast } from "./ToastContext";
import { HIGHLIGHT_MAX_SECONDS } from "./HighlightComposer";
import { HighlightPlayer } from "./HighlightPlayer";

// Host-side Highlights card (Val, Dec 2026), at the top of the dashboard.
// The avatar with the "+" is the Instagram-style way in: tap it (or the
// button) and the video picker opens. Posting itself lives in
// HighlightComposer, owned by the dashboard so the post-event card can open
// it too. refreshKey changes after each post so this list reloads.
export function HighlightsManager({
  businessId,
  onAdd,
  refreshKey,
}: {
  businessId: string;
  onAdd: () => void;
  refreshKey: number;
}) {
  const { showToast } = useToast();
  const [mine, setMine] = useState<MyHighlight[]>([]);
  const [playing, setPlaying] = useState<MyHighlight | null>(null);

  const load = useCallback(() => {
    api.highlights.mine(businessId).then(setMine).catch(() => setMine([]));
  }, [businessId]);
  useEffect(load, [load, refreshKey]);

  const remove = async (id: string) => {
    if (!window.confirm("Remove this highlight?")) return;
    try {
      await api.highlights.remove(id);
      setPlaying(null);
      load();
    } catch {
      showToast("Couldn't remove that. Please try again.");
    }
  };

  // Four tiles across on mobile, then it scrolls sideways. No card behind it.
  const tile = "relative aspect-[3/4] flex-none basis-[calc((100%-2.25rem)/4)] snap-start overflow-hidden rounded-xl";
  return (
    <section aria-label="Highlights" className="mb-6">
      <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 [scrollbar-width:none] md:basis-auto">
        <li className={`${tile} md:basis-[110px]`}>
          <button
            type="button"
            onClick={onAdd}
            aria-label={`Post a highlight (up to ${HIGHLIGHT_MAX_SECONDS} seconds)`}
            title={`Post a short video, up to ${HIGHLIGHT_MAX_SECONDS} seconds`}
            className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-terracotta/50 text-terracotta"
          >
            <i className="bi bi-plus-lg text-2xl" aria-hidden="true" />
            <span className="text-[11px] font-semibold">New</span>
          </button>
        </li>
        {mine.map((h) => {
          const dim = h.expired || h.status === "REMOVED" || h.status === "REJECTED";
          return (
            <li key={h.id} className={`${tile} bg-[#5A3F33] md:basis-[110px]`}>
              <button
                type="button"
                onClick={() => setPlaying(h)}
                aria-label={h.caption ? `Play highlight: ${h.caption}` : "Play highlight"}
                className="absolute inset-0 h-full w-full"
              >
                {h.posterUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={h.posterUrl} alt="" className={`h-full w-full object-cover ${dim ? "opacity-40" : ""}`} />
                )}
                <span className="absolute inset-0 flex items-center justify-center">
                  <i className="bi bi-play-fill text-3xl text-white/90 drop-shadow" aria-hidden="true" />
                </span>
              </button>
              <button
                onClick={() => remove(h.id)}
                aria-label="Remove highlight"
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <i className="bi bi-x text-base" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {playing && <HighlightPlayer highlight={playing} onClose={() => setPlaying(null)} onRemove={remove} />}
    </section>
  );
}

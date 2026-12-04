"use client";

import { useEffect } from "react";
import type { MyHighlight } from "@/lib/api";

// Full-screen player for the owner's own highlight (Val, Dec 2026: owners
// couldn't open a highlight after posting it). Shows the video with
// controls, the caption, and the like count, which only the owner sees.
export function HighlightPlayer({
  highlight,
  onClose,
  onRemove,
}: {
  highlight: MyHighlight;
  onClose: () => void;
  onRemove: (id: string) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const note =
    highlight.expired
      ? "No longer on the feed (30 days passed)."
      : highlight.status === "REPORTED"
        ? "Hidden from the feed while it's reviewed."
        : highlight.status === "REJECTED"
          ? `Removed by Spotly${highlight.rejectReason ? `: ${highlight.rejectReason}` : "."}`
          : null;

  return (
    <div className="fixed inset-0 z-[400] flex flex-col bg-black text-white" role="dialog" aria-label="Your highlight">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <button onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <i className="bi bi-heart-fill text-error" aria-hidden="true" /> {highlight.likeCount}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <video
          src={highlight.videoUrl}
          poster={highlight.posterUrl ?? undefined}
          controls
          autoPlay
          playsInline
          loop
          className="max-h-full max-w-full"
        />
      </div>
      <div className="space-y-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
        {highlight.caption && <p className="text-sm text-white/90">{highlight.caption}</p>}
        {note && <p className="text-xs text-white/60">{note}</p>}
        <button
          onClick={() => onRemove(highlight.id)}
          className="rounded-full border border-white/40 px-5 py-2 text-sm font-semibold text-white"
        >
          Remove highlight
        </button>
      </div>
    </div>
  );
}

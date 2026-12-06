"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { api, ApiError, type Highlight } from "@/lib/api";
import { businessHref } from "@/lib/urls";
import { useAuth } from "./AuthContext";
import { useBookmarks } from "./BookmarksContext";
import { useToast } from "./ToastContext";
import { BusinessAvatar } from "./BusinessAvatar";

const REPORT_REASONS = ["Inappropriate content", "Not from this business", "Spam or misleading", "Something else"];

// Vertical Highlights feed (Val, Dec 2026), the body of the Highlights tab.
// One video per screen, swipe or scroll for the next. Watching needs no
// account; like, save and report open the sign-in modal first and then carry
// on. Report is tucked in the "..." menu on purpose, not a quick action.
// topLeft and title fill the top bar (the host "+" and the tab switch).
export function HighlightsViewer({
  items,
  startIndex,
  hasMore,
  onLoadMore,
  onChange,
  onSeen,
  topLeft,
  title,
}: {
  items: Highlight[];
  startIndex: number;
  hasMore: boolean;
  onLoadMore: () => void;
  onChange: (id: string, patch: Partial<Highlight>) => void;
  onSeen?: (id: string) => void;
  topLeft: ReactNode;
  title: ReactNode;
}) {
  const { authed, openAuthModal, user } = useAuth();
  const { isSaved, toggleSave } = useBookmarks();
  const { showToast } = useToast();
  const scroller = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Record<number, HTMLVideoElement | null>>({});
  const [active, setActive] = useState(startIndex);
  // Videos start muted because browsers block autoplay with sound. The first
  // tap on a video turns sound on (instead of pausing), and a volume change
  // on the video element does too. Phone volume buttons are not visible to a
  // web page, so tapping is the way in. A deliberate mute is remembered.
  const [muted, setMuted] = useState(true);
  const soundChosen = useRef(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  // Lock page scroll while open, and jump to the tapped highlight.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const el = scroller.current;
    if (el) el.scrollTop = startIndex * el.clientHeight;
    return () => {
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = useCallback((i: number) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: i * el.clientHeight, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") goTo(Math.min(active + 1, items.length - 1));
      if (e.key === "ArrowUp") goTo(Math.max(active - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, items.length, goTo]);

  // Which slide is on screen.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.7) {
            const i = Number((e.target as HTMLElement).dataset.index);
            setActive(i);
            setPaused(false);
            setProgress(0);
          }
        }
      },
      { root: el, threshold: [0.7] },
    );
    el.querySelectorAll("[data-index]").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [items.length]);

  // Only the active video plays; the rest are paused.
  useEffect(() => {
    Object.entries(videoRefs.current).forEach(([k, v]) => {
      if (!v) return;
      if (Number(k) === active && !paused) v.play().catch(() => {});
      else v.pause();
    });
  }, [active, paused, items.length]);

  // Report each highlight once it becomes the one on screen.
  useEffect(() => {
    const id = items[active]?.id;
    if (id && onSeen) onSeen(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, items[active]?.id]);

  useEffect(() => {
    if (hasMore && active >= items.length - 3) onLoadMore();
  }, [active, hasMore, items.length, onLoadMore]);

  const requireAuth = (action: () => void) => {
    if (authed) action();
    else openAuthModal(action);
  };

  const like = (h: Highlight) =>
    requireAuth(async () => {
      const wasLiked = h.liked;
      onChange(h.id, { liked: !wasLiked, likeCount: h.likeCount === null ? null : Math.max(0, h.likeCount + (wasLiked ? -1 : 1)) });
      try {
        const res = wasLiked ? await api.highlights.unlike(h.id) : await api.highlights.like(h.id);
        onChange(h.id, { liked: res.liked });
      } catch {
        onChange(h.id, { liked: wasLiked, likeCount: h.likeCount });
        showToast("Couldn't update your like. Please try again.");
      }
    });

  const save = (h: Highlight) =>
    requireAuth(async () => {
      try {
        const nowSaved = await toggleSave({ businessId: h.business.id });
        showToast(nowSaved ? `Saved ${h.business.name}` : `Removed ${h.business.name} from saved`);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : "Couldn't save that. Please try again.");
      }
    });

  // Uses the phone's share sheet when there is one, otherwise copies the
  // link. Copying has a fallback for pages without clipboard access (plain
  // http), and failures say so instead of doing nothing.
  const share = async (h: Highlight) => {
    const url = `${window.location.origin}/?highlight=${h.id}`;
    const title = `${h.business.name} on Spotly`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return; // they closed the share sheet
      }
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    showToast(copied ? "Link copied" : "Couldn't copy the link. Please try again.");
  };

  const report = (h: Highlight, reason: string) =>
    requireAuth(async () => {
      setMenuFor(null);
      setReporting(false);
      try {
        await api.highlights.report(h.id, reason);
        showToast("Thanks, we will take a look.");
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : "Couldn't send that. Please try again.");
      }
    });

  const btn = "flex h-12 w-12 items-center justify-center rounded-full bg-black/40 text-white";

  return (
    <div className="absolute inset-0 flex justify-center bg-black" role="region" aria-label="Highlights">
      <div className="relative h-full w-full max-w-[460px]">
        <div ref={scroller} className="h-full snap-y snap-mandatory overflow-y-scroll" style={{ scrollbarWidth: "none" }}>
          {items.map((h, i) => {
            const near = Math.abs(i - active) <= 1;
            return (
              <div key={h.id} data-index={i} className="relative h-full w-full snap-start snap-always overflow-hidden bg-[#1E1613]">
                {near && (
                  <video
                    ref={(el) => {
                      videoRefs.current[i] = el;
                    }}
                    src={h.videoUrl}
                    poster={h.posterUrl ?? undefined}
                    className="h-full w-full object-cover"
                    muted={muted}
                    loop
                    playsInline
                    preload={i === active ? "auto" : "metadata"}
                    onClick={() => {
                      if (muted && !soundChosen.current) {
                        soundChosen.current = true;
                        setMuted(false);
                        return;
                      }
                      setPaused((p) => !p);
                    }}
                    onVolumeChange={(e) => {
                      if (!e.currentTarget.muted && e.currentTarget.volume > 0) setMuted(false);
                    }}
                    onTimeUpdate={(e) => {
                      if (i === active && e.currentTarget.duration) setProgress(e.currentTarget.currentTime / e.currentTarget.duration);
                    }}
                  />
                )}
                {i === active && paused && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/40 text-3xl text-white">
                      <i className="bi bi-play-fill" aria-hidden="true" />
                    </div>
                  </div>
                )}

                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 pb-6 pt-16 text-white max-md:pb-[88px]">
                  <div className="mb-3 flex items-center gap-2.5 pr-16">
                    <BusinessAvatar name={h.business.name} photoUrl={h.business.profilePhotoUrl} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-[15px] font-bold">
                        <span className="truncate">{h.business.name}</span>
                        {h.business.isOfficial && (
                          <span className="flex-none rounded-full bg-gold px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-[#43352F]">Official</span>
                        )}
                      </div>
                      <div className="truncate text-xs text-white/80">{h.business.neighborhood || h.business.city}</div>
                    </div>
                    <Link
                      href={businessHref({ id: h.business.id, slug: h.business.slug, city: h.business.city ?? "" })}
                      className="flex min-h-[36px] items-center rounded-full border border-white/70 px-3.5 text-[13px] font-semibold text-white"
                    >
                      View profile
                    </Link>
                  </div>
                  {h.caption && <p className="mb-3 pr-16 text-sm leading-snug text-white/95">{h.caption}</p>}
                </div>

                <div className="absolute bottom-28 right-3 flex flex-col items-center gap-4 text-white max-md:bottom-[170px]">
                  <div className="flex flex-col items-center gap-1">
                    <button type="button" onClick={() => like(h)} aria-label={h.liked ? "Unlike" : "Like"} aria-pressed={h.liked} className={btn}>
                      <i className={`bi ${h.liked ? "bi-heart-fill text-[#FF7A66]" : "bi-heart"} text-2xl`} aria-hidden="true" />
                    </button>
                    {h.likeCount !== null && <span className="text-xs font-semibold">{h.likeCount}</span>}
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={() => save(h)}
                      aria-label="Save this place"
                      aria-pressed={isSaved({ businessId: h.business.id })}
                      className={btn}
                    >
                      <i
                        className={`bi ${isSaved({ businessId: h.business.id }) ? "bi-bookmark-fill text-gold" : "bi-bookmark"} text-2xl`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <button type="button" onClick={() => share(h)} aria-label="Share" className={btn}>
                      <i className="bi bi-share text-2xl" aria-hidden="true" />
                    </button>
                  </div>
                  {user?.id !== h.business.ownerId && (
                    <button
                      type="button"
                      onClick={() => {
                        setReporting(false);
                        setMenuFor(h.id);
                      }}
                      aria-label="More options"
                      className={btn}
                    >
                      <i className="bi bi-three-dots text-2xl" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {menuFor === h.id && (
                  <div className="absolute inset-0 z-10 flex items-end bg-black/60" onClick={() => setMenuFor(null)}>
                    <div className="w-full rounded-t-[22px] bg-surface p-5 pb-8 text-text max-md:pb-24" onClick={(e) => e.stopPropagation()}>
                      {!reporting ? (
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => setReporting(true)}
                            className="flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold hover:bg-cream"
                          >
                            <i className="bi bi-flag text-lg" aria-hidden="true" />
                            Report this highlight
                          </button>
                          <button type="button" onClick={() => setMenuFor(null)} className="min-h-[48px] rounded-full border border-border px-4 text-sm font-semibold">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="mb-3 text-base font-bold text-warm-brown">Why are you reporting this?</p>
                          <div className="flex flex-col gap-2">
                            {REPORT_REASONS.map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => report(h, r)}
                                className="min-h-[44px] rounded-full border border-border px-4 text-left text-sm font-semibold"
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="pointer-events-none absolute left-3 right-3 top-2.5 h-[3px] rounded bg-white/30">
          <div className="h-[3px] rounded bg-white" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <div className="absolute left-2 right-2 top-5 flex items-center justify-between text-white">
          <div className="flex h-11 min-w-[44px] items-center">{topLeft}</div>
          <div className="text-sm font-semibold">{title}</div>
          <button
            type="button"
            onClick={() => {
              soundChosen.current = true;
              setMuted((m) => !m);
            }}
            aria-label={muted ? "Unmute" : "Mute"}
            className={btn}
          >
            <i className={`bi ${muted ? "bi-volume-mute" : "bi-volume-up"} text-xl`} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

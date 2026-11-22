"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type RecapStatus } from "@/lib/api";

// Post-event highlights prompt (Val, Nov 2026). Sits above the dashboard
// tabs. Three states, in priority order: publishing paused, a warning with
// a deadline, or a plain "how did it go" card for the latest finished
// event. Uploading to the gallery clears all of them, because the server
// derives every state from whether a gallery upload exists after the event.
export function RecapCard({
  businessId,
  refreshKey,
  onAddHighlights,
}: {
  businessId: string;
  refreshKey: number;
  onAddHighlights: () => void;
}) {
  const [status, setStatus] = useState<RecapStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.recap.status(businessId).then(setStatus).catch(() => setStatus(null));
  }, [businessId]);
  useEffect(load, [load, refreshKey]);

  if (!status) return null;

  const dismiss = async () => {
    if (!status.event) return;
    setBusy(true);
    setError(null);
    try {
      await api.recap.dismiss(status.event.id);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save that. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const fmt = (d: string) => new Date(d).toLocaleDateString("en-KE", { day: "numeric", month: "long" });

  if (status.paused) {
    return (
      <div className="mb-6 rounded-spotly border border-error bg-surface p-5">
        <p className="mb-1 text-sm font-semibold text-warm-brown">
          <i className="bi bi-pause-circle mr-1.5" />
          Publishing new events is paused
        </p>
        <p className="mb-3 text-xs text-warm-clay">
          We have not seen highlights from your recent events. Add one photo, video or written recap to your gallery and publishing
          opens again right away. Your current events and bookings are not affected.
        </p>
        <button onClick={onAddHighlights} className="rounded-full bg-terracotta px-5 py-2 text-sm font-semibold text-white">
          Add a highlight
        </button>
      </div>
    );
  }

  if (status.warning) {
    return (
      <div className="mb-6 rounded-spotly border border-gold bg-[rgba(232,167,74,0.12)] p-5">
        <p className="mb-1 text-sm font-semibold text-warm-brown">
          <i className="bi bi-exclamation-circle mr-1.5" />
          Add a highlight by {fmt(status.warning.deadlineAt)} to keep publishing events
        </p>
        <p className="mb-3 text-xs text-warm-clay">
          We have not seen highlights from your last {status.warning.missed} events. One photo, video or written recap in your gallery is
          enough.
        </p>
        <button onClick={onAddHighlights} className="rounded-full bg-terracotta px-5 py-2 text-sm font-semibold text-white">
          Add a highlight
        </button>
      </div>
    );
  }

  if (!status.event) return null;

  return (
    <div className="mb-6 rounded-spotly border border-border bg-surface p-5">
      <p className="mb-1 text-sm font-semibold text-warm-brown">
        <i className="bi bi-camera mr-1.5" />
        How did {status.event.title} go?
      </p>
      <p className="mb-3 text-xs text-warm-clay">
        Add a few photos or a quick recap so people can see what your events are like. It takes about two minutes.
      </p>
      {error && <p className="mb-2 text-xs text-error">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={onAddHighlights} className="rounded-full bg-terracotta px-5 py-2 text-sm font-semibold text-white">
          Add highlights
        </button>
        <button onClick={dismiss} disabled={busy} className="text-xs font-semibold text-warm-clay underline disabled:opacity-60">
          We didn&apos;t take photos
        </button>
      </div>
    </div>
  );
}

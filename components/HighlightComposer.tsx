"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "./ToastContext";

export const HIGHLIGHT_MAX_SECONDS = 30;

export interface HighlightComposerHandle {
  start: () => void;
}

const getDuration = (file: File): Promise<number> =>
  new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(video.src);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(video.src);
      reject(new Error("Couldn't read that video file."));
    };
    video.src = URL.createObjectURL(file);
  });

// The whole "post a highlight" flow in one place (Val, Dec 2026), used by
// the Highlights tab "+", the dashboard card and the post-event card.
// Call start(): the phone's video picker opens, then the video plays full
// screen with a caption box and a Post button. It goes live straight away.
export const HighlightComposer = forwardRef<HighlightComposerHandle, { businessId: string; onPosted?: () => void }>(
  function HighlightComposer({ businessId, onPosted }, ref) {
    const { showToast } = useToast();
    const fileInput = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [duration, setDuration] = useState(0);
    const [caption, setCaption] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({ start: () => fileInput.current?.click() }));

    const close = () => {
      if (busy) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(null);
      setPreviewUrl(null);
      setCaption("");
      setError(null);
    };

    const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (!f) return;
      try {
        const d = Math.round(await getDuration(f));
        if (d > HIGHLIGHT_MAX_SECONDS) {
          showToast(`Highlights can be up to ${HIGHLIGHT_MAX_SECONDS} seconds. That video is ${d}s.`);
          return;
        }
        setDuration(d);
        setFile(f);
        setPreviewUrl(URL.createObjectURL(f));
        setCaption("");
        setError(null);
      } catch {
        showToast("Couldn't read that video. Please try another.");
      }
    };

    const post = async () => {
      if (!file) return;
      setBusy(true);
      setError(null);
      try {
        const ext = file.name.split(".").pop() || "mp4";
        const { publicUrl, storageKey, signedUpload } = await api.highlights.uploadUrl(businessId, ext);
        if (!signedUpload) throw new Error("Video uploads aren't set up on this server yet.");
        const form = new FormData();
        form.append("file", file);
        form.append("api_key", signedUpload.apiKey);
        form.append("timestamp", String(signedUpload.timestamp));
        form.append("signature", signedUpload.signature);
        form.append("public_id", signedUpload.publicId);
        const up = await fetch(signedUpload.cloudinaryUploadUrl, { method: "POST", body: form });
        if (!up.ok) throw new Error("Couldn't upload that video. Please try again.");
        await api.highlights.create(businessId, {
          url: publicUrl,
          storageKey,
          durationSeconds: duration,
          caption: caption.trim() || undefined,
        });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setFile(null);
        setPreviewUrl(null);
        setCaption("");
        showToast("Your highlight is live.");
        onPosted?.();
      } catch (err) {
        setError(err instanceof ApiError || err instanceof Error ? err.message : "Couldn't post that. Please try again.");
      } finally {
        setBusy(false);
      }
    };

    return (
      <>
        <input ref={fileInput} type="file" accept="video/*" className="hidden" onChange={onPick} />
        {file && previewUrl && (
          <div className="fixed inset-0 z-[400] flex justify-center bg-black" role="dialog" aria-label="New highlight">
            <div className="relative h-full w-full max-w-[460px] overflow-hidden bg-[#1E1613]">
              <video src={previewUrl} muted loop playsInline autoPlay className="h-full w-full object-cover" />
              <div className="absolute left-2 right-2 top-4 flex items-center justify-between text-white">
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  aria-label="Cancel"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-black/40"
                >
                  <i className="bi bi-x-lg text-xl" aria-hidden="true" />
                </button>
                <div className="text-sm font-semibold">New highlight</div>
                <div className="rounded-full bg-black/40 px-3 py-1 text-xs font-semibold">0:{String(duration).padStart(2, "0")}</div>
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 pb-6 pt-24">
                {error && <p className="mb-2 rounded-lg bg-black/50 px-3 py-2 text-xs text-white">{error}</p>}
                <label htmlFor="hl-caption" className="sr-only">
                  Caption
                </label>
                <input
                  id="hl-caption"
                  type="text"
                  maxLength={140}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption..."
                  disabled={busy}
                  className="mb-3 min-h-[48px] w-full rounded-full border border-white/40 bg-black/35 px-5 text-sm text-white placeholder:text-white/70 focus:border-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={post}
                  disabled={busy}
                  className="min-h-[52px] w-full rounded-full bg-terracotta text-base font-semibold text-white disabled:opacity-70"
                >
                  {busy ? "Posting..." : "Post highlight"}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  },
);

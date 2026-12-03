"use client";

import { useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "./ToastContext";
import { BusinessAvatar } from "./BusinessAvatar";

const VIEW = 280; // crop square on screen, px
const OUT = 640; // exported square, px (the server re-encodes to 512)

// Business profile photo (Val, Dec 2026). Pick a photo, drag and zoom it
// inside a round window, save. Shown as the round avatar on Highlights and
// next to the "+" on the dashboard. Separate from the gallery, so it never
// uses a photo slot.
export function ProfilePhotoEditor({
  businessId,
  name,
  photoUrl,
  onChanged,
}: {
  businessId: string;
  name: string;
  photoUrl: string | null | undefined;
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);

  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = base * zoom;
  const dispW = img ? img.naturalWidth * scale : VIEW;
  const dispH = img ? img.naturalHeight * scale : VIEW;

  const clamp = (x: number, y: number, w = dispW, h = dispH) => ({
    x: Math.max(-(w - VIEW) / 2, Math.min((w - VIEW) / 2, x)),
    y: Math.max(-(h - VIEW) / 2, Math.min((h - VIEW) / 2, y)),
  });

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const url = URL.createObjectURL(f);
    const i = new Image();
    i.onload = () => {
      setImg(i);
      setZoom(1);
      setOff({ x: 0, y: 0 });
      setError(null);
    };
    i.onerror = () => {
      URL.revokeObjectURL(url);
      showToast("Couldn't read that photo. Please try a JPG or PNG.");
    };
    i.src = url;
  };

  const close = () => {
    if (busy) return;
    if (img) URL.revokeObjectURL(img.src);
    setImg(null);
  };

  const onZoom = (z: number) => {
    if (!img) return;
    const s = base * z;
    setZoom(z);
    setOff((o) => clamp(o.x, o.y, img.naturalWidth * s, img.naturalHeight * s));
  };

  const save = async () => {
    if (!img) return;
    setBusy(true);
    setError(null);
    try {
      const left = dispW / 2 - VIEW / 2 - off.x;
      const top = dispH / 2 - VIEW / 2 - off.y;
      const canvas = document.createElement("canvas");
      canvas.width = OUT;
      canvas.height = OUT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Couldn't prepare that photo.");
      ctx.drawImage(img, left / scale, top / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT);
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("Couldn't prepare that photo.");
      await api.profilePhoto.upload(businessId, blob);
      URL.revokeObjectURL(img.src);
      setImg(null);
      showToast("Profile photo updated.");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Couldn't save that photo. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-none">
      <button type="button" onClick={() => fileInput.current?.click()} aria-label={photoUrl ? "Change profile photo" : "Add profile photo"} className="relative block">
        <BusinessAvatar name={name} photoUrl={photoUrl} size={96} />
        <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-cream bg-terracotta text-white">
          <i className="bi bi-camera-fill text-xs" aria-hidden="true" />
        </span>
      </button>
      <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={onPick} />

      {img && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60 p-4" onClick={close}>
          <div role="dialog" aria-label="Crop profile photo" className="w-full max-w-[360px] rounded-[18px] bg-surface p-5" onClick={(e) => e.stopPropagation()}>
            <h4 className="mb-3 text-lg font-bold text-warm-brown">Adjust your photo</h4>
            <div
              className="relative mx-auto touch-none overflow-hidden rounded-xl bg-black"
              style={{ width: VIEW, height: VIEW, cursor: "grab" }}
              onPointerDown={(e) => {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                drag.current = { px: e.clientX, py: e.clientY, ox: off.x, oy: off.y };
              }}
              onPointerMove={(e) => {
                if (!drag.current) return;
                setOff(clamp(drag.current.ox + e.clientX - drag.current.px, drag.current.oy + e.clientY - drag.current.py));
              }}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{ width: dispW, height: dispH, left: VIEW / 2 + off.x - dispW / 2, top: VIEW / 2 + off.y - dispH / 2 }}
              />
              <div className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 200px rgba(0,0,0,0.55)" }} />
            </div>
            <label htmlFor="pp-zoom" className="sr-only">
              Zoom
            </label>
            <input
              id="pp-zoom"
              type="range"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => onZoom(Number(e.target.value))}
              className="mt-4 w-full accent-[#C7653A]"
            />
            <p className="mt-1 text-center text-xs text-warm-clay">Drag to move, slide to zoom.</p>
            {error && <p className="mt-2 text-xs text-error">{error}</p>}
            <div className="mt-4 flex justify-end gap-2.5">
              <button onClick={close} disabled={busy} className="min-h-[44px] rounded-full border border-border px-5 text-sm font-semibold text-text">
                Cancel
              </button>
              <button onClick={save} disabled={busy} className="min-h-[44px] rounded-full bg-terracotta px-6 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? "Saving..." : "Save photo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

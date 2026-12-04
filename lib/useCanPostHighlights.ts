"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

// Whether this business may post highlights, which is only once it is visible
// to the public. null while loading or when there is no business, so the
// feature stays hidden until the answer is a clear yes.
export function useCanPostHighlights(businessId: string | null | undefined, refreshKey = 0): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    if (!businessId) {
      setCan(false);
      return;
    }
    let cancelled = false;
    api.highlights
      .canPost(businessId)
      .then((r) => !cancelled && setCan(r.canPost))
      .catch(() => !cancelled && setCan(false));
    return () => {
      cancelled = true;
    };
  }, [businessId, refreshKey]);
  return can;
}

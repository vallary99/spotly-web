// Highlights this device has already watched (Val, Dec 2026): within one visit
// to the Highlights tab you can scroll back and rewatch, but when you leave
// and come back the feed is fresh and skips what you've seen. Stored on the
// device so it also works for visitors who are not signed in.
const KEY = "spotly_seen_highlights";
const MAX = 300;
const TTL_MS = 30 * 24 * 60 * 60 * 1000; // highlights only live 30 days

function read(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [id, at] of Object.entries(raw)) {
      if (typeof at === "number" && now - at < TTL_MS) out[id] = at;
    }
    return out;
  } catch {
    return {};
  }
}

export function seenHighlightIds(): string[] {
  return Object.entries(read())
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX)
    .map(([id]) => id);
}

export function markHighlightSeen(id: string) {
  try {
    const seen = read();
    seen[id] = Date.now();
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // storage can be unavailable (private mode); the feed just won't skip
  }
}

export function clearSeenHighlights() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

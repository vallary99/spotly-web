"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SectionHeader } from "@/components/SectionHeader";
import { BusinessCard } from "@/components/BusinessCard";
import { businessHref } from "@/lib/urls";
import { BusinessCardRowSkeleton } from "@/components/Skeleton";
import { ExperienceCard } from "@/components/ExperienceCard";
import { ExperienceDetailModal } from "@/components/ExperienceDetailModal";
import { OfferCard } from "@/components/OfferCard";
import { HighlightsTab } from "@/components/HighlightsTab";
import { Select } from "@/components/Select";
import { SearchOverlay, rememberSearch } from "@/components/SearchOverlay";
import { LocationSheet } from "@/components/LocationSheet";
import { useToast } from "@/components/ToastContext";
import { api, type HomeResponse, type Business, type Experience } from "@/lib/api";
import { computeOpenStatus } from "@/lib/hours";
import { CITIES, LOCATIONS_BY_CITY } from "@/lib/locations";
import { getCurrentPosition, distanceKm } from "@/lib/location";

// MVP quick filters (PRD Section 6 / BRD FR-2.2), grouped thematically
// rather than one-pill-per-category so the row stays intuitive and short
// even as the category list itself grows (see business.service.ts's
// SEED_CATEGORIES, now 50+ entries). Each `categories` array becomes an
// OR match server-side (?categories=a,b,c), e.g. "Nightlife" catches a
// business categorized Nightclub, Karaoke Bar, Rooftop Lounge, etc, not
// just an exact "Nightlife" category that doesn't actually exist.
//
// "Nearby" sorts the current rails by real distance from the user's
// browser-reported location (OpenStreetMap-based location capture at
// onboarding/dashboard + the free Geolocation API here — no paid map
// provider needed for this specific filter, Val, Sep 2026). Businesses
// with no coordinates set are excluded rather than guessed at; see
// sortByNearby below. "Trending" was removed
// from this row entirely, the "Spot It" rail below already
// covers that, a duplicate quick-filter pill for the same thing was
// redundant. "Open Now" filters client-side over whatever the current
// query already returned, using the same hours-based open/closed logic
// as the business cards
// themselves.
// Meta filters — independent toggles, not tied to a category, and
// combine with EACH OTHER and with whichever category group below is
// selected (rather than replacing it) per "can be used concurrently."
// Shown on their own row above the category groups.
const META_FILTERS = [
  { key: "nearby", label: "Nearby", icon: "bi-geo" },
  { key: "openNow", label: "Open Now", icon: "bi-clock" },
] as const;

// The 16 category groups, in the given reference order. Each maps to a
// set of real business categories (see business.service.ts's
// SEED_CATEGORIES, kept in sync with this same grouping) rather than
// one exact category, matching how e.g. "Restaurants & Cafés" should
// catch a business categorized as any of Restaurant, Cafe, Bakery, etc.
// Ordered most to least popular for a Nairobi audience (food and going-out
// categories lead, niche hobby/craft categories trail).
// The category-group quick filters (Restaurants & Cafés, Adrenaline
// Boost, etc.) used to be hardcoded here. They're now admin-managed
// (Category/QuickFilterGroup tables, editable from spotly-admin's
// Configuration page) and come from GET /home's `quickFilters` field
// instead, so a mapping change there shows up live without a frontend
// deploy. See `data?.quickFilters` below.

function filterOpenNow(list: Business[]): Business[] {
  return list.filter((b) => computeOpenStatus(b.hours)?.open === true);
}

// Businesses with no coordinates set are excluded rather than guessed
// at — no "assume city center" fallback, since a wrong guess here
// actively undermines the one thing this filter promises (Val, Sep
// 2026). No radius cutoff either (there was one; removed) — with only
// a handful of businesses having set a real location so far, a fixed
// cutoff could easily leave just one (or zero) results, which reads as
// "broken" rather than "sorted." Nearest-to-furthest, everyone with
// coordinates included, is what actually stays useful while adoption
// of the location feature itself is still growing.
function sortByNearby(list: Business[], userLocation: { latitude: number; longitude: number }): Business[] {
  return list
    .filter((b): b is Business & { latitude: number; longitude: number } => b.latitude != null && b.longitude != null)
    .map((b) => ({ business: b, km: distanceKm(userLocation, { latitude: b.latitude, longitude: b.longitude }) }))
    .sort((a, b) => a.km - b.km)
    .map((entry) => entry.business);
}

// Val, Sep 2026: "the link should take them to the exact thing that
// was shared... open the modal of the event, on the home page
// preferably." Fetched directly by id rather than relying on the
// shared event happening to be one of the rail's own top 10 — it
// usually won't be. Browsing itself stays fully open; this doesn't
// gate anything, it just gets someone straight to what was shared.
// A separate component (not inline in HomePage) because useSearchParams
// requires its own Suspense boundary, which only needs to wrap this
// small piece, not the whole page.
function SharedExperienceModal() {
  const searchParams = useSearchParams();
  const [experience, setExperience] = useState<Experience | null>(null);
  useEffect(() => {
    const id = searchParams.get("experience");
    if (!id) return;
    api.experiences.getOne(id).then(setExperience).catch(() => {});
  }, [searchParams]);
  if (!experience) return null;
  return <ExperienceDetailModal experience={experience} onClose={() => setExperience(null)} />;
}

export default function HomeClient() {
  const { showToast } = useToast();
  const [data, setData] = useState<HomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  // activeCategory: single-select among the admin-managed quick filter
  // groups from GET /home's `quickFilters` (null = no category filter).
  // activeMeta: independent toggles for Nearby/Open Now — a Set so any combination of them can
  // be on at once, and together with activeCategory, per "can be used
  // concurrently."
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [activeMeta, setActiveMeta] = useState<Set<string>>(new Set());
  const urlParams = useSearchParams();
  // The tab is read from the URL, so the bottom nav (a link to /?tab=highlights)
  // and the in-page tabs always agree and switch on the first tap.
  const tab: "discover" | "highlights" =
    urlParams.get("tab") === "highlights" || urlParams.get("highlight") ? "highlights" : "discover";
  const [heroSearch, setHeroSearch] = useState("");
  const [heroResults, setHeroResults] = useState<{
    businesses: { id: string; name: string; categories: string[] }[];
    experiences: { id: string; title: string; startsAt: string }[];
  } | null>(null);
  const [city, setCity] = useState(CITIES[0]);
  const [neighborhood, setNeighborhood] = useState(""); // "" = all areas within the city
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locatingNearby, setLocatingNearby] = useState(false);
  // Submitted search text (Val, Dec 2026). While set, the page shows matching
  // businesses for the current city, neighborhood and filters instead of the rails.
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [found, setFound] = useState<Business[] | null>(null);
  const locationLabel = neighborhood ? `${neighborhood}, ${city}` : city;

  const toggleMeta = (key: string) => {
    if (key === "nearby" && !activeMeta.has("nearby") && !userLocation) {
      // Turning Nearby ON for the first time — get the browser's
      // location before actually enabling the toggle, rather than
      // enabling it and then having nothing to sort by. If the user
      // denies/it fails, the toggle just never turns on rather than
      // turning on and silently doing nothing (the exact non-functional
      // state this replaced, Val, Sep 2026).
      setLocatingNearby(true);
      getCurrentPosition()
        .then((pos) => {
          setUserLocation(pos);
          setActiveMeta((prev) => new Set(prev).add("nearby"));
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : "Couldn't get your location.");
        })
        .finally(() => setLocatingNearby(false));
      return;
    }
    setActiveMeta((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Discover | Highlights switch. pushState is picked up by useSearchParams,
  // and Back returns to the other tab.
  const switchTab = (next: "discover" | "highlights") => {
    window.history.pushState(null, "", next === "highlights" ? "/?tab=highlights" : "/");
  };

  useEffect(() => {
    if (heroSearch.trim().length < 2) {
      setHeroResults(null);
      return;
    }
    const t = setTimeout(() => {
      api.search(heroSearch).then(setHeroResults).catch(() => setHeroResults(null));
    }, 250);
    return () => clearTimeout(t);
  }, [heroSearch]);

  useEffect(() => {
    if (!query) {
      setFound(null);
      return;
    }
    setFound(null);
    const def = data?.quickFilters.find((f) => f.id === activeCategory);
    let cancelled = false;
    api.businesses
      .list({
        q: query,
        city,
        ...(neighborhood ? { neighborhood } : {}),
        ...(def?.categories ? { categories: def.categories.join(",") } : {}),
      })
      .then((list) => {
        if (cancelled) return;
        let out = list;
        if (activeMeta.has("openNow")) out = filterOpenNow(out);
        if (activeMeta.has("nearby") && userLocation) out = sortByNearby(out, userLocation);
        setFound(out);
      })
      .catch(() => !cancelled && setFound([]));
    return () => {
      cancelled = true;
    };
  }, [query, city, neighborhood, activeCategory, activeMeta, userLocation, data?.quickFilters]);

  const submitSearch = (q: string) => {
    const text = q.trim();
    setQuery(text);
    setHeroSearch(text);
    setSearchOpen(false);
    if (text) rememberSearch(text);
  };

  useEffect(() => {
    setLoading(true);
    const filterDef = data?.quickFilters.find((f) => f.id === activeCategory);
    const openNowOn = activeMeta.has("openNow");
    const nearbyOn = activeMeta.has("nearby") && userLocation != null;
    api
      .home({
        city,
        ...(neighborhood ? { neighborhood } : {}),
        ...(filterDef?.categories ? { categories: filterDef.categories.join(",") } : {}),
      })
      .then((res) => {
        let trendingThisWeek = res.rails.trendingThisWeek;
        let popularNearYou = res.rails.popularNearYou;
        if (openNowOn) {
          trendingThisWeek = filterOpenNow(trendingThisWeek);
          popularNearYou = filterOpenNow(popularNearYou);
        }
        if (nearbyOn) {
          trendingThisWeek = sortByNearby(trendingThisWeek, userLocation!);
          popularNearYou = sortByNearby(popularNearYou, userLocation!);
        }
        if (openNowOn || nearbyOn) {
          setData({ ...res, rails: { ...res.rails, trendingThisWeek, popularNearYou } });
        } else {
          setData(res);
        }
      })
      .finally(() => setLoading(false));
  }, [city, neighborhood, activeCategory, activeMeta, userLocation]);

  return (
    <>
      <Navbar />

      {/* TOP BLOCK (Val, Dec 2026): no hero image. A one-line intro that stays
          the page's H1 for SEO, search and location, the Discover |
          Highlights switch, then the filters, so places and events are on
          the first screen. */}
      <header className="px-11 pt-5 max-md:px-[18px]">
        <h1 className="sr-only">Find It. Book It. Spotly. The best places and experiences in Nairobi.</h1>
        {/* Mobile: one slim row (location pill + search icon) instead of the
            search box and two dropdowns, to leave room for the content. */}
        <div className="flex items-center justify-between gap-3 md:hidden">
          <button
            onClick={() => setLocOpen(true)}
            className="flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-sm font-semibold text-warm-brown"
            aria-label="Change location"
          >
            <i className="bi bi-geo-alt-fill text-terracotta" aria-hidden="true" />
            <span className="truncate">{locationLabel}</span>
            <i className="bi bi-chevron-down text-xs text-warm-clay" aria-hidden="true" />
          </button>
          <button
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-border bg-surface text-warm-brown"
          >
            <i className="bi bi-search text-lg" aria-hidden="true" />
          </button>
        </div>
        <div className="relative z-[5] flex flex-wrap items-center gap-2.5 max-md:hidden">
          <div className="relative w-full md:w-auto md:flex-1">
            <div className="flex items-center gap-3 rounded-full border border-border bg-cream px-[18px] py-2.5">
              <i className="bi bi-search text-warm-clay" />
              <input
                value={heroSearch}
                onChange={(e) => {
                  setHeroSearch(e.target.value);
                  if (e.target.value === "") setQuery("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitSearch(heroSearch);
                }}
                placeholder="Search restaurants, coffee, experiences…"
                className="flex-1 bg-transparent text-sm outline-none"
              />
            </div>
            {heroResults && (heroResults.businesses.length > 0 || heroResults.experiences.length > 0) && (
              <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_18px_40px_rgba(67,53,47,0.2)]">
                {heroResults.businesses.map((b) => (
                  <Link
                    key={b.id}
                    href={businessHref(b)}
                    className="flex items-center gap-2.5 px-4 py-3 text-sm text-text hover:bg-cream"
                  >
                    <i className="bi bi-shop text-warm-clay" />
                    <span className="flex-1">{b.name}</span>
                    <span className="text-xs text-warm-clay">{b.categories?.[0]}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <Select
            value={city}
            onChange={(newCity) => {
              setCity(newCity);
              setNeighborhood(""); // reset area when switching city, the two are dependent
            }}
            options={CITIES.map((c) => ({ value: c, label: c }))}
            className="w-[150px]"
          />
          <Select
            value={neighborhood}
            onChange={setNeighborhood}
            options={[{ value: "", label: "Neighborhood" }, ...LOCATIONS_BY_CITY[city].map((n) => ({ value: n, label: n }))]}
            className="w-[150px]"
          />
        </div>
      
      </header>

      <div className="mx-11 mt-3 flex gap-7 border-b border-border max-md:mx-[18px]" role="tablist">
        <button
          role="tab"
          aria-selected={tab === "discover"}
          onClick={() => switchTab("discover")}
          className="min-h-[44px] border-b-[3px] border-terracotta px-0.5 text-base font-bold text-warm-brown"
        >
          Discover
        </button>
        <button
          role="tab"
          aria-selected={tab === "highlights"}
          onClick={() => switchTab("highlights")}
          className="flex min-h-[44px] items-center gap-1.5 border-b-[3px] border-transparent px-0.5 text-base font-medium text-warm-clay"
        >
          Highlights
        </button>
      </div>

      <div className="h-scroll flex gap-2.5 overflow-x-auto px-11 pt-4 max-md:px-[18px]">
        {META_FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => toggleMeta(f.key)}
                  disabled={f.key === "nearby" && locatingNearby}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm font-medium transition disabled:opacity-70 ${
                    activeMeta.has(f.key)
                      ? "border-olive bg-olive text-white"
                      : "border-border bg-surface text-text hover:border-olive"
                  }`}
                  aria-pressed={activeMeta.has(f.key)}
                >
                  <i className={`bi ${f.key === "nearby" && locatingNearby ? "bi-arrow-repeat" : f.icon}`} />
                  {f.key === "nearby" && locatingNearby ? "Finding you…" : f.label}
                </button>
              ))}
      </div>

      {/* CATEGORY FILTERS ROW — the only quick-filter row left outside
          the hero now. The 16 groups, single-select (clicking one
          replaces the previous selection, clicking the active one again
          clears it back to "all categories"). Wraps on desktop/tablet,
          scrolls horizontally on mobile — see earlier discussion. */}
      {(activeCategory || activeMeta.size > 0 || neighborhood || query) && (
        <div className="flex justify-end px-11 pt-[18px] max-md:px-[18px]">
          <button
            onClick={() => {
              setActiveCategory(null);
              setActiveMeta(new Set());
              setNeighborhood("");
              setQuery("");
              setHeroSearch("");
            }}
            className="flex items-center gap-1.5 rounded-full bg-warm-brown px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            <i className="bi bi-x-lg text-[0.65rem]" /> Clear filters
          </button>
        </div>
      )}
      <div
        className={`h-scroll flex flex-nowrap gap-2.5 overflow-x-auto px-11 pb-1 max-md:px-[18px] md:flex-wrap md:overflow-visible ${
          activeCategory || activeMeta.size > 0 || neighborhood || query ? "pt-2.5" : "pt-[26px]"
        }`}
      >
        {(data?.quickFilters ?? []).map((f) => (
          <button
            key={f.id}
            onClick={() => setActiveCategory((prev) => (prev === f.id ? null : f.id))}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm font-medium transition ${
              activeCategory === f.id
                ? "border-terracotta bg-terracotta text-white"
                : "border-border bg-surface text-text hover:border-terracotta hover:bg-terracotta hover:text-white"
            }`}
          >
            {f.icon && <i className={`bi ${f.icon}`} />}
            {f.label}
          </button>
        ))}
      </div>

      <div id="rails" />

      {query ? (
        <div className="px-11 pt-[30px] max-md:px-[18px]">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold text-warm-brown">
              {found ? `${found.length} result${found.length === 1 ? "" : "s"}` : "Searching…"} for “{query}”
              <span className="font-normal text-warm-clay"> in {locationLabel}</span>
            </h2>
            <button
              onClick={() => {
                setQuery("");
                setHeroSearch("");
              }}
              className="flex-none rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-warm-clay"
            >
              Clear search
            </button>
          </div>
          {found === null ? (
            <BusinessCardRowSkeleton />
          ) : found.length === 0 ? (
            <EmptyRail text="No matches. Try a different word, another neighborhood, or clear the filters." />
          ) : (
            <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-4 [&>a]:w-full">
              {found.map((b) => (
                <BusinessCard key={b.id} business={b} />
              ))}
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="mt-9">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={i > 0 ? "mt-9" : ""}>
              <div className="mb-4 px-11 max-md:px-[18px]">
                <div className="h-6 w-48 animate-pulse rounded-lg bg-border" />
              </div>
              <BusinessCardRowSkeleton />
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* SPOT IT — renamed from "Trending This Week" (Val, Sep
              2026): it's sorted by profileViews using the same rolling
              30-day window "Popular This Month" uses for saves, not an
              actual 7-day window, so the old label was making a time
              claim the data never backed up. "Spot It" ties into the
              existing tagline ("Find It. Book It. Spotly.") instead of
              claiming a time window at all — sidesteps needing this to
              ever be literally weekly, and avoids colliding with the
              still-deferred, separate "Discover" page from the BRD. */}
          <div className="px-11 pt-[38px] max-md:px-[18px]">
            <SectionHeader title="Spot It" />
            {data && data.rails.trendingThisWeek.length > 0 ? (
              <div className="h-scroll flex gap-[18px] overflow-x-auto pb-3.5">
                {data.rails.trendingThisWeek.map((b) => (
                  <BusinessCard key={b.id} business={b} />
                ))}
              </div>
            ) : (
              <EmptyRail text={activeMeta.has("openNow") ? "Nothing matching this filter is open right now." : "Businesses will show up here as they join Spotly."} />
            )}
          </div>

          {/* POPULAR THIS MONTH — renamed from "Popular Near You" (Val,
              Sep 2026): this rail sorts by savesCount, a genuine
              rolling 30-day window — "This Month" is accurate here,
              unlike "Near You," which this rail never actually filtered
              by at all (the real distance-based filter is the
              separate "Nearby" toggle above, using real device
              location). */}
          <div className="px-11 pt-[38px] max-md:px-[18px]">
            <SectionHeader title="Popular This Month" />
            {data && data.rails.popularNearYou.length > 0 ? (
              <div className="h-scroll flex gap-[18px] overflow-x-auto pb-3.5">
                {data.rails.popularNearYou.map((b) => (
                  <BusinessCard key={b.id} business={b} />
                ))}
              </div>
            ) : (
              <EmptyRail text={activeMeta.has("openNow") ? "Nothing matching this filter is open right now." : "Save a few places and we'll start surfacing what's popular nearby."} />
            )}
          </div>

          {/* UPCOMING EXPERIENCES */}
          <div className="px-11 pt-[38px] max-md:px-[18px]">
            <SectionHeader title="Upcoming Experiences" />
            {data && data.rails.upcomingExperiences.length > 0 ? (
              <div className="h-scroll flex gap-[18px] overflow-x-auto pb-3.5">
                {data.rails.upcomingExperiences.map((e) => (
                  <ExperienceCard key={e.id} experience={e} />
                ))}
              </div>
            ) : (
              <EmptyRail text="No experiences hosted yet, check back soon." />
            )}
          </div>

          {/* MADE IN KENYA — one simple combined rail across all five
              categories for this first version, not a category-by-
              category browser (Val, Sep 2026). */}
          {data && data.rails.madeInKenya.length > 0 && (
            <div className="px-11 pt-[38px] max-md:px-[18px]">
              <SectionHeader title="Made in Kenya 🇰🇪" />
              <div className="h-scroll flex gap-[18px] overflow-x-auto pb-3.5">
                {data.rails.madeInKenya.map((b) => (
                  <BusinessCard key={b.id} business={b} />
                ))}
              </div>
            </div>
          )}

          {/* OFFERS — currently running or upcoming deals (Val, Sep
              2026), hidden entirely when empty, same reasoning as the
              Made in Kenya rail above: a new, possibly-sparse section
              shouldn't show an empty placeholder heading. */}
          {data && data.rails.offers.length > 0 && (
            <div className="px-11 pt-[38px] max-md:px-[18px]">
              <SectionHeader title="Offers & Deals" />
              <div className="h-scroll flex gap-[18px] overflow-x-auto pb-3.5">
                {data.rails.offers.map((o) => (
                  <OfferCard key={o.id} offer={o} />
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <div className="h-10" />
      <Footer />

      {tab === "highlights" && (
        <Suspense fallback={null}>
          <HighlightsTab onDiscover={() => switchTab("discover")} />
        </Suspense>
      )}

      <SearchOverlay
        open={searchOpen}
        initialQuery={query}
        locationLabel={locationLabel}
        categories={(data?.quickFilters ?? []).map((f) => ({ id: f.id, label: f.label }))}
        onClose={() => setSearchOpen(false)}
        onSubmit={submitSearch}
        onPickLocation={() => setLocOpen(true)}
        onPickCategory={(id) => {
          setActiveCategory(id);
          setQuery("");
          setHeroSearch("");
          setSearchOpen(false);
        }}
      />
      <LocationSheet
        open={locOpen}
        onClose={() => setLocOpen(false)}
        city={city}
        neighborhood={neighborhood}
        onChange={(c, n) => {
          setCity(c);
          setNeighborhood(n);
        }}
      />

      <Suspense fallback={null}>
        <SharedExperienceModal />
      </Suspense>
    </>
  );
}

function EmptyRail({ text }: { text: string }) {
  return <p className="rounded-spotly border border-dashed border-border bg-surface/50 p-6 text-sm text-warm-clay">{text}</p>;
}

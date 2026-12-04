"use client";

import { BottomSheet } from "./BottomSheet";
import { CITIES, LOCATIONS_BY_CITY } from "@/lib/locations";

// Mobile city + neighborhood picker (Val, Dec 2026). Opens from the location
// pill in the slim top row and from the search overlay. Changing the city
// resets the neighborhood, since the two depend on each other.
export function LocationSheet({
  open,
  onClose,
  city,
  neighborhood,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  city: string;
  neighborhood: string;
  onChange: (city: string, neighborhood: string) => void;
}) {
  const row = (active: boolean) =>
    `flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm font-medium ${
      active ? "bg-[rgba(199,101,58,0.1)] text-terracotta" : "text-text hover:bg-cream"
    }`;
  return (
    <BottomSheet open={open} onClose={onClose} title="Where to?">
      <div className="mb-3 flex flex-wrap gap-2">
        {CITIES.map((c) => (
          <button
            key={c}
            onClick={() => onChange(c, c === city ? neighborhood : "")}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${
              c === city ? "border-terracotta bg-terracotta text-white" : "border-border bg-surface text-text"
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      <button
        onClick={() => {
          onChange(city, "");
          onClose();
        }}
        className={row(neighborhood === "")}
      >
        All of {city}
        {neighborhood === "" && <i className="bi bi-check-lg" aria-hidden="true" />}
      </button>
      {LOCATIONS_BY_CITY[city].map((n) => (
        <button
          key={n}
          onClick={() => {
            onChange(city, n);
            onClose();
          }}
          className={row(neighborhood === n)}
        >
          {n}
          {neighborhood === n && <i className="bi bi-check-lg" aria-hidden="true" />}
        </button>
      ))}
    </BottomSheet>
  );
}

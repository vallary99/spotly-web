// Round business profile photo, or initials on terracotta when there is no
// photo yet. Plain <img> on purpose: it is a tiny already-square image.
export function BusinessAvatar({
  name,
  photoUrl,
  size = 40,
  className = "",
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl} alt="" width={size} height={size} className={`flex-none rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
  ) : (
    <div
      className={`flex flex-none items-center justify-center rounded-full bg-terracotta font-bold text-white ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

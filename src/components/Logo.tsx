/** Sized so the longest word always fits on one line. Capitals take more room. */
function sizeOf(name: string): string {
  const widest = Math.max(...name.split(/[\s-]+/).map((w) => [...w].reduce((n, c) => n + (/[A-ZÀ-Þ0-9]/.test(c) ? 0.66 : 0.5), 0)));
  return `${Math.min(name.length > 16 ? 16 : 21, Math.floor(980 / widest) / 10)}cqi`;
}

/** A brand's mark on its plate: the logo, or its name set in our own type until there is one. */
export function Logo({ name, url, eager }: { name: string; url: string | null; eager?: boolean }) {
  return (
    <span className="plate">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={name} loading={eager ? "eager" : "lazy"} decoding="async" /> : <span className="set" style={{ fontSize: sizeOf(name) }}>{name}</span>}
    </span>
  );
}

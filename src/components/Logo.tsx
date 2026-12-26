/** Roughly how wide a word sets in our condensed serif, in ems. Capitals and figures take more room. */
const emsOf = (word: string) => [...word].reduce((n, c) => n + (/[A-ZÀ-Þ0-9&]/.test(c) ? 0.55 : 0.41), 0);

/** Names are set in one size, and long ones in a second. Smaller than that only when a single word wouldn't fit its line. */
function sizeOf(name: string): string {
  const fits = 98 / Math.max(...name.split(/\s+/).map(emsOf));
  return `${Math.min(name.length > 20 || fits < 18 ? 14.5 : 18, Math.floor(fits * 10) / 10)}cqi`;
}

/** A brand's mark on its plate: the logo, or its name set in our own type until there is one. Lines break between words, never inside a hyphenated one. */
export function Logo({ name, url, eager }: { name: string; url: string | null; eager?: boolean }) {
  return (
    <span className="plate">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={name} loading={eager ? "eager" : "lazy"} decoding="async" /> : <span className="set" style={{ fontSize: sizeOf(name) }}>{name.split(/\s+/).flatMap((word, i) => [i > 0 && " ", <span key={i}>{word}</span>])}</span>}
    </span>
  );
}

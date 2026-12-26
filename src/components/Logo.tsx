/** A brand's mark on its plate: the logo, or its name set in our own type until there is one. */
export function Logo({ name, url, eager }: { name: string; url: string | null; eager?: boolean }) {
  return (
    <span className="plate">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={name} loading={eager ? "eager" : "lazy"} decoding="async" /> : <span className={name.length > 16 ? "set long" : "set"}>{name}</span>}
    </span>
  );
}

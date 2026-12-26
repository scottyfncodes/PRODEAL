import type { SourceKind } from "@prisma/client";
import type { Issue, ProductRow } from "./import-parse";
import { RETAIL_SLUG } from "./retail";

/**
 * The four places the owner's prices come from. The three memberships offer
 * members no API, feed or export, so what's in them is brought in by hand from
 * the owner's own account. The North Face is priced from its public store,
 * which is live (retail.ts). Rates and brand lists live in the database.
 */

export interface Provider {
  slug: string;
  name: string;
  kind: SourceKind;
  siteUrl: string;
  /** Pages and photos on these belong to the program: its links stay with the owner and its photos aren't used. */
  hosts: string[];
  /** Kept current from the brand's public store. */
  live?: boolean;
  /** For a membership: why nothing arrives by itself. */
  whyNotLive?: string;
}

const PROLINK_WHY = "It offers members no feed or export, and its terms rule out automatic access.";

export const PROVIDERS: Provider[] = [
  { slug: "outdoor-prolink", name: "Outdoor Prolink", kind: "DIRECTORY", siteUrl: "https://www.outdoorprolink.com/", hosts: ["outdoorprolink.com"], whyNotLive: PROLINK_WHY },
  { slug: "pursuit-prolink", name: "Pursuit Prolink", kind: "DIRECTORY", siteUrl: "https://outdoorprolink.com/pursuit-prolink", hosts: ["outdoorprolink.com", "pursuitprolink.com"], whyNotLive: PROLINK_WHY },
  { slug: "expertvoice", name: "ExpertVoice", kind: "DIRECTORY", siteUrl: "https://www.expertvoice.com/", hosts: ["expertvoice.com", "experticity.com"], whyNotLive: "Its integrations are for brands and stores, not members, and its agreement rules out automatic downloads." },
  { slug: RETAIL_SLUG, name: "The North Face", kind: "BRAND", siteUrl: "https://www.thenorthface.com/", hosts: ["thenorthface.com", "thenorthfacepro.com"], live: true },
];

export const providerFor = (slug: string | undefined): Provider | undefined => PROVIDERS.find((p) => p.slug === slug);

const isTheirs = (provider: Provider, url: string) => {
  const host = new URL(url).hostname;
  return provider.hosts.some((h) => host === h || host.endsWith(`.${h}`));
};

/** Whose page a link is. The two Prolink stores share a site, so an address both could own goes to the first. */
export const providerForUrl = (url: string): Provider | undefined =>
  PROVIDERS.find((p) => p.slug === "pursuit-prolink" && /\/pursuit/i.test(new URL(url).pathname) && isTheirs(p, url)) ?? PROVIDERS.find((p) => isTheirs(p, url));

/** Fits a list to the program it came from: its links stay with the owner, and its photos are left out. */
export function forProvider(provider: Provider | undefined, rows: ProductRow[]): { rows: ProductRow[]; issues: Issue[] } {
  if (!provider) return { rows, issues: [] };
  const issues: Issue[] = [];
  return {
    issues,
    rows: rows.map((r) => {
      const next = { ...r };
      if (r.url && isTheirs(provider, r.url)) { next.offerUrl = r.url; next.url = null; }
      next.images = r.images.filter((u) => !isTheirs(provider, u));
      if (next.images.length < r.images.length) issues.push({ row: r.row, message: `${r.name}: photos on ${provider.name} belong to it, so they were left out.` });
      return next;
    }),
  };
}

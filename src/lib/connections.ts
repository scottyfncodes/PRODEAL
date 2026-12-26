import type { SourceKind } from "@prisma/client";
import type { BrandRow, Issue, ProductRow } from "./import-parse";
import type { RecipientPolicy } from "./pricing";

/**
 * The member programs PRODEAL knows, and what each one publishes about who a
 * member may buy for. None of them offers members an API, a feed or an export,
 * so none is live: things are brought in by hand, and the dashboard says so.
 * Only public rules belong here. Rates and brand lists live in the database.
 */

export interface Rule {
  text: string;
  url: string;
  page: string;
  /** The page refuses automated readers, so this came from a search result. The owner should read it there. */
  secondhand?: boolean;
}

export interface Provider {
  slug: string;
  name: string;
  kind: SourceKind;
  policy: RecipientPolicy;
  /** What lets a member buy for someone else: a mark on the item, a brand's event, or nothing. */
  gift: "item" | "event" | null;
  siteUrl: string;
  /** Pages and photos on these belong to the program: its links stay with the owner and its photos aren't used. */
  hosts: string[];
  whyNotLive: string;
  rules: Rule[];
}

/** When the rules below were last looked up. */
export const RULES_READ = new Date("2026-12-26T19:00:00Z");

const PROLINK_WHY = "Its terms rule out robots and any other automatic access, and it offers members no feed or export.";
const PROLINK_RULES: Rule[] = [
  { text: "Your account is for you alone. Buying for anyone else, a spouse included, can get it closed.", url: "https://support.outdoorprolink.com/hc/en-us/articles/115011929448-Outdoor-Prolink-Code-of-Conduct", page: "Code of conduct", secondhand: true },
  { text: "The exception is a brand’s Friends and Family event, usually in May and November. Not every brand takes part.", url: "https://support.outdoorprolink.com/hc/en-us/articles/115009403648-Pro-Abuse", page: "Pro abuse", secondhand: true },
  { text: "Nothing on the site may be copied or passed on, and no robots.", url: "https://outdoorprolink.com/termsofuse", page: "Terms of use" },
];

export const PROVIDERS: Provider[] = [
  {
    slug: "expertvoice", name: "ExpertVoice", kind: "DIRECTORY", policy: "GIFTABLE_ONLY", gift: "item",
    siteUrl: "https://www.expertvoice.com/", hosts: ["expertvoice.com", "experticity.com"],
    whyNotLive: "Its integrations are for brands and stores, not members, and its user agreement rules out automated downloading.",
    rules: [
      { text: "Items with the blue Giftable tag can be bought for friends and family, and shipped straight to them.", url: "https://expert-support.expertvoice.com/hc/en-us/articles/18904547867154-Can-I-purchase-gifts-for-friends-family", page: "Buying gifts", secondhand: true },
      { text: "The tag comes and goes. Brands choose the items, for a limited time.", url: "https://expert-support.expertvoice.com/hc/en-us/articles/26402273307794-What-are-the-different-types-of-deals-on-ExpertVoice", page: "Types of deals", secondhand: true },
      { text: "Everything without the tag is just for you.", url: "https://www.expertvoice.com/expert-playbook/", page: "Expert playbook", secondhand: true },
    ],
  },
  {
    slug: "outdoor-prolink", name: "Outdoor Prolink", kind: "DIRECTORY", policy: "GIFTABLE_ONLY", gift: "event",
    siteUrl: "https://www.outdoorprolink.com/", hosts: ["outdoorprolink.com"], whyNotLive: PROLINK_WHY, rules: PROLINK_RULES,
  },
  {
    slug: "pursuit-prolink", name: "Pursuit Prolink", kind: "DIRECTORY", policy: "GIFTABLE_ONLY", gift: "event",
    siteUrl: "https://outdoorprolink.com/pursuit-prolink", hosts: ["outdoorprolink.com", "pursuitprolink.com"],
    whyNotLive: `It’s Outdoor Prolink’s hunting and fishing store. ${PROLINK_WHY}`, rules: PROLINK_RULES,
  },
  {
    slug: "the-north-face", name: "The North Face", kind: "BRAND", policy: "MEMBER_ONLY", gift: null,
    siteUrl: "https://www.thenorthfacepro.com/", hosts: ["thenorthfacepro.com"],
    whyNotLive: "Its pro program offers members no feed or export, and its store refuses automated readers.",
    rules: [
      { text: "If you buy through its pro program, that’s for personal use only. It doesn’t allow purchases for family, friends or spouses, or gifts to anyone.", url: "https://thenorthfacepro.com/docs/IPA_Pro%20Terms%20%20Conditions.pdf", page: "Pro terms" },
      { text: "Pro orders are watched for abuse, which can end a membership.", url: "https://thenorthfacepro.com/docs/IPA_Pro%20Terms%20%20Conditions.pdf", page: "Pro terms" },
    ],
  },
];

export const providerFor = (slug: string | undefined): Provider | undefined => PROVIDERS.find((p) => p.slug === slug);

/** Programs whose offers are the member's own unless something makes an item giftable. */
export const isPersonal = (policy: RecipientPolicy) => policy === "MEMBER_ONLY" || policy === "GIFTABLE_ONLY";

const isTheirs = (provider: Provider, url: string) => {
  const host = new URL(url).hostname;
  return provider.hosts.some((h) => host === h || host.endsWith(`.${h}`));
};

/** Whose page a link is. The two Prolink stores share a site, so an address both could own goes to the first. */
export const providerForUrl = (url: string): Provider | undefined =>
  PROVIDERS.find((p) => p.slug === "pursuit-prolink" && /\/pursuit/i.test(new URL(url).pathname) && isTheirs(p, url)) ?? PROVIDERS.find((p) => isTheirs(p, url));

/** Fits a list to the program it came from: its links stay with the owner, its photos are left out, and nothing is called giftable that can't be. */
export function forProvider(provider: Provider | undefined, rows: ProductRow[]): { rows: ProductRow[]; issues: Issue[] } {
  if (!provider) return { rows, issues: [] };
  const issues: Issue[] = [];
  return {
    issues,
    rows: rows.map((r) => {
      const next = { ...r };
      if (r.url && isTheirs(provider, r.url)) { next.offerUrl = r.url; next.url = null; }
      next.images = r.images.filter((u) => !isTheirs(provider, u));
      if (next.images.length < r.images.length) issues.push({ row: r.row, message: `${r.name}: photos on ${provider.name} belong to it, so they were left out. Use the brand's own.` });
      if (r.giftable && provider.gift !== "item") {
        next.giftable = false;
        issues.push({ row: r.row, message: provider.gift === "event" ? `${r.name}: ${provider.name} allows gifts by brand, during an event, so this item stays yours alone.` : `${r.name}: ${provider.name} doesn't allow gifts, so this item stays yours alone.` });
      }
      return next;
    }),
  };
}

/** The same for brands: only a program that runs friends-and-family events can have one. */
export function brandsForProvider(provider: Provider | undefined, rows: BrandRow[]): { rows: BrandRow[]; issues: Issue[] } {
  if (!provider || provider.gift === "event") return { rows, issues: [] };
  return {
    issues: rows.filter((r) => r.giftUntil).map((r) => ({ row: r.row, message: `${r.name}: ${provider.name} has no friends and family events by brand, so that was left out.` })),
    rows: rows.map((r) => ({ ...r, giftBps: null, giftUntil: null })),
  };
}

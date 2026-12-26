/** What a brand makes, broadly. Fixed here on purpose: a short list nobody has to look after. Brands store the slugs. */
export const CATEGORIES = [
  { slug: "apparel", name: "Apparel" },
  { slug: "footwear", name: "Footwear" },
  { slug: "travel", name: "Packs & travel" },
  { slug: "camping", name: "Camping" },
  { slug: "hiking", name: "Hiking" },
  { slug: "snow", name: "Ski & snowboard" },
  { slug: "climbing", name: "Climbing" },
  { slug: "running", name: "Running" },
  { slug: "cycling", name: "Cycling" },
  { slug: "water", name: "On the water" },
  { slug: "fishing", name: "Fishing" },
  { slug: "hunting", name: "Hunting & optics" },
  { slug: "eyewear", name: "Eyewear" },
  { slug: "tech", name: "Watches & electronics" },
  { slug: "tools", name: "Knives & tools" },
  { slug: "vehicle", name: "Car & truck" },
  { slug: "fitness", name: "Fitness & sport" },
  { slug: "food", name: "Food & nutrition" },
  { slug: "home", name: "Home & kitchen" },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];

export const categoryNames = (slugs: string[]): string[] => CATEGORIES.filter((c) => slugs.includes(c.slug)).map((c) => c.name);

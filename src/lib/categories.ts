/** What a brand makes. Fixed here on purpose: a short list nobody has to look after. Brands store the slugs. */
export const CATEGORIES = [
  { slug: "apparel", name: "Apparel" },
  { slug: "footwear", name: "Footwear" },
  { slug: "snow", name: "Ski & snowboard" },
  { slug: "camping", name: "Camping" },
  { slug: "hiking", name: "Hiking" },
  { slug: "climbing", name: "Climbing" },
  { slug: "fishing", name: "Fishing" },
  { slug: "hunting", name: "Hunting & optics" },
  { slug: "cycling", name: "Cycling" },
  { slug: "water", name: "On the water" },
  { slug: "eyewear", name: "Eyewear" },
  { slug: "travel", name: "Packs & travel" },
  { slug: "vehicle", name: "Car & truck" },
  { slug: "tech", name: "Watches & electronics" },
  { slug: "food", name: "Food & nutrition" },
  { slug: "fitness", name: "Fitness & sport" },
  { slug: "home", name: "Home & tools" },
] as const;

export const categoryNames = (slugs: string[]): string[] => CATEGORIES.filter((c) => slugs.includes(c.slug)).map((c) => c.name);

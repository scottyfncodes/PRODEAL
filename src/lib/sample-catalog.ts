import type { Prisma, PrismaClient } from "@prisma/client";
import { brandKey, slugify } from "./text";

/**
 * A small made-up catalog that shows how the shop works before real gear is
 * added. The brands are plainly named "Sample", every record is flagged, and
 * one tap in the dashboard removes all of it. No real brand, price or discount
 * appears here.
 */

const SOURCE = "sample-program";
const BRANDS = [
  { name: "Sample Alpine", bps: 4000, blurb: "A made-up brand, here to show how a brand page looks." },
  { name: "Sample Trail", bps: 3500, blurb: "A made-up brand, here to show how a brand page looks." },
  { name: "Sample Camp", bps: 3000, blurb: "A made-up brand, here to show how a brand page looks." },
];

interface Sample {
  key: string; brand: string; name: string; msrp: number;
  /** Left out for items that show an estimate from the brand's usual discount. */
  confirmed?: number;
  cats: string[]; sizes?: string[]; colors?: string[]; soldOut?: string[];
  alt: string; text: string; specs: [string, string][];
}

const APPAREL = ["S", "M", "L", "XL", "XXL"], BOOTS = ["8", "8.5", "9", "9.5", "10", "10.5", "11", "12", "13"];

const PRODUCTS: Sample[] = [
  { key: "snowboard", brand: "Sample Alpine", name: "Powder Day Snowboard", msrp: 59900, confirmed: 32900, cats: ["snowboarding", "equipment"], sizes: ["154", "158", "162"], soldOut: ["162"], alt: "A snowboarder leaning into deep powder", text: "A directional board with a broad nose that floats when the snow is deep and holds an edge when it isn't.", specs: [["Shape", "Directional"], ["Flex", "Medium"], ["Core", "Poplar and ash"]] },
  { key: "snow-boot", brand: "Sample Trail", name: "Lakeside Snow Boot", msrp: 18900, confirmed: 11300, cats: ["hiking", "travel", "footwear"], sizes: BOOTS, colors: ["Tan"], soldOut: ["8", "13"], alt: "Tan leather and rubber snow boots on a frosted deck", text: "Full-grain leather above, waterproof rubber below. Made for the walk to the truck and everything after it.", specs: [["Upper", "Full-grain leather"], ["Lining", "Wool felt"], ["Waterproof", "To the ankle"]] },
  { key: "knit-beanie", brand: "Sample Alpine", name: "Summit Knit Beanie", msrp: 4200, cats: ["skiing", "snowboarding", "accessories"], colors: ["Marigold", "Pine", "Oat"], alt: "A hiker in a marigold knit beanie facing snowy peaks", text: "Chunky merino with a pom that has no practical purpose at all.", specs: [["Yarn", "Merino wool"], ["Fit", "One size"]] },
  { key: "canvas-parka", brand: "Sample Alpine", name: "Foothills Lined Parka", msrp: 34900, confirmed: 19900, cats: ["hiking", "travel", "apparel"], sizes: APPAREL, colors: ["Copper", "Spruce"], soldOut: ["S"], alt: "A copper parka with a pale lined hood in tall grass", text: "Waxed cotton outside and high-pile fleece inside, with a hood that stays up in a crosswind.", specs: [["Shell", "Waxed cotton"], ["Lining", "Recycled fleece"], ["Pockets", "Four outside, one inside"]] },
  { key: "rain-shell", brand: "Sample Alpine", name: "Storm Hooded Jacket", msrp: 22900, cats: ["hiking", "climbing", "apparel"], sizes: APPAREL, colors: ["Marigold", "Slate"], alt: "A marigold hooded jacket against a misty valley", text: "A close-cut hood and a dense weave for the days the forecast gets wrong.", specs: [["Weight", "15 oz"], ["Fit", "Room for one layer"]] },
  { key: "leather-boot", brand: "Sample Trail", name: "Ridgeline Leather Boot", msrp: 28900, confirmed: 17300, cats: ["hiking", "footwear"], sizes: BOOTS, colors: ["Chestnut"], alt: "Chestnut leather hiking boots on loose rock", text: "Six inches of oiled leather on a sole that can be replaced when the first one finally wears out.", specs: [["Upper", "Oiled leather"], ["Sole", "Stitched, resoleable"], ["Height", "6 in"]] },
  { key: "rucksack", brand: "Sample Trail", name: "Weekender Rucksack 28L", msrp: 16500, confirmed: 9900, cats: ["hiking", "travel", "accessories"], colors: ["Moss"], alt: "A moss canvas rucksack held up over green hills", text: "Two nights of clothes, a laptop sleeve that hides when you don't need it, and leather straps that get better with use.", specs: [["Volume", "28 L"], ["Fabric", "Waxed canvas"], ["Laptop", "Up to 15 in"]] },
  { key: "dome-tent", brand: "Sample Camp", name: "Basecamp 3 Tent", msrp: 54900, confirmed: 32900, cats: ["camping", "climbing", "equipment"], colors: ["Lime"], alt: "A lime tent lit from inside above a valley at night", text: "Three people, four seasons, and poles that can be handled with gloves on.", specs: [["Sleeps", "3"], ["Seasons", "4"], ["Packed weight", "7 lb 2 oz"]] },
  { key: "canvas-tent", brand: "Sample Camp", name: "Homestead Canvas Tent", msrp: 89900, cats: ["camping", "equipment"], alt: "A pale canvas tent against a dark tree line", text: "Heavy cotton canvas that breathes in July and holds heat in November. It goes up slowly and stays up for decades.", specs: [["Footprint", "10 by 12 ft"], ["Fabric", "10 oz cotton canvas"], ["Peak height", "8 ft"]] },
  { key: "vacuum-bottle", brand: "Sample Camp", name: "Dawn Patrol Vacuum Bottle", msrp: 4900, confirmed: 2900, cats: ["camping", "fishing", "accessories"], sizes: ["1 qt", "1.5 qt"], colors: ["Evergreen"], alt: "An evergreen vacuum bottle pouring into its cup", text: "Coffee poured at four in the morning is still hot at noon. The lid is the cup.", specs: [["Keeps hot", "24 hours"], ["Material", "Stainless steel"]] },
  { key: "cast-iron-skillet", brand: "Sample Camp", name: "Campfire Enameled Skillet", msrp: 14900, cats: ["camping", "accessories"], colors: ["Ember"], alt: "An ember-colored skillet of vegetables over a wood fire", text: "Enameled cast iron that goes from the fire to the kitchen without an apology.", specs: [["Diameter", "11 in"], ["Weight", "6 lb"]] },
  { key: "hammock", brand: "Sample Camp", name: "Afternoon Hammock", msrp: 7900, confirmed: 4700, cats: ["camping", "travel", "equipment"], colors: ["Rust"], alt: "Someone resting in a rust hammock beside a river", text: "Packs to the size of a grapefruit. Straps are included, which they should be.", specs: [["Holds", "400 lb"], ["Packed weight", "19 oz"]] },
  { key: "touring-kayak", brand: "Sample Trail", name: "Folding Touring Kayak", msrp: 129900, cats: ["fishing", "travel", "equipment"], colors: ["Orange"], alt: "A paddler in an orange kayak below a mountain wall", text: "Folds into a bag that fits in the trunk, and out into a boat that tracks straight.", specs: [["Length", "11 ft 6 in"], ["Weight", "34 lb"], ["Capacity", "300 lb"]] },
];

const COLLECTIONS = [
  { slug: "winter-ready", title: "Winter ready", subtitle: "For first chair, and for shoveling out the driveway beforehand.", imageUrl: "/photos/winter.webp", imageAlt: "A snowboarder carving through powder", months: [11, 12, 1, 2, 3], keys: ["snow-boot", "canvas-parka", "knit-beanie", "vacuum-bottle", "snowboard", "leather-boot"] },
  { slug: "mountain-essentials", title: "Mountain essentials", subtitle: "What earns its place in the pack above treeline.", imageUrl: "/photos/mountain.webp", imageAlt: "A climber on a snowy ridge", months: [6, 7, 8], keys: ["rain-shell", "leather-boot", "dome-tent", "rucksack"] },
  { slug: "weekend-adventure", title: "Weekend adventure", subtitle: "Leave Friday. Be back by Sunday supper.", imageUrl: "/photos/weekend.webp", imageAlt: "A canvas tent pitched beneath dark trees", months: [4, 5, 9], keys: ["canvas-tent", "hammock", "cast-iron-skillet", "touring-kayak", "vacuum-bottle", "rucksack"] },
  { slug: "everyday-outdoors", title: "Everyday outdoors", subtitle: "Good for the trail. Fine for the hardware store.", imageUrl: "/photos/everyday.webp", imageAlt: "A walker on a grassy hillside", months: [10], keys: ["rucksack", "snow-boot", "canvas-parka", "vacuum-bottle"] },
];

export async function removeSamples(db: PrismaClient): Promise<number> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.product.deleteMany({ where: { isSample: true } });
    await tx.brand.deleteMany({ where: { isSample: true, products: { none: {} } } });
    await tx.discountSource.deleteMany({ where: { slug: SOURCE } });
    // Collections stay: real gear can go straight into them. Empty ones are hidden from the shop.
    return count;
  }, { timeout: 30_000 });
}

export async function loadSamples(db: PrismaClient): Promise<number> {
  await removeSamples(db);
  return db.$transaction(async (tx: Prisma.TransactionClient) => {
    const now = new Date();
    const source = await tx.discountSource.create({
      data: { slug: SOURCE, name: "Sample program", kind: "DIRECTORY", confidence: "CONFIRMED", recipientPolicy: "ALLOWED", notes: "Not a real program. It prices the sample catalog and goes when the samples do.", lastVerifiedAt: now },
    });
    const brands = new Map<string, string>();
    for (const b of BRANDS) {
      const made = await tx.brand.create({ data: { slug: slugify(b.name), matchKey: brandKey(b.name), name: b.name, blurb: b.blurb, isSample: true, featured: true, offers: { create: { sourceId: source.id, minBps: b.bps, confidence: "CONFIRMED" } } } });
      brands.set(b.name, made.id);
    }
    const categories = new Map((await tx.category.findMany()).map((c) => [c.slug, c]));
    const ids = new Map<string, string>();
    for (const [n, p] of PRODUCTS.entries()) {
      const cats = p.cats.map((c) => categories.get(c)!).filter(Boolean);
      const variants = (p.sizes ?? [""]).flatMap((size) => (p.colors ?? [""]).map((color) => ({ size, color }))).filter((v) => v.size || v.color);
      const made = await tx.product.create({
        data: {
          slug: slugify(`${p.brand} ${p.name}`), brandId: brands.get(p.brand)!, name: p.name, description: p.text, msrpCents: p.msrp, isSample: true, featured: ["rucksack", "rain-shell", "leather-boot"].includes(p.key),
          specs: p.specs.map(([label, value]) => ({ label, value })), status: "ACTIVE", publishedAt: new Date(now.getTime() - n * 60_000),
          availability: p.confirmed ? "AVAILABLE" : "UNKNOWN", lastVerifiedAt: p.confirmed ? now : null,
          // Same words as searchTextFor in catalog.ts, which this script can't import.
          searchText: [p.brand, p.name, ...cats.map((c) => c.name), ...(p.colors ?? [])].join(" ").toLowerCase(),
          images: { create: { url: `/sample/${p.key}.webp`, alt: p.alt } },
          categories: { create: cats.map((c) => ({ categoryId: c.id })) },
          variants: { create: variants.map((v, sort) => ({ ...v, sort, availability: p.soldOut?.includes(v.size) ? "UNAVAILABLE" : p.confirmed ? "AVAILABLE" : "UNKNOWN" })) },
          ...(p.confirmed ? { offers: { create: { sourceId: source.id, priceCents: p.confirmed, confidence: "CONFIRMED", lastVerifiedAt: now } } } : {}),
        },
      });
      ids.set(p.key, made.id);
    }
    for (const [sort, { keys, ...c }] of COLLECTIONS.entries()) {
      const made = await tx.collection.upsert({ where: { slug: c.slug }, create: { ...c, sort }, update: {} });
      await tx.collectionProduct.createMany({ data: keys.map((k, i) => ({ collectionId: made.id, productId: ids.get(k)!, sort: i })) });
    }
    return PRODUCTS.length;
  }, { timeout: 60_000 });
}

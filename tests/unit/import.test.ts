import { describe, expect, it } from "vitest";
import { brandsForProvider, forProvider, providerFor } from "@/lib/connections";
import { parseCsv, parseImport } from "@/lib/import-parse";

describe("spreadsheets", () => {
  it("handles quotes, commas, line breaks and Windows endings", () => {
    expect(parseCsv('a,b\r\n"x, ""y""","line\nbreak"\r\n\r\n')).toEqual([["a", "b"], ['x, "y"', "line\nbreak"]]);
  });
  it("reads a paste straight from a sheet", () => expect(parseCsv("brand\tname\nA\tB")).toEqual([["brand", "name"], ["A", "B"]]));
});

describe("brands", () => {
  it("takes a plain list of names, once each", () => {
    const r = parseImport("Alpha\nBeta Co.\n\nALPHA\n", "brands");
    expect(r.brands.map((b) => b.name)).toEqual(["Alpha", "Beta Co."]);
    expect(r.brands[0]).toMatchObject({ minBps: null, confirmed: false });
    expect(r.issues).toHaveLength(1);
  });
  it("reads ranges either way round and refuses nonsense", () => {
    const r = parseImport("Brand,Discount,Discount Max,Website,Confirmed\nA,60%,40,a.example,yes\nB,lots,,,\nC,30,,javascript:alert(1),", "brands");
    expect(r.brands).toMatchObject([{ name: "A", minBps: 4000, maxBps: 6000, websiteUrl: "https://a.example/", confirmed: true }, { name: "C", minBps: 3000, maxBps: null, websiteUrl: null }]);
    expect(r.issues.map((i) => i.row)).toEqual([3, 4]);
  });
});

describe("products", () => {
  it("reads JSON or CSV into the same thing", () => {
    const json = parseImport(JSON.stringify({ products: [{ brand: "A", title: "Coat", retail_price: 200, price: "120.00", sizes: ["S", "M"], images: ["https://x.example/a.jpg", "http://x.example/b.jpg"] }] }), "products");
    const csv = parseImport("brand,name,msrp,price,sizes,image\nA,Coat,$200,120,S|M,https://x.example/a.jpg", "products");
    expect(json.products[0]).toMatchObject({ brand: "A", name: "Coat", msrpCents: 20000, priceCents: 12000, sizes: ["S", "M"], images: ["https://x.example/a.jpg"], confirmed: false });
    // They differ only in the line each came from.
    expect(csv.products).toEqual(json.products.map((p) => ({ ...p, row: 2 })));
  });
  it("skips rows it can't trust and says why", () => {
    const r = parseImport("brand,name,msrp,price\nA,,10,\nA,B,cheap,\nA,C,10,12\nA,D,10,8", "products");
    expect(r.products.map((p) => p.name)).toEqual(["D"]);
    expect(r.issues.map((i) => i.row)).toEqual([2, 3, 4]);
  });
  it("explains an unreadable file", () => {
    for (const bad of ["", "[{", "just some words", '{"other":[]}']) expect(parseImport(bad, "products").issues).toHaveLength(1);
  });
});

describe("lists from a member program", () => {
  const ev = providerFor("expertvoice"), op = providerFor("outdoor-prolink");
  const rows = (text: string) => parseImport(text, "products").products;
  it("reads giftable marks and end dates, and says nothing when the list doesn't", () => {
    expect(rows("brand,name,msrp,price,giftable,until\nA,Hat,50,30,yes,1/31/2027\nA,Cap,50,30,no,")).toMatchObject([{ giftable: true, until: new Date("2027-02-01T07:00:00Z") }, { giftable: false, until: null }]);
    expect(rows("brand,name,msrp\nA,Hat,50")[0].giftable).toBeNull();
    expect(parseImport("brand,name,msrp,until\nA,Hat,50,2027-02-31", "products")).toMatchObject({ products: [], issues: [{ row: 2 }] });
  });
  it("keeps the program's links with the owner and leaves its photos behind", () => {
    const r = forProvider(ev, rows("brand,name,msrp,url,images\nA,Hat,50,https://www.expertvoice.com/product/1,https://cdn.expertvoice.com/a.jpg|https://brand.example/a.jpg\nA,Cap,50,https://notexpertvoice.com/x,"));
    expect(r.rows).toMatchObject([{ url: null, offerUrl: "https://www.expertvoice.com/product/1", images: ["https://brand.example/a.jpg"] }, { url: "https://notexpertvoice.com/x", offerUrl: null }]);
    expect(r.issues).toHaveLength(1);
  });
  it("won't call an item giftable where the program doesn't", () => {
    for (const p of [op, providerFor("the-north-face")]) expect(forProvider(p, rows("brand,name,msrp,giftable\nA,Hat,50,yes"))).toMatchObject({ rows: [{ giftable: false }], issues: [{ row: 2 }] });
    expect(forProvider(ev, rows("brand,name,msrp,giftable\nA,Hat,50,yes")).rows[0].giftable).toBe(true);
  });
  it("takes a brand's event only from a program that has them, and only with a last day", () => {
    const { brands } = parseImport("brand,event_discount,event_until\nA,30,2027-05-31", "brands");
    expect(brandsForProvider(op, brands).rows[0]).toMatchObject({ giftBps: 3000 });
    expect(brandsForProvider(ev, brands)).toMatchObject({ rows: [{ giftBps: null, giftUntil: null }], issues: [{ row: 2 }] });
    expect(parseImport("brand,event_discount\nA,30", "brands")).toMatchObject({ brands: [], issues: [{ row: 2 }] });
  });
});

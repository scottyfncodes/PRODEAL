import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findLogo, forPaper, isTheirs, logoLinks, speaksOf, toLogo, type Logo } from "@/lib/logo";

afterEach(() => vi.unstubAllGlobals());
const mark = (color: string, more = "") => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">${more}<rect x="100" y="50" width="120" height="100" fill="${color}"/><rect x="240" y="50" width="60" height="100" fill="${color}"/></svg>`);
const DRAWN = `<svg class="x" viewBox="0 0 200 40"><title>North Ridge</title><path d="M0 0h90v40H0zM110 0h90v40h-90z"/></svg>`;
const serve = (pages: Record<string, () => Response>) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return pages[url]?.() ?? new Response("", { status: 404 }); });
  return asked;
};
/** The color at a spot, from 0 to 1 across and down. */
const at = async (logo: Logo, x: number, y: number) => {
  const { data, info } = await sharp(logo.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return [...data.subarray((Math.floor(y * (info.height - 1)) * info.width + Math.floor(x * (info.width - 1))) * 4)].slice(0, 4);
};

describe("where a page keeps its logo", () => {
  const page = "https://north-ridge.test/";
  it("takes the picture that links home first, then the one the site names outright", () => {
    const html = `<a href="/sale"><img src="/sale-logo.png"></a><header><a class="l" href="https://north-ridge.test"><img alt="" src="//north-ridge.test/cdn/shop/files/nr_180x.png?v=1&amp;width=120&amp;height=40"></a></header>
      <script>{"@type":"Organization","logo":{"@type":"ImageObject","url":"https:\\/\\/cdn.north-ridge.test\\/l.png"}}</script>`;
    expect(logoLinks(html, page, "North Ridge")).toEqual(["https://north-ridge.test/cdn/shop/files/nr.png?v=1&width=800", "https://cdn.north-ridge.test/l.png"]);
  });
  it("takes one drawn into the page, but not an icon", () => {
    const [drawn, ...rest] = logoLinks(`<a href="/en-us/"><svg viewBox="0 0 24 24"><path d="M0 0"/></svg></a><a href="/">${DRAWN}</a>`, page, "North Ridge");
    expect(drawn).toMatch(/^<svg xmlns=.*viewBox="0 0 200 40" width="1000" height="200">/);
    expect(drawn).not.toContain("title");
    expect(rest).toEqual([]);
  });
  it("never takes a payment badge, or a parent company's logo", () => {
    const html = `<title>Big Parent</title><header><a href="/"><img src="/big-parent-logo.png"></a><img class="logo" src="/visa-logo.png"></header><img alt="North Ridge logo" src="/brands/nr.png">`;
    expect(logoLinks(html, "https://bigparent.test/brands/north-ridge", "North Ridge")).toEqual(["https://bigparent.test/brands/nr.png"]);
  });
  it("isn't fooled by a badge kept at the brand's own address", () => {
    const html = `<header><a href="/men"><img class="logo-row" src="https://north-ridge.test/north-ridge/pay/apple-pay.svg"></a></header><img alt="Trade group logo" src="https://north-ridge.test/cdn/ptc.png"><script>{"logo":"https://north-ridge.test/no-image.png"}</script>`;
    expect(logoLinks(html, page, "North Ridge")).toEqual([]);
  });
  it("reads a tag without quotes, and a drawing kept on a sheet", () => {
    const sheet = `<svg><symbol id="cart" viewBox="0 0 24 24"><path d="M1 1"/></symbol><symbol viewBox="0 0 200 40" id="mark"><path d="M0 0h90v40H0z"/></symbol></svg>`;
    expect(logoLinks(`<a class=l href=/en/><svg viewBox="0 0 200 40"><path d="M9 9"/></svg></a>`, page, "North Ridge")[0]).toContain("M9 9");
    expect(logoLinks(`${sheet}<a href="/"><svg><use xlink:href="#mark"/></svg></a>`, page, "North Ridge")[0]).toMatch(/^<svg xmlns=.*viewBox="0 0 200 40" width="1000" height="200"><path d="M0 0h90v40H0z"\/>/);
    expect(logoLinks(`<a href="/"><svg><use xlink:href="/s.svg#mark"/></svg></a>`, page, "North Ridge")).toEqual([`${page}s.svg#mark`]);
  });
  it("knows whose site it is", () => {
    expect(isTheirs("Gnarly Nutrition", "https://gognarly.test/", "")).toBe(true);
    expect(isTheirs("G3", "https://guidegear.test/", "<title>G3 Guide Gear</title>")).toBe(true);
    expect(isTheirs("Contour", "https://koch.test/en/skins/contour/", "<title>Contour</title>")).toBe(false);
    expect(speaksOf("North Ridge", "<p>Welcome to NORTH&nbsp;RIDGE")).toBe(true);
    expect(speaksOf("North Ridge", "<h1>Casino bonus</h1>")).toBe(false);
    expect(speaksOf("North Ridge", "<p>Welcome to NORTH RIDGE")).toBe(true);
    expect(speaksOf("North Ridge", "north-ridge.test: this domain is for sale")).toBe(false);
  });
});

describe("making it fit for paper", () => {
  it("trims the empty edge and keeps it see-through", async () => {
    const logo = (await toLogo(mark("#123")))!;
    expect(logo.width / logo.height).toBeCloseTo(2, 1);
    expect(await sharp(logo.data).metadata()).toMatchObject({ format: "webp", hasAlpha: true });
    expect(await toLogo(await sharp({ create: { width: 32, height: 32, channels: 3, background: "#123" } }).png().toBuffer())).toBeNull();
  });
  it("puts a white logo in ink, and leaves a colored one alone", async () => {
    const white = (await forPaper((await toLogo(mark("#fff")))!))!, blue = (await forPaper((await toLogo(mark("#1d3a8f")))!))!;
    expect((await at(white.logo, 0.2, 0.5))[0]).toBeLessThan(60);
    expect((await at(white.logo, 0.65, 0.5))[3]).toBe(0);
    expect((await at(blue.logo, 0.2, 0.5))[2]).toBeGreaterThan(120);
  });
  it("inks only the white that stands on nothing", async () => {
    const both = (await forPaper((await toLogo(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect x="10" y="10" width="380" height="110" rx="30" fill="#123c8f"/><rect x="80" y="40" width="240" height="50" fill="#fff"/><rect x="60" y="150" width="280" height="40" fill="#fff"/></svg>`)))!))!.logo;
    expect((await at(both, 0.5, 0.3))[0]).toBeGreaterThan(240);
    expect((await at(both, 0.5, 0.9))[0]).toBeLessThan(60);
  });
  it("cuts away what's too faint to see", async () => {
    const faint = (await forPaper((await toLogo(mark("#123", `<rect x="100" y="190" width="200" height="4" fill="#000" opacity="0.15"/>`)))!))!.logo;
    expect(faint.width / faint.height).toBeCloseTo(2, 1);
  });
  it("leaves out a picture so small it would be a blur", async () => {
    const small = sharp({ create: { width: 100, height: 100, channels: 4, background: "#0000" } }).composite([{ input: await sharp({ create: { width: 85, height: 26, channels: 3, background: "#123" } }).png().toBuffer() }]);
    expect(await toLogo(await small.png().toBuffer())).toBeNull();
  });
  it("keeps white lettering on a colored block white, and notices the block", async () => {
    const block = (await forPaper((await toLogo(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><rect width="300" height="150" fill="#b11"/><rect x="60" y="50" width="180" height="50" fill="#fff"/></svg>`)))!))!;
    expect(block.boxed).toBe(true);
    expect((await at(block.logo, 0.5, 0.5))[0]).toBeGreaterThan(240);
  });
});

describe("finding one", () => {
  it("cuts the logo out of a sheet of drawings", async () => {
    serve({
      "https://north-ridge.test/": () => new Response(`North Ridge <a href="/"><svg><use xlink:href="/s.svg#mark"/></svg></a>`),
      "https://north-ridge.test/s.svg#mark": () => new Response(`<svg><symbol id="mark" viewBox="0 0 200 100"><path fill="#123" d="M0 0h90v100H0zM110 0h90v100h-90z"/></symbol></svg>`),
    });
    expect(await findLogo("https://north-ridge.test", "North Ridge")).toMatchObject({ width: 800, height: 400 });
  });
  it("tries the next when one is missing, and never follows a link inside", async () => {
    const asked = serve({
      "https://north-ridge.test/": () => new Response(`<title>North Ridge</title><a href="/"><img src="https://localhost/x"><img src="/away"><img src="/gone.png"><img src="/logo.svg"></a>`),
      "https://north-ridge.test/away": () => new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest" } }),
      "https://north-ridge.test/logo.svg": () => new Response(new Uint8Array(mark("#1d3a2f"))),
    });
    expect(await findLogo("http://north-ridge.test", "North Ridge")).toMatchObject({ width: 800 });
    expect(asked).toEqual(["https://north-ridge.test/", "https://north-ridge.test/away", "https://north-ridge.test/gone.png", "https://north-ridge.test/logo.svg"]);
  });
  it("prefers a clean logo to one on a block", async () => {
    serve({
      "https://north-ridge.test/": () => new Response(`<a href="/"><img alt="North Ridge" src="/block.svg"></a><img alt="North Ridge logo" src="/clean.svg">`),
      "https://north-ridge.test/block.svg": () => new Response(new Uint8Array(mark("#fff", `<rect width="400" height="200" fill="#b11"/>`))),
      "https://north-ridge.test/clean.svg": () => new Response(new Uint8Array(mark("#1d3a2f"))),
    });
    expect((await at((await findLogo("https://north-ridge.test", "North Ridge")) as Logo, 0.65, 0.5))[3]).toBe(0);
  });
  it("says why there's none", async () => {
    serve({ "https://resold.test/": () => new Response("<h1>Casino</h1>"), "https://plain.test/": () => new Response("North Ridge"), "https://busy.test/": () => new Response("<title>One moment, please...</title>North Ridge") });
    expect(await findLogo("https://busy.test", "North Ridge")).toBe("away");
    expect(await findLogo("https://nobody.test", "North Ridge")).toBe("away");
    expect(await findLogo("https://resold.test", "North Ridge")).toBe("other");
    expect(await findLogo("https://plain.test", "North Ridge")).toBe("none");
  });
});

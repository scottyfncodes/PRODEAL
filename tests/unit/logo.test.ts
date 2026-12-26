import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findLogo, logoLinks, toLogo } from "@/lib/logo";

afterEach(() => vi.unstubAllGlobals());
const mark = (color: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect x="100" y="50" width="200" height="100" fill="${color}"/></svg>`);

describe("finding a logo", () => {
  it("prefers the one a site names outright, then a logo image, then its icon", () => {
    const html = `<link rel="apple-touch-icon" href="/icon.png"><img alt="Hero" src="/hero.jpg"><img class="site-logo" src="logo.svg?a=1&amp;b=2"><script>{"@type":"Organization","logo":{"@type":"ImageObject","url":"https:\\/\\/cdn.brand.test\\/l.png"}}</script>`;
    expect(logoLinks(html, "https://brand.test/us/")).toEqual(["https://cdn.brand.test/l.png", "https://brand.test/us/logo.svg?a=1&b=2", "https://brand.test/icon.png"]);
  });
  it("trims the empty edge and keeps it see-through", async () => {
    const logo = (await toLogo(mark("#123")))!;
    expect(logo.width / logo.height).toBeCloseTo(2, 1);
    expect(await sharp(logo.data).metadata()).toMatchObject({ format: "webp" });
    expect(await toLogo(await sharp({ create: { width: 32, height: 32, channels: 3, background: "#123" } }).png().toBuffer())).toBeNull();
  });
  it("skips a white logo made for a dark header, and never follows a link inside", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (url === "https://brand.test/") return new Response(`<img alt="logo" src="https://brand.test/white.svg"><img alt="logo" src="https://localhost/x"><img alt="logo" src="/away"><img alt="logo" src="/dark.svg">`);
      if (url.endsWith("/away")) return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest" } });
      return new Response(new Uint8Array(mark(url.includes("white") ? "#fff" : "#1d3a2f")));
    });
    expect(await findLogo("http://brand.test")).not.toBeNull();
    expect(asked).toEqual(["https://brand.test/", "https://brand.test/white.svg", "https://brand.test/away", "https://brand.test/dark.svg"]);
  });
});

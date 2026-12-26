import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { BY_NAME, collectMissingLogos } from "@/lib/logos";
import { world } from "./setup";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect x="100" y="50" width="200" height="100" fill="#1d3a2f"/></svg>`;
let id: string, asked: string[];
beforeEach(async () => {
  id = (await world()).brand.id;
  await db.brand.update({ where: { id }, data: { logoUrl: null, websiteUrl: "https://north-ridge.test/" } });
  asked = [];
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return url.endsWith(".svg") ? new Response(SVG) : new Response(`North Ridge <a href="/"><img alt="North Ridge" src="/l.svg"></a>`); });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => db.$disconnect());
const brand = () => db.brand.findUniqueOrThrow({ where: { id } });

it("fills in a missing logo on its own, once, even when two runs overlap", async () => {
  const runs = await Promise.all([collectMissingLogos(5000), collectMissingLogos(5000)]);
  expect(runs.reduce((n, r) => n + r.found, 0)).toBe(1);
  expect((await brand()).logoUrl).toMatch(/^\/media\//);
  expect(await db.media.count()).toBe(1);
  expect(asked.filter((u) => u === "https://north-ridge.test/")).toHaveLength(1);
});
it("leaves alone a brand the owner wants by name, and one tried lately", async () => {
  await db.brand.update({ where: { id }, data: { logoUrl: BY_NAME } });
  expect(await collectMissingLogos(5000)).toEqual({ tried: 0, found: 0 });
  await db.brand.update({ where: { id }, data: { logoUrl: null, logoTriedAt: new Date() } });
  expect(await collectMissingLogos(5000)).toEqual({ tried: 0, found: 0 });
  await db.brand.update({ where: { id }, data: { logoTriedAt: new Date(Date.now() - 40 * 864e5) } });
  expect(await collectMissingLogos(5000)).toEqual({ tried: 1, found: 1 });
});
it("says in the log which brands it found nothing for, and why", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => new Response("no", { status: 403 }));
  expect(await collectMissingLogos(5000)).toEqual({ tried: 1, found: 0 });
  expect(log).toHaveBeenCalledWith("Logos: 0 of 1 found.", JSON.stringify({ away: ["North Ridge"], other: [], none: [] }));
  log.mockRestore();
});

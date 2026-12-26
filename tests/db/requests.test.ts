import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listedBrand, listedBrands } from "@/lib/brands";
import { db } from "@/lib/db";
import { flushEmail } from "@/lib/email";
import { offText } from "@/lib/pricing";
import { addNote, answerQuote, myRequest, myRequests, pendingCount, sendQuote, setStatus, submitRequest, withdraw, type Ask, type QuoteInput } from "@/lib/requests";
import { world } from "./setup";

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => { w = await world(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
afterAll(() => db.$disconnect());

const KEY = "request-key-00000001";
const ask = (over: Partial<Ask> = {}): Ask => ({ brandName: "North Ridge", product: "Rain Shell", url: "https://northridge.test/shell", size: "M", color: "Moss", quantity: 2, retailCents: 20000, notes: "", ...over });
const good = (over: Partial<QuoteInput> = {}): QuoteInput => ({ programId: w.program.id, priceCents: 11000, shippingCents: 1000, taxCents: 500, message: "Last one", inStock: true, ...over });
const submit = (over: Partial<Ask> = {}, key = KEY) => submitRequest(w.walt.id, key, ask(over));
const read = (number: number) => db.gearRequest.findUniqueOrThrow({ where: { number }, include: { events: { orderBy: { createdAt: "asc" } } } });
const emailOn = () => { vi.stubEnv("RESEND_API_KEY", "test"); vi.stubEnv("EMAIL_FROM", "PRODEAL <test@example.test>"); };
const mails = (to: string) => db.emailMessage.findMany({ where: { to }, orderBy: { createdAt: "asc" } });

describe("which brands are shown", () => {
  const shown = async () => (await listedBrands()).map((b) => b.name);
  const set = (data: object) => db.brand.update({ where: { id: w.brand.id }, data });
  it("shows a brand only once it's confirmed and not hidden", async () => {
    expect(await shown()).toEqual(["North Ridge"]);
    for (const off of [{ confirmedAt: null }, { hidden: true }]) {
      await set(off);
      expect(await shown()).toEqual([]);
      expect(await listedBrand("north-ridge")).toBeNull();
      await set({ confirmedAt: new Date(), minBps: 4000, hidden: false });
    }
  });
  it("shows one without a confirmed discount as price on request, and never guesses at a price", async () => {
    await set({ minBps: null });
    expect(offText((await listedBrand("north-ridge"))!)).toBe("Price on request");
    expect(await read(await submit())).toMatchObject({ brandId: w.brand.id, retailCents: 20000, estLowCents: null, estHighCents: null });
  });
  it("shows it however it's bought", async () => {
    await set({ programId: null });
    expect(await shown()).toHaveLength(1);
  });
  it("never lets the program or the owner's notes through", async () => {
    expect(JSON.stringify([await listedBrands(), await listedBrand("north-ridge")])).not.toContain("Secret");
  });
});

describe("asking for something", () => {
  it("saves it with the estimate frozen, and counts it as waiting", async () => {
    const n = await submit();
    await db.brand.update({ where: { id: w.brand.id }, data: { name: "Renamed", minBps: 1000 } });
    expect(await read(n)).toMatchObject({ status: "REQUESTED", brandName: "North Ridge", estLowCents: 12000, estHighCents: 12000, totalCents: null, events: [{ status: "REQUESTED" }] });
    expect(await pendingCount()).toBe(1);
  });
  it("makes one request however many times it's tapped", async () => {
    const numbers = await Promise.all([1, 2, 3].map(() => submit()));
    expect(new Set(numbers).size).toBe(1);
    expect(await db.gearRequest.count()).toBe(1);
  });
  it("won't hand someone else's request to a borrowed key", async () => {
    await submit();
    await expect(submitRequest(w.eve.id, KEY, ask())).rejects.toThrow("reload");
  });
  it("knows a listed brand however it's typed, and takes any other by name with no estimate", async () => {
    expect(await read(await submit({ brandName: "north-ridge Co." }))).toMatchObject({ brandId: w.brand.id, brandName: "North Ridge", estLowCents: 12000 });
    expect(await read(await submit({ brandName: "Elsewhere" }, "request-key-00000002"))).toMatchObject({ brandId: null, brandName: "Elsewhere", estLowCents: null });
    // One the owner has since taken down is asked for like any other, and says nothing about its discount.
    await db.brand.update({ where: { id: w.brand.id }, data: { confirmedAt: null } });
    expect(await read(await submit({}, "request-key-00000003"))).toMatchObject({ brandId: null, brandName: "North Ridge", estLowCents: null });
  });
  it("needs a link only when the brand has a site to find it on", async () => {
    await db.brand.update({ where: { id: w.brand.id }, data: { websiteUrl: "https://northridge.test/" } });
    await expect(submit({ url: "" })).rejects.toThrow("Paste the link");
    await db.brand.update({ where: { id: w.brand.id }, data: { websiteUrl: null } });
    expect(await read(await submit({ url: "" }))).toMatchObject({ url: "", brandId: w.brand.id });
  });
  it("keeps the request when its brand is removed", async () => {
    const n = await submit();
    await db.brand.delete({ where: { id: w.brand.id } });
    expect(await read(n)).toMatchObject({ brandId: null, brandName: "North Ridge" });
  });
});

describe("quoting", () => {
  it("needs the stock checked, every time", async () => {
    const n = await submit();
    await expect(sendQuote(n, good({ inStock: false }))).rejects.toThrow("in stock");
    await expect(sendQuote(n, good({ priceCents: 0 }))).rejects.toThrow("price");
    expect(await read(n)).toMatchObject({ status: "REQUESTED", totalCents: null });
  });
  it("can be an ordinary purchase", async () => {
    const n = await submit();
    await sendQuote(n, good({ programId: null }));
    expect(await read(n)).toMatchObject({ status: "QUOTED", programName: "" });
  });
  it("adds it up, and never shows how it's bought", async () => {
    const n = await submit();
    await sendQuote(n, good());
    await addNote(n, "Secret plan");
    expect(await read(n)).toMatchObject({ status: "QUOTED", totalCents: 23500, programName: "Secret Program" });
    const seen = JSON.stringify([await myRequest(w.walt.id, n), await myRequests(w.walt.id)]);
    expect(seen).toContain("23500");
    expect(seen).not.toContain("Secret");
    expect(await myRequest(w.eve.id, n)).toBeNull();
  });
  it("has to be agreed to again when the price changes, and is fixed once paid", async () => {
    const n = await submit();
    await sendQuote(n, good());
    await answerQuote(w.walt.id, n, true, 23500, "");
    await sendQuote(n, good({ priceCents: 12000 }));
    expect(await read(n)).toMatchObject({ status: "QUOTED", totalCents: 25500 });
    await expect(answerQuote(w.walt.id, n, true, 23500, "")).rejects.toThrow("just changed");
    await answerQuote(w.walt.id, n, true, 25500, "");
    await setStatus(n, { status: "PAID", note: "", paidVia: "Check" });
    await expect(sendQuote(n, good())).rejects.toThrow("already paid");
  });
});

describe("moving along", () => {
  it("goes from requested to completed", async () => {
    const n = await submit();
    await sendQuote(n, good());
    await answerQuote(w.walt.id, n, true, 23500, "");
    for (const status of ["PAID", "ORDERED", "SHIPPED", "COMPLETED"] as const) await setStatus(n, { status, note: "", ...(status === "SHIPPED" ? { tracking: { carrier: "UPS", trackingNumber: "1Z", trackingUrl: "" } } : {}) });
    const r = await read(n);
    expect(r).toMatchObject({ status: "COMPLETED", carrier: "UPS", trackingNumber: "1Z" });
    expect(r.events.filter((e) => e.status).map((e) => e.status)).toEqual(["REQUESTED", "QUOTED", "ACCEPTED", "PAID", "ORDERED", "SHIPPED", "COMPLETED"]);
    expect(await pendingCount()).toBe(0);
  });
  it("can't skip past a price nobody checked, but can always be declined", async () => {
    const n = await submit();
    for (const status of ["QUOTED", "ACCEPTED", "PAID", "COMPLETED"] as const) await expect(setStatus(n, { status, note: "" })).rejects.toThrow("Quote it first");
    await setStatus(n, { status: "DECLINED", note: "Sold out" });
    expect(await read(n)).toMatchObject({ status: "DECLINED" });
  });
  it("lets only the person who asked answer, once, or take it back before a price", async () => {
    const n = await submit();
    await expect(withdraw(w.eve.id, n)).rejects.toThrow("no longer here");
    await sendQuote(n, good());
    await expect(answerQuote(w.eve.id, n, true, 23500, "")).rejects.toThrow("no longer here");
    await expect(withdraw(w.walt.id, n)).rejects.toThrow("already quoted");
    await answerQuote(w.walt.id, n, false, 23500, "Too much");
    await expect(answerQuote(w.walt.id, n, true, 23500, "")).rejects.toThrow("already declined");
    const other = await submit({}, "request-key-00000002");
    await withdraw(w.walt.id, other);
    expect(await read(other)).toMatchObject({ status: "DECLINED" });
  });
});

describe("email", () => {
  it("is optional: with it off, nothing is written and nothing waits", async () => {
    const n = await submit();
    await sendQuote(n, good());
    expect(await db.emailMessage.count()).toBe(0);
    expect((await read(n)).status).toBe("QUOTED");
  });
  it("when on, tells the owner about a request and the requester about every step, naming the program only to the owner", async () => {
    emailOn();
    const n = await submit();
    await sendQuote(n, good());
    await answerQuote(w.walt.id, n, true, 23500, "");
    await setStatus(n, { status: "PAID", note: "" });
    expect((await mails("olive@example.test")).map((m) => m.subject)).toEqual(["Gear request #1: North Ridge Rain Shell", "Walt Tester said yes to #1"]);
    expect((await mails("olive@example.test"))[0].text).toContain("Pro deal site (only you see this): Secret Program");
    const walt = await mails("walt@example.test");
    expect(walt.map((m) => m.subject.split(":")[0])).toEqual(["We have your request", "Your price is ready", "You said yes", "Payment received"]);
    expect(walt.map((m) => m.html + m.text).join()).not.toContain("Secret");
  });
  it("never puts a failed send in the way of the request", async () => {
    emailOn();
    vi.stubGlobal("fetch", async () => new Response("no", { status: 500 }));
    const n = await submit();
    expect(await flushEmail()).toMatchObject({ sent: 0 });
    expect((await read(n)).status).toBe("REQUESTED");
    vi.stubGlobal("fetch", async () => Response.json({ id: "x" }));
    expect(await flushEmail(true)).toMatchObject({ sent: 2, failed: 0 });
  });
});

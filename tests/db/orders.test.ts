import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cartOf, productView, shop, readShopQuery } from "@/lib/catalog";
import { db } from "@/lib/db";
import { flushEmail } from "@/lib/email";
import { addInternalNote, confirmOrder, customerCancel, customerSentPayment, ledger, orderInclude, placeOrder, recordPayment, setStatus } from "@/lib/orders";
import { world } from "./setup";

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => { w = await world(); });
afterAll(() => db.$disconnect());

const KEY = "checkout-key-0000001";
const fill = () => db.cartItem.createMany({ data: [{ userId: w.walt.id, productId: w.coat.id, size: "M", quantity: 2 }, { userId: w.walt.id, productId: w.cup.id, quantity: 1 }] });
const place = async () => { await fill(); return placeOrder(w.walt.id, KEY, "Please"); };
const read = (number: number) => db.order.findUniqueOrThrow({ where: { number }, include: orderInclude });
const confirm = async (n: number, o: { removeCup?: boolean; pay?: boolean } = {}) => {
  const order = await read(n);
  await confirmOrder(n, { items: order.items.map((i) => ({ id: i.id, quantity: i.quantity, removed: Boolean(o.removeCup && i.name === "Cup"), finalCents: i.name === "Cup" ? 2500 : 12000, costCents: 9000, buyWith: i.buyWith ?? "retail" })), shippingCents: 1000, taxCents: 500, message: "", requestPayment: o.pay ?? true });
};
const mails = (to?: string) => db.emailMessage.findMany({ where: to ? { to } : {}, orderBy: { createdAt: "asc" } });

describe("placing an order", () => {
  it("freezes the server's prices, empties the cart and writes to both people", async () => {
    const n = await place();
    const order = await read(n);
    expect(order).toMatchObject({ status: "REQUESTED", confirmedTotal: null });
    expect(order.items).toMatchObject([{ name: "Coat", quotedCents: 12000, quotedState: "CONFIRMED", sourceName: "Secret Program" }, { name: "Cup", quotedCents: null, quotedState: "UNPRICED" }]);
    expect(await cartOf(w.walt.id)).toEqual([]);
    expect((await mails()).map((m) => m.to).sort()).toEqual(["olive@example.test", "walt@example.test"]);
    await db.product.update({ where: { id: w.coat.id }, data: { name: "Renamed", msrpCents: 99900 } });
    expect((await read(n)).items[0]).toMatchObject({ name: "Coat", msrpCents: 20000 });
  });
  it("shows the color that was picked, in the cart and on the order", async () => {
    await db.productImage.createMany({ data: ["Red", "Dark Red"].map((c, sort) => ({ productId: w.coat.id, url: `https://brand.test/${sort}`, alt: `Coat in ${c}`, sort })) });
    await db.variant.createMany({ data: ["Dark Red", "Green"].map((color) => ({ productId: w.coat.id, size: "M", color })) });
    await db.cartItem.createMany({ data: ["Dark Red", "Green"].map((color, i) => ({ userId: w.walt.id, productId: w.coat.id, size: "M", color, quantity: 1, createdAt: new Date(i) })) });
    // Green has no photo of its own, so the first one stands in.
    expect((await cartOf(w.walt.id)).map((l) => l.card.image?.url)).toEqual(["https://brand.test/1", "https://brand.test/0"]);
    expect((await read(await placeOrder(w.walt.id, KEY, ""))).items.map((i) => i.imageUrl)).toEqual(["https://brand.test/1", "https://brand.test/0"]);
  });
  it("makes one order however many times it's tapped", async () => {
    await fill();
    const numbers = await Promise.all([1, 2, 3].map(() => placeOrder(w.walt.id, KEY, "").catch(() => null)));
    expect(await db.order.count()).toBe(1);
    expect(new Set(numbers.filter(Boolean)).size).toBe(1);
    expect(await mails()).toHaveLength(2);
  });
  it("won't hand someone else's order to a borrowed key", async () => {
    await place();
    await expect(placeOrder(w.eve.id, KEY, "")).rejects.toThrow("reload");
  });
  it("refuses an empty cart, or one with something gone", async () => {
    await expect(placeOrder(w.walt.id, KEY, "")).rejects.toThrow("empty");
    await db.cartItem.create({ data: { userId: w.walt.id, productId: w.coat.id, size: "L", quantity: 1 } });
    await expect(placeOrder(w.walt.id, KEY, "")).rejects.toThrow("no longer available");
  });
});

describe("what a program allows", () => {
  const policy = (recipientPolicy: "UNREVIEWED" | "ALLOWED" | "MEMBER_ONLY") => db.discountSource.updateMany({ data: { recipientPolicy } });
  const force = (n: number, status: "AWAITING_PAYMENT" | "PAYMENT_RECEIVED" | "ORDERED" | "SHIPPED") => setStatus(n, status, { note: "", notify: false });

  it("asks for no money until the rules are read", async () => {
    const n = await place();
    await policy("UNREVIEWED");
    await expect(confirm(n)).rejects.toThrow("rules on buying for someone else");
    expect((await read(n)).status).toBe("REQUESTED");
    await confirm(n, { pay: false });
    for (const s of ["AWAITING_PAYMENT", "PAYMENT_RECEIVED", "ORDERED", "SHIPPED"] as const) await expect(force(n, s)).rejects.toThrow("rules");
    await policy("ALLOWED");
    await confirm(n);
    expect((await read(n)).status).toBe("AWAITING_PAYMENT");
  });
  it("won't mark it bought if a program turns out to be for the member only", async () => {
    const n = await place();
    await confirm(n);
    await recordPayment(n, { method: "Venmo", cents: 28000, reference: "" });
    await policy("MEMBER_ONLY");
    await expect(force(n, "ORDERED")).rejects.toThrow("only for your own use");
    await db.orderItem.updateMany({ data: { buyWith: "retail" } });
    await force(n, "ORDERED");
    await force(n, "SHIPPED");
    expect((await read(n)).status).toBe("SHIPPED");
  });
  it("has to be told how each item is bought, even with a price set by hand or a deleted program", async () => {
    await db.product.update({ where: { id: w.coat.id }, data: { overrideCents: 11000 } });
    const n = await place(), order = await read(n);
    expect(order.items[0]).toMatchObject({ quotedState: "CONFIRMED", buyWith: null });
    const go = (buyWith: string | null) => confirmOrder(n, { items: order.items.map((i) => ({ id: i.id, buyWith, quantity: 1, removed: false, finalCents: 1000, costCents: null })), shippingCents: 0, taxCents: 0, message: "", requestPayment: true });
    await expect(go(null)).rejects.toThrow("Choose how you'll buy Coat");
    await expect(go("a-deleted-program")).rejects.toThrow("Choose how");
    await go("retail");
  });
});

describe("confirming and paying", () => {
  it("adds up the final total and leaves out what can't be had", async () => {
    const n = await place();
    await confirm(n, { removeCup: true });
    expect(await read(n)).toMatchObject({ status: "AWAITING_PAYMENT", confirmedTotal: 2 * 12000 + 1000 + 500 });
  });
  it("needs a price on every item that's kept", async () => {
    const n = await place(), order = await read(n);
    await expect(confirmOrder(n, { items: order.items.map((i) => ({ id: i.id, quantity: 1, removed: false, finalCents: null, costCents: null, buyWith: "retail" })), shippingCents: 0, taxCents: 0, message: "", requestPayment: true })).rejects.toThrow("Set a price");
    expect((await read(n)).status).toBe("REQUESTED");
  });
  it("moves on only when the whole amount has arrived", async () => {
    const n = await place();
    await expect(recordPayment(n, { method: "Venmo", cents: 100, reference: "" })).rejects.toThrow("Confirm");
    await confirm(n);
    await recordPayment(n, { method: "Venmo", cents: 10000, reference: "" });
    expect((await read(n)).status).toBe("AWAITING_PAYMENT");
    await recordPayment(n, { method: "Zelle", cents: 18000, reference: "" });
    expect((await read(n)).status).toBe("PAYMENT_RECEIVED");
    await expect(confirm(n)).rejects.toThrow("already paid");
  });
  it("can't skip ahead of a confirmed total", async () => {
    const n = await place();
    await expect(setStatus(n, "SHIPPED", { note: "", notify: true })).rejects.toThrow("Confirm");
  });
  it("keeps each person to their own orders", async () => {
    const n = await place();
    await expect(customerCancel(w.eve.id, n)).rejects.toThrow("no longer exists");
    await confirm(n);
    await expect(customerSentPayment(w.eve.id, n, "Venmo")).rejects.toThrow("no longer exists");
    await expect(customerCancel(w.walt.id, n)).rejects.toThrow("already");
    await customerSentPayment(w.walt.id, n, "Venmo"); await customerSentPayment(w.walt.id, n, "Venmo");
    expect((await mails("olive@example.test")).filter((m) => m.subject.includes("paid"))).toHaveLength(1);
  });
  it("counts savings and cost from what was really charged", async () => {
    const n = await place(); await confirm(n, { removeCup: true });
    expect(ledger([await read(n)])).toEqual({ orders: 1, retailCents: 40000, chargedCents: 24000, savedCents: 16000, costCents: 18000, missingCosts: 0 });
  });
});

describe("what stays private", () => {
  it("never puts a program's name, a cost or a private note in front of the customer", async () => {
    expect(JSON.stringify(await productView("coat"))).not.toContain("Secret");
    expect(JSON.stringify(await shop(readShopQuery({})))).not.toContain("Secret");
    const n = await place();
    await addInternalNote(n, "private-note");
    await confirm(n); await recordPayment(n, { method: "Venmo", cents: 28000, reference: "" });
    await setStatus(n, "SHIPPED", { note: "", notify: true, shipment: { carrier: "UPS", trackingNumber: "1Z", url: "" } });
    const sent = (await mails("walt@example.test")).map((m) => m.html + m.text).join();
    expect(sent).toContain("1Z");
    for (const secret of ["Secret Program", "private-note", "90.00"]) expect(sent).not.toContain(secret);
  });
});

describe("email", () => {
  it("keeps what it couldn't send, tries again, and never sends twice", async () => {
    vi.stubEnv("RESEND_API_KEY", "test"); vi.stubEnv("EMAIL_FROM", "PRODEAL <a@example.test>");
    const post = vi.fn().mockResolvedValue(new Response("down", { status: 500 }));
    vi.stubGlobal("fetch", post);
    await place();
    expect(await flushEmail()).toEqual({ sent: 0, failed: 2 });
    expect((await mails()).every((m) => m.status === "FAILED" && m.error.includes("500"))).toBe(true);
    post.mockResolvedValue(new Response("{}", { status: 200 }));
    expect(await flushEmail()).toEqual({ sent: 2, failed: 0 });
    expect(await flushEmail()).toEqual({ sent: 0, failed: 0 });
    const [first] = post.mock.calls[0], keys = post.mock.calls.map(([, o]) => o.headers["idempotency-key"]);
    expect(first).toBe("https://api.resend.com/emails");
    expect(new Set(keys).size).toBe(2);
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });

  it("never holds up an order when email isn't set up, and catches up once it is", async () => {
    vi.stubEnv("RESEND_API_KEY", ""); vi.stubEnv("EMAIL_FROM", "");
    const post = vi.fn().mockImplementation(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", post);
    const n = await place();
    expect(await flushEmail()).toMatchObject({ sent: 0 });
    expect(post).not.toHaveBeenCalled();
    await confirm(n);
    expect((await read(n)).status).toBe("AWAITING_PAYMENT");
    expect((await mails()).every((m) => m.status === "PENDING")).toBe(true);
    const waiting = (await mails()).length;

    vi.stubEnv("RESEND_API_KEY", "mock-key"); vi.stubEnv("EMAIL_FROM", "PRODEAL <orders@example.test>");
    expect(await flushEmail()).toEqual({ sent: waiting, failed: 0 });
    const sent = post.mock.calls.map(([, o]) => ({ auth: o.headers.authorization, ...JSON.parse(o.body) }));
    expect(sent.every((m) => m.auth === "Bearer mock-key" && m.from === "PRODEAL <orders@example.test>")).toBe(true);
    const request = sent.find((m) => m.subject.includes(`Order request #${n}`));
    expect([request.to].flat()).toEqual(["olive@example.test"]);
    for (const line of ["Coat", "Size M", "Cup", "$240.00", "Please"]) expect(request.html).toContain(line);
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });

  it("leaves old notices alone unless asked", async () => {
    vi.stubEnv("RESEND_API_KEY", "mock-key"); vi.stubEnv("EMAIL_FROM", "PRODEAL <orders@example.test>");
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("{}", { status: 200 })));
    await place();
    await db.emailMessage.updateMany({ data: { createdAt: new Date(Date.now() - 10 * 864e5) } });
    expect(await flushEmail()).toEqual({ sent: 0, failed: 0 });
    expect(await flushEmail(true)).toEqual({ sent: 2, failed: 0 });
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });
});

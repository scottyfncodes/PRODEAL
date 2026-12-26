// Walks the customer (phone) and the owner (phone) through a whole order in a real browser.
// Needs a production build and an EMPTY-ABLE test database: everything in it is erased.
//   npm run build && E2E_DATABASE_URL=postgresql://…/prodeal_test npm run e2e
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/prodeal_test";
if (!/_test(\?|$)/.test(DATABASE_URL)) throw new Error("E2E_DATABASE_URL must name a database ending in _test.");
const PORT = Number(process.env.E2E_PORT ?? 3111), BASE = `http://localhost:${PORT}`, SHOTS = process.env.E2E_SHOTS;
const env = { ...process.env, DATABASE_URL, DIRECT_URL: DATABASE_URL, APP_URL: BASE, PORT: String(PORT), RESEND_API_KEY: "", EMAIL_FROM: "", CRON_SECRET: "cron-test" };
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

execFileSync("npx", ["prisma", "migrate", "deploy"], { env, stdio: "pipe" });
const db = new PrismaClient({ datasourceUrl: DATABASE_URL });
await db.$executeRawUnsafe(`TRUNCATE "User", "DiscountSource", "Brand", "Product", "Collection", "Media", "Order", "RateLimit", "PaymentMethod", "Setting", "EmailMessage", "ImportRun" RESTART IDENTITY CASCADE`);
const tsx = (...args) => execFileSync("npx", ["tsx", ...args], { env }).toString().trim();
tsx("scripts/sample-catalog.mts");
const adminLink = tsx("scripts/admin-invite.mts", "owner@example.test", "Olive Owner");

const server = spawn("npx", ["next", "start"], { env, stdio: ["ignore", "ignore", "inherit"], detached: true });
const browser = await chromium.launch();
let passed = 0;
const problems = [];
const ok = (what, cond, extra = "") => { if (cond) { passed++; console.log(`  ok  ${what}`); } else { problems.push(what); console.log(`FAIL  ${what} ${extra}`); } };

async function person(name) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/404|favicon/.test(m.text())) problems.push(`${name} console: ${m.text().slice(0, 240)}`); });
  let n = 0;
  return {
    page, ctx,
    go: async (path) => { const r = await page.goto(BASE + path); return r.status(); },
    sees: async (text, what = `${name} sees "${text}"`) => ok(what, await page.getByText(text).first().waitFor({ timeout: 7000 }).then(() => true, () => false), page.url()),
    shot: async (label) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${String(++n).padStart(2, "0")}-${label}.png` }); },
    fits: async (where) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(`${where} fits the screen`, over <= 0, `${over}px too wide`); },
  };
}

try {
  for (let i = 0; ; i++) { if (await fetch(`${BASE}/login`).then((r) => r.ok, () => false)) break; if (i > 60) throw new Error("server did not start"); await new Promise((r) => setTimeout(r, 250)); }

  console.log("\nLocked door");
  const anon = await fetch(`${BASE}/shop`, { redirect: "manual" });
  ok("strangers are sent to sign in", anon.status === 307 && anon.headers.get("location").includes("/login?next=%2Fshop"));
  const fake = await fetch(`${BASE}/shop`, { redirect: "manual", headers: { cookie: "__Host-prodeal=made-up" } });
  ok("a made-up cookie shows nothing", !(await fake.text()).includes("Sample"));
  ok("photos are private", (await fetch(`${BASE}/media/x`, { headers: { cookie: "__Host-prodeal=made-up" } })).status === 404);
  ok("never indexed", (await fetch(`${BASE}/login`)).headers.get("x-robots-tag").includes("noindex") && (await (await fetch(`${BASE}/robots.txt`)).text()).includes("Disallow: /"));
  ok("cron needs its secret", (await fetch(`${BASE}/api/cron/email`)).status === 404 && (await fetch(`${BASE}/api/cron/email`, { headers: { authorization: "Bearer cron-test" } })).status === 200);

  console.log("\nOwner sets up");
  const owner = await person("owner"), o = owner.page;
  await o.goto(adminLink);
  await owner.shot("welcome");
  await o.getByLabel("Password").fill("a-long-owner-password");
  await o.getByRole("button", { name: "Open the shop" }).click();
  await o.waitForURL(`${BASE}/`);
  ok("the link signs the owner in", true);
  await owner.go(new URL(adminLink).pathname);
  await owner.sees("This link has run out", "the link works once");
  await owner.go("/admin");
  await owner.sees("Before you share it");
  await owner.shot("today-empty"); await owner.fits("the dashboard");
  await owner.go("/admin/settings");
  await o.locator("summary", { hasText: "Venmo" }).click();
  await o.getByLabel("Accept Venmo").check(); await o.getByLabel("Your Venmo").fill("@olive-owner");
  await o.locator("summary", { hasText: "Zelle" }).click();
  await o.getByLabel("Accept Zelle").check(); await o.getByLabel("Your Zelle").fill("owner@example.test");
  await o.getByRole("button", { name: "Save payment details" }).click();
  await owner.sees("Payment details saved.");
  await owner.shot("settings");
  await owner.go("/admin/people");
  await o.getByLabel("Name").fill("Walt Tester"); await o.getByLabel("Email").fill("walt@example.test");
  await o.getByRole("button", { name: "Invite" }).click();
  const link = await o.locator(".linkbox code").innerText();
  ok("inviting gives a link to share", link.startsWith(`${BASE}/welcome/`));
  await owner.shot("invited");

  console.log("\nCustomer shops");
  const walt = await person("walt"), w = walt.page;
  await w.goto(link);
  await walt.sees("Welcome, Walt");
  await w.getByLabel("Password").fill("short");
  await w.getByRole("button", { name: "Open the shop" }).click();
  ok("a short password is refused", w.url().includes("/welcome/"));
  await w.getByLabel("Password").fill("walts-long-password");
  await w.getByRole("button", { name: "Open the shop" }).click();
  await w.waitForURL(`${BASE}/`);
  await walt.sees("Your own private outfitter, Walt.");
  await walt.shot("home"); await walt.fits("home");
  ok("the dashboard is closed to customers", (await walt.go("/admin")) === 404 && (await walt.go("/admin/orders")) === 404);
  await walt.go("/shop");
  await w.getByPlaceholder("Search products and brands").fill("boot");
  await w.keyboard.press("Enter");
  await walt.sees("2 items", "search finds the two boots");
  await w.goto(`${BASE}/shop`);
  await w.getByRole("button", { name: "Filter" }).click();
  await w.locator("dialog").getByLabel("Camping").check();
  await walt.shot("filters");
  await w.getByRole("button", { name: "Show results" }).click();
  await w.waitForURL(/category=camping/);
  await walt.sees("5 items", "filtering narrows the shop");
  await walt.fits("the shop");
  await walt.go("/p/sample-trail-lakeside-snow-boot");
  ok("no program names reach the customer", !(await w.content()).includes("Sample program"));
  await w.getByRole("button", { name: "Add to cart" }).click();
  await walt.sees("Choose a size first.");
  ok("a sold out size can't be chosen", await w.getByRole("radio", { name: "13", exact: true }).isDisabled());
  await w.getByRole("radio", { name: "10.5", exact: true }).check();
  await w.getByRole("button", { name: "Add to cart" }).click();
  await walt.sees("Added to your cart");
  await walt.shot("product"); await walt.fits("a product");
  await walt.go("/p/sample-alpine-summit-knit-beanie");
  await walt.sees("estimated", "an estimate says so");
  await w.getByRole("radio", { name: "Pine", exact: true }).check();
  await w.getByRole("button", { name: "Add to cart" }).click();
  await walt.sees("Added to your cart");
  await w.getByRole("button", { name: "Save Summit Knit Beanie" }).first().click();
  await w.waitForTimeout(500);
  await walt.go("/saved");
  await walt.sees("Summit Knit Beanie", "saving works");
  await w.getByLabel("List for Summit Knit Beanie").selectOption("+");
  await w.getByPlaceholder("List name").fill("Birthday");
  await w.getByRole("button", { name: "Add", exact: true }).click();
  await w.getByRole("heading", { name: "Birthday" }).waitFor();
  ok("saved items can be sorted into lists", true);
  await walt.shot("saved"); await walt.fits("saved");
  await walt.go("/cart");
  await w.getByRole("button", { name: "One more" }).last().click();
  await walt.sees("$163.40", "cart: 113.00 + 2 x 25.20 = 163.40");
  await walt.shot("cart"); await walt.fits("the cart");
  await w.getByRole("link", { name: "Continue" }).click();
  await w.getByLabel("Anything to add?").fill("Tan is fine <b>if</b> they have it");
  await walt.sees("nothing is charged", "checkout says nothing is charged");
  await walt.shot("checkout"); await walt.fits("checkout");
  await w.getByRole("button", { name: "Send order request" }).click();
  await w.waitForURL(/\/orders\/1/);
  await walt.sees("Your request is in");
  await walt.shot("order"); await walt.fits("an order");
  let mail = await db.emailMessage.findMany({ orderBy: { createdAt: "asc" } });
  ok("the owner and the customer are each written to", mail.some((m) => m.to === "owner@example.test" && m.subject.includes("Order request #1 from Walt")) && mail.some((m) => m.to === "walt@example.test"));
  const ownerMail = mail.find((m) => m.to === "owner@example.test");
  ok("the order email is itemized", ["Lakeside Snow Boot", "Size 10.5", "$113.00", "Qty 2", "via Sample program", "$163.40"].every((t) => ownerMail.html.includes(t)));
  ok("notes can't inject HTML into email", ownerMail.html.includes("&lt;b&gt;if&lt;/b&gt;"));
  ok("the customer's email names no program", !mail.find((m) => m.to === "walt@example.test").html.includes("Sample program"));
  await walt.go("/request?url=" + encodeURIComponent("https://www.example.com/p/mens-granite-fleece-vest-NF0A3C8D"));
  ok("the name is read from the link", (await w.getByLabel("What is it?").inputValue()) === "Mens Granite Fleece Vest");
  await w.getByLabel("Size").fill("L"); await w.getByLabel("Retail price").fill("120");
  await w.getByRole("button", { name: "Send request" }).click();
  await walt.sees("Being looked into");
  await walt.shot("request"); await walt.fits("requests");

  console.log("\nOwner confirms");
  await owner.go("/admin");
  await owner.sees("Order #1 from Walt Tester");
  await owner.shot("today");
  await o.getByText("Order #1 from Walt Tester").click();
  await o.waitForURL(/orders\/1/);
  await o.getByLabel("Price each").nth(1).fill("24");
  await o.getByLabel("Your cost").first().fill("113"); await o.getByLabel("Your cost").nth(1).fill("24");
  await o.getByLabel("Shipping").fill("9.95"); await o.getByLabel("Tax").fill("8.12");
  await owner.sees("$179.07", "live total: 113 + 48 + 9.95 + 8.12 = 179.07");
  await owner.shot("confirm"); await owner.fits("confirming an order");
  await db.discountSource.updateMany({ data: { recipientPolicy: "UNREVIEWED", restrictions: "Friends and family rules not checked." } });
  await o.getByRole("button", { name: "Confirm and ask for payment" }).click();
  await owner.sees("rules on buying for someone else first", "no payment is asked for while a program's rules are unread");
  await owner.go("/admin/orders/1");
  await owner.sees("You can’t buy this yet"); await owner.sees("Friends and family rules not checked.");
  await owner.shot("blocked"); await owner.fits("an order its program doesn't allow yet");
  await db.discountSource.updateMany({ data: { recipientPolicy: "ALLOWED", restrictions: null } });
  await owner.go("/admin/orders/1");
  await o.getByLabel("Price each").nth(1).fill("24");
  await o.getByLabel("Your cost").first().fill("113"); await o.getByLabel("Your cost").nth(1).fill("24");
  await o.getByLabel("Shipping").fill("9.95"); await o.getByLabel("Tax").fill("8.12");
  await o.getByRole("button", { name: "Confirm and ask for payment" }).click();
  await o.getByRole("heading", { name: "Payment" }).waitFor();
  ok("confirming asks for payment", true);
  await walt.go("/");
  await walt.sees("Order #1 is confirmed at $179.07", "home points to the payment");
  await walt.go("/orders/1");
  ok("Venmo opens with the exact amount", (await w.getByRole("link", { name: "Open Venmo" }).getAttribute("href")) === "https://venmo.com/olive-owner?txn=pay&amount=179.07&note=PRODEAL%20%231");
  await walt.shot("pay"); await walt.fits("paying");
  await w.getByLabel("Paid already? Say how").selectOption("Venmo");
  await w.getByRole("button", { name: "I've sent it" }).click();
  await walt.sees("You sent payment by Venmo");
  await owner.go("/admin/orders/1");
  await owner.sees("says they sent it by Venmo");
  await o.getByRole("button", { name: "Record payment" }).click();
  await o.getByRole("button", { name: "Mark ordered" }).click();
  await o.getByLabel("Carrier").fill("UPS"); await o.getByLabel("Tracking number").fill("1Z999"); await o.getByLabel("Tracking link").fill("https://www.ups.com/track?tracknum=1Z999");
  await owner.shot("tracking");
  await o.getByRole("button", { name: "Mark shipped" }).click();
  await o.getByRole("button", { name: "Mark delivered" }).waitFor();
  await walt.go("/orders/1");
  await walt.sees("On its way to you."); await walt.sees("1Z999");
  await walt.shot("shipped");
  await o.getByRole("button", { name: "Mark delivered" }).click();
  await o.locator(".head .status", { hasText: "Delivered" }).waitFor();
  await owner.shot("delivered"); await owner.fits("a finished order");
  mail = await db.emailMessage.findMany({ where: { to: "walt@example.test" }, orderBy: { createdAt: "asc" } });
  const subjects = mail.map((m) => m.subject);
  ok("one email for every step", ["We have your request", "ready for payment", "is paid", "has been ordered", "has shipped", "was delivered"].every((s) => subjects.filter((x) => x.includes(s)).length === 1), subjects.join(" | "));
  ok("the shipping email carries the tracking", mail.find((m) => m.subject.includes("shipped")).text.includes("1Z999"));

  console.log("\nOwner stocks the shop");
  await owner.go("/admin/requests");
  await owner.shot("requests"); await owner.fits("the requests list");
  await o.getByRole("link", { name: "Add it to the shop" }).click();
  await owner.sees("Walt Tester asked for this");
  await o.getByLabel("Brand", { exact: true }).fill("Granite Test Co");
  await o.getByLabel("Your set price").fill("66");
  await o.locator('input[type="file"]').setInputFiles("public/sample/rain-shell.webp");
  await o.getByAltText("Photo 1").waitFor();
  await owner.shot("add-product"); await owner.fits("adding a product");
  await o.getByRole("button", { name: "Add product" }).click();
  await o.waitForURL(/saved=1/);
  await owner.sees("$66, confirmed", "a set price is confirmed");
  await walt.go("/request");
  await w.getByRole("link", { name: "See your price" }).click();
  await walt.sees("You save $54 (45%)");
  ok("the uploaded photo shows", await w.locator(".gallery img").evaluate(async (i) => { await i.decode(); return i.naturalWidth > 0; }));
  await walt.shot("requested-product");
  ok("the customer hears it's in the shop", (await db.emailMessage.count({ where: { to: "walt@example.test", subject: { contains: "is in the shop" } } })) === 1);
  const src = await w.locator(".gallery img").getAttribute("src");
  ok("an uploaded photo is hidden from strangers", !(await fetch(BASE + src, { redirect: "manual" })).ok);

  await owner.go("/admin/sources/new");
  await o.getByLabel("Name").fill("Test Program"); await o.getByLabel("Usual % off").fill("40");
  await o.getByRole("button", { name: "Add program" }).click();
  await o.waitForURL(/saved=1/);
  await owner.shot("program"); await owner.fits("a program");
  await owner.go("/admin/import");
  await o.getByLabel("Which program is it from?").selectOption({ label: "Test Program" });
  await o.getByLabel("Or paste it here").fill("Alpha Test\nBeta Test\nGranite Test Co.\nAlpha test");
  await o.getByRole("button", { name: "Check the list" }).click();
  await owner.sees("3 brands ready.", "the preview catches the duplicate");
  await owner.shot("import"); await owner.fits("importing");
  await o.getByRole("button", { name: "Import 3" }).click();
  await owner.sees("2 new brands, 0 updated", "a brand already on file isn't doubled");
  await walt.go("/brands");
  await walt.sees("Beta Test"); await walt.shot("brands"); await walt.fits("brands");
  for (const path of ["products", "brands", "sources", "collections", "categories", "people", "more", "orders?show=all", "settings", "collections/new", "brands/new", "products/new"]) { ok(`/admin/${path} loads`, (await owner.go(`/admin/${path}`)) === 200); await owner.fits(`/admin/${path}`); await owner.shot(path.replace(/\W+/g, "-")); }

  console.log("\nKeeping people apart");
  const eve = await db.user.create({ data: { name: "Eve Other", email: "eve@example.test" } });
  const evePerson = await person("eve");
  await owner.go("/admin/people");
  await o.locator("summary", { hasText: "Eve Other" }).click();
  await o.getByRole("button", { name: "New sign-in link" }).locator("visible=true").click();
  await evePerson.page.goto(await o.locator(".linkbox code").innerText());
  await evePerson.page.getByLabel("Password").fill("eves-long-password"); await evePerson.page.getByRole("button", { name: "Open the shop" }).click();
  await evePerson.page.waitForURL(`${BASE}/`);
  // The status is already sent by the time a streamed page finds nothing, so what counts is every byte that arrived.
  const evesView = await (await evePerson.page.request.get(`${BASE}/orders/1`)).text();
  await evePerson.go("/orders/1");
  await evePerson.sees("Off the trail", "one customer can't open another's order");
  ok("and nothing of it is sent", !/Lakeside|179\.07|1Z999|olive-owner|Walt/.test(evesView), evesView.match(/.{60}(Lakeside|179\.07|1Z999|olive-owner|Walt).{60}/)?.[0]);
  await owner.go("/admin/people");
  o.on("dialog", (d) => d.accept());
  await o.locator("summary", { hasText: "Eve Other" }).click();
  await o.getByRole("button", { name: "Turn off access" }).locator("visible=true").click();
  await owner.sees("signed out everywhere");
  await evePerson.go("/shop");
  ok("turning off access signs them out", evePerson.page.url().includes("/login"));
  await evePerson.page.getByLabel("Email").fill("eve@example.test"); await evePerson.page.getByLabel("Password").fill("eves-long-password"); await evePerson.page.getByRole("button", { name: "Sign in" }).click();
  await evePerson.sees("don't match", "and they can't sign back in");
  void eve;

  await owner.go("/admin/settings");
  await o.getByRole("button", { name: "Remove the samples" }).click();
  await owner.sees("13 sample items removed.");
  await walt.go("/"); await walt.shot("home-real"); await walt.fits("home with no samples");
  await walt.go("/orders/1"); await walt.sees("Lakeside Snow Boot", "an old order keeps its items after the product is gone");
  await walt.go("/account");
  await w.getByRole("button", { name: "Sign out" }).click(); await w.waitForURL(/login/);
  await walt.shot("login");
  ok("signing out works", true);
} catch (error) {
  problems.push(error.message);
  for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) { console.log("at", p.url()); if (SHOTS) await p.screenshot({ path: `${SHOTS}/crash-${i}.png` }); }
} finally {
  await browser.close();
  process.kill(-server.pid);
  await db.$disconnect();
}
console.log(`\n${passed} passed, ${problems.length} problems`);
for (const p of problems) console.log(`- ${p}`);
process.exit(problems.length ? 1 : 0);

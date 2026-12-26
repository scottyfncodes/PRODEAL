// Walks the owner and the person asking (both on phones) through a whole request in a real browser.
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
await db.$executeRawUnsafe(`TRUNCATE "User", "Program", "Brand", "Media", "GearRequest", "RateLimit", "Setting", "EmailMessage" RESTART IDENTITY CASCADE`);
const adminLink = execFileSync("npx", ["tsx", "scripts/admin-invite.mts", "owner@example.test", "Olive Owner"], { env }).toString().trim();

// Made-up brands from two made-up programs, as they are before the owner has checked any.
const [club, staff] = await Promise.all(["Pine Pro Club", "Staff Shop"].map((name) => db.program.create({ data: { name, websiteUrl: `https://${name.toLowerCase().replaceAll(" ", "-")}.example/`, notes: "Five of any one item a year." } })));
const NAMES = [["North Ridge", ["apparel", "hiking"], 4000], ["Alder & Oak", ["camping", "hiking"], 5000, ["tents", "sleeping bags", "backpacks"]], ["Halyard", ["water"], 3000], ["Cairn", ["footwear", "hiking"], 4000, ["hiking boots", "trail running shoes"]], ["Tamarack Outfitting Supply", ["camping", "hiking"], null], ["Sola", ["apparel"], 2500], ["Fjordheim", ["snow", "apparel"], 4500], ["Bivvy", ["camping"], null], ["Kestrel Optics", ["hunting"], 3500], ["Longspoke", ["cycling"], 3000], ["Basecamp Provisions", ["camping", "travel"], 4000], ["Zephyr", ["travel"], 2000]];
for (const [i, [name, categories, minBps, keywords]] of NAMES.entries()) {
  const slug = name.toLowerCase().replace(/[^a-z]+/g, "-");
  await db.brand.create({ data: { name, slug, matchKey: slug.replaceAll("-", ""), categories, keywords, minBps, programId: (i % 4 ? club : staff).id, websiteUrl: i === 4 ? null : `https://${slug}.example/` } });
}

// A logo the daily job found earlier.
const picture = await db.media.create({ data: { mime: "image/svg+xml", width: 600, height: 300, bytes: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><path d="M100 220 250 60l70 80 40-40 140 120z" fill="#23384d"/><circle cx="430" cy="80" r="26" fill="#c2562d"/></svg>`) } });
await db.brand.update({ where: { slug: "north-ridge" }, data: { logoUrl: `/media/${picture.id}` } });

const server = spawn("npx", ["next", "start"], { env, stdio: ["ignore", "ignore", "inherit"], detached: true });
const browser = await chromium.launch();
let passed = 0;
const problems = [];
const ok = (what, cond, extra = "") => { if (cond) { passed++; console.log(`  ok  ${what}`); } else { problems.push(what); console.log(`FAIL  ${what} ${extra}`); } };

async function person(name, device = devices["iPhone 13"]) {
  const ctx = await browser.newContext(device), page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/404|favicon|ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(`${name} console: ${m.text().slice(0, 240)}`); });
  let n = 0;
  return {
    page, ctx,
    go: async (path) => (await page.goto(BASE + path)).status(),
    sees: async (text, what = `${name} sees "${text}"`) => ok(what, await page.getByText(text).first().waitFor({ timeout: 7000 }).then(() => true, () => false), page.url()),
    shot: async (label, full) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${String(++n).padStart(2, "0")}-${label}.png`, fullPage: Boolean(full) }); },
    fits: async (where) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(`${where} fits the screen`, over <= 0, `${over}px too wide`); },
  };
}
const body = async (locator) => decodeURIComponent((await locator.getAttribute("href")).split("body=")[1]);
const button = (page, name) => page.getByRole("button", { name, exact: true });

try {
  for (let i = 0; ; i++) { if (await fetch(`${BASE}/login`).then((r) => r.ok, () => false)) break; if (i > 60) throw new Error("server did not start"); await new Promise((r) => setTimeout(r, 250)); }

  console.log("\nLocked door");
  const anon = await fetch(`${BASE}/requests/1`, { redirect: "manual" });
  ok("strangers are sent to sign in", anon.status === 307 && anon.headers.get("location").includes("/login?next=%2Frequests%2F1"));
  const fake = await fetch(`${BASE}/`, { redirect: "manual", headers: { cookie: "__Host-prodeal=made-up" } });
  ok("a made-up cookie shows nothing", !(await fake.text()).includes("North Ridge"));
  ok("logos are private", (await fetch(`${BASE}/media/x`, { headers: { cookie: "__Host-prodeal=made-up" } })).status === 404);
  ok("never indexed", (await fetch(`${BASE}/login`)).headers.get("x-robots-tag").includes("noindex") && (await (await fetch(`${BASE}/robots.txt`)).text()).includes("Disallow: /"));
  ok("cron needs its secret", (await fetch(`${BASE}/api/cron/daily`)).status === 404 && (await fetch(`${BASE}/api/cron/daily`, { headers: { authorization: "Bearer cron-test" } })).status === 200);
  const moved = await Promise.all(["/shop", "/p/old-boot", "/cart", "/brands", "/admin/orders/4"].map((p) => fetch(BASE + p, { redirect: "manual" }).then((r) => r.headers.get("location"))));
  ok("old shop addresses still lead somewhere", moved.slice(0, 4).every((l) => l === "/") && moved[4].includes("/login"), moved.join());

  console.log("\nThe owner sets up");
  const owner = await person("owner"), o = owner.page;
  await o.goto(adminLink);
  await o.getByLabel("Password").fill("a-long-owner-password");
  await button(o, "Open PRODEAL").click();
  await o.waitForURL(`${BASE}/`);
  await owner.sees("No brands are live yet", "nothing is shown before it's confirmed");
  await owner.shot("home-empty", true);
  await owner.go(new URL(adminLink).pathname);
  await owner.sees("This link has run out", "the link works once");
  await owner.go("/admin");
  await owner.sees("Before you share it");
  await owner.shot("dashboard-empty", true); await owner.fits("the dashboard");
  await owner.go("/admin/brands");
  const fold = (name) => o.locator("details", { hasText: name });
  ok("every brand can be ticked at once, with nothing to answer first", (await o.locator(".checklist").count()) === 2 && (await o.locator("input[type=radio]").count()) === 0);
  await owner.shot("brands-start", true); await owner.fits("the list to start with");
  // Staff Shop: every one of its brands at once, with one discount for all but one.
  const shop = fold("Staff Shop"), club2 = fold("Pine Pro Club");
  if ((await shop.getAttribute("open")) === null) await shop.locator("summary").click();
  await shop.getByLabel("Tick them all").check();
  await shop.getByLabel("Percent off for every ticked brand").fill("40"); await button(shop, "Use for all ticked").click();
  await shop.getByLabel("Tamarack Outfitting Supply, percent off").fill("");
  await o.getByLabel("Search brands").fill("tam"); await o.getByLabel("Search brands").fill("");
  await owner.shot("brands-ticked"); await owner.fits("the list to confirm");
  await button(shop, "Confirm 3 brands").click();
  await button(o, "Live 3").waitFor();
  // Six from the other program.
  await owner.go("/admin/brands"); await o.locator(".tabline button", { hasText: "To confirm" }).click();
  if ((await club2.getAttribute("open")) === null) await club2.locator("summary").click();
  for (const name of ["Alder & Oak", "Halyard", "Cairn", "Sola", "Fjordheim", "Basecamp Provisions"]) await club2.getByRole("checkbox", { name, exact: true }).check();
  await club2.getByLabel("Alder & Oak, percent off").fill("50"); await club2.getByLabel("Alder & Oak, up to").fill("30");
  await club2.getByLabel("Halyard, percent off").fill("150");
  await owner.shot("brands-second");
  await button(club2, "Confirm 6 brands").click();
  await owner.sees("Halyard. Discount", "a slip in one discount says whose, and saves nothing");
  ok("and the ticks are kept", (await club2.locator(".tick input:checked").count()) === 6);
  await club2.getByLabel("Halyard, percent off").fill("30");
  await button(club2, "Confirm 6 brands").click();
  await button(o, "Live 9").waitFor();
  await button(o, "Live 9").click();
  await owner.sees("30 to 50% off", "a range typed backwards is put right");
  ok("without a discount it's price on request", (await o.locator("li", { hasText: "Tamarack" }).innerText()).includes("Price on request"));
  await owner.shot("brands-live");

  await owner.go("/admin/brands");
  await button(o, "Live 9").click();
  await o.getByRole("link", { name: "North Ridge" }).click();
  await o.waitForURL(/brands\/c/);
  ok("nobody is asked for a logo", (await o.locator("input[type=file], a[href*=logos]").count()) === 0);
  await o.getByLabel("What the discount leaves out").fill("Sale items and new releases.");
  await o.getByLabel("Limits on buying").fill("Two of each item a year.");
  await o.getByLabel("What to find them by").fill("Rain jackets, backpacks,  Backpack,\nhiking pants");
  await o.getByLabel("A line about them").fill("Shells and layers for wet, windy ridgelines.");
  await owner.shot("brand", true); await owner.fits("the brand form");
  await button(o, "Save").click();
  await owner.sees("Saved, and live in the directory.");
  ok("what to find it by is kept, tidied", (await db.brand.findUnique({ where: { slug: "north-ridge" } })).keywords.join() === "Rain jackets,backpacks,hiking pants");
  ok("saving a brand leaves its logo alone", (await db.brand.findUnique({ where: { slug: "north-ridge" } })).logoUrl === `/media/${picture.id}`);
  await owner.go("/admin/settings");
  await o.getByLabel("Your phone number").fill("(555) 010-2030");
  await o.getByLabel("How to pay you").fill("Venmo @olive-owner, or a check is fine.");
  await button(o, "Save").click();
  await owner.sees("Saved.");
  await owner.shot("settings", true);
  await owner.go("/admin/people");
  await o.getByLabel("Name").fill("Walt Tester"); await o.getByLabel("Email").fill("walt@example.test");
  await button(o, "Invite").click();
  const link = await o.locator(".linkbox code").innerText();
  ok("inviting gives a link to text", (await body(o.getByRole("link", { name: "Text it" }))).endsWith(link));
  await owner.shot("invited", true);

  console.log("\nWalt looks around");
  const walt = await person("walt"), w = walt.page;
  await w.goto(link);
  await walt.sees("Welcome, Walt"); await walt.shot("welcome");
  await w.getByLabel("Password").fill("short");
  await button(w, "Open PRODEAL").click();
  ok("a short password is refused", w.url().includes("/welcome/"));
  await w.getByLabel("Password").fill("walts-long-password");
  await button(w, "Open PRODEAL").click();
  await w.waitForURL(`${BASE}/`);
  await walt.sees("9 brands");
  await walt.shot("home"); await walt.shot("home-full", true); await walt.fits("home");
  ok("brands nobody confirmed aren't there", !/Longspoke|Bivvy|Zephyr/.test(await w.content()));
  ok("and the programs are never named", !/Pine Pro|Staff Shop/.test(await w.content()));
  ok("the dashboard is closed to him", (await walt.go("/admin")) === 404 && (await walt.go("/admin/requests/1")) === 404 && (await walt.go("/admin/brands")) === 404);
  await walt.go("/");
  await w.getByLabel("Search brands").fill("fjord");
  await walt.sees("1 of 9 brands", "search finds one as he types");
  await w.getByLabel("Search brands").fill("");
  const listed = async () => (await w.locator(".card-link").allInnerTexts()).join();
  for (const q of ["rucksacks", "Hiking packs", "a backpack for hiking"]) {
    await w.getByLabel("Search brands").fill(q);
    await walt.sees("2 of 9 brands", `"${q}" finds who makes them`);
    ok("best match first", (await listed()) === "Alder & Oak,North Ridge" || (await listed()) === "North Ridge,Alder & Oak", await listed());
  }
  await walt.shot("search"); await walt.fits("a search");
  await w.route("**/*.js*", async (r) => { await new Promise((done) => setTimeout(done, 600)); await r.continue(); });
  await w.goto(BASE, { waitUntil: "commit" }); await w.getByLabel("Search brands").fill("rucksacks");
  await walt.sees("2 of 9 brands", "words typed before the page is ready still count"); await w.unroute("**/*.js*");
  await w.getByLabel("Search brands").fill("espresso");
  await walt.sees("No brand here matches that.", "a search never makes a brand up"); await walt.shot("search-nothing");
  await button(w, "Show every brand").click();
  await button(w, "Hiking").click();
  await walt.sees("4 of 9 brands", "a category narrows it");
  await button(w, "Backpacks").click();
  await walt.sees("2 of 9 brands", "and what they make narrows it again, without typing");
  await walt.shot("kinds"); await walt.fits("the filters");
  await w.getByRole("link", { name: "Alder & Oak" }).click(); await w.waitForURL(/brands\/alder/); await w.goBack();
  await walt.sees("2 of 9 brands", "going back keeps both");
  ok("with what he picked in sight", await button(w, "Hiking").evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }));
  await button(w, "Backpacks").click();
  await walt.sees("4 of 9 brands", "and it comes off with another tap");
  await w.getByRole("button", { name: "Keep Cairn in favorites" }).click();
  await w.getByRole("link", { name: "North Ridge" }).click();
  await w.waitForURL(/brands\/north-ridge/);
  await w.goBack();
  await walt.sees("4 of 9 brands", "going back lands where he was");
  await button(w, "Hiking").click();
  await button(w, "Favorites").click();
  await walt.sees("1 of 9 brands", "favorites are kept");
  await walt.shot("favorites");
  await walt.go("/");
  const top = (p) => p.evaluate(() => Math.round(window.scrollY)), back = (p) => p.getByRole("link", { name: "Back to brands" });
  const returns = async (what, p, rows, meanwhile) => {
    await p.waitForLoadState("networkidle"); await rows.last().scrollIntoViewIfNeeded(); await p.waitForTimeout(150);
    const left = await top(p); await rows.last().click(); await back(p).waitFor(); await meanwhile?.();
    await back(p).click(); await rows.last().waitFor(); await p.waitForTimeout(500);
    ok(what, left > 100 && Math.abs((await top(p)) - left) < 3, `${left} became ${await top(p)}`);
  };
  await returns("the back button lands where he had scrolled to", w, w.locator(".card-link"));
  await returns("even after keeping a favorite", w, w.locator(".card-link"), async () => { const heart = w.locator(".mast .save"); await heart.click(); await w.waitForTimeout(400); await heart.click(); await w.waitForTimeout(400); });
  await returns("or loading the page again", w, w.locator(".card-link"), () => w.reload({ waitUntil: "networkidle" }));
  await walt.go("/brands/north-ridge"); await w.evaluate(() => sessionStorage.clear()); await back(w).click(); await w.waitForURL(`${BASE}/`);
  ok("opened from a link, it leads to the directory", (await top(w)) === 0);
  await walt.go("/brands/north-ridge");
  ok("he isn't told which pro deal site it's on", !/Pro deal site|Pine Pro|Staff Shop|staff-shop/.test(await w.content()));
  await owner.go("/brands/north-ridge");
  ok("the owner is, with a way there", (await o.getByRole("link", { name: "Staff Shop" }).getAttribute("href")) === "https://staff-shop.example/");
  await owner.shot("brand-in-directory", true); await owner.fits("a brand's page for the owner");
  await owner.go("/admin/brands"); await button(o, "Live 9").click(); await returns("the owner's list keeps its place too", o, o.locator(".rows .row"));
  ok("and its tab", new URL(o.url()).searchParams.get("tab") === "live");
  ok("the brand's own site is one tap away", (await w.getByRole("link", { name: "Browse north-ridge.example" }).getAttribute("href")) === "https://north-ridge.example/");
  await walt.sees("Sale items and new releases."); await walt.sees("Two of each item a year.");
  await walt.shot("brand", true); await walt.fits("a brand's page");
  await walt.go("/brands/tamarack-outfitting-supply"); await walt.sees("Price on request", "a brand with no confirmed discount never shows a number"); await walt.shot("brand-on-request", true);
  await walt.go("/brands/zephyr"); await walt.sees("Off the trail", "a brand that isn't confirmed has no page");
  await walt.go("/brands/cairn"); await walt.shot("brand-no-logo", true);

  console.log("\nWalt asks");
  await walt.go("/request");
  await walt.shot("request-empty", true); await walt.fits("the request form");
  const brandField = w.getByLabel("Brand", { exact: true });
  await brandField.pressSequentially("ca");
  ok("a few letters find the brand", (await w.getByRole("option").allInnerTexts()).join("|").replace(/\s+/g, " ").startsWith("Cairn 40% off"), (await w.getByRole("option").allInnerTexts()).join("|"));
  await walt.shot("request-brand");
  await w.getByRole("option", { name: /Cairn/ }).tap();
  ok("a tap fills it in and puts the list away", (await brandField.inputValue()) === "Cairn" && (await w.getByRole("option").count()) === 0);
  ok("with its site one tap away", (await w.getByRole("link", { name: "Browse cairn.example" }).getAttribute("href")) === "https://cairn.example/");
  await brandField.fill("oak"); await brandField.press("ArrowDown"); await brandField.press("Enter");
  ok("the keyboard works too", (await brandField.inputValue()) === "Alder & Oak" && w.url().endsWith("/request"));
  await brandField.fill("tamarack outfitting supply"); await w.getByLabel("Product name").focus();
  ok("a link is asked for only when there's a site to find it on", (await w.getByLabel("Link to the product").getAttribute("required")) === null);
  await brandField.fill("");
  await w.getByLabel("Link to the product").fill("https://shop.north-ridge.example/p/ridgeline-rain-shell");
  ok("the link fills in the brand and the name", (await w.getByLabel("Brand", { exact: true }).inputValue()) === "North Ridge" && (await w.getByLabel("Product name").inputValue()) === "Ridgeline Rain Shell");
  await w.getByLabel("Size").fill("Large"); await w.getByLabel("Color").fill("Moss");
  await w.getByLabel("Listed price, each").fill("280");
  await walt.sees("About $168", "the estimate is worked out as he types");
  await w.getByLabel("Notes, if any").fill("Black if there's no moss.");
  await walt.shot("request-filled", true);
  await walt.ctx.setOffline(true);
  await button(w, "Send request").click();
  await walt.sees("Everything you typed is still here", "losing signal loses nothing");
  ok("the fields are as he left them", (await w.getByLabel("Size").inputValue()) === "Large");
  await walt.ctx.setOffline(false);
  await button(w, "Send request").dblclick();
  await w.waitForURL(/requests\/1\?sent=1/);
  await walt.sees("Your request is in");
  ok("two taps make one request", (await db.gearRequest.count()) === 1);
  const text = w.getByRole("link", { name: "Text", exact: true });
  ok("the text is addressed to the owner", (await text.getAttribute("href")).startsWith("sms:5550102030?&body="));
  const words = await body(text);
  ok("and already written", ["North Ridge Ridgeline Rain Shell", "Size Large, Moss, Qty 1", "$280.00", "https://shop.north-ridge.example/p/ridgeline-rain-shell", "Black if there's no moss.", `${BASE}/admin/requests/1`].every((x) => words.includes(x)), words);
  ok("the email says the same", (await body(w.getByRole("link", { name: "Email", exact: true }))) === words);
  ok("his request never names a pro deal site", !/Pro deal site|Pine Pro|Staff Shop|staff-shop/.test((await w.content()) + words));
  await walt.shot("sent"); await walt.shot("sent-full", true); await walt.fits("a request");
  await walt.go(`/request?text=${encodeURIComponent("Look at this https://elsewhere.example/p/old-camp-stove")}&title=Old%20Camp%20Stove`);
  ok("a page shared from the phone is filled in", (await w.getByLabel("Product name").inputValue()) === "Old Camp Stove" && (await w.getByLabel("Link to the product").inputValue()).includes("elsewhere.example"));
  await w.getByLabel("Brand", { exact: true }).fill("Elsewhere"); await w.getByLabel("Product name").focus();
  await walt.sees("Not in the directory, and that’s fine", "a brand that isn't listed can still be asked for");
  await button(w, "Send request").click();
  await w.waitForURL(/requests\/2/);

  console.log("\nThe owner answers");
  await owner.go("/");
  await owner.sees("2 gear requests need you", "the owner sees it from any page");
  await owner.shot("home-pending");
  await o.getByRole("link", { name: /2 gear requests need you/ }).click();
  await owner.sees("2 need you");
  ok("and on the tab", (await o.locator(".tabs .count").innerText()).includes("2"));
  ok("each says which pro deal site it's on", (await o.locator(".request-row", { hasText: "Ridgeline" }).innerText()).includes("Staff Shop"));
  await owner.shot("dashboard"); await owner.fits("the dashboard with requests");
  await o.getByRole("link", { name: /Ridgeline Rain Shell/ }).click();
  await o.waitForURL(/admin\/requests\/1/);
  ok("and so does the request, with a way there", (await o.locator(".specs").getByRole("link", { name: "Staff Shop" }).getAttribute("href")) === "https://staff-shop.example/");
  ok("nobody is asked who it's allowed to be for", (await o.locator("input[name=eligible]").count()) === 0 && !/family|allowed/i.test(await o.locator("main").innerText()));
  await o.getByLabel("Price", { exact: true }).fill("168"); await o.getByLabel("Shipping").fill("9.50"); await o.getByLabel("Tax").fill("12.25");
  await owner.shot("quote", true); await owner.fits("the quote form");
  await button(o, "Quote $189.75").click();
  ok("a quote needs the checks", (await db.gearRequest.findUnique({ where: { number: 1 } })).status === "REQUESTED");
  await o.getByLabel("It’s in stock").check();
  await button(o, "Quote $189.75").click();
  await owner.sees("Quoted. Now tell Walt");
  ok("the message to Walt is written", (await body(o.getByRole("link", { name: "Text", exact: true }))).includes("$189.75 all in"));
  await owner.shot("quoted");
  await owner.go("/admin/requests/2");
  await o.locator("summary", { hasText: "Decline it" }).click();
  await o.getByLabel("Why, for Walt to read").fill("They only sell in stores.");
  await button(o, "Decline it").click();
  await owner.sees("Declined. Now tell Walt");

  console.log("\nWalt says yes, and it arrives");
  await walt.go("/");
  await walt.sees("Your price is ready");
  await walt.shot("home-quoted");
  await walt.go("/requests/1");
  await walt.shot("quoted", true); await walt.fits("a quote");
  ok("he never sees how it's bought", !/Pine Pro|Staff Shop|giftable/i.test(await w.content()));
  await button(w, "Yes, at $189.75").click();
  await walt.sees("Venmo @olive-owner", "then he sees how to pay");
  await walt.shot("accepted", true);
  await walt.go("/requests/2"); await walt.sees("They only sell in stores."); await walt.shot("declined", true);
  for (const [step, label] of [["paid", "How they paid"], ["ordered"], ["shipped", "Tracking number"], ["completed"]]) {
    await owner.go("/admin/requests/1");
    if (label) await o.getByLabel(label).fill(step === "paid" ? "Venmo" : "1Z999");
    if (step === "shipped") { await o.getByLabel("Carrier").fill("UPS"); await o.getByLabel("Tracking link").fill("https://ups.example/1Z999"); }
    if (step === "paid") await owner.shot("next-step", true);
    await button(o, `Mark ${step}`).click();
    await o.getByText(`${step[0].toUpperCase()}${step.slice(1)}. Now tell Walt`).waitFor();
    if (step === "shipped") { await walt.go("/requests/1"); await walt.sees("1Z999"); await walt.shot("shipped", true); }
  }
  await walt.go("/requests"); await walt.sees("Completed"); await walt.shot("requests"); await walt.fits("his requests");
  await owner.go("/admin"); await owner.sees("You’re all caught up."); await owner.shot("dashboard-done", true);
  await owner.go("/"); ok("nothing says it's waiting any more", (await o.locator(".due").count()) === 0);
  ok("no email was written while it's off", (await db.emailMessage.count()) === 0);

  if (SHOTS) {
    console.log("\nOn a wide screen");
    for (const [who, name, paths] of [[walt, "walt-wide", ["/", "/brands/north-ridge", "/request", "/requests/1"]], [owner, "owner-wide", ["/admin", "/admin/brands", "/admin/requests/1"]]]) {
      const wide = await person(name, { viewport: { width: 1360, height: 860 } });
      await wide.ctx.addCookies(await who.ctx.cookies());
      for (const p of paths) { await wide.go(p); await wide.page.waitForLoadState("networkidle"); await wide.shot(p.replace(/\W+/g, "-") || "home", true); await wide.fits(`${p} on a wide screen`); }
    }
  }
  console.log("\nTaking things away");
  await owner.go("/admin/brands"); await o.getByLabel("Search brands").fill("cairn"); await o.getByRole("link", { name: "Cairn" }).click();
  await o.waitForURL(/brands\/c/);
  o.once("dialog", (d) => d.accept()); await button(o, "Remove").click(); await o.waitForURL(`${BASE}/admin/brands`);
  await o.getByLabel("Search brands").fill("north"); await o.getByRole("link", { name: "North Ridge" }).click(); await o.waitForURL(/brands\/c/);
  await o.getByLabel("Show its name instead of its logo").check(); await button(o, "Save").click(); await owner.sees("Saved, and live in the directory.", "the brand form saves again");
  ok("a logo can go back to the name, and its picture goes too", (await db.brand.findUnique({ where: { slug: "north-ridge" } })).logoUrl === "" && (await db.media.count()) === 0);
  await walt.go("/brands/cairn"); await walt.sees("Off the trail", "a brand can be removed");
  const eve = await person("eve");
  await owner.go("/admin/people"); await o.getByLabel("Name").fill("Eve Other"); await o.getByLabel("Email").fill("eve@example.test"); await button(o, "Invite").click();
  await eve.page.goto(await o.locator(".linkbox code").innerText()); await eve.page.getByLabel("Password").fill("eves-long-password"); await button(eve.page, "Open PRODEAL").click(); await eve.page.waitForURL(`${BASE}/`);
  await eve.go("/requests/1"); await eve.sees("Off the trail", "nobody sees someone else's request");
  ok("not a word of it", !(await eve.page.content()).includes("Ridgeline"));
  await owner.go("/admin/people"); await o.locator("details", { hasText: "Eve Other" }).locator("summary").click();
  o.once("dialog", (d) => d.accept()); await button(o, "Turn off access").click(); await owner.sees("signed out everywhere");
  await eve.go("/"); ok("turning off access signs them out", eve.page.url().includes("/login"));

  await walt.go("/account"); await walt.shot("account", true);
  await button(w, "Sign out").click(); await w.waitForURL(/login/); await walt.shot("login");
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

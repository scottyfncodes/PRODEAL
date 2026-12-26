# PRODEAL

Premium gear. Insider prices. A private outdoor outfitter for one household: the customer browses, saves and asks for an order; the owner confirms the price, gets paid directly and buys the gear.

Nothing is charged here and nothing is bought automatically. There are no retailer logins in the app.

## Run it

Needs Node 22+ and Postgres.

```bash
cp .env.example .env
npm install
npx prisma migrate deploy
npm run sample:load                                  # 13 made-up products, clearly labelled
npm run admin:invite -- you@example.com "Your Name"  # prints a one-time sign-in link
npm run dev
```

## Check it

```bash
npm run typecheck
npm run test:unit                       # pricing, money, text, import, retail listings
DATABASE_URL=…/prodeal_test npm run test:db   # erases that database
npm run build && npm run e2e            # both people, a whole order, in a browser
```

`npm run e2e` needs Playwright available and erases the database named in `E2E_DATABASE_URL` (it must end in `_test`).

## How prices work

`src/lib/pricing.ts` is the only place a price is decided.

- **Confirmed** means someone checked this exact product: a price set by hand, or a program's price on the product itself.
- **Estimated** is anything worked out from a brand-wide or program-wide rate. It always says so.
- The lowest confirmed price wins. With none, the lowest estimate.
- Exclusions, expiry dates and switched-off programs are dropped first.
- A price checked more than 14 days ago (`CHECK_DAYS`) goes back to being an estimate until someone looks again.
- The owner decides which program each item is bought through, and says so before an order can ask for payment (`assertHowBought` in `src/lib/orders.ts`).
- Prices are frozen onto an order when it is placed.

Money is whole cents; discounts are basis points.

## Connections

Dashboard > Connections covers four programs. What they carry is kept current from public stores, so nothing has to be typed in or imported day to day.

**The catalog comes from public retail data.** For every brand an active program carries, `src/lib/retail-sync.ts` reads current listings (price, sizes, colors, stock, photos) through [Channel3](https://trychannel3.com)'s product search service: no key, no account, no cost, and only brand names are sent. An item is checked when someone opens it or its cart, and once a day besides. New items are looked for weekly, brand by brand (The North Face daily). Rounds run every two hours (`vercel.json`); each does what is due and fits, and the next carries on. Brands never looked up yet are also started on when someone opens the shop. `src/lib/retail.ts` turns a listing into an item and is strict about it:

- Only the brand's own store and a list of known US outdoor shops count. The regular price is the one they agree on. An outlet's price is never taken for it.
- A listing with no clear regular price, photo, or size where one matters is left out, not guessed. So are kids' items and used goods.
- A size is only called in stock or sold out when the listing speaks for that store alone.
- A brand with nothing reliable is named on its program's page, and nothing is made up for it.

**Your price is worked out per program.** Each program has a usual discount, and each brand can have its own. Every program that carries a brand is compared, and the best price is the one shown, always as an estimate. A retail price is never shown as a program's own or as checked. Only a price the owner has seen and entered is confirmed. Brand lists and discounts live in the database, never in this repository.

**The accounts themselves aren't linked.** As of December 2026 Outdoor Prolink, Pursuit Prolink and ExpertVoice offer members no API, feed or export, and Prolink's terms and ExpertVoice's agreement rule out automated access. Don't add a scraper, a browser script or a stored login to get around that. For an exact price, the owner can paste a page on the program's page, or send a link to `/admin/add` from the phone's share sheet. Pasted text is read in the browser by `src/lib/listing.ts` and never saved.

`src/lib/connections.ts` describes the four. `src/lib/connection-status.ts` counts what each brought in and what is due another look.

## What stays private

Every page and action checks who is asking on the server. Customers never receive program names, costs or private notes. The site is not indexed. Uploaded photos need a sign-in.

**Do not commit real discount rates, member pricing or brand lists.** They live in the database and come in through Dashboard > Import.

## Deploying

Vercel builds `main`. A production build runs the migrations first (`scripts/build.sh`). Settings:

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres, pooled |
| `DIRECT_URL` | Postgres, direct. Falls back to `DATABASE_URL_UNPOOLED` |
| `APP_URL` | Public address, used in emails and links |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email, through a key limited to **sending**. Optional: without it orders work as usual, and messages wait in the dashboard |
| `CRON_SECRET` | Lets Vercel's daily jobs retry unsent email and refresh The North Face |

See [DESIGN.md](DESIGN.md) for the look and [docs/PHOTOS.md](docs/PHOTOS.md) for photo credits.

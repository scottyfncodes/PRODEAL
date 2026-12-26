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
npm run test:unit                       # pricing, money, text, import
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
- A program whose rules haven't been read (`UNREVIEWED`) can only ever estimate, and one for the member alone (`MEMBER_ONLY`) is never offered. The owner says how each item will be bought, and until every program used is marked `ALLOWED` the order can't ask for payment or be marked as ordered (`assertMayBuy` in `src/lib/orders.ts`).
- A `GIFTABLE_ONLY` program is the member's own, with two exceptions: an item seen marked giftable in the last 14 days, or a brand's friends-and-family event at the event's own rate. Its order items are checked again on the day they're paid for and bought.
- Prices are frozen onto an order when it is placed.

Money is whole cents; discounts are basis points.

## Connections

Dashboard > Connections covers ExpertVoice, Outdoor Prolink, Pursuit Prolink and The North Face. **None is a live link.** As of December 2026 none of them offers members an API, a feed or an export, and Prolink's terms and ExpertVoice's agreement rule out automated access. So everything is brought in by hand, one item at a time or from a list, and the page says so. Don't add a scraper, a browser script or a stored login to get around that.

The owner's own signed-in phone is the link to a membership. `/admin/add` takes a link from the share sheet (`share_target` on Android, a shortcut on iPhone) and opens that item's form or price check. Text pasted from a page is read in the browser by `src/lib/listing.ts` and never saved.

A public retail catalog is a different thing from a membership. If one is ever added for finding products, its prices, stock and estimates must never be shown as a program's own or as checked.

`src/lib/connections.ts` holds each program's public rules, with links. `src/lib/connection-status.ts` works out what is due another look. If a program ever grants real access, it belongs beside those, and only then may anything be called live.

## What stays private

Every page and action checks who is asking on the server. Customers never receive program names, costs or private notes. A brand known only through the owner's personal discounts isn't listed to them either: shopper pages look brands up only through `brandDirectory` and `brandView`. The site is not indexed. Uploaded photos need a sign-in.

**Do not commit real discount rates, member pricing or brand lists.** They live in the database and come in through Dashboard > Import.

## Deploying

Vercel builds `main`. A production build runs the migrations first (`scripts/build.sh`). Settings:

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres, pooled |
| `DIRECT_URL` | Postgres, direct. Falls back to `DATABASE_URL_UNPOOLED` |
| `APP_URL` | Public address, used in emails and links |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email, through a key limited to **sending**. Optional: without it orders work as usual, and messages wait in the dashboard |
| `CRON_SECRET` | Lets Vercel's daily job retry unsent email |

See [DESIGN.md](DESIGN.md) for the look and [docs/PHOTOS.md](docs/PHOTOS.md) for photo credits.

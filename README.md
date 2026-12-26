# PRODEAL

Premium gear. Insider prices. A private directory of outdoor brands with a pro discount, and a simple way to ask for something from one.

1. The owner ticks the brands they can buy, with the discount where they know it. Only then are they listed.
2. Someone they invite browses the brands, finds a product on the brand's own site, and sends a request.
3. The owner checks the real price and the stock, decides whether to go ahead, and quotes it.
4. Yes means payment, arranged directly between the two of them, then ordered, shipped, completed.

Nothing is charged here, nothing is bought automatically, and there are no retailer logins.

## Run it

Needs Node 22+ and Postgres.

```bash
cp .env.example .env
npm install
npx prisma migrate deploy
npm run admin:invite -- you@example.com "Your Name"  # prints a one-time sign-in link
npm run dev
```

## Check it

```bash
npm run typecheck
npm run test:unit
DATABASE_URL=…/prodeal_test npm run test:db   # erases that database
npm run build && npm run e2e                  # both people, a whole request, in a browser
```

`npm run e2e` needs Playwright available and erases the database named in `E2E_DATABASE_URL` (it must end in `_test`).

## The rules that matter

**A brand is listed only when the owner has confirmed it** (`src/lib/brands.ts`): they say they can buy it, and it isn't hidden. Being in a pro program's public list is never enough.

**A discount is shown only if the owner typed it.** Without one the brand reads "Price on request". A number heard elsewhere goes in the brand's private notes, never in its discount.

**Search finds brands, never products** (`src/lib/search.ts`). A brand is found by its name, its categories and the words on its form under "What to find them by", best known first. `src/lib/kinds.ts` knows the other ways to say each thing (backpack, rucksack, hiking pack) and which things belong together, and names no brands. It only ever returns brands in the directory.

**The owner is the check on every order.** Nothing is quoted or bought until they decide to. Who an order may be for, and what each membership allows, is theirs to judge; the app keeps no rules about it and asks nothing.

**A quote needs the stock checked, every time** (`src/lib/requests.ts`): in that size and color. The server refuses a quote without it. A new price has to be agreed to again. Once paid, the price is fixed.

**An estimate always says so** (`src/lib/pricing.ts`). It's the listed price less the brand's usual discount. The real price is the one the owner types in.

A request is Requested, Quoted, Accepted, Paid, Ordered, Shipped or Completed. It can be Declined along the way, from either side. Money is whole cents; discounts are basis points.

## Telling each other

A request is saved first; the message comes after. Each step then offers a text and an email, already written, that open in the person's own phone (`src/lib/message.ts`). Waiting requests show on the dashboard, on its tab, and as a strip on every page the owner opens.

Automatic email is optional. Set `RESEND_API_KEY` and `EMAIL_FROM` and both people are emailed at every step as well. Without them nothing is queued and nothing is missing.

## What stays private

Every page and action checks who is asking on the server. Program names, how something is bought and private notes never reach the person asking. The owner sees which pro deal site a brand is on, with a link to it, on the brand's page and on each request for it. The site is not indexed. Logos need a sign-in.

Logos look after themselves. The daily job looks for missing ones on each brand's own home page, at most monthly, and only trusts a page that names the brand. Until one turns up the brand's name is set in type. There is nothing to upload or manage; if a logo is ever wrong, its brand's form can switch to the name.

**Do not commit real discount rates, member pricing or brand lists.** They live in the database.

## The old shop

PRODEAL used to be a storefront with an imported catalog. Its products, prices, orders and program data are kept whole in the database's `archive` schema, out of the app's way. Nothing reads or updates them.

```sql
SELECT * FROM archive."Product" LIMIT 10;
ALTER TABLE archive."Product" SET SCHEMA public;  -- to bring one back
DROP SCHEMA archive CASCADE;                      -- when it's no longer wanted
```

The code that ran it is in the git history, up to `abb0ff9`.

## Deploying

Vercel builds `main`. A production build runs the migrations once the build has worked (`scripts/build.sh`). Settings:

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres, pooled |
| `DIRECT_URL` | Postgres, direct. Falls back to `DATABASE_URL_UNPOOLED` |
| `APP_URL` | Public address, used in links |
| `CRON_SECRET` | Lets Vercel's daily job clear expired sessions and links, and find missing logos |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional: automatic email, through a key limited to **sending** |

See [DESIGN.md](DESIGN.md) for the look and [docs/PHOTOS.md](docs/PHOTOS.md) for photo credits.

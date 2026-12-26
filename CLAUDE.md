@AGENTS.md

# PRODEAL

Read README.md (pricing rules, privacy) and DESIGN.md (the look) before changing either.

- Prices are decided only in `src/lib/pricing.ts`; requests move only through `src/lib/requests.ts`.
- Never call something confirmed unless a person checked it. Never invent a discount, price, product or stock. `minBps` and `maxBps` hold only what the owner typed; a reported discount goes in `notes`. A brand is listed only through the rule in `src/lib/brands.ts`.
- The owner decides who each order is for and what a membership allows. The app keeps no purchase rules, asks no such questions and blocks nothing on them. Don't add any back.
- Every page and action calls `requireUser` or `requireAdmin`. Program names, how something is bought and private notes never reach the person asking.
- Never commit real rates, member pricing or brand lists: this repository may be public.
- Which brand makes what is a brand list too: categories and keywords are set on the brand form and live only in the database. `src/lib/kinds.ts` holds the vocabulary, with no brand names. Tests use made-up brands.
- No automatic charges or purchases, no retailer logins, no scraping. The one page the app ever reads is a brand's public home page, for its logo (`src/lib/logo.ts`, `src/lib/logos.ts`), at most monthly while it's missing. A missing logo never holds anything up, and the owner is never asked to find, upload or check one.
- Keep it small: no product catalog, no stock or price syncing, no payment processing. The old shop is in the `archive` schema; leave it there.
- Automatic email is optional and off without a key. Nothing may depend on it. When on, it goes through the outbox (`src/lib/email.ts`), written in the same transaction as the change it reports.

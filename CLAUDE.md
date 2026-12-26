@AGENTS.md

# PRODEAL

Read README.md (pricing rules, privacy) and DESIGN.md (the look) before changing either.

- Prices are decided only in `src/lib/pricing.ts`; orders move only through `src/lib/orders.ts`.
- Never call something confirmed unless a person checked it. Never invent a discount, price, product or stock.
- Every page and action calls `requireUser` or `requireAdmin`. Program names, costs and private notes never reach a customer.
- Never commit real rates, member pricing or brand lists: this repository may be public.
- No automatic charges or purchases, no scraping, no retailer logins.
- Email goes through the outbox (`src/lib/email.ts`), written in the same transaction as the change it reports.

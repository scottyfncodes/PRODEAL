-- The published rules of the programs PRODEAL knows (src/lib/connections.ts), applied where nobody has chosen yet.
UPDATE "DiscountSource" SET "recipientPolicy" = 'GIFTABLE_ONLY' WHERE "slug" IN ('expertvoice', 'outdoor-prolink') AND "recipientPolicy" = 'UNREVIEWED';
UPDATE "DiscountSource" SET "recipientPolicy" = 'MEMBER_ONLY' WHERE "slug" = 'the-north-face' AND "recipientPolicy" = 'UNREVIEWED';

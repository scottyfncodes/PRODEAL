-- PRODEAL becomes a brand directory with gear requests.
-- Nothing is deleted: the old shop moves, whole, to the "archive" schema, out of the app's way.
-- To look at it: SELECT * FROM archive."Product" LIMIT 10;

CREATE SCHEMA "archive";

-- Brands and programs carry on in a simpler shape, so the archive keeps a copy as they were.
CREATE TABLE "archive"."Brand" AS TABLE "Brand";
ALTER TABLE "archive"."Brand" ADD PRIMARY KEY ("id");

-- Links between the archive and the living tables would stop a brand or person from being removed.
DO $$
DECLARE
  old TEXT[] := ARRAY['DiscountSource', 'BrandOffer', 'Category', 'Product', 'ProductCategory', 'ProductImage', 'Variant', 'ProductOffer', 'Collection', 'CollectionProduct',
                      'CartItem', 'WishlistItem', 'ItemRequest', 'Order', 'OrderItem', 'OrderEvent', 'Payment', 'Shipment', 'PaymentMethod', 'ImportRun'];
  fk RECORD;
  t TEXT;
BEGIN
  FOR fk IN
    SELECT c.conname, a.relname AS "from" FROM pg_constraint c
      JOIN pg_class a ON a.oid = c.conrelid JOIN pg_class b ON b.oid = c.confrelid
    WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace AND (a.relname = ANY (old)) <> (b.relname = ANY (old))
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', fk."from", fk.conname);
  END LOOP;
  FOREACH t IN ARRAY old LOOP
    EXECUTE format('ALTER TABLE %I SET SCHEMA "archive"', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['SourceKind', 'Confidence', 'CategoryKind', 'ProductStatus', 'Availability', 'RequestStatus', 'OrderStatus', 'PriceState'] LOOP
    EXECUTE format('ALTER TYPE %I SET SCHEMA "archive"', t);
  END LOOP;
END $$;

CREATE TYPE "GearStatus" AS ENUM ('REQUESTED', 'QUOTED', 'ACCEPTED', 'PAID', 'ORDERED', 'SHIPPED', 'COMPLETED', 'DECLINED');

DELETE FROM "Brand" WHERE "isSample";
ALTER TABLE "Brand"
  DROP COLUMN "catalogAt", DROP COLUMN "catalogSkipped", DROP COLUMN "catalogTriedAt", DROP COLUMN "featured", DROP COLUMN "isSample",
  ADD COLUMN "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "exclusions" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "logoUrl" TEXT,
  ADD COLUMN "maxBps" INTEGER,
  ADD COLUMN "minBps" INTEGER,
  ADD COLUMN "notes" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "programId" TEXT,
  ADD COLUMN "restrictions" TEXT NOT NULL DEFAULT '';
ALTER TABLE "EmailMessage" DROP COLUMN "orderId";

CREATE TABLE "Program" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "websiteUrl" TEXT,
    "policy" "RecipientPolicy" NOT NULL DEFAULT 'UNREVIEWED',
    "rules" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Favorite" (
    "userId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Favorite_pkey" PRIMARY KEY ("userId","brandId")
);
CREATE TABLE "GearRequest" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "clientKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "brandId" TEXT,
    "brandName" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "size" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "notes" TEXT NOT NULL DEFAULT '',
    "retailCents" INTEGER,
    "estLowCents" INTEGER,
    "estHighCents" INTEGER,
    "status" "GearStatus" NOT NULL DEFAULT 'REQUESTED',
    "priceCents" INTEGER,
    "shippingCents" INTEGER,
    "taxCents" INTEGER,
    "totalCents" INTEGER,
    "message" TEXT NOT NULL DEFAULT '',
    "checkedAt" TIMESTAMP(3),
    "programName" TEXT NOT NULL DEFAULT '',
    "paidVia" TEXT NOT NULL DEFAULT '',
    "carrier" TEXT NOT NULL DEFAULT '',
    "trackingNumber" TEXT NOT NULL DEFAULT '',
    "trackingUrl" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GearRequest_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "RequestEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "status" "GearStatus",
    "text" TEXT NOT NULL DEFAULT '',
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RequestEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Program_name_key" ON "Program"("name");
CREATE INDEX "Favorite_brandId_idx" ON "Favorite"("brandId");
CREATE UNIQUE INDEX "GearRequest_number_key" ON "GearRequest"("number");
CREATE UNIQUE INDEX "GearRequest_clientKey_key" ON "GearRequest"("clientKey");
CREATE INDEX "GearRequest_userId_idx" ON "GearRequest"("userId");
CREATE INDEX "GearRequest_status_idx" ON "GearRequest"("status");
CREATE INDEX "RequestEvent_requestId_idx" ON "RequestEvent"("requestId");
CREATE INDEX "Brand_programId_idx" ON "Brand"("programId");
ALTER TABLE "Brand" ADD CONSTRAINT "Brand_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GearRequest" ADD CONSTRAINT "GearRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GearRequest" ADD CONSTRAINT "GearRequest_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RequestEvent" ADD CONSTRAINT "RequestEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "GearRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Programs keep their names and rules. Whether each one allows buying for family was only ever assumed, so
-- that starts over: the owner answers it once per program, and its brands stay unlisted until then.
INSERT INTO "Program" ("id", "name", "websiteUrl", "policy", "rules", "notes", "createdAt", "updatedAt")
SELECT "id", "name", "websiteUrl", 'UNREVIEWED', COALESCE("restrictions", ''), COALESCE("notes", ''), "createdAt", now()
FROM "archive"."DiscountSource" WHERE "slug" NOT LIKE 'sample%';

-- Each brand gets one program. A rate the owner gave is kept as a suggestion to confirm; a directory's
-- general rate is not. Nothing is confirmed here: only a person does that.
WITH ranked AS (
  SELECT o."brandId", o."sourceId", s."name", o."exclusions",
    CASE WHEN s."kind" <> 'DIRECTORY' THEN COALESCE(o."minBps", s."defaultBps") END AS "minBps",
    CASE WHEN s."kind" <> 'DIRECTORY' THEN o."maxBps" END AS "maxBps",
    row_number() OVER (PARTITION BY o."brandId" ORDER BY s."kind" = 'DIRECTORY', s."name") AS n
  FROM "archive"."BrandOffer" o JOIN "archive"."DiscountSource" s ON s."id" = o."sourceId"
  WHERE o."active" AND EXISTS (SELECT 1 FROM "Program" p WHERE p."id" = o."sourceId")
), others AS (
  SELECT "brandId", 'Also listed by ' || string_agg("name", ', ' ORDER BY n) || '.' AS note FROM ranked WHERE n > 1 GROUP BY 1
)
UPDATE "Brand" b SET "programId" = r."sourceId", "minBps" = r."minBps", "maxBps" = r."maxBps", "exclusions" = COALESCE(r."exclusions", ''), "notes" = COALESCE(o.note, '')
FROM ranked r LEFT JOIN others o ON o."brandId" = r."brandId"
WHERE r."brandId" = b."id" AND r.n = 1;

-- What each brand makes, from what the old catalog held: a category counts when three items in ten are in it.
WITH made AS (
  SELECT p."brandId", CASE WHEN c."slug" IN ('skiing', 'snowboarding') THEN 'snow' ELSE c."slug" END AS slug, count(DISTINCT p."id") AS k
  FROM "archive"."Product" p JOIN "archive"."ProductCategory" pc ON pc."productId" = p."id" JOIN "archive"."Category" c ON c."id" = pc."categoryId"
  WHERE c."slug" IN ('apparel', 'footwear', 'skiing', 'snowboarding', 'camping', 'hiking', 'climbing', 'cycling', 'fishing', 'travel') GROUP BY 1, 2
), total AS (SELECT "brandId", count(*) AS n FROM "archive"."Product" GROUP BY 1)
UPDATE "Brand" b SET "categories" = x.slugs
FROM (SELECT m."brandId", array_agg(m.slug ORDER BY m.k DESC, m.slug) AS slugs FROM made m JOIN total t USING ("brandId") WHERE m.k * 10 >= t.n * 3 GROUP BY 1) x
WHERE x."brandId" = b."id";

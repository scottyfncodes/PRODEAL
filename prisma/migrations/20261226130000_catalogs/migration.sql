-- Every program's brands are kept current from public stores, not only The North Face.
ALTER TABLE "Brand" ADD COLUMN "catalogAt" TIMESTAMP(3), ADD COLUMN "catalogTriedAt" TIMESTAMP(3), ADD COLUMN "catalogSkipped" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Product" ADD COLUMN "retailStore" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "retailAt" TIMESTAMP(3),
ADD COLUMN     "retailIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "retailSaleCents" INTEGER,
ADD COLUMN     "retailTriedAt" TIMESTAMP(3);

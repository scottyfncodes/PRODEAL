-- Words a brand is found by, best known first. The brands' own words are data, so they aren't in this file.
ALTER TABLE "Brand" ADD COLUMN "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[];

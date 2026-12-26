-- When a logo was last looked for, so a site without one is asked monthly and not daily.
ALTER TABLE "Brand" ADD COLUMN "logoTriedAt" TIMESTAMP(3);

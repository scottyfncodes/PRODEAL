-- The owner decides who each order may be for, so the app no longer keeps a policy per program.
-- Anything written under "rules" carries on in the program's private notes.
UPDATE "Program" SET "notes" = concat_ws(E'\n\n', nullif("notes", ''), "rules") WHERE "rules" <> '';
ALTER TABLE "Program" DROP COLUMN "policy", DROP COLUMN "rules";
-- The archived shop still uses the type.
ALTER TYPE "RecipientPolicy" SET SCHEMA "archive";

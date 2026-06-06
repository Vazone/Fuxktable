ALTER TABLE "tables" ADD COLUMN "export_policy" TEXT NOT NULL DEFAULT 'members';
ALTER TABLE "tables" ADD COLUMN "share_policy" TEXT NOT NULL DEFAULT 'managers';

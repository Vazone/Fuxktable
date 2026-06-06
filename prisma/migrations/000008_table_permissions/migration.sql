ALTER TABLE "tables" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'workspace';

CREATE TABLE "table_members" (
    "id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "table_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "table_members_table_id_user_id_key" ON "table_members"("table_id", "user_id");
CREATE INDEX "table_members_user_id_idx" ON "table_members"("user_id");

ALTER TABLE "table_members" ADD CONSTRAINT "table_members_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "table_members" ADD CONSTRAINT "table_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "table_members" ("id", "table_id", "user_id", "role", "updated_at")
SELECT 'tm_' || md5("id" || "created_by"), "id", "created_by", 'manager', CURRENT_TIMESTAMP
FROM "tables"
ON CONFLICT ("table_id", "user_id") DO NOTHING;

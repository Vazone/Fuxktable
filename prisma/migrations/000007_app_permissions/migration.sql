ALTER TABLE "apps" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'workspace';

CREATE TABLE "app_members" (
    "id" TEXT NOT NULL,
    "app_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "app_members_app_id_user_id_key" ON "app_members"("app_id", "user_id");
CREATE INDEX "app_members_user_id_idx" ON "app_members"("user_id");

ALTER TABLE "app_members" ADD CONSTRAINT "app_members_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "app_members" ADD CONSTRAINT "app_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "app_members" ("id", "app_id", "user_id", "role", "updated_at")
SELECT 'am_' || md5("id" || "created_by"), "id", "created_by", 'manager', CURRENT_TIMESTAMP
FROM "apps"
ON CONFLICT ("app_id", "user_id") DO NOTHING;

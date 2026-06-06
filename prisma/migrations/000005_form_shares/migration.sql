CREATE TABLE "form_shares" (
  "id" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "table_id" TEXT NOT NULL,
  "view_id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "title" TEXT,
  "description" TEXT,
  "submit_label" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "form_shares_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "form_shares_token_key" ON "form_shares"("token");
CREATE UNIQUE INDEX "form_shares_view_id_key" ON "form_shares"("view_id");
CREATE INDEX "form_shares_table_id_idx" ON "form_shares"("table_id");
CREATE INDEX "form_shares_created_by_idx" ON "form_shares"("created_by");

ALTER TABLE "form_shares" ADD CONSTRAINT "form_shares_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_shares" ADD CONSTRAINT "form_shares_view_id_fkey" FOREIGN KEY ("view_id") REFERENCES "views"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_shares" ADD CONSTRAINT "form_shares_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

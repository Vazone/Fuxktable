CREATE TABLE "field_role_policies" (
  "id" TEXT NOT NULL,
  "field_id" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "can_read" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "field_role_policies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "field_role_policies_field_id_role_key" ON "field_role_policies"("field_id", "role");
CREATE INDEX "field_role_policies_field_id_idx" ON "field_role_policies"("field_id");

ALTER TABLE "field_role_policies"
  ADD CONSTRAINT "field_role_policies_field_id_fkey"
  FOREIGN KEY ("field_id") REFERENCES "fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;

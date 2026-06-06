ALTER TABLE "field_role_policies"
  ADD COLUMN "can_update" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "can_manage" BOOLEAN NOT NULL DEFAULT false;

UPDATE "field_role_policies"
SET
  "can_update" = CASE WHEN "role" IN ('editor', 'manager') AND "can_read" = true THEN true ELSE false END,
  "can_manage" = CASE WHEN "role" = 'manager' THEN true ELSE false END;

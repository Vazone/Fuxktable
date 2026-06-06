CREATE TABLE "permission_audit_logs" (
  "id" TEXT NOT NULL,
  "workspace_id" TEXT NOT NULL,
  "table_id" TEXT,
  "record_id" TEXT,
  "actor_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "resource_type" TEXT NOT NULL,
  "resource_id" TEXT,
  "payload" JSONB NOT NULL DEFAULT '{}',
  "before" JSONB,
  "after" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "permission_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "permission_audit_logs_workspace_id_created_at_idx" ON "permission_audit_logs"("workspace_id", "created_at");
CREATE INDEX "permission_audit_logs_workspace_id_action_idx" ON "permission_audit_logs"("workspace_id", "action");
CREATE INDEX "permission_audit_logs_actor_id_idx" ON "permission_audit_logs"("actor_id");
CREATE INDEX "permission_audit_logs_table_id_idx" ON "permission_audit_logs"("table_id");
CREATE INDEX "permission_audit_logs_resource_type_resource_id_idx" ON "permission_audit_logs"("resource_type", "resource_id");

ALTER TABLE "permission_audit_logs" ADD CONSTRAINT "permission_audit_logs_workspace_id_fkey"
  FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "permission_audit_logs" ADD CONSTRAINT "permission_audit_logs_table_id_fkey"
  FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "permission_audit_logs" ADD CONSTRAINT "permission_audit_logs_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permission_audit_logs" (
  "id",
  "workspace_id",
  "table_id",
  "record_id",
  "actor_id",
  "action",
  "resource_type",
  "resource_id",
  "payload",
  "before",
  "after",
  "created_at"
)
SELECT
  "id",
  "workspace_id",
  "table_id",
  "record_id",
  "actor_id",
  "action",
  CASE
    WHEN "action" IN ('member.upserted', 'member.removed') THEN 'workspaceMember'
    WHEN "action" = 'app.access.updated' THEN 'app'
    WHEN "action" IN ('app.member.upserted', 'app.member.removed') THEN 'appMember'
    WHEN "action" = 'table.access.updated' THEN 'table'
    WHEN "action" IN ('table.member.upserted', 'table.member.removed') THEN 'tableMember'
    WHEN "action" IN ('field.created', 'field.updated') THEN 'field'
    WHEN "action" = 'view.updated' THEN 'view'
    ELSE 'permission'
  END,
  CASE
    WHEN "action" IN ('member.upserted', 'member.removed') THEN "payload"->>'memberUserId'
    WHEN "action" = 'app.access.updated' THEN "payload"->>'appId'
    WHEN "action" IN ('app.member.upserted', 'app.member.removed') THEN CONCAT("payload"->>'appId', ':', "payload"->>'memberUserId')
    WHEN "action" = 'table.access.updated' THEN COALESCE("payload"->>'tableId', "table_id")
    WHEN "action" IN ('table.member.upserted', 'table.member.removed') THEN CONCAT(COALESCE("payload"->>'tableId', "table_id"), ':', "payload"->>'memberUserId')
    WHEN "action" IN ('field.created', 'field.updated') THEN "payload"->>'fieldId'
    WHEN "action" = 'view.updated' THEN "payload"->>'viewId'
    ELSE NULL
  END,
  "payload",
  CASE WHEN "payload" ? 'before' THEN "payload"->'before' ELSE NULL END,
  CASE WHEN "payload" ? 'after' THEN "payload"->'after' ELSE NULL END,
  "created_at"
FROM "activities"
WHERE "action" IN (
  'member.upserted',
  'member.removed',
  'app.access.updated',
  'app.member.upserted',
  'app.member.removed',
  'table.access.updated',
  'table.member.upserted',
  'table.member.removed',
  'field.created',
  'view.updated',
  'field.updated'
);

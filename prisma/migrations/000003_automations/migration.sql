CREATE TABLE "automation_rules" (
  "id" TEXT NOT NULL,
  "table_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "trigger" TEXT NOT NULL,
  "conditions" JSONB NOT NULL DEFAULT '{}',
  "actions" JSONB NOT NULL DEFAULT '[]',
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "automation_runs" (
  "id" TEXT NOT NULL,
  "rule_id" TEXT NOT NULL,
  "record_id" TEXT,
  "status" TEXT NOT NULL,
  "error" TEXT,
  "result" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "automation_rules_table_id_idx" ON "automation_rules"("table_id");
CREATE INDEX "automation_rules_created_by_idx" ON "automation_rules"("created_by");
CREATE INDEX "automation_runs_rule_id_idx" ON "automation_runs"("rule_id");
CREATE INDEX "automation_runs_record_id_idx" ON "automation_runs"("record_id");

ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "automation_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

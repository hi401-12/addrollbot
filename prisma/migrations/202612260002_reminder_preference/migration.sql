-- Existing rows are explicit opt-ins. Preserve their delivery history.
-- Missing preferences are never inserted by this migration.
ALTER TABLE "AttendanceReminder" ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;

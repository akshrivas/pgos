-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LEAVE');

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'ABSENCE';

-- CreateTable
CREATE TABLE "attendance_marks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "marked_by" UUID NOT NULL,
    "marked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_marks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_marks_property_id_date_idx" ON "attendance_marks"("property_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_marks_stay_id_date_key" ON "attendance_marks"("stay_id", "date");

-- AddForeignKey
ALTER TABLE "attendance_marks" ADD CONSTRAINT "attendance_marks_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-level security: same org isolation as every other org table (see 20261127111500_guards).
ALTER TABLE "attendance_marks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance_marks" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "attendance_marks"
  USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id));

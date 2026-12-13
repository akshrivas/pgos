-- Student accounts on the website (Google sign-in). Platform-level like partners: no org_id, no RLS;
-- reached with prisma.asSystem. Enquiries sent while signed in point at the student.

-- CreateEnum
CREATE TYPE "StudentProvider" AS ENUM ('GOOGLE', 'DEMO');

-- CreateEnum
CREATE TYPE "StudentExam" AS ENUM ('JEE', 'NEET', 'FOUNDATION', 'OTHER');

-- AlterTable
ALTER TABLE "enquiries" ADD COLUMN     "student_id" UUID;

-- AlterTable
ALTER TABLE "partner_enquiries" ADD COLUMN     "student_id" UUID;

-- CreateTable
CREATE TABLE "students" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "provider" "StudentProvider" NOT NULL,
    "provider_subject" TEXT NOT NULL,
    "email" TEXT,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "photo_url" TEXT,
    "phone" TEXT,
    "exam" "StudentExam",
    "coaching" TEXT,
    "city" TEXT,
    "target_year" INTEGER,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "last_login_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "students_email_idx" ON "students"("email");

-- CreateIndex
CREATE INDEX "students_phone_idx" ON "students"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "students_provider_provider_subject_key" ON "students"("provider", "provider_subject");

-- CreateIndex
CREATE UNIQUE INDEX "student_sessions_token_hash_key" ON "student_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "student_sessions_student_id_idx" ON "student_sessions"("student_id");

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_enquiries" ADD CONSTRAINT "partner_enquiries_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_sessions" ADD CONSTRAINT "student_sessions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CreateIndex
CREATE INDEX "enquiries_student_id_idx" ON "enquiries"("student_id");
CREATE INDEX "partner_enquiries_student_id_idx" ON "partner_enquiries"("student_id");

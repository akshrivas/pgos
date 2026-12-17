-- Student portal ("My Kota"): a student's link to their own tenant record at a PG, or member/customer record at a
-- mess or laundry. Platform-level like students: no org_id RLS; reached with prisma.asSystem and an explicit check.
-- Only the HMAC of the private link token is stored. Table rights for pgos_app come from the default privileges.

-- CreateEnum
CREATE TYPE "StudentLinkKind" AS ENUM ('PG', 'MESS', 'LAUNDRY');

-- CreateTable
CREATE TABLE "student_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "StudentLinkKind" NOT NULL,
    "org_id" UUID,
    "tenant_id" UUID,
    "partner_id" UUID,
    "mess_member_id" UUID,
    "laundry_customer_id" UUID,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "student_id" UUID,
    "linked_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "student_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "student_links_token_hash_key" ON "student_links"("token_hash");

-- CreateIndex
CREATE INDEX "student_links_student_id_idx" ON "student_links"("student_id");

-- CreateIndex
CREATE INDEX "student_links_tenant_id_idx" ON "student_links"("tenant_id");

-- CreateIndex
CREATE INDEX "student_links_mess_member_id_idx" ON "student_links"("mess_member_id");

-- CreateIndex
CREATE INDEX "student_links_laundry_customer_id_idx" ON "student_links"("laundry_customer_id");

-- AddForeignKey
ALTER TABLE "student_links" ADD CONSTRAINT "student_links_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;



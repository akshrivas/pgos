-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "PartnerCategory" AS ENUM ('MESS', 'TIFFIN', 'LAUNDRY', 'LIBRARY', 'TRANSPORT', 'ESSENTIALS', 'OTHER');

-- CreateEnum
CREATE TYPE "PriceUnit" AS ENUM ('MONTH', 'DAY', 'MEAL', 'KG', 'TRIP', 'ITEM');

-- AlterTable
ALTER TABLE "enquiries" ADD COLUMN     "consent_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "property_listings" ADD COLUMN     "review_note" TEXT,
ADD COLUMN     "review_status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "verified_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "contact_name" TEXT NOT NULL,
    "business_name" TEXT NOT NULL,
    "category" "PartnerCategory" NOT NULL,
    "city" TEXT NOT NULL,
    "locality" TEXT NOT NULL DEFAULT '',
    "headline" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "price_from_paise" BIGINT,
    "price_unit" "PriceUnit" NOT NULL DEFAULT 'MONTH',
    "timings" TEXT NOT NULL DEFAULT '',
    "offerings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "map_url" TEXT,
    "contact_phone" TEXT NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "review_note" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "verified_at" TIMESTAMPTZ(3),
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_enquiries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT,
    "status" "EnquiryStatus" NOT NULL DEFAULT 'NEW',
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partner_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_audit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partners_slug_key" ON "partners"("slug");

-- CreateIndex
CREATE INDEX "partners_phone_idx" ON "partners"("phone");

-- CreateIndex
CREATE INDEX "partners_status_city_category_idx" ON "partners"("status", "city", "category");

-- CreateIndex
CREATE INDEX "partner_enquiries_partner_id_created_at_idx" ON "partner_enquiries"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "partner_enquiries_phone_partner_id_created_at_idx" ON "partner_enquiries"("phone", "partner_id", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_entity_entity_id_created_at_idx" ON "platform_audit"("entity", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_created_at_idx" ON "platform_audit"("created_at");

-- CreateIndex
CREATE INDEX "property_listings_review_status_idx" ON "property_listings"("review_status");

-- AddForeignKey
ALTER TABLE "partner_enquiries" ADD CONSTRAINT "partner_enquiries_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Listings that were already public stay public: they count as approved.
-- property_listings has FORCE ROW LEVEL SECURITY: without the bypass this UPDATE matches no rows.
SELECT set_config('app.bypass_rls', 'on', false);
UPDATE "property_listings" SET "review_status" = 'APPROVED', "reviewed_at" = now() WHERE "published" = true;
SELECT set_config('app.bypass_rls', '', false);

-- Platform audit rows are append-only, like audit_log.
CREATE TRIGGER platform_audit_append_only BEFORE UPDATE OR DELETE ON "platform_audit"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();

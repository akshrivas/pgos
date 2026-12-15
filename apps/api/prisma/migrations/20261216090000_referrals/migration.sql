-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('ENQUIRED', 'JOINED', 'REWARDED', 'DECLINED');

-- CreateTable
CREATE TABLE "referral_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referrals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "referrer_stay_id" UUID NOT NULL,
    "code_id" UUID,
    "enquiry_id" UUID,
    "referred_stay_id" UUID,
    "friend_name" TEXT NOT NULL,
    "friend_phone" TEXT NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'ENQUIRED',
    "reward_paise" BIGINT NOT NULL DEFAULT 0,
    "reward_charge_id" UUID,
    "joined_at" TIMESTAMPTZ(3),
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "note" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_stay_id_key" ON "referral_codes"("stay_id");

-- CreateIndex
CREATE UNIQUE INDEX "referral_codes_code_key" ON "referral_codes"("code");

-- CreateIndex
CREATE INDEX "referral_codes_org_id_idx" ON "referral_codes"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_enquiry_id_key" ON "referrals"("enquiry_id");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_referred_stay_id_key" ON "referrals"("referred_stay_id");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_reward_charge_id_key" ON "referrals"("reward_charge_id");

-- CreateIndex
CREATE INDEX "referrals_property_id_status_idx" ON "referrals"("property_id", "status");

-- CreateIndex
CREATE INDEX "referrals_property_id_friend_phone_idx" ON "referrals"("property_id", "friend_phone");

-- CreateIndex
CREATE INDEX "referrals_org_id_idx" ON "referrals"("org_id");

-- AddForeignKey
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_stay_id_fkey" FOREIGN KEY ("referrer_stay_id") REFERENCES "stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referred_stay_id_fkey" FOREIGN KEY ("referred_stay_id") REFERENCES "stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "referral_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "enquiries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A reward is never negative; a rewarded referral always points at its charge.
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_reward_check" CHECK (reward_paise >= 0);
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_rewarded_check" CHECK (status <> 'REWARDED' OR reward_charge_id IS NOT NULL);

-- Org data: the owner side goes through withOrg; the website's enquiry and link lookup go through
-- prisma.asSystem by code only.
ALTER TABLE "referral_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referral_codes" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "referral_codes"
  USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id));
ALTER TABLE "referrals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referrals" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "referrals"
  USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id));

-- Default privileges cover new tables on hosted databases; grant explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "referral_codes", "referrals" TO pgos_app;

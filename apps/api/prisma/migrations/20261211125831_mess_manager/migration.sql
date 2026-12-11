-- CreateEnum
CREATE TYPE "MessPlanKind" AS ENUM ('MONTHLY', 'PACK');

-- CreateEnum
CREATE TYPE "MessChargeKind" AS ENUM ('PLAN', 'PACK', 'EXTRA');

-- CreateTable
CREATE TABLE "mess_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "MessPlanKind" NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "meals" TEXT[],
    "meal_count" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mess_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mess_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "guardian_name" TEXT NOT NULL DEFAULT '',
    "guardian_phone" TEXT,
    "address" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "plan_id" UUID NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mess_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mess_leaves" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meals" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mess_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mess_punches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meal" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mess_punches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mess_charges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "kind" "MessChargeKind" NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "period_start" DATE,
    "period_end" DATE,
    "meals" INTEGER NOT NULL DEFAULT 0,
    "due_date" DATE NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "reverses_charge_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mess_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mess_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paid_on" DATE NOT NULL,
    "receipt_no" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "reverses_payment_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mess_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mess_menus" (
    "partner_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meal" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mess_menus_pkey" PRIMARY KEY ("partner_id","date","meal")
);

-- CreateTable
CREATE TABLE "mess_settings" (
    "partner_id" UUID NOT NULL,
    "last_receipt" INTEGER NOT NULL DEFAULT 0,
    "upi_id" TEXT,

    CONSTRAINT "mess_settings_pkey" PRIMARY KEY ("partner_id")
);

-- CreateTable
CREATE TABLE "mess_idempotency_keys" (
    "partner_id" UUID NOT NULL,
    "key" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mess_idempotency_keys_pkey" PRIMARY KEY ("partner_id","key")
);

-- CreateIndex
CREATE INDEX "mess_plans_partner_id_idx" ON "mess_plans"("partner_id");

-- CreateIndex
CREATE INDEX "mess_members_partner_id_idx" ON "mess_members"("partner_id");

-- CreateIndex
CREATE INDEX "mess_leaves_partner_id_date_idx" ON "mess_leaves"("partner_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "mess_leaves_member_id_date_key" ON "mess_leaves"("member_id", "date");

-- CreateIndex
CREATE INDEX "mess_punches_partner_id_date_idx" ON "mess_punches"("partner_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "mess_punches_member_id_date_meal_key" ON "mess_punches"("member_id", "date", "meal");

-- CreateIndex
CREATE INDEX "mess_charges_partner_id_member_id_idx" ON "mess_charges"("partner_id", "member_id");

-- CreateIndex
CREATE INDEX "mess_payments_partner_id_member_id_idx" ON "mess_payments"("partner_id", "member_id");

-- AddForeignKey
ALTER TABLE "mess_plans" ADD CONSTRAINT "mess_plans_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mess_members" ADD CONSTRAINT "mess_members_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mess_members" ADD CONSTRAINT "mess_members_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "mess_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mess_leaves" ADD CONSTRAINT "mess_leaves_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "mess_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mess_punches" ADD CONSTRAINT "mess_punches_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "mess_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mess_charges" ADD CONSTRAINT "mess_charges_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "mess_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mess_payments" ADD CONSTRAINT "mess_payments_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "mess_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ──
-- ── Hand-written: partner isolation, append-only money, one bill per month ──

CREATE FUNCTION pgos_partner_visible(row_partner uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true), '') = 'on'
      OR row_partner = nullif(current_setting('app.partner_id', true), '')::uuid
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'mess_plans', 'mess_members', 'mess_leaves', 'mess_punches', 'mess_charges', 'mess_payments',
    'mess_menus', 'mess_settings', 'mess_idempotency_keys'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY partner_isolation ON %I USING (pgos_partner_visible(partner_id)) WITH CHECK (pgos_partner_visible(partner_id))',
      t
    );
  END LOOP;
END $$;

CREATE TRIGGER mess_charges_append_only BEFORE UPDATE OR DELETE ON "mess_charges"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();
CREATE TRIGGER mess_payments_append_only BEFORE UPDATE OR DELETE ON "mess_payments"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();

-- The daily job and member creation can both bill a month: only one live PLAN bill per month.
CREATE UNIQUE INDEX mess_charges_one_plan_per_period ON "mess_charges" ("member_id", "period_start")
  WHERE "kind" = 'PLAN' AND "reverses_charge_id" IS NULL;
-- A row can be reversed once.
CREATE UNIQUE INDEX mess_charges_reversed_once ON "mess_charges" ("reverses_charge_id") WHERE "reverses_charge_id" IS NOT NULL;
CREATE UNIQUE INDEX mess_payments_reversed_once ON "mess_payments" ("reverses_payment_id") WHERE "reverses_payment_id" IS NOT NULL;

-- CreateEnum
CREATE TYPE "LaundryUnit" AS ENUM ('KG', 'PIECE');

-- CreateEnum
CREATE TYPE "LaundryStatus" AS ENUM ('RECEIVED', 'READY', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LaundryChargeKind" AS ENUM ('ORDER', 'PLAN', 'EXTRA');

-- CreateTable
CREATE TABLE "laundry_services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit" "LaundryUnit" NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "quota_grams" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "plan_id" UUID,
    "plan_price_paise" BIGINT,
    "plan_start" DATE,
    "plan_end" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "order_no" INTEGER NOT NULL,
    "status" "LaundryStatus" NOT NULL DEFAULT 'RECEIVED',
    "lines" JSONB NOT NULL,
    "pieces" INTEGER NOT NULL DEFAULT 0,
    "grams" INTEGER NOT NULL DEFAULT 0,
    "covered_grams" INTEGER NOT NULL DEFAULT 0,
    "total_paise" BIGINT NOT NULL,
    "received_on" DATE NOT NULL,
    "ready_by" DATE NOT NULL,
    "ready_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laundry_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_charges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "kind" "LaundryChargeKind" NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "order_id" UUID,
    "period_start" DATE,
    "period_end" DATE,
    "due_date" DATE NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "reverses_charge_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paid_on" DATE NOT NULL,
    "receipt_no" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "reverses_payment_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laundry_settings" (
    "partner_id" UUID NOT NULL,
    "last_receipt" INTEGER NOT NULL DEFAULT 0,
    "last_order" INTEGER NOT NULL DEFAULT 0,
    "upi_id" TEXT,

    CONSTRAINT "laundry_settings_pkey" PRIMARY KEY ("partner_id")
);

-- CreateTable
CREATE TABLE "laundry_idempotency_keys" (
    "partner_id" UUID NOT NULL,
    "key" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laundry_idempotency_keys_pkey" PRIMARY KEY ("partner_id","key")
);

-- CreateIndex
CREATE INDEX "laundry_services_partner_id_idx" ON "laundry_services"("partner_id");

-- CreateIndex
CREATE INDEX "laundry_plans_partner_id_idx" ON "laundry_plans"("partner_id");

-- CreateIndex
CREATE INDEX "laundry_customers_partner_id_idx" ON "laundry_customers"("partner_id");

-- CreateIndex
CREATE INDEX "laundry_orders_partner_id_status_idx" ON "laundry_orders"("partner_id", "status");

-- CreateIndex
CREATE INDEX "laundry_orders_customer_id_idx" ON "laundry_orders"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "laundry_orders_partner_id_order_no_key" ON "laundry_orders"("partner_id", "order_no");

-- CreateIndex
CREATE INDEX "laundry_charges_partner_id_customer_id_idx" ON "laundry_charges"("partner_id", "customer_id");

-- CreateIndex
CREATE INDEX "laundry_payments_partner_id_customer_id_idx" ON "laundry_payments"("partner_id", "customer_id");

-- AddForeignKey
ALTER TABLE "laundry_customers" ADD CONSTRAINT "laundry_customers_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_customers" ADD CONSTRAINT "laundry_customers_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "laundry_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_orders" ADD CONSTRAINT "laundry_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "laundry_customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_charges" ADD CONSTRAINT "laundry_charges_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "laundry_customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laundry_payments" ADD CONSTRAINT "laundry_payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "laundry_customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Hand-written: partner isolation (RLS), append-only money, uniqueness ──
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'laundry_services', 'laundry_plans', 'laundry_customers', 'laundry_orders', 'laundry_charges',
    'laundry_payments', 'laundry_settings', 'laundry_idempotency_keys'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY partner_isolation ON %I USING (pgos_partner_visible(partner_id)) WITH CHECK (pgos_partner_visible(partner_id))',
      t
    );
  END LOOP;
END $$;

CREATE TRIGGER laundry_charges_append_only BEFORE UPDATE OR DELETE ON "laundry_charges"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();
CREATE TRIGGER laundry_payments_append_only BEFORE UPDATE OR DELETE ON "laundry_payments"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();

-- One live PLAN bill per customer per month; one ORDER charge per order; a row is reversed once.
CREATE UNIQUE INDEX laundry_charges_one_plan_per_period ON "laundry_charges" ("customer_id", "period_start")
  WHERE "kind" = 'PLAN' AND "reverses_charge_id" IS NULL;
CREATE UNIQUE INDEX laundry_charges_one_per_order ON "laundry_charges" ("order_id")
  WHERE "kind" = 'ORDER' AND "reverses_charge_id" IS NULL;
CREATE UNIQUE INDEX laundry_charges_reversed_once ON "laundry_charges" ("reverses_charge_id") WHERE "reverses_charge_id" IS NOT NULL;
CREATE UNIQUE INDEX laundry_payments_reversed_once ON "laundry_payments" ("reverses_payment_id") WHERE "reverses_payment_id" IS NOT NULL;

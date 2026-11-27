-- Database-level guards (FSD §3, §4, §6.6, §9, FR-4.5, FR-11.3).
-- These back up the API's own checks; a bug in the app must not be able to
-- double-book a bed, double-charge a period, edit the ledger or leak across orgs.

-- ── Ledger and audit rows are append-only ─────────────────────────────────
CREATE FUNCTION pgos_forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are append-only; write a reversing entry instead', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

CREATE TRIGGER charges_append_only BEFORE UPDATE OR DELETE ON "charges"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();
CREATE TRIGGER payments_append_only BEFORE UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();
CREATE TRIGGER deposit_entries_append_only BEFORE UPDATE OR DELETE ON "deposit_entries"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION pgos_forbid_mutation();

-- Expenses: only the approval fields may change (FR-7.2); never deleted.
CREATE FUNCTION pgos_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'expenses rows are append-only' USING ERRCODE = 'restrict_violation';
  END IF;
  IF (NEW.org_id, NEW.property_id, NEW.category, NEW.amount_paise, NEW.spent_on, NEW.method,
      NEW.reverses_expense_id, NEW.client_uuid, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM
     (OLD.org_id, OLD.property_id, OLD.category, OLD.amount_paise, OLD.spent_on, OLD.method,
      OLD.reverses_expense_id, OLD.client_uuid, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'expense amounts are never edited; reverse and re-enter'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER expenses_guard BEFORE UPDATE OR DELETE ON "expenses"
  FOR EACH ROW EXECUTE FUNCTION pgos_expense_guard();

-- ── Integrity ─────────────────────────────────────────────────────────────
-- FR-4.5: one RENT charge per stay per period.
CREATE UNIQUE INDEX "charges_one_rent_per_period"
  ON "charges" ("stay_id", "kind", "period_start")
  WHERE "kind" = 'RENT' AND "reverses_charge_id" IS NULL;

-- A payment is reversed at most once (FR-5.7).
CREATE UNIQUE INDEX "payments_one_reversal" ON "payments" ("reverses_payment_id")
  WHERE "reverses_payment_id" IS NOT NULL;
CREATE UNIQUE INDEX "expenses_one_reversal" ON "expenses" ("reverses_expense_id")
  WHERE "reverses_expense_id" IS NOT NULL;

-- A bed (or a whole room) has at most one open allocation.
CREATE UNIQUE INDEX "stay_allocations_one_open_per_bed" ON "stay_allocations" ("bed_id")
  WHERE "end_date" IS NULL AND "bed_id" IS NOT NULL;
CREATE UNIQUE INDEX "stay_allocations_one_open_per_room" ON "stay_allocations" ("room_id")
  WHERE "end_date" IS NULL AND "bed_id" IS NULL;

-- One pending invite per phone per organisation.
CREATE UNIQUE INDEX "invites_one_pending" ON "invites" ("org_id", "phone") WHERE "status" = 'PENDING';

ALTER TABLE "rooms" ADD CONSTRAINT "rooms_sharing_range" CHECK ("sharing" BETWEEN 1 AND 6);
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_rent_nonneg" CHECK ("room_rent_paise" IS NULL OR "room_rent_paise" >= 0);
ALTER TABLE "beds" ADD CONSTRAINT "beds_rent_nonneg" CHECK ("bed_rent_paise" >= 0);
ALTER TABLE "stays" ADD CONSTRAINT "stays_anchor_day" CHECK ("billing_anchor_day" BETWEEN 1 AND 31);
ALTER TABLE "stays" ADD CONSTRAINT "stays_deposit_nonneg" CHECK ("deposit_agreed_paise" >= 0);
ALTER TABLE "stay_allocations" ADD CONSTRAINT "stay_allocations_dates" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
ALTER TABLE "stay_allocations" ADD CONSTRAINT "stay_allocations_rent_nonneg" CHECK ("rent_paise" >= 0);
-- DISCOUNT rows are negative, other kinds positive; reversal rows carry the opposite sign.
ALTER TABLE "charges" ADD CONSTRAINT "charges_amount_sign" CHECK (
  "amount_paise" <> 0 AND (
    "reverses_charge_id" IS NOT NULL OR ("kind" = 'DISCOUNT') = ("amount_paise" < 0)
  )
);
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_sign" CHECK (
  "amount_paise" <> 0 AND ("reverses_payment_id" IS NOT NULL) = ("amount_paise" < 0)
);
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_amount_sign" CHECK (
  "amount_paise" <> 0 AND ("reverses_expense_id" IS NOT NULL) = ("amount_paise" < 0)
);
ALTER TABLE "deposit_entries" ADD CONSTRAINT "deposit_entries_amount_pos" CHECK ("amount_paise" > 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_amount_pos" CHECK ("amount_paise" > 0);
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_limit_nonneg" CHECK ("expense_limit_paise" IS NULL OR "expense_limit_paise" >= 0);

-- ── Row-level security by org_id (second guard, FSD §3) ────────────────────
-- The API runs each request in a transaction that sets app.org_id from the
-- JWT. System work (login lookups, jobs, public receipts) sets app.bypass_rls.
-- With neither set, org-scoped tables return no rows.
CREATE FUNCTION pgos_org_visible(row_org uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true), '') = 'on'
      OR row_org = nullif(current_setting('app.org_id', true), '')::uuid
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'memberships', 'invites', 'properties', 'rooms', 'beds', 'tenants', 'stays',
    'stay_allocations', 'charges', 'payments', 'payment_allocations', 'deposit_entries',
    'expenses', 'receipt_counters', 'message_log', 'audit_log', 'idempotency_keys'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id))',
      t
    );
  END LOOP;
END $$;

ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "organizations"
  USING (pgos_org_visible(id)) WITH CHECK (pgos_org_visible(id));

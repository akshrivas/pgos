-- PG ratings by verified residents (one per stay).
-- CreateTable
CREATE TABLE "property_ratings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "invited_by" UUID NOT NULL,
    "invited_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMPTZ(3),
    "hygiene" SMALLINT,
    "food" SMALLINT,
    "safety" SMALLINT,
    "study" SMALLINT,
    "maintenance" SMALLINT,
    "value" SMALLINT,
    "comment" TEXT NOT NULL DEFAULT '',
    "owner_reply" TEXT,
    "owner_reply_at" TIMESTAMPTZ(3),
    "hidden_at" TIMESTAMPTZ(3),
    "hidden_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "property_ratings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "property_ratings_stay_id_key" ON "property_ratings"("stay_id");

-- CreateIndex
CREATE UNIQUE INDEX "property_ratings_token_key" ON "property_ratings"("token");

-- CreateIndex
CREATE INDEX "property_ratings_property_id_submitted_at_idx" ON "property_ratings"("property_id", "submitted_at");

-- CreateIndex
CREATE INDEX "property_ratings_org_id_idx" ON "property_ratings"("org_id");

-- AddForeignKey
ALTER TABLE "property_ratings" ADD CONSTRAINT "property_ratings_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_ratings" ADD CONSTRAINT "property_ratings_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Scores are 1-5 when given.
ALTER TABLE "property_ratings" ADD CONSTRAINT "property_ratings_scores_check" CHECK (
  (hygiene IS NULL OR hygiene BETWEEN 1 AND 5) AND (food IS NULL OR food BETWEEN 1 AND 5) AND
  (safety IS NULL OR safety BETWEEN 1 AND 5) AND (study IS NULL OR study BETWEEN 1 AND 5) AND
  (maintenance IS NULL OR maintenance BETWEEN 1 AND 5) AND (value IS NULL OR value BETWEEN 1 AND 5)
);

-- Org data: the owner side goes through withOrg; the public rating page and the website read
-- through prisma.asSystem by token or for published listings only.
ALTER TABLE "property_ratings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "property_ratings" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "property_ratings"
  USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id));

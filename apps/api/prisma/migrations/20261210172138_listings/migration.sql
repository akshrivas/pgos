-- CreateEnum
CREATE TYPE "FoodOption" AS ENUM ('NONE', 'VEG', 'VEG_NONVEG');

-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

-- CreateTable
CREATE TABLE "property_listings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "locality" TEXT NOT NULL DEFAULT '',
    "headline" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "food" "FoodOption" NOT NULL DEFAULT 'NONE',
    "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "nearby" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rules" TEXT NOT NULL DEFAULT '',
    "contact_phone" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "map_url" TEXT,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "property_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enquiries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT,
    "move_in" DATE,
    "sharing" INTEGER,
    "status" "EnquiryStatus" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "property_listings_property_id_key" ON "property_listings"("property_id");

-- CreateIndex
CREATE UNIQUE INDEX "property_listings_slug_key" ON "property_listings"("slug");

-- CreateIndex
CREATE INDEX "property_listings_published_idx" ON "property_listings"("published");

-- CreateIndex
CREATE INDEX "enquiries_property_id_created_at_idx" ON "enquiries"("property_id", "created_at");

-- CreateIndex
CREATE INDEX "enquiries_phone_property_id_created_at_idx" ON "enquiries"("phone", "property_id", "created_at");

-- AddForeignKey
ALTER TABLE "property_listings" ADD CONSTRAINT "property_listings_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-level security: same org isolation as every other org table (see 20261127111500_guards).
-- Public search reads published listings through prisma.asSystem.
ALTER TABLE "property_listings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "property_listings" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "property_listings"
  USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id));
ALTER TABLE "enquiries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enquiries" FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "enquiries"
  USING (pgos_org_visible(org_id)) WITH CHECK (pgos_org_visible(org_id));

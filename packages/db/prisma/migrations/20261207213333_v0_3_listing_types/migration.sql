-- AlterTable
ALTER TABLE "catalog"."listings" ADD COLUMN     "listing_type" TEXT NOT NULL DEFAULT 'classic';

-- AlterTable
ALTER TABLE "search"."listing_documents" ADD COLUMN     "exposure" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "catalog"."fee_rules" (
    "id" UUID NOT NULL,
    "currency" TEXT NOT NULL,
    "listing_type" TEXT NOT NULL,
    "category_id" TEXT,
    "rate_bp" INTEGER NOT NULL,
    "fixed_fee_minor" BIGINT NOT NULL DEFAULT 0,
    "fixed_fee_below_minor" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "fee_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fee_rules_currency_listing_type_category_id_key" ON "catalog"."fee_rules"("currency", "listing_type", "category_id") NULLS NOT DISTINCT;

-- Only the two listing types the MVP sells with.
ALTER TABLE "catalog"."listings" ADD CONSTRAINT "listings_listing_type_check" CHECK ("listing_type" IN ('classic', 'premium'));
ALTER TABLE "catalog"."fee_rules" ADD CONSTRAINT "fee_rules_listing_type_check" CHECK ("listing_type" IN ('classic', 'premium'));
ALTER TABLE "catalog"."fee_rules" ADD CONSTRAINT "fee_rules_rate_bp_check" CHECK ("rate_bp" BETWEEN 0 AND 10000);

-- Default (simulated) COP fees: Classic 12 %, Premium 16.5 %, plus COP 2,900 per unit below
-- COP 60,000. Category overrides come with the demo catalogue (seed-demo).
INSERT INTO "catalog"."fee_rules" ("id", "currency", "listing_type", "category_id", "rate_bp", "fixed_fee_minor", "fixed_fee_below_minor") VALUES
  ('01930000-0000-7000-8000-000000000001', 'COP', 'classic', NULL, 1200, 290000, 6000000),
  ('01930000-0000-7000-8000-000000000002', 'COP', 'premium', NULL, 1650, 290000, 6000000);

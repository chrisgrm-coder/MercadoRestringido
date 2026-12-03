-- AlterTable
ALTER TABLE "catalog"."listings" ADD COLUMN     "original_price_minor" BIGINT;

-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN     "variation_id" UUID,
ADD COLUMN     "variation_label" TEXT;

-- CreateTable
CREATE TABLE "catalog"."attributes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'text',
    "unit" TEXT,

    CONSTRAINT "attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."category_attributes" (
    "category_id" TEXT NOT NULL,
    "attribute_id" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "filterable" BOOLEAN NOT NULL DEFAULT false,
    "is_variation" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "category_attributes_pkey" PRIMARY KEY ("category_id","attribute_id")
);

-- CreateTable
CREATE TABLE "catalog"."listing_attributes" (
    "listing_id" UUID NOT NULL,
    "attribute_id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "value_number" DOUBLE PRECISION,

    CONSTRAINT "listing_attributes_pkey" PRIMARY KEY ("listing_id","attribute_id")
);

-- CreateTable
CREATE TABLE "catalog"."listing_variations" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "combination" JSONB NOT NULL,
    "combination_key" TEXT NOT NULL,
    "available_quantity" INTEGER NOT NULL,
    "sold_quantity" INTEGER NOT NULL DEFAULT 0,
    "picture_url" TEXT,

    CONSTRAINT "listing_variations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listing_attributes_attribute_id_value_idx" ON "catalog"."listing_attributes"("attribute_id", "value");

-- CreateIndex
CREATE UNIQUE INDEX "listing_variations_listing_id_combination_key_key" ON "catalog"."listing_variations"("listing_id", "combination_key");

-- AddForeignKey
ALTER TABLE "catalog"."category_attributes" ADD CONSTRAINT "category_attributes_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "catalog"."categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."category_attributes" ADD CONSTRAINT "category_attributes_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "catalog"."attributes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."listing_attributes" ADD CONSTRAINT "listing_attributes_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "catalog"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."listing_attributes" ADD CONSTRAINT "listing_attributes_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "catalog"."attributes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."listing_variations" ADD CONSTRAINT "listing_variations_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "catalog"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: a variation's stock can never go negative (see CatalogReader.reserveStock).
ALTER TABLE "catalog"."listing_variations"
  ADD CONSTRAINT "listing_variations_available_quantity_check" CHECK ("available_quantity" >= 0);

-- Hand-written: accent-insensitive matching for the PostgreSQL search fallback.
CREATE EXTENSION IF NOT EXISTS unaccent;

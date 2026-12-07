-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "search";

-- CreateTable
CREATE TABLE "search"."listing_documents" (
    "id" UUID NOT NULL,
    "search_text" TEXT NOT NULL,
    "category_ids" TEXT[],
    "price" DOUBLE PRECISION NOT NULL,
    "condition" TEXT NOT NULL,
    "free_shipping" BOOLEAN NOT NULL,
    "has_discount" BOOLEAN NOT NULL,
    "sold_quantity" INTEGER NOT NULL,
    "listed_at" TIMESTAMPTZ(3) NOT NULL,
    "attrs" JSONB NOT NULL,
    "document" JSONB NOT NULL,

    CONSTRAINT "listing_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listing_documents_category_ids_idx" ON "search"."listing_documents" USING GIN ("category_ids");

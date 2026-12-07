-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "questions";

-- CreateTable
CREATE TABLE "questions"."questions" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "listing_title" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "asker_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "answer" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "answered_at" TIMESTAMPTZ(3),

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "questions_listing_id_created_at_idx" ON "questions"."questions"("listing_id", "created_at");

-- CreateIndex
CREATE INDEX "questions_seller_id_answered_at_created_at_idx" ON "questions"."questions"("seller_id", "answered_at", "created_at");

-- CreateIndex
CREATE INDEX "questions_asker_id_listing_id_idx" ON "questions"."questions"("asker_id", "listing_id");

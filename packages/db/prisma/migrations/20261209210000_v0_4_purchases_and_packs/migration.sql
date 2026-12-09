-- v0.4 block B: purchases (one payment) made of packs (one per seller) made of orders.
-- Existing orders become one-order purchases: the purchase and the pack reuse the order id,
-- so payments keep pointing at the right row once order_id is renamed to purchase_id.

-- CreateTable
CREATE TABLE "ordering"."purchases" (
    "id" UUID NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "subtotal_minor" BIGINT NOT NULL,
    "shipping_minor" BIGINT NOT NULL,
    "total_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "shipping_address" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "charging_since" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordering"."packs" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "subtotal_minor" BIGINT NOT NULL,
    "shipping_minor" BIGINT NOT NULL,
    "total_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "packs_pkey" PRIMARY KEY ("id")
);

-- Backfill: one purchase and one pack per existing order. Unpaid ones get a 30-minute
-- reservation from when they were placed, so the expiry job gives their stock back.
INSERT INTO "ordering"."purchases"
    ("id", "buyer_id", "status", "source", "subtotal_minor", "shipping_minor", "total_minor",
     "currency", "shipping_address", "expires_at", "paid_at", "created_at", "updated_at")
SELECT "id", "buyer_id",
       CASE WHEN "status" = 'cancelled' THEN 'expired' ELSE "status" END,
       'buy_now', "total_minor" - "shipping_minor", "shipping_minor", "total_minor",
       "currency", "shipping_address", "created_at" + INTERVAL '30 minutes', "paid_at",
       "created_at", "updated_at"
  FROM "ordering"."orders";

INSERT INTO "ordering"."packs"
    ("id", "purchase_id", "buyer_id", "seller_id", "subtotal_minor", "shipping_minor",
     "total_minor", "currency", "created_at")
SELECT "id", "id", "buyer_id", "seller_id", "total_minor" - "shipping_minor", "shipping_minor",
       "total_minor", "currency", "created_at"
  FROM "ordering"."orders";

-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN "purchase_id" UUID, ADD COLUMN "pack_id" UUID;
UPDATE "ordering"."orders" SET "purchase_id" = "id", "pack_id" = "id";
ALTER TABLE "ordering"."orders" ALTER COLUMN "purchase_id" SET NOT NULL,
    ALTER COLUMN "pack_id" SET NOT NULL;

-- Payments now charge a purchase (same ids as the backfilled purchases).
ALTER TABLE "payments"."payments" RENAME COLUMN "order_id" TO "purchase_id";
ALTER INDEX "payments"."payments_order_id_idx" RENAME TO "payments_purchase_id_idx";

-- CreateIndex
CREATE INDEX "purchases_buyer_id_created_at_idx" ON "ordering"."purchases"("buyer_id", "created_at");

-- CreateIndex
CREATE INDEX "purchases_status_expires_at_idx" ON "ordering"."purchases"("status", "expires_at");

-- CreateIndex
CREATE INDEX "packs_purchase_id_idx" ON "ordering"."packs"("purchase_id");

-- CreateIndex
CREATE INDEX "packs_seller_id_created_at_idx" ON "ordering"."packs"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "orders_purchase_id_idx" ON "ordering"."orders"("purchase_id");

-- CreateIndex
CREATE INDEX "orders_pack_id_idx" ON "ordering"."orders"("pack_id");

-- AddForeignKey
ALTER TABLE "ordering"."packs" ADD CONSTRAINT "packs_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "ordering"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordering"."orders" ADD CONSTRAINT "orders_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "ordering"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordering"."orders" ADD CONSTRAINT "orders_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "ordering"."packs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

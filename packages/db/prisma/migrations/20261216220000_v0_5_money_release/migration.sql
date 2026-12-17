-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN     "seller_shipping_minor" BIGINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "wallet"."releases" (
    "order_id" UUID NOT NULL,
    "seller_id" TEXT NOT NULL,
    "release_at" TIMESTAMPTZ(3) NOT NULL,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "releases_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "wallet"."bank_accounts" (
    "user_id" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "holder_name" TEXT NOT NULL,
    "document_number" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "wallet"."withdrawals" (
    "id" UUID NOT NULL,
    "seller_id" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "status_detail" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "account_type" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "holder_name" TEXT NOT NULL,
    "document_number" TEXT NOT NULL,
    "psp_payout_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "releases_released_at_release_at_idx" ON "wallet"."releases"("released_at", "release_at");

-- CreateIndex
CREATE INDEX "releases_seller_id_released_at_idx" ON "wallet"."releases"("seller_id", "released_at");

-- CreateIndex
CREATE INDEX "withdrawals_seller_id_created_at_idx" ON "wallet"."withdrawals"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "withdrawals_status_idx" ON "wallet"."withdrawals"("status");

-- CreateIndex
CREATE UNIQUE INDEX "withdrawals_seller_id_idempotency_key_key" ON "wallet"."withdrawals"("seller_id", "idempotency_key");

-- Sales delivered before this release get their money 3 days after the delivery too.
INSERT INTO "wallet"."releases" ("order_id", "seller_id", "release_at")
SELECT (item->>'orderId')::uuid, s."seller_id", s."delivered_at" + INTERVAL '3 days'
  FROM "shipping"."shipments" s, jsonb_array_elements(s."items") AS item
 WHERE s."status" = 'delivered' AND s."delivered_at" IS NOT NULL
ON CONFLICT DO NOTHING;

-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN     "cancel_reason" TEXT,
ADD COLUMN     "cancelled_at" TIMESTAMPTZ(3),
ADD COLUMN     "cancelled_by" TEXT;

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "ordering"."orders"("status");

-- CreateIndex
CREATE INDEX "shipments_buyer_id_created_at_idx" ON "shipping"."shipments"("buyer_id", "created_at");

-- Until now only sellers could cancel a paid order, and they gave no reason.
UPDATE "ordering"."orders"
   SET "cancelled_by" = 'seller', "cancelled_at" = "refunded_at"
 WHERE "status" = 'refunded';

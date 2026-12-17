-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "shipping";

-- AlterTable
ALTER TABLE "ordering"."packs" ADD COLUMN     "shipping_zone" TEXT NOT NULL DEFAULT 'local';

-- CreateTable
CREATE TABLE "shipping"."shipments" (
    "id" UUID NOT NULL,
    "pack_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "tracking_number" TEXT NOT NULL,
    "origin" JSONB,
    "destination" JSONB NOT NULL,
    "items" JSONB NOT NULL,
    "handling_deadline" TIMESTAMPTZ(3) NOT NULL,
    "estimated_delivery" TIMESTAMPTZ(3) NOT NULL,
    "dispatched_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "next_event_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping"."shipment_events" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "step" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shipments_pack_id_key" ON "shipping"."shipments"("pack_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_tracking_number_key" ON "shipping"."shipments"("tracking_number");

-- CreateIndex
CREATE INDEX "shipments_status_next_event_at_idx" ON "shipping"."shipments"("status", "next_event_at");

-- CreateIndex
CREATE INDEX "shipments_seller_id_created_at_idx" ON "shipping"."shipments"("seller_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "shipment_events_shipment_id_step_key" ON "shipping"."shipment_events"("shipment_id", "step");

-- AddForeignKey
ALTER TABLE "shipping"."shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipping"."shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Packs paid before v0.5 get a shipment too, ready for their seller to print the label. The
-- deadlines start now (simulated time), so nobody is late because of the upgrade.
INSERT INTO "shipping"."shipments" (
    "id", "pack_id", "purchase_id", "buyer_id", "seller_id", "status", "step", "zone",
    "tracking_number", "destination", "items", "handling_deadline", "estimated_delivery",
    "created_at", "updated_at")
SELECT gen_random_uuid(), p."id", p."purchase_id", p."buyer_id", p."seller_id",
       'handling', 'ready_to_print', 'local',
       'MR' || lpad((row_number() OVER (ORDER BY p."created_at", p."id"))::text, 10, '0'),
       pu."shipping_address", o."items",
       clock."now" + INTERVAL '4 days', clock."now" + INTERVAL '5 days', pu."paid_at", clock."now"
  FROM "ordering"."packs" p
  JOIN "ordering"."purchases" pu ON pu."id" = p."purchase_id" AND pu."paid_at" IS NOT NULL
  JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
                 'orderId', x."id",
                 'title', CASE WHEN x."variation_label" IS NULL THEN x."title"
                               ELSE x."title" || ' (' || x."variation_label" || ')' END,
                 'quantity', x."quantity") ORDER BY x."id") AS "items"
          FROM "ordering"."orders" x
         WHERE x."pack_id" = p."id" AND x."status" = 'paid') o ON o."items" IS NOT NULL
 CROSS JOIN (
        SELECT now() + COALESCE((SELECT "offset_ms" FROM "platform"."sim_clock" WHERE "id" = 1), 0)
                     * INTERVAL '1 millisecond' AS "now") clock;

INSERT INTO "shipping"."shipment_events" ("id", "shipment_id", "step", "at")
SELECT gen_random_uuid(), "id", 'ready_to_print', "created_at" FROM "shipping"."shipments";

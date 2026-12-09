-- CreateTable
CREATE TABLE "ordering"."carts" (
    "id" UUID NOT NULL,
    "owner_id" TEXT,
    "guest_token" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordering"."cart_items" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "variation_id" UUID,
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carts_owner_id_key" ON "ordering"."carts"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "carts_guest_token_key" ON "ordering"."carts"("guest_token");

-- CreateIndex
CREATE INDEX "cart_items_cart_id_idx" ON "ordering"."cart_items"("cart_id");

-- AddForeignKey
ALTER TABLE "ordering"."cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "ordering"."carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

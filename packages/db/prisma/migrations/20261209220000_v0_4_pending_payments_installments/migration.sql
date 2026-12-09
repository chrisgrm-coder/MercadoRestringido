-- AlterTable
ALTER TABLE "ordering"."purchases" ADD COLUMN     "max_installments" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "payments"."payments" ADD COLUMN     "installments" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "payments_psp_payment_id_idx" ON "payments"."payments"("psp_payment_id");

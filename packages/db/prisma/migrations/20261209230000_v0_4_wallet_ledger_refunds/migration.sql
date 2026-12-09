-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "wallet";

-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN     "refunded_at" TIMESTAMPTZ(3),
ADD COLUMN     "sale_fee_minor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payments"."payments" ADD COLUMN     "refunded_minor" BIGINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payments"."refunds" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "psp_refund_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet"."ledger_transactions" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet"."ledger_entries" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "account" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refunds_order_id_key" ON "payments"."refunds"("order_id");

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "payments"."refunds"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transactions_type_reference_key" ON "wallet"."ledger_transactions"("type", "reference");

-- CreateIndex
CREATE INDEX "ledger_entries_account_created_at_idx" ON "wallet"."ledger_entries"("account", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_transaction_id_idx" ON "wallet"."ledger_entries"("transaction_id");

-- AddForeignKey
ALTER TABLE "wallet"."ledger_entries" ADD CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "wallet"."ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Double entry, enforced by the database: when a transaction commits, the entries of every
-- ledger transaction it touched must add up to zero, in a single currency.
CREATE FUNCTION "wallet"."check_ledger_balanced"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  total NUMERIC;
  currencies INTEGER;
BEGIN
  SELECT COALESCE(SUM(amount_minor), 0), COUNT(DISTINCT currency)
    INTO total, currencies
    FROM "wallet"."ledger_entries"
   WHERE transaction_id = NEW.transaction_id;
  IF total <> 0 OR currencies > 1 THEN
    RAISE EXCEPTION 'Ledger transaction % is not balanced (sum %, % currencies)',
      NEW.transaction_id, total, currencies;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "ledger_entries_balanced"
  AFTER INSERT ON "wallet"."ledger_entries"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "wallet"."check_ledger_balanced"();

-- Append-only: history is corrected with new (reversing) transactions, never edited.
CREATE FUNCTION "wallet"."forbid_ledger_changes"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The ledger is append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME;
END $$;

CREATE TRIGGER "ledger_entries_append_only"
  BEFORE UPDATE OR DELETE ON "wallet"."ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "wallet"."forbid_ledger_changes"();

CREATE TRIGGER "ledger_transactions_append_only"
  BEFORE UPDATE OR DELETE ON "wallet"."ledger_transactions"
  FOR EACH ROW EXECUTE FUNCTION "wallet"."forbid_ledger_changes"();

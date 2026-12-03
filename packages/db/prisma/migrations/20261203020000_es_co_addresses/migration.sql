-- AlterTable
ALTER TABLE "identity"."addresses" ALTER COLUMN "zip_code" DROP NOT NULL,
ALTER COLUMN "country" SET DEFAULT 'CO';


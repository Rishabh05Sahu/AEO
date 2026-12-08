-- AlterTable
ALTER TABLE "product_mentions" ADD COLUMN     "prompted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "unrecognized" BOOLEAN NOT NULL DEFAULT false;

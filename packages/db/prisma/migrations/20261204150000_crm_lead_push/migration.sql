-- AlterTable
ALTER TABLE "crm_connections" ADD COLUMN     "push_leads" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "crm_contact_id" TEXT,
ADD COLUMN     "crm_error" TEXT,
ADD COLUMN     "crm_status" TEXT;

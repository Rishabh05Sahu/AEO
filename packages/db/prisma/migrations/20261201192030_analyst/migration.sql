-- CreateTable
CREATE TABLE "analyst_conversations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "analyst_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analyst_messages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "paragraphs" JSONB NOT NULL DEFAULT '[]',
    "actions" JSONB NOT NULL DEFAULT '[]',
    "limitations" TEXT NOT NULL DEFAULT '',
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "dropped" JSONB NOT NULL DEFAULT '{}',
    "error_message" TEXT,
    "engine" TEXT,
    "model" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMP(3),

    CONSTRAINT "analyst_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analyst_conversations_organization_id_user_id_updated_at_idx" ON "analyst_conversations"("organization_id", "user_id", "updated_at");

-- CreateIndex
CREATE INDEX "analyst_messages_organization_id_conversation_id_created_at_idx" ON "analyst_messages"("organization_id", "conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "analyst_conversations" ADD CONSTRAINT "analyst_conversations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analyst_conversations" ADD CONSTRAINT "analyst_conversations_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analyst_messages" ADD CONSTRAINT "analyst_messages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analyst_messages" ADD CONSTRAINT "analyst_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "analyst_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Conversations are private: rows are visible only to the member who owns them (user context),
-- inside their organization. The worker answers as that member (withTenantUser).
ALTER TABLE analyst_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE analyst_conversations FORCE ROW LEVEL SECURITY;
CREATE POLICY analyst_conversations_owner ON analyst_conversations FOR ALL
  USING (organization_id = app_current_org_id() AND user_id = app_current_user_id())
  WITH CHECK (organization_id = app_current_org_id() AND user_id = app_current_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON analyst_conversations TO agp_app;

ALTER TABLE analyst_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE analyst_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY analyst_messages_owner ON analyst_messages FOR ALL
  USING (organization_id = app_current_org_id() AND user_id = app_current_user_id())
  WITH CHECK (organization_id = app_current_org_id() AND user_id = app_current_user_id());
GRANT SELECT, INSERT, UPDATE ON analyst_messages TO agp_app;

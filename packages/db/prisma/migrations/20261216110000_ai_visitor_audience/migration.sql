-- C2.6: Meta website custom audience of AI-assistant visitors who did not buy (pixel rule).
ALTER TABLE "ad_platform_connections" ADD COLUMN "ai_visitor_audience_id" TEXT;

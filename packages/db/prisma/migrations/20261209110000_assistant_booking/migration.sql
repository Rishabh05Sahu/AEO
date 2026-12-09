-- CNV-02: booking link offered by the website assistant when it hands a visitor to sales.
ALTER TABLE "tracking_sites" ADD COLUMN "assistant_booking_url" TEXT;

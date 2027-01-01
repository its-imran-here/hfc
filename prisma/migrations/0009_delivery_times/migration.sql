-- Delivery schedule per location + today's delay override (Rashid feedback,
-- Oct 2026 mockups): members see Estimated Delivery on their order card.
ALTER TABLE "Office" ADD COLUMN "lunchDelivery" TEXT NOT NULL DEFAULT '12:30';
ALTER TABLE "Office" ADD COLUMN "dinnerDelivery" TEXT NOT NULL DEFAULT '20:30';

CREATE TABLE "DeliveryDelay" (
    "officeId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "slot" "Slot" NOT NULL,
    "delayMinutes" INTEGER NOT NULL,
    CONSTRAINT "DeliveryDelay_pkey" PRIMARY KEY ("officeId", "date", "slot")
);

ALTER TABLE "DeliveryDelay" ADD CONSTRAINT "DeliveryDelay_officeId_fkey"
    FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE;

/*
  Warnings:

  - You are about to drop the column `bundleName` on the `i3_audit_campaigns` table. All the data in the column will be lost.
  - You are about to drop the column `bundleName` on the `i3_audits` table. All the data in the column will be lost.
  - You are about to drop the column `campaignName` on the `i3_audits` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "i3_audits" DROP CONSTRAINT "i3_audits_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "i3_audits" DROP CONSTRAINT "i3_audits_requestId_fkey";

-- AlterTable
ALTER TABLE "i3_audit_campaigns" DROP COLUMN "bundleName";

-- AlterTable
ALTER TABLE "i3_audits" DROP COLUMN "bundleName",
DROP COLUMN "campaignName";

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "i3_audit_campaigns"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "i3_audit_requests"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

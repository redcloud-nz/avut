/*
  Warnings:

  - You are about to drop the column `sentAt` on the `i3_audit_campaigns` table. All the data in the column will be lost.
  - You are about to drop the column `sentById` on the `i3_audit_campaigns` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "i3_audit_campaigns" DROP CONSTRAINT "i3_audit_campaigns_sentById_fkey";

-- AlterTable
ALTER TABLE "i3_audit_campaigns" DROP COLUMN "sentAt",
DROP COLUMN "sentById";

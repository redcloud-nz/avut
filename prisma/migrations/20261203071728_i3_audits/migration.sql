/*
  Warnings:

  - You are about to drop the `self_audit_campaigns` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `self_audit_requests` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "I3Auditor" AS ENUM ('Member', 'Officer');

-- CreateEnum
CREATE TYPE "I3AuditDeliveryStatus" AS ENUM ('Unsent', 'Pending', 'Sent', 'Failed', 'NoEmail');

-- DropForeignKey
ALTER TABLE "self_audit_campaigns" DROP CONSTRAINT "self_audit_campaigns_bundleId_fkey";

-- DropForeignKey
ALTER TABLE "self_audit_campaigns" DROP CONSTRAINT "self_audit_campaigns_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "self_audit_campaigns" DROP CONSTRAINT "self_audit_campaigns_sentById_fkey";

-- DropForeignKey
ALTER TABLE "self_audit_campaigns" DROP CONSTRAINT "self_audit_campaigns_teamId_fkey";

-- DropForeignKey
ALTER TABLE "self_audit_requests" DROP CONSTRAINT "self_audit_requests_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "self_audit_requests" DROP CONSTRAINT "self_audit_requests_formInstanceId_fkey";

-- DropForeignKey
ALTER TABLE "self_audit_requests" DROP CONSTRAINT "self_audit_requests_organizationId_fkey";

-- DropTable
DROP TABLE "self_audit_campaigns";

-- DropTable
DROP TABLE "self_audit_requests";

-- DropEnum
DROP TYPE "SelfAuditDeliveryStatus";

-- CreateTable
CREATE TABLE "i3_audit_campaigns" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "d4hTeamId" INTEGER NOT NULL,
    "d4hTeamName" TEXT NOT NULL,
    "bundleId" TEXT,
    "bundleName" TEXT NOT NULL,
    "templates" JSONB NOT NULL,
    "auditor" "I3Auditor" NOT NULL DEFAULT 'Member',
    "status" "RecordStatus" NOT NULL DEFAULT 'Active',
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "i3_audit_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "i3_audit_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "d4hMemberId" INTEGER NOT NULL,
    "memberName" TEXT NOT NULL,
    "email" TEXT,
    "heldItems" JSONB NOT NULL,
    "tokenHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "deliveryStatus" "I3AuditDeliveryStatus" NOT NULL,
    "sentAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "formInstanceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "i3_audit_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "i3_audits" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "d4hTeamId" INTEGER NOT NULL,
    "d4hTeamName" TEXT NOT NULL,
    "campaignId" TEXT,
    "campaignName" TEXT,
    "requestId" TEXT,
    "d4hMemberId" INTEGER NOT NULL,
    "memberName" TEXT NOT NULL,
    "bundleId" TEXT,
    "bundleName" TEXT NOT NULL,
    "templates" JSONB NOT NULL,
    "heldItems" JSONB NOT NULL,
    "answers" JSONB NOT NULL,
    "auditor" "I3Auditor" NOT NULL,
    "recordedById" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "formInstanceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "i3_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "i3_audit_campaigns_organizationId_idx" ON "i3_audit_campaigns"("organizationId");

-- CreateIndex
CREATE INDEX "i3_audit_campaigns_teamId_idx" ON "i3_audit_campaigns"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "i3_audit_requests_tokenHash_key" ON "i3_audit_requests"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "i3_audit_requests_formInstanceId_key" ON "i3_audit_requests"("formInstanceId");

-- CreateIndex
CREATE UNIQUE INDEX "i3_audit_requests_campaignId_d4hMemberId_key" ON "i3_audit_requests"("campaignId", "d4hMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "i3_audits_requestId_key" ON "i3_audits"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "i3_audits_formInstanceId_key" ON "i3_audits"("formInstanceId");

-- CreateIndex
CREATE INDEX "i3_audits_organizationId_idx" ON "i3_audits"("organizationId");

-- CreateIndex
CREATE INDEX "i3_audits_teamId_idx" ON "i3_audits"("teamId");

-- CreateIndex
CREATE INDEX "i3_audits_campaignId_idx" ON "i3_audits"("campaignId");

-- CreateIndex
CREATE INDEX "i3_audits_organizationId_d4hMemberId_idx" ON "i3_audits"("organizationId", "d4hMemberId");

-- AddForeignKey
ALTER TABLE "i3_audit_campaigns" ADD CONSTRAINT "i3_audit_campaigns_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audit_campaigns" ADD CONSTRAINT "i3_audit_campaigns_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audit_campaigns" ADD CONSTRAINT "i3_audit_campaigns_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "i3_bundles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audit_campaigns" ADD CONSTRAINT "i3_audit_campaigns_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audit_requests" ADD CONSTRAINT "i3_audit_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audit_requests" ADD CONSTRAINT "i3_audit_requests_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "i3_audit_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audit_requests" ADD CONSTRAINT "i3_audit_requests_formInstanceId_fkey" FOREIGN KEY ("formInstanceId") REFERENCES "form_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "i3_audit_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "i3_audit_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "i3_bundles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "i3_audits" ADD CONSTRAINT "i3_audits_formInstanceId_fkey" FOREIGN KEY ("formInstanceId") REFERENCES "form_instances"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

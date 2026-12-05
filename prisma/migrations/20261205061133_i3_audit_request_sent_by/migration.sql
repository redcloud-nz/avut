-- AlterTable
ALTER TABLE "i3_audit_requests" ADD COLUMN     "sentById" TEXT;

-- AddForeignKey
ALTER TABLE "i3_audit_requests" ADD CONSTRAINT "i3_audit_requests_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

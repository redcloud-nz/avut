/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import { I3AuditId, type I3AuditResponseData } from "@/lib/schemas/i3-audit";

/** Seed the `I3Audit` a member's submit leaves for a request, from the request and its campaign. */
export async function seedI3Audit(
    db: PrismaClient,
    requestId: string,
    { answers, submittedAt }: { answers: I3AuditResponseData; submittedAt: Date },
): Promise<I3AuditId> {
    const request = await db.i3AuditRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: { campaign: true },
    });
    const { campaign } = request;
    const id = I3AuditId.create();
    await db.i3Audit.create({
        data: {
            id,
            organizationId: request.organizationId,
            teamId: campaign.teamId,
            d4hTeamId: campaign.d4hTeamId,
            d4hTeamName: campaign.d4hTeamName,
            campaignId: campaign.id,
            campaignName: campaign.name,
            requestId,
            d4hMemberId: request.d4hMemberId,
            memberName: request.memberName,
            bundleId: campaign.bundleId,
            bundleName: campaign.bundleName,
            templates: campaign.templates ?? [],
            heldItems: request.heldItems ?? [],
            answers,
            auditor: "Member",
            submittedAt,
            formInstanceId: request.formInstanceId,
        },
    });
    return id;
}

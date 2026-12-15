/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { D4HEquipmentListItem } from "@/lib/schemas/d4h/equipment-item";
import {
    I3AuditId,
    I3AuditSessionId,
    type I3AuditResponseData,
    type I3AuditSaveVersion,
} from "@/lib/schemas/i3-audit";
import type { I3AuditIssuedItem } from "@/server/services/i3-audit-snapshot";

/** The D4H team `item`s belong to. */
export const TEAM_ID = 7;

/** An OPERATIONAL D4H item of the kind, issued to the member. */
export function item(
    id: number,
    holderId: number,
    kindId: number,
    overrides: Partial<D4HEquipmentListItem> = {},
): I3AuditIssuedItem {
    return {
        id,
        ref: String(id).padStart(6, "0"),
        status: "OPERATIONAL",
        serial: null,
        owner: { resourceType: "Team", id: TEAM_ID },
        category: { resourceType: "EquipmentCategory", id: 1 },
        kind: { resourceType: "EquipmentKind", id: kindId, title: "Kind" },
        brand: { resourceType: "EquipmentBrand", id: null },
        model: null,
        notes: "",
        parents: [],
        dateExpires: null,
        dateFirstUse: null,
        dateManufactured: null,
        datePurchased: null,
        dateRetired: null,
        dateWarranty: null,
        location: { resourceType: "Member", id: holderId },
        holder: { id: holderId },
        ...overrides,
    };
}

/** What a just-opened officer's form sends with its first save: based on the form as it stands. */
export async function firstSaveVersion(
    db: PrismaClient,
    form: Prisma.FormInstanceWhereInput,
): Promise<I3AuditSaveVersion> {
    const { updatedAt } = await db.formInstance.findFirstOrThrow({ where: form });
    return { savedAt: updatedAt, save: { sessionId: I3AuditSessionId.create(), number: 1 } };
}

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
            requestId,
            d4hMemberId: request.d4hMemberId,
            memberName: request.memberName,
            bundleId: campaign.bundleId,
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

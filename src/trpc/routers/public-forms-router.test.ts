/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { checkBotId } from "botid/server";
import { addDays } from "date-fns";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NOT_NEEDED } from "@/lib/i3-audit-types";
import { EMPTY_ANSWER } from "@/lib/i3-audit-validate";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditRequestId,
    type I3AuditResponseData,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { hashLinkToken } from "@/server/link-token";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { publicFormsRouter } from "./public-forms-router";

vi.mock("botid/server", () => ({
    checkBotId: vi.fn(),
}));

const TEAM_ID = 7;

const gloves: I3AuditTemplate = {
    id: "gloves",
    category: "PPE",
    name: "Gloves",
    variants: [],
    requireSN: false,
    sized: true,
    sizeOptional: true,
    sizeOptions: [],
};

const unanswered: I3AuditResponseData = { held: {}, missing: {}, extras: [], comments: "" };
const complete: I3AuditResponseData = {
    ...unanswered,
    missing: { [gloves.id]: { ...EMPTY_ANSWER, has: "no", wantVariantId: NOT_NEEDED } },
};

describe("publicFormsRouter audit", () => {
    const S = {
        org: OrganizationId.create(),
        team: TeamId.create(),
        check: I3AuditCampaignId.create(),
    };
    const db = createMockPrisma();
    let seeded = 0;

    beforeAll(async () => {
        await db.organization.create({
            data: { id: S.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.team.create({ data: { id: S.team, organizationId: S.org, name: "Rescue" } });
        await db.i3AuditCampaign.create({
            data: {
                id: S.check,
                organizationId: S.org,
                name: "Responder Nov 2026",
                teamId: S.team,
                d4hTeamId: TEAM_ID,
                d4hTeamName: "Rescue Team",
                bundleName: "Responder",
                templates: [gloves],
                sentAt: new Date(),
            },
        });
    });

    beforeEach(() => {
        vi.mocked(checkBotId).mockResolvedValue({ isBot: false } as Awaited<
            ReturnType<typeof checkBotId>
        >);
    });

    /** A fresh request with a live link. */
    async function seedRequest() {
        seeded++;
        const token = `router-token-${seeded}`;
        const id = I3AuditRequestId.create();
        const formInstanceId = FormInstanceId.create();
        await db.formInstance.create({
            data: {
                id: formInstanceId,
                formKey: "d4h-i3-audit",
                organizationId: S.org,
                userId: null,
                formData: unanswered,
                formStatus: "Draft",
            },
        });
        await db.i3AuditRequest.create({
            data: {
                id,
                organizationId: S.org,
                campaignId: S.check,
                d4hMemberId: seeded,
                memberName: "Kim Tan",
                email: "kim@example.com",
                heldItems: [],
                tokenHash: hashLinkToken(token),
                expiresAt: addDays(new Date(), 14),
                deliveryStatus: "Sent",
                formInstanceId,
            },
        });
        return { token, id };
    }

    function anonymous() {
        return publicFormsRouter.createCaller({
            ...createAuthenticatedMockContext({ user: { id: UserId.create() }, prisma: db }),
            auth: null,
        });
    }

    it("answers an unknown token not-found, and refuses its writes NOT_FOUND", async () => {
        const caller = anonymous();
        const token = "no-such-token";
        expect(await caller.getI3AuditByToken({ slug: "acme", token })).toEqual({
            state: "not-found",
        });
        for (const call of [
            () => caller.openI3AuditByToken({ slug: "acme", token }),
            () => caller.saveI3AuditDraftByToken({ slug: "acme", token, formData: complete }),
            () => caller.submitI3AuditByToken({ slug: "acme", token, formData: complete }),
            () => caller.reopenI3AuditByToken({ slug: "acme", token }),
        ]) {
            await expect(call()).rejects.toMatchObject({
                code: "NOT_FOUND",
                message: "This link has expired or isn't valid.",
            });
        }
    });

    it("refuses an answer that isn't an audit answer", async () => {
        const { token } = await seedRequest();
        const own = { ...complete.missing[gloves.id], has: "own" };
        await expect(
            anonymous().saveI3AuditDraftByToken({
                slug: "acme",
                token,
                formData: { ...complete, missing: { [gloves.id]: own } } as never,
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("refuses an incomplete submit BAD_REQUEST", async () => {
        const { token } = await seedRequest();
        await expect(
            anonymous().submitI3AuditByToken({ slug: "acme", token, formData: unanswered }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("refuses a bot's submit FORBIDDEN, storing nothing", async () => {
        vi.mocked(checkBotId).mockResolvedValue({ isBot: true } as Awaited<
            ReturnType<typeof checkBotId>
        >);
        const { token, id } = await seedRequest();

        await expect(
            anonymous().submitI3AuditByToken({ slug: "acme", token, formData: complete }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(await db.i3AuditRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({
            submittedAt: null,
        });
    });

    it("saves, submits, refuses a later save CONFLICT, and reopens", async () => {
        const caller = anonymous();
        const { token } = await seedRequest();

        await caller.openI3AuditByToken({ slug: "acme", token });
        await caller.saveI3AuditDraftByToken({ slug: "acme", token, formData: complete });
        await caller.submitI3AuditByToken({ slug: "acme", token, formData: complete });
        expect(await caller.getI3AuditByToken({ slug: "acme", token })).toMatchObject({
            state: "ok",
            formStatus: "Submitted",
            submittedData: complete,
        });

        await expect(
            caller.saveI3AuditDraftByToken({ slug: "acme", token, formData: unanswered }),
        ).rejects.toMatchObject({ code: "CONFLICT" });

        await caller.reopenI3AuditByToken({ slug: "acme", token });
        expect(await caller.getI3AuditByToken({ slug: "acme", token })).toMatchObject({
            formStatus: "Draft",
            submittedData: complete,
        });
    });
});

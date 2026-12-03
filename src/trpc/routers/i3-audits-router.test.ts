/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { addDays } from "date-fns";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NotConfiguredError } from "@/lib/errors";
import { EMPTY_ANSWER } from "@/lib/i3-audit-validate";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditId,
    I3AuditRequestId,
    type I3AuditHeldItem,
    type I3AuditResponseData,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { getConfiguredD4HAccessToken } from "@/server/d4h-access-token";
import { fetchD4HWhoami } from "@/server/d4h-api/client";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { item, seedI3Audit, TEAM_ID } from "@/test/i3-audits";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { i3AuditsRouter } from "./i3-audits-router";

const HELMET_KIND = 50;

const accessToken = { id: "d4h-token-fixture-id" };

vi.mock("@/server/d4h-access-token", () => ({
    getConfiguredD4HAccessToken: vi.fn(),
    toD4HCredentialRef: vi.fn((token: { id: string }) => ({
        credentialId: token.id,
        organizationId: null,
        userId: null,
    })),
}));

vi.mock("@/server/d4h-api/client", () => {
    const whoami = async () => ({
        account: { id: 1, resourceType: "Account" },
        members: [
            {
                id: 500,
                resourceType: "Member",
                hasAccess: true,
                name: "Ana Admin",
                owner: { id: TEAM_ID, resourceType: "Team", title: "Rescue Team" },
                permissions: { Equipment: { UPDATE: true, CREATE: true } },
            },
        ],
    });
    return {
        expireD4HTeamMembers: vi.fn(),
        fetchD4HWhoami: vi.fn(whoami),
        fetchD4HWhoamiCached: vi.fn(whoami),
        getD4HTokenMetadata: vi.fn(async () => ({
            d4HTeams: [
                { id: TEAM_ID, resourceType: "Team", title: "Rescue Team", permissions: {} },
            ],
            d4HOrganisations: [],
        })),
        getD4HTeamMembers: vi.fn(async () => [
            {
                id: 42,
                resourceType: "Member",
                email: { value: "john@example.com", verified: true },
                name: "John Smith",
                owner: { id: TEAM_ID, resourceType: "Team" },
                position: null,
                ref: null,
                role: { id: null, resourceType: "Role" },
                status: "OPERATIONAL",
            },
        ]),
    };
});

vi.mock("@/server/d4h-api/equipment", async (importOriginal) => ({
    // Pure, so it runs for real.
    filterTeamIssuedItems: (await importOriginal<typeof import("@/server/d4h-api/equipment")>())
        .filterTeamIssuedItems,
    fetchD4HTeamEquipmentItems: vi.fn(async () => [item(1, 42, HELMET_KIND)]),
    createD4HEquipmentItem: vi.fn(),
    patchD4HEquipmentItem: vi.fn(),
}));

vi.mock("@/server/services/i3-templates", () => ({
    getD4HTeamFitContext: vi.fn(),
}));

describe("i3AuditsRouter", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        admin: UserId.create(),
        owner: UserId.create(),
        team: TeamId.create(),
        otherTeam: TeamId.create(),
        helmet: I3TemplateId.create(),
        bundle: I3BundleId.create(),
        campaign: I3AuditCampaignId.create(),
        otherCampaign: I3AuditCampaignId.create(),
        johnForm: FormInstanceId.create(),
    };
    /** The audits: John's, Ana's (since withdrawn) and one in another organization. */
    let john: I3AuditId;
    let ana: I3AuditId;
    let elsewhere: I3AuditId;

    const template: I3AuditTemplate = {
        id: T.helmet,
        category: "PPE",
        name: "Helmet",
        variants: [],
        requireSN: false,
        sized: false,
        sizeOptions: [],
    };
    const heldHelmet: I3AuditHeldItem = {
        id: "1",
        templateId: T.helmet,
        description: "Helmet",
        serial: null,
        variantId: null,
        problems: [],
    };
    /** Has item 1, with a serial D4H doesn't have. */
    const answers: I3AuditResponseData = {
        held: { "1": { ...EMPTY_ANSWER, has: "yes", serial: "SN-2" } },
        missing: {},
        extras: [],
        comments: "",
    };
    const SERIAL_KEY = "serial:1:task-serial=SN-2";

    const db = createMockPrisma();

    /** Seed a submitted member of the campaign, and return their audit. */
    async function seedMember(request: {
        organizationId: OrganizationId;
        campaignId: I3AuditCampaignId;
        d4hMemberId: number;
        memberName: string;
        submittedAt: Date;
        withdrawnAt?: Date;
        tokenHash?: string;
        expiresAt?: Date;
        formInstanceId?: FormInstanceId;
        formStatus?: string;
    }) {
        const { submittedAt, formStatus = "Submitted", ...data } = request;
        const formInstanceId = data.formInstanceId ?? FormInstanceId.create();
        await db.formInstance.create({
            data: {
                id: formInstanceId,
                formKey: "d4h-i3-audit",
                organizationId: data.organizationId,
                formData: answers,
                formStatus,
            },
        });
        const id = I3AuditRequestId.create();
        await db.i3AuditRequest.create({
            data: {
                ...data,
                id,
                formInstanceId,
                heldItems: [heldHelmet],
                deliveryStatus: "Sent",
            },
        });
        return seedI3Audit(db, id, { answers, submittedAt });
    }

    beforeAll(async () => {
        await db.i3Bundle.create({
            data: { id: T.bundle, organizationId: T.org, name: "Responder", description: "" },
        });
        for (const [organizationId, teamId, campaignId, name] of [
            [T.org, T.team, T.campaign, "Acme"],
            [T.otherOrg, T.otherTeam, T.otherCampaign, "Elsewhere"],
        ] as const) {
            await db.organization.create({
                data: {
                    id: organizationId,
                    name,
                    slug: name.toLowerCase(),
                    createdAt: new Date(),
                },
            });
            await db.team.create({ data: { id: teamId, organizationId, name: "Rescue" } });
            await db.i3AuditCampaign.create({
                data: {
                    id: campaignId,
                    organizationId,
                    name: "Winter",
                    teamId,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    bundleId: organizationId === T.org ? T.bundle : null,
                    templates: [template],
                    sentAt: new Date("2026-11-20T09:00:00Z"),
                },
            });
        }
        await db.i3Template.create({
            data: {
                id: T.helmet,
                organizationId: T.org,
                name: "Helmet",
                description: "",
                d4h: {
                    create: {
                        categoryId: 1,
                        categoryTitle: "PPE",
                        kindId: HELMET_KIND,
                        kindTitle: "Helmet",
                        outputRefFormat: "",
                        requireSN: false,
                    },
                },
            },
        });

        // Reopened since it was submitted, with a live link.
        john = await seedMember({
            organizationId: T.org,
            campaignId: T.campaign,
            d4hMemberId: 42,
            memberName: "John Smith",
            submittedAt: new Date("2026-11-22T09:00:00Z"),
            formInstanceId: T.johnForm,
            formStatus: "Draft",
            tokenHash: "john-hash",
            expiresAt: addDays(new Date(), 14),
        });
        ana = await seedMember({
            organizationId: T.org,
            campaignId: T.campaign,
            d4hMemberId: 43,
            memberName: "Ana Lee",
            submittedAt: new Date("2026-11-23T09:00:00Z"),
            withdrawnAt: new Date("2026-11-24T09:00:00Z"),
        });
        elsewhere = await seedMember({
            organizationId: T.otherOrg,
            campaignId: T.otherCampaign,
            d4hMemberId: 42,
            memberName: "Elsewhere Member",
            submittedAt: new Date("2026-11-22T09:00:00Z"),
        });
    });

    beforeEach(() => {
        vi.mocked(getConfiguredD4HAccessToken)
            .mockReset()
            .mockResolvedValue(accessToken as never);
    });

    /** A system admin with no membership of the org. */
    const admin = () =>
        i3AuditsRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.admin, role: "admin" },
                permissions: null,
                prisma: db,
            }),
        );

    /** An org owner without the system admin role. */
    const owner = () =>
        i3AuditsRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.owner },
                permissions: { member: ["owner"], i3Bundle: ["view"], d4hEquipment: ["view"] },
                prisma: db,
            }),
        );

    /** Every procedure that names an audit or a campaign, called for the given ones. */
    const callsFor = (
        caller: ReturnType<typeof admin>,
        auditId: I3AuditId,
        campaignId: I3AuditCampaignId,
    ) => ({
        applyFixes: () => caller.applyFixes({ organizationId: T.org, auditId, keys: [SERIAL_KEY] }),
        getAudit: () => caller.getAudit({ organizationId: T.org, auditId }),
        listAuditDifferences: () => caller.listAuditDifferences({ organizationId: T.org, auditId }),
        listCampaignDifferences: () =>
            caller.listCampaignDifferences({ organizationId: T.org, campaignId }),
    });

    it("refuses an org owner without the system admin role", async () => {
        const calls = {
            ...callsFor(owner(), john, T.campaign),
            listAudits: () => owner().listAudits({ organizationId: T.org }),
        };
        for (const [name, call] of Object.entries(calls)) {
            await expect(call(), name).rejects.toMatchObject({ code: "FORBIDDEN" });
        }
        expect(getConfiguredD4HAccessToken).not.toHaveBeenCalled();
    });

    it("is NOT_FOUND for another org's audit or campaign", async () => {
        const calls = callsFor(admin(), elsewhere, T.otherCampaign);
        for (const [name, call] of Object.entries(calls)) {
            await expect(call(), name).rejects.toMatchObject({ code: "NOT_FOUND" });
        }
    });

    it("is PRECONDITION_FAILED without a personal D4H token, where D4H is read", async () => {
        vi.mocked(getConfiguredD4HAccessToken).mockRejectedValue(
            new NotConfiguredError("No personal D4H access token."),
        );
        const { getAudit, ...calls } = callsFor(admin(), john, T.campaign);
        for (const [name, call] of Object.entries(calls)) {
            await expect(call(), name).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        }
        await expect(getAudit()).resolves.toMatchObject({ id: john });
    });

    describe("listAudits", () => {
        it("lists the org's audits, newest submit first, a withdrawn member's included", async () => {
            const audits = await admin().listAudits({ organizationId: T.org });

            expect(audits.map((audit) => audit.id)).toEqual([ana, john]);
            expect(audits[1]).toEqual({
                id: john,
                memberName: "John Smith",
                team: { id: T.team, name: "Rescue" },
                bundle: { id: T.bundle, name: "Responder" },
                campaign: { id: T.campaign, name: "Winter", status: "Active" },
                submittedAt: new Date("2026-11-22T09:00:00Z"),
            });
        });
    });

    describe("getAudit", () => {
        it("gets what the member was asked and their answers, while they change them", async () => {
            expect(await admin().getAudit({ organizationId: T.org, auditId: john })).toMatchObject({
                memberName: "John Smith",
                campaign: { id: T.campaign, name: "Winter", status: "Active" },
                auditor: "Member",
                recordedByName: null,
                templates: [template],
                heldItems: [heldHelmet],
                answers,
                canApply: true,
                isMemberEditing: true,
            });
        });

        it("can't have its fixes applied once its member is withdrawn", async () => {
            expect(await admin().getAudit({ organizationId: T.org, auditId: ana })).toMatchObject({
                canApply: false,
                isMemberEditing: false,
            });
        });
    });

    describe("differences", () => {
        const johnsDifferences = () => ({
            permissions: { update: true, create: true },
            members: [
                {
                    auditId: john,
                    memberName: "John Smith",
                    inTeam: true,
                    differences: [
                        {
                            key: SERIAL_KEY,
                            kind: "Serial",
                            templateId: T.helmet,
                            itemId: 1,
                            label: "#000001 Kind",
                            detail: "D4H: no serial; they said SN-2",
                            fix: { type: "task", taskKind: "SetSerial", serial: "SN-2" },
                            state: "selectable",
                        },
                    ],
                },
            ],
        });

        it("lists a campaign's submitted, not withdrawn, members' differences", async () => {
            expect(
                await admin().listCampaignDifferences({
                    organizationId: T.org,
                    campaignId: T.campaign,
                }),
            ).toEqual(johnsDifferences());
        });

        it("lists one audit's differences", async () => {
            expect(
                await admin().listAuditDifferences({ organizationId: T.org, auditId: john }),
            ).toEqual(johnsDifferences());
        });
    });

    // After the differences' own tests: an apply queues a task, which they'd then see.
    describe("applyFixes", () => {
        it("queues the audit's selected task fix, reading whoami uncached", async () => {
            const result = await admin().applyFixes({
                organizationId: T.org,
                auditId: john,
                keys: [SERIAL_KEY, "gone:9"],
            });

            expect(result).toEqual({
                auditId: john,
                campaignId: T.campaign,
                applied: [],
                queued: [{ key: SERIAL_KEY, label: "#000001 Kind" }],
                skipped: [{ key: "gone:9" }],
                failed: [],
            });
            expect(fetchD4HWhoami).toHaveBeenCalledWith(accessToken);
            expect(
                await db.d4HTask.findMany({ where: { formInstanceId: T.johnForm } }),
            ).toMatchObject([
                {
                    kind: "SetSerial",
                    resourceId: 1,
                    payload: {
                        serial: "SN-2",
                        note: "Audit Winter: John Smith reported serial SN-2.",
                    },
                },
            ]);
        });

        it("is BAD_REQUEST for a withdrawn member", async () => {
            await expect(
                admin().applyFixes({ organizationId: T.org, auditId: ana, keys: [SERIAL_KEY] }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });

        it("is BAD_REQUEST for more than 300 keys", async () => {
            await expect(
                admin().applyFixes({
                    organizationId: T.org,
                    auditId: john,
                    keys: Array.from({ length: 301 }, (_, i) => `gone:${i}`),
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });
    });
});

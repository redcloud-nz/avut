/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NotConfiguredError } from "@/lib/errors";
import { EMPTY_ANSWER } from "@/lib/i3-audit-validate";
import { Roles, type Permissions, type Role } from "@/lib/permissions";
import type { D4HEquipmentListItem } from "@/lib/schemas/d4h/equipment-item";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3_AUDIT_CAMPAIGN_NAME_MAX,
    I3AuditCampaignId,
    I3AuditRequestId,
    I3AuditSessionId,
    type I3AuditHeldItem,
    type I3AuditId,
    type I3AuditRequestStatus,
    type I3AuditResponseData,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { I3TemplateVariantId } from "@/lib/schemas/i3-template-variant";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { getConfiguredD4HAccessToken } from "@/server/d4h-access-token";
import { getD4HTokenMetadata } from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems } from "@/server/d4h-api/equipment";
import { sendEmail } from "@/server/email";
import { listFitsForD4HTeam } from "@/server/services/i3-templates";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { seedI3Audit } from "@/test/i3-audits";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { i3AuditCampaignsRouter } from "./i3-audit-campaigns-router";

const TEAM_ID = 7;
const OTHER_TEAM_ID = 8;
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

vi.mock("@/server/d4h-api/client", () => ({
    expireD4HTeamMembers: vi.fn(),
    fetchD4HWhoami: vi.fn(),
    getD4HTokenMetadata: vi.fn(async () => ({
        d4HTeams: [
            { id: TEAM_ID, resourceType: "Team", title: "Rescue Team", permissions: {} },
            { id: OTHER_TEAM_ID, resourceType: "Team", title: "Alpine Team", permissions: {} },
        ],
        d4HOrganisations: [],
    })),
    getD4HTeamMembers: vi.fn(async () => [
        member(42, "John Smith", " john@example.com "),
        member(43, "Ana Lee", "  "),
    ]),
}));

vi.mock("@/server/d4h-api/equipment", async (importOriginal) => ({
    // Pure, so it runs for real.
    filterTeamIssuedItems: (await importOriginal<typeof import("@/server/d4h-api/equipment")>())
        .filterTeamIssuedItems,
    fetchD4HTeamEquipmentItems: vi.fn(),
    createD4HEquipmentItem: vi.fn(),
    patchD4HEquipmentItem: vi.fn(),
}));

vi.mock("@/server/email", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/server/email")>()),
    sendEmail: vi.fn(async () => ({ ok: true as const })),
}));

vi.mock("@/server/services/i3-templates", () => ({
    getD4HTeamFitContext: vi.fn(),
    listFitsForD4HTeam: vi.fn(),
}));

function member(id: number, name: string, email: string) {
    return {
        id,
        resourceType: "Member",
        email: { value: email, verified: true },
        name,
        owner: { id: TEAM_ID, resourceType: "Team" },
        position: null,
        ref: null,
        role: { id: null, resourceType: "Role" },
        status: "OPERATIONAL",
    };
}

function issuedItem(id: number, holderId: number): D4HEquipmentListItem {
    return {
        id,
        ref: String(id),
        status: "OPERATIONAL",
        serial: null,
        owner: { resourceType: "Team", id: TEAM_ID },
        category: { resourceType: "EquipmentCategory", id: 1 },
        kind: { resourceType: "EquipmentKind", id: HELMET_KIND, title: "Helmet" },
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
    };
}

describe("i3AuditCampaignsRouter", () => {
    const T = {
        org: OrganizationId.create(),
        editor: UserId.create(),
        bundle: I3BundleId.create(),
        deletedBundle: I3BundleId.create(),
        helmet: I3TemplateId.create(),
        radio: I3TemplateId.create(),
        helmetVariant: I3TemplateVariantId.create(),
        team: TeamId.create(),
        alpineTeam: TeamId.create(),
        unlinkedTeam: TeamId.create(),
    };
    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        for (const [id, name, d4hTeamId, d4hTeamName] of [
            [T.team, "Rescue", TEAM_ID, "Rescue Team"],
            [T.alpineTeam, "Alpine", OTHER_TEAM_ID, "Alpine Team"],
            [T.unlinkedTeam, "Unlinked", null, null],
        ] as const) {
            await db.team.create({ data: { id, organizationId: T.org, name } });
            if (d4hTeamId !== null) {
                await db.team_D4H.create({
                    data: { teamId: id, d4hTeamId, d4hTeamName, d4hServerCode: "ap" },
                });
            }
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
                variants: {
                    create: [
                        {
                            id: T.helmetVariant,
                            name: "Petzl Vertex",
                            d4h: {
                                create: {
                                    brandId: 1,
                                    brandTitle: "Petzl",
                                    modelId: 11,
                                    modelTitle: "Vertex",
                                },
                            },
                        },
                    ],
                },
            },
        });
        await db.i3Template.create({
            data: { id: T.radio, organizationId: T.org, name: "Radio", description: "" },
        });
        await db.i3Bundle.create({
            data: { id: T.bundle, organizationId: T.org, name: "Responder", description: "" },
        });
        await db.i3Bundle.create({
            data: {
                id: T.deletedBundle,
                organizationId: T.org,
                name: "Old",
                description: "",
                status: "Deleted",
            },
        });
        for (const templateId of [T.helmet, T.radio]) {
            await db.i3BundleItem.create({ data: { bundleId: T.bundle, templateId } });
        }
    });

    beforeEach(() => {
        vi.mocked(getConfiguredD4HAccessToken)
            .mockReset()
            .mockResolvedValue(accessToken as never);
        vi.mocked(fetchD4HTeamEquipmentItems)
            .mockReset()
            .mockResolvedValue([issuedItem(1, 42)]);
        vi.mocked(listFitsForD4HTeam)
            .mockReset()
            .mockResolvedValue({ templateIds: [T.helmet], variantIds: [T.helmetVariant] });
    });

    type Caller = ReturnType<typeof i3AuditCampaignsRouter.createCaller>;
    type I3AuditAction = NonNullable<Permissions["i3Audit"]>[number];
    const I3_AUDIT_ACTIONS: I3AuditAction[] = ["view", "create", "update", "delete", "send"];

    /**
     * What a role holds, read from its real statements on purpose: these tests then track the
     * role definitions, so taking `i3Audit` from `i3-editor` fails them.
     */
    const permissionsOf = (role: Role) =>
        Object.fromEntries(
            Object.entries(Roles[role].statements).map(([resource, actions]) => [
                resource,
                [...actions],
            ]),
        ) as Permissions;

    /** A caller holding `permissions` in the org (`null`: not a member). */
    const callerWith = (permissions: Permissions | null, role?: "admin") =>
        i3AuditCampaignsRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.editor, role },
                permissions,
                prisma: db,
            }),
        );

    /** An I3 editor of the org, the role every audit procedure is for. */
    const editor = () => callerWith(permissionsOf("i3-editor"));

    const create = { organizationId: T.org, teamId: T.team, bundleId: T.bundle };

    /** A Draft of the bundle for the Rescue team, with John (42) and Ana (43) added, `Unsent`. */
    /**
     * Stamp the campaign's `sentAt`, as a send did before
     * `docs/plans/2026-12-05-i3-campaign-no-draft.md`: remove, withdraw, discard and the status
     * changes still branch on it until that plan's task 3.
     */
    const stampSent = (campaignId: I3AuditCampaignId) =>
        db.i3AuditCampaign.update({ where: { id: campaignId }, data: { sentAt: new Date() } });

    async function draftWithMembers() {
        const { campaignId } = await editor().createCampaign(create);
        for (const [d4hMemberId, memberName] of [
            [42, "John Smith"],
            [43, "Ana Lee"],
        ] as const) {
            const formInstanceId = FormInstanceId.create();
            await db.formInstance.create({
                data: {
                    id: formInstanceId,
                    formKey: "d4h-i3-audit",
                    organizationId: T.org,
                    formData: { held: {}, missing: {}, extras: [], comments: "" },
                    formStatus: "Draft",
                },
            });
            await db.i3AuditRequest.create({
                data: {
                    id: I3AuditRequestId.create(),
                    organizationId: T.org,
                    campaignId,
                    d4hMemberId,
                    memberName,
                    email: `${memberName.split(" ")[0].toLowerCase()}@example.com`,
                    heldItems: [],
                    deliveryStatus: "Unsent",
                    formInstanceId,
                },
            });
        }
        return campaignId;
    }

    describe("access", () => {
        const org = { organizationId: T.org };
        const campaignId = I3AuditCampaignId.create();
        const requestId = I3AuditRequestId.create();
        const formData: I3AuditResponseData = { held: {}, missing: {}, extras: [], comments: "" };

        const version = {
            savedAt: new Date(),
            save: { sessionId: I3AuditSessionId.create(), number: 1 },
        };

        /** Every procedure, with the `i3Audit` actions decision 3 of the plan maps it to. */
        const procedures: Record<
            string,
            { needs: I3AuditAction[]; call: (caller: Caller) => Promise<unknown> }
        > = {
            addMembers: {
                needs: ["update", "send"],
                call: (c) => c.addMembers({ ...org, campaignId, d4hMemberIds: [42] }),
            },
            archiveCampaign: {
                needs: ["update"],
                call: (c) => c.archiveCampaign({ ...org, campaignId }),
            },
            claimRequest: {
                needs: ["update"],
                call: (c) => c.claimRequest({ ...org, requestId, holderId: null }),
            },
            createCampaign: {
                needs: ["create"],
                call: (c) =>
                    c.createCampaign({
                        ...org,
                        teamId: TeamId.create(),
                        bundleId: I3BundleId.create(),
                    }),
            },
            deleteCampaign: {
                needs: ["delete"],
                call: (c) => c.deleteCampaign({ ...org, campaignId }),
            },
            discardCampaign: {
                needs: ["delete"],
                call: (c) => c.discardCampaign({ ...org, campaignId }),
            },
            getCampaign: { needs: ["view"], call: (c) => c.getCampaign({ ...org, campaignId }) },
            getNeedsReport: {
                needs: ["view"],
                call: (c) => c.getNeedsReport({ ...org, campaignId }),
            },
            getNeedsReportCsv: {
                needs: ["view"],
                call: (c) => c.getNeedsReportCsv({ ...org, campaignId }),
            },
            getRequestAnswers: {
                needs: ["view"],
                call: (c) => c.getRequestAnswers({ ...org, requestId }),
            },
            getRequestForm: {
                needs: ["update"],
                call: (c) => c.getRequestForm({ ...org, requestId }),
            },
            listAddableMembers: {
                needs: ["view"],
                call: (c) => c.listAddableMembers({ ...org, campaignId }),
            },
            listBundles: { needs: ["view"], call: (c) => c.listBundles(org) },
            listCampaigns: { needs: ["view"], call: (c) => c.listCampaigns(org) },
            listTeams: { needs: ["view"], call: (c) => c.listTeams(org) },
            removeRequest: {
                needs: ["update"],
                call: (c) => c.removeRequest({ ...org, requestId }),
            },
            resendRequest: { needs: ["send"], call: (c) => c.resendRequest({ ...org, requestId }) },
            restoreCampaign: {
                needs: ["update"],
                call: (c) => c.restoreCampaign({ ...org, campaignId }),
            },
            saveRequestForm: {
                needs: ["update"],
                call: (c) => c.saveRequestForm({ ...org, requestId, formData, version }),
            },
            sendCampaign: { needs: ["send"], call: (c) => c.sendCampaign({ ...org, campaignId }) },
            submitRequestForm: {
                needs: ["update"],
                call: (c) => c.submitRequestForm({ ...org, requestId, formData, version }),
            },
            updateCampaign: {
                needs: ["update"],
                call: (c) => c.updateCampaign({ ...org, campaignId, update: { name: "Renamed" } }),
            },
            withdrawRequest: {
                needs: ["update"],
                call: (c) => c.withdrawRequest({ ...org, requestId }),
            },
        };

        it("covers every procedure", () => {
            expect(Object.keys(procedures).sort()).toEqual(
                Object.keys(i3AuditCampaignsRouter._def.procedures).sort(),
            );
        });

        it("lets an I3 editor read and write", async () => {
            await expect(editor().listBundles(org)).resolves.toHaveLength(1);
            const { campaignId } = await editor().createCampaign(create);
            await expect(editor().discardCampaign({ ...org, campaignId })).resolves.toEqual({
                campaignId,
            });
        });

        it("refuses a member, an admin, an owner, and a system admin who isn't a member", async () => {
            const callers = {
                member: callerWith(permissionsOf("member")),
                admin: callerWith(permissionsOf("admin")),
                owner: callerWith(permissionsOf("owner")),
                "system admin": callerWith(null, "admin"),
            };
            for (const [who, caller] of Object.entries(callers)) {
                for (const [name, { call }] of Object.entries(procedures)) {
                    await expect(call(caller), `${who}: ${name}`).rejects.toMatchObject({
                        code: "FORBIDDEN",
                    });
                }
            }
            expect(getConfiguredD4HAccessToken).not.toHaveBeenCalled();
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("refuses each procedure to a caller missing any one action it needs", async () => {
            for (const [name, { needs, call }] of Object.entries(procedures)) {
                for (const missing of needs) {
                    const caller = callerWith({
                        i3Audit: I3_AUDIT_ACTIONS.filter((action) => action !== missing),
                    });
                    await expect(call(caller), `${name} without ${missing}`).rejects.toMatchObject({
                        code: "FORBIDDEN",
                    });
                }
            }
            expect(getConfiguredD4HAccessToken).not.toHaveBeenCalled();
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("lets a caller holding only the actions it needs past each procedure's gate", async () => {
            for (const [name, { needs, call }] of Object.entries(procedures)) {
                // The ids are made up, so most are refused further in, as NOT_FOUND.
                const error = await call(callerWith({ i3Audit: needs })).then(
                    () => null,
                    (error: unknown) => error,
                );
                expect(error, name).not.toMatchObject({ code: "FORBIDDEN" });
            }
        });

        it("is PRECONDITION_FAILED without a personal D4H token", async () => {
            vi.mocked(getConfiguredD4HAccessToken).mockRejectedValue(
                new NotConfiguredError("No personal D4H access token."),
            );

            await expect(editor().listTeams({ organizationId: T.org })).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
            });
        });
    });

    describe("listBundles", () => {
        it("lists the org's Active bundles", async () => {
            const bundles = await editor().listBundles({ organizationId: T.org });
            expect(bundles.map((bundle) => bundle.id)).toEqual([T.bundle]);
        });
    });

    describe("listTeams", () => {
        it("lists the org's teams linked to a D4H team the caller's token reaches", async () => {
            const teams = await editor().listTeams({ organizationId: T.org });
            expect(teams).toEqual([
                {
                    id: T.alpineTeam,
                    name: "Alpine",
                    d4hTeamId: OTHER_TEAM_ID,
                    d4hTeamName: "Alpine Team",
                },
                { id: T.team, name: "Rescue", d4hTeamId: TEAM_ID, d4hTeamName: "Rescue Team" },
            ]);
        });
    });

    describe("reads", () => {
        const R = {
            check: I3AuditCampaignId.create(),
            otherCheck: I3AuditCampaignId.create(),
            notOpened: I3AuditRequestId.create(),
            opened: I3AuditRequestId.create(),
            submitted: I3AuditRequestId.create(),
            editing: I3AuditRequestId.create(),
            noEmail: I3AuditRequestId.create(),
            otherRequest: I3AuditRequestId.create(),
        };
        const otherOrg = OrganizationId.create();
        const sentAt = new Date("2026-11-20T09:00:00Z");
        const expiresAt = new Date("2026-12-04T09:00:00Z");
        const openedAt = new Date("2026-11-21T09:00:00Z");
        const submittedAt = new Date("2026-11-22T09:00:00Z");
        /** The seeded audits' ids, by request. */
        const auditIds = new Map<I3AuditRequestId, I3AuditId>();

        const template: I3AuditTemplate = {
            id: T.helmet,
            category: "PPE",
            name: "Helmet",
            variants: [{ id: T.helmetVariant, label: "Petzl Vertex" }],
            requireSN: false,
            sized: false,
            sizeOptional: true,
            sizeOptions: [],
        };
        const heldItem: I3AuditHeldItem = {
            id: "1",
            templateId: T.helmet,
            description: "Petzl Vertex",
            serial: null,
            variantId: T.helmetVariant,
            problems: [],
        };
        const draft: I3AuditResponseData = {
            held: { "1": { ...EMPTY_ANSWER, has: "yes" } },
            missing: {},
            extras: [],
            comments: "",
        };
        const submitted: I3AuditResponseData = { ...draft, comments: "All good" };

        beforeAll(async () => {
            await db.user.create({
                data: { id: T.editor, name: "Sam Admin", email: "sam@example.com" },
            });
            await db.organization.create({
                data: { id: otherOrg, name: "Other", slug: "other", createdAt: new Date() },
            });
            await db.i3AuditCampaign.create({
                data: {
                    id: R.check,
                    organizationId: T.org,
                    name: "Responder Nov 2026",
                    teamId: T.team,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    bundleId: T.bundle,
                    templates: [template],
                    sentAt,
                    sentById: T.editor,
                    createdAt: sentAt,
                },
            });
            await db.i3AuditCampaign.create({
                data: {
                    id: R.otherCheck,
                    organizationId: otherOrg,
                    name: "Elsewhere",
                    teamId: T.team,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    templates: [],
                },
            });

            const requests: {
                id: I3AuditRequestId;
                organizationId: OrganizationId;
                campaignId: I3AuditCampaignId;
                memberId: number;
                memberName: string;
                email: string | null;
                deliveryStatus: "Sent" | "NoEmail" | "Failed";
                openedAt?: Date;
                submittedData?: I3AuditResponseData;
                formStatus: "Draft" | "Submitted";
            }[] = [
                {
                    id: R.notOpened,
                    organizationId: T.org,
                    campaignId: R.check,
                    memberId: 1,
                    memberName: "Zoe North",
                    email: "zoe@example.com",
                    deliveryStatus: "Sent",
                    formStatus: "Draft",
                },
                {
                    id: R.opened,
                    organizationId: T.org,
                    campaignId: R.check,
                    memberId: 2,
                    memberName: "Ana Lee",
                    email: "ana@example.com",
                    deliveryStatus: "Failed",
                    openedAt,
                    formStatus: "Draft",
                },
                {
                    id: R.submitted,
                    organizationId: T.org,
                    campaignId: R.check,
                    memberId: 3,
                    memberName: "Bo Hill",
                    email: "bo@example.com",
                    deliveryStatus: "Sent",
                    openedAt,
                    submittedData: submitted,
                    formStatus: "Submitted",
                },
                {
                    id: R.editing,
                    organizationId: T.org,
                    campaignId: R.check,
                    memberId: 4,
                    memberName: "John Smith",
                    email: "john@example.com",
                    deliveryStatus: "Sent",
                    openedAt,
                    submittedData: submitted,
                    formStatus: "Draft",
                },
                {
                    id: R.noEmail,
                    organizationId: T.org,
                    campaignId: R.check,
                    memberId: 5,
                    memberName: "Kim Park",
                    email: null,
                    deliveryStatus: "NoEmail",
                    formStatus: "Draft",
                },
                {
                    id: R.otherRequest,
                    organizationId: otherOrg,
                    campaignId: R.otherCheck,
                    memberId: 1,
                    memberName: "Elsewhere Member",
                    email: "else@example.com",
                    deliveryStatus: "Sent",
                    formStatus: "Draft",
                },
            ];

            for (const request of requests) {
                const formInstanceId = FormInstanceId.create();
                await db.formInstance.create({
                    data: {
                        id: formInstanceId,
                        formKey: "d4h-i3-audit",
                        organizationId: request.organizationId,
                        formData: draft,
                        formStatus: request.formStatus,
                    },
                });
                const sent = request.deliveryStatus === "Sent";
                await db.i3AuditRequest.create({
                    data: {
                        id: request.id,
                        organizationId: request.organizationId,
                        campaignId: request.campaignId,
                        d4hMemberId: request.memberId,
                        memberName: request.memberName,
                        email: request.email,
                        heldItems: [heldItem],
                        tokenHash: sent ? `hash-${request.id}` : null,
                        expiresAt: sent ? expiresAt : null,
                        deliveryStatus: request.deliveryStatus,
                        sentAt: sent ? sentAt : null,
                        openedAt: request.openedAt ?? null,
                        formInstanceId,
                    },
                });
                if (request.submittedData) {
                    const auditId = await seedI3Audit(db, request.id, {
                        answers: request.submittedData,
                        submittedAt,
                    });
                    auditIds.set(request.id, auditId);
                }
            }
        });

        const counts: Record<I3AuditRequestStatus, number> = {
            Withdrawn: 0,
            Submitted: 1,
            Editing: 1,
            WithOfficer: 0,
            Opened: 1,
            Failed: 0,
            NoEmail: 1,
            Sent: 1,
            Unsent: 0,
        };

        it("lists the org's audit campaigns with their counts", async () => {
            const checks = await editor().listCampaigns({ organizationId: T.org });

            expect(checks).toEqual([
                {
                    id: R.check,
                    name: "Responder Nov 2026",
                    team: { id: T.team, name: "Rescue" },
                    d4hTeamName: "Rescue Team",
                    bundleName: "Responder",
                    auditor: "Member",
                    sentAt,
                    status: "Active",
                    sentByName: "Sam Admin",
                    createdAt: sentAt,
                    updatedAt: expect.any(Date),
                    counts,
                },
            ]);
        });

        it("gets an audit campaign with its requests by member, and their status", async () => {
            const check = await editor().getCampaign({
                organizationId: T.org,
                campaignId: R.check,
            });

            expect(check).toMatchObject({ id: R.check, sentByName: "Sam Admin", counts });
            expect(check.requests.map((request) => [request.memberName, request.status])).toEqual([
                ["Ana Lee", "Opened"],
                ["Bo Hill", "Submitted"],
                ["John Smith", "Editing"],
                ["Kim Park", "NoEmail"],
                ["Zoe North", "Sent"],
            ]);
            expect(check.requests.find((request) => request.id === R.editing)).toEqual({
                id: R.editing,
                d4hMemberId: 4,
                memberName: "John Smith",
                email: "john@example.com",
                deliveryStatus: "Sent",
                sentAt,
                openedAt,
                auditId: auditIds.get(R.editing),
                auditedBy: "Member",
                submittedAt,
                expiresAt,
                withdrawnAt: null,
                formStatus: "Draft",
                officer: null,
                status: "Editing",
            });
            expect(check.requests.find((request) => request.id === R.opened)?.auditId).toBeNull();
        });

        it("gets a request's snapshot and its answers", async () => {
            const answers = await editor().getRequestAnswers({
                organizationId: T.org,
                requestId: R.submitted,
            });

            expect(answers).toEqual({
                templates: [template],
                heldItems: [heldItem],
                submittedData: submitted,
                formData: draft,
                formStatus: "Submitted",
            });

            const unsubmitted = await editor().getRequestAnswers({
                organizationId: T.org,
                requestId: R.opened,
            });
            expect(unsubmitted).toMatchObject({
                templates: [template],
                submittedData: null,
                formData: draft,
                formStatus: "Draft",
            });
        });

        it("is NOT_FOUND for another org's audit campaign or request", async () => {
            await expect(
                editor().getCampaign({ organizationId: T.org, campaignId: R.otherCheck }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(
                editor().updateCampaign({
                    organizationId: T.org,
                    campaignId: R.otherCheck,
                    update: { name: "Renamed" },
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(
                editor().getRequestAnswers({ organizationId: T.org, requestId: R.otherRequest }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("never returns a token hash", async () => {
            const outputs = [
                await editor().listCampaigns({ organizationId: T.org }),
                await editor().getCampaign({ organizationId: T.org, campaignId: R.check }),
                await editor().getRequestAnswers({ organizationId: T.org, requestId: R.editing }),
                await editor().getRequestForm({ organizationId: T.org, requestId: R.editing }),
            ];
            for (const output of outputs) {
                const json = JSON.stringify(output);
                expect(json).not.toContain("tokenHash");
                expect(json).not.toContain("hash-");
            }
        });
    });

    describe("createCampaign", () => {
        it("creates a Draft with no members, and lists it", async () => {
            const { campaignId } = await editor().createCampaign({
                ...create,
                name: "Winter check",
            });

            const campaign = await editor().getCampaign({ organizationId: T.org, campaignId });
            expect(campaign).toMatchObject({
                id: campaignId,
                name: "Winter check",
                team: { id: T.team, name: "Rescue" },
                d4hTeamName: "Rescue Team",
                bundleName: "Responder",
                sentAt: null,
                sentByName: null,
                requests: [],
            });
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("creates one officers fill in live, and refuses to send it", async () => {
            vi.mocked(sendEmail).mockClear();
            const { campaignId } = await editor().createCampaign({ ...create, auditor: "Officer" });

            const campaign = await editor().getCampaign({ organizationId: T.org, campaignId });
            expect(campaign).toMatchObject({ auditor: "Officer", sentByName: "Sam Admin" });
            expect(campaign.sentAt).not.toBeNull();
            await expect(
                editor().sendCampaign({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("is BAD_REQUEST for a team with no D4H link, or a Deleted bundle", async () => {
            await expect(
                editor().createCampaign({ ...create, teamId: T.unlinkedTeam }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            await expect(
                editor().createCampaign({ ...create, bundleId: T.deletedBundle }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });

        it("is NOT_FOUND for a team or bundle outside the org", async () => {
            await expect(
                editor().createCampaign({ ...create, teamId: TeamId.create() }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(
                editor().createCampaign({ ...create, bundleId: I3BundleId.create() }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("is PRECONDITION_FAILED without a personal D4H token", async () => {
            vi.mocked(getConfiguredD4HAccessToken).mockRejectedValue(
                new NotConfiguredError("No personal D4H access token."),
            );
            await expect(editor().createCampaign(create)).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
            });
        });
    });

    describe("updateCampaign", () => {
        it("renames a campaign, trimming the name, and refuses an empty or too long one", async () => {
            const { campaignId } = await editor().createCampaign(create);
            const campaign = { organizationId: T.org, campaignId };

            for (const name of ["", "  ", "x".repeat(I3_AUDIT_CAMPAIGN_NAME_MAX + 1)]) {
                await expect(
                    editor().updateCampaign({ ...campaign, update: { name } }),
                ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            }
            expect(
                await editor().updateCampaign({ ...campaign, update: { name: " Renamed " } }),
            ).toEqual({ campaignId });

            expect((await editor().getCampaign(campaign)).name).toBe("Renamed");
        });
    });

    describe("sendCampaign", () => {
        it("sends to the members with an email in D4H, and returns the counts", async () => {
            const campaignId = await draftWithMembers();

            const result = await editor().sendCampaign({ organizationId: T.org, campaignId });

            expect(result).toEqual({ campaignId, sent: 1, failed: 0, noEmail: 1, inactive: 0 });
            expect(sendEmail).toHaveBeenCalledTimes(1);
            expect(sendEmail).toHaveBeenCalledWith(
                expect.objectContaining({ to: "john@example.com" }),
            );

            const campaign = await editor().getCampaign({ organizationId: T.org, campaignId });
            expect(
                campaign.requests.map((request) => [request.memberName, request.status]),
            ).toEqual([
                ["Ana Lee", "NoEmail"],
                ["John Smith", "Sent"],
            ]);
        });

        it("is BAD_REQUEST once nobody it can email is left", async () => {
            const campaignId = await draftWithMembers();
            await editor().sendCampaign({ organizationId: T.org, campaignId });
            vi.mocked(sendEmail).mockClear();

            // Only Ana, with no email in D4H, is left.
            await expect(
                editor().sendCampaign({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("is BAD_REQUEST for a Draft with no members", async () => {
            const { campaignId } = await editor().createCampaign(create);
            await expect(
                editor().sendCampaign({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });

        it("is NOT_FOUND when the token no longer reaches the campaign's D4H team", async () => {
            const campaignId = await draftWithMembers();
            vi.mocked(getD4HTokenMetadata).mockResolvedValueOnce({
                d4HTeams: [],
                d4HOrganisations: [],
            });
            await expect(
                editor().sendCampaign({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("is PRECONDITION_FAILED without a personal D4H token", async () => {
            const campaignId = await draftWithMembers();
            vi.mocked(getConfiguredD4HAccessToken).mockRejectedValue(
                new NotConfiguredError("No personal D4H access token."),
            );
            await expect(
                editor().sendCampaign({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
            expect(sendEmail).not.toHaveBeenCalled();
        });
    });

    describe("resendRequest", () => {
        /** A sent campaign's requests, by member name. */
        async function sentRequests() {
            const campaignId = await draftWithMembers();
            await editor().sendCampaign({ organizationId: T.org, campaignId });
            await stampSent(campaignId);
            const campaign = await editor().getCampaign({ organizationId: T.org, campaignId });
            vi.mocked(sendEmail).mockClear();
            const byName = Object.fromEntries(
                campaign.requests.map((request) => [request.memberName, request]),
            );
            return { campaignId, john: byName["John Smith"]!, ana: byName["Ana Lee"]! };
        }

        it("resends the link and returns the outcome with its audit campaign", async () => {
            const { campaignId, john } = await sentRequests();

            const result = await editor().resendRequest({
                organizationId: T.org,
                requestId: john.id,
            });

            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            expect(sendEmail).toHaveBeenCalledTimes(1);
            expect(sendEmail).toHaveBeenCalledWith(
                expect.objectContaining({ to: "john@example.com" }),
            );
        });

        it("is BAD_REQUEST for a member with no email", async () => {
            const { ana } = await sentRequests();

            await expect(
                editor().resendRequest({ organizationId: T.org, requestId: ana.id }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("is NOT_FOUND for a request outside the org", async () => {
            await expect(
                editor().resendRequest({
                    organizationId: T.org,
                    requestId: I3AuditRequestId.create(),
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("is BAD_REQUEST for a withdrawn member", async () => {
            const { john } = await sentRequests();
            await editor().withdrawRequest({ organizationId: T.org, requestId: john.id });

            await expect(
                editor().resendRequest({ organizationId: T.org, requestId: john.id }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(sendEmail).not.toHaveBeenCalled();
        });
    });

    describe("members", () => {
        it("lists who can be added, and adds them to a Draft without mailing", async () => {
            const { campaignId } = await editor().createCampaign(create);

            const addable = await editor().listAddableMembers({
                organizationId: T.org,
                campaignId,
            });
            expect(addable.map((m) => [m.d4hMemberId, m.email, m.withdrawnRequestId])).toEqual([
                [43, null, null],
                [42, "john@example.com", null],
            ]);

            const result = await editor().addMembers({
                organizationId: T.org,
                campaignId,
                d4hMemberIds: [42, 43],
            });
            expect(result).toEqual({
                campaignId,
                added: 2,
                sent: 0,
                failed: 0,
                noEmail: 1,
                inactive: 0,
            });
            expect(sendEmail).not.toHaveBeenCalled();
            const campaign = await editor().getCampaign({ organizationId: T.org, campaignId });
            expect(campaign.requests.map((r) => [r.memberName, r.status])).toEqual([
                ["Ana Lee", "NoEmail"],
                ["John Smith", "Unsent"],
            ]);
        });

        it("is BAD_REQUEST to add a member already in the campaign", async () => {
            const campaignId = await draftWithMembers();
            await expect(
                editor().addMembers({ organizationId: T.org, campaignId, d4hMemberIds: [42] }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });

        it("removes a Draft's member, and withdraws a sent one", async () => {
            const campaignId = await draftWithMembers();
            const draft = await editor().getCampaign({ organizationId: T.org, campaignId });
            const [ana, john] = draft.requests;

            expect(
                await editor().removeRequest({ organizationId: T.org, requestId: ana!.id }),
            ).toEqual({ campaignId });
            await expect(
                editor().withdrawRequest({ organizationId: T.org, requestId: john!.id }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });

            await editor().sendCampaign({ organizationId: T.org, campaignId });
            await stampSent(campaignId);
            expect(
                await editor().withdrawRequest({ organizationId: T.org, requestId: john!.id }),
            ).toEqual({ campaignId });
            await expect(
                editor().removeRequest({ organizationId: T.org, requestId: john!.id }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });

            const sent = await editor().getCampaign({ organizationId: T.org, campaignId });
            expect(sent.requests).toEqual([
                expect.objectContaining({ memberName: "John Smith", status: "Withdrawn" }),
            ]);
            expect(sent.requests[0]!.withdrawnAt).not.toBeNull();
            expect(sent.counts.Withdrawn).toBe(1);
        });

        it("discards a Draft, but not a sent campaign", async () => {
            const draftId = await draftWithMembers();
            expect(
                await editor().discardCampaign({ organizationId: T.org, campaignId: draftId }),
            ).toEqual({ campaignId: draftId });
            await expect(
                editor().getCampaign({ organizationId: T.org, campaignId: draftId }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            const sentId = await draftWithMembers();
            await editor().sendCampaign({ organizationId: T.org, campaignId: sentId });
            await stampSent(sentId);
            await expect(
                editor().discardCampaign({ organizationId: T.org, campaignId: sentId }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });

        it("archives, restores and deletes a sent campaign", async () => {
            const campaignId = await draftWithMembers();
            await editor().sendCampaign({ organizationId: T.org, campaignId });
            await stampSent(campaignId);
            const status = async () =>
                (await editor().getCampaign({ organizationId: T.org, campaignId })).status;

            expect(await editor().archiveCampaign({ organizationId: T.org, campaignId })).toEqual({
                campaignId,
            });
            expect(await status()).toBe("Archived");
            expect(await editor().restoreCampaign({ organizationId: T.org, campaignId })).toEqual({
                campaignId,
            });
            expect(await status()).toBe("Active");
            expect(await editor().deleteCampaign({ organizationId: T.org, campaignId })).toEqual({
                campaignId,
            });
            expect(await status()).toBe("Deleted");
            await expect(
                editor().archiveCampaign({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });

        it("is PRECONDITION_FAILED to list or add without a personal D4H token", async () => {
            const campaignId = await draftWithMembers();
            vi.mocked(getConfiguredD4HAccessToken).mockRejectedValue(
                new NotConfiguredError("No personal D4H access token."),
            );
            await expect(
                editor().listAddableMembers({ organizationId: T.org, campaignId }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
            await expect(
                editor().addMembers({ organizationId: T.org, campaignId, d4hMemberIds: [42] }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        });
    });

    describe("getNeedsReport", () => {
        const campaignId = I3AuditCampaignId.create();
        const elsewhereOrg = OrganizationId.create();
        const elsewhereCampaignId = I3AuditCampaignId.create();
        const submittedAt = new Date("2026-11-22T09:00:00Z");

        const template: I3AuditTemplate = {
            id: T.helmet,
            category: "PPE",
            name: "Helmet",
            variants: [{ id: T.helmetVariant, label: "Petzl Vertex" }],
            requireSN: false,
            sized: true,
            sizeOptional: true,
            sizeOptions: [],
        };
        /** Has none, wants a Petzl Vertex in M. */
        const needsOne: I3AuditResponseData = {
            held: {},
            missing: {
                [T.helmet]: {
                    ...EMPTY_ANSWER,
                    has: "no",
                    wantVariantId: T.helmetVariant,
                    size: "M",
                },
            },
            extras: [{ id: "e1", item: "Head torch", kind: "need", size: "", notes: "" }],
            comments: "",
        };
        const needsNothing: I3AuditResponseData = {
            held: {},
            missing: { [T.helmet]: { ...EMPTY_ANSWER, has: "yes" } },
            extras: [],
            comments: "",
        };

        beforeAll(async () => {
            await db.organization.create({
                data: {
                    id: elsewhereOrg,
                    name: "Elsewhere",
                    slug: "elsewhere",
                    createdAt: new Date(),
                },
            });
            for (const [id, organizationId] of [
                [campaignId, T.org],
                [elsewhereCampaignId, elsewhereOrg],
            ] as const) {
                await db.i3AuditCampaign.create({
                    data: {
                        id,
                        organizationId,
                        name: "Needs",
                        teamId: T.team,
                        d4hTeamId: TEAM_ID,
                        d4hTeamName: "Rescue Team",
                        templates: [template],
                        sentAt: submittedAt,
                    },
                });
            }

            const requests: {
                memberId: number;
                memberName: string;
                formData: I3AuditResponseData;
                submittedData: I3AuditResponseData | null;
                withdrawn?: boolean;
                campaign?: "elsewhere";
            }[] = [
                // Submitted.
                {
                    memberId: 1,
                    memberName: "Zoe North",
                    formData: needsOne,
                    submittedData: needsOne,
                },
                // Reopened, now saying they need nothing: counts with the submitted answer.
                {
                    memberId: 2,
                    memberName: "Ana Lee",
                    formData: needsNothing,
                    submittedData: needsOne,
                },
                // Withdrawn after submitting.
                {
                    memberId: 3,
                    memberName: "Bo Hill",
                    formData: needsOne,
                    submittedData: needsOne,
                    withdrawn: true,
                },
                // Never submitted.
                { memberId: 4, memberName: "Kim Park", formData: needsOne, submittedData: null },
                // Another org's campaign.
                {
                    memberId: 5,
                    memberName: "Elsewhere Member",
                    formData: needsOne,
                    submittedData: needsOne,
                    campaign: "elsewhere",
                },
            ];
            for (const request of requests) {
                const organizationId = request.campaign ? elsewhereOrg : T.org;
                const formInstanceId = FormInstanceId.create();
                await db.formInstance.create({
                    data: {
                        id: formInstanceId,
                        formKey: "d4h-i3-audit",
                        organizationId,
                        formData: request.formData,
                        formStatus: "Draft",
                    },
                });
                const id = I3AuditRequestId.create();
                await db.i3AuditRequest.create({
                    data: {
                        id,
                        organizationId,
                        campaignId: request.campaign ? elsewhereCampaignId : campaignId,
                        d4hMemberId: request.memberId,
                        memberName: request.memberName,
                        heldItems: [],
                        deliveryStatus: "Sent",
                        withdrawnAt: request.withdrawn ? submittedAt : null,
                        formInstanceId,
                    },
                });
                if (request.submittedData) {
                    await seedI3Audit(db, id, { answers: request.submittedData, submittedAt });
                }
            }
        });

        it("reads only submitted, not withdrawn, answers, a reopened one by its last submit", async () => {
            const report = await editor().getNeedsReport({ organizationId: T.org, campaignId });

            expect(report).toEqual({
                groups: [
                    {
                        templateId: T.helmet,
                        templateName: "Helmet",
                        category: "PPE",
                        variantLabel: "Petzl Vertex",
                        size: "M",
                        count: 2,
                        members: ["Ana Lee", "Zoe North"],
                    },
                ],
                extras: [
                    { memberName: "Ana Lee", item: "Head torch", size: "No size given", notes: "" },
                    {
                        memberName: "Zoe North",
                        item: "Head torch",
                        size: "No size given",
                        notes: "",
                    },
                ],
            });
            expect(getConfiguredD4HAccessToken).not.toHaveBeenCalled();
        });

        it("is NOT_FOUND for another org's campaign", async () => {
            await expect(
                editor().getNeedsReport({ organizationId: T.org, campaignId: elsewhereCampaignId }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("gives the same needs as CSV, a row per need", async () => {
            const csv = await editor().getNeedsReportCsv({ organizationId: T.org, campaignId });

            expect(csv.split("\r\n")).toEqual([
                "Template,Variant,Size,Member,Reason,Notes",
                expect.stringMatching(/^Helmet,Petzl Vertex,M,Ana Lee,/),
                expect.stringMatching(/^Helmet,Petzl Vertex,M,Zoe North,/),
                "(not on list),Head torch,No size given,Ana Lee,,",
                "(not on list),Head torch,No size given,Zoe North,,",
                "",
            ]);
        });
    });

    // Last: it adds a campaign the earlier lists don't expect.
    describe("listCampaigns with a teamId", () => {
        it("lists only that team's campaigns", async () => {
            const { campaignId } = await editor().createCampaign({
                ...create,
                teamId: T.alpineTeam,
            });

            const alpine = await editor().listCampaigns({
                organizationId: T.org,
                teamId: T.alpineTeam,
            });
            expect(alpine.map((campaign) => campaign.id)).toEqual([campaignId]);

            const rescue = await editor().listCampaigns({ organizationId: T.org, teamId: T.team });
            expect(rescue.length).toBeGreaterThan(0);
            expect(rescue.every((campaign) => campaign.team.id === T.team)).toBe(true);

            const all = await editor().listCampaigns({ organizationId: T.org });
            expect(all).toHaveLength(alpine.length + rescue.length);
        });
    });
});

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { addDays } from "date-fns";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NotFoundError, ValidationError } from "@/lib/errors";
import { EMPTY_HELD_ANSWER, EMPTY_MISSING_ANSWER } from "@/lib/i3-audit-validate";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { D4HTaskId } from "@/lib/schemas/d4h-task";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditId,
    I3AuditRequestId,
    I3AuditResponseData,
    type I3AuditHeldItem,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { I3TemplateVariantId } from "@/lib/schemas/i3-template-variant";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { expireD4HTeamMembers, getD4HTokenMetadata } from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems } from "@/server/d4h-api/equipment";
import { getD4HTeamFitContext } from "@/server/services/i3-templates";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { item, seedI3Audit, TEAM_ID } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import {
    applyFixes,
    listAuditDifferences,
    listCampaignDifferences,
    requireAuditById,
    type I3AuditApplyDeps,
} from "./i3-audits";

vi.mock("@/server/d4h-access-token", () => ({
    toD4HCredentialRef: vi.fn((token: { id: string }) => ({
        credentialId: token.id,
        organizationId: null,
        userId: null,
    })),
}));

vi.mock("@/server/d4h-api/client", () => ({
    expireD4HTeamMembers: vi.fn(),
    // Not reached: the applyFixes tests pass their own deps.
    fetchD4HWhoami: vi.fn(),
    // Equipment UPDATE on the team, not CREATE.
    fetchD4HWhoamiCached: vi.fn(async () => ({
        account: { id: 1, resourceType: "Account" },
        members: [
            {
                id: 500,
                resourceType: "Member",
                hasAccess: true,
                name: "Ana Admin",
                owner: { id: TEAM_ID, resourceType: "Team", title: "Rescue Team" },
                permissions: { Equipment: { UPDATE: true, CREATE: false } },
            },
        ],
    })),
    getD4HTokenMetadata: vi.fn(async () => ({
        d4HTeams: [{ id: TEAM_ID, resourceType: "Team", title: "Rescue Team", permissions: {} }],
        d4HOrganisations: [],
    })),
    getD4HTeamMembers: vi.fn(async () => [
        d4hMember(42, "John Smith", " john@example.com "),
        d4hMember(43, "Ana Lee", "  "),
        d4hMember(44, "Kim Tan", "kim@example.com"),
    ]),
}));

vi.mock("@/server/d4h-api/equipment", async (importOriginal) => ({
    // Pure, so it runs for real.
    filterTeamIssuedItems: (await importOriginal<typeof import("@/server/d4h-api/equipment")>())
        .filterTeamIssuedItems,
    fetchD4HTeamEquipmentItems: vi.fn(),
    // Not reached: the applyFixes tests pass their own deps.
    createD4HEquipmentItem: vi.fn(),
    patchD4HEquipmentItem: vi.fn(),
}));

vi.mock("@/server/services/i3-templates", () => ({
    getD4HTeamFitContext: vi.fn(),
}));

function d4hMember(id: number, name: string, email: string) {
    return {
        id,
        resourceType: "Member" as const,
        email: { value: email, verified: true },
        name,
        owner: { id: TEAM_ID, resourceType: "Team" as const },
        position: null,
        ref: null,
        role: { id: null, resourceType: "Role" as const },
        status: "OPERATIONAL" as const,
    };
}

describe("audits", () => {
    const HELMET_KIND = 50;
    const S = {
        org: OrganizationId.create(),
        admin: UserId.create(),
        helmet: I3TemplateId.create(),
        otherOrg: OrganizationId.create(),
        team: TeamId.create(),
        otherOrgTeam: TeamId.create(),
    };
    const db = createMockPrisma();
    const accessToken = { id: "d4h-token-fixture-id" } as unknown as D4HAccessToken_ServerOnly;

    const ctx = () =>
        createOrganizationMockContext({
            organizationId: S.org,
            user: { id: S.admin, name: "Ana Admin", role: "admin" },
            prisma: db,
        });

    beforeAll(async () => {
        await db.team.create({
            data: { id: S.team, organizationId: S.org, name: "Rescue" },
        });
        await db.i3Template.create({
            data: {
                id: S.helmet,
                organizationId: S.org,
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
    });

    describe("listCampaignDifferences and listAuditDifferences", () => {
        const campaignId = I3AuditCampaignId.create();
        const otherOrgCampaignId = I3AuditCampaignId.create();
        const submittedAt = new Date("2026-11-22T09:00:00Z");
        const helmetTemplate: I3AuditTemplate = {
            id: S.helmet,
            category: "PPE",
            name: "Helmet",
            variants: [],
            requireSN: false,
            sizeOptions: [],
        };
        /** A stored template whose I3 template has since been deleted. */
        const deletedTemplate: I3AuditTemplate = {
            ...helmetTemplate,
            id: I3TemplateId.create(),
            name: "Gone",
        };
        const heldHelmet = (id: number): I3AuditHeldItem => ({
            id: String(id),
            templateId: S.helmet,
            description: "Helmet",
            serial: null,
            variantId: null,
            problems: [],
        });
        const answer = (overrides: Partial<I3AuditResponseData>): I3AuditResponseData => ({
            held: {},
            missing: {},
            extras: [],
            comments: "",
            ...overrides,
        });

        beforeAll(async () => {
            for (const [id, organizationId] of [
                [campaignId, S.org],
                [otherOrgCampaignId, S.otherOrg],
            ] as const) {
                await db.i3AuditCampaign.create({
                    data: {
                        id,
                        organizationId,
                        name: "Differences",
                        teamId: organizationId === S.org ? S.team : S.otherOrgTeam,
                        d4hTeamId: TEAM_ID,
                        d4hTeamName: "Rescue Team",
                        templates: [helmetTemplate, deletedTemplate],
                    },
                });
            }

            const requests: {
                memberId: number;
                memberName: string;
                heldItems: I3AuditHeldItem[];
                submittedData: I3AuditResponseData | null;
                withdrawn?: boolean;
            }[] = [
                // Says they don't have item 1, which D4H still has with them: mark it LOST.
                {
                    memberId: 42,
                    memberName: "John Smith",
                    heldItems: [heldHelmet(1)],
                    submittedData: answer({
                        held: {
                            "1": { ...EMPTY_HELD_ANSWER, check: "not-right", issues: ["not-held"] },
                        },
                    }),
                },
                // Has one D4H doesn't record (no CREATE), and answered the deleted template.
                {
                    memberId: 44,
                    memberName: "Kim Tan",
                    heldItems: [],
                    submittedData: answer({
                        missing: {
                            [S.helmet]: { ...EMPTY_MISSING_ANSWER, has: "yes" },
                            [deletedTemplate.id]: { ...EMPTY_MISSING_ANSWER, has: "yes" },
                        },
                    }),
                },
                // Left the team; a serial fix already queued.
                {
                    memberId: 99,
                    memberName: "Lee Gone",
                    heldItems: [heldHelmet(3)],
                    submittedData: answer({
                        held: {
                            "3": {
                                ...EMPTY_HELD_ANSWER,
                                check: "not-right",
                                issues: ["serial"],
                                serial: " SN-9 ",
                            },
                        },
                    }),
                },
                // Agrees with D4H: listed, with no differences.
                {
                    memberId: 43,
                    memberName: "Ana Lee",
                    heldItems: [],
                    submittedData: answer({
                        missing: {
                            [S.helmet]: { ...EMPTY_MISSING_ANSWER, has: "no", need: false },
                        },
                    }),
                },
                // Withdrawn after submitting, and never submitted: left out.
                {
                    memberId: 45,
                    memberName: "Bo Withdrawn",
                    heldItems: [heldHelmet(5)],
                    submittedData: answer({
                        held: {
                            "5": { ...EMPTY_HELD_ANSWER, check: "not-right", issues: ["not-held"] },
                        },
                    }),
                    withdrawn: true,
                },
                { memberId: 46, memberName: "Cy Unsent", heldItems: [], submittedData: null },
            ];
            for (const request of requests) {
                const formInstanceId = FormInstanceId.create();
                await db.formInstance.create({
                    data: {
                        id: formInstanceId,
                        formKey: "d4h-i3-audit",
                        organizationId: S.org,
                        userId: null,
                        formData: answer({}),
                        formStatus: request.submittedData ? "Submitted" : "Draft",
                    },
                });
                const id = I3AuditRequestId.create();
                await db.i3AuditRequest.create({
                    data: {
                        id,
                        organizationId: S.org,
                        campaignId,
                        d4hMemberId: request.memberId,
                        memberName: request.memberName,
                        heldItems: request.heldItems,
                        deliveryStatus: "Sent",
                        withdrawnAt: request.withdrawn ? submittedAt : null,
                        formInstanceId,
                    },
                });
                if (request.submittedData) {
                    await seedI3Audit(db, id, { answers: request.submittedData, submittedAt });
                }
            }

            await db.d4HTask.create({
                data: {
                    id: D4HTaskId.create(),
                    organizationId: S.org,
                    d4hTeamId: TEAM_ID,
                    resourceType: "Equipment",
                    resourceId: 3,
                    itemLabel: "#000003 Helmet",
                    kind: "SetSerial",
                    payload: { serial: "SN-9" },
                },
            });
        });

        beforeEach(() => {
            vi.mocked(fetchD4HTeamEquipmentItems).mockResolvedValue([
                item(1, 42, HELMET_KIND),
                item(3, 99, HELMET_KIND, { serial: "SN-1" }),
                item(5, 45, HELMET_KIND),
            ]);
        });

        it("lists each submitted member's differences, by name", async () => {
            const result = await listCampaignDifferences(ctx(), { accessToken, campaignId });

            expect(result.permissions).toEqual({ update: true, create: false });
            expect(
                result.members.map(({ memberName, inTeam, differences }) => ({
                    memberName,
                    inTeam,
                    differences: differences.map(({ key, kind, fix, state, reason }) => ({
                        key,
                        kind,
                        fix,
                        state,
                        reason,
                    })),
                })),
            ).toEqual([
                { memberName: "Ana Lee", inTeam: true, differences: [] },
                {
                    memberName: "John Smith",
                    inTeam: true,
                    differences: [
                        {
                            key: "notheld:1:lost",
                            kind: "NotHeld",
                            fix: { type: "patch-lost" },
                            state: "selectable",
                            reason: undefined,
                        },
                    ],
                },
                {
                    memberName: "Kim Tan",
                    inTeam: true,
                    differences: [
                        {
                            key: `unrecorded:${S.helmet}:create=-/-`,
                            kind: "Unrecorded",
                            fix: { type: "create", variant: null, serial: null },
                            state: "unavailable",
                            reason: "Needs D4H Equipment CREATE",
                        },
                        {
                            key: "unlinked:" + deletedTemplate.id,
                            kind: "Unlinked",
                            fix: null,
                            state: "info",
                            reason: undefined,
                        },
                    ],
                },
                {
                    memberName: "Lee Gone",
                    inTeam: false,
                    differences: [
                        {
                            key: "serial:3:task-serial=SN-9",
                            kind: "Serial",
                            fix: { type: "task", taskKind: "SetSerial", serial: "SN-9" },
                            state: "queued",
                            reason: "Task already queued",
                        },
                    ],
                },
            ]);
            expect(fetchD4HTeamEquipmentItems).toHaveBeenCalledWith(accessToken, TEAM_ID);
        });

        it("throws NotFoundError for another org's campaign", async () => {
            await expect(
                listCampaignDifferences(ctx(), { accessToken, campaignId: otherOrgCampaignId }),
            ).rejects.toThrow(NotFoundError);
        });

        it("lists one audit's differences, a withdrawn member's too", async () => {
            const auditOf = async (memberName: string) => {
                const { id } = await db.i3Audit.findFirstOrThrow({
                    where: { campaignId, memberName },
                });
                return I3AuditId.schema.parse(id);
            };
            const { permissions, members } = await listCampaignDifferences(ctx(), {
                accessToken,
                campaignId,
            });

            const auditId = await auditOf("John Smith");
            expect(await listAuditDifferences(ctx(), { accessToken, auditId })).toEqual({
                permissions,
                members: members.filter((member) => member.auditId === auditId),
            });

            const withdrawn = await auditOf("Bo Withdrawn");
            expect(
                await listAuditDifferences(ctx(), { accessToken, auditId: withdrawn }),
            ).toMatchObject({
                members: [{ auditId: withdrawn, differences: [{ key: "notheld:5:lost" }] }],
            });
        });

        it("throws NotFoundError when the token doesn't reach the D4H team", async () => {
            vi.mocked(getD4HTokenMetadata).mockResolvedValueOnce({
                d4HTeams: [],
                d4HOrganisations: [],
            });
            await expect(
                listCampaignDifferences(ctx(), { accessToken, campaignId }),
            ).rejects.toThrow(NotFoundError);
        });
    });

    describe("applyFixes", () => {
        const RADIO_KIND = 60;
        const TORCH_KIND = 70;
        const CREATED_ITEM_ID = 777;
        const A = {
            bundle: I3BundleId.create(),
            campaign: I3AuditCampaignId.create(),
            radio: I3TemplateId.create(),
            radioVariant: I3TemplateVariantId.create(),
            torch: I3TemplateId.create(),
            john: I3AuditRequestId.create(),
            johnForm: FormInstanceId.create(),
            withdrawn: I3AuditRequestId.create(),
        };
        /** The audits their submits left. */
        let johnAudit: I3AuditId;
        let withdrawnAudit: I3AuditId;
        const NOTE = "Audit Fixes: John Smith reported";
        /** John's differences' keys, each naming its fix. */
        const K = {
            lost: "notheld:11:lost",
            lostTask: "notheld:11:task-lost",
            serial: "serial:12:task-serial=SN-NEW",
            variant: "variant:12:task-variant=900/901",
            unrecorded: `unrecorded:${A.torch}:create=-/T-1`,
        };
        const template = (
            id: string,
            name: string,
            variants: I3AuditTemplate["variants"] = [],
        ): I3AuditTemplate => ({
            id,
            category: "PPE",
            name,
            variants,
            requireSN: false,
            sizeOptions: [],
        });
        const held = (id: number, templateId: string, description: string): I3AuditHeldItem => ({
            id: String(id),
            templateId,
            description,
            serial: null,
            variantId: null,
            problems: [],
        });
        /**
         * John holds helmet 11 (says he doesn't) and radio 12 (says it's serial SN-NEW, a Motorola
         * DP4400), and says he has a torch D4H doesn't record.
         */
        const johnAnswer: I3AuditResponseData = {
            held: {
                "11": { ...EMPTY_HELD_ANSWER, check: "not-right", issues: ["not-held"] },
                "12": {
                    ...EMPTY_HELD_ANSWER,
                    check: "not-right",
                    issues: ["details", "serial"],
                    serial: " SN-NEW ",
                    variantId: A.radioVariant,
                },
            },
            missing: { [A.torch]: { ...EMPTY_MISSING_ANSWER, has: "yes", serial: " T-1 " } },
            extras: [],
            comments: "",
        };

        /** Equipment UPDATE and CREATE on the team, unless turned off. */
        function whoami({ update = true, create = true } = {}) {
            return {
                account: { id: 1, resourceType: "Account" as const },
                members: [
                    {
                        id: 500,
                        resourceType: "Member" as const,
                        hasAccess: true,
                        name: "Ana Admin",
                        owner: { id: TEAM_ID, resourceType: "Team" as const, title: "Rescue Team" },
                        permissions: { Equipment: { UPDATE: update, CREATE: create } },
                    },
                ],
            };
        }

        function makeDeps(permissions: { update?: boolean; create?: boolean } = {}) {
            return {
                fetchWhoami: vi.fn(async () => whoami(permissions)),
                patchD4HEquipmentItem: vi.fn(async () => {}),
                createD4HEquipmentItem: vi.fn(async () => CREATED_ITEM_ID),
            } satisfies I3AuditApplyDeps;
        }

        /** The team's fit context: every record team-owned, unless `kindTeam` says otherwise. */
        function fitContext({ kindTeam = TEAM_ID }: { kindTeam?: number } = {}) {
            const owned = (id: number, teamId = TEAM_ID) => ({
                id,
                title: `Record ${id}`,
                owner: { resourceType: "Team" as const, id: teamId, title: "Rescue Team" },
            });
            return {
                team: { id: TEAM_ID, resourceType: "Team", title: "Rescue Team", permissions: {} },
                catalogue: {
                    categories: [owned(1)],
                    kinds: [owned(TORCH_KIND, kindTeam)],
                    brands: [],
                    models: [],
                },
            } as unknown as Awaited<ReturnType<typeof getD4HTeamFitContext>>;
        }

        const apply = (keys: string[], deps = makeDeps(), auditId = johnAudit) =>
            applyFixes(ctx(), { accessToken, auditId, keys }, deps);

        const batchCount = () =>
            db.logBatch.count({ where: { operationKey: "i3-audit-apply-fixes" } });

        beforeAll(async () => {
            for (const [id, name, kindId] of [
                [A.radio, "Radio", RADIO_KIND],
                [A.torch, "Torch", TORCH_KIND],
            ] as const) {
                await db.i3Template.create({
                    data: {
                        id,
                        organizationId: S.org,
                        name,
                        description: "",
                        d4h: {
                            create: {
                                categoryId: 1,
                                categoryTitle: "PPE",
                                kindId,
                                kindTitle: name,
                                outputRefFormat: "",
                                requireSN: false,
                            },
                        },
                    },
                });
            }
            await db.i3TemplateVariant.create({
                data: {
                    id: A.radioVariant,
                    templateId: A.radio,
                    name: "DP4400",
                    d4h: {
                        create: {
                            brandId: 900,
                            brandTitle: "Motorola",
                            modelId: 901,
                            modelTitle: "DP4400",
                        },
                    },
                },
            });
            await db.i3Bundle.create({
                data: { id: A.bundle, organizationId: S.org, name: "Responder", description: "" },
            });
            await db.i3AuditCampaign.create({
                data: {
                    id: A.campaign,
                    organizationId: S.org,
                    name: "Fixes",
                    teamId: S.team,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    bundleId: A.bundle,
                    templates: [
                        template(S.helmet, "Helmet"),
                        template(A.radio, "Radio", [
                            { id: A.radioVariant, label: "Motorola DP4400", size: null },
                        ]),
                        // Asks its serial, so the torch John says he has keeps "T-1".
                        { ...template(A.torch, "Torch"), requireSN: true },
                    ],
                },
            });

            const submittedAt = new Date("2026-11-22T09:00:00Z");
            const seedSubmitted = async (request: {
                id: I3AuditRequestId;
                formInstanceId: FormInstanceId;
                d4hMemberId: number;
                memberName: string;
                withdrawnAt?: Date;
                tokenHash?: string;
                expiresAt?: Date;
            }) => {
                await db.formInstance.create({
                    data: {
                        id: request.formInstanceId,
                        formKey: "d4h-i3-audit",
                        organizationId: S.org,
                        userId: null,
                        formData: johnAnswer,
                        formStatus: "Submitted",
                    },
                });
                await db.i3AuditRequest.create({
                    data: {
                        ...request,
                        organizationId: S.org,
                        campaignId: A.campaign,
                        heldItems: [held(11, S.helmet, "Helmet"), held(12, A.radio, "Radio")],
                        deliveryStatus: "Sent",
                    },
                });
                return seedI3Audit(db, request.id, { answers: johnAnswer, submittedAt });
            };
            johnAudit = await seedSubmitted({
                id: A.john,
                formInstanceId: A.johnForm,
                d4hMemberId: 42,
                memberName: "John Smith",
                tokenHash: "john-hash",
                expiresAt: addDays(new Date(), 14),
            });
            withdrawnAudit = await seedSubmitted({
                id: A.withdrawn,
                formInstanceId: FormInstanceId.create(),
                d4hMemberId: 43,
                memberName: "Ana Lee",
                withdrawnAt: submittedAt,
            });
        });

        beforeEach(async () => {
            await db.d4HTask.deleteMany({ where: { resourceId: { in: [11, 12] } } });
            vi.mocked(fetchD4HTeamEquipmentItems).mockResolvedValue([
                item(11, 42, HELMET_KIND),
                item(12, 42, RADIO_KIND, { serial: "SN-OLD" }),
            ]);
            vi.mocked(getD4HTeamFitContext).mockResolvedValue(fitContext());
        });

        it("applies each fix from the recomputed differences, in one log batch", async () => {
            const deps = makeDeps();
            const batchesBefore = await batchCount();

            const result = await apply([K.lost, K.serial, K.variant, K.unrecorded], deps);

            expect(result).toEqual({
                auditId: johnAudit,
                campaignId: A.campaign,
                applied: [
                    { key: K.lost, label: "#000011 Kind" },
                    { key: K.unrecorded, label: "Torch" },
                ],
                queued: [
                    { key: K.serial, label: "#000012 Kind" },
                    { key: K.variant, label: "#000012 Kind" },
                ],
                skipped: [],
                failed: [],
            });
            expect(deps.fetchWhoami).toHaveBeenCalledWith(accessToken);
            expect(deps.patchD4HEquipmentItem).toHaveBeenCalledExactlyOnceWith(
                accessToken,
                TEAM_ID,
                11,
                { status: "LOST", updateNotes: `${NOTE} they don't have it.` },
            );
            expect(deps.createD4HEquipmentItem).toHaveBeenCalledExactlyOnceWith(
                accessToken,
                TEAM_ID,
                {
                    categoryId: 1,
                    kindId: TORCH_KIND,
                    memberId: 42,
                    serial: "T-1",
                    brandId: undefined,
                    modelId: undefined,
                },
            );

            const tasks = await db.d4HTask.findMany({
                where: { resourceId: 12 },
                orderBy: { kind: "asc" },
            });
            expect(tasks).toMatchObject([
                {
                    kind: "SetSerial",
                    d4hTeamId: TEAM_ID,
                    itemLabel: "#000012 Kind",
                    formInstanceId: A.johnForm,
                    payload: { serial: "SN-NEW", note: `${NOTE} serial SN-NEW.` },
                },
                {
                    kind: "SetVariant",
                    formInstanceId: A.johnForm,
                    payload: {
                        brandId: 900,
                        brand: "Motorola",
                        modelId: 901,
                        model: "DP4400",
                        note: `${NOTE} Motorola DP4400.`,
                    },
                },
            ]);

            expect(await batchCount()).toBe(batchesBefore + 1);
            // The entry for the item just created is in the new batch.
            const { batchId } = await db.logEntry.findFirstOrThrow({
                where: { objectType: "D4HEquipmentItem", objectId: String(CREATED_ITEM_ID) },
                orderBy: { sequence: "desc" },
            });
            expect(
                await db.logBatch.findUniqueOrThrow({ where: { id: batchId ?? "" } }),
            ).toMatchObject({ operationKey: "i3-audit-apply-fixes", userId: S.admin });
            const entries = await db.logEntry.findMany({
                where: { batchId },
                include: { objects: true },
            });
            const byObject = (objectType: string, objectId: string) =>
                entries.find(
                    (entry) => entry.objectType === objectType && entry.objectId === objectId,
                );
            expect(entries).toHaveLength(4);
            expect(byObject("D4HEquipmentItem", "11")).toMatchObject({
                action: "Update",
                changes: [{ type: "obj_mod", path: ["status"], prev: "OPERATIONAL", curr: "LOST" }],
            });
            expect(byObject("D4HEquipmentItem", String(CREATED_ITEM_ID))).toMatchObject({
                action: "Create",
            });
            for (const objectId of ["11", String(CREATED_ITEM_ID)]) {
                expect(byObject("D4HEquipmentItem", objectId)?.objects).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({
                            objectType: "I3Audit",
                            objectId: johnAudit,
                            role: "context",
                        }),
                        expect.objectContaining({
                            objectType: "I3AuditRequest",
                            objectId: A.john,
                            role: "context",
                        }),
                    ]),
                );
            }
            expect(entries.filter((entry) => entry.objectType === "D4HTask")).toHaveLength(2);
        });

        it("queues a MarkLost task instead of the PATCH without D4H Equipment UPDATE", async () => {
            const deps = makeDeps({ update: false });

            const result = await apply([K.lostTask], deps);

            expect(result.queued).toEqual([{ key: K.lostTask, label: "#000011 Kind" }]);
            expect(deps.patchD4HEquipmentItem).not.toHaveBeenCalled();
            expect(await db.d4HTask.findMany({ where: { resourceId: 11 } })).toMatchObject([
                {
                    kind: "MarkLost",
                    formInstanceId: A.johnForm,
                    payload: { note: `${NOTE} they don't have it.` },
                },
            ]);
        });

        it("skips an Unrecorded fix without D4H Equipment CREATE", async () => {
            const deps = makeDeps({ create: false });

            const result = await apply([K.unrecorded], deps);

            expect(result.skipped).toEqual([{ key: K.unrecorded }]);
            expect(result.applied).toEqual([]);
            expect(deps.createD4HEquipmentItem).not.toHaveBeenCalled();
        });

        it("fails a create whose template no longer fits the team", async () => {
            vi.mocked(getD4HTeamFitContext).mockResolvedValue(fitContext({ kindTeam: 8 }));
            const deps = makeDeps();

            const result = await apply([K.unrecorded], deps);

            expect(result.failed).toEqual([
                {
                    key: K.unrecorded,
                    label: "Torch",
                    error: `"Torch" can't be issued to Rescue Team: its D4H records aren't owned by Rescue Team or its D4H organisation.`,
                },
            ]);
            expect(deps.createD4HEquipmentItem).not.toHaveBeenCalled();
        });

        it("skips stale keys and writes no log batch when nothing is applied", async () => {
            await db.d4HTask.create({
                data: {
                    id: D4HTaskId.create(),
                    organizationId: S.org,
                    d4hTeamId: TEAM_ID,
                    resourceType: "Equipment",
                    resourceId: 12,
                    itemLabel: "#000012 Kind",
                    kind: "SetSerial",
                    payload: { serial: "SN-NEW" },
                },
            });
            const deps = makeDeps();
            const batchesBefore = await batchCount();

            const result = await apply([K.serial, "notheld:999:lost", "gone:11"], deps);

            expect(result).toMatchObject({
                applied: [],
                queued: [],
                failed: [],
                skipped: [{ key: K.serial }, { key: "notheld:999:lost" }, { key: "gone:11" }],
            });
            expect(await batchCount()).toBe(batchesBefore);
            expect(await db.d4HTask.count({ where: { resourceId: 12 } })).toBe(1);
        });

        it("keeps going past a failed D4H write and reports D4H's message", async () => {
            const deps = makeDeps();
            deps.patchD4HEquipmentItem.mockRejectedValueOnce(
                new Error("Failed to update D4H equipment item 11 in team 7: 422"),
            );
            const patchesLogged = () =>
                db.logEntry.count({
                    where: { objectType: "D4HEquipmentItem", objectId: "11", action: "Update" },
                });
            const loggedBefore = await patchesLogged();

            const result = await apply([K.lost, K.unrecorded], deps);

            expect(result.failed).toEqual([
                {
                    key: K.lost,
                    label: "#000011 Kind",
                    error: "Failed to update D4H equipment item 11 in team 7: 422",
                },
            ]);
            expect(result.applied).toEqual([{ key: K.unrecorded, label: "Torch" }]);
            expect(await patchesLogged()).toBe(loggedBefore);
        });

        it("skips a key whose fix differs from the recomputed one", async () => {
            // Shown as a MarkLost task, but the token has UPDATE now; shown with a serial John
            // has since changed.
            const deps = makeDeps();
            const batchesBefore = await batchCount();

            const result = await apply([K.lostTask, "serial:12:task-serial=SN-OTHER"], deps);

            expect(result).toMatchObject({
                applied: [],
                queued: [],
                failed: [],
                skipped: [{ key: K.lostTask }, { key: "serial:12:task-serial=SN-OTHER" }],
            });
            expect(deps.patchD4HEquipmentItem).not.toHaveBeenCalled();
            expect(await db.d4HTask.count({ where: { resourceId: { in: [11, 12] } } })).toBe(0);
            expect(await batchCount()).toBe(batchesBefore);
        });

        it("reads the team's members fresh only for an Unrecorded key", async () => {
            vi.mocked(expireD4HTeamMembers).mockClear();
            await apply([K.serial]);
            expect(expireD4HTeamMembers).not.toHaveBeenCalled();

            await apply([K.unrecorded]);
            expect(expireD4HTeamMembers).toHaveBeenCalledWith(expect.anything(), TEAM_ID);
        });

        it("reports a D4H write whose log entry fails as applied, with a warning", async () => {
            const deps = makeDeps();
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            const spy = vi
                .spyOn(db.logEntry, "create")
                .mockImplementationOnce((() =>
                    Promise.reject(
                        new Error("log write failed"),
                    )) as unknown as typeof db.logEntry.create);
            const batchesBefore = await batchCount();
            try {
                const result = await apply([K.lost, K.serial], deps);

                expect(result.applied).toEqual([
                    {
                        key: K.lost,
                        label: "#000011 Kind",
                        warning: "Done in D4H, but not recorded in the AVUT history.",
                    },
                ]);
                expect(result.queued).toEqual([{ key: K.serial, label: "#000012 Kind" }]);
                expect(result.failed).toEqual([]);
                expect(errors).toHaveBeenCalled();
                // The failed entry's batch rolled back with it; the task's entry opened it.
                expect(await batchCount()).toBe(batchesBefore + 1);
            } finally {
                spy.mockRestore();
                errors.mockRestore();
            }
        });

        it("logs a created item D4H returned no id for, as applied", async () => {
            const deps = makeDeps();
            deps.createD4HEquipmentItem.mockResolvedValueOnce(null as never);

            const result = await apply([K.unrecorded], deps);

            expect(result.applied).toEqual([{ key: K.unrecorded, label: "Torch" }]);
            expect(
                await db.logEntry.findFirst({
                    where: { objectType: "D4HEquipmentItem", objectId: "unknown" },
                }),
            ).toMatchObject({ action: "Create", description: expect.stringContaining("no id") });
        });

        it("leaves no empty log batch when the first task fails to queue", async () => {
            const spy = vi
                .spyOn(db.d4HTask, "create")
                .mockImplementationOnce((() =>
                    Promise.reject(
                        new Error("insert failed"),
                    )) as unknown as typeof db.d4HTask.create);
            const batchesBefore = await batchCount();
            try {
                const result = await apply([K.serial]);

                expect(result.failed).toEqual([
                    { key: K.serial, label: "#000012 Kind", error: "insert failed" },
                ]);
                expect(await batchCount()).toBe(batchesBefore);
            } finally {
                spy.mockRestore();
            }
        });

        it.each([
            ["named by its bundle", "Audit Responder"],
            ["unnamed once its bundle is purged", "Audit"],
        ] as const)("applies a standalone audit's fixes, %s", async (_, source) => {
            await db.i3Audit.update({
                where: { id: johnAudit },
                data: {
                    campaignId: null,
                    requestId: null,
                    bundleId: source === "Audit" ? null : A.bundle,
                },
            });
            try {
                const deps = makeDeps();

                expect(await requireAuditById(ctx(), johnAudit)).toMatchObject({
                    bundle: source === "Audit" ? null : { id: A.bundle, name: "Responder" },
                    campaign: null,
                    canApply: true,
                    requestId: null,
                    editing: null,
                });
                expect(await apply([K.lost], deps)).toMatchObject({
                    auditId: johnAudit,
                    campaignId: null,
                    applied: [{ key: K.lost }],
                });
                expect(deps.patchD4HEquipmentItem).toHaveBeenCalledExactlyOnceWith(
                    accessToken,
                    TEAM_ID,
                    11,
                    {
                        status: "LOST",
                        updateNotes: `${source}: John Smith reported they don't have it.`,
                    },
                );
                const entry = await db.logEntry.findFirstOrThrow({
                    where: { objectType: "D4HEquipmentItem", objectId: "11" },
                    orderBy: { sequence: "desc" },
                    include: { objects: true },
                });
                expect(
                    entry.objects
                        .filter((object) => object.role === "context")
                        .map((object) => object.objectType),
                ).toEqual(["I3Audit"]);
            } finally {
                await db.i3Audit.update({
                    where: { id: johnAudit },
                    data: { campaignId: A.campaign, requestId: A.john, bundleId: A.bundle },
                });
            }
        });

        /** Expect the audit's apply to be refused before D4H is touched, and its page to say so. */
        async function expectRefused(auditId: I3AuditId) {
            const deps = makeDeps();
            expect(await requireAuditById(ctx(), auditId)).toMatchObject({
                canApply: false,
                editing: null,
            });
            await expect(apply([K.lost], deps, auditId)).rejects.toThrow(ValidationError);
            expect(deps.fetchWhoami).not.toHaveBeenCalled();
            expect(deps.patchD4HEquipmentItem).not.toHaveBeenCalled();
        }

        it("refuses a withdrawn member's audit", async () => {
            await expectRefused(withdrawnAudit);
        });

        it.each(["Archived", "Deleted"] as const)(
            "refuses an %s campaign's audit",
            async (status) => {
                await db.i3AuditCampaign.update({ where: { id: A.campaign }, data: { status } });
                // Reopened, but the link is dead, so the member isn't changing their answers.
                await db.formInstance.update({
                    where: { id: A.johnForm },
                    data: { formStatus: "Draft" },
                });
                try {
                    await expectRefused(johnAudit);
                } finally {
                    await db.i3AuditCampaign.update({
                        where: { id: A.campaign },
                        data: { status: "Active" },
                    });
                    await db.formInstance.update({
                        where: { id: A.johnForm },
                        data: { formStatus: "Submitted" },
                    });
                }
            },
        );

        it("is being changed by the member only while its reopened form's link is live, or by an officer holding it", async () => {
            const live = { tokenHash: "john-hash", expiresAt: addDays(new Date(), 14) };
            const dead = { ...live, tokenHash: null };
            const officer = UserId.create();
            const editing = async (link: { tokenHash: string | null; expiresAt: Date }) => {
                await db.i3AuditRequest.update({ where: { id: A.john }, data: link });
                return (await requireAuditById(ctx(), johnAudit)).editing;
            };
            await db.formInstance.update({
                where: { id: A.johnForm },
                data: { formStatus: "Draft" },
            });
            try {
                expect(await editing(live)).toEqual({ by: "Member", officerName: null });
                expect(await editing(dead)).toBeNull();
                expect(await editing({ ...live, expiresAt: new Date(0) })).toBeNull();

                await db.user.create({
                    data: { id: officer, name: "Bo Officer", email: "bo@example.com" },
                });
                await db.formInstance.update({
                    where: { id: A.johnForm },
                    data: { userId: officer },
                });
                expect(await editing(dead)).toEqual({ by: "Officer", officerName: "Bo Officer" });
                // They still hold it once they've submitted, but it isn't being changed.
                await db.formInstance.update({
                    where: { id: A.johnForm },
                    data: { formStatus: "Submitted" },
                });
                expect(await editing(dead)).toBeNull();
            } finally {
                await db.i3AuditRequest.update({ where: { id: A.john }, data: live });
                await db.formInstance.update({
                    where: { id: A.johnForm },
                    data: { formStatus: "Submitted", userId: null },
                });
            }
        });

        it("throws NotFoundError for an unknown audit", async () => {
            await expect(apply([K.lost], makeDeps(), I3AuditId.create())).rejects.toThrow(
                NotFoundError,
            );
        });
    });
});

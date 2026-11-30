/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { format } from "date-fns";
import type { ReactElement } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TZDate } from "@date-fns/tz";
import { render } from "@react-email/components";

import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { compareBundle } from "@/lib/i3-bundle-compare";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { D4HTaskId } from "@/lib/schemas/d4h-task";
import type { D4HEquipmentListItem } from "@/lib/schemas/d4h/equipment-item";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { I3BundleId, type I3BundleLine } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { I3TemplateVariantId } from "@/lib/schemas/i3-template-variant";
import { OrganizationId } from "@/lib/schemas/organization";
import {
    SELF_AUDIT_TOKEN_DAYS,
    SelfAuditCampaignId,
    SelfAuditRequestId,
    SelfAuditResponseData,
    type SelfAuditHeldItem,
    type SelfAuditTemplate,
} from "@/lib/schemas/self-audit";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { EMPTY_ANSWER } from "@/lib/self-audit-validate";
import {
    expireD4HTeamMembers,
    getD4HTeamMembers,
    getD4HTokenMetadata,
} from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems } from "@/server/d4h-api/equipment";
import { createLinkToken } from "@/server/link-token";
import { getD4HTeamFitContext, listFitsForD4HTeam } from "@/server/services/i3-templates";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import {
    addMembers,
    applyFixes,
    archiveCampaign,
    buildSelfAuditSnapshot,
    createCampaign,
    deleteCampaign,
    discardCampaign,
    listAddableMembers,
    listCampaigns,
    listDifferences,
    listTeams,
    recoverCampaign,
    removeRequest,
    requireCampaignById,
    resendRequest,
    restoreCampaign,
    SEND_SPACING_MS,
    sendCampaign,
    snapshotCampaignMembers,
    statusOf,
    withdrawRequest,
    type SelfAuditApplyDeps,
    type SelfAuditIssuedItem,
    type SelfAuditSendDeps,
    type SelfAuditVariantSource,
} from "./self-audit-campaigns";
import { getSelfAuditByToken } from "./self-audit-public";

// A small member cap, so the cap test needn't add hundreds.
vi.mock("@/lib/schemas/self-audit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/schemas/self-audit")>()),
    SELF_AUDIT_RECIPIENTS_MAX: 5,
}));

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
    listFitsForD4HTeam: vi.fn(),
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

const TEAM_ID = 7;
const HARNESS_KIND = 100;
const GLOVES_KIND = 200;

const T = {
    harness: I3TemplateId.create(),
    gloves: I3TemplateId.create(),
};

/** A Rope/Harness line: serial required, brand and model required, two D4H variants. */
const harnessLine: I3BundleLine = {
    template: {
        id: T.harness,
        name: "Harness",
        status: "Active",
        d4h: {
            categoryId: 1,
            categoryTitle: "Rope",
            kindId: HARNESS_KIND,
            kindTitle: "Harness",
            requireSN: true,
            brandModelRule: "Required",
        },
        variants: [
            { brandId: 1, modelId: 11 },
            { brandId: 1, modelId: 12 },
        ],
    },
};

/** A PPE/Gloves line with no variants and no serial. */
const glovesLine: I3BundleLine = {
    template: {
        id: T.gloves,
        name: "Gloves",
        status: "Active",
        d4h: {
            categoryId: 2,
            categoryTitle: "PPE",
            kindId: GLOVES_KIND,
            kindTitle: "Gloves",
            requireSN: false,
            brandModelRule: "Optional",
        },
        variants: [],
    },
};

const variants: SelfAuditVariantSource[] = [
    { id: "avao", templateId: T.harness, name: "Petzl Avao", d4h: { brandId: 1, modelId: 11 } },
    { id: "falcon", templateId: T.harness, name: "Petzl Falcon", d4h: { brandId: 1, modelId: 12 } },
    // Fits no team: not offered.
    { id: "astro", templateId: T.harness, name: "Petzl Astro", d4h: { brandId: 1, modelId: 13 } },
    // No D4H record: not offered.
    { id: "other", templateId: T.harness, name: "Other harness", d4h: null },
];
const fittingVariantIds = ["avao", "falcon", "other"];

function item(
    id: number,
    holderId: number,
    kindId: number,
    overrides: Partial<D4HEquipmentListItem> = {},
): SelfAuditIssuedItem {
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

const members = [
    { id: 1, name: "Aroha", email: "aroha@example.com" },
    { id: 2, name: "Ben", email: null },
];

function snapshot(items: SelfAuditIssuedItem[]) {
    const comparison = compareBundle({
        lines: [harnessLine, glovesLine],
        members,
        items,
        fittingTemplateIds: [T.harness, T.gloves],
    });
    return buildSelfAuditSnapshot({
        columns: comparison.columns,
        rows: comparison.rows,
        variants,
        fittingVariantIds,
    });
}

describe("buildSelfAuditSnapshot", () => {
    it("offers a template's fitting variants with D4H records, and a free size without any", () => {
        const { templates } = snapshot([]);

        expect(templates).toEqual([
            {
                id: T.harness,
                category: "Rope",
                name: "Harness",
                variants: [
                    { id: "avao", label: "Petzl Avao" },
                    { id: "falcon", label: "Petzl Falcon" },
                ],
                requireSN: true,
                sized: false,
                sizeOptional: true,
                sizeOptions: [],
            },
            {
                id: T.gloves,
                category: "PPE",
                name: "Gloves",
                variants: [],
                requireSN: false,
                sized: true,
                sizeOptional: true,
                sizeOptions: [],
            },
        ]);
        expect(templates[0]).not.toHaveProperty("allowOwn");
        expect(templates[0]).not.toHaveProperty("optional");
    });

    it("lists each counted item, matching a variant on brand and model, with its serial", () => {
        const { members: result } = snapshot([
            item(10, 1, HARNESS_KIND, {
                serial: "H-1",
                brand: { resourceType: "EquipmentBrand", id: 1, title: "Petzl" },
                model: { resourceType: "EquipmentModel", id: 12, title: "Falcon" },
            }),
            item(11, 1, GLOVES_KIND),
            // LOST: doesn't count.
            item(12, 1, GLOVES_KIND, { status: "LOST" }),
        ]);

        const aroha = result.find((entry) => entry.member.id === 1)!;
        expect(aroha.heldCount).toBe(2);
        expect(aroha.heldItems).toEqual([
            {
                id: "10",
                templateId: T.harness,
                description: "Petzl Falcon",
                serial: "H-1",
                variantId: "falcon",
                problems: [],
            },
            {
                id: "11",
                templateId: T.gloves,
                description: "000011",
                serial: null,
                variantId: null,
                problems: [],
            },
        ]);

        const ben = result.find((entry) => entry.member.id === 2)!;
        expect(ben).toMatchObject({ member: members[1], heldCount: 0, heldItems: [] });
    });

    it("flags a missing serial, a missing model and a brand/model that's no variant", () => {
        const { members: result } = snapshot([
            // No serial, no model.
            item(20, 1, HARNESS_KIND, {
                brand: { resourceType: "EquipmentBrand", id: 1, title: "Petzl" },
            }),
            // Has a serial, but a model that's not one of the variants.
            item(21, 2, HARNESS_KIND, {
                serial: "H-2",
                brand: { resourceType: "EquipmentBrand", id: 1, title: "Petzl" },
                model: { resourceType: "EquipmentModel", id: 99, title: "Old" },
            }),
        ]);

        const byId = new Map(
            result.flatMap((entry) => entry.heldItems).map((held) => [held.id, held]),
        );
        expect(byId.get("20")).toMatchObject({
            description: "Petzl",
            variantId: null,
            problems: ["serial", "variant"],
        });
        expect(byId.get("21")).toMatchObject({ variantId: null, problems: ["variant"] });
    });

    it("lists an item once, under the first line, when two lines share its D4H kind", () => {
        const chestLine: I3BundleLine = {
            template: { ...harnessLine.template, id: I3TemplateId.create(), name: "Chest harness" },
        };
        const comparison = compareBundle({
            lines: [harnessLine, chestLine],
            members,
            items: [item(40, 1, HARNESS_KIND, { serial: "H-4" })],
            fittingTemplateIds: [harnessLine.template.id, chestLine.template.id],
        });
        const { members: result } = buildSelfAuditSnapshot({
            columns: comparison.columns,
            rows: comparison.rows,
            variants,
            fittingVariantIds,
        });

        const aroha = result.find((entry) => entry.member.id === 1)!;
        expect(aroha.heldItems.map((held) => [held.id, held.templateId])).toEqual([
            ["40", T.harness],
        ]);
        expect(Object.keys(aroha.response.held)).toEqual(["40"]);
    });

    it("asks about the variant of an item matching one that doesn't fit the team", () => {
        // Astro is one of the template's D4H variants, but doesn't fit the team.
        const withAstro: I3BundleLine = {
            template: {
                ...harnessLine.template,
                variants: [...harnessLine.template.variants, { brandId: 1, modelId: 13 }],
            },
        };
        const comparison = compareBundle({
            lines: [withAstro],
            members,
            items: [
                item(50, 1, HARNESS_KIND, {
                    serial: "H-5",
                    brand: { resourceType: "EquipmentBrand", id: 1, title: "Petzl" },
                    model: { resourceType: "EquipmentModel", id: 13, title: "Astro" },
                }),
            ],
            fittingTemplateIds: [T.harness],
        });
        const { members: result } = buildSelfAuditSnapshot({
            columns: comparison.columns,
            rows: comparison.rows,
            variants,
            fittingVariantIds,
        });

        expect(result.find((entry) => entry.member.id === 1)!.heldItems).toEqual([
            expect.objectContaining({ id: "50", variantId: null, problems: ["variant"] }),
        ]);
    });

    it("starts every held item unanswered, and nothing else", () => {
        const { members: result } = snapshot([item(30, 1, GLOVES_KIND), item(31, 1, GLOVES_KIND)]);

        const { response } = result.find((entry) => entry.member.id === 1)!;
        expect(response).toEqual({
            held: {
                "30": { ...EMPTY_ANSWER },
                "31": { ...EMPTY_ANSWER },
            },
            missing: {},
            extras: [],
            comments: "",
        });
        expect(SelfAuditResponseData.parse(response)).toEqual(response);
    });
});

describe("statusOf", () => {
    const base = {
        deliveryStatus: "Sent" as const,
        openedAt: null,
        submittedAt: null,
        formStatus: "Draft",
        withdrawnAt: null,
    };
    const at = new Date("2026-11-21T09:00:00Z");

    it.each([
        ["Withdrawn", { withdrawnAt: at, formStatus: "Submitted", submittedAt: at, openedAt: at }],
        ["Submitted", { formStatus: "Submitted", submittedAt: at, openedAt: at }],
        ["Editing", { submittedAt: at, openedAt: at }],
        ["Opened", { openedAt: at, deliveryStatus: "Failed" as const }],
        ["Failed", { deliveryStatus: "Failed" as const }],
        ["NoEmail", { deliveryStatus: "NoEmail" as const }],
        ["Sent", { deliveryStatus: "Sent" as const }],
        ["Sent", { deliveryStatus: "Pending" as const }],
        ["Unsent", { deliveryStatus: "Unsent" as const }],
    ] as const)("is %s by precedence", (expected, overrides) => {
        expect(statusOf({ ...base, ...overrides })).toBe(expected);
    });
});

describe("campaigns", () => {
    const HELMET_KIND = 50;
    const UNREACHED_D4H_TEAM = 99;
    const S = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        admin: UserId.create(),
        bundle: I3BundleId.create(),
        helmet: I3TemplateId.create(),
        team: TeamId.create(),
        unlinkedTeam: TeamId.create(),
        archivedTeam: TeamId.create(),
        unreachedTeam: TeamId.create(),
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

    /** Deps whose sends succeed, unless `failFor` names the recipient, with numbered tokens. */
    function makeDeps(failFor: string[] = []) {
        let tokens = 0;
        return {
            sendEmail: vi.fn<SelfAuditSendDeps["sendEmail"]>(async ({ to }) =>
                failFor.includes(String(to))
                    ? { ok: false as const, error: new Error("Resend said no") }
                    : { ok: true as const },
            ),
            sleep: vi.fn(async () => {}),
            createLinkToken: vi.fn(() => {
                tokens++;
                return { token: `token-${tokens}`, hash: `hash-${tokens}-${Math.random()}` };
            }),
        } satisfies SelfAuditSendDeps;
    }

    beforeAll(async () => {
        for (const [id, slug] of [
            [S.org, "acme"],
            [S.otherOrg, "other"],
        ] as const) {
            await db.organization.create({
                data: { id, name: slug === "acme" ? "Acme" : "Other", slug, createdAt: new Date() },
            });
        }
        await db.user.create({
            data: {
                id: S.admin,
                name: "Ana Admin",
                email: "ana.admin@example.com",
                emailVerified: true,
                createdAt: new Date(),
                updatedAt: new Date(),
            },
        });
        const teams = [
            { id: S.team, organizationId: S.org, name: "Rescue", d4hTeamId: TEAM_ID },
            { id: S.unlinkedTeam, organizationId: S.org, name: "Unlinked", d4hTeamId: null },
            {
                id: S.archivedTeam,
                organizationId: S.org,
                name: "Archived",
                d4hTeamId: TEAM_ID,
                status: "Archived" as const,
            },
            {
                id: S.unreachedTeam,
                organizationId: S.org,
                name: "Unreached",
                d4hTeamId: UNREACHED_D4H_TEAM,
            },
            { id: S.otherOrgTeam, organizationId: S.otherOrg, name: "Away", d4hTeamId: TEAM_ID },
        ];
        for (const { d4hTeamId, ...team } of teams) {
            await db.team.create({ data: team });
            if (d4hTeamId !== null) {
                await db.team_D4H.create({
                    data: {
                        teamId: team.id,
                        d4hTeamId,
                        d4hTeamName: d4hTeamId === TEAM_ID ? "Rescue Team" : "Far Away Team",
                        d4hServerCode: "ap",
                    },
                });
            }
        }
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
        await db.i3Bundle.create({
            data: { id: S.bundle, organizationId: S.org, name: "Responder", description: "" },
        });
        await db.i3BundleItem.create({ data: { bundleId: S.bundle, templateId: S.helmet } });
    });

    beforeEach(() => {
        vi.mocked(fetchD4HTeamEquipmentItems).mockResolvedValue([item(1, 42, HELMET_KIND)]);
        vi.mocked(listFitsForD4HTeam).mockResolvedValue({
            templateIds: [S.helmet],
            variantIds: [],
        });
    });

    const create = (overrides: { teamId?: TeamId; name?: string } = {}) =>
        createCampaign(ctx(), { accessToken, teamId: S.team, bundleId: S.bundle, ...overrides });

    /**
     * A Draft with three members as they were added, before D4H changed: John (42, an old
     * address; D4H now has another), Ana (43; D4H now has no email) and Kim (44), all `Unsent`,
     * and Lee (45), added with no email (`NoEmail`).
     */
    async function draftWithMembers() {
        const { campaignId } = await create();
        const members = [
            { d4hMemberId: 42, memberName: "Johnny Smith", email: "old-john@example.com" },
            { d4hMemberId: 43, memberName: "Ana Lee", email: "ana@example.com" },
            { d4hMemberId: 44, memberName: "Kim Tan", email: "kim@example.com" },
            { d4hMemberId: 45, memberName: "Lee Park", email: null },
        ];
        const ids: Record<number, SelfAuditRequestId> = {};
        for (const member of members) {
            const id = SelfAuditRequestId.create();
            const formInstanceId = FormInstanceId.create();
            ids[member.d4hMemberId] = id;
            await db.formInstance.create({
                data: {
                    id: formInstanceId,
                    formKey: "d4h-i3-self-audit",
                    organizationId: S.org,
                    userId: null,
                    formData: { held: {}, missing: {}, extras: [], comments: "" },
                    formStatus: "Draft",
                },
            });
            await db.selfAuditRequest.create({
                data: {
                    id,
                    organizationId: S.org,
                    campaignId,
                    ...member,
                    heldItems: [],
                    deliveryStatus: member.email === null ? "NoEmail" : "Unsent",
                    formInstanceId,
                },
            });
        }
        return { campaignId, ids };
    }

    const requestsOf = (campaignId: SelfAuditCampaignId) =>
        db.selfAuditRequest.findMany({ where: { campaignId }, orderBy: { d4hMemberId: "asc" } });

    describe("listTeams", () => {
        it("lists the org's Active teams linked to a D4H team the token reaches", async () => {
            expect(await listTeams(ctx(), accessToken)).toEqual([
                { id: S.team, name: "Rescue", d4hTeamId: TEAM_ID, d4hTeamName: "Rescue Team" },
            ]);
        });
    });

    describe("createCampaign", () => {
        it("creates a Draft pinned to the team, with its templates and no members", async () => {
            const { campaignId } = await create();

            const campaign = await db.selfAuditCampaign.findUniqueOrThrow({
                where: { id: campaignId },
                include: { requests: true },
            });
            expect(campaign).toMatchObject({
                organizationId: S.org,
                teamId: S.team,
                d4hTeamId: TEAM_ID,
                d4hTeamName: "Rescue Team",
                bundleId: S.bundle,
                bundleName: "Responder",
                sentAt: null,
                sentById: null,
                requests: [],
            });
            expect(campaign.templates).toEqual([
                expect.objectContaining({ id: S.helmet, name: "Helmet" }),
            ]);
        });

        it("names it after the bundle and the month in the org's time zone, unless named", async () => {
            const { campaignId } = await create();
            const month = format(new TZDate(new Date(), "Pacific/Auckland"), "MMM yyyy");
            expect(
                await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ name: `Responder ${month}` });

            const { campaignId: named } = await create({ name: "  Winter check  " });
            expect(
                await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: named } }),
            ).toMatchObject({ name: "Winter check" });
        });

        it("logs one Create entry, in no batch", async () => {
            const { campaignId } = await create();
            const entries = await db.logEntry.findMany({ where: { objectId: campaignId } });
            expect(entries).toEqual([
                expect.objectContaining({
                    action: "Create",
                    objectType: "SelfAuditCampaign",
                    batchId: null,
                }),
            ]);
        });

        it("refuses a team with no D4H link, or one that isn't Active", async () => {
            for (const teamId of [S.unlinkedTeam, S.archivedTeam]) {
                await expect(create({ teamId })).rejects.toBeInstanceOf(ValidationError);
            }
        });

        it("refuses a team whose D4H team the token doesn't reach, or another org's team", async () => {
            const before = await db.selfAuditCampaign.count();
            for (const teamId of [S.unreachedTeam, S.otherOrgTeam]) {
                await expect(create({ teamId })).rejects.toBeInstanceOf(NotFoundError);
            }
            expect(await db.selfAuditCampaign.count()).toBe(before);
        });

        it("reads no D4H members or equipment", async () => {
            vi.mocked(getD4HTeamMembers).mockClear();
            vi.mocked(fetchD4HTeamEquipmentItems).mockClear();
            await create();
            expect(getD4HTeamMembers).not.toHaveBeenCalled();
            expect(fetchD4HTeamEquipmentItems).not.toHaveBeenCalled();
        });
    });

    describe("sendCampaign", () => {
        const send = (campaignId: SelfAuditCampaignId, deps: SelfAuditSendDeps) =>
            sendCampaign(ctx(), { accessToken, campaignId }, deps);

        it("emails the members D4H has an email for, at the addresses it has now", async () => {
            const { campaignId } = await draftWithMembers();
            const deps = makeDeps();
            const before = Date.now();

            const result = await send(campaignId, deps);

            // Ana's email is gone from D4H, and Lee still has none.
            expect(result).toEqual({ campaignId, sent: 2, failed: 0, noEmail: 2, inactive: 0 });
            expect(deps.sendEmail).toHaveBeenCalledTimes(2);
            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toEqual([
                "john@example.com",
                "kim@example.com",
            ]);
            const html = await render(deps.sendEmail.mock.calls[0][0].react as ReactElement);
            expect(html).toMatch(/href="[^"]*\/forms\/acme\/d4h-i3-self-audit\/token-1"/);
            expect(html).toContain("Rescue Team");
            expect(html).toContain("Ana Admin");

            const requests = await requestsOf(campaignId);
            expect(
                requests.map((request) => [
                    request.memberName,
                    request.email,
                    request.deliveryStatus,
                ]),
            ).toEqual([
                ["John Smith", "john@example.com", "Sent"],
                ["Ana Lee", null, "NoEmail"],
                ["Kim Tan", "kim@example.com", "Sent"],
                ["Lee Park", null, "NoEmail"],
            ]);
            const days = SELF_AUDIT_TOKEN_DAYS * 24 * 60 * 60 * 1000;
            expect(requests[0].expiresAt!.getTime()).toBeGreaterThanOrEqual(before + days);
            expect(requests[1]).toMatchObject({ tokenHash: null, sentAt: null });

            const campaign = await db.selfAuditCampaign.findUniqueOrThrow({
                where: { id: campaignId },
            });
            expect(campaign.sentById).toBe(S.admin);
            expect(campaign.sentAt!.getTime()).toBeGreaterThanOrEqual(before);
        });

        it("refuses a second send, emailing nobody", async () => {
            const { campaignId } = await draftWithMembers();
            await send(campaignId, makeDeps());

            const deps = makeDeps();
            await expect(send(campaignId, deps)).rejects.toBeInstanceOf(ConflictError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
        });

        it("refuses a send another one claimed first, changing nothing", async () => {
            const { campaignId } = await draftWithMembers();
            // The other send claims it while this one reads D4H.
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await db.selfAuditCampaign.update({
                    where: { id: campaignId },
                    data: { sentAt: new Date() },
                });
                return [];
            });

            const deps = makeDeps();
            await expect(send(campaignId, deps)).rejects.toBeInstanceOf(ConflictError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect((await requestsOf(campaignId)).map((r) => r.deliveryStatus)).toEqual([
                "Unsent",
                "Unsent",
                "Unsent",
                "NoEmail",
            ]);
            expect(
                await db.logEntry.count({ where: { objectId: campaignId, action: "Update" } }),
            ).toBe(0);
        });

        it("refuses a Draft with nobody to send to, before reading D4H", async () => {
            const { campaignId } = await create();
            vi.mocked(getD4HTeamMembers).mockClear();

            await expect(send(campaignId, makeDeps())).rejects.toBeInstanceOf(ValidationError);
            expect(getD4HTeamMembers).not.toHaveBeenCalled();
            expect(
                await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ sentAt: null });
        });

        it("reads D4H's members fresh, not from the cache", async () => {
            const { campaignId } = await draftWithMembers();
            vi.mocked(expireD4HTeamMembers).mockClear();
            vi.mocked(getD4HTeamMembers).mockClear();

            await send(campaignId, makeDeps());

            expect(expireD4HTeamMembers).toHaveBeenCalledWith(
                expect.objectContaining({ credentialId: accessToken.id }),
                TEAM_ID,
            );
            expect(vi.mocked(expireD4HTeamMembers).mock.invocationCallOrder[0]).toBeLessThan(
                vi.mocked(getD4HTeamMembers).mock.invocationCallOrder[0]!,
            );
        });

        it("sends a member added with no email once D4H has one", async () => {
            const { campaignId, ids } = await draftWithMembers();
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(45, "Lee Park", "lee@example.com"),
            ]);
            const deps = makeDeps();

            const result = await send(campaignId, deps);

            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toContain("lee@example.com");
            expect(result).toMatchObject({ noEmail: 0 });
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[45] } }),
            ).toMatchObject({ email: "lee@example.com", deliveryStatus: "Sent" });
        });

        it("refuses a Draft whose members D4H has no email for, leaving it a Draft", async () => {
            const { campaignId } = await draftWithMembers();
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(42, "John Smith", ""),
                d4hMember(43, "Ana Lee", ""),
                d4hMember(44, "Kim Tan", ""),
            ]);
            const deps = makeDeps();

            await expect(send(campaignId, deps)).rejects.toThrow(/no email for any member/);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(
                await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ sentAt: null, sentById: null });
            expect((await requestsOf(campaignId)).map((r) => r.deliveryStatus)).toEqual([
                "Unsent",
                "Unsent",
                "Unsent",
                "NoEmail",
            ]);
        });

        it("rolls the claim back when every member was removed meanwhile", async () => {
            const { campaignId } = await draftWithMembers();
            // Removed while this send reads D4H, after its first read found them.
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await db.selfAuditRequest.deleteMany({ where: { campaignId } });
                return [];
            });

            await expect(send(campaignId, makeDeps())).rejects.toBeInstanceOf(ValidationError);
            expect(
                await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ sentAt: null });
            expect(
                await db.logEntry.count({ where: { objectId: campaignId, action: "Update" } }),
            ).toBe(0);
        });

        it("refuses a campaign whose D4H team the token no longer reaches", async () => {
            const { campaignId } = await draftWithMembers();
            vi.mocked(getD4HTokenMetadata).mockResolvedValueOnce({
                d4HTeams: [],
                d4HOrganisations: [],
            });
            const deps = makeDeps();

            await expect(send(campaignId, deps)).rejects.toBeInstanceOf(NotFoundError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(
                await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ sentAt: null });
        });

        it("is NotFound for another org's campaign", async () => {
            const { campaignId } = await draftWithMembers();
            await expect(
                sendCampaign(
                    createOrganizationMockContext({
                        organizationId: S.otherOrg,
                        user: { id: S.admin, name: "Ana Admin", role: "admin" },
                        prisma: db,
                    }),
                    { accessToken, campaignId },
                    makeDeps(),
                ),
            ).rejects.toBeInstanceOf(NotFoundError);
        });

        it("marks a failed send Failed with no token, and sends the rest", async () => {
            const { campaignId } = await draftWithMembers();
            const result = await send(campaignId, makeDeps(["john@example.com"]));

            expect(result).toMatchObject({ sent: 1, failed: 1, noEmail: 2 });
            const [john, , kim] = await requestsOf(campaignId);
            expect(john).toMatchObject({
                deliveryStatus: "Failed",
                tokenHash: null,
                expiresAt: null,
                sentAt: null,
            });
            expect(kim).toMatchObject({ deliveryStatus: "Sent" });
        });

        it("counts a send whose Sent write keeps failing as sent, keeping its live link", async () => {
            const { campaignId } = await draftWithMembers();
            const deps = makeDeps();
            // John goes first: his Sent write and its one retry both fail.
            const update = db.selfAuditRequest.update.bind(db.selfAuditRequest);
            let sentWrites = 0;
            const spy = vi.spyOn(db.selfAuditRequest, "update").mockImplementation(((
                args: Parameters<typeof update>[0],
            ) => {
                if (args.data.deliveryStatus === "Sent" && ++sentWrites <= 2) {
                    return Promise.reject(new Error("Database unavailable"));
                }
                return update(args);
            }) as unknown as typeof update);
            let result;
            try {
                result = await send(campaignId, deps);
            } finally {
                spy.mockRestore();
            }

            // The email went out, so the link it carries must keep working.
            expect(result).toMatchObject({ sent: 2, failed: 0, noEmail: 2 });
            const [john, , kim] = await requestsOf(campaignId);
            expect(john).toMatchObject({ deliveryStatus: "Pending" });
            expect(john.tokenHash).not.toBeNull();
            expect(john.expiresAt).not.toBeNull();
            expect(kim).toMatchObject({ deliveryStatus: "Sent" });
        });

        it("retries a failed Sent write once", async () => {
            const { campaignId } = await draftWithMembers();
            const update = db.selfAuditRequest.update.bind(db.selfAuditRequest);
            let sentWrites = 0;
            const spy = vi.spyOn(db.selfAuditRequest, "update").mockImplementation(((
                args: Parameters<typeof update>[0],
            ) => {
                if (args.data.deliveryStatus === "Sent" && ++sentWrites === 1) {
                    return Promise.reject(new Error("Database blip"));
                }
                return update(args);
            }) as unknown as typeof update);
            let result;
            try {
                result = await send(campaignId, makeDeps());
            } finally {
                spy.mockRestore();
            }

            expect(result).toMatchObject({ sent: 2, failed: 0 });
        });

        it("spaces the sends, not before the first", async () => {
            const { campaignId } = await draftWithMembers();
            const deps = makeDeps();
            await send(campaignId, deps);

            expect(deps.sleep).toHaveBeenCalledTimes(1);
            expect(deps.sleep).toHaveBeenCalledWith(SEND_SPACING_MS);
            const [firstSend, secondSend] = deps.sendEmail.mock.invocationCallOrder;
            expect(deps.sleep.mock.invocationCallOrder[0]).toBeGreaterThan(firstSend);
            expect(deps.sleep.mock.invocationCallOrder[0]).toBeLessThan(secondSend);
        });

        it("leaves the rest Pending when the send is cut short, and they can be resent", async () => {
            const { campaignId, ids } = await draftWithMembers();
            const deps = makeDeps();
            deps.sleep.mockRejectedValueOnce(new Error("Function timed out"));

            await expect(send(campaignId, deps)).rejects.toThrow("Function timed out");
            const [john, , kim] = await requestsOf(campaignId);
            expect(john).toMatchObject({ deliveryStatus: "Sent" });
            expect(kim).toMatchObject({ deliveryStatus: "Pending", tokenHash: null });

            const result = await resendRequest(ctx(), ids[44], makeDeps());
            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
            ).toMatchObject({ deliveryStatus: "Sent" });
        });

        it("logs the send, each refresh to no email and each outcome in one self-audit-campaign-send batch", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await send(campaignId, makeDeps(["kim@example.com"]));

            const entries = await db.logEntry.findMany({
                where: { objectId: { in: [campaignId, ...Object.values(ids)] }, action: "Update" },
                orderBy: { sequence: "asc" },
            });
            const batchIds = [...new Set(entries.map((entry) => entry.batchId))];
            expect(batchIds).toHaveLength(1);
            const batch = await db.logBatch.findUniqueOrThrow({ where: { id: batchIds[0]! } });
            expect(batch).toMatchObject({
                operationKey: "self-audit-campaign-send",
                userId: S.admin,
            });

            expect(entries.map((entry) => [entry.objectType, entry.description])).toEqual([
                ["SelfAuditRequest", "Self-audit not sent to Ana Lee: no email in D4H"],
                ["SelfAuditRequest", "Self-audit not sent to Lee Park: no email in D4H"],
                ["SelfAuditCampaign", expect.stringContaining("sent to Rescue Team")],
                ["SelfAuditRequest", "Self-audit sent to John Smith (john@example.com)"],
                ["SelfAuditRequest", "Self-audit failed to send to Kim Tan (kim@example.com)"],
            ]);
        });
    });

    describe("resendRequest", () => {
        /** A sent campaign, and John's request (Sent) and Lee's (NoEmail). */
        async function sentCampaign() {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            const john = await db.selfAuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
                include: { formInstance: true },
            });
            return { campaignId, john: { ...john, id: ids[42] }, lee: ids[45] };
        }

        /** Deps whose sends succeed (or all fail), issuing `resent-token`/`resent-hash`. */
        function resendDeps(fail = false) {
            const deps = makeDeps(fail ? ["john@example.com"] : []);
            deps.createLinkToken.mockReturnValue({ token: "resent-token", hash: "resent-hash" });
            return deps;
        }

        it("replaces the token, so the old one no longer resolves, and restarts expiry", async () => {
            const { campaignId, john } = await sentCampaign();
            const staleExpiry = new Date("2026-01-01T00:00:00Z");
            await db.selfAuditRequest.update({
                where: { id: john.id },
                data: { expiresAt: staleExpiry, sentAt: staleExpiry },
            });

            const deps = resendDeps();
            const before = Date.now();
            const result = await resendRequest(ctx(), john.id, deps);

            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            const after = await db.selfAuditRequest.findUniqueOrThrow({ where: { id: john.id } });
            expect(after).toMatchObject({ deliveryStatus: "Sent", tokenHash: "resent-hash" });
            expect(after.tokenHash).not.toBe(john.tokenHash);
            const days = SELF_AUDIT_TOKEN_DAYS * 24 * 60 * 60 * 1000;
            expect(after.expiresAt!.getTime()).toBeGreaterThanOrEqual(before + days);
            expect(after.sentAt!.getTime()).toBeGreaterThanOrEqual(before);

            expect(deps.sendEmail).toHaveBeenCalledTimes(1);
            const html = await render(deps.sendEmail.mock.calls[0][0].react as ReactElement);
            expect(html).toMatch(/href="[^"]*\/forms\/acme\/d4h-i3-self-audit\/resent-token"/);
            expect(html).toContain("Rescue Team");

            const entries = await db.logEntry.findMany({
                where: { objectId: john.id, action: "Update" },
                orderBy: { sequence: "asc" },
            });
            const resent = entries.at(-1)!;
            expect(resent.description).toBe("Self-audit sent to John Smith (john@example.com)");
            const batch = await db.logBatch.findUniqueOrThrow({ where: { id: resent.batchId! } });
            expect(batch).toMatchObject({
                operationKey: "self-audit-campaign-send",
                userId: S.admin,
            });
            expect(resent.batchId).not.toBe(entries[0]!.batchId);
        });

        it("turns the old link not-found on the public form, and the new one opens it", async () => {
            const issued: string[] = [];
            /** Deps issuing real tokens, so the public lookup can hash them. */
            function realTokenDeps() {
                const deps = makeDeps();
                deps.createLinkToken.mockImplementation(() => {
                    const link = createLinkToken();
                    issued.push(link.token);
                    return link;
                });
                return deps;
            }
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, realTokenDeps());
            // John is sent first.
            const oldToken = issued[0]!;
            const link = (token: string) => ({ slug: "acme", token });
            expect(await getSelfAuditByToken({ prisma: db }, link(oldToken))).toMatchObject({
                state: "ok",
                subject: { teamName: "Rescue Team" },
            });

            await resendRequest(ctx(), ids[42], realTokenDeps());

            expect(await getSelfAuditByToken({ prisma: db }, link(oldToken))).toEqual({
                state: "not-found",
            });
            expect(await getSelfAuditByToken({ prisma: db }, link(issued.at(-1)!))).toMatchObject({
                state: "ok",
                subject: { memberName: "John Smith" },
            });
        });

        it("leaves a submitted request's answers and progress alone when the resend fails", async () => {
            const { john } = await sentCampaign();
            const openedAt = new Date("2026-11-21T09:00:00Z");
            const submittedAt = new Date("2026-11-22T09:00:00Z");
            const answer = john.formInstance.formData as SelfAuditResponseData;
            await db.selfAuditRequest.update({
                where: { id: john.id },
                data: { openedAt, submittedAt, submittedData: answer },
            });
            await db.formInstance.update({
                where: { id: john.formInstanceId },
                data: { formStatus: "Submitted" },
            });

            const result = await resendRequest(ctx(), john.id, resendDeps(true));

            expect(result.deliveryStatus).toBe("Failed");
            const after = await db.selfAuditRequest.findUniqueOrThrow({
                where: { id: john.id },
                include: { formInstance: true },
            });
            expect(after).toMatchObject({
                deliveryStatus: "Failed",
                tokenHash: null,
                expiresAt: null,
                sentAt: john.sentAt,
                openedAt,
                submittedAt,
                submittedData: answer,
                formInstanceId: john.formInstanceId,
            });
            expect(after.formInstance).toMatchObject({ formStatus: "Submitted", formData: answer });
        });

        it("refuses a NoEmail request, sending nothing", async () => {
            const { lee } = await sentCampaign();
            const deps = resendDeps();

            await expect(resendRequest(ctx(), lee, deps)).rejects.toBeInstanceOf(ValidationError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: lee } }),
            ).toMatchObject({ deliveryStatus: "NoEmail", tokenHash: null });
        });

        it("refuses a withdrawn request, sending nothing", async () => {
            const { john } = await sentCampaign();
            await withdrawRequest(ctx(), john.id);
            const deps = resendDeps();

            await expect(resendRequest(ctx(), john.id, deps)).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: john.id } }),
            ).toMatchObject({ tokenHash: null, expiresAt: null });
        });

        it("refuses a Draft's Unsent request, sending nothing", async () => {
            const { ids } = await draftWithMembers();
            const deps = resendDeps();

            await expect(resendRequest(ctx(), ids[42], deps)).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect(deps.sendEmail).not.toHaveBeenCalled();
        });
    });

    describe("addMembers", () => {
        const add = (
            campaignId: SelfAuditCampaignId,
            d4hMemberIds: number[],
            deps: SelfAuditSendDeps = makeDeps(),
        ) => addMembers(ctx(), { accessToken, campaignId, d4hMemberIds }, deps);

        /** D4H's team as the default mock has it, plus Mia (46) and Noa (47). */
        const withNewMembers = () =>
            vi
                .mocked(getD4HTeamMembers)
                .mockResolvedValueOnce([
                    d4hMember(42, "John Smith", " john@example.com "),
                    d4hMember(43, "Ana Lee", "  "),
                    d4hMember(44, "Kim Tan", "kim@example.com"),
                    d4hMember(46, "Mia Roa", "mia@example.com"),
                    d4hMember(47, "Noa Ward", "noa@example.com"),
                ]);

        it("adds to a Draft without mailing: Unsent, or NoEmail when D4H has none", async () => {
            const { campaignId } = await create();
            const deps = makeDeps();

            const result = await add(campaignId, [42, 43], deps);

            expect(result).toEqual({
                campaignId,
                added: 2,
                sent: 0,
                failed: 0,
                noEmail: 1,
                inactive: 0,
            });
            expect(deps.sendEmail).not.toHaveBeenCalled();
            const requests = await db.selfAuditRequest.findMany({
                where: { campaignId },
                orderBy: { d4hMemberId: "asc" },
                include: { formInstance: true },
            });
            expect(requests).toMatchObject([
                {
                    d4hMemberId: 42,
                    memberName: "John Smith",
                    email: "john@example.com",
                    deliveryStatus: "Unsent",
                    tokenHash: null,
                    heldItems: [expect.objectContaining({ id: "1", templateId: S.helmet })],
                    formInstance: {
                        formKey: "d4h-i3-self-audit",
                        formStatus: "Draft",
                        formData: expect.objectContaining({
                            held: { "1": expect.objectContaining({ has: null }) },
                        }),
                    },
                },
                { d4hMemberId: 43, email: null, deliveryStatus: "NoEmail", heldItems: [] },
            ]);
        });

        it("snapshots held items against the campaign's templates, not the bundle's now", async () => {
            const { campaignId } = await create();
            // The bundle loses its helmet line after the campaign was created.
            await db.i3BundleItem.deleteMany({ where: { bundleId: S.bundle } });
            try {
                await add(campaignId, [42]);
            } finally {
                await db.i3BundleItem.create({
                    data: { bundleId: S.bundle, templateId: S.helmet },
                });
            }
            const [john] = await requestsOf(campaignId);
            expect(john.heldItems).toEqual([expect.objectContaining({ id: "1" })]);
        });

        it("emails a member added after the send at once, in one self-audit-add-members batch", async () => {
            const { campaignId } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            withNewMembers();
            const deps = makeDeps();

            const result = await add(campaignId, [46], deps);

            expect(result).toEqual({
                campaignId,
                added: 1,
                sent: 1,
                failed: 0,
                noEmail: 0,
                inactive: 0,
            });
            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toEqual(["mia@example.com"]);
            const mia = (await requestsOf(campaignId)).find((r) => r.d4hMemberId === 46)!;
            expect(mia).toMatchObject({ deliveryStatus: "Sent", withdrawnAt: null });
            expect(mia.tokenHash).not.toBeNull();

            const entries = await db.logEntry.findMany({
                where: { objectId: mia.id },
                orderBy: { sequence: "asc" },
            });
            expect(entries.map((entry) => [entry.action, entry.description])).toEqual([
                ["Create", "Self-audit for Mia Roa"],
                ["Update", "Self-audit sent to Mia Roa (mia@example.com)"],
            ]);
            expect(new Set(entries.map((entry) => entry.batchId)).size).toBe(1);
            const batch = await db.logBatch.findUniqueOrThrow({
                where: { id: entries[0]!.batchId! },
            });
            expect(batch).toMatchObject({ operationKey: "self-audit-add-members" });
        });

        it("re-adds a withdrawn member: same request, email refreshed, held items and answers kept", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            // Ana had no email at the send; she opened her (now dead) form before being withdrawn.
            const openedAt = new Date("2026-11-21T09:00:00Z");
            const heldItems = [
                {
                    id: "9",
                    templateId: S.helmet,
                    description: "Helmet",
                    serial: null,
                    variantId: null,
                    problems: [],
                },
            ];
            await db.selfAuditRequest.update({
                where: { id: ids[43] },
                data: { openedAt, heldItems },
            });
            await withdrawRequest(ctx(), ids[43]);
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(43, "Ana Lee-Smith", "ana.new@example.com"),
            ]);
            const deps = makeDeps();

            const result = await add(campaignId, [43], deps);

            expect(result).toEqual({
                campaignId,
                added: 1,
                sent: 1,
                failed: 0,
                noEmail: 0,
                inactive: 0,
            });
            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toEqual([
                "ana.new@example.com",
            ]);
            const requests = await requestsOf(campaignId);
            expect(requests).toHaveLength(4);
            const ana = await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[43] } });
            expect(ana).toMatchObject({
                withdrawnAt: null,
                memberName: "Ana Lee-Smith",
                email: "ana.new@example.com",
                deliveryStatus: "Sent",
                openedAt,
                heldItems,
            });
            expect(ana.tokenHash).not.toBeNull();
        });

        it("reads D4H fresh to re-add a withdrawn member, and from the cache otherwise", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            withNewMembers();
            vi.mocked(expireD4HTeamMembers).mockClear();
            await add(campaignId, [46]);
            expect(expireD4HTeamMembers).not.toHaveBeenCalled();

            await withdrawRequest(ctx(), ids[44]);
            await add(campaignId, [44]);
            expect(expireD4HTeamMembers).toHaveBeenCalledWith(expect.anything(), TEAM_ID);
        });

        it("refuses a member another add put in the campaign meanwhile", async () => {
            const { campaignId } = await create();
            // Another add of John lands while this one reads D4H.
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await add(campaignId, [42]);
                return [d4hMember(42, "John Smith", "john@example.com")];
            });

            await expect(add(campaignId, [42])).rejects.toBeInstanceOf(ValidationError);
            expect(await requestsOf(campaignId)).toHaveLength(1);
        });

        it("refuses going over the cap with members another add put in meanwhile", async () => {
            const { campaignId } = await draftWithMembers();
            // Four members, a cap of five (mocked): another add takes the last place.
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                withNewMembers();
                await add(campaignId, [46]);
                return [
                    d4hMember(46, "Mia Roa", "mia@example.com"),
                    d4hMember(47, "Noa Ward", "noa@example.com"),
                ];
            });

            await expect(add(campaignId, [47])).rejects.toBeInstanceOf(ValidationError);
            expect(await requestsOf(campaignId)).toHaveLength(5);
        });

        it("refuses a member already in the campaign, or not in the D4H team, adding nobody", async () => {
            const { campaignId } = await draftWithMembers();
            for (const memberIds of [[42], [99]]) {
                await expect(add(campaignId, memberIds)).rejects.toBeInstanceOf(ValidationError);
            }
            expect(await requestsOf(campaignId)).toHaveLength(4);
        });

        it("refuses going over the member cap, not counting withdrawn members", async () => {
            const { campaignId, ids } = await draftWithMembers();
            // Four members, a cap of five (mocked).
            withNewMembers();
            await expect(add(campaignId, [46, 47])).rejects.toBeInstanceOf(ValidationError);

            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await withdrawRequest(ctx(), ids[44]);
            withNewMembers();
            expect(await add(campaignId, [46, 47])).toMatchObject({ added: 2 });
        });

        it("refuses a campaign the token's D4H teams don't reach", async () => {
            const { campaignId } = await create();
            vi.mocked(getD4HTokenMetadata).mockResolvedValueOnce({
                d4HTeams: [],
                d4HOrganisations: [],
            });
            await expect(add(campaignId, [42])).rejects.toBeInstanceOf(NotFoundError);
        });

        it("refuses a Draft that was sent meanwhile, adding nobody", async () => {
            const { campaignId } = await create();
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await db.selfAuditCampaign.update({
                    where: { id: campaignId },
                    data: { sentAt: new Date() },
                });
                return [d4hMember(42, "John Smith", "john@example.com")];
            });
            const deps = makeDeps();

            await expect(add(campaignId, [42], deps)).rejects.toBeInstanceOf(ConflictError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(await requestsOf(campaignId)).toHaveLength(0);
        });
    });

    describe("snapshotCampaignMembers", () => {
        const helmetTemplate: SelfAuditTemplate = {
            id: S.helmet,
            category: "PPE",
            name: "Helmet",
            variants: [],
            requireSN: false,
            sized: true,
            sizeOptional: true,
            sizeOptions: [],
        };
        /** A stored template whose I3 template has since been deleted. */
        const deletedTemplate: SelfAuditTemplate = {
            ...helmetTemplate,
            id: I3TemplateId.create(),
            name: "Gone",
        };

        it("compares the given members, live items per template, in or out of the team", async () => {
            vi.mocked(fetchD4HTeamEquipmentItems).mockResolvedValueOnce([
                item(1, 42, HELMET_KIND),
                item(2, 42, HELMET_KIND, { status: "LOST" }),
                // Held by a member no longer in the team: still compared.
                item(3, 99, HELMET_KIND),
            ]);
            vi.mocked(getD4HTeamMembers).mockClear();

            const result = await snapshotCampaignMembers(ctx(), {
                accessToken,
                d4hTeamId: TEAM_ID,
                templates: [deletedTemplate, helmetTemplate],
                members: [
                    { id: 42, name: "John Smith" },
                    { id: 99, name: "Left Team" },
                    { id: 43, name: "Ana Lee" },
                ],
            });

            expect(getD4HTeamMembers).not.toHaveBeenCalled();
            expect(result.liveTemplateIds).toEqual([S.helmet]);
            const byMember = Object.fromEntries(
                result.members.map((member) => [member.member.id, member]),
            );
            expect(byMember[42].live).toEqual({ [S.helmet]: [expect.objectContaining({ id: 1 })] });
            expect(byMember[42].heldItems).toEqual([
                expect.objectContaining({ id: "1", templateId: S.helmet }),
            ]);
            expect(byMember[99].live).toEqual({ [S.helmet]: [expect.objectContaining({ id: 3 })] });
            expect(byMember[43].live).toEqual({ [S.helmet]: [] });
        });

        it("lists an item under every template of its kind in `live`, once in `heldItems`", async () => {
            const helmetAgain: SelfAuditTemplate = { ...helmetTemplate, name: "Helmet again" };
            const otherHelmet = I3TemplateId.create();
            await db.i3Template.create({
                data: {
                    id: otherHelmet,
                    organizationId: S.org,
                    name: "Other helmet",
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
            try {
                const result = await snapshotCampaignMembers(ctx(), {
                    accessToken,
                    d4hTeamId: TEAM_ID,
                    templates: [helmetTemplate, { ...helmetAgain, id: otherHelmet }],
                    members: [{ id: 42, name: "John Smith" }],
                });
                const [john] = result.members;
                expect(john.heldItems).toEqual([
                    expect.objectContaining({ id: "1", templateId: S.helmet }),
                ]);
                expect(john.live).toEqual({
                    [S.helmet]: [expect.objectContaining({ id: 1 })],
                    [otherHelmet]: [expect.objectContaining({ id: 1 })],
                });
            } finally {
                await db.i3Template_D4H.deleteMany({ where: { templateId: otherHelmet } });
                await db.i3Template.delete({ where: { id: otherHelmet } });
            }
        });
    });

    describe("listDifferences", () => {
        const campaignId = SelfAuditCampaignId.create();
        const otherOrgCampaignId = SelfAuditCampaignId.create();
        const submittedAt = new Date("2026-11-22T09:00:00Z");
        const helmetTemplate: SelfAuditTemplate = {
            id: S.helmet,
            category: "PPE",
            name: "Helmet",
            variants: [],
            requireSN: false,
            sized: true,
            sizeOptional: true,
            sizeOptions: [],
        };
        /** A stored template whose I3 template has since been deleted. */
        const deletedTemplate: SelfAuditTemplate = {
            ...helmetTemplate,
            id: I3TemplateId.create(),
            name: "Gone",
        };
        const heldHelmet = (id: number): SelfAuditHeldItem => ({
            id: String(id),
            templateId: S.helmet,
            description: "Helmet",
            serial: null,
            variantId: null,
            problems: [],
        });
        const answer = (overrides: Partial<SelfAuditResponseData>): SelfAuditResponseData => ({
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
                await db.selfAuditCampaign.create({
                    data: {
                        id,
                        organizationId,
                        name: "Differences",
                        teamId: organizationId === S.org ? S.team : S.otherOrgTeam,
                        d4hTeamId: TEAM_ID,
                        d4hTeamName: "Rescue Team",
                        bundleName: "Responder",
                        templates: [helmetTemplate, deletedTemplate],
                        sentAt: submittedAt,
                    },
                });
            }

            const requests: {
                memberId: number;
                memberName: string;
                heldItems: SelfAuditHeldItem[];
                submittedData: SelfAuditResponseData | null;
                withdrawn?: boolean;
            }[] = [
                // Says they don't have item 1, which D4H still has with them: mark it LOST.
                {
                    memberId: 42,
                    memberName: "John Smith",
                    heldItems: [heldHelmet(1)],
                    submittedData: answer({ held: { "1": { ...EMPTY_ANSWER, has: "no" } } }),
                },
                // Has one D4H doesn't record (no CREATE), and answered the deleted template.
                {
                    memberId: 44,
                    memberName: "Kim Tan",
                    heldItems: [],
                    submittedData: answer({
                        missing: {
                            [S.helmet]: { ...EMPTY_ANSWER, has: "yes" },
                            [deletedTemplate.id]: { ...EMPTY_ANSWER, has: "yes" },
                        },
                    }),
                },
                // Left the team; a serial fix already queued.
                {
                    memberId: 99,
                    memberName: "Lee Gone",
                    heldItems: [heldHelmet(3)],
                    submittedData: answer({
                        held: { "3": { ...EMPTY_ANSWER, has: "yes", serial: " SN-9 " } },
                    }),
                },
                // Agrees with D4H: listed, with no differences.
                {
                    memberId: 43,
                    memberName: "Ana Lee",
                    heldItems: [],
                    submittedData: answer({
                        missing: { [S.helmet]: { ...EMPTY_ANSWER, has: "no" } },
                    }),
                },
                // Withdrawn after submitting, and never submitted: left out.
                {
                    memberId: 45,
                    memberName: "Bo Withdrawn",
                    heldItems: [heldHelmet(5)],
                    submittedData: answer({ held: { "5": { ...EMPTY_ANSWER, has: "no" } } }),
                    withdrawn: true,
                },
                { memberId: 46, memberName: "Cy Unsent", heldItems: [], submittedData: null },
            ];
            for (const request of requests) {
                const formInstanceId = FormInstanceId.create();
                await db.formInstance.create({
                    data: {
                        id: formInstanceId,
                        formKey: "d4h-i3-self-audit",
                        organizationId: S.org,
                        userId: null,
                        formData: answer({}),
                        formStatus: request.submittedData ? "Submitted" : "Draft",
                    },
                });
                await db.selfAuditRequest.create({
                    data: {
                        id: SelfAuditRequestId.create(),
                        organizationId: S.org,
                        campaignId,
                        d4hMemberId: request.memberId,
                        memberName: request.memberName,
                        heldItems: request.heldItems,
                        deliveryStatus: "Sent",
                        submittedAt: request.submittedData ? submittedAt : null,
                        withdrawnAt: request.withdrawn ? submittedAt : null,
                        submittedData: request.submittedData ?? undefined,
                        formInstanceId,
                    },
                });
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
            const result = await listDifferences(ctx(), { accessToken, campaignId });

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
                listDifferences(ctx(), { accessToken, campaignId: otherOrgCampaignId }),
            ).rejects.toThrow(NotFoundError);
        });

        it("throws NotFoundError when the token doesn't reach the D4H team", async () => {
            vi.mocked(getD4HTokenMetadata).mockResolvedValueOnce({
                d4HTeams: [],
                d4HOrganisations: [],
            });
            await expect(listDifferences(ctx(), { accessToken, campaignId })).rejects.toThrow(
                NotFoundError,
            );
        });
    });

    describe("applyFixes", () => {
        const RADIO_KIND = 60;
        const TORCH_KIND = 70;
        const CREATED_ITEM_ID = 777;
        const A = {
            campaign: SelfAuditCampaignId.create(),
            radio: I3TemplateId.create(),
            radioVariant: I3TemplateVariantId.create(),
            torch: I3TemplateId.create(),
            john: SelfAuditRequestId.create(),
            johnForm: FormInstanceId.create(),
            withdrawn: SelfAuditRequestId.create(),
            unsubmitted: SelfAuditRequestId.create(),
        };
        const NOTE = "Self-audit Fixes: John Smith reported";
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
            variants: SelfAuditTemplate["variants"] = [],
        ): SelfAuditTemplate => ({
            id,
            category: "PPE",
            name,
            variants,
            requireSN: false,
            sized: false,
            sizeOptions: [],
        });
        const held = (id: number, templateId: string, description: string): SelfAuditHeldItem => ({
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
        const johnAnswer: SelfAuditResponseData = {
            held: {
                "11": { ...EMPTY_ANSWER, has: "no" },
                "12": {
                    ...EMPTY_ANSWER,
                    has: "yes",
                    serial: " SN-NEW ",
                    variantId: A.radioVariant,
                },
            },
            missing: { [A.torch]: { ...EMPTY_ANSWER, has: "yes", serial: " T-1 " } },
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
            } satisfies SelfAuditApplyDeps;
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

        const apply = (keys: string[], deps = makeDeps(), requestId = A.john) =>
            applyFixes(ctx(), { accessToken, requestId, keys }, deps);

        const batchCount = () =>
            db.logBatch.count({ where: { operationKey: "self-audit-apply-fixes" } });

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
            await db.selfAuditCampaign.create({
                data: {
                    id: A.campaign,
                    organizationId: S.org,
                    name: "Fixes",
                    teamId: S.team,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    bundleName: "Responder",
                    templates: [
                        template(S.helmet, "Helmet"),
                        template(A.radio, "Radio", [
                            { id: A.radioVariant, label: "Motorola DP4400" },
                        ]),
                        template(A.torch, "Torch"),
                    ],
                    sentAt: new Date("2026-11-20T09:00:00Z"),
                },
            });

            const submittedAt = new Date("2026-11-22T09:00:00Z");
            for (const request of [
                {
                    id: A.john,
                    formInstanceId: A.johnForm,
                    d4hMemberId: 42,
                    memberName: "John Smith",
                    submittedAt,
                },
                {
                    id: A.withdrawn,
                    formInstanceId: FormInstanceId.create(),
                    d4hMemberId: 43,
                    memberName: "Ana Lee",
                    submittedAt,
                    withdrawnAt: submittedAt,
                },
                {
                    id: A.unsubmitted,
                    formInstanceId: FormInstanceId.create(),
                    d4hMemberId: 44,
                    memberName: "Kim Tan",
                    submittedAt: null,
                },
            ]) {
                await db.formInstance.create({
                    data: {
                        id: request.formInstanceId,
                        formKey: "d4h-i3-self-audit",
                        organizationId: S.org,
                        userId: null,
                        formData: johnAnswer,
                        formStatus: request.submittedAt ? "Submitted" : "Draft",
                    },
                });
                await db.selfAuditRequest.create({
                    data: {
                        ...request,
                        organizationId: S.org,
                        campaignId: A.campaign,
                        heldItems: [held(11, S.helmet, "Helmet"), held(12, A.radio, "Radio")],
                        deliveryStatus: "Sent",
                        submittedData: request.submittedAt ? johnAnswer : undefined,
                    },
                });
            }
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
            ).toMatchObject({ operationKey: "self-audit-apply-fixes", userId: S.admin });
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
                expect(byObject("D4HEquipmentItem", objectId)?.objects).toContainEqual(
                    expect.objectContaining({
                        objectType: "SelfAuditRequest",
                        objectId: A.john,
                        role: "context",
                    }),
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

        it("rejects a withdrawn or unsubmitted member, and another org's request", async () => {
            await expect(apply([K.lost], makeDeps(), A.withdrawn)).rejects.toThrow(ValidationError);
            await expect(apply([K.lost], makeDeps(), A.unsubmitted)).rejects.toThrow(
                ValidationError,
            );
            await expect(apply([K.lost], makeDeps(), SelfAuditRequestId.create())).rejects.toThrow(
                NotFoundError,
            );
        });

        it("rejects a campaign that isn't Active, touching no D4H", async () => {
            await db.selfAuditCampaign.update({
                where: { id: A.campaign },
                data: { status: "Archived" },
            });
            const deps = makeDeps();
            try {
                await expect(apply([K.lost], deps)).rejects.toThrow(ValidationError);
            } finally {
                await db.selfAuditCampaign.update({
                    where: { id: A.campaign },
                    data: { status: "Active" },
                });
            }
            expect(deps.fetchWhoami).not.toHaveBeenCalled();
            expect(deps.patchD4HEquipmentItem).not.toHaveBeenCalled();
        });
    });

    describe("listAddableMembers", () => {
        it("lists the D4H team's members not in the campaign, and withdrawn ones", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await db.selfAuditRequest.delete({ where: { id: ids[44] } });
            await db.selfAuditRequest.update({
                where: { id: ids[43] },
                data: { withdrawnAt: new Date() },
            });

            expect(await listAddableMembers(ctx(), { accessToken, campaignId })).toEqual([
                { d4hMemberId: 43, name: "Ana Lee", email: null, withdrawnRequestId: ids[43] },
                {
                    d4hMemberId: 44,
                    name: "Kim Tan",
                    email: "kim@example.com",
                    withdrawnRequestId: null,
                },
            ]);
        });
    });

    describe("removeRequest", () => {
        it("deletes a Draft's request and its form instance, logging one entry", async () => {
            const { campaignId, ids } = await draftWithMembers();
            const { formInstanceId } = await db.selfAuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
            });

            expect(await removeRequest(ctx(), ids[42])).toEqual({ campaignId });

            expect(await db.selfAuditRequest.findUnique({ where: { id: ids[42] } })).toBeNull();
            expect(await db.formInstance.findUnique({ where: { id: formInstanceId } })).toBeNull();
            expect(await requestsOf(campaignId)).toHaveLength(3);
            expect(await db.logEntry.findMany({ where: { objectId: ids[42] } })).toEqual([
                expect.objectContaining({
                    action: "Delete",
                    objectType: "SelfAuditRequest",
                    batchId: null,
                }),
            ]);
        });

        it("refuses once the campaign is sent, removing nothing", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());

            await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
            expect(await requestsOf(campaignId)).toHaveLength(4);
        });
    });

    describe("discardCampaign", () => {
        it("deletes a Draft with its requests and form instances, logging one entry", async () => {
            const { campaignId } = await draftWithMembers();
            const formInstanceIds = (await requestsOf(campaignId)).map((r) => r.formInstanceId);

            expect(await discardCampaign(ctx(), campaignId)).toEqual({ campaignId });

            expect(await db.selfAuditCampaign.findUnique({ where: { id: campaignId } })).toBeNull();
            expect(await requestsOf(campaignId)).toHaveLength(0);
            expect(await db.formInstance.count({ where: { id: { in: formInstanceIds } } })).toBe(0);
            expect(
                await db.logEntry.findMany({ where: { objectId: campaignId, action: "Delete" } }),
            ).toEqual([expect.objectContaining({ objectType: "SelfAuditCampaign" })]);
        });

        it("refuses a sent campaign, deleting nothing", async () => {
            const { campaignId } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());

            await expect(discardCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect(await requestsOf(campaignId)).toHaveLength(4);
        });
    });

    describe("withdrawRequest", () => {
        it("kills the link at once, keeps the answers, and counts the member as Withdrawn", async () => {
            const issued: string[] = [];
            const deps = makeDeps();
            deps.createLinkToken.mockImplementation(() => {
                const link = createLinkToken();
                issued.push(link.token);
                return link;
            });
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, deps);
            // John is sent first.
            const link = { slug: "acme", token: issued[0]! };
            expect(await getSelfAuditByToken({ prisma: db }, link)).toMatchObject({ state: "ok" });
            const before = await db.selfAuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
                include: { formInstance: true },
            });

            expect(await withdrawRequest(ctx(), ids[42])).toEqual({ campaignId });

            expect(await getSelfAuditByToken({ prisma: db }, link)).toEqual({
                state: "not-found",
            });
            const after = await db.selfAuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
                include: { formInstance: true },
            });
            expect(after).toMatchObject({
                tokenHash: null,
                expiresAt: null,
                deliveryStatus: "Sent",
                heldItems: before.heldItems,
                formInstance: { formData: before.formInstance.formData },
            });
            expect(after.withdrawnAt).not.toBeNull();

            const campaign = await requireCampaignById(ctx(), campaignId);
            expect(campaign.counts.Withdrawn).toBe(1);
            expect(campaign.requests.find((r) => r.id === ids[42])).toMatchObject({
                status: "Withdrawn",
            });
            expect(
                await db.logEntry.findMany({
                    where: { objectId: ids[42], description: { contains: "withdrawn" } },
                }),
            ).toEqual([expect.objectContaining({ action: "Update", batchId: null })]);
        });

        it("refuses a Draft's member, or one already withdrawn", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await expect(withdrawRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);

            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await withdrawRequest(ctx(), ids[42]);
            await expect(withdrawRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
        });

        it("refuses a member withdrawn meanwhile, logging the withdraw once", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await withdrawRequest(ctx(), ids[42]);
            // This withdraw read John before the other one landed.
            const findFirst = db.selfAuditRequest.findFirst.bind(db.selfAuditRequest);
            const spy = vi
                .spyOn(db.selfAuditRequest, "findFirst")
                .mockImplementationOnce(((args: Parameters<typeof findFirst>[0]) =>
                    findFirst(args).then((request) =>
                        request ? { ...request, withdrawnAt: null } : request,
                    )) as unknown as typeof findFirst);
            try {
                await expect(withdrawRequest(ctx(), ids[42])).rejects.toBeInstanceOf(
                    ValidationError,
                );
            } finally {
                spy.mockRestore();
            }
            expect(
                await db.logEntry.count({
                    where: { objectId: ids[42], description: { contains: "withdrawn" } },
                }),
            ).toBe(1);
        });

        it("stops a send in progress from emailing a member withdrawn meanwhile", async () => {
            const { campaignId, ids } = await draftWithMembers();
            const deps = makeDeps();
            // Kim is withdrawn while John's email goes.
            deps.sendEmail.mockImplementationOnce(async () => {
                await db.selfAuditRequest.update({
                    where: { id: ids[44] },
                    data: { withdrawnAt: new Date() },
                });
                return { ok: true as const };
            });

            const result = await sendCampaign(ctx(), { accessToken, campaignId }, deps);

            expect(result).toMatchObject({ sent: 1, failed: 0 });
            expect(deps.sendEmail).toHaveBeenCalledTimes(1);
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
            ).toMatchObject({ tokenHash: null, deliveryStatus: "Pending" });
        });
    });

    describe("archive, restore, delete, recover", () => {
        async function sentCampaign() {
            const { campaignId } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            return campaignId;
        }

        const statusOfCampaign = async (campaignId: SelfAuditCampaignId) =>
            (await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } })).status;

        const entriesOf = (campaignId: SelfAuditCampaignId, action: string) =>
            db.logEntry.findMany({
                where: { objectId: campaignId, objectType: "SelfAuditCampaign", action },
            });

        it("archives a sent campaign, logging one Archive entry", async () => {
            const campaignId = await sentCampaign();

            expect(await archiveCampaign(ctx(), campaignId)).toEqual({ campaignId });

            expect(await statusOfCampaign(campaignId)).toBe("Archived");
            expect(await entriesOf(campaignId, "Archive")).toHaveLength(1);
            expect(await requireCampaignById(ctx(), campaignId)).toMatchObject({
                status: "Archived",
            });
        });

        it("refuses to archive a Draft, or a campaign already archived", async () => {
            const { campaignId: draftId } = await draftWithMembers();
            await expect(archiveCampaign(ctx(), draftId)).rejects.toBeInstanceOf(ValidationError);
            expect(await statusOfCampaign(draftId)).toBe("Active");

            const campaignId = await sentCampaign();
            await archiveCampaign(ctx(), campaignId);
            await expect(archiveCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect(await entriesOf(campaignId, "Archive")).toHaveLength(1);
        });

        it("restores an Archived campaign to Active, and refuses an Active one", async () => {
            const campaignId = await sentCampaign();
            await expect(restoreCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(
                ValidationError,
            );
            await archiveCampaign(ctx(), campaignId);

            expect(await restoreCampaign(ctx(), campaignId)).toEqual({ campaignId });

            expect(await statusOfCampaign(campaignId)).toBe("Active");
            expect(await entriesOf(campaignId, "Restore")).toHaveLength(1);
        });

        it("deletes an Active or an Archived campaign, keeping its requests", async () => {
            const activeId = await sentCampaign();
            const archivedId = await sentCampaign();
            await archiveCampaign(ctx(), archivedId);

            for (const campaignId of [activeId, archivedId]) {
                expect(await deleteCampaign(ctx(), campaignId)).toEqual({ campaignId });
                expect(await statusOfCampaign(campaignId)).toBe("Deleted");
                expect(await entriesOf(campaignId, "Delete")).toHaveLength(1);
                expect(await requestsOf(campaignId)).toHaveLength(4);
            }
        });

        it("refuses to delete a Draft, or a campaign already deleted", async () => {
            const { campaignId: draftId } = await draftWithMembers();
            await expect(deleteCampaign(ctx(), draftId)).rejects.toBeInstanceOf(ValidationError);
            expect(await statusOfCampaign(draftId)).toBe("Active");

            const campaignId = await sentCampaign();
            await deleteCampaign(ctx(), campaignId);
            await expect(deleteCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(ValidationError);
        });

        it("recovers a Deleted campaign to Active, and refuses one that isn't Deleted", async () => {
            const campaignId = await sentCampaign();
            await expect(recoverCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(
                ValidationError,
            );
            await archiveCampaign(ctx(), campaignId);
            await expect(recoverCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(
                ValidationError,
            );
            await deleteCampaign(ctx(), campaignId);

            expect(await recoverCampaign(ctx(), campaignId)).toEqual({ campaignId });

            expect(await statusOfCampaign(campaignId)).toBe("Active");
            expect(await entriesOf(campaignId, "Recover")).toHaveLength(1);
        });

        it("refuses a change that lost a race, writing no log entry", async () => {
            const campaignId = await sentCampaign();
            await archiveCampaign(ctx(), campaignId);
            // This archive read the campaign before the other one landed.
            const findFirst = db.selfAuditCampaign.findFirst.bind(db.selfAuditCampaign);
            const spy = vi
                .spyOn(db.selfAuditCampaign, "findFirst")
                .mockImplementationOnce(((args: Parameters<typeof findFirst>[0]) =>
                    findFirst(args).then((campaign) =>
                        campaign ? { ...campaign, status: "Active" } : campaign,
                    )) as unknown as typeof findFirst);
            try {
                await expect(archiveCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(
                    ConflictError,
                );
            } finally {
                spy.mockRestore();
            }
            expect(await statusOfCampaign(campaignId)).toBe("Archived");
            expect(await entriesOf(campaignId, "Archive")).toHaveLength(1);
        });

        it("lists Active and Archived campaigns with their status, leaving out Deleted ones", async () => {
            const activeId = await sentCampaign();
            const archivedId = await sentCampaign();
            const deletedId = await sentCampaign();
            await archiveCampaign(ctx(), archivedId);
            await deleteCampaign(ctx(), deletedId);

            const listed = await listCampaigns(ctx());

            expect(listed.find((c) => c.id === activeId)).toMatchObject({ status: "Active" });
            expect(listed.find((c) => c.id === archivedId)).toMatchObject({ status: "Archived" });
            expect(listed.some((c) => c.id === deletedId)).toBe(false);
            expect(await requireCampaignById(ctx(), deletedId)).toMatchObject({
                status: "Deleted",
            });
        });
    });

    describe("read-only unless Active", () => {
        /** A sent campaign, archived, and its requests' ids. */
        async function archivedCampaign() {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await archiveCampaign(ctx(), campaignId);
            return { campaignId, ids };
        }

        /** A Draft set straight to `status` (the service never archives a Draft). */
        async function inactiveDraft(status: "Archived" | "Deleted" = "Archived") {
            const { campaignId, ids } = await draftWithMembers();
            await db.selfAuditCampaign.update({ where: { id: campaignId }, data: { status } });
            return { campaignId, ids };
        }

        /** The next request read sees its campaign as still Active, as one made before an archive. */
        function readCampaignAsActive() {
            type Read = { campaign: { status: string } } | null;
            const findFirst = db.selfAuditRequest.findFirst.bind(db.selfAuditRequest);
            return vi.spyOn(db.selfAuditRequest, "findFirst").mockImplementationOnce(((
                args: Parameters<typeof findFirst>[0],
            ) =>
                findFirst(args).then((found) => {
                    const request = found as unknown as Read;
                    return request
                        ? { ...request, campaign: { ...request.campaign, status: "Active" } }
                        : request;
                })) as unknown as typeof findFirst);
        }

        it("refuses to send an archived or deleted Draft, claiming nothing and emailing nobody", async () => {
            for (const status of ["Archived", "Deleted"] as const) {
                const { campaignId } = await inactiveDraft(status);
                const deps = makeDeps();

                await expect(
                    sendCampaign(ctx(), { accessToken, campaignId }, deps),
                ).rejects.toBeInstanceOf(ValidationError);

                expect(deps.sendEmail).not.toHaveBeenCalled();
                expect(
                    await db.selfAuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
                ).toMatchObject({ sentAt: null });
            }
        });

        it("refuses to resend on an archived campaign, sending nothing", async () => {
            const { ids } = await archivedCampaign();
            const deps = makeDeps();

            await expect(resendRequest(ctx(), ids[42], deps)).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect(deps.sendEmail).not.toHaveBeenCalled();
        });

        it("refuses to add or re-add members to an archived campaign, adding nobody", async () => {
            const { campaignId, ids } = await draftWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await withdrawRequest(ctx(), ids[44]);
            await archiveCampaign(ctx(), campaignId);
            const deps = makeDeps();

            for (const d4hMemberIds of [[46], [44]]) {
                await expect(
                    addMembers(ctx(), { accessToken, campaignId, d4hMemberIds }, deps),
                ).rejects.toBeInstanceOf(ValidationError);
            }
            expect(deps.sendEmail).not.toHaveBeenCalled();
            const requests = await requestsOf(campaignId);
            expect(requests).toHaveLength(4);
            expect(requests.find((r) => r.id === ids[44])!.withdrawnAt).not.toBeNull();
        });

        it("refuses to remove a member from an archived Draft", async () => {
            const { campaignId, ids } = await inactiveDraft();

            await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
            expect(await requestsOf(campaignId)).toHaveLength(4);
        });

        it("refuses to withdraw a member of an archived campaign", async () => {
            const { ids } = await archivedCampaign();

            await expect(withdrawRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({ withdrawnAt: null });
        });

        it("refuses a withdraw whose campaign was archived meanwhile, as a conflict", async () => {
            const { ids } = await archivedCampaign();
            // This withdraw read the campaign before the archive landed.
            const spy = readCampaignAsActive();
            try {
                await expect(withdrawRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ConflictError);
            } finally {
                spy.mockRestore();
            }
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({ withdrawnAt: null });
            expect(
                await db.logEntry.count({
                    where: { objectId: ids[42], description: { contains: "withdrawn" } },
                }),
            ).toBe(0);
        });

        it("refuses a resend whose campaign was archived meanwhile, as a conflict, not a withdrawal", async () => {
            const { ids } = await archivedCampaign();
            const before = await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[42] } });
            // This resend read the campaign before the archive landed.
            const spy = readCampaignAsActive();
            const deps = makeDeps();
            try {
                const error = await resendRequest(ctx(), ids[42], deps).catch(
                    (caught: unknown) => caught,
                );
                expect(error).toBeInstanceOf(ConflictError);
                expect((error as Error).message).toContain("archived or deleted");
            } finally {
                spy.mockRestore();
            }
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({ tokenHash: before.tokenHash, deliveryStatus: "Sent" });
        });

        it("stops a send in progress once the campaign is archived", async () => {
            const { campaignId, ids } = await draftWithMembers();
            const deps = makeDeps();
            // The campaign is archived while John's email goes.
            deps.sendEmail.mockImplementationOnce(async () => {
                await db.selfAuditCampaign.update({
                    where: { id: campaignId },
                    data: { status: "Archived" },
                });
                return { ok: true as const };
            });

            const result = await sendCampaign(ctx(), { accessToken, campaignId }, deps);

            expect(result).toMatchObject({ sent: 1, failed: 0, inactive: 1 });
            expect(deps.sendEmail).toHaveBeenCalledTimes(1);
            // Marked Failed, not left Pending, so it doesn't read as sent after a restore.
            expect(
                await db.selfAuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
            ).toMatchObject({
                tokenHash: null,
                expiresAt: null,
                deliveryStatus: "Failed",
                withdrawnAt: null,
            });
            const entries = await db.logEntry.findMany({ where: { objectId: ids[44] } });
            expect(entries).toEqual([
                expect.objectContaining({
                    action: "Update",
                    description:
                        "Self-audit not sent to Kim Tan (kim@example.com): the campaign was archived or deleted",
                }),
            ]);
        });

        it("marks every request a stopped send didn't reach Failed, and counts them inactive", async () => {
            const { campaignId, ids } = await draftWithMembers();
            const deps = makeDeps();
            // Archived just before the first link is written: nobody is sent one.
            const updateMany = db.selfAuditRequest.updateMany.bind(db.selfAuditRequest);
            type UpdateManyArgs = Parameters<typeof updateMany>[0];
            const spy = vi.spyOn(db.selfAuditRequest, "updateMany").mockImplementation((async (
                args: UpdateManyArgs,
            ) => {
                if (args.data.tokenHash) {
                    await db.selfAuditCampaign.update({
                        where: { id: campaignId },
                        data: { status: "Archived" },
                    });
                }
                return updateMany(args);
            }) as unknown as typeof updateMany);
            let result;
            try {
                result = await sendCampaign(ctx(), { accessToken, campaignId }, deps);
            } finally {
                spy.mockRestore();
            }

            expect(result).toMatchObject({ sent: 0, failed: 0, inactive: 2 });
            expect(deps.sendEmail).not.toHaveBeenCalled();
            for (const id of [ids[42], ids[44]]) {
                expect(
                    await db.selfAuditRequest.findUniqueOrThrow({ where: { id } }),
                ).toMatchObject({ tokenHash: null, deliveryStatus: "Failed" });
            }
        });

        it("lets a member a stopped send didn't reach be resent once restored", async () => {
            const { campaignId, ids } = await draftWithMembers();
            const deps = makeDeps();
            deps.sendEmail.mockImplementationOnce(async () => {
                await db.selfAuditCampaign.update({
                    where: { id: campaignId },
                    data: { status: "Archived" },
                });
                return { ok: true as const };
            });
            await sendCampaign(ctx(), { accessToken, campaignId }, deps);
            await restoreCampaign(ctx(), campaignId);

            expect(await resendRequest(ctx(), ids[44], makeDeps())).toMatchObject({
                deliveryStatus: "Sent",
            });
        });

        it("works again once restored", async () => {
            const { campaignId, ids } = await archivedCampaign();
            await restoreCampaign(ctx(), campaignId);
            const deps = makeDeps();

            expect(await resendRequest(ctx(), ids[42], deps)).toMatchObject({
                deliveryStatus: "Sent",
            });
            expect(await withdrawRequest(ctx(), ids[44])).toEqual({ campaignId });
        });
    });
});

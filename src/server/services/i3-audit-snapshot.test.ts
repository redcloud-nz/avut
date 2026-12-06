/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_HELD_ANSWER } from "@/lib/i3-audit-validate";
import { compareBundle } from "@/lib/i3-bundle-compare";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { I3AuditResponseData, type I3AuditTemplate } from "@/lib/schemas/i3-audit";
import type { I3BundleLine } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { OrganizationId } from "@/lib/schemas/organization";
import { UserId } from "@/lib/schemas/user";
import { getD4HTeamMembers } from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems } from "@/server/d4h-api/equipment";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { item, TEAM_ID } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import {
    buildI3AuditSnapshot,
    snapshotCampaignMembers,
    type I3AuditIssuedItem,
    type I3AuditVariantSource,
} from "./i3-audit-snapshot";

vi.mock("@/server/d4h-access-token", () => ({
    toD4HCredentialRef: vi.fn((token: { id: string }) => ({
        credentialId: token.id,
        organizationId: null,
        userId: null,
    })),
}));

vi.mock("@/server/d4h-api/client", () => ({ getD4HTeamMembers: vi.fn() }));

vi.mock("@/server/d4h-api/equipment", async (importOriginal) => ({
    // Pure, so it runs for real.
    filterTeamIssuedItems: (await importOriginal<typeof import("@/server/d4h-api/equipment")>())
        .filterTeamIssuedItems,
    fetchD4HTeamEquipmentItems: vi.fn(),
}));

vi.mock("@/server/services/i3-templates", () => ({
    listFitsForD4HTeam: vi.fn(),
}));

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

const variants: I3AuditVariantSource[] = [
    {
        id: "avao",
        templateId: T.harness,
        name: "Petzl Avao",
        size: null,
        d4h: { brandId: 1, modelId: 11 },
    },
    {
        id: "falcon",
        templateId: T.harness,
        name: "Petzl Falcon",
        size: null,
        d4h: { brandId: 1, modelId: 12 },
    },
    // Fits no team: not offered.
    {
        id: "astro",
        templateId: T.harness,
        name: "Petzl Astro",
        size: null,
        d4h: { brandId: 1, modelId: 13 },
    },
    // No D4H record: not offered.
    { id: "other", templateId: T.harness, name: "Other harness", size: null, d4h: null },
];
const fittingVariantIds = ["avao", "falcon", "other"];

const members = [
    { id: 1, name: "Aroha", email: "aroha@example.com" },
    { id: 2, name: "Ben", email: null },
];

function snapshot(items: I3AuditIssuedItem[]) {
    const comparison = compareBundle({
        lines: [harnessLine, glovesLine],
        members,
        items,
        fittingTemplateIds: [T.harness, T.gloves],
    });
    return buildI3AuditSnapshot({
        columns: comparison.columns,
        rows: comparison.rows,
        variants,
        fittingVariantIds,
    });
}

describe("buildI3AuditSnapshot", () => {
    it("offers a template's fitting variants with D4H records, and a free size without sizes", () => {
        const { templates } = snapshot([]);

        expect(templates).toEqual([
            {
                id: T.harness,
                category: "Rope",
                name: "Harness",
                variants: [
                    { id: "avao", label: "Petzl Avao", size: null },
                    { id: "falcon", label: "Petzl Falcon", size: null },
                ],
                requireSN: true,
                sizeOptional: true,
                sizeOptions: [],
            },
            {
                id: T.gloves,
                category: "PPE",
                name: "Gloves",
                variants: [],
                requireSN: false,
                sizeOptional: true,
                sizeOptions: [],
            },
        ]);
        expect(templates[0]).not.toHaveProperty("allowOwn");
        expect(templates[0]).not.toHaveProperty("optional");
    });

    it("offers the distinct sizes of the offered variants, sorted naturally, and requires one", () => {
        const sizes: Record<string, string | null> = {
            avao: "10",
            falcon: "8",
            // Not offered (fits no team, or no D4H record): nor is its size.
            astro: "12",
            other: "XL",
        };
        const sized: I3AuditVariantSource[] = [
            ...variants.map((variant) => ({ ...variant, size: sizes[variant.id] })),
            {
                id: "avao-8",
                templateId: T.harness,
                name: "Petzl Avao 8",
                size: " 8 ",
                d4h: { brandId: 1, modelId: 14 },
            },
            {
                id: "avao-any",
                templateId: T.harness,
                name: "Petzl Avao Any",
                size: null,
                d4h: { brandId: 1, modelId: 15 },
            },
        ];
        const comparison = compareBundle({
            lines: [harnessLine],
            members,
            items: [],
            fittingTemplateIds: [T.harness],
        });
        const { templates } = buildI3AuditSnapshot({
            columns: comparison.columns,
            rows: comparison.rows,
            variants: sized,
            fittingVariantIds: [...fittingVariantIds, "avao-8", "avao-any"],
        });

        expect(templates[0].variants).toEqual([
            { id: "avao", label: "Petzl Avao", size: "10" },
            { id: "avao-8", label: "Petzl Avao 8", size: " 8 " },
            { id: "avao-any", label: "Petzl Avao Any", size: null },
            { id: "falcon", label: "Petzl Falcon", size: "8" },
        ]);
        expect(templates[0].sizeOptions).toEqual(["8", "10"]);
        expect(templates[0].sizeOptional).toBe(false);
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
        const { members: result } = buildI3AuditSnapshot({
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
        const { members: result } = buildI3AuditSnapshot({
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
                "30": EMPTY_HELD_ANSWER,
                "31": EMPTY_HELD_ANSWER,
            },
            missing: {},
            extras: [],
            comments: "",
        });
        expect(I3AuditResponseData.parse(response)).toEqual(response);
    });
});

describe("snapshotCampaignMembers", () => {
    const HELMET_KIND = 50;
    const S = {
        org: OrganizationId.create(),
        admin: UserId.create(),
        helmet: I3TemplateId.create(),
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

    beforeEach(() => {
        vi.mocked(fetchD4HTeamEquipmentItems).mockResolvedValue([item(1, 42, HELMET_KIND)]);
    });

    const helmetTemplate: I3AuditTemplate = {
        id: S.helmet,
        category: "PPE",
        name: "Helmet",
        variants: [],
        requireSN: false,
        sizeOptional: true,
        sizeOptions: [],
    };
    /** A stored template whose I3 template has since been deleted. */
    const deletedTemplate: I3AuditTemplate = {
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
        const helmetAgain: I3AuditTemplate = { ...helmetTemplate, name: "Helmet again" };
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

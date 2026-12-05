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
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3_AUDIT_TOKEN_DAYS,
    I3AuditCampaignId,
    I3AuditRequestId,
    I3AuditResponseData,
} from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import {
    expireD4HTeamMembers,
    getD4HTeamMembers,
    getD4HTokenMetadata,
} from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems } from "@/server/d4h-api/equipment";
import { createLinkToken } from "@/server/link-token";
import { listFitsForD4HTeam } from "@/server/services/i3-templates";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { firstSaveVersion, item, seedI3Audit, TEAM_ID } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import {
    addMembers,
    archiveCampaign,
    createCampaign,
    deleteCampaign,
    listAddableMembers,
    listCampaigns,
    listTeams,
    recoverCampaign,
    removeRequest,
    requireCampaignById,
    resendRequest,
    restoreCampaign,
    SEND_SPACING_MS,
    sendCampaign,
    statusOf,
    updateCampaign,
    type I3AuditSendDeps,
} from "./i3-audit-campaigns";
import { getI3AuditByToken } from "./i3-audit-public";
import { claimRequest, saveRequestForm } from "./i3-officer-audits";

// A small member cap, so the cap test needn't add hundreds.
vi.mock("@/lib/schemas/i3-audit", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/schemas/i3-audit")>()),
    I3_AUDIT_RECIPIENTS_MAX: 5,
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
    fetchD4HWhoami: vi.fn(),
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
    createD4HEquipmentItem: vi.fn(),
    patchD4HEquipmentItem: vi.fn(),
    // Pure, so it runs for real.
    filterTeamIssuedItems: (await importOriginal<typeof import("@/server/d4h-api/equipment")>())
        .filterTeamIssuedItems,
    fetchD4HTeamEquipmentItems: vi.fn(),
}));

vi.mock("@/server/services/i3-templates", () => ({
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

describe("statusOf", () => {
    const base = {
        deliveryStatus: "Sent" as const,
        openedAt: null,
        submittedAt: null,
        formStatus: "Draft",
        officer: null,
        withdrawnAt: null,
    };
    const officer = { id: UserId.create() };
    const at = new Date("2026-11-21T09:00:00Z");

    it.each([
        ["Withdrawn", { withdrawnAt: at, formStatus: "Submitted", submittedAt: at, openedAt: at }],
        ["Withdrawn", { withdrawnAt: at, officer }],
        ["Submitted", { formStatus: "Submitted", submittedAt: at, openedAt: at }],
        ["Submitted", { formStatus: "Submitted", submittedAt: at, officer }],
        ["Editing", { submittedAt: at, openedAt: at }],
        ["Editing", { submittedAt: at, officer }],
        ["WithOfficer", { officer, openedAt: at, deliveryStatus: "Failed" as const }],
        ["WithOfficer", { officer, deliveryStatus: "Unsent" as const }],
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
            sendEmail: vi.fn<I3AuditSendDeps["sendEmail"]>(async ({ to }) =>
                failFor.includes(String(to))
                    ? { ok: false as const, error: new Error("Resend said no") }
                    : { ok: true as const },
            ),
            sleep: vi.fn(async () => {}),
            createLinkToken: vi.fn(() => {
                tokens++;
                return { token: `token-${tokens}`, hash: `hash-${tokens}-${Math.random()}` };
            }),
        } satisfies I3AuditSendDeps;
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
     * A campaign never sent, with four members as they were added, before D4H changed: John (42,
     * an old address; D4H now has another), Ana (43; D4H now has no email) and Kim (44), all
     * `Unsent`, and Lee (45), added with no email (`NoEmail`). Their form instances were never
     * saved: `updatedAt` is `createdAt`, as Prisma writes it.
     */
    async function campaignWithMembers() {
        const { campaignId } = await create();
        const members = [
            { d4hMemberId: 42, memberName: "Johnny Smith", email: "old-john@example.com" },
            { d4hMemberId: 43, memberName: "Ana Lee", email: "ana@example.com" },
            { d4hMemberId: 44, memberName: "Kim Tan", email: "kim@example.com" },
            { d4hMemberId: 45, memberName: "Lee Park", email: null },
        ];
        const ids: Record<number, I3AuditRequestId> = {};
        const added = new Date(Date.now() - 60_000);
        for (const member of members) {
            const id = I3AuditRequestId.create();
            const formInstanceId = FormInstanceId.create();
            ids[member.d4hMemberId] = id;
            await db.formInstance.create({
                data: {
                    id: formInstanceId,
                    formKey: "d4h-i3-audit",
                    organizationId: S.org,
                    userId: null,
                    formData: { held: {}, missing: {}, extras: [], comments: "" },
                    formStatus: "Draft",
                    createdAt: added,
                    updatedAt: added,
                },
            });
            await db.i3AuditRequest.create({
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

    const requestsOf = (campaignId: I3AuditCampaignId) =>
        db.i3AuditRequest.findMany({ where: { campaignId }, orderBy: { d4hMemberId: "asc" } });

    /**
     * Withdraws a member as `removeRequest` does one who was emailed or has answers, whatever
     * state the test left them in: one never sent theirs would be deleted instead.
     */
    const withdraw = (requestId: string) =>
        db.i3AuditRequest.update({
            where: { id: requestId },
            data: { withdrawnAt: new Date(), tokenHash: null, expiresAt: null },
        });

    describe("listTeams", () => {
        it("lists the org's Active teams linked to a D4H team the token reaches", async () => {
            expect(await listTeams(ctx(), accessToken)).toEqual([
                { id: S.team, name: "Rescue", d4hTeamId: TEAM_ID, d4hTeamName: "Rescue Team" },
            ]);
        });
    });

    describe("createCampaign", () => {
        it("creates a campaign pinned to the team, with its templates and no members", async () => {
            const { campaignId } = await create();

            const campaign = await db.i3AuditCampaign.findUniqueOrThrow({
                where: { id: campaignId },
                include: { requests: true },
            });
            expect(campaign).toMatchObject({
                organizationId: S.org,
                teamId: S.team,
                d4hTeamId: TEAM_ID,
                d4hTeamName: "Rescue Team",
                bundleId: S.bundle,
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
                await db.i3AuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ name: `Responder ${month}` });

            const { campaignId: named } = await create({ name: "  Winter check  " });
            expect(
                await db.i3AuditCampaign.findUniqueOrThrow({ where: { id: named } }),
            ).toMatchObject({ name: "Winter check" });
        });

        it("logs one Create entry, in no batch", async () => {
            const { campaignId } = await create();
            const entries = await db.logEntry.findMany({ where: { objectId: campaignId } });
            expect(entries).toEqual([
                expect.objectContaining({
                    action: "Create",
                    objectType: "I3AuditCampaign",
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
            const before = await db.i3AuditCampaign.count();
            for (const teamId of [S.unreachedTeam, S.otherOrgTeam]) {
                await expect(create({ teamId })).rejects.toBeInstanceOf(NotFoundError);
            }
            expect(await db.i3AuditCampaign.count()).toBe(before);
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
        const send = (campaignId: I3AuditCampaignId, deps: I3AuditSendDeps) =>
            sendCampaign(ctx(), { accessToken, campaignId }, deps);

        it("emails the members D4H has an email for, at the addresses it has now", async () => {
            const { campaignId } = await campaignWithMembers();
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
            const days = I3_AUDIT_TOKEN_DAYS * 24 * 60 * 60 * 1000;
            expect(requests[0].expiresAt!.getTime()).toBeGreaterThanOrEqual(before + days);
            expect(requests[1]).toMatchObject({ tokenHash: null, sentAt: null });
            // Each member's link records who sent it; the campaign is no longer stamped.
            expect(requests.map((request) => request.sentById)).toEqual([
                S.admin,
                null,
                S.admin,
                null,
            ]);
            expect(
                await db.i3AuditCampaign.findUniqueOrThrow({ where: { id: campaignId } }),
            ).toMatchObject({ sentAt: null, sentById: null });
        });

        it("emails each member once over two sends in turn", async () => {
            const { campaignId } = await campaignWithMembers();
            const first = makeDeps();
            await send(campaignId, first);
            expect(first.sendEmail).toHaveBeenCalledTimes(2);

            // Only Ana and Lee, with no email in D4H, are left: they're tried again and refused.
            const second = makeDeps();
            await expect(send(campaignId, second)).rejects.toThrow(/no email for any member/);
            expect(second.sendEmail).not.toHaveBeenCalled();
        });

        it("refuses a send once everyone has been sent theirs, before reading D4H", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            for (const id of [ids[43], ids[45]]) await db.i3AuditRequest.delete({ where: { id } });
            await send(campaignId, makeDeps());
            vi.mocked(getD4HTeamMembers).mockClear();

            const deps = makeDeps();
            const error = await send(campaignId, deps).catch((caught: unknown) => caught);
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as Error).message).toMatch(
                /^Everyone in Audit Campaign .* has been sent theirs\.$/,
            );
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(getD4HTeamMembers).not.toHaveBeenCalled();
        });

        it("waits for a send that ran meanwhile, then finds nobody left to email", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            for (const id of [ids[43], ids[45]]) await db.i3AuditRequest.delete({ where: { id } });
            const other = makeDeps();
            // The other send runs to the end while this one reads D4H.
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await send(campaignId, other);
                return [];
            });

            const deps = makeDeps();
            await expect(send(campaignId, deps)).rejects.toThrow(/has been sent theirs/);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(other.sendEmail).toHaveBeenCalledTimes(2);
            expect((await requestsOf(campaignId)).map((r) => r.deliveryStatus)).toEqual([
                "Sent",
                "Sent",
            ]);
        });

        it("emails only the members added since the last send", async () => {
            const { campaignId } = await campaignWithMembers();
            await send(campaignId, makeDeps());
            const team = [
                d4hMember(42, "John Smith", "john@example.com"),
                d4hMember(46, "Mia Roa", "mia@example.com"),
            ];
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce(team);
            await addMembers(ctx(), { accessToken, campaignId, d4hMemberIds: [46] });
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce(team);
            const deps = makeDeps();

            const result = await send(campaignId, deps);

            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toEqual(["mia@example.com"]);
            // Ana and Lee, still with no email in D4H, are tried again.
            expect(result).toEqual({ campaignId, sent: 1, failed: 0, noEmail: 2, inactive: 0 });
            const entries = await db.logEntry.findMany({
                where: { objectId: campaignId, objectType: "I3AuditCampaign", action: "Update" },
                orderBy: { sequence: "asc" },
            });
            expect(entries.map((entry) => entry.description)).toEqual([
                expect.stringMatching(/ sent to 2 members$/),
                expect.stringMatching(/ sent to 1 member$/),
            ]);
        });

        it("skips a member an officer holds, and includes one whose first send failed", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await send(campaignId, makeDeps(["kim@example.com"]));
            // John was sent his; Kim's failed. An officer takes Lee's form, and D4H now has
            // emails for Ana and Lee.
            await claimRequest(ctx(), ids[45]);
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(42, "John Smith", "john@example.com"),
                d4hMember(43, "Ana Lee", "ana@example.com"),
                d4hMember(44, "Kim Tan", "kim@example.com"),
                d4hMember(45, "Lee Park", "lee@example.com"),
            ]);
            const deps = makeDeps();

            await send(campaignId, deps);

            expect(deps.sendEmail.mock.calls.map(([args]) => args.to).sort()).toEqual([
                "ana@example.com",
                "kim@example.com",
            ]);
        });

        it("refuses a campaign with no members, before reading D4H", async () => {
            const { campaignId } = await create();
            vi.mocked(getD4HTeamMembers).mockClear();

            const error = await send(campaignId, makeDeps()).catch((caught: unknown) => caught);
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as Error).message).toMatch(/^Add members/);
            expect(getD4HTeamMembers).not.toHaveBeenCalled();
        });

        it("reads D4H's members fresh, not from the cache", async () => {
            const { campaignId } = await campaignWithMembers();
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
            const { campaignId, ids } = await campaignWithMembers();
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(45, "Lee Park", "lee@example.com"),
            ]);
            const deps = makeDeps();

            const result = await send(campaignId, deps);

            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toContain("lee@example.com");
            expect(result).toMatchObject({ noEmail: 0 });
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[45] } }),
            ).toMatchObject({ email: "lee@example.com", deliveryStatus: "Sent" });
        });

        it("refuses when D4H has no email for any member left, changing nothing", async () => {
            const { campaignId } = await campaignWithMembers();
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(42, "John Smith", ""),
                d4hMember(43, "Ana Lee", ""),
                d4hMember(44, "Kim Tan", ""),
            ]);
            const deps = makeDeps();

            await expect(send(campaignId, deps)).rejects.toThrow(/no email for any member/);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect((await requestsOf(campaignId)).map((r) => r.deliveryStatus)).toEqual([
                "Unsent",
                "Unsent",
                "Unsent",
                "NoEmail",
            ]);
        });

        it("writes nothing when every member was removed meanwhile", async () => {
            const { campaignId } = await campaignWithMembers();
            // Removed while this send reads D4H, after its first read found them.
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await db.i3AuditRequest.deleteMany({ where: { campaignId } });
                return [];
            });

            const error = await send(campaignId, makeDeps()).catch((caught: unknown) => caught);
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as Error).message).toMatch(/^Add members/);
            expect(
                await db.logEntry.count({ where: { objectId: campaignId, action: "Update" } }),
            ).toBe(0);
        });

        it("refuses a campaign whose D4H team the token no longer reaches", async () => {
            const { campaignId } = await campaignWithMembers();
            vi.mocked(getD4HTokenMetadata).mockResolvedValueOnce({
                d4HTeams: [],
                d4HOrganisations: [],
            });
            const deps = makeDeps();

            await expect(send(campaignId, deps)).rejects.toBeInstanceOf(NotFoundError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect((await requestsOf(campaignId)).map((r) => r.deliveryStatus)).toEqual([
                "Unsent",
                "Unsent",
                "Unsent",
                "NoEmail",
            ]);
        });

        it("is NotFound for another org's campaign", async () => {
            const { campaignId } = await campaignWithMembers();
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

        it("names the campaign in the email when its bundle is purged", async () => {
            const { campaignId } = await campaignWithMembers();
            await db.i3AuditCampaign.update({
                where: { id: campaignId },
                data: { name: "Winter check", bundleId: null },
            });
            const deps = makeDeps();

            await send(campaignId, deps);

            expect(deps.sendEmail.mock.calls[0][0].subject).toContain("Winter check");
            expect(await requireCampaignById(ctx(), campaignId)).toMatchObject({
                bundleName: null,
            });
        });

        it("marks a failed send Failed with no token, and sends the rest", async () => {
            const { campaignId } = await campaignWithMembers();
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
            const { campaignId } = await campaignWithMembers();
            const deps = makeDeps();
            // John goes first: his Sent write and its one retry both fail.
            const update = db.i3AuditRequest.update.bind(db.i3AuditRequest);
            let sentWrites = 0;
            const spy = vi.spyOn(db.i3AuditRequest, "update").mockImplementation(((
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
            const { campaignId } = await campaignWithMembers();
            const update = db.i3AuditRequest.update.bind(db.i3AuditRequest);
            let sentWrites = 0;
            const spy = vi.spyOn(db.i3AuditRequest, "update").mockImplementation(((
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
            const { campaignId } = await campaignWithMembers();
            const deps = makeDeps();
            await send(campaignId, deps);

            expect(deps.sleep).toHaveBeenCalledTimes(1);
            expect(deps.sleep).toHaveBeenCalledWith(SEND_SPACING_MS);
            const [firstSend, secondSend] = deps.sendEmail.mock.invocationCallOrder;
            expect(deps.sleep.mock.invocationCallOrder[0]).toBeGreaterThan(firstSend);
            expect(deps.sleep.mock.invocationCallOrder[0]).toBeLessThan(secondSend);
        });

        it("leaves the rest Pending when the send is cut short, and they can be resent", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const deps = makeDeps();
            deps.sleep.mockRejectedValueOnce(new Error("Function timed out"));

            await expect(send(campaignId, deps)).rejects.toThrow("Function timed out");
            const [john, , kim] = await requestsOf(campaignId);
            expect(john).toMatchObject({ deliveryStatus: "Sent" });
            expect(kim).toMatchObject({ deliveryStatus: "Pending", tokenHash: null });

            const result = await resendRequest(ctx(), ids[44], makeDeps());
            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
            ).toMatchObject({ deliveryStatus: "Sent" });
        });

        it("logs the send, each refresh to no email and each outcome in one i3-audit-campaign-send batch", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await send(campaignId, makeDeps(["kim@example.com"]));

            const entries = await db.logEntry.findMany({
                where: { objectId: { in: [campaignId, ...Object.values(ids)] }, action: "Update" },
                orderBy: { sequence: "asc" },
            });
            const batchIds = [...new Set(entries.map((entry) => entry.batchId))];
            expect(batchIds).toHaveLength(1);
            const batch = await db.logBatch.findUniqueOrThrow({ where: { id: batchIds[0]! } });
            expect(batch).toMatchObject({
                operationKey: "i3-audit-campaign-send",
                userId: S.admin,
            });

            expect(entries.map((entry) => [entry.objectType, entry.description])).toEqual([
                ["I3AuditRequest", "Audit not sent to Ana Lee: no email in D4H"],
                ["I3AuditRequest", "Audit not sent to Lee Park: no email in D4H"],
                ["I3AuditCampaign", expect.stringMatching(/ sent to 2 members$/)],
                ["I3AuditRequest", "Audit sent to John Smith (john@example.com)"],
                ["I3AuditRequest", "Audit failed to send to Kim Tan (kim@example.com)"],
            ]);
        });
    });

    describe("resendRequest", () => {
        /** A sent campaign, and John's request (Sent) and Lee's (NoEmail). */
        async function sentCampaign() {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            const john = await db.i3AuditRequest.findUniqueOrThrow({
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
            await db.i3AuditRequest.update({
                where: { id: john.id },
                data: { expiresAt: staleExpiry, sentAt: staleExpiry },
            });

            const deps = resendDeps();
            const before = Date.now();
            const result = await resendRequest(ctx(), john.id, deps);

            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            const after = await db.i3AuditRequest.findUniqueOrThrow({ where: { id: john.id } });
            expect(after).toMatchObject({ deliveryStatus: "Sent", tokenHash: "resent-hash" });
            expect(after.tokenHash).not.toBe(john.tokenHash);
            const days = I3_AUDIT_TOKEN_DAYS * 24 * 60 * 60 * 1000;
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
            expect(resent.description).toBe("Audit sent to John Smith (john@example.com)");
            const batch = await db.logBatch.findUniqueOrThrow({ where: { id: resent.batchId! } });
            expect(batch).toMatchObject({
                operationKey: "i3-audit-campaign-send",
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
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, realTokenDeps());
            // John is sent first.
            const oldToken = issued[0]!;
            const link = (token: string) => ({ slug: "acme", token });
            expect(await getI3AuditByToken({ prisma: db }, link(oldToken))).toMatchObject({
                state: "ok",
                subject: { teamName: "Rescue Team" },
            });

            await resendRequest(ctx(), ids[42], realTokenDeps());

            expect(await getI3AuditByToken({ prisma: db }, link(oldToken))).toEqual({
                state: "not-found",
            });
            expect(await getI3AuditByToken({ prisma: db }, link(issued.at(-1)!))).toMatchObject({
                state: "ok",
                subject: { memberName: "John Smith" },
            });
        });

        it("leaves a submitted request's answers and progress alone when the resend fails", async () => {
            const { john } = await sentCampaign();
            const openedAt = new Date("2026-11-21T09:00:00Z");
            const submittedAt = new Date("2026-11-22T09:00:00Z");
            const answer = john.formInstance.formData as I3AuditResponseData;
            await db.i3AuditRequest.update({
                where: { id: john.id },
                data: { openedAt },
            });
            await seedI3Audit(db, john.id, { answers: answer, submittedAt });
            await db.formInstance.update({
                where: { id: john.formInstanceId },
                data: { formStatus: "Submitted" },
            });

            const result = await resendRequest(ctx(), john.id, resendDeps(true));

            expect(result.deliveryStatus).toBe("Failed");
            const after = await db.i3AuditRequest.findUniqueOrThrow({
                where: { id: john.id },
                include: { formInstance: true, audit: true },
            });
            expect(after).toMatchObject({
                deliveryStatus: "Failed",
                tokenHash: null,
                expiresAt: null,
                sentAt: john.sentAt,
                openedAt,
                audit: { submittedAt, answers: answer },
                formInstanceId: john.formInstanceId,
            });
            expect(after.formInstance).toMatchObject({ formStatus: "Submitted", formData: answer });
        });

        /** The form as an officer left it. */
        const officersAnswers: I3AuditResponseData = {
            held: {},
            missing: {},
            extras: [],
            comments: "Checked in the store",
        };

        it("hands a taken-over form back to the member, with the answers as they stand", async () => {
            const { campaignId, john } = await sentCampaign();
            await claimRequest(ctx(), john.id);
            await saveRequestForm(ctx(), {
                requestId: john.id,
                formData: officersAnswers,
                version: await firstSaveVersion(db, { i3AuditRequest: { id: john.id } }),
            });

            const result = await resendRequest(ctx(), john.id, resendDeps());

            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({
                    where: { id: john.id },
                    include: { formInstance: true },
                }),
            ).toMatchObject({
                tokenHash: "resent-hash",
                formInstance: { userId: null, formStatus: "Draft", formData: officersAnswers },
            });
        });

        it("reads as Failed when the resend of a taken-over form fails", async () => {
            const { campaignId, john } = await sentCampaign();
            await claimRequest(ctx(), john.id);

            const result = await resendRequest(ctx(), john.id, resendDeps(true));

            expect(result.deliveryStatus).toBe("Failed");
            const { requests } = await requireCampaignById(ctx(), campaignId);
            expect(requests.find(({ id }) => id === john.id)).toMatchObject({
                officer: null,
                status: "Failed",
            });
        });

        it.each([
            ["the member's", false],
            ["another officer's", true],
        ])(
            "refuses when an officer claims %s form meanwhile, leaving it theirs",
            async (_, heldBefore) => {
                const { john } = await sentCampaign();
                if (heldBefore) await claimRequest(ctx(), john.id);
                const bo = createOrganizationMockContext({
                    organizationId: S.org,
                    user: { id: UserId.create(), name: "Bo Officer", role: "admin" },
                    prisma: db,
                });
                // The claim lands after the resend has read the request.
                const findFirst = db.i3AuditRequest.findFirst.bind(db.i3AuditRequest);
                const spy = vi.spyOn(db.i3AuditRequest, "findFirst").mockImplementationOnce((async (
                    args: Parameters<typeof findFirst>[0],
                ) => {
                    const found = await findFirst(args);
                    await claimRequest(bo, john.id);
                    return found;
                }) as unknown as typeof findFirst);
                const deps = resendDeps();
                try {
                    const error = await resendRequest(ctx(), john.id, deps).catch(
                        (caught: unknown) => caught,
                    );
                    expect(error).toBeInstanceOf(ConflictError);
                    expect((error as Error).message).toContain("An officer has taken over");
                } finally {
                    spy.mockRestore();
                }

                expect(deps.sendEmail).not.toHaveBeenCalled();
                expect(
                    await db.i3AuditRequest.findUniqueOrThrow({
                        where: { id: john.id },
                        include: { formInstance: true },
                    }),
                ).toMatchObject({ tokenHash: null, formInstance: { userId: bo.userId } });
            },
        );

        it("refuses when a send emails the member meanwhile, sending nothing more", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            // The campaign's send lands after the resend has read John's request as Unsent.
            const findFirst = db.i3AuditRequest.findFirst.bind(db.i3AuditRequest);
            const spy = vi.spyOn(db.i3AuditRequest, "findFirst").mockImplementationOnce((async (
                args: Parameters<typeof findFirst>[0],
            ) => {
                const found = await findFirst(args);
                await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
                return found;
            }) as unknown as typeof findFirst);
            const deps = resendDeps();
            try {
                const error = await resendRequest(ctx(), ids[42], deps).catch(
                    (caught: unknown) => caught,
                );
                expect(error).toBeInstanceOf(ConflictError);
                expect((error as Error).message).toContain("sent meanwhile");
            } finally {
                spy.mockRestore();
            }

            expect(deps.sendEmail).not.toHaveBeenCalled();
            const after = await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[42] } });
            expect(after.deliveryStatus).toBe("Sent");
            expect(after.tokenHash).not.toBe("resent-hash");
        });

        it("leaves a member a resend reached first out of a send in progress", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const resend = resendDeps();
            const deps = makeDeps();
            // Kim, claimed Pending by the send, is resent while John's email goes.
            deps.sendEmail.mockImplementationOnce(async () => {
                await resendRequest(ctx(), ids[44], resend);
                return { ok: true as const };
            });

            const result = await sendCampaign(ctx(), { accessToken, campaignId }, deps);

            expect(result).toMatchObject({ sent: 1, failed: 0 });
            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toEqual([
                "john@example.com",
            ]);
            expect(resend.sendEmail.mock.calls.map(([args]) => args.to)).toEqual([
                "kim@example.com",
            ]);
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
            ).toMatchObject({ deliveryStatus: "Sent", tokenHash: "resent-hash" });
        });

        it("refuses a NoEmail request, sending nothing", async () => {
            const { lee } = await sentCampaign();
            const deps = resendDeps();

            await expect(resendRequest(ctx(), lee, deps)).rejects.toBeInstanceOf(ValidationError);
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(await db.i3AuditRequest.findUniqueOrThrow({ where: { id: lee } })).toMatchObject(
                { deliveryStatus: "NoEmail", tokenHash: null },
            );
        });

        it("refuses a withdrawn request, sending nothing", async () => {
            const { john } = await sentCampaign();
            await withdraw(john.id);
            const deps = resendDeps();

            await expect(resendRequest(ctx(), john.id, deps)).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: john.id } }),
            ).toMatchObject({ tokenHash: null, expiresAt: null });
        });

        it("sends an Unsent member their link, recording who sent it", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const deps = resendDeps();

            const result = await resendRequest(ctx(), ids[42], deps);

            expect(result).toEqual({ campaignId, deliveryStatus: "Sent" });
            expect(deps.sendEmail.mock.calls.map(([args]) => args.to)).toEqual([
                "old-john@example.com",
            ]);
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({
                deliveryStatus: "Sent",
                tokenHash: "resent-hash",
                sentById: S.admin,
            });
        });

        it("records the resender as the member's sender", async () => {
            const { john } = await sentCampaign();
            const bo = UserId.create();
            await db.user.create({
                data: {
                    id: bo,
                    name: "Bo Officer",
                    email: "bo@example.com",
                    emailVerified: true,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            });
            const boCtx = createOrganizationMockContext({
                organizationId: S.org,
                user: { id: bo, name: "Bo Officer", role: "admin" },
                prisma: db,
            });

            await resendRequest(boCtx, john.id, resendDeps());

            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: john.id } }),
            ).toMatchObject({ sentById: bo });
        });
    });

    describe("addMembers", () => {
        const add = (campaignId: I3AuditCampaignId, d4hMemberIds: number[]) =>
            addMembers(ctx(), { accessToken, campaignId, d4hMemberIds });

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

        it("adds without mailing: Unsent, or NoEmail when D4H has none", async () => {
            const { campaignId } = await create();

            const result = await add(campaignId, [42, 43]);

            expect(result).toEqual({ campaignId, added: 2, noEmail: 1 });
            const requests = await db.i3AuditRequest.findMany({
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
                        formKey: "d4h-i3-audit",
                        formStatus: "Draft",
                        formData: expect.objectContaining({
                            held: { "1": expect.objectContaining({ has: null }) },
                        }),
                    },
                },
                { d4hMemberId: 43, email: null, deliveryStatus: "NoEmail", heldItems: [] },
            ]);
        });

        it("adds a member whose form reads as never saved, so Remove deletes them", async () => {
            const { campaignId } = await create();
            await add(campaignId, [42]);
            const [request] = await requestsOf(campaignId);
            const formInstance = await db.formInstance.findUniqueOrThrow({
                where: { id: request!.formInstanceId },
            });
            expect(formInstance.updatedAt).toEqual(formInstance.createdAt);

            expect(await removeRequest(ctx(), I3AuditRequestId.schema.parse(request!.id))).toEqual({
                campaignId,
                outcome: "Removed",
            });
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

        it("emails nobody when adding to a campaign that has been sent, in one i3-audit-add-members batch", async () => {
            const { campaignId } = await campaignWithMembers();
            const sent = makeDeps();
            await sendCampaign(ctx(), { accessToken, campaignId }, sent);
            withNewMembers();

            const result = await add(campaignId, [46]);

            expect(result).toEqual({ campaignId, added: 1, noEmail: 0 });
            expect(sent.sendEmail).toHaveBeenCalledTimes(2);
            const mia = (await requestsOf(campaignId)).find((r) => r.d4hMemberId === 46)!;
            expect(mia).toMatchObject({
                deliveryStatus: "Unsent",
                withdrawnAt: null,
                tokenHash: null,
                sentById: null,
            });

            const entries = await db.logEntry.findMany({
                where: { objectId: mia.id },
                orderBy: { sequence: "asc" },
            });
            expect(entries.map((entry) => [entry.action, entry.description])).toEqual([
                ["Create", "Audit for Mia Roa"],
            ]);
            const batch = await db.logBatch.findUniqueOrThrow({
                where: { id: entries[0]!.batchId! },
            });
            expect(batch).toMatchObject({ operationKey: "i3-audit-add-members" });
        });

        it("re-adds a withdrawn member: same request, email refreshed, held items and answers kept", async () => {
            const { campaignId, ids } = await campaignWithMembers();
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
            await db.i3AuditRequest.update({
                where: { id: ids[43] },
                data: { openedAt, heldItems },
            });
            await withdraw(ids[43]);
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([
                d4hMember(43, "Ana Lee-Smith", "ana.new@example.com"),
            ]);

            const result = await add(campaignId, [43]);

            expect(result).toEqual({ campaignId, added: 1, noEmail: 0 });
            const requests = await requestsOf(campaignId);
            expect(requests).toHaveLength(4);
            const ana = await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[43] } });
            expect(ana).toMatchObject({
                withdrawnAt: null,
                memberName: "Ana Lee-Smith",
                email: "ana.new@example.com",
                deliveryStatus: "Unsent",
                tokenHash: null,
                openedAt,
                heldItems,
            });

            // Shown as Opened, but Send counts her: she hasn't been sent a link since.
            const campaign = await requireCampaignById(ctx(), campaignId);
            expect(campaign.requests.find(({ id }) => id === ids[43])).toMatchObject({
                status: "Opened",
            });
            expect(campaign).toMatchObject({ toSend: 1, toSendNoEmail: 1 });
        });

        it("hands a taken-over form back to a member it re-adds", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await claimRequest(ctx(), ids[42]);
            await withdraw(ids[42]);

            expect(await add(campaignId, [42])).toMatchObject({ added: 1 });

            const john = await db.i3AuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
                include: { formInstance: true },
            });
            expect(john).toMatchObject({
                deliveryStatus: "Unsent",
                tokenHash: null,
                formInstance: { userId: null, formStatus: "Draft" },
            });
        });

        it("reads D4H fresh to re-add a withdrawn member, and from the cache otherwise", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            withNewMembers();
            vi.mocked(expireD4HTeamMembers).mockClear();
            await add(campaignId, [46]);
            expect(expireD4HTeamMembers).not.toHaveBeenCalled();

            await withdraw(ids[44]);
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
            const { campaignId } = await campaignWithMembers();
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
            const { campaignId } = await campaignWithMembers();
            for (const memberIds of [[42], [99]]) {
                await expect(add(campaignId, memberIds)).rejects.toBeInstanceOf(ValidationError);
            }
            expect(await requestsOf(campaignId)).toHaveLength(4);
        });

        it("refuses going over the member cap, not counting withdrawn members", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            // Four members, a cap of five (mocked).
            withNewMembers();
            await expect(add(campaignId, [46, 47])).rejects.toBeInstanceOf(ValidationError);

            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await withdraw(ids[44]);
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

        it("refuses a campaign archived meanwhile, adding nobody", async () => {
            const { campaignId } = await create();
            vi.mocked(getD4HTeamMembers).mockImplementationOnce(async () => {
                await db.i3AuditCampaign.update({
                    where: { id: campaignId },
                    data: { status: "Archived" },
                });
                return [d4hMember(42, "John Smith", "john@example.com")];
            });

            await expect(add(campaignId, [42])).rejects.toBeInstanceOf(ConflictError);
            expect(await requestsOf(campaignId)).toHaveLength(0);
        });
    });

    describe("an Officer campaign", () => {
        const createOfficer = () =>
            createCampaign(ctx(), {
                accessToken,
                teamId: S.team,
                bundleId: S.bundle,
                auditor: "Officer",
            });
        const add = (campaignId: I3AuditCampaignId, d4hMemberIds: number[]) =>
            addMembers(ctx(), { accessToken, campaignId, d4hMemberIds });

        it("is live from creation with no campaign-wide send, as a Member one is", async () => {
            const { campaignId } = await createOfficer();
            expect(await requireCampaignById(ctx(), campaignId)).toMatchObject({
                auditor: "Officer",
                status: "Active",
                sentAt: null,
                sentByName: null,
            });

            const { campaignId: memberCampaignId } = await create();
            expect(await requireCampaignById(ctx(), memberCampaignId)).toMatchObject({
                auditor: "Member",
                status: "Active",
                sentAt: null,
            });
        });

        it("adds members Unsent, with an email in D4H or not", async () => {
            const { campaignId } = await createOfficer();

            // Ana (43) has no email in D4H.
            expect(await add(campaignId, [42, 43])).toEqual({ campaignId, added: 2, noEmail: 0 });

            const requests = await requestsOf(campaignId);
            expect(requests).toEqual([
                expect.objectContaining({
                    memberName: "John Smith",
                    email: "john@example.com",
                    deliveryStatus: "Unsent",
                }),
                expect.objectContaining({
                    memberName: "Ana Lee",
                    email: null,
                    deliveryStatus: "Unsent",
                }),
            ]);
            const entries = await db.logEntry.findMany({
                where: { objectId: { in: requests.map((request) => request.id) } },
            });
            expect(entries.map((entry) => entry.description).sort()).toEqual([
                "Audit for Ana Lee",
                "Audit for John Smith",
            ]);
            // Not sent, so nobody counts as left to send to.
            expect(await requireCampaignById(ctx(), campaignId)).toMatchObject({
                toSend: 0,
                toSendNoEmail: 0,
            });
        });

        it("re-adds a withdrawn member Unsent", async () => {
            const { campaignId } = await createOfficer();
            await add(campaignId, [42]);
            const [request] = await requestsOf(campaignId);
            await withdraw(request.id);

            expect(await add(campaignId, [42])).toMatchObject({ added: 1 });

            expect(await requestsOf(campaignId)).toEqual([
                expect.objectContaining({
                    id: request.id,
                    withdrawnAt: null,
                    deliveryStatus: "Unsent",
                }),
            ]);
        });

        it("refuses to send, or to resend to a member, saying officers fill it in", async () => {
            const { campaignId } = await createOfficer();
            const deps = makeDeps();
            await add(campaignId, [42]);
            const [request] = await requestsOf(campaignId);
            const requestId = I3AuditRequestId.schema.parse(request.id);

            for (const refused of [
                () => sendCampaign(ctx(), { accessToken, campaignId }, deps),
                () => resendRequest(ctx(), requestId, deps),
            ]) {
                const error = await refused().catch((error: unknown) => error);
                expect(error).toBeInstanceOf(ValidationError);
                expect((error as Error).message).toMatch(/^Officers fill in Audit Campaign/);
            }
            expect(deps.sendEmail).not.toHaveBeenCalled();
            expect(await requestsOf(campaignId)).toEqual([request]);
        });

        it("names the officer holding a member's form, and who filled in their audit", async () => {
            const { campaignId } = await createOfficer();
            await add(campaignId, [42]);
            const [request] = await requestsOf(campaignId);
            expect((await requireCampaignById(ctx(), campaignId)).requests).toEqual([
                expect.objectContaining({ officer: null, auditedBy: null, status: "Unsent" }),
            ]);

            await db.formInstance.update({
                where: { id: request.formInstanceId },
                data: { userId: S.admin },
            });
            const held = await requireCampaignById(ctx(), campaignId);
            expect(held.requests).toEqual([
                expect.objectContaining({
                    officer: { id: S.admin, name: "Ana Admin" },
                    auditedBy: null,
                    status: "WithOfficer",
                }),
            ]);
            expect(held.counts).toMatchObject({ WithOfficer: 1, Unsent: 0 });

            const auditId = await seedI3Audit(db, request.id, {
                answers: { held: {}, missing: {}, extras: [], comments: "" },
                submittedAt: new Date(),
            });
            await db.i3Audit.update({ where: { id: auditId }, data: { auditor: "Officer" } });
            expect((await requireCampaignById(ctx(), campaignId)).requests).toEqual([
                expect.objectContaining({ auditId, auditedBy: "Officer", status: "Editing" }),
            ]);
        });
    });

    describe("listAddableMembers", () => {
        it("lists the D4H team's members not in the campaign, and withdrawn ones", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await db.i3AuditRequest.delete({ where: { id: ids[44] } });
            await db.i3AuditRequest.update({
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
        const logOf = async (id: I3AuditRequestId) =>
            (await db.logEntry.findMany({ where: { objectId: id } })).map(
                ({ action, description }) => `${action}: ${description}`,
            );

        it("deletes a member never sent theirs, and their form instance, logging one entry", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const { formInstanceId } = await db.i3AuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
            });

            expect(await removeRequest(ctx(), ids[42])).toEqual({
                campaignId,
                outcome: "Removed",
            });

            expect(await db.i3AuditRequest.findUnique({ where: { id: ids[42] } })).toBeNull();
            expect(await db.formInstance.findUnique({ where: { id: formInstanceId } })).toBeNull();
            expect(await requestsOf(campaignId)).toHaveLength(3);
            expect(await db.logEntry.findMany({ where: { objectId: ids[42] } })).toEqual([
                expect.objectContaining({
                    action: "Delete",
                    objectType: "I3AuditRequest",
                    description: "Audit for Johnny Smith removed",
                    batchId: null,
                }),
            ]);
        });

        /** Withdraws `requestId`, keeping its request and form instance, logging one entry. */
        async function expectWithdrawn(campaignId: I3AuditCampaignId, requestId: I3AuditRequestId) {
            const before = await db.logEntry.count({ where: { objectId: requestId } });

            expect(await removeRequest(ctx(), requestId)).toEqual({
                campaignId,
                outcome: "Withdrawn",
            });

            const after = await db.i3AuditRequest.findUniqueOrThrow({
                where: { id: requestId },
                include: { formInstance: true },
            });
            expect(after).toMatchObject({ tokenHash: null, expiresAt: null });
            expect(after.withdrawnAt).not.toBeNull();
            const entries = await logOf(requestId);
            expect(entries).toHaveLength(before + 1);
            expect(entries.at(-1)).toMatch(/^Update: Audit withdrawn from /);
        }

        it("withdraws a member who was sent theirs", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());

            await expectWithdrawn(campaignId, ids[42]);
        });

        it("withdraws a member with a Pending link that may have gone out", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await db.i3AuditRequest.update({
                where: { id: ids[42] },
                data: { tokenHash: "pending-hash", deliveryStatus: "Pending" },
            });

            await expectWithdrawn(campaignId, ids[42]);
        });

        it("withdraws a member with a submitted audit", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await seedI3Audit(db, ids[42], {
                answers: { held: {}, missing: {}, extras: [], comments: "" },
                submittedAt: new Date(),
            });

            await expectWithdrawn(campaignId, ids[42]);
        });

        it("withdraws a member an officer holds", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await claimRequest(ctx(), ids[42]);

            await expectWithdrawn(campaignId, ids[42]);
        });

        it("withdraws a member whose form an officer saved, then handed back by a failed resend", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await claimRequest(ctx(), ids[44]);
            await saveRequestForm(ctx(), {
                requestId: ids[44],
                formData: { held: {}, missing: {}, extras: [], comments: "Checked in the store" },
                version: await firstSaveVersion(db, { i3AuditRequest: { id: ids[44] } }),
            });
            await resendRequest(ctx(), ids[44], makeDeps(["kim@example.com"]));
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({
                    where: { id: ids[44] },
                    include: { formInstance: true },
                }),
            ).toMatchObject({
                sentAt: null,
                tokenHash: null,
                deliveryStatus: "Failed",
                formInstance: { userId: null },
            });

            await expectWithdrawn(campaignId, ids[44]);
        });

        it("withdraws a member sent theirs after the first read, as the lock shows", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            // The send's Pending write lands after this remove has read John.
            const findFirst = db.i3AuditRequest.findFirst.bind(db.i3AuditRequest);
            const spy = vi.spyOn(db.i3AuditRequest, "findFirst").mockImplementationOnce((async (
                args: Parameters<typeof findFirst>[0],
            ) => {
                const found = await findFirst(args);
                await db.i3AuditRequest.update({
                    where: { id: ids[42] },
                    data: { tokenHash: "pending-hash", deliveryStatus: "Pending" },
                });
                return found;
            }) as unknown as typeof findFirst);
            try {
                await expectWithdrawn(campaignId, ids[42]);
            } finally {
                spy.mockRestore();
            }
        });

        it("refuses a member already withdrawn, logging nothing more", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await removeRequest(ctx(), ids[42]);
            const entries = await logOf(ids[42]);

            await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
            expect(await logOf(ids[42])).toEqual(entries);
        });
    });

    describe("withdrawing a member", () => {
        it("kills the link at once, keeps the answers, and counts the member as Withdrawn", async () => {
            const issued: string[] = [];
            const deps = makeDeps();
            deps.createLinkToken.mockImplementation(() => {
                const link = createLinkToken();
                issued.push(link.token);
                return link;
            });
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, deps);
            // John is sent first.
            const link = { slug: "acme", token: issued[0]! };
            expect(await getI3AuditByToken({ prisma: db }, link)).toMatchObject({ state: "ok" });
            const before = await db.i3AuditRequest.findUniqueOrThrow({
                where: { id: ids[42] },
                include: { formInstance: true },
            });

            expect(await removeRequest(ctx(), ids[42])).toEqual({
                campaignId,
                outcome: "Withdrawn",
            });

            expect(await getI3AuditByToken({ prisma: db }, link)).toEqual({
                state: "not-found",
            });
            const after = await db.i3AuditRequest.findUniqueOrThrow({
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

        it("refuses a member withdrawn meanwhile, logging the withdraw once", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await removeRequest(ctx(), ids[42]);
            // This withdraw read John before the other one landed.
            const findFirst = db.i3AuditRequest.findFirst.bind(db.i3AuditRequest);
            const spy = vi
                .spyOn(db.i3AuditRequest, "findFirst")
                .mockImplementationOnce(((args: Parameters<typeof findFirst>[0]) =>
                    findFirst(args).then((request) =>
                        request ? { ...request, withdrawnAt: null } : request,
                    )) as unknown as typeof findFirst);
            try {
                await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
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
            const { campaignId, ids } = await campaignWithMembers();
            const deps = makeDeps();
            // Kim is withdrawn while John's email goes.
            deps.sendEmail.mockImplementationOnce(async () => {
                await db.i3AuditRequest.update({
                    where: { id: ids[44] },
                    data: { withdrawnAt: new Date() },
                });
                return { ok: true as const };
            });

            const result = await sendCampaign(ctx(), { accessToken, campaignId }, deps);

            expect(result).toMatchObject({ sent: 1, failed: 0 });
            expect(deps.sendEmail).toHaveBeenCalledTimes(1);
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
            ).toMatchObject({ tokenHash: null, deliveryStatus: "Pending" });
        });
    });

    it("stops a send in progress from emailing a member an officer takes over meanwhile", async () => {
        const { campaignId, ids } = await campaignWithMembers();
        const deps = makeDeps();
        // An officer takes over Kim's audit while John's email goes.
        deps.sendEmail.mockImplementationOnce(async () => {
            await claimRequest(ctx(), ids[44]);
            return { ok: true as const };
        });

        const result = await sendCampaign(ctx(), { accessToken, campaignId }, deps);

        expect(result).toMatchObject({ sent: 1, failed: 0, inactive: 0 });
        expect(deps.sendEmail).toHaveBeenCalledTimes(1);
        const { requests } = await requireCampaignById(ctx(), campaignId);
        expect(requests.find(({ id }) => id === ids[44])).toMatchObject({
            officer: { id: S.admin },
            expiresAt: null,
            status: "WithOfficer",
        });
    });

    describe("archive, restore, delete, recover", () => {
        async function sentCampaign() {
            const { campaignId } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            return campaignId;
        }

        const statusOfCampaign = async (campaignId: I3AuditCampaignId) =>
            (await db.i3AuditCampaign.findUniqueOrThrow({ where: { id: campaignId } })).status;

        const entriesOf = (campaignId: I3AuditCampaignId, action: string) =>
            db.logEntry.findMany({
                where: { objectId: campaignId, objectType: "I3AuditCampaign", action },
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

        it("archives and deletes a campaign never sent", async () => {
            const { campaignId: archivedId } = await campaignWithMembers();
            const { campaignId: deletedId } = await campaignWithMembers();

            expect(await archiveCampaign(ctx(), archivedId)).toEqual({ campaignId: archivedId });
            expect(await deleteCampaign(ctx(), deletedId)).toEqual({ campaignId: deletedId });

            expect(await statusOfCampaign(archivedId)).toBe("Archived");
            expect(await statusOfCampaign(deletedId)).toBe("Deleted");
            expect(await requestsOf(deletedId)).toHaveLength(4);
        });

        it("refuses to archive a campaign already archived", async () => {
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

        it("refuses to delete a campaign already deleted", async () => {
            const campaignId = await sentCampaign();
            await deleteCampaign(ctx(), campaignId);
            await expect(deleteCampaign(ctx(), campaignId)).rejects.toBeInstanceOf(ValidationError);
        });

        describe("a campaign with a submitted audit", () => {
            const submitAudit = async (campaignId: I3AuditCampaignId, withdrawn = false) => {
                const [request] = await requestsOf(campaignId);
                if (withdrawn) {
                    await withdraw(request.id);
                }
                await seedI3Audit(db, request.id, {
                    answers: { held: {}, missing: {}, extras: [], comments: "" },
                    submittedAt: new Date(),
                });
            };

            async function expectDeleteRefused(campaignId: I3AuditCampaignId) {
                const error = await deleteCampaign(ctx(), campaignId).catch(
                    (caught: unknown) => caught,
                );
                expect(error).toBeInstanceOf(ValidationError);
                expect((error as Error).message).toMatch(
                    /has submitted audits, so it can't be deleted\. Archive it instead\.$/,
                );
                expect(await statusOfCampaign(campaignId)).toBe("Active");
                expect(await entriesOf(campaignId, "Delete")).toHaveLength(0);
            }

            it("can't be deleted, even when its only audit is a withdrawn member's", async () => {
                for (const withdrawn of [false, true]) {
                    const campaignId = await sentCampaign();
                    await submitAudit(campaignId, withdrawn);
                    await expectDeleteRefused(campaignId);
                }
            });

            it("can't be deleted when the submit lands after the first check", async () => {
                const campaignId = await sentCampaign();
                const count = db.i3Audit.count.bind(db.i3Audit);
                const spy = vi.spyOn(db.i3Audit, "count").mockImplementationOnce((async (
                    args: Parameters<typeof count>[0],
                ) => {
                    const found = await count(args);
                    await submitAudit(campaignId);
                    return found;
                }) as unknown as typeof count);
                try {
                    await expectDeleteRefused(campaignId);
                } finally {
                    spy.mockRestore();
                }
            });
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
            const findFirst = db.i3AuditCampaign.findFirst.bind(db.i3AuditCampaign);
            const spy = vi
                .spyOn(db.i3AuditCampaign, "findFirst")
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

    describe("updateCampaign", () => {
        const nameOf = async (campaignId: I3AuditCampaignId) =>
            (await db.i3AuditCampaign.findUniqueOrThrow({ where: { id: campaignId } })).name;

        /** The changes each rename logged (other updates, such as a send, log none). */
        const renamesOf = async (campaignId: I3AuditCampaignId) => {
            const entries = await db.logEntry.findMany({
                where: { objectId: campaignId, objectType: "I3AuditCampaign", action: "Update" },
            });
            return entries
                .map((entry) => entry.changes)
                .filter((changes) => Array.isArray(changes) && changes.length > 0);
        };

        it("renames a campaign never sent and one sent, logging the old and new name", async () => {
            const { campaignId: unsentId } = await campaignWithMembers();
            const { campaignId: sentId } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId: sentId }, makeDeps());

            for (const campaignId of [unsentId, sentId]) {
                const prev = await nameOf(campaignId);

                expect(await updateCampaign(ctx(), campaignId, { name: "Renamed" })).toEqual({
                    campaignId,
                });

                expect(await nameOf(campaignId)).toBe("Renamed");
                expect(await renamesOf(campaignId)).toEqual([
                    [{ type: "obj_mod", path: ["name"], prev, curr: "Renamed" }],
                ]);
            }
        });

        it("writes nothing for the name it already has", async () => {
            const { campaignId } = await campaignWithMembers();

            await updateCampaign(ctx(), campaignId, { name: await nameOf(campaignId) });

            expect(await renamesOf(campaignId)).toEqual([]);
        });

        it("refuses an Archived or a Deleted campaign, changing nothing", async () => {
            for (const status of ["Archived", "Deleted"] as const) {
                const { campaignId } = await campaignWithMembers();
                await db.i3AuditCampaign.update({ where: { id: campaignId }, data: { status } });
                const name = await nameOf(campaignId);

                await expect(
                    updateCampaign(ctx(), campaignId, { name: "Renamed" }),
                ).rejects.toBeInstanceOf(ValidationError);

                expect(await nameOf(campaignId)).toBe(name);
            }
        });

        it("refuses a campaign archived meanwhile, logging nothing", async () => {
            const { campaignId } = await campaignWithMembers();
            const name = await nameOf(campaignId);
            // Archived between the rename's read and its write.
            const findFirst = db.i3AuditCampaign.findFirst.bind(db.i3AuditCampaign);
            const spy = vi.spyOn(db.i3AuditCampaign, "findFirst").mockImplementationOnce(((
                args: Parameters<typeof findFirst>[0],
            ) =>
                findFirst(args).then(async (campaign) => {
                    await db.i3AuditCampaign.update({
                        where: { id: campaignId },
                        data: { status: "Archived" },
                    });
                    return campaign;
                })) as unknown as typeof findFirst);
            try {
                await expect(
                    updateCampaign(ctx(), campaignId, { name: "Renamed" }),
                ).rejects.toBeInstanceOf(ConflictError);
            } finally {
                spy.mockRestore();
            }
            expect(await nameOf(campaignId)).toBe(name);
            expect(await renamesOf(campaignId)).toEqual([]);
        });
    });

    describe("read-only unless Active", () => {
        /** A sent campaign, archived, and its requests' ids. */
        async function archivedCampaign() {
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await archiveCampaign(ctx(), campaignId);
            return { campaignId, ids };
        }

        /** A campaign never sent, set straight to `status`. */
        async function inactiveUnsent(status: "Archived" | "Deleted" = "Archived") {
            const { campaignId, ids } = await campaignWithMembers();
            await db.i3AuditCampaign.update({ where: { id: campaignId }, data: { status } });
            return { campaignId, ids };
        }

        /** The next request read sees its campaign as still Active, as one made before an archive. */
        function readCampaignAsActive() {
            type Read = { campaign: { status: string } } | null;
            const findFirst = db.i3AuditRequest.findFirst.bind(db.i3AuditRequest);
            return vi.spyOn(db.i3AuditRequest, "findFirst").mockImplementationOnce(((
                args: Parameters<typeof findFirst>[0],
            ) =>
                findFirst(args).then((found) => {
                    const request = found as unknown as Read;
                    return request
                        ? { ...request, campaign: { ...request.campaign, status: "Active" } }
                        : request;
                })) as unknown as typeof findFirst);
        }

        it("refuses to send an archived or deleted campaign, claiming nothing and emailing nobody", async () => {
            for (const status of ["Archived", "Deleted"] as const) {
                const { campaignId } = await inactiveUnsent(status);
                const deps = makeDeps();

                await expect(
                    sendCampaign(ctx(), { accessToken, campaignId }, deps),
                ).rejects.toBeInstanceOf(ValidationError);

                expect(deps.sendEmail).not.toHaveBeenCalled();
                expect(
                    (await requestsOf(campaignId)).map((request) => request.deliveryStatus),
                ).toEqual(["Unsent", "Unsent", "Unsent", "NoEmail"]);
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
            const { campaignId, ids } = await campaignWithMembers();
            await sendCampaign(ctx(), { accessToken, campaignId }, makeDeps());
            await withdraw(ids[44]);
            await archiveCampaign(ctx(), campaignId);
            const deps = makeDeps();

            for (const d4hMemberIds of [[46], [44]]) {
                await expect(
                    addMembers(ctx(), { accessToken, campaignId, d4hMemberIds }),
                ).rejects.toBeInstanceOf(ValidationError);
            }
            expect(deps.sendEmail).not.toHaveBeenCalled();
            const requests = await requestsOf(campaignId);
            expect(requests).toHaveLength(4);
            expect(requests.find((r) => r.id === ids[44])!.withdrawnAt).not.toBeNull();
        });

        it("refuses to remove a member from an archived campaign", async () => {
            const { campaignId, ids } = await inactiveUnsent();

            await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
            expect(await requestsOf(campaignId)).toHaveLength(4);
        });

        it("refuses to remove a member sent theirs from an archived campaign", async () => {
            const { ids } = await archivedCampaign();

            await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ValidationError);
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({ withdrawnAt: null });
        });

        it("refuses a withdraw whose campaign was archived meanwhile, as a conflict", async () => {
            const { ids } = await archivedCampaign();
            // This withdraw read the campaign before the archive landed.
            const spy = readCampaignAsActive();
            try {
                await expect(removeRequest(ctx(), ids[42])).rejects.toBeInstanceOf(ConflictError);
            } finally {
                spy.mockRestore();
            }
            expect(
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({ withdrawnAt: null });
            expect(
                await db.logEntry.count({
                    where: { objectId: ids[42], description: { contains: "withdrawn" } },
                }),
            ).toBe(0);
        });

        it("refuses a resend whose campaign was archived meanwhile, as a conflict, not a withdrawal", async () => {
            const { ids } = await archivedCampaign();
            const before = await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[42] } });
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
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[42] } }),
            ).toMatchObject({ tokenHash: before.tokenHash, deliveryStatus: "Sent" });
        });

        it("stops a send in progress once the campaign is archived", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const deps = makeDeps();
            // The campaign is archived while John's email goes.
            deps.sendEmail.mockImplementationOnce(async () => {
                await db.i3AuditCampaign.update({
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
                await db.i3AuditRequest.findUniqueOrThrow({ where: { id: ids[44] } }),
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
                        "Audit not sent to Kim Tan (kim@example.com): the campaign was archived or deleted",
                }),
            ]);
        });

        it("marks every request a stopped send didn't reach Failed, and counts them inactive", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const deps = makeDeps();
            // Archived just before the first link is written: nobody is sent one.
            const updateMany = db.i3AuditRequest.updateMany.bind(db.i3AuditRequest);
            type UpdateManyArgs = Parameters<typeof updateMany>[0];
            const spy = vi.spyOn(db.i3AuditRequest, "updateMany").mockImplementation((async (
                args: UpdateManyArgs,
            ) => {
                if (args.data.tokenHash) {
                    await db.i3AuditCampaign.update({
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
                expect(await db.i3AuditRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({
                    tokenHash: null,
                    deliveryStatus: "Failed",
                });
            }
        });

        it("lets a member a stopped send didn't reach be sent theirs once restored", async () => {
            const { campaignId, ids } = await campaignWithMembers();
            const deps = makeDeps();
            deps.sendEmail.mockImplementationOnce(async () => {
                await db.i3AuditCampaign.update({
                    where: { id: campaignId },
                    data: { status: "Archived" },
                });
                return { ok: true as const };
            });
            await sendCampaign(ctx(), { accessToken, campaignId }, deps);
            await restoreCampaign(ctx(), campaignId);
            expect(await requireCampaignById(ctx(), campaignId)).toMatchObject({
                toSend: 1,
                toSendNoEmail: 2,
            });

            const resend = makeDeps();
            await sendCampaign(ctx(), { accessToken, campaignId }, resend);
            expect(resend.sendEmail.mock.calls.map(([args]) => args.to)).toEqual([
                "kim@example.com",
            ]);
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
            expect(await removeRequest(ctx(), ids[44])).toEqual({
                campaignId,
                outcome: "Withdrawn",
            });
        });
    });
});

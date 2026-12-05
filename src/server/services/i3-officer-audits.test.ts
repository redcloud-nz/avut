/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { addDays } from "date-fns";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { EMPTY_ANSWER } from "@/lib/i3-audit-validate";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditRequestId,
    I3AuditSessionId,
    type I3AuditAnswersVersion,
    type I3AuditHeldItem,
    type I3AuditResponseData,
    type I3AuditSaveVersion,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { getD4HTeamMembers } from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems } from "@/server/d4h-api/equipment";
import { listFitsForD4HTeam } from "@/server/services/i3-templates";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { firstSaveVersion, item, seedI3Audit, TEAM_ID } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import {
    claimRequest,
    discardDraft,
    getRequestForm,
    listDrafts,
    requireDraftById,
    saveDraft,
    saveRequestForm,
    startDraft,
    submitDraft,
    submitRequestForm,
} from "./i3-officer-audits";

// D4H, which only starting a standalone audit reads.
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
    getD4HTokenMetadata: vi.fn(async () => ({ d4HTeams: [{ id: TEAM_ID }] })),
    getD4HTeamMembers: vi.fn(async () => [
        { id: 42, name: "John Smith" },
        { id: 43, name: "Kim Tan" },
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

const helmet: I3AuditTemplate = {
    id: "helmet",
    category: "PPE",
    name: "Helmet",
    variants: [],
    requireSN: false,
    sized: false,
    sizeOptions: [],
};

const heldHelmet: I3AuditHeldItem = {
    id: "1001",
    templateId: helmet.id,
    description: "Petzl Vertex",
    serial: null,
    variantId: null,
    problems: [],
};

const unanswered: I3AuditResponseData = { held: {}, missing: {}, extras: [], comments: "" };

/** What the member had answered before any officer. */
const membersAnswers: I3AuditResponseData = { ...unanswered, comments: "From the member" };

const complete: I3AuditResponseData = {
    ...unanswered,
    held: { [heldHelmet.id]: { ...EMPTY_ANSWER, has: "yes" } },
    comments: "Checked in the store",
};

type Ctx = ReturnType<typeof createOrganizationMockContext>;

/** One officer's form, as `savedAt` had it, and the calls that write it. */
type OpenForm = {
    savedAt: Date;
    /** Complete answers. */
    answers: I3AuditResponseData;
    save: (answers: I3AuditResponseData, version: I3AuditSaveVersion) => Promise<unknown>;
    submit: (answers: I3AuditResponseData, version: I3AuditSaveVersion) => Promise<unknown>;
    read: () => Promise<{ answers: I3AuditResponseData; version: I3AuditAnswersVersion }>;
    /** Everything a save or submit could write. */
    readAll: () => Promise<unknown>;
};

/** Which versions of a form's answers a save or submit may follow, for both kinds of form. */
function describeVersions(open: () => Promise<OpenForm>) {
    describe("a form open in two places", () => {
        /** So the next write's `updatedAt` is later. */
        const tick = () => new Promise((resolve) => setTimeout(resolve, 2));
        const session = (savedAt: Date) => {
            const sessionId = I3AuditSessionId.create();
            return (number: number): I3AuditSaveVersion => ({
                savedAt,
                save: { sessionId, number },
            });
        };
        const commented = (form: OpenForm, comments: string) => ({ ...form.answers, comments });

        it("refuses a stale save and a stale submit, writing nothing", async () => {
            const form = await open();
            const [phone, laptop] = [session(form.savedAt), session(form.savedAt)];
            await tick();
            // The phone's own save doesn't let it past the laptop's.
            const saved = (await form.save(form.answers, phone(1))) as I3AuditSaveVersion;
            await tick();
            await form.save(commented(form, "laptop"), {
                ...laptop(1),
                savedAt: saved.savedAt,
            });
            const before = await form.readAll();

            for (const write of [form.save, form.submit]) {
                for (const stale of [phone(2), session(form.savedAt)(1)]) {
                    await expect(write(commented(form, "stale"), stale)).rejects.toThrow(
                        new ConflictError("This audit was changed somewhere else."),
                    );
                }
            }
            expect(await form.readAll()).toEqual(before);
        });

        it("takes every save from one form, whatever order they land in, then its submit", async () => {
            const form = await open();
            const version = session(form.savedAt);
            await tick();

            // None waits for another's response, so all are based on the version it opened with.
            await form.save(commented(form, "second"), version(2));
            await form.save(commented(form, "first"), version(1));
            expect(await form.read()).toMatchObject({
                answers: { comments: "second" },
                version: { save: version(2).save },
            });
            const saved = await form.save(commented(form, "third"), version(3));
            expect(await form.read()).toMatchObject({
                answers: { comments: "third" },
                version: saved,
            });

            await expect(form.submit(form.answers, version(4))).resolves.toBeDefined();
        });
    });
}

describe("officer audits of a campaign's members", () => {
    const S = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        ana: UserId.create(),
        bo: UserId.create(),
        team: TeamId.create(),
        bundle: I3BundleId.create(),
    };
    const db = createMockPrisma();
    let seeded = 0;

    const ctxOf = (id: UserId, organizationId = S.org) =>
        createOrganizationMockContext({ organizationId, user: { id }, prisma: db });
    const ana = () => ctxOf(S.ana);
    const bo = () => ctxOf(S.bo);

    beforeAll(async () => {
        for (const id of [S.org, S.otherOrg]) {
            await db.organization.create({
                data: { id, name: "Acme", slug: id, createdAt: new Date() },
            });
        }
        for (const [id, name] of [
            [S.ana, "Ana Officer"],
            [S.bo, "Bo Officer"],
        ] as const) {
            await db.user.create({ data: { id, name, email: `${id}@example.com` } });
        }
        await db.team.create({ data: { id: S.team, organizationId: S.org, name: "Rescue" } });
        await db.i3Bundle.create({
            data: { id: S.bundle, organizationId: S.org, name: "Responder", description: "" },
        });
    });

    /** A member of their own sent campaign, with a live link, who has saved some answers. */
    async function seedRequest({
        sentAt = new Date(),
        openedAt = null,
        linkExpiresAt = addDays(new Date(), 14),
    }: { sentAt?: Date | null; openedAt?: Date | null; linkExpiresAt?: Date } = {}) {
        seeded++;
        const campaignId = I3AuditCampaignId.create();
        const requestId = I3AuditRequestId.create();
        const formInstanceId = FormInstanceId.create();
        await db.i3AuditCampaign.create({
            data: {
                id: campaignId,
                organizationId: S.org,
                name: "Winter",
                teamId: S.team,
                d4hTeamId: TEAM_ID,
                d4hTeamName: "Rescue Team",
                bundleId: S.bundle,
                templates: [helmet],
                sentAt,
            },
        });
        await db.formInstance.create({
            data: {
                id: formInstanceId,
                formKey: "d4h-i3-audit",
                organizationId: S.org,
                userId: null,
                formData: membersAnswers,
                formStatus: "Draft",
            },
        });
        await db.i3AuditRequest.create({
            data: {
                id: requestId,
                organizationId: S.org,
                campaignId,
                d4hMemberId: 1000 + seeded,
                memberName: "John Smith",
                heldItems: [heldHelmet],
                tokenHash: `hash-${seeded}`,
                expiresAt: linkExpiresAt,
                deliveryStatus: "Sent",
                openedAt,
                formInstanceId,
            },
        });
        return { campaignId, requestId, formInstanceId };
    }

    const readRequest = (id: I3AuditRequestId) =>
        db.i3AuditRequest.findUniqueOrThrow({
            where: { id },
            include: { formInstance: true, audit: true },
        });

    /** What the log says about a request, its audit's entries included, oldest first. */
    const logOf = async (id: I3AuditRequestId) => {
        const entries = await db.logEntry.findMany({
            where: { objects: { some: { objectId: id } } },
            orderBy: { sequence: "asc" },
        });
        return entries.map((entry) => `${entry.action} ${entry.objectType}: ${entry.description}`);
    };

    const archive = (id: I3AuditCampaignId) =>
        db.i3AuditCampaign.update({ where: { id }, data: { status: "Archived" } });
    const withdraw = (id: I3AuditRequestId) =>
        db.i3AuditRequest.update({ where: { id }, data: { withdrawnAt: new Date() } });

    /** Run `call` with `meanwhile` landing after its first read of the request. */
    async function racing(call: () => Promise<unknown>, meanwhile: () => Promise<unknown>) {
        const findFirst = db.i3AuditRequest.findFirst.bind(db.i3AuditRequest);
        const spy = vi.spyOn(db.i3AuditRequest, "findFirst").mockImplementationOnce((async (
            args: Parameters<typeof findFirst>[0],
        ) => {
            const found = await findFirst(args);
            await meanwhile();
            return found;
        }) as unknown as typeof findFirst);
        try {
            return await call().catch((caught: unknown) => caught);
        } finally {
            spy.mockRestore();
        }
    }

    /** Save or submit as a form that's up to date does. */
    const upToDate =
        <T>(write: (ctx: Ctx, args: Parameters<typeof saveRequestForm>[1]) => Promise<T>) =>
        async (ctx: Ctx, args: Omit<Parameters<typeof saveRequestForm>[1], "version">) =>
            write(ctx, {
                ...args,
                version: await firstSaveVersion(db, { i3AuditRequest: { id: args.requestId } }),
            });
    const save = upToDate(saveRequestForm);
    const submit = upToDate(submitRequestForm);

    it("refuses every call for another organization's request", async () => {
        const { requestId } = await seedRequest();
        const away = ctxOf(S.ana, S.otherOrg);
        for (const call of [
            () => getRequestForm(away, requestId),
            () => claimRequest(away, requestId),
            () => save(away, { requestId, formData: complete }),
            () => submit(away, { requestId, formData: complete }),
        ]) {
            await expect(call()).rejects.toBeInstanceOf(NotFoundError);
        }
    });

    it("reads a member's form", async () => {
        const { requestId, campaignId } = await seedRequest();

        const form = await getRequestForm(ana(), requestId);

        expect(form).toEqual({
            campaign: {
                id: campaignId,
                name: "Winter",
                status: "Active",
                auditor: "Member",
                sentAt: expect.any(Date),
                teamId: S.team,
                d4hTeamName: "Rescue Team",
            },
            memberName: "John Smith",
            withdrawnAt: null,
            bundleName: "Responder",
            templates: [helmet],
            heldItems: [heldHelmet],
            answers: membersAnswers,
            version: { savedAt: expect.any(Date), save: null },
            formStatus: "Draft",
            officer: null,
            hasLiveLink: true,
            audit: null,
        });
    });

    describe("claimRequest", () => {
        it("takes the form over with its answers, ending the link, and leaves openedAt alone", async () => {
            const openedAt = new Date("2026-11-20T09:00:00Z");
            for (const opened of [openedAt, null]) {
                const { requestId } = await seedRequest({ openedAt: opened });

                const form = await claimRequest(ana(), requestId);

                expect(form).toEqual(await getRequestForm(ana(), requestId));
                expect(form).toMatchObject({
                    officer: { id: S.ana, name: "Ana Officer" },
                    answers: membersAnswers,
                    hasLiveLink: false,
                });
                expect(await readRequest(requestId)).toMatchObject({
                    tokenHash: null,
                    expiresAt: null,
                    openedAt: opened,
                    formInstance: { userId: S.ana, formStatus: "Draft" },
                });
                expect(await logOf(requestId)).toEqual([
                    "Update I3AuditRequest: Audit for John Smith taken over",
                ]);
            }
        });

        it("is logged as started when there's no live link to end, and once per holder", async () => {
            const { requestId } = await seedRequest({ linkExpiresAt: new Date(0) });

            await claimRequest(ana(), requestId);
            await claimRequest(ana(), requestId);

            expect(await logOf(requestId)).toEqual([
                "Update I3AuditRequest: Audit for John Smith started",
            ]);
        });

        it("takes the form of a member who was never sent theirs", async () => {
            const { requestId } = await seedRequest({ sentAt: null });
            await db.i3AuditRequest.update({
                where: { id: requestId },
                data: { deliveryStatus: "Unsent", tokenHash: null, expiresAt: null },
            });

            const form = await claimRequest(ana(), requestId);

            expect(form).toMatchObject({
                officer: { id: S.ana, name: "Ana Officer" },
                answers: membersAnswers,
                hasLiveLink: false,
            });
            expect(await logOf(requestId)).toEqual([
                "Update I3AuditRequest: Audit for John Smith started",
            ]);
        });

        it("refuses an inactive campaign's member, and a withdrawn one", async () => {
            const archived = await seedRequest();
            await archive(archived.campaignId);
            const withdrawn = await seedRequest();
            await withdraw(withdrawn.requestId);

            for (const { requestId } of [archived, withdrawn]) {
                await expect(claimRequest(ana(), requestId)).rejects.toBeInstanceOf(
                    ValidationError,
                );
                expect((await readRequest(requestId)).formInstance.userId).toBeNull();
                expect((await readRequest(requestId)).tokenHash).not.toBeNull();
                expect(await logOf(requestId)).toEqual([]);
            }
        });

        it("refuses a member's own audit, even while they change it", async () => {
            for (const formStatus of ["Submitted", "Draft"]) {
                const { requestId, formInstanceId } = await seedRequest();
                await seedI3Audit(db, requestId, { answers: complete, submittedAt: new Date() });
                await db.formInstance.update({
                    where: { id: formInstanceId },
                    data: { formStatus },
                });

                await expect(claimRequest(ana(), requestId)).rejects.toBeInstanceOf(
                    ValidationError,
                );
                expect(await readRequest(requestId)).toMatchObject({
                    tokenHash: expect.any(String),
                    formInstance: { userId: null, formStatus },
                });
            }
        });

        it("refuses when an archive, a withdraw or the member's submit lands after its first read", async () => {
            const archived = await seedRequest();
            expect(
                await racing(
                    () => claimRequest(ana(), archived.requestId),
                    () => archive(archived.campaignId),
                ),
            ).toBeInstanceOf(ConflictError);

            const withdrawn = await seedRequest();
            expect(
                await racing(
                    () => claimRequest(ana(), withdrawn.requestId),
                    () => withdraw(withdrawn.requestId),
                ),
            ).toBeInstanceOf(ValidationError);

            const submitted = await seedRequest();
            expect(
                await racing(
                    () => claimRequest(ana(), submitted.requestId),
                    () =>
                        seedI3Audit(db, submitted.requestId, {
                            answers: complete,
                            submittedAt: new Date(),
                        }),
                ),
            ).toBeInstanceOf(ValidationError);

            for (const { requestId } of [archived, withdrawn, submitted]) {
                expect((await readRequest(requestId)).formInstance.userId).toBeNull();
            }
        });
    });

    describe("saveRequestForm", () => {
        it("saves the holder's answers, without logging or stamping openedAt", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);

            await save(ana(), { requestId, formData: complete });

            expect(await readRequest(requestId)).toMatchObject({
                openedAt: null,
                formInstance: { formData: complete, formStatus: "Draft" },
            });
            expect(await logOf(requestId)).toHaveLength(1);
        });

        it("refuses the first officer once a second claims the form, who gets their answers", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);
            await save(ana(), { requestId, formData: complete });

            expect(await claimRequest(bo(), requestId)).toMatchObject({
                officer: { id: S.bo },
                answers: complete,
            });

            const late = { requestId, formData: unanswered };
            await expect(save(ana(), late)).rejects.toBeInstanceOf(ConflictError);
            await expect(submit(ana(), late)).rejects.toBeInstanceOf(ConflictError);
            expect((await readRequest(requestId)).formInstance.formData).toMatchObject(complete);
        });

        it("only takes the form from the officer the caller was told has it", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId, null);
            const before = await readRequest(requestId);

            await expect(claimRequest(bo(), requestId, null)).rejects.toBeInstanceOf(ConflictError);
            expect(await readRequest(requestId)).toEqual(before);

            expect(await claimRequest(bo(), requestId, S.ana)).toMatchObject({
                officer: { id: S.bo },
            });
            expect((await logOf(requestId)).at(-1)).toContain("taken over");
        });
    });

    describe("submitRequestForm", () => {
        it("records the officer's audit, leaves openedAt alone, and logs it against the audit", async () => {
            const { requestId, campaignId } = await seedRequest();
            await claimRequest(ana(), requestId);

            const result = await submit(ana(), { requestId, formData: complete });

            const after = await readRequest(requestId);
            expect(result).toEqual({ auditId: after.audit!.id, campaignId });
            expect(after).toMatchObject({
                openedAt: null,
                formInstance: { formStatus: "Submitted", formData: complete },
                audit: { auditor: "Officer", recordedById: S.ana, answers: complete, campaignId },
            });
            expect((await logOf(requestId)).at(-1)).toBe(
                "Create I3Audit: Audit submitted for John Smith (Rescue Team)",
            );
        });

        it("updates the same audit when another officer changes the answers", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);
            const { auditId } = await submit(ana(), { requestId, formData: complete });

            expect(await claimRequest(bo(), requestId)).toMatchObject({
                formStatus: "Draft",
                answers: complete,
                audit: { id: auditId, auditor: "Officer" },
            });
            const changed = { ...complete, comments: "Found a second one" };
            expect(await submit(bo(), { requestId, formData: changed })).toMatchObject({
                auditId,
            });

            expect(await db.i3Audit.findMany({ where: { requestId } })).toEqual([
                expect.objectContaining({ id: auditId, recordedById: S.bo, answers: changed }),
            ]);
            expect((await logOf(requestId)).at(-1)).toBe(
                "Update I3Audit: Audit submitted for John Smith (Rescue Team)",
            );
        });

        it("refuses incomplete answers", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);

            await expect(submit(ana(), { requestId, formData: unanswered })).rejects.toBeInstanceOf(
                ValidationError,
            );
            expect((await readRequest(requestId)).audit).toBeNull();
        });

        it("refuses when another officer claims the form after it's read", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);

            const error = await racing(
                () => submit(ana(), { requestId, formData: complete }),
                () => claimRequest(bo(), requestId),
            );

            expect(error).toBeInstanceOf(ConflictError);
            expect(await readRequest(requestId)).toMatchObject({
                audit: null,
                formInstance: { userId: S.bo, formStatus: "Draft", formData: membersAnswers },
            });
        });
    });

    describeVersions(async () => {
        const { requestId } = await seedRequest();
        const { version } = await claimRequest(ana(), requestId);
        return {
            savedAt: version.savedAt,
            answers: complete,
            save: (formData, version) => saveRequestForm(ana(), { requestId, formData, version }),
            submit: (formData, version) =>
                submitRequestForm(ana(), { requestId, formData, version }),
            read: () => getRequestForm(ana(), requestId),
            readAll: async () => [await readRequest(requestId), await logOf(requestId)],
        };
    });

    describe.each([
        ["save", save],
        ["submit", submit],
    ] as const)("a %s is refused, writing nothing,", (_, write) => {
        it.each([
            ["for a form the caller hasn't claimed", false, null],
            ["once the member is withdrawn", true, withdraw],
            [
                "once the campaign is archived",
                true,
                async (id: I3AuditRequestId) =>
                    archive(I3AuditCampaignId.schema.parse((await readRequest(id)).campaignId)),
            ],
            [
                "once the form is submitted",
                true,
                (id: I3AuditRequestId) => submit(ana(), { requestId: id, formData: complete }),
            ],
        ] as const)("%s", async (_, claimed, land) => {
            const { requestId } = await seedRequest();
            if (claimed) await claimRequest(ana(), requestId);
            await land?.(requestId);
            const before = await readRequest(requestId);
            const log = await logOf(requestId);

            await expect(
                write(ana(), { requestId, formData: { ...complete, comments: "Too late" } }),
            ).rejects.toBeInstanceOf(ConflictError);

            expect(await readRequest(requestId)).toEqual(before);
            expect(await logOf(requestId)).toEqual(log);
        });
    });
});

describe("standalone audits", () => {
    const HELMET_KIND = 50;
    const S = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        ana: UserId.create(),
        bo: UserId.create(),
        team: TeamId.create(),
        otherTeam: TeamId.create(),
        unlinkedTeam: TeamId.create(),
        bundle: I3BundleId.create(),
        otherBundle: I3BundleId.create(),
        helmet: I3TemplateId.create(),
    };
    // prisma-mock has no raw SQL. Only starting a draft uses it, for its lock.
    const db = Object.assign(createMockPrisma(), { $executeRaw: vi.fn() });
    const accessToken = { id: "d4h-token-fixture-id" } as unknown as D4HAccessToken_ServerOnly;

    const ctxOf = (id: UserId, organizationId = S.org) =>
        createOrganizationMockContext({ organizationId, user: { id }, prisma: db });
    const ana = () => ctxOf(S.ana);
    const bo = () => ctxOf(S.bo);

    /** John holds one helmet in D4H. */
    const answers: I3AuditResponseData = {
        ...unanswered,
        held: { "1": { ...EMPTY_ANSWER, has: "yes" } },
        comments: "Checked in the store",
    };

    beforeAll(async () => {
        for (const id of [S.org, S.otherOrg]) {
            await db.organization.create({
                data: { id, name: "Acme", slug: id, createdAt: new Date() },
            });
        }
        for (const id of [S.ana, S.bo]) {
            await db.user.create({ data: { id, name: "Officer", email: `${id}@example.com` } });
        }
        for (const [id, name] of [
            [S.team, "Rescue"],
            [S.otherTeam, "Alpine"],
            [S.unlinkedTeam, "Unlinked"],
        ] as const) {
            await db.team.create({ data: { id, organizationId: S.org, name } });
            if (id === S.unlinkedTeam) continue;
            await db.team_D4H.create({
                data: {
                    teamId: id,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    d4hServerCode: "ap",
                },
            });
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
        for (const [id, name] of [
            [S.bundle, "Responder"],
            [S.otherBundle, "Recruit"],
        ] as const) {
            await db.i3Bundle.create({
                data: { id, organizationId: S.org, name, description: "" },
            });
            await db.i3BundleItem.create({ data: { bundleId: id, templateId: S.helmet } });
        }
    });

    beforeEach(async () => {
        await db.formInstance.deleteMany({ where: { formStatus: "Draft" } });
        vi.mocked(fetchD4HTeamEquipmentItems).mockResolvedValue([item(1, 42, HELMET_KIND)]);
        vi.mocked(listFitsForD4HTeam).mockResolvedValue({
            templateIds: [S.helmet],
            variantIds: [],
        });
    });

    const start = async (
        ctx = ana(),
        overrides: Partial<Omit<Parameters<typeof startDraft>[1], "accessToken">> = {},
    ) => {
        const { formInstanceId } = await startDraft(ctx, {
            accessToken,
            teamId: S.team,
            bundleId: S.bundle,
            d4hMemberId: 42,
            ...overrides,
        });
        return formInstanceId;
    };

    /** Save or submit as a form that's up to date does. */
    const upToDate =
        <T>(write: (ctx: Ctx, args: Parameters<typeof saveDraft>[1]) => Promise<T>) =>
        async (ctx: Ctx, args: Omit<Parameters<typeof saveDraft>[1], "version">) =>
            write(ctx, {
                ...args,
                version: await firstSaveVersion(db, { id: args.formInstanceId }),
            });
    const save = upToDate(saveDraft);
    const submit = upToDate(submitDraft);

    const readForm = (id: FormInstanceId) =>
        db.formInstance.findUniqueOrThrow({ where: { id }, include: { i3Audit: true } });

    describe("startDraft", () => {
        it("snapshots what the member is asked and holds, without logging", async () => {
            const logged = await db.logEntry.count();

            const id = await start();

            expect(await requireDraftById(ana(), id)).toEqual({
                id,
                memberName: "John Smith",
                team: { id: S.team, name: "Rescue" },
                d4hTeamName: "Rescue Team",
                bundle: { id: S.bundle, name: "Responder" },
                createdAt: expect.any(Date),
                templates: [expect.objectContaining({ id: S.helmet, name: "Helmet" })],
                heldItems: [expect.objectContaining({ id: "1", templateId: S.helmet })],
                answers: { ...unanswered, held: { "1": EMPTY_ANSWER } },
                version: { savedAt: expect.any(Date), save: null },
            });
            expect(await db.logEntry.count()).toBe(logged);
        });

        it("returns the officer's open draft for the same team, member and bundle", async () => {
            const id = await start();
            await save(ana(), { formInstanceId: id, answers });

            expect(await start()).toBe(id);
            expect((await requireDraftById(ana(), id)).answers).toEqual(answers);

            const others = [
                await start(bo()),
                await start(ana(), { teamId: S.otherTeam }),
                await start(ana(), { bundleId: S.otherBundle }),
                await start(ana(), { d4hMemberId: 43 }),
            ];
            expect(new Set([id, ...others]).size).toBe(5);

            // Once submitted, it's a new audit.
            await submit(ana(), { formInstanceId: id, answers });
            expect(await start()).not.toBe(id);
        });

        it("returns the draft another start made while this one read D4H", async () => {
            let other: FormInstanceId | undefined;
            vi.mocked(fetchD4HTeamEquipmentItems).mockImplementationOnce(async () => {
                other = await start();
                return [item(1, 42, HELMET_KIND)];
            });

            expect(await start()).toBe(other);
            expect(await listDrafts(ana())).toHaveLength(1);
        });

        it("finds a member added in D4H since its members were cached", async () => {
            vi.mocked(getD4HTeamMembers).mockResolvedValueOnce([]);

            const id = await start();

            expect((await requireDraftById(ana(), id)).memberName).toBe("John Smith");
        });

        it("refuses an unlinked team, a member not in the D4H team, and nothing to check", async () => {
            await expect(start(ana(), { teamId: S.unlinkedTeam })).rejects.toBeInstanceOf(
                ValidationError,
            );
            await expect(start(ana(), { d4hMemberId: 99 })).rejects.toThrow(/isn't in Rescue Team/);
            vi.mocked(listFitsForD4HTeam).mockResolvedValue({ templateIds: [], variantIds: [] });
            await expect(start()).rejects.toThrow("Responder has nothing to check for Rescue.");
            expect(await listDrafts(ana())).toEqual([]);
        });
    });

    it("lists only the caller's drafts, by team if asked", async () => {
        const id = await start();
        const alpine = await start(ana(), { teamId: S.otherTeam });
        await start(bo());

        const idsOf = async (teamId?: TeamId) =>
            (await listDrafts(ana(), teamId)).map((draft) => draft.id).sort();
        expect(await idsOf()).toEqual([id, alpine].sort());
        expect(await idsOf(S.team)).toEqual([id]);
    });

    it("reads as not found for another officer, or from another organization", async () => {
        const formInstanceId = await start();
        const before = await readForm(formInstanceId);

        for (const ctx of [bo(), ctxOf(S.ana, S.otherOrg)]) {
            for (const call of [
                () => requireDraftById(ctx, formInstanceId),
                () => save(ctx, { formInstanceId, answers }),
                () => submit(ctx, { formInstanceId, answers }),
                () => discardDraft(ctx, formInstanceId),
            ]) {
                await expect(call()).rejects.toBeInstanceOf(NotFoundError);
            }
        }
        expect(await readForm(formInstanceId)).toEqual(before);
    });

    it("saves the answers and nothing else", async () => {
        const formInstanceId = await start();
        const before = await readForm(formInstanceId);

        const forged = { ...answers, templates: [], heldItems: [], teamId: S.otherTeam };
        await save(ana(), { formInstanceId, answers: forged });

        expect((await readForm(formInstanceId)).formData).toEqual({
            ...(before.formData as object),
            answers: forged,
            save: expect.anything(),
        });
        expect((await requireDraftById(ana(), formInstanceId)).answers).toEqual(answers);
    });

    describe("submitDraft", () => {
        it("records an audit with no campaign, once, which nothing can change", async () => {
            const formInstanceId = await start();

            const { auditId } = await submit(ana(), { formInstanceId, answers });

            const submitted = await readForm(formInstanceId);
            expect(submitted).toMatchObject({
                formStatus: "Submitted",
                i3Audit: {
                    id: auditId,
                    organizationId: S.org,
                    teamId: S.team,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    campaignId: null,
                    requestId: null,
                    d4hMemberId: 42,
                    memberName: "John Smith",
                    bundleId: S.bundle,
                    answers,
                    auditor: "Officer",
                    recordedById: S.ana,
                },
            });
            expect(await db.logEntry.findMany({ where: { objectId: auditId } })).toEqual([
                expect.objectContaining({
                    action: "Create",
                    objectType: "I3Audit",
                    description: "Audit submitted for John Smith (Rescue Team)",
                }),
            ]);

            for (const call of [
                () => submit(ana(), { formInstanceId, answers }),
                () => save(ana(), { formInstanceId, answers: unanswered }),
                () => discardDraft(ana(), formInstanceId),
            ]) {
                await expect(call()).rejects.toBeInstanceOf(NotFoundError);
            }
            expect(await readForm(formInstanceId)).toEqual(submitted);
        });

        it("refuses incomplete answers", async () => {
            const formInstanceId = await start();
            await expect(
                submit(ana(), { formInstanceId, answers: unanswered }),
            ).rejects.toBeInstanceOf(ValidationError);
            expect(await readForm(formInstanceId)).toMatchObject({
                formStatus: "Draft",
                i3Audit: null,
            });
        });

        it("records no bundle once it's been purged", async () => {
            const bundleId = I3BundleId.create();
            await db.i3Bundle.create({
                data: { id: bundleId, organizationId: S.org, name: "Old", description: "" },
            });
            await db.i3BundleItem.create({ data: { bundleId, templateId: S.helmet } });
            const formInstanceId = await start(ana(), { bundleId });
            await db.i3Bundle.delete({ where: { id: bundleId } });

            expect(await requireDraftById(ana(), formInstanceId)).toMatchObject({ bundle: null });
            await submit(ana(), { formInstanceId, answers });

            expect((await readForm(formInstanceId)).i3Audit).toMatchObject({ bundleId: null });
        });

        it("refuses when the draft is discarded after it's read, leaving no audit or log entry", async () => {
            const formInstanceId = await start();
            const before = [await db.i3Audit.count(), await db.logEntry.count()];
            const findMany = db.i3Bundle.findMany.bind(db.i3Bundle);
            const spy = vi.spyOn(db.i3Bundle, "findMany").mockImplementationOnce((async (
                args: Parameters<typeof findMany>[0],
            ) => {
                await discardDraft(ana(), formInstanceId);
                return findMany(args);
            }) as unknown as typeof findMany);
            try {
                await expect(submit(ana(), { formInstanceId, answers })).rejects.toBeInstanceOf(
                    NotFoundError,
                );
            } finally {
                spy.mockRestore();
            }
            expect([await db.i3Audit.count(), await db.logEntry.count()]).toEqual(before);
        });
    });

    describeVersions(async () => {
        const formInstanceId = await start();
        const { version } = await requireDraftById(ana(), formInstanceId);
        return {
            savedAt: version.savedAt,
            answers,
            save: (answers, version) => saveDraft(ana(), { formInstanceId, answers, version }),
            submit: (answers, version) => submitDraft(ana(), { formInstanceId, answers, version }),
            read: () => requireDraftById(ana(), formInstanceId),
            readAll: async () => [
                await readForm(formInstanceId),
                await db.i3Audit.count(),
                await db.logEntry.count(),
            ],
        };
    });

    it("discards a draft", async () => {
        const id = await start();
        await discardDraft(ana(), id);
        expect(await db.formInstance.findUnique({ where: { id } })).toBeNull();
    });
});

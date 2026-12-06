/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { addDays } from "date-fns";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { OTHER_VARIANT } from "@/lib/i3-audit-types";
import { ANY_VARIANT, EMPTY_HELD_ANSWER, EMPTY_MISSING_ANSWER } from "@/lib/i3-audit-validate";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditRequestId,
    type I3AuditHeldItem,
    type I3AuditResponseData,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { hashLinkToken } from "@/server/link-token";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { firstSaveVersion } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import { resendRequest } from "./i3-audit-campaigns";
import {
    getI3AuditByToken,
    LINK_NOT_VALID,
    openI3AuditByToken,
    reopenI3AuditByToken,
    saveI3AuditDraftByToken,
    submitI3AuditByToken,
    type I3AuditLink,
} from "./i3-audit-public";
import { assertKnownI3AuditVariants, isI3AuditComplete } from "./i3-audit-submit";
import { claimRequest, submitRequestForm } from "./i3-officer-audits";

const TEAM_ID = 7;

const helmet: I3AuditTemplate = {
    id: "helmet",
    category: "PPE",
    name: "Helmet",
    variants: [],
    requireSN: false,
    sizeOptional: true,
    sizeOptions: [],
};

const gloves: I3AuditTemplate = { ...helmet, id: "gloves", name: "Gloves" };

const heldHelmet: I3AuditHeldItem = {
    id: "1001",
    templateId: helmet.id,
    description: "Petzl Vertex",
    serial: null,
    variantId: null,
    problems: [],
};

/** A part-filled answer: the held helmet Correct, the missing gloves unanswered. */
const prefilled: I3AuditResponseData = {
    held: { [heldHelmet.id]: { ...EMPTY_HELD_ANSWER, check: "correct" } },
    missing: {},
    extras: [],
    comments: "",
};

/** A complete answer: the helmet held, no gloves and none needed. */
const complete: I3AuditResponseData = {
    ...prefilled,
    missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "no", need: false } },
    comments: "All good",
};

describe("isI3AuditComplete", () => {
    it("needs every held item and every missing template answered", () => {
        expect(isI3AuditComplete(prefilled, [helmet, gloves], [heldHelmet])).toBe(false);
        expect(isI3AuditComplete(complete, [helmet, gloves], [heldHelmet])).toBe(true);
    });

    it("counts Not sure as answered", () => {
        const unsure: I3AuditResponseData = {
            ...prefilled,
            missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "unsure" } },
        };
        expect(isI3AuditComplete(unsure, [helmet, gloves], [heldHelmet])).toBe(true);
    });

    it("asks a No whether they need one", () => {
        const noWant: I3AuditResponseData = {
            ...prefilled,
            missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "no" } },
        };
        expect(isI3AuditComplete(noWant, [helmet, gloves], [heldHelmet])).toBe(false);
    });
});

describe("assertKnownI3AuditVariants", () => {
    const sizedGloves: I3AuditTemplate = {
        ...gloves,
        variants: [{ id: "nitrile", label: "Nitrile", size: null }],
    };
    const templates = [helmet, sizedGloves];
    const withGloves = (answer: { variantId?: string; size?: string }): I3AuditResponseData => ({
        ...complete,
        missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "yes", ...answer } },
    });

    it("accepts the template's own variants and the form's choices", () => {
        for (const variantId of ["nitrile", OTHER_VARIANT, ANY_VARIANT, ""]) {
            expect(() =>
                assertKnownI3AuditVariants(withGloves({ variantId }), templates, [heldHelmet]),
            ).not.toThrow();
        }
    });

    it("refuses a variant id the template doesn't offer", () => {
        expect(() =>
            assertKnownI3AuditVariants(withGloves({ variantId: "leather" }), templates, [
                heldHelmet,
            ]),
        ).toThrow(ValidationError);
        expect(() =>
            assertKnownI3AuditVariants(
                {
                    ...complete,
                    held: {
                        [heldHelmet.id]: {
                            ...EMPTY_HELD_ANSWER,
                            check: "correct",
                            variantId: "nitrile",
                        },
                    },
                },
                templates,
                [heldHelmet],
            ),
        ).toThrow(ValidationError);
    });

    it("refuses a size outside the template's size options, when it has some", () => {
        const sizes = { ...sizedGloves, sizeOptions: ["8", "9"] };
        expect(() =>
            assertKnownI3AuditVariants(withGloves({ size: "9" }), [helmet, sizes], [heldHelmet]),
        ).not.toThrow();
        expect(() =>
            assertKnownI3AuditVariants(withGloves({ size: "12" }), [helmet, sizes], [heldHelmet]),
        ).toThrow(ValidationError);
        // No options: any typed size.
        expect(() =>
            assertKnownI3AuditVariants(withGloves({ size: "12" }), templates, [heldHelmet]),
        ).not.toThrow();
    });
});

describe("audit by token", () => {
    const S = {
        org: OrganizationId.create(),
        sender: UserId.create(),
        resender: UserId.create(),
        bundle: I3BundleId.create(),
        team: TeamId.create(),
        check: I3AuditCampaignId.create(),
        orphanCheck: I3AuditCampaignId.create(),
        archivedCheck: I3AuditCampaignId.create(),
    };
    const db = createMockPrisma();
    const ctx = { prisma: db };
    let seeded = 0;

    beforeAll(async () => {
        await db.organization.create({
            data: { id: S.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.organization.create({
            data: {
                id: OrganizationId.create(),
                name: "Other Org",
                slug: "other-org",
                createdAt: new Date(),
            },
        });
        await db.user.create({
            data: {
                id: S.sender,
                name: "Ana Admin",
                email: "ana.admin@example.com",
                emailVerified: true,
                createdAt: new Date(),
                updatedAt: new Date(),
            },
        });
        await db.user.create({
            data: {
                id: S.resender,
                name: "Rua Resender",
                email: "rua.resender@example.com",
                emailVerified: true,
                createdAt: new Date(),
                updatedAt: new Date(),
            },
        });
        await db.team.create({
            data: { id: S.team, organizationId: S.org, name: "Rescue" },
        });
        const templates = [helmet, gloves];
        await db.i3Bundle.create({
            data: { id: S.bundle, organizationId: S.org, name: "Responder", description: "" },
        });
        for (const [id, bundleId] of [
            [S.check, S.bundle],
            [S.orphanCheck, null],
            [S.archivedCheck, S.bundle],
        ] as const) {
            await db.i3AuditCampaign.create({
                data: {
                    id,
                    organizationId: S.org,
                    name: "Responder Nov 2026",
                    teamId: S.team,
                    d4hTeamId: TEAM_ID,
                    d4hTeamName: "Rescue Team",
                    bundleId,
                    templates,
                },
            });
        }
    });

    /** A fresh request, sent by Ana, with a live link unless told otherwise. */
    async function seedRequest({
        campaignId = S.check,
        expiresAt = addDays(new Date(), 14),
        sentById = S.sender,
    }: {
        campaignId?: I3AuditCampaignId;
        expiresAt?: Date;
        sentById?: UserId | null;
    } = {}) {
        seeded++;
        const token = `token-${seeded}-${Math.random()}`;
        const id = I3AuditRequestId.create();
        const formInstanceId = FormInstanceId.create();
        await db.formInstance.create({
            data: {
                id: formInstanceId,
                formKey: "d4h-i3-audit",
                organizationId: S.org,
                userId: null,
                formData: prefilled,
                formStatus: "Draft",
            },
        });
        await db.i3AuditRequest.create({
            data: {
                id,
                organizationId: S.org,
                campaignId,
                d4hMemberId: 1000 + seeded,
                memberName: "John Smith",
                email: "john@example.com",
                heldItems: [heldHelmet],
                tokenHash: hashLinkToken(token),
                expiresAt,
                deliveryStatus: "Sent",
                sentAt: new Date(),
                sentById,
                formInstanceId,
            },
        });
        return { token, id, formInstanceId };
    }

    const readRequest = (id: I3AuditRequestId) =>
        db.i3AuditRequest.findUniqueOrThrow({
            where: { id },
            include: { formInstance: true, audit: true },
        });

    /** The log entries about a request, its audit's included, oldest first. */
    const entriesFor = (id: I3AuditRequestId) =>
        db.logEntry.findMany({
            where: { objects: { some: { objectId: id } } },
            include: { objects: true },
            orderBy: { sequence: "asc" },
        });

    /** Run `call` with `meanwhile` landing between its link check and its write; returns its error. */
    async function racing(call: () => Promise<void>, meanwhile: () => Promise<unknown>) {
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

    /** Submit with `meanwhile` landing between the link check and the write; returns its error. */
    const submitRacing = (token: string, meanwhile: () => Promise<unknown>) =>
        racing(() => submitI3AuditByToken(ctx, { slug: "acme", token }, complete), meanwhile);

    describe("a token that finds no live request", () => {
        async function expectNotFound(token: string, slug = "acme") {
            const link = { slug, token };
            expect(await getI3AuditByToken(ctx, link)).toEqual({ state: "not-found" });
            for (const call of [
                () => openI3AuditByToken(ctx, link),
                () => saveI3AuditDraftByToken(ctx, link, complete),
                () => submitI3AuditByToken(ctx, link, complete),
                () => reopenI3AuditByToken(ctx, link),
            ]) {
                const error = await call().catch((caught: unknown) => caught);
                expect(error).toBeInstanceOf(NotFoundError);
                expect((error as Error).message).toBe(LINK_NOT_VALID);
            }
        }

        it("is not-found when unknown", async () => {
            await expectNotFound("no-such-token");
        });

        it("is not-found once replaced", async () => {
            const { token, id } = await seedRequest();
            await db.i3AuditRequest.update({
                where: { id },
                data: { tokenHash: hashLinkToken("a-newer-token") },
            });
            await expectNotFound(token);
        });

        it("is not-found once expired", async () => {
            const { token } = await seedRequest({ expiresAt: new Date(Date.now() - 1000) });
            await expectNotFound(token);
        });

        it("is not-found under another organisation's slug", async () => {
            const { token } = await seedRequest();
            await expectNotFound(token, "other-org");
            expect(await getI3AuditByToken(ctx, { slug: "acme", token })).toMatchObject({
                state: "ok",
            });
        });

        it("is not-found while its campaign is archived or deleted, and works again once it's Active", async () => {
            const { token } = await seedRequest({ campaignId: S.archivedCheck });
            for (const status of ["Archived", "Deleted"] as const) {
                await db.i3AuditCampaign.update({
                    where: { id: S.archivedCheck },
                    data: { status },
                });
                await expectNotFound(token);
            }

            await db.i3AuditCampaign.update({
                where: { id: S.archivedCheck },
                data: { status: "Active" },
            });
            expect(await getI3AuditByToken(ctx, { slug: "acme", token })).toMatchObject({
                state: "ok",
            });
        });
    });

    it("reads the subject, the team's snapshot and the answers, and changes nothing", async () => {
        const { token, id } = await seedRequest();

        const form = await getI3AuditByToken(ctx, { slug: "acme", token });

        expect(form).toEqual({
            state: "ok",
            subject: {
                memberName: "John Smith",
                teamName: "Rescue Team",
                bundleName: "Responder",
                requestedBy: "Ana Admin",
            },
            templates: [helmet, gloves],
            heldItems: [heldHelmet],
            formData: prefilled,
            formStatus: "Draft",
            submittedData: null,
            submittedAt: null,
            expiresAt: expect.any(Date),
        });
        expect(JSON.stringify(form)).not.toContain("john@example.com");
        expect((await readRequest(id)).openedAt).toBeNull();
    });

    it("names who sent this member their link, not who sent the campaign's first links", async () => {
        const { token } = await seedRequest({ sentById: S.resender });
        expect(await getI3AuditByToken(ctx, { slug: "acme", token })).toMatchObject({
            subject: { requestedBy: "Rua Resender" },
        });
    });

    it("names the team equipment officer when the sender is gone", async () => {
        const { token } = await seedRequest({ sentById: null });
        expect(await getI3AuditByToken(ctx, { slug: "acme", token })).toMatchObject({
            subject: { requestedBy: "the team equipment officer" },
        });
    });

    it("names the campaign when its bundle is purged", async () => {
        const { token } = await seedRequest({ campaignId: S.orphanCheck });
        expect(await getI3AuditByToken(ctx, { slug: "acme", token })).toMatchObject({
            subject: { bundleName: "Responder Nov 2026" },
        });
    });

    it("stamps openedAt once on open", async () => {
        const { token, id } = await seedRequest();

        await openI3AuditByToken(ctx, { slug: "acme", token });
        const { openedAt } = await readRequest(id);
        expect(openedAt).toBeInstanceOf(Date);

        await openI3AuditByToken(ctx, { slug: "acme", token });
        expect((await readRequest(id)).openedAt).toEqual(openedAt);
    });

    it("saves the draft and stamps openedAt, without logging", async () => {
        const { token, id } = await seedRequest();

        await saveI3AuditDraftByToken(ctx, { slug: "acme", token }, complete);

        const after = await readRequest(id);
        expect(after.openedAt).toBeInstanceOf(Date);
        expect(after.formInstance).toMatchObject({ formStatus: "Draft", formData: complete });
        expect(after.audit).toBeNull();
        expect(await entriesFor(id)).toHaveLength(0);
    });

    it("refuses an incomplete submit", async () => {
        const { token, id } = await seedRequest();

        await expect(
            submitI3AuditByToken(ctx, { slug: "acme", token }, prefilled),
        ).rejects.toBeInstanceOf(ValidationError);
        expect(await readRequest(id)).toMatchObject({
            formInstance: { formStatus: "Draft" },
            audit: null,
        });
    });

    it("submits: the first submit creates the audit, logged as the member", async () => {
        const { token, id, formInstanceId } = await seedRequest();
        const before = Date.now();

        await submitI3AuditByToken(ctx, { slug: "acme", token }, complete);

        const after = await readRequest(id);
        expect(after.audit).toMatchObject({
            organizationId: S.org,
            teamId: S.team,
            d4hTeamId: TEAM_ID,
            d4hTeamName: "Rescue Team",
            campaignId: S.check,
            requestId: id,
            d4hMemberId: after.d4hMemberId,
            memberName: "John Smith",
            bundleId: S.bundle,
            templates: [helmet, gloves],
            heldItems: [heldHelmet],
            answers: complete,
            auditor: "Member",
            recordedById: null,
            formInstanceId,
        });
        expect(after.audit!.submittedAt.getTime()).toBeGreaterThanOrEqual(before);
        expect(after.openedAt).toBeInstanceOf(Date);
        expect(after.formInstance).toMatchObject({ formStatus: "Submitted", formData: complete });

        const entries = await entriesFor(id);
        expect(entries).toHaveLength(1);
        expect(entries[0].objects).toHaveLength(3);
        expect(entries[0].objects).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ objectType: "I3Audit", role: "primary" }),
                expect.objectContaining({
                    objectType: "I3AuditRequest",
                    objectId: id,
                    role: "context",
                }),
                expect.objectContaining({
                    objectType: "I3AuditCampaign",
                    objectId: S.check,
                    role: "context",
                }),
            ]),
        );
        expect(entries[0]).toMatchObject({
            action: "Create",
            objectType: "I3Audit",
            objectId: after.audit!.id,
            organizationId: S.org,
            actorLabel: "John Smith (Rescue Team)",
            description: "Audit submitted by John Smith (Rescue Team)",
        });
        const batch = await db.logBatch.findUniqueOrThrow({ where: { id: entries[0].batchId! } });
        expect(batch).toMatchObject({
            operationKey: "public-form-submission",
            actorLabel: "John Smith (Rescue Team)",
        });
    });

    it("drops a variant the form didn't ask for, rather than refusing it", async () => {
        // Gloves have no variants, so "which one" is never asked: a stale id is cleared, not
        // checked. A variant the form did ask for is checked (`assertKnownI3AuditVariants`).
        const { token, id } = await seedRequest();
        const unknown: I3AuditResponseData = {
            ...complete,
            missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "yes", variantId: "made-up" } },
        };

        await submitI3AuditByToken(ctx, { slug: "acme", token }, unknown);

        expect((await readRequest(id)).audit!.answers).toMatchObject({
            missing: { [gloves.id]: { has: "yes", variantId: "" } },
        });
    });

    it('submits a "Not sure" answer, and stores it', async () => {
        const { token, id } = await seedRequest();
        const unsure: I3AuditResponseData = {
            ...complete,
            missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "unsure", notes: "Lent out" } },
        };

        await submitI3AuditByToken(ctx, { slug: "acme", token }, unsure);

        const after = await readRequest(id);
        expect(after.audit).toMatchObject({ answers: unsure });
        expect(after.formInstance).toMatchObject({ formStatus: "Submitted", formData: unsure });
    });

    it("refuses a save after submit", async () => {
        const { token, id } = await seedRequest();
        await submitI3AuditByToken(ctx, { slug: "acme", token }, complete);

        await expect(
            saveI3AuditDraftByToken(ctx, { slug: "acme", token }, prefilled),
        ).rejects.toBeInstanceOf(ConflictError);
        expect((await readRequest(id)).formInstance.formData).toEqual(complete);
    });

    it("refuses a second submit, writing no log", async () => {
        const { token, id } = await seedRequest();
        await submitI3AuditByToken(ctx, { slug: "acme", token }, complete);

        await expect(
            submitI3AuditByToken(ctx, { slug: "acme", token }, complete),
        ).rejects.toBeInstanceOf(ConflictError);
        expect(await entriesFor(id)).toHaveLength(1);
    });

    it("refuses a second submit as a conflict even when it's incomplete", async () => {
        const { token } = await seedRequest();
        await submitI3AuditByToken(ctx, { slug: "acme", token }, complete);

        await expect(
            submitI3AuditByToken(ctx, { slug: "acme", token }, prefilled),
        ).rejects.toBeInstanceOf(ConflictError);
    });

    it("stores only answers to what the member was asked, hidden fields cleared", async () => {
        const { token, id } = await seedRequest();
        const padded: I3AuditResponseData = {
            held: {
                // Correct, with a serial and a replacement left from un-ticked issues.
                [heldHelmet.id]: {
                    ...EMPTY_HELD_ANSWER,
                    check: "correct",
                    issues: ["serial", "replace"],
                    serial: "SN-OLD",
                    sameSize: false,
                    size: "L",
                },
                // Not one of their held items.
                "9999": { ...EMPTY_HELD_ANSWER, check: "correct" },
            },
            missing: {
                [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "unsure", need: true, size: "9" },
                // They hold a helmet, so it isn't missing; and a template not in the campaign.
                [helmet.id]: { ...EMPTY_MISSING_ANSWER, has: "no", need: false },
                "not-in-campaign": { ...EMPTY_MISSING_ANSWER, has: "no", need: false },
            },
            extras: [
                { id: "1", item: "Head torch", kind: "have", size: "", notes: "" },
                { id: "2", item: "   ", kind: "need", size: "", notes: "" },
            ],
            comments: "All good",
        };

        await submitI3AuditByToken(ctx, { slug: "acme", token }, padded);

        const expected: I3AuditResponseData = {
            held: { [heldHelmet.id]: { ...EMPTY_HELD_ANSWER, check: "correct" } },
            missing: { [gloves.id]: { ...EMPTY_MISSING_ANSWER, has: "unsure" } },
            extras: [{ id: "1", item: "Head torch", kind: "have", size: "", notes: "" }],
            comments: "All good",
        };
        const after = await readRequest(id);
        expect(after.audit!.answers).toEqual(expected);
        expect(after.formInstance.formData).toEqual(expected);
    });

    it("rolls a submit that loses the race back, log entry included", async () => {
        const { token, id, formInstanceId } = await seedRequest();
        const submittedElsewhere: I3AuditResponseData = { ...complete, comments: "Other tab" };
        // The other tab's submit lands between this one's lookup (which saw a Draft) and its write.
        const error = await submitRacing(token, () =>
            db.formInstance.update({
                where: { id: formInstanceId },
                data: { formStatus: "Submitted", formData: submittedElsewhere },
            }),
        );

        expect(error).toBeInstanceOf(ConflictError);
        const after = await readRequest(id);
        expect(after.audit).toBeNull();
        expect(after.formInstance.formData).toEqual(submittedElsewhere);
        expect(await entriesFor(id)).toHaveLength(0);
    });

    it("leaves one audit when two submits race, even if the form was reopened between them", async () => {
        for (const reopened of [false, true]) {
            const { token, id } = await seedRequest();
            const link = { slug: "acme", token };
            const elsewhere: I3AuditResponseData = { ...complete, comments: "Other tab" };
            const batchesBefore = await db.logBatch.count();

            const error = await submitRacing(token, async () => {
                await submitI3AuditByToken(ctx, link, elsewhere);
                if (reopened) await reopenI3AuditByToken(ctx, link);
            });

            expect(error).toBeInstanceOf(ConflictError);
            const audits = await db.i3Audit.findMany({ where: { requestId: id } });
            expect(audits).toHaveLength(1);
            expect(audits[0].answers).toEqual(elsewhere);
            expect(await entriesFor(id)).toHaveLength(reopened ? 2 : 1);
            expect(await db.logBatch.count()).toBe(batchesBefore + (reopened ? 2 : 1));
        }
    });

    it.each([
        [
            "an archive",
            (_id: I3AuditRequestId) =>
                db.i3AuditCampaign.update({
                    where: { id: S.archivedCheck },
                    data: { status: "Archived" },
                }),
        ],
        [
            "a delete",
            (_id: I3AuditRequestId) =>
                db.i3AuditCampaign.update({
                    where: { id: S.archivedCheck },
                    data: { status: "Deleted" },
                }),
        ],
        [
            "a withdraw",
            (id: I3AuditRequestId) =>
                db.i3AuditRequest.update({
                    where: { id },
                    data: { withdrawnAt: new Date(), tokenHash: null, expiresAt: null },
                }),
        ],
    ])("refuses a submit when %s lands after the link check, writing nothing", async (_, land) => {
        await db.i3AuditCampaign.update({
            where: { id: S.archivedCheck },
            data: { status: "Active" },
        });
        const { token, id } = await seedRequest({ campaignId: S.archivedCheck });

        const batches = await db.logBatch.count();

        const error = await submitRacing(token, () => land(id));

        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as Error).message).toBe(LINK_NOT_VALID);
        expect(await readRequest(id)).toMatchObject({
            openedAt: null,
            audit: null,
            formInstance: { formStatus: "Draft", formData: prefilled },
        });
        expect(await entriesFor(id)).toHaveLength(0);
        expect(await db.logBatch.count()).toBe(batches);
    });

    it.each([
        ["submit", "Draft", (link: I3AuditLink) => submitI3AuditByToken(ctx, link, complete)],
        ["save", "Draft", (link: I3AuditLink) => saveI3AuditDraftByToken(ctx, link, complete)],
        ["reopen", "Submitted", (link: I3AuditLink) => reopenI3AuditByToken(ctx, link)],
    ] as const)(
        "refuses a %s as a dead link when an officer claims the form after the link check",
        async (_, formStatus, call) => {
            const { token, id, formInstanceId } = await seedRequest();
            await db.formInstance.update({ where: { id: formInstanceId }, data: { formStatus } });
            const batches = await db.logBatch.count();

            const error = await racing(
                () => call({ slug: "acme", token }),
                async () => {
                    // The form's status is left as it was, so only the claim can refuse the write.
                    await db.formInstance.update({
                        where: { id: formInstanceId },
                        data: { userId: S.sender },
                    });
                    await db.i3AuditRequest.update({
                        where: { id },
                        data: { tokenHash: null, expiresAt: null },
                    });
                },
            );

            expect(error).toBeInstanceOf(NotFoundError);
            expect((error as Error).message).toBe(LINK_NOT_VALID);
            expect(await readRequest(id)).toMatchObject({
                openedAt: null,
                audit: null,
                formInstance: { formStatus, formData: prefilled, userId: S.sender },
            });
            expect(await entriesFor(id)).toHaveLength(0);
            expect(await db.logBatch.count()).toBe(batches);
        },
    );

    it("refuses a submit as a dead link when the link is replaced after the link check", async () => {
        const { token, id } = await seedRequest();

        const error = await submitRacing(token, () =>
            db.i3AuditRequest.update({
                where: { id },
                data: { tokenHash: hashLinkToken(`${token}-newer`) },
            }),
        );

        expect(error).toBeInstanceOf(NotFoundError);
        expect(await readRequest(id)).toMatchObject({
            audit: null,
            formInstance: { formStatus: "Draft", formData: prefilled },
        });
    });

    it("reopens keeping the audit, and a resubmit updates it", async () => {
        const { token, id } = await seedRequest();
        await submitI3AuditByToken(ctx, { slug: "acme", token }, complete);
        const first = await readRequest(id);

        await reopenI3AuditByToken(ctx, { slug: "acme", token });

        const reopened = await readRequest(id);
        expect(reopened.audit).toEqual(first.audit);
        expect(reopened.formInstance.formStatus).toBe("Draft");
        expect(await getI3AuditByToken(ctx, { slug: "acme", token })).toMatchObject({
            formStatus: "Draft",
            submittedData: complete,
        });
        const entries = await entriesFor(id);
        expect(entries.map(({ action, objectType }) => [action, objectType])).toEqual([
            ["Create", "I3Audit"],
            ["Update", "I3AuditRequest"],
        ]);
        expect(entries[1].description).toBe("Audit reopened by John Smith (Rescue Team)");

        // A reopen of a Draft is a no-op.
        await reopenI3AuditByToken(ctx, { slug: "acme", token });
        expect(await entriesFor(id)).toHaveLength(2);

        const changed: I3AuditResponseData = { ...complete, comments: "Changed my mind" };
        await saveI3AuditDraftByToken(ctx, { slug: "acme", token }, changed);
        await new Promise((resolve) => setTimeout(resolve, 5));
        await submitI3AuditByToken(ctx, { slug: "acme", token }, changed);

        const resubmitted = await readRequest(id);
        expect(resubmitted.audit).toMatchObject({ id: first.audit!.id, answers: changed });
        expect(resubmitted.audit!.submittedAt.getTime()).toBeGreaterThan(
            first.audit!.submittedAt.getTime(),
        );
        expect(resubmitted.formInstance.formStatus).toBe("Submitted");
        expect(await db.i3Audit.count({ where: { requestId: id } })).toBe(1);
        expect((await entriesFor(id)).at(-1)).toMatchObject({
            action: "Update",
            objectType: "I3Audit",
            objectId: first.audit!.id,
        });
    });

    it("opens on an officer's submitted answers once handed back, and a resubmit makes the audit the member's", async () => {
        const { id } = await seedRequest();
        const officer = createOrganizationMockContext({
            organizationId: S.org,
            user: { id: S.sender, name: "Ana Admin", role: "admin" },
            prisma: db,
        });
        await claimRequest(officer, id);
        const { auditId } = await submitRequestForm(officer, {
            requestId: id,
            formData: complete,
            version: await firstSaveVersion(db, { i3AuditRequest: { id } }),
        });
        expect((await readRequest(id)).audit).toMatchObject({
            auditor: "Officer",
            recordedById: S.sender,
        });

        const link = { slug: "acme", token: `handed-back-${id}` };
        await resendRequest(officer, id, {
            sendEmail: async () => ({ ok: true }),
            sleep: async () => {},
            createLinkToken: () => ({ token: link.token, hash: hashLinkToken(link.token) }),
        });
        expect(await getI3AuditByToken(ctx, link)).toMatchObject({
            state: "ok",
            formStatus: "Submitted",
            formData: complete,
            submittedData: complete,
        });

        await reopenI3AuditByToken(ctx, link);
        const changed: I3AuditResponseData = { ...complete, comments: "My own answers" };
        await submitI3AuditByToken(ctx, link, changed);

        expect((await readRequest(id)).audit).toMatchObject({
            id: auditId,
            answers: changed,
            auditor: "Member",
            recordedById: null,
        });
    });
});

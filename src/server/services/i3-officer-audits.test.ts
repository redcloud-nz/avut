/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { addDays } from "date-fns";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { EMPTY_ANSWER } from "@/lib/i3-audit-validate";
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
import { createMockPrisma } from "@/test/create-prisma-mock";
import { seedI3Audit, TEAM_ID } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import {
    claimRequest,
    getRequestForm,
    saveRequestForm,
    submitRequestForm,
} from "./i3-officer-audits";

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

    it("refuses every call for another organization's request", async () => {
        const { requestId } = await seedRequest();
        const away = ctxOf(S.ana, S.otherOrg);
        for (const call of [
            () => getRequestForm(away, requestId),
            () => claimRequest(away, requestId),
            () => saveRequestForm(away, { requestId, formData: complete }),
            () => submitRequestForm(away, { requestId, formData: complete }),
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

        it("refuses a Draft's member, an inactive campaign's, and a withdrawn one", async () => {
            const draft = await seedRequest({ sentAt: null });
            const archived = await seedRequest();
            await archive(archived.campaignId);
            const withdrawn = await seedRequest();
            await withdraw(withdrawn.requestId);

            for (const { requestId } of [draft, archived, withdrawn]) {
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

            await saveRequestForm(ana(), { requestId, formData: complete });

            expect(await readRequest(requestId)).toMatchObject({
                openedAt: null,
                formInstance: { formData: complete, formStatus: "Draft" },
            });
            expect(await logOf(requestId)).toHaveLength(1);
        });

        it("refuses the first officer once a second claims the form, who gets their answers", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);
            await saveRequestForm(ana(), { requestId, formData: complete });

            expect(await claimRequest(bo(), requestId)).toMatchObject({
                officer: { id: S.bo },
                answers: complete,
            });

            const late = { requestId, formData: unanswered };
            await expect(saveRequestForm(ana(), late)).rejects.toBeInstanceOf(ConflictError);
            await expect(submitRequestForm(ana(), late)).rejects.toBeInstanceOf(ConflictError);
            expect((await readRequest(requestId)).formInstance.formData).toEqual(complete);
        });
    });

    describe("submitRequestForm", () => {
        it("records the officer's audit, leaves openedAt alone, and logs it against the audit", async () => {
            const { requestId, campaignId } = await seedRequest();
            await claimRequest(ana(), requestId);

            const result = await submitRequestForm(ana(), { requestId, formData: complete });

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
            const { auditId } = await submitRequestForm(ana(), { requestId, formData: complete });

            expect(await claimRequest(bo(), requestId)).toMatchObject({
                formStatus: "Draft",
                answers: complete,
                audit: { id: auditId, auditor: "Officer" },
            });
            const changed = { ...complete, comments: "Found a second one" };
            expect(await submitRequestForm(bo(), { requestId, formData: changed })).toMatchObject({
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

            await expect(
                submitRequestForm(ana(), { requestId, formData: unanswered }),
            ).rejects.toBeInstanceOf(ValidationError);
            expect((await readRequest(requestId)).audit).toBeNull();
        });

        it("refuses when another officer claims the form after it's read", async () => {
            const { requestId } = await seedRequest();
            await claimRequest(ana(), requestId);

            const error = await racing(
                () => submitRequestForm(ana(), { requestId, formData: complete }),
                () => claimRequest(bo(), requestId),
            );

            expect(error).toBeInstanceOf(ConflictError);
            expect(await readRequest(requestId)).toMatchObject({
                audit: null,
                formInstance: { userId: S.bo, formStatus: "Draft", formData: membersAnswers },
            });
        });
    });

    describe.each([
        ["save", saveRequestForm],
        ["submit", submitRequestForm],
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
                (id: I3AuditRequestId) =>
                    submitRequestForm(ana(), { requestId: id, formData: complete }),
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

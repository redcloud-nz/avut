/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * Audit Campaigns: email the D4H members of one team their own I3 audit form, built from an
 * I3 bundle and pre-filled from D4H. See `docs/plans/2026-11-25-kit-check-send.md`,
 * `docs/plans/2026-11-27-self-audit-campaigns.md` for campaigns pinned to one team, and
 * `docs/plans/2026-12-05-i3-campaign-no-draft.md` ("the no-Draft plan"): a campaign is live from
 * creation, and only its members are sent or not. Adding members emails no one; Send emails every
 * member who hasn't been sent theirs, and can be used again after adding more.
 *
 * What a member is asked is snapshotted (decisions 6 and 6a): at create, the bundle's comparable
 * lines for the team's D4H team as `I3AuditTemplate`s, and per member, the items D4H records as
 * issued to them as `I3AuditHeldItem`s, with a pre-filled answer.
 */

import "server-only";

import { addDays } from "date-fns";
import * as z from "zod";

import { baseUrl } from "@/emails/base-url";
import I3AuditRequestEmail, { i3AuditRequestSubject } from "@/emails/i3-audit-request";
import type { Prisma } from "@/generated/prisma/client";
import { diffObject } from "@/lib/diff";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { I3AuditForm } from "@/lib/forms";
import { defaultCampaignName } from "@/lib/i3-audit-campaign-name";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3_AUDIT_RECIPIENTS_MAX,
    I3_AUDIT_TOKEN_DAYS,
    I3AuditCampaignId,
    I3AuditHeldItem,
    I3AuditId,
    I3AuditRequestId,
    I3AuditRequestStatus,
    I3AuditResponseData,
    I3AuditTemplate,
    type I3AuditDeliveryStatus,
    type I3Auditor,
} from "@/lib/schemas/i3-audit";
import type { I3BundleId, I3BundleSummary } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { UserRef } from "@/lib/schemas/user";
import type { RecordStatus } from "@/lib/validation";
import { toD4HCredentialRef } from "@/server/d4h-access-token";
import {
    expireD4HTeamMembers,
    getD4HTeamMembers,
    getD4HTokenMetadata,
} from "@/server/d4h-api/client";
import { NoReplyEmailAddress, orgReplyTo, sendEmail } from "@/server/email";
import { createLinkToken } from "@/server/link-token";
import { createLogBatch } from "@/server/log-entry";

import {
    emailOf,
    readTeamRecipients,
    requireReachableD4HTeam,
    snapshotCampaignMembers,
    snapshotTemplates,
} from "./i3-audit-snapshot";
import * as I3Bundles from "./i3-bundles";
import * as OrgSettings from "./organization-settings";
import { withBatch, type OrgServiceContext } from "./service-context";

// Teams and bundles

/** An AVUT team an audit campaign can be pinned to, with the D4H team it's linked to. */
export type I3AuditTeamOption = {
    id: TeamId;
    name: string;
    d4hTeamId: number;
    d4hTeamName: string;
};

/**
 * The organization's Active teams linked to a D4H team the caller's token reaches, by name: the
 * teams an audit campaign can be pinned to.
 */
export async function listTeams(
    ctx: OrgServiceContext,
    accessToken: D4HAccessToken_ServerOnly,
): Promise<I3AuditTeamOption[]> {
    const [{ d4HTeams }, teams] = await Promise.all([
        getD4HTokenMetadata(toD4HCredentialRef(accessToken)),
        ctx.prisma.team.findMany({
            where: { organizationId: ctx.organizationId, status: "Active" },
            select: {
                id: true,
                name: true,
                d4h: { select: { d4hTeamId: true, d4hTeamName: true } },
            },
            orderBy: { name: "asc" },
        }),
    ]);
    const reachable = new Set(d4HTeams.map((team) => team.id));

    return teams.flatMap(({ id, name, d4h }): I3AuditTeamOption[] =>
        d4h && reachable.has(d4h.d4hTeamId)
            ? [
                  {
                      id: TeamId.schema.parse(id),
                      name,
                      d4hTeamId: d4h.d4hTeamId,
                      d4hTeamName: d4h.d4hTeamName,
                  },
              ]
            : [],
    );
}

/**
 * A team that can be audited, with the D4H team it's linked to. Whether the caller's token reaches
 * that D4H team isn't checked.
 *
 * @throws NotFoundError if the team isn't in the organization.
 * @throws ValidationError if it isn't Active or has no D4H link.
 */
export async function requireLinkedTeam(
    ctx: OrgServiceContext,
    teamId: TeamId,
): Promise<I3AuditTeamOption> {
    const team = await ctx.prisma.team.findFirst({
        where: { id: teamId, organizationId: ctx.organizationId },
        select: {
            name: true,
            status: true,
            d4h: { select: { d4hTeamId: true, d4hTeamName: true } },
        },
    });
    if (!team) throw new NotFoundError(`Team(id=${teamId}) not found.`);
    if (team.status !== "Active") throw new ValidationError(`${team.name} isn't active.`);
    if (!team.d4h) throw new ValidationError(`${team.name} isn't linked to a D4H team.`);
    return { id: teamId, name: team.name, ...team.d4h };
}

/** The organization's Active bundles, by name. */
export async function listBundles(ctx: OrgServiceContext): Promise<I3BundleSummary[]> {
    const bundles = await I3Bundles.list(ctx);
    return bundles.filter((bundle) => bundle.status === "Active");
}

// Admin reads

/**
 * A request's one status (decision 11 of the campaigns plan), by precedence: Withdrawn >
 * Submitted > Editing > With officer > Opened > Failed > No email > Sent (`Pending` included) >
 * Not sent. `Editing` is submitted, then reopened; `WithOfficer` is held by an officer and never
 * submitted.
 */
export function statusOf(request: {
    deliveryStatus: I3AuditDeliveryStatus;
    openedAt: Date | null;
    submittedAt: Date | null;
    formStatus: string;
    /** The officer holding the form, if any. */
    officer: { id: string } | null;
    withdrawnAt?: Date | null;
}): I3AuditRequestStatus {
    if (request.withdrawnAt) return "Withdrawn";
    if (request.formStatus === "Submitted") return "Submitted";
    if (request.submittedAt !== null) return "Editing";
    if (request.officer !== null) return "WithOfficer";
    if (request.openedAt !== null) return "Opened";
    switch (request.deliveryStatus) {
        case "Failed":
            return "Failed";
        case "NoEmail":
            return "NoEmail";
        case "Sent":
        case "Pending":
            return "Sent";
        case "Unsent":
            return "Unsent";
    }
}

/** How many of an audit campaign's requests are in each status. */
export type I3AuditCampaignCounts = Record<I3AuditRequestStatus, number>;

function countRequests(requests: readonly I3AuditRequestSummary[]): I3AuditCampaignCounts {
    const counts = Object.fromEntries(
        I3AuditRequestStatus.options.map((status) => [status, 0]),
    ) as I3AuditCampaignCounts;
    for (const request of requests) counts[request.status]++;
    return counts;
}

/** An audit campaign, as its list row and its page header show it. */
export type I3AuditCampaignSummary = {
    id: I3AuditCampaignId;
    name: string;
    /** The AVUT team it's pinned to. */
    team: { id: TeamId; name: string };
    /** The D4H team's name, as linked at create. */
    d4hTeamName: string;
    /** Null once the bundle is purged. */
    bundleName: string | null;
    /** Who fills in its audits. */
    auditor: I3Auditor;
    /**
     * No longer written (the no-Draft plan, decision 1): set only on campaigns sent, or `Officer`
     * campaigns created, before it. Goes with task 7 of that plan.
     */
    sentAt: Date | null;
    status: RecordStatus;
    /** As `sentAt`: null on campaigns sent since, or once the sender's account is purged. */
    sentByName: string | null;
    createdAt: Date;
    updatedAt: Date;
    counts: I3AuditCampaignCounts;
    /**
     * Members Send would email: `toSendWhere` with an email (decision 9 of the no-Draft plan).
     * Always 0 for an `Officer` campaign, which isn't sent.
     */
    toSend: number;
    /**
     * Members Send would try, D4H having had no email for them: `toSendWhere` without one. Always 0
     * for an `Officer` campaign.
     */
    toSendNoEmail: number;
};

/** One member's request, as an audit campaign's page shows it. Never carries the token hash. */
export type I3AuditRequestSummary = {
    id: I3AuditRequestId;
    d4hMemberId: number;
    memberName: string;
    email: string | null;
    deliveryStatus: I3AuditDeliveryStatus;
    sentAt: Date | null;
    openedAt: Date | null;
    /** The member's audit; null until they submit. */
    auditId: I3AuditId | null;
    /** Who filled in that audit; null until it's submitted. */
    auditedBy: I3Auditor | null;
    submittedAt: Date | null;
    expiresAt: Date | null;
    /** Set while the member is withdrawn from the campaign. */
    withdrawnAt: Date | null;
    /** The instance's: `Submitted`, or `Draft` (never opened, being answered, or reopened). */
    formStatus: string;
    /** The officer holding the form; null while it's the member's, or no one's. */
    officer: UserRef | null;
    /**
     * Whether the form instance has been saved since it was created: `isUntouched`'s last check,
     * so the page can say whether Remove deletes the member or withdraws them.
     */
    formSaved: boolean;
    status: I3AuditRequestStatus;
};

/** A request as the admin pages read it: everything but the token hash and the answers. */
const requestSelect = {
    id: true,
    d4hMemberId: true,
    memberName: true,
    email: true,
    deliveryStatus: true,
    sentAt: true,
    openedAt: true,
    expiresAt: true,
    withdrawnAt: true,
    audit: { select: { id: true, auditor: true, submittedAt: true } },
    formInstance: {
        select: {
            formStatus: true,
            createdAt: true,
            updatedAt: true,
            user: { select: { id: true, name: true } },
        },
    },
} as const;

/** What `requestSelect` reads. */
type RequestRecord = Omit<
    I3AuditRequestSummary,
    | "id"
    | "auditId"
    | "auditedBy"
    | "submittedAt"
    | "formStatus"
    | "officer"
    | "formSaved"
    | "status"
> & {
    id: string;
    audit: { id: string; auditor: I3Auditor; submittedAt: Date } | null;
    formInstance: {
        formStatus: string;
        createdAt: Date;
        updatedAt: Date;
        user: { id: string; name: string } | null;
    };
};

function toRequestSummary({
    audit,
    formInstance,
    ...request
}: RequestRecord): I3AuditRequestSummary {
    const { formStatus, user, createdAt, updatedAt } = formInstance;
    const officer = user && UserRef.schema.parse(user);
    const submittedAt = audit?.submittedAt ?? null;
    return {
        ...request,
        id: I3AuditRequestId.schema.parse(request.id),
        auditId: audit && I3AuditId.schema.parse(audit.id),
        auditedBy: audit?.auditor ?? null,
        submittedAt,
        formStatus,
        officer,
        formSaved: updatedAt.getTime() !== createdAt.getTime(),
        status: statusOf({ ...request, submittedAt, formStatus, officer }),
    };
}

/** A campaign as the admin pages read it, its requests aside. */
const campaignSelect = {
    id: true,
    name: true,
    d4hTeamName: true,
    auditor: true,
    sentAt: true,
    status: true,
    createdAt: true,
    updatedAt: true,
    bundle: { select: { name: true } },
    team: { select: { id: true, name: true } },
    sentBy: { select: { name: true } },
    requests: { select: requestSelect },
} as const;

function toCampaignSummary(
    campaign: {
        id: string;
        name: string;
        d4hTeamName: string;
        auditor: I3Auditor;
        sentAt: Date | null;
        status: RecordStatus;
        createdAt: Date;
        updatedAt: Date;
        bundle: { name: string } | null;
        team: { id: string; name: string };
        sentBy: { name: string } | null;
    },
    requests: readonly I3AuditRequestSummary[],
    toSend: ToSendCounts,
): I3AuditCampaignSummary {
    return {
        id: I3AuditCampaignId.schema.parse(campaign.id),
        name: campaign.name,
        team: { id: TeamId.schema.parse(campaign.team.id), name: campaign.team.name },
        d4hTeamName: campaign.d4hTeamName,
        bundleName: campaign.bundle?.name ?? null,
        auditor: campaign.auditor,
        sentAt: campaign.sentAt,
        status: campaign.status,
        sentByName: campaign.sentBy?.name ?? null,
        createdAt: campaign.createdAt,
        updatedAt: campaign.updatedAt,
        counts: countRequests(requests),
        ...toSend,
    };
}

/**
 * Who Send emails (decision 9 of the no-Draft plan): members not withdrawn, not held by an officer,
 * with no submitted audit, and never sent theirs: `Unsent` or `NoEmail`, or `Failed` with no
 * `sentAt` (a first send that failed, or the rest of a send an archive cut short). A re-added
 * member is `Unsent` again. Deliberately not built from `statusOf`, which shows such a member as
 * `Opened`. `sendCampaign` sends to it and the campaign summary counts it, so the two agree.
 */
export const toSendWhere = {
    withdrawnAt: null,
    formInstance: { userId: null },
    audit: { is: null },
    OR: [
        { deliveryStatus: { in: ["Unsent", "NoEmail"] } },
        { deliveryStatus: "Failed", sentAt: null },
    ],
} satisfies Prisma.I3AuditRequestWhereInput;

type ToSendCounts = Pick<I3AuditCampaignSummary, "toSend" | "toSendNoEmail">;

/**
 * `toSend` and `toSendNoEmail` for each of the campaigns, by id: one read for them all. `Officer`
 * campaigns aren't sent, so theirs are 0.
 */
async function countToSend(
    ctx: OrgServiceContext,
    campaignIds: readonly string[],
): Promise<(campaignId: string) => ToSendCounts> {
    const requests = await ctx.prisma.i3AuditRequest.findMany({
        where: {
            organizationId: ctx.organizationId,
            campaignId: { in: [...campaignIds] },
            campaign: { auditor: "Member" },
            ...toSendWhere,
        },
        select: { campaignId: true, email: true },
    });
    const counts = new Map<string, ToSendCounts>();
    for (const { campaignId, email } of requests) {
        const count = counts.get(campaignId) ?? { toSend: 0, toSendNoEmail: 0 };
        if (email === null) count.toSendNoEmail++;
        else count.toSend++;
        counts.set(campaignId, count);
    }
    return (campaignId) => counts.get(campaignId) ?? { toSend: 0, toSendNoEmail: 0 };
}

/**
 * The organization's audit campaigns, newest first, each with its counts by status. Deleted
 * ones are left out: they're in the Rubbish bin. With a `teamId`, only that team's campaigns.
 */
export async function listCampaigns(
    ctx: OrgServiceContext,
    teamId?: TeamId,
): Promise<I3AuditCampaignSummary[]> {
    const campaigns = await ctx.prisma.i3AuditCampaign.findMany({
        where: { organizationId: ctx.organizationId, status: { not: "Deleted" }, teamId },
        select: campaignSelect,
        orderBy: { createdAt: "desc" },
    });

    const toSendOf = await countToSend(
        ctx,
        campaigns.map((campaign) => campaign.id),
    );
    return campaigns.map(({ requests, ...campaign }) =>
        toCampaignSummary(campaign, requests.map(toRequestSummary), toSendOf(campaign.id)),
    );
}

/**
 * An audit campaign with its requests, by member name. Returns a Deleted one too: the Rubbish
 * bin links to its page.
 *
 * @throws NotFoundError if the audit campaign isn't in the organization.
 */
export async function requireCampaignById(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<I3AuditCampaignSummary & { requests: I3AuditRequestSummary[] }> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: campaignSelect,
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);

    const requests = campaign.requests
        .map(toRequestSummary)
        .toSorted((a, b) => a.memberName.localeCompare(b.memberName));
    const toSendOf = await countToSend(ctx, [campaign.id]);
    return { ...toCampaignSummary(campaign, requests, toSendOf(campaign.id)), requests };
}

/** What a member was asked, and what they've answered. */
export type I3AuditAnswers = {
    /** The campaign's templates, as snapshotted at create. */
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    /** The last submitted answer (decision 10); null until the first submit. */
    submittedData: I3AuditResponseData | null;
    /** The working copy. */
    formData: I3AuditResponseData;
    formStatus: string;
};

/**
 * A request's snapshot and answers: what the campaign page's answers dialog shows.
 *
 * @throws NotFoundError if the request isn't in the organization.
 */
export async function getRequestAnswers(
    ctx: OrgServiceContext,
    requestId: I3AuditRequestId,
): Promise<I3AuditAnswers> {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: {
            heldItems: true,
            audit: { select: { answers: true } },
            campaign: { select: { templates: true } },
            formInstance: { select: { formData: true, formStatus: true } },
        },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);

    return {
        templates: z.array(I3AuditTemplate).parse(request.campaign.templates),
        heldItems: z.array(I3AuditHeldItem).parse(request.heldItems),
        submittedData: request.audit ? I3AuditResponseData.parse(request.audit.answers) : null,
        formData: I3AuditResponseData.parse(request.formInstance.formData),
        formStatus: request.formInstance.formStatus,
    };
}

// The campaign's state

/**
 * Refuse a write to a campaign that isn't Active: an archived or deleted one is read-only (decision
 * 2 of `docs/plans/2026-11-30-self-audit-archive.md`).
 *
 * @throws ValidationError if the campaign isn't Active.
 */
export function requireActive(campaign: { name: string; status: RecordStatus }): void {
    if (campaign.status !== "Active") {
        throw new ValidationError(
            `Audit Campaign ${campaign.name} is ${campaign.status}, so it can't be changed.`,
        );
    }
}

/**
 * Refuse to email the members of an `Officer` campaign: officers fill in its audits, so it has no
 * links (decision 1 of `docs/plans/2026-12-05-officer-audits.md`).
 *
 * @throws ValidationError if officers fill in the campaign.
 */
function requireMemberAudited(campaign: { name: string; auditor: I3Auditor }): void {
    if (campaign.auditor === "Officer") {
        throw new ValidationError(
            `Officers fill in Audit Campaign ${campaign.name}, so it isn't sent to its members.`,
        );
    }
}

// Create

/**
 * Create an audit campaign of the bundle, pinned to the team: the team's D4H link and the bundle's
 * templates for that D4H team are snapshotted (decision 5 of the campaigns plan), and it has no
 * members yet. Without a name, it's named after the bundle and the month, in the organization's
 * time zone. Logged as one entry.
 *
 * Every campaign is live from creation (decision 1 of the no-Draft plan): a `Member` campaign's
 * members are emailed by Send, and nothing in an `Officer` one is ever emailed (decision 1 of
 * `docs/plans/2026-12-05-officer-audits.md`).
 *
 * @throws NotFoundError if the team or the bundle isn't in the organization, or the token doesn't
 * reach the team's D4H team.
 * @throws ValidationError if the team isn't Active or has no D4H link, or the bundle is Deleted.
 */
export async function createCampaign(
    ctx: OrgServiceContext,
    {
        accessToken,
        teamId,
        bundleId,
        name,
        auditor = "Member",
    }: {
        accessToken: D4HAccessToken_ServerOnly;
        teamId: TeamId;
        bundleId: I3BundleId;
        name?: string;
        auditor?: I3Auditor;
    },
): Promise<{ campaignId: I3AuditCampaignId }> {
    const team = await requireLinkedTeam(ctx, teamId);
    const { d4hTeamId, d4hTeamName } = team;

    const [{ bundle, templates }, settings] = await Promise.all([
        snapshotTemplates(ctx, { accessToken, bundleId, d4hTeamId }),
        OrgSettings.read(ctx.prisma, ctx.organizationId),
    ]);
    const campaignName =
        name?.trim() || defaultCampaignName(bundle.name, settings.general.timeZone);

    const campaignId = I3AuditCampaignId.create();
    await ctx.prisma.$transaction([
        ctx.prisma.i3AuditCampaign.create({
            data: {
                id: campaignId,
                organizationId: ctx.organizationId,
                name: campaignName,
                teamId: team.id,
                d4hTeamId,
                d4hTeamName,
                bundleId: bundle.id,
                templates,
                auditor,
            },
        }),
        ctx.logEvent({
            action: "Create",
            objectType: "I3AuditCampaign",
            objectId: campaignId,
            description: `Audit Campaign ${campaignName}: ${bundle.name} for ${team.name}`,
            refs: [
                { objectType: "I3Bundle", objectId: bundle.id, role: "context" },
                { objectType: "Team", objectId: team.id, role: "context" },
            ],
        }),
    ]);
    return { campaignId };
}

// Update

/**
 * Rename an Active campaign, logged as one entry. The name it already has writes
 * nothing.
 *
 * @throws NotFoundError if the campaign isn't in the organization.
 * @throws ValidationError if it isn't Active.
 * @throws ConflictError if it was archived or deleted since it was read.
 */
export async function updateCampaign(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
    update: { name: string },
): Promise<{ campaignId: I3AuditCampaignId }> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: { name: true, status: true },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);
    requireActive(campaign);

    const changes = diffObject({ name: campaign.name }, { name: update.name });
    if (changes.length === 0) return { campaignId };

    await ctx.prisma.$transaction(async (tx) => {
        const { count } = await tx.i3AuditCampaign.updateMany({
            where: { id: campaignId, organizationId: ctx.organizationId, status: "Active" },
            data: { name: update.name },
        });
        if (count === 0) {
            throw new ConflictError(
                `Audit Campaign ${campaign.name} changed meanwhile. Refresh and try again.`,
            );
        }
        await ctx.logEvent(
            { action: "Update", objectType: "I3AuditCampaign", objectId: campaignId, changes },
            tx,
        );
    });
    return { campaignId };
}

// Send

/** The pause between two sends, so one audit campaign doesn't burst Resend (decision 14). */
export const SEND_SPACING_MS = 500;

/**
 * The timeout of a transaction that writes once or a few times per member (send's claim, add):
 * Prisma's 5 s default is too short for `I3_AUDIT_RECIPIENTS_MAX` members, so it allows 100 ms
 * per member on top of the default.
 */
const MEMBER_WRITES_TIMEOUT_MS = 5_000 + I3_AUDIT_RECIPIENTS_MAX * 100;

/** The fallback for who's asking, when the sender's account is gone. */
const UNKNOWN_SENDER = "The team equipment officer";

/** What a send reaches outside the database, injected so tests can stand in for it. */
export interface I3AuditSendDeps {
    sendEmail: typeof sendEmail;
    sleep: (ms: number) => Promise<void>;
    createLinkToken: typeof createLinkToken;
}

export const defaultI3AuditSendDeps: I3AuditSendDeps = {
    sendEmail,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    createLinkToken,
};

/** What every email of one audit campaign shares. */
type I3AuditSendContext = {
    organizationName: string;
    /** The form link's first segment: `/forms/<slug>/d4h-i3-self-audit/<token>`. */
    organizationSlug: string;
    /** The bundle's name, or the campaign's once the bundle is purged. */
    bundleName: string;
    /** The campaign's D4H team, as linked at create. */
    teamName: string;
    requestedBy: string;
    timeZone: string;
    replyTo: string | undefined;
};

/** A request, as the send step reads it. */
type SendableRequest = {
    id: I3AuditRequestId;
    email: string;
    memberName: string;
};

/** The organization's name, slug, time zone and Reply-To, and the caller's name as the sender. */
async function loadSendContext(
    ctx: OrgServiceContext,
    campaign: { name: string; d4hTeamName: string; bundle: { name: string } | null },
): Promise<I3AuditSendContext> {
    const [organization, sender, settings] = await Promise.all([
        ctx.prisma.organization.findUniqueOrThrow({
            where: { id: ctx.organizationId },
            select: { name: true, slug: true },
        }),
        ctx.prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }),
        OrgSettings.read(ctx.prisma, ctx.organizationId),
    ]);
    return {
        organizationName: organization.name,
        organizationSlug: organization.slug,
        bundleName: campaign.bundle?.name ?? campaign.name,
        teamName: campaign.d4hTeamName,
        requestedBy: sender?.name || UNKNOWN_SENDER,
        timeZone: settings.general.timeZone,
        replyTo: orgReplyTo(settings),
    };
}

/**
 * Send one request's link: a fresh token, valid for `I3_AUDIT_TOKEN_DAYS`, replacing any earlier
 * one (decision 1). Shared by send and resend. A withdrawn request is skipped: nothing is
 * written or sent, and the outcome is `Withdrawn`. So is one whose campaign is no longer Active
 * (archived or deleted since it was read), with the outcome `Inactive`, and one whose form an officer
 * holds, with the outcome `WithOfficer`. So is one whose delivery status or token is no longer
 * `expected`, as the caller read it (or, for `sendCampaign`, claimed it): another send got there
 * first, and the outcome is `SentMeanwhile`, so nobody is emailed twice. The token is compared too
 * because a member `sendCampaign` has claimed reads `Pending`, which a resend also allows.
 *
 * The hash and expiry go on (`Pending`) just before the send, as in the nag runner, so the link
 * works even if the `Sent` write is lost, with the caller as the request's sender (decision 11 of
 * the no-Draft plan), whom the member's form names: then it stays `Pending` and still counts as sent. On
 * success the request is `Sent` with a new `sentAt`; on failure it's `Failed` with no token. Either
 * way the outcome is logged with its write. Progress and answers are never touched (decision 13).
 */
async function sendRequest(
    ctx: OrgServiceContext,
    request: SendableRequest,
    expected: { deliveryStatus: I3AuditDeliveryStatus; tokenHash: string | null },
    send: I3AuditSendContext,
    deps: I3AuditSendDeps,
): Promise<"Sent" | "Failed" | "Withdrawn" | "Inactive" | "WithOfficer" | "SentMeanwhile"> {
    const link = deps.createLinkToken();
    const expiresAt = addDays(new Date(), I3_AUDIT_TOKEN_DAYS);
    // Only while not withdrawn (decision 6 of the campaigns plan), while the campaign is Active, and
    // while no officer holds the form: a member withdrawn or taken over, or a campaign archived or
    // deleted, since the send read them gets no link, and no email. Nor does one another send moved
    // on from `expected` meanwhile.
    const [, { count }] = await ctx.prisma.$transaction([
        // Locks the campaign's row, as `lockCampaign` does, so the guards below see an officer's
        // claim or an archive that's under way.
        ctx.prisma.i3AuditCampaign.updateMany({
            where: { organizationId: ctx.organizationId, requests: { some: { id: request.id } } },
            data: { updatedAt: new Date() },
        }),
        ctx.prisma.i3AuditRequest.updateMany({
            where: {
                id: request.id,
                organizationId: ctx.organizationId,
                withdrawnAt: null,
                campaign: { status: "Active" },
                formInstance: { userId: null },
                deliveryStatus: expected.deliveryStatus,
                tokenHash: expected.tokenHash,
            },
            data: {
                tokenHash: link.hash,
                expiresAt,
                deliveryStatus: "Pending",
                sentById: ctx.userId,
            },
        }),
    ]);
    if (count === 0) {
        const current = await ctx.prisma.i3AuditRequest.findFirst({
            where: { id: request.id, organizationId: ctx.organizationId },
            select: {
                withdrawnAt: true,
                campaign: { select: { status: true } },
                formInstance: { select: { userId: true } },
            },
        });
        if (!current || current.withdrawnAt !== null) return "Withdrawn";
        if (current.campaign.status !== "Active") return "Inactive";
        return current.formInstance.userId !== null ? "WithOfficer" : "SentMeanwhile";
    }

    const result = await deps.sendEmail({
        from: NoReplyEmailAddress,
        to: request.email,
        ...(send.replyTo !== undefined && { replyTo: send.replyTo }),
        subject: i3AuditRequestSubject({ name: send.bundleName }),
        react: I3AuditRequestEmail({
            organization: { name: send.organizationName },
            member: { name: request.memberName },
            team: { name: send.teamName },
            bundle: { name: send.bundleName },
            requestedBy: send.requestedBy,
            formUrl: `${baseUrl}/forms/${send.organizationSlug}/d4h-i3-self-audit/${link.token}`,
            expiresAt,
            timeZone: send.timeZone,
            recipientEmail: request.email,
        }),
    });

    if (result.ok) {
        const markSent = () =>
            ctx.prisma.$transaction([
                ctx.prisma.i3AuditRequest.update({
                    where: { id: request.id, organizationId: ctx.organizationId },
                    data: { deliveryStatus: "Sent", sentAt: new Date() },
                }),
                ctx.logEvent({
                    action: "Update",
                    objectType: "I3AuditRequest",
                    objectId: request.id,
                    description: `Audit sent to ${request.memberName} (${request.email})`,
                }),
            ]);
        // Retried once, as the nag runner's `markSent` is: the email has gone. If both fail, the
        // request stays `Pending` with its live token, so the link it was sent still works.
        await markSent()
            .catch(() => markSent())
            .catch((error: unknown) => {
                console.error(
                    `Audit request ${request.id}: email sent, but the Sent write failed`,
                    error,
                );
            });
        return "Sent";
    }

    await markFailed(ctx, request);
    return "Failed";
}

/** Mark a request `Failed`, its token cleared, logging the outcome with the write. */
async function markFailed(
    ctx: OrgServiceContext,
    request: SendableRequest,
    description = `Audit failed to send to ${request.memberName} (${request.email})`,
): Promise<void> {
    await ctx.prisma.$transaction([
        ctx.prisma.i3AuditRequest.update({
            where: { id: request.id, organizationId: ctx.organizationId },
            data: { deliveryStatus: "Failed", tokenHash: null, expiresAt: null },
        }),
        ctx.logEvent({
            action: "Update",
            objectType: "I3AuditRequest",
            objectId: request.id,
            description,
        }),
    ]);
}

/**
 * Send each request its link in turn, `SEND_SPACING_MS` apart; one failure marks that request
 * `Failed` and the rest carry on (decision 14). Once the campaign is seen to be no longer Active,
 * the loop stops: that request and the rest get no link, and are marked `Failed` so that, if the
 * campaign is restored, they read as unsent, and Send (or Resend) applies. They count as `inactive`. A member
 * an officer has taken over, or one resent, meanwhile counts as `withdrawn`: this send emails them no
 * link either. Pass a context
 * bound to the send's batch.
 */
async function sendRequests(
    ctx: OrgServiceContext,
    requests: readonly SendableRequest[],
    send: I3AuditSendContext,
    deps: I3AuditSendDeps,
): Promise<{ sent: number; failed: number; withdrawn: number; inactive: number }> {
    const result = { sent: 0, failed: 0, withdrawn: 0, inactive: 0 };
    for (const [index, request] of requests.entries()) {
        // Spacing goes between sends, not before the first.
        if (index > 0) await deps.sleep(SEND_SPACING_MS);
        try {
            // `sendCampaign` claimed each one `Pending`, with no token: one a resend has given a
            // token since is left alone.
            const outcome = await sendRequest(
                ctx,
                request,
                { deliveryStatus: "Pending", tokenHash: null },
                send,
                deps,
            );
            if (outcome === "Inactive") {
                const unreached = requests.slice(index);
                result.inactive = unreached.length;
                // Best effort, as below: left `Pending`, they'd read as sent after a restore.
                for (const rest of unreached) {
                    await markFailed(
                        ctx,
                        rest,
                        `Audit not sent to ${rest.memberName} (${rest.email}): the campaign was archived or deleted`,
                    ).catch(() => {});
                }
                break;
            }
            if (outcome === "Sent") result.sent++;
            else if (
                outcome === "Withdrawn" ||
                outcome === "WithOfficer" ||
                outcome === "SentMeanwhile"
            )
                result.withdrawn++;
            else result.failed++;
        } catch {
            // A database error mustn't stop the loop: the rest would stay `Pending`, and they'd
            // have to be resent one by one. Best effort: the database may still be failing.
            result.failed++;
            await markFailed(ctx, request).catch(() => {});
        }
    }
    return result;
}

/** How an audit campaign's sends went. */
export type I3AuditSendResult = {
    campaignId: I3AuditCampaignId;
    sent: number;
    failed: number;
    /** Members not sent one because D4H, refreshed at send, has no email for them. */
    noEmail: number;
    /** Members not sent one because the campaign was archived or deleted during the send. */
    inactive: number;
};

/**
 * Send an audit campaign: email every member who hasn't been sent theirs, `toSendWhere`
 * (decisions 3, 8 and 9 of the no-Draft plan). Used again after adding more members, it emails
 * only those.
 *
 * Members may sit unsent for days, so each one's name and email are first refreshed from the
 * campaign's D4H team, read fresh from D4H as the caller's token sees it: so one whose email was
 * added in D4H since is sent theirs, and one D4H no longer has an email for becomes `NoEmail`. One
 * no longer in the team keeps what they were added with. Then one transaction locks the campaign,
 * reads who to send to under the lock, moves each to `Pending` (or `NoEmail`), and opens the
 * `i3-audit-campaign-send` batch that every entry joins. A second send waits on the lock and finds
 * nobody left, so nobody is emailed twice. Only then are the links sent, one at a time. A send cut
 * short leaves the rest `Pending`, with no link, for `resendRequest`; one cut short by the campaign
 * being archived or deleted marks the rest `Failed` (`inactive`), and a later send includes them.
 *
 * @throws NotFoundError if the campaign isn't in the organization, or the token doesn't reach its
 * D4H team.
 * @throws ValidationError if it isn't Active, officers fill it in, it has no members, every member
 * has been sent theirs, or D4H has an email for none of those left; nothing is written.
 * @throws ConflictError if it was archived or deleted since it was read.
 */
export async function sendCampaign(
    ctx: OrgServiceContext,
    {
        accessToken,
        campaignId,
    }: { accessToken: D4HAccessToken_ServerOnly; campaignId: I3AuditCampaignId },
    deps: I3AuditSendDeps = defaultI3AuditSendDeps,
): Promise<I3AuditSendResult> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: {
            name: true,
            bundle: { select: { name: true } },
            d4hTeamId: true,
            d4hTeamName: true,
            auditor: true,
            status: true,
            requests: { where: { withdrawnAt: null }, select: { id: true } },
        },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);
    requireActive(campaign);
    requireMemberAudited(campaign);
    /** Why there's nobody to send to: no members, or all of them sent theirs. */
    const nobodyToSend = (members: number) =>
        members === 0
            ? new ValidationError("Add members to the Audit Campaign before sending it.")
            : new ValidationError(
                  `Everyone in Audit Campaign ${campaign.name} has been sent theirs.`,
              );
    const toSendCount = await ctx.prisma.i3AuditRequest.count({
        where: { campaignId, ...toSendWhere },
    });
    if (toSendCount === 0) throw nobodyToSend(campaign.requests.length);

    await requireReachableD4HTeam(accessToken, campaign.d4hTeamId);
    // Read fresh: the links must go to the addresses D4H has now.
    const credentialRef = toD4HCredentialRef(accessToken);
    expireD4HTeamMembers(credentialRef, campaign.d4hTeamId);
    const members = await getD4HTeamMembers(credentialRef, campaign.d4hTeamId);
    const memberById = new Map(members.map((member) => [member.id, member]));

    const { batchId, claimed } = await ctx.prisma.$transaction(
        async (tx) => {
            await lockCampaign(ctx, tx, { id: campaignId, name: campaign.name });

            // Read under the lock (decision 8): a member added after the first read is sent too,
            // one removed or taken over since isn't, and a send that ran meanwhile leaves nobody.
            const toSend = await tx.i3AuditRequest.findMany({
                where: { campaignId, ...toSendWhere },
                select: { id: true, d4hMemberId: true, memberName: true, email: true },
            });
            if (toSend.length === 0) {
                throw nobodyToSend(
                    await tx.i3AuditRequest.count({ where: { campaignId, withdrawnAt: null } }),
                );
            }
            const refreshed = toSend.map((request) => {
                const member = memberById.get(request.d4hMemberId);
                const memberName = member ? member.name : request.memberName;
                const email = member ? emailOf(member) : request.email;
                return {
                    id: I3AuditRequestId.schema.parse(request.id),
                    memberName,
                    email,
                    changed: memberName !== request.memberName || email !== request.email,
                };
            });
            if (refreshed.every((request) => request.email === null)) {
                throw new ValidationError(
                    `D4H has no email for any member of Audit Campaign ${campaign.name}, so it can't be sent to anyone.`,
                );
            }

            const batch = await createLogBatch(
                { operationKey: "i3-audit-campaign-send", userId: ctx.userId },
                tx,
            );
            const batchCtx = withBatch(ctx, batch.id);

            // A write per member D4H changed; the statuses in one write per outcome.
            for (const request of refreshed) {
                if (!request.changed) continue;
                await tx.i3AuditRequest.update({
                    where: { id: request.id },
                    data: { memberName: request.memberName, email: request.email },
                });
            }
            const withEmail = refreshed.filter((request) => request.email !== null);
            const withoutEmail = refreshed.filter((request) => request.email === null);
            for (const [deliveryStatus, requests] of [
                ["Pending", withEmail],
                ["NoEmail", withoutEmail],
            ] as const) {
                if (requests.length === 0) continue;
                await tx.i3AuditRequest.updateMany({
                    where: { id: { in: requests.map((request) => request.id) } },
                    data: { deliveryStatus },
                });
            }
            for (const request of withoutEmail) {
                await batchCtx.logEvent(
                    {
                        action: "Update",
                        objectType: "I3AuditRequest",
                        objectId: request.id,
                        description: `Audit not sent to ${request.memberName}: no email in D4H`,
                    },
                    tx,
                );
            }
            await batchCtx.logEvent(
                {
                    action: "Update",
                    objectType: "I3AuditCampaign",
                    objectId: campaignId,
                    description: `Audit Campaign ${campaign.name} sent to ${withEmail.length} member${withEmail.length === 1 ? "" : "s"}`,
                },
                tx,
            );
            return { batchId: batch.id, claimed: refreshed };
        },
        { timeout: MEMBER_WRITES_TIMEOUT_MS },
    );

    const sendable = claimed.flatMap(({ id, memberName, email }): SendableRequest[] =>
        email === null ? [] : [{ id, memberName, email }],
    );
    const send = await loadSendContext(ctx, campaign);
    const { sent, failed, inactive } = await sendRequests(
        withBatch(ctx, batchId),
        sendable,
        send,
        deps,
    );
    return { campaignId, sent, failed, noEmail: claimed.length - sendable.length, inactive };
}

// Resend

/** How a resend went, and the audit campaign it belongs to. */
export type I3AuditResendResult = {
    campaignId: I3AuditCampaignId;
    deliveryStatus: "Sent" | "Failed";
};

/**
 * Send one member their link: a new token with a fresh `I3_AUDIT_TOKEN_DAYS`, replacing any old
 * one, so an old link stops working (decision 1). Allowed for any member with an email: one sent
 * before (`Pending` included, for a send that never finished), and one never sent theirs
 * (`Unsent`, decision 12 of the no-Draft plan), such as a member an officer held and gave up on.
 * Not for a withdrawn one (decision 6 of the campaigns plan).
 *
 * Resend keeps the draft (decision 13): the form instance, its answers, any submitted audit and the
 * progress timestamps are left alone, so the member picks up where they left off. A failed resend
 * only marks the request `Failed` and clears its token. The outcome is logged under its own
 * `i3-audit-campaign-send` batch (decision 11).
 *
 * A form an officer holds is handed back to the member first, with the answers as they stand
 * (decision 4 of `docs/plans/2026-12-05-officer-audits.md`), even if the resend then fails.
 *
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ValidationError if the campaign isn't Active or officers fill it in, or the request has no
 * email (`NoEmail`) or is withdrawn.
 * @throws ConflictError if the campaign was archived or deleted, an officer took the form, or another
 * send moved its delivery status on, since it was read.
 */
export async function resendRequest(
    ctx: OrgServiceContext,
    requestId: I3AuditRequestId,
    deps: I3AuditSendDeps = defaultI3AuditSendDeps,
): Promise<I3AuditResendResult> {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: {
            campaignId: true,
            email: true,
            memberName: true,
            deliveryStatus: true,
            tokenHash: true,
            withdrawnAt: true,
            formInstanceId: true,
            formInstance: { select: { userId: true } },
            campaign: {
                select: {
                    name: true,
                    status: true,
                    auditor: true,
                    d4hTeamName: true,
                    bundle: { select: { name: true } },
                },
            },
        },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);
    requireActive(request.campaign);
    requireMemberAudited(request.campaign);
    if (request.withdrawnAt !== null) {
        throw new ValidationError(
            `${request.memberName} is withdrawn; re-add them to send them a link again.`,
        );
    }
    if (request.deliveryStatus === "NoEmail" || request.email === null) {
        throw new ValidationError(
            `${request.memberName} has no email in D4H, so their audit can't be sent.`,
        );
    }

    const batch = await createLogBatch(
        { operationKey: "i3-audit-campaign-send", userId: ctx.userId },
        ctx.prisma,
    );
    const send = await loadSendContext(ctx, request.campaign);
    const officerId = request.formInstance.userId;
    if (officerId !== null) {
        // Only from the officer seen above: one who claimed the form since keeps it, and the send is
        // refused below.
        await ctx.prisma.formInstance.updateMany({
            where: {
                id: request.formInstanceId,
                userId: officerId,
                i3AuditRequest: { withdrawnAt: null, campaign: { status: "Active" } },
            },
            data: { userId: null },
        });
    }
    const deliveryStatus = await sendRequest(
        withBatch(ctx, batch.id),
        { id: requestId, email: request.email, memberName: request.memberName },
        { deliveryStatus: request.deliveryStatus, tokenHash: request.tokenHash },
        send,
        deps,
    );
    // Withdrawn, taken by an officer, or the campaign archived or deleted, between the read and the
    // send: no link was written or sent.
    if (deliveryStatus === "Withdrawn") {
        throw new ValidationError(`${request.memberName} has been withdrawn.`);
    }
    if (deliveryStatus === "Inactive") {
        throw new ConflictError(
            `Audit Campaign ${request.campaign.name} was archived or deleted meanwhile, so no link was sent.`,
        );
    }
    if (deliveryStatus === "WithOfficer") {
        throw new ConflictError(
            `An officer has taken over ${request.memberName}'s audit, so no link was sent.`,
        );
    }
    if (deliveryStatus === "SentMeanwhile") {
        throw new ConflictError(
            `${request.memberName}'s audit was sent meanwhile, so no link was sent again.`,
        );
    }
    return { campaignId: I3AuditCampaignId.schema.parse(request.campaignId), deliveryStatus };
}

// Members: add, remove, withdraw

/**
 * Lock the campaign row for this transaction, while it's still Active. A send locks the same row
 * (decision 8 of the no-Draft plan), so a member change and a send can't interleave: a member added
 * first is seen by the send, and one added after waits for it. An archive or delete that lands
 * first refuses the change.
 *
 * @throws ConflictError if the campaign was archived or deleted since it was read.
 */
export async function lockCampaign(
    ctx: OrgServiceContext,
    tx: Prisma.TransactionClient,
    campaign: { id: I3AuditCampaignId; name: string },
): Promise<void> {
    const { count } = await tx.i3AuditCampaign.updateMany({
        where: {
            id: campaign.id,
            organizationId: ctx.organizationId,
            status: "Active",
        },
        data: { updatedAt: new Date() },
    });
    if (count === 0) {
        throw new ConflictError(
            `Audit Campaign ${campaign.name} changed meanwhile. Refresh and try again.`,
        );
    }
}

/** A D4H member who can be added to an audit campaign. */
export type I3AuditAddableMember = {
    d4hMemberId: number;
    name: string;
    /** Trimmed; `null` when D4H has none. */
    email: string | null;
    /** Set when they're a withdrawn member: adding them re-adds that request. */
    withdrawnRequestId: I3AuditRequestId | null;
};

/**
 * The members of the campaign's D4H team (as snapshotted at create, decision 7 of the campaigns
 * plan) who can be added, by name: those not in the campaign, and those withdrawn from it. A
 * withdrawn member no longer in the D4H team isn't listed, since re-adding refreshes them from it.
 *
 * @throws NotFoundError if the campaign isn't in the organization, or the token doesn't reach its
 * D4H team.
 */
export async function listAddableMembers(
    ctx: OrgServiceContext,
    {
        accessToken,
        campaignId,
    }: { accessToken: D4HAccessToken_ServerOnly; campaignId: I3AuditCampaignId },
): Promise<I3AuditAddableMember[]> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: {
            d4hTeamId: true,
            requests: { select: { id: true, d4hMemberId: true, withdrawnAt: true } },
        },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);

    await requireReachableD4HTeam(accessToken, campaign.d4hTeamId);
    const members = await getD4HTeamMembers(toD4HCredentialRef(accessToken), campaign.d4hTeamId);
    const requestByMember = new Map(
        campaign.requests.map((request) => [request.d4hMemberId, request]),
    );

    return members
        .flatMap((member): I3AuditAddableMember[] => {
            const request = requestByMember.get(member.id);
            if (request && request.withdrawnAt === null) return [];
            return [
                {
                    d4hMemberId: member.id,
                    name: member.name,
                    email: emailOf(member),
                    withdrawnRequestId: request ? I3AuditRequestId.schema.parse(request.id) : null,
                },
            ];
        })
        .toSorted((a, b) => a.name.localeCompare(b.name));
}

/** A campaign's request, as adding members checks it. */
type AddCheckRequest = {
    id: string;
    d4hMemberId: number;
    memberName: string;
    withdrawnAt: Date | null;
};

/**
 * Check the members can be added to a campaign with these requests, and map each to its request.
 *
 * @throws ValidationError if no member is given, one is already in the campaign (and not
 * withdrawn), or the campaign would go over `I3_AUDIT_RECIPIENTS_MAX` members.
 */
function checkAddable(
    requests: readonly AddCheckRequest[],
    memberIds: readonly number[],
): Map<number, AddCheckRequest> {
    if (memberIds.length === 0) {
        throw new ValidationError("Choose at least one member to add.");
    }
    const requestByMember = new Map(requests.map((request) => [request.d4hMemberId, request]));
    for (const memberId of memberIds) {
        const request = requestByMember.get(memberId);
        if (request && request.withdrawnAt === null) {
            throw new ValidationError(`${request.memberName} is already in the Audit Campaign.`);
        }
    }
    const current = requests.filter((request) => request.withdrawnAt === null).length;
    if (current + memberIds.length > I3_AUDIT_RECIPIENTS_MAX) {
        throw new ValidationError(
            `An Audit Campaign can have at most ${I3_AUDIT_RECIPIENTS_MAX} members; it has ${current}, and ${memberIds.length} are chosen.`,
        );
    }
    return requestByMember;
}

/** How adding members went. Adding emails no one (decision 2 of the no-Draft plan). */
export type I3AuditAddResult = {
    campaignId: I3AuditCampaignId;
    /** New members and re-added ones. */
    added: number;
    /** Added with no email in D4H, so Send can't reach them yet. Always 0 on an `Officer` campaign. */
    noEmail: number;
};

/**
 * Add members of the campaign's D4H team to it (decision 7 of the campaigns plan). Members and
 * their held items come from the D4H team snapshotted at create, held items against the
 * campaign's stored templates (`snapshotCampaignMembers`).
 *
 * - **A new member** gets a Draft `FormInstance` with the pre-filled answer and a request.
 * - **A withdrawn member** is re-added: the same request, `withdrawnAt` cleared and their name
 *   and email refreshed from D4H. Their held items, answers and progress are kept. In a `Member`
 *   campaign, a form an officer holds is handed back to them.
 *
 * Nobody is emailed (decision 2 of the no-Draft plan): they're `Unsent` until the next Send, or `NoEmail` when D4H has no email for them. An `Officer` campaign emails no one: they're
 * all `Unsent`, email or not. Every entry joins one `i3-audit-add-members` batch.
 *
 * @throws NotFoundError if the campaign isn't in the organization, or the token doesn't reach its
 * D4H team.
 * @throws ValidationError if the campaign isn't Active, no member is given, one is already in the
 * campaign (and not withdrawn), one isn't in the D4H team, or the campaign would go over
 * `I3_AUDIT_RECIPIENTS_MAX` members (withdrawn ones not counted).
 * @throws ConflictError if the campaign was archived or deleted since it was read.
 */
export async function addMembers(
    ctx: OrgServiceContext,
    {
        accessToken,
        campaignId,
        d4hMemberIds,
    }: {
        accessToken: D4HAccessToken_ServerOnly;
        campaignId: I3AuditCampaignId;
        d4hMemberIds: readonly number[];
    },
): Promise<I3AuditAddResult> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: {
            name: true,
            d4hTeamId: true,
            d4hTeamName: true,
            templates: true,
            auditor: true,
            status: true,
            requests: {
                select: { id: true, d4hMemberId: true, memberName: true, withdrawnAt: true },
            },
        },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);
    requireActive(campaign);

    const memberIds = [...new Set(d4hMemberIds)];
    // Checked before D4H is read, and again under the lock (below).
    const firstRead = checkAddable(campaign.requests, memberIds);

    const recipients = await readTeamRecipients(accessToken, campaign.d4hTeamId, {
        // A re-added member's email is refreshed from D4H: read it fresh, so one just fixed
        // there is the one used.
        fresh: memberIds.some((memberId) => firstRead.has(memberId)),
    });
    const { members: snapshots } = await snapshotCampaignMembers(ctx, {
        accessToken,
        d4hTeamId: campaign.d4hTeamId,
        templates: z.array(I3AuditTemplate).parse(campaign.templates),
        members: recipients,
    });
    const snapshotByMember = new Map(snapshots.map((snapshot) => [snapshot.member.id, snapshot]));
    const chosen = memberIds.map((memberId) => {
        const snapshot = snapshotByMember.get(memberId);
        if (!snapshot) {
            // Most likely they left the team since the list was read.
            throw new ValidationError(
                `D4H member ${memberId} isn't in ${campaign.d4hTeamName}. Refresh and try again.`,
            );
        }
        return snapshot;
    });

    const emailsMembers = campaign.auditor === "Member";
    /** Whether a member can't be emailed and should be: an `Officer` campaign emails no one. */
    const lacksEmail = (member: { email: string | null }) => emailsMembers && member.email === null;
    const campaignRef = {
        objectType: "I3AuditCampaign",
        objectId: campaignId,
        role: "context",
    } as const;

    await ctx.prisma.$transaction(
        async (tx) => {
            await lockCampaign(ctx, tx, { id: campaignId, name: campaign.name });
            // Read again under the lock: an add that ran meanwhile may have added one of these
            // members, re-added one, or brought the campaign near its cap.
            const requestByMember = checkAddable(
                await tx.i3AuditRequest.findMany({
                    where: { campaignId },
                    select: { id: true, d4hMemberId: true, memberName: true, withdrawnAt: true },
                }),
                memberIds,
            );
            const batch = await createLogBatch(
                { operationKey: "i3-audit-add-members", userId: ctx.userId },
                tx,
            );
            const batchCtx = withBatch(ctx, batch.id);

            const added = chosen.map(({ member, heldItems, response }) => {
                const prior = requestByMember.get(member.id);
                const deliveryStatus: I3AuditDeliveryStatus = lacksEmail(member)
                    ? "NoEmail"
                    : "Unsent";
                return {
                    member,
                    heldItems,
                    response,
                    id: prior ? I3AuditRequestId.schema.parse(prior.id) : I3AuditRequestId.create(),
                    reAdded: prior !== undefined,
                    formInstanceId: FormInstanceId.create(),
                    deliveryStatus,
                };
            });
            const created = added.filter((entry) => !entry.reAdded);

            // Re-added: the held items stay, since the saved answers refer to them.
            for (const { id, member, deliveryStatus } of added.filter((entry) => entry.reAdded)) {
                await tx.i3AuditRequest.update({
                    where: { id, organizationId: ctx.organizationId },
                    data: {
                        withdrawnAt: null,
                        memberName: member.name,
                        email: member.email,
                        deliveryStatus,
                        ...(emailsMembers && { formInstance: { update: { userId: null } } }),
                    },
                });
            }
            if (created.length > 0) {
                // One `now` for both: `isUntouched` reads "never saved" as `updatedAt` equal to
                // `createdAt`, so it mustn't depend on Prisma stamping them alike.
                const now = new Date();
                await tx.formInstance.createMany({
                    data: created.map(({ formInstanceId, response }) => ({
                        id: formInstanceId,
                        formKey: I3AuditForm.formKey,
                        organizationId: ctx.organizationId,
                        userId: null,
                        formData: response,
                        formStatus: "Draft",
                        createdAt: now,
                        updatedAt: now,
                    })),
                });
                await tx.i3AuditRequest.createMany({
                    data: created.map(
                        ({ id, member, heldItems, deliveryStatus, formInstanceId }) => ({
                            id,
                            organizationId: ctx.organizationId,
                            campaignId,
                            d4hMemberId: member.id,
                            memberName: member.name,
                            email: member.email,
                            heldItems,
                            deliveryStatus,
                            formInstanceId,
                        }),
                    ),
                });
            }
            for (const { id, member, reAdded } of added) {
                const noEmail = lacksEmail(member) ? ": no email in D4H" : "";
                await batchCtx.logEvent(
                    {
                        action: reAdded ? "Update" : "Create",
                        objectType: "I3AuditRequest",
                        objectId: id,
                        description: reAdded
                            ? `Audit re-added for ${member.name}${noEmail}`
                            : `Audit for ${member.name}${noEmail}`,
                        refs: [campaignRef],
                    },
                    tx,
                );
            }
        },
        { timeout: MEMBER_WRITES_TIMEOUT_MS },
    );

    const noEmail = chosen.filter(({ member }) => lacksEmail(member)).length;
    return { campaignId, added: chosen.length, noEmail };
}

/** What `removeRequest` did: deleted the member's request, or withdrew them. */
export type I3AuditRemoveOutcome = "Removed" | "Withdrawn";

/** What `removeRequest` reads to choose between deleting and withdrawing. */
const removalSelect = {
    memberName: true,
    withdrawnAt: true,
    sentAt: true,
    openedAt: true,
    tokenHash: true,
    formInstanceId: true,
    audit: { select: { id: true } },
    formInstance: { select: { userId: true, createdAt: true, updatedAt: true } },
} as const satisfies Prisma.I3AuditRequestSelect;

/**
 * Whether a member was never emailed and has no answers (decision 10 of the no-Draft plan): never
 * sent or opened, no `Pending` token that may have gone out, no audit, no officer holding the form,
 * and the form never saved since it was created. A claim or a hand-back saves the form too, so such
 * a member counts as having answers: the safe side.
 */
function isUntouched(
    request: Prisma.I3AuditRequestGetPayload<{ select: typeof removalSelect }>,
): boolean {
    const { formInstance } = request;
    return (
        request.sentAt === null &&
        request.openedAt === null &&
        request.tokenHash === null &&
        request.audit === null &&
        formInstance.userId === null &&
        formInstance.updatedAt.getTime() === formInstance.createdAt.getTime()
    );
}

/**
 * Take a member off an Active campaign (decisions 5, 10 and 13 of the no-Draft plan). One who was
 * never emailed and has no answers (`isUntouched`) has their request and form instance deleted,
 * logged as a `Delete`. Anyone else is withdrawn (`withdrawIn`), logged as an `Update`.
 *
 * The delete runs under `lockCampaign`, which a send and a claim take too, and the conditions are
 * checked again under it: a member sent or claimed since the first read is withdrawn instead.
 *
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ValidationError if the campaign isn't Active, or the member is already withdrawn.
 * @throws ConflictError if the campaign was archived or deleted, or the member removed, since it was
 * read.
 */
export async function removeRequest(
    ctx: OrgServiceContext,
    requestId: I3AuditRequestId,
): Promise<{ campaignId: I3AuditCampaignId; outcome: I3AuditRemoveOutcome }> {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: {
            ...removalSelect,
            campaignId: true,
            campaign: { select: { name: true, status: true } },
        },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);
    requireActive(request.campaign);
    if (request.withdrawnAt !== null) {
        throw new ValidationError(`${request.memberName} is already withdrawn.`);
    }
    const campaignId = I3AuditCampaignId.schema.parse(request.campaignId);
    const campaign = { id: campaignId, name: request.campaign.name };

    if (!isUntouched(request)) {
        await ctx.prisma.$transaction((tx) => withdrawIn(ctx, tx, requestId, request, campaign));
        return { campaignId, outcome: "Withdrawn" };
    }

    const outcome = await ctx.prisma.$transaction(async (tx): Promise<I3AuditRemoveOutcome> => {
        await lockCampaign(ctx, tx, campaign);
        // Again under the lock: a send or a claim that ran since the first read is seen.
        const current = await tx.i3AuditRequest.findFirst({
            where: { id: requestId, organizationId: ctx.organizationId },
            select: removalSelect,
        });
        if (!current) {
            throw new ConflictError(
                `Audit Campaign ${campaign.name} changed meanwhile. Refresh and try again.`,
            );
        }
        if (!isUntouched(current)) {
            await withdrawIn(ctx, tx, requestId, current, campaign);
            return "Withdrawn";
        }
        await tx.i3AuditRequest.delete({
            where: { id: requestId, organizationId: ctx.organizationId },
        });
        await tx.formInstance.delete({ where: { id: current.formInstanceId } });
        await ctx.logEvent(
            {
                action: "Delete",
                objectType: "I3AuditRequest",
                objectId: requestId,
                description: `Audit for ${current.memberName} removed`,
                refs: [{ objectType: "I3AuditCampaign", objectId: campaignId, role: "context" }],
            },
            tx,
        );
        return "Removed";
    });
    return { campaignId, outcome };
}

/**
 * Withdraw a member, in `tx`: their link is cleared at once, so it stops working, and the request
 * and any answers are kept (decision 6 of the campaigns plan). Logged as one entry. Re-adding them
 * (`addMembers`) is the only way back to a link.
 *
 * @throws ValidationError if the member is already withdrawn.
 * @throws ConflictError if the campaign was archived or deleted since it was read.
 */
async function withdrawIn(
    ctx: OrgServiceContext,
    tx: Prisma.TransactionClient,
    requestId: I3AuditRequestId,
    request: { memberName: string },
    campaign: { id: I3AuditCampaignId; name: string },
): Promise<void> {
    // Only while not withdrawn, and the campaign still Active: a withdraw that ran meanwhile
    // isn't logged twice, and an archive or delete that ran meanwhile refuses it.
    const { count } = await tx.i3AuditRequest.updateMany({
        where: {
            id: requestId,
            organizationId: ctx.organizationId,
            withdrawnAt: null,
            campaign: { status: "Active" },
        },
        data: { withdrawnAt: new Date(), tokenHash: null, expiresAt: null },
    });
    if (count === 0) {
        const current = await tx.i3AuditRequest.findFirst({
            where: { id: requestId, organizationId: ctx.organizationId },
            select: { withdrawnAt: true },
        });
        if (current?.withdrawnAt === null) {
            throw new ConflictError(
                `Audit Campaign ${campaign.name} changed meanwhile. Refresh and try again.`,
            );
        }
        throw new ValidationError(`${request.memberName} is already withdrawn.`);
    }
    await ctx.logEvent(
        {
            action: "Update",
            objectType: "I3AuditRequest",
            objectId: requestId,
            description: `Audit withdrawn from ${request.memberName}`,
            refs: [{ objectType: "I3AuditCampaign", objectId: campaign.id, role: "context" }],
        },
        tx,
    );
}

// Archive, restore, delete, recover

/** A status change of a campaign: the statuses it's allowed from, and what it logs. */
type StatusChange = {
    from: readonly RecordStatus[];
    to: RecordStatus;
    action: "Archive" | "Restore" | "Delete" | "Recover";
    /** As the refusal reads: "can't be <verb>". */
    verb: string;
    /** Refuse it once the campaign has an audit. */
    requireNoAudits?: boolean;
};

/**
 * Refuse to delete a campaign once any member, withdrawn or not, has submitted an audit: audits are
 * kept, so it could never be purged.
 *
 * @throws ValidationError if the campaign has an audit.
 */
async function requireNoAudits(
    db: Pick<Prisma.TransactionClient, "i3Audit">,
    campaign: { id: I3AuditCampaignId; name: string },
): Promise<void> {
    const count = await db.i3Audit.count({ where: { campaignId: campaign.id } });
    if (count > 0) {
        throw new ValidationError(
            `Audit Campaign ${campaign.name} has submitted audits, so it can't be deleted. Archive it instead.`,
        );
    }
}

/**
 * Move a campaign from one of `change.from` to `change.to`, logged as one entry (decisions 3
 * and 8 of `docs/plans/2026-11-30-self-audit-archive.md`). Guarded on the status it was read in,
 * so a change that lands meanwhile writes no log entry. Touches no D4H.
 *
 * @throws NotFoundError if the campaign isn't in the organization.
 * @throws ValidationError if its status isn't one of `change.from`, or it has an audit and
 * `change.requireNoAudits` is set.
 * @throws ConflictError if its status changed since it was read.
 */
async function changeStatus(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
    change: StatusChange,
): Promise<{ campaignId: I3AuditCampaignId }> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: { name: true, status: true },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);
    if (!change.from.includes(campaign.status)) {
        throw new ValidationError(
            `Audit Campaign ${campaign.name} is ${campaign.status}, so it can't be ${change.verb}.`,
        );
    }
    if (change.requireNoAudits) {
        await requireNoAudits(ctx.prisma, { id: campaignId, name: campaign.name });
    }

    await ctx.prisma.$transaction(async (tx) => {
        // Only while still as read: a change that ran meanwhile isn't logged twice.
        const { count } = await tx.i3AuditCampaign.updateMany({
            where: {
                id: campaignId,
                organizationId: ctx.organizationId,
                status: campaign.status,
            },
            data: { status: change.to },
        });
        if (count === 0) {
            throw new ConflictError(
                `Audit Campaign ${campaign.name} changed meanwhile. Refresh and try again.`,
            );
        }
        // Again, now the update holds the campaign's row, which a submit locks first: one that
        // landed since the first check is seen, and a later one finds the campaign not Active.
        if (change.requireNoAudits) {
            await requireNoAudits(tx, { id: campaignId, name: campaign.name });
        }
        await ctx.logEvent(
            { action: change.action, objectType: "I3AuditCampaign", objectId: campaignId },
            tx,
        );
    });
    return { campaignId };
}

/**
 * Archive an Active campaign. It's read-only until restored.
 *
 * @throws NotFoundError if the campaign isn't in the organization.
 * @throws ValidationError if it isn't Active.
 * @throws ConflictError if its status changed since it was read.
 */
export async function archiveCampaign(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<{ campaignId: I3AuditCampaignId }> {
    return await changeStatus(ctx, campaignId, {
        from: ["Active"],
        to: "Archived",
        action: "Archive",
        verb: "archived",
    });
}

/**
 * Restore an Archived campaign to Active.
 *
 * @throws NotFoundError if the campaign isn't in the organization.
 * @throws ValidationError if it isn't Archived (a Deleted one is recovered instead).
 * @throws ConflictError if its status changed since it was read.
 */
export async function restoreCampaign(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<{ campaignId: I3AuditCampaignId }> {
    return await changeStatus(ctx, campaignId, {
        from: ["Archived"],
        to: "Active",
        action: "Restore",
        verb: "restored",
    });
}

/**
 * Delete a campaign, Active or Archived, to the Rubbish bin, whether or not anyone was sent theirs
 * (decision 15 of the no-Draft plan). Its requests are kept until it's purged. One with a submitted
 * audit can only be archived.
 *
 * @throws NotFoundError if the campaign isn't in the organization.
 * @throws ValidationError if it's already Deleted, or has a submitted audit.
 * @throws ConflictError if its status changed since it was read.
 */
export async function deleteCampaign(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<{ campaignId: I3AuditCampaignId }> {
    return await changeStatus(ctx, campaignId, {
        from: ["Active", "Archived"],
        to: "Deleted",
        action: "Delete",
        verb: "deleted",
        requireNoAudits: true,
    });
}

/**
 * Recover a Deleted campaign from the Rubbish bin, to Active.
 *
 * @throws NotFoundError if the campaign isn't in the organization.
 * @throws ValidationError if it isn't Deleted.
 * @throws ConflictError if its status changed since it was read.
 */
export async function recoverCampaign(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<{ campaignId: I3AuditCampaignId }> {
    return await changeStatus(ctx, campaignId, {
        from: ["Deleted"],
        to: "Active",
        action: "Recover",
        verb: "recovered",
    });
}

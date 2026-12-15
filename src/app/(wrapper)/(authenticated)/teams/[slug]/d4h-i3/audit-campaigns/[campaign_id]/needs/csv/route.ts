/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs/csv
 */

import { notFound } from "next/navigation";

import { TRPCError } from "@trpc/server";

import { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, trpc } from "@/trpc/server";

type Ctx = { params: Promise<{ slug: string; campaign_id: string }> };

/**
 * One of the team's audit campaigns' needs report as a CSV download, a row per need. No team
 * layout wraps a route handler, so this runs the team entry gate itself; the procedures check the
 * caller's org roles.
 */
export async function GET(_request: Request, { params }: Ctx) {
    const { slug, campaign_id } = await params;
    const { organization, team, settings } = await requireTeam(slug);
    if (!team.d4h) notFound();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) notFound();

    const parsed = I3AuditCampaignId.schema.safeParse(campaign_id);
    if (!parsed.success) notFound();
    const campaignId = parsed.data;
    const organizationId = organization.id;

    try {
        const campaign = await fetchQuery(
            trpc.i3AuditCampaigns.getCampaign.queryOptions({ organizationId, campaignId }),
        );
        // Another team's campaign isn't downloadable from this one.
        if (campaign.team.id !== team.id) notFound();

        const csv = await fetchQuery(
            trpc.i3AuditCampaigns.getNeedsReportCsv.queryOptions({ organizationId, campaignId }),
        );
        const date = new Date().toISOString().slice(0, 10);
        return new Response(csv, {
            headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": `attachment; filename="i3-audit-needs-${campaignId}-${date}.csv"`,
                "Cache-Control": "private, no-store",
            },
        });
    } catch (error) {
        // `fetchQuery` already turns FORBIDDEN into Next's 403 and NOT_FOUND into its 404 (and
        // `notFound()` above throws through here). `requireTeam` redirects an expired session to
        // sign in before this runs, so an UNAUTHORIZED here is only a fallback.
        if (error instanceof TRPCError && error.code === "UNAUTHORIZED") {
            return new Response("Sign in first.", { status: 401 });
        }
        throw error;
    }
}

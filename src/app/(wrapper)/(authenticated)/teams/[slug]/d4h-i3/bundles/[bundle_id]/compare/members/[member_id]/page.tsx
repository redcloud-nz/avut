/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/bundles/[bundle_id]/compare/members/[member_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { D4HI3Module_BundleMemberComparison } from "@/modules/d4h-i3/components/bundles/bundle-member-comparison";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/bundles/[bundle_id]/compare/members/[member_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Member Comparison ${TITLE_SEPARATOR} D4H I3` };

/**
 * One member's row of a bundle comparison, line by line with the items that match. It reads the
 * same queries as the matrix, so without a D4H token they fail and the module's error boundary
 * explains.
 */
export default function Team_D4HI3_BundleMemberComparison_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={3} mainCards={2} secondaryCards={0} />
                }
            >
                <MemberComparisonLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function MemberComparisonLoader({ params }: Pick<Props, "params">) {
    const { slug, bundle_id, member_id } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const bundleId = I3BundleId.parse(bundle_id) ?? notFound();
    const teamId = team.d4h.d4hTeamId;

    const memberId = Number(member_id);
    if (!Number.isInteger(memberId)) notFound();

    const organizationId = organization.id;
    await fetchQuery(trpc.i3Bundles.getBundle.queryOptions({ organizationId, bundleId }));
    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId }));
    prefetch(trpc.d4hApi.listTeamMembers.queryOptions({ organizationId, teamId }));
    prefetch(trpc.d4hApi.listTeamIssuedEquipment.queryOptions({ organizationId, teamId }));
    prefetch(trpc.i3.listTemplateFits.queryOptions({ organizationId, teamId }));

    return (
        <HydrateClient>
            <D4HI3Module_BundleMemberComparison
                bundleId={bundleId}
                teamId={teamId}
                memberId={memberId}
            />
        </HydrateClient>
    );
}

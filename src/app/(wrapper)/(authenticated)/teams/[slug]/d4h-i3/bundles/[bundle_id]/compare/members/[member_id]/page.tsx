/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/bundles/[bundle_id]/compare/members/[member_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { D4HI3Module_BundleMemberComparison } from "@/modules/d4h-i3/components/bundles/bundle-member-comparison";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Member Comparison ${TITLE_SEPARATOR} D4H I3` };

/**
 * One member's row of a bundle comparison, line by line with the items that match. It reads the
 * same queries as the matrix, so without a D4H token they fail and the module's error boundary
 * explains.
 */
export default async function Team_D4HI3_BundleMemberComparison_Page(
    props: PageProps<"/teams/[slug]/d4h-i3/bundles/[bundle_id]/compare/members/[member_id]">,
) {
    const { slug, bundle_id, member_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const bundleId = I3BundleId.schema.parse(bundle_id);
    const teamId = team.d4h.d4hTeamId;

    const memberId = Number(member_id);
    if (!Number.isInteger(memberId)) notFound();

    const organizationId = organization.id;
    prefetch(trpc.i3Bundles.getBundle.queryOptions({ organizationId, bundleId }));
    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId }));
    prefetch(trpc.d4hApi.listTeamMembers.queryOptions({ organizationId, teamId }));
    prefetch(trpc.d4hApi.listTeamIssuedEquipment.queryOptions({ organizationId, teamId }));
    prefetch(trpc.i3.listTemplateFits.queryOptions({ organizationId, teamId }));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_BundleMemberComparison
                    bundleId={bundleId}
                    teamId={teamId}
                    memberId={memberId}
                />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}

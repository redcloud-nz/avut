/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audits/drafts/[instance_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_DraftAudit_Content } from "@/modules/d4h-i3/components/audits/draft-audit-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/audits/drafts/[instance_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

const FALLBACK_TITLE = `Audit ${TITLE_SEPARATOR} D4H I3`;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, instance_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h, id: teamId } = await getTeamBySlug(slug);
    if (!d4h) return { title: FALLBACK_TITLE };

    // D4H I3 off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return { title: FALLBACK_TITLE };

    const formInstanceId = FormInstanceId.parse(instance_id) ?? notFound();
    const draft = await fetchQuery(
        trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
    );
    // Another team's draft: the page renders the 404.
    if (draft.team.id !== teamId) return { title: FALLBACK_TITLE };

    // The team layout's title template adds the team's name.
    return { title: `${draft.memberName} ${TITLE_SEPARATOR} Audits` };
}

/** One of the caller's draft audits for the team. `i3Audits` checks the caller's org roles. */
export default function Team_D4HI3_DraftAudit_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={0} />}>
                <DraftAuditLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function DraftAuditLoader({ params }: Pick<Props, "params">) {
    const { slug, instance_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const formInstanceId = FormInstanceId.parse(instance_id) ?? notFound();

    // Lands in the request-scoped cache, so the content's `getDraft` read is a hit.
    const draft = await fetchQuery(
        trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
    );
    // Another team's draft isn't shown from this one.
    if (draft.team.id !== team.id) notFound();

    return (
        <HydrateClient>
            <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />
        </HydrateClient>
    );
}

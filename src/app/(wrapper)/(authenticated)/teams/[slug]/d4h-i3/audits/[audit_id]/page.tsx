/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audits/[audit_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_Audit_Content } from "@/modules/d4h-i3/components/audits/audit-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/audits/[audit_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

const FALLBACK_TITLE = `Audit ${TITLE_SEPARATOR} D4H I3`;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, audit_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h, id: teamId } = await getTeamBySlug(slug);
    if (!d4h) return { title: FALLBACK_TITLE };

    // D4H I3 off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return { title: FALLBACK_TITLE };

    const auditId = I3AuditId.parse(audit_id) ?? notFound();
    const audit = await fetchQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );
    // Another team's audit: the page renders the 404.
    if (audit.team.id !== teamId) return { title: FALLBACK_TITLE };

    // The team layout's title template adds the team's name.
    return { title: `${audit.memberName} ${TITLE_SEPARATOR} Audits` };
}

/** One of the team's submitted audits. `i3Audits` checks the caller's org roles. */
export default function Team_D4HI3_Audit_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={0} />}>
                <AuditLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditLoader({ params }: Pick<Props, "params">) {
    const { slug, audit_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const auditId = I3AuditId.parse(audit_id) ?? notFound();

    // Lands in the request-scoped cache, so the content's `getAudit` read is a hit.
    // `listAuditDifferences` isn't prefetched: it reads D4H live with the caller's token, and when
    // there's none its PRECONDITION_FAILED has to reach the client, which shows the no-token alert.
    const audit = await fetchQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );
    // Another team's audit isn't shown from this one.
    if (audit.team.id !== team.id) notFound();

    return (
        <HydrateClient>
            <D4HI3Module_Audit_Content auditId={auditId} />
        </HydrateClient>
    );
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audits/[audit_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_Audit_Content } from "@/modules/d4h-i3/components/audits/audit-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/audits/[audit_id]">;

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

    const auditId = I3AuditId.schema.parse(audit_id);
    const audit = await fetchQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );
    // Another team's audit: the page renders the 404.
    if (audit.team.id !== teamId) return { title: FALLBACK_TITLE };

    // The team layout's title template adds the team's name.
    return { title: `${audit.memberName} ${TITLE_SEPARATOR} Audits` };
}

/** One of the team's submitted audits. `i3Audits` checks the caller's org roles. */
export default async function Team_D4HI3_Audit_Page(props: Props) {
    const { slug, audit_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const auditId = I3AuditId.schema.parse(audit_id);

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
            <Std.ScrollContainer>
                <D4HI3Module_Audit_Content auditId={auditId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}

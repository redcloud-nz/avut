/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/templates/[template_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { D4HI3Module_Template_Content } from "@/modules/d4h-i3/components/templates/template-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/templates/[template_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

const FALLBACK_TITLE = `Template ${TITLE_SEPARATOR} D4H I3`;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, template_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h } = await getTeamBySlug(slug);
    if (!d4h) return {};

    // D4H I3 off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return { title: FALLBACK_TITLE };

    const templateId = I3TemplateId.parse(template_id) ?? notFound();

    const template = await fetchQuery(
        trpc.i3.getTemplate.queryOptions({ organizationId: organization.id, templateId }),
    );
    // `fetchQuery` turns a missing or forbidden record into the 404/403 page.
    // The team layout's title template adds the team's name.
    return { title: `${template.name} ${TITLE_SEPARATOR} D4H I3` };
}

/** A template, read-only. It reads no D4H data beyond optional extras, so it works without a token. */
export default function Team_D4HI3_Template_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={0} />}>
                    <TemplateLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function TemplateLoader({ params }: Pick<Props, "params">) {
    const { slug, template_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const templateId = I3TemplateId.parse(template_id) ?? notFound();

    const organizationId = organization.id;
    await fetchQuery(trpc.i3.getTemplate.queryOptions({ organizationId, templateId }));
    prefetch(trpc.i3.listTemplateVariants.queryOptions({ organizationId, templateId }));

    return (
        <HydrateClient>
            <D4HI3Module_Template_Content templateId={templateId} />
        </HydrateClient>
    );
}

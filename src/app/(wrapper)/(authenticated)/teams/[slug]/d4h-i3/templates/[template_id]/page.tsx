/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/templates/[template_id]
 */

import { Metadata } from "next";
import { connection } from "next/server";

import { TRPCError } from "@trpc/server";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { D4HI3Module_Template_Content } from "@/modules/d4h-i3/components/templates/template-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/templates/[template_id]">;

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

    const templateId = I3TemplateId.schema.parse(template_id);

    try {
        const template = await fetchQuery(
            trpc.i3.getTemplate.queryOptions({ organizationId: organization.id, templateId }),
        );
        // The team layout's title template adds the team's name.
        return { title: `${template.name} ${TITLE_SEPARATOR} D4H I3` };
    } catch (error) {
        // No permission or no such template: keep a usable title, and let the page explain.
        if (error instanceof TRPCError) return { title: FALLBACK_TITLE };
        throw error;
    }
}

/** A template, read-only. It reads no D4H data beyond optional extras, so it works without a token. */
export default async function Team_D4HI3_Template_Page(props: Props) {
    const { slug, template_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const templateId = I3TemplateId.schema.parse(template_id);

    const organizationId = organization.id;
    prefetch(trpc.i3.getTemplate.queryOptions({ organizationId, templateId }));
    prefetch(trpc.i3.listTemplateVariants.queryOptions({ organizationId, templateId }));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_Template_Content templateId={templateId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}

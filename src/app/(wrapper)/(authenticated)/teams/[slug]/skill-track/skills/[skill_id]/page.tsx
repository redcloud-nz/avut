/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track/skills/[skill_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillId } from "@/lib/schemas/skill";
import { SkillTrack_Skill_Content } from "@/modules/skill-track/components/skill-content";
import { isTeamModuleUsable } from "@/server/module-flags";
import { getTeamAccess, requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/skill-track/skills/[skill_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, skill_id } = await props.params;
    const skillId = SkillId.parse(skill_id) ?? notFound();
    // Not `requireTeam`: metadata must not redirect. A viewer the team refuses gets the page's
    // 404, so the title reads no record for them.
    const access = await getTeamAccess(slug);
    if (!access) return {};
    const { organization, settings } = access;
    // Skill Track off for the org: the client gate shows that, so don't fetch (and throw) here.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return {};

    const skill = await fetchQuery(
        trpc.skillPackageSubscriptions.getSkill.queryOptions({
            organizationId: organization.id,
            skillId,
        }),
    );

    return { title: `${skill.name} ${TITLE_SEPARATOR} Skills` };
}

export default function SkillTrack_Skill_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={2} />}>
                <SkillLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillLoader({ params }: Pick<Props, "params">) {
    const { slug, skill_id } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;
    const skillId = SkillId.parse(skill_id) ?? notFound();

    await fetchQuery(
        trpc.skillPackageSubscriptions.getSkill.queryOptions({
            organizationId: organization.id,
            skillId,
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_Skill_Content skillId={skillId} />
        </HydrateClient>
    );
}

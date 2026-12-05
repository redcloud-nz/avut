/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag/rules/[rule_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNagRuleId } from "@/lib/schemas/d4h-nag";
import { D4HNag_Rule_Content } from "@/modules/d4h-nag/components/rule-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-nag/rules/[rule_id]">;

const MODULE_TITLE = "D4H Attendance Reminders";

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, rule_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h, id: teamId } = await getTeamBySlug(slug);
    if (!d4h) return { title: MODULE_TITLE };

    // Module off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-nag"))) return { title: MODULE_TITLE };

    const ruleId = D4HNagRuleId.schema.parse(rule_id);
    const rule = await fetchQuery(
        trpc.d4hNag.getRule.queryOptions({ organizationId: organization.id, ruleId }),
    );
    // Another team's rule: the page renders the 404.
    if (rule.team.id !== teamId) return { title: MODULE_TITLE };

    // The team layout's title template adds the team's name.
    return { title: `${rule.schedule} ${TITLE_SEPARATOR} ${MODULE_TITLE}` };
}

/** One of the team's reminder rules, with its runs. */
export default async function Team_D4HNag_Rule_Page(props: Props) {
    const { slug, rule_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-nag"))) return null;

    const ruleId = D4HNagRuleId.schema.parse(rule_id);

    // Started before awaiting `getRule`, so the two reads run side by side.
    prefetch(trpc.d4hNag.listRuns.queryOptions({ organizationId: organization.id, ruleId }));

    // Lands in the request-scoped cache, so the content's `getRule` read is a hit.
    const rule = await fetchQuery(
        trpc.d4hNag.getRule.queryOptions({ organizationId: organization.id, ruleId }),
    );
    // Another team's rule isn't shown from this one (unlike Skill Track's foreign sessions).
    if (rule.team.id !== team.id) notFound();

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <D4HNag_Rule_Content ruleId={ruleId} />
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}

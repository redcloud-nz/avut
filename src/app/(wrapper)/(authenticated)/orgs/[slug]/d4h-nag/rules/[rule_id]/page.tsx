/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-nag/rules/[rule_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNagRuleId } from "@/lib/schemas/d4h-nag";
import { D4HNag_Rule_Content } from "@/modules/d4h-nag/components/rule-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-nag/rules/[rule_id]">;

export const instant = true;

const MODULE_TITLE = "D4H Attendance Reminders";

// As on the rules page, nothing renders or is fetched for an org that can't use the module; the
// layout's `OrganizationModuleGate` throws the "not enabled" error beside it.

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, rule_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-nag"))) return {};

    const ruleId = D4HNagRuleId.parse(rule_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);
    const rule = await fetchQuery(
        trpc.d4hNag.getRule.queryOptions({ organizationId: organization.id, ruleId }),
    );

    return {
        title: `${rule.team.name}: ${rule.schedule} ${TITLE_SEPARATOR} ${MODULE_TITLE}`,
    };
}

export default function D4HNag_Rule_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense
                    fallback={
                        <SaratogaDetail_Skeleton breadcrumbs={1} mainCards={1} secondaryCards={1} />
                    }
                >
                    <RuleLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function RuleLoader({ params }: Pick<Props, "params">) {
    const { slug, rule_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-nag"))) return null;

    const ruleId = D4HNagRuleId.parse(rule_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    // Started before awaiting `getRule`, so the two reads run side by side.
    prefetch(trpc.d4hNag.listRuns.queryOptions({ organizationId: organization.id, ruleId }));
    await fetchQuery(trpc.d4hNag.getRule.queryOptions({ organizationId: organization.id, ruleId }));

    return (
        <HydrateClient>
            <D4HNag_Rule_Content ruleId={ruleId} />
        </HydrateClient>
    );
}

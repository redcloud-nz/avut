/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-nag/runs/[run_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNagRunId } from "@/lib/schemas/d4h-nag";
import { D4HNag_Run_Content } from "@/modules/d4h-nag/components/run-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-nag/runs/[run_id]">;

export const instant = true;

const MODULE_TITLE = "D4H Attendance Reminders";

// As on the rules page, nothing renders or is fetched for an org that can't use the module; the
// layout's `OrganizationModuleGate` throws the "not enabled" error beside it.

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, run_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-nag"))) return {};

    const runId = D4HNagRunId.parse(run_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);
    const run = await fetchQuery(
        trpc.d4hNag.getRun.queryOptions({ organizationId: organization.id, runId }),
    );

    return {
        title: `${run.dryRun ? "Dry Run" : "Run"}: ${run.teamName} ${TITLE_SEPARATOR} ${MODULE_TITLE}`,
    };
}

export default function D4HNag_Run_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={2} mainCards={1} secondaryCards={1} />
                }
            >
                <RunLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function RunLoader({ params }: Pick<Props, "params">) {
    const { slug, run_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-nag"))) return null;

    const runId = D4HNagRunId.parse(run_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(trpc.d4hNag.getRun.queryOptions({ organizationId: organization.id, runId }));

    return (
        <HydrateClient>
            <D4HNag_Run_Content runId={runId} />
        </HydrateClient>
    );
}

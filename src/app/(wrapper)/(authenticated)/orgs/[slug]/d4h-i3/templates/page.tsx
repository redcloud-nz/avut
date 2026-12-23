/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/templates
 */

import { Suspense } from "react";

import { Saratoga } from "@/components/blocks/saratoga";
import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { Protect } from "@/components/protect";
import { D4HI3Module_CreateTemplate_Dialog } from "@/modules/d4h-i3/components/templates/create-template";
import { D4HI3Module_TemplateList } from "@/modules/d4h-i3/components/templates/templates-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/templates">;

export const instant = true;

export const metadata = {
    title: "I3 Templates",
};

export default function D4HI3Module_TemplateList_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="I3 Templates" actions={1} />}>
                    <TemplatesLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function TemplatesLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.i3.listTemplates.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <Saratoga.Root>
                <Saratoga.Header>
                    <Saratoga.Title>I3 Templates</Saratoga.Title>
                    <Saratoga.Actions>
                        <Protect permissions={{ i3Template: ["create"] }}>
                            <D4HI3Module_CreateTemplate_Dialog />
                        </Protect>
                    </Saratoga.Actions>
                </Saratoga.Header>
                <D4HI3Module_TemplateList />
            </Saratoga.Root>
        </HydrateClient>
    );
}

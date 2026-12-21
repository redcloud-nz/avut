/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/templates/[template_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { D4HI3Module_Template_Content } from "@/modules/d4h-i3/components/templates/template-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/templates/[template_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, template_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const templateId = I3TemplateId.parse(template_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const template = await fetchQuery(
        trpc.i3.getTemplate.queryOptions({ organizationId: organization.id, templateId }),
    );

    return { title: `${template.name} ${TITLE_SEPARATOR} I3 Templates` };
}

// A server page, so the `?action=` dialogs on this page don't remount it: a client page that read
// its params with `use(props.params)` re-suspended and flashed the page spinner (#76).
export default function D4HI3Module_Template_Page(props: Props) {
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
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const templateId = I3TemplateId.parse(template_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.i3.getTemplate.queryOptions({ organizationId: organization.id, templateId }),
    );
    prefetch(
        trpc.i3.listTemplateVariants.queryOptions({ organizationId: organization.id, templateId }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_Template_Content templateId={templateId} />
        </HydrateClient>
    );
}

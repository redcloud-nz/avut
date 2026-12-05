/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useMemo } from "react";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { D4HEquipmentCategoryLink } from "@/components/entity-links/d4h-equipment-category-link";
import { D4HEquipmentTypeLink } from "@/components/entity-links/d4h-equipment-type-link";
import { useCurrentScope } from "@/hooks/use-current-scope";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { usesOtherRecords, variantUsesOtherRecords } from "@/lib/i3-template-fit";
import { useOrganisationOnlyId } from "@/modules/d4h-i3/lib/use-organisation-only-id";
import { trpc } from "@/trpc/client";

import { D4HI3Module_OtherRecords_Badge } from "./other-records-flag";

export function D4HI3Module_TemplateList() {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();

    const { data: templates } = useSuspenseQuery(
        trpc.i3.listTemplates.queryOptions({
            organizationId: organization.id,
        }),
    );

    // The flag only shows while the organisation-only setting is on, so the D4H lists are only
    // fetched then. Team scope also needs the category and type owners: the links drop a record
    // another D4H team owns. Not suspending: a D4H failure leaves these extras out rather than
    // blanking the list.
    const organisationOnlyId = useOrganisationOnlyId();
    const inTeam = useCurrentScope()?.scope === "team";
    const catalogueQueryOpts = { enabled: organisationOnlyId != null };
    const ownerQueryOpts = { enabled: organisationOnlyId != null || inTeam };
    const { data: categories } = useQuery(
        trpc.d4hApi.listEquipmentCategories.queryOptions(
            { organizationId: organization.id },
            ownerQueryOpts,
        ),
    );
    const { data: kinds } = useQuery(
        trpc.d4hApi.listEquipmentKinds.queryOptions(
            { organizationId: organization.id },
            ownerQueryOpts,
        ),
    );
    const { data: brands } = useQuery(
        trpc.d4hApi.listEquipmentBrands.queryOptions(
            { organizationId: organization.id },
            catalogueQueryOpts,
        ),
    );
    const { data: models } = useQuery(
        trpc.d4hApi.listEquipmentModels.queryOptions(
            { organizationId: organization.id },
            catalogueQueryOpts,
        ),
    );

    /** Ids of the templates that use, or have a variant that uses, other than organisation records. */
    const flaggedIds = useMemo(() => {
        const flagged = new Set<string>();
        if (organisationOnlyId == null) return flagged;
        for (const template of templates) {
            const templateFlagged =
                categories != null &&
                kinds != null &&
                usesOtherRecords(template.d4h, { categories, kinds }, organisationOnlyId);
            const variantFlagged =
                brands != null &&
                models != null &&
                template.variants.some((variant) =>
                    variantUsesOtherRecords(variant.d4h, { brands, models }, organisationOnlyId),
                );
            if (templateFlagged || variantFlagged) flagged.add(template.id);
        }
        return flagged;
    }, [templates, organisationOnlyId, categories, kinds, brands, models]);

    return (
        <Ranger.List
            id="i3-templates"
            noun="templates"
            records={templates.toSorted((a, b) => a.name.localeCompare(b.name))}
            rowLink={(template) => ({
                href: scopedRoute(
                    {
                        organization: "/orgs/[slug]/d4h-i3/templates/[template_id]",
                        team: "/teams/[slug]/d4h-i3/templates/[template_id]",
                    },
                    { template_id: template.id },
                ),
                sharedName: `i3-template-name-${template.id}`,
            })}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    cell: (template) => template.name,
                    search: (template) => template.name,
                    width: 2,
                },
                // Its own column, as the badge takes focus and so can't sit inside the row's link.
                ...(organisationOnlyId != null
                    ? [
                          {
                              id: "check",
                              header: "Check",
                              cell: (template: (typeof templates)[number]) =>
                                  flaggedIds.has(template.id) && <D4HI3Module_OtherRecords_Badge />,
                              stacked: true,
                              width: 3,
                          },
                      ]
                    : []),
                {
                    id: "category",
                    header: "D4H Category",
                    cell: ({ d4h }) =>
                        d4h ? (
                            <D4HEquipmentCategoryLink
                                category={{
                                    id: d4h.categoryId,
                                    title: d4h.categoryTitle,
                                    owner: categories?.find((c) => c.id === d4h.categoryId)?.owner,
                                }}
                            />
                        ) : (
                            "—"
                        ),
                    width: 2,
                },
                {
                    id: "type",
                    header: "D4H Type",
                    cell: ({ d4h }) =>
                        d4h ? (
                            <D4HEquipmentTypeLink
                                type={{
                                    id: d4h.kindId,
                                    title: d4h.kindTitle,
                                    owner: kinds?.find((k) => k.id === d4h.kindId)?.owner,
                                }}
                            />
                        ) : (
                            "—"
                        ),
                    width: 2,
                },
                {
                    id: "variants",
                    width: 2,
                    header: "Variants",
                    cell: (template) => template.variants.length,
                },
            ]}
        />
    );
}

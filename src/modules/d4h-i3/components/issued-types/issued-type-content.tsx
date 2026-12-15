/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { notFound } from "next/navigation";
import * as R from "remeda";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { D4HEquipmentBrandLink } from "@/components/entity-links/d4h-equipment-brand-link";
import { D4HEquipmentItemLink } from "@/components/entity-links/d4h-equipment-item-link";
import { D4HEquipmentModelLink } from "@/components/entity-links/d4h-equipment-model-link";
import { D4HEquipmentTypeLink } from "@/components/entity-links/d4h-equipment-type-link";
import { D4HMemberLink } from "@/components/entity-links/d4h-member-link";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useTeamSlug } from "@/hooks/use-team";
import { bestQuality, checkItemQuality, qualityRulesForTemplate } from "@/lib/i3-item-quality";
import { route } from "@/lib/routes";
import { D4HEquipmentStatus } from "@/lib/schemas/d4h/equipment-item";
import { D4HI3Module_ItemQuality_Badge } from "@/modules/d4h-i3/components/item-quality-badge";
import { D4HI3Module_ReturnedBadge } from "@/modules/d4h-i3/components/returned-badge";
import { trpc } from "@/trpc/client";

/** "3 incomplete · 2 don't match", or a pass line when nothing is flagged. */
function qualitySummary(incompleteCount: number, mismatchCount: number): string {
    const parts = [
        incompleteCount > 0 ? `${incompleteCount} incomplete` : null,
        mismatchCount > 0
            ? `${mismatchCount} ${mismatchCount === 1 ? "doesn't" : "don't"} match`
            : null,
    ].filter((part) => part !== null);
    return parts.length === 0 ? "All items pass the template's checks" : parts.join(" · ");
}

/**
 * The items of one equipment type issued to the members of a team's linked D4H team, one row per
 * item sorted by holder, with a Returned badge on items waiting for their Retire task to be
 * applied. For a user who can read I3 templates, items are also judged against the type's Active
 * templates: a Check column flags incomplete and non-matching records, with a count and a Flagged tab.
 */
export function D4HI3Module_IssuedType_Content({
    teamId,
    typeId,
}: {
    teamId: number;
    typeId: number;
}) {
    const organization = useOrganization();
    const teamSlug = useTeamSlug();
    const { formatDate } = usePreferences();

    const { data: teams } = useSuspenseQuery(
        trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }),
    );
    const { data: kinds } = useSuspenseQuery(
        trpc.d4hApi.listEquipmentKinds.queryOptions({ organizationId: organization.id }),
    );

    // Check the team and type before reading the items, so either unknown shows the not-found panel.
    const team = teams.find((t) => t.id === teamId);
    const kind = kinds.find((k) => k.id === typeId);
    if (!team || !kind) notFound();

    const { data: items } = useSuspenseQuery(
        trpc.d4hApi.listTeamIssuedEquipment.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );
    const { data: returnedItemIds } = useSuspenseQuery(
        trpc.d4hTasks.listReturnedItemIds.queryOptions({ organizationId: organization.id, teamId }),
    );
    const returnedIds = new Set(returnedItemIds);

    // The quality rules come from `i3.listTemplates`, which needs `i3Template: ["view"]`, but this
    // page is open to plain members who can't read templates. So unlike the pattern in
    // docs/patterns/detail-page-data-fetching.md this is a non-suspense query, enabled only for
    // users who can read templates and not prefetched by page.tsx (that would run a FORBIDDEN call
    // for every plain member). The table renders without the Check column until it lands.
    const canViewTemplates = useHasPermission({ i3Template: ["view"] });
    const { data: templates } = useQuery({
        ...trpc.i3.listTemplates.queryOptions({ organizationId: organization.id }),
        enabled: canViewTemplates,
    });
    const rules = canViewTemplates
        ? (templates ?? [])
              .filter((template) => template.status === "Active" && template.d4h?.kindId === typeId)
              .flatMap((template) => qualityRulesForTemplate(template) ?? [])
        : [];
    const hasRules = rules.length > 0;

    const rows = R.pipe(
        items.filter((item) => item.kind.id === typeId),
        R.map((item) => ({
            id: item.id,
            item,
            holderName: item.holder.name ?? `Member #${item.holder.id}`,
            // Any one of the type's templates may be how the item was issued, so it takes the
            // best result. LOST items aren't judged.
            quality:
                item.status === "LOST"
                    ? null
                    : bestQuality(rules.map((itemRules) => checkItemQuality(item, itemRules))),
        })),
        R.sortBy(
            (row) => row.holderName,
            (row) => row.item.ref,
        ),
    );

    const judgedCount = rows.filter((row) => row.quality !== null).length;
    const incompleteCount = rows.filter((row) => row.quality?.state === "incomplete").length;
    const mismatchCount = rows.filter((row) => row.quality?.state === "mismatch").length;

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Issued Types",
                        href: route("/teams/[slug]/d4h-i3/issued-types", { slug: teamSlug }),
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title>{kind.title}</Saratoga.Title>
            </Saratoga.Header>
            <p className="text-muted-foreground text-sm">
                D4H Type: <D4HEquipmentTypeLink type={kind} />
            </p>
            {hasRules && judgedCount > 0 && (
                <p className="text-sm">{qualitySummary(incompleteCount, mismatchCount)}</p>
            )}
            <Ranger.List
                id="issued-type-items"
                noun="issued items"
                records={rows}
                emptyMessage={`No ${kind.title} is issued to members.`}
                tabs={
                    hasRules
                        ? [
                              {
                                  value: "all",
                                  label: "All",
                                  noun: "issued items",
                                  filter: () => true,
                              },
                              {
                                  value: "flagged",
                                  label: "Flagged",
                                  noun: "flagged items",
                                  filter: ({ quality }) =>
                                      quality !== null && quality.state !== "ok",
                              },
                          ]
                        : undefined
                }
                columns={[
                    {
                        id: "ref",
                        header: "Ref",
                        cell: ({ item }) => (
                            <span className="whitespace-normal">
                                <D4HEquipmentItemLink item={item} />
                                {returnedIds.has(item.id) && (
                                    <>
                                        {" "}
                                        <D4HI3Module_ReturnedBadge />
                                    </>
                                )}
                            </span>
                        ),
                        search: ({ item }) => item.ref,
                        width: 1.5,
                    },
                    {
                        id: "holder",
                        header: "Issued To",
                        cell: ({ item }) => (
                            <D4HMemberLink member={{ ...item.holder, owner: { id: teamId } }} />
                        ),
                        search: ({ holderName }) => holderName,
                        stacked: true,
                        width: 1.5,
                    },
                    ...(hasRules
                        ? [
                              {
                                  id: "check",
                                  header: "Check",
                                  cell: ({ item, quality }: (typeof rows)[number]) =>
                                      quality && (
                                          <D4HI3Module_ItemQuality_Badge
                                              result={quality}
                                              item={item}
                                          />
                                      ),
                                  stacked: true,
                                  width: 1.5,
                              },
                          ]
                        : []),
                    {
                        id: "brand",
                        header: "Brand",
                        cell: ({ item: { brand } }) =>
                            brand.id == null || !brand.title ? (
                                brand.title || "—"
                            ) : (
                                <D4HEquipmentBrandLink
                                    brand={{ id: brand.id, title: brand.title }}
                                />
                            ),
                        search: ({ item }) => item.brand.title,
                        optional: "shown",
                    },
                    {
                        id: "model",
                        header: "Model",
                        cell: ({ item: { model } }) =>
                            model?.id == null || !model.title ? (
                                model?.title || "—"
                            ) : (
                                <D4HEquipmentModelLink
                                    model={{ id: model.id, title: model.title }}
                                />
                            ),
                        search: ({ item }) => item.model?.title,
                        optional: "shown",
                    },
                    {
                        id: "serial",
                        header: "Serial Number",
                        cell: ({ item }) => item.serial,
                        search: ({ item }) => item.serial,
                        optional: "hidden",
                        width: 1.25,
                    },
                    {
                        id: "expiry",
                        header: "Expiry Date",
                        cell: ({ item }) => item.dateExpires && formatDate(item.dateExpires),
                        optional: "hidden",
                    },
                    {
                        id: "notes",
                        header: "Notes",
                        cell: ({ item }) => <span className="whitespace-normal">{item.notes}</span>,
                        width: 2,
                        optional: "hidden",
                    },
                    {
                        id: "status",
                        header: "D4H Status",
                        cell: ({ item }) => D4HEquipmentStatus.label(item.status),
                        optional: "shown",
                    },
                ]}
            />
        </Saratoga.Root>
    );
}

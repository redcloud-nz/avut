/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { SharedName } from "@/components/drilldown-transition";
import { ObjectIcons } from "@/components/icons";
import { Protect } from "@/components/protect";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { RecordStatusBadge } from "@/components/ui/status-badge";
import { useBackHotkey } from "@/hooks/use-back-hotkey";
import { useCurrentScope } from "@/hooks/use-current-scope";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { trpc } from "@/trpc/client";

import { D4HI3Module_Bundle_Lines } from "./bundle-lines";
import { D4HI3Module_Bundle_Menu } from "./bundle-menu";
import { D4HI3Module_TeamBundleCompare_ActionsCard } from "./team-bundle-compare";
import { D4HI3Module_UpdateBundle_Dialog } from "./update-bundle";

/**
 * A bundle's page. Reads no D4H data, so it works for an organization with no D4H token. In team
 * scope it's read-only, with the team's shorter trail label and a card linking to the comparison.
 */
export function D4HI3Module_Bundle_Content({ bundleId }: { bundleId: I3BundleId }) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const readOnly = useCurrentScope()?.scope === "team";

    const {
        data: { bundle, lines },
    } = useSuspenseQuery(
        trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }),
    );

    const listLabel = readOnly ? "Bundles" : "I3 Bundles";
    const listHref = scopedRoute(
        {
            organization: "/orgs/[slug]/d4h-i3/bundles",
            team: "/teams/[slug]/d4h-i3/bundles",
        },
        {},
    );
    useBackHotkey(listHref, listLabel);

    // The menu hosts the recover dialog; the banner's button is a second trigger for it.
    const [, setAction] = useQueryState("action", parseAsStringLiteral(["recover"] as const));

    const deleted = bundle.status === "Deleted";

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs drillUp items={[{ label: listLabel, href: listHref }]} />
            <Saratoga.Header>
                <Saratoga.Title badges={<RecordStatusBadge status={bundle.status} />}>
                    <SharedName name={`i3-bundle-name-${bundle.id}`}>{bundle.name}</SharedName>
                </Saratoga.Title>
            </Saratoga.Header>

            {deleted && (
                <Alert variant="warning">
                    <AlertTitle>This bundle is in the Rubbish bin</AlertTitle>
                    {!readOnly && (
                        <>
                            <AlertDescription>Recover it to change it.</AlertDescription>
                            <Protect permissions={{ i3Bundle: ["delete"] }}>
                                <AlertAction>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setAction("recover", { history: "push" })}
                                    >
                                        <ObjectIcons.Recover /> Recover
                                    </Button>
                                </AlertAction>
                            </Protect>
                        </>
                    )}
                </Alert>
            )}

            <Saratoga.Columns>
                <Saratoga.Column slot="main">
                    <RecordCard
                        label="I3 Bundle"
                        updatedAt={bundle.updatedAt}
                        action={
                            readOnly ? undefined : (
                                <>
                                    {!deleted && (
                                        <Protect permissions={{ i3Bundle: ["update"] }}>
                                            <D4HI3Module_UpdateBundle_Dialog
                                                bundle={bundle}
                                                primary
                                            />
                                        </Protect>
                                    )}
                                    <D4HI3Module_Bundle_Menu bundle={bundle} />
                                </>
                            )
                        }
                    >
                        <CardContent>
                            <DataList>
                                <RecordCardId label="Bundle ID" id={bundle.id} />
                                <DataItem>
                                    <DataItemTitle>Name</DataItemTitle>
                                    <DataItemValue>{bundle.name}</DataItemValue>
                                </DataItem>
                                {bundle.description && (
                                    <DataItem>
                                        <DataItemTitle>Description</DataItemTitle>
                                        <DataItemValue>{bundle.description}</DataItemValue>
                                    </DataItem>
                                )}
                            </DataList>
                        </CardContent>
                    </RecordCard>
                    <D4HI3Module_Bundle_Lines bundle={bundle} lines={lines} readOnly={readOnly} />
                </Saratoga.Column>
                {readOnly && (
                    <Saratoga.Column slot="secondary">
                        <D4HI3Module_TeamBundleCompare_ActionsCard bundleId={bundle.id} />
                    </Saratoga.Column>
                )}
            </Saratoga.Columns>
        </Saratoga.Root>
    );
}

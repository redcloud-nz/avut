/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useMemo } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { I3AuditCampaignLink } from "@/components/entity-links/i3-audit-campaign-link";
import { I3AuditLink } from "@/components/entity-links/i3-audit-link";
import { I3BundleLink } from "@/components/entity-links/i3-bundle-link";
import { TeamLink } from "@/components/entity-links/team-link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

import { D4HI3Module_CreateAudit_Dialog } from "./create-audit-dialog";
import { D4HI3Module_DraftAudits } from "./draft-audits";

/**
 * The Audits page: the viewer's own drafts and everyone's submitted audits, in the same two tabs as
 * the other I3 forms. Someone who can't start an audit has no drafts, so they see only the submitted
 * ones. With `teamId` (team scope), only that team's, and the New Audit dialog's team is fixed. A
 * top-level page of the module, so no trail.
 */
export function D4HI3Module_AuditList({ teamId }: { teamId?: TeamId }) {
    const canCreate = useHasPermission({ i3Audit: ["create"] });

    // In the URL so a reload, or coming back from an audit, keeps the tab. `replace` keeps tab
    // switches out of the history.
    const [tab, setTab] = useQueryState(
        "tab",
        parseAsStringLiteral(["drafts", "submitted"] as const)
            .withDefault("drafts")
            .withOptions({ history: "replace", clearOnDefault: true }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Audits</Saratoga.Title>
                {canCreate && (
                    <Saratoga.Actions>
                        <D4HI3Module_CreateAudit_Dialog teamId={teamId} />
                    </Saratoga.Actions>
                )}
            </Saratoga.Header>
            {canCreate ? (
                <Tabs
                    value={tab}
                    onValueChange={(value) =>
                        void setTab(value === "submitted" ? "submitted" : "drafts")
                    }
                >
                    <TabsList variant="line">
                        <TabsTrigger value="drafts">Drafts</TabsTrigger>
                        <TabsTrigger value="submitted">Submitted</TabsTrigger>
                    </TabsList>
                    <TabsContent value="drafts" className="space-y-2">
                        <D4HI3Module_DraftAudits teamId={teamId} />
                    </TabsContent>
                    <TabsContent value="submitted">
                        <SubmittedAudits teamId={teamId} />
                    </TabsContent>
                </Tabs>
            ) : (
                <SubmittedAudits teamId={teamId} />
            )}
        </Saratoga.Root>
    );
}

/** Everyone's submitted audits, newest first. One team's list leaves out the Team column. */
function SubmittedAudits({ teamId }: { teamId?: TeamId }) {
    const organization = useOrganization();
    const { formatDateTime } = usePreferences();
    // `TeamLink` leads to the org admin team page; without org view it renders plain text itself.
    const canViewTeam = useHasPermission({ team: ["view"] });

    const { data: audits } = useSuspenseQuery(
        trpc.i3Audits.listAudits.queryOptions({ organizationId: organization.id, teamId }),
    );

    type RowData = (typeof audits)[number];

    const columns = useMemo(
        () =>
            Kaga.defineColumns<RowData>((col) => [
                col.accessor("memberName", {
                    header: "Member",
                    cell: (ctx) => <I3AuditLink audit={ctx.row.original} />,
                    enableColumnFilter: false,
                }),
                // One team's list leaves the column out.
                ...(teamId
                    ? []
                    : [
                          col.accessor((row) => row.team.name, {
                              id: "team",
                              header: "Team",
                              cell: (ctx) =>
                                  canViewTeam ? (
                                      <TeamLink team={ctx.row.original.team} />
                                  ) : (
                                      ctx.getValue()
                                  ),
                              enableColumnFilter: false,
                          }),
                      ]),
                col.accessor((row) => row.bundle?.name ?? "", {
                    id: "bundle",
                    header: "Bundle",
                    cell: (ctx) => {
                        const { bundle } = ctx.row.original;
                        return bundle ? <I3BundleLink bundle={bundle} /> : "—";
                    },
                    enableColumnFilter: false,
                }),
                // A standalone audit has none.
                col.accessor((row) => row.campaign?.name ?? "", {
                    id: "campaign",
                    header: "Campaign",
                    cell: (ctx) => {
                        const { campaign } = ctx.row.original;
                        return campaign ? <I3AuditCampaignLink campaign={campaign} /> : "—";
                    },
                    enableColumnFilter: false,
                }),
                col.accessor("submittedAt", {
                    header: "Submitted",
                    cell: (ctx) => (
                        <time dateTime={ctx.getValue().toISOString()}>
                            {formatDateTime(ctx.getValue())}
                        </time>
                    ),
                    enableColumnFilter: false,
                    enableGlobalFilter: false,
                }),
            ]),
        [formatDateTime, teamId, canViewTeam],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: audits,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
        },
    });

    return (
        <div>
            <Kaga.TableToolbar table={table} />
            <Kaga.Table table={table} />
            <Kaga.TablePagination table={table} />
        </div>
    );
}

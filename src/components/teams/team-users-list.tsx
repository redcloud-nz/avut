/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { useCallback, useMemo, useRef } from "react";

import { useSuspenseQueries } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { Kaga } from "@/components/blocks/kaga";
import { Saratoga, type SaratogaBreadcrumb } from "@/components/blocks/saratoga";
import { OrgUserLink } from "@/components/entity-links/org-user-link";
import { ObjectIcons } from "@/components/icons";
import { Protect } from "@/components/protect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useOrganization } from "@/hooks/use-organization";
import type { TeamId } from "@/lib/schemas/team";
import type { TeamUserData } from "@/lib/schemas/team-user";
import { trpc } from "@/trpc/client";

import { Teams_GrantTeamAccess_Dialog } from "./grant-team-access";
import { Teams_RevokeTeamAccess_Dialog } from "./revoke-team-access";

/**
 * A team's Users page: the users granted access to the team (`TeamUser`), with **Grant Access**
 * and a revoke button on each row. Shared by org admin (`…/teams/[team_id]/users`) and team admin
 * (`/teams/[slug]/admin/users`). Owns the `?action=grant-access` and
 * `?action=revoke-access&userId=…` params for its dialogs.
 */
export function Teams_TeamUsers_List({
    teamId,
    title,
    breadcrumbs,
    linkPeople = true,
    onSelfRevoked,
}: {
    teamId: TeamId;
    title: string;
    breadcrumbs?: SaratogaBreadcrumb[];
    /** Render names as links to org admin's user pages (default), or as plain text. */
    linkPeople?: boolean;
    /** Called after the signed-in user revokes their own grant, in place of closing the dialog. */
    onSelfRevoked?: () => void;
}) {
    const organization = useOrganization();
    const currentUser = useCurrentUser();

    const [action, setAction] = useQueryState(
        "action",
        parseAsStringLiteral(["grant-access", "revoke-access"] as const),
    );
    const [userId, setUserId] = useQueryState("userId", parseAsString);

    const [{ data: team }, { data: grants }] = useSuspenseQueries({
        queries: [
            trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
            trpc.teamUsers.listTeamUsers.queryOptions({ organizationId: organization.id, teamId }),
        ],
    });

    const grantButtonRef = useRef<HTMLButtonElement>(null);
    // Always mounted, unlike the grant button (absent on an archived team or without
    // `member: ["update"]`), so revoke's focus has somewhere to land.
    const titleRef = useRef<HTMLHeadingElement>(null);
    const revokeGrant = grants.find((grant) => grant.userId === userId) ?? null;
    const revokeIsSelf = revokeGrant != null && revokeGrant.userId === currentUser?.id;

    const openRevoke = useCallback(
        (id: string) => {
            void setUserId(id, { history: "push" });
            void setAction("revoke-access", { history: "push" });
        },
        [setAction, setUserId],
    );
    function closeRevoke() {
        void setAction(null, { history: "replace" });
        void setUserId(null, { history: "replace" });
    }

    const columns = useMemo(
        () =>
            Kaga.defineColumns<TeamUserData>((columnHelper) => [
                columnHelper.accessor((row) => `${row.user.name} ${row.user.email}`, {
                    id: "name",
                    header: "Name",
                    cell: (ctx) => {
                        const grant = ctx.row.original;
                        return (
                            <span className="flex items-center gap-2">
                                {linkPeople ? <OrgUserLink user={grant.user} /> : grant.user.name}
                                {grant.onRoster && <Badge variant="secondary">Team member</Badge>}
                            </span>
                        );
                    },
                    sortingFn: (a, b) => a.original.user.name.localeCompare(b.original.user.name),
                    enableSorting: true,
                    enableGlobalFilter: true,
                    enableColumnFilter: false,
                    enableHiding: false,
                }),
                columnHelper.accessor("user.email", {
                    id: "email",
                    header: "Email",
                    cell: (ctx) => ctx.getValue(),
                    enableSorting: true,
                    enableGlobalFilter: false,
                    enableColumnFilter: false,
                    meta: {
                        headerProps: { className: "hidden md:table-cell" },
                        cellProps: { className: "hidden md:table-cell" },
                    },
                }),
                columnHelper.display({
                    id: "actions",
                    header: "",
                    cell: (ctx) => (
                        <Protect permissions={{ member: ["update"] }}>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Revoke access for ${ctx.row.original.user.name}`}
                                onClick={() => openRevoke(ctx.row.original.userId)}
                            >
                                <ObjectIcons.Delete />
                            </Button>
                        </Protect>
                    ),
                    enableHiding: false,
                    meta: { cellProps: { className: "w-9 p-0" } },
                }),
            ]),
        [linkPeople, openRevoke],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable<TeamUserData>({
        data: grants,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        globalFilterFn: "includesString",
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
            sorting: [{ id: "name", desc: false }],
        },
    });

    return (
        <>
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <Saratoga.Title ref={titleRef} tabIndex={-1}>
                        {title}
                    </Saratoga.Title>
                    <Saratoga.Actions>
                        {team.status === "Active" && (
                            <Protect permissions={{ member: ["update"] }}>
                                <Button
                                    ref={grantButtonRef}
                                    variant="outline"
                                    onClick={() => setAction("grant-access", { history: "push" })}
                                >
                                    <ObjectIcons.Create />{" "}
                                    <span className="sr-only md:not-sr-only">Grant Access</span>
                                </Button>
                            </Protect>
                        )}
                    </Saratoga.Actions>
                </Saratoga.Header>
                <div>
                    <Kaga.TableToolbar table={table} />
                    <Kaga.Table table={table} />
                    <Kaga.TablePagination table={table} />
                </div>
            </Saratoga.Root>

            <Teams_GrantTeamAccess_Dialog
                team={team}
                returnFocusRef={grantButtonRef}
                open={action === "grant-access" && team.status === "Active"}
                onOpenChange={(open) =>
                    setAction(open ? "grant-access" : null, {
                        history: open ? "push" : "replace",
                    })
                }
            />
            {revokeGrant && (
                <Teams_RevokeTeamAccess_Dialog
                    team={team}
                    grant={revokeGrant}
                    returnFocusRef={titleRef}
                    isSelf={revokeIsSelf}
                    onRevoked={revokeIsSelf ? onSelfRevoked : undefined}
                    open={action === "revoke-access"}
                    onOpenChange={(open) => (open ? undefined : closeRevoke())}
                />
            )}
        </>
    );
}

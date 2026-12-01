/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { CircleXIcon, SendIcon } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useMemo, useRef } from "react";
import { toast } from "sonner";

import { useMutation, useSuspenseQueries } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { invitationsEffects } from "@/client/invitations-effects";
import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { DropdownMenuTriggerIcon, ObjectIcons } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useActionHotkeys } from "@/hooks/use-action-hotkeys";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useTeam } from "@/hooks/use-team";
import { type OrganizationInvitationData } from "@/lib/schemas/organization-invitation";
import { trpc } from "@/trpc/client";

import { TeamAdmin_InviteToTeam_Dialog } from "./invite-to-team";

/**
 * Team admin's Invitations page (`/teams/[slug]/admin/invitations`): the team's pending
 * invitations, with **Invite** and each row's Resend and Revoke. Everything on it takes
 * `member: ["update"]`, as does the sidebar entry, so nothing here is gated separately. Owns the
 * `?action=invite` param.
 */
export function TeamAdmin_Invitations_List() {
    const organization = useOrganization();
    const { id: teamId } = useTeam();
    const { formatDateTime } = usePreferences();

    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["invite"] as const));

    const [{ data: team }, { data: invitations }] = useSuspenseQueries({
        queries: [
            trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
            trpc.invitations.listTeamInvitations.queryOptions({
                organizationId: organization.id,
                teamId,
            }),
        ],
    });
    const canInvite = team.status === "Active";

    const inviteButtonRef = useRef<HTMLButtonElement>(null);

    useActionHotkeys([
        {
            verb: "create",
            run: () => void setAction("invite", { history: "push" }),
            enabled: canInvite,
            name: "Invite",
            category: "Invitations",
        },
    ]);

    const columns = useMemo(
        () =>
            Kaga.defineColumns<OrganizationInvitationData>((columnHelper) => [
                columnHelper.accessor("email", {
                    header: "Email",
                    cell: (ctx) => ctx.getValue(),
                    enableSorting: true,
                    enableGlobalFilter: true,
                    enableColumnFilter: false,
                    enableHiding: false,
                }),
                columnHelper.accessor("createdAt", {
                    header: "Created",
                    cell: (ctx) => formatDateTime(ctx.getValue()),
                    enableSorting: true,
                    enableGlobalFilter: false,
                    enableColumnFilter: false,
                    meta: {
                        headerProps: { className: "hidden md:table-cell" },
                        cellProps: { className: "hidden md:table-cell" },
                    },
                }),
                columnHelper.accessor("expiresAt", {
                    header: "Expires",
                    cell: (ctx) =>
                        new Date(ctx.getValue()).getTime() <= Date.now() ? (
                            <Badge variant="secondary">Expired</Badge>
                        ) : (
                            formatDateTime(ctx.getValue())
                        ),
                    enableSorting: true,
                    enableGlobalFilter: false,
                    enableColumnFilter: false,
                    enableHiding: false,
                }),
                columnHelper.display({
                    id: "actions",
                    cell: (ctx) => <InvitationActions invitation={ctx.row.original} />,
                    enableSorting: false,
                    enableGlobalFilter: false,
                    enableColumnFilter: false,
                    enableHiding: false,
                    meta: { cellProps: { className: "w-8 p-0" } },
                }),
            ]),
        [formatDateTime],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: invitations,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        globalFilterFn: "includesString",
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
            sorting: [{ id: "createdAt", desc: true }],
        },
    });

    return (
        <>
            <Saratoga.Root>
                <Saratoga.Header>
                    <Saratoga.Title>Invitations</Saratoga.Title>
                    <Saratoga.Actions>
                        {canInvite && (
                            <Button
                                ref={inviteButtonRef}
                                variant="outline"
                                onClick={() => setAction("invite", { history: "push" })}
                            >
                                <ObjectIcons.Create />{" "}
                                <span className="sr-only md:not-sr-only">Invite</span>
                            </Button>
                        )}
                    </Saratoga.Actions>
                </Saratoga.Header>
                <div>
                    <Kaga.TableToolbar table={table} />
                    <Kaga.Table table={table} />
                    <Kaga.TablePagination table={table} />
                </div>
            </Saratoga.Root>

            <TeamAdmin_InviteToTeam_Dialog
                team={team}
                returnFocusRef={inviteButtonRef}
                open={action === "invite" && canInvite}
                onOpenChange={(open) =>
                    setAction(open ? "invite" : null, { history: open ? "push" : "replace" })
                }
            />
        </>
    );
}

function InvitationActions({ invitation }: { invitation: OrganizationInvitationData }) {
    const { id: teamId } = useTeam();
    const ids = { organizationId: invitation.organizationId, teamId, invitationId: invitation.id };

    const resendMutation = useMutation(
        trpc.invitations.resendTeamInvitation.mutationOptions({
            meta: { effects: invitationsEffects.resendTeamInvitation },
            onError: (error) => {
                toast.error(`Failed to resend invitation: ${error.message}`);
                console.error("Failed to resend invitation:", error);
            },
            onSuccess: () => {
                toast.success(`Invitation resent to ${invitation.email}`);
            },
        }),
    );

    const revokeMutation = useMutation(
        trpc.invitations.cancelTeamInvitation.mutationOptions({
            meta: { effects: invitationsEffects.cancelTeamInvitation },
            onError: (error) => {
                toast.error(`Failed to revoke invitation: ${error.message}`);
                console.error("Failed to revoke invitation:", error);
            },
            onSuccess: () => {
                toast.success(`Invitation revoked for ${invitation.email}`);
            },
        }),
    );

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Actions for ${invitation.email}`}>
                    <DropdownMenuTriggerIcon />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => resendMutation.mutate(ids)}>
                        <SendIcon /> Resend
                    </DropdownMenuItem>
                    <DropdownMenuItem
                        onClick={() => revokeMutation.mutate(ids)}
                        className="text-destructive"
                    >
                        <CircleXIcon /> Revoke
                    </DropdownMenuItem>
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

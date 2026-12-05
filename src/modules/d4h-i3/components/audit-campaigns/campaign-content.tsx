/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ClipboardListIcon, GitCompareIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { i3AuditCampaignsEffects } from "@/client/i3-audit-campaigns-effects";
import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { ClientOnly } from "@/components/client-only";
import { TeamLink } from "@/components/entity-links/team-link";
import { DropdownMenuTriggerIcon, ObjectIcons } from "@/components/icons";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type MenuActionProps } from "@/components/ui/menu-action";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { ActionsCard, RecordCardMenu } from "@/components/ui/record-card-actions";
import { Spinner } from "@/components/ui/spinner";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type {
    I3AuditCampaignId,
    I3AuditDeliveryStatus,
    I3Auditor,
    I3AuditRequestId,
    I3AuditRequestStatus,
} from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

import { D4HI3Module_AddAuditMembers_Dialog } from "./add-members-dialog";
import { D4HI3Module_ArchiveAuditCampaign_Dialog } from "./archive-campaign-dialog";
import { campaignStatuses, STATUS_BADGES, STATUS_ORDER, statusLabel } from "./campaign-labels";
import { D4HI3Module_AuditCampaignMember_Dialog } from "./campaign-member-dialog";
import { D4HI3Module_ResendAudit_Dialog } from "./campaign-resend-dialog";
import { D4HI3Module_AuditCampaign_StatusStrip } from "./campaign-status-strip";
import { D4HI3Module_DeleteAuditCampaign_Dialog } from "./delete-campaign-dialog";
import { D4HI3Module_DiscardAuditCampaign_Dialog } from "./discard-campaign-dialog";
import { D4HI3Module_ReaddAuditRequest_Dialog } from "./readd-request-dialog";
import { D4HI3Module_RemoveAuditRequest_Dialog } from "./remove-request-dialog";
import { D4HI3Module_RestoreAuditCampaign_Dialog } from "./restore-campaign-dialog";
import { D4HI3Module_SendAuditCampaign_Dialog } from "./send-campaign-dialog";
import { D4HI3Module_UpdateAuditCampaign_Dialog } from "./update-campaign-dialog";
import { D4HI3Module_WithdrawAuditRequest_Dialog } from "./withdraw-request-dialog";

const REQUEST_ACTIONS = ["view-answers", "resend", "remove", "withdraw", "re-add"] as const;
const PAGE_ACTIONS = [
    "add-members",
    "send",
    "update",
    "discard",
    "archive",
    "restore",
    "delete",
] as const;

type RequestAction = (typeof REQUEST_ACTIONS)[number];
type PageAction = (typeof PAGE_ACTIONS)[number];

/** The per-request write actions the campaign's state and the viewer's permissions allow. */
type RequestActionFlags = {
    /** Fill in the member's form, as an officer. */
    audit: boolean;
    resend: boolean;
    remove: boolean;
    withdraw: boolean;
    readd: boolean;
};

function isRequestAction(action: RequestAction | PageAction): action is RequestAction {
    return (REQUEST_ACTIONS as readonly string[]).includes(action);
}

/**
 * A request whose link can be resent: it was sent (or tried), and isn't withdrawn. Read from the
 * delivery status rather than the merged one, which shows progress (Opened, Submitted) over it.
 */
function isResendable(request: {
    deliveryStatus: I3AuditDeliveryStatus;
    withdrawnAt: Date | null;
}): boolean {
    return (
        (request.deliveryStatus === "Pending" ||
            request.deliveryStatus === "Sent" ||
            request.deliveryStatus === "Failed") &&
        request.withdrawnAt === null
    );
}

/** A member whose form an officer can fill in: not withdrawn, nor submitted by the member. */
function isAuditable(request: { withdrawnAt: Date | null; auditedBy: I3Auditor | null }): boolean {
    return request.withdrawnAt === null && request.auditedBy !== "Member";
}

/** A member of a sent campaign who can be withdrawn: anyone not withdrawn already. */
function isWithdrawable(request: { status: I3AuditRequestStatus }): boolean {
    return request.status !== "Withdrawn";
}

/** A withdrawn member, who can be re-added with a fresh link. */
function isReaddable(request: { status: I3AuditRequestStatus }): boolean {
    return request.status === "Withdrawn";
}

/** A withdrawn member's row text reads dimmed. */
function dimIfWithdrawn(request: { status: I3AuditRequestStatus }): string | undefined {
    return request.status === "Withdrawn" ? "text-muted-foreground" : undefined;
}

/** The latest thing that happened to a request: sent, opened, submitted or withdrawn. */
function lastActivityOf(request: {
    sentAt: Date | null;
    openedAt: Date | null;
    submittedAt: Date | null;
    withdrawnAt: Date | null;
}): { label: string; date: Date } | null {
    const events = [
        { label: "Sent", date: request.sentAt },
        { label: "Opened", date: request.openedAt },
        { label: "Submitted", date: request.submittedAt },
        { label: "Withdrawn", date: request.withdrawnAt },
    ].filter((event): event is { label: string; date: Date } => event.date !== null);
    return events.reduce<{ label: string; date: Date } | null>(
        (latest, event) => (latest === null || event.date > latest.date ? event : latest),
        null,
    );
}

/**
 * An audit campaign's page: the campaign's record, its members by status, and the members
 * table, which the status strip filters. Hosts the page's dialogs, `?action=add-members` and, on a
 * Draft, `?action=send`; the record card's pencil one, `?action=update`, and its ⋮ ones,
 * `?action=discard` on a Draft, `archive` on a sent Active campaign, `restore` on an Archived one
 * and `delete` on either until it has an audit; and the per-request ones, `?action=…&requestId=…`:
 * `view-answers` and, as the member's state allows, `resend`, `remove` (Draft), `withdraw` (sent)
 * and `re-add` (withdrawn). An officer fills in a member's form from their row. An `Officer`
 * campaign is never a Draft, and nothing is sent in it.
 *
 * Only an Active campaign can be changed: on an Archived or Deleted one the write actions are
 * hidden, a notice says why, and a param for one of them is cleared. Each action is also hidden
 * (and its param cleared) for a viewer without the permission its procedure requires.
 */
export function D4HI3Module_AuditCampaign_Content({
    campaignId,
}: {
    campaignId: I3AuditCampaignId;
}) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const { formatDateTime } = usePreferences();

    // One check per procedure gate: rename/archive/restore/remove/withdraw and filling in a form need
    // `update`, delete/discard `delete`, send/resend `send`, and `addMembers` (add members, re-add)
    // both `update` and `send`.
    const mayUpdate = useHasPermission({ i3Audit: ["update"] });
    const mayDelete = useHasPermission({ i3Audit: ["delete"] });
    const maySend = useHasPermission({ i3Audit: ["send"] });
    const mayAddMembers = useHasPermission({ i3Audit: ["update", "send"] });
    // `TeamLink` leads to the org admin team page, which the I3 roles can't open.
    const canViewTeam = useHasPermission({ team: ["view"] });

    const { data: campaign } = useSuspenseQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    const [action, setAction] = useQueryState(
        "action",
        parseAsStringLiteral([...REQUEST_ACTIONS, ...PAGE_ACTIONS]),
    );
    const [requestId, setRequestId] = useQueryState("requestId", parseAsString);
    const target = campaign.requests.find((request) => request.id === requestId) ?? null;

    function openRequestAction(next: RequestAction, id: string) {
        void setRequestId(id, { history: "push" });
        void setAction(next, { history: "push" });
    }
    function closeRequestAction() {
        void setAction(null, { history: "replace" });
        void setRequestId(null, { history: "replace" });
    }
    function handlePageActionOpenChange(next: PageAction, open: boolean) {
        void setAction(open ? next : null, { history: open ? "push" : "replace" });
    }

    const { auditor } = campaign;
    const isDraft = campaign.sentAt === null;
    const statuses = useMemo(() => campaignStatuses(auditor, isDraft), [auditor, isDraft]);
    // Archived and Deleted campaigns are read-only: the server refuses their writes.
    const isActive = campaign.status === "Active";
    // A Draft can only be discarded; a sent campaign is archived, restored or deleted by status.
    const canDiscard = isDraft && mayDelete;
    const canArchive = !isDraft && campaign.status === "Active" && mayUpdate;
    const canRestore = !isDraft && campaign.status === "Archived" && mayUpdate;
    // Submitted audits are kept, and their campaign with them: it can only be archived.
    const hasAudit = campaign.requests.some((request) => request.auditId !== null);
    const canDelete = !isDraft && campaign.status !== "Deleted" && !hasAudit && mayDelete;
    const canAddMembers = isActive && mayAddMembers;
    const canSend = isDraft && isActive && maySend;
    const canUpdate = isActive && mayUpdate;
    // The per-request actions, before the member's own state (which `RequestMenu` checks).
    const requestActions: RequestActionFlags = useMemo(
        () => ({
            audit: isActive && !isDraft && mayUpdate,
            resend: isActive && auditor === "Member" && maySend,
            remove: isActive && isDraft && mayUpdate,
            withdraw: isActive && !isDraft && mayUpdate,
            readd: isActive && !isDraft && mayAddMembers,
        }),
        [auditor, isActive, isDraft, maySend, mayUpdate, mayAddMembers],
    );

    // The record card's ⋮, hidden-not-disabled: only what the campaign's state allows now.
    const menuTriggerRef = useRef<HTMLButtonElement>(null);
    const recordActions: MenuActionProps[] = [];
    if (canDiscard) {
        recordActions.push({
            verb: "delete",
            label: "Discard draft",
            icon: <ObjectIcons.Delete />,
            onSelect: () => handlePageActionOpenChange("discard", true),
            destructive: true,
        });
    }
    if (canArchive) {
        recordActions.push({
            verb: "archive",
            label: "Archive",
            icon: <ObjectIcons.Archive />,
            onSelect: () => handlePageActionOpenChange("archive", true),
        });
    }
    if (canRestore) {
        recordActions.push({
            verb: "restore",
            label: "Restore",
            icon: <ObjectIcons.Restore />,
            onSelect: () => handlePageActionOpenChange("restore", true),
        });
    }
    if (canDelete) {
        recordActions.push({
            verb: "delete",
            label: "Delete",
            icon: <ObjectIcons.Delete />,
            onSelect: () => handlePageActionOpenChange("delete", true),
            destructive: true,
        });
    }
    // A send tries every member of a Draft: `NoEmail` ones are checked against D4H again.
    const sendCount = campaign.counts.Unsent + campaign.counts.NoEmail;
    const hasSecondary = canSend || !isDraft;

    // A param whose dialog can't open (a stale link, a back navigation, or the action's own
    // success) is cleared, so it can't open the dialog later when the state comes round again.
    const strandedAction =
        (action === "add-members" && !canAddMembers) ||
        (action === "send" && !canSend) ||
        (action === "update" && !canUpdate) ||
        (action === "resend" && !requestActions.resend) ||
        (action === "remove" && !requestActions.remove) ||
        (action === "withdraw" && !(requestActions.withdraw && target && isWithdrawable(target))) ||
        (action === "re-add" && !(requestActions.readd && target && isReaddable(target))) ||
        (action === "discard" && !canDiscard) ||
        (action === "archive" && !canArchive) ||
        (action === "restore" && !canRestore) ||
        (action === "delete" && !canDelete);
    useEffect(() => {
        if (!strandedAction || action === null) return;
        if (isRequestAction(action)) closeRequestAction();
        else handlePageActionOpenChange(action, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when a param becomes stranded
    }, [strandedAction]);

    type RowData = (typeof campaign.requests)[number];

    const columns = useMemo(
        () =>
            Kaga.defineColumns<RowData>((col) => [
                col.accessor("memberName", {
                    header: "Member",
                    // A withdrawn member reads dimmed, here and in Last Activity.
                    cell: (ctx) => (
                        <span className={dimIfWithdrawn(ctx.row.original)}>{ctx.getValue()}</span>
                    ),
                    enableColumnFilter: false,
                }),
                col.accessor("status", {
                    header: "Status",
                    cell: (ctx) => (
                        <Badge variant={STATUS_BADGES[ctx.getValue()]}>
                            {statusLabel(ctx.getValue(), auditor)}
                        </Badge>
                    ),
                    sortingFn: (a, b) =>
                        STATUS_ORDER.indexOf(a.original.status) -
                        STATUS_ORDER.indexOf(b.original.status),
                    enableGlobalFilter: false,
                    enableColumnFilter: true,
                    filterFn: Kaga.filterFns.oneOf,
                    meta: {
                        columnOptions: statuses.map((status) => ({
                            label: statusLabel(status, auditor),
                            value: status,
                        })),
                    },
                }),
                col.accessor((request) => lastActivityOf(request)?.date.getTime() ?? 0, {
                    id: "lastActivity",
                    header: "Last Activity",
                    cell: (ctx) => {
                        const activity = lastActivityOf(ctx.row.original);
                        if (!activity) return "—";
                        return (
                            <time
                                dateTime={activity.date.toISOString()}
                                title={formatDateTime(activity.date)}
                                className={dimIfWithdrawn(ctx.row.original)}
                            >
                                {activity.label}{" "}
                                <ClientOnly fallback={null}>
                                    <RelativeTime date={activity.date} />
                                </ClientOnly>
                            </time>
                        );
                    },
                    enableColumnFilter: false,
                    enableGlobalFilter: false,
                }),
                col.display({
                    id: "actions",
                    header: "",
                    cell: (ctx) => (
                        <div className="flex justify-end">
                            <RequestMenu
                                campaignId={campaignId}
                                auditor={auditor}
                                request={ctx.row.original}
                                allowed={requestActions}
                                onAction={(next) => openRequestAction(next, ctx.row.original.id)}
                            />
                        </div>
                    ),
                    enableHiding: false,
                }),
            ]),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- openRequestAction only closes over stable nuqs setters
        [formatDateTime, requestActions, campaignId, auditor, statuses],
    );

    const table = useReactTable({
        data: campaign.requests,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        globalFilterFn: "includesString",
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
            sorting: [{ id: "memberName", desc: false }],
        },
    });

    const statusColumn = table.getColumn("status");
    const statusFilter = (statusColumn?.getFilterValue() ?? []) as I3AuditRequestStatus[];

    // A send takes the Not sent status away: a table still filtered to it alone would just be empty.
    const strandedFilter = statusFilter.some((status) => !statuses.includes(status));
    useEffect(() => {
        if (strandedFilter) {
            statusColumn?.setFilterValue(
                statusFilter.filter((status) => statuses.includes(status)),
            );
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the filter becomes stranded
    }, [strandedFilter]);

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Audit Campaigns",
                        href: scopedRoute(
                            {
                                organization: "/orgs/[slug]/d4h-i3/audit-campaigns",
                                team: "/teams/[slug]/d4h-i3/audit-campaigns",
                            },
                            {},
                        ),
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title badges={isDraft && <Badge variant="outline">Draft</Badge>}>
                    {campaign.name}
                </Saratoga.Title>
            </Saratoga.Header>
            <Saratoga.Columns className={hasSecondary ? undefined : "lg:grid-cols-1"}>
                <Saratoga.Column slot="main">
                    <RecordCard
                        label="Audit Campaign"
                        updatedAt={campaign.updatedAt}
                        action={
                            <>
                                {canUpdate && (
                                    <D4HI3Module_UpdateAuditCampaign_Dialog
                                        campaign={campaign}
                                        open={action === "update"}
                                        onOpenChange={(open) =>
                                            handlePageActionOpenChange("update", open)
                                        }
                                    />
                                )}
                                <RecordCardMenu
                                    actions={recordActions}
                                    category="Audit Campaigns"
                                    primary
                                    triggerRef={menuTriggerRef}
                                />
                            </>
                        }
                    >
                        <CardContent>
                            <DataList>
                                <RecordCardId label="ID" id={campaign.id} />
                                <DataItem>
                                    <DataItemTitle>Name</DataItemTitle>
                                    <DataItemValue>{campaign.name}</DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>Team</DataItemTitle>
                                    <DataItemValue>
                                        {canViewTeam ? (
                                            <TeamLink team={campaign.team} />
                                        ) : (
                                            campaign.team.name
                                        )}
                                    </DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>Bundle</DataItemTitle>
                                    <DataItemValue>{campaign.bundleName ?? "—"}</DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>Audited by</DataItemTitle>
                                    <DataItemValue>
                                        {auditor === "Officer"
                                            ? "Equipment officers"
                                            : "Each member"}
                                    </DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>Status</DataItemTitle>
                                    <DataItemValue>{campaign.status}</DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>
                                        {auditor === "Officer" ? "Started" : "Sent"}
                                    </DataItemTitle>
                                    <DataItemValue>
                                        {campaign.sentAt ? (
                                            <>
                                                <time
                                                    dateTime={campaign.sentAt.toISOString()}
                                                    className="block"
                                                >
                                                    {formatDateTime(campaign.sentAt)}
                                                </time>
                                                {campaign.sentByName && (
                                                    <span className="text-muted-foreground">
                                                        by {campaign.sentByName}
                                                    </span>
                                                )}
                                            </>
                                        ) : (
                                            "Draft"
                                        )}
                                    </DataItemValue>
                                </DataItem>
                            </DataList>
                        </CardContent>
                    </RecordCard>
                </Saratoga.Column>
                {hasSecondary && (
                    <Saratoga.Column slot="secondary">
                        {isDraft ? (
                            <ActionsCard title="Send">
                                {/* In the card's body, so a Draft with no members still has one. */}
                                <p className="text-sm text-muted-foreground">
                                    {sendCount > 0
                                        ? "Each member gets an email with their own link."
                                        : "Add members first, then send each of them their own link."}
                                </p>
                                {sendCount > 0 ? (
                                    <Button
                                        onClick={() => handlePageActionOpenChange("send", true)}
                                    >
                                        <ObjectIcons.Invite /> Send to {sendCount}
                                    </Button>
                                ) : null}
                            </ActionsCard>
                        ) : (
                            <ActionsCard
                                title="Results"
                                description="What members need, and where their answers differ from D4H."
                            >
                                <Button asChild variant="outline">
                                    <Link
                                        href={scopedRoute(
                                            {
                                                organization:
                                                    "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs",
                                                team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs",
                                            },
                                            { campaign_id: campaign.id },
                                        )}
                                    >
                                        <ClipboardListIcon /> Needs Report
                                    </Link>
                                </Button>
                                <Button asChild variant="outline">
                                    <Link
                                        href={scopedRoute(
                                            {
                                                organization:
                                                    "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/differences",
                                                team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/differences",
                                            },
                                            { campaign_id: campaign.id },
                                        )}
                                    >
                                        <GitCompareIcon /> Differences from D4H
                                    </Link>
                                </Button>
                            </ActionsCard>
                        )}
                    </Saratoga.Column>
                )}
            </Saratoga.Columns>
            {campaign.status === "Archived" && (
                <Alert variant="info">
                    <AlertTitle>
                        This campaign is archived
                        {auditor === "Member" && " and its links don't work"}. Restore it to change
                        it.
                    </AlertTitle>
                </Alert>
            )}
            {campaign.status === "Deleted" && (
                <Alert variant="warning">
                    <AlertTitle>
                        This campaign is in the Rubbish bin
                        {auditor === "Member" && " and its links don't work"}. Recover it from the
                        Rubbish bin to change it.
                    </AlertTitle>
                </Alert>
            )}
            <section className="space-y-2 pt-4">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold tracking-tight">Members</h2>
                    {canAddMembers && (
                        <Button
                            variant="outline"
                            onClick={() => handlePageActionOpenChange("add-members", true)}
                        >
                            <ObjectIcons.Create /> Add members
                        </Button>
                    )}
                </div>
                <D4HI3Module_AuditCampaign_StatusStrip
                    statuses={statuses}
                    counts={campaign.counts}
                    filter={statusFilter}
                    onFilterChange={(next) => {
                        statusColumn?.setFilterValue(next);
                        table.setPageIndex(0);
                    }}
                />
                <div>
                    <Kaga.TableToolbar table={table} />
                    <Kaga.Table table={table} />
                    <Kaga.TablePagination table={table} />
                </div>
            </section>

            <D4HI3Module_AddAuditMembers_Dialog
                campaign={campaign}
                open={action === "add-members" && canAddMembers}
                onOpenChange={(open) => handlePageActionOpenChange("add-members", open)}
            />
            {/* Mounted on a sent campaign too, so it outlives the send that ends the Draft. */}
            <D4HI3Module_SendAuditCampaign_Dialog
                campaign={{
                    id: campaign.id,
                    name: campaign.name,
                    memberCount: sendCount,
                    noEmailCount: campaign.counts.NoEmail,
                }}
                returnFocusRef={menuTriggerRef}
                open={action === "send" && canSend}
                onOpenChange={(open) => handlePageActionOpenChange("send", open)}
            />
            {canDiscard && (
                <D4HI3Module_DiscardAuditCampaign_Dialog
                    campaign={campaign}
                    returnFocusRef={menuTriggerRef}
                    open={action === "discard"}
                    onOpenChange={(open) => handlePageActionOpenChange("discard", open)}
                />
            )}
            {/* Archive and restore stay mounted as the status flips, so their close outlives the
                refetch. Delete and Discard navigate away on success, but Cancel and Escape stay
                on the page, so they return focus to the ⋮ too. */}
            <D4HI3Module_ArchiveAuditCampaign_Dialog
                campaign={campaign}
                returnFocusRef={menuTriggerRef}
                open={action === "archive" && canArchive}
                onOpenChange={(open) => handlePageActionOpenChange("archive", open)}
            />
            <D4HI3Module_RestoreAuditCampaign_Dialog
                campaign={campaign}
                returnFocusRef={menuTriggerRef}
                open={action === "restore" && canRestore}
                onOpenChange={(open) => handlePageActionOpenChange("restore", open)}
            />
            <D4HI3Module_DeleteAuditCampaign_Dialog
                campaign={campaign}
                returnFocusRef={menuTriggerRef}
                open={action === "delete" && canDelete}
                onOpenChange={(open) => handlePageActionOpenChange("delete", open)}
            />
            {target && (
                <D4HI3Module_AuditCampaignMember_Dialog
                    auditor={auditor}
                    request={target}
                    open={action === "view-answers"}
                    onOpenChange={(open) => (open ? undefined : closeRequestAction())}
                />
            )}
            {target && isResendable(target) && (
                <D4HI3Module_ResendAudit_Dialog
                    request={target}
                    open={action === "resend" && requestActions.resend}
                    onOpenChange={(open) => (open ? undefined : closeRequestAction())}
                />
            )}
            {target && isDraft && (
                <D4HI3Module_RemoveAuditRequest_Dialog
                    request={target}
                    open={action === "remove" && requestActions.remove}
                    onOpenChange={(open) => (open ? undefined : closeRequestAction())}
                />
            )}
            {/* Withdraw and re-add stay mounted as the member's status flips, so their close
                outlives the refetch. */}
            {target && !isDraft && (
                <D4HI3Module_WithdrawAuditRequest_Dialog
                    auditor={auditor}
                    request={target}
                    open={
                        action === "withdraw" && requestActions.withdraw && isWithdrawable(target)
                    }
                    onOpenChange={(open) => (open ? undefined : closeRequestAction())}
                />
            )}
            {target && !isDraft && (
                <D4HI3Module_ReaddAuditRequest_Dialog
                    campaign={campaign}
                    request={target}
                    open={action === "re-add" && requestActions.readd && isReaddable(target)}
                    onOpenChange={(open) => (open ? undefined : closeRequestAction())}
                />
            )}
        </Saratoga.Root>
    );
}

/**
 * A member row's ⋮ menu: the actions that open the page's per-request dialogs, and the one that
 * opens the member's form for an officer. `allowed` says which the campaign's state and the viewer's
 * permissions allow; the member's own state narrows them further. On a campaign that isn't Active,
 * or for a viewer who can only view, only View.
 */
function RequestMenu({
    campaignId,
    auditor,
    request,
    allowed,
    onAction,
}: {
    campaignId: I3AuditCampaignId;
    auditor: I3Auditor;
    request: {
        id: I3AuditRequestId;
        memberName: string;
        status: I3AuditRequestStatus;
        deliveryStatus: I3AuditDeliveryStatus;
        withdrawnAt: Date | null;
        auditedBy: I3Auditor | null;
    };
    allowed: RequestActionFlags;
    onAction: (action: RequestAction) => void;
}) {
    const logger = useLogger("I3", "AuditCampaign_RequestMenu");
    const organization = useOrganization();
    const queryClient = useQueryClient();
    const router = useRouter();
    const scopedRoute = useScopedRoute();
    const [isStarting, setIsStarting] = useState(false);
    const [isOpening, startOpening] = useTransition();

    const isShowing = useRef(false);
    useEffect(() => {
        isShowing.current = true;
        return () => {
            isShowing.current = false;
        };
    }, []);

    const auditHref = scopedRoute(
        {
            organization: "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]",
            team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]",
        },
        { campaign_id: campaignId, request_id: request.id },
    );

    const claim = useMutation(
        trpc.i3AuditCampaigns.claimRequest.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.claimRequest, navigates: true },
            onError(error) {
                logger.error("Failed to start the audit", error.message);
                toast.error(`Failed to start the audit: ${error.message}`);
            },
        }),
    );

    /** Claims a form nobody has started on, then opens it, unless the officer has left the page. */
    async function handleStartAudit() {
        const input = { organizationId: organization.id, requestId: request.id };
        // Not a transition: React would hold back the officer's own navigation until it finished.
        setIsStarting(true);
        try {
            // Read afresh: claiming a form another officer has started on since this page loaded
            // would take it from them. The form's page asks first.
            const form = await queryClient.fetchQuery({
                ...trpc.i3AuditCampaigns.getRequestForm.queryOptions(input),
                staleTime: 0,
            });
            if (!form.officer && !form.audit && isShowing.current) {
                await claim.mutateAsync({ ...input, holderId: null });
            }
        } catch {
            // The form's page says what's wrong, or offers the claim again.
        }
        setIsStarting(false);
        if (isShowing.current) startOpening(() => router.push(auditHref));
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Actions for ${request.memberName}`}
                    disabled={isStarting || isOpening}
                >
                    {isStarting || isOpening ? <Spinner /> : <DropdownMenuTriggerIcon />}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => onAction("view-answers")}>
                        View
                    </DropdownMenuItem>
                    {allowed.audit &&
                        isAuditable(request) &&
                        (auditor === "Officer" && request.status === "Unsent" ? (
                            <DropdownMenuItem onClick={handleStartAudit}>Audit</DropdownMenuItem>
                        ) : (
                            <DropdownMenuItem asChild>
                                <Link href={auditHref}>
                                    {auditor === "Officer" ? "Audit" : "Fill in for them"}
                                </Link>
                            </DropdownMenuItem>
                        ))}
                    {allowed.resend && isResendable(request) && (
                        <DropdownMenuItem onClick={() => onAction("resend")}>
                            Resend
                        </DropdownMenuItem>
                    )}
                    {allowed.readd && isReaddable(request) && (
                        <DropdownMenuItem onClick={() => onAction("re-add")}>
                            Re-add
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
                {allowed.remove && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => onAction("remove")}>
                            Remove
                        </DropdownMenuItem>
                    </>
                )}
                {allowed.withdraw && isWithdrawable(request) && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => onAction("withdraw")}
                        >
                            Withdraw
                        </DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** A component, not an inline call, so the server never reads the clock at all. */
function RelativeTime({ date }: { date: Date }) {
    const { formatRelativeDateTime } = usePreferences();
    return formatRelativeDateTime(date);
}

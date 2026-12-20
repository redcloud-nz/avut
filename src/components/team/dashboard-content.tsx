/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { type Route } from "next";
import { useState, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { ClientSuspense } from "@/components/client-only";
import {
    ChecksActivityCard,
    ComingUpCard,
    NeedsAttentionCard,
    PanelsSkeleton,
    Total,
    TotalSkeleton,
    TotalsStrip,
    useAwaitingApprovalRows,
    useInvitationRows,
    type DashboardInvitation,
    type DashboardSession,
} from "@/components/dashboard/dashboard-panels";
import { Skeleton } from "@/components/ui/skeleton";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { useTeam, useTeamSlug } from "@/hooks/use-team";
import type { Permissions } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { isActiveTeamMembership } from "@/lib/schemas/team-membership";
import { trpc } from "@/trpc/client";

// Module-level, so `useHasPermission`'s memo sees the same object each render.
const MEMBERS_VIEW: Permissions = { team: ["view"] };
const USERS_VIEW: Permissions = { member: ["view"] };
const INVITATIONS_VIEW: Permissions = { member: ["update"] };
const SESSIONS_VIEW: Permissions = { skillCheckSession: ["view"] };
const CHECKS_VIEW: Permissions = { skillCheck: ["view"] };

/**
 * The team scope's dashboard (`/teams/[slug]`), built like the org dashboard from
 * `dashboard-panels`: what needs attention and the team's next sessions, then its members'
 * skill checks, then its totals. Each
 * piece sits behind the same permission as the page it links to, and loads in the browser
 * (`ClientSuspense`), so the page doesn't copy those permissions to prefetch them.
 *
 * `d4hTasks` comes from the page, which knows whether the viewer has a personal D4H token (the
 * Tasks query throws without one) as well as the module, link and permission checks.
 */
export function Team_Dashboard_Content({ d4hTasks }: { d4hTasks: boolean }) {
    const organization = useOrganization();
    const team = useTeam();

    const canMembers = useHasPermission(MEMBERS_VIEW);
    const canUsers = useHasPermission(USERS_VIEW);
    const canInvitations = useHasPermission(INVITATIONS_VIEW);
    const canSessions =
        useHasPermission(SESSIONS_VIEW) && organization.isModuleEnabled("skill-track");
    const canChecks = useHasPermission(CHECKS_VIEW) && organization.isModuleEnabled("skill-track");
    const showTasks = d4hTasks && team.d4h !== null;
    // Read once: what is overdue or upcoming is judged against the time the page opened.
    const [now] = useState(() => Date.now());

    const showPanels = canSessions || canInvitations;
    const showTotals = canMembers || canUsers || showTasks;

    return (
        <Saratoga.Root className="space-y-6">
            <Saratoga.Header>
                <div className="min-w-0">
                    <Saratoga.Title>{team.name}</Saratoga.Title>
                    <p className="text-sm text-muted-foreground">{organization.name}</p>
                </div>
            </Saratoga.Header>

            {showPanels && (
                <ClientSuspense fallback={<PanelsSkeleton />}>
                    <LoadSessions enabled={canSessions}>
                        {(sessions) => (
                            <LoadInvitations enabled={canInvitations}>
                                {(invitations) => (
                                    <Panels
                                        now={now}
                                        sessions={sessions}
                                        invitations={invitations}
                                    />
                                )}
                            </LoadInvitations>
                        )}
                    </LoadSessions>
                </ClientSuspense>
            )}

            {canChecks && (
                <ClientSuspense fallback={<Skeleton className="h-48 rounded-xl" />}>
                    <ChecksActivity now={now} />
                </ClientSuspense>
            )}

            {showTotals && (
                <TotalsStrip>
                    {canMembers && (
                        <ClientSuspense fallback={<TotalSkeleton />}>
                            <MembersTotal />
                        </ClientSuspense>
                    )}
                    {canUsers && (
                        <ClientSuspense fallback={<TotalSkeleton />}>
                            <UsersTotal />
                        </ClientSuspense>
                    )}
                    {showTasks && <OpenTasksTotal d4hTeamId={team.d4h!.d4hTeamId} />}
                </TotalsStrip>
            )}

            {!showPanels && !canChecks && !showTotals && (
                <p className="text-sm text-muted-foreground">
                    Use the sidebar to open this team&apos;s modules.
                </p>
            )}
        </Saratoga.Root>
    );
}

function LoadSessions({
    enabled,
    children,
}: {
    enabled: boolean;
    children: (sessions: DashboardSession[] | null) => ReactNode;
}) {
    return enabled ? <SessionsQuery>{children}</SessionsQuery> : children(null);
}

function SessionsQuery({ children }: { children: (sessions: DashboardSession[]) => ReactNode }) {
    const organization = useOrganization();
    const team = useTeam();
    const { data } = useSuspenseQuery(
        trpc.skillCheckSessions.listSessions.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    return children(data);
}

function LoadInvitations({
    enabled,
    children,
}: {
    enabled: boolean;
    children: (invitations: DashboardInvitation[] | null) => ReactNode;
}) {
    return enabled ? <InvitationsQuery>{children}</InvitationsQuery> : children(null);
}

/** `listTeamInvitations` returns only the pending ones. */
function InvitationsQuery({
    children,
}: {
    children: (invitations: DashboardInvitation[]) => ReactNode;
}) {
    const organization = useOrganization();
    const team = useTeam();
    const { data } = useSuspenseQuery(
        trpc.invitations.listTeamInvitations.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    return children(data);
}

function Panels({
    now,
    sessions,
    invitations,
}: {
    now: number;
    sessions: DashboardSession[] | null;
    invitations: DashboardInvitation[] | null;
}) {
    const slug = useTeamSlug();
    const rows = [
        ...useAwaitingApprovalRows(sessions, now, (session) =>
            route("/teams/[slug]/skill-track/sessions/[session_id]/review", {
                slug,
                session_id: session.id,
            }),
        ),
        ...useInvitationRows(
            invitations,
            now,
            `${route("/teams/[slug]/admin/users", { slug })}?tab=invitations` as Route,
        ),
    ];

    return (
        <div className="grid gap-4 md:grid-cols-2">
            <NeedsAttentionCard rows={rows} />
            {sessions && (
                <ComingUpCard
                    sessions={sessions}
                    now={now}
                    sessionHref={(session) =>
                        route("/teams/[slug]/skill-track/sessions/[session_id]", {
                            slug,
                            session_id: session.id,
                        })
                    }
                    sessionsHref={route("/teams/[slug]/skill-track/sessions", { slug })}
                />
            )}
        </div>
    );
}

/** The checks of the team's members (`listSkillChecks`' team filter), wherever they were made. */
function ChecksActivity({ now }: { now: number }) {
    const organization = useOrganization();
    const team = useTeam();
    const slug = useTeamSlug();
    const { data } = useSuspenseQuery(
        trpc.skillChecks.listSkillChecks.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    return (
        <ChecksActivityCard
            checks={data}
            now={now}
            checksHref={route("/teams/[slug]/skill-track/checks", { slug })}
        />
    );
}

/** The team's active members (`isActiveTeamMembership`), as Related's Personnel tile counts them. */
export function MembersTotal() {
    const organization = useOrganization();
    const team = useTeam();
    const slug = useTeamSlug();

    const { data: memberships } = useSuspenseQuery(
        trpc.teams.listTeamMemberships.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <Total
            value={memberships.filter(isActiveTeamMembership).length}
            label="Members"
            href={route("/teams/[slug]/admin/members", { slug })}
        />
    );
}

function UsersTotal() {
    const organization = useOrganization();
    const team = useTeam();
    const slug = useTeamSlug();

    const { data: users } = useSuspenseQuery(
        trpc.teamUsers.listTeamUsers.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <Total
            value={users.length}
            label="Users"
            href={route("/teams/[slug]/admin/users", { slug })}
        />
    );
}

/** A D4H call: a revoked token or an outage costs this total a dash, not the page. */
function OpenTasksTotal({ d4hTeamId }: { d4hTeamId: number }) {
    const slug = useTeamSlug();
    const href = route("/teams/[slug]/d4h/tasks", { slug });
    return (
        <ErrorBoundary fallback={<Total value="—" label="Open tasks" href={href} />}>
            <ClientSuspense fallback={<TotalSkeleton />}>
                <OpenTasksCount d4hTeamId={d4hTeamId} href={href} />
            </ClientSuspense>
        </ErrorBoundary>
    );
}

function OpenTasksCount({ d4hTeamId, href }: { d4hTeamId: number; href: Route }) {
    const organization = useOrganization();
    const { data: tasks } = useSuspenseQuery(
        trpc.d4hTasks.listOpenTasks.queryOptions({
            organizationId: organization.id,
            teamId: d4hTeamId,
        }),
    );
    return <Total value={tasks.length} label="Open tasks" href={href} />;
}

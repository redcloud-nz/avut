/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { type Route } from "next";
import { useState, type ReactNode } from "react";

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
import { type Permissions } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { trpc } from "@/trpc/client";

// Module-level, so `useHasPermission`'s memo sees the same object each render.
const SESSIONS_VIEW: Permissions = { skillCheckSession: ["view"] };
const CHECKS_VIEW: Permissions = { skillCheck: ["view"] };
const INVITATIONS_VIEW: Permissions = { invitation: ["view"] };
const PERSONNEL_VIEW: Permissions = { person: ["view"] };
const TEAMS_VIEW: Permissions = { team: ["view"] };
const MEMBERS_VIEW: Permissions = { member: ["view"] };
const SKILLS_VIEW: Permissions = { skillPackageSubscription: ["view"] };

/**
 * The organization dashboard (`/orgs/[slug]`): what needs someone's attention and what's coming
 * up first, then the recent run of skill checks, then the organization's totals as a strip of
 * links. Each piece sits behind the same permission as the page it links to, and loads in the
 * browser (`ClientSuspense`), so the page doesn't copy those permissions to prefetch them.
 */
export function Organization_Dashboard_Content() {
    const organization = useOrganization();
    const skillTrack = organization.isModuleEnabled("skill-track");
    const canSessions = useHasPermission(SESSIONS_VIEW) && skillTrack;
    const canChecks = useHasPermission(CHECKS_VIEW) && skillTrack;
    const canInvitations = useHasPermission(INVITATIONS_VIEW);
    // Read once: what is overdue or upcoming is judged against the time the page opened.
    const [now] = useState(() => Date.now());

    return (
        <Saratoga.Root className="space-y-6">
            <Saratoga.Header>
                <Saratoga.Title>{organization.name}</Saratoga.Title>
            </Saratoga.Header>

            {/* Only for someone who can see what the panels read: an empty Needs attention
                would claim nothing is waiting when they just can't see it. */}
            {(canSessions || canInvitations) && (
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

            <Totals skillTrack={skillTrack} />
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
    const { id: organizationId } = useOrganization();
    const { data } = useSuspenseQuery(
        trpc.skillCheckSessions.listSessions.queryOptions({ organizationId }),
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

function InvitationsQuery({
    children,
}: {
    children: (invitations: DashboardInvitation[]) => ReactNode;
}) {
    const { id: organizationId } = useOrganization();
    const { data } = useSuspenseQuery(
        trpc.invitations.listInvitations.queryOptions({ organizationId }),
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
    const { slug } = useOrganization();
    const rows = [
        ...useAwaitingApprovalRows(sessions, now, (session) =>
            route("/orgs/[slug]/skill-track/sessions/[session_id]/review", {
                slug,
                session_id: session.id,
            }),
        ),
        ...useInvitationRows(
            invitations,
            now,
            `${route("/orgs/[slug]/admin/users", { slug })}?tab=invitations` as Route,
        ),
    ];

    return (
        <div className="grid gap-4 md:grid-cols-2">
            <NeedsAttentionCard rows={rows} />
            {sessions && (
                <ComingUpCard
                    sessions={sessions}
                    now={now}
                    showTeam
                    sessionHref={(session) =>
                        route("/orgs/[slug]/skill-track/sessions/[session_id]", {
                            slug,
                            session_id: session.id,
                        })
                    }
                    sessionsHref={route("/orgs/[slug]/skill-track/sessions", { slug })}
                />
            )}
        </div>
    );
}

function ChecksActivity({ now }: { now: number }) {
    const { id: organizationId, slug } = useOrganization();
    const { data } = useSuspenseQuery(
        trpc.skillChecks.listSkillChecks.queryOptions({ organizationId }),
    );
    return (
        <ChecksActivityCard
            checks={data}
            now={now}
            checksHref={route("/orgs/[slug]/skill-track/checks", { slug })}
        />
    );
}

function Totals({ skillTrack }: { skillTrack: boolean }) {
    const canPersonnel = useHasPermission(PERSONNEL_VIEW);
    const canTeams = useHasPermission(TEAMS_VIEW);
    const canMembers = useHasPermission(MEMBERS_VIEW);
    const canSkills = useHasPermission(SKILLS_VIEW) && skillTrack;

    if (!canPersonnel && !canTeams && !canMembers && !canSkills) return null;

    return (
        <TotalsStrip>
            {canPersonnel && (
                <ClientSuspense fallback={<TotalSkeleton />}>
                    <PersonnelTotal />
                </ClientSuspense>
            )}
            {canTeams && (
                <ClientSuspense fallback={<TotalSkeleton />}>
                    <TeamsTotal />
                </ClientSuspense>
            )}
            {canMembers && (
                <ClientSuspense fallback={<TotalSkeleton />}>
                    <UsersTotal />
                </ClientSuspense>
            )}
            {canSkills && (
                <ClientSuspense fallback={<TotalSkeleton />}>
                    <SkillTotals />
                </ClientSuspense>
            )}
        </TotalsStrip>
    );
}

/** Active personnel only, though the label says just "Personnel". */
function PersonnelTotal() {
    const { id: organizationId, slug } = useOrganization();
    const { data } = useSuspenseQuery(
        trpc.personnel.listPersonnel.queryOptions({ organizationId }),
    );
    return (
        <Total
            value={data.filter((person) => person.status === "Active").length}
            label="Personnel"
            href={route("/orgs/[slug]/admin/personnel", { slug })}
        />
    );
}

function TeamsTotal() {
    const { id: organizationId, slug } = useOrganization();
    const { data } = useSuspenseQuery(trpc.teams.listTeams.queryOptions({ organizationId }));
    return (
        <Total
            value={data.filter((team) => team.status === "Active").length}
            label="Teams"
            href={route("/orgs/[slug]/admin/teams", { slug })}
        />
    );
}

function UsersTotal() {
    const { id: organizationId, slug } = useOrganization();
    const { data } = useSuspenseQuery(
        trpc.organizations.listMembers.queryOptions({ organizationId }),
    );
    return (
        <Total
            value={data.length}
            label="Users"
            href={route("/orgs/[slug]/admin/users", { slug })}
        />
    );
}

function SkillTotals() {
    const { id: organizationId, slug } = useOrganization();
    const { data } = useSuspenseQuery(
        trpc.skillPackageSubscriptions.listAssessableSkills.queryOptions({ organizationId }),
    );
    return (
        <>
            <Total
                value={data.skillPackages.length}
                label="Skill packages"
                href={route("/orgs/[slug]/skill-track/packages", { slug })}
            />
            <Total
                value={data.skills.length}
                label="Skills"
                href={route("/orgs/[slug]/skill-track/skills", { slug })}
            />
        </>
    );
}

/** The page's fallback: the header, then the panels, the checks card and the totals strip. */
export function Organization_Dashboard_Skeleton() {
    return (
        <Saratoga.Root aria-busy="true" className="space-y-6">
            <Saratoga.Header>
                <Skeleton className="h-9 w-64 max-w-full" />
            </Saratoga.Header>
            <PanelsSkeleton />
            <Skeleton className="h-48 rounded-xl" />
            <TotalsStrip>
                <TotalSkeleton />
                <TotalSkeleton />
                <TotalSkeleton />
            </TotalsStrip>
        </Saratoga.Root>
    );
}

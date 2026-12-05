/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ClipboardListIcon, ListTodoIcon, UserIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import { StatCard, StatCardGrid, StatCardSkeleton } from "@/components/ui/stat-card";
import { Heading } from "@/components/ui/typography";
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

/**
 * The team scope's dashboard (`/teams/[slug]`): a section of stat cards per team-scope module, each
 * card behind the same permission as the page it links to, as on the org dashboard. A section with
 * no card the viewer can see is left out.
 *
 * `d4hTasks` comes from the page, which knows whether the viewer has a personal D4H token (the
 * Tasks query throws without one) as well as the module, link and permission checks.
 */
export function Team_Dashboard_Content({ d4hTasks }: { d4hTasks: boolean }) {
    const organization = useOrganization();
    const team = useTeam();
    const teamSlug = useTeamSlug();

    const showAdmin = [
        useHasPermission(MEMBERS_VIEW),
        useHasPermission(USERS_VIEW),
        useHasPermission(INVITATIONS_VIEW),
    ].some(Boolean);
    const showSkillTrack =
        useHasPermission(SESSIONS_VIEW) && organization.isModuleEnabled("skill-track");

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <div className="min-w-0">
                    <Saratoga.Title>{team.name}</Saratoga.Title>
                    <p className="text-sm text-muted-foreground">{organization.name}</p>
                </div>
            </Saratoga.Header>

            <div className="space-y-8 mt-4">
                {showAdmin && (
                    <DashboardSection title="Admin">
                        <Protect permissions={MEMBERS_VIEW}>
                            <Suspense fallback={<StatCardSkeleton />}>
                                <MembersStat />
                            </Suspense>
                        </Protect>
                        <Protect permissions={USERS_VIEW}>
                            <Suspense fallback={<StatCardSkeleton />}>
                                <UsersStat />
                            </Suspense>
                        </Protect>
                        <Protect permissions={INVITATIONS_VIEW}>
                            <Suspense fallback={<StatCardSkeleton />}>
                                <PendingInvitationsStat />
                            </Suspense>
                        </Protect>
                    </DashboardSection>
                )}

                {d4hTasks && team.d4h && (
                    <DashboardSection title="D4H">
                        {/* A D4H call: a revoked token or an outage costs this card, not the page. */}
                        <ErrorBoundary
                            fallback={
                                <StatCard
                                    label="Open Tasks"
                                    value="—"
                                    icon={ListTodoIcon}
                                    href={route("/teams/[slug]/d4h/tasks", { slug: teamSlug })}
                                />
                            }
                        >
                            <Suspense fallback={<StatCardSkeleton />}>
                                <OpenTasksStat d4hTeamId={team.d4h.d4hTeamId} />
                            </Suspense>
                        </ErrorBoundary>
                    </DashboardSection>
                )}

                {showSkillTrack && (
                    <DashboardSection title="Skill Track">
                        <Suspense fallback={<StatCardSkeleton />}>
                            <SessionsStat />
                        </Suspense>
                    </DashboardSection>
                )}

                {!showAdmin && !d4hTasks && !showSkillTrack && (
                    <p className="text-sm text-muted-foreground">
                        Use the sidebar to open this team&apos;s modules.
                    </p>
                )}
            </div>
        </Saratoga.Root>
    );
}

function DashboardSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="space-y-4">
            <Heading level={2}>{title}</Heading>
            <StatCardGrid>{children}</StatCardGrid>
        </section>
    );
}

/** The team's active members (`isActiveTeamMembership`), as Related's Personnel tile counts them. */
export function MembersStat() {
    const organization = useOrganization();
    const team = useTeam();
    const slug = useTeamSlug();

    const { data: memberships } = useSuspenseQuery(
        trpc.teams.listTeamMemberships.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    const count = memberships.filter(isActiveTeamMembership).length;

    return (
        <StatCard
            label="Members"
            value={count}
            icon={UsersIcon}
            href={route("/teams/[slug]/admin/members", { slug })}
        />
    );
}

function UsersStat() {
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
        <StatCard
            label="Users"
            value={users.length}
            icon={UserIcon}
            href={route("/teams/[slug]/admin/users", { slug })}
        />
    );
}

/** `listTeamInvitations` returns only the pending ones. */
function PendingInvitationsStat() {
    const organization = useOrganization();
    const team = useTeam();
    const slug = useTeamSlug();

    const { data: invitations } = useSuspenseQuery(
        trpc.invitations.listTeamInvitations.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <StatCard
            label="Pending Invitations"
            value={invitations.length}
            icon={UserPlusIcon}
            href={`${route("/teams/[slug]/admin/users", { slug })}?tab=invitations`}
        />
    );
}

function OpenTasksStat({ d4hTeamId }: { d4hTeamId: number }) {
    const organization = useOrganization();
    const slug = useTeamSlug();

    const { data: tasks } = useSuspenseQuery(
        trpc.d4hTasks.listOpenTasks.queryOptions({
            organizationId: organization.id,
            teamId: d4hTeamId,
        }),
    );

    return (
        <StatCard
            label="Open Tasks"
            value={tasks.length}
            icon={ListTodoIcon}
            href={route("/teams/[slug]/d4h/tasks", { slug })}
        />
    );
}

function SessionsStat() {
    const organization = useOrganization();
    const team = useTeam();
    const slug = useTeamSlug();

    const { data: sessions } = useSuspenseQuery(
        trpc.skillCheckSessions.listSessions.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <StatCard
            label="Skill Check Sessions"
            value={sessions.length}
            icon={ClipboardListIcon}
            href={route("/teams/[slug]/skill-track/sessions", { slug })}
        />
    );
}

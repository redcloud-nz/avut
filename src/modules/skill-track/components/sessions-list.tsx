/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useState } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { TeamId, TeamRef } from "@/lib/schemas/team";
import { useFormatSessionWhen } from "@/modules/skill-track/lib/use-format-session-when";
import { useSkillTrackScope } from "@/modules/skill-track/lib/use-skill-track-scope";
import { trpc, type RouterOutput } from "@/trpc/client";

import { SkillTrack_CreateSession_Dialog } from "./create-session";
import { NO_SESSION_TEAM } from "./session-when-picker";

type Session = RouterOutput["skillCheckSessions"]["listSessions"][number];

const ALL_TEAMS = "__all__";

/**
 * The organisation's skill check sessions. With `teamId` (team scope), only that team's sessions.
 */
export default function SkillTrack_Sessions_List({ teamId }: { teamId?: TeamId } = {}) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const { formatDate } = usePreferences();
    const formatSessionWhen = useFormatSessionWhen();
    const inTeamScope = useSkillTrackScope().scope === "team";

    const { data: sessions, dataUpdatedAt } = useSuspenseQuery(
        trpc.skillCheckSessions.listSessions.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );

    const [chosenTeam, setChosenTeam] = useState<string>(ALL_TEAMS);
    // The choice outlives a visit to a session, where the team's last session can be moved or deleted.
    const teamFilter =
        chosenTeam === NO_SESSION_TEAM || sessions.some(({ team }) => team?.id === chosenTeam)
            ? chosenTeam
            : ALL_TEAMS;

    const records = sessions
        .filter(
            (session) =>
                teamFilter === ALL_TEAMS || (session.team?.id ?? NO_SESSION_TEAM) === teamFilter,
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Skill Check Sessions</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ skillCheckSession: ["create"] }}>
                        <SkillTrack_CreateSession_Dialog />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="skill-track-sessions"
                noun="sessions"
                records={records}
                recordsUpdatedAt={dataUpdatedAt}
                pageSize={50}
                emptyMessage={
                    sessions.length === 0
                        ? "No skill check sessions have been created yet."
                        : undefined
                }
                filters={
                    // Team scope lists only its own team's sessions.
                    !inTeamScope && (
                        <TeamFilter
                            sessions={sessions}
                            value={teamFilter}
                            onValueChange={setChosenTeam}
                        />
                    )
                }
                rowLink={(session) => ({
                    href: scopedRoute(
                        {
                            organization: "/orgs/[slug]/skill-track/sessions/[session_id]",
                            team: "/teams/[slug]/skill-track/sessions/[session_id]",
                        },
                        { session_id: session.id },
                    ),
                    sharedName: `session-name-${session.id}`,
                    queryKey: trpc.skillCheckSessions.getSession.queryKey({
                        organizationId: organization.id,
                        skillCheckSessionId: session.id,
                    }),
                })}
                tabs={[
                    {
                        value: "draft",
                        label: "Draft",
                        noun: "draft sessions",
                        filter: (session) => session.status === "Draft",
                    },
                    {
                        value: "approved",
                        label: "Approved",
                        noun: "approved sessions",
                        filter: (session) => session.status === "Include",
                    },
                    {
                        value: "excluded",
                        label: "Excluded",
                        noun: "excluded sessions",
                        filter: (session) => session.status === "Exclude",
                    },
                ]}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (session) => session.name || session.id,
                        search: (session) => session.name || session.id,
                        width: 2,
                    },
                    {
                        id: "when",
                        header: "When",
                        cell: (session) => formatSessionWhen(session.startsAt, session.endsAt),
                        stacked: true,
                        width: 2,
                    },
                    ...(inTeamScope
                        ? []
                        : [
                              {
                                  id: "team",
                                  header: "Team",
                                  cell: (session: Session) => session.team?.name,
                                  stacked: true,
                                  width: 2,
                              },
                          ]),
                    {
                        id: "assessor",
                        header: "Assessor",
                        cell: (session) =>
                            session.assessors.map((assessor) => assessor.name).join(", "),
                        optional: "hidden",
                        width: 2,
                    },
                    {
                        id: "updated",
                        header: "Updated",
                        cell: (session) => formatDate(session.updatedAt),
                        optional: "hidden",
                    },
                ]}
            />
        </Saratoga.Root>
    );
}

/** Narrows the list to one team's sessions, or the ones with no team. */
function TeamFilter({
    sessions,
    value,
    onValueChange,
}: {
    sessions: Session[];
    value: string;
    onValueChange: (value: string) => void;
}) {
    const teams = new Map<TeamRef["id"], string>();
    for (const { team } of sessions) {
        if (team) teams.set(team.id, team.name);
    }

    return (
        <Select value={value} onValueChange={onValueChange}>
            <SelectTrigger aria-label="Team" className="w-36 shrink-0 bg-background">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={ALL_TEAMS}>All teams</SelectItem>
                {[...teams]
                    .sort(([, a], [, b]) => a.localeCompare(b))
                    .map(([id, name]) => (
                        <SelectItem key={id} value={id}>
                            {name}
                        </SelectItem>
                    ))}
                <SelectItem value={NO_SESSION_TEAM}>No team</SelectItem>
            </SelectContent>
        </Select>
    );
}

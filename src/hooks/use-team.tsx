/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { createContext, ReactNode, use, useContext, useMemo } from "react";

import type { TeamData } from "@/lib/schemas/team";

interface TeamScope {
    /** The team, once `requireTeam` has let the viewer in. Rejects for a refused viewer. */
    team: Promise<TeamData>;
    /** The URL's slug: unlike `TeamData.slug`, never null in team scope. */
    teamSlug: Promise<string>;
}

const TeamContext = createContext<TeamScope | null>(null);

/**
 * Provides the team-scoped subtree (`/teams/[slug]`) with the team and the URL's slug, as
 * promises. Like `OrganizationProvider`, it never waits: the team layout hands down the
 * unresolved `requireTeam` result, and only the components that read the team suspend on it. A
 * bad slug or a missing grant rejects the team promise with `notFound()`, which reaches whichever
 * reader unwraps it (the page's own `requireTeam` call is what keeps its content from rendering).
 *
 * Unlike the org, the team isn't put in the query cache: it's a server snapshot, so a team-scope
 * edit must call `router.refresh()` to show its change here.
 *
 * Team pages also sit inside an `OrganizationProvider` for the team's org, so `<Protect>`,
 * `useHasPermission` and `useOrganization` work there as in org scope.
 */
export function TeamProvider({ children, team, teamSlug }: TeamScope & { children: ReactNode }) {
    const scope = useMemo(() => ({ team, teamSlug }), [team, teamSlug]);

    return <TeamContext.Provider value={scope}>{children}</TeamContext.Provider>;
}

function useTeamScope(): TeamScope {
    const scope = useContext(TeamContext);
    if (!scope) {
        throw new Error("useTeam must be used within a TeamProvider");
    }
    return scope;
}

/**
 * The team the current team-scope page is about, with its stored D4H link (whose
 * `d4hOrganisationName` reads as null), from the team layout's `requireTeam`. Suspends until it
 * resolves; no query: see `TeamProvider`.
 */
export function useTeam(): TeamData {
    return use(useTeamScope().team);
}

/**
 * The current team-scope page's team, or null outside a `TeamProvider` (in org scope, or
 * outside both scopes). Never throws outside one, so a component shared between the org and team
 * scopes can ask which one it's in. Inside one it suspends, as `useTeam` does.
 */
export function useOptionalTeam(): TeamData | null {
    const scope = useContext(TeamContext);
    return scope ? use(scope.team) : null;
}

/** The current team scope's slug, from the URL (never null, unlike `TeamData.slug`). */
export function useTeamSlug(): string {
    return use(useTeamScope().teamSlug);
}

/**
 * The current team scope's slug, from the URL, or null outside a `TeamProvider`. Never throws
 * outside one, so a component shared between the org and team scopes can link into team scope
 * when it's in one.
 */
export function useOptionalTeamSlug(): string | null {
    const scope = useContext(TeamContext);
    return scope ? use(scope.teamSlug) : null;
}

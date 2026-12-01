/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { createContext, ReactNode, use, useContext, useEffect, useMemo, useState } from "react";

import { useQueryClient, useSuspenseQueries } from "@tanstack/react-query";

import { enabledInSettings, isModuleUsable, type ModuleFlagState } from "@/lib/module-flags";
import type { OrganizationModuleId } from "@/lib/modules";
import type { Role } from "@/lib/permissions";
import { OrganizationData, OrganizationId } from "@/lib/schemas/organization";
import { OrganizationSettings } from "@/lib/schemas/organization-settings";
import { trpc } from "@/trpc/client";

/** What the org scope's provider resolves: the org, its settings and the current user's roles in it. */
export interface OrganizationContextData {
    organization: OrganizationData;
    settings: OrganizationSettings;
    roles: Role[];
    /** Environment-level module availability, resolved server-side (fixed per deployment). */
    moduleFlags: ModuleFlagState;
}

const OrganizationContext = createContext<Promise<OrganizationContextData> | null>(null);

/**
 * Provides the org scope to its subtree, as a promise of its data.
 *
 * The org layout doesn't await anything: it hands down the unresolved promise (what
 * `requireOrganization` loaded for its membership check), and only the components that call
 * `useOrganization()` suspend on it. The provider itself never waits. The team layout, which
 * still awaits `requireTeam`, passes an already-resolved promise.
 *
 * Every reader of the org's three query keys (`getOrganization`, `getOrganizationSettings`,
 * `getMyRoles`) must go through `useOrganization()`, or run after a `useOrganization()` call above
 * it: the keys are seeded per reader with `initialData`, and a plain read that creates the key
 * empty first during server rendering leaves nothing for the seed to fill.
 *
 * Rendered independently in more than one subtree is expected and fine — e.g. the org layout's
 * own consumers and the sidebar's `OrgSidebar_Modules` (the `menu` of the layout's `ScopeShell`)
 * key their queries identically, so they share one cache entry per query.
 *
 * `initialData` does nothing once a key exists, so a new promise, from a `router.refresh()`
 * re-rendering the layout, is applied separately, as `CurrentUserProvider` does: after the first
 * render, each new promise's values are written to the three keys of the org it resolves to,
 * unless a newer promise has arrived by then. That's how a change made elsewhere reaches the
 * cache on a refresh. A rejected one is ignored: the readers of that promise throw it themselves.
 */
export function OrganizationProvider({
    children,
    context,
}: {
    context: Promise<OrganizationContextData>;
    children: ReactNode;
}) {
    const queryClient = useQueryClient();
    // The first render's promise is the one the readers seed the keys from with `initialData`.
    const [initialContext] = useState(context);
    useEffect(() => {
        if (context === initialContext) return;

        let superseded = false;
        context.then(
            (c) => {
                if (superseded) return;
                const organizationId = c.organization.id;
                queryClient.setQueryData(
                    trpc.organizations.getOrganization.queryOptions({ organizationId }).queryKey,
                    c.organization,
                );
                queryClient.setQueryData(
                    trpc.settings.getOrganizationSettings.queryOptions({ organizationId }).queryKey,
                    c.settings,
                );
                queryClient.setQueryData(
                    trpc.organizations.getMyRoles.queryOptions({ organizationId }).queryKey,
                    c.roles,
                );
            },
            () => {},
        );
        return () => {
            superseded = true;
        };
    }, [context, initialContext, queryClient]);

    return <OrganizationContext.Provider value={context}>{children}</OrganizationContext.Provider>;
}

export function useOrganization(): OrganizationClient {
    const contextPromise = useContext(OrganizationContext);
    if (!contextPromise) {
        throw new Error("useOrganization must be used within an OrganizationProvider");
    }
    const context = use(contextPromise);
    const organizationId: OrganizationId = context.organization.id;
    const { moduleFlags } = context;

    // The promise's values are `initialData`, not the return value: the data lands in the query
    // cache under the usual keys, ready without a fetch, and the mutation effects that write or
    // invalidate these keys (org update, settings, own roles) still update every reader.
    // `initialData` only applies when the key isn't cached yet, so a later write wins.
    const [{ data: organization }, { data: settings }, { data: roles }] = useSuspenseQueries({
        queries: [
            {
                ...trpc.organizations.getOrganization.queryOptions({ organizationId }),
                initialData: context.organization,
            },
            {
                ...trpc.settings.getOrganizationSettings.queryOptions({ organizationId }),
                initialData: context.settings,
            },
            {
                ...trpc.organizations.getMyRoles.queryOptions({ organizationId }),
                initialData: context.roles,
            },
        ],
    });

    return useMemo(
        () => new OrganizationClient(organization, settings, roles, moduleFlags),
        [organization, settings, roles, moduleFlags],
    );
}

export class OrganizationClient {
    readonly id: OrganizationId;
    readonly name: string;
    readonly slug: string;
    readonly settings: OrganizationSettings;
    readonly roles: Role[];
    readonly moduleFlags: ModuleFlagState;

    constructor(
        organization: OrganizationData,
        settings: OrganizationSettings,
        roles: Role[],
        moduleFlags: ModuleFlagState,
    ) {
        this.id = organization.id;
        this.name = organization.name;
        this.slug = organization.slug;
        this.settings = settings;
        this.roles = roles;
        this.moduleFlags = moduleFlags;
    }

    /**
     * Whether `moduleId` is usable for this org in this deployment: its Vercel flag must be
     * on for the current environment, the org must have opted in via settings, and the module
     * it `requires` (if any) must be usable too. `admin` is always on once flag-available.
     */
    isModuleEnabled(moduleId: OrganizationModuleId): boolean {
        return isModuleUsable(this.moduleFlags, moduleId, enabledInSettings(this.settings));
    }
}

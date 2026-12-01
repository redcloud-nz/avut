/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 *  Path: /(wrapper)/(authenticated)
 */

import { connection } from "next/server";
import { ReactNode, Suspense } from "react";

import { SessionWatcher } from "@/components/auth/session-watcher";
import { Std } from "@/components/blocks/std";
import { ClientOnly } from "@/components/client-only";
import { HelpRoutesProvider } from "@/components/docs/help-routes-context";
import { AppNavbar } from "@/components/nav/app-navbar";
import { ScopeSidebar_Modules } from "@/components/nav/scope-sidebar-modules";
import { ScopeSwitcher_FromPath, ScopeSwitcher_Skeleton } from "@/components/nav/scope-switcher";
import { SidebarPortalOutlet, SidebarPortalProvider } from "@/components/nav/sidebar-portal";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarRail,
} from "@/components/ui/sidebar";
import { WhatsNew } from "@/components/whats-new/whats-new";
import { WhatsNewVersionButton } from "@/components/whats-new/whats-new-button";
import { CurrentUserProvider, type CurrentUserData } from "@/hooks/use-current-user";
import { ImpersonationBanner } from "@/modules/system-admin/components/impersonation-banner";
import { TimeZoneAutoDetect } from "@/modules/user-settings/components/timezone-auto-detect";
import { helpCardRoutes } from "@/server/docs";
import { resolveUserModuleFlags } from "@/server/module-flags";
import { requireSession } from "@/server/session";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

// No top-level await. The current user (session and preferences) goes down as a promise the
// layout doesn't wait for: `CurrentUserProvider` puts both queries into the cache, pending on it,
// before anything below renders, so their readers use the ordinary query options and read with
// suspense, and it applies the new promise a `router.refresh()` brings. Until the sidebar moves to
// `ScopeShell` (plan Task 7b), the `HydrateClient` below also dehydrates the two queries
// `resolveCurrentUser` fetched into the server query client: a second copy, not one the provider
// relies on. The session gate, and the two components that read the current user here, are holes
// of their own. Layouts aren't guards (`docs/patterns/route-access-control.md`), so moving the gate
// into a hole opens nothing.
export default function AuthenticatedLayout(props: { children: ReactNode }) {
    // Until task 7b, `ScopeSwitcher_FromPath` reads these for its label on org and team pages
    // (and the switcher's dropdown on open) — prefetching here removes the round trip that would
    // otherwise show as the label's skeleton. Inside `HydrateClient` below for the same reason:
    // without the hydrated copy, the label's queries would fetch through the client link during
    // server rendering, which refuses.
    prefetch(trpc.user.listMemberships.queryOptions());
    prefetch(trpc.user.listTeamGrants.queryOptions());

    return (
        <CurrentUserProvider currentUser={resolveCurrentUser()}>
            {/* Redirects to sign-in when the cookie is stale (the proxy only checks that one is
                present). In a hole, so it streams a redirect rather than holding up the frame.
                Renders nothing. */}
            <Suspense fallback={null}>
                <SessionGate />
            </Suspense>
            {/* Both read the current user, so they wait for it here rather than holding up the
                frame. */}
            <Suspense fallback={null}>
                {/* Redirects to sign-in if the session is revoked or expires after first paint —
                    see the hook's own docstring. Renders nothing. */}
                <SessionWatcher />
                <ImpersonationBanner />
            </Suspense>
            {/* Adopts the browser's zone as `display.timeZone` on a user's first visit with no
                saved preference — see the component's own docstring. Renders nothing. */}
            <ClientOnly>
                <TimeZoneAutoDetect />
            </ClientOnly>
            <HydrateClient>
                <SidebarPortalProvider>
                    <Sidebar>
                        <SidebarHeader className="flex flex-row items-center pb-0">
                            <div className="min-w-0 flex-1">
                                <Suspense fallback={<ScopeSwitcher_Skeleton />}>
                                    <ScopeSwitcher_FromPath />
                                </Suspense>
                            </div>
                        </SidebarHeader>
                        <SidebarContent className="overflow-hidden">
                            <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)] [scrollbar-gutter:stable]">
                                <Suspense fallback={null}>
                                    <ScopeSidebar_ModulesHole />
                                </Suspense>
                                <SidebarPortalOutlet />
                            </div>
                        </SidebarContent>
                        <SidebarFooter>
                            <div className="flex justify-center text-center text-xs text-muted-foreground">
                                <WhatsNewVersionButton />
                            </div>
                        </SidebarFooter>
                        <SidebarRail />
                    </Sidebar>
                    {/* Outside `<Sidebar>`: on mobile its offcanvas sheet unmounts its content
                        while closed, so a dialog in there could never open on its own. Browser-only:
                        it reads `?whats-new=` and `getUnseen`, neither needed for first paint. */}
                    <ClientOnly>
                        <WhatsNew />
                    </ClientOnly>
                    <HelpRoutesProvider cards={helpCardRoutes()}>
                        <Std.SidebarInset navbar={<AppNavbar />}>{props.children}</Std.SidebarInset>
                    </HelpRoutesProvider>
                </SidebarPortalProvider>
            </HydrateClient>
        </CurrentUserProvider>
    );
}

/** `requireSession()` in a hole of its own. Renders nothing. */
async function SessionGate() {
    await requireSession();
    return null;
}

/** The user and system scopes' sidebar menu, behind the user modules' flag state. */
async function ScopeSidebar_ModulesHole() {
    // Flag evaluation uses `Math.random()`, which prerendering rejects: request time first.
    await connection();
    const userModuleFlags = await resolveUserModuleFlags();

    return <ScopeSidebar_Modules userModuleFlags={userModuleFlags} />;
}

/**
 * Not awaited by the layout. Resolves to the procedures' outputs, not better-auth's raw session:
 * the value is serialized into the page, and the raw session carries its token.
 *
 * Starts with `requireSession()`, the session gate's own check, so without a usable session the
 * promise rejects with the gate's redirect: sign-in for a missing or stale session, the
 * account-closed screen for a closed account (#296). Without it, a closed account would fail
 * `getUserSettings` with `FORBIDDEN`, and a reader rethrowing that could unmount the gate before
 * its redirect ran. All three reads share one session lookup (`getSession` and
 * `createTrpcContext` are `cache()`d per request), and neither query retries on the server.
 */
async function resolveCurrentUser(): Promise<CurrentUserData> {
    await requireSession();
    const [session, settings] = await Promise.all([
        fetchQuery(trpc.user.getSession.queryOptions()),
        fetchQuery(trpc.settings.getUserSettings.queryOptions()),
    ]);
    // Never null: `requireSession()` above has already redirected when there's no session.
    return { session: session!, settings };
}

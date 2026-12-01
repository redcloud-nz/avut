/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 *  Path: /(wrapper)/(authenticated)
 */

import { ReactNode, Suspense } from "react";

import { SessionWatcher } from "@/components/auth/session-watcher";
import { ClientOnly } from "@/components/client-only";
import { HelpRoutesProvider } from "@/components/docs/help-routes-context";
import { WhatsNew } from "@/components/whats-new/whats-new";
import { CurrentUserProvider, type CurrentUserData } from "@/hooks/use-current-user";
import { ImpersonationBanner } from "@/modules/system-admin/components/impersonation-banner";
import { TimeZoneAutoDetect } from "@/modules/user-settings/components/timezone-auto-detect";
import { helpCardRoutes } from "@/server/docs";
import { requireSession } from "@/server/session";
import { fetchQuery, trpc } from "@/trpc/server";

// What every authenticated page shares, whatever its scope. No top-level await and no
// `HydrateClient`. The frame itself (sidebar, navbar, page column) is each scope root's, through
// `ScopeShell` (`orgs/[slug]`, `teams/[slug]`, `user`, `system`), so its menu can read the
// scope's own context; this layout keeps only what's scope-independent.
//
// The current user (session and preferences) goes down as a promise the layout doesn't wait for:
// `CurrentUserProvider` puts both queries into the cache, pending on it, before anything below
// renders, so their readers use the ordinary query options and read with suspense, and it applies
// the new promise a `router.refresh()` brings. The session gate, and the two components that read
// the current user here, are holes of their own. Layouts aren't guards
// (`docs/patterns/route-access-control.md`), so moving the gate into a hole opens nothing.
export default function AuthenticatedLayout(props: { children: ReactNode }) {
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
            {/* Outside any `<Sidebar>`: on mobile its offcanvas sheet unmounts its content while
                closed, so a dialog in there could never open on its own. Browser-only: it reads
                `?whats-new=` and `getUnseen`, neither needed for first paint. */}
            <ClientOnly>
                <WhatsNew />
            </ClientOnly>
            {/* Wraps every scope's frame: the navbar's Help reads the cards. */}
            <HelpRoutesProvider cards={helpCardRoutes()}>{props.children}</HelpRoutesProvider>
        </CurrentUserProvider>
    );
}

/** `requireSession()` in a hole of its own. Renders nothing. */
async function SessionGate() {
    await requireSession();
    return null;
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

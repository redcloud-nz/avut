/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The body of the `/auth/*` and `/invitations/*` shells: the page's card on the left, and Artie
 * with the tagline on the right from `lg`.
 */

import { Suspense, type ReactNode } from "react";

import {
    AuthMascot,
    AuthMascot_FromPath,
    type AuthMascotPose,
} from "@/components/auth/auth-mascot";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { cn } from "@/lib/utils";

export function AuthFrame({
    children,
    pose,
}: {
    children: ReactNode;
    /** Artie's pose. Left out, it follows the path (see `AuthMascot_FromPath`). */
    pose?: AuthMascotPose;
}) {
    return (
        <main className={cn(PUBLIC_CONTAINER, "grid flex-1 lg:grid-cols-2 lg:gap-10")}>
            {/* Each page renders its card in an `Argus.Root`; the frame supplies the surface and
                the side padding, so the root's own page tint and padding are cleared here. */}
            <div className="flex flex-col *:bg-transparent *:px-0 *:py-8 md:*:py-12">
                {children}
            </div>
            <aside className="hidden flex-col items-start justify-center py-10 lg:flex">
                {/* Artie centred over the tagline, whichever is wider. */}
                <div className="flex flex-col items-center gap-6">
                    {pose ? (
                        <AuthMascot pose={pose} />
                    ) : (
                        // Reading the path blocks prerendering on a dynamic route
                        // (/auth/verify-email/[email]), so it streams in there. Static routes
                        // still prerender the right pose.
                        <Suspense fallback={<AuthMascot pose="login" />}>
                            <AuthMascot_FromPath />
                        </Suspense>
                    )}
                    <p className="max-w-[22ch] font-display text-3xl leading-tight font-semibold tracking-tight text-balance">
                        Assorted, vaguely useful tools for volunteer response teams.
                    </p>
                </div>
            </aside>
        </main>
    );
}

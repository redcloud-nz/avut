/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /public/d4h-nag/opt-out/[token]
 */

import type { Metadata } from "next";
import { Suspense } from "react";

import {
    OptOut_LinkInvalid,
    OptOut_Skeleton,
    OptOut_Status,
} from "@/components/d4h-nag-opt-out/opt-out-status";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { linkTokenSchema } from "@/lib/schemas/d4h-nag";
import { cn } from "@/lib/utils";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The URL carries a secret link token: keep it out of search indexes, and out of the Referer
// header of anything the page links to.
export const metadata: Metadata = {
    title: "Attendance reminders",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
};

// Not `async` — see the note in /auth/sign-in/page.tsx.
export default function D4HNagOptOut_Page(props: PageProps<"/public/d4h-nag/opt-out/[token]">) {
    return (
        <main className={cn(PUBLIC_CONTAINER, "flex-1 py-14 md:py-20")}>
            <div className="flex max-w-xl flex-col gap-6">
                <h1 className="font-display text-4xl leading-[0.95] font-semibold tracking-tight md:text-5xl">
                    Attendance reminders
                </h1>
                <Suspense fallback={<OptOut_Skeleton />}>
                    <OptOut_FromParams params={props.params} />
                </Suspense>
                <p className="border-t border-border pt-6 text-sm leading-relaxed text-muted-foreground">
                    AVUT sends these when you haven&apos;t yet answered an invitation in D4H. Your
                    organisation chooses which invitations and when.
                </p>
            </div>
        </main>
    );
}

async function OptOut_FromParams({
    params,
}: {
    params: PageProps<"/public/d4h-nag/opt-out/[token]">["params"];
}) {
    const { token } = await params;

    // Access is by the token alone, through the public procedures. A token the procedure's
    // input would reject can never match, so it gets the same answer as an unknown one.
    if (!linkTokenSchema.safeParse(token).success) return <OptOut_LinkInvalid />;

    // Read only: the page's GET never changes state, since email link scanners open every URL.
    prefetch(trpc.d4hNag.getOptOutByToken.queryOptions({ token }));

    return (
        <HydrateClient>
            <OptOut_Status token={token} />
        </HydrateClient>
    );
}

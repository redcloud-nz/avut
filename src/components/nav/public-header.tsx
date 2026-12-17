/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Shared header for every public (unauthenticated-reachable) page: `/`, `/docs`,
 * `/auth/*`, `/policies/*`. See docs/reviews/2026-09-12-suspense-boundaries.md — the session
 * check backing the CTA is the only dynamic part of this component, isolated in
 * its own `<Suspense>` so pages using this header stay otherwise prerenderable.
 */

import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { SiGithub } from "@icons-pack/react-simple-icons";

import { ModeToggle } from "@/components/nav/mode-toggle";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/link";
import { docsHref } from "@/lib/docs-sections";
import { REPO_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { hasActiveSession } from "@/server/session";

function SignedOutCta() {
    return (
        <Button asChild variant="outline" size="sm">
            <Link href="/auth/sign-in">Sign In</Link>
        </Button>
    );
}

function SignedInCta() {
    return (
        <Button asChild size="sm">
            <Link href="/user">Open AVUT</Link>
        </Button>
    );
}

async function HeaderCta() {
    return (await hasActiveSession()) ? <SignedInCta /> : <SignedOutCta />;
}

export function PublicHeader({
    showCta = true,
    menu,
    search,
}: {
    /** Off on `/auth/*` — showing sign-in/sign-up CTAs while already on that flow is redundant. */
    showCta?: boolean;
    /** Rendered before the logo, grouped with it — the docs' mobile nav trigger. */
    menu?: ReactNode;
    /** Rendered first in the right-hand nav — the docs search. */
    search?: ReactNode;
}) {
    return (
        <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
            <div
                // Tight gaps below `sm` leave room for the docs' `menu` button at 360px.
                className={cn(
                    PUBLIC_CONTAINER,
                    "flex items-center justify-between gap-3 py-3.5 sm:gap-6",
                )}
            >
                <div className="flex items-center gap-2">
                    {menu}
                    <Link href="/" className="shrink-0">
                        <Image
                            src="/avut-logo.svg"
                            alt="A.V.U.T."
                            width={96}
                            height={32}
                            loading="eager"
                            className="h-auto w-24 dark:invert"
                        />
                    </Link>
                </div>
                <nav className="flex items-center gap-2 text-sm text-muted-foreground sm:gap-4">
                    {search}
                    <Link href="/features" className="hover:text-foreground">
                        Features
                    </Link>
                    {/* On a phone in the docs, the `menu` button is the way round them. */}
                    <Link
                        href={docsHref("")}
                        className={cn("hover:text-foreground", menu && "hidden sm:inline")}
                    >
                        Docs
                    </Link>
                    <ExternalLink
                        href={REPO_URL}
                        aria-label="GitHub"
                        noDecoration
                        className="hidden hover:text-foreground sm:inline"
                    >
                        <SiGithub className="size-4" />
                    </ExternalLink>
                    {/* Below `sm` the toggle lives in the footer, to leave room for the links. */}
                    <div className="hidden sm:contents">
                        <ModeToggle />
                    </div>
                    {showCta && (
                        // Invisible copies of both buttons size the slot to the wider one while the
                        // session check runs, and the real button lands in the same grid cell.
                        // A signed-in visitor sees no flash of Sign In, and nothing to the left
                        // moves either way.
                        <div className="grid justify-items-end *:col-start-1 *:row-start-1">
                            <div className="invisible flex items-center" aria-hidden>
                                <SignedOutCta />
                            </div>
                            <div className="invisible flex items-center" aria-hidden>
                                <SignedInCta />
                            </div>
                            <div className="flex items-center gap-1.5">
                                <Suspense fallback={null}>
                                    <HeaderCta />
                                </Suspense>
                            </div>
                        </div>
                    )}
                </nav>
            </div>
        </header>
    );
}

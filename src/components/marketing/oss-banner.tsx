/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Home-page-only "Open source, MIT licensed" banner, sitting between the page content and the
 * shared PublicFooter (public-footer.tsx).
 */

import { SiGithub } from "@icons-pack/react-simple-icons";

import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { ExternalLink } from "@/components/ui/link";
import { REPO_SLUG, REPO_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

export function OssBanner() {
    return (
        // Inverted in light mode; in dark mode inverting would make a white band, so it sits on the muted surface instead.
        <div className="bg-foreground text-background dark:bg-muted dark:text-foreground">
            <section
                className={cn(
                    PUBLIC_CONTAINER,
                    "flex flex-col justify-between gap-6 py-9 sm:flex-row sm:items-center",
                )}
            >
                <div className="flex flex-col gap-1.5">
                    <h2 className="font-display text-2xl font-semibold tracking-tight">
                        Open source, MIT licensed.
                    </h2>
                    <p className="text-sm leading-relaxed text-background/70 dark:text-muted-foreground">
                        Read the code, file an issue, or run your own copy. Next.js, Postgres, tRPC
                        — nothing exotic.
                    </p>
                </div>
                <ExternalLink
                    href={REPO_URL}
                    noDecoration
                    className="inline-flex h-9 shrink-0 items-center gap-2 self-start whitespace-nowrap rounded-md bg-background/10 px-3.5 text-sm font-medium text-background hover:bg-background/20 dark:bg-foreground/10 dark:text-foreground dark:hover:bg-foreground/15 sm:self-auto"
                >
                    <SiGithub className="size-4" />
                    {REPO_SLUG}
                </ExternalLink>
            </section>
        </div>
    );
}

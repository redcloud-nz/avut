/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Shared footer for every public (unauthenticated-reachable) page. See public-header.tsx.
 * The "Open source, MIT licensed" banner is home-page-only — see marketing/oss-banner.tsx.
 */

import Image from "next/image";
import Link from "next/link";

import { ModeToggle } from "@/components/nav/mode-toggle";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { CopyrightString } from "@/components/ui/copyright";
import { cn } from "@/lib/utils";

export function PublicFooter() {
    return (
        <footer className="border-t border-border">
            <div
                className={cn(
                    PUBLIC_CONTAINER,
                    "flex flex-col items-center gap-2 py-4 text-[13px] text-muted-foreground sm:flex-row sm:justify-between",
                )}
            >
                <Image
                    src="/avut-logo.svg"
                    alt="A.V.U.T."
                    width={72}
                    height={24}
                    className="hidden h-auto w-[72px] opacity-60 dark:invert sm:block"
                />
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center">
                    <Link href="/policies/privacy" className="hover:text-foreground">
                        Privacy Policy
                    </Link>
                    <Link href="/policies/terms-of-service" className="hover:text-foreground">
                        Terms of Service
                    </Link>
                    <CopyrightString />
                    {/* The header drops its theme toggle below `sm`; it's here instead. */}
                    <span className="sm:hidden">
                        <ModeToggle />
                    </span>
                </div>
            </div>
        </footer>
    );
}

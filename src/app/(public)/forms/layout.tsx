/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Shared shell for `/forms/*`, the forms opened from an emailed or shared link. Whoever opens one may have no AVUT
 * account, and most open it on a phone: a slim header that scrolls away (not the sticky public
 * header), so the form keeps the screen. The footer sits after the form, as on other public pages.
 */

import Image from "next/image";
import type { ReactNode } from "react";

import { ModeToggle } from "@/components/nav/mode-toggle";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { publicFonts } from "@/components/nav/public-fonts";
import { PublicFooter } from "@/components/nav/public-footer";
import { cn } from "@/lib/utils";

export default function FormsPublicLayout({ children }: { children: ReactNode }) {
    return (
        <div
            data-slot="public-shell"
            className={cn(
                "flex min-h-svh w-full flex-col bg-background text-foreground",
                publicFonts,
            )}
        >
            <header className="border-b border-border">
                <div className={cn(PUBLIC_CONTAINER, "flex items-center justify-between py-1.5")}>
                    <Image
                        src="/avut-logo.svg"
                        alt="A.V.U.T."
                        width={64}
                        height={21}
                        loading="eager"
                        className="h-auto w-16 dark:invert"
                    />
                    <ModeToggle />
                </div>
            </header>
            <main className="flex-1">{children}</main>
            <PublicFooter />
        </div>
    );
}

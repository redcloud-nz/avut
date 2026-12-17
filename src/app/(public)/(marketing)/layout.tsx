/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Shared shell for the marketing-facing public pages — `/`, `/features`, `/policies/*` — with the
 * full header (Docs link, GitHub, theme toggle, sign-in/sign-up CTA) and footer. `/auth/*` gets
 * its own sibling layout with the CTA hidden — see `(public)/auth/layout.tsx` — and `/docs`
 * owns its header and footer in `(public)/(docs)/docs/layout.tsx`.
 */

import type { ReactNode } from "react";

import { publicFonts } from "@/components/nav/public-fonts";
import { PublicFooter } from "@/components/nav/public-footer";
import { PublicHeader } from "@/components/nav/public-header";
import { cn } from "@/lib/utils";

export default function MarketingLayout({ children }: { children: ReactNode }) {
    return (
        <div
            data-slot="public-shell"
            className={cn(
                "flex min-h-svh w-full flex-col bg-background text-foreground",
                publicFonts,
            )}
        >
            <PublicHeader />
            {children}
            <PublicFooter />
        </div>
    );
}

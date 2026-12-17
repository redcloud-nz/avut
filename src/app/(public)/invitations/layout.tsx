/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Shared shell for `/invitations/*`, the same header/footer as `/auth/*` — the page is the
 * front door for someone who may not have an account yet, so the sign-in CTA is hidden.
 */

import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";

import { AuthFrame } from "@/components/auth/auth-frame";
import { publicFonts } from "@/components/nav/public-fonts";
import { PublicFooter } from "@/components/nav/public-footer";
import { PublicHeader } from "@/components/nav/public-header";
import { cn } from "@/lib/utils";

export default function InvitationsLayout({ children }: { children: ReactNode }) {
    return (
        <div
            data-slot="public-shell"
            className={cn(
                "flex min-h-svh w-full flex-col bg-background text-foreground",
                publicFonts,
            )}
        >
            <PublicHeader showCta={false} />
            {/* (public) sits outside (wrapper)/layout.tsx's AppProviders, so the Decline
                confirmation dialog's `?action=` param needs its own adapter here. */}
            <NuqsAdapter>
                <AuthFrame pose="welcome">{children}</AuthFrame>
            </NuqsAdapter>
            <PublicFooter />
        </div>
    );
}

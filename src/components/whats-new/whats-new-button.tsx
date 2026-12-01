/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The two ways to reopen the What's new dialog: the version string in the sidebar footer, and an
 * item in the user menu. Both only set `?whats-new=`; `WhatsNew` (`whats-new.tsx`) does the rest.
 */

"use client";

import { SparklesIcon } from "lucide-react";
import { ComponentProps, Suspense } from "react";

import { useQuery } from "@tanstack/react-query";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { VersionString } from "@/components/ui/version-string";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";

import { useOpenWhatsNew } from "./whats-new";

/**
 * The sidebar footer's version string, as a button that opens the What's new dialog. It carries
 * a dot while anything is unseen.
 *
 * Part of the static frame: the version string renders at once. The setter reads `?whats-new=`
 * (`useSearchParams`, through nuqs), which can hold a render back, so it and the dot sit behind a
 * `Suspense` whose fallback is the same button, disabled.
 */
export function WhatsNewVersionButton({ className }: { className?: string }) {
    return (
        <Suspense fallback={<VersionButton className={className} disabled />}>
            <WhatsNewVersionButton_Live className={className} />
        </Suspense>
    );
}

function WhatsNewVersionButton_Live({ className }: { className?: string }) {
    const openWhatsNew = useOpenWhatsNew();

    return (
        <VersionButton className={className} onClick={openWhatsNew}>
            <UnseenDot />
        </VersionButton>
    );
}

/** The button itself: the version string, plus whatever `children` adds (the unseen dot). */
function VersionButton({
    className,
    children,
    ...props
}: Omit<ComponentProps<"button">, "type" | "title">) {
    return (
        <button
            type="button"
            title="What's new"
            className={cn(
                "relative rounded-md px-2 py-1 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-hidden disabled:pointer-events-none",
                className,
            )}
            {...props}
        >
            <VersionString layout="stacked" />
            <span className="sr-only"> — What&apos;s new</span>
            {children}
        </button>
    );
}

/**
 * The unseen marker on `WhatsNewVersionButton`. Shares `WhatsNew`'s `getUnseen` cache entry, so
 * it's still one request; nothing shows while it loads or if it fails.
 */
function UnseenDot() {
    const { data: unseen } = useQuery(trpc.whatsNew.getUnseen.queryOptions());
    if (!unseen || unseen.entries.length === 0) return null;

    return (
        <>
            <span aria-hidden className="absolute top-1 right-0 size-1.5 rounded-full bg-primary" />
            <span className="sr-only">(unseen updates)</span>
        </>
    );
}

/** "What's new" in the user menu. Mount inside a `DropdownMenuContent`. */
export function WhatsNewMenuItem() {
    const openWhatsNew = useOpenWhatsNew();

    return (
        <DropdownMenuItem onSelect={openWhatsNew}>
            <SparklesIcon />
            <span>What&apos;s new</span>
        </DropdownMenuItem>
    );
}

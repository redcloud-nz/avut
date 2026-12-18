/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { ArrowUpRightIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryState } from "nuqs";
import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type ComponentProps,
    type ReactNode,
} from "react";

import { MDXContent } from "@content-collections/mdx/react";
import { useQuery } from "@tanstack/react-query";

import type { HelpCardPayload } from "@/app/(public)/(docs)/docs/help/[...slug]/route";
import { DocsFlagsProvider } from "@/components/docs/docs-flags-context";
import { HELP_CARD_GAP, helpCardFits } from "@/components/docs/help-card-dock";
import { KeyTerms } from "@/components/docs/key-terms";
import { docsMdxComponents } from "@/components/docs/mdx-components";
import { Button } from "@/components/ui/button";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { useSidebar } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { pageScrollbarWidth, usePageScrollbarWidth } from "@/hooks/use-page-scrollbar-width";
import { cn } from "@/lib/utils";

// Cards are short and read in a narrow sheet, so they get tighter spacing than
// the `/docs` page the shared components are tuned for.
const sheetMdxComponents = {
    ...docsMdxComponents,
    p: (p: ComponentProps<"p">) => <p {...p} className="my-2.5 leading-6" />,
    ul: (p: ComponentProps<"ul">) => <ul {...p} className="my-2.5 ml-5 list-disc space-y-1" />,
    ol: (p: ComponentProps<"ol">) => <ol {...p} className="my-2.5 ml-5 list-decimal space-y-1" />,
    li: (p: ComponentProps<"li">) => <li {...p} className="leading-6" />,
};

/**
 * Global contextual-help sheet. Reads `?help=<id>` (written by `<PageHelpButton>`),
 * fetches that help card (`content/help/<id>.mdx`), and renders it in a side
 * sheet: the card body, its key terms, and a link to the full guide. Mounted
 * once in `src/components/providers/app-providers.tsx`.
 */
export function HelpSheet() {
    const [help, setHelp] = useQueryState("help", parseAsString);
    const open = help !== null;

    const query = useQuery({
        queryKey: ["help-card", help],
        enabled: open,
        staleTime: Infinity,
        retry: false, // a missing/hidden card will not appear on retry
        queryFn: async (): Promise<HelpCardPayload> => {
            const res = await fetch(`/docs/help/${help}`);
            if (!res.ok) throw new Error(`Help content not found for "${help}"`);
            return res.json();
        },
    });

    function onOpenChange(next: boolean) {
        if (!next) void setHelp(null, { history: "replace" });
    }

    const docked = useDocked(open);

    const title = query.data?.title ?? "Help";

    const body = (
        <div className="min-h-0 flex-1 px-4 py-3 overflow-y-auto [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)]">
            {query.isPending ? (
                <div className="flex justify-center py-12">
                    <Spinner />
                </div>
            ) : query.isError ? (
                <p className="text-muted-foreground py-8 text-sm">
                    No help content is available for this page yet.
                </p>
            ) : (
                <DocsFlagsProvider syntheticChecksEnabled={query.data.syntheticChecksEnabled}>
                    <MDXContent code={query.data.code} components={sheetMdxComponents} />
                    <KeyTerms slugs={query.data.keyTerms} className="my-4 p-3" />
                </DocsFlagsProvider>
            )}
        </div>
    );

    const guideLink: ReactNode = query.isSuccess ? (
        <Link
            href={query.data.guideHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary inline-flex items-center gap-1 text-sm hover:underline"
        >
            Open the full guide
            <ArrowUpRightIcon className="size-3.5" />
        </Link>
    ) : null;

    // Not yet measured for this opening: render neither form (see `useDocked`).
    if (open && docked === null) return null;

    // Beside a standard page with room on the desk to its right, help is a card there rather than
    // an overlay. It isn't modal: the page stays live beside it.
    if (open && docked) {
        return (
            <HelpCard title={title} footer={guideLink} onClose={() => onOpenChange(false)}>
                {body}
            </HelpCard>
        );
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="w-full gap-0 data-[side=right]:sm:max-w-160">
                <SheetHeader className="border-b px-4 py-3">
                    <SheetTitle>{title}</SheetTitle>
                    <SheetDescription>Quick Guide</SheetDescription>
                </SheetHeader>
                {body}
                {guideLink ? (
                    <SheetFooter className="border-t px-4 py-3">{guideLink}</SheetFooter>
                ) : null}
            </SheetContent>
        </Sheet>
    );
}

/**
 * The docked help card: fixed on the desk beside the sheet, as wide as the room there allows, following it as the sidebar opens and
 * closes (on the sidebar's curve, `ui/sidebar.tsx`). It takes focus when it opens and gives it
 * back when it closes; Escape inside it closes it.
 */
function HelpCard({
    title,
    footer,
    onClose,
    children,
}: {
    title: string;
    footer: ReactNode;
    onClose: () => void;
    children: ReactNode;
}) {
    const { state: sidebarState } = useSidebar();
    const scrollbarWidth = usePageScrollbarWidth();
    const ref = useRef<HTMLElement>(null);

    useEffect(() => {
        const previous = document.activeElement;
        ref.current?.focus();
        return () => {
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        };
    }, []);

    return (
        <aside
            ref={ref}
            tabIndex={-1}
            aria-label={title}
            data-component="HelpCard"
            // Clear of the page column's scrollbar, which runs down the window's right edge.
            style={{ right: HELP_CARD_GAP + scrollbarWidth }}
            onKeyDown={(event) => {
                if (event.key === "Escape") onClose();
            }}
            className={cn(
                "fixed top-(--header-height) bottom-2 z-20 flex max-w-160 flex-col overflow-hidden rounded-xl border bg-page text-sm shadow-md outline-none",
                "transition-[left] duration-200 ease-linear",
                // Past the sidebar (or the gap left when it's hidden), the sheet, and a gap the
                // size of the sheet's own right margin. It takes the room up to the window's edge,
                // at least `HELP_CARD_WIDTH` (the docking rule) and at most `max-w-160`.
                sidebarState === "expanded"
                    ? "left-[calc(var(--sidebar-width)+var(--sheet-width)+0.5rem)]"
                    : "left-[calc(0.5rem+var(--sheet-width)+0.5rem)]",
            )}
        >
            <header className="relative border-b px-4 py-3 pr-10">
                <h2 className="font-heading text-base font-medium">{title}</h2>
                <p className="text-muted-foreground text-sm">Quick Guide</p>
                <Button
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-2 right-2"
                    onClick={onClose}
                >
                    <XIcon />
                    <span className="sr-only">Close help</span>
                </Button>
            </header>
            {children}
            {footer ? <footer className="border-t px-4 py-3">{footer}</footer> : null}
        </aside>
    );
}

/**
 * Whether help docks beside the page (`helpCardFits`). Worked out from the sidebar's state rather
 * than measured, so it settles at once instead of following the sidebar's animation. Watched only
 * while help is open, since the window, the sidebar and the page can all change under it.
 */
function useDocked(open: boolean) {
    const { state: sidebarState, isMobile } = useSidebar();
    // Unknown (null) until measured for this opening, so neither form renders first and hands
    // over to the other: the card would record the overlay, not the Help button, as what to give
    // focus back to. Measured before paint, so nothing waits visibly.
    const [docked, setDocked] = useState<boolean | null>(null);
    // Forget the last answer on closing, so the next opening measures afresh.
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (!open) setDocked(null);
    }

    useLayoutEffect(() => {
        if (!open) return;
        const update = () => {
            const sheet = document.querySelector<HTMLElement>('[data-slot="page-sheet"]');
            const standard = !!sheet?.querySelector('[data-sheet="standard"]');
            const sidebar = document.querySelector<HTMLElement>('[data-slot="sidebar-container"]');
            setDocked(
                !isMobile &&
                    helpCardFits({
                        viewportWidth: window.innerWidth - pageScrollbarWidth(),
                        sheetLeft:
                            sidebarState === "expanded"
                                ? (sidebar?.offsetWidth ?? 0)
                                : HELP_CARD_GAP,
                        sheetWidth: sheet && standard ? sheet.offsetWidth : null,
                    }),
            );
        };
        // At most one measurement a frame, however busy the page is.
        let frame = 0;
        const schedule = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(update);
        };
        update();
        window.addEventListener("resize", schedule);
        // The page can change under an open card (a client navigation that keeps `?help=`).
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("resize", schedule);
            observer.disconnect();
        };
    }, [open, sidebarState, isMobile]);

    return docked;
}

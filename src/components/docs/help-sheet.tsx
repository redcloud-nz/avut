/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { ArrowUpRightIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryState } from "nuqs";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";

import { MDXContent } from "@content-collections/mdx/react";
import { useQuery } from "@tanstack/react-query";

import type { HelpCardPayload } from "@/app/(public)/(docs)/docs/help/[...slug]/route";
import { DocsFlagsProvider } from "@/components/docs/docs-flags-context";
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
    const { state: sidebarState } = useSidebar();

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

    // EXPLORE(shell-design): on a wide screen, beside a standard page's sheet, help is a card on
    // the desk to the sheet's right rather than an overlay. It isn't modal: the page stays live.
    if (open && docked) {
        return (
            <aside
                aria-label={title}
                data-component="HelpCard"
                className={cn(
                    "fixed top-(--header-height) bottom-2 z-20 flex w-96 flex-col overflow-hidden rounded-xl border bg-page text-sm shadow-md",
                    "transition-[left] duration-200 ease-linear",
                    // Beside the sheet: past the sidebar (or the gap left when it's hidden), the
                    // sheet, and a gap the size of the sheet's own right margin.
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
                        onClick={() => onOpenChange(false)}
                    >
                        <XIcon />
                        <span className="sr-only">Close help</span>
                    </Button>
                </header>
                {body}
                {guideLink ? <footer className="border-t px-4 py-3">{guideLink}</footer> : null}
            </aside>
        );
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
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

/** Wide enough for the sidebar, a standard sheet and a 24rem card beside it, with gaps. */
const DOCKED_QUERY = "(min-width: 1760px)";

/**
 * Whether help docks beside the page: a wide screen, and a standard page (one that marks itself
 * `data-sheet="standard"`; full-width pages leave no desk beside the sheet). Watched only while
 * help is open, since the page can change under it.
 */
function useDocked(open: boolean) {
    const [docked, setDocked] = useState(false);

    useEffect(() => {
        if (!open) return;
        const mql = window.matchMedia(DOCKED_QUERY);
        const scroller = document.querySelector('[data-slot="page-scroller"]');
        const update = () =>
            setDocked(mql.matches && !!scroller?.querySelector('[data-sheet="standard"]'));
        update();
        mql.addEventListener("change", update);
        const observer = new MutationObserver(update);
        if (scroller) observer.observe(scroller, { childList: true, subtree: true });
        return () => {
            mql.removeEventListener("change", update);
            observer.disconnect();
        };
    }, [open]);

    return docked;
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Fallbacks for a notes module's routes (frame plus loader, #593), shared by org and personal
 * notes. Each is shaped like what replaces it, so the swap moves nothing: `NotesList_Skeleton`
 * like `NotesList`, `NoteDetail_Skeleton` like `NoteCard`.
 */

import { ReactNode } from "react";

import { Hermes } from "@/components/blocks/hermes";
import { HermesSkeleton } from "@/components/blocks/hermes-skeleton";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Both panes, for the notes layout's hole while it checks the module and starts `listNotes`. The
 * layout can't tell which page is below it, so the detail pane follows `Hermes.Root`'s selection:
 * on a note (or its History) it's a note's skeleton, on the index it's the index's `placeholder`.
 */
export function NotesPanes_Skeleton({ placeholder }: { placeholder: ReactNode }) {
    return (
        <HermesSkeleton
            list={<NotesList_Skeleton />}
            detail={
                <>
                    <NoteDetail_Skeleton className="group-data-[selected=false]/hermes:hidden" />
                    <Hermes.Placeholder className="group-data-[selected=true]/hermes:hidden">
                        {placeholder}
                    </Hermes.Placeholder>
                </>
            }
        />
    );
}

/** The list pane: the sort and New note toolbar, then `rows` rows of title and byline. */
export function NotesList_Skeleton({ rows = 8 }: { rows?: number }) {
    return (
        <div className="flex flex-col" aria-busy="true">
            <div className="flex items-center gap-2 border-b p-2">
                <Skeleton className="h-7 flex-1" />
                <Skeleton className="h-7 w-24" />
            </div>
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="flex flex-col gap-0.5 border-b py-3 pr-8 pl-4">
                    <div className="flex h-6 items-center">
                        <Skeleton className="h-4 w-2/3" />
                    </div>
                    <div className="flex h-4 items-center">
                        <Skeleton className="h-3 w-1/2" />
                    </div>
                </div>
            ))}
        </div>
    );
}

/**
 * A note in the detail pane: the "Notes" crumb, then the card with the title, the "updated" line
 * and a few lines of body. Like `NoteCard`, it's at least as tall as the pane.
 */
export function NoteDetail_Skeleton({ className }: { className?: string }) {
    return (
        <div
            aria-busy="true"
            className={cn("mx-auto flex min-h-full w-full max-w-5xl flex-col gap-2", className)}
        >
            <div className="flex h-4 items-center">
                <Skeleton className="h-3 w-24" />
            </div>
            <Card className="flex-1 gap-0 py-0">
                <div className="px-4 pt-4">
                    <div className="flex h-8 items-center">
                        <Skeleton className="h-6 w-64 max-w-full" />
                    </div>
                    <div className="mt-1 flex h-4 items-center">
                        <Skeleton className="h-3 w-40" />
                    </div>
                </div>
                <div className="flex flex-col gap-3 px-4 pt-4 pb-4">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-11/12" />
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-4 w-2/3" />
                </div>
            </Card>
        </div>
    );
}

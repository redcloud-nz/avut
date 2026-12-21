/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Skeleton } from "@/components/ui/skeleton";

/**
 * A sandbox page while its flag check resolves, shaped like `Harness`: the title (static, so it
 * paints with the frame), the description, the width/theme toolbar, the Controls and Code bars,
 * and the dashed preview area.
 */
export function Harness_Skeleton({ title }: { title: string }) {
    return (
        <div className="mx-auto w-full max-w-5xl space-y-4" aria-busy="true">
            <header className="space-y-0.5">
                <h1 className="text-xl font-semibold">{title}</h1>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
            </header>
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-64 w-full rounded-lg" />
        </div>
    );
}

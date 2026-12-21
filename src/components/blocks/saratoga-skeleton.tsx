/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Page-shaped fallbacks for a page's loader (frame plus loader, #593). Each is shaped like what
 * replaces it, so the swap moves nothing. They're static, so they're part of the frame: on a hard
 * load they're in the prerendered HTML, and on a click the App Shell carries them.
 *
 * A page's fallback is `SaratogaDetail_Skeleton` or `SaratogaList_Skeleton`; a `Std.IndexPage`'s
 * gated links use `IndexListSkeleton`. `SectionSkeleton` stands in for a titled section that
 * loads on its own in the browser (a gated one), so its heading doesn't jump.
 */

import { Saratoga } from "@/components/blocks/saratoga";
import { Skeleton } from "@/components/ui/skeleton";

/** The trail above the title: one bar per crumb. */
function BreadcrumbsSkeleton({ count }: { count: number }) {
    if (count === 0) return null;
    return (
        <div className="flex h-4 items-center gap-2">
            {Array.from({ length: count }, (_, i) => (
                <Skeleton key={i} className="h-3 w-24" />
            ))}
        </div>
    );
}

/**
 * The header row. A page whose title is static passes it, so the real `<h1>` paints with the
 * frame; a record's page leaves it out and gets a bar.
 */
function HeaderSkeleton({ title, actions }: { title?: string; actions: number }) {
    return (
        <Saratoga.Header>
            {title ? (
                <Saratoga.Title>{title}</Saratoga.Title>
            ) : (
                <Skeleton className="h-9 w-64 max-w-full" />
            )}
            {actions > 0 && (
                <Saratoga.Actions>
                    {Array.from({ length: actions }, (_, i) => (
                        <Skeleton key={i} className="h-9 w-24" />
                    ))}
                </Saratoga.Actions>
            )}
        </Saratoga.Header>
    );
}

/**
 * A detail page: trail, title, then the main and secondary columns of cards. With no
 * `secondaryCards`, the secondary column is empty and `Saratoga.Columns` collapses to the main
 * column, as it does for the page. `className` goes on the root, for a page whose
 * `Saratoga.Root` is narrower (`max-w-3xl`).
 */
export function SaratogaDetail_Skeleton({
    title,
    breadcrumbs = 1,
    mainCards = 2,
    secondaryCards = 1,
    className,
}: {
    title?: string;
    breadcrumbs?: number;
    mainCards?: number;
    secondaryCards?: number;
    className?: string;
}) {
    return (
        <Saratoga.Root aria-busy="true" className={className}>
            <BreadcrumbsSkeleton count={breadcrumbs} />
            <HeaderSkeleton title={title} actions={0} />
            <Saratoga.Columns>
                <Saratoga.Column slot="main">
                    {Array.from({ length: mainCards }, (_, i) => (
                        <CardSkeleton key={i} />
                    ))}
                </Saratoga.Column>
                <Saratoga.Column slot="secondary">
                    {Array.from({ length: secondaryCards }, (_, i) => (
                        <CardSkeleton key={i} />
                    ))}
                </Saratoga.Column>
            </Saratoga.Columns>
        </Saratoga.Root>
    );
}

/**
 * A list page (a `Ranger.List` or `Kaga.Table` under a header): trail, title, the search row,
 * then `rows` rows. `className` goes on the root, for a page whose `Saratoga.Root` is narrower.
 */
export function SaratogaList_Skeleton({
    title,
    breadcrumbs = 0,
    actions = 0,
    rows = 8,
    className,
}: {
    title?: string;
    breadcrumbs?: number;
    actions?: number;
    rows?: number;
    className?: string;
}) {
    return (
        <Saratoga.Root aria-busy="true" className={className}>
            <BreadcrumbsSkeleton count={breadcrumbs} />
            <HeaderSkeleton title={title} actions={actions} />
            <div className="flex flex-col gap-2">
                <Skeleton className="h-9 w-full" />
                <TableSkeleton rows={rows} />
            </div>
        </Saratoga.Root>
    );
}

/** The rows of a table or list while it loads, in its border. */
function TableSkeleton({ rows = 8 }: { rows?: number }) {
    return (
        <div className="flex flex-col divide-y rounded-md border bg-card">
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="flex h-10 items-center px-2">
                    <Skeleton className="h-4 w-1/3" />
                </div>
            ))}
        </div>
    );
}

/** A titled list section below the columns (a record's Users, say) while it loads. */
export function SectionSkeleton({ title, rows = 3 }: { title: string; rows?: number }) {
    return (
        <section aria-busy="true" className="space-y-2 pt-2">
            <div className="flex min-h-8 items-center pl-1">
                <h2 className="text-base font-medium">{title}</h2>
            </div>
            <TableSkeleton rows={rows} />
        </section>
    );
}

/** A record card while it loads: the header line and three rows. */
function CardSkeleton() {
    return (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
        </div>
    );
}

/** The links of a `Std.IndexPage` while the gated ones resolve: one outline item per link. */
export function IndexListSkeleton({ items }: { items: number }) {
    return (
        <div className="flex flex-col gap-4" aria-busy="true">
            {Array.from({ length: items }, (_, i) => (
                <Skeleton key={i} className="h-[66px] w-full rounded-md" />
            ))}
        </div>
    );
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { type LucideIcon } from "lucide-react";
import { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { Item } from "@/components/ui/item";
import { cn } from "@/lib/utils";

/** Two tiles a row on phones, four from `lg` up. */
export function StatCardGrid({ className, ...props }: React.ComponentProps<"div">) {
    return <div className={cn("grid grid-cols-2 gap-4 lg:grid-cols-4", className)} {...props} />;
}

/** The tile's fixed height, shared with {@link StatCardSkeleton} so a loading tile doesn't jump. */
const STAT_CARD_HEIGHT = "h-24";

/**
 * The app's one stat tile: the number first, large, with its label below, and an optional small
 * icon in the corner. With `href` it is a link (to another page, or `#id` to a card on this one)
 * and hovers like any linked item; without, a flat card.
 */
export function StatCard({
    icon: Icon,
    value,
    label,
    href,
    className,
}: {
    icon?: LucideIcon;
    value: number | string;
    label: string;
    href?: Route | `#${string}`;
    className?: string;
}) {
    const body = (
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 self-stretch">
            <div className="flex items-start justify-between gap-2">
                <span className="font-heading text-3xl leading-none font-semibold tabular-nums">
                    {value}
                </span>
                {Icon && <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
            </div>
            <span className="mt-auto truncate text-sm text-muted-foreground">{label}</span>
        </div>
    );

    const itemClassName = cn("items-stretch p-4", STAT_CARD_HEIGHT, className);

    if (!href) {
        return (
            <Item variant="outline" className={itemClassName}>
                {body}
            </Item>
        );
    }
    return (
        <Item variant="outline" asChild className={itemClassName}>
            {href.startsWith("#") ? (
                <a href={href}>{body}</a>
            ) : (
                <Link href={href as Route}>{body}</Link>
            )}
        </Item>
    );
}

export function StatCardSkeleton({ className }: { className?: string }) {
    return <div className={cn("animate-pulse rounded-lg bg-muted", STAT_CARD_HEIGHT, className)} />;
}

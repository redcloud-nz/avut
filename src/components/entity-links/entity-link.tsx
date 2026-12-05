/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Route } from "next";
import Link from "next/link";
import { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export type EntityLinkProps = Omit<ComponentProps<typeof Link>, "href" | "title" | "children"> & {
    href: Route;
    title: ReactNode;
};

/** The shared look of a link to a record. Use the record's own wrapper (`PersonLink`, …) instead. */
export function EntityLink({ href, title, className, ...props }: EntityLinkProps) {
    return (
        <Link {...props} href={href} className={cn("hover:underline", className)}>
            {title}
        </Link>
    );
}

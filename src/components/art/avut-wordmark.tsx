/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * "AVUT" set in the heading face: the app's wordmark, atop the sidebar and in the public header,
 * footer and forms frame. Size it with a `text-*` class; it's `text-xl` by default, the sidebar's.
 */
export function AVUTWordmark({ className, ...props }: ComponentProps<"span">) {
    return (
        <span
            data-component="AVUTWordmark"
            className={cn(
                "font-heading text-xl leading-none font-semibold tracking-tight",
                className,
            )}
            {...props}
        >
            AVUT
        </span>
    );
}

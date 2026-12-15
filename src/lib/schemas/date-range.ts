/*
 *  Copyright (c) 2025 Redcloud Development, Ltd.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { formatPlainDate, type DisplayPreferences } from "../datetime";

export type DateRange = z.infer<typeof DateRange.schema>;

export const DateRange = {
    schema: z.object({
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
    }),
} as const;

/** A `DateRange` for display: both ends inclusive, either may be open. */
export function formatDateRange(range: DateRange, prefs: DisplayPreferences) {
    const from = range.from ? formatPlainDate(range.from, prefs) : undefined;
    const to = range.to ? formatPlainDate(range.to, prefs) : undefined;

    if (from && to) return `${from} to ${to}`;
    if (from) return `from ${from}`;
    if (to) return `until ${to}`;
    return "any date";
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { RefObject, useLayoutEffect } from "react";

/** Matches `::highlight(ranger-search)` in globals.css. */
const HIGHLIGHT_NAME = "ranger-search";

/**
 * Marks `needle` (lower case) wherever it appears in the `[data-search]` parts of `ref`. It uses the
 * browser's CSS highlights, which mark text without changing the page, so it reaches inside entity
 * links and badges. Browsers without them show no highlight.
 */
export function useSearchHighlight(ref: RefObject<HTMLElement | null>, needle: string) {
    // After every render, as the text may have changed.
    useLayoutEffect(() => {
        if (!needle || !ref.current || !("highlights" in CSS)) return;

        const highlight = CSS.highlights.get(HIGHLIGHT_NAME) ?? new Highlight();
        CSS.highlights.set(HIGHLIGHT_NAME, highlight);

        const ranges: Range[] = [];
        for (const part of ref.current.querySelectorAll("[data-search]")) {
            const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                const node = walker.currentNode;
                const start = node.textContent?.toLowerCase().indexOf(needle) ?? -1;
                if (start === -1 || start + needle.length > (node.textContent?.length ?? 0))
                    continue;
                const range = new Range();
                range.setStart(node, start);
                range.setEnd(node, start + needle.length);
                highlight.add(range);
                ranges.push(range);
            }
        }
        return () => ranges.forEach((range) => highlight.delete(range));
    });
}

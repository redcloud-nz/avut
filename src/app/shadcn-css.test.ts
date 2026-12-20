/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * `shadcn.css` holds only the parts of shadcn's shared stylesheet that we use (#687). A class
 * from that stylesheet that we use but never copied fails silently: Tailwind just generates
 * nothing for it. This test fails instead, naming the class, when a component (typically one
 * added with `npx shadcn add`) uses something from the stylesheet that `shadcn.css` lacks.
 */

import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Everything `shadcn/tailwind.css` defines, as of shadcn 4.24.1. When a newer component
 * needs something shadcn added since, copy it into `shadcn.css` and add its name here.
 */
const UPSTREAM_VARIANTS = [
    "data-open",
    "data-closed",
    "data-checked",
    "data-unchecked",
    "data-selected",
    "data-disabled",
    "data-active",
    "data-horizontal",
    "data-vertical",
];

const UPSTREAM_UTILITIES = [
    "no-scrollbar",
    "scroll-fade",
    "scroll-fade-y",
    "scroll-fade-x",
    "scroll-fade-t",
    "scroll-fade-b",
    "scroll-fade-l",
    "scroll-fade-r",
    "scroll-fade-s",
    "scroll-fade-e",
    "scroll-fade-none",
    "shimmer",
    "shimmer-once",
    "shimmer-reverse",
    "shimmer-none",
];

/** Functional utilities (`@utility name-*`) and the values each one accepts. */
const LENGTH = /^(\d+(\.\d+)?|\[.+\])$/;
const UPSTREAM_FUNCTIONAL_UTILITIES: Record<string, RegExp> = {
    "scroll-fade-*": LENGTH,
    "scroll-fade-t-*": LENGTH,
    "scroll-fade-b-*": LENGTH,
    "scroll-fade-s-*": LENGTH,
    "scroll-fade-e-*": LENGTH,
    "shimmer-color-*": /^.+$/,
    "shimmer-duration-*": /^(\d+|\[.+\])$/,
    "shimmer-spread-*": LENGTH,
    "shimmer-angle-*": /^(\d+|\[.+\])$/,
};

const SHADCN_CSS = readFileSync("src/app/shadcn.css", "utf8");

/** The upstream names a class token uses: its variants, then its utility. */
function upstreamNamesIn(token: string): string[] {
    const segments = token.split(":");
    const utility = segments.pop()!.replace(/^!|!$/g, "").replace(/\/.*$/, "");
    const names: string[] = [];

    for (const segment of segments) {
        // `group-data-open/name:`, `peer-data-open:` and `group-has-data-open:` use the same custom variant.
        const variant = segment.replace(/^((group|peer|in|has|not)-)+/, "").replace(/\/.*$/, "");
        if (UPSTREAM_VARIANTS.includes(variant)) names.push(variant);
    }

    if (UPSTREAM_UTILITIES.includes(utility)) names.push(utility);
    for (const [name, value] of Object.entries(UPSTREAM_FUNCTIONAL_UTILITIES)) {
        const prefix = name.slice(0, -1);
        if (utility.startsWith(prefix) && value.test(utility.slice(prefix.length)))
            names.push(name);
    }
    return names;
}

function isDefined(name: string) {
    const kind = UPSTREAM_VARIANTS.includes(name) ? "@custom-variant" : "@utility";
    return SHADCN_CSS.includes(`${kind} ${name} {`);
}

describe("shadcn.css", () => {
    const usedBy = new Map<string, string>();
    for (const file of globSync("{src,content}/**/*.{ts,tsx,mdx}")) {
        // Skip the generated Prisma client and the D4H API types: large, and never hold classes.
        if (
            file.endsWith("shadcn-css.test.ts") ||
            file.startsWith("src/generated/") ||
            file.endsWith(".d.ts")
        ) {
            continue;
        }
        for (const token of readFileSync(file, "utf8").split(/[\s"'`{}(),]+/)) {
            for (const name of upstreamNamesIn(token)) {
                if (!usedBy.has(name)) usedBy.set(name, file);
            }
        }
    }

    it("finds the classes we already use", () => {
        // Guards the scan itself: these are in use today, so finding none means it broke.
        expect(usedBy.has("data-open")).toBe(true);
        expect(usedBy.has("no-scrollbar")).toBe(true);
    });

    it("defines every class from shadcn's stylesheet that we use", () => {
        const missing = [...usedBy]
            .filter(([name]) => !isDefined(name))
            .map(([name, file]) => `${name} (used in ${file})`);

        expect(
            missing,
            "copy these from shadcn's dist/tailwind.css into src/app/shadcn.css",
        ).toEqual([]);
    });

    it("lists everything it copied as an upstream name", () => {
        const copied = [...SHADCN_CSS.matchAll(/^@(?:custom-variant|utility) (\S+) \{/gm)].map(
            (m) => m[1],
        );
        const upstream = [
            ...UPSTREAM_VARIANTS,
            ...UPSTREAM_UTILITIES,
            ...Object.keys(UPSTREAM_FUNCTIONAL_UTILITIES),
        ];

        expect(copied.filter((name) => !upstream.includes(name))).toEqual([]);
    });
});

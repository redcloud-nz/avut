/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type {
    I3AuditHeldItem,
    I3AuditProposal,
    I3AuditSubject,
    I3AuditTemplate,
} from "@/lib/i3-audit-types";
import { J307_JACKET } from "@/lib/j307-jacket";

import demoBundle from "./i3-audit-demo-bundle.json";

/**
 * Data for the public I3 audit demo. The bundle's items are real: `i3-audit-demo-bundle.json`
 * is exported from the dev database by `npm run i3-audit:export`. The member and what D4H
 * "records" for them are made up, so no real person's data is shown.
 */
export const demoSubject: I3AuditSubject = {
    memberName: "Sam Sample",
    teamName: "Sample Search and Rescue",
    bundleName: demoBundle.bundleName,
    requestedBy: "the team equipment officer",
};

/**
 * Templates a member may answer "Using my own" for, by name. Mocked: templates don't record this
 * yet, so the demo keeps the list here (by name, so it survives a re-export).
 */
const DEMO_ALLOW_OWN = new Set([
    "Ear Muffs",
    "First Aid Kit (Personal)",
    "Gloves",
    "Head lamp",
    "Knee Pads",
    "RT Boots",
    "Safety Goggle",
    "Sun Hat",
    "Whistle",
]);

/** Items the team is considering buying, to gauge interest. Mocked: not I3 templates yet. */
export const demoProposals: I3AuditProposal[] = [
    {
        id: "soft-shell-jacket",
        name: `${J307_JACKET.name} (${J307_JACKET.maker} ${J307_JACKET.model})`,
        description: J307_JACKET.summary,
        fits: J307_JACKET.fits.map(({ id, label, sizes }) => ({ id, label, sizes })),
    },
];

/**
 * Templates whose variants the demo gives a size, by name: the end of each variant's label
 * ("Sz 07" → "7"). Mocked: the exported variants carry no size. The other templates with variants
 * stay unsized, so the demo shows both ways of asking a size: chips of the variants' sizes, and an
 * optional typed size.
 */
const DEMO_SIZED = new Set(["Gloves", "NZRT Jacket", "NZRT Overalls", "NZRT Pants", "RT Boots"]);

/** The words every label starts with, so what's left of each is its size. */
function sharedPrefix(labels: string[]): string {
    const split = labels.map((label) => label.split(/\s+/));
    const shortest = Math.min(...split.map((words) => words.length));
    let count = 0;
    while (count < shortest - 1 && split.every((words) => words[count] === split[0][count]))
        count++;
    return split[0].slice(0, count).join(" ");
}

/** A variant label's size: what follows the shared prefix, without a dash, parens or leading 0. */
function sizeOf(label: string, prefix: string): string {
    return label
        .slice(prefix.length)
        .trim()
        .replace(/^[-–:]\s*/, "")
        .replace(/^\((.*)\)$/, "$1")
        .replace(/^0+(?=\d)/, "");
}

const sizeCollator = new Intl.Collator(undefined, { numeric: true });
const LETTER_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"];

/** Smallest to largest, as an officer adding the variants would list them. */
function bySize(a: string, b: string): number {
    const [ia, ib] = [LETTER_SIZES.indexOf(a), LETTER_SIZES.indexOf(b)];
    return ia !== -1 && ib !== -1 ? ia - ib : sizeCollator.compare(a, b);
}

/**
 * The bundle's templates, with sizes on the `DEMO_SIZED` ones' variants. A snapshot's
 * `sizeOptions` follow the order the variants were added in; the demo stands in for that with
 * smallest to largest. A size is optional only when there are none. (`sharedPrefix` and `sizeOf`
 * echo `commonVariantPrefix` and `chipText` in `i3-audit-form.tsx`.)
 */
export const demoTemplates: I3AuditTemplate[] = demoBundle.templates.map((template) => {
    const prefix = DEMO_SIZED.has(template.name)
        ? sharedPrefix(template.variants.map(({ label }) => label))
        : null;
    const variants = template.variants.map((variant) => ({
        ...variant,
        size: prefix === null ? null : sizeOf(variant.label, prefix),
    }));
    const sizeOptions = [...new Set(variants.flatMap(({ size }) => (size ? [size] : [])))].toSorted(
        bySize,
    );
    return {
        ...template,
        variants,
        allowOwn: DEMO_ALLOW_OWN.has(template.name),
        sizeOptions,
    };
});

/**
 * The sample member's "D4H records": every other main-bundle template, plus any that needs a
 * serial, plus the first "might have" one, so every section has items and the serial question can
 * show. The first record with a serial requirement lacks its serial and the first with variants
 * lacks its brand/model, so the demo shows both kinds of record problem. Records with variants
 * hold a sized one (NZRT Pants) and an unsized one (Respirator), so a same-size replacement reads
 * a size or "Same as …", and every issue can be raised on one of them.
 */
export const demoHeldItems: I3AuditHeldItem[] = (() => {
    let serialGapUsed = false;
    let variantGapUsed = false;
    const required = demoTemplates.filter((template) => !template.optional);
    const firstOptional = demoTemplates.find((template) => template.optional);
    return [
        ...required.filter((template, index) => index % 2 === 0 || template.requireSN),
        ...(firstOptional ? [firstOptional] : []),
    ].map((template, index) => {
        const variant = template.variants[Math.floor(template.variants.length / 2)] ?? null;
        const serialGap = template.requireSN && !serialGapUsed;
        if (serialGap) serialGapUsed = true;
        const variantGap = !serialGap && variant !== null && !variantGapUsed;
        if (variantGap) variantGapUsed = true;
        return {
            id: `sample-${template.id}`,
            templateId: template.id,
            description: variantGap || !variant ? template.name : variant.label,
            serial: template.requireSN && !serialGap ? `SAMPLE-${1001 + index}` : null,
            variantId: variantGap ? null : (variant?.id ?? null),
            problems: [
                ...(serialGap ? ["serial" as const] : []),
                ...(variantGap ? ["variant" as const] : []),
            ],
        };
    });
})();

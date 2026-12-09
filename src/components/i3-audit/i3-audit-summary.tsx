/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    OTHER_VARIANT,
    type I3AuditHeldItem,
    type I3AuditProposal,
    type I3AuditResponse,
    type I3AuditTemplate,
} from "@/lib/i3-audit-types";
import {
    ANY_VARIANT,
    issuesOf,
    needReason,
    needSize,
    NO_SIZE,
    visibleFields,
    type I3AuditRow,
} from "@/lib/i3-audit-validate";

function variantLabel(template: I3AuditTemplate, variantId: string, notes: string): string {
    if (variantId === OTHER_VARIANT) return notes.trim() ? `Other: ${notes.trim()}` : "Other";
    if (variantId === ANY_VARIANT || variantId === "") return "Any";
    return template.variants.find((variant) => variant.id === variantId)?.label ?? variantId;
}

/** A held item's D4H description, unless it only repeats the template's name. */
export function heldDescription(held: I3AuditHeldItem, template: I3AuditTemplate): string {
    return held.description.trim().toLowerCase() === template.name.trim().toLowerCase()
        ? ""
        : held.description;
}

const HAS_LABELS = {
    yes: "Has one",
    no: "Doesn't have one",
    unsure: "Not sure",
    own: "Uses their own",
} as const;

/** A row's answer in a word or two: Correct or Not right for a held item, else whether they have one. */
function answerLabel(row: I3AuditRow, own: boolean): string {
    if (own) return HAS_LABELS.own;
    const answer = row.kind === "held" ? row.answer.check : row.answer.has;
    switch (answer) {
        // An admin can also read a form that hasn't been submitted.
        case null:
            return "Not answered";
        case "correct":
            return "Correct";
        case "not-right":
            return "Not right";
        default:
            return HAS_LABELS[answer];
    }
}

/**
 * What a row's answer says beyond its label: what they have, what's not right with it, whether
 * they need one, and their notes. A draft can hold fields its row no longer asks, so only the
 * asked ones are read.
 */
function answerDetails(row: I3AuditRow, template: I3AuditTemplate): string[] {
    const { answer } = row;
    const visible = visibleFields(row, template);
    const variantId = visible.has("variantId") ? answer.variantId : "";
    const serial = visible.has("serial") ? answer.serial.trim() : "";
    const notes = answer.notes.trim();
    // "Other" is labelled with the notes.
    const notesShown = variantId === OTHER_VARIANT;
    const need =
        visible.has("need") && answer.need !== null
            ? answer.need
                ? "Needs one"
                : "Doesn't need one"
            : null;

    if (row.kind === "missing") {
        return [
            variantId && variantLabel(template, variantId, notes),
            serial && `S/N ${serial}`,
            need,
            !notesShown && notes,
        ].filter((detail): detail is string => typeof detail === "string" && detail !== "");
    }

    const { held } = row;
    const issues = issuesOf(row.answer, template);
    // A variant or serial is either what the record lacked, or a different one (an issue).
    const differentModel = issues.includes("details");
    const differentSerial = issues.includes("serial");
    const recordSerial = differentSerial ? held.serial : serial || held.serial;
    return [
        variantId && !differentModel
            ? variantLabel(template, variantId, notes)
            : heldDescription(held, template),
        recordSerial && `S/N ${recordSerial}`,
        ...issues.map((issue) => {
            switch (issue) {
                case "not-held":
                    return ["Doesn't have it", need?.toLowerCase()].filter(Boolean).join(", ");
                case "details":
                    // A draft can tick "different model" before picking one.
                    return variantId === ""
                        ? "Different model"
                        : `Different model: ${variantLabel(template, variantId, notes)}`;
                case "serial":
                    return `Different serial: ${serial || "—"}`;
                case "replace":
                    return "Needs replacing";
            }
        }),
        !notesShown && notes,
    ].filter((detail): detail is string => typeof detail === "string" && detail !== "");
}

const INTEREST_LABELS = { yes: "Yes", no: "No", unsure: "Not sure" } as const;

/**
 * A submitted I3 audit's answers: what the member said about each item they were asked about, and
 * what they need (the purchase list).
 */
export function I3Audit_Summary({
    templates,
    heldItems,
    proposals = [],
    response,
    intro = true,
    onRestart,
}: {
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    proposals?: I3AuditProposal[];
    response: I3AuditResponse;
    /** Opens with the member's "Thanks, that's everything" card. Off where an admin reads it. */
    intro?: boolean;
    onRestart?: () => void;
}) {
    const templateById = new Map(templates.map((template) => [template.id, template]));

    // The demo's "Using my own" is read as answered, asking and needing nothing more.
    type Row = { template: I3AuditTemplate; row: I3AuditRow; own: boolean };
    const rows: Row[] = [
        ...heldItems.flatMap((held) => {
            const template = templateById.get(held.templateId);
            const answer = response.held[held.id];
            return template && answer
                ? [{ template, row: { kind: "held" as const, held, answer }, own: false }]
                : [];
        }),
        ...Object.entries(response.missing).flatMap(([templateId, { has, ...answer }]) => {
            const template = templateById.get(templateId);
            if (!template) return [];
            const own = has === "own";
            const row = { kind: "missing" as const, answer: { ...answer, has: own ? null : has } };
            return [{ template, row, own }];
        }),
    ];

    const needs = [
        ...rows.flatMap(({ template, row }) => {
            const reason = needReason(row, template);
            const size = needSize(row, template);
            if (reason === null || size === null) return [];
            return [[template.name, size === NO_SIZE ? "—" : size, reason]];
        }),
        ...response.extras
            .filter((extra) => extra.kind === "need")
            .map((extra) => [
                extra.item,
                extra.size.trim() || "—",
                ["Not on the list", extra.notes.trim()].filter(Boolean).join(" · "),
            ]),
    ];

    // Every item they were asked about, in the list's order.
    const templateOrder = new Map(templates.map((template, index) => [template.id, index]));
    const equipment = [
        ...rows
            .toSorted(
                (a, b) =>
                    (templateOrder.get(a.template.id) ?? 0) -
                    (templateOrder.get(b.template.id) ?? 0),
            )
            .map(({ template, row, own }) => [
                template.name,
                answerLabel(row, own),
                answerDetails(row, template).join(" · ") || "—",
            ]),
        ...response.extras
            .filter((extra) => extra.kind === "have")
            .map((extra) => [
                extra.item,
                HAS_LABELS.yes,
                ["Not on the list", extra.notes.trim()].filter(Boolean).join(" · "),
            ]),
    ];

    return (
        <div className="flex flex-col gap-6">
            {intro && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-xl">Thanks, that&apos;s everything</CardTitle>
                        <CardDescription>
                            Below is what the equipment officer receives from your answers.
                        </CardDescription>
                    </CardHeader>
                </Card>
            )}

            <SummaryTable
                title="Equipment"
                empty="No items to check."
                headings={["Item", "Answer", "Details"]}
                rows={equipment}
            />
            <SummaryTable
                title="Needs"
                empty="Nothing needed."
                headings={["Item", "Size", "Why"]}
                rows={needs}
            />
            {proposals.length > 0 && (
                <SummaryTable
                    title="Interest"
                    empty=""
                    headings={["Item", "Would use one", "Size", "Comments"]}
                    rows={proposals.map((proposal) => {
                        const answer = response.proposals?.[proposal.id];
                        return [
                            proposal.name,
                            INTEREST_LABELS[answer?.interest ?? "unsure"],
                            answer?.size
                                ? [
                                      proposal.fits.length > 1 &&
                                          proposal.fits.find((f) => f.id === answer.fit)?.label,
                                      answer.size,
                                  ]
                                      .filter(Boolean)
                                      .join(" ")
                                : "—",
                            answer?.notes || "—",
                        ];
                    })}
                />
            )}
            {response.comments.trim() !== "" && (
                <Card>
                    <CardHeader>
                        <CardTitle>Comments</CardTitle>
                    </CardHeader>
                    <CardContent className="text-sm whitespace-pre-wrap">
                        {response.comments}
                    </CardContent>
                </Card>
            )}
            {onRestart && (
                <Button variant="outline" className="self-start" onClick={onRestart}>
                    Start again
                </Button>
            )}
        </div>
    );
}

function SummaryTable({
    title,
    empty,
    headings,
    rows,
}: {
    title: string;
    empty: string;
    headings: string[];
    rows: string[][];
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent>
                {rows.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{empty}</p>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b text-left text-muted-foreground">
                                {headings.map((heading) => (
                                    <th key={heading} className="py-1.5 pr-3 font-medium">
                                        {heading}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, index) => (
                                <tr key={index} className="border-b last:border-0">
                                    {row.map((cell, cellIndex) => (
                                        <td key={cellIndex} className="py-1.5 pr-3 align-top">
                                            {cell}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </CardContent>
        </Card>
    );
}

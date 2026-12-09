/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { CheckIcon, MessageSquarePlusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { ChoiceChips, TextField } from "@/components/forms/form-fields";
import { SizeChart } from "@/components/forms/size-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
    OTHER_VARIANT,
    type HaveAnswer,
    type I3AuditExtraItem,
    type I3AuditHeldItem,
    type I3AuditMissingAnswer,
    type I3AuditProposal,
    type I3AuditProposalAnswer,
    type I3AuditResponse,
    type I3AuditSubject,
    type I3AuditTemplate,
} from "@/lib/i3-audit-types";
import {
    answerErrors,
    EMPTY_HELD_ANSWER,
    EMPTY_MISSING_ANSWER,
    EMPTY_PROPOSAL_ANSWER,
    holds,
    offeredIssues,
    proposalErrors,
    proposalFit,
    sizeRequired,
    visibleFields,
    type I3AuditMissingRow,
    type I3AuditRowField,
    type I3AuditVoice,
} from "@/lib/i3-audit-validate";
import type { I3AuditHeldAnswerData, I3AuditIssue } from "@/lib/schemas/i3-audit";
import { cn } from "@/lib/utils";

import { heldDescription } from "./i3-audit-summary";

type Errors = Partial<Record<I3AuditRowField, string>>;

/** A missing row as the helpers read it. The demo's "Using my own" asks nothing more. */
function missingRow(answer: I3AuditMissingAnswer): I3AuditMissingRow {
    return {
        kind: "missing",
        answer: { ...answer, has: answer.has === "own" ? null : answer.has },
    };
}

function missingErrors(
    answer: I3AuditMissingAnswer,
    template: I3AuditTemplate,
    voice: I3AuditVoice,
): Errors {
    return answer.has === "own" ? {} : answerErrors(missingRow(answer), template, voice);
}

function heldErrors(
    held: I3AuditHeldItem,
    answer: I3AuditHeldAnswerData,
    template: I3AuditTemplate,
    voice: I3AuditVoice,
): Errors {
    return answerErrors({ kind: "held", held, answer }, template, voice);
}

const PROBLEM_LABELS = {
    serial: "No serial number on our records",
    variant: "No brand or model on our records",
} as const;

/** The issue chips' text, but "I don't have it", which depends on the voice. */
const ISSUE_LABELS = {
    details: "It's a different model or size",
    serial: "The serial is different",
    replace: "It needs replacing",
} as const satisfies Record<Exclude<I3AuditIssue, "not-held">, string>;

/**
 * The issues after a chip is toggled: "I don't have it" excludes the rest, so choosing it clears
 * them and choosing another clears it. The schema refuses it beside others, even in a draft.
 */
function toggledIssues(prev: I3AuditIssue[], next: I3AuditIssue[]): I3AuditIssue[] {
    const added = next.filter((issue) => !prev.includes(issue));
    if (added.includes("not-held")) return ["not-held"];
    if (added.length > 0) return next.filter((issue) => issue !== "not-held");
    return next;
}

/** The form's text that depends on who's filling it in. */
const WORDING = {
    member: {
        heldTitle: "What D4H says you have",
        heldDescription: "Items our records show as issued to you.",
        heldEmpty: "Our records show nothing issued to you.",
        missingTitle: "What items you should have",
        missingDescription: "Items on the kit list that our records don't show you as having.",
        missingEmpty: "Our records show you have everything on the kit list.",
        optionalTitle: "Things you might have",
        optionalDescription: "Only some members hold these. Tell us if you have one.",
        extrasDescription:
            "Team gear you have that isn't listed above, or something else you need.",
        submit: "Send my answers",
        submitting: "Sending…",
        isRight: "Is this right?",
        notHeld: "I don't have it",
        have: "Do you have this?",
        haveOne: "I have one",
        dontHaveOne: "I don't have one",
        usingOwn: "Using my own",
        whichHave: "Which one do you have?",
        sameOrDifferent: "Same size as you have, or a different one?",
        doNeed: "Do you need one?",
        need: "I need one",
        dontNeed: "I don't need one",
        ownPlaceholder: "What do you use? Brand, model",
        unsurePlaceholder: "Why not sure? Anything you know helps",
        lostPlaceholder: "What happened to it, if you know",
        sizePlaceholder: "Your size",
        extraHave: "I have this",
        extraNeed: "I need this",
    },
    officer: {
        heldTitle: "What D4H says they have",
        heldDescription: "Items our records show as issued to them.",
        heldEmpty: "Our records show nothing issued to them.",
        missingTitle: "What items they should have",
        missingDescription: "Items on the kit list that our records don't show them as having.",
        missingEmpty: "Our records show they have everything on the kit list.",
        optionalTitle: "Things they might have",
        optionalDescription: "Only some members hold these.",
        extrasDescription:
            "Team gear they have that isn't listed above, or something else they need.",
        submit: "Submit audit",
        submitting: "Submitting…",
        isRight: "Is this right?",
        notHeld: "They don't have it",
        have: "Do they have this?",
        haveOne: "They have one",
        dontHaveOne: "They don't have one",
        usingOwn: "Using their own",
        whichHave: "Which one do they have?",
        sameOrDifferent: "Same size as they have, or a different one?",
        doNeed: "Do they need one?",
        need: "They need one",
        dontNeed: "They don't need one",
        ownPlaceholder: "What do they use? Brand, model",
        unsurePlaceholder: "Why not sure? Anything known helps",
        lostPlaceholder: "What happened to it, if known",
        sizePlaceholder: "Their size",
        extraHave: "They have this",
        extraNeed: "They need this",
    },
} as const satisfies Record<I3AuditVoice, Record<string, string>>;

/** Who the form speaks to. An officer's form has no greeting, so it doesn't name who asked. */
type VoiceProps =
    | { voice?: "member"; subject: I3AuditSubject }
    | { voice: "officer"; subject: Omit<I3AuditSubject, "requestedBy"> };

/**
 * The form of an I3 audit, filled in by the member or, with `voice="officer"`, by an equipment
 * officer for them. It's in two parts, read as a checklist. Each item D4H records as issued to the
 * member is Correct (asking only what the record lacks) or Something's not right, which asks what
 * and then only that issue's details. Each of the bundle's items D4H has nothing for asks whether
 * they have one (variant, serial) or, if not, whether they need one and the size. Then free rows
 * for anything not on the list. Every visible question must be answered to submit.
 *
 * Uncontrolled, but seedable and observable: `initialResponse` sets where it starts (a saved
 * draft), and `onChange` hears the whole response after every edit (to autosave it).
 */
export function I3Audit_Form({
    voice,
    subject,
    templates,
    heldItems,
    proposals = [],
    initialResponse,
    onChange,
    onSubmit,
    submitting = false,
    footer,
    notice,
}: VoiceProps & {
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    /** Items the team is considering, to gauge interest. Always worded for the member. */
    proposals?: I3AuditProposal[];
    /** The answers to start from. Read once, on mount. */
    initialResponse?: I3AuditResponse;
    /** Called with the whole response after every edit. */
    onChange?: (response: I3AuditResponse) => void;
    onSubmit: (response: I3AuditResponse) => void;
    /** Disables the submit button while a submit is in flight. */
    submitting?: boolean;
    /** Shown in the sticky bar beside the submit button (e.g. the save status). */
    footer?: React.ReactNode;
    /** A last line in the intro card (e.g. that answers save as you go). */
    notice?: React.ReactNode;
}) {
    const speaksTo = voice ?? "member";
    const wording = WORDING[speaksTo];
    const [response, setResponse] = useState<I3AuditResponse>(
        () => initialResponse ?? { held: {}, missing: {}, extras: [], comments: "", proposals: {} },
    );
    const { held, missing, extras, comments } = response;
    const proposalAnswers = response.proposals ?? {};
    const [showErrors, setShowErrors] = useState(false);
    const formId = useId();
    // Extra rows are form-local, never records: a counter is enough to key them. It starts past
    // any numeric ids a saved draft already holds.
    const [firstExtraId] = useState(() => {
        const used = extras.map((extra) => Number(extra.id)).filter(Number.isInteger);
        return Math.max(-1, ...used) + 1;
    });
    const nextExtraId = useRef(firstExtraId);

    const update = (change: (prev: I3AuditResponse) => I3AuditResponse) => {
        const next = change(response);
        setResponse(next);
        onChange?.(next);
    };
    const setHeld = (
        change: (
            prev: Record<string, I3AuditHeldAnswerData>,
        ) => Record<string, I3AuditHeldAnswerData>,
    ) => update((prev) => ({ ...prev, held: change(prev.held) }));
    const setMissing = (
        change: (
            prev: Record<string, I3AuditMissingAnswer>,
        ) => Record<string, I3AuditMissingAnswer>,
    ) => update((prev) => ({ ...prev, missing: change(prev.missing) }));
    const setProposalAnswers = (
        change: (
            prev: Record<string, I3AuditProposalAnswer>,
        ) => Record<string, I3AuditProposalAnswer>,
    ) => update((prev) => ({ ...prev, proposals: change(prev.proposals ?? {}) }));
    const setExtras = (change: (prev: I3AuditExtraItem[]) => I3AuditExtraItem[]) =>
        update((prev) => ({ ...prev, extras: change(prev.extras) }));
    const setComments = (value: string) => update((prev) => ({ ...prev, comments: value }));

    const templateById = new Map(templates.map((template) => [template.id, template]));
    const heldRows = heldItems.flatMap((item) => {
        const template = templateById.get(item.templateId);
        return template ? [{ item, template }] : [];
    });
    const heldTemplateIds = new Set(heldItems.map((item) => item.templateId));
    const missingTemplates = templates.filter((template) => !heldTemplateIds.has(template.id));

    const heldAnswer = (id: string) => held[id] ?? EMPTY_HELD_ANSWER;
    const missingAnswer = (id: string): I3AuditMissingAnswer => missing[id] ?? EMPTY_MISSING_ANSWER;
    const proposalAnswer = (id: string) => proposalAnswers[id] ?? EMPTY_PROPOSAL_ANSWER;

    const requiredMissing = missingTemplates.filter((t) => !t.optional);
    const optionalMissing = missingTemplates.filter((t) => t.optional);

    // In the order the sections render, so a failed submit scrolls to the first gap on the page.
    const rows = [
        ...heldRows.map(({ item, template }) => ({
            key: `${formId}-held-${item.id}`,
            errors: heldErrors(item, heldAnswer(item.id), template, speaksTo),
        })),
        ...[...requiredMissing, ...optionalMissing].map((template) => ({
            key: `${formId}-missing-${template.id}`,
            errors: missingErrors(missingAnswer(template.id), template, speaksTo),
        })),
        ...proposals.map((proposal) => ({
            key: `${formId}-proposal-${proposal.id}`,
            errors: proposalErrors(proposalAnswer(proposal.id), proposal),
        })),
    ];
    // A card counts once everything it asks is answered, follow-ups included.
    const answeredCount = rows.filter((row) => Object.keys(row.errors).length === 0).length;

    const hasOptional = optionalMissing.length > 0;
    // Sections are numbered in order, skipping any that don't show.
    const sectionNumbers = (() => {
        let next = 2;
        const optional = hasOptional ? ++next : null;
        const considering = proposals.length > 0 ? ++next : null;
        return { optional, considering, anythingElse: next + 1 };
    })();

    const renderMissing = (template: I3AuditTemplate) => (
        <I3Audit_MissingCard
            key={template.id}
            voice={speaksTo}
            idPrefix={`${formId}-missing-${template.id}`}
            template={template}
            answer={missingAnswer(template.id)}
            errors={showErrors ? missingErrors(missingAnswer(template.id), template, speaksTo) : {}}
            onChange={(patch) =>
                setMissing((prev) => ({
                    ...prev,
                    [template.id]: { ...missingAnswer(template.id), ...patch },
                }))
            }
        />
    );

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        const firstInvalid = rows.find((row) => Object.keys(row.errors).length > 0);
        if (firstInvalid) {
            setShowErrors(true);
            document
                .getElementById(firstInvalid.key)
                ?.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
        }
        onSubmit({
            held: Object.fromEntries(heldRows.map(({ item }) => [item.id, heldAnswer(item.id)])),
            missing: Object.fromEntries(missingTemplates.map((t) => [t.id, missingAnswer(t.id)])),
            proposals: Object.fromEntries(proposals.map((p) => [p.id, proposalAnswer(p.id)])),
            extras: extras.filter((extra) => extra.item.trim() !== ""),
            comments,
        });
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-12" noValidate>
            <Card>
                <CardHeader>
                    <CardTitle className="text-xl">
                        {voice === "officer"
                            ? "Issued Equipment Audit"
                            : "Issued Equipment Self-Audit"}
                    </CardTitle>
                    <CardDescription>
                        {subject.teamName} · {subject.bundleName}
                    </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 text-sm">
                    {voice === "officer" ? (
                        <p>
                            Check {subject.memberName}&apos;s kit against our records (D4H): what
                            the records say they have, the items everyone should have,{" "}
                            {hasOptional && "things only some members hold, "}
                            and anything else. Note what they need as you go.
                        </p>
                    ) : (
                        <>
                            <p>Hi {subject.memberName},</p>
                            <p>
                                We&apos;re checking our equipment records against the kit each
                                member actually has. Please go through each part below: what our
                                records (D4H) say you have, the items everyone should have,{" "}
                                {hasOptional && "things only some members hold, "}
                                and anything else. Tell us what you need as you go.
                            </p>
                            <p className="text-muted-foreground">
                                It takes about 5 minutes. No login is needed: this link is just for
                                you. Your answers go to {subject.requestedBy}.
                            </p>
                        </>
                    )}
                    {notice && <p className="text-muted-foreground">{notice}</p>}
                </CardContent>
            </Card>

            <I3Audit_Section
                number={1}
                title={wording.heldTitle}
                description={wording.heldDescription}
                empty={wording.heldEmpty}
            >
                {heldRows.map(({ item, template }) => (
                    <I3Audit_HeldCard
                        key={item.id}
                        voice={speaksTo}
                        idPrefix={`${formId}-held-${item.id}`}
                        template={template}
                        held={item}
                        answer={heldAnswer(item.id)}
                        errors={
                            showErrors
                                ? heldErrors(item, heldAnswer(item.id), template, speaksTo)
                                : {}
                        }
                        onChange={(patch) =>
                            setHeld((prev) => ({
                                ...prev,
                                [item.id]: { ...heldAnswer(item.id), ...patch },
                            }))
                        }
                    />
                ))}
            </I3Audit_Section>

            <I3Audit_Section
                number={2}
                title={wording.missingTitle}
                description={wording.missingDescription}
                empty={wording.missingEmpty}
            >
                {requiredMissing.map(renderMissing)}
            </I3Audit_Section>

            {hasOptional && (
                <I3Audit_Section
                    number={sectionNumbers.optional ?? 3}
                    title={wording.optionalTitle}
                    description={wording.optionalDescription}
                >
                    {optionalMissing.map(renderMissing)}
                </I3Audit_Section>
            )}

            {proposals.length > 0 && (
                <I3Audit_Section
                    number={sectionNumbers.considering ?? 3}
                    title="Something we're considering"
                    description="We're thinking of buying these for the team. Would you use one?"
                >
                    {proposals.map((proposal) => (
                        <I3Audit_ProposalCard
                            key={proposal.id}
                            idPrefix={`${formId}-proposal-${proposal.id}`}
                            proposal={proposal}
                            answer={proposalAnswer(proposal.id)}
                            errors={
                                showErrors
                                    ? proposalErrors(proposalAnswer(proposal.id), proposal)
                                    : {}
                            }
                            onChange={(patch) =>
                                setProposalAnswers((prev) => ({
                                    ...prev,
                                    [proposal.id]: { ...proposalAnswer(proposal.id), ...patch },
                                }))
                            }
                        />
                    ))}
                </I3Audit_Section>
            )}

            <I3Audit_Section
                number={sectionNumbers.anythingElse}
                title="Anything else"
                description={wording.extrasDescription}
            >
                <Card>
                    <CardContent className="flex flex-col gap-4">
                        {extras.map((extra) => (
                            <I3Audit_ExtraRow
                                key={extra.id}
                                voice={speaksTo}
                                idPrefix={`${formId}-extra-${extra.id}`}
                                extra={extra}
                                onChange={(patch) =>
                                    setExtras((prev) =>
                                        prev.map((e) =>
                                            e.id === extra.id ? { ...e, ...patch } : e,
                                        ),
                                    )
                                }
                                onRemove={() =>
                                    setExtras((prev) => prev.filter((e) => e.id !== extra.id))
                                }
                            />
                        ))}
                        <Button
                            type="button"
                            variant="outline"
                            className="self-start"
                            onClick={() =>
                                setExtras((prev) => [
                                    ...prev,
                                    {
                                        id: String(nextExtraId.current++),
                                        item: "",
                                        kind: null,
                                        size: "",
                                        notes: "",
                                    },
                                ])
                            }
                        >
                            <PlusIcon /> Add an item
                        </Button>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor={`${formId}-comments`}>Other comments</Label>
                            <Textarea
                                id={`${formId}-comments`}
                                value={comments}
                                onChange={(event) => setComments(event.target.value)}
                                placeholder="Anything else we should know"
                            />
                        </div>
                    </CardContent>
                </Card>
            </I3Audit_Section>

            <div
                className={cn(
                    "sticky bottom-0 -mx-4 flex items-center justify-between gap-4 border-t bg-background/95 px-4 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur",
                    // In the app it sticks inside `Std.ScrollContainer`'s own bottom padding.
                    voice === "officer" && "-bottom-4",
                )}
            >
                <span className="text-xs text-muted-foreground">
                    {answeredCount} of {rows.length}
                    {/* Dropped on narrow phones (320 px), where the bar would crowd. */}
                    <span className="sr-only sm:not-sr-only"> answered</span>
                </span>
                <div className="flex items-center gap-3">
                    {footer}
                    <Button type="submit" size="sm" disabled={submitting}>
                        {submitting ? wording.submitting : wording.submit}
                    </Button>
                </div>
            </div>
        </form>
    );
}

function I3Audit_Section({
    number,
    title,
    description,
    empty,
    children,
}: {
    number: number;
    title: string;
    description: string;
    empty?: string;
    children: React.ReactNode[] | React.ReactNode;
}) {
    const isEmpty = Array.isArray(children) && children.length === 0;
    return (
        <section className="flex flex-col gap-3">
            <div className="flex gap-3 px-1">
                <span
                    aria-hidden
                    className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                >
                    {number}
                </span>
                <div>
                    <h2 className="text-lg font-semibold">
                        <span className="sr-only">{number}. </span>
                        {title}
                    </h2>
                    <p className="text-sm text-muted-foreground">{description}</p>
                </div>
            </div>
            {isEmpty && empty ? (
                <p className="px-1 text-sm text-muted-foreground italic">{empty}</p>
            ) : (
                children
            )}
        </section>
    );
}

/**
 * The words every variant label starts with, when there are several and each has more after them:
 * "Protex NZRT Overall" for "Protex NZRT Overall 4" … "Protex NZRT Overall 12". The chips then
 * show only what differs (usually the size).
 */
export function commonVariantPrefix(labels: string[]): string {
    if (labels.length < 2) return "";
    const split = labels.map((label) => label.split(/\s+/));
    const shortest = Math.min(...split.map((words) => words.length));
    let count = 0;
    while (count < shortest - 1 && split.every((words) => words[count] === split[0][count]))
        count++;
    return split[0].slice(0, count).join(" ");
}

/** A chip's text: the label after the shared prefix, without a leading dash or wrapping parens. */
function chipText(label: string, prefix: string): string {
    const rest = (prefix ? label.slice(prefix.length) : label).trim().replace(/^[-–:]\s*/, "");
    return rest.replace(/^\((.*)\)$/, "$1");
}

function variantOptions(template: I3AuditTemplate) {
    const prefix = commonVariantPrefix(template.variants.map((variant) => variant.label));
    return [
        ...template.variants.map((variant) => ({
            value: variant.id,
            label: chipText(variant.label, prefix),
        })),
        { value: OTHER_VARIANT, label: "Other" },
    ];
}

/**
 * "Which one do you have?", naming the shared part of the variant labels when it says something
 * ("Protex NZRT Jacket", not "Generic" or a trailing dash).
 */
function variantQuestion(template: I3AuditTemplate, question: string): string {
    const prefix = commonVariantPrefix(template.variants.map((variant) => variant.label))
        .replace(/[\s\-–:]+$/, "")
        .trim();
    return prefix && prefix.toLowerCase() !== "generic" ? `${question} (${prefix})` : question;
}

/**
 * The line under a recorded item's name: its brand/model and serial. The description is left out
 * when it only repeats the item's name (a record with no brand or model).
 */
function heldDetail(held: I3AuditHeldItem, template: I3AuditTemplate): string {
    return [heldDescription(held, template), held.serial && `S/N ${held.serial}`]
        .filter(Boolean)
        .join(" · ");
}

/** The card's heading: the item, and what D4H records of it. */
function I3Audit_CardHeader({
    template,
    held,
    className,
}: {
    template: I3AuditTemplate;
    held: I3AuditHeldItem | null;
    className?: string;
}) {
    return (
        <div className={cn("flex flex-col items-start gap-1", className)}>
            <div className="flex flex-wrap items-baseline gap-x-2">
                <h3 className="font-semibold">{template.name}</h3>
                <span className="text-xs text-muted-foreground">{template.category}</span>
            </div>
            {held && heldDetail(held, template) && (
                <p className="text-sm text-muted-foreground">{heldDetail(held, template)}</p>
            )}
            {held?.problems.map((problem) => (
                <Badge key={problem} variant="warning-outline">
                    {PROBLEM_LABELS[problem]}
                </Badge>
            ))}
        </div>
    );
}

/** "Do you need one?", and the size when they do. */
function I3Audit_NeedFields({
    voice,
    idPrefix,
    template,
    visible,
    need,
    size,
    errors,
    onChange,
}: {
    voice: I3AuditVoice;
    idPrefix: string;
    template: I3AuditTemplate;
    visible: Set<I3AuditRowField>;
    need: boolean | null;
    size: string;
    errors: Errors;
    onChange: (patch: { need?: boolean | null; size?: string }) => void;
}) {
    const wording = WORDING[voice];
    if (!visible.has("need")) return null;
    return (
        <>
            <ChoiceChips
                label={wording.doNeed}
                options={[
                    { value: "yes", label: wording.need },
                    { value: "no", label: wording.dontNeed },
                ]}
                value={need === null ? "" : need ? "yes" : "no"}
                onChange={(value) =>
                    onChange({ need: value === "" ? null : value === "yes", size: "" })
                }
                error={errors.need}
            />
            {visible.has("size") && (
                <SizeField
                    voice={voice}
                    id={`${idPrefix}-size`}
                    template={template}
                    value={size}
                    onChange={(value) => onChange({ size: value })}
                    error={errors.size}
                />
            )}
        </>
    );
}

/**
 * An item D4H records as issued to them, as a checklist row: ✓ Correct, or Something's not right.
 * Correct asks only what the record lacks; Something's not right asks what, then each chosen
 * issue's own fields. Notes sit behind "Add a note" until something's not right.
 */
function I3Audit_HeldCard({
    voice,
    idPrefix,
    template,
    held,
    answer,
    errors,
    onChange,
}: {
    voice: I3AuditVoice;
    idPrefix: string;
    template: I3AuditTemplate;
    held: I3AuditHeldItem;
    answer: I3AuditHeldAnswerData;
    errors: Errors;
    onChange: (patch: Partial<I3AuditHeldAnswerData>) => void;
}) {
    const wording = WORDING[voice];
    const row = { kind: "held" as const, held, answer };
    const visible = visibleFields(row, template);
    const has = holds(row, template);
    const hasError = Object.keys(errors).length > 0;
    const note = useNoteToggle(answer.notes);
    const showNotes = visible.has("issues") || note.open;
    const issueLabels = { "not-held": wording.notHeld, ...ISSUE_LABELS };

    const setIssues = (next: I3AuditIssue[]) => {
        const issues = toggledIssues(answer.issues, next);
        const added = issues.filter((issue) => !answer.issues.includes(issue));
        onChange({
            issues,
            // A different model or serial starts from what D4H records, unless they've already
            // given one.
            ...(added.includes("details") && held.variantId && answer.variantId === ""
                ? { variantId: held.variantId }
                : {}),
            ...(added.includes("serial") && held.serial && answer.serial === ""
                ? { serial: held.serial }
                : {}),
        });
    };

    return (
        <Card
            id={idPrefix}
            size="sm"
            className={cn("scroll-mt-4", hasError && "border-destructive/60")}
        >
            <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        <I3Audit_CardHeader
                            template={template}
                            held={held}
                            className="min-w-0 flex-1"
                        />
                        <div className="flex items-center gap-1">
                            {!showNotes && has !== null && (
                                <I3Audit_AddNoteButton onClick={note.reveal} />
                            )}
                            <ToggleGroup
                                type="single"
                                variant="outline"
                                value={answer.check ?? ""}
                                onValueChange={(check) =>
                                    onChange({
                                        check:
                                            check === ""
                                                ? null
                                                : (check as NonNullable<
                                                      I3AuditHeldAnswerData["check"]
                                                  >),
                                    })
                                }
                                aria-label={wording.isRight}
                                aria-invalid={errors.check ? true : undefined}
                                className={cn(
                                    errors.check && "rounded-lg ring-2 ring-destructive/60",
                                )}
                            >
                                <ToggleGroupItem value="correct" className="px-3">
                                    <CheckIcon /> Correct
                                </ToggleGroupItem>
                                <ToggleGroupItem value="not-right" className="px-3">
                                    Something&apos;s not right
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </div>
                    </div>
                    {errors.check && (
                        <span className="text-sm text-destructive-foreground">{errors.check}</span>
                    )}
                </div>

                {visible.has("issues") && (
                    <div className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium">What&apos;s not right?</span>
                        <ToggleGroup
                            type="multiple"
                            variant="outline"
                            value={answer.issues}
                            onValueChange={(next) => setIssues(next as I3AuditIssue[])}
                            aria-label="What's not right?"
                            aria-invalid={errors.issues ? true : undefined}
                            className={cn(
                                "flex-wrap",
                                errors.issues && "rounded-lg ring-2 ring-destructive/60",
                            )}
                        >
                            {offeredIssues(template).map((issue) => (
                                <ToggleGroupItem key={issue} value={issue} className="px-3">
                                    {issueLabels[issue]}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                        {errors.issues && (
                            <span className="text-sm text-destructive-foreground">
                                {errors.issues}
                            </span>
                        )}
                    </div>
                )}

                <I3Audit_NeedFields
                    voice={voice}
                    idPrefix={idPrefix}
                    template={template}
                    visible={visible}
                    need={answer.need}
                    size={answer.size}
                    errors={errors}
                    onChange={onChange}
                />

                {visible.has("variantId") && (
                    <ChoiceChips
                        label={variantQuestion(template, wording.whichHave)}
                        options={variantOptions(template)}
                        value={answer.variantId}
                        onChange={(variantId) => onChange({ variantId })}
                        error={errors.variantId}
                    />
                )}

                {visible.has("serial") && (
                    <TextField
                        id={`${idPrefix}-serial`}
                        label="Serial number"
                        value={answer.serial}
                        onChange={(serial) => onChange({ serial })}
                        placeholder="Usually on a label or stamped on the item"
                        error={errors.serial}
                    />
                )}

                {visible.has("sameSize") && (
                    <ChoiceChips
                        label={wording.sameOrDifferent}
                        options={[
                            { value: "same", label: "The same size" },
                            { value: "different", label: "A different size" },
                        ]}
                        value={
                            answer.sameSize === null ? "" : answer.sameSize ? "same" : "different"
                        }
                        onChange={(value) =>
                            onChange({ sameSize: value === "" ? null : value === "same", size: "" })
                        }
                        error={errors.sameSize}
                    />
                )}

                {visible.has("sameSize") && visible.has("size") && (
                    <SizeField
                        voice={voice}
                        id={`${idPrefix}-size`}
                        template={template}
                        value={answer.size}
                        onChange={(size) => onChange({ size })}
                        error={errors.size}
                    />
                )}

                {showNotes && (
                    <TextField
                        id={`${idPrefix}-notes`}
                        label="Notes"
                        value={answer.notes}
                        onChange={(notes) => onChange({ notes })}
                        autoFocus={note.focus}
                        placeholder={
                            visible.has("variantId") && answer.variantId === OTHER_VARIANT
                                ? "Which one? Brand and model"
                                : has === "no"
                                  ? wording.lostPlaceholder
                                  : "Condition, or anything else"
                        }
                    />
                )}
            </CardContent>
        </Card>
    );
}

/** A kit-list item D4H has nothing for: do they have one anyway, and if not, do they need one. */
function I3Audit_MissingCard({
    voice,
    idPrefix,
    template,
    answer,
    errors,
    onChange,
}: {
    voice: I3AuditVoice;
    idPrefix: string;
    template: I3AuditTemplate;
    answer: I3AuditMissingAnswer;
    errors: Errors;
    onChange: (patch: Partial<I3AuditMissingAnswer>) => void;
}) {
    const wording = WORDING[voice];
    const visible = visibleFields(missingRow(answer), template);
    const hasError = Object.keys(errors).length > 0;
    const note = useNoteToggle(answer.notes);
    // Not sure, Using my own and Other each ask for a word of explanation.
    const showNotes =
        note.open ||
        answer.has === "unsure" ||
        answer.has === "own" ||
        (visible.has("variantId") && answer.variantId === OTHER_VARIANT);

    return (
        <Card
            id={idPrefix}
            size="sm"
            className={cn("scroll-mt-4", hasError && "border-destructive/60")}
        >
            <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <I3Audit_CardHeader
                        template={template}
                        held={null}
                        className="min-w-0 flex-1"
                    />
                    {!showNotes && answer.has !== null && (
                        <I3Audit_AddNoteButton onClick={note.reveal} />
                    )}
                </div>

                <ChoiceChips
                    label={wording.have}
                    options={[
                        { value: "yes", label: wording.haveOne },
                        { value: "no", label: wording.dontHaveOne },
                        { value: "unsure", label: "Not sure" },
                        ...(template.allowOwn ? [{ value: "own", label: wording.usingOwn }] : []),
                    ]}
                    value={answer.has ?? ""}
                    onChange={(has) =>
                        onChange({
                            ...EMPTY_MISSING_ANSWER,
                            notes: answer.notes,
                            has: has === "" ? null : (has as HaveAnswer),
                        })
                    }
                    error={errors.has}
                />

                {visible.has("variantId") && (
                    <ChoiceChips
                        label={variantQuestion(template, wording.whichHave)}
                        options={variantOptions(template)}
                        value={answer.variantId}
                        onChange={(variantId) => onChange({ variantId })}
                        error={errors.variantId}
                    />
                )}

                {visible.has("serial") && (
                    <TextField
                        id={`${idPrefix}-serial`}
                        label="Serial number"
                        value={answer.serial}
                        onChange={(serial) => onChange({ serial })}
                        placeholder="Usually on a label or stamped on the item"
                        error={errors.serial}
                    />
                )}

                <I3Audit_NeedFields
                    voice={voice}
                    idPrefix={idPrefix}
                    template={template}
                    visible={visible}
                    need={answer.need}
                    size={answer.size}
                    errors={errors}
                    onChange={onChange}
                />

                {showNotes && (
                    <TextField
                        id={`${idPrefix}-notes`}
                        label="Notes"
                        value={answer.notes}
                        onChange={(notes) => onChange({ notes })}
                        autoFocus={note.focus}
                        placeholder={
                            visible.has("variantId") && answer.variantId === OTHER_VARIANT
                                ? "Which one? Brand and model"
                                : answer.has === "own"
                                  ? wording.ownPlaceholder
                                  : answer.has === "unsure"
                                    ? wording.unsurePlaceholder
                                    : "Condition, or anything else"
                        }
                    />
                )}
            </CardContent>
        </Card>
    );
}

/**
 * Whether a row's Notes field is open: from the start when it already has notes, or once "Add a
 * note" is pressed (which also focuses it). Stays open if the notes are then cleared, so the field
 * isn't pulled away mid-edit.
 */
function useNoteToggle(notes: string) {
    const [open, setOpen] = useState(() => notes !== "");
    const [focus, setFocus] = useState(false);
    return {
        open,
        focus,
        reveal: () => {
            setOpen(true);
            setFocus(true);
        },
    };
}

function I3Audit_AddNoteButton({ onClick }: { onClick: () => void }) {
    return (
        <Button type="button" variant="ghost" size="sm" onClick={onClick}>
            <MessageSquarePlusIcon />
            <span className="sr-only sm:not-sr-only">Add a note</span>
        </Button>
    );
}

function SizeField({
    voice,
    id,
    template,
    value,
    onChange,
    error,
}: {
    voice: I3AuditVoice;
    id: string;
    template: I3AuditTemplate;
    value: string;
    onChange: (value: string) => void;
    error?: string;
}) {
    const label = sizeRequired(template) ? "Size" : "Size (optional)";
    if (template.sizeOptions.length === 0) {
        return (
            <TextField
                id={id}
                label={label}
                value={value}
                onChange={onChange}
                placeholder={template.sizeHint ?? WORDING[voice].sizePlaceholder}
                error={error}
                className="max-w-56"
            />
        );
    }
    return (
        <ChoiceChips
            label={label}
            options={template.sizeOptions.map((size) => ({ value: size, label: size }))}
            value={value}
            onChange={onChange}
            error={error}
        />
    );
}

function I3Audit_ProposalCard({
    idPrefix,
    proposal,
    answer,
    errors,
    onChange,
}: {
    idPrefix: string;
    proposal: I3AuditProposal;
    answer: I3AuditProposalAnswer;
    errors: { interest?: string; fit?: string; size?: string };
    onChange: (patch: Partial<I3AuditProposalAnswer>) => void;
}) {
    const hasError = Object.keys(errors).length > 0;
    const fit = proposalFit(answer, proposal);
    const chosen = fit?.sizes.find(({ size }) => size === answer.size);
    return (
        <Card id={idPrefix} className={cn("scroll-mt-4", hasError && "border-destructive/60")}>
            <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <h3 className="font-semibold">{proposal.name}</h3>
                    {proposal.description && (
                        <p className="text-sm text-muted-foreground">{proposal.description}</p>
                    )}
                </div>
                <SizeChart
                    fits={proposal.fits}
                    selected={fit && answer.size ? { fitId: fit.id, size: answer.size } : null}
                />
                <ChoiceChips
                    label="Would you use one?"
                    options={[
                        { value: "yes", label: "Yes" },
                        { value: "no", label: "No" },
                        { value: "unsure", label: "Not sure" },
                    ]}
                    value={answer.interest ?? ""}
                    onChange={(interest) =>
                        onChange({
                            interest:
                                interest === ""
                                    ? null
                                    : (interest as I3AuditProposalAnswer["interest"]),
                            fit: "",
                            size: "",
                        })
                    }
                    error={errors.interest}
                />
                {answer.interest === "yes" && proposal.fits.length > 1 && (
                    <ChoiceChips
                        label="Fit"
                        options={proposal.fits.map((f) => ({ value: f.id, label: f.label }))}
                        value={answer.fit}
                        onChange={(fit) => onChange({ fit, size: "" })}
                        error={errors.fit}
                    />
                )}
                {answer.interest === "yes" && fit && fit.sizes.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                        <ChoiceChips
                            label="Your size"
                            options={fit.sizes.map(({ size }) => ({ value: size, label: size }))}
                            value={answer.size}
                            onChange={(size) => onChange({ size })}
                            error={errors.size}
                        />
                        {chosen?.halfChestCm !== undefined && (
                            <span className="text-sm text-muted-foreground">
                                {fit.label} {chosen.size}: garment half-chest {chosen.halfChestCm}{" "}
                                cm (full chest about {chosen.halfChestCm * 2} cm)
                            </span>
                        )}
                    </div>
                )}
                <TextField
                    id={`${idPrefix}-notes`}
                    label="Comments"
                    value={answer.notes}
                    onChange={(notes) => onChange({ notes })}
                    placeholder="Anything we should know"
                />
            </CardContent>
        </Card>
    );
}

function I3Audit_ExtraRow({
    voice,
    idPrefix,
    extra,
    onChange,
    onRemove,
}: {
    voice: I3AuditVoice;
    idPrefix: string;
    extra: I3AuditExtraItem;
    onChange: (patch: Partial<I3AuditExtraItem>) => void;
    onRemove: () => void;
}) {
    return (
        <div className="flex flex-col gap-3 rounded-lg border p-3">
            <div className="flex items-end gap-2">
                <div className="flex flex-1 flex-col gap-1.5">
                    <Label htmlFor={`${idPrefix}-item`}>Item</Label>
                    <Input
                        id={`${idPrefix}-item`}
                        value={extra.item}
                        onChange={(event) => onChange({ item: event.target.value })}
                        placeholder="e.g. Rescue knife"
                    />
                </div>
                <Button type="button" variant="ghost" size="icon" onClick={onRemove}>
                    <Trash2Icon />
                    <span className="sr-only">Remove</span>
                </Button>
            </div>
            <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                value={extra.kind ?? ""}
                onValueChange={(kind) =>
                    onChange({ kind: kind === "" ? null : (kind as "have" | "need") })
                }
                aria-label="Have or need"
            >
                <ToggleGroupItem value="have" className="px-4">
                    {WORDING[voice].extraHave}
                </ToggleGroupItem>
                <ToggleGroupItem value="need" className="px-4">
                    {WORDING[voice].extraNeed}
                </ToggleGroupItem>
            </ToggleGroup>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[10rem_1fr]">
                <Input
                    value={extra.size}
                    onChange={(event) => onChange({ size: event.target.value })}
                    placeholder="Size (if any)"
                    aria-label="Size"
                />
                <Input
                    value={extra.notes}
                    onChange={(event) => onChange({ notes: event.target.value })}
                    placeholder="Serial number / notes"
                    aria-label="Serial number / notes"
                />
            </div>
        </div>
    );
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { publicFormsEffects } from "@/client/public-forms-effects";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SaveStatusIndicator } from "@/components/ui/save-status-indicator";
import { useDebouncedAutosave } from "@/hooks/use-debounced-autosave";
import { useLogger } from "@/hooks/use-logger";
import {
    DEFAULT_DISPLAY_PREFERENCES,
    formatDate,
    formatDateTime,
    type DisplayPreferences,
} from "@/lib/datetime";
import type { I3AuditAnswer, I3AuditResponse } from "@/lib/i3-audit-types";
import type { I3AuditAnswerData, I3AuditResponseData } from "@/lib/schemas/i3-audit";
import { trpc, type RouterOutput } from "@/trpc/client";

import { I3Audit_Form } from "./i3-audit-form";
import { I3Audit_Summary } from "./i3-audit-summary";

type I3AuditByToken = Extract<RouterOutput["publicForms"]["getI3AuditByToken"], { state: "ok" }>;

/** The member has no account, so no display preferences: written dates, in NZ time. */
const MEMBER_DATES: DisplayPreferences = { ...DEFAULT_DISPLAY_PREFERENCES, dateFormat: "written" };

/**
 * The page an I3 audit's emailed link opens (`/forms/<org slug>/d4h-i3-self-audit/<token>`): the
 * member's form while it's a draft, autosaving as they go, and what they sent once it's submitted,
 * with a way back in while the link lasts. Works signed out or in; the token is the only access.
 *
 * @param slug The organisation slug from the URL; it must be the token's organisation's.
 * @param token The link token from the email. Never logged.
 */
export function I3Audit_Member({ slug, token }: { slug: string; token: string }) {
    const { data } = useSuspenseQuery(
        trpc.publicForms.getI3AuditByToken.queryOptions({ slug, token }),
    );

    if (data.state === "not-found") return <I3AuditLinkInvalid_Card />;

    return <I3Audit_MemberOpened slug={slug} token={token} i3Audit={data} />;
}

/** Shown for a link token that finds no live request: unknown, replaced by a resend, or expired. */
export function I3AuditLinkInvalid_Card() {
    return (
        <Card>
            <CardHeader>
                <CardTitle>This link has expired or isn&apos;t valid</CardTitle>
                <CardDescription>Ask whoever sent it for a new one.</CardDescription>
            </CardHeader>
        </Card>
    );
}

function I3Audit_MemberOpened({
    slug,
    token,
    i3Audit,
}: {
    slug: string;
    token: string;
    i3Audit: I3AuditByToken;
}) {
    const logger = useLogger("I3Audit", "I3Audit_Member");

    // Record the open from the browser, once, rather than on GET: email link scanners fetch
    // every URL (decision 7). The first draft save records it too, if this call is lost.
    const { mutate: markOpened } = useMutation(
        trpc.publicForms.openI3AuditByToken.mutationOptions({
            onError(error) {
                logger.warn("Failed to record that the audit was opened", error.message);
            },
        }),
    );
    const openSent = useRef(false);
    useEffect(() => {
        if (openSent.current) return;
        openSent.current = true;
        markOpened({ slug, token });
    }, [markOpened, slug, token]);

    return i3Audit.formStatus === "Submitted" ? (
        <I3Audit_MemberSubmitted slug={slug} token={token} i3Audit={i3Audit} />
    ) : (
        <I3Audit_MemberDraft slug={slug} token={token} i3Audit={i3Audit} />
    );
}

function I3Audit_MemberDraft({
    slug,
    token,
    i3Audit,
}: {
    slug: string;
    token: string;
    i3Audit: I3AuditByToken;
}) {
    const logger = useLogger("I3Audit", "I3Audit_MemberDraft");

    useEffect(() => {
        window.scrollTo({ top: 0 });
    }, []);

    const queryClient = useQueryClient();
    /**
     * The form was submitted elsewhere (another tab), or the link was replaced or has expired:
     * refetch, so the page shows the submitted view or the not-valid card, not a stuck draft.
     */
    function refetchIfGone(code: string | undefined): boolean {
        if (code !== "CONFLICT" && code !== "NOT_FOUND") return false;
        void queryClient.invalidateQueries(
            trpc.publicForms.getI3AuditByToken.queryFilter({ slug, token }),
        );
        return true;
    }

    const submit = useMutation(
        trpc.publicForms.submitI3AuditByToken.mutationOptions({
            meta: { effects: publicFormsEffects.submitI3AuditByToken },
            onError(error) {
                if (refetchIfGone(error.data?.code)) {
                    logger.warn("Audit already submitted or link gone", error.message);
                    return;
                }
                logger.error("Failed to submit the audit", error.message);
                toast.error(`Couldn't send your answers: ${error.message}`);
            },
        }),
    );
    const submitting = submit.isPending || submit.isSuccess;

    // No effects: the open form isn't re-seeded from the cache while the member types.
    const save = useMutation(
        trpc.publicForms.saveI3AuditDraftByToken.mutationOptions({
            onError(error) {
                const code = error.data?.code;
                // The member's own save landing after their submit: expected, nothing to show.
                if (code === "CONFLICT" && submitting) return;
                if (refetchIfGone(code)) {
                    logger.warn("Audit draft save refused", error.message);
                    return;
                }
                logger.error("Failed to save the audit draft", error.message);
            },
        }),
    );
    const saveStatus =
        save.status === "error" && save.error.data?.code === "CONFLICT" && submitting
            ? "idle"
            : save.status;

    const { handleChange, cancel, flush } = useDebouncedAutosave<I3AuditResponse>({
        save: (response) => save.mutate({ slug, token, formData: toResponseData(response) }),
        status: save.status,
        reset: save.reset,
    });

    // Hiding the page sends a save still waiting to go, unless a submit carries it. On a tab or
    // app switch the save is reliable; on a close it's best effort, as the browser may drop it.
    const onHide = useEffectEvent(() => {
        if (!submitting) flush();
    });
    useEffect(() => {
        const onPageHide = () => onHide();
        const onVisibilityChange = () => {
            if (document.visibilityState === "hidden") onHide();
        };
        window.addEventListener("pagehide", onPageHide);
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => {
            window.removeEventListener("pagehide", onPageHide);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }, []);

    function handleSubmit(response: I3AuditResponse) {
        if (submit.isPending) return;
        // Drop a save still waiting to go: the submit carries the same answers. Not flushed
        // instead: the save would batch with the submit, and the submit must go out on its own so
        // BotID can check it (`src/lib/public-forms.ts`).
        cancel();
        submit.mutate(
            { slug, token, formData: toResponseData(response) },
            {
                onError(error) {
                    // `cancel()` dropped the queued save: queue these answers again, so a failed
                    // submit doesn't lose the latest edits. Not when the draft is gone.
                    const code = error.data?.code;
                    if (code !== "CONFLICT" && code !== "NOT_FOUND") handleChange(response);
                },
            },
        );
    }

    return (
        <>
            {i3Audit.submittedAt && (
                <Alert variant="info">
                    <AlertDescription>
                        You sent your answers on {formatDateTime(i3Audit.submittedAt, MEMBER_DATES)}
                        . Those stand until you send them again.
                    </AlertDescription>
                </Alert>
            )}
            <I3Audit_Form
                notice={
                    <>
                        Your answers save as you go. This link works until{" "}
                        {formatDate(i3Audit.expiresAt, MEMBER_DATES)}.
                    </>
                }
                subject={i3Audit.subject}
                templates={i3Audit.templates}
                heldItems={i3Audit.heldItems}
                initialResponse={{ ...i3Audit.formData, proposals: {} }}
                onChange={handleChange}
                onSubmit={handleSubmit}
                // Stays disabled after a success, until the refetch shows the submitted view.
                submitting={submitting}
                footer={
                    <div role="status" aria-live="polite">
                        <SaveStatusIndicator status={saveStatus} />
                    </div>
                }
            />
        </>
    );
}

function I3Audit_MemberSubmitted({
    slug,
    token,
    i3Audit,
}: {
    slug: string;
    token: string;
    i3Audit: I3AuditByToken;
}) {
    const logger = useLogger("I3Audit", "I3Audit_MemberSubmitted");

    useEffect(() => {
        window.scrollTo({ top: 0 });
    }, []);

    const reopen = useMutation(
        trpc.publicForms.reopenI3AuditByToken.mutationOptions({
            meta: { effects: publicFormsEffects.reopenI3AuditByToken },
            onError(error) {
                logger.error("Failed to reopen the audit", error.message);
                toast.error(`Couldn't reopen your answers: ${error.message}`);
            },
        }),
    );

    return (
        <>
            <I3Audit_Summary
                templates={i3Audit.templates}
                heldItems={i3Audit.heldItems}
                response={i3Audit.submittedData ?? i3Audit.formData}
            />
            <p className="text-sm text-muted-foreground">
                {i3Audit.submittedAt &&
                    `Sent ${formatDateTime(i3Audit.submittedAt, MEMBER_DATES)}. `}
                You can change your answers until {formatDate(i3Audit.expiresAt, MEMBER_DATES)}.
            </p>
            <Button
                variant="outline"
                className="self-start"
                disabled={reopen.isPending || reopen.isSuccess}
                onClick={() => reopen.mutate({ slug, token })}
            >
                Change my answers
            </Button>
        </>
    );
}

/**
 * The form's response as the procedures take it. The emailed form offers no "Using my own" and
 * no considered items (decision 4), so `own` never comes up and `proposals` is dropped.
 */
function toResponseData({ held, missing, extras, comments }: I3AuditResponse): I3AuditResponseData {
    return { held: toAnswersData(held), missing: toAnswersData(missing), extras, comments };
}

function toAnswersData(answers: Record<string, I3AuditAnswer>): Record<string, I3AuditAnswerData> {
    return Object.fromEntries(
        Object.entries(answers).map(([key, { has, ...rest }]) => [
            key,
            { ...rest, has: has === "own" ? null : has },
        ]),
    );
}

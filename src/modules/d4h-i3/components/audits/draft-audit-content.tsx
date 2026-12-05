/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { toast } from "sonner";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";

import { i3AuditsEffects, saveDraftMutation } from "@/client/i3-audits-effects";
import { Saratoga } from "@/components/blocks/saratoga";
import { trpcErrorCode } from "@/components/errors/describe-error";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { useVisitKey } from "@/hooks/use-visit-key";
import type { FormInstanceId } from "@/lib/schemas/form-instance";
import { trpc, type RouterOutput } from "@/trpc/client";

import { D4HI3Module_OfficerAudit_Form } from "./officer-audit-form";

/**
 * One of the caller's standalone audits, as they fill it in. A draft submitted or discarded since
 * the page was opened (in another tab, or before a Back to it) is NOT_FOUND: the page says it's gone
 * in place of the form.
 */
export function D4HI3Module_DraftAudit_Content({
    formInstanceId,
}: {
    formInstanceId: FormInstanceId;
}) {
    const scopedRoute = useScopedRoute();

    return (
        <Saratoga.Root className="max-w-2xl">
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Audits",
                        href: scopedRoute(
                            {
                                organization: "/orgs/[slug]/d4h-i3/audits",
                                team: "/teams/[slug]/d4h-i3/audits",
                            },
                            {},
                        ),
                    },
                ]}
            />
            {/* For a read that fails with no draft cached. */}
            <ErrorBoundary
                fallbackRender={({ error }) => {
                    if (trpcErrorCode(error) !== "NOT_FOUND") throw error;
                    return (
                        <>
                            <Saratoga.Header>
                                <Saratoga.Title>Draft Audit</Saratoga.Title>
                            </Saratoga.Header>
                            <DraftGone_Card />
                        </>
                    );
                }}
            >
                <DraftAudit formInstanceId={formInstanceId} />
            </ErrorBoundary>
        </Saratoga.Root>
    );
}

function DraftAudit({ formInstanceId }: { formInstanceId: FormInstanceId }) {
    const organization = useOrganization();
    const visit = useVisitKey();

    const { data: draft, error } = useSuspenseQuery({
        ...trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
        // Kept while the form isn't showing. If it were dropped, Back could restore the answers from the
        // page's first load, and the next save would overwrite everything entered since.
        gcTime: Infinity,
    });

    // Kept, because neither sign lasts: a failed refetch leaves the old draft in `data`, and a later
    // save clears the error as it writes to the cache. A draft that's gone never comes back.
    const [gone, setGone] = useState(false);
    if (!gone && trpcErrorCode(error) === "NOT_FOUND") setGone(true);

    return (
        <>
            <Saratoga.Header>
                <Saratoga.Title>{draft.memberName}</Saratoga.Title>
            </Saratoga.Header>
            <DraftAudit_Form key={visit} draft={draft} gone={gone} onGone={() => setGone(true)} />
        </>
    );
}

/** The form, or that the draft is gone. Keyed on the visit, so a return starts with fresh mutations. */
function DraftAudit_Form({
    draft,
    gone,
    onGone,
}: {
    draft: RouterOutput["i3Audits"]["getDraft"];
    gone: boolean;
    onGone: () => void;
}) {
    const logger = useLogger("D4HI3Module", "DraftAudit_Form");
    const organization = useOrganization();
    const router = useRouter();
    const scopedRoute = useScopedRoute();

    const save = useMutation(
        saveDraftMutation({
            onError(error) {
                if (error.data?.code === "NOT_FOUND") {
                    logger.warn("Draft audit save refused", error.message);
                    onGone();
                    return;
                }
                logger.error("Failed to save the draft audit", error.message);
            },
        }),
    );

    const submit = useMutation(
        trpc.i3Audits.submitDraft.mutationOptions({
            meta: { effects: i3AuditsEffects.submitDraft, navigates: true },
            onError(error) {
                logger.error("Failed to submit the audit", error.message);
                toast.error(`Failed to submit the audit: ${error.message}`);
            },
            // For a Back to this page, where the draft is still cached.
            onSuccess: () => onGone(),
        }),
    );
    const submitting = submit.isPending || submit.isSuccess;

    // Submitted, the form stays up until the audit's page opens.
    if (gone && !submitting) return <DraftGone_Card />;

    return (
        <D4HI3Module_OfficerAudit_Form
            subject={{
                memberName: draft.memberName,
                teamName: draft.d4hTeamName,
                bundleName: draft.bundle?.name ?? "Deleted bundle",
            }}
            templates={draft.templates}
            heldItems={draft.heldItems}
            answers={draft.answers}
            save={(formData) =>
                save.mutate({
                    organizationId: organization.id,
                    formInstanceId: draft.id,
                    formData,
                })
            }
            saveStatus={save.status}
            resetSave={save.reset}
            submit={(formData) =>
                submit.mutateAsync(
                    { organizationId: organization.id, formInstanceId: draft.id, formData },
                    {
                        // Here, not on the mutation: an officer who has left isn't pulled back.
                        onSuccess({ auditId }) {
                            router.push(
                                scopedRoute(
                                    {
                                        organization: "/orgs/[slug]/d4h-i3/audits/[audit_id]",
                                        team: "/teams/[slug]/d4h-i3/audits/[audit_id]",
                                    },
                                    { audit_id: auditId },
                                ),
                            );
                        },
                    },
                )
            }
            submitting={submitting}
        />
    );
}

function DraftGone_Card() {
    return (
        <Card>
            <CardHeader>
                <CardTitle>This draft is gone</CardTitle>
                <CardDescription>It has been submitted or discarded.</CardDescription>
            </CardHeader>
        </Card>
    );
}

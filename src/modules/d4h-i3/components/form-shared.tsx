/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { unstable_rethrow } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { useMutation } from "@tanstack/react-query";

import {
    deleteDraftFormInstanceMutation,
    saveDraftFormInstanceMutation,
} from "@/client/form-queries";
import { Saratoga } from "@/components/blocks/saratoga";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Field, FieldTitle } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { I3FormStatusBadge } from "@/components/ui/status-badge";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDebouncedAutosave } from "@/hooks/use-debounced-autosave";
import { usePreferences } from "@/hooks/use-preferences";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { OrganizationId } from "@/lib/schemas/organization";

/**
 * An item count for a form list: "No items", "1 item" or "n items".
 */
export function formatItemCount(count: number): string {
    if (count === 0) return "No items";
    return count === 1 ? "1 item" : `${count} items`;
}

/**
 * Shows the signed-in user's name (the "Recorded by" field of an I3 form).
 *
 * @param className - Classes for the name, e.g. to line it up with the field beside it.
 */
export function UserNameFieldValue({ className }: { className?: string }) {
    return (
        <ErrorBoundary
            fallbackRender={({ error }) => {
                // The session query rejects with Next's interrupts (the sign-in redirect, a 403);
                // let those through to Next rather than showing them as a load failure.
                unstable_rethrow(error);
                return (
                    <Alert variant="warning" className="min-w-1/2">
                        <AlertTitle>Unable to load user information.</AlertTitle>
                    </Alert>
                );
            }}
        >
            <Suspense fallback={<Skeleton className="min-w-1/2 h-8" />}>
                <UserNameFieldValue_Name className={className} />
            </Suspense>
        </ErrorBoundary>
    );
}

function UserNameFieldValue_Name({ className }: { className?: string }) {
    const user = useCurrentUser();
    return user ? <div className={className}>{user.name}</div> : null;
}

/**
 * The header of a submitted (read-only) I3 form: the form's title and a "Submitted" badge.
 */
export function SubmittedFormHeader({ title }: { title: string }) {
    return (
        <Saratoga.Header>
            <Saratoga.Title badges={<I3FormStatusBadge submitted />}>{title}</Saratoga.Title>
        </Saratoga.Header>
    );
}

/**
 * One read-only field of a submitted I3 form: its label with the value beneath, laid out like
 * the editable form's fields.
 */
export function SubmittedFormField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Field>
            <FieldTitle>{label}</FieldTitle>
            <div className="text-sm">{children}</div>
        </Field>
    );
}

/**
 * When a form was submitted (its `updatedAt`), as an absolute date and time in the viewer's
 * display format.
 */
export function SubmittedAtFieldValue({ date }: { date: string }) {
    const { formatDateTime } = usePreferences();

    return <time dateTime={date}>{formatDateTime(date)}</time>;
}

/**
 * Debounced auto-save and delete for a draft form instance.
 *
 * Call `handleChange(getValues())` from the form's change handler and wire `saveStatus` to a
 * `SaveStatusIndicator`. `handleDelete` runs `onDeleting` (to navigate away) and then deletes the draft.
 * Call `cancel()` before submitting, to drop a pending (debounced, not yet sent) save. A save
 * already in flight can still land; the processor writes the submitted data again with the
 * Processed status, so it can't leave stale data behind.
 */
export function useDraftFormAutosave({
    formKey,
    instanceId,
    organizationId,
    onDeleting,
}: {
    formKey: string;
    instanceId: FormInstanceId;
    organizationId: OrganizationId;
    onDeleting: () => void;
}) {
    const saveMutation = useMutation(saveDraftFormInstanceMutation());
    const deleteMutation = useMutation(deleteDraftFormInstanceMutation());

    const { handleChange, cancel } = useDebouncedAutosave<Record<string, unknown>>({
        save: (formData) => {
            saveMutation.mutate({
                formInstanceId: instanceId,
                organizationId,
                formKey,
                formData,
            });
        },
        status: saveMutation.status,
        reset: saveMutation.reset,
    });

    function handleDelete() {
        onDeleting();
        deleteMutation.mutate({ formInstanceId: instanceId, organizationId, formKey });
    }

    return { saveStatus: saveMutation.status, handleChange, handleDelete, cancel };
}

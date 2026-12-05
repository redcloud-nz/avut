/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { toast } from "sonner";

import { useMutation } from "@tanstack/react-query";

import { i3AuditsEffects } from "@/client/i3-audits-effects";
import { ObjectIcons } from "@/components/icons";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, MutationButton } from "@/components/ui/button";
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type { FormInstanceId } from "@/lib/schemas/form-instance";
import { trpc } from "@/trpc/client";

/**
 * `?action=discard` — self-triggered: the bin button on a draft's form. Deletes the draft with its
 * answers, then goes back to the Audits list.
 */
export function D4HI3Module_DiscardDraftAudit_Dialog({
    draft,
}: {
    draft: { id: FormInstanceId; memberName: string };
}) {
    const logger = useLogger("I3", "DiscardDraftAudit");
    const organization = useOrganization();
    const router = useRouter();
    const scopedRoute = useScopedRoute();
    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["discard"] as const));

    const mutation = useMutation(
        trpc.i3Audits.discardDraft.mutationOptions({
            meta: { effects: i3AuditsEffects.discardDraft, navigates: true },
            onError(error) {
                logger.error("Failed to discard the draft", error.message);
                toast.error(`Failed to discard draft: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        Draft audit of <ObjectName>{draft.memberName}</ObjectName> discarded.
                    </>,
                );
                router.replace(
                    scopedRoute(
                        {
                            organization: "/orgs/[slug]/d4h-i3/audits",
                            team: "/teams/[slug]/d4h-i3/audits",
                        },
                        {},
                    ),
                );
            },
        }),
    );

    return (
        <AlertDialog
            open={action === "discard"}
            onOpenChange={(open) =>
                void setAction(open ? "discard" : null, { history: open ? "push" : "replace" })
            }
        >
            <AlertDialogTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive"
                    aria-label="Discard draft"
                >
                    <ObjectIcons.Delete />
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Discard draft</AlertDialogTitle>
                    <AlertDialogDescription>
                        Delete your draft audit of <ObjectName>{draft.memberName}</ObjectName> and
                        its answers. This can&rsquo;t be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <MutationButton
                        type="button"
                        variant="destructive"
                        status={mutation.status}
                        text={{ idle: "Discard", pending: "Discarding", success: "Discarded" }}
                        onClick={() =>
                            mutation.mutate({
                                organizationId: organization.id,
                                formInstanceId: draft.id,
                            })
                        }
                    />
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

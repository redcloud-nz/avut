/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { ComponentProps, useEffect } from "react";
import { toast } from "sonner";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";

import { i3AuditsEffects } from "@/client/i3-audits-effects";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, MutationButton } from "@/components/ui/button";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type { FormInstanceId } from "@/lib/schemas/form-instance";
import type { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

/**
 * The caller's standalone audits not yet submitted, or only one team's with `teamId`: each can be
 * continued or discarded (`?action=discard&draftId=…`). Nothing when there are none. Render it only
 * for a viewer with `i3Audit: create`, which its query needs.
 */
export function D4HI3Module_DraftAudits({ teamId }: { teamId?: TeamId }) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const { formatDateTime } = usePreferences();

    const { data: drafts } = useSuspenseQuery(
        trpc.i3Audits.listDrafts.queryOptions({ organizationId: organization.id, teamId }),
    );

    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["discard"] as const));
    const [draftId, setDraftId] = useQueryState("draftId", parseAsString);
    const target = drafts.find((draft) => draft.id === draftId);

    function openDiscard(id: FormInstanceId) {
        void setDraftId(id, { history: "push" });
        void setAction("discard", { history: "push" });
    }
    function closeDiscard() {
        void setAction(null, { history: "replace" });
        void setDraftId(null, { history: "replace" });
    }

    if (drafts.length === 0) return null;

    return (
        <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Your drafts</h2>
            <ItemGroup className="gap-2">
                {drafts.map((draft) => (
                    <Item key={draft.id} variant="outline" role="listitem">
                        <ItemContent>
                            <ItemTitle>{draft.memberName}</ItemTitle>
                            <ItemDescription>
                                {[
                                    draft.bundle?.name,
                                    // One team's list leaves the team out.
                                    teamId ? undefined : draft.team.name,
                                    `Started ${formatDateTime(draft.createdAt)}`,
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Discard ${draft.memberName}`}
                                onClick={() => openDiscard(draft.id)}
                            >
                                Discard
                            </Button>
                            <Button variant="outline" size="sm" asChild>
                                <Link
                                    aria-label={`Continue ${draft.memberName}`}
                                    href={scopedRoute(
                                        {
                                            organization:
                                                "/orgs/[slug]/d4h-i3/audits/drafts/[instance_id]",
                                            team: "/teams/[slug]/d4h-i3/audits/drafts/[instance_id]",
                                        },
                                        { instance_id: draft.id },
                                    )}
                                >
                                    Continue
                                </Link>
                            </Button>
                        </ItemActions>
                    </Item>
                ))}
            </ItemGroup>
            {target && (
                <DiscardDraft_Dialog
                    draft={target}
                    open={action === "discard"}
                    onOpenChange={(open) => (open ? undefined : closeDiscard())}
                />
            )}
        </section>
    );
}

/** Deletes a draft with its answers. Host-driven: the list owns both params. */
function DiscardDraft_Dialog({
    draft,
    ...props
}: ComponentProps<typeof AlertDialog> & {
    draft: { id: FormInstanceId; memberName: string };
}) {
    const logger = useLogger("I3", "DiscardDraftAudit");
    const organization = useOrganization();
    const returnFocus = useReturnFocus();

    const mutation = useMutation(
        trpc.i3Audits.discardDraft.mutationOptions({
            meta: { effects: i3AuditsEffects.discardDraft },
            onError(error, { organizationId }, _result, { client }) {
                logger.error("Failed to discard the draft", error.message);
                toast.error(`Failed to discard draft: ${error.message}`);
                // Submitted or discarded elsewhere since the list was read: take it off.
                if (error.data?.code === "NOT_FOUND") {
                    void client.invalidateQueries(
                        trpc.i3Audits.listDrafts.queryFilter({ organizationId }),
                    );
                }
            },
            onSuccess() {
                toast.success(
                    <>
                        Draft audit of <ObjectName>{draft.memberName}</ObjectName> discarded.
                    </>,
                );
                props.onOpenChange?.(false);
            },
        }),
    );

    useEffect(() => {
        if (props.open) mutation.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [props.open, draft.id]);

    return (
        <AlertDialog {...props}>
            <AlertDialogContent {...returnFocus}>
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

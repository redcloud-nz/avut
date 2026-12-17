/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";

import { userEffects } from "@/client/user-effects";
import { Button, MutationButton } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { signOutUrl } from "@/lib/auth-redirect";
import { route } from "@/lib/routes";
import type { InvitationId } from "@/lib/schemas/organization-invitation";
import { trpc } from "@/trpc/client";
import type { RouterOutput } from "@/trpc/routers/_app";

import { InvitationSignIn_Form } from "./invitation-sign-in";
import { InvitationSignUp_Form } from "./invitation-sign-up";
import { RejectInvitation_Dialog } from "./reject-invitation-dialog";

type Landing = Exclude<RouterOutput["invitations"]["getLanding"], { state: "not-found" }>;

/**
 * The page an invitation email links to. Renders whichever screen fits the invitation's state
 * and whoever is looking at it — see `InvitationLandingData`.
 *
 * @param invitationId The invitation from the link.
 */
export function InvitationLanding_Card({ invitationId }: { invitationId: InvitationId }) {
    const { data: landing } = useSuspenseQuery(
        trpc.invitations.getLanding.queryOptions({ invitationId }),
    );

    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["reject"] as const));

    function handleDialogOpenChange(open: boolean) {
        void setAction(open ? "reject" : null, { history: open ? "push" : "replace" });
    }

    if (landing.state === "not-found")
        return (
            <Message
                title="Invitation not found"
                description="This link doesn't match an invitation. Check that you copied the whole link, or ask the organisation to send you a new one."
            />
        );

    const { organization, viewer } = landing;

    return (
        <>
            <Landing_State
                invitationId={invitationId}
                landing={landing}
                onDecline={() => handleDialogOpenChange(true)}
            />
            {viewer.kind === "recipient" && (
                <RejectInvitation_Dialog
                    invitation={{ id: invitationId, organizationName: organization.name }}
                    open={action === "reject"}
                    onOpenChange={handleDialogOpenChange}
                />
            )}
        </>
    );
}

/**
 * The content that varies with `landing.state`, split out from `InvitationLanding_Card` so the
 * `RejectInvitation_Dialog` it hosts stays mounted across the `pending` → `rejected` transition
 * a successful decline causes (see `mutation-dialog.md`'s host-driven recipe).
 */
function Landing_State({
    invitationId,
    landing,
    onDecline,
}: {
    invitationId: InvitationId;
    landing: Landing;
    onDecline: () => void;
}) {
    const { organization, viewer } = landing;
    const orgName = <ObjectName>{organization.name}</ObjectName>;

    switch (landing.state) {
        case "pending":
            return (
                <Pending_Card invitationId={invitationId} landing={landing} onDecline={onDecline} />
            );
        case "expired":
            return (
                <Message
                    title="This invitation has expired"
                    description={<>Ask {orgName} to send you a new invitation.</>}
                />
            );
        case "accepted":
            return viewer.kind === "recipient" ? (
                <Message
                    title={<>You&apos;ve joined {orgName}</>}
                    description="This invitation has already been accepted."
                    footer={
                        <Button asChild>
                            {viewer.canOpenOrganization ? (
                                <Link href={route("/orgs/[slug]", { slug: organization.slug })}>
                                    Open {organization.name}
                                </Link>
                            ) : (
                                <Link href="/user">Go to your dashboard</Link>
                            )}
                        </Button>
                    }
                />
            ) : (
                <Message
                    title="This invitation has already been accepted"
                    description={<>It can&apos;t be used again. Ask {orgName} for a new one.</>}
                />
            );
        case "rejected":
            return (
                <Message
                    title="This invitation was declined"
                    description={
                        <>Ask {orgName} to send you a new invitation if that was a mistake.</>
                    }
                />
            );
        case "canceled":
            return (
                <Message
                    title="This invitation is no longer valid"
                    description={<>{orgName} withdrew it or replaced it with a newer one.</>}
                />
            );
    }
}

function Message({
    title,
    description,
    footer,
}: {
    title: ReactNode;
    description: ReactNode;
    footer?: ReactNode;
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="font-display text-2xl">{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
            </CardHeader>
            {footer && <CardFooter className="gap-2">{footer}</CardFooter>}
        </Card>
    );
}

function Pending_Card({
    invitationId,
    landing,
    onDecline,
}: {
    invitationId: InvitationId;
    landing: Landing;
    onDecline: () => void;
}) {
    const { organization, inviterName, email, personName, hasAccount, viewer } = landing;
    const returnTo = route("/invitations/[invitation_id]", { invitation_id: invitationId });
    const signedOut = viewer.kind === "anonymous";

    return (
        <Card>
            <CardHeader>
                <CardTitle className="font-display text-2xl">Join {organization.name}</CardTitle>
                <CardDescription>
                    {inviterName} invited you to join <ObjectName>{organization.name}</ObjectName>{" "}
                    on AVUT.
                </CardDescription>
            </CardHeader>
            {signedOut && !hasAccount ? (
                <CardContent>
                    <InvitationSignUp_Form
                        invitationId={invitationId}
                        email={email}
                        name={personName}
                    />
                </CardContent>
            ) : signedOut ? (
                <CardContent>
                    <InvitationSignIn_Form invitationId={invitationId} email={email} />
                </CardContent>
            ) : viewer.kind === "other" ? (
                <CardContent className="text-sm text-muted-foreground">
                    This invitation is for <span className="text-foreground">{email}</span>, but
                    you&apos;re signed in as <span className="text-foreground">{viewer.email}</span>
                    .
                </CardContent>
            ) : (
                <CardContent className="text-sm text-muted-foreground">
                    Invitation for <span className="text-foreground">{email}</span>
                </CardContent>
            )}
            {viewer.kind !== "anonymous" && (
                <CardFooter className="flex-wrap gap-2">
                    {viewer.kind === "recipient" && (
                        <Respond_Actions
                            invitationId={invitationId}
                            landing={landing}
                            onDecline={onDecline}
                        />
                    )}
                    {viewer.kind === "other" && <SwitchAccount_Button returnTo={returnTo} />}
                </CardFooter>
            )}
        </Card>
    );
}

function Respond_Actions({
    invitationId,
    landing,
    onDecline,
}: {
    invitationId: InvitationId;
    landing: Landing;
    onDecline: () => void;
}) {
    const router = useRouter();
    const logger = useLogger("Common", "InvitationLanding");

    const acceptMutation = useMutation(
        trpc.user.acceptInvitation.mutationOptions({
            meta: { effects: userEffects.acceptInvitation },
            onError(error) {
                logger.error("Failed to accept invitation", error);
                toast.error(`Failed to accept invitation: ${error.message}`);
            },
            onSuccess({ organizationSlug, canOpenOrganization }) {
                toast.success(
                    <>
                        Joined <ObjectName>{landing.organization.name}</ObjectName>
                    </>,
                );
                // Without org view (#528) the dashboard is where their teams are.
                router.push(
                    canOpenOrganization
                        ? route("/orgs/[slug]", { slug: organizationSlug })
                        : "/user",
                );
            },
        }),
    );

    return (
        <>
            <MutationButton
                type="button"
                status={acceptMutation.status}
                disabled={acceptMutation.isPending}
                text={{ idle: "Accept", pending: "Accepting", success: "Accepted" }}
                onClick={() => acceptMutation.mutate({ invitationId })}
            />
            <Button
                type="button"
                variant="outline"
                disabled={acceptMutation.isPending || acceptMutation.isSuccess}
                onClick={onDecline}
            >
                Decline
            </Button>
        </>
    );
}

function SwitchAccount_Button({ returnTo }: { returnTo: Route }) {
    return (
        <Button variant="outline" asChild>
            <Link href={signOutUrl(returnTo)}>Sign out and continue</Link>
        </Button>
    );
}

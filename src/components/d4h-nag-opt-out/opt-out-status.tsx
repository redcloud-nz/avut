/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { toast } from "sonner";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";

import { d4hNagEffects } from "@/client/d4h-nag-effects";
import { MutationButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { trpc } from "@/trpc/client";

/**
 * What a reminder email's opt-out link opens, under the page's "Attendance reminders" heading:
 * who the reminders go to and whether they've opted out, with one button to switch. Works signed
 * out or in; the token is the only access.
 *
 * @param token The link token from the email. Never logged.
 */
export function OptOut_Status({ token }: { token: string }) {
    const logger = useLogger("D4HNag", "OptOutStatus");

    const { data } = useSuspenseQuery(trpc.d4hNag.getOptOutByToken.queryOptions({ token }));

    const mutation = useMutation(
        trpc.d4hNag.setOptOutByToken.mutationOptions({
            meta: { effects: d4hNagEffects.setOptOutByToken },
            onError(error) {
                logger.error("Failed to change attendance reminder opt-out", error.message);
                toast.error(`Couldn't save your choice: ${error.message}`);
            },
            onSuccess(result, vars) {
                if (result.state !== "ok") return;
                if (result.optedOut !== vars.optedOut) {
                    // Nothing could change, e.g. the team was unlinked from D4H in the meantime.
                    toast.info("Nothing changed: these reminders can't be sent to you any more");
                } else {
                    toast.success(
                        result.optedOut
                            ? "You won't get these reminders any more"
                            : "You'll get these reminders again",
                    );
                }
            },
        }),
    );

    if (data.state === "not-found") return <OptOut_LinkInvalid />;

    const { organizationName, teamName, memberName, optedOut, teamLinked } = data;
    const team = (
        <>
            <ObjectName>{teamName}</ObjectName> (<ObjectName>{organizationName}</ObjectName>)
        </>
    );
    const sentTo = (
        <p className="text-sm text-muted-foreground">
            Sent to <span className="text-foreground">{memberName}</span>
        </p>
    );

    if (!teamLinked) {
        return (
            <div className="flex flex-col gap-2">
                <p className="text-lg text-pretty">
                    Attendance reminders for {team} have stopped: no team in{" "}
                    <ObjectName>{organizationName}</ObjectName> is linked to this D4H team any more,
                    so there&apos;s nothing to opt out of.
                </p>
                {sentTo}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
                <p className="text-lg text-pretty">
                    {optedOut ? (
                        <>You&apos;ve opted out of attendance reminders for {team}.</>
                    ) : (
                        <>You&apos;re getting attendance reminders for {team}.</>
                    )}
                </p>
                {sentTo}
            </div>
            <MutationButton
                type="button"
                className="self-start"
                variant={optedOut ? "default" : "outline"}
                // The label follows the state the mutation writes back, so the button stays
                // usable after a success rather than locking on "Saved".
                status={mutation.status === "success" ? "idle" : mutation.status}
                text={
                    optedOut
                        ? {
                              idle: "Send me these reminders again",
                              pending: "Saving",
                              success: "Saved",
                          }
                        : {
                              idle: "Stop sending me these reminders",
                              pending: "Saving",
                              success: "Saved",
                          }
                }
                onClick={() => mutation.mutate({ token, optedOut: !optedOut })}
            />
        </div>
    );
}

/** Shown for a link token that doesn't match a reminder (unknown, or purged). */
export function OptOut_LinkInvalid() {
    return (
        <p className="text-lg text-pretty">
            This link isn&apos;t valid any more. Use the link in a more recent reminder email, or
            ask your organisation to change your reminder settings.
        </p>
    );
}

/** Stands in for `OptOut_Status` while the reminder streams in: the status lines and the button. */
export function OptOut_Skeleton() {
    return (
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
            <div className="flex flex-col gap-2">
                <Skeleton className="h-7 w-full max-w-md" />
                <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-9 w-64" />
        </div>
    );
}

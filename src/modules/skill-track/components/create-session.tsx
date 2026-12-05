/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useEffect, useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";

import { skillCheckSessionsEffects } from "@/client/skill-check-sessions-effects";
import { ObjectIcons } from "@/components/icons";
import { Button, MutationButton } from "@/components/ui/button";
import {
    Dialog,
    DialogBody,
    DialogCloseButton,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useActionHotkeys } from "@/hooks/use-action-hotkeys";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { SkillCheckSessionId } from "@/lib/schemas/skill-check-session";
import type { TeamId } from "@/lib/schemas/team";
import { useSkillTrackScope } from "@/modules/skill-track/lib/use-skill-track-scope";
import { trpc } from "@/trpc/client";

import { SkillTrack_SessionTeamSelect } from "./session-team-select";
import {
    defaultSessionWhen,
    NO_SESSION_TEAM,
    parseSessionDialog,
    sessionDialogSchema,
    SkillTrack_SessionWhenPicker,
} from "./session-when-picker";

/**
 * The New Session dialog with its trigger. `teamId` pins the session to that team, for a button on
 * the team's own page: it fills an action card, and registers no hotkey.
 */
export function SkillTrack_CreateSession_Dialog({ teamId }: { teamId?: TeamId }) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const router = useRouter();
    // In team scope, or with `teamId`, the session belongs to that team, so the Team field is
    // hidden and pinned.
    const scope = useSkillTrackScope();
    const pinnedTeamId = teamId ?? (scope.scope === "team" ? scope.team.id : null);

    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["create"] as const));
    const dialogOpen = action === "create";

    const canCreateSession = useHasPermission({ skillCheckSession: ["create"] });
    useActionHotkeys(
        teamId
            ? []
            : [
                  {
                      verb: "create",
                      run: () => void setAction("create", { history: "push" }),
                      enabled: canCreateSession,
                      name: "New session",
                      category: "Sessions",
                  },
              ],
    );

    const nextSessionNumberQuery = useQuery(
        trpc.skillCheckSessions.nextSessionNumber.queryOptions(
            { organizationId: organization.id },
            { enabled: dialogOpen },
        ),
    );
    const namePlaceholder = nextSessionNumberQuery.data
        ? `Session #${nextSessionNumberQuery.data.nextSessionNumber}`
        : "Session Name";

    const orgZone = organization.settings.general.timeZone;

    // A function, so each open starts on today rather than the day the page loaded.
    const formValues = () => ({
        name: "",
        notes: "",
        teamId: pinnedTeamId ?? NO_SESSION_TEAM,
        when: defaultSessionWhen(orgZone),
    });

    const formId = useId();
    const teamFieldId = useId();
    const form = useForm({
        resolver: zodResolver(sessionDialogSchema),
        defaultValues: formValues(),
    });

    const mutation = useMutation(
        trpc.skillCheckSessions.createSession.mutationOptions({
            meta: { effects: skillCheckSessionsEffects.createSession, navigates: true },
            onError(error) {
                console.error("Failed to create session", error);
                toast.error(`Failed to create session ${error.message}`);
            },
            onSuccess({ created }) {
                toast.success("Session created");

                // Don't clear the dialog param here — the navigation unmounts the
                // dialog, and a competing URL write races the push.
                router.push(
                    scopedRoute(
                        {
                            organization: "/orgs/[slug]/skill-track/sessions/[session_id]",
                            team: "/teams/[slug]/skill-track/sessions/[session_id]",
                        },
                        { session_id: created.id },
                    ),
                );
            },
        }),
    );

    function handleOpenChange(open: boolean) {
        void setAction(open ? "create" : null, { history: open ? "push" : "replace" });
    }

    useEffect(() => {
        if (dialogOpen) {
            form.reset(formValues());
            mutation.reset();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [dialogOpen]);

    return (
        <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button variant="outline">
                    <ObjectIcons.Create />
                    {teamId ? (
                        "New session"
                    ) : (
                        <span className="sr-only sm:not-sr-only">New Session</span>
                    )}
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>New Session</DialogTitle>
                    <DialogDescription>
                        Create a new skill check session. You can add skill checks to the session
                        after it&apos;s created.
                    </DialogDescription>
                </DialogHeader>
                <DialogBody>
                    <form
                        id={formId}
                        onSubmit={form.handleSubmit(
                            (values) => {
                                const parsed = parseSessionDialog(values, orgZone);
                                if (!parsed.success) {
                                    form.setError("when", { message: parsed.message });
                                    return;
                                }
                                mutation.mutate({
                                    organizationId: organization.id,
                                    skillCheckSessionId: SkillCheckSessionId.create(),
                                    // The hidden field's default already holds the pinned team;
                                    // send it explicitly so the pin doesn't rest on that.
                                    create: {
                                        ...parsed.data,
                                        teamId: pinnedTeamId ?? parsed.data.teamId,
                                    },
                                });
                            },
                            (errors) => {
                                console.warn("Form validation errors:", errors);
                            },
                        )}
                    >
                        <FieldGroup>
                            <Controller
                                name="name"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>Name</FieldLabel>
                                        <Input {...field} placeholder={namePlaceholder} />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                            {pinnedTeamId === null && (
                                <Controller
                                    name="teamId"
                                    control={form.control}
                                    render={({ field, fieldState }) => (
                                        <Field data-invalid={fieldState.invalid}>
                                            <FieldLabel htmlFor={teamFieldId}>Team</FieldLabel>
                                            <SkillTrack_SessionTeamSelect
                                                id={teamFieldId}
                                                value={field.value}
                                                onChange={field.onChange}
                                                invalid={fieldState.invalid}
                                            />
                                            <FieldDescription>
                                                Everyone in the team is added to the session&apos;s
                                                personnel.
                                            </FieldDescription>
                                            {fieldState.error && (
                                                <FieldError errors={[fieldState.error]} />
                                            )}
                                        </Field>
                                    )}
                                />
                            )}
                            <Controller
                                name="when"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>When</FieldLabel>
                                        <SkillTrack_SessionWhenPicker
                                            value={field.value}
                                            onChange={field.onChange}
                                            orgZone={orgZone}
                                            invalid={fieldState.invalid}
                                        />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />

                            <Controller
                                name="notes"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>Notes</FieldLabel>
                                        <Textarea {...field} placeholder="Session Notes" />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                        </FieldGroup>
                    </form>
                </DialogBody>
                <DialogFooter>
                    <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                    <MutationButton
                        type="submit"
                        form={formId}
                        status={mutation.status}
                        text={{
                            idle: "Create",
                            pending: "Creating...",
                            success: "Created",
                        }}
                    />
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

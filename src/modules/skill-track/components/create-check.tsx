/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { isToday, parseISO } from "date-fns";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useSuspenseQueries } from "@tanstack/react-query";

import { skillChecksEffects } from "@/client/skill-checks-effects";
import { DatePicker } from "@/components/controls/date-picker";
import { ObjectIcons } from "@/components/icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { DialogBoundary } from "@/components/ui/dialog-boundary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useActionHotkeys } from "@/hooks/use-action-hotkeys";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import type { Permissions } from "@/lib/permissions";
import type { OrganizationId } from "@/lib/schemas/organization";
import { PersonId } from "@/lib/schemas/person";
import { SkillId } from "@/lib/schemas/skill";
import {
    getEnabledSkillCheckResultOptions,
    SkillCheckId,
    SkillCheckResultValue,
} from "@/lib/schemas/skill-check";
import type { TeamId } from "@/lib/schemas/team";
import { SkillCheckResultIcon } from "@/modules/skill-track/components/result-icon";
import {
    useSkillTrackScope,
    type SkillTrackScope,
} from "@/modules/skill-track/lib/use-skill-track-scope";
import { trpc } from "@/trpc/client";

const CreateCheckSchema = z.object({
    assesseeId: PersonId.schema,
    skillId: SkillId.schema,
    result: SkillCheckResultValue.schema,
    /** Unset until the user picks a day, meaning today. */
    checkedAt: z.iso.datetime().optional(),
    notes: z.string(),
});

/**
 * What adding a check needs in a scope: creating it, and reading the Assessee picker's list
 * (the org's personnel, or in team scope the team's memberships).
 */
export function createCheckPermissions(scope: SkillTrackScope["scope"]): Permissions {
    return scope === "team"
        ? { skillCheck: ["create"], team: ["view"] }
        : { skillCheck: ["create"], person: ["view"] };
}

export function SkillTrack_CreateCheck_Dialog() {
    const [action, setAction] = useQueryState(
        "action",
        parseAsStringLiteral(["create-check"] as const),
    );
    const dialogOpen = action === "create-check";

    const skillTrackScope = useSkillTrackScope();
    const canCreateCheck = useHasPermission(createCheckPermissions(skillTrackScope.scope));
    useActionHotkeys([
        {
            verb: "create",
            run: () => void setAction("create-check", { history: "push" }),
            enabled: canCreateCheck,
            name: "Add check",
            category: "Checks",
        },
    ]);

    function handleOpenChange(open: boolean) {
        void setAction(open ? "create-check" : null, { history: open ? "push" : "replace" });
    }

    return (
        <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button variant="outline">
                    <ObjectIcons.Create />
                    <span className="sr-only sm:not-sr-only">Add Check</span>
                </Button>
            </DialogTrigger>
            <SkillTrack_CreateCheck_DialogContent onDone={() => handleOpenChange(false)} />
        </Dialog>
    );
}

/** The Add Skill Check dialog's content, locked to `assesseeId` when it's given. */
export function SkillTrack_CreateCheck_DialogContent({
    assesseeId,
    onDone,
}: {
    assesseeId?: PersonId;
    onDone: () => void;
}) {
    return (
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Add Skill Check</DialogTitle>
                <DialogDescription>
                    Record a single skill check outside of a session, such as an informal
                    observation or a historical result. It counts in reports straight away. You are
                    recorded as the assessor.
                </DialogDescription>
            </DialogHeader>
            <DialogBoundary>
                <CreateCheck_Body assesseeId={assesseeId} onDone={onDone} />
            </DialogBoundary>
        </DialogContent>
    );
}

/** The people a check can be recorded on, for the Assessee picker. */
type Assessee = { id: PersonId; name: string };

/**
 * The query for the assessees in scope. Org scope: anyone in the organisation's personnel. Team
 * scope: the team's people with an `Active` membership whose person isn't `Deleted`, the rule a
 * team session's assessees follow (`sessionTeamAssesseeIds`); the Checks page prefetches the
 * memberships. With `assesseeId`, only that person.
 */
function assesseeQueryOptions(
    organizationId: OrganizationId,
    teamId: TeamId | null,
    assesseeId?: PersonId,
) {
    if (assesseeId) {
        return trpc.personnel.getPerson.queryOptions(
            { organizationId, personId: assesseeId },
            { select: (person): Assessee[] => [person] },
        );
    }
    return teamId
        ? trpc.teams.listTeamMemberships.queryOptions(
              { organizationId, teamId },
              {
                  select: (memberships): Assessee[] =>
                      memberships
                          .filter(
                              (membership) =>
                                  membership.status === "Active" &&
                                  membership.person.status !== "Deleted",
                          )
                          .map((membership) => membership.person),
              },
          )
        : trpc.personnel.listPersonnel.queryOptions(
              { organizationId },
              { select: (personnel): Assessee[] => personnel },
          );
}

/** Picks the assessee query for the scope, then renders the form with it. */
function CreateCheck_Body({ assesseeId, onDone }: { assesseeId?: PersonId; onDone: () => void }) {
    const organization = useOrganization();
    const skillTrackScope = useSkillTrackScope();
    const teamId = skillTrackScope.scope === "team" ? skillTrackScope.team.id : null;
    return (
        <CreateCheck_Form
            assesseeQuery={assesseeQueryOptions(organization.id, teamId, assesseeId)}
            assesseeId={assesseeId}
            onDone={onDone}
        />
    );
}

function CreateCheck_Form({
    assesseeQuery,
    assesseeId,
    onDone,
}: {
    assesseeQuery: ReturnType<typeof assesseeQueryOptions>;
    assesseeId?: PersonId;
    onDone: () => void;
}) {
    const organization = useOrganization();

    // The assessor is always the current user's linked person — mirrors the session
    // check-taking flow, where the recorder can't stand in for someone else. All three load
    // together, rather than the assessees first.
    const [{ data: personSelf }, { data: skills }, { data: assessees }] = useSuspenseQueries({
        queries: [
            trpc.personnel.getPersonSelf.queryOptions({ organizationId: organization.id }),
            trpc.skillPackageSubscriptions.listAssessableSkills.queryOptions({
                organizationId: organization.id,
            }),
            assesseeQuery,
        ],
    });

    const personnelOptions = [...assessees]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((person) => ({ value: person.id, label: person.name }));

    const skillOptions = [...skills.skills]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((skill) => ({ value: skill.id, label: skill.name }));

    const resultOptions = getEnabledSkillCheckResultOptions(organization.settings);

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(CreateCheckSchema),
        defaultValues: {
            assesseeId,
            skillId: undefined,
            result: undefined,
            checkedAt: undefined,
            notes: "",
        },
    });

    const mutation = useMutation(
        trpc.skillChecks.createSkillCheck.mutationOptions({
            meta: { effects: skillChecksEffects.createSkillCheck },
            onError(error) {
                console.error("Failed to add skill check", error);
                toast.error(`Failed to add skill check: ${error.message}`);
            },
            onSuccess() {
                toast.success("Skill check added");
                onDone();
            },
        }),
    );

    // getPersonSelf returns null once loaded with no linked person.
    const hasNoLinkedPerson = personSelf === null;

    return (
        <>
            <DialogBody>
                {hasNoLinkedPerson ? (
                    <Alert variant="warning">
                        <AlertTitle>No linked person record</AlertTitle>
                        <AlertDescription>
                            Your account is not linked to a person record in this organisation.
                            Contact an administrator to link your account before recording skill
                            checks.
                        </AlertDescription>
                    </Alert>
                ) : (
                    <form
                        id={formId}
                        onSubmit={form.handleSubmit(
                            ({ checkedAt, ...formData }) => {
                                if (!personSelf) return;
                                mutation.mutate({
                                    organizationId: organization.id,
                                    skillCheckId: SkillCheckId.create(),
                                    sessionId: null,
                                    create: {
                                        ...formData,
                                        assessorId: personSelf.id,
                                        // Today keeps the current time; only an earlier day is
                                        // sent, as that day's local midnight.
                                        checkedAt:
                                            checkedAt && !isToday(parseISO(checkedAt))
                                                ? checkedAt
                                                : undefined,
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
                                name="assesseeId"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>Assessee</FieldLabel>
                                        <SearchableSelect
                                            value={field.value}
                                            onValueChange={(value) =>
                                                field.onChange((value as PersonId) || undefined)
                                            }
                                            options={personnelOptions}
                                            disabled={assesseeId !== undefined}
                                            placeholder="Select a person"
                                            searchPlaceholder="Search personnel..."
                                            emptyMessage="No personnel found."
                                            aria-invalid={fieldState.invalid}
                                        />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                            <Controller
                                name="skillId"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>Skill</FieldLabel>
                                        <SearchableSelect
                                            value={field.value}
                                            onValueChange={(value) =>
                                                field.onChange((value as SkillId) || undefined)
                                            }
                                            options={skillOptions}
                                            placeholder="Select a skill"
                                            searchPlaceholder="Search skills..."
                                            emptyMessage="No assessable skills found."
                                            aria-invalid={fieldState.invalid}
                                        />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                            <Controller
                                name="result"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>Result</FieldLabel>
                                        <Select
                                            value={field.value ?? ""}
                                            onValueChange={(value) =>
                                                field.onChange(
                                                    (value as SkillCheckResultValue) || undefined,
                                                )
                                            }
                                        >
                                            <SelectTrigger aria-invalid={fieldState.invalid}>
                                                <SelectValue placeholder="Select a result" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {resultOptions.map((option) => (
                                                    <SelectItem
                                                        key={option.value}
                                                        value={option.value}
                                                    >
                                                        <SkillCheckResultIcon
                                                            result={option.value}
                                                        />
                                                        {option.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                            <Controller
                                name="checkedAt"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel>Date checked</FieldLabel>
                                        <DatePicker
                                            // Shown as today until a day is picked, without
                                            // stamping the time the dialog opened into the form.
                                            value={field.value ?? new Date().toISOString()}
                                            onValueChange={(newValue) => field.onChange(newValue)}
                                            slotProps={{
                                                calendar: { disabled: { after: new Date() } },
                                            }}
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
                                        <Textarea {...field} placeholder="Notes" />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                        </FieldGroup>
                    </form>
                )}
            </DialogBody>
            <DialogFooter>
                <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                {!hasNoLinkedPerson && (
                    <MutationButton
                        type="submit"
                        form={formId}
                        disabled={!personSelf}
                        status={mutation.status}
                        text={{
                            idle: "Add Check",
                            pending: "Adding...",
                            success: "Added",
                        }}
                    />
                )}
            </DialogFooter>
        </>
    );
}

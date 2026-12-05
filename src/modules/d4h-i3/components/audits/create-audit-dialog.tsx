/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Suspense, useId } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useSuspenseQueries } from "@tanstack/react-query";

import { i3AuditsEffects } from "@/client/i3-audits-effects";
import { D4HTeamMemberSelect } from "@/components/controls/d4h-team-member-select";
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
import { DialogBoundary } from "@/components/ui/dialog-boundary";
import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldTitle,
} from "@/components/ui/field";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { useVisitKey } from "@/hooks/use-visit-key";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

import { D4HI3Module_AuditCampaign_D4HGate } from "../audit-campaigns/campaign-d4h-gate";

const formSchema = z.object({
    teamId: z.string({ error: "Pick a team." }).pipe(TeamId.schema),
    member: z.object(
        { id: z.number(), teamId: z.number(), name: z.string() },
        { error: "Pick a member." },
    ),
    bundleId: z.string({ error: "Pick a bundle." }).pipe(I3BundleId.schema),
});

/**
 * `?action=create` — self-triggered: the "New Audit" button lives here. Pick a team, one of its D4H
 * members and a bundle, then go to the new draft. Reads D4H with the caller's personal D4H token,
 * so without one the dialog says where to add it. With `teamId` (team scope) the team is fixed:
 * shown, not picked, and only if the token reaches it.
 */
export function D4HI3Module_CreateAudit_Dialog({ teamId }: { teamId?: TeamId }) {
    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["create"] as const));
    const dialogOpen = action === "create";
    const visit = useVisitKey();

    function handleOpenChange(open: boolean) {
        void setAction(open ? "create" : null, { history: open ? "push" : "replace" });
    }

    return (
        <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button variant="outline">
                    <ObjectIcons.Create /> <span className="sr-only md:not-sr-only">New Audit</span>
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>New Audit</DialogTitle>
                    <DialogDescription>
                        Fill in one member&rsquo;s audit yourself, outside a campaign.
                    </DialogDescription>
                </DialogHeader>
                <DialogBoundary>
                    <D4HI3Module_AuditCampaign_D4HGate>
                        <CreateAudit_Body key={visit} fixedTeamId={teamId} />
                    </D4HI3Module_AuditCampaign_D4HGate>
                </DialogBoundary>
            </DialogContent>
        </Dialog>
    );
}

/** Keyed on the visit, so a return to the page starts with a fresh mutation. */
function CreateAudit_Body({ fixedTeamId }: { fixedTeamId?: TeamId }) {
    const logger = useLogger("I3", "CreateAudit_Body");
    const organization = useOrganization();
    const router = useRouter();
    const scopedRoute = useScopedRoute();

    const [{ data: teams }, { data: bundles }] = useSuspenseQueries({
        queries: [
            trpc.i3AuditCampaigns.listTeams.queryOptions({ organizationId: organization.id }),
            trpc.i3AuditCampaigns.listBundles.queryOptions({ organizationId: organization.id }),
        ],
    });

    // The fixed team, when the token reaches it.
    const fixedTeam = fixedTeamId ? teams.find((team) => team.id === fixedTeamId) : undefined;
    const teamUnreachable = fixedTeamId !== undefined && fixedTeam === undefined;

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(formSchema),
        defaultValues: {
            teamId: fixedTeamId ? fixedTeam?.id : teams.length === 1 ? teams[0].id : undefined,
            bundleId: bundles.length === 1 ? bundles[0].id : undefined,
        },
    });

    const teamId = useWatch({ control: form.control, name: "teamId" });
    const team = teams.find((it) => it.id === teamId);

    const mutation = useMutation(
        trpc.i3Audits.startDraft.mutationOptions({
            meta: { effects: i3AuditsEffects.startDraft, navigates: true },
            onError(error) {
                logger.error("Failed to start the audit", error.message);
                toast.error(`Failed to start the audit: ${error.message}`);
            },
        }),
    );

    const handleSubmit = form.handleSubmit(
        ({ teamId, member, bundleId }) =>
            mutation.mutate(
                { organizationId: organization.id, teamId, bundleId, d4hMemberId: member.id },
                {
                    // Here, not on the mutation: an officer who has cancelled or left isn't taken to it.
                    onSuccess({ formInstanceId }) {
                        router.push(
                            scopedRoute(
                                {
                                    organization: "/orgs/[slug]/d4h-i3/audits/drafts/[instance_id]",
                                    team: "/teams/[slug]/d4h-i3/audits/drafts/[instance_id]",
                                },
                                { instance_id: formInstanceId },
                            ),
                        );
                    },
                },
            ),
        (fieldErrors) => {
            console.warn("Form validation errors:", fieldErrors);
        },
    );

    return (
        <>
            <DialogBody>
                <form id={formId} onSubmit={handleSubmit}>
                    <FieldGroup>
                        {fixedTeamId ? (
                            <Field>
                                <FieldTitle>Team</FieldTitle>
                                {fixedTeam ? (
                                    <p className="text-sm">{fixedTeam.name}</p>
                                ) : (
                                    <FieldError>
                                        Your D4H token doesn&rsquo;t reach this team&rsquo;s D4H
                                        team, so you can&rsquo;t audit its members.
                                    </FieldError>
                                )}
                            </Field>
                        ) : (
                            <Controller
                                name="teamId"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor={`${formId}-team`}>Team</FieldLabel>
                                        <Select
                                            value={field.value ?? ""}
                                            onValueChange={(value) => {
                                                // Radix fires "" when it resets inside a form; that isn't a choice.
                                                if (!value) return;
                                                field.onChange(value);
                                                // Any member picked was the other team's.
                                                form.resetField("member");
                                            }}
                                            disabled={teams.length === 0}
                                        >
                                            <SelectTrigger
                                                id={`${formId}-team`}
                                                aria-invalid={fieldState.invalid}
                                                className="w-full"
                                            >
                                                <SelectValue placeholder="Select a team" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {teams.map((it) => (
                                                    <SelectItem key={it.id} value={it.id}>
                                                        {it.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <FieldDescription>
                                            {teams.length === 0
                                                ? "No active team is linked to a D4H team your token reaches."
                                                : "Active teams linked to a D4H team your token reaches."}
                                        </FieldDescription>
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                        )}
                        {team && (
                            <Controller
                                name="member"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor={`${formId}-member`}>Member</FieldLabel>
                                        {/* Reads D4H's members: only this field waits for them. */}
                                        <Suspense fallback={<Skeleton className="h-8 w-full" />}>
                                            <D4HTeamMemberSelect
                                                id={`${formId}-member`}
                                                organizationId={organization.id}
                                                teamId={team.d4hTeamId}
                                                value={
                                                    field.value ?? {
                                                        id: 0,
                                                        teamId: team.d4hTeamId,
                                                        name: "",
                                                    }
                                                }
                                                onChange={field.onChange}
                                                placeholder="Select a member"
                                                aria-invalid={fieldState.invalid}
                                            />
                                        </Suspense>
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                        )}
                        <Controller
                            name="bundleId"
                            control={form.control}
                            render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor={`${formId}-bundle`}>Bundle</FieldLabel>
                                    <Select
                                        value={field.value ?? ""}
                                        onValueChange={(value) => {
                                            if (value) field.onChange(value);
                                        }}
                                        disabled={bundles.length === 0}
                                    >
                                        <SelectTrigger
                                            id={`${formId}-bundle`}
                                            aria-invalid={fieldState.invalid}
                                            className="w-full"
                                        >
                                            <SelectValue placeholder="Select a bundle" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {bundles.map((it) => (
                                                <SelectItem key={it.id} value={it.id}>
                                                    {it.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {bundles.length === 0 && (
                                        <FieldDescription>
                                            The organisation has no active I3 bundles.
                                        </FieldDescription>
                                    )}
                                    {fieldState.error && <FieldError errors={[fieldState.error]} />}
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
                    disabled={teams.length === 0 || teamUnreachable || bundles.length === 0}
                    text={{ idle: "Start audit", pending: "Starting", success: "Started" }}
                />
            </DialogFooter>
        </>
    );
}

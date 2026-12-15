/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { toast } from "sonner";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";

import { organizationsEffects } from "@/client/organizations-effects";
import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { Switch } from "@/components/ui/switch";
import { ObjectName } from "@/components/ui/typography";
import { useOrganization } from "@/hooks/use-organization";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { trpc, type RouterOutput } from "@/trpc/client";

const ROLE = "skills-assessor";

type Member = RouterOutput["organizations"]["listMembersForRoleGrant"][number];

/**
 * Every active member of the organization, with a switch to grant or revoke Skills Assessor —
 * the `roleGrant` surface for a Skills Admin, who can't reach the org-admin users pages. A member
 * who already holds a role covering Skills Assessor (e.g. Skills Admin), or for whom it is their
 * only role (revoking it would leave the membership empty), gets a note instead of a switch.
 */
export function SkillTrack_AssessorsList() {
    const organization = useOrganization();

    const { data: members } = useSuspenseQuery(
        trpc.organizations.listMembersForRoleGrant.queryOptions({
            organizationId: organization.id,
            role: ROLE,
        }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Assessors</Saratoga.Title>
            </Saratoga.Header>

            <Ranger.List
                id="skill-track-assessors"
                noun="members"
                records={members
                    .map((member) => ({ ...member, id: member.userId }))
                    .sort((a, b) => a.name.localeCompare(b.name))}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (member) => <span className="font-medium">{member.name}</span>,
                        search: (member) => member.name,
                        width: 2,
                    },
                    {
                        id: "email",
                        header: "Email",
                        cell: (member) => (
                            <span className="text-muted-foreground">{member.email}</span>
                        ),
                        search: (member) => member.email,
                        stacked: true,
                        width: 2,
                    },
                    {
                        id: "assessor",
                        header: OrganizationRole.displayNames[ROLE],
                        cell: (member) => <AssessorSwitch member={member} />,
                        pinned: true,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}

function AssessorSwitch({ member }: { member: Member }) {
    const organization = useOrganization();

    const grantMutation = useMutation(
        trpc.organizations.grantMemberRole.mutationOptions({
            meta: { effects: organizationsEffects.grantMemberRole },
            onError(error) {
                toast.error(`Failed to grant Skills Assessor: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        <ObjectName>{member.name}</ObjectName> is now a Skills Assessor.
                    </>,
                );
            },
        }),
    );
    const revokeMutation = useMutation(
        trpc.organizations.revokeMemberRole.mutationOptions({
            meta: { effects: organizationsEffects.revokeMemberRole },
            onError(error) {
                toast.error(`Failed to revoke Skills Assessor: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        <ObjectName>{member.name}</ObjectName> is no longer a Skills Assessor.
                    </>,
                );
            },
        }),
    );
    const isPending = grantMutation.isPending || revokeMutation.isPending;

    // A locked row shows why in place of the switch: the role covering it.
    if (member.coveredBy || member.isOnlyRole) {
        return (
            <span className="text-muted-foreground">
                {member.coveredBy
                    ? OrganizationRole.displayNames[member.coveredBy]
                    : "Their only role"}
            </span>
        );
    }

    return (
        <Switch
            aria-label={`${OrganizationRole.displayNames[ROLE]} for ${member.name}`}
            checked={member.holdsRole}
            // Not `disabled`, which would drop the keyboard's place in the list.
            aria-disabled={isPending}
            className="align-middle aria-disabled:opacity-50"
            onCheckedChange={(checked) => {
                if (isPending) return;
                const mutation = checked ? grantMutation : revokeMutation;
                mutation.mutate({
                    organizationId: organization.id,
                    userId: member.userId,
                    role: ROLE,
                });
            }}
        />
    );
}

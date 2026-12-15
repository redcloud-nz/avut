/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";

import { Std } from "@/components/blocks/std";
import { Protect } from "@/components/protect";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
} from "@/components/ui/empty";
import { useTeamSlug } from "@/hooks/use-team";
import { route } from "@/lib/routes";

/**
 * Shown by the team-scope D4H and D4H I3 layouts in place of their pages when the team has no
 * linked D4H team, and by the D4H Attendance Reminders layout. A UX state, not access control: the
 * procedures are the check. `description` says what the module needs the link for; it defaults
 * to the D4H pages' wording.
 */
export function TeamD4H_NotLinked({
    description = "Its D4H pages show the linked D4H team's members and equipment, so there's nothing to show here until the team is linked.",
}: {
    description?: string;
}) {
    const slug = useTeamSlug();

    return (
        <Std.ScrollContainer>
            <Empty>
                <EmptyHeader>
                    <EmptyTitle>This team isn&apos;t linked to a D4H team</EmptyTitle>
                    <EmptyDescription>{description}</EmptyDescription>
                </EmptyHeader>
                <Protect permissions={{ team: ["update"] }}>
                    <EmptyContent>
                        <Button variant="outline" asChild>
                            <Link href={route("/teams/[slug]/admin/team", { slug })}>
                                Link in Team Admin
                            </Link>
                        </Button>
                    </EmptyContent>
                </Protect>
            </Empty>
        </Std.ScrollContainer>
    );
}

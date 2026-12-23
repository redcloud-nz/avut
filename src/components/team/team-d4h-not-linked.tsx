/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";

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
 * Shown by a team-scope D4H or D4H I3 page's loader in place of its content when the team has no
 * linked D4H team. It renders inside the page's `Std.Page`, so the frame stays. A UX state, not
 * access control: the procedures are the check. `description` says what the module needs the
 * link for; it defaults to the D4H pages' wording.
 */
export function TeamD4H_NotLinked({
    description = "Its D4H pages show the linked D4H team's members and equipment, so there's nothing to show here until the team is linked.",
}: {
    description?: string;
}) {
    const slug = useTeamSlug();

    return (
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
    );
}

/** {@link TeamD4H_NotLinked} for the D4H Attendance Reminders pages. */
export function TeamD4HNag_NotLinked() {
    return (
        <TeamD4H_NotLinked description="Reminders go to the linked D4H team's members about its exercises, so they can't be set up until the team is linked." />
    );
}

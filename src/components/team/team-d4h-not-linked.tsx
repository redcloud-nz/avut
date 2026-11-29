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
 * linked D4H team. A UX state, not access control: the procedures are the check.
 */
export function TeamD4H_NotLinked() {
    const slug = useTeamSlug();

    return (
        <Std.ScrollContainer>
            <Empty>
                <EmptyHeader>
                    <EmptyTitle>This team isn&apos;t linked to a D4H team</EmptyTitle>
                    <EmptyDescription>
                        Its D4H pages show the linked D4H team&apos;s members and equipment, so
                        there&apos;s nothing to show here until the team is linked.
                    </EmptyDescription>
                </EmptyHeader>
                <Protect permissions={{ team: ["update"] }}>
                    <EmptyContent>
                        <Button variant="outline" asChild>
                            <Link href={route("/teams/[slug]/admin", { slug })}>Team Admin</Link>
                        </Button>
                    </EmptyContent>
                </Protect>
            </Empty>
        </Std.ScrollContainer>
    );
}

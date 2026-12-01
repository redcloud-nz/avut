/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";

import { ObjectIcons } from "@/components/icons";
import { Protect } from "@/components/protect";
import { Teams_Related_Section } from "@/components/teams/team-related-section";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { TeamData } from "@/lib/schemas/team";

/** Org admin's Related section for a team, with **Add** for a new member. */
export function AdminModule_TeamLinks_Card({ team }: { team: TeamData }) {
    const organization = useOrganization();

    const [, setAction] = useQueryState(
        "action",
        parseAsStringLiteral(["add-membership"] as const),
    );

    const params = { slug: organization.slug, team_id: team.id };

    return (
        <Teams_Related_Section
            teamId={team.id}
            membersHref={route("/orgs/[slug]/admin/teams/[team_id]/members", params)}
            usersHref={route("/orgs/[slug]/admin/teams/[team_id]/users", params)}
            action={
                team.status === "Active" && (
                    <Protect permissions={{ team: ["update"] }}>
                        <Button
                            variant="outline"
                            aria-label="Add person"
                            onClick={() => setAction("add-membership", { history: "push" })}
                        >
                            <ObjectIcons.Create />{" "}
                            <span className="sr-only md:not-sr-only">Add</span>
                        </Button>
                    </Protect>
                )
            }
        />
    );
}

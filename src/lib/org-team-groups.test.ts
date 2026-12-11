/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { groupTeamsByOrganization } from "./org-team-groups";
import type { Role } from "./permissions";
import { OrganizationId } from "./schemas/organization";
import { TeamId } from "./schemas/team";

const org = (name: string) => ({
    id: OrganizationId.create(),
    name,
    slug: name.toLowerCase(),
});
const team = (name: string) => ({
    id: TeamId.create(),
    name,
    slug: name.toLowerCase(),
});

const zulu = org("Zulu");
const alpha = org("Alpha");
const mike = org("Mike");

const membership = (organization: typeof zulu, roles: Role[]) => ({ roles, organization });

describe("groupTeamsByOrganization", () => {
    it("nests each grant under its org and orders orgs by name", () => {
        const groups = groupTeamsByOrganization(
            [membership(zulu, ["skills-reporter"]), membership(alpha, ["admin"])],
            [
                { organization: alpha, team: team("Rescue") },
                { organization: zulu, team: team("Alpine") },
                { organization: zulu, team: team("Swift") },
            ],
        );

        expect(groups.map((g) => g.organization.name)).toEqual(["Alpha", "Zulu"]);
        expect(groups[0].teams.map((t) => t.name)).toEqual(["Rescue"]);
        expect(groups[1].teams.map((t) => t.name)).toEqual(["Alpine", "Swift"]);
        expect(groups.every((g) => g.canOpen)).toBe(true);
    });

    it("keeps an org with no teams", () => {
        const [group] = groupTeamsByOrganization([membership(zulu, ["member"])], []);

        expect(group.teams).toEqual([]);
        expect(group.membership?.roles).toEqual(["member"]);
    });

    it("lists a grant in an org the caller isn't a member of, as an org they can't open", () => {
        const groups = groupTeamsByOrganization(
            [membership(zulu, ["member"])],
            [{ organization: mike, team: team("Medics") }],
        );

        expect(groups.map((g) => g.organization.name)).toEqual(["Mike", "Zulu"]);
        expect(groups[0]).toMatchObject({ membership: null, canOpen: false });
        expect(groups[0].teams.map((t) => t.name)).toEqual(["Medics"]);
    });

    it("marks an org whose roles lack organization view as not openable", () => {
        const [group] = groupTeamsByOrganization([membership(zulu, [])], []);

        expect(group.canOpen).toBe(false);
    });

    it("doesn't let a team-only role open the org (#528)", () => {
        const [group] = groupTeamsByOrganization(
            [membership(zulu, ["member", "skills-assessor", "i3-editor"])],
            [],
        );

        expect(group.canOpen).toBe(false);
    });
});

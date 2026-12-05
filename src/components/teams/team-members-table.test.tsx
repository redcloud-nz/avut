/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it, vi } from "vitest";

import { render, screen } from "@testing-library/react";

import { PersonId } from "@/lib/schemas/person";
import type { TeamData } from "@/lib/schemas/team";
import type { RecordStatus } from "@/lib/validation";

import { Teams_Members_Table, type Teams_MembershipRow } from "./team-members-table";

vi.mock("@/hooks/use-organization", () => ({ useOrganization: () => ({ id: "org" }) }));
vi.mock("@/components/blocks/table-pseudo-query", () => ({ TablePseudoQuery: () => null }));

function row(name: string, status: RecordStatus) {
    return {
        status: "Active",
        d4h: null,
        person: { id: PersonId.create(), name, email: `${name}@example.com`, status },
    } as Teams_MembershipRow;
}

describe("Teams_Members_Table", () => {
    it("leaves out archived and binned people", () => {
        render(
            <Teams_Members_Table
                team={{ id: "team", d4h: null } as unknown as TeamData}
                memberships={[row("Amy", "Active"), row("Ben", "Archived"), row("Cat", "Deleted")]}
                rowAction={() => null}
                linkPeople={false}
            />,
        );

        expect(screen.getByText("Amy")).toBeDefined();
        expect(screen.queryByText("Ben")).toBeNull();
        expect(screen.queryByText("Cat")).toBeNull();
    });
});

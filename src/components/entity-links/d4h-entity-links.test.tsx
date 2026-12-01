/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { render, screen } from "@testing-library/react";

import { D4HEquipmentBrandLink } from "./d4h-equipment-brand-link";
import { D4HEquipmentCategoryLink } from "./d4h-equipment-category-link";
import { D4HEquipmentItemLink } from "./d4h-equipment-item-link";
import { D4HEquipmentModelLink } from "./d4h-equipment-model-link";
import { D4HEquipmentTypeLink } from "./d4h-equipment-type-link";
import { D4HIssuedTypeLink } from "./d4h-issued-type-link";
import { D4HMemberLink } from "./d4h-member-link";
import { D4HTeamLink } from "./d4h-team-link";

/** The current team scope's team, or null for org scope. */
let currentTeam: { slug: string; d4h: { d4hTeamId: number } | null } | null = null;

vi.mock("@/hooks/use-organization", () => ({ useOrganization: () => ({ slug: "acme" }) }));
// vitest has no `PathnameContext`, so the scope comes from `currentTeam` rather than the URL.
vi.mock("@/hooks/use-current-scope", () => ({
    useCurrentScope: () =>
        currentTeam
            ? { scope: "team", slug: currentTeam.slug }
            : { scope: "organization", slug: "acme" },
}));
vi.mock("@/hooks/use-team", () => ({
    useOptionalTeam: () => currentTeam,
    useOptionalTeamSlug: () => currentTeam?.slug ?? null,
}));

/** Team scope for the team `rescue`, linked to D4H team 7. */
function inTeamScope() {
    currentTeam = { slug: "rescue", d4h: { d4hTeamId: 7 } };
}

afterEach(() => {
    currentTeam = null;
});

describe("D4HTeamLink", () => {
    const team = { id: 7, resourceType: "Team", title: "Rescue Team" } as const;

    it("renders plain text in org scope", () => {
        const { container } = render(<D4HTeamLink team={team} />);

        expect(container).toHaveTextContent("Rescue Team");
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("links to the team's D4H page in its own team scope", () => {
        inTeamScope();
        render(<D4HTeamLink team={team} />);

        expect(screen.getByRole("link", { name: "Rescue Team" })).toHaveAttribute(
            "href",
            "/teams/rescue/d4h",
        );
    });

    it("renders plain text for another team's D4H team", () => {
        inTeamScope();
        render(<D4HTeamLink team={{ ...team, id: 8 }} />);

        expect(screen.queryByRole("link")).toBeNull();
    });
});

describe("D4HMemberLink", () => {
    it("renders the name as plain text in org scope", () => {
        const { container } = render(
            <D4HMemberLink member={{ id: 42, name: "Jo Bloggs", owner: { id: 7 } }} />,
        );

        expect(container).toHaveTextContent("Jo Bloggs");
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("links a member of the team's D4H team to its team-scope page", () => {
        inTeamScope();
        render(<D4HMemberLink member={{ id: 42, name: "Jo Bloggs", owner: { id: 7 } }} />);

        expect(screen.getByRole("link", { name: "Jo Bloggs" })).toHaveAttribute(
            "href",
            "/teams/rescue/d4h/members/42",
        );
    });

    it("renders plain text for a member of another team", () => {
        inTeamScope();
        const { container } = render(
            <D4HMemberLink member={{ id: 42, name: "Jo Bloggs", owner: { id: 8 } }} />,
        );

        expect(container).toHaveTextContent("Jo Bloggs");
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("renders plain Member #<id> with no link when the name is null", () => {
        inTeamScope();
        const { container } = render(
            <D4HMemberLink member={{ id: 42, name: null, owner: { id: 7 } }} />,
        );

        expect(container).toHaveTextContent("Member #42");
        expect(screen.queryByRole("link")).toBeNull();
    });
});

type CatalogueOwner = { resourceType: "Team" | "Organisation"; id: number; title: string };

const teamOwner = (id: number): CatalogueOwner => ({ resourceType: "Team", id, title: "Team" });
const orgOwner: CatalogueOwner = { resourceType: "Organisation", id: 1, title: "Org" };

describe.each([
    {
        name: "D4HEquipmentCategoryLink",
        make: (owner?: CatalogueOwner) => (
            <D4HEquipmentCategoryLink category={{ id: 9, title: "Vector", owner }} />
        ),
        segment: "categories",
    },
    {
        name: "D4HEquipmentTypeLink",
        make: (owner?: CatalogueOwner) => (
            <D4HEquipmentTypeLink type={{ id: 9, title: "Vector", owner }} />
        ),
        segment: "types",
    },
    {
        name: "D4HEquipmentBrandLink",
        make: (owner?: CatalogueOwner) => (
            <D4HEquipmentBrandLink brand={{ id: 9, title: "Vector", owner }} />
        ),
        segment: "brands",
    },
    {
        name: "D4HEquipmentModelLink",
        make: (owner?: CatalogueOwner) => (
            <D4HEquipmentModelLink model={{ id: 9, title: "Vector", owner }} />
        ),
        segment: "models",
    },
])("$name", ({ make, segment }) => {
    it("links to the org page in org scope", () => {
        render(make());

        expect(screen.getByRole("link", { name: "Vector" })).toHaveAttribute(
            "href",
            `/orgs/acme/d4h/${segment}/9`,
        );
    });

    it.each([
        ["no known owner", undefined],
        ["the organisation", orgOwner],
        ["the linked D4H team", teamOwner(7)],
    ])("links to the team page in team scope for a record owned by %s", (_, owner) => {
        inTeamScope();
        render(make(owner));

        expect(screen.getByRole("link", { name: "Vector" })).toHaveAttribute(
            "href",
            `/teams/rescue/d4h/${segment}/9`,
        );
    });

    it("links to the org page in team scope for a record another D4H team owns", () => {
        inTeamScope();
        render(make(teamOwner(8)));

        expect(screen.getByRole("link", { name: "Vector" })).toHaveAttribute(
            "href",
            `/orgs/acme/d4h/${segment}/9`,
        );
    });
});

describe("D4HIssuedTypeLink", () => {
    it("renders plain text in org scope", () => {
        const { container } = render(<D4HIssuedTypeLink type={{ id: 12, title: "Helmet" }} />);

        expect(container).toHaveTextContent("Helmet");
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("links to the type's issued items in team scope", () => {
        inTeamScope();
        render(<D4HIssuedTypeLink type={{ id: 12, title: "Helmet" }} />);

        expect(screen.getByRole("link", { name: "Helmet" })).toHaveAttribute(
            "href",
            "/teams/rescue/d4h-i3/issued-types/12",
        );
    });

    it("renders plain text in a team with no D4H link", () => {
        currentTeam = { slug: "rescue", d4h: null };
        render(<D4HIssuedTypeLink type={{ id: 12, title: "Helmet" }} />);

        expect(screen.queryByRole("link")).toBeNull();
    });
});

describe("D4HEquipmentItemLink", () => {
    it("renders # + the ref as plain text in org scope", () => {
        const { container } = render(
            <D4HEquipmentItemLink item={{ id: 100, ref: "P5-1234", owner: { id: 7 } }} />,
        );

        expect(container).toHaveTextContent(/^#\s?P5-1234$/);
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("links to the team item page in its own team scope", () => {
        inTeamScope();
        render(<D4HEquipmentItemLink item={{ id: 100, ref: "P5-1234", owner: { id: 7 } }} />);

        expect(screen.getByRole("link", { name: /^#\s?P5-1234$/ })).toHaveAttribute(
            "href",
            "/teams/rescue/d4h/items/100",
        );
    });

    it("links to the member-scoped page when given a member of the item's team", () => {
        inTeamScope();
        render(
            <D4HEquipmentItemLink
                item={{ id: 100, ref: "P5-1234", owner: { id: 7 } }}
                member={{ id: 42, owner: { id: 7 } }}
            />,
        );

        expect(screen.getByRole("link")).toHaveAttribute(
            "href",
            "/teams/rescue/d4h/members/42/items/100",
        );
    });

    it("keeps the team item page when the member is in another team", () => {
        inTeamScope();
        render(
            <D4HEquipmentItemLink
                item={{ id: 100, ref: "P5-1234", owner: { id: 7 } }}
                member={{ id: 42, owner: { id: 8 } }}
            />,
        );

        expect(screen.getByRole("link")).toHaveAttribute("href", "/teams/rescue/d4h/items/100");
    });

    it("renders plain text for another team's item", () => {
        inTeamScope();
        render(<D4HEquipmentItemLink item={{ id: 100, ref: "P5-1234", owner: { id: 8 } }} />);

        expect(screen.queryByRole("link")).toBeNull();
    });

    it("renders the label when given", () => {
        inTeamScope();
        render(
            <D4HEquipmentItemLink
                item={{ id: 100, ref: "", owner: { id: 7 } }}
                label="#1234 Helmet"
            />,
        );

        expect(screen.getByRole("link", { name: "#1234 Helmet" })).toHaveAttribute(
            "href",
            "/teams/rescue/d4h/items/100",
        );
    });
});

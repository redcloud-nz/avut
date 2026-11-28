/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h/members
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Members" };

// Placeholder: the team's D4H members list replaces this.
export default function Team_D4H_Members_Page() {
    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="Members" />
        </Std.ScrollContainer>
    );
}

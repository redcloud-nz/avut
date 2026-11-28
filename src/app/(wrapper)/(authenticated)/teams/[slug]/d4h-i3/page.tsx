/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "D4H I3" };

// Placeholder: the I3 index (links to Issued Types and Bundles) replaces this.
export default function Team_D4HI3_Page() {
    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="D4H I3" />
        </Std.ScrollContainer>
    );
}

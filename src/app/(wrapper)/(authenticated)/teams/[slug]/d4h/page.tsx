/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "D4H" };

// Placeholder: the team's D4H overview replaces this.
export default function Team_D4H_Page() {
    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="D4H" />
        </Std.ScrollContainer>
    );
}

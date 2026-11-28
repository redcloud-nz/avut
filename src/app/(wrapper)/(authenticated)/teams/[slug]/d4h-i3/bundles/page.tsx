/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/bundles
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Bundles ${TITLE_SEPARATOR} D4H I3` };

// Placeholder: the team's bundles list replaces this.
export default function Team_D4HI3_Bundles_Page() {
    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="Bundles" />
        </Std.ScrollContainer>
    );
}

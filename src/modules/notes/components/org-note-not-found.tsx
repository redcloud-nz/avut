/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { NoteGone_Placeholder } from "@/components/notes/note-gone-boundary";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";

/** The notes route's not-found: a missing org note, said in the detail pane. */
export function OrgNote_NotFound() {
    const organization = useOrganization();

    return (
        <NoteGone_Placeholder
            listHref={route("/orgs/[slug]/notes", { slug: organization.slug })}
            message="This note doesn't exist or was deleted."
        />
    );
}

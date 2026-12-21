/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes/[note_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";

import { TITLE_SEPARATOR } from "@/lib/constants";
import { OrganizationNoteId } from "@/lib/schemas/organization-note";
import { OrgNote_Content } from "@/modules/notes/components/org-note-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/notes/[note_id]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, note_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "notes"))) return {};
    const noteId = OrganizationNoteId.parse(note_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const note = await fetchQuery(
        trpc.organizationNotes.getNote.queryOptions({ organizationId: organization.id, noteId }),
    );

    return { title: `${note.title} ${TITLE_SEPARATOR} Notes` };
}

/**
 * The detail pane's content. No `Std.Page`: the notes layout's `Hermes.Detail` is the page.
 *
 * No `<Suspense>` and no `instant`, unlike other record pages: a fallback here would be what the
 * Hermes crossfade fades to. Without one, switching notes holds the old note until this one is
 * ready (see `hermes.tsx`); a hard load gets the notes layout's skeleton.
 *
 * Renders in parallel with the notes layout, whose gate can't stop it, so it checks the module
 * itself and loads nothing when it's off (the layout's gate shows the error). `listNotes`, which
 * the content reads for the author's name, is the layout's prefetch. A missing note reaches the
 * notes `not-found.tsx`, in the detail pane.
 */
export default async function Notes_Note_Page(props: Props) {
    const { slug, note_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "notes"))) return null;
    const noteId = OrganizationNoteId.parse(note_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.organizationNotes.getNote.queryOptions({ organizationId: organization.id, noteId }),
    );

    return (
        <HydrateClient>
            <OrgNote_Content noteId={noteId} />
        </HydrateClient>
    );
}

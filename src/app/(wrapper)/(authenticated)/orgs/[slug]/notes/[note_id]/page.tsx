/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes/[note_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { NoteDetail_Skeleton } from "@/components/notes/notes-skeleton";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { OrganizationNoteId } from "@/lib/schemas/organization-note";
import { OrgNote_Content } from "@/modules/notes/components/org-note-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/notes/[note_id]">;

export const instant = true;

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

/** The detail pane's frame. No `Std.Page`: the notes layout's `Hermes.Detail` is the page. */
export default function Notes_Note_Page(props: Props) {
    return (
        <Suspense fallback={<NoteDetail_Skeleton />}>
            <NoteLoader params={props.params} />
        </Suspense>
    );
}

/**
 * Renders in parallel with the notes layout, whose gate can't stop it, so it checks the module
 * itself and loads nothing when it's off (the layout's gate shows the error). `listNotes`, which
 * the content reads for the author's name, is the layout's prefetch.
 */
async function NoteLoader({ params }: Pick<Props, "params">) {
    const { slug, note_id } = await params;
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

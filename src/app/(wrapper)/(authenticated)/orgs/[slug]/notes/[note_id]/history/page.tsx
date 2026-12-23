/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes/[note_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";

import { TITLE_SEPARATOR } from "@/lib/constants";
import { OrganizationNoteId } from "@/lib/schemas/organization-note";
import { OrgNoteHistory_Content } from "@/modules/notes/components/org-note-history-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/notes/[note_id]/history">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, note_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "notes"))) return {};
    const noteId = OrganizationNoteId.parse(note_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const note = await fetchQuery(
        trpc.organizationNotes.getNote.queryOptions({ organizationId: organization.id, noteId }),
    );

    return { title: `${note.title} History ${TITLE_SEPARATOR} Notes` };
}

/**
 * The detail pane's content. No `Std.Page`: the notes layout's `Hermes.Detail` is the page.
 *
 * No `<Suspense>` and no `instant`, for the Hermes crossfade, as in `[note_id]/page.tsx` (see
 * `hermes.tsx`). Checks the module itself and loads nothing when it's off, as that page does.
 */
export default async function Notes_NoteHistory_Page(props: Props) {
    const { slug, note_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "notes"))) return null;
    const noteId = OrganizationNoteId.parse(note_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.organizationNotes.getNote.queryOptions({ organizationId: organization.id, noteId }),
    );
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listObjectHistory.infiniteQueryOptions(
            {
                organizationId: organization.id,
                objectType: "OrganizationNote",
                objectId: noteId,
            },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <OrgNoteHistory_Content noteId={noteId} />
        </HydrateClient>
    );
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/notes/[note_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";

import { TITLE_SEPARATOR } from "@/lib/constants";
import { UserNoteId } from "@/lib/schemas/user-note";
import { UserNoteHistory_Content } from "@/modules/user-notes/components/user-note-history-content";
import { resolveUserModuleFlags } from "@/server/module-flags";
import { requireSession } from "@/server/session";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<"/user/notes/[note_id]/history">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { note_id } = await props.params;
    await requireSession();
    if (!(await resolveUserModuleFlags())["user-notes"]) return {};
    const noteId = UserNoteId.parse(note_id) ?? notFound();

    const note = await fetchQuery(trpc.userNotes.getNote.queryOptions({ noteId }));

    return { title: `${note.title} History ${TITLE_SEPARATOR} Notes` };
}

/**
 * The detail pane's content. No `Std.Page`: the notes layout's `Hermes.Detail` is the page.
 *
 * No `<Suspense>` and no `instant`, for the Hermes crossfade, as in `[note_id]/page.tsx` (see
 * `hermes.tsx`). Checks the flag itself and loads nothing when it's off, as that page does.
 */
export default async function UserNotes_NoteHistory_Page(props: Props) {
    const { note_id } = await props.params;
    await requireSession();
    if (!(await resolveUserModuleFlags())["user-notes"]) return null;
    const noteId = UserNoteId.parse(note_id) ?? notFound();

    await fetchQuery(trpc.userNotes.getNote.queryOptions({ noteId }));
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listOwnObjectHistory.infiniteQueryOptions(
            { objectType: "UserNote", objectId: noteId },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <UserNoteHistory_Content noteId={noteId} />
        </HydrateClient>
    );
}

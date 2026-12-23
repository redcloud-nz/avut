/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/notes/[note_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";

import { TITLE_SEPARATOR } from "@/lib/constants";
import { UserNoteId } from "@/lib/schemas/user-note";
import { UserNote_Content } from "@/modules/user-notes/components/user-note-content";
import { resolveUserModuleFlags } from "@/server/module-flags";
import { requireSession } from "@/server/session";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/user/notes/[note_id]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { note_id } = await props.params;
    await requireSession();
    if (!(await resolveUserModuleFlags())["user-notes"]) return {};
    const noteId = UserNoteId.parse(note_id) ?? notFound();

    const note = await fetchQuery(trpc.userNotes.getNote.queryOptions({ noteId }));

    return { title: `${note.title} ${TITLE_SEPARATOR} Notes` };
}

/**
 * The detail pane's content. No `Std.Page`: the notes layout's `Hermes.Detail` is the page.
 *
 * No `<Suspense>` and no `instant`, unlike other record pages: a fallback here would be what the
 * Hermes crossfade fades to. Without one, switching notes holds the old note until this one is
 * ready (see `hermes.tsx`); a hard load gets the notes layout's skeleton.
 *
 * Renders in parallel with the notes layout, whose check can't stop it, so it checks the flag
 * itself (in sequence, for the reason given in the layout) and loads nothing when it's off (the
 * layout's `notFound()` shows the 404). `listNotes` is the layout's prefetch. A missing note
 * reaches the notes `not-found.tsx`, in the detail pane.
 */
export default async function UserNotes_Note_Page(props: Props) {
    const { note_id } = await props.params;
    await requireSession();
    if (!(await resolveUserModuleFlags())["user-notes"]) return null;
    const noteId = UserNoteId.parse(note_id) ?? notFound();

    await fetchQuery(trpc.userNotes.getNote.queryOptions({ noteId }));

    return (
        <HydrateClient>
            <UserNote_Content noteId={noteId} />
        </HydrateClient>
    );
}

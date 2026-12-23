/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/notes
 */

import { NoteGone_Placeholder } from "@/components/notes/note-gone-boundary";

/**
 * Catches `notFound()` from the note and note-history pages (a malformed id, or `fetchQuery`
 * mapping `getNote`'s NOT_FOUND). Next renders this segment's not-found boundary inside the notes
 * layout, around its `children`, so the message lands in `Hermes.Detail` with the list still
 * beside it, as `NoteGoneBoundary` shows a note deleted on the client. Without it, the user
 * scope's `not-found.tsx` would replace the whole notes layout.
 */
export default function UserNotes_NotFound() {
    return (
        <NoteGone_Placeholder
            listHref="/user/notes"
            message="This note doesn't exist or was deleted."
        />
    );
}

/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes
 */

import { OrgNote_NotFound } from "@/modules/notes/components/org-note-not-found";

/**
 * Catches `notFound()` from the note and note-history pages (a malformed id, or `fetchQuery`
 * mapping `getNote`'s NOT_FOUND). Next renders this segment's not-found boundary inside the notes
 * layout, around its `children`, so the message lands in `Hermes.Detail` with the list still
 * beside it, as `NoteGoneBoundary` shows a note deleted on the client. Without it, the org's
 * `not-found.tsx` would replace the whole notes layout.
 */
export default function Notes_NotFound() {
    return <OrgNote_NotFound />;
}

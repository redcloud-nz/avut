/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/notes
 */

import { notFound } from "next/navigation";

import { Hermes } from "@/components/blocks/hermes";
import { UserNotes_List } from "@/modules/user-notes/components/user-notes-list";
import { resolveUserModuleFlags } from "@/server/module-flags";
import { requireSession } from "@/server/session";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export default async function UserNotes_Layout(props: LayoutProps<"/user/notes">) {
    // Personal notes share the `notes-module` flag with org notes. Both calls are cached per
    // request, shared with the authenticated layout's session gate and the user layout's sidebar
    // menu. Sequential: flag evaluation uses `Math.random()`, which prerendering rejects until the
    // session read has made the render dynamic.
    await requireSession();
    const userModuleFlags = await resolveUserModuleFlags();

    if (!userModuleFlags["user-notes"]) notFound();

    prefetch(trpc.userNotes.listNotes.queryOptions());

    return (
        <HydrateClient>
            <Hermes.Root>
                <Hermes.List>
                    <UserNotes_List />
                </Hermes.List>
                <Hermes.Detail>{props.children}</Hermes.Detail>
            </Hermes.Root>
        </HydrateClient>
    );
}

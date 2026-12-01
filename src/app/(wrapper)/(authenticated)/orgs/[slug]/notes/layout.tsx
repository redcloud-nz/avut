/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes
 */

import { Hermes } from "@/components/blocks/hermes";
import { Notes_ModuleGate } from "@/modules/notes/components/notes-module-gate";
import { OrgNotes_List } from "@/modules/notes/components/org-notes-list";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export default async function Notes_Layout(props: LayoutProps<"/orgs/[slug]/notes">) {
    const { slug } = await props.params;
    const { organization } = await requireOrganization(slug);

    // Checked here as well as in `Notes_ModuleGate`, so nothing is prefetched (and dehydrated into
    // the page) for an org that can't use the module.
    if (await isOrganizationModuleUsable(slug, "notes")) {
        prefetch(
            trpc.organizationNotes.listNotes.queryOptions({ organizationId: organization.id }),
        );
    }

    // The gate still wraps the page, unlike the admin, D4H, I3 and Skill Package Builder gates
    // (which render beside it): this layout awaits `requireOrganization` anyway, so the page waits
    // for the org regardless. Both convert in step 3 of the static-frames rollout (#552).
    return (
        <Notes_ModuleGate>
            <HydrateClient>
                <Hermes.Root>
                    <Hermes.List>
                        <OrgNotes_List />
                    </Hermes.List>
                    <Hermes.Detail>{props.children}</Hermes.Detail>
                </Hermes.Root>
            </HydrateClient>
        </Notes_ModuleGate>
    );
}

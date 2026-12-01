/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it, vi } from "vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";

import type { ModuleFlagState } from "@/lib/module-flags";
import type { OrganizationModuleId } from "@/lib/modules";
import { OrganizationData, OrganizationId } from "@/lib/schemas/organization";
import { OrganizationSettings } from "@/lib/schemas/organization-settings";

import {
    OrganizationClient,
    OrganizationProvider,
    type OrganizationContextData,
} from "./use-organization";

vi.mock("@/trpc/client", () => {
    const procedure = (name: string) => ({
        queryOptions: (input: { organizationId: string }) => ({
            queryKey: [name, input.organizationId],
        }),
    });
    return {
        trpc: {
            organizations: {
                getOrganization: procedure("organization"),
                getMyRoles: procedure("roles"),
            },
            settings: { getOrganizationSettings: procedure("settings") },
        },
    };
});

const ALL_ON: ModuleFlagState = {
    "org-admin": true,
    d4h: true,
    forms: true,
    "d4h-i3": true,
    "d4h-nag": true,
    notes: true,
    "skill-track": true,
    "skill-package-builder": true,
};

function makeClient(opts: {
    moduleFlags?: Partial<ModuleFlagState>;
    enabled?: Partial<Record<OrganizationModuleId, boolean>>;
}) {
    const organization = OrganizationData.schema.parse({
        id: OrganizationId.create(),
        name: "Test Organization",
        slug: "test-org",
        createdAt: new Date().toISOString(),
        logo: null,
    });

    const settings = OrganizationSettings.default();
    for (const [id, value] of Object.entries(opts.enabled ?? {})) {
        (settings.modules as Record<string, { enabled: boolean }>)[id].enabled = value;
    }

    return new OrganizationClient(organization, settings, [], { ...ALL_ON, ...opts.moduleFlags });
}

describe("OrganizationClient.isModuleEnabled", () => {
    it("requires both the flag and the org setting for a flag-gated module", () => {
        expect(makeClient({}).isModuleEnabled("d4h-i3")).toBe(false); // setting defaults off

        expect(
            makeClient({ enabled: { d4h: true, "d4h-i3": true } }).isModuleEnabled("d4h-i3"),
        ).toBe(true);

        expect(
            makeClient({
                moduleFlags: { "d4h-i3": false },
                enabled: { d4h: true, "d4h-i3": true },
            }).isModuleEnabled("d4h-i3"),
        ).toBe(false);

        expect(makeClient({ moduleFlags: { "d4h-i3": false } }).isModuleEnabled("d4h-i3")).toBe(
            false,
        );
    });

    it("keeps D4H I3 off while the D4H module it requires is off", () => {
        expect(makeClient({ enabled: { "d4h-i3": true } }).isModuleEnabled("d4h-i3")).toBe(false);
    });

    it("treats a module without a flag as governed by its setting alone", () => {
        expect(
            makeClient({ enabled: { "skill-track": true } }).isModuleEnabled("skill-track"),
        ).toBe(true);
        expect(makeClient({}).isModuleEnabled("skill-track")).toBe(false);
    });

    it("keeps always-on org-admin enabled regardless of settings", () => {
        expect(makeClient({}).isModuleEnabled("org-admin")).toBe(true);
    });

    it("blocks even always-on org-admin when its flag is off", () => {
        expect(
            makeClient({ moduleFlags: { "org-admin": false } }).isModuleEnabled("org-admin"),
        ).toBe(false);
    });
});

function orgContext(id: string, name: string): OrganizationContextData {
    return {
        organization: { id, name } as unknown as OrganizationContextData["organization"],
        settings: { name } as unknown as OrganizationContextData["settings"],
        roles: [name] as unknown as OrganizationContextData["roles"],
        moduleFlags: ALL_ON,
    };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
}

function setup(first: Promise<OrganizationContextData>) {
    const queryClient = new QueryClient();
    const tree = (context: Promise<OrganizationContextData>) => (
        <QueryClientProvider client={queryClient}>
            <OrganizationProvider context={context}>{null}</OrganizationProvider>
        </QueryClientProvider>
    );
    const { rerender } = render(tree(first));
    return {
        queryClient,
        rerender: (next: Promise<OrganizationContextData>) => rerender(tree(next)),
    };
}

describe("OrganizationProvider", () => {
    it("leaves the first promise to the readers' initialData", async () => {
        const { queryClient } = setup(Promise.resolve(orgContext("org-1", "Acme")));
        await act(async () => {});

        expect(queryClient.getQueryData(["organization", "org-1"])).toBeUndefined();
    });

    it("applies a new promise, as a router.refresh() brings, to the org's three keys", async () => {
        const { queryClient, rerender } = setup(Promise.resolve(orgContext("org-1", "Acme")));

        rerender(Promise.resolve(orgContext("org-1", "Acme Renamed")));

        const next = orgContext("org-1", "Acme Renamed");
        await waitFor(() =>
            expect(queryClient.getQueryData(["organization", "org-1"])).toEqual(next.organization),
        );
        expect(queryClient.getQueryData(["settings", "org-1"])).toEqual(next.settings);
        expect(queryClient.getQueryData(["roles", "org-1"])).toEqual(next.roles);
    });

    it("ignores a promise superseded before it resolves", async () => {
        const { queryClient, rerender } = setup(Promise.resolve(orgContext("org-1", "Acme")));

        const stale = deferred<OrganizationContextData>();
        rerender(stale.promise);
        rerender(Promise.resolve(orgContext("org-1", "Fresh")));
        await waitFor(() =>
            expect(queryClient.getQueryData(["settings", "org-1"])).toEqual(
                orgContext("org-1", "Fresh").settings,
            ),
        );

        await act(async () => stale.resolve(orgContext("org-1", "Stale")));

        expect(queryClient.getQueryData(["settings", "org-1"])).toEqual(
            orgContext("org-1", "Fresh").settings,
        );
    });

    it("ignores a rejected promise", async () => {
        const { queryClient, rerender } = setup(Promise.resolve(orgContext("org-1", "Acme")));

        rerender(Promise.reject(new Error("not found")));
        await act(async () => {});

        expect(queryClient.getQueryData(["organization", "org-1"])).toBeUndefined();
    });
});

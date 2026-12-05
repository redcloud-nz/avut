/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { ReactNode } from "react";
import { toast as sonner } from "sonner";
import superjson from "superjson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dehydrate, HydrationBoundary, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { FormInstanceId } from "@/lib/schemas/form-instance";
import { I3AuditCampaignId, I3AuditRequestId, I3AuditSessionId } from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { trpc, type RouterOutput } from "@/trpc/client";
import { makeQueryClient } from "@/trpc/query-client";

import { D4HI3Module_AuditCampaign_RequestAudit_Content } from "../audit-campaigns/request-audit-content";

import { D4HI3Module_DraftAudit_Content } from "./draft-audit-content";

const T = vi.hoisted(() => ({ organization: { id: "" }, user: { id: "", name: "Olive Officer" } }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/use-organization", () => ({ useOrganization: () => T.organization }));
vi.mock("@/hooks/use-current-user", () => ({ useCurrentUser: () => T.user }));
vi.mock("@/hooks/use-scoped-route", () => ({ useScopedRoute: () => () => "/" }));

const organizationId = OrganizationId.create();
const formInstanceId = FormInstanceId.create();
const requestId = I3AuditRequestId.create();
const userId = UserId.create();
T.organization.id = organizationId;
T.user.id = userId;

const form = {
    memberName: "Mia Member",
    templates: [],
    heldItems: [],
    answers: { held: {}, missing: {}, extras: [], comments: "first load" },
    version: { savedAt: new Date("2026-12-01T09:00:00Z"), save: null },
};

const requestFormKey = trpc.i3AuditCampaigns.getRequestForm.queryKey({ organizationId, requestId });
const requestForm: RouterOutput["i3AuditCampaigns"]["getRequestForm"] = {
    ...form,
    campaign: {
        id: I3AuditCampaignId.create(),
        name: "Campaign",
        status: "Active",
        auditor: "Officer",
        sentAt: new Date(),
        teamId: TeamId.create(),
        d4hTeamName: "Team",
    },
    withdrawnAt: null,
    bundleName: "Bundle",
    formStatus: "Draft",
    officer: { id: userId, name: T.user.name },
    hasLiveLink: false,
    audit: null,
};

const draftKey = trpc.i3Audits.getDraft.queryKey({ organizationId, formInstanceId });
const draft: RouterOutput["i3Audits"]["getDraft"] = {
    ...form,
    id: formInstanceId,
    team: { id: TeamId.create(), name: "Team" },
    bundle: { id: I3BundleId.create(), name: "Bundle" },
    createdAt: new Date(),
    d4hTeamName: "Team",
};

const comments = () => screen.getByLabelText("Other comments");
const edit = (value: string) => fireEvent.change(comments(), { target: { value } });

beforeEach(() => {
    vi.useFakeTimers();
    // A call is sent, and never answered.
    vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise(() => {})),
    );
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

/**
 * Back to a page Next no longer keeps mounted renders its stored payload again, with no new request.
 */
describe("returning to an officer's audit form with Back", () => {
    async function expectAnswersKept(
        fillServerCache: (server: ReturnType<typeof makeQueryClient>) => void,
        content: ReactNode,
    ) {
        const server = makeQueryClient();
        fillServerCache(server);
        const payload = dehydrate(server);
        const client = makeQueryClient();
        const visit = () =>
            render(
                <QueryClientProvider client={client}>
                    <HydrationBoundary state={payload}>{content}</HydrationBoundary>
                </QueryClientProvider>,
            );

        const { unmount } = visit();
        expect(comments()).toHaveValue("first load");
        edit("entered since");
        await act(() => vi.advanceTimersByTimeAsync(3000));
        unmount();

        // Longer than React Query keeps an unused query by default.
        await act(() => vi.advanceTimersByTimeAsync(6 * 60 * 1000));

        visit();
        expect(comments()).toHaveValue("entered since");
    }

    it("keeps a campaign member's answers", async () => {
        await expectAnswersKept(
            (server) => server.setQueryData(requestFormKey, requestForm),
            <D4HI3Module_AuditCampaign_RequestAudit_Content requestId={requestId} />,
        );
    });

    it("keeps a standalone draft's answers", async () => {
        await expectAnswersKept(
            (server) => server.setQueryData(draftKey, draft),
            <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />,
        );
    });
});

describe.each([
    {
        kind: "a campaign member's audit",
        key: requestFormKey,
        data: requestForm,
        query: "i3AuditCampaigns.getRequestForm",
        content: <D4HI3Module_AuditCampaign_RequestAudit_Content requestId={requestId} />,
    },
    {
        kind: "a standalone draft",
        key: draftKey,
        data: draft,
        query: "i3Audits.getDraft",
        content: <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />,
    },
])("$kind changed on another device while it's open", ({ key, data, query, content }) => {
    const newer = {
        ...data,
        answers: { ...data.answers, comments: "from the other device" },
        version: {
            savedAt: new Date("2026-12-01T10:00:00Z"),
            save: { sessionId: I3AuditSessionId.create(), number: 1 },
        },
    };

    function open() {
        const client = makeQueryClient();
        client.setQueryData<unknown>(key, data);
        render(<QueryClientProvider client={client}>{content}</QueryClientProvider>);
        /** As a refetch does. */
        return async (next: unknown) => {
            await act(async () => {
                client.setQueryData<unknown>(key, next);
                await vi.advanceTimersByTimeAsync(0);
            });
        };
    }

    it("shows the newer answers when nothing is unsaved", async () => {
        const receive = open();
        await receive(newer);
        expect(comments()).toHaveValue("from the other device");
        // What the server had before isn't newer.
        await receive(data);
        expect(comments()).toHaveValue("from the other device");
    });

    it("keeps unsaved edits, waiting to go or on their way", async () => {
        const receive = open();
        edit("typed here");
        await receive(newer);
        expect(comments()).toHaveValue("typed here");
        await act(() => vi.advanceTimersByTimeAsync(3000));
        expect(fetch).toHaveBeenCalledOnce();
        await receive({ ...newer, version: { ...newer.version, savedAt: new Date() } });
        expect(comments()).toHaveValue("typed here");
    });

    it.each([
        ["save", () => {}],
        ["submit", () => fireEvent.click(screen.getByRole("button", { name: "Submit audit" }))],
    ])("shows the newer answers, and says so, once a %s is refused", async (_, send) => {
        const toastError = vi.spyOn(sonner, "error");
        const toast = vi.spyOn(sonner, "info");
        vi.mocked(fetch).mockImplementation(async (url) =>
            Response.json([
                String(url).includes(query)
                    ? { result: { data: superjson.serialize(newer) } }
                    : {
                          error: superjson.serialize({
                              message: "This audit was changed somewhere else.",
                              code: -32009,
                              data: { code: "CONFLICT", httpStatus: 409 },
                          }),
                      },
            ]),
        );
        open();
        edit("typed here");
        send();
        await act(() => vi.advanceTimersByTimeAsync(3000));

        expect(comments()).toHaveValue("from the other device");
        expect(toast).toHaveBeenCalledExactlyOnceWith(
            "This audit was changed somewhere else. Showing the latest answers.",
            expect.anything(),
        );
        expect(toastError).not.toHaveBeenCalled();
        // The refused edits aren't sent again.
        await act(() => vi.advanceTimersByTimeAsync(10_000));
        expect(fetch).toHaveBeenCalledTimes(2);
    });
});

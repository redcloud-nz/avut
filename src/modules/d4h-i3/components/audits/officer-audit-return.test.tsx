/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import type { ReactNode } from "react";
import { toast as sonner } from "sonner";
import superjson from "superjson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    dehydrate,
    HydrationBoundary,
    QueryClientProvider,
    type DehydratedState,
} from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditRequestId,
    I3AuditSessionId,
    type I3AuditResponseData,
    type I3AuditSaveVersion,
} from "@/lib/schemas/i3-audit";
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

/** A draft's discard dialog reads the URL. */
const DraftAudit = () => (
    <NuqsTestingAdapter>
        <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />
    </NuqsTestingAdapter>
);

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
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Submit audit" }));

type Write = { formData: I3AuditResponseData; version: I3AuditSaveVersion };

/** The saves and submits sent so far. */
const writes = () =>
    vi
        .mocked(fetch)
        .mock.calls.filter(([, init]) => init?.method === "POST")
        .map(([, init]) => superjson.deserialize<Write>(JSON.parse(String(init?.body))[0]));

const answered = (data: unknown) =>
    Response.json([{ result: { data: superjson.serialize(data) } }]);
const failed = (code: "CONFLICT" | "INTERNAL_SERVER_ERROR", message: string) =>
    Response.json([
        {
            error: superjson.serialize({
                message,
                code: code === "CONFLICT" ? -32009 : -32603,
                data: { code, httpStatus: code === "CONFLICT" ? 409 : 500 },
            }),
        },
    ]);
const refused = () => failed("CONFLICT", "This audit was changed somewhere else.");

beforeEach(() => {
    vi.useFakeTimers();
    // A call is sent, and never answered.
    vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise(() => {})),
    );
});
afterEach(async () => {
    // Send a call still waiting to be batched: tRPC would hold every later one behind it.
    await act(() => vi.advanceTimersByTimeAsync(0));
    T.user.id = userId;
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
        await act(() => vi.advanceTimersByTimeAsync(100));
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

    it("keeps a campaign member's answers when the page was loaded before the officer took it", async () => {
        // Every read since the first load finds it theirs.
        vi.mocked(fetch).mockImplementation(async (url) =>
            String(url).includes("getRequestForm") ? answered(requestForm) : new Promise(() => {}),
        );
        await expectAnswersKept(
            (server) => server.setQueryData(requestFormKey, { ...requestForm, officer: null }),
            <D4HI3Module_AuditCampaign_RequestAudit_Content requestId={requestId} />,
        );
    });

    it("keeps a standalone draft's answers", async () => {
        await expectAnswersKept((server) => server.setQueryData(draftKey, draft), <DraftAudit />);
    });
});

const kinds = [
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
        content: <DraftAudit />,
    },
];

/** What another device saved. */
const changed = {
    answers: { ...form.answers, comments: "from the other device" },
    version: {
        savedAt: new Date("2026-12-01T10:00:00Z"),
        save: { sessionId: I3AuditSessionId.create(), number: 1 },
    },
};

describe.each(kinds)("$kind changed on another device while it's open", (kind) => {
    const { key, data, query, content } = kind;
    const newer = { ...data, ...changed };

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
        expect(writes()).toHaveLength(1);
        await receive({ ...newer, version: { ...newer.version, savedAt: new Date() } });
        expect(comments()).toHaveValue("typed here");
    });

    it.each([
        ["save", () => {}],
        ["submit", submit],
    ])("shows the newer answers, and says so, once a %s is refused", async (_, send) => {
        const toastError = vi.spyOn(sonner, "error");
        const toast = vi.spyOn(sonner, "info");
        vi.mocked(fetch).mockImplementation(async (url) =>
            String(url).includes(query) ? answered(newer) : refused(),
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
        expect(writes()).toHaveLength(1);
    });

    it("keeps refused edits until the newer answers have been read", async () => {
        const toast = vi.spyOn(sonner, "info");
        let current: unknown = data;
        vi.mocked(fetch).mockImplementation(async (url) =>
            String(url).includes(query) ? answered(current) : refused(),
        );
        const receive = open();
        edit("typed here");
        await act(() => vi.advanceTimersByTimeAsync(3000));
        expect(writes()).toHaveLength(1);
        await receive(newer);
        expect(comments()).toHaveValue("typed here");
        expect(toast).not.toHaveBeenCalled();

        current = newer;
        edit("typed here too");
        await act(() => vi.advanceTimersByTimeAsync(3000));
        expect(comments()).toHaveValue("from the other device");
        expect(toast).toHaveBeenCalledOnce();
    });
});

describe.each(kinds)("$kind left with answers the server doesn't have", (kind) => {
    const { key, data, query, content } = kind;

    /** Opens the form. Returns a function that leaves it and comes back by a link. */
    function open() {
        const client = makeQueryClient();
        /** Every visit by a link hydrates the server's answers, as a newer read. */
        const visit = () => {
            const server = makeQueryClient();
            server.setQueryData<unknown>(key, data);
            const payload: DehydratedState = dehydrate(server);
            return render(
                <QueryClientProvider client={client}>
                    <HydrationBoundary state={payload}>{content}</HydrationBoundary>
                </QueryClientProvider>,
            );
        };
        let current = visit();
        return async () => {
            current.unmount();
            await act(() => vi.advanceTimersByTimeAsync(1000));
            current = visit();
            await act(() => vi.advanceTimersByTimeAsync(0));
        };
    }

    /** The server takes every write but the first, which waits for the returned function's response. */
    function holdFirstWrite() {
        let current: unknown = data;
        const first = Promise.withResolvers<Response>();
        vi.mocked(fetch).mockImplementation(async (url) => {
            if (String(url).includes(query)) return answered(current);
            const sent = writes();
            if (sent.length === 1) return first.promise;
            const { formData: answers, version } = sent[sent.length - 1];
            const saved = { ...version, savedAt: new Date() };
            current = { ...data, answers, version: saved };
            return answered(saved);
        });
        return async (response: Response) => {
            first.resolve(response);
            await act(() => vi.advanceTimersByTimeAsync(3000));
        };
    }
    const lastSaved = () => writes().at(-1)?.formData.comments;

    it("keeps the answers of a submit that fails after the officer is back", async () => {
        const answerSubmit = holdFirstWrite();
        const leaveAndReturn = open();
        edit("submitted");
        submit();
        await leaveAndReturn();
        expect(comments()).toHaveValue("submitted");

        await answerSubmit(failed("INTERNAL_SERVER_ERROR", "Down"));
        expect(comments()).toHaveValue("submitted");
        expect(lastSaved()).toBe("submitted");
    });

    it("keeps the answers of a submit overtaken by a save after the officer is back", async () => {
        const toast = vi.spyOn(sonner, "info");
        const answerSubmit = holdFirstWrite();
        const leaveAndReturn = open();
        edit("submitted");
        submit();
        await leaveAndReturn();
        edit(`${(comments() as HTMLTextAreaElement).value}, and more`);
        await act(() => vi.advanceTimersByTimeAsync(3000));

        await answerSubmit(refused());
        expect(comments()).toHaveValue("submitted, and more");
        expect(lastSaved()).toBe("submitted, and more");
        expect(toast).not.toHaveBeenCalled();
    });

    it("keeps the answers of a failed save when a return reads older ones", async () => {
        vi.mocked(fetch).mockImplementation(async (url) =>
            String(url).includes(query) ? answered(data) : failed("INTERNAL_SERVER_ERROR", "Down"),
        );
        const leaveAndReturn = open();
        edit("typed here");
        await act(() => vi.advanceTimersByTimeAsync(3000));
        // The first return hydrates the older answers once the form is up, so the second finds them.
        await leaveAndReturn();
        await leaveAndReturn();
        expect(comments()).toHaveValue("typed here");
    });
});

describe.each(kinds)("$kind opened by another officer, with no reload between", (kind) => {
    const { key, data, content } = kind;

    it("doesn't show the last officer's answers", async () => {
        const client = makeQueryClient();
        client.setQueryData<unknown>(key, data);
        const visit = () =>
            render(<QueryClientProvider client={client}>{content}</QueryClientProvider>);

        const { unmount } = visit();
        edit("the last officer's");
        unmount();

        T.user.id = UserId.create();
        client.setQueryData<unknown>(key, {
            ...data,
            ...("officer" in data && { officer: { id: T.user.id, name: "Bo" } }),
        });
        visit();
        expect(comments()).toHaveValue("first load");
    });
});

it("doesn't show a refused save as an error once the officer takes the form back", async () => {
    const takenByAnother = { ...requestForm, officer: { id: UserId.create(), name: "Bo" } };
    vi.mocked(fetch).mockImplementation(async (url) =>
        String(url).includes("getRequestForm") ? answered(takenByAnother) : refused(),
    );
    const client = makeQueryClient();
    client.setQueryData(requestFormKey, requestForm);
    render(
        <QueryClientProvider client={client}>
            <D4HI3Module_AuditCampaign_RequestAudit_Content requestId={requestId} />
        </QueryClientProvider>,
    );
    edit("typed here");
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByRole("button", { name: "Take over" })).toBeInTheDocument();

    // As taking it over does.
    await act(async () => {
        client.setQueryData(requestFormKey, requestForm);
        await vi.advanceTimersByTimeAsync(0);
    });
    edit("typed again");
    expect(screen.queryByText("Error")).not.toBeInTheDocument();
});

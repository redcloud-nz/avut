/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dehydrate, HydrationBoundary, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { FormInstanceId } from "@/lib/schemas/form-instance";
import { I3AuditCampaignId, I3AuditRequestId } from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { trpc } from "@/trpc/client";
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
};

/**
 * Back to a page Next no longer keeps mounted renders its stored payload again, with no new request.
 */
describe("returning to an officer's audit form with Back", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        // The save is sent, and never answered.
        vi.stubGlobal(
            "fetch",
            vi.fn(() => new Promise(() => {})),
        );
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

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
        const comments = screen.getByLabelText("Other comments");
        expect(comments).toHaveValue("first load");
        fireEvent.change(comments, { target: { value: "entered since" } });
        await act(() => vi.advanceTimersByTimeAsync(3000));
        unmount();

        // Longer than React Query keeps an unused query by default.
        await act(() => vi.advanceTimersByTimeAsync(6 * 60 * 1000));

        visit();
        expect(screen.getByLabelText("Other comments")).toHaveValue("entered since");
    }

    it("keeps a campaign member's answers", async () => {
        await expectAnswersKept(
            (server) =>
                server.setQueryData(
                    trpc.i3AuditCampaigns.getRequestForm.queryKey({ organizationId, requestId }),
                    {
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
                    },
                ),
            <D4HI3Module_AuditCampaign_RequestAudit_Content requestId={requestId} />,
        );
    });

    it("keeps a standalone draft's answers", async () => {
        await expectAnswersKept(
            (server) =>
                server.setQueryData(
                    trpc.i3Audits.getDraft.queryKey({ organizationId, formInstanceId }),
                    {
                        ...form,
                        id: formInstanceId,
                        team: { id: TeamId.create(), name: "Team" },
                        bundle: { id: I3BundleId.create(), name: "Bundle" },
                        createdAt: new Date(),
                        d4hTeamName: "Team",
                    },
                ),
            <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />,
        );
    });
});

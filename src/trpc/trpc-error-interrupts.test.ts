/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TRPCError } from "@trpc/server";

import { interruptForTRPCError } from "./trpc-error-interrupts";

const mocks = vi.hoisted(() => ({
    // The real interrupts signal by throwing a sentinel, so they never return.
    notFound: vi.fn(() => {
        throw new Error("NEXT_NOT_FOUND");
    }),
    forbidden: vi.fn(() => {
        throw new Error("NEXT_FORBIDDEN");
    }),
    requireSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound, forbidden: mocks.forbidden }));
vi.mock("@/server/session", () => ({ requireSession: mocks.requireSession }));

describe("interruptForTRPCError", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.requireSession.mockImplementation(() => {
            throw new Error("NEXT_REDIRECT");
        });
    });

    it("maps NOT_FOUND to notFound()", async () => {
        await expect(interruptForTRPCError(new TRPCError({ code: "NOT_FOUND" }))).rejects.toThrow(
            "NEXT_NOT_FOUND",
        );
        expect(mocks.forbidden).not.toHaveBeenCalled();
        expect(mocks.requireSession).not.toHaveBeenCalled();
    });

    it("maps FORBIDDEN to forbidden() when the session passes requireSession()", async () => {
        mocks.requireSession.mockResolvedValue({ user: { id: "u1" } });

        await expect(interruptForTRPCError(new TRPCError({ code: "FORBIDDEN" }))).rejects.toThrow(
            "NEXT_FORBIDDEN",
        );
        expect(mocks.requireSession).toHaveBeenCalledOnce();
        expect(mocks.notFound).not.toHaveBeenCalled();
    });

    it("maps FORBIDDEN from a closed account to requireSession()'s redirect, not forbidden()", async () => {
        // requireSession() redirects a closed account to the account-closed screen (#296).
        await expect(interruptForTRPCError(new TRPCError({ code: "FORBIDDEN" }))).rejects.toThrow(
            "NEXT_REDIRECT",
        );
        expect(mocks.forbidden).not.toHaveBeenCalled();
    });

    it("maps UNAUTHORIZED to requireSession()'s redirect", async () => {
        await expect(
            interruptForTRPCError(new TRPCError({ code: "UNAUTHORIZED" })),
        ).rejects.toThrow("NEXT_REDIRECT");
        expect(mocks.requireSession).toHaveBeenCalledOnce();
    });

    it("returns on UNAUTHORIZED when the session turns out to be valid", async () => {
        mocks.requireSession.mockResolvedValue({ user: { id: "u1" } });

        await expect(
            interruptForTRPCError(new TRPCError({ code: "UNAUTHORIZED" })),
        ).resolves.toBeUndefined();
    });

    it("returns on any other tRPC error, and on a non-tRPC error", async () => {
        await expect(
            interruptForTRPCError(new TRPCError({ code: "INTERNAL_SERVER_ERROR" })),
        ).resolves.toBeUndefined();
        await expect(interruptForTRPCError(new Error("boom"))).resolves.toBeUndefined();

        expect(mocks.notFound).not.toHaveBeenCalled();
        expect(mocks.forbidden).not.toHaveBeenCalled();
        expect(mocks.requireSession).not.toHaveBeenCalled();
    });
});

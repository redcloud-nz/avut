/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The paths and types come from `schema.d.ts`, generated from D4H's OpenAPI spec, which is
 * committed at `resources/d4h-api-schema-<version>.json`. To regenerate it after saving a newer
 * spec there (openapi-typescript isn't a dependency; npx fetches it):
 *
 *     npx openapi-typescript@7 resources/d4h-api-schema-<version>.json -o src/server/d4h-api/schema.d.ts
 */

import "server-only";

import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import createFetchClient from "openapi-fetch";
import { cache } from "react";
import * as z from "zod";

import { getD4HServer } from "@/lib/d4h-servers";
import { env } from "@/lib/env";
import { ForbiddenError } from "@/lib/errors";
import { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { D4HAccessTokenMetadata } from "@/lib/schemas/d4h-provider-metadata";
import { D4HActivity } from "@/lib/schemas/d4h/activity";
import { D4HActivityAttendance } from "@/lib/schemas/d4h/activity-attendance";
import { D4HMember } from "@/lib/schemas/d4h/member";
import { D4HOrganisation } from "@/lib/schemas/d4h/organisation";
import { D4HTeamDetail, D4HTeamRef } from "@/lib/schemas/d4h/team";
import { D4HWhoami } from "@/lib/schemas/d4h/whoami";
import {
    d4hApiCacheTag,
    getD4HAccessToken,
    resolveD4HCredential,
    type D4HCredentialRef,
} from "@/server/d4h-access-token";

import { demoD4HFetch } from "./demo/fetch";
import type { paths } from "./schema";

export type D4HListResponse = {
    results: unknown[];
    page: number;
    pageSize: number;
    totalSize: number;
};

/**
 * Whether the demo D4H server may answer here: on a Vercel preview or development deployment, or,
 * with no `VERCEL_ENV`, under `next dev` or Vitest. Anything else, production included, is refused.
 */
function demoD4HAllowed(): boolean {
    const vercelEnv = env.VERCEL_ENV;
    if (vercelEnv !== undefined) return vercelEnv === "preview" || vercelEnv === "development";
    return env.NODE_ENV === "development" || env.NODE_ENV === "test";
}

/** The HTTP methods a read-only token may send. */
const READ_ONLY_METHODS = new Set(["GET", "HEAD"]);

/**
 * Get a D4H Fetch client for the given access token. The client will automatically include the access token in the Authorization header of each request.
 * The bearer value comes from `getD4HAccessToken`, the one place the secret is read.
 *
 * This is also the one place a token's `access` level is enforced: unless the token is
 * `ReadWrite`, any request other than `GET` or `HEAD` throws a `ForbiddenError` before it
 * leaves AVUT (failing closed, so an unknown access level is treated as read only). Its message
 * is a local literal rather than an entry in `src/trpc/messages.ts`: `src/server` can't depend on
 * `src/trpc/`.
 *
 * A `demo` token (AVUT's dev-only fake D4H) fails closed: it gets a client only where the
 * environment is positively not production (`demoD4HAllowed`), and throws everywhere else, with
 * no override. That covers `next start` on a machine with no `VERCEL_ENV`, as well as the
 * production deployment. Where it's allowed, its requests go to `demoD4HFetch`, which answers
 * them from the demo fixtures without leaving the process.
 */
export const getD4HFetchClient = cache((token: D4HAccessToken_ServerOnly) => {
    if (token.serverCode === "demo" && !demoD4HAllowed()) {
        throw new Error(
            `${token.label} uses the demo D4H server, which is only available in development and preview.`,
        );
    }

    const server = getD4HServer(token.serverCode)!;

    const fetchClient = createFetchClient<paths>({
        baseUrl: server.apiUrl,
        ...(token.serverCode === "demo" ? { fetch: demoD4HFetch } : {}),
    });
    fetchClient.use({
        async onRequest({ request }) {
            if (token.access !== "ReadWrite" && !READ_ONLY_METHODS.has(request.method)) {
                throw new ForbiddenError(
                    `${token.label} is read only in AVUT; it can't make changes in D4H.`,
                );
            }
            request.headers.set("Authorization", `Bearer ${await getD4HAccessToken(token)}`);
            return request;
        },
    });

    return fetchClient;
});

/**
 * Fetch the whoami for the given token, bypassing the cache. Use it where a fresh answer matters
 * (e.g. an authorization decision); otherwise prefer `fetchD4HWhoamiCached`.
 */
export async function fetchD4HWhoami(token: D4HAccessToken_ServerOnly): Promise<D4HWhoami> {
    const { data, response } = await getD4HFetchClient(token).GET("/v3/whoami");
    if (!response.ok) {
        throw new Error(`Failed to fetch D4H whoami: ${response.status} ${response.statusText}`);
    }
    return D4HWhoami.schema.parse(data);
}

export async function fetchD4HWhoamiCached(ref: D4HCredentialRef): Promise<D4HWhoami> {
    "use cache";
    cacheLife("hours");
    cacheTag(`d4h-api-${ref.credentialId}-whoami`);
    cacheTag(d4hApiCacheTag(ref.credentialId));

    return fetchD4HWhoami(await resolveD4HCredential(ref));
}

/**
 * Compute the teams and owning organizations that are accessible with the given D4H access
 * token, from its whoami. Not cached; `getD4HTokenMetadata` is the cached version.
 */
export async function computeD4HTokenMetadata(
    token: D4HAccessToken_ServerOnly,
    whoami: D4HWhoami,
): Promise<D4HAccessTokenMetadata> {
    const fetchClient = getD4HFetchClient(token);

    const d4HOrganisations: D4HOrganisation[] = [];
    const d4HTeams: (D4HTeamRef & {
        permissions: Record<string, Record<string, boolean>>;
        owner: D4HOrganisation | undefined;
    })[] = [];

    for (const member of whoami.members) {
        const team = member.owner;

        let organisation: D4HOrganisation | undefined = undefined;

        if (team.owner && team.owner.id) {
            // Try to find the organisation in the list of already fetched organisations.
            organisation = d4HOrganisations.find((o) => o.id === team.owner?.id);

            // Fetch the organization if it hasn't been fetched yet
            if (!organisation) {
                const { data, response } = await fetchClient.GET(
                    "/v3/{context}/{contextId}/organisations/{organisationId}",
                    {
                        params: {
                            path: {
                                context: "team",
                                contextId: team.id,
                                organisationId: team.owner?.id,
                            },
                        },
                    },
                );
                if (!response.ok) {
                    throw new Error(
                        `Failed to fetch D4H organisation: ${response.status} ${response.statusText}`,
                    );
                }
                organisation = D4HOrganisation.schema.parse(data);
                d4HOrganisations.push(organisation);
            }
        }

        d4HTeams.push({
            ...team,
            owner: organisation,
            permissions: member.permissions,
        });
    }

    return D4HAccessTokenMetadata.schema.parse({ d4HTeams, d4HOrganisations });
}

/**
 * Get the teams and owning organizations that are accessible with the referenced D4H access token.
 * This is used to determine the scope of a D4H access token.
 */
export async function getD4HTokenMetadata(ref: D4HCredentialRef): Promise<D4HAccessTokenMetadata> {
    "use cache";
    cacheLife("hours");
    cacheTag(`d4h-api-${ref.credentialId}-metadata`);
    cacheTag(d4hApiCacheTag(ref.credentialId));

    const token = await resolveD4HCredential(ref);
    return computeD4HTokenMetadata(token, await fetchD4HWhoamiCached(ref));
}

export type D4HCredentialValidation = {
    ok: boolean;
    status: number;
    statusText: string;
    whoami?: D4HWhoami;
    metadata?: D4HAccessTokenMetadata;
};

/**
 * Check a credential against D4H, whether or not it has been saved yet. Not cached: validating a
 * credential must hit D4H. Doesn't throw when D4H rejects it (`ok` is `false` instead). On success
 * it also returns the whoami and the metadata computed from it.
 */
export async function validateD4HCredential(
    credential: D4HAccessToken_ServerOnly,
): Promise<D4HCredentialValidation> {
    const { data, response } = await getD4HFetchClient(credential).GET("/v3/whoami");
    const result = { ok: response.ok, status: response.status, statusText: response.statusText };

    if (!response.ok || !data) return result;

    const whoami = D4HWhoami.schema.parse(data);
    return { ...result, whoami, metadata: await computeD4HTokenMetadata(credential, whoami) };
}

export async function getD4HTeamsAccessibleWithToken(ref: D4HCredentialRef): Promise<D4HTeamRef[]> {
    const whoami = await fetchD4HWhoamiCached(ref);

    return whoami.members.map((member) => member.owner);
}

/** The cache tag of one D4H team's members, as `getD4HTeamMembers` reads them with one credential. */
function d4hTeamMembersCacheTag(ref: D4HCredentialRef, d4hTeamId: number): string {
    return `d4h-api-${ref.credentialId}-teams-${d4hTeamId}-members`;
}

/**
 * Expire `getD4HTeamMembers`' cached read of one D4H team, so the next one asks D4H. Call it before
 * a read whose answer must be current (e.g. the emails a send goes to), not on every read.
 */
export function expireD4HTeamMembers(ref: D4HCredentialRef, d4hTeamId: number): void {
    revalidateTag(d4hTeamMembersCacheTag(ref, d4hTeamId), { expire: 0 });
}

export async function getD4HTeamMembers(
    ref: D4HCredentialRef,
    d4hTeamId: number,
): Promise<D4HMember[]> {
    "use cache";
    cacheLife("hours");
    cacheTag(d4hTeamMembersCacheTag(ref, d4hTeamId));
    cacheTag(d4hApiCacheTag(ref.credentialId));

    const fetchClient = getD4HFetchClient(await resolveD4HCredential(ref));

    const { data, response } = await fetchClient.GET("/v3/{context}/{contextId}/members", {
        params: {
            path: {
                context: "team",
                contextId: d4hTeamId,
            },
            query: {
                status: ["OPERATIONAL", "NON_OPERATIONAL"],
                size: 10000,
            },
        },
    });
    if (!response.ok) {
        throw new Error(
            `Failed to fetch members of D4H team ${d4hTeamId}: ${response.status} ${response.statusText}`,
        );
    }
    return z.object({ results: D4HMember.schema.array() }).parse(data).results;
}

export async function getD4HTeamsWithMembers(
    ref: D4HCredentialRef,
): Promise<(D4HTeamRef & { members: D4HMember[] })[]> {
    const teams = await getD4HTeamsAccessibleWithToken(ref);

    const teamsWithMembers = await Promise.all(
        teams.map(async (team) => {
            const members = await getD4HTeamMembers(ref, team.id);

            return {
                ...team,
                members,
            };
        }),
    );

    return teamsWithMembers;
}

/**
 * D4H's OpenAPI spec omits the `{context}/{contextId}` path parameters on a handful
 * of GET endpoints (team detail, attendance, a single member), so the generated types reject
 * `params.path` for them even though the request URL needs it. These helpers call
 * those endpoints with the path filled in at runtime, isolating the unavoidable cast.
 */
function d4hGetWithUntypedPath(
    fetchClient: ReturnType<typeof getD4HFetchClient>,
    url: string,
    params: { path: Record<string, unknown>; query?: Record<string, unknown> },
) {
    return (fetchClient.GET as (u: string, init: unknown) => ReturnType<typeof fetchClient.GET>)(
        url,
        { params },
    );
}

/**
 * A D4H member as `fetchD4HMember` and `fetchD4HMembersByIds` return it. `D4HMember.schema` requires an email, and
 * its callers (team sync, the members pages) rely on that, so this local variant accepts a null
 * or missing `email` (or `email.value`) instead and maps it to `email: null`.
 */
const D4HMemberWithOptionalEmailSchema = D4HMember.schema.extend({
    email: z
        .object({ value: z.string().nullish(), verified: z.boolean().nullish() })
        .nullish()
        .transform((email) =>
            email?.value == null ? null : { value: email.value, verified: email.verified ?? false },
        ),
});

export type D4HMemberWithOptionalEmail = z.infer<typeof D4HMemberWithOptionalEmailSchema>;

/**
 * Fetch one member of a D4H team. Not cached: callers (the I3 receipt) want the current email.
 * Returns `null` when D4H has no such member (404), throws a `ForbiddenError` when the token
 * can't read it (403), and throws on any other failure.
 */
export async function fetchD4HMember(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
    memberId: number,
): Promise<D4HMemberWithOptionalEmail | null> {
    const fetchClient = getD4HFetchClient(token);

    const { data, response } = await d4hGetWithUntypedPath(
        fetchClient,
        "/v3/{context}/{contextId}/members/{member}",
        { path: { context: "team", contextId: d4hTeamId, member: memberId } },
    );
    if (response.status === 404) return null;
    if (response.status === 403) {
        throw new ForbiddenError(
            `The D4H access token can't read member ${memberId} of D4H team ${d4hTeamId}`,
        );
    }
    if (!response.ok) {
        throw new Error(
            `Failed to fetch D4H member ${memberId} of team ${d4hTeamId}: ${response.status} ${response.statusText}`,
        );
    }
    return D4HMemberWithOptionalEmailSchema.parse(data);
}

/**
 * Fetch a team's detail record (including its IANA `timezone`) via the given token.
 * Cached for hours — a team's timezone effectively never changes.
 */
export async function fetchD4HTeamDetailCached(
    ref: D4HCredentialRef,
    d4hTeamId: number,
): Promise<D4HTeamDetail> {
    "use cache";
    cacheLife("hours");
    cacheTag(`d4h-api-${ref.credentialId}-teams-${d4hTeamId}-detail`);
    cacheTag(d4hApiCacheTag(ref.credentialId));

    const fetchClient = getD4HFetchClient(await resolveD4HCredential(ref));

    const { data, response } = await d4hGetWithUntypedPath(
        fetchClient,
        "/v3/{context}/{contextId}/teams/{teamId}",
        { path: { context: "team", contextId: d4hTeamId, teamId: d4hTeamId } },
    );
    if (!response.ok) {
        throw new Error(
            `Failed to fetch D4H team ${d4hTeamId}: ${response.status} ${response.statusText}`,
        );
    }
    return D4HTeamDetail.schema.parse(data);
}

/**
 * Fetch a D4H organisation's detail record (title, timezone, currency, reporting
 * calendar), addressed through one of its teams. Cached for hours.
 */
export async function fetchD4HOrganisationCached(
    ref: D4HCredentialRef,
    d4hTeamId: number,
    d4hOrganisationId: number,
): Promise<D4HOrganisation> {
    "use cache";
    cacheLife("hours");
    cacheTag(`d4h-api-${ref.credentialId}-organisations-${d4hOrganisationId}`);
    cacheTag(d4hApiCacheTag(ref.credentialId));

    const fetchClient = getD4HFetchClient(await resolveD4HCredential(ref));

    const { data, response } = await fetchClient.GET(
        "/v3/{context}/{contextId}/organisations/{organisationId}",
        {
            params: {
                path: {
                    context: "team",
                    contextId: d4hTeamId,
                    organisationId: d4hOrganisationId,
                },
            },
        },
    );
    if (!response.ok) {
        throw new Error(
            `Failed to fetch D4H organisation ${d4hOrganisationId}: ${response.status} ${response.statusText}`,
        );
    }
    return D4HOrganisation.schema.parse(data);
}

/**
 * Fetch a linked team's D4H members, filtered to the operational set that sync
 * reconciles against (`OPERATIONAL` + `NON_OPERATIONAL`). Not cached — sync wants
 * the current roster.
 */
export async function fetchD4HTeamMembersForSync(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
): Promise<D4HMember[]> {
    const fetchClient = getD4HFetchClient(token);

    const { data, response } = await fetchClient.GET("/v3/{context}/{contextId}/members", {
        params: {
            path: { context: "team", contextId: d4hTeamId },
            query: { status: ["OPERATIONAL", "NON_OPERATIONAL"], size: 10000 },
        },
    });
    if (!response.ok) {
        throw new Error(
            `Failed to fetch members of D4H team ${d4hTeamId}: ${response.status} ${response.statusText}`,
        );
    }
    return z.object({ results: D4HMember.schema.array() }).parse(data).results;
}

/**
 * Fetch the given member's activity attendance records that overlap the given window,
 * for one team.
 */
export async function fetchD4HMemberAttendance(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
    args: { memberId: number; startsBefore: string; endsAfter: string },
): Promise<D4HActivityAttendance[]> {
    const fetchClient = getD4HFetchClient(token);

    const { data, response } = await d4hGetWithUntypedPath(
        fetchClient,
        "/v3/{context}/{contextId}/attendance",
        {
            path: { context: "team", contextId: d4hTeamId },
            query: {
                member_id: args.memberId,
                starts_before: args.startsBefore,
                ends_after: args.endsAfter,
                size: 250,
            },
        },
    );
    if (!response.ok) {
        throw new Error(
            `Failed to fetch D4H attendance for team ${d4hTeamId}: ${response.status} ${response.statusText}`,
        );
    }
    return z.object({ results: D4HActivityAttendance.schema.array() }).parse(data).results;
}

/**
 * How many ids one list request filters on. D4H takes the filter in the query string
 * (`activity_id=1&activity_id=2…`), so a long list is split to keep the URL short.
 */
const D4H_ID_FILTER_CHUNK_SIZE = 100;

/** Split `ids` into chunks of at most {@link D4H_ID_FILTER_CHUNK_SIZE}. */
function chunkIds(ids: readonly number[]): number[][] {
    const chunks: number[][] = [];
    for (let i = 0; i < ids.length; i += D4H_ID_FILTER_CHUNK_SIZE) {
        chunks.push(ids.slice(i, i + D4H_ID_FILTER_CHUNK_SIZE));
    }
    return chunks;
}

/**
 * One team's exercises starting in `[startsAfter, startsBefore]` (inclusive at both ends, like
 * `NagWindow`), in a single request, uncached. Filters on `starts_after` and `before` (which D4H
 * applies to the start): `after` means _ends_ after, which is the wrong test here. `before` is
 * exclusive, so it's sent 1ms past `startsBefore`. No `published` filter, like
 * `myActivitiesToday`. Throws on any failure.
 */
export async function fetchD4HExercisesStartingBetween(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
    { startsAfter, startsBefore }: { startsAfter: Date; startsBefore: Date },
): Promise<D4HActivity[]> {
    const { data, error, response } = await getD4HFetchClient(token).GET(
        "/v3/{context}/{contextId}/exercises",
        {
            params: {
                path: { context: "team", contextId: d4hTeamId },
                query: {
                    starts_after: startsAfter.toISOString(),
                    before: new Date(startsBefore.getTime() + 1).toISOString(),
                    size: 10000,
                },
            },
        },
    );

    // `error` is undefined for a non-ok response with an empty body, so check the response.
    if (!response.ok) {
        throw new Error(
            `Failed to fetch D4H exercises for team ${d4hTeamId}: ${response.status} ${response.statusText}`,
            { cause: error },
        );
    }
    return (data as D4HListResponse).results.map((raw) => D4HActivity.schema.parse(raw));
}

/**
 * The `REQUESTED` attendance records for the given exercises in one team, uncached. One request
 * per {@link D4H_ID_FILTER_CHUNK_SIZE} exercises, each asking for the whole list (`size: 10000`).
 * Returns `[]` without a request when `exerciseIds` is empty. Throws on any failure.
 */
export async function fetchD4HRequestedAttendance(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
    exerciseIds: readonly number[],
): Promise<D4HActivityAttendance[]> {
    const fetchClient = getD4HFetchClient(token);

    const chunks = await Promise.all(
        chunkIds(exerciseIds).map(async (activityIds) => {
            const { data, error, response } = await d4hGetWithUntypedPath(
                fetchClient,
                "/v3/{context}/{contextId}/attendance",
                {
                    path: { context: "team", contextId: d4hTeamId },
                    query: { activity_id: activityIds, status: "REQUESTED", size: 10000 },
                },
            );
            if (!response.ok) {
                throw new Error(
                    `Failed to fetch D4H attendance for team ${d4hTeamId}: ${response.status} ${response.statusText}`,
                    { cause: error },
                );
            }
            return (data as D4HListResponse).results.map((raw) =>
                D4HActivityAttendance.schema.parse(raw),
            );
        }),
    );
    return chunks.flat();
}

/**
 * The given members of one team, uncached, parsed so a member without an email comes back with
 * `email: null` rather than failing the batch. One request per {@link D4H_ID_FILTER_CHUNK_SIZE}
 * ids, each asking for the whole list (`size: 10000`). No `status` filter: a member is fetched
 * because something already refers to them. Returns `[]` without a request when `memberIds` is
 * empty. Throws on any failure.
 */
export async function fetchD4HMembersByIds(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
    memberIds: readonly number[],
): Promise<D4HMemberWithOptionalEmail[]> {
    const fetchClient = getD4HFetchClient(token);

    const chunks = await Promise.all(
        chunkIds(memberIds).map(async (ids) => {
            const { data, error, response } = await fetchClient.GET(
                "/v3/{context}/{contextId}/members",
                {
                    params: {
                        path: { context: "team", contextId: d4hTeamId },
                        query: { id: ids, size: 10000 },
                    },
                },
            );
            if (!response.ok) {
                throw new Error(
                    `Failed to fetch D4H members of team ${d4hTeamId}: ${response.status} ${response.statusText}`,
                    { cause: error },
                );
            }
            return (data as D4HListResponse).results.map((raw) =>
                D4HMemberWithOptionalEmailSchema.parse(raw),
            );
        }),
    );
    return chunks.flat();
}

/**
 * A team's current members (`OPERATIONAL` + `NON_OPERATIONAL`, the roster team sync reconciles
 * against), uncached, in one request for the whole list (`size: 10000`). Parsed like
 * {@link fetchD4HMembersByIds}, so a member without an email doesn't fail the list. Throws on any
 * failure.
 */
export async function fetchD4HCurrentTeamMembers(
    token: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
): Promise<D4HMemberWithOptionalEmail[]> {
    const { data, error, response } = await getD4HFetchClient(token).GET(
        "/v3/{context}/{contextId}/members",
        {
            params: {
                path: { context: "team", contextId: d4hTeamId },
                query: { status: ["OPERATIONAL", "NON_OPERATIONAL"], size: 10000 },
            },
        },
    );
    if (!response.ok) {
        throw new Error(
            `Failed to fetch D4H members of team ${d4hTeamId}: ${response.status} ${response.statusText}`,
            { cause: error },
        );
    }
    return (data as D4HListResponse).results.map((raw) =>
        D4HMemberWithOptionalEmailSchema.parse(raw),
    );
}

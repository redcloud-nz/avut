/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import { execSync } from "node:child_process";
import { networkInterfaces } from "node:os";
import { withBotId } from "botid/next/config";
import type { NextConfig } from "next";

import { withContentCollections } from "@content-collections/next";

import packageDataJson from "./package.json" with { type: "json" };

interface PackageData {
    name: string;
    version: string;
    license: string;
    private: boolean;
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
    ["nz.avut"]?: {
        displayName: string;
        repositoryUrl: string;
        version: string;
        versionName: string;
    };
}

const packageData = packageDataJson as unknown as PackageData;

const appMetadata = packageData["nz.avut"];
if (!appMetadata) {
    throw new Error("Missing required 'nz.avut' metadata in package.json");
}

// Neither Vercel nor GitHub Actions sets these locally, so fall back to reading
// the current worktree's own checkout — each worktree has its own HEAD, so this
// naturally disambiguates multiple dev servers running against different branches.
// Keep this rule in sync with `src/app/api/version/route.ts`.
function readGitFallback(): { branch: string | null; commit: string | null } {
    try {
        const branch = execSync("git rev-parse --abbrev-ref HEAD", {
            stdio: ["ignore", "pipe", "ignore"],
        })
            .toString()
            .trim();
        const commit = execSync("git rev-parse --short HEAD", {
            stdio: ["ignore", "pipe", "ignore"],
        })
            .toString()
            .trim();
        return { branch, commit };
    } catch {
        return { branch: null, commit: null };
    }
}

const envBranch = process.env.VERCEL_GIT_COMMIT_REF ?? process.env.GITHUB_REF_NAME ?? null;
const environment = process.env.VERCEL_ENV ?? "development";
const isProduction = environment === "production" || envBranch === "production";

const gitFallback = envBranch ? null : readGitFallback();
const branchName = envBranch ?? gitFallback?.branch ?? "local";
const commitSha =
    (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA)?.slice(0, 7) ??
    gitFallback?.commit ??
    null;

const environmentLabel =
    environment === "development"
        ? "Development"
        : environment === "preview"
          ? "Preview"
          : environment;

// Only production renders a real version and codename (e.g. `v0.7 (Philomel)`).
// Every other environment is transient: `NEXT_PUBLIC_APP_VERSION` carries the
// environment label ("Development"/"Preview") and `NEXT_PUBLIC_APP_BRANCH`/
// `_COMMIT` carry the checkout — `VersionString` renders those as a second
// line rather than concatenating everything into one string.
const appVersion = isProduction ? `v${appMetadata.version}` : environmentLabel;
const appVersionName = isProduction ? appMetadata.versionName : "";

// So a phone on the same network can reach this machine's dev server (e.g.
// `http://192.168.x.x:3000`) without Next.js blocking its HMR/asset requests as
// cross-origin. Mirrors the LAN-origin detection in `src/server/auth.ts`.
function localNetworkHostnames(): string[] {
    return Object.values(networkInterfaces())
        .flat()
        .filter((info) => info != null && info.family === "IPv4" && !info.internal)
        .map((info) => info!.address);
}

const nextConfig: NextConfig = {
    async redirects() {
        // `system-admin` and `user-settings` moved under the real `/system` and `/user`
        // scope roots (#92) — keep old bookmarks/links working.
        return [
            {
                source: "/system-admin/:path*",
                destination: "/system/admin/:path*",
                permanent: true,
            },
            { source: "/user-settings", destination: "/user/settings/account", permanent: true },
            // The `/user/settings` index page was retired; its pages are linked from the user menu.
            { source: "/user/settings", destination: "/user/settings/account", permanent: true },
            // Invitation emails already sent link to the old accept route.
            {
                source: "/auth/accept-invitation/:invitation_id",
                destination: "/invitations/:invitation_id",
                permanent: true,
            },
            // Organisation settings moved out from under the Organisation page (#353).
            {
                source: "/orgs/:slug/admin/organization/settings",
                destination: "/orgs/:slug/admin/organization-settings",
                permanent: true,
            },
            // The public Tools page was renamed Features.
            { source: "/tools", destination: "/features", permanent: true },
            // Invitations became a tab on Users (#637).
            {
                source: "/orgs/:slug/admin/invitations",
                destination: "/orgs/:slug/admin/users?tab=invitations",
                permanent: true,
            },
            {
                source: "/teams/:slug/admin/invitations",
                destination: "/teams/:slug/admin/users?tab=invitations",
                permanent: true,
            },
            // Skill Track's Catalogue was renamed Packages (#420).
            {
                source: "/orgs/:slug/skill-track/catalogue/:path*",
                destination: "/orgs/:slug/skill-track/packages/:path*",
                permanent: true,
            },
            // The D4H guides moved with the modules' rename (#460).
            { source: "/docs/d4h-views", destination: "/docs/d4h", permanent: true },
            { source: "/docs/i3", destination: "/docs/d4h-i3", permanent: true },
            // The Catalogue guide followed Skill Track's rename to Packages (#441).
            {
                source: "/docs/skill-track/catalogue",
                destination: "/docs/skill-track/packages",
                permanent: true,
            },
            // The kit check became the self-audit, under the organisation's slug. Its public demo
            // was in production from 0.13.1; emailed token links never reached it.
            {
                source: "/forms/kit-check/demo",
                destination: "/forms/chch-cdem/d4h-i3-self-audit/demo",
                permanent: true,
            },
        ];
    },
    cacheComponents: true,
    // A <Link> prefetches its destination's App Shell: the static frame every signed-in page
    // renders around its loader (docs/patterns/detail-page-data-fetching.md). The record data is
    // uncached, so it streams in after the click either way, and no link needs `prefetch={true}`.
    partialPrefetching: true,
    ...(environment === "development" ? { allowedDevOrigins: localNetworkHostnames() } : {}),
    images: {
        // Product screenshots served from the Vercel Blob store (see
        // docs/specs/2026-09-13-docs-screenshots.md). Public, stable pathnames, overwritten
        // on re-capture; `getScreenshot` versions the URL.
        remotePatterns: [
            { protocol: "https", hostname: "*.public.blob.vercel-storage.com", pathname: "/**" },
        ],
    },
    env: {
        // Gates "What's new" entries in production to released versions (`src/lib/updates.ts`).
        APP_RELEASE_VERSION: isProduction ? appMetadata.version : "",
        NEXT_PUBLIC_APP_VERSION: appVersion,
        NEXT_PUBLIC_APP_VERSION_NAME: appVersionName,
        NEXT_PUBLIC_APP_BRANCH: isProduction ? "" : branchName,
        NEXT_PUBLIC_APP_COMMIT: isProduction ? "" : (commitSha ?? ""),
        NEXT_PUBLIC_APP_DISPLAY_NAME: appMetadata.displayName,
        NEXT_PUBLIC_APP_REPOSITORY_URL: appMetadata.repositoryUrl,
    },
    experimental: {
        // Enables `forbidden()` / `forbidden.tsx`. Server-thrown errors lose their class
        // and message across the RSC boundary, so an interrupt is the only way a
        // permission failure can carry its own copy into production.
        authInterrupts: true,
        // Cache Components' default ("warning") implicitly validates every Page/layout
        // segment for instant navigation, which flags routes we haven't restructured yet
        // (e.g. the whole authenticated tree, blocked on `requireSession()`). Switch to
        // only validating segments that opt in explicitly via `export const instant`, so
        // the warning stops firing app-wide and we can turn it on route-by-route instead.
        instantInsights: {
            validationLevel: "manual-warning",
        },
    },
    typedRoutes: true,
};

// BotID adds the rewrites its challenge script needs (`src/instrumentation-client.ts`).
export default withContentCollections(withBotId(nextConfig));

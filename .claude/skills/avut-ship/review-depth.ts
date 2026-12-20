#!/usr/bin/env node
/**
 * review-depth — which review a change gets, used by /avut-develop-feature and /avut-ship.
 *
 * Review depth follows risk, not size. Standard is the default. A change becomes Thorough on its
 * own when it touches one of the areas below; `--thorough` / `--light` on the skills override it.
 *
 *   node .claude/skills/avut-ship/review-depth.ts [<diff range>]
 *       Classifies a branch's diff (default `origin/integration...HEAD`): the paths it changes,
 *       the lines it adds to source files, and, for access checks, the lines it removes.
 *       Prints `{ level, reasons }` as JSON.
 *
 *   node .claude/skills/avut-ship/review-depth.ts --files <path> [<path> ...]
 *       Classifies by paths alone, for a plan's Files lists before anything is built. A plan's
 *       text can still call for Thorough (a new `sendEmail` call, say): judge that by reading it.
 *
 * Runs under Node's built-in type stripping: no build step, no dependencies, no database.
 */
import { execFileSync } from "node:child_process";

export type Level = "Standard" | "Thorough";
export type Reason = { area: string; where: string };
export type DiffLine = { file: string; text: string };

/** Areas that make a change Thorough by the paths it touches. */
const PATH_RULES: { area: string; test: (path: string) => boolean }[] = [
    {
        area: "migration",
        test: (p) => p.startsWith("prisma/migrations/") || p === "prisma/schema.prisma",
    },
    {
        area: "permissions",
        test: (p) => p === "src/lib/permissions.ts" || p === "src/trpc/permissions.ts",
    },
    {
        area: "auth or route access",
        test: (p) =>
            p === "src/server/auth.ts" ||
            p.startsWith("src/server/auth-hooks/") ||
            p === "src/server/session.ts" ||
            p === "src/server/organization-access.ts" ||
            p === "src/server/system-admin-access.ts" ||
            p === "src/server/team-access.ts" ||
            p === "src/lib/auth-redirect.ts" ||
            p === "src/proxy.ts" ||
            p === "src/trpc/init.ts",
    },
    { area: "sendEmail", test: (p) => p === "src/server/email.ts" },
    { area: "deletes and purges", test: (p) => p === "src/server/services/trash.ts" },
];

/** The page-level access checks. Adding or removing one changes who can reach what. */
const ACCESS_CHECKS = {
    area: "auth or route access",
    test: /\b(requireTeam|requireSession\w*|requireSystemAdmin|requireOrganization\w*)\(/,
};

/** Areas that make a change Thorough by what it adds to source files. */
const LINE_RULES: { area: string; test: RegExp; skip?: (path: string) => boolean }[] = [
    { area: "sendEmail", test: /\bsendEmail\(/ },
    {
        area: "D4H writes",
        // A direct call (`client.PATCH(`, `fetchClient.PATCH as …`), or a call to a write helper.
        // `createD4H…SyncPlan` only reads the roster to build a plan.
        test: /\.(POST|PUT|PATCH|DELETE)\b|\b(patch|create|update|delete)D4H(?!\w*SyncPlan)\w*\(/,
        // The fake D4H server answers writes; it doesn't make them.
        skip: (p) => p.startsWith("src/server/d4h-api/demo/") || p.startsWith("src/lib/demo/"),
    },
    // Prisma-shaped deletes only: `Set` and `Map` `.delete(` are everywhere in UI code.
    { area: "deletes and purges", test: /\b(prisma|tx|db)\.\w+\.(delete|deleteMany)\(|\bpurge/i },
    ACCESS_CHECKS,
];

/**
 * Areas that make a change Thorough by what it removes from source files: a removed access check
 * or procedure line loosens or changes access to something that exists. A new procedure only adds
 * lines, so a new endpoint stays Standard, and the review checks its permissions.
 */
const REMOVED_LINE_RULES: { area: string; test: RegExp }[] = [
    ACCESS_CHECKS,
    {
        area: "auth or route access",
        test: /\b(organizationProcedure|systemAdminProcedure|authenticatedProcedure|closedAccountProcedure|publicProcedure)\b/,
    },
];

function isSource(path: string): boolean {
    return /^src\/.*\.(ts|tsx)$/.test(path) && !/\.test\.(ts|tsx)$/.test(path);
}

export function classify(
    paths: string[],
    added: DiffLine[] = [],
    removed: DiffLine[] = [],
): { level: Level; reasons: Reason[] } {
    const reasons: Reason[] = [];
    const seen = new Set<string>();
    const add = (area: string, where: string) => {
        const key = `${area}\0${where}`;
        if (!seen.has(key)) {
            seen.add(key);
            reasons.push({ area, where });
        }
    };

    for (const path of paths) {
        for (const rule of PATH_RULES) if (rule.test(path)) add(rule.area, path);
    }
    for (const { file, text } of added) {
        if (!isSource(file)) continue;
        for (const rule of LINE_RULES) {
            if (rule.skip?.(file)) continue;
            if (rule.test.test(text)) add(rule.area, file);
        }
    }
    for (const { file, text } of removed) {
        if (!isSource(file)) continue;
        for (const rule of REMOVED_LINE_RULES) if (rule.test.test(text)) add(rule.area, file);
    }
    return { level: reasons.length > 0 ? "Thorough" : "Standard", reasons };
}

/** The files, added lines and removed lines of a unified diff (`git diff -U0`). */
export function parseDiff(diff: string): { paths: string[]; added: DiffLine[]; removed: DiffLine[] } {
    const paths: string[] = [];
    const added: DiffLine[] = [];
    const removed: DiffLine[] = [];
    let file: string | null = null;
    let old: string | null = null;
    for (const line of diff.split("\n")) {
        if (line.startsWith("diff --git ")) {
            file = null;
            old = null;
        } else if (line.startsWith("--- ")) {
            // A deleted file has no `+++ b/` path; its old path is what changed.
            old = line.startsWith("--- a/") ? line.slice(6) : null;
            if (old && !paths.includes(old)) paths.push(old);
        } else if (line.startsWith("+++ ")) {
            file = line.startsWith("+++ b/") ? line.slice(6) : null;
            if (file && !paths.includes(file)) paths.push(file);
        } else if (file && line.startsWith("+")) {
            added.push({ file, text: line.slice(1) });
        } else if (old && line.startsWith("-")) {
            removed.push({ file: old, text: line.slice(1) });
        }
    }
    return { paths, added, removed };
}

function main(argv: string[]) {
    let result;
    if (argv[0] === "--files") {
        result = classify(argv.slice(1));
    } else {
        const range = argv[0] ?? "origin/integration...HEAD";
        // No rename detection: a pure rename has no `---`/`+++` lines. Fixed prefixes, whatever
        // the user's diff config says.
        const diff = execFileSync(
            "git",
            ["diff", "-U0", "--no-color", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/", range],
            { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
        );
        const { paths, added, removed } = parseDiff(diff);
        result = classify(paths, added, removed);
    }
    console.log(JSON.stringify(result, null, 2));
}

if (import.meta.main) main(process.argv.slice(2));

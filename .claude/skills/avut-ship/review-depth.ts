#!/usr/bin/env node
/**
 * review-depth — which review a change gets, used by /avut-develop-feature and /avut-ship.
 *
 * Review depth follows risk, not size. Standard is the default. A change becomes Thorough on its
 * own when it touches one of the areas below; `--thorough` / `--light` on the skills override it.
 *
 *   node .claude/skills/avut-ship/review-depth.ts [<diff range>]
 *       Classifies a branch's diff (default `origin/integration...HEAD`): the paths it changes,
 *       and the lines it adds to source files. Prints `{ level, reasons }` as JSON.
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
export type AddedLine = { file: string; text: string };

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
            p === "src/lib/auth.ts" ||
            p === "src/lib/auth-redirect.ts" ||
            p.startsWith("src/server/auth-hooks/") ||
            p === "src/server/team-access.ts" ||
            p === "src/proxy.ts" ||
            p === "src/trpc/init.ts",
    },
    { area: "sendEmail", test: (p) => p === "src/server/email.ts" },
    { area: "deletes and purges", test: (p) => p === "src/server/services/trash.ts" },
];

/** Areas that make a change Thorough by what it adds to source files. */
const LINE_RULES: { area: string; test: RegExp; skip?: (path: string) => boolean }[] = [
    { area: "sendEmail", test: /\bsendEmail\(/ },
    {
        area: "D4H writes",
        test: /\.(POST|PUT|PATCH|DELETE)\(/,
        // The fake D4H server answers writes; it doesn't make them.
        skip: (p) => p.startsWith("src/server/d4h-api/demo/") || p.startsWith("src/lib/demo/"),
    },
    { area: "deletes and purges", test: /\.(delete|deleteMany)\(|\bpurge/i },
    { area: "auth or route access", test: /\brequireTeam\(/ },
];

function isSource(path: string): boolean {
    return /^src\/.*\.(ts|tsx)$/.test(path) && !/\.test\.(ts|tsx)$/.test(path);
}

export function classify(paths: string[], added: AddedLine[] = []): { level: Level; reasons: Reason[] } {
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
    return { level: reasons.length > 0 ? "Thorough" : "Standard", reasons };
}

/** The files and added lines of a unified diff (`git diff -U0`). */
export function parseDiff(diff: string): { paths: string[]; added: AddedLine[] } {
    const paths: string[] = [];
    const added: AddedLine[] = [];
    let file: string | null = null;
    for (const line of diff.split("\n")) {
        if (line.startsWith("diff --git ")) {
            file = null;
        } else if (line.startsWith("--- a/")) {
            // A deleted file has no `+++ b/` path; its old path is what changed.
            const old = line.slice(6);
            if (!paths.includes(old)) paths.push(old);
        } else if (line.startsWith("+++ ")) {
            file = line.startsWith("+++ b/") ? line.slice(6) : null;
            if (file && !paths.includes(file)) paths.push(file);
        } else if (file && line.startsWith("+")) {
            added.push({ file, text: line.slice(1) });
        }
    }
    return { paths, added };
}

function main(argv: string[]) {
    let result;
    if (argv[0] === "--files") {
        result = classify(argv.slice(1));
    } else {
        const range = argv[0] ?? "origin/integration...HEAD";
        const diff = execFileSync("git", ["diff", "-U0", "--no-color", range], {
            encoding: "utf8",
            maxBuffer: 256 * 1024 * 1024,
        });
        const { paths, added } = parseDiff(diff);
        result = classify(paths, added);
    }
    console.log(JSON.stringify(result, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));

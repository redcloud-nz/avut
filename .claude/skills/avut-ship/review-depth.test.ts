import { describe, expect, it } from "vitest";

import { classify, parseDiff } from "./review-depth";

describe("classify", () => {
    it("is Standard for an ordinary UI change", () => {
        expect(classify(["src/modules/notes/components/note-card.tsx"], [])).toEqual({
            level: "Standard",
            reasons: [],
        });
    });

    it("is Thorough for a migration, permissions or auth by path", () => {
        const { level, reasons } = classify([
            "prisma/migrations/20261221000000_x/migration.sql",
            "src/lib/permissions.ts",
            "src/proxy.ts",
        ]);
        expect(level).toBe("Thorough");
        expect(reasons.map((r) => r.area)).toEqual(["migration", "permissions", "auth or route access"]);
    });

    it("is Thorough for added sendEmail, D4H write, delete and requireTeam lines", () => {
        const { reasons } = classify(
            ["src/server/services/a.ts"],
            [
                { file: "src/server/services/a.ts", text: "    await sendEmail({ to })" },
                { file: "src/server/services/a.ts", text: "    await client.PATCH('/v3/x')" },
                { file: "src/server/services/a.ts", text: "    ctx.prisma.note.deleteMany({})" },
                { file: "src/server/services/a.ts", text: "    const r = await (fetchClient.PATCH as Fn)(" },
                { file: "src/server/services/a.ts", text: "    await requireTeam(slug)" },
            ],
        );
        expect(reasons.map((r) => r.area)).toEqual([
            "sendEmail",
            "D4H writes",
            "deletes and purges",
            "auth or route access",
        ]);
    });

    it("is Thorough for the real auth and access files", () => {
        const { reasons } = classify(["src/server/auth.ts", "src/server/organization-access.ts"]);
        expect(reasons.map((r) => r.where)).toEqual(["src/server/auth.ts", "src/server/organization-access.ts"]);
    });

    it("is Thorough for a call to a D4H write helper", () => {
        expect(
            classify([], [{ file: "src/server/services/i3.ts", text: "await patchD4HEquipmentItem(token, id, body)" }])
                .reasons,
        ).toEqual([{ area: "D4H writes", where: "src/server/services/i3.ts" }]);
    });

    it("doesn't count building a D4H sync plan as a write", () => {
        expect(classify([], [{ file: "src/trpc/routers/teams-router.ts", text: "createD4HSyncPlan(ctx, team)" }]).level).toBe(
            "Standard",
        );
    });

    it("covers requireOrganization and requireSessionAllowingClosed", () => {
        const file = "src/app/x/page.tsx";
        expect(classify([], [], [{ file, text: "await requireOrganization(slug)" }]).level).toBe("Thorough");
        expect(classify([], [], [{ file, text: "await requireSessionAllowingClosed()" }]).level).toBe("Thorough");
    });

    it("leaves Set and Map deletes alone", () => {
        expect(classify([], [{ file: "src/modules/x/list.tsx", text: "next.delete(id)" }]).level).toBe("Standard");
    });

    it("is Thorough when an access check or a procedure line is removed, not when one is added", () => {
        const file = "src/trpc/routers/notes.ts";
        expect(classify([], [{ file, text: "list: organizationProcedure({ note: ['view'] })" }]).level).toBe(
            "Standard",
        );
        expect(classify([], [], [{ file, text: "list: organizationProcedure({ note: ['view'] })" }]).reasons).toEqual([
            { area: "auth or route access", where: file },
        ]);
        expect(classify([], [], [{ file: "src/app/x/page.tsx", text: "await requireOrganizationWith(slug)" }]).level).toBe(
            "Thorough",
        );
    });

    it("ignores tests, docs and the fake D4H server", () => {
        expect(
            classify(
                [],
                [
                    { file: "src/server/services/a.test.ts", text: "sendEmail(x)" },
                    { file: "docs/patterns/x.md", text: "prisma.x.delete()" },
                    { file: "src/server/d4h-api/demo/router.ts", text: "app.POST('/x')" },
                ],
            ).level,
        ).toBe("Standard");
    });

    it("lists each area once per file", () => {
        const { reasons } = classify(
            [],
            [
                { file: "src/a.ts", text: "prisma.a.delete()" },
                { file: "src/a.ts", text: "tx.b.delete()" },
            ],
        );
        expect(reasons).toEqual([{ area: "deletes and purges", where: "src/a.ts" }]);
    });
});

describe("parseDiff", () => {
    it("reads paths, added and removed lines, including a deleted file's path", () => {
        const diff = [
            "diff --git a/src/a.ts b/src/a.ts",
            "--- a/src/a.ts",
            "+++ b/src/a.ts",
            "@@ -1 +1 @@",
            "-old",
            "+new line",
            "diff --git a/src/b.ts b/src/b.ts",
            "--- a/src/b.ts",
            "+++ /dev/null",
            "@@ -1 +0,0 @@",
            "-gone",
            "diff --git a/src/c.ts b/src/c.ts",
            "--- /dev/null",
            "+++ b/src/c.ts",
            "@@ -0,0 +1 @@",
            "+added",
        ].join("\n");
        expect(parseDiff(diff)).toEqual({
            paths: ["src/a.ts", "src/b.ts", "src/c.ts"],
            added: [
                { file: "src/a.ts", text: "new line" },
                { file: "src/c.ts", text: "added" },
            ],
            removed: [
                { file: "src/a.ts", text: "old" },
                { file: "src/b.ts", text: "gone" },
            ],
        });
    });
});

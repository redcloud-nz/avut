/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { render } from "@react-email/components";

import I3AuditRequestEmail, {
    i3AuditRequestSubject,
    type I3AuditRequestEmailProps,
} from "./i3-audit-request";

const props: I3AuditRequestEmailProps = {
    organization: { name: "Acme SAR" },
    member: { name: "John Smith" },
    team: { name: "Alpha Team" },
    bundle: { name: "Responder" },
    requestedBy: "Ana Lee",
    formUrl: "https://www.avut.nz/forms/chch-cdem/d4h-i3-self-audit/TOKEN123",
    // 11:00 on Wednesday 9 December in Auckland (NZDT, UTC+13): still the 9th there.
    expiresAt: new Date("2026-12-08T22:00:00Z"),
    timeZone: "Pacific/Auckland",
    recipientEmail: "john@example.com",
};

describe("i3AuditRequestSubject", () => {
    it("names the bundle", () => {
        expect(i3AuditRequestSubject(props.bundle)).toBe("Self-audit: Responder");
    });
});

describe("I3AuditRequestEmail", () => {
    it("greets the member and names the sender, bundle, team and org", async () => {
        const text = await render(<I3AuditRequestEmail {...props} />, { plainText: true });

        expect(text).toContain("Hi John Smith,");
        expect(text).toContain("Ana Lee has asked you to check your Responder equipment");
        expect(text).toContain("Alpha Team (Acme SAR)");
        expect(text).toContain("john@example.com");
    });

    it("renders the link and its expiry in the org's time zone", async () => {
        const text = await render(<I3AuditRequestEmail {...props} />, { plainText: true });
        expect(text).toContain("The link works until Wed 9 Dec 2026.");

        const html = await render(<I3AuditRequestEmail {...props} />);
        expect(html).toContain(
            'href="https://www.avut.nz/forms/chch-cdem/d4h-i3-self-audit/TOKEN123"',
        );
    });
});

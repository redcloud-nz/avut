/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

interface AVUTForm {
    formKey: string;
    name: string;
    description: string;
}

export const I3IssueItemsForm = {
    formKey: "i3-issue",
    name: "D4H I3 Issue Items Form",
    description: "Form for issuing items in the D4H I3 module.",
} as const satisfies AVUTForm;

export const I3ReturnItemsForm = {
    formKey: "i3-return",
    name: "D4H I3 Return Items Form",
    description: "Form for returning items in the D4H I3 module.",
} as const satisfies AVUTForm;

/** A D4H member's I3 audit, answered over an emailed link with no account. */
export const I3AuditForm = {
    formKey: "d4h-i3-audit",
    name: "D4H I3 Audit Form",
    description: "Form for a D4H member to check the I3 bundle items they hold and need.",
} as const satisfies AVUTForm;

/** An I3 audit an equipment officer does for one D4H member, outside any campaign. */
export const I3StandaloneAuditForm = {
    formKey: "d4h-i3-standalone-audit",
    name: "D4H I3 Standalone Audit Form",
    description: "Form for an officer to check the I3 bundle items one D4H member holds and needs.",
} as const satisfies AVUTForm;

export const forms = [
    I3IssueItemsForm,
    I3ReturnItemsForm,
    I3AuditForm,
    I3StandaloneAuditForm,
] as const;

/**
 * The forms only their own procedures may change. The generic form procedures refuse them, even for
 * the instance's owner: deleting an audit's instance would delete its request with it, and saving
 * one would rewrite the snapshot it was started from.
 */
export const managedFormKeys: string[] = [I3AuditForm.formKey, I3StandaloneAuditForm.formKey];

export type FormKey = (typeof forms)[number]["formKey"];

export const FormKey = {
    schema: z.enum(forms.map((form) => form.formKey)),
};

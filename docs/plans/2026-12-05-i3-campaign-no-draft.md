# I3 audit campaigns: drop the Draft state

**Date:** 2026-12-05
**Issue:** [#661](https://github.com/redcloud-nz/avut/issues/661)
**Branch:** `feat/i3-campaign-no-draft`, worktree `.claude/worktrees/i3-campaign-no-draft` (dev port 3106)
**DB:** two migrations on a branch DB. Run `npm run db:branch i3-campaign-no-draft` before the first `migrate dev` (task 1). The second (task 7) drops columns. #639 also migrates this module, so build it after this merges.
**Written against:** integration @ f9adfa39

A `Member` audit campaign starts as a Draft, and sending it ends the Draft. But sending happens to each member, so the same action follows different rules before and after the send: adding, removing, officer take-over, and Discard against Delete. This change drops the campaign-level Draft. Every campaign is live from creation, and only its members are sent or not. `I3AuditRequest` already has its own `sentAt` and `deliveryStatus`, so most of the work is removing code.

## Decisions

From the issue:

1. **Every campaign is live from creation.** `I3AuditCampaign.sentAt` and `sentById` go. `Member` and `Officer` campaigns follow the same rules for everything except email.
2. **Adding members never emails anyone.** New and re-added members of a `Member` campaign are `Unsent` ("Not sent"), or `NoEmail` when D4H has no email for them. This covers re-adding a withdrawn member, who until now was emailed at once.
3. **Send emails every member who hasn't been sent theirs.** A confirmation gives the count first, and Send can be used again after adding more people. As now, it first refreshes names and emails from D4H, so a `NoEmail` member whose email has since been added in D4H gets theirs.
4. **An officer can do any member's audit at any time.** `claimRequest` and `getRequestForm` stop looking at the campaign's send.
5. **One action takes a member off the campaign.** A member who has never been emailed and has no answers has their request and form instance deleted. Anyone else is withdrawn, and their answers are kept, as now.
6. **Discard goes.** Delete (to the Rubbish bin) covers it, and is still offered only while the campaign has no submitted audits.
7. **The list and the page lose Draft,** and the campaign-wide sent date and sender.

Settled while planning:

8. **The send guard moves to the members.** `sendCampaign` locks the campaign row (`lockCampaign`, without its `sentAt` condition). It reads the members to send to under that lock and moves them to `Pending`/`NoEmail` in the same transaction. A second send waits on the lock, then finds nobody left. So nobody is emailed twice. A campaign with no members is refused with the current "Add members…" message. One whose members have all been sent theirs is refused with "Everyone in Audit Campaign X has been sent theirs".
9. **Who Send sends to** is one server-side filter, `toSendWhere`, exported from the service. It takes members who:
   - are not withdrawn
   - aren't held by an officer (`formInstance.userId: null`)
   - have no submitted audit
   - have either `deliveryStatus` `Unsent` or `NoEmail`, or `Failed` with `sentAt: null` (a first send that failed, or the rest of a send that an archive cut short)

   This is deliberately not built from `statusOf`. A re-added member is `Unsent` but shows as `Opened`. The campaign summary carries two counts from the same `where`: `toSend` (members with an email) and `toSendNoEmail`. Send shows while `toSend + toSendNoEmail > 0`. The dialog says "Email N members" and, when `toSendNoEmail > 0`, "M have no email in D4H; their emails are checked again". A campaign where only no-email members are left still offers Send, since D4H may have an email for them by now, and the server refuses it with the existing "D4H has no email for any member" message.

10. **"Never emailed and no answers"** (decision 5) means all of:
    - `sentAt === null` and `openedAt === null`
    - `tokenHash === null` (so not a `Pending` send that may have gone out)
    - no `I3Audit`
    - no officer holding the form
    - the form instance never saved since it was created (`formInstance.updatedAt` equals `createdAt`), so an officer's answers on a form handed back by a failed resend aren't deleted

    Anyone else is withdrawn. Writes that update the form instance with no answers in them (a claim or a hand-back) also count as "saved", so such a member is withdrawn too. That is the safe side.

11. **The requester is per member** (the user's choice). A new `I3AuditRequest.sentById` (relation `sentBy`, `onDelete: SetNull`) is written to the sender wherever the link's token is written, at the `Pending` write in `sendRequest`. So a send and a resend both record it. The member's form page reads `request.sentBy` for "Requested by" in place of `campaign.sentBy`. There is no backfill: these tables aren't in production, and a dev link already sent shows the unknown-sender text until it's resent.
12. **Resend also sends a member who has never been sent theirs.** `resendRequest` accepts an `Unsent` member with an email. Otherwise a member an officer held and gave up on could never get theirs. A member's ⋮ shows **Send** while their `sentAt` is null and **Resend** once it isn't. Both are still refused for `NoEmail` members, withdrawn members, and in an `Officer` campaign.
13. **One router procedure removes a member.** `removeRequest` returns `{ campaignId, outcome: "Removed" | "Withdrawn" }`, and the `withdrawRequest` and `discardCampaign` procedures go. In the service, `removeRequest` decides between deleting and withdrawing. `withdrawRequest` becomes an internal helper, and `discardCampaign` is deleted. Both paths keep `ctx.logEvent` inside their transaction: `Delete` for a removed member, `Update` for a withdrawn one.
14. **Add members starts with everyone ticked only when the campaign has no members** (withdrawn ones not counted). Until now it did that on a Draft.
15. **Archive, restore and delete work on any campaign.** `changeStatus` loses its Draft check and its `sentAt: { not: null }` guard. A campaign that was never sent goes to the Rubbish bin and is purged like any other.
16. **`addMembers` no longer needs `send`.** Its gate becomes `i3Audit: ["update"]` in the router and in `mayAddMembers`. Both I3 roles hold both permissions, so nobody's access changes.
17. **D4H token handling is unchanged.** Create, add and send still need the caller's own token (`getConfiguredD4HAccessToken`, which is refused with PRECONDITION_FAILED otherwise). Resend, remove, claim, archive and delete don't need one.
18. **The campaign columns are dropped last.** Every commit must pass `npm run check`. So task 1 only adds a column, and group A stops writing to `I3AuditCampaign.sentAt`/`sentById` and stops branching on them, but keeps them in the outputs so the UI still compiles. Tasks 5–6 stop reading them, and task 7 drops the columns and removes what's left. Task 7 is all removal, so it comes after the visual checkpoint.

## Tasks

### Review group A: data layer

- [x] **1. Add `I3AuditRequest.sentById`** feat(d4h-i3): record who sent each audit request (#661)
  - **Files:** `prisma/schema.prisma`, a new migration from `migrate dev` (never hand-written).
  - **Do:** decision 11. Add `sentById String?` and `sentBy User? @relation("i3_audit_request_to_sent_by", fields: [sentById], references: [id], onDelete: SetNull)`, with its back-relation on `User`. Run `npm run db:branch i3-campaign-no-draft` first (stop this worktree's dev server). Then, **with permission**, run `npm run prisma migrate dev --name i3_audit_request_sent_by` and `npx prisma generate`.
  - **Done when:** the migration applies on the branch DB, `npm run prisma migrate status` is clean, and `npm run check` passes.

- [x] **2. Send, add and resend without Draft** feat(d4h-i3): send, add and resend audit campaigns without Draft (#661)
  - **Files:** `src/server/services/i3-audit-campaigns.ts` (+ `.test.ts`), `src/server/services/i3-audit-public.ts` (+ `.test.ts`), `src/lib/schemas/i3-audit.ts`, `src/server/services/i3-audit-submit.ts` (comment only).
  - **Do:** decisions 2, 3, 8, 9, 11 and 12.
    - `lockCampaign` drops its `sentAt` parameter and condition, and locks on `status: "Active"` alone. Update every caller, including `i3-officer-audits.ts`. `i3-audit-submit.ts` doesn't call it, so only its comment that names it changes.
    - `sendCampaign` works as decision 8 says, using the exported `toSendWhere` (decision 9). It no longer writes the campaign's `sentAt`/`sentById`. The campaign-level log entry becomes `Audit Campaign X sent to N members`.
    - `addMembers` drops `isDraft`, the send after the transaction, and the `deps` parameter if nothing else needs it. `I3AuditAddResult` becomes `{ campaignId, added, noEmail }`.
    - `resendRequest` accepts an `Unsent` member with an email.
    - `sendRequest` writes `sentById: ctx.userId` with the token at the `Pending` write.
    - In `i3-audit-public.ts`, "Requested by" comes from `request.sentBy`.
    - The campaign summary gains `toSend` and `toSendNoEmail` (decision 9). Keep its `sentAt`/`sentByName` for now (decision 18).
    - Rewrite the module header and every doc comment that mentions Draft, citing this plan's decisions in place of decision 10 of the campaigns plan. Fix the comments on `I3AuditDeliveryStatus` and `I3AuditRequestStatus`.
  - **Done when:** `npm run check` passes, and tests show:
    - two sends in turn email each member once
    - a send after adding more emails only the new members
    - a send with nobody left to send to is refused, and an empty campaign gets the "Add members" refusal
    - a send skips a member an officer holds, and includes one whose first send failed
    - adding to a campaign that has been sent emails nobody
    - resending an `Unsent` member sends their link and records `sentById`
    - the public page names the request's sender
    - `toSend`/`toSendNoEmail` count a re-added member

- [x] **3. Remove, delete and take-over without Draft** feat(d4h-i3): remove, delete and take over audit members without Draft (#661)
  - **Files:** `src/server/services/i3-audit-campaigns.ts` (+ `.test.ts`), `src/server/services/i3-officer-audits.ts` (+ `.test.ts`).
  - **Do:** decisions 4, 5, 6, 10, 13 and 15.
    - `removeRequest` reads what decision 10 needs and either deletes the member or withdraws them, returning the outcome. Run the delete under `lockCampaign`, and re-check the decision-10 conditions under the lock. If one no longer holds, withdraw instead.
    - An already withdrawn member is still refused.
    - Delete `discardCampaign`.
    - `changeStatus` loses its Draft check and its `sentAt` guard.
    - `createCampaign` stops setting `sentAt` for `Officer` campaigns.
    - `claimRequest` drops its "hasn't been sent" check, and `getRequestForm` stops depending on it. Keep `campaign.sentAt` in `I3AuditRequestForm` until task 7.
    - Delete the `stampSent`/`sendAndStamp` test helpers task 2 added in the service and router tests. Rewrite the Draft doc comments left on `createCampaign`, `removeRequest`, `withdrawRequest`, `changeStatus` and archive/restore/delete.
  - **Done when:** `npm run check` passes, and tests show:
    - removing a member who was never sent deletes them
    - removing a member is a withdraw when they were sent, have a `Pending` token, have an audit, are held by an officer, or have a form an officer saved and that was handed back by a failed resend
    - a campaign that was never sent can be deleted and archived
    - an officer can claim an `Unsent` member's form in a `Member` campaign

- [x] **4. Router and effects** feat(d4h-i3): one remove for audit members, no discard or withdraw procedures (#661)
  - **Files:** `src/trpc/routers/i3-audit-campaigns-router.ts` (+ `.test.ts`), `src/client/i3-audit-campaigns-effects.ts`, and `src/modules/d4h-i3/components/audit-campaigns/campaign-content.tsx` and `add-members-dialog.tsx` and `readd-request-dialog.tsx`, only as far as the new output types need to compile.
  - **Do:**
    - The campaign summary output gains `toSend`/`toSendNoEmail`.
    - The `addMembers` output follows the new result (remove task 2's `sent: 0, failed: 0, inactive: 0` shim), with its gate as in decision 16 (`mayAddMembers` too). `readd-request-dialog.tsx` reads that result: it no longer says the member was emailed or warns that the email failed; it says they're re-added and will get theirs at the next Send (or have no email in D4H).
    - `removeRequest` outputs `{ campaignId, outcome }`.
    - Remove the `withdrawRequest` and `discardCampaign` procedures and their effects. In the UI files, unmount the discard and withdraw dialogs and delete `discard-campaign-dialog.tsx` and `withdraw-request-dialog.tsx`. Task 5 rewires the ⋮.
    - `removeRequest`'s effects are the old remove and withdraw effects together.
    - `sendCampaign`'s effects also invalidate `getRequestForm`, since a send changes `hasLiveLink`. Rewrite its "no longer a Draft" comment.
    - Update the JSDoc `@throws` lines.
  - **Done when:** `npm run check` passes, and the router tests cover both of `removeRequest`'s outcomes and the new counts.

_Review group A ends._

### Review group B: UI (`visual`)

- [x] **5. Campaign page** `visual` feat(d4h-i3): campaign page without Draft, one Remove, per-member Send (#661)
  - **Files:** `src/modules/d4h-i3/components/audit-campaigns/campaign-content.tsx`, `campaign-labels.ts`, `remove-request-dialog.tsx`, `campaign-resend-dialog.tsx`, `request-audit-content.tsx`, `src/modules/d4h-i3/components/audits/officer-audit-return.test.tsx` if it needs it.
  - **Do:** follow `docs/patterns/detail-page-actions.md` and `docs/patterns/mutation-dialog.md`.
    - No Draft badge, no Sent row on the record card, and no Discard.
    - Delete is offered on any campaign that isn't Deleted and has no audits.
    - Send shows for a `Member` campaign that is Active, when the caller has `maySend` and `toSend + toSendNoEmail > 0` (decision 9).
    - `campaignStatuses(auditor)` drops `isDraft`. A `Member` campaign can show both `Unsent` and `WithOfficer`.
    - Each member's ⋮:
      - **Audit** is offered whenever the campaign is Active.
      - A single **Remove** replaces Remove and Withdraw.
      - **Send** or **Resend** per decision 12.
      - **Re-add** stays as now.
    - The Remove dialog says what will happen: "Take X off this campaign", then either "They haven't been emailed, so their request is deleted" or "Their link stops working and their answers are kept; you can add them again". The client predicts which, using the same fields as decision 10 from the request summary. Its toast reports the outcome the server returned.
    - `request-audit-content.tsx` loses the "hasn't been sent yet" closed reason.
  - **Done when:** `npm run check` passes. On a campaign with members who were never sent, sent, held by an officer, and submitted, the ⋮ items and the Remove dialog read as above.

- [x] **6. List, dialogs and help card** `visual` feat(d4h-i3): campaign list, add, send and create dialogs without Draft (#661)
  - **Files:** `campaign-list.tsx`, `add-members-dialog.tsx`, `send-campaign-dialog.tsx`, `create-campaign-dialog.tsx`, `content/help/d4h-i3/audits.mdx`.
  - **Do:**
    - The list drops its Sent/Draft column.
    - Add members never says it will email, and starts with everyone ticked only on an empty campaign (decision 14). Its success toast reports how many were added and how many have no email.
    - The send dialog takes its counts from `toSend`/`toSendNoEmail` (decision 9) and drops the "no longer a Draft" text.
    - The create dialog's description drops "a Draft, or live".
    - The help card covers adding members, then **Send** (again after adding more people), **Remove** (deletes or withdraws, as above), and that an officer can do any member's audit.
  - **Done when:** `npm run check` passes, and the list, Add members, Send and Create read as above.

_Review group B ends: visual checkpoint._

### Review group C: removal

- [x] **7. Drop the campaign's `sentAt`/`sentById`** refactor(d4h-i3): drop the audit campaign's sent stamp (#661)
  - **Files:** `prisma/schema.prisma`, a new migration, `src/server/services/i3-audit-campaigns.ts`, `i3-officer-audits.ts`, `src/trpc/routers/i3-audit-campaigns-router.ts`, and the test fixtures that set them: `i3-audit-campaigns.test.ts`, `i3-officer-audits.test.ts`, `i3-audits.test.ts` (about lines 202 and 598), `i3-audits-router.test.ts` (about lines 213 and 638), `i3-audit-campaigns-router.test.ts`, `public-forms-router.test.ts`, `trash.test.ts`, `trash-router.test.ts`, and `officer-audit-return.test.tsx:76`; also `.claude/skills/avut-test-in-browser/test-data.sh` (its `i3-audits` kind reads the campaign's `sentAt`: show who sent to how many instead, or drop the column), and `request-audit-content.tsx`'s request-form type.
  - **Do:** decision 18. Drop `I3AuditCampaign.sentAt`, `sentById` and `sentBy`, and the back-relation on `User`. Remove them from every select, type and output schema, `I3AuditRequestForm.campaign.sentAt` included, and from the fixtures. Rewrite the `withdrawnAt` doc comment ("from a sent campaign"). The `migrate dev` drops columns, so it stops at the data-loss prompt when run non-interactively. **The user runs it** on the branch DB. Then `npx prisma generate`, and review the generated SQL.
  - **Done when:** `npm run check -- --all` passes, `npm run prisma migrate status` is clean, and `grep -rn "sentByName\|campaign.sentAt" src` finds nothing.

## Docs impact

The audits help card (task 6) changes, and the campaign list, campaign page and send/remove dialog screenshots change. Campaigns aren't in any `content/docs/` guide yet; the future audits guide should describe the flow without Draft.

## Out of scope

- Backfilling `I3AuditRequest.sentById` for links already sent (decision 11).
- #639's rework of the self-audit form.
- Any change to `Officer` campaigns beyond losing their stored "sent" stamp.

## Parked

## Review notes

- **`addMembers` timestamps (task 3):** set `createdAt` and `updatedAt` explicitly to one `now` in `addMembers`' `formInstance.createMany`, with a comment pointing at `isUntouched`. Add a test that adds a member through `addMembers`, then removes them and gets `outcome: "Removed"`. Decision 10's "never saved" check then no longer depends on Prisma giving both timestamps one shared `now`. — done in fix(d4h-i3): add-member timestamps, double-send guard, toSend for Member campaigns (#661)
- **Double send (task 2):** `resendRequest` and a `sendCampaign` can both email the same `Unsent` member. Pass the delivery status `resendRequest` read into `sendRequest`, and guard its `Pending` `updateMany` on it. If the write matches 0 rows, throw `ConflictError`: "sent meanwhile". — done in fix(d4h-i3): add-member timestamps, double-send guard, toSend for Member campaigns (#661)
- **`toSend` on `Officer` campaigns (task 2):** `countToSend` counts members of `Officer` campaigns too. Filter it to `auditor: "Member"`, or say in the `toSend` JSDoc that it only means something for `Member` campaigns. — done in fix(d4h-i3): add-member timestamps, double-send guard, toSend for Member campaigns (#661)

# Self Audit Campaigns: archive and delete sent campaigns

**Date:** 2026-11-30
**Branch:** `feat/self-audit-archive` in `.claude/worktrees/self-audit-archive` (dev server port 3106)
**DB:** no migration; shared `avut`. `SelfAuditCampaign.status` is already a `RecordStatus` (`Active`/`Archived`/`Deleted`, default `Active`) that nothing reads yet.
**Written against:** integration @ 561d03dc
**Source:** [#589](https://github.com/redcloud-nz/avut/issues/589), parked from [2026-11-27-self-audit-campaigns.md](2026-11-27-self-audit-campaigns.md).

A sent Self Audit Campaign can't be removed today: discard is Draft-only, and the team trash's purge blocker counts every campaign, so a deleted team that ever ran a self-audit can never be purged. This adds archive (and restore) and delete-to-Rubbish-bin for sent campaigns, and lets a team's purge take its deleted campaigns with it.

## Decisions

1. **Archive + delete, sent campaigns only** (chosen by the user). A Draft keeps today's hard "Discard draft" and can't be archived or deleted. A sent `Active` campaign can be archived (→ `Archived`) or deleted (→ `Deleted`); an `Archived` one can be restored (→ `Active`, "Restore" as for teams) or deleted. A `Deleted` one comes back only through the Rubbish bin's Recover, to `Active`, as bundles do; its own page offers nothing.
2. **Read-only unless Active.** Every campaign write (send, resend, add members, remove, withdraw, re-add, apply fixes) refuses a campaign that isn't `Active` with a `ValidationError` naming the status. `lockCampaign` adds `status: "Active"` to its `updateMany` guard, so an archive or delete that lands between a write's read and its lock makes the write a `ConflictError`. Writes that don't go through `lockCampaign` get `campaign: { status: "Active" }` in their own guard: `withdrawRequest`'s `updateMany`, `resendRequest`, `applyFixes`, `sendCampaign`'s claim, and the send loop's token write. The send loop's token write today reads a zero count as `"Withdrawn"`; it gains a separate outcome for an inactive campaign (its own message, and the loop stops sending once it sees it), so an archive mid-send isn't reported as a withdrawal. Reads (campaign page, answers dialog, needs report and CSV, differences) keep working for every status.
3. **Status changes** (archive, restore, delete, recover) use the interactive `$transaction`: guarded `updateMany` on the expected `status` (and `sentAt: { not: null }`), `ConflictError` on a zero count, then `ctx.logEvent(…, tx)`, as `withdrawRequest` does, so a lost race writes no log entry. None of them touch D4H, so they need no D4H token, and the read-only gating doesn't depend on `campaign-d4h-gate`.
4. **Links stop working** (chosen by the user). `findRequestByToken` (`self-audit-public.ts`) adds `campaign: { status: "Active" }`, so an archived or deleted campaign's links read as `LINK_NOT_VALID`, like a withdrawn member's. Tokens aren't cleared, so restoring or recovering brings back any link that hasn't expired. Submitted answers are kept throughout.
5. **Rubbish bin entry.** `selfAuditCampaign` joins `src/lib/trash-registry.ts` (label "Self Audit Campaign", objectType `SelfAuditCampaign`, href the campaign page). Self-audit is for system admins only, with no org permission resource, so the registry's `permission` becomes a union with a `"systemAdmin"` sentinel. The three readers of `entity.permission` branch on it: `listTrash`'s filter and `requireDeletePermission` (`trash-router.ts`, checking `ctx.auth.user.role === "admin"`, with its own error message), and `RubbishNavGate` (through a small `useIsSystemAdmin` hook reading `trpc.user.getSession`, which the authenticated layout already fetches). `trash-list.tsx` has no per-entity gate. The auto-purge loops over `handlers`, so it picks the type up. A non-member system admin can't reach any `/orgs/[slug]` page (`requireOrganization`), so the bin being membership-gated loses nothing.
6. **Campaign purge** (the trash handler's `purge`): in one `$transaction`, delete the campaign's requests' form instances (which cascades the requests), the campaign, and the `Purge` log entry. No purge blocker. `D4HTask.formInstanceId` is `SetNull`.
7. **Team purge** (chosen by the user): the team's `purgeBlocker` counts only campaigns whose `status` isn't `Deleted`; its message says a system admin needs to delete the sent campaigns or discard the drafts first. The team's `purge` reads its `Deleted` campaigns' ids and names first, then in the same `$transaction` as the team delete removes their form instances (`selfAuditRequest: { campaignId: { in } }`) and the campaigns by `id: { in }`, with one `Purge` entry per campaign through `purgeLog`. `teamId`'s `NoAction` stays the backstop: a campaign recovered in between fails the team delete and rolls the whole purge back.
8. **Logging.** Archive, restore and delete log `Archive`, `Restore` and `Delete` on `SelfAuditCampaign`, as `teams.ts` does; recover logs `Recover`, as `I3Bundles.recover` does. All exist in `src/lib/schemas/log-entry.ts`.
9. **Service surface** (`self-audit-campaigns.ts`): `archiveCampaign`, `restoreCampaign`, `deleteCampaign`, `recoverCampaign`. The summary gains `status: RecordStatus`. `listCampaigns` leaves out `Deleted` ones. `requireCampaignById` still returns a `Deleted` campaign (the Rubbish bin links to its page).
10. **List** (`campaign-list.tsx`, chosen by the user): "Status" becomes the RecordStatus column (Active/Archived), filtered to Active by default, as `teams-list.tsx` does. Today's Draft/Sent column goes: the existing Sent column already says it, showing the date or "Draft" (make it so if it doesn't).
11. **Campaign page** (`campaign-content.tsx`), per `docs/patterns/detail-page-actions.md`: a `RecordCardMenu` (`primary`) on the record card holds the record actions, hidden not disabled: on a Draft, Discard (moved from `Saratoga.Actions`); on a sent Active campaign, Archive and Delete; on Archived, Restore and Delete; on Deleted, nothing (recovery is from the Rubbish bin). Each is a `?action=archive|restore|delete|discard` confirm per `docs/patterns/mutation-dialog.md` (`archive-team.tsx` is the nearest example); after delete, navigate to the list. On a non-`Active` campaign the header actions (Add members, Send) and the member rows' write actions (Resend, Remove, Withdraw, Re-add) are hidden; View stays. The record card shows a Status row, and an archived or deleted campaign shows a one-line notice above the table. `strandedAction` also clears write actions on a non-Active campaign, and archive/restore/delete/discard when the status doesn't allow them. Apply fixes on the Differences page is hidden when not `Active`.

## Tasks

### Review group 1: data layer

- [x] **1a. Service: archive, restore, delete, recover; status in the summary** (feat(self-audit): archive, restore, delete and recover sent campaigns)
  - **Files:** `src/server/services/self-audit-campaigns.ts` (+ test).
  - **Do:** Decisions 1, 3, 8 and 9. Follows `src/server/services/CLAUDE.md` and `docs/patterns/transactional-writes.md`.
  - **Done when:** tests: archive a sent campaign (status, log entry) / rejected on a Draft / rejected when already archived; restore; delete from Active and from Archived / rejected on a Draft; recover a Deleted one to Active / rejected when not Deleted; a lost race is a `ConflictError` with no log entry; `listCampaigns` omits Deleted and carries `status`. `npm run check` passes.

- [x] **1b. Service: Active-only writes and links** (feat(self-audit): keep archived and deleted campaigns read-only). Notes: `applyFixes` checks status only up front (its writes go to D4H, so an archive mid-apply doesn't stop it); a send or add cut short by an archive just reports fewer sent.
  - **Files:** `src/server/services/self-audit-campaigns.ts` (+ test), `src/server/services/self-audit-public.ts` (+ test).
  - **Do:** Decisions 2 and 4.
  - **Done when:** tests: send, resend, add, remove, withdraw and apply fixes each rejected on an Archived campaign; the send loop's inactive-campaign outcome is distinct from Withdrawn; a link on an archived campaign is `LINK_NOT_VALID` and works again after restore. `npm run check` passes.

- [x] **2. Rubbish bin: campaign entry, system-admin gate, team purge** (feat(self-audit): Rubbish bin entry for deleted campaigns; team purge takes them along). Notes: the team purge's deletes also filter on `status: "Deleted"`, so a campaign recovered in between trips the `NoAction` backstop instead of being deleted; fix-now found here: `trash-router`'s `callerRoles` rejected a stored `owner` role, so the bin threw for owners (own commit, `parseStoredRoles`).
  - **Files:** `src/lib/trash-registry.ts`, `src/server/services/trash.ts` (+ test), `src/trpc/routers/trash-router.ts` (+ test if one exists), `src/modules/org-admin/components/trash/rubbish-nav-gate.tsx`, new `src/hooks/use-is-system-admin.ts`, `src/client/trash-effects.ts` (a `selfAuditCampaign` entry, and the `team` entry also invalidating `trpc.selfAuditCampaigns.pathFilter()`, since a team purge now removes campaigns).
  - **Do:** Decisions 5, 6 and 7.
  - **Done when:** tests: a Deleted campaign is listed, recovered and purged (form instances and requests gone, `Purge` logged); a team with an Active or Archived campaign is blocked; a team with only Deleted campaigns purges and takes them with it, one `Purge` each (the existing `trash.test.ts` case that refuses even a Deleted campaign flips); the trash router hides and refuses `selfAuditCampaign` for a non-admin owner and allows a system admin. `npm run check` passes.

- [x] **3. Router procedures and effects** (feat(self-audit): archive, restore and delete procedures)
  - **Files:** `src/trpc/routers/self-audit-campaigns-router.ts` (+ test), `src/client/self-audit-campaigns-effects.ts`.
  - **Do:** `archiveCampaign`, `restoreCampaign`, `deleteCampaign` on `selfAuditProcedure`, each `{ campaignId }`; `status` in `SelfAuditCampaignSummary`. Effects invalidate the list and the campaign, and the trash list for delete. Follows `src/trpc/CLAUDE.md`.
  - **Done when:** router tests: each procedure calls through and is refused for a non-admin; `npm run check` passes.

### Review group 2: UI (visual checkpoint at the end)

- [x] **4. List: archived campaigns behind the filter** `visual` `mechanical` (feat(self-audit): archived campaigns behind the list's status filter)
  - **Files:** `src/modules/d4h-i3/components/self-audit-campaigns/campaign-list.tsx`, `campaign-labels.ts` if the labels live there.
  - **Do:** Decision 10 as confirmed, following `teams-list.tsx`'s status column and default `columnFilters`.
  - **Done when:** the list hides Archived by default and shows it through the filter; `npm run check` passes.

- [x] **5a. Campaign page: record card ⋮ and its dialogs** `visual` (feat(self-audit): archive, restore and delete from the campaign card's menu). Notes: Discard takes the `delete` hotkey verb (no `discard` verb; never shown with Delete); dialogs mount in `campaign-content.tsx` as the page's others do.
  - **Files:** `campaign-content.tsx`, new `archive-campaign-dialog.tsx`, `restore-campaign-dialog.tsx`, `delete-campaign-dialog.tsx`, `discard-campaign-dialog.tsx` (opened from the ⋮ now), in `src/modules/d4h-i3/components/self-audit-campaigns/`.
  - **Do:** Decision 11's ⋮, dialogs and Status row. Delete's confirm says the campaign goes to the Rubbish bin and its links stop working.
  - **Done when:** the ⋮ shows Discard on a Draft, Archive + Delete when sent, Restore + Delete when archived, nothing when deleted; `npm run check` passes.

- [x] **5b. Campaign page: read-only when not Active** `visual` (feat(self-audit): campaign pages read-only unless Active). Notes: the notice sits just under the record card, above the status strip; a read-only Differences page hides the fix checkboxes as well as Apply.
  - **Files:** `campaign-content.tsx`, `campaign-differences.tsx`.
  - **Do:** Decision 11's hidden write actions, notice, `strandedAction` and Apply fixes.
  - **Done when:** an archived campaign shows no write actions, the notice, and no Apply fixes; a stale `?action=resend…` on it is cleared; `npm run check` passes.

## Docs impact

Rubbish bin may now list Self Audit Campaigns (system admins only). Otherwise none: self-audit campaigns are system-admin only, with no guide page or help card (`help-cards.test.ts` exempts their routes).

## Out of scope

- Archiving or deleting a Draft (Discard covers it).
- Moving campaign pages under `/teams/[slug]`.

## Parked

- Move Add members and Send from `Saratoga.Actions` into an `ActionsCard` in the secondary column, per `docs/patterns/detail-page-actions.md`. Dropped (user, 2026-12-01).

## Review notes

- `self-audit-campaigns-router.ts`: move `deleteCampaign` above `discardCampaign` (alphabetical order).
- `sendRequests` stopping on `Inactive` (self-audit-campaigns.ts ~969): the unreached requests keep `Pending` with no token, so after a restore they read as sent. Mark them `Failed` (as `markFailed` does) so Resend applies, and carry the `inactive` count in `SelfAuditSendResult`/`SelfAuditAddResult` and the router output so the toast can say how many weren't sent.
- Delete and Discard dialogs open from the card ⋮ but have no focus fallback on Cancel/Escape: give both a `returnFocusRef` prop like archive/restore, pass `menuTriggerRef`, fix the "needs no fallback" comment (`mutation-dialog.md` → Returning focus without a DialogTrigger).
- `campaign-differences.tsx`: `<label htmlFor={checkboxId}>` points at a checkbox that isn't rendered when `!canApply`; drop `htmlFor` then.
- `campaign-content.tsx` `isRequestAction` repeats the request verbs: derive `RequestAction` and the parser list from one `REQUEST_ACTIONS` const and use it there.

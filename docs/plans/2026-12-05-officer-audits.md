# Officer audits

**Date:** 2026-12-05
**Issue:** [#631](https://github.com/redcloud-nz/avut/issues/631) (after #633 and #630, both merged)
**Branch:** `feat/officer-audits`, worktree `.claude/worktrees/officer-audits` (dev port 3106)
**DB:** none. `I3AuditCampaign.auditor`, `I3Audit.recordedById`, nullable `I3Audit.campaignId`/`requestId` and `FormInstance.userId` all exist already, so shared `avut`.
**Written against:** integration @ 21e35f01

An I3 audit can only be answered by the member, through an emailed link. This lets an equipment officer fill one in, in the app, three ways: in an `Officer` campaign, by taking over one member of a `Member` campaign, and as a standalone audit with no campaign. Every path ends in an `I3Audit` with `auditor: Officer` and `recordedById` set, so Differences, Needs and Apply fixes work unchanged.

## Decisions

From the issue: anyone holding the `i3Audit` permission can do any officer audit, and no one is assigned; a resubmit updates the existing `I3Audit` while its campaign is Active; a standalone audit is fixed once submitted; every path works in org and team scope.

Settled while planning:

1. **An `Officer` campaign has no Draft.** It's live from creation: `createCampaign` sets `sentAt` and `sentById` as it creates it, because "sent" is what every later rule (withdraw rather than remove, archive, delete, the Needs and Differences links) reads as "live". The UI says "Started", not "Sent". Nothing in it is ever emailed: added members are `Unsent` whether or not D4H has an email for them, and `sendCampaign` and `resendRequest` refuse it.
2. **An officer holds a request's form by claiming it.** Claiming sets the request's `FormInstance.userId` to the officer, puts the form in Draft, and clears `tokenHash` and `expiresAt`, so the emailed link stops working. Saving and submitting are refused unless the caller holds the form. Another officer can claim it from them; the first officer's next save is then refused rather than overwriting. Answers so far are kept, the member's included. `openedAt` is left alone: it records the member opening their form.
3. **A member's own submitted audit can't be taken over.** A request whose `I3Audit` has `auditor: Member` refuses a claim, even while the member is changing it. An officer who disagrees does a standalone audit. One with `auditor: Officer` can be claimed again, to resubmit.
4. **Resend, or withdraw and re-add, hands a taken-over member back.** Both clear `FormInstance.userId`, and the member gets a new link with the answers as they stand. If the officer had submitted, the member's form opens on those answers, and a resubmit makes the audit the member's own (`auditor: Member`, `recordedById: null`).
5. **New request status `WithOfficer`** ("With officer"), after `Editing` and before `Opened`: an officer holds the form and it has never been submitted. It's a TypeScript status only, not a database enum.
6. **Standalone draft.** A `FormInstance` with its own form key, owned by the officer, whose `formData` holds the whole snapshot (team, D4H team, member, bundle, templates, held items) beside the answers. The snapshot is written once, at the start, and a save only replaces the answers. Starting again for the same team, member and bundle returns the officer's open draft. Only its owner sees it.
7. **The generic form procedures refuse audit forms.** Giving an audit's form instance a `userId` would otherwise let `forms.deleteFormInstance` delete it, which cascades to the `I3AuditRequest`, and let `forms.saveFormInstanceData` rewrite a standalone draft's snapshot.
8. **Permissions.** Claiming, saving and submitting a request's form need `i3Audit: ["update"]`. Everything about standalone drafts needs `i3Audit: ["create"]`. A campaign's `create` and `addMembers` gates don't change.
9. **D4H token.** Creating a campaign, adding members and starting a standalone audit read D4H with the officer's own token, as now. Filling in and submitting a form don't.

## Tasks

### Review group A: groundwork

- [x] **1. Shared submit** refactor(d4h-i3): share the I3 audit submit between members and officers
  - **Files:** new `src/server/services/i3-audit-submit.ts`; `src/server/services/i3-audit-public.ts` (+ `.test.ts`).
  - **Do:** move `isI3AuditComplete`, `pruneI3AuditResponse` and `assertKnownI3AuditVariants` out of `i3-audit-public.ts`, unchanged. Add one function that prunes and checks an answer (throwing the same `ValidationError`s), and one that returns the request submit's transaction writes (campaign lock, form instance, request, `I3Audit` upsert), taking who submitted it (`auditor`, `recordedById`) and the extra `where` guards. `openedAt` is set only by a member's submit. `submitI3AuditByToken` uses both. Guard every member write against a claim: submit, save and reopen each require `userId: null` on the form instance, and submit also requires the request's `tokenHash` to be the link's. When one is refused, check the link again first, so a claimed form reads as a dead link and not as "already been sent in".
  - **Done when:** `npm run check` passes; the existing public tests pass with only their imports changed; new tests claim the form after the link lookup and before the write, for submit, save and reopen, and see each refused as a dead link with nothing written.

- [x] **2. Protect audit forms** fix(forms): refuse audit forms in the generic form procedures
  - **Files:** `src/lib/forms.ts`, `src/server/services/forms.ts` (+ `.test.ts`), `src/trpc/routers/forms-router.ts` (+ `.test.ts`).
  - **Do:** decision 7. Add the standalone form (`d4h-i3-standalone-audit`) beside `I3AuditForm`, and a set naming both as managed by their own procedures. `saveInstance`, `deleteFormInstance`, `saveFormInstanceItemData` and `deleteFormInstanceItem` treat an instance with a managed key as not found (or, for a save under a managed key, a `ConflictError`). Correct `listSubmittedInstances`'s comment, which says audit instances have no user.
  - **Done when:** `npm run check` passes; a test per procedure shows an audit's form instance owned by the caller is refused and unchanged.

- [x] **3. Officer campaigns** feat(d4h-i3): create audit campaigns that officers fill in
  - **Files:** `src/server/services/i3-audit-campaigns.ts` (+ `.test.ts`), `src/trpc/routers/i3-audit-campaigns-router.ts` (+ `.test.ts`), `src/lib/schemas/i3-audit.ts`, `src/modules/d4h-i3/components/audit-campaigns/campaign-labels.ts` (the new status's entries only, to typecheck).
  - **Do:** decisions 1 and 5. `createCampaign` takes `auditor` (default `Member`). `addMembers` on an `Officer` campaign emails no one, including a re-added member. `sendCampaign` and `resendRequest` refuse with a `ValidationError` that says officers fill this campaign in. Campaign summaries gain `auditor`. Request summaries gain `officer: { id, name } | null` (from the form instance's user) and `auditedBy: I3Auditor | null` (the audit's `auditor`). `statusOf` gains `WithOfficer`.
  - **Done when:** `npm run check` passes; tests cover the live-from-create fields, adding members with and without an email and `sendEmail` never called, both refusals, and `statusOf`'s new place in the order.

### Review group B: officer audits

- [x] **4. Claim, save, submit** feat(d4h-i3): let an officer fill in a campaign member's audit
  - **Files:** new `src/server/services/i3-officer-audits.ts` (+ `.test.ts`); `src/server/services/i3-audits.ts` (+ `.test.ts`); both audit routers (+ tests); `src/client/i3-audit-campaigns-effects.ts`; `src/modules/d4h-i3/components/audits/audit-content.tsx` (the renamed field only).
  - **Do:** decisions 2, 3 and 8. In `i3AuditCampaigns`, add `getRequestForm`, `claimRequest`, `saveRequestForm` and `submitRequestForm`, all `i3Audit: ["update"]`.
    - `getRequestForm` returns the campaign (id, name, status, auditor, team id), the member, bundle name, templates, held items, answers, form status, who holds the form, whether an emailed link is live, and the audit's id and auditor.
    - `claimRequest` runs in one transaction that locks the campaign row while Active, as `lockCampaign` does, and is guarded on the request not being withdrawn, the campaign being live (`sentAt` set) and the request having no `auditor: Member` audit. It returns the form as `getRequestForm` does. Logged against the request: "Audit for <member> taken over" when it ended a live link, otherwise "Audit for <member> started".
    - `saveRequestForm` writes only a Draft the caller holds, on an Active campaign, for a member not withdrawn. `ConflictError` otherwise. Not logged.
    - `submitRequestForm` uses task 1's writes with `auditor: "Officer"`, `recordedById: ctx.userId`, guarded on the caller holding the form. Logged against the `I3Audit` as the member's submit is.
    - `I3AuditDetail.isMemberEditing` becomes `editing: { by: I3Auditor; officerName: string | null } | null`: `Member` as now, `Officer` while an officer holds a reopened form on an Active campaign. `I3AuditDetail` also gains `requestId` (null for a standalone audit).
    - Effects: claim writes the returned form into the `getRequestForm` cache and invalidates `getCampaign`, `listCampaigns` and `getAudit`. Save writes the answers into that cache as it's sent, as `saveDraftFormInstanceMutation` in `src/client/form-queries.ts` does, so returning to the form never seeds it from older answers. Submit invalidates all four, plus `listAudits`, `getRequestAnswers`, `getNeedsReport`, `listAuditDifferences` and `listCampaignDifferences`. The existing `withdrawRequest`, `addMembers`, `resendRequest`, `archiveCampaign` and `restoreCampaign` effects invalidate `getRequestForm` too.
  - **Done when:** `npm run check` passes; tests cover each guard above, `openedAt` left alone, two officers (the first one's save refused after the second claims), and a resubmit updating the same `I3Audit`. The router tests' permission tables include the four procedures.

- [x] **5. Hand back to the member** feat(d4h-i3): hand a taken-over audit back to its member
  - **Files:** `src/server/services/i3-audit-campaigns.ts` (+ `.test.ts`), `src/server/services/i3-audit-public.test.ts`.
  - **Do:** decision 4. `resendRequest`, and `addMembers` for a re-added member of a `Member` campaign, clear `FormInstance.userId` before the link is sent. `sendRequest`'s claim also requires `formInstance: { userId: null }`, so a campaign send still working through its members doesn't email one an officer has just taken over. That's its own outcome: a campaign send counts it with the withdrawn ones, and `resendRequest` says an officer has the form.
  - **Done when:** `npm run check` passes; tests cover hand-back by resend and by re-add, a failed resend reading as Failed, the member's resubmit making the audit their own, and a claim landing during a campaign send and during a resend.

- [x] **6. Standalone audits** feat(d4h-i3): add standalone officer audits
  - **Files:** `src/lib/schemas/i3-audit.ts`, `src/server/services/i3-officer-audits.ts` (+ `.test.ts`), `src/server/services/i3-audit-campaigns.ts` (extract the linked-team check `createCampaign` makes, for both to use), `src/trpc/routers/i3-audits-router.ts` (+ `.test.ts`), `src/client/i3-audits-effects.ts`, `src/server/services/trash.ts` and `user-accounts.ts` (+ tests).
  - **Do:** decisions 6, 8 and 9. A Zod schema for the draft's `formData`. In `i3Audits`, add `startDraft` (team, bundle, D4H member), `getDraft`, `listDrafts` (optional `teamId`), `saveDraft`, `submitDraft` and `discardDraft`, all `i3Audit: ["create"]`. Only `submitDraft` is logged, as with the other draft forms.
    - `startDraft` snapshots with `snapshotTemplates`, `readTeamRecipients` and `snapshotCampaignMembers`. `ValidationError` if the member isn't in the D4H team or the bundle has nothing to check for that team.
    - `saveDraft`'s effects write the answers into the `getDraft` cache, as task 4's save does.
    - `submitDraft` prunes and checks as task 1 does, then in one transaction moves the form out of Draft (guarded on owner and Draft), creates the `I3Audit` with no campaign or request, and logs it. The team must still exist in the organization. `bundleId` is null if the bundle has since been purged. Nothing can change the audit afterwards.
    - Purging a team deletes the standalone drafts for it, matched on the `formData` team id. Purging a user deletes theirs, since no one else could see or discard them.
  - **Done when:** `npm run check` passes; tests cover resuming a draft, another officer's draft reading as not found, a save that can't alter the snapshot, submit (once only), a purged bundle, discard, both purges, and the permission tables.

### Review group C: UI (visual, one checkpoint at the end)

- [x] **7. The officer's form** `visual` feat(d4h-i3): add the officer's audit form page
  - **Files:** `src/components/i3-audit/i3-audit-form.tsx`, `i3-audit-member.tsx`; `src/hooks/use-debounced-autosave.ts`; `src/lib/i3-audit-validate.ts` (+ `.test.ts`) for the messages that say "you"; new `src/modules/d4h-i3/components/audits/officer-audit-form.tsx` and `src/modules/d4h-i3/components/audit-campaigns/request-audit-content.tsx`; new `page.tsx` under `orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]/` and the same path under `teams/[slug]/`; `src/components/docs/help-cards.test.ts` (opt-outs until task 10).
  - **Do:** give `I3Audit_Form` a voice, member (default, wording unchanged) or officer: "Do they still have this?", "Issued Equipment Audit", "Submit audit", and no greeting, login or link text. `officer-audit-form.tsx` wraps it with autosave and submit, taking the save and submit calls as props so task 9 reuses it; follow `I3Audit_MemberDraft` (cancel the queued save before a submit, flush on hide, refetch on `CONFLICT`). Unlike that page, this one is left and returned to inside the app: give `useDebouncedAutosave` an option to flush on unmount (it drops a pending save now), and remount the form from the cache each time the page is shown again, since `cacheComponents` keeps a left route mounted. Move `toResponseData` out of `i3-audit-member.tsx` for both to use. The page shows the form when the caller holds a Draft. Otherwise it shows a card with one button that claims it, saying what that does: the emailed link stops working, or another named officer is on it, or the submitted answers will be changed. A member's own submitted audit, a withdrawn member or an inactive campaign gets a card with no button. Submitting goes to the audit's page. Page shape per `docs/patterns/detail-page-data-fetching.md`; the trail is `Audit Campaigns › <campaign>`. The team page follows `teams/[slug]/d4h-i3/audits/[audit_id]/page.tsx`, with `notFound()` for another team's campaign, and both pages 404 a request that isn't in the URL's campaign. Run `npx next typegen`.
  - **Done when:** `npm run check` passes; the member's page and the demo read as before; in the browser, an edit followed at once by an in-app link survives leaving and returning, and officer A, then B, then A again shows A the answers B saved.

- [x] **8. Campaign screens** `visual` feat(d4h-i3): show officer campaigns and take over a member
  - **Files:** in `src/modules/d4h-i3/components/audit-campaigns/`: `create-campaign-dialog.tsx`, `campaign-content.tsx`, `campaign-list.tsx`, `campaign-status-strip.tsx`, `campaign-labels.ts`, `add-members-dialog.tsx`, `readd-request-dialog.tsx`, `withdraw-request-dialog.tsx`, `campaign-resend-dialog.tsx`, `campaign-member-dialog.tsx`; `src/modules/d4h-i3/components/audits/audit-content.tsx`.
  - **Do:** New Campaign asks "Who does the audit?", **Member** (default) or **Officer**, each with a line of explanation. On an `Officer` campaign's page: no Send or Resend, "Started" for "Sent", "Not started" for `Unsent`, and no dialog or notice that mentions email or links. A row's ⋮ gets **Audit** there (claims an unclaimed form and goes straight to it; otherwise opens task 7's page), and **Fill in for them** on a live `Member` campaign, which opens that page. Both are hidden when a claim would be refused, and for a viewer without `i3Audit: ["update"]`. The status strip keeps eight tiles on a `Member` campaign (`Unsent` only on a Draft, `WithOfficer` only once sent) and shows Withdrawn, Submitted, Editing, With officer and Not started on an `Officer` one. Resending to a member an officer has taken over says it takes the form back, naming the officer. The member dialog and the audit page's "Being changed" notice name the officer when it's an officer. An officer-recorded audit on an Active campaign gets a **Change answers** action on its page, placed per `docs/patterns/detail-page-actions.md`.
  - **Done when:** `npm run check` passes.

- [x] **9. Standalone screens** `visual` feat(d4h-i3): start a standalone audit from Audits and the bundle comparison
  - **Files:** `src/modules/d4h-i3/components/audits/audit-list.tsx`, new `create-audit-dialog.tsx`, `draft-audits.tsx` and `draft-audit-content.tsx` beside it; `src/modules/d4h-i3/components/bundles/bundle-member-comparison.tsx`; new `page.tsx` under `orgs/[slug]/d4h-i3/audits/drafts/[instance_id]/` and the same path under `teams/[slug]/`; the two `audits/page.tsx` files (prefetch); `src/components/docs/help-cards.test.ts` (opt-outs until task 10).
  - **Do:** "New Audit" on the Audits list, following `docs/patterns/mutation-dialog.md` and `create-campaign-dialog.tsx`: team (fixed in team scope), then member (the team's D4H members, in a searchable picker if the module already has one), then bundle. It starts the draft and opens it. The caller's open drafts sit above the table, each with Continue and Discard, and nothing shows when there are none. ("Audit this member" on the one-person comparison was built, then moved to #532 at the visual checkpoint.) The draft page reuses task 7's form; its trail is `Audits`. Everything is gated on `i3Audit: ["create"]`.
  - **Done when:** `npm run check` passes.

- [x] **10. Help card and the inspect stub** chore(d4h-i3): document officer audits and remove the inspect stub
  - **Files:** `content/help/d4h-i3/audits.mdx`, `src/components/docs/help-cards.test.ts`; delete `src/app/(wrapper)/(authenticated)/orgs/[slug]/d4h-i3/inspect/page.tsx`; the comment in `src/modules/d4h-i3/components/sidebar-menu.tsx`; `i3Item`'s `inspect` in `src/lib/permissions.ts` (statement and both I3 roles).
  - **Do:** add the four new routes to the card and drop them, and `inspect`, from the opt-outs. Cover officer campaigns, filling in for a member and New Audit within the 250-word limit, trimming what's there. Run `npx next typegen` and `npx content-collections build`.
  - **Done when:** `npm run check` passes; `git grep inspect -- src` shows nothing left of the stub.

- [x] **11. Out-of-date forms** `visual` fix(d4h-i3): refuse a save from an out-of-date officer audit form
  - **Files:** `src/server/services/i3-officer-audits.ts` (+ `.test.ts`), both audit routers (+ tests), `src/client/i3-audit-campaigns-effects.ts`, `src/client/i3-audits-effects.ts`, `officer-audit-form.tsx`, `request-audit-content.tsx`, `draft-audit-content.tsx` and `officer-audit-return.test.tsx` in `src/modules/d4h-i3/components/`.
  - **Do:** an officer with the same form open on two devices (or tabs) can overwrite their own answers, because the server checks who holds the form and not which version they have. Both campaign forms and standalone drafts have this.
    - `getRequestForm`, `claimRequest` and `getDraft` return the form's version (`FormInstance.updatedAt`, unless something else writes it). Saving and submitting send the version the answers are based on, and the guarded write requires it to match. A stale one is a `ConflictError`, with nothing written. A save returns the new version. No migration.
    - **A form must never refuse its own saves.** Autosaves can overlap, a flush on leaving or page hide can go out while a save is in flight, a submit can follow a save, and a save can land with its response lost. Work out how each stays in order before writing code. If a version alone can't do it, choose the simplest scheme that can, and say why in the report.
    - The cache's answers and version are always written together, so a form never starts from one save's answers with another's version.
    - After a refusal, refetch, show the newer answers in the form, and toast "This audit was changed somewhere else. Showing the latest answers." If another officer has taken the form, the card shows as now.
    - When a refetch (a return to the window, say) brings a newer version and nothing is unsaved, the form shows the newer answers without being asked.
  - **Done when:** `npm run check` passes; tests cover a stale save and a stale submit refused with nothing written, for both kinds of form; overlapping saves from one form all accepted; and a newer version reaching an open form with nothing unsaved, but not replacing unsaved edits.

- [x] **12. Rename a campaign** `visual` feat(d4h-i3): rename an audit campaign
  - **Files:** `src/server/services/i3-audit-campaigns.ts` (+ `.test.ts`), `src/trpc/routers/i3-audit-campaigns-router.ts` (+ `.test.ts`), `src/client/i3-audit-campaigns-effects.ts`; in `src/modules/d4h-i3/components/audit-campaigns/`, new `update-campaign-dialog.tsx` and `campaign-content.tsx`; `content/help/d4h-i3/audits.mdx` only if it fits the 250-word limit.
  - **Do:** `updateCampaign` (`i3Audit: ["update"]`) changes the name only, required here, with the same limit as New Campaign. Only an Active campaign can be renamed, Draft or live: an Archived or Deleted one is refused, as its page already says to restore it first. Log the change with the old and new name, as the other record updates do. Effects refresh everywhere a campaign's name shows: its page, the list, its audits and the open officer forms. The record card gets the pencil (`RecordCardEditButton`) per `docs/patterns/detail-page-actions.md`, hidden when the campaign isn't Active or the viewer lacks the permission, opening a dialog per `docs/patterns/mutation-dialog.md`. Follow `src/modules/d4h-i3/components/bundles/update-bundle.tsx`.
  - **Done when:** `npm run check` passes; tests cover a rename on a Draft and a live campaign, an empty name, an Archived and a Deleted campaign, another organization's campaign, and the permission table.

**Checking it:** the admin test account only reaches a team with no D4H link, so the self-check covers org scope, and the user looks at team scope and anything that reads D4H.

## Docs impact

Officer audits (officer campaigns, filling in for a member, standalone audits): part of the new `d4h-i3/audits` guide already listed for #630, with the New Campaign, campaign page, officer form and New Audit screenshots.

## Out of scope

- A Needs report across standalone audits (the issue's "Later").
- Assigning officers, or reminding them.
- Editing, archiving or deleting a submitted standalone audit.
- "Audit this member" on the bundle comparison, and opening that comparison in a popup: #532.
- A printable sheet (the scratch `equipment-check` route).

## Parked

- Retry a failed autosave and keep showing that it failed, on every form that saves as you go: filed as #651.

## Review notes

- (task 6) `startDraft` in `src/server/services/i3-officer-audits.ts`: two overlapping starts can create two drafts for the same team, member and bundle. Look for an open draft again and create in one transaction, under an advisory lock on the officer, team, member and bundle.
- (task 9) `startDraft` refuses a member the New Audit picker offers when they were only just added in D4H: the picker reads D4H live, `startDraft` reads a member list cached for hours. Re-read with `fresh: true` when the member isn't in the cached list.
- (tasks 8, 9) `create-audit-dialog.tsx` (the `router.push` in the mutation's own `onSuccess`) and `handleStartAudit` in `campaign-content.tsx`: an officer who cancels or leaves while an audit is starting is still taken to it. Navigate only if the component is still mounted and showing, as the form pages do by putting the push on the `mutate` call.
- (task 10) `content/help/d4h-i3/audits.mdx`: a member's ⋮ has **Remove** only on a draft campaign. Sent campaigns and every officer campaign show **Withdraw**.
- (task 7) `request-audit-content.tsx`: after a refused save, taking the form back shows "Error" beside Submit until the next save. Call `save.reset()` when the claim succeeds.
- (task 11) `request-audit-content.tsx`: browser Back to a page loaded before the officer claimed the form shows the claim card again until a refetch lands, and pressing it drops their unsaved answers. Put `gcTime: Infinity` back on that query, beside `refetchOnMount: "always"`.
- (task 11) `officer-audit-form.tsx`: after a refused save is replaced by newer answers, the first new edit shows "Error" for a moment. Call `resetSave()` when the form starts from a new copy. This may cover the task 7 note about taking the form back, which 5318a1ed may already have fixed.
- (task 11) `useWorkingCopy` in `src/client/i3-audit-answers.ts`: add the user's id to the working copy's key, so a different officer signing in without a page reload can't see the last one's answers.

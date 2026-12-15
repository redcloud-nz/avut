# I3 audit form as a checklist, sizes for needs

**Date:** 2026-12-06
**Issue:** [#639](https://github.com/redcloud-nz/avut/issues/639) (follow-up from #633)
**Branch:** `feat/i3-audit-checklist`, worktree `.claude/worktrees/i3-audit-checklist`
**DB:** adds a migration: `npm run db:branch i3-audit-checklist` before task 1's `migrate dev`
**Written against:** integration @ 0f2d23b2

The self-audit form (member and officer) becomes a checklist: each held item is one tap,
**Correct**, unless something's wrong with it. Only then does the form ask more. A member who needs
something gives a size, not a variant. Differences, Apply fixes, the audit's Needs card and the
campaign's Needs Report follow the new answers.

No new D4H-token path: audits already require D4H, and a variant's size is local. The variant
procedures already carry `i3Template: ["update"]` and `ctx.logEvent`.

## Decisions

1. **Held item rows** (D4H says the member has it): the description and serial, then two buttons,
   **✓ Correct** and **Something's not right**. Correct asks nothing more, except what the record
   is missing (`I3AuditHeldItem.problems`: the serial, or the variant), asked inline as today.
2. **Something's not right** asks "What's not right?", each choice opening only its own fields:
   - **I don't have it**: then "Do you need one?" (yes/no), and a size if yes. **Exclusive**:
     choosing it clears the other issues, and choosing another clears it.
   - **It's a different model or size**: the variant picker (with Other), filled in with D4H's
     variant. Offered only when the template has variants.
   - **The serial is different**: a serial field, filled in with D4H's serial.
   - **It needs replacing**: "Same size or a different one?", and the size if different.
     The last three combine freely. "It needs replacing" sits here even though the record is right
     (decided 2026-12-06): it keeps every row to two buttons.
3. **Bundle rows D4H has nothing for**: "I have one" / "I don't have one" / "Not sure". I have one
   asks the variant (when the template has variants) and the serial (when `requireSN`), which feed
   the Unrecorded → create difference as now. I don't have one asks "Do you need one?" and a size.
   Held rows have no "Not sure".
4. **Variant size:** an optional free-text `size` on `I3TemplateVariant`, set in the Add/Update
   Variant dialogs. A snapshot carries each offered variant's size, and the template's `sizeOptions`
   become the distinct sizes of its offered variants, sorted naturally (`Intl.Collator` numeric).
   With options, the size is a required chip pick; with none, an optional typed size. A size is
   asked wherever a need is, so `I3AuditTemplate.sized` is dropped. No template-level size list.
5. **"Same size"** resolves, wherever needs are shown, to the size of the variant they have: the
   variant they answered when one was asked (record problem or the "different model" issue), else
   the held item's snapshot variant. With no size there, `Same as <what they have>`: the answered
   variant's label, else the held description (e.g. "Same as Blundstone 991"). A missing row has no
   "same".
6. **Needs are counted by template and size**, not variant: the officer picks the model. The audit's
   Needs card is Item, Size, Why; the campaign's Needs Report groups by template then size (Template,
   Size, Count, Members), and its CSV is Template, Size, Member, Reason, Notes. Reason comes from the
   issue: `replace` → Replacement; `not-held`, or a missing row's need → Has none.
7. **Details that differ** become differences as they do today when the form asked for them: a
   different real variant is a `Variant` difference (SetVariant task); a different serial is a
   `Serial` difference (SetSerial task); I don't have it is `NotHeld` (Mark lost). A different model
   picked as **Other** is a `Variant` difference with no fix, state `info`, detail
   `D4H: <brand model>; they said something else: <notes>`.
8. **A stored field always means "asked and answered".** Submit clears every field not in
   `visibleFields` (so a pre-filled serial from an un-ticked issue, a size after switching to same
   size, a `need` after un-ticking not-held are dropped). Drafts keep them while the member edits.
   Anything that reads a draft's answers (the summary, for an officer reading an unsubmitted form)
   reads only visible fields.
9. **Existing audit data is deleted, not upgraded** (decided 2026-12-06). Audits aren't in
   production; dev and preview hold test data only. So the new shapes replace the old outright, with
   no old-shape parsing. Before the branch DB is made (task 1), and on the preview DB before this
   ships (it held none: no audit was ever run there, checked 2026-12-09), delete every I3 audit
   record, in this order (`I3Audit` blocks the others with NoAction):
   ```sql
   DELETE FROM i3_audits;
   DELETE FROM i3_audit_requests;
   DELETE FROM i3_audit_campaigns;
   DELETE FROM form_instances WHERE "formKey" IN ('d4h-i3-audit', 'd4h-i3-standalone-audit');
   ```
   (`I3AuditForm` and `I3StandaloneAuditForm` in `src/lib/forms.ts`). Each run on a shared DB is the user's, or needs
   their go-ahead that time.
10. The demo's "Using my own" stays demo-only, on missing rows only.
11. A template "comes in sizes" (`comesInSizes`) when it has size options or any variants. One
    with no variants (a whistle) asks no size and no "same size or different?": its need reads
    `NO_SIZE`. A size is required only when there are options to pick from (`sizeRequired`).
    Both are worked out from the snapshot's template, so there's no `sizeOptional` field and no
    migration. Added at the first visual checkpoint.

## The new answer

Held and missing answers become two schemas in `src/lib/schemas/i3-audit.ts`, replacing
`replace`, `replaceWith` and `wantVariantId`:

| Field       | Held | Missing | Meaning                                                                                               |
| ----------- | ---- | ------- | ----------------------------------------------------------------------------------------------------- |
| `check`     | ✓    |         | `"correct" \| "not-right" \| null`                                                                    |
| `issues`    | ✓    |         | `I3AuditIssue[]`: `"not-held" \| "details" \| "serial" \| "replace"`, no duplicates, `not-held` alone |
| `has`       |      | ✓       | `"yes" \| "no" \| "unsure" \| null`                                                                   |
| `serial`    | ✓    | ✓       | The record's missing serial, a different serial, or a missing row's                                   |
| `variantId` | ✓    | ✓       | The record's missing variant, a different variant, or a missing row's (`other`, `any` as now)         |
| `need`      | ✓    | ✓       | After "I don't have it" / "I don't have one": do they need one                                        |
| `sameSize`  | ✓    |         | After "It needs replacing"                                                                            |
| `size`      | ✓    | ✓       | The size wanted (a need, or a replacement in a different size)                                        |
| `notes`     | ✓    | ✓       |                                                                                                       |

`src/lib/i3-audit-validate.ts` holds the helpers everything else reads through, so no other file
interprets `check`, `issues` or `has` itself:

- `visibleFields` / `answerErrors`: per row kind, decisions 1–4. `visibleFields` is the "asked
  fields" every reader uses.
- `holds(...)`: `"yes" | "no" | "unsure" | null`, whether they have it. Held: null unanswered, `"no"`
  with `not-held`, else `"yes"`. Missing: `has`.
- `wantsOne(...)`: held, `replace` in `issues`, or `not-held` with `need`; missing, `has: "no"` with
  `need`.
- `needSize(...)`: the size a need is for (decision 5; `sameSize: null` reads `size`; `NO_SIZE` when
  blank).
- `needReason(...)`: decision 6.

## Tasks

### Group A — data layer

- [x] **1. Variant size.**
  - **Files:** `prisma/schema.prisma`, a new migration, `src/lib/schemas/i3-template-variant.ts`,
    `src/trpc/routers/i3-router.ts` (`createTemplateVariant`, `updateTemplateVariant`) and
    `i3-router.test.ts`, `src/modules/d4h-i3/components/templates/add-variant.tsx` (defaults only).
  - **Do:** first, the decision 9 delete on shared `avut` (the user runs it or OKs it). Then add
    `size String?` to `I3TemplateVariant`. Before `migrate dev`, `npm run db:branch
i3-audit-checklist` (stop this worktree's dev server; ask the user to stop theirs and Prisma
    Studio), then ask permission for `npm run prisma migrate dev --name i3_template_variant_size`.
    Add `size: z.string().trim().max(50).nullable()` to the variant schema and `modifiableSchema`'s
    `pick` (blank → null). Both procedures write `size` in their `data:` blocks; the update's log
    diff picks it up from the schema. Add `size: null` to the Add dialog's `defaultValues` so it
    still validates before task 4 shows the field.
  - **Done when:** router tests round-trip `size` on create and update, and the update logs it;
    `npm run check` passes.
- [x] **2. Sizes in the snapshot.**
  - **Files:** `src/lib/schemas/i3-audit.ts` (`I3AuditVariant`, `I3AuditTemplate`),
    `src/server/services/i3-audit-snapshot.ts` (+ test): `I3AuditVariantSource` and the variant
    reads around lines 268 and 362.
  - **Do:** `I3AuditVariant` gets `size: z.string().nullable()`. `buildI3AuditSnapshot` copies each
    offered variant's size and sets `sizeOptions` per decision 4 and
    `sizeOptional: sizeOptions.length === 0`. Drop `sized` from `I3AuditTemplate` and every reader
    (`visibleFields` asks a size wherever a need is; demo data). Update `buildI3AuditSnapshot`'s doc
    comment.
  - **Done when:** snapshot tests cover a template with sized variants, one with unsized variants,
    and one with none; `npm run check` passes.
- [x] **3a. The new answer, beside the old.**
  - **Files:** `src/lib/schemas/i3-audit.ts` (+ test), `src/lib/i3-audit-validate.ts` (+ test).
  - **Do:** add the held and missing answer schemas, `I3AuditIssue` and the helpers in
    [The new answer](#the-new-answer), as new exports alongside the current ones (nothing switched
    yet, so everything still compiles). Add the submit-time clear of hidden fields (decision 8) as a
    helper.
  - **Done when:** tests refuse duplicate issues and `not-held` with others; cover `holds`,
    `wantsOne`, `needSize` (answered variant, snapshot variant, no size, different size, missing
    row), `needReason`, the errors per row kind, and the hidden-field clear; `npm run check` passes.
- [x] **3b. Switch over.**
  - **Files:** `src/lib/schemas/i3-audit.ts`, `src/lib/i3-audit-types.ts`,
    `src/lib/i3-audit-validate.ts`, `src/server/services/i3-audit-submit.ts`,
    `i3-audit-public.ts`, `i3-officer-audits.ts`, `i3-audit-snapshot.ts` (unanswered entries),
    `src/lib/i3-audit-differences.ts`, `src/lib/i3-audit-needs.ts`,
    `src/components/i3-audit/i3-audit-summary.tsx`, `src/components/i3-audit/i3-audit-form.tsx`,
    `i3-audit-demo-data.ts`, and the fixtures in `src/test/i3-audits.ts`,
    `public-forms-router.test.ts`, `i3-audits-router.test.ts`, `i3-audit-campaigns-router.test.ts`,
    `i3-audit-public.test.ts`, `i3-audits.test.ts`, `i3-officer-audits.test.ts`,
    `i3-audit-snapshot.test.ts`, `i3-audit-differences.test.ts`, `i3-audit-needs.test.ts`.
  - **Do:** `I3AuditResponseData` uses the new held and missing schemas; drop
    the old answer type and `wantVariantId`/`replace`/`replaceWith`. Submit
    (`checkI3AuditResponse`/prune in `i3-audit-submit.ts`) clears hidden fields, checks `variantId`
    against the offered variants as now, and refuses a `size` outside `sizeOptions` when there are
    options. Differences, needs and summary switch to the helpers with the least change (`holds`
    where they read `has`, `wantsOne`, `needSize`, `needReason`), keeping their current output;
    tasks 6–8 do the issue-level work. The form gets the least change that compiles and keeps
    working (the held row's Yes/No/Not sure map onto `check`/`not-held`; the replacement panel onto
    `replace`/`sameSize`); task 5 rebuilds it. Fixtures move to the new shape; differences must not
    silently drop held differences.
  - **Done when:** every existing test passes on the new shape (a few expectations change, each
    named in the commit message); `npm run check -- --all` passes.

### Group B — the form (visual; checkpoint)

- [x] **4. Variant size in the template pages.** `visual` `mechanical`
  - **Files:** `src/modules/d4h-i3/components/templates/add-variant.tsx`, `update-variant.tsx`,
    `template-variants.tsx`.
  - **Do:** an optional Size text field in both dialogs, after the name, following their existing
    fields and `docs/patterns/mutation-dialog.md`; the variants list shows the size beside the name.
  - **Done when:** a size can be added, changed and cleared; `npm run check` passes.
- [x] **5. Checklist form.** `visual`
  - **Files:** `src/components/i3-audit/i3-audit-form.tsx`, `i3-audit-demo-data.ts`,
    `i3-audit-demo.tsx` if it seeds answers.
  - **Do:** split `I3Audit_ItemCard` into a held row and a missing row per decisions 1–3. A held row
    is compact: name, category, description and serial, any record-problem badge, then the two
    buttons; a Correct row stays one line high (plus any record-problem field). Something's not right
    shows the issues as toggle chips (I don't have it exclusive), then each chosen issue's fields in
    order, then Notes. Notes on a Correct row sit behind a small "Add a note" button. Different model
    and different serial start filled in with D4H's values. Wording in `WORDING` for both voices (the
    officer form uses the same component). `SizeField` keeps its two modes (chips / optional text).
    Demo data exercises sized variants, a record problem, and every issue.
  - **Done when:** the demo form (`/forms/<org>/d4h-i3-self-audit/demo`) and an officer audit can be
    filled in every way; validation errors land on the right fields; `npm run check` passes.

### Group C — differences and needs

- [x] **6. Differences.**
  - **Files:** `src/lib/i3-audit-differences.ts` (+ test).
  - **Do:** Serial when the serial was asked (record problem, `serial` issue, or a missing row) and
    differs; Variant when the variant was asked and differs; Other per decision 7; NotHeld from
    `not-held`. Read only fields in `visibleFields`. Keys and fixes unchanged otherwise, so Apply
    fixes (`i3-audits.ts:692` reads only `missing[…].variantId`) needs nothing new.
  - **Done when:** tests cover a Correct item (no differences), each issue, Other, a record problem
    answered on a Correct row, and a stale pre-filled serial on an un-ticked issue (no difference);
    `npm run check` passes.
- [x] **7. Needs report.**
  - **Files:** `src/lib/i3-audit-needs.ts` (+ test).
  - **Do:** group by template (stored order) then size, via `needSize`; drop `variantLabel` from
    `I3AuditNeedsGroup`; Reason via `needReason`; CSV header `Template, Size, Member, Reason, Notes`
    with a not-on-list row's item in Template and "Not on the list" as its Reason. The CSV routes only pass the text through.
  - **Done when:** tests cover counting two members' same-size needs together, same-size resolution
    each way, and the CSV; `npm run check` passes.

### Group D — showing answers (visual; checkpoint)

- [x] **8. Answers and needs pages.** `visual`
  - **Files:** `src/components/i3-audit/i3-audit-summary.tsx`,
    `src/modules/d4h-i3/components/audit-campaigns/campaign-needs.tsx`.
  - **Do:** the summary's Equipment table reads "Correct", or "Not right" with the issues and their
    details (different model, serial, not held, needs replacing), from visible fields only; Needs
    becomes Item, Size, Why via `needSize`/`needReason`. The campaign Needs page shows Template,
    Size, Count, Members. (`campaign-member-dialog.tsx`, `audit-content.tsx`, `i3-audit-member.tsx`
    and the demo only render the summary.)
  - **Done when:** an audit page, a campaign member's answers and a campaign Needs page show the new
    answers; `npm run check` passes.
- [x] **9. Help cards.** `mechanical`
  - **Files:** `content/help/d4h-i3/audits.mdx`, and the templates card in `content/help/d4h-i3.mdx`
    if it lists a variant's fields.
  - **Do:** describe the checklist, what Something's not right leads to, and needs by size; add
    variant size where variant fields are described.
  - **Done when:** the help tests pass in `npm run check`.

## Docs impact

The self-audit form guide (member and officer audits) changes throughout: checklist rows, Something's
not right, needs by size; the campaign Needs Report and CSV columns; template variants gain a Size.
Screenshots of the audit form, an audit's answers, the campaign Needs page and the Add/Update
Variant dialogs would change.

## Out of scope

- A template-level size list, or sizes for templates with no variants beyond typed text.
- Using a variant's size anywhere outside audits (issue and return forms, bundles).
- Changing how Apply fixes writes to D4H.

## Parked

(none yet)

## Review notes

- Group A: `needVariantLabel` (`i3-audit-needs.ts`) and the summary's Needs both copy `needSize`'s same-size branch. Task 7 drops the needs one; task 8 drops the summary's variant column (Item, Size, Why), so no copy remains. Check both are gone. — done in tasks 7 and 8
- Group A: delete the unused `export { NO_SIZE }` re-export in `i3-audit-needs.ts`. — done in task 7
- ~~Group A: make `I3AuditTemplate.sizeOptional` a required `z.boolean()`.~~ Done another way at the visual checkpoint: the field is gone, replaced by `comesInSizes` and `sizeRequired` (`i3-audit-validate.ts`).
- Group A: add an "updates a template with no D4H link" test beside the variant one in `i3-router.test.ts`. — done in review-notes commit
- Group B: Notes on a Correct row unmounts mid-edit when cleared (seed `noteOpen` from `answer.notes !== ""`, drop that term from `showNotes`); focus the notes field after "Add a note". — done in cb260fba
- Group B: prefill `variantId`/`serial` from D4H only when the field is empty, so re-ticking an issue keeps what they typed. — done in cb260fba
- Group B: a `multiple` mode for `ChoiceChips` in place of the hand-rolled "What's not right?" group; link chip-group errors with `aria-describedby` (in `ChoiceChips` too). — done in review-notes commit
- Group B: comment the demo's `sharedPrefix`/`sizeOf` as twins of `commonVariantPrefix`/`chipText`. — done in cb260fba
- Group D: `content/help/d4h-i3/audits.mdx` says "templates without sizes ask none"; per decision 11 only templates with no variants ask none (variants without recorded sizes ask an optional typed size). Reword. — done in review-notes commit
- Group D: the `audits.mdx` rewrite dropped still-true text: Send/Resend "(in a Member campaign)", an officer "can't take over an audit they've submitted", an archived campaign "can be restored later", the pencil renames the campaign, a New Audit "can't be changed once you submit", Submitted shows "answers and differences". Put it back beside the new paragraphs. — done in review-notes commit
- Group D: `audits.mdx` "Its summary's Needs card" reads as Submitted's; say "An audit's answers end with a Needs card: Item, Size and Why." Add a clause for items D4H has nothing for (I have one / I don't have one / Not sure). — done in review-notes commit
- Group D: `i3-audit-summary.tsx` shows "Different model: Any" on a draft with "different model" ticked but no variant picked; show "Different model" alone when `variantId` is empty. — done in review-notes commit

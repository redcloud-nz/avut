---
name: avut-ship
description: Finish a feature branch — sync with integration, run the full check, get a fresh-context review from a subagent, fix what it finds, then (after one confirmation) push, open the PR with the review in its body, and set it to auto-merge on green CI. After the merge, clean up under that same confirmation: leave and remove the worktree, fast-forward local integration, delete the branch; a migration deploy to the shared dev DB still asks. Trigger when the user types /avut-ship.
effort: high
manual: true
---

# Ship

Takes a finished feature branch to a merged PR with one human checkpoint. The review happens **before** the push, in a subagent with no authoring context, so a blocker costs one local fix rather than a push → review → fix → re-review round on GitHub. The PR is the record of that review, not the gate for it — `integration` requires CI to pass (strict: branch up to date), not an approval.

`$ARGUMENTS` is optional free text: extra context for the PR description, `--no-merge` to open the PR without auto-merge (e.g. something you want to look at on Vercel first), or `--thorough` / `--light` to set the review depth. A feature branch gets no Vercel deployment of its own: to preview it, push it to a `preview/<name>` branch, which runs its migrations on a preview database (see [`docs/releasing.md` → Preview deployments](../../../docs/releasing.md#preview-deployments)).

**A track** (`/avut-develop-feature`'s feature track: several items on one branch, each in its own commits) ships as one PR like any other branch. The steps below say where a track differs: the review intent, the PR title and body, and the docs item.

## Review depth

Review depth follows risk, not size. There are two levels:

- **Standard** (the default): the one fresh-context review in Step 3, the user's confirmation in Step 6, and CI. Auto-merge on green.
- **Thorough:** everything in Standard, plus a formal `/avut-review-pr` on the open PR, and no auto-merge: the user merges once they've read it. (`/avut-develop-feature` adds a plan review and a review per group before it gets here.) `integration` needs no approval, so auto-merge would merge on green CI before that review runs, or despite a "request changes".

A change is Thorough on its own when it touches a migration, `src/lib/permissions.ts`, auth or route access, `sendEmail`, D4H write calls, or deletes and purges. `review-depth.ts` checks the diff for those:

```bash
node .claude/skills/avut-ship/review-depth.ts origin/<base>...HEAD
```

It prints the level and a reason per area it found. `--thorough` makes any branch Thorough; `--light` makes a Thorough one Standard, and the Step 6 summary says it was overridden. `/avut-develop-feature` may hand over a level it already settled from the plan: use the higher of that and the script's. An explicit `--light` or `--thorough`, from the user or passed through, beats both. Use `/avut-review-pr` on its own for someone else's PR.

## Step 1 — Preflight

```bash
git status --short
git branch --show-current
git fetch origin
```

- On `integration` or `production` → stop; this skill ships a feature branch.
- Uncommitted changes → commit what belongs to the work (conventional-commit message, as usual) or ask about anything that looks unrelated. Don't ship a dirty tree.
- **Work out the base.** Normally `origin/integration`. If the branch is stacked on another open PR's branch (`gh pr list --repo redcloud-nz/avut --head <parent-branch>` finds it), use that branch as the base for the diff and the PR.
- **Sync with the base**: `git merge origin/<base>` (not rebase — the branch may already be pushed). Two PRs that are each green can break each other once both merge; syncing here is what catches that before CI does. Resolve conflicts if any; if they're non-trivial, stop and show the user.

## Step 2 — Full check

```bash
npm run check -- --all
```

Fix what fails and commit the fixes. This is what CI runs, so a failure here is a failure there.

Then settle the [review depth](#review-depth) with `review-depth.ts`.

If the branch adds a Prisma migration, confirm the checkout is on a branch database (`db:branch`) and that the migration was applied there — say so in the PR body.

## Step 3 — Fresh-context review

Run the `avut-code-reviewer` subagent (`run_in_background: false`, because the next step depends on it). Its brief, two-pass checklist and output format live in `.claude/agents/avut-code-reviewer.md`. Give it only the diff range and the intent, not the authoring session's reasoning:

> Diff range: `origin/<base>...HEAD`. The change is meant to: <one or two sentences, plus the issue number if there is one>.

For a track, give the intent per issue, one line each with its commit subject, so the reviewer can check each commit against its own goal.

## Step 4 — Act on the findings

- **Blocking** — fix all of them. If you disagree with one, don't silently skip it: record it for the Step 6 summary with your reasoning, and let the user decide.
- **Non-blocking** — fix the ones that are cheap and clearly right; list the rest in the PR body under _Follow-ups_ (or suggest an issue for anything substantial).
- **Nits** — fix if trivial, otherwise drop.

Re-run `npm run check` after fixing and commit (one `fix: address pre-merge review findings` commit is fine; don't make one per finding).

If a blocking fix was substantial (new logic, not a one-liner), send the **fix commit's diff only** to `avut-code-reviewer` again. Don't re-review the whole branch. A single round is the norm.

## Step 5 — Draft the PR

Title: conventional-commit style, matching the branch's main commit (`feat(scope): …`, `fix(scope): …`). Body:

```markdown
## Summary

<what and why, 1–3 sentences; link the issue / plan doc; "Closes #n" when it does>

## Changes

- **<area>:** <change>

Worth a close look: <files where a human's attention pays off most, if any>

## Decisions

- <from an exploration or plan: what was settled, and what was tried and rejected, one line each>

## Pre-merge review

Fresh-context review (correctness + AVUT conventions) before push.

- Fixed: <blocking and non-blocking findings fixed, one line each, `file:line` — or "nothing blocking found">
- Not changed: <any finding deliberately left, with the reason>

## Test plan

- [x] `npm run check -- --all`
- [ ] <browser verification, if it applies — tick it only if it was actually done>

## Follow-ups

- <deferred non-blocking findings, known gaps>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

**For a track:** the title names the set, with the type of its main change and the track's area as scope (`feat(skill-track): combined package labels and multi-day sessions`). In _Summary_, put one `Closes #n` line per issue (GitHub needs the keyword on each). Group _Changes_ by issue, with a `- **#n <short title>:**` bullet each, and the files and details nested under it.

Leave out any section with nothing in it. _Decisions_ comes from a `Decisions` list in a commit body (`/avut-explore` writes one) or the plan doc's Decisions.

_Follow-ups_ also lists any `follow-up` issues `/avut-develop-feature` filed from its parked list (`- #n <title>`).

## Step 5b — Docs impact

End-user guides (`content/docs/**` and its screenshots) aren't written per feature. Each PR with a user-facing change adds one item to its milestone's docs issue, and `/avut-docs` works through that issue once per milestone. Help cards (`content/help/**`) are different: they're updated in the feature branch itself. If the diff changes a screen whose page a card lists in its `routes` and that card isn't in the diff, check whether the card still matches, and fix it before Step 6.

1. **Decide the impact.** Use the plan's `Docs impact` line, or what `/avut-develop-feature` handed over. Failing both, judge from the diff whether user-visible behaviour, wording or layout changed. Internal refactors, tests and developer docs have no impact. If there's none, skip the rest of this step.
2. **Find the milestone:** the source issue's (`gh issue view <n> --repo redcloud-nz/avut --json milestone`). If there's no source issue, or it has no milestone, propose the lowest open version milestone, which `node .claude/skills/avut-docs/milestone.ts show` prints. For a track, use the milestone its issues share. If they differ, propose the lowest of them and flag it. The user confirms it in Step 6, alongside everything else.
3. **Draft the item text,** one line. The script adds the checkbox and the PR number in front:

   ```
   <what changed, from a user's view>. Pages: <content/docs paths, or "new page">. Screenshots: <ids that change, or "none">
   ```

   Screenshot ids are in `src/lib/screenshots.generated.json`. `git grep -n '<Screenshot id=' content/docs` shows which pages use which.

   For a track, write one item for the PR that covers every user-facing issue (`#475: <change>; #442: <change>. Pages: … Screenshots: …`), not one item per issue, since `/avut-docs` ticks items by PR number.

The item is posted in Step 7, once the PR number exists.

## Step 6 — The push confirmation

Show the user, compactly:

- the branch, base and commit list (`git log --oneline origin/<base>..HEAD`)
- the review depth and why: `Standard`, or `Thorough (migration: prisma/migrations/…; sendEmail: src/server/services/…)`, or the override that set it
- what the review found and what you did about it — especially any blocking finding you left alone
- the PR title and body
- the docs item and the milestone it goes to, or "no docs impact"
- what happens next: "Push, open PR, auto-merge (merge commit) when CI is green; if CI fails, fix it and push the fix" — or, for Thorough, "Push, open PR without auto-merge, run `/avut-review-pr` on it; you merge" — or without auto-merge if `--no-merge` was given or the change needs a look first (UI change not yet checked in a browser, or a migration). That look is the local dev server, or a `preview/<name>` push if it has to be on Vercel; the PR itself gets no preview. Say the CI-fix part: the user's yes is what covers those later pushes.
- the cleanup that runs once it merges, under this same yes (Step 8): which worktree is removed or which branch the main checkout switches back to, the branch deleted, a `db:branch` copy dropped. If the branch adds a migration, say its deploy to shared `avut` will be asked for separately.

Then wait. This is the only prompt before the push — pushing is publishing, so it needs an explicit yes. (The cleanup after the merge rides on this yes; only a migration deploy asks again.) If the user wants changes, make them and show the diff again. Don't restart the review for small edits.

## Step 7 — Push, open, merge

```bash
git push -u origin HEAD
gh pr create --repo redcloud-nz/avut --base <base> --title "<title>" --body-file <tmpfile>
gh pr merge <n> --repo redcloud-nz/avut --auto --merge   # skip with --no-merge or Thorough
```

Use `--body-file` (write the body to a file in the scratchpad), never inline `--body`. For a stacked PR, don't auto-merge; it merges after its parent.

**Thorough:** once the PR is open, run `/avut-review-pr #<n>`, and report its verdict with the PR URL. Fix what it asks for as in Step 4 and push (the Step 6 yes covers fixes to its findings, as for CI). The user merges.

**Post the docs item** if Step 5b drafted one:

```bash
node .claude/skills/avut-docs/milestone.ts docs-add <milestone version> <PR number> "<item text>"
```

It finds the milestone's `Docs: <milestone>` issue, creating it if needed, and adds the item as a marked comment. It never edits the body: several sessions ship in parallel, and a body edit by one would overwrite another's. Report the issue number it prints, and whether it created the issue.

Report the PR URL. Then watch CI (`gh pr checks <n> --repo redcloud-nz/avut --watch`, in the background) and report the result. If it fails, show why (`gh run view <run-id> --log-failed`), fix, commit and push. Auto-merge picks the new run up. The Step 6 yes covers a push that only fixes the CI failure. Anything more than that goes back to the user first.

**If the branch carries a migration,** the shared `avut` database won't have it once the PR merges. The branch applied it to its `db:branch` copy, and every other checkout will fail on the missing column. Step 8 deploys it once the merge lands, with the user's yes. Without auto-merge, also give the user the commands as "once it merges", in case the session ends before then. Deploying earlier would land an unmerged migration on shared `avut`:

```bash
npm run db:unbranch                  # in this checkout: back to avut, drop the copy
npm run prisma migrate deploy        # apply the merged migration to avut
```

## Step 8 — Clean up after the merge

Step 8 runs whether or not auto-merge was set. Without auto-merge (`--no-merge`, Thorough, a stacked PR, a migration or UI change held back for a preview look, or an auto-merge the harness refused), the user merges on GitHub. Say so when you report the PR ("merge it when you're ready; I'll pick it up from here"), and start the merge wait below anyway. A merge on GitHub sends this session nothing, so without the wait it never learns the PR merged. If it carries a migration, also give the `db:unbranch` / `migrate deploy` commands from Step 7 as "once it merges", in case the session ends first.

**Before the merge lands, while the branch still exists,** note two things for the prompt:

- whether the branch adds migrations: `git diff --name-only origin/<base>...HEAD -- prisma/migrations`
- any dev server you started for this branch (a worktree's `.dev-port`, or 3100)

**Wait for the merge itself.** Auto-merge can lag CI by a minute or two, or stall: a `BEHIND` state under the strict up-to-date rule, after `integration` moved. A hand merge can come hours later. Start the poll as soon as the PR is open, with `run_in_background: true`, alongside the CI watch rather than after it, so its exit is what tells you something needs doing. The loop ends when the PR merges or closes, or when it falls `BEHIND`: a stalled PR stays open, so without that last case nothing would ever report the stall. A failed `gh` call counts as no change, so a network blip doesn't end the wait early:

```bash
until o=$(gh pr view <n> --repo redcloud-nz/avut --json state,mergeStateStatus -q '.state + " " + .mergeStateStatus' 2>/dev/null) \
  && case "$o" in MERGED*|CLOSED*|"OPEN BEHIND") true ;; *) false ;; esac; do sleep 30; done
echo "$o"
```

When it ends:

- `MERGED`: go on to the cleanup below.
- `CLOSED`: it closed without merging. Report that and stop.
- `OPEN BEHIND`: `integration` moved on, and GitHub won't merge until the branch is up to date. Merge `origin/<base>` into the branch and push. Then wait until `gh pr view <n> --json headRefOid` shows the pushed commit before starting the wait again, since GitHub can report `BEHIND` for a moment after the push. The Step 6 yes covers that push only when the merge is conflict-free and `npm run check -- --all` passes. Otherwise take it to the user, as in Step 1. With auto-merge set, the new CI run merges it. Without auto-merge, tell the user it's ready again.

If the user says they merged it and the poll hasn't reported, check the PR's state yourself and go on; don't wait for the poll. If it stays open well after CI went green and isn't `BEHIND`, check `mergeStateStatus` and report it to the user. Don't start the cleanup on green CI alone.

Then **run the cleanup** below without a prompt of its own: the Step 6 yes covered it, and the user may have dropped items there. Only the migration deploy (item 5) asks, at the moment it is ready to run, because it writes the shared database and needs explicit permission each time (AGENTS.md → Database).

1. **Leave the worktree, if the work was in one,** unless the caller asked to keep it (a track shipping at a break, which carries on there).
   - Stop any dev server you started in it.
   - `ExitWorktree` with `action: "keep"` releases the session's lock on the worktree. Without that, `git worktree remove` refuses ("cannot remove a locked working tree").
   - From the main checkout, run `npm run worktree:remove <name>`, which also drops a `db:branch` copy. If it refuses because of untracked or modified files, report them. Don't add `--force`.

   On the quick path, the main checkout itself is on the feature branch: `git switch integration` instead. If its `.env.local` points at a branch DB, run `npm run db:unbranch -- --yes`. That drops the database the user's 3000 server is connected to, so that server needs a restart.
2. **Bring local `integration` up to date,** fast-forward only. Note its sha first (`git rev-parse integration`) for step 3. Run `git fetch origin`, then:
   - If `integration` is checked out in the main checkout and the tree is clean: `git merge --ff-only origin/integration`.
   - If `integration` isn't checked out anywhere: `git fetch origin integration:integration`. That moves the ref but not any working tree.
   - Otherwise, skip it and say why. That covers a dirty tree, and a fast-forward that fails because local `integration` has its own commits. Never stash, reset or merge to force it.
3. **Bring the main checkout's generated files up to date,** if step 2 changed its working tree. Compare the sha you noted with the new one (`git diff --name-only <old>..integration`). On the quick path, compare from the feature branch's tip instead, since that's what `node_modules` was built against:
   - `package-lock.json` changed: `npm install`. Its `postinstall` runs `prisma generate`. If the install rewrites `package-lock.json`, report it; don't commit or revert it.
   - otherwise, `prisma/schema.prisma` changed: `npx prisma generate`.
   - `npx next typegen` in every case. It regenerates route types and the content collections (docs, help cards, updates), which `tsc` and the tests read.
4. **Delete the local feature branch** with `git branch -d <branch>`, unless item 1 kept the worktree it's checked out in: the caller reuses that branch, so leave it and say so. Still compare it with the merged PR's head, as below, and report any commits that were never pushed, before the caller resets the branch. `-d` can refuse when the merge isn't in local `integration`, because step 2 was skipped. Then compare `git rev-parse <branch>` with the merged PR's head, read now: `gh pr view <n> --repo redcloud-nz/avut --json headRefOid`.
   - If they match, use `-D` and say so.
   - If they differ, there are commits that were never pushed. Keep the branch and report it.

   Leave the remote branch alone: GitHub deletes it on merge, and `git fetch --prune` tidies the stale ref.
5. **Deploy the migration to shared `avut`,** only if the branch added one. Ask first, naming the migration. The deploy reads `prisma/migrations` from the working tree and the database from `.env.local`. So run it only when the main checkout passes both checks:
   - it has `integration` checked out, at `origin/integration`
   - its `.env.local` has `POSTGRES_DATABASE="avut"`

   Then, in the main checkout: `npm run prisma migrate deploy`, followed by `npx prisma generate`. Otherwise, don't run it. Hand the user the command and the reason, because a deploy from any other tree or database would report success while `avut` stays without the migration.

**Report** what ran and what was skipped. The user's dev server on 3000 picks up pulled code by itself. Say it needs a restart when any of these happened:
- `npm install` ran, or the Prisma client was regenerated
- a migration ran
- `.env.local` was repointed

End with a short ship record, so whatever invoked this skill can log it: the PR number and title, the issues it closed, whether it merged, what the cleanup ran and skipped, and the follow-ups.

## Common mistakes

- Reviewing in the authoring session instead of a subagent. That review shares the blind spots of the author.
- Not merging `origin/<base>` first. That lets two separately-green PRs break `integration` when both merge.
- Asking for confirmation at several points. There is one, before the push at Step 6, and it covers the cleanup too; only a migration deploy asks again.
- Re-reviewing the whole branch after fixes, not just the fix delta.
- Posting the review as a separate `claude-avut` GitHub review. It belongs in the PR body; `/avut-review-pr` is the tool for a formal review.
- Ticking a browser-verification box that wasn't done.
- Adding a docs item by hand, or by editing the docs issue's body. `milestone.ts docs-add` posts it as a marked comment; only `/avut-docs` edits the body.
- Writing end-user guides into the feature PR instead of adding a docs item (help cards, by contrast, do belong in the PR).
- Stopping after the PR is reported because auto-merge isn't set. Start the merge wait anyway: a merge on GitHub sends the session nothing.
- Reporting a migration-bearing PR without auto-merge, and without the `db:unbranch` / `migrate deploy` commands for once it merges.
- Starting the cleanup on green CI rather than on the merge. Running `git worktree remove` while the session is still inside the worktree (`ExitWorktree` first). Forcing an `integration` update that isn't a clean fast-forward. Running `migrate deploy` from a tree that isn't `integration` on `avut`.

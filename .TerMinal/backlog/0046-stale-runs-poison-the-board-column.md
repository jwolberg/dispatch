---
id: 46
title: "A stale default-branch failure pins every new card to Blocked"
status: in-progress
priority: high
horizon: now
hitl: false
type: bug
source: observed in production on jwolberg/situation issue #39, 2026-07-25
created: 2026-07-25
updated: 2026-07-25
prs:
  - "https://github.com/jwolberg/dispatch/pull/69"
refs:
  - "server/poller/reconcile.ts"
  - "server/providers/github.ts"
  - "server/providers/gitlab.ts"
  - "server/providers/types.ts"
  - "#33"
depends_on: []
acceptance:
  - "A workflow run created before the issue existed is excluded from that ticket's run list"
  - "A card whose only failure predates the issue, with a live run in flight, reads Building — not Blocked"
  - "A genuine failure for the ticket's own run still reads Blocked (no regression)"
  - "deriveColumn's precedence is unchanged — the fix is to its input, not its rules"
agent_id: dispatch
agent_scope: repo
agent_kind: classic
---

## Description

Every newly created ticket on a repo goes `Queued → Blocked` within seconds,
while Claude is in fact working. Observed in production on `jwolberg/situation`
issue #39: filed 15:47:54, `column:Blocked` at 15:48:00.

Prod's own stored payload for that ticket holds both of these at once:

```
Claude Code = in_progress  @2026-07-25T15:47:56Z   ← this ticket's live run
Claude Code = failure      @2026-07-25T14:35:25Z   ← issue #36's run, 72 min earlier
```

`deriveColumn` (`reconcile.ts:67`) checks failure before in-flight:

```js
const runFailed = runs.some((r) => r.state === "failure");
if (runFailed || checkFailed) return "Blocked";      // wins
...
const runInProgress = runs.some((r) => r.state === "queued" || r.state === "in_progress");
if (runInProgress) return "Building";                // never reached
```

Two things compound:

1. **`getWorkflowRuns` has no recency or relevance filter** (`github.ts:643`,
   `gitlab.ts` equivalent). It lists the last 30 runs repo-wide and filters only
   by branch.
2. **Before a PR exists, `runsRef` is the default branch** (`reconcile.ts:249`),
   which accumulates every issue-triggered run the repo has ever had.

So one historical failure on `main` pins **every** pre-PR card on that repo to
Blocked until it ages out of the 30-run window. Two unrelated tickets share the
same poisoned list. It self-heals only when a PR opens and `runsRef` switches to
the fresh PR head branch.

## Design notes

**The fix is to `deriveColumn`'s input, not its precedence.** The existing test
*"outranks Building — a failure with another run still in flight is Blocked"*
(`reconcile.test.ts:103`) pins that precedence deliberately, and it is right: if
*this ticket's* CI failed and a retry is running, Blocked is the honest state.
The bug is that runs belonging to other tickets are in the list at all.

Filter by recency: **a run created before the issue existed cannot be about that
issue.** Cheap, needs no format inference, and the real data confirms it
separates the two cases — issue #39 filed 15:47:54 with its run at 15:47:56
(kept), the stale failure at 14:35:25 (dropped). It also preserves genuine
failures: issue #36 was filed 14:35:22 and its failing run came at 14:35:25.

`Issue` carries no creation timestamp today, so this adds `createdAt` and
populates it in both provider adapters. Deliberately **not** using the ticket
row's `created_at`: a re-imported ticket (see CLAUDE.md §9 — cards rebuild from
the provider after a DB wipe) would carry the import time and wrongly filter out
relevant runs.

Fail open on an unparseable timestamp — return the runs unfiltered rather than
emptying the list, so a bad value degrades to today's behavior instead of pinning
every card to Queued.

## Known residual

Recency is a large improvement, not a complete fix. A run triggered *after* this
issue was filed but belonging to a different one — an `@claude` comment on an
older issue, say — is still on the default branch and still passes the filter.

Closing that needs matching a run to its issue rather than to a time window.
`Run.title` carries `display_title`, which for issue-triggered runs is the issue
title, and real samples exist in the payload above. Encoding that matcher is
#33's territory and its "sample, never infer" rule; it is deliberately out of
scope here.

## Out of scope

- #33's `Deployed` half — the same imprecision on the shipped side, where any
  successful default-branch run reads as a deploy. This fix narrows that list
  slightly but does not resolve it.

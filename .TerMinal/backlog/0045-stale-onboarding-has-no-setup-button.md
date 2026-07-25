---
id: 45
title: "An onboarded-but-stale repo has no way to re-onboard from the browser"
status: open
priority: medium
horizon: now
hitl: false
type: fix
source: manual — found diagnosing jwolberg/situation run 30161928437 ("Bad credentials")
created: 2026-07-25
updated: 2026-07-25
prs: []
refs:
  - "web/src/components/RepoCard.tsx"
  - "web/src/pages/Repos.tsx"
  - "#26"
  - "#4 AC 12"
depends_on: []
acceptance:
  - "A repo with automation_detected != 0 can still reach the Set up automation flow"
  - "The re-onboard affordance does not read as a warning — a healthy onboarded repo is not flagged"
  - "A test covers the automation_detected != 0 case rendering a reachable setup control"
agent_id: dispatch
agent_scope: repo
agent_kind: classic
---

Filed by PR #67 (backlog only — that PR does **not** implement this ticket, so it
is deliberately absent from `prs:`).

## Description

`RepoCard.tsx:30` computes `noAutomation = repo.automation_detected === 0`, and the
**Set up automation** button lives inside the `{noAutomation && ...}` block
(`RepoCard.tsx:85-97`). So the button renders only when the repo has *no* Claude
workflow at all.

That is backwards for the case that actually needs it. A repo onboarded under an
older template — wrong `github_token`, a `gh pr create` post-step, a missing
`allowed_bots`, no `review.yml` — has `automation_detected` truthy, because a
`claude.yml` is present. It is detected, it is stale, and it is broken. The one
button that would rewrite it to the current template is hidden precisely because a
workflow exists.

The route itself has no such restriction: `POST /api/repos/:id/setup` re-commits
every template regardless of what is already there (`claude.yml` is not
`createOnly`). Only the UI gates it. The operator's fallback is to curl the API by
repo id or run the shell installer — neither is discoverable from the board, which
is where they see the repo failing.

Observed on `jwolberg/situation`: stale since 2026-06-12, no ⚠ flag, no button.

## Design notes

Two shapes worth weighing before building:

1. **Always offer it.** Move the button out of the `noAutomation` block into the
   card's normal action row next to Refresh / Untrack, worded as *Re-run setup*.
   Simple, and it never lies about repo health. The ⚠ warning block stays exactly
   as it is for the genuinely-not-onboarded case.
2. **Detect staleness.** Compare the repo's committed `claude.yml` against
   `claudeWorkflow()` and flag a drifted one. Strictly better signal, but it costs
   a provider call per card and needs a rule for "different but fine" (a repo that
   hand-edited its workflow).

Option 1 is the smaller change and is recommended; option 2 is the ticket to file
if drift turns out to be common enough to want surfaced rather than available.

Note the canary chip (`web/src/lib/canary.ts`) already carries adjacent signal — a
failed canary on an onboarded repo is close to "your workflow is broken". Worth
checking whether the re-run affordance belongs there instead of on the warning
block.

## Blocks #26

#26's first acceptance criterion is "An operator clicks 'Set up automation' on
`jwolberg/situation`'s repo card and the flow completes with no shell step — this is
#4's AC 12, which has never been exercised against a real repo." That click is not
possible today, for the reason above. #26 now lists this ticket in `depends_on`.

This also means **#4 AC 12 has never been provable by the intended path on a repo
that already has a workflow** — only on a never-onboarded one. Worth deciding
whether AC 12 means "onboard from the browser" or "re-onboard from the browser";
the second is the case that recurs.

## Out of scope

- The route-vs-installer file-set drift. Filed separately as #44.

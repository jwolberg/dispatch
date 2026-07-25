---
id: 44
title: "Onboarding path parity: setup route leaves a stale GH_PAT, installer skips review.yml"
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
  - "server/routes/repos.ts"
  - "server/setup/templates.ts"
  - "scripts/install-claude-action.sh"
  - "#26"
  - "ADR-0006 [2]"
depends_on: []
acceptance:
  - "POST /api/repos/:id/setup deletes a leftover GH_PAT secret from the target repo, the way install-claude-action.sh already does"
  - "install-claude-action.sh commits .github/workflows/review.yml, the way templatesFor() already does"
  - "A test asserts both paths write the same file set and clear the same stale secrets"
agent_id: dispatch
agent_scope: repo
agent_kind: classic
---

Filed by PR #67 (backlog only — that PR does **not** implement this ticket, so it
is deliberately absent from `prs:`).

## Description

There are two onboarding paths and they have drifted apart. Neither is a superset
of the other, so which one you use decides what the target repo ends up with.

**The setup route does not delete a stale `GH_PAT`.** `server/routes/repos.ts:255`
deletes a leftover `ANTHROPIC_API_KEY` (it outranks the OAuth token in Claude's auth
precedence) but nothing else. `scripts/install-claude-action.sh:99` already deletes
`GH_PAT` for exactly the ADR-0006 [2] reason — the workflow it commits does not open
PRs, so it has no use for one. A repo onboarded before ADR-0006 and re-onboarded
through the browser keeps a dead, broad-scope credential sitting in its secrets.

**The installer does not commit `review.yml`.** `templatesFor()`
(`server/setup/templates.ts:114`) commits `claude.yml`, `review.yml`, a stack-aware
`ci.yml`, and four `ci-*` skills. The script commits `claude.yml`, `ci.yml`,
`deploy.yml`, and the skills — `scripts/repo-ci/review.yml` exists on disk but the
script never references it. A repo onboarded via the shell has no review gate, so
it never emits the artifact triple Dispatch's Ship gate reads (T2-5 / #15) and Ship
cannot pass.

Observed on `jwolberg/situation`: onboarded 2026-06-12 under the pre-ADR-0006
design, still carrying `github_token: ${{ secrets.GH_PAT }}`, a `gh pr create`
post-step, and no `review.yml`. The PAT expired; the build died in 18s on a 401 at
the actor permission check before Claude ran at all.

## Design notes

The root cause is the same one #4 AC 11 fixed for the templates themselves: two
copies of one decision. `scripts/repo-ci/` is already the single source for the
file *contents*, but the *file list* and the *stale-secret cleanup* are still
duplicated — hardcoded in the shell script, and expressed as `templatesFor()` in
TypeScript.

Prefer making `templatesFor()`'s output the thing the script reads, rather than
adding the two missing lines to each side and letting them drift again. If that is
too big, the minimum fix is the two acceptance criteria above plus a test that
fails when the lists diverge.

## Out of scope

- Re-onboarding `jwolberg/situation` itself. That is #26, an operational chore
  filed 2026-07-10 and still open — it is what surfaced this.
- The browser button gating that makes a stale repo un-re-onboardable. Filed
  separately as #45.

## Note

#26 anticipated the `GH_PAT` half and left it as an open question: "either the
route deletes it too (symmetry, and the reason it deletes `ANTHROPIC_API_KEY`
already), or this ticket removes it by hand and says so." This ticket takes the
first branch — the route should delete it, so the next stale repo is fixed by
re-onboarding rather than by remembering.

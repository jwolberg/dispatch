---
id: 26
title: "Re-onboard jwolberg/situation through POST /setup — proves #4 AC 12 and removes a live GH_PAT"
status: in-progress
priority: high
horizon: now
hitl: true
type: chore
source: "session-end SES-0003; observed 2026-07-10"
created: 2026-07-10
updated: 2026-07-25
prs: []
refs:
  - "server/routes/repos.ts"
  - "scripts/install-claude-action.sh"
  - "ADR-0006 [2]"
  - "#4"
  - "#25"
  - "https://github.com/jwolberg/situation/actions/runs/30161928437"
depends_on: [4, 45]
acceptance:
  - "An operator clicks 'Set up automation' on jwolberg/situation's repo card and the flow completes with no shell step — this is #4's AC 12, which has never been exercised against a real repo"
  - "situation's .github/workflows/claude.yml no longer references secrets.GH_PAT and carries no `gh pr create` post-step"
  - "The GH_PAT repo secret is gone from situation; exactly one secret remains, CLAUDE_CODE_OAUTH_TOKEN"
  - "situation's workflow passes github_token: ${{ github.token }} explicitly (#25), verified by parsing the committed file, not by reading the installer"
  - "A second run of setup on situation commits nothing (idempotency, #4 AC 10) — asserted from the response's `files[].committed`, all false"
  - "#4 AC 12 is marked observed in the ticket, and #4 closes"
agent_id: 1000x-ai-engineer
agent_scope: global
agent_kind: classic
---

## Description

Two open threads close with one action.

**#4's AC 12 is unproven.** "Setup runs end-to-end from the browser with no shell
step" is implemented — route, sealed-box secrets, templates, and the card button all
merged — but it has never run against a real repository, because doing so writes
commits and a secret to somebody's repo. #22 refused to close AC 13 on a fake; this
deserves the same bar.

**`jwolberg/situation` still runs the model ADR-0006 [2] deleted.** Observed
2026-07-10:

| Repo | Secrets | `secrets.GH_PAT` in workflow | `gh pr create` post-step |
|---|---|---|---|
| `jwolberg/dispatch` | `CLAUDE_CODE_OAUTH_TOKEN` | no | no |
| `jwolberg/situation` | `CLAUDE_CODE_OAUTH_TOKEN`, **`GH_PAT`** | **yes (×2)** | **yes** |

That `GH_PAT` is a live credential with a blast radius the App path does not have:
it can write to every repo the PAT can reach. It exists only to feed a post-step that
no longer needs to exist, because Dispatch opens the pull request now.

Re-onboarding `situation` through `POST /api/repos/:id/setup` writes the corrected
workflow, sets one secret, and — per the installer's own logic, which the route
mirrors — leaves no `GH_PAT` behind. The setup route does **not** currently delete
`GH_PAT`; only `install-claude-action.sh` does. Decide which: either the route deletes
it too (symmetry, and the reason it deletes `ANTHROPIC_API_KEY` already), or this
ticket removes it by hand and says so.

## Action needed

**Human.** It writes commits and a repository secret to a real repo. It also runs a
real `claude-code-action` afterwards if you want to see the loop close end to end:
file an `@claude` issue, watch Claude push a branch, and watch Dispatch's poller open
the pull request — the first time that whole path runs unassisted.

## Update 2026-07-25 — the predicted failure happened

The `GH_PAT` this ticket calls "a live credential with a blast radius" is now a
*dead* one, and it took a real build down.
[Run 30161928437](https://github.com/jwolberg/situation/actions/runs/30161928437):
Dispatch filed issue #36 on `situation`, `claude-code-action` started, and died in
18 seconds:

```
Using provided GITHUB_TOKEN for authentication
Checking permissions for actor: dispatch-jay-prod[bot]
GET /users/dispatch-jay-prod%5Bbot%5D - 401
##[error]Action failed with error: Bad credentials
```

A 401, not a 403 — the PAT (written 2026-06-12) is expired or revoked, not
under-scoped. The failure is at the actor permission check, so Claude never ran.
Note `allowed_bots` passed; the #29 fix is in place there.

Two things this ticket did not know:

- **AC 1 is currently unreachable.** "An operator clicks 'Set up automation' on
  situation's repo card" cannot happen: that button renders only inside
  `{noAutomation && ...}` (`RepoCard.tsx:85`), and `situation` has a `claude.yml`,
  so `automation_detected` is truthy and the card shows no button. Filed as **#45**,
  now a `depends_on`. Until it lands, the browser proof of #4 AC 12 has to be a
  direct `POST /api/repos/:id/setup` call rather than a click.
- **The "decide which" question is answered.** This ticket left open whether the
  route should delete `GH_PAT` or whether this ticket removes it by hand. Filed as
  **#44**: the route should delete it, for the same reason it already deletes
  `ANTHROPIC_API_KEY`. #44 also caught the other half of that drift — the shell
  installer never commits `review.yml`, so a shell-onboarded repo has no review gate.

`situation` is also missing `review.yml` and all four `ci-*` skills; its
`.claude/skills/` still holds the un-namespaced `plan`/`implement`/`review` set that
#28 introduced the `ci-` prefix to avoid colliding with.

## Update 2026-07-25 (later) — re-onboarded, 4 of 6 ACs met

Ran `POST /api/repos/5/setup` against production
(`https://dispatch-4mq3uiar6q-uc.a.run.app`) with `mode: "oauth"`. Six files
committed, `ci.yml` correctly skipped as `createOnly` against the repo's existing
one:

| File | committed |
|---|---|
| `.github/workflows/claude.yml` | [`df6c634`](https://github.com/jwolberg/situation/commit/df6c6340082ca3ca18ac0354f129455878336d8d) |
| `.github/workflows/review.yml` | [`d9ba5c1`](https://github.com/jwolberg/situation/commit/d9ba5c1aa4783adb6ca22b8c3d61248ed262ce99) |
| `.github/workflows/ci.yml` | false — `createOnly`, repo already had one |
| `.claude/skills/ci-{plan,implement,debug,review}/SKILL.md` | all true |

`secrets.set: ["CLAUDE_CODE_OAUTH_TOKEN"]`, `secrets.deleted: []`.

Verified by parsing the committed file from the GitHub API (AC 4's bar — not by
reading the installer): zero `secrets.GH_PAT` references, zero `gh pr create`,
`github_token: ${{ github.token }}` at line 32, `allowed_bots:
"dispatch-jay-prod[bot]"` at line 40, and `pull-requests: write` correctly absent
from `permissions:`.

**Met:** AC 2, AC 3, AC 4. **Not met:**

- **AC 1** — done by direct `POST`, not a card click. Still blocked by #45.
- **AC 5** — idempotency not exercised; setup was run once, not twice.
- **AC 6** — #4 not yet closed.

**AC 3 closed by hand.** `gh secret delete GH_PAT -R jwolberg/situation` — the repo
now holds exactly one secret, `CLAUDE_CODE_OAUTH_TOKEN`. The route still will not do
this itself; that is #44.

**The loop is proven.** Two runs on `situation` after re-onboarding:

- [Run 30162704436](https://github.com/jwolberg/situation/actions/runs/30162704436)
  — "Dispatch setup canary — safe to ignore", **success** in 1m19s. This is #5's
  canary and it is the real proof: the workflow triggers, `allowed_bots` accepts the
  App bot, and Claude authenticates. The keychain OAuth token was **not** stale.
- [Run 30162813397](https://github.com/jwolberg/situation/actions/runs/30162813397)
  — issue #36 rebuilt via an `@claude` comment, in progress. The tracking comment
  ("Claude Code is working…") posted, which is further than the 2026-07-10 run ever
  reached.

The same failure that opened this ticket now runs clean end to end.

### The whole path ran unassisted

This ticket's "Action needed" asked for exactly this and had never been observed:
*"file an `@claude` issue, watch Claude push a branch, and watch Dispatch's poller
open the pull request — the first time that whole path runs unassisted."* It ran.

1. Dispatch filed issue #36 as `dispatch-jay-prod[bot]`.
2. `@claude` triggered the workflow; `allowed_bots` accepted the App bot.
3. Claude implemented the change and pushed `claude/issue-36-20260725-1502` under
   the repo's own `github.token` — no `GH_PAT`, no `gh pr create` post-step.
4. **Dispatch's poller opened [PR #38](https://github.com/jwolberg/situation/pull/38),
   authored by `app/dispatch-jay-prod`** — the App installation token, per
   ADR-0006 [2].
5. `on: pull_request` CI triggered on that PR and **passed** in 35s
   ([run 30162881646](https://github.com/jwolberg/situation/actions/runs/30162881646)).

Step 5 is the load-bearing one: it confirms ADR-0006 [8] on a repo other than the
one it was observed on — an App-authored PR triggers CI without an approval gate,
which is the entire reason `GH_PAT` could be deleted rather than replaced. The arm
holds.

Caveat on the token: it came from the keychain entry `DEPLOY.md` §2 documents
(`dispatch-CLAUDE_CODE_OAUTH_TOKEN`), which may be the same vintage as the one it
replaced (both 2026-06-12). If the next build fails on *Claude* auth rather than
GitHub auth, that is why — re-run setup with a fresh `claude setup-token`.

Issue #36 has not been rebuilt; the failed run predates the fix and nothing
re-triggers it automatically. An `@claude` comment on the issue fires the
`issue_comment` trigger.

## Watch for

The poller only opens a PR while Dispatch is **running**. If nothing appears, check
that the server is up before concluding the discriminator is wrong. The
discriminator itself is sampled and fixtured (`server/poller/__fixtures__/`); do not
re-derive it from documentation.

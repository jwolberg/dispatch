// The provider seam (PRD §5.5 / F1a, ARCH §5).
//
// Everything outside server/providers/ speaks ONLY these types — never Octokit
// or Gitbeaker. Each adapter normalizes its provider's concepts into this one
// vocabulary so GitHub and GitLab repos coexist on a single board.

export type ProviderId = "github" | "gitlab";

export type MergeMethod = "squash" | "merge" | "rebase";

/** Identity needed to address a repo on its provider. */
export interface RepoRef {
  provider: ProviderId;
  host?: string | null; // base URL for self-hosted (GitLab)
  path: string; // owner/name (GitHub) or group/.../project (GitLab)
  defaultBranch?: string | null;
}

/** A repo as surfaced by discovery (PRD F1.0). */
export interface RepoSummary {
  provider: ProviderId;
  host?: string | null;
  path: string;
  description: string | null;
  defaultBranch: string | null;
  language: string | null;
  visibility: string | null;
  lastActivity: string | null; // ISO timestamp
  webUrl: string | null;
}

/** Cached repo context that feeds the repo card and spec-chat injection (F1.3). */
export interface RepoContext {
  description: string | null;
  defaultBranch: string | null;
  language: string | null;
  claudeMd: string | null;
  readmeExcerpt: string | null;
  fileTree: string[]; // depth-2 paths, e.g. "src/", "src/index.ts"
  automationDetected: boolean; // claude workflow (GitHub) / claude job (GitLab)
}

/** Structured spec produced by the chat flow (F2.3), used to file an issue. */
export interface SpecInput {
  title: string;
  body_markdown: string;
  labels: string[];
}

export interface IssueRef {
  number: number;
  url: string;
}

export interface IssueComment {
  id: string;
  author: string | null;
  body: string;
  createdAt: string;
  url: string | null;
}

export interface Issue {
  number: number;
  title: string;
  body: string;
  state: "open" | "closed";
  labels: string[];
  comments: IssueComment[];
  url: string;
  /**
   * When the issue was filed, per the provider. The poller uses it to drop
   * workflow runs that predate the issue and therefore cannot belong to it
   * (#46, `runsForIssue`). Read from the provider rather than the ticket row on
   * purpose: a ticket re-imported after a DB wipe (CLAUDE.md §9) carries the
   * import time, which would wrongly filter out relevant runs.
   */
  createdAt: string;
}

export interface PRRef {
  number: number;
  url: string;
  headBranch: string;
  baseBranch: string;
}

/**
 * A revert PR/MR that Dispatch did not open (ADR-0004: revert is a deep-link,
 * so the user creates it on the provider's site and we discover it afterward).
 * Lighter than PRStatus on purpose — the board shows it, it is not shippable
 * through this card.
 */
export interface RevertRef {
  number: number;
  url: string;
  state: "open" | "closed" | "merged";
}

export type CheckState = "pending" | "success" | "failure" | "neutral";

export interface Check {
  name: string;
  state: CheckState;
  url: string | null;
}

export interface PRStatus {
  number: number;
  title: string;
  state: "open" | "closed" | "merged";
  merged: boolean;
  mergeable: boolean | null;
  draft: boolean;
  headBranch: string;
  /** Head commit sha. Both adapters already fetch it to collect checks (T1-5). */
  headSha: string;
  baseBranch: string;
  url: string;
  checks: Check[];
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
  previewUrl: string | null; // from deployments/statuses/bot comments (F5.2)
}

export type FileChangeStatus = "added" | "modified" | "removed" | "renamed";

/** One changed file in a PR/MR diff. `patch` is null for binary/oversized files. */
export interface PRFileDiff {
  path: string;
  status: FileChangeStatus;
  additions: number;
  deletions: number;
  patch: string | null;
}

/**
 * A PR's changed files (T1-5; the view lands in T2-1). `truncated` is true when
 * the provider itself capped the file list — GitHub returns at most 3000 files
 * and omits patches on very large ones. Never present a partial diff as whole.
 */
export interface PRDiff {
  files: PRFileDiff[];
  truncated: boolean;
}

export type RunState = "queued" | "in_progress" | "success" | "failure" | "neutral";

/** Actions workflow run (GitHub) / CI pipeline (GitLab). */
export interface Run {
  id: string;
  name: string;
  event: string | null; // triggering event (GitHub) / pipeline source (GitLab)
  title: string | null; // run/display title — the descriptive "what" of the run
  state: RunState;
  url: string | null;
  createdAt: string;
}

/**
 * Billable timing for one workflow run (T2-4). `billableMs` is the provider's
 * own billed duration summed across runner OSes — NOT wall-clock — so a run that
 * spent minutes queued does not read as minutes billed. A real 0 (skipped or
 * fully cached) is a known zero; the *absence* of timing is `null`, not a Run
 * of this shape.
 */
export interface RunTiming {
  runId: string;
  billableMs: number;
}

/**
 * A workflow run with its RAW provider status/conclusion, unlike `Run` whose
 * `mapRun` collapses `action_required` into `in_progress`/`neutral`. The canary
 * needs the raw pair to tell "parked awaiting approval" (a fail) from a real
 * pass (#5), plus enough metadata to match its own run and clean up its branch.
 */
export interface RawWorkflowRun {
  id: string;
  status: string | null;
  conclusion: string | null;
  headBranch: string | null;
  event: string | null;
  createdAt: string;
}

export interface MergeResult {
  merged: boolean;
  message: string | null;
  sha: string | null;
}

/** Rate-limit snapshot for the health route + footer (PRD F4.2 / S3). */
export interface RateLimit {
  limit: number | null;
  remaining: number | null;
  reset: string | null; // ISO timestamp
}

/** A branch and the commit it points at. */
export interface BranchRef {
  name: string;
  sha: string;
}

/**
 * Who authored a commit, as the provider reports it (#4 AC 9).
 *
 * Three fields because no one of them identifies Claude on its own — sampled from
 * a real `claude-code-action` run, see `server/poller/__fixtures__/README.md`:
 *
 * - `authorName` is git-level (`claude[bot]`). The only field that separates Claude
 *   from Dependabot and every other Actions bot.
 * - `authorLogin` is resolved by the provider from the commit *email*. For Claude
 *   that is `github-actions[bot]`, **not** `claude[bot]` — the noreply address
 *   carries github-actions' numeric id.
 * - `authorType` is `Bot` or `User` on GitHub. A human cannot set it from the git
 *   client. GitLab reports no equivalent, so it is `null` there.
 */
export interface CommitIdentity {
  authorName: string | null;
  authorLogin: string | null;
  authorType: "Bot" | "User" | null;
}

/** What Dispatch needs to open a pull request / merge request. */
export interface NewPullRequest {
  /** Source branch (GitHub `head`, GitLab `source_branch`). */
  head: string;
  /** Target branch (GitHub `base`, GitLab `target_branch`). */
  base: string;
  title: string;
  body: string;
}

/** One file to commit into a target repo during onboarding (#4). */
export interface PutFileInput {
  path: string;
  content: string;
  /** Commit message. Unused when the file already has this exact content. */
  message: string;
  /** Defaults to the repo's default branch. */
  branch?: string | null;
  /**
   * Write only when the path does not exist. For `ci.yml`, whose *content* we do
   * not own — a repo's existing CI must never be clobbered by a re-run, even
   * though its content differs from our template.
   */
  createOnly?: boolean;
}

export interface PutFileResult {
  /** False when the file already had this exact content — the re-run is a no-op. */
  committed: boolean;
  commitUrl: string | null;
}

/**
 * Writing a repo's automation: workflow files, skills, and the Claude auth secret
 * (#4). Obtained from {@link GitProvider.automationSetup}, which returns `null` for
 * a provider that has no `claude-code-action` to install — that is GitLab, and the
 * `null` is the type system carrying that fact rather than a thrown error at the
 * bottom of a call stack.
 *
 * No method here returns a secret value, and none echoes one back (#4 AC 13).
 */
export interface RepoAutomationSetup {
  /** Idempotent: identical content commits nothing (#4 AC 10). */
  putFile(input: PutFileInput): Promise<PutFileResult>;
  /** Sealed with the repo's public key before it leaves this process (#4 AC 4). */
  setSecret(name: string, value: string): Promise<void>;
  /** True if a secret was removed; false if it was not there. */
  deleteSecret(name: string): Promise<boolean>;
}

/** Where a steer comment goes (F4.5): the issue or its PR/MR. */
export interface CommentTarget {
  repo: RepoRef;
  kind: "issue" | "pr";
  number: number;
}

/**
 * The single interface the whole app depends on. Adapters are constructed bound
 * to a provider + host + token by the factory in ./index.ts. All methods are
 * async (every call hits the network).
 */
export interface GitProvider {
  /** Validates the token and returns its rate-limit budget (throws if invalid). */
  getRateLimit(): Promise<RateLimit>;
  discoverRepos(): Promise<RepoSummary[]>;
  getRepoContext(repo: RepoRef, claudeMdPath?: string | null): Promise<RepoContext>;
  /**
   * A repo file's UTF-8 text, or null when it is missing or not decodable text
   * (binary). Repo-scoped; spec-chat reads through this so the seam guard keeps
   * the tool executor off Octokit/gitbeaker directly (#27). `ref` reads at a
   * branch/tag/sha instead of the default branch — the review gate reads a PR's
   * artifact off the PR head, which is not yet on the default branch (#34).
   */
  readFile(repo: RepoRef, path: string, ref?: string): Promise<string | null>;
  /** Entry names directly under a repo-relative directory (#27); `ref` as readFile (#34). */
  listFiles(repo: RepoRef, path: string, ref?: string): Promise<string[]>;
  createIssue(repo: RepoRef, spec: SpecInput): Promise<IssueRef>;
  postComment(target: CommentTarget, body: string): Promise<void>;
  getIssue(repo: RepoRef, issueNumber: number): Promise<Issue>;
  /** Close an issue — the canary closes its throwaway on both paths (#5). */
  closeIssue(repo: RepoRef, issueNumber: number): Promise<void>;
  /**
   * Delete a branch. Idempotent: a missing branch is a no-op, not an error, so
   * the canary can clean up whether or not a run produced a branch (#5).
   */
  deleteBranch(repo: RepoRef, branch: string): Promise<void>;
  /** Open issues in the repo (excludes PRs/MRs) — used to adopt existing work onto the board. */
  listOpenIssues(repo: RepoRef): Promise<IssueRef[]>;
  /** Excludes revert PRs — a revert of the ticket's PR is not the ticket's PR. */
  findLinkedPR(repo: RepoRef, issueNumber: number): Promise<PRRef | null>;
  /** The revert of `prNumber`, if a user has opened one (T1-8). */
  findRevertPR(repo: RepoRef, prNumber: number): Promise<RevertRef | null>;
  /**
   * Where to send the user to revert `prNumber` themselves. Dispatch performs
   * no write (ADR-0004): GitHub returns its dedicated revert page, GitLab the
   * MR page, because `api/v4` exposes no revert route.
   */
  getRevertUrl(repo: RepoRef, prNumber: number): Promise<string>;
  getPRStatus(repo: RepoRef, prNumber: number): Promise<PRStatus>;
  /** Changed files + patches for a PR/MR. Bounded by the provider (T1-5). */
  getPRDiff(repo: RepoRef, prNumber: number): Promise<PRDiff>;
  getWorkflowRuns(repo: RepoRef, ref: string): Promise<Run[]>;
  /**
   * Billable timing for one workflow run (T2-4), or `null` when the provider has
   * no billable-timing data for it — GitLab (no GitHub-Actions concept) always
   * returns null, and GitHub returns null for a run whose usage is unavailable.
   * `null` is "unknown", which the cost view must never render as zero.
   */
  getRunTiming(repo: RepoRef, runId: string): Promise<RunTiming | null>;
  /**
   * Workflow runs on `ref` with raw status/conclusion preserved. The canary
   * polls this instead of `getWorkflowRuns` because the latter erases
   * `action_required` — the exact state it must fail on (#5, ADR-0002).
   */
  getWorkflowRunsRaw(repo: RepoRef, ref: string): Promise<RawWorkflowRun[]>;
  mergePR(repo: RepoRef, prNumber: number, method: MergeMethod): Promise<MergeResult>;

  /** Every branch in the repo, with its tip sha (#4). */
  listBranches(repo: RepoRef): Promise<BranchRef[]>;
  /**
   * Who authored `sha`. The poller uses this to tell Claude's branch from a
   * human's before opening a pull request from it — a mistake that is not
   * recoverable, so the rule is sampled, never inferred (#4 AC 9).
   */
  getCommitIdentity(repo: RepoRef, sha: string): Promise<CommitIdentity>;
  /**
   * Open a pull request. Dispatch does this, not the workflow: a PR authored by an
   * App installation token triggers `pull_request` CI without an approval gate,
   * which #22 observed directly (ADR-0006 [2], [8]).
   */
  createPullRequest(repo: RepoRef, input: NewPullRequest): Promise<PRRef>;

  /**
   * How to write this repo's automation, or `null` when the provider has none to
   * write. `claude-code-action` is GitHub-only, so the GitLab adapter returns
   * `null` and callers render "not supported" instead of catching an exception.
   */
  automationSetup(repo: RepoRef): RepoAutomationSetup | null;
}

/** Provider-specific issue auto-close keyword (ARCH §5). */
export function autoCloseKeyword(provider: ProviderId): string {
  return provider === "gitlab" ? "Closes" : "Fixes";
}

# Git commit messages

Applies whenever you write a commit message (or a PR description).

Commit at the end of each task without asking me. Never on `master`/`main`
unless I explicitly say so: create a branch first. Push only when I ask,
except to a branch with a pull request (see below).

## Review feedback

Changes asked for in a code review go in `git commit --fixup=<sha>`
commits, one per commit being corrected (find it with `git blame` /
`git log -L`), never in a new standalone commit. Don't autosquash them:
the Herdr PR watch does it once a human approves the PR, or I do.

## Pull request

Open the pull request as a draft (`gh pr create --draft`) right after the
branch's first commit, without asking me. I mark it ready for review
myself. Then push every new commit of the branch, fixups included, as soon
as it is made, so the pull request follows the work. Never force-push
without asking me.

Once the branch has an open pull request (`gh pr view --json number`), every
new commit carries `Closes #<PR>` in its footer.

The commits made before the pull request get the trailer too. Before you
open a pull request, and when one has just been opened another way, read
`~/.claude/docs/pr-trailer.md` and follow it.

## Sonar issues

At the end of a task on a branch with an open pull request, and before
you run `gh pr ready` or `gh pr create` without `--draft`, fix what you
safely can of the SonarQube issues the change brings, so that no reviewer
has to point them out.

- The PR's Sonar check has finished on the current head (`gh pr checks`):
  `sonar list issues -p <sonar.projectKey> --pull-request <N>`.
- Otherwise: `sonar analyze agentic --base origin/<base branch> --force` (`--force`
  skips the prompt it asks on a large change set).
- Fix the issues in the lines the change touches when the fix keeps the
  behavior: nested ternary, cognitive complexity, duplicated literal,
  unused code, and so on.
- Don't fix an issue whose fix could change the behavior (null handling,
  exceptions, equality, concurrency, a public signature) or that the tests
  don't cover, one outside the pull request's scope, or a false positive.
  Name each one with the reason in your reply; I decide.
- No Sonar in the repository (no Sonar check, no `sonar.projectKey`) or no
  `sonar` CLI: skip the step and say so.

## Subject

- English, imperative mood, no trailing period: `Fix unstable Epp choice in EPP alert couples`.
- ~50 chars, never more than 72. Name the change, not the file touched.
- No `conventional commits` prefix (`feat:`, `fix:`, `chore:`) unless the repo's
  existing history already uses one — check `git log -5 --format=%B` first
  (`--oneline` hides the body and its trailers).
- Same for a ticket prefix (`RUNBO-1534: ...`): follow the repo, don't invent it.

## Body

- Mandatory for anything but a trivial one-liner. Blank line after the subject,
  wrapped at 72 columns.
- Explain **why**: the constraint, the failure mode, the option not taken, the
  external context that cannot be guessed from the code alone.
- For a bugfix, name the root cause — what was wrong and why — not the sequence
  of edits that fixes it.
- A bugfix also gets a "To reproduce" paragraph: numbered steps someone without
  the session's context can follow on the unfixed code.
  - Starting point: version, branch or commit, environment, the configuration
    or data it needs.
  - Exact actions: commands, requests (`curl ...`), input identifiers, UI clicks.
  - Observed result, with the exact error message or an excerpt of it, then
    the expected result.
  - Not reproducible by hand (race, production data)? Say why, and name the
    test that reproduces it.
  This paragraph is the one part allowed past "a handful of lines".
- Prose, not a bullet-list restating each hunk. Bullets only for a genuine
  enumeration.
- Keep it readable: a handful of lines most of the time. Go longer only when the
  change actually needs it — don't tell your life story by default.
- Plain style: no "not X but Y" contrast, no one-line closer restating the
  paragraph, no em or en dash (comma, colon, period or parentheses), no bold,
  no triad when there are not three things. Prefer "is"/"has" to "serves as",
  and none of: crucial, robust, key, seamless, leverage, ensure, enhance.
- Link public sources outside the repo when they exist: vendor documentation,
  spec, standard, upstream issue.

## Footer

- `Closes #123` for a GitHub issue or pull request, `See MERLIN-2303` for a Jira
  reference. Several on one line, the keyword repeated before each number:
  `Closes #456, closes #1234`; a bare `#1234` after a comma links nothing
  ([GitHub](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)).
- Last trailer of every commit message:
  `Co-Authored-By: Claude <MODEL_NAME> (<CONTEXT_SIZE>) <noreply@anthropic.com>`
  where `<MODEL_NAME>` and `<CONTEXT_SIZE>` are the *current* session's model, not
  a hardcoded one — e.g. `Claude Opus 5 (1M context)`, `Claude Sonnet 5 (200k context)`.
  Take the exact string from the harness instructions of the running session; if
  the harness gives no context size, drop the parentheses entirely.
- End of every PR body:
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`, then the
  signature of `github.md`.

## Never

- Don't walk through the implementation: no step-by-step of the edits, no
  trivial details the diff already shows.
- Don't describe the session ("as requested", "per review feedback") — the
  message must still make sense in two years, read alone.
- Don't pad with a summary of the obvious ("update tests", "refactor code").

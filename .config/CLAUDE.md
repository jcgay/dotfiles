# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
Paths below are relative to `$HOME`, the yadm work tree. `~/CLAUDE.md` only points here, so this guide is not loaded in every project under `$HOME`.

## What this is

Personal macOS dotfiles managed with [yadm](https://yadm.io). yadm is `git` with extras; it tracks files **in place** — no symlinks. The working tree *is* `$HOME`, so `.config/fish/...`, `.gitconfig`, etc. are the real files in use. Nothing to build or lint; the only tests are the Herdr mods' and the Claude scripts' self-checks (see Tests).

## yadm, not git

Outside this checkout, the repo is operated via `yadm <git-subcommand>` (`yadm status`, `yadm add ~/.config/foo`, `yadm commit`, `yadm push`). yadm always points at the dotfiles repo regardless of `cwd`.

## Templates and classes (the main gotcha)

A **class** (`Work` or `Personal`) is stored locally per machine (`yadm config local.class`) and never committed. Files ending in `##template` are rendered by class and by machine architecture:

- Edit the `##template`, **never** the rendered file (`.gitconfig`, `.config/ghostty/config`, `.config/herdr-app/config.json`) — `yadm alt` overwrites it. Run `yadm alt` after editing a template or changing class.
- Rendered outputs are **gitignored**, not tracked (see `.gitignore`), so `yadm status` stays clean regardless of class or architecture.
- yadm has **no external Jinja engine installed**; its built-in processor only handles the **multi-line** `{% if %}` / `{% else %}` / `{% endif %}` form — one directive per line. Inline conditionals silently pass through unrendered.

Templates branch on two axes: the class switches the git `user.email` and the Herdr mods' settings (`.config/herdr-app/config.json##template`: GitHub owners, Jenkins, Jira, QA Docker hosts); `yadm.arch` switches Homebrew-prefix paths (`/opt/homebrew` on Apple Silicon `arm64`, `/usr/local` on Intel `x86_64`) — e.g. the `fish` binary path in `.config/ghostty/config##template` and `.config/yadm/bootstrap`.

## fish shell config

- `.config/fish/conf.d/*.fish` files load **before** `config.fish` (alphabetical). Tool init that must run last (starship, mise, fzf) lives in `config.fish`.
- `~/.localrc.fish` is sourced at the end of `config.fish` for secrets/per-machine overrides — **not tracked**. Put machine-specific or sensitive values there, never in tracked files.
- `git` is wrapped as a fish function forcing `LANG=en_US.UTF-8`; internal calls must use `command git` to avoid recursion (see `conf.d/git.fish`).
- Plugins are managed by Fisher via `.config/fish/fish_plugins`.
- **Keep `.config/fish/README.md` in sync** with any fish config change (aliases/abbr, key bindings, functions, plugins). It's a hand-written zsh→fish onboarding guide, not generated — update the relevant section when behavior changes.

## Where things live

- `.Brewfile`: Homebrew packages (`brew bundle --global`). `.config/mise/config.toml`: JVM/JS toolchain versions. `.mackup.cfg`: manifest of the GUI app prefs synced via Google Drive; the prefs are **not** in this repo.
- `.local/bin/`: personal scripts, most documented in their header or `--help`. `dot` updates everything, `dotup` upgrades Homebrew and the SonarQube CLI.
- `Library/LaunchAgents/`: launchd jobs; `launchd-status [name]` shows their state and logs. `dot` loads the `fr.jcgay.*` ones that changed or are missing, not `com.glane.*`: `launchctl bootout gui/$(id -u)/<job>` stops one only until the next `dot`. `perf-journal` needs toolsmith's `stall-probe`, which nothing installs: bootstrap loads its job only when the probe exists.
- `docs/superpowers/specs/` and `.config/herdr-app/docs/`: designs of the scripts and mods.
- `Library/Application Support/rtk/config.toml`: keeps `yadm` in `exclude_commands`, or rtk's hook rewrites `yadm x` into `rtk git x`, which fails outside a git repo.
- `.config/yadm/bootstrap`: new-machine setup, re-runnable with `yadm bootstrap`, comments in French.

## Claude Code config (`~/.claude/`)

- Only hand-written files are tracked: a new one needs a line in the whitelist `~/.claude/.gitignore`.
- `settings.json` and `CLAUDE.md` are **not** tracked: bootstrap redoes plugins, MCP, hooks, settings and the rtk/build-brief sections. A change made there by hand also goes into bootstrap, or the next machine does not get it.
- MCP servers to keep out go in `deniedMcpServers` (bootstrap). Removing one is not enough: `sonar update` puts SonarQube's back, and turning a claude.ai connector off in `/mcp` only holds for the current folder.
- `harnais/` (`Work` class) is a local plugin of symlinks into the `softwarevidal/harnais` clone. It symlinks the whole `agents/` folder because Claude Code ignores a symlinked agent file, and its name keeps the `harnais:qa-*` agent types the skill calls. The real harnais plugin stays out, for its hooks, rules and dependencies.

## Plugins and skills per project

`.local/bin/claude` wraps Claude Code (it comes before Homebrew in `PATH`, and Herdr's `start-work` runs it too). When a session starts, it reads the git repo's tracked files and passes `--settings` to turn back on the plugins and skills that repo needs: Docker, Gradle, Jenkins, SonarQube, front-end, and Datadog's `pup` plugin in `arthur` (matched by its `origin` URL, since no file of it names Datadog). They are off by default: bootstrap writes the output of `claude --wrapper-defaults` into `~/.claude/settings.json`, as `enabledPlugins: false` and `skillOverrides: "user-invocable-only"` (hidden from the model, `/name` still works). The rule table at the top of the wrapper is the only list; `claude.test` checks it. Claude Code comes from Homebrew (`claude-code@latest` cask): never run its native installer (`claude install`, `install.sh`), which writes its symlink at `~/.local/bin/claude` and silently replaces the wrapper (a modified file in `yadm status`).

**Every new plugin or skill (bootstrap, `npx skills`, `claude plugin install`) goes through this table**: give it a rule (a file signal) or decide it stays always on, and say which in the commit. A plugin left out of the table loads in every session.

## Herdr desktop app

`.config/herdr-app/` is the Herdr app's whole interface as files. Its `AGENTS.md` (rewritten by Herdr on every start, not tracked) documents layouts, keys, mods and their APIs: before changing a mod, open a file of that folder with the Read tool (not `cat`) so it loads. What each of our mods does is in `.config/herdr-app/README.md` and `mods/<name>/README.md`.

- Tools: `herdr-app --skill` and `hc --skill` print the manuals, `herdr-app check ~/.config/herdr-app/mods/<name>` checks a mod, `herdr-app status` reports the window's mod errors, `herdr-app shot <file.png>` captures it without any macOS permission.
- A block's layout props come from `props()`, not `init`'s argument.
- Herdr overwrites its shipped layouts and mods at start, so customizations live in clones: the `jc` layout and the `spaces-jc`, `status-jc` and `tabs-jc` mods. `ardoise`, `journal`, `pr`, `projects` and `start-work` are our own.
- **New mod:** write `mod.json` with `"place": "none"` first. Otherwise Herdr places the mod at the root of the shown layout the first time it sees the folder. Check `yadm diff` of the layout afterwards.
- What differs between machines (GitHub `owners`, Jenkins folder, Jira, QA Docker hosts) lives in `config.json`, rendered from `config.json##template`; without it, `status-jc`, `pr` and `start-work` touch no GitHub or Jira.
- Never commit the `gpui-kit.d.ts` and `jsconfig.json` Herdr writes into each mod (gitignored).
- **`STEP_HELP`, `STATE_HELP` and `LABEL_HELP` in `mods/pr/main.js` restate `status-jc` by hand**, since a mod cannot import another mod's files. A step, state, label or button changed in `status-jc`'s `watch.js` (`decide()`, `LABELS`) or `pipeline.js` (`bandOf()`) needs the same change there.

Herdr never updates a clone, so the originals of our clones are committed too (`layouts/main.json`, `mods/tabs/`, `mods/workspace-status/`, `keys.default.json`): they are the merge base of `herdr-upstream`, which `dot` runs to merge Herdr's changes into the clones and `keys.json`.

- **Cloning another layout or mod:** use `layout.clone` / `mod.clone` (they write `cloned_from`), and commit the original in the same commit as the clone: the layout JSON, or every file of the mod folder except the two generated ones.
- **After an update:** a conflict leaves the clone untouched and writes `<file>.conflict`. Resolve it into the clone, run `herdr-app check`, then commit the clones and the new originals together.

## Tests

A mod keeps the logic worth testing (parsing `lsof`, `gh`, `jk` or `docker inspect` output, matching ports or deployments) in a pure module that imports nothing from Herdr (`ports.js`, `model.js`), next to a `*.test.mjs` for `node:test`. Run them all with:

```sh
node --test ~/.config/herdr-app/mods/*/*.test.mjs
```

GitHub Actions (`.github/workflows/test.yml`) runs the same command on every push and pull request, on the Node version of `.config/mise/config.toml`. A new mod's `*.test.mjs` is picked up by the glob.

The Claude scripts (`~/.claude/scripts`, `hooks`, `skills/pr-review/scripts`, `statusline-command.sh`, `.local/bin/claude`, `.local/bin/wt-prune`, `.local/bin/launchd-status`, `.local/bin/addition`, `.local/bin/perf-journal`) carry bash self-checks (with a fake `gh` or `claude` where they call one), named `*.test` or `*_test.sh`. CI runs them too; locally, from `~`:

```sh
for t in .claude/scripts/*.test .claude/hooks/*.test .claude/skills/pr-review/scripts/*_test.sh .local/bin/claude.test .local/bin/wt-prune.test .local/bin/launchd-status.test .local/bin/addition.test .local/bin/perf-journal.test .claude/statusline-command.test; do bash "$t" || echo "FAIL $t"; done
```

`skills/pr-demo/scripts/narrate_test.sh` needs ffmpeg and a speech engine, so it is run by hand only.

The Claude mods (`~/.claude/mods/*`) are tested with the `claude` CLI, so by hand only, not in CI: `for m in ~/.claude/mods/*/; do claude plugin test "$m" || echo "FAIL $m"; done`.

## Conventions

- Commit messages use Conventional Commits (`feat(...)`, `fix(...)`, `chore: ...`) — match recent history.
- Default branch for PRs is `master`.
- **Every change updates the READMEs it touches**, in the same commit: `.config/fish/README.md`, `.config/herdr-app/README.md` (a French cheatsheet of the keys, the `jc` layout, our mods and the CLI), each mod's `README.md`, a skill's `SKILL.md` or README, this file. They are hand-written, nothing regenerates them: before committing, reread the README of every folder the diff touches and fix what the change made wrong or left out.

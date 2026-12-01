# Panneau Ardoise Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A side-panel view in Herdr listing today's Ardoise tasks, with "done", and Aller / Rouvrir / Commencer per task.

**Architecture:** New mod `mods/ardoise` (view in `main.js`, pure logic in `model.js`), a block in layout `jc`'s `panel-body`, a button in `tabs-jc`. Commencer opens `projects` in a `pick` mode that hands the chosen repo and the task title to `start-work` through `openOverlay` props.

**Tech Stack:** Herdr mods (QuickJS, `herdr` / `gpui-kit` / `gpui-base`), `node:test`.

**Spec:** `~/.config/herdr-app/docs/2026-12-02-ardoise-panel-design.md`

## Global Constraints

- Only the `ardoise` CLI: `ardoise list --json`, `ardoise done <full id>`. Never read, write or watch `~/Library/Application Support/Ardoise/ardoise.json`.
- Use only `id`, `title`, `status`, `context` of a task.
- `model.js` imports nothing from Herdr.
- `mod.json` written before the mod's other files, with `"place": "none"`; check `yadm diff` of `layouts/jc.json` after.
- Never commit `gpui-kit.d.ts` / `jsconfig.json`.
- UI copy in French, as in the spec: « N ouvertes », « Rien aujourd'hui », **Aller**, **Rouvrir**, **Commencer**.
- Commits: Conventional Commits, on `master` (yadm), each with the READMEs it touches.

## Review Focus

- `ardoise` missing from the mods' `PATH` → the error shown in red, not a blank panel (check by hand, fall back to `~/.local/bin/ardoise`).
- `list --json` that is not JSON or not an array → `parseTasks` throws a French message, panel keeps the last list (test in Task 1).
- A task whose `context.herdr` lacks `folder` → never **Rouvrir**, falls to **Commencer** (test in Task 1).
- A remote space (`machine` set) with the same folder path → not a match (test in Task 1).
- `done` fails (exit 1, app slow) → box unchecks, stderr shown; a later read fixes it if the app finished after all.

---

### Task 1: `model.js`, pure logic

**Files:**
- Create: `mods/ardoise/mod.json` (`{ "place": "none", "title": "Ardoise" }`), `mods/ardoise/model.js`, `mods/ardoise/model.test.mjs`

**Interfaces:**
- Produces:
  - `parseTasks(stdout: string): Task[]`, `Task = { id, title, status, context }` (context may be `null`). Throws `Error("réponse d'ardoise illisible")` on bad JSON / non-array.
  - `spaceOf(task, spaces: SpaceInfo[], panes: PaneInfo[]): string | null`: `context.kind === "herdr"`; a local space (`!machine`) whose id is `context.herdr.space`, else a local space owning (via `space.tabs[].id === pane.tab`) a pane with `cwd === context.herdr.folder`.
  - `arrange(tasks, spaces, panes, shown: string | null): { here: Task[], others: Task[] }`: order kept inside each group.
  - `actionOf(task, spaceId: string | null, shown, folderExists: boolean): "aller" | "rouvrir" | "commencer" | null`
  - `reopenArgv(task): string[]`: `["claude", "--resume", s]` or `["claude"]`.
  - `openCount(tasks): number`.

- [ ] **Step 1: Write the failing tests** in `model.test.mjs` (header comment `// node --test ~/.config/herdr-app/mods/ardoise/model.test.mjs`), with fixtures built from the real `ardoise list --json` shape:
  - `parseTasks` keeps only the 4 fields; `parseTasks("[]")` → `[]`; `parseTasks("oops")` and `parseTasks("{}")` throw `/illisible/`.
  - `spaceOf`: id match; id gone but a pane of space B has `cwd === folder` → B; remote space with same id → null; slack task → null.
  - `arrange`: tasks of the shown space first, others after, Ardoise order kept in both.
  - `actionOf`: done → null; in shown space → null; herdr, space open elsewhere → `"aller"`; herdr, closed, folder exists → `"rouvrir"`; closed, folder gone → `"commencer"`; herdr without `folder` → `"commencer"`; slack / no context → `"commencer"`.
  - `reopenArgv` with and without `claudeSession`.
  - `openCount` counts `status === "open"`.
- [ ] **Step 2:** `node --test mods/ardoise/model.test.mjs` → FAIL (module missing).
- [ ] **Step 3:** Implement `model.js`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(ardoise): sort today's Ardoise tasks by Herdr space`.

### Task 2: the panel

**Files:**
- Create: `mods/ardoise/main.js`, `mods/ardoise/README.md`, `mods/tabs-jc/ardoise.svg`
- Modify: `layouts/jc.json` (block `{ "id": "ardoise", "type": "block", "content": { "mod": "ardoise" } }` after `journal`), `mods/tabs-jc/main.js:151,185` (`"ardoise"` in `syncPanel` list, `panelButton("ardoise", "mods/tabs-jc/ardoise.svg", "Ardoise")` after Journal), `keys.json` (`"cmd-shift-a": "tabs-jc.panel:ardoise"`), `mods/tabs-jc/README.md`, `.config/herdr-app/README.md` (screen sketch, shortcut table, panel list)

**Interfaces:**
- Consumes: Task 1's functions.
- Produces: `openOverlay({ mod: "projects", kind: "dialog", width: 520, height: 420, props: { pick: { text } } })` on Commencer (Task 3 implements the receiving side).

- [ ] **Step 1:** `main.js` following `journal/main.js`: `visible()` on block `ardoise`; `read(cx)` with a sequence number (latest wins) runs `exec("ardoise", ["list", "--json"], { timeout: 5000 })`; reads when it becomes visible, when the shown space id changes, on `↻`, after a `done`, and via `cx.timer.every(60000, …)` only if `visible()`. Folder existence for herdr tasks without an open space: one `exec("sh", ["-c", 'for d; do [ -d "$d" ] && echo "$d"; done', "sh", ...folders])` per read.
- [ ] **Step 2:** Rows as in the spec sketch; box click = optimistic `done` then `exec("ardoise", ["done", id], { timeout: 5000 })`, on non-zero revert and show trimmed stderr in `t.ansi1`; buttons: Aller → `run("space.select", { id })`; Rouvrir → `run("space.new", { folder })` then `run("pane.split", { direction: "down", argv: reopenArgv(task) })`; Commencer → the overlay above.
- [ ] **Step 3:** Verify: `herdr-app check ~/.config/herdr-app/mods/ardoise` and `.../tabs-jc` → no error; `yadm diff ~/.config/herdr-app/layouts/jc.json` shows only the new block; `herdr-app status` has no mod error; open the panel (`⌘⇧A` or `herdr-app` command `tabs-jc.panel:ardoise`) and `herdr-app shot` → the 3 tasks visible, the current space's first. If `ardoise` is not found, use `${home()}/.local/bin/ardoise`.
- [ ] **Step 4:** Commit `feat(ardoise): show today's Ardoise tasks in a side panel`.

### Task 3: Commencer through projects and start-work

**Files:**
- Modify: `mods/projects/lib.js` (+ `pickOrder`), `mods/projects/lib.test.mjs` (or the existing test file), `mods/projects/main.js`, `mods/projects/README.md`, `mods/start-work/main.js:23-56`, `mods/start-work/README.md`

**Interfaces:**
- Consumes: `props().pick = { text }` in projects; `props().folder`, `props().text` in start-work.
- Produces: `pickOrder(rows: string[], first: string | null): string[]`: `first` moved to the top when present, else unchanged.

- [ ] **Step 1:** Failing test for `pickOrder` (first moved up; absent or null → same array order). Run `node --test mods/projects/*.test.mjs` → FAIL.
- [ ] **Step 2:** Implement; PASS.
- [ ] **Step 3:** `projects/main.js`: when `props().pick`, title « Choisir le dépôt », the shown space's repo computed once in `load` (git `--git-common-dir` from `focused()?.cwd || shown space folder`, then `repoOfFolder(main, this.roots, set(names))`), rows through `pickOrder` only while the input is empty; `open(name)` closes then `openOverlay({ mod: "start-work", kind: "dialog", width: 680, height: 480, props: { folder: `${this.root}/${name}`, text } })`, no `recent` stamp, no space. Without `pick`: unchanged.
- [ ] **Step 4:** `start-work/main.js`: `load` uses `props().folder` before `f?.cwd`; after the repo is known, if `props().text`, `this.input.set_value(text)` and run the search as the change handler does.
- [ ] **Step 5:** `herdr-app check` both mods; by hand: Commencer on the Slack task → projects with the shown repo first → `↵` → start-work on that repo with the title filled, search run. `⌘⇧O` and `⌘⇧J` unchanged.
- [ ] **Step 6:** Commit `feat(ardoise): start work from a task through projects and start-work`.

### Task 4: wrap-up

- [ ] **Step 1:** `~/.config/CLAUDE.md`, Herdr section: add `ardoise` to the list of our own mods (one clause).
- [ ] **Step 2:** `node --test ~/.config/herdr-app/mods/*/*.test.mjs` → all pass.
- [ ] **Step 3:** Commit `docs(herdr): list the ardoise mod`.

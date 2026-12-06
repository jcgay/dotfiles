# Panneau des ports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a `ports` view of the side panel listing every local space's listening ports, to open one in the browser, go to its space, or stop its process.

**Architecture:** `status-jc` already maps every listener to a space each 5 s; it now also keeps the process name, curls every space's ports, and publishes the list with `setShared("ports", …)`. The `pr` mod gets a fourth view, `ports`, that only reads `shared("ports")` and `spaces()`, like the `watch` view reads `shared()`.

**Tech Stack:** Herdr mods (JS, `gpui-kit`, `gpui-base`, `herdr`), `node:test`, yadm.

**Spec:** `~/.config/herdr-app/docs/2026-12-06-ports-panel-design.md`

## Global Constraints

- Only `status-jc` runs `lsof`, `ps`, `curl`; the view runs only `open` and `kill`.
- Pure logic lives in modules that import nothing from Herdr (`status-jc/ports.js`, `pr/model.js`), tested by `*.test.mjs`.
- The status bar keeps showing only the shown space's ports.
- Key: `cmd-shift-k` → `tabs-jc.panel:ports`.
- UI copy in French: empty list « Aucun port ouvert », button tooltip « Ports des spaces ».
- Commits with `yadm` on `master` (no branch, no PR), Conventional Commits, `Co-Authored-By` trailer.
- Every touched folder's README updated in the same commit.

## Review Focus

- A space closed after the round that published its port: its row disappears, no crash (test in Task 2).
- Two processes on one port (IPv4 one, IPv6 other): two rows, distinct ids, no gpui id clash (test in Task 2, id from `pid:port`).
- Panel opened before `status-jc`'s first round (`shared("ports")` undefined): « Aucun port ouvert » (test in Task 2).
- `setShared` re-renders every mod: publish only when the list changed, or every window re-renders each 5 s (Task 1 step 5).
- « Arrêter » on a pid already gone: `kill` fails, the error shows under the row, nothing else breaks (manual check in Task 2 step 8).
- A remote space: never in the list (`status-jc` already skips `s.machine`; nothing to add).

---

### Task 1: `status-jc` publishes every space's ports with their process

**Files:**
- Modify: `mods/status-jc/ports.js` (new `parseCommands`, `healthPlan` loses its `space` parameter)
- Modify: `mods/status-jc/main.js:191-240` (`refresh`)
- Test: `mods/status-jc/ports.test.mjs`
- Modify: `mods/status-jc/README.md` (section on ports: curl now asks every space; the list is published as `shared("ports")`)

**Interfaces:**
- Produces: `parseCommands(out: string): Map<number, string>` from `lsof -Fpcn` output (`p<pid>` then `c<command>`).
- Produces: `healthPlan(found, previous, now)`: same as today without the shown-space filter.
- Produces: `shared("ports")`: `[{ pid: number, port: number, space: string, command: string, state: "up" | "starting" }]`, sorted by port.

- [ ] **Step 1: Write the failing tests** in `ports.test.mjs`

```js
test("parseCommands keeps each listener's command name", () => {
  const m = parseCommands("p10\ncjava\nf5\nn*:8080\np11\ncnode\nf3\nn*:3000\n");
  assert.equal(m.get(10), "java");
  assert.equal(m.get(11), "node");
});
```

Rewrite the `healthPlan` test as « healthPlan asks every space, and an up port every 30 s »: same fixtures, call `healthPlan(found, previous, now)`, expect `plan(2000)` to be `[[8080, false, "up"], [3000, true, "starting"], [5000, true, "starting"]]`; the two other assertions unchanged but without the `"a"` argument. Add `parseCommands` to the import.

- [ ] **Step 2: Run, expect FAIL**

Run: `node --test ~/.config/herdr-app/mods/status-jc/ports.test.mjs`
Expected: FAIL (`parseCommands` is not exported; `5000` not asked).

- [ ] **Step 3: Implement** `parseCommands` (same loop shape as `parseCwds`, on `c` lines) and drop the `f.space === space &&` condition and the parameter from `healthPlan`; update its comment.

- [ ] **Step 4: Run, expect PASS** (same command; whole file green).

- [ ] **Step 5: Wire `refresh` in `main.js`**

- `lsof` flags `-Fpn` → `-Fpcn`; `parseListeners` ignores `c` lines already. `const commands = parseCommands(listen.stdout)`.
- `found.push({ pid, port, space, command: commands.get(pid) ?? "" })`.
- `healthPlan(found, previous, Date.now())`; remove `shown` and the « curl only what the bar shows » comment (say every space is curled, for the ports panel).
- After `this.ports` is set (and when `byPid.size === 0` sets `[]`): publish with `setShared("ports", list)` where `list` keeps `pid, port, space, command, state`, only when `JSON.stringify(list)` differs from the last published string (keep it on `this`). Import `parseCommands`.

- [ ] **Step 6: Check the mod and all tests**

Run: `herdr-app check ~/.config/herdr-app/mods/status-jc && node --test ~/.config/herdr-app/mods/*/*.test.mjs`
Expected: check OK, all tests pass. With a `python3 -m http.server 5173` running in a non-shown space, the bar of that space shows `:5173` with a green dot as soon as you switch to it (already curled).

- [ ] **Step 7: Update `mods/status-jc/README.md`, commit**

```bash
yadm add ~/.config/herdr-app/mods/status-jc
yadm commit   # feat(herdr): publish every space's ports from status-jc
```

---

### Task 2: the `ports` view of the side panel

**Files:**
- Modify: `mods/pr/model.js` (new `portRows`), Test: `mods/pr/model.test.mjs`
- Create: `mods/pr/ports.js` (class `Ports`, the view)
- Modify: `mods/pr/main.js:71-78` (`init`) and `:215-221` (`render`)
- Modify: `layouts/jc.json` (block after `ci`)
- Modify: `mods/tabs-jc/main.js:199,232`, Create: `mods/tabs-jc/ports.svg`
- Modify: `keys.json`
- Docs: `mods/pr/README.md`, `mods/tabs-jc/README.md`, `~/.config/herdr-app/README.md`, `~/.config/CLAUDE.md` (the `pr` mod's view list in « Herdr desktop app »)

**Interfaces:**
- Consumes: `shared("ports")` from Task 1.
- Produces: `portRows(ports: Array|undefined, spaces: Array<{id, name}>): Array<{ id: string, port, spaceId, spaceName, command, state }>`: rows whose space still exists, sorted by port then pid; `id` is `` `${pid}:${port}` ``.

- [ ] **Step 1: Write the failing test** in `model.test.mjs`

```js
test("portRows names each port's space and drops closed spaces", () => {
  const spaces = [{ id: "s1", name: "merlin" }, { id: "s2", name: "harnais" }];
  const ports = [
    { pid: 2, port: 8080, space: "s2", command: "java", state: "up" },
    { pid: 1, port: 3000, space: "s1", command: "node", state: "starting" },
    { pid: 3, port: 3000, space: "s1", command: "python3", state: "up" },
    { pid: 4, port: 9000, space: "gone", command: "x", state: "up" },
  ];
  assert.deepEqual(portRows(ports, spaces).map((r) => [r.id, r.spaceName, r.command]),
    [["1:3000", "merlin", "node"], ["3:3000", "merlin", "python3"], ["2:8080", "harnais", "java"]]);
  assert.deepEqual(portRows(undefined, spaces), []);
});
```

- [ ] **Step 2: Run, expect FAIL**: `node --test ~/.config/herdr-app/mods/pr/model.test.mjs` (`portRows` not exported).

- [ ] **Step 3: Implement `portRows`** in `model.js`, export it; add to the test import.

- [ ] **Step 4: Run, expect PASS** (same command).

- [ ] **Step 5: Create `mods/pr/ports.js`**: `export class Ports { render(cx, t) }`, header comment naming the design doc. Reads `portRows(shared("ports"), spaces())`. One row per entry, same look as the CI rows (`text_size(12)`, padding): `:port` (id `port-<id>`, hover, `exec("open", [`http://localhost:${port}/`])`, tooltip « Ouvrir dans le navigateur »), the state dot (filled `t.done` when `up`, else outlined `t.working` with the same `loop("opacity", …)` as `status-jc`), the space name (clickable: `run("space.select", { id: spaceId })`, tooltip « Aller au space »), the command in `t.dim`, then an « Arrêter » action: first click arms « Confirmer ? » in `t.blocked` for 4 s (`CONFIRM_MS`, same as `guarded` in `main.js`), second runs `exec("kill", [String(pid)])` (SIGTERM, no `-9`); a non-zero code shows the first stderr line under the row for 5 min. Empty: « Aucun port ouvert » in `t.muted`. No timer: `setShared` re-renders.

- [ ] **Step 6: Dispatch in `main.js`**: add `"ports"` to the view list in `init`; `if (this.view === "ports") { this.ports = new Ports(); return; }`; in `render`, `if (this.view === "ports") return this.ports.render(cx, theme());`. Update the « Two panels from one mod » comment to list the views.

- [ ] **Step 7: Wire the panel**: in `layouts/jc.json`, a block `{ "id": "ports", "type": "block", "content": { "mod": "pr", "props": { "view": "ports" } } }` after `ci`; in `tabs-jc/main.js`, `"ports"` in the `syncPanel` list after `"ci"` and `.child(panelButton("ports", "mods/tabs-jc/ports.svg", "Ports des spaces"))` after the CI button; `tabs-jc/ports.svg`, a 24×24 stroke icon in the style of `ci.svg` (e.g. a plug); `keys.json`: `"cmd-shift-k": "tabs-jc.panel:ports"` after `cmd-shift-i`.

- [ ] **Step 8: Check**

Run: `for m in pr tabs-jc status-jc; do herdr-app check ~/.config/herdr-app/mods/$m; done && node --test ~/.config/herdr-app/mods/*/*.test.mjs && herdr-app status`
Expected: checks OK, tests pass, no mod error. Then, with `python3 -m http.server 5173` in another space: `⌘⇧K` opens the panel, the row `:5173 ● <space> python3.x` appears within 5 s, clicking the port opens the browser, clicking the space switches to it; `herdr-app shot /private/tmp/claude-2116771529/s/618150540350/scratchpad/ports.png` to look at it. Stop it with « Arrêter » twice: the row leaves within 5 s; a single click reverts after 4 s.

- [ ] **Step 9: Docs, then commit**: `mods/pr/README.md` (the view), `mods/tabs-jc/README.md` (button), `~/.config/herdr-app/README.md` (key `⌘⇧K`, the view in the `jc` layout), `~/.config/CLAUDE.md` (`pr`'s views list gains `ports`). Check `yadm diff` of `layouts/jc.json` holds only the new block.

```bash
yadm add ~/.config/herdr-app/mods/pr ~/.config/herdr-app/mods/tabs-jc ~/.config/herdr-app/layouts/jc.json ~/.config/herdr-app/keys.json ~/.config/herdr-app/README.md ~/.config/CLAUDE.md
yadm commit   # feat(herdr): side panel listing every space's ports
```

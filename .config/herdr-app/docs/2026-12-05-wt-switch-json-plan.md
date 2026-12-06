# `wt switch --format=json` : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lire le dossier d'un `wt switch` dans sa sortie JSON, et montrer la vraie erreur de wt.

**Architecture:** dans chacun des trois mods, deux fonctions pures `switchedPath(stdout)` et `errorLine(text)` dans le module déjà testé ; le code Herdr les appelle.

**Tech Stack:** mods Herdr JS, `node:test`, worktrunk 0.83.0.

**Spec:** `~/.config/herdr-app/docs/2026-12-05-wt-switch-json-design.md`

## Global Constraints

- Les mêmes deux fonctions, mêmes noms et même comportement, dans les trois mods.
- La recherche d'un checkout existant avant `wt switch` reste.
- README de chaque mod touché à jour dans le même commit.

## Review Focus

- stdout vide ou non-JSON (vieux wt, sortie polluée) : `switchedPath` rend `null`, l'appelant garde « worktrunk n'a pas sorti … ». Test.
- JSON sans `path` : `null`. Test.
- stderr sans `✗` (git, gh) : première ligne, comme avant. Test.
- stderr vide : `null`, l'appelant garde son message par défaut. Test.
- `start-work` enlève les codes ANSI de stderr : `errorLine` reçoit le texte déjà nettoyé.

---

### Task 1 : les fonctions pures et leurs tests (trois mods)

**Files:**
- Modify: `status-jc/open.js`, `status-jc/open.test.mjs`
- Modify: `pr/ci-model.js`, `pr/ci-model.test.mjs`
- Modify: `start-work/lib.js`, `start-work/lib.test.mjs`

**Interfaces:**
- Produces: `export function switchedPath(stdout: string): string | null` et `export function errorLine(text: string): string | null`, dans chacun des trois modules.

- [ ] **Step 1 : tests, dans chaque `*.test.mjs`**

```js
test("switchedPath reads wt switch's JSON", () => {
  assert.equal(switchedPath('{"action":"created","branch":"b","path":"/w/b"}\n'), "/w/b");
  assert.equal(switchedPath(""), null);
  assert.equal(switchedPath("not json"), null);
  assert.equal(switchedPath('{"action":"existing"}'), null);
});
test("errorLine prefers wt's ✗ line", () => {
  assert.equal(errorLine("◎ Running pre-start user:copy @ /w\n✗ pre-start project:boom failed\n↳ hint"), "✗ pre-start project:boom failed");
  assert.equal(errorLine("fatal: bad ref\nmore"), "fatal: bad ref");
  assert.equal(errorLine(""), null);
  assert.equal(errorLine(undefined), null);
});
```

- [ ] **Step 2 :** `node --test ~/.config/herdr-app/mods/*/*.test.mjs` → échec (fonctions absentes).
- [ ] **Step 3 :** écrire les deux fonctions dans les trois modules (`JSON.parse` dans un try, `typeof path === "string"`).
- [ ] **Step 4 :** même commande → tout passe.

### Task 2 : les brancher

**Files:**
- Modify: `status-jc/opener.js` (branche draft), `status-jc/watcher.js` et `status-jc/merger.js` (`firstLine(r.stderr)` des helpers → `errorLine`)
- Modify: `pr/ci.js` (Corriger ; `sh` → `errorLine`)
- Modify: `start-work/work.js` (`firstLine` → `errorLine` sur le texte nettoyé)
- Modify: README de `status-jc`, `pr`, `start-work` là où ils décrivent ces `wt switch`

- [ ] **Step 1 :** chaque `wt switch` reçoit `--format=json` ; `folder = switchedPath(stdout)` remplace la relecture de `git worktree list` qui suivait.
- [ ] **Step 2 :** à la main, dans un dépôt : `wt switch --create _t --no-cd --format=json` donne un `path` qui existe ; `wt remove _t -D --foreground`.
- [ ] **Step 3 :** `herdr-app check` des trois mods et `node --test ~/.config/herdr-app/mods/*/*.test.mjs` → OK.
- [ ] **Step 4 :** README, puis commit `feat(herdr): read the wt switch folder from its JSON output`.

# Hooks worktrunk sur les `-watch` : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lancer les hooks `pre-start` de worktrunk sur chaque worktree `-watch` que `status-jc` crée.

**Architecture:** une fonction `startHooks(path)` dans `watcher.js`, appelée juste après les deux `git worktree add --detach` (`watcher.js` `prepareWorktree`, `opener.js`). Elle lance `wt -C <path> hook pre-start --yes` ; un échec est écrit au journal, jamais levé.

**Tech Stack:** mod Herdr en JS (`exec` de `herdr`), worktrunk 0.83.0.

**Spec:** `~/.config/herdr-app/docs/2026-12-05-watch-hooks-design.md`

## Global Constraints

- Un hook en échec n'arrête ni le tour ni l'ouverture : ligne au journal (`appendJournal`), la création continue.
- Rien sur un `-watch` qui existait déjà (checkout seulement).
- `README.md` de `status-jc` mis à jour dans le même commit.

## Review Focus

- Dépôt sans `.worktreeinclude` (`--require-include`) ou sans config mise : `wt hook pre-start` doit réussir sans rien copier, aucune ligne de journal. Vérifié à l'étape 3.
- `wt` qui ne finit pas (copie lente) : timeout de 600000 ms, comme les autres appels `wt` du mod (`opener.js`, `pr/ci.js`), puis ligne de journal.
- `wt` absent du `PATH` de Herdr : `exec` rejette ou rend un code non nul, les deux finissent en ligne de journal (try/catch autour de l'appel).

---

### Task 1 : `startHooks` et ses deux appels

**Files:**
- Modify: `~/.config/herdr-app/mods/status-jc/watcher.js` (nouvelle fonction après `sh`, appel après la ligne 142)
- Modify: `~/.config/herdr-app/mods/status-jc/opener.js:41` (appel après le `worktree add`)
- Modify: `~/.config/herdr-app/mods/status-jc/README.md` (diagramme ligne 117 et le paragraphe de la ligne 126)

**Interfaces:**
- Produces: `export async function startHooks(path: string): Promise<void>` dans `watcher.js`. Ne lève jamais.

- [ ] **Step 1 : écrire `startHooks(path)`**

`exec("wt", ["-C", path, "hook", "pre-start", "--yes"], { timeout: 600000 })` dans un try/catch. Code non nul ou exception : `await appendJournal([{ key: null, text: `erreur : hooks pre-start de ${path} : ${firstLine(stderr) ?? message}` }])`. Pas de test unitaire : `watcher.js` importe `herdr`, Node ne peut pas le charger, et la fonction n'a pas de logique propre.

- [ ] **Step 2 : l'appeler aux deux endroits**

`watcher.js` : `await startHooks(path)` entre le `worktree add` et `return { path }`. `opener.js` : importer `startHooks` depuis `./watcher.js` (comme `sh`), l'appeler juste après son `worktree add`, dans le même `if`.

- [ ] **Step 3 : vérifier à la main la commande sur un vrai worktree détaché**

```sh
cd ~/dev/vidal-mcp && git worktree add --detach /tmp/wt-hook-check HEAD \
  && wt -C /tmp/wt-hook-check hook pre-start --yes; echo "code $?"; ls -a /tmp/wt-hook-check | grep .env
git worktree remove --force /tmp/wt-hook-check
```
Attendu : `code 0` et `.env` listé. Même chose dans un dépôt sans `.worktreeinclude` (par ex. `~/dev` d'un autre projet) : `code 0`.

- [ ] **Step 4 : contrôles du mod**

Run: `herdr-app check ~/.config/herdr-app/mods/status-jc && node --test ~/.config/herdr-app/mods/*/*.test.mjs`
Attendu : aucune erreur, tous les tests passent.

- [ ] **Step 5 : README**

Diagramme : `Add["git worktree add --detach sur origin/branche, puis hooks pre-start de wt"]`. Paragraphe de la ligne 126 : une phrase disant que les hooks `pre-start` de worktrunk (copie du `.worktreeinclude`, `mise trust`) tournent à la création du `-watch`, et qu'un échec est écrit au journal sans arrêter la PR.

- [ ] **Step 6 : commit**

```sh
cd ~ && yadm add .config/herdr-app/mods/status-jc/{watcher.js,opener.js,README.md} && yadm commit
```
Sujet : `feat(status-jc): run worktrunk pre-start hooks on -watch worktrees`, corps en anglais disant pourquoi (`.env` et `mise trust` manquants), trailer `Co-Authored-By`.

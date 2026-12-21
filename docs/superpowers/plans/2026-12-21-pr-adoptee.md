# PR adoptée — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Faire entrer dans la Surveillance des PR une PR dont je ne suis pas l'auteur, par un bouton du panneau `pr`.

**Architecture:** Le panneau écrit une liste de clés `owner/repo#N` dans `~/.config/herdr-app/watch-adopted.json`. Chaque tour de `status-jc` la relit, lit les PR adoptées absentes de la recherche `--author=@me` et les ajoute à `found` ; les mergées ou fermées sortent du fichier. Le registre publie `me` et l'auteur de chaque PR pour le panneau.

**Tech Stack:** mods Herdr (JS), `gh`, `node:test`.

**Spec:** `~/docs/superpowers/specs/2026-12-21-pr-adoptee-design.md`

## Global Constraints

- Fichier : `${appHome()}/watch-adopted.json`, tableau JSON de clés `owner/repo#N`, gitignoré (`/.config/herdr-app/watch-adopted.json` dans `~/.gitignore`).
- Une clé dont le propriétaire n'est pas dans `owners` n'est jamais lue.
- Libellés : bouton « Surveiller cette PR » / « Ne plus surveiller », ligne « de <auteur> ».
- Les modules testés n'importent rien de `herdr`.
- Commits : Conventional Commits en anglais, `yadm` sur master.

## Review Focus

- Fichier absent ou JSON invalide : liste vide, pas d'erreur de tour (test `parseAdopted`).
- PR adoptée qui est aussi la mienne et trouvée par la recherche : pas lue deux fois (test `adoptedToRead`).
- Clé d'un propriétaire hors `owners` : ignorée (test `adoptedToRead`).
- Lecture `gh pr view` en échec : la clé reste dans le fichier (code de Task 2, pas de suppression hors `MERGED`/`CLOSED`).
- Panneau sans `me` dans le registre (premier tour pas fait) : pas de bouton.

---

### Task 1: module pur `adopted.js`

**Files:**
- Create: `~/.config/herdr-app/mods/status-jc/adopted.js`
- Test: `~/.config/herdr-app/mods/status-jc/adopted.test.mjs`

**Interfaces:**
- Produces: `parseAdopted(text: string|null) -> string[]` (clés, `[]` si absent/invalide/pas un tableau de chaînes) ; `adoptedToRead(keys: string[], found: string[], owners: string[]) -> { key, repo, number }[]` (hors `found`, propriétaire dans `owners`, clé malformée ignorée).

- [ ] Tests : `parseAdopted(null)` → `[]` ; `parseAdopted("{")` → `[]` ; `parseAdopted('["a/b#1", 2]')` → `["a/b#1"]` ; `adoptedToRead(["o/r#5", "x/r#6", "o/r#7", "bad"], ["o/r#7"], ["o"])` → `[{ key: "o/r#5", repo: "o/r", number: 5 }]`.
- [ ] `node --test status-jc/adopted.test.mjs` échoue (module absent).
- [ ] Implémenter.
- [ ] Le test passe.
- [ ] Commit avec Task 2 (le module seul n'est branché nulle part).

### Task 2: le tour lit les PR adoptées, le registre publie `me` et l'auteur

**Files:**
- Modify: `status-jc/watcher.js` (`roundUnderLease`, `VIEW_FIELDS`, entrée `prs[s.key]`, retour du tour)
- Modify: `status-jc/watch.js` (`signalsOf` : `author: view.author?.login ?? null`)
- Test: `status-jc/watch.test.mjs`
- Modify: `status-jc/README.md`, `~/.gitignore`

**Interfaces:**
- Consumes: Task 1.
- Produces: registre `me: string`, `prs[k].author: string|null`.

- [ ] Test `signalsOf` : une vue avec `author: { login: "vidal-rm" }` donne `s.author === "vidal-rm"`.
- [ ] Il échoue, puis ajouter `author` à `signalsOf` et `VIEW_FIELDS`, il passe.
- [ ] Dans `roundUnderLease`, après la recherche : lire le fichier, pour chaque `adoptedToRead(...)` un `gh pr view <n> -R <repo> --json number,state,updatedAt` ; `OPEN` → poussé dans `found` sous la forme `{ number, repository: { nameWithOwner }, updatedAt }` ; `MERGED`/`CLOSED` → retiré du fichier (réécrit seulement s'il a changé) ; échec → gardé. Lectures en parallèle.
- [ ] Recopier `author: s.author` dans l'entrée, `me: cache.me` dans le registre retourné.
- [ ] README de status-jc (recherche, registre `me`/`author`, fichier), ligne `.gitignore`.
- [ ] `node --test ~/.config/herdr-app/mods/*/*.test.mjs` vert, `herdr-app check` du mod.
- [ ] Commit `feat(herdr): watch the PRs I adopt besides mine`.

### Task 3: bouton et marque dans le panneau

**Files:**
- Modify: `pr/main.js` (`FIELDS` + `author`, résumé de la PR, ligne de la Surveillance)
- Modify: `pr/README.md`, `~/.config/herdr-app/README.md`

**Interfaces:**
- Consumes: registre `me`, `prs[k].author`, le fichier.

- [ ] Résumé : quand `pr.state === "OPEN"`, `reg.me` et `pr.author.login !== reg.me`, bouton `pr-adopt` « Surveiller cette PR » ou « Ne plus surveiller » selon que la clé est dans le fichier (relu avec la PR affichée). Clic : réécrire le fichier avec la clé ajoutée/retirée, puis `askRound()`.
- [ ] Ligne : `de <author>` dans la ligne méta quand `entry.author && entry.author !== reg.me`.
- [ ] READMEs.
- [ ] `herdr-app check` du mod, essai réel sur `softwarevidal/arthur#5631` (bouton, apparition après un tour, « de vidal-rm »), capture `herdr-app shot`.
- [ ] Commit `feat(herdr): adopt a PR from the PR panel`.

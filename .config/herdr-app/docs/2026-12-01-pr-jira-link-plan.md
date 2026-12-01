# Lien Jira dans le panneau PR : plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une puce cliquable avec la clé Jira de la branche dans le panneau PR, qui ouvre le ticket dans le navigateur.

**Architecture:** `jiraKey(branch)` pur dans `mods/pr/model.js` ; `main.js` l'affiche quand `this.config.jira.url` existe.

**Tech Stack:** gpui-kit (Herdr), `node:test`.

**Spec:** `.config/herdr-app/docs/2026-12-01-pr-jira-link-design.md`

## Global Constraints

- URL : `${jira.url}/browse/${clé}` ; infobulle « Ouvrir le ticket dans Jira ».
- Aucune puce sans `jira.url` ni sans clé.
- Commits en Conventional Commits (`feat(pr): …`), sur `master` (dotfiles).

## Review Focus

- Clé en minuscules dans la branche (`merlin-2321-x`) : puce en majuscules.
- Branche dont un segment ressemble à une clé hors début (`fix/ci-master-12`, `release/1.2-3`) : pas de puce.
- Clé suivie d'un chiffre-mot (`MERLIN-2321a`) : acceptée (seul un chiffre derrière l'exclut, comme `start-work`).
- `jira.url` avec `/` final : pas de `//browse`.
- Pas de PR : la puce reste.

---

### Task 1: `jiraKey` et la puce

**Files:**
- Modify: `mods/pr/model.js` (ajout de `jiraKey`)
- Modify: `mods/pr/model.test.mjs`
- Modify: `mods/pr/main.js` (rendu, vers la ligne `#N` et « Pas de PR pour … »)
- Modify: `mods/pr/README.md`, `herdr-app/README.md` (section Panneau PR)

**Interfaces:**
- Produces: `jiraKey(branch: string | null) -> string | null`

- [ ] **Step 1: test qui échoue**

```js
test("jira key of a branch", () => {
  assert.equal(jiraKey("MERLIN-2321-corriger-le-tri"), "MERLIN-2321");
  assert.equal(jiraKey("feat/merlin-2321"), "MERLIN-2321");
  assert.equal(jiraKey("RUNBO-15"), "RUNBO-15");
  assert.equal(jiraKey("fix/ci-master-12"), null);
  assert.equal(jiraKey("release/1.2-3"), null);
  assert.equal(jiraKey("5355-fix-login"), null);
  assert.equal(jiraKey("MERLIN-23210"), "MERLIN-23210");
  assert.equal(jiraKey(null), null);
});
```

- [ ] **Step 2:** `node --test ~/.config/herdr-app/mods/pr/model.test.mjs` → FAIL (`jiraKey` absent).
- [ ] **Step 3:** `jiraKey` : `/(?:^|\/)([A-Z][A-Z0-9]+-\d+)(?!\d)/i` sur le nom, résultat en majuscules.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** dans `main.js`, une puce (style de `chip`, couleur `t.accent`, `cursor_pointer`) `ticket` construite si `jiraKey(where.branch)` et `this.config?.jira?.url` ; ajoutée à la ligne `#N` et sous « Pas de PR pour … ». URL sans `/` final doublé.
- [ ] **Step 6:** `herdr-app check ~/.config/herdr-app/mods/pr` → OK ; essai dans l'app (`herdr-app shot`) sur un space de branche `MERLIN-…`.
- [ ] **Step 7:** READMEs, puis `yadm add` + `yadm commit` (`feat(pr): open the branch's Jira ticket from the PR panel`), avec le design et ce plan.

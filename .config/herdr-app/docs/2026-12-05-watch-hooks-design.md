# Les hooks worktrunk sur les worktrees `-watch`

## Pourquoi

`status-jc` crée les worktrees `-watch` avec `git worktree add --detach`
(`watcher.js` `prepareWorktree`, `opener.js` pour une PR non draft). Ils
échappent aux hooks `pre-start` de `~/.config/worktrunk/config.toml` : pas de
`.env` copié depuis le `.worktreeinclude` (vidal-gpt, vidal-mcp), pas de
`mise trust`. L'agent ou la QA lancés dedans démarrent sans configuration.

Premier des quatre chantiers worktrunk (puis caches Gradle/node, nettoyage
Herdr avec `--format=json`/`pr:N`/`wt remove`, ports par worktree).

## Objectif

Juste après chacun des deux `git worktree add --detach`, lancer
`wt -C <dossier> hook pre-start --yes`.

Non-objectifs : le dossier `-watch` déjà existant (seulement remis sur
`origin/<branch>` par checkout, son `.env` est resté) ; le mod `worktree`
livré par Herdr (`git worktree add` lui aussi, mais réécrit à chaque
démarrage : il faudrait le cloner).

## Approches

- **Appeler `wt hook pre-start` après `git worktree add`** (retenue) : les
  mêmes hooks que tout autre worktree, sans toucher à la création.
- Remplacer `git worktree add` par `wt switch --create` : wt ne crée ni
  worktree détaché ni dossier `-watch` à un chemin choisi. Écartée.
- Recopier `.env` et `mise trust` dans `status-jc` : double la config
  worktrunk, qui divergerait. Écartée.

## Décisions

- Un hook en échec n'arrête rien : il est écrit dans `herdr-watch.log`
  (`appendJournal`) et la création continue. Le worktree existe déjà, et la
  passe suivante ne relancerait pas le hook de toute façon.
- `README.md` de `status-jc` mis à jour dans le même commit.

## Laissé au constructeur

Le texte exact de la ligne de journal, et où loger l'appel commun aux deux
endroits (une fonction de `watcher.js` qu'`opener.js` importe déjà, comme `sh`).

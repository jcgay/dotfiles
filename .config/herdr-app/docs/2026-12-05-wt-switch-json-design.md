# Le dossier d'un `wt switch` lu dans sa sortie JSON

## Pourquoi

`status-jc/opener.js` (PR draft), `pr/ci.js` (Corriger) et `start-work/work.js`
lancent `wt switch … --no-cd`, puis relisent `git worktree list` pour retrouver
le dossier créé (« worktrunk n'a pas sorti … » s'il manque). `wt switch
--format=json` donne ce dossier : `{"action","branch","path",…}` sur stdout.

Deuxième chantier worktrunk ; `wt switch pr:N` (PR de fork) et `wt remove` dans
`wt-prune` sont écartés : pas de PR de fork à reprendre, et `wt remove` n'apporte
rien sans hooks de suppression (à revoir avec les ports par worktree).

## Objectif

- `--format=json` sur ces trois `wt switch` ; le dossier est le `path` du JSON.
- Le message d'erreur d'une commande en échec prend la ligne `✗` de stderr,
  sinon la première : wt écrit sa progression (`◎ Running …`) sur stderr avant
  l'erreur.

Non-objectifs : la recherche d'un checkout existant avant l'appel reste ; wt en
échec reste une erreur (pas de lecture du JSON d'un échec partiel).

## Approches

- **Lire `path` dans le JSON** (retenue) : un appel git de moins, le chemin que
  wt a vraiment choisi.
- Garder la relecture de `git worktree list` : marche, mais devine le dossier
  par la branche après coup.

## Décisions

- Une fonction pure par mod (un mod n'importe pas les fichiers d'un autre),
  testée : dans `status-jc/open.js`, `pr/ci-model.js`, `start-work/lib.js`.
- Le choix de la ligne `✗` va dans le helper d'erreur commun de chaque mod :
  git et gh n'écrivent pas de `✗`, leurs messages ne changent pas.
- README de chaque mod touché mis à jour dans le même commit.

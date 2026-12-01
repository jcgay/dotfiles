# Tâches Ardoise dans Herdr

## Pourquoi

Ardoise est mon app macOS de tâches du jour. Je veux voir mes tâches du jour et en passer une en
fait sans quitter Herdr, et, depuis une tâche, retourner là où elle se passe : son space, ou un
nouveau travail quand elle n'en a pas.

Pour l'instant, rien d'autre : pas de capture, pas de renommage, pas de réordonnancement, pas de
« plus tard ».

## Contraintes

- **Tout passe par le CLI `ardoise`** (dans le `PATH`, lien de `~/.local/bin` vers
  `/Applications/Ardoise.app/Contents/Helpers/ardoise`). Le fichier de données
  (`~/Library/Application Support/Ardoise/ardoise.json`) n'est ni lu, ni écrit, ni surveillé.
- `ardoise list --json` : tableau des tâches du jour (journée Ardoise, bascule à 04:00), ouvertes
  et faites, dans l'ordre de la journée. Code 1 si le fichier est illisible ; pas de fichier = `[]`.
  **Ne dépendre que de `id`, `title`, `status` (`open` | `done`) et `context`** ; le reste du JSON
  est le stockage d'Ardoise et peut changer.
- `context` est facultatif : `{kind, label, url?, bundleID?, herdr?}` ; `herdr` =
  `{space, terminal, folder, checkout?, claudeSession?}`. `kind` ∈ `gmail`, `slack`, `intellij`,
  `herdr`, `browser`, `finder`, `app`.
- `ardoise done <id>` : 0 = faite (ou déjà faite, idempotent) ; 1 = id inconnu ou ambigu, fichier
  illisible, ou l'app n'a pas confirmé en 2 s (message français sur stderr ; la tâche peut passer en
  fait juste après, relancer est sans risque) ; 2 = mauvais arguments. Il lance l'app au besoin,
  sans focus. On lui passe l'`id` complet.
- Les ids `context.herdr.space` (`sp…`) et `terminal` (`t…`) sont ceux de **l'app de bureau**
  (`herdr-app`, `hc`), pas du TUI `herdr` : vérifié contre `view.json` et `hc ls`.
- **Rattacher une tâche à un space** (mon choix) : une tâche `herdr` appartient au space ouvert
  dont l'id est `context.herdr.space`, **sinon** à un space ouvert dont un pane a pour `cwd`
  exactement `context.herdr.folder` (`panes()`). Le second cas couvre un space rouvert (par
  **Rouvrir**, `projects` ou autrement) : il a un nouvel id, et Ardoise garde l'ancien, faute de
  commande pour le mettre à jour. Sans lui, la tâche resterait sur **Rouvrir** et un second clic
  ouvrirait un doublon. Ce rattachement sert au tri (« ce space ») comme au choix du bouton.
- Un mod n'importe pas un autre mod ; un mod en ouvre un autre avec
  `openOverlay({ mod, props, kind: "dialog", … })` (`AGENTS.md`, « Overlays »).

## Approches considérées

- **A. Une vue du panneau latéral, comme Journal** (retenue). Bouton dans `tabs-jc`, bloc dans le
  layout `jc`, panneau mémorisé par space. La liste reste visible à côté du travail et se réordonne
  au changement de space.
- **B. Une fenêtre au raccourci, comme `start-work`.** Rapide à consulter, mais disparaît au premier
  clic ailleurs : on ne voit plus sa journée, et « ce space d'abord » sert peu.

Pour le dossier d'un nouveau travail (tâche sans space) : on a écarté « le dépôt du space affiché
directement » (mauvais dépôt dès que la tâche parle d'autre chose) et « `projects` seul » (checkout
principal, pas de worktree). Retenu : choisir le dépôt dans `projects`, puis `start-work` sur ce
dépôt, pré-rempli.

## Ce que je vois

Un bouton **Ardoise** dans la barre d'onglets, à côté de Journal, et le raccourci `⌘⇧A` (libre ;
`tabs-jc.panel:ardoise`). Le panneau montre **toutes** les tâches du jour.

```
Ardoise · 3 ouvertes                                   ↻
─ ce space ───────────────────────────────────────────────
[ ] revue de soup                     soup-cve
─ autres ─────────────────────────────────────────────────
[ ] continuer la recherche côté…      arthur-la-search   [Aller]
[ ] Tickets de Charles : https://…    Slack              [Commencer]
[x] relire la PR 5526                 merlin             (grisé)
```

- **Ordre** : d'abord les tâches dont `context.herdr.space` est le space affiché, puis toutes les
  autres ; dans chaque groupe, l'ordre d'Ardoise. Les faites restent à leur place, grisées et
  barrées. Pas d'en-tête « ce space » s'il n'y en a aucune.
- **Libellé à droite** : `context.label` (Ardoise y met déjà « titre du space · tab » ou « Slack »),
  coupé avec infobulle complète. Le titre aussi est coupé sur une ligne, infobulle complète.
- **Case** : clic sur une tâche ouverte → `ardoise done <id>`. La case se coche aussitôt
  (optimiste) ; en cas d'échec elle se décoche et le message stderr s'affiche en rouge en tête du
  panneau. Une tâche faite n'a pas de case active : on ne rouvre pas une tâche (le CLI ne le sait
  pas).
- **En-tête** : « N ouvertes », `↻` relit. « … » pendant une lecture (la liste affichée est encore
  la précédente). Erreur de `list` (code 1, CLI absent) : le message en rouge, la dernière liste
  reste affichée.
- **Vide** : « Rien aujourd'hui ».

## Les boutons d'une tâche ouverte

Seulement sur les tâches ouvertes, et pas sur celles du space affiché (on y est déjà).

| La tâche | Bouton | Ce qu'il fait |
|---|---|---|
| `kind == "herdr"`, son space est ouvert | **Aller** | `space.select {id}` |
| `kind == "herdr"`, space fermé, `folder` existe | **Rouvrir** | `space.new {folder}` puis `pane.split {direction: "down", argv}` avec `["claude", "--resume", claudeSession]` si `claudeSession`, sinon `["claude"]` (comme `projects`) |
| `kind == "herdr"`, space fermé, `folder` disparu (worktree supprimé) | **Commencer** | comme ci-dessous |
| tout autre cas (Slack, Gmail, sans contexte…) | **Commencer** | choisir le dépôt, puis `start-work` |

**Commencer** :

1. Ouvre `projects` en dialogue avec `props: { pick: { text } }`, où `text` est le titre de la
   tâche. En mode `pick`, le dépôt du space affiché est en tête de liste (un worktree compte pour
   son checkout principal, via `git rev-parse --git-common-dir` comme `repoOf` de `start-work` ;
   `spaceRepo` de `projects` écarte les worktrees et ne suffit pas) (`↵` direct pour une tâche
   qui concerne ce qu'on fait), puis l'ordre habituel (récents d'abord). Valider ne crée pas de space :
   `projects` ferme son dialogue et ouvre `start-work` avec `props: { folder: <dépôt>, text }`.
2. `start-work` avec `folder` prend ce dossier à la place du terminal actif pour trouver le dépôt,
   et remplit le champ de saisie depuis `text` : la première clé d'un projet Jira du dépôt
   (`MERLIN-1234`, pas `JDK-21`), le premier `#5471` ou la première URL de PR ou d'issue du titre,
   seule, car la recherche ne reconnaît qu'un champ qui ne contient qu'elle ; sinon le titre
   entier, qui donne la ligne « Sans ticket : <texte> ». La suite est celle de `start-work` (base, branche, worktree, space, Claude
   avec le prompt collé non envoyé).

Sans ces props, `projects` et `start-work` se comportent exactement comme aujourd'hui (`⌘⇧O`, `⌘⇧J`).

Faire **Commencer** ne passe pas la tâche en fait.

## Fraîcheur

Le panneau relance `ardoise list --json` :

- quand il s'ouvre et quand le space affiché change ;
- sur `↻` ;
- après un `done` (réussi ou non) ;
- toutes les 60 s tant qu'il est ouvert (pour suivre ce que je coche dans l'app Ardoise ou sur
  un autre panneau).

Seule la dernière lecture lancée compte (une réponse plus ancienne est jetée), comme Journal.

## Le code

- **`mods/ardoise/`** (notre mod, pas un clone ; `mod.json` écrit en premier avec
  `"place": "none"`) : `main.js` (vue, appels `exec`), `model.js` pur, sans import Herdr :
  lecture du JSON en ne gardant que `id`, `title`, `status`, `context` ; rattachement d'une tâche à
  un space ouvert (id, sinon `cwd` d'un pane) ; tri « ce space d'abord » ; choix du bouton
  (`aller` | `rouvrir` | `commencer` | aucun) à partir de la tâche, des spaces et panes ouverts, du
  space affiché et de l'existence de `folder`. Vérifier au premier essai que `exec("ardoise")`
  trouve `~/.local/bin` dans le `PATH` donné aux mods (sinon, chemin absolu). `model.test.mjs` pour `node:test`.
  `README.md` en français, comme `journal`.
- **`layouts/jc.json`** : un bloc `ardoise` dans `panel-body`, à côté de `journal`.
- **`mods/tabs-jc`** : le bouton Ardoise (icône `ardoise.svg`) et `"ardoise"` dans la liste des
  panneaux connus.
- **`keys.json`** : `"cmd-shift-a": "tabs-jc.panel:ardoise"`.
- **`mods/projects`** : le mode `pick` (prop), dépôt du space affiché en tête.
- **`mods/start-work`** : props `folder` et `text`.
- **READMEs** : `.config/herdr-app/README.md` (bouton, raccourci, panneau), ceux de `tabs-jc`,
  `projects`, `start-work`, et le nouveau `ardoise/README.md`. `~/.config/CLAUDE.md` (liste des
  mods) mentionne `ardoise`.

## Laissé au builder

L'icône, les tailles et couleurs exactes (thème de Herdr, `t.muted`, `t.blocked`), la façon de
tester l'existence de `folder` (`exec("test", ["-d", folder])` ou équivalent), le nom exact des
props internes, l'écriture des tests.

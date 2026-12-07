# Panneau des ports de tous les spaces

## Pourquoi

La barre d'état (`status-jc`) ne montre que les ports du space affiché. Il me manque la vue
d'ensemble dans deux cas :

- une session veut un port déjà pris : quel space l'occupe ?
- je veux ouvrir dans le navigateur le serveur d'un autre space, sans y aller.

Idée venue de softwarevidal/harnais#61 (mod `services`), pas reprise telle quelle : sa détection
ne suit que les descendants d'un terminal et rate les JVM lancées par le démon Gradle, que
`spaceOf` de `status-jc` rattrape par le dossier de travail.

Hors sujet : les ports Docker publiés, les spaces distants.

## Approches

- **A. Une vue `ports` du panneau latéral (retenue).** `status-jc` publie ce qu'il calcule déjà ;
  la vue ne fait que lire `shared()`, comme `watch`. Rien de recopié, un clic pour ouvrir ou aller.
- B. Une liste dépliée depuis la barre d'état : aucun mod n'a de popover, il faudrait l'inventer.
- C. Une commande de palette (taper `8080`) : rapide si on connaît le port, mais pas de vue
  d'ensemble.

## Conception

**`status-jc`** (seul à lancer `lsof`, `ps`, `curl`) :

- `lsof … -Fpcn` au lieu de `-Fpn` : `parseListeners` garde aussi le nom du processus (`c`),
  pour répondre à « qui » (`java`, `node`).
- `healthPlan` interroge les ports de tous les spaces, plus seulement du space affiché (mon choix :
  le cache de 30 s des ports qui répondent garde le coût bas ; sinon un port d'un autre space
  resterait « démarre » à tort).
- Après chaque tour : `setShared("ports", this.ports)` avec `{ port, space, command, state }`.
- La barre d'état reste inchangée (ports du space affiché).

**`pr`, vue `ports`** (`props().view === "ports"`), même pattern que `ci` :

- une ligne par port, triée par port : `:8080  ●  MERLIN-2303  java` ;
- point plein vert = répond, cercle clignotant = démarre (comme la barre) ;
- clic sur le port : `open http://localhost:<port>/` ; clic sur le space : `space.select` ;
- un bouton « Arrêter » par ligne : `kill <pid>` (SIGTERM), deux clics comme le squash du
  panneau PR (le premier arme « Confirmer ? » 4 s) ; un échec s'affiche sous la ligne ;
- liste vide : « Aucun port ouvert ».

**Câblage** : bloc `ports` dans `layouts/jc.json` à côté de `ci`, bouton et icône dans
`tabs-jc` (et `syncPanel`), raccourci `cmd-shift-k` (libre) → `tabs-jc.panel:ports`.

**Tests** : `ports.test.mjs` pour le nom de processus et le nouveau `healthPlan`.

**Docs** : `README.md` de `status-jc`, de `pr`, de `herdr-app`, et `~/.config/CLAUDE.md`.

## Ajout : les logs d'un port

Une icône par ligne (et `l`) montre la console du serveur, que `status-jc` situe d'après sa sortie
standard (`lsof -d 1`) :

- un tty : le terminal Herdr parmi ses ancêtres, ouvert en aperçu (`terminal.peek`) ;
- un fichier : un onglet `tail -n 200 -F` dessus ;
- un tuyau vers un démon Gradle (son parent, `GradleDaemon`) : le même onglet sur
  `~/.gradle/daemon/<version>/daemon-<pid>.out.log`, que le démon tient ouvert et où il recopie la
  console des JVM qu'il lance (vérifié sur arthur, `runTomcat`). Il contient aussi les builds
  d'avant, d'où les 200 dernières lignes.

Sinon (`/dev/null`, IntelliJ, `--no-daemon`), pas d'icône.

## Ajout : une ligne par process, les orphelins

Une critique du panneau (`.impeccable/critique/`) a montré que le ✕ d'une ligne de port arrêtait le
process entier (le JVM d'arthur tient :4000 et :8088), et que le serveur le plus suspect, celui
qu'un worktree supprimé a laissé tourner, n'apparaissait jamais. D'où :

- une ligne par process avec tous ses ports, groupées par space dans l'ordre de la barre latérale
  (devant son nom, l'icône que `spaces-jc` dessine dans la barre et publie dans `shared("space.marks")`) ; **Arrêter tout** par groupe ;
- `status-jc` publie aussi les listeners sans space (`space: null`) dont le dossier est dans un
  dépôt git ou n'existe plus ; le panneau les met en tête, « Hors space », avec leur dossier.
  Filtrer sur le dépôt git écarte les listeners du système (Syncthing, Docker, keybase) ;
- un port toujours sans réponse HTTP une minute après son apparition passe `silent` (cercle gris
  fixe, pas de lien) au lieu de clignoter « démarre » à vie.

## Laissé au builder

Le libellé exact du bouton et l'icône SVG.

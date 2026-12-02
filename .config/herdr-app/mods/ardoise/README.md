# Mod `ardoise` : les tâches Ardoise du jour

Notre mod (pas un clone). Il remplit le bloc `ardoise` du panneau latéral du layout `jc`, ouvert par le bouton Ardoise de `tabs-jc` ou `⌘⇧A`. Il montre les tâches du jour d'[Ardoise](/Applications/Ardoise.app) (mon app macOS de tâches) et permet d'en passer une en fait, d'aller à son space, de le rouvrir ou de commencer un travail. Tout passe par le CLI `ardoise` (`~/.local/bin`) : le fichier de données d'Ardoise n'est jamais lu ni écrit.

## Ce que tu vois

```
Ardoise  3 ouvertes                                    ↻
─ soup-cve ───────────────────────────────────────────────
[ ] revue de soup
    SBOM VEX VIDAL Securisation 2026.07.3 · soup-cve
─ autres ─────────────────────────────────────────────────
[ ] continuer la recherche côté arthur             [Aller]
    Tickets implémentés vs spec · arthur-la-search
[ ] Tickets de Charles : https://…           [Commencer…]
    Slack
[✓] relire la PR 5526                 (grisé, barré)
```

- Toutes les tâches du jour (`ardoise list --json` : la journée d'Ardoise bascule à 04:00), ouvertes et faites, dans l'ordre d'Ardoise. Celles du space affiché d'abord, sous son nom ; dans chaque groupe, les faites en bas ; pas d'en-tête quand il n'y en a aucune, ni « autres » quand toutes en sont.
- Une tâche appartient à un space quand elle a été notée depuis Herdr (`context.kind == "herdr"`) et que son space est ouvert : par son id, sinon par un pane du space dans le dossier de la tâche ou en dessous (un `cd src` compte, `soup-cve` ne vaut pas pour `soup`) (un space rouvert a un nouvel id, Ardoise garde l'ancien). `~/dev` et le dossier où il pointe comptent pour le même : Ardoise note le vrai chemin, un pane ouvert par `projects` montre `~/dev/…`. Un space d'une autre machine compte par son id, jamais par son dossier (le même chemin là-bas est un autre dossier).
- Sous le titre, plus petit et grisé, le libellé du contexte d'Ardoise (« titre du space · tab », « Slack »…), coupé, en entier en infobulle comme le titre : le titre garde toute la largeur.
- **La case** (cible de 22 px autour de la case de 14) passe la tâche en fait (`ardoise done <id>`, qui lance l'app au besoin sans la mettre devant). Elle se coche tout de suite ; si la commande échoue (id inconnu, app qui n'a pas confirmé en 2 s), le message d'Ardoise s'affiche en rouge sous sa ligne (en haut si elle n'est plus là) jusqu'à la case suivante ou `↻`, et la liste relue dit l'état réel. Une tâche faite ne se rouvre pas d'ici.
- **Les boutons**, sur une tâche ouverte qui n'est pas du space affiché :

| La tâche | Bouton | Ce qu'il fait |
|---|---|---|
| son space est ouvert | **Aller** | affiche ce space |
| space fermé, dossier encore là | **Rouvrir** | un space sur le dossier, sur cette machine même depuis un space distant, avec `claude --resume <session>` si Ardoise a gardé la session, sinon `claude` |
| sinon (Slack, Gmail, sans contexte, worktree supprimé) | **Commencer…** | `projects` pour choisir le dépôt (celui du space affiché en tête), puis `start-work` sur ce dépôt avec le titre de la tâche ; la tâche reste ouverte |

- **Clavier** : ouvert par `⌘⇧A` ou son bouton, le panneau prend le clavier (bordure d'accent, aide en bas) ; un clic dedans aussi. `↑` `↓` choisissent une tâche, `espace` la passe en fait, `↵` lance son bouton (rien pendant que sa case se coche), `esc` rend le clavier au terminal, comme le panneau Surveillance. VoiceOver annonce la tâche choisie (liste à options). `tabs-jc` signale l'ouverture par `shared("ardoise-focus")`.
- Relue à l'ouverture du panneau, au changement de space, sur `↻`, après une case cochée, et toutes les minutes panneau ouvert (pour suivre ce que je coche dans l'app). « … » dans l'en-tête pendant une lecture. Une lecture en échec affiche l'erreur en rouge et garde la liste précédente. « Rien aujourd'hui » quand la journée est vide, sans compte dans l'en-tête ; « Tout est fait » à la place du compte quand tout est coché.

## Fichiers et tests

| Fichier | Rôle |
|---|---|
| `main.js` | La vue, les appels à `ardoise`. |
| `model.js` | Fonctions pures : lecture du JSON (seulement `id`, `title`, `status`, `context`), space d'une tâche, ordre, bouton. Sans import Herdr. |
| `model.test.mjs` | Tests `node:test` de `model.js`. |

```sh
node --test ~/.config/herdr-app/mods/ardoise/model.test.mjs
herdr-app check ~/.config/herdr-app/mods/ardoise
```

## Conception

[Tâches Ardoise dans Herdr](../../docs/2026-12-02-ardoise-panel-design.md)
